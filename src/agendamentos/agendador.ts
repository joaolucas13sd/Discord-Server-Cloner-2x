import { ChannelType, type Client, type Guild } from 'discord.js';
import { enviarNoCanal, publicarMensagem } from '../anuncio/envio';
import { montarMensagem } from '../anuncio/mensagem';
import { nomeDoAgendamento } from '../anuncio/painel';
import { atualizarAgendamento, imagemExiste, listarAgendamentos, obterAgendamento, videoExiste } from '../armazenamento';
import { quemFez } from '../logs/autor';
import { COR_DO_LOG, registrarEvento, verMensagem } from '../logs/registrar';
import type { Agendamento } from '../tipos';
import { apagarMensagem, codigoDe, falhaPassageira } from '../util/discord';
import { fusoDoBot } from '../util/tempo';
import { canalDeTexto } from '../util/ui';
import { ErroDeUsuario, explicarErro } from '../util/validacao';
import { proximoEnvio } from './tempo';
import { tarefa } from '../util/acompanhar';

/**
 * Envia as mensagens automáticas na hora marcada. Os horários ficam salvos em data/dados.json,
 * então continuam valendo depois que o bot reinicia.
 */

/** Se o bot voltar até 10 minutos depois do horário, ainda envia; depois disso, pula para o próximo. */
export const TOLERANCIA_ATRASO = 10 * 60_000;
/** O Discord falhou na hora marcada: tento de novo depois de 1, 3 e 5 minutos. */
const NOVAS_TENTATIVAS = [60_000, 3 * 60_000, 5 * 60_000];
/** Mais velha que isso (o bot ficou desligado no meio), a tentativa não vale mais. */
const VALIDADE_DA_TENTATIVA = 20 * 60_000;
/** Olha os horários pelo menos uma vez por minuto (e exatamente na hora do próximo envio). */
const INTERVALO_MAXIMO = 60_000;

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
const enviando = new Set<string>();

/** Passa para o próximo horário depois de um envio (ou de um horário perdido). Envio único termina aqui. */
function avancar(a: Agendamento, depoisDe: number) {
	a.proximoEnvio = a.repetir === 'uma_vez' ? null : proximoEnvio(a, depoisDe);
	if (a.proximoEnvio === null) a.ativo = false;
}

/** Liga o agendador quando o bot fica online. */
export function iniciarAgendador(client: Client<true>) {
	cliente = client;
	seguirFusoDoBot();
	verificar();
}

/**
 * Todas as mensagens automáticas usam o fuso do bot: quando ele muda (no painel ou no .env), a hora
 * marcada continua a mesma, no fuso novo.
 */
export function seguirFusoDoBot() {
	const fuso = fusoDoBot();
	for (const { id } of listarAgendamentos().filter((a) => a.fuso !== fuso)) {
		atualizarAgendamento(id, (a) => {
			const proximo = proximoEnvio({ ...a, fuso }, Date.now());
			// "Uma vez" que no fuso novo já teria passado: sai no instante combinado antes
			if (a.ativo && proximo === null) return;
			a.fuso = fuso;
			if (a.ativo) a.proximoEnvio = proximo;
		});
	}
	reprogramar();
}

/** Recalcula quando olhar de novo. Chame depois de criar, mudar ou apagar uma mensagem automática. */
export function reprogramar() {
	if (!cliente) return;
	clearTimeout(relogio);
	const agora = Date.now();
	let proximo = agora + INTERVALO_MAXIMO;
	for (const a of listarAgendamentos()) {
		if (enviando.has(a.id)) continue;
		if (a.ativo && a.proximoEnvio !== null) proximo = Math.min(proximo, a.proximoEnvio);
		if (a.novaTentativa) proximo = Math.min(proximo, a.novaTentativa.em);
	}
	relogio = setTimeout(tarefa('Mensagens automáticas', verificar), Math.max(proximo - agora + 20, 250));
}

function verificar() {
	const agora = Date.now();
	for (const a of listarAgendamentos()) {
		if (enviando.has(a.id)) continue;
		if (!a.ativo || a.proximoEnvio === null || a.proximoEnvio > agora) {
			if (!a.novaTentativa || a.novaTentativa.em > agora) continue;
			if (agora - a.novaTentativa.de > VALIDADE_DA_TENTATIVA) atualizarAgendamento(a.id, (x) => (x.novaTentativa = null));
			else void enviarAgendamento(a.id, 'tentativa');
			continue;
		}
		if (agora - a.proximoEnvio > TOLERANCIA_ATRASO) {
			// O bot estava desligado (ou parado) na hora marcada: avisa no painel e segue para o próximo horário
			const perdido = Math.floor(a.proximoEnvio / 1000);
			atualizarAgendamento(a.id, (x) => {
				x.ultimoErro = { em: agora, motivo: `não enviei em <t:${perdido}:f> porque eu estava desligado nessa hora` };
				avancar(x, agora);
			});
			const guild = cliente?.guilds.cache.get(a.guildId);
			if (guild) void registrarEvento(guild, 'automaticas.falhou', { cor: COR_DO_LOG.ruim, linhas: [['Mensagem', nomeDoAgendamento(a)], ['Motivo', `eu estava desligado em <t:${perdido}:f>`]] });
			continue;
		}
		void enviarAgendamento(a.id, 'horario');
	}
	reprogramar();
}

const linkDaMensagem = (guildId: string, canalId: string, mensagemId: string) =>
	`https://discord.com/channels/${guildId}/${canalId}/${mensagemId}`;

