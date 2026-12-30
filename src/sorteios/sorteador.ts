import { randomInt } from 'node:crypto';
import type { Client, Guild } from 'discord.js';
import { atualizarSorteio, contarSorteioRealizado, listarSorteios, obterSorteio } from '../armazenamento';
import { quemFez } from '../logs/autor';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { Sorteio } from '../tipos';
import type { MensagensPermanentes } from '../registro/registro';
import { codigoDe, esperaDaTentativa, falhaPassageira, mandar, umaVezSo, insistir, servidorPronto } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { canalDeTexto, encurtar } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { mensagemDoPremio, mensagemDoResultado, mensagemDoSorteio, totalDeParticipantes } from './mensagem';
import { tarefa } from '../util/acompanhar';

/**
 * Encerra os sorteios na hora certa, sorteia quem ganhou e entrega os prêmios na DM.
 * Tudo fica salvo em data/dados.json: se o bot estiver desligado na hora, ele encerra quando voltar.
 * Se o Discord não responder na hora de escolher os ganhadores, ninguém é eliminado: tento de novo
 * daqui a pouco. O anúncio e os prêmios também continuam de onde pararam.
 */

/** Olha os sorteios pelo menos a cada hora (e exatamente na hora do próximo fim). */
const INTERVALO_MAXIMO = 60 * 60_000;
/** Com o servidor fora do ar no Discord (ou sem o bot nele), o sorteio espera, e olho de novo depois desse tempo. */
const ESPERAR_O_SERVIDOR = 60_000;
/** Novas tentativas de contar o resultado no canal (perto de 6 horas ao todo). */
const MAX_CONCLUIR = 16;
/** Espera para juntar várias entradas numa edição só da mensagem do sorteio. */
const ESPERA_ATUALIZAR = 5_000;

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
const encerrando = new Set<string>();
const atualizacoes = new Map<string, NodeJS.Timeout>();

export function iniciarSorteador(client: Client<true>) {
	cliente = client;
	verificar();
}

export function pararSorteador() {
	clearTimeout(relogio);
	for (const t of atualizacoes.values()) clearTimeout(t);
	atualizacoes.clear();
	cliente = undefined;
}

/** Recalcula quando olhar de novo. Chame depois de enviar, encerrar ou cancelar um sorteio. */
export function reprogramarSorteios() {
	if (!cliente) return;
	clearTimeout(relogio);
	const agora = Date.now();
	let proximo = agora + INTERVALO_MAXIMO;
	for (const s of listarSorteios()) {
		const quando = proximoPasso(s);
		if (quando === null || encerrando.has(s.id)) continue;
		proximo = Math.min(proximo, servidorPronto(cliente, s.guildId) ? quando : Math.max(quando, agora + ESPERAR_O_SERVIDOR));
	}
	relogio = setTimeout(tarefa('Sorteios', verificar), Math.max(proximo - agora + 50, 250));
}

/** Quando mexer nesse sorteio de novo: encerrar (ou tentar outra vez) ou terminar o anúncio e as entregas. */
function proximoPasso(s: Sorteio): number | null {
	if (s.status === 'ativo') return s.terminaEm === null ? null : Math.max(s.terminaEm, s.adiado?.ate ?? 0);
	return s.status === 'encerrado' && s.aConcluir ? s.aConcluir.ate : null;
}

function verificar() {
	const agora = Date.now();
	for (const s of listarSorteios()) {
		const quando = proximoPasso(s);
		if (quando === null || quando > agora || encerrando.has(s.id) || !servidorPronto(cliente, s.guildId)) continue;
		const passo = s.status === 'ativo' ? encerrarSorteio(s.id) : retomarConclusao(s.id);
		passo.catch((e) => console.error(`Erro ao encerrar o sorteio ${s.id}:`, e));
	}
	reprogramarSorteios();
}

// ---------- Mensagem no canal ----------

/** Edita a mensagem do sorteio com os dados atuais (participantes, resultado...). */
export async function atualizarMensagem(s: Sorteio, guild: Guild) {
	clearTimeout(atualizacoes.get(s.id));
	atualizacoes.delete(s.id);
	const canal = canalDeTexto(guild, s.canalId);
	if (!canal || !s.mensagemId) return;
	await canal.messages.edit(s.mensagemId, mensagemDoSorteio(s, guild));
}

