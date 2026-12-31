import type { Guild } from 'discord.js';
import { atualizarSorteio, obterSorteio } from '../armazenamento';
import { premioDoEstoque } from '../entregas/comando';
import type { EntregaPremio, Sorteio } from '../tipos';
import { codigoDe, esperaDaTentativa } from '../util/discord';
import { mandarDm } from '../util/dm';
import { buscarUsuario } from '../util/membros';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import {
	avisoFalhou,
	avisoPendente,
	avisoSaiu,
	avisosDe,
	comeceiAviso,
	comecarEntrega,
	definirMetodo,
	falhouEntrega,
	foiEntregue,
	verValidacao,
	type Validacao,
} from './validacao';
import { dmDoAviso, dmDoPremio, marcaDoAviso, marcaDoPremio } from './validacao-mensagens';

/**
 * A entrega de um prêmio aprovado, pelos caminhos que já existem: o texto do prêmio na DM, uma unidade do estoque da loja
 * (o mesmo do /entregar) ou a equipe. Tudo de um ganhador passa por `resolver`, uma vez de cada, e só o que está
 * "aprovada" no banco anda.
 */

const MAX_TENTATIVAS = 8;

export interface Resultado {
	texto: string;
	/** O que saiu do estoque e não chegou nem voltou: só quem aprovou vê. */
	sobra?: string[];
}

// ---------- As DMs ----------

async function mandarAvisos(guild: Guild, id: number): Promise<void> {
	for (const n of avisosDe(id)) {
		const a = avisoPendente(n);
		const v = verValidacao(id, guild.id);
		if (!a || !v) continue;
		// Gravo antes de mandar: se eu cair no meio, procuro na DM em vez de repetir
		comeceiAviso(n);
		const r = await mandarDm(guild.client, guild, v.pessoa, dmDoAviso(guild, a, v, obterSorteio(v.sorteio, guild.id) ?? null), { codigo: codigoDe('sorteio-aviso', guild.id, n), marca: marcaDoAviso(n), desde: a.comecou ?? undefined });
		if (r.ok) avisoSaiu(n);
		else avisoFalhou(guild, a, v, r.motivo, r.tipo === 'passageira' && a.vezes + 1 < MAX_TENTATIVAS ? Date.now() + esperaDaTentativa(a.vezes + 1) : null);
	}
}

// ---------- O prêmio ----------

const anotarNoSorteio = (v: Validacao, e: EntregaPremio) =>
	atualizarSorteio(v.sorteio, (s) => {
		const { linha } = s.entregas[v.pessoa] ?? {};
		s.entregas[v.pessoa] = { ...(linha !== undefined ? { linha } : {}), ...e };
	});

/** O texto que esta pessoa recebe. Num prêmio por linha, reservo a dela antes de mandar: ninguém mais a recebe. */
function textoDoPremio(s: Sorteio, pessoa: string): string | undefined {
	if (!s.premio?.porLinha) return s.premio?.texto;
	const linhas = s.premio.texto.split('\n').map((l) => l.trim()).filter(Boolean);
	const jaTem = s.entregas[pessoa]?.linha;
	const linha = jaTem ?? s.premio.usadas ?? 0;
	if (linha >= linhas.length) return undefined;
	if (jaTem === undefined)
		atualizarSorteio(s.id, (x) => {
			x.entregas[pessoa] = { ok: false, linha, motivo: 'esperando a entrega' };
			if (x.premio) x.premio.usadas = Math.max(x.premio.usadas ?? 0, linha + 1);
		});
	return linhas[linha];
}

function falhou(guild: Guild, v: Validacao, motivo: string, proxima: number | null = null): Resultado {
	falhouEntrega(guild, v, motivo, proxima);
	anotarNoSorteio(v, { ok: false, motivo });
	return { texto: `A prova foi aprovada, mas o prêmio **não chegou**: ${motivo}. ${proxima ? 'Tento de novo sozinho daqui a pouco.' : 'Resolva e toque em **Tentar de novo** no cartão.'}` };
}
function chegou(guild: Guild, v: Validacao): Resultado {
	anotarNoSorteio(v, { ok: true });
	foiEntregue(guild, v, null);
	return { texto: `Prêmio entregue na DM de <@${v.pessoa}>.` };
}

