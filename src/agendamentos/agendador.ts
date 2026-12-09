import { ChannelType, type Client } from 'discord.js';
import { enviarNoCanal, publicarMensagem } from '../anuncio/envio';
import { montarMensagem } from '../anuncio/mensagem';
import { atualizarAgendamento, imagemExiste, listarAgendamentos, obterAgendamento, videoExiste } from '../armazenamento';
import type { Agendamento } from '../tipos';
import { apagarMensagem } from '../util/discord';
import { canalDeTexto } from '../util/ui';
import { ErroDeUsuario, explicarErro } from '../util/validacao';
import { proximoEnvio } from './tempo';

/**
 * Envia as mensagens automáticas na hora marcada. Os horários ficam salvos em data/dados.json,
 * então continuam valendo depois que o bot reinicia.
 */

/** Se o bot voltar até 10 minutos depois do horário, ainda envia; depois disso, pula para o próximo. */
export const TOLERANCIA_ATRASO = 10 * 60_000;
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
	verificar();
}

/** Recalcula quando olhar de novo. Chame depois de criar, mudar ou apagar uma mensagem automática. */
export function reprogramar() {
	if (!cliente) return;
	clearTimeout(relogio);
	const agora = Date.now();
	let proximo = agora + INTERVALO_MAXIMO;
	for (const a of listarAgendamentos()) {
		if (a.ativo && a.proximoEnvio !== null && !enviando.has(a.id)) proximo = Math.min(proximo, a.proximoEnvio);
	}
	relogio = setTimeout(verificar, Math.max(proximo - agora + 20, 250));
}

function verificar() {
	const agora = Date.now();
	for (const a of listarAgendamentos()) {
		if (!a.ativo || a.proximoEnvio === null || a.proximoEnvio > agora || enviando.has(a.id)) continue;
		if (agora - a.proximoEnvio > TOLERANCIA_ATRASO) {
			// O bot estava desligado (ou parado) na hora marcada: avisa no painel e segue para o próximo horário
			const perdido = Math.floor(a.proximoEnvio / 1000);
			atualizarAgendamento(a.id, (x) => {
				x.ultimoErro = { em: agora, motivo: `não enviei em <t:${perdido}:f> porque eu estava desligado nessa hora` };
				avancar(x, agora);
			});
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
 * calculado antes de enviar: assim a mesma mensagem nunca sai duas vezes. "manual" (Enviar agora)
 * não mexe no horário.
 */
export async function enviarAgendamento(id: string, motivo: 'horario' | 'manual'): Promise<{ url: string } | { erro: string }> {
	const client = cliente;
	if (!client) return { erro: 'ainda estou ligando, tente de novo em alguns segundos' };
	const ag = obterAgendamento(id);
	if (!ag) return { erro: 'essa mensagem automática não existe mais' };
	if (enviando.has(id)) return { erro: 'essa mensagem já está sendo enviada' };

	enviando.add(id);
	if (motivo === 'horario') atualizarAgendamento(id, (a) => avancar(a, Math.max(Date.now(), a.proximoEnvio ?? 0)));
	const anterior = ag.ultimoEnvio;
	try {
		const guild = client.guilds.cache.get(ag.guildId);
		if (!guild) throw new ErroDeUsuario('não estou mais nesse servidor');
		const canal = canalDeTexto(guild, ag.mensagem.canalId);
		if (!canal) throw new ErroDeUsuario('o canal escolhido não existe mais');
		if (ag.mensagem.imagem?.arquivo && !imagemExiste(ag.mensagem.imagem.arquivo)) {
			throw new ErroDeUsuario('a imagem sumiu; edite a mensagem e escolha a imagem de novo');
		}
		if (ag.mensagem.video?.arquivo && !videoExiste(ag.mensagem.video.arquivo)) {
			throw new ErroDeUsuario('o vídeo sumiu; edite a mensagem e escolha o vídeo de novo');
		}

		const msg = await enviarNoCanal(canal, montarMensagem(ag.mensagem, { guild }));
		if (ag.mensagem.publicar && canal.type === ChannelType.GuildAnnouncement) await publicarMensagem(canal, msg.id).catch(() => {});
		atualizarAgendamento(id, (a) => {
			a.ultimoEnvio = { em: Date.now(), canalId: msg.channelId, mensagemId: msg.id };
			a.ultimoErro = null;
		});
		if (motivo === 'horario') console.log(`⏰ Mensagem automática ${id} enviada em #${canal.name} (${guild.name}).`);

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
		atualizarAgendamento(id, (a) => {
			a.ultimoErro = { em: Date.now(), motivo: motivoDoErro };
		});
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