/** Os sorteios acontecendo, para o backup das mensagens (src/permanentes): quem já participa continua participando. */
export const sorteiosPublicados: MensagensPermanentes = {
	listar: (guild) => listarSorteios(guild.id).flatMap((s) => (s.status === 'ativo' && s.mensagemId ? [{ chave: s.id, nome: `Sorteio: ${encurtar(s.titulo, 60)}`, tipo: 'painel' as const, canalId: s.canalId, mensagemId: s.mensagemId }] : [])),
	async refazer(guild, id) {
		const s = obterSorteio(id);
		if (!s || s.guildId !== guild.id || s.status !== 'ativo') return null;
		const canal = canalDeTexto(guild, s.canalId);
		if (!canal) return { erro: 'o canal do sorteio foi apagado' };
		try {
			const msg = await mandar(canal, mensagemDoSorteio(s, guild), { vezes: 1 });
			// Terminou enquanto eu mandava: a mensagem dele já é a do resultado
			const salvo = atualizarSorteio(id, (x) => void (x.status === 'ativo' && (x.mensagemId = msg.id)));
			if (salvo?.mensagemId === msg.id) return { canalId: canal.id, mensagemId: msg.id };
			await msg.delete().catch(() => {});
			return null;
		} catch (e) {
			return { erro: explicarErro(e) };
		}
	},
};

/** Atualiza o número de participantes daqui a pouco (junta vários cliques numa edição só). */
export function atualizarMensagemEmBreve(id: string, guild: Guild) {
	if (atualizacoes.has(id)) return;
	atualizacoes.set(
		id,
		setTimeout(() => {
			atualizacoes.delete(id);
			const s = obterSorteio(id);
			if (s?.status === 'ativo') {
				atualizarMensagem(s, guild).catch((e) => console.warn(`Não consegui atualizar o sorteio ${id}:`, explicarErro(e)));
			}
		}, ESPERA_ATUALIZAR),
	);
}

// ---------- Sorteio ----------

/**
 * Sorteia até `quantos` ganhadores. Quem tem 2 entradas tem o dobro de chance. Quem saiu do
 * servidor ou perdeu o cargo que permitia participar é pulado (e outra pessoa é sorteada).
 * Lança quando o Discord não responde: sem saber se a pessoa está aqui, ninguém pode ser pulado.
 */
export async function sortear(guild: Guild, s: Sorteio, quantos: number, excluir: ReadonlySet<string> = new Set()): Promise<string[]> {
	const sacola = Object.entries(s.participantes)
		.filter(([id]) => !excluir.has(id))
		.map(([id, entradas]) => ({ id, peso: entradas >= 2 ? 2 : 1 }));
	const ganhadores: string[] = [];
	while (ganhadores.length < quantos && sacola.length) {
		let sorteado = randomInt(sacola.reduce((n, p) => n + p.peso, 0));
		let indice = 0;
		while ((sorteado -= sacola[indice].peso) >= 0) indice++;
		const [escolhido] = sacola.splice(indice, 1);
		const membro = await buscarMembro(guild, escolhido.id);
		if (!membro) continue;
		if (s.cargosPermitidos.length && !s.cargosPermitidos.some((c) => membro.roles.cache.has(c))) continue;
		ganhadores.push(escolhido.id);
	}
	return ganhadores;
}

/** Entrega o prêmio na DM de cada ganhador (e guarda quem recebeu). Devolve quantos chegaram. */
export async function entregarPremios(id: string, guild: Guild, para: string[]): Promise<number> {
	let entregues = 0;
	for (const userId of para) {
		const s = obterSorteio(id);
		if (!s?.premio) break;
		const linhas = s.premio.porLinha ? s.premio.texto.split('\n').map((l) => l.trim()).filter(Boolean) : null;
		// Quem já tinha uma linha (entrega que falhou antes) recebe a mesma
		let linha = s.entregas[userId]?.linha;
		if (linhas && linha === undefined && (s.premio.usadas ?? 0) < linhas.length) linha = s.premio.usadas ?? 0;
		const premio = linhas ? (linha !== undefined ? linhas[linha] : undefined) : s.premio.texto;

		let motivo: string | undefined;
		let denovo = false;
		if (!premio) motivo = 'acabaram as linhas do prêmio';
		else {
			try {
				const usuario = await guild.client.users.fetch(userId);
				await usuario.send({ ...mensagemDoPremio(s, guild, premio), ...umaVezSo(codigoDe('premio', id, userId)) });
				entregues++;
			} catch (e) {
				motivo = explicarErro(e);
				denovo = falhaPassageira(e);
			}
		}
		atualizarSorteio(id, (x) => {
			x.entregas[userId] = { ok: !motivo, ...(linha !== undefined ? { linha } : {}), ...(motivo ? { motivo } : {}), ...(denovo ? { denovo } : {}) };
			if (x.premio && linhas && linha !== undefined) x.premio.usadas = Math.max(x.premio.usadas ?? 0, linha + 1);
		});
		// O que vou tentar de novo sozinho ainda não é um problema para a equipe
		if (motivo && !denovo) void registrarEvento(guild, 'sorteios.premio', { cor: COR_DO_LOG.ruim, linhas: [['Sorteio', escrito(s.titulo)], ['Ganhador', `<@${userId}>`], ['Motivo', motivo], ['O que fazer', 'Sorteios → Gerenciar → Reenviar prêmios']] });
	}
	return entregues;
}

