import { randomInt } from 'node:crypto';
import type { Client, Guild } from 'discord.js';
import { atualizarSorteio, contarSorteioRealizado, listarSorteios, obterSorteio } from '../armazenamento';
import type { Sorteio } from '../tipos';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { mensagemDoPremio, mensagemDoResultado, mensagemDoSorteio, totalDeParticipantes } from './mensagem';

/**
 * Encerra os sorteios na hora certa, sorteia quem ganhou e entrega os prêmios na DM.
 * Tudo fica salvo em data/dados.json: se o bot estiver desligado na hora, ele encerra quando voltar.
 */

/** Olha os sorteios pelo menos a cada hora (e exatamente na hora do próximo fim). */
const INTERVALO_MAXIMO = 60 * 60_000;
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
		if (s.status === 'ativo' && s.terminaEm !== null && !encerrando.has(s.id)) proximo = Math.min(proximo, s.terminaEm);
	}
	relogio = setTimeout(verificar, Math.max(proximo - agora + 50, 250));
}

function verificar() {
	const agora = Date.now();
	for (const s of listarSorteios()) {
		if (s.status === 'ativo' && s.terminaEm !== null && s.terminaEm <= agora && !encerrando.has(s.id)) void encerrarSorteio(s.id);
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

/** Atualiza o número de participantes daqui a pouco (junta vários cliques numa edição só). */
export function atualizarMensagemEmBreve(id: string, guild: Guild) {
	if (atualizacoes.has(id)) return;
	atualizacoes.set(
		id,
		setTimeout(() => {
			atualizacoes.delete(id);
			const s = obterSorteio(id);
			if (s?.status === 'ativo') {
				atualizarMensagem(s, guild).catch((e) => console.warn(`Não consegui atualizar o sorteio ${id}:`, e instanceof Error ? e.message : e));
			}
		}, ESPERA_ATUALIZAR),
	);
}

// ---------- Sorteio ----------

/**
 * Sorteia até `quantos` ganhadores. Quem tem 2 entradas tem o dobro de chance. Quem saiu do
 * servidor ou perdeu o cargo que permitia participar é pulado (e outra pessoa é sorteada).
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
		const membro = await guild.members.fetch(escolhido.id).catch(() => null);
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
		if (!premio) motivo = 'acabaram as linhas do prêmio';
		else {
			try {
				const usuario = await guild.client.users.fetch(userId);
				await usuario.send(mensagemDoPremio(s, guild, premio));
				entregues++;
			} catch (e) {
				motivo = explicarErro(e);
			}
		}
		atualizarSorteio(id, (x) => {
			x.entregas[userId] = { ok: !motivo, ...(linha !== undefined ? { linha } : {}), ...(motivo ? { motivo } : {}) };
			if (x.premio && linhas && linha !== undefined) x.premio.usadas = Math.max(x.premio.usadas ?? 0, linha + 1);
		});
	}
	return entregues;
}

async function anunciar(s: Sorteio, guild: Guild, novos: string[], outro: boolean) {
	const canal = canalDeTexto(guild, s.canalId);
	if (!canal) return;
	await canal.send({
		...mensagemDoResultado(s, novos, outro),
		...(s.mensagemId ? { reply: { messageReference: s.mensagemId, failIfNotExists: false } } : {}),
	});
}

/** Encerra o sorteio agora: sorteia, atualiza a mensagem, anuncia e entrega os prêmios. */
export async function encerrarSorteio(id: string): Promise<{ ok: true; ganhadores: string[] } | { erro: string }> {
	const s = obterSorteio(id);
	if (!s || s.status !== 'ativo') return { erro: 'esse sorteio não está acontecendo' };
	if (encerrando.has(id)) return { erro: 'esse sorteio já está sendo encerrado' };
	const guild = cliente?.guilds.cache.get(s.guildId);
	if (!guild) return { erro: 'não estou mais nesse servidor' };

	encerrando.add(id);
	try {
		const ganhadores = await sortear(guild, s, s.vencedores);
		const encerrado = atualizarSorteio(id, (x) => {
			x.status = 'encerrado';
			x.ganhadores = ganhadores;
			x.encerradoEm = Date.now();
		});
		if (!encerrado) return { erro: 'o sorteio foi apagado' };
		contarSorteioRealizado(s.guildId, totalDeParticipantes(encerrado));
		console.log(`Sorteio "${s.titulo}" encerrado em "${guild.name}": ${ganhadores.length} ganhador(es) de ${totalDeParticipantes(encerrado)} participante(s).`);

		await atualizarMensagem(encerrado, guild).catch((e) => console.warn('Não consegui atualizar a mensagem do sorteio:', e instanceof Error ? e.message : e));
		await anunciar(encerrado, guild, ganhadores, false).catch((e) => console.warn('Não consegui anunciar o resultado do sorteio:', e instanceof Error ? e.message : e));
		if (encerrado.premio && ganhadores.length) await entregarPremios(id, guild, ganhadores);
		return { ok: true, ganhadores };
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
		const [ganhador] = await sortear(guild, s, 1, new Set(s.ganhadores));
		if (!ganhador) return { ok: true, ganhador: null };
		const atualizado = atualizarSorteio(id, (x) => {
			x.ganhadores.push(ganhador);
		});
		if (!atualizado) return { erro: 'o sorteio foi apagado' };
		await atualizarMensagem(atualizado, guild).catch(() => {});
		await anunciar(atualizado, guild, [ganhador], true).catch((e) => console.warn('Não consegui anunciar o novo ganhador:', e instanceof Error ? e.message : e));
		if (atualizado.premio) await entregarPremios(id, guild, [ganhador]);
		return { ok: true, ganhador };
	} finally {
		encerrando.delete(id);
	}
}