/**
 * Envia a mensagem automática agora. Com motivo "horario" (o envio programado), o próximo horário é
 * calculado antes de enviar: assim a mesma mensagem nunca sai duas vezes. Se o Discord falhar nessa hora,
 * tento de novo ("tentativa") alguns minutos depois. "manual" (Enviar agora) não mexe no horário.
 */
export async function enviarAgendamento(id: string, motivo: 'horario' | 'manual' | 'tentativa'): Promise<{ url: string } | { erro: string }> {
	const client = cliente;
	if (!client) return { erro: 'ainda estou ligando, tente de novo em alguns segundos' };
	const ag = obterAgendamento(id);
	if (!ag) return { erro: 'essa mensagem automática não existe mais' };
	if (enviando.has(id)) return { erro: 'essa mensagem já está sendo enviada' };

	enviando.add(id);
	/** De que horário é esse envio, e quantas vezes o Discord já falhou com ele. */
	const de = motivo === 'manual' ? null : (motivo === 'tentativa' ? ag.novaTentativa?.de : ag.proximoEnvio) ?? Date.now();
	const vezes = motivo === 'tentativa' ? (ag.novaTentativa?.vezes ?? 0) : 0;
	if (motivo === 'horario') atualizarAgendamento(id, (a) => avancar(a, Math.max(Date.now(), a.proximoEnvio ?? 0)));
	const anterior = ag.ultimoEnvio;
	const guild = client.guilds.cache.get(ag.guildId);
	try {
		if (!guild) throw new ErroDeUsuario('não estou mais nesse servidor');
		if (guild.available === false) throw new ErroDeUsuario('o Discord está com problemas nesse servidor');
		const canal = canalDeTexto(guild, ag.mensagem.canalId);
		if (!canal) throw new ErroDeUsuario('o canal escolhido não existe mais');
		if (ag.mensagem.imagem?.arquivo && !imagemExiste(ag.mensagem.imagem.arquivo)) {
			throw new ErroDeUsuario('a imagem sumiu; edite a mensagem e escolha a imagem de novo');
		}
		if (ag.mensagem.video?.arquivo && !videoExiste(ag.mensagem.video.arquivo)) {
			throw new ErroDeUsuario('o vídeo sumiu; edite a mensagem e escolha o vídeo de novo');
		}

		const msg = await enviarNoCanal(canal, montarMensagem(ag.mensagem, { guild }), de === null ? undefined : codigoDe('mensagem-automatica', id, de));
		if (ag.mensagem.publicar && canal.type === ChannelType.GuildAnnouncement) await publicarMensagem(canal, msg.id).catch(() => {});
		atualizarAgendamento(id, (a) => {
			a.ultimoEnvio = { em: Date.now(), canalId: msg.channelId, mensagemId: msg.id };
			a.ultimoErro = null;
			if (de !== null) a.novaTentativa = null;
		});
		void registrarEvento(guild, 'automaticas.enviada', { por: quemFez(), linhas: [['Mensagem', nomeDoAgendamento(ag)], ['Onde', `${canal} · ${verMensagem(guild.id, msg.channelId, msg.id)}`]] });
		if (de !== null) console.log(`⏰ Mensagem automática ${id} enviada em #${canal.name} (${guild.name}).`);

		// A anterior só é apagada depois que a nova saiu
		if (ag.apagarAnterior && anterior) {
			await apagarMensagem(client, anterior.canalId, anterior.mensagemId).catch((e) =>
				console.warn(`Não consegui apagar a mensagem automática anterior (${id}):`, e instanceof Error ? e.message : e),
			);
		}
		return { url: linkDaMensagem(guild.id, msg.channelId, msg.id) };
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.error(`Erro ao enviar a mensagem automática ${id}:`, e);
		const motivoDoErro = explicarErro(e);
		const insisto = de !== null && vezes < NOVAS_TENTATIVAS.length && (guild?.available === false || falhaPassageira(e));
		atualizarAgendamento(id, (a) => {
			a.ultimoErro = { em: Date.now(), motivo: motivoDoErro };
			if (de !== null) a.novaTentativa = insisto ? { em: Date.now() + NOVAS_TENTATIVAS[vezes], vezes: vezes + 1, de } : null;
		});
		if (guild) void registrarEvento(guild, 'automaticas.falhou', { cor: COR_DO_LOG.ruim, linhas: [['Mensagem', nomeDoAgendamento(ag)], ['Canal', `<#${ag.mensagem.canalId}>`], ['Motivo', motivoDoErro], ['E agora', insisto ? 'tento de novo sozinho em alguns minutos' : 'espero o próximo horário']] });
		return { erro: motivoDoErro };
	} finally {
		enviando.delete(id);
		reprogramar();
	}
}

/** Para os testes e para desligar o bot. */
export function pararAgendador() {
	clearTimeout(relogio);
	cliente = undefined;
}

/** Registra o que a equipe fez com uma mensagem automática. */
export function registrarMudanca(guild: Guild, a: Agendamento, oQue: 'criada' | 'editada' | 'pausada' | 'retomada' | 'apagada', porId: string) {
	void registrarEvento(guild, 'automaticas.mudou', { titulo: `Mensagem automática ${oQue}`, cor: oQue === 'apagada' ? COR_DO_LOG.ruim : COR_DO_LOG.neutro, por: porId, linhas: [['Mensagem', nomeDoAgendamento(a)], ['Canal', a.mensagem.canalId && `<#${a.mensagem.canalId}>`]] });
}