async function anunciar(s: Sorteio, guild: Guild, novos: string[], outro: boolean) {
	const canal = canalDeTexto(guild, s.canalId);
	if (!canal) return;
	const mensagem = {
		...mensagemDoResultado(s, novos, outro),
		...(s.mensagemId ? { reply: { messageReference: s.mensagemId, failIfNotExists: false } } : {}),
	};
	await mandar(canal, mensagem, { codigo: codigoDe('sorteio', s.id, outro, ...novos), vezes: 1 });
}

/** O Discord não respondeu: o sorteio continua aberto (sem aceitar mais gente) e tento de novo. */
function adiar(id: string, e: unknown): string {
	const motivo = explicarErro(e);
	const s = atualizarSorteio(id, (x) => {
		const vezes = (x.adiado?.vezes ?? 0) + 1;
		x.adiado = { vezes, motivo, ate: Date.now() + esperaDaTentativa(vezes) };
	});
	console.warn(`⚠️ O Discord não respondeu ao escolher os ganhadores de "${s?.titulo ?? id}" (${motivo}). Ninguém foi eliminado; tento de novo.`);
	return motivo;
}

/** Encerra o sorteio agora: sorteia, atualiza a mensagem, anuncia e entrega os prêmios. */
export async function encerrarSorteio(id: string): Promise<{ ok: true; ganhadores: string[] } | { erro: string }> {
	const s = obterSorteio(id);
	if (!s || s.status !== 'ativo') return { erro: 'esse sorteio não está acontecendo' };
	if (encerrando.has(id)) return { erro: 'esse sorteio já está sendo encerrado' };
	const guild = servidorPronto(cliente, s.guildId);
	if (!guild) return { erro: 'não estou nesse servidor agora' };

	encerrando.add(id);
	try {
		// Fecha as entradas antes de esperar qualquer coisa (quem entrasse agora não concorreria)
		if (s.terminaEm === null || s.terminaEm > Date.now()) atualizarSorteio(id, (x) => (x.terminaEm = Date.now()));
		let ganhadores: string[];
		try {
			ganhadores = await sortear(guild, s, s.vencedores);
		} catch (e) {
			return { erro: `o Discord não respondeu agora (${adiar(id, e)}); ninguém foi eliminado e eu tento de novo sozinho daqui a pouco` };
		}
		// Cancelado (ou apagado) pela equipe enquanto eu escolhia: a decisão dela vale
		const atual = obterSorteio(id);
		if (!atual) return { erro: 'o sorteio foi apagado' };
		if (atual.status !== 'ativo') return { erro: 'esse sorteio não está mais acontecendo' };
		const encerrado = atualizarSorteio(id, (x) => {
			x.status = 'encerrado';
			x.ganhadores = ganhadores;
			x.encerradoEm = Date.now();
			x.adiado = null;
			x.aConcluir = { anunciar: ganhadores, outro: false, vezes: 0, ate: Date.now() };
		})!;
		contarSorteioRealizado(s.guildId, totalDeParticipantes(encerrado));
		void registrarEvento(guild, 'sorteios.encerrado', {
			cor: ganhadores.length ? COR_DO_LOG.bom : COR_DO_LOG.neutro,
			por: quemFez(),
			linhas: [['Prêmio', escrito(s.titulo)], ['Ganhadores', ganhadores.map((g) => `<@${g}>`).join(' ') || 'ninguém'], ['Participantes', totalDeParticipantes(encerrado)], ['Canal', s.canalId && `<#${s.canalId}>`]],
		});
		console.log(`Sorteio "${s.titulo}" encerrado em "${guild.name}": ${ganhadores.length} ganhador(es) de ${totalDeParticipantes(encerrado)} participante(s).`);
		await concluir(id, guild);
		return { ok: true, ganhadores };
	} finally {
		encerrando.delete(id);
		reprogramarSorteios();
	}
}