async function peloTexto(guild: Guild, v: Validacao, s: Sorteio): Promise<Resultado> {
	const premio = textoDoPremio(s, v.pessoa);
	if (!premio) return falhou(guild, v, 'acabaram as linhas do prêmio deste sorteio');
	comecarEntrega(v.id);
	const r = await mandarDm(guild.client, guild, v.pessoa, dmDoPremio(guild, v, s, premio), { codigo: codigoDe('premio', s.id, v.pessoa), marca: marcaDoPremio(v.id), desde: v.comecou ?? undefined });
	if (r.ok) return chegou(guild, v);
	return falhou(guild, v, r.motivo, r.tipo === 'passageira' && v.vezes + 1 < MAX_TENTATIVAS ? Date.now() + esperaDaTentativa(v.vezes + 1) : null);
}

/** Tirar do estoque não se repete sozinho: se algo ficou no meio, quem decide é a equipe. */
async function peloEstoque(guild: Guild, v: Validacao, entregar: () => Promise<{ ok: boolean; texto: string; sobra?: string[] }>): Promise<Resultado> {
	comecarEntrega(v.id);
	const r = await entregar();
	if (r.ok) return chegou(guild, v);
	const nada = falhou(guild, v, r.texto.replace(/[.\s]+$/, ''));
	return { ...nada, ...(r.sobra ? { sobra: r.sobra } : {}) };
}

/**
 * Faz o que falta para este ganhador: as DMs e, se a prova foi aprovada, a entrega. `mao` = alguém acabou de aprovar (ou
 * de pedir para tentar de novo): só assim tiro algo do estoque.
 */
export const resolver = (guild: Guild, id: number, mao = false): Promise<Resultado | null> =>
	comTrava(`validacao:${guild.id}:${id}`, async () => {
		let v = verValidacao(id, guild.id);
		// Só `decidir` escreve "aprovada", e sempre com quem aprovou
		if (v?.estado !== 'aprovada' || !v.quem || v.quem === v.pessoa || v.metodo === 'equipe') {
			await mandarAvisos(guild, id);
			return null;
		}
		if (v.proxima > Date.now()) return null;
		const s = obterSorteio(v.sorteio, guild.id);
		if (!s) return falhou(guild, v, 'o sorteio foi apagado, e o prêmio com ele');
		if (s.entregas[v.pessoa]?.ok) return chegou(guild, v);
		const produto = s.produto?.doEstoque ? s.produto : null;
		let doEstoque: Awaited<ReturnType<typeof premioDoEstoque>> | null = null;
		if (!v.metodo) {
			if (s.premio && !s.diario) definirMetodo(v, 'dm');
			else if (!produto) definirMetodo(v, 'equipe');
			else {
				try {
					const usuario = await buscarUsuario(guild.client, v.pessoa);
					if (!usuario) return falhou(guild, v, 'a conta do Discord não existe mais');
					doEstoque = await premioDoEstoque(guild, v.quem, produto.id, produto.campoId, usuario);
				} catch (e) {
					return falhou(guild, v, `não consegui ver o estoque da loja: ${explicarErro(e)}`);
				}
				if ('equipe' in doEstoque) definirMetodo(v, 'equipe', doEstoque.equipe);
				else definirMetodo(v, 'estoque');
			}
			v = verValidacao(id, guild.id)!;
		}
		await mandarAvisos(guild, id);
		// A espera pelo Discord pode ter deixado tempo para alguém apagar o sorteio
		if (verValidacao(id)?.estado !== 'aprovada') return { texto: 'O sorteio foi apagado antes da entrega. Nada foi enviado.' };
		if (v.metodo === 'equipe') return { texto: `Prova aprovada. **A equipe entrega este prêmio**${v.erro ? ` (${v.erro})` : ''}: depois de entregar, toque em **Marcar como entregue** no cartão.` };
		if (v.metodo === 'dm') return peloTexto(guild, v, s);
		if (!mao || v.comecou || !doEstoque || 'equipe' in doEstoque)
			return falhou(guild, v, v.comecou ? 'eu reiniciei no meio da entrega. Confira na DM e no estoque da loja se ela saiu antes de tentar de novo' : 'eu reiniciei antes de tirar o prêmio do estoque');
		return peloEstoque(guild, v, doEstoque.entregar);
	});