/**
 * Depois de escolhidos os ganhadores: atualiza a mensagem, conta o resultado no canal e entrega os
 * prêmios. O que já foi feito fica salvo, então um reinício no meio continua sem repetir. Se o
 * Discord falhar, tento de novo mais tarde; se for um "não pode" (sem permissão, canal apagado),
 * repetir não adianta: sigo para as entregas.
 */
async function concluir(id: string, guild: Guild): Promise<void> {
	const s = obterSorteio(id);
	if (!s?.aConcluir) return;
	const { anunciar: novos, outro } = s.aConcluir;
	let falhou = false;
	if (novos) {
		try {
			// Primeiro a mensagem do sorteio: ela não pode ficar com o botão "Participar"
			await insistir(() => atualizarMensagem(s, guild), 1).catch((e) => {
				if (falhaPassageira(e)) throw e;
				console.warn(`Não consegui atualizar a mensagem do sorteio ${id}:`, explicarErro(e));
			});
			await anunciar(s, guild, novos, outro);
		} catch (e) {
			console.warn(`Não consegui anunciar o resultado do sorteio ${id}:`, explicarErro(e));
			falhou = falhaPassageira(e);
		}
		if (!falhou) atualizarSorteio(id, (x) => (x.aConcluir ? (x.aConcluir.anunciar = null) : undefined));
	}
	// Quem ainda não teve uma tentativa, ou teve uma que falhou por instabilidade (a DM fechada fica no
	// painel, em "Reenviar prêmios")
	const falta = (g: string) => {
		const e = obterSorteio(id)?.entregas[g];
		return !e || !!e.denovo;
	};
	if (s.premio) {
		await entregarPremios(id, guild, s.ganhadores.filter(falta));
		falhou ||= s.ganhadores.some(falta);
	}
	atualizarSorteio(id, (x) => {
		if (!x.aConcluir) return;
		const vezes = x.aConcluir.vezes + 1;
		x.aConcluir = !falhou || vezes > MAX_CONCLUIR ? null : { ...x.aConcluir, vezes, ate: Date.now() + esperaDaTentativa(vezes) };
	});
}

/** Continua um sorteio que terminou sem contar o resultado (o bot reiniciou no meio ou o Discord falhou). */
async function retomarConclusao(id: string): Promise<void> {
	const s = obterSorteio(id);
	if (s?.status !== 'encerrado' || !s.aConcluir || encerrando.has(id)) return;
	const guild = servidorPronto(cliente, s.guildId);
	if (!guild) return;
	encerrando.add(id);
	try {
		await concluir(id, guild);
	} finally {
		encerrando.delete(id);
		reprogramarSorteios();
	}
}

/** Sorteia mais um ganhador (sem repetir quem já ganhou), anuncia e entrega o prêmio. */
export async function sortearOutro(id: string, guild: Guild): Promise<{ ok: true; ganhador: string | null } | { erro: string }> {
	const s = obterSorteio(id, guild.id);
	if (!s || s.status !== 'encerrado') return { erro: 'esse sorteio ainda não terminou' };
	if (encerrando.has(id)) return { erro: 'espere o sorteio terminar de ser encerrado' };
	encerrando.add(id);
	try {
		let ganhador: string | undefined;
		try {
			[ganhador] = await sortear(guild, s, 1, new Set(s.ganhadores));
		} catch (e) {
			return { erro: `o Discord não respondeu agora (${explicarErro(e)}); tente de novo daqui a pouco` };
		}
		if (!ganhador) return { ok: true, ganhador: null };
		const novo = ganhador;
		const atualizado = atualizarSorteio(id, (x) => {
			x.ganhadores.push(novo);
			// Se o resultado do sorteio ainda não tinha saído no canal, os dois vão na mesma mensagem
			const pendentes = x.aConcluir?.anunciar;
			x.aConcluir = { anunciar: pendentes ? [...pendentes, novo] : [novo], outro: !pendentes, vezes: 0, ate: Date.now() };
		});
		if (!atualizado) return { erro: 'o sorteio foi apagado' };
		void registrarEvento(guild, 'sorteios.outro', { por: quemFez(), linhas: [['Prêmio', escrito(s.titulo)], ['Novo ganhador', `<@${novo}>`]] });
		await concluir(id, guild);
		return { ok: true, ganhador };
	} finally {
		encerrando.delete(id);
		reprogramarSorteios();
	}
}
