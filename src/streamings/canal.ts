import { MessageFlags, type Guild, type MessageCreateOptions } from 'discord.js';
import { canalPublico } from '../encomendas/canal';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import type { CanalAutomatico } from '../registro/registro';
import { problemaDoCanal } from '../util/canais';
import { comVersaoSimples, mandar } from '../util/discord';
import { comTrava } from '../util/trava';
import { segundos } from '../util/texto';
import { botao, botaoLink, canalDeTexto, container, emCodigo, linha, separador, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { DIA, SITUACOES, clienteDa, codigoDa, emData, lerConfig, mudarConfig, mudarDados, nomeDa, situacaoDa, verAssinatura, verDados, type Assinatura, type Registro, type TipoDeRegistro } from './dados';
import { ID_STM } from './ids';

/** O canal privado da equipe: cada assinatura nova, renovação, vencimento, falha e cancelamento. O que não saiu espera no disco. */

export const CANAL: CanalAutomatico = { nome: 'admin-streamings', emoji: '📺', quemVe: 'administradores' };

/** O que impede de escrever no canal agora (null = nada). Os cartões têm o e-mail do cliente: só em canal privado. */
export function problemaDoCanalDaEquipe(guild: Guild): string | null {
	const { canalId } = lerConfig(guild.id);
	const canal = canalDeTexto(guild, canalId);
	return (
		problemaDoCanal(guild, canalId, { escolher: 'escolher o canal da equipe' }) ??
		(canal && canalPublico(guild, canal) ? 'todo mundo do servidor vê esse canal, e os avisos têm o e-mail do cliente: tire a permissão Ver canal de @everyone e dos cargos de membro, ou escolha outro' : null)
	);
}

const TITULOS: Record<TipoDeRegistro, [titulo: string, cor: number]> = {
	nova: ['📥 NOVA ASSINATURA REGISTRADA', COR_DO_LOG.bom],
	renovada: ['🔄 ASSINATURA RENOVADA', COR_DO_LOG.neutro],
	vencida: ['🔴 ASSINATURA VENCIDA', COR_DO_LOG.ruim],
	falha: ['⚠️ O CLIENTE NÃO RECEBEU O AVISO', COR_DO_LOG.atencao],
	cancelada: ['⚫ ASSINATURA CANCELADA', COR_DO_LOG.ruim],
	alterada: ['📅 VENCIMENTO ALTERADO', COR_DO_LOG.atencao],
	pedido: ['🙋 O CLIENTE PEDIU RENOVAÇÃO', COR_DO_LOG.atencao],
	reativada: ['🟢 ASSINATURA REATIVADA', COR_DO_LOG.bom],
};

/** Os dados da assinatura, iguais no canal e no painel. */
export function linhasDa(a: Readonly<Assinatura>): string[] {
	const { nome, email } = clienteDa(a);
	const pedidos = a.compras.filter((c) => c.pedido && !c.desfeita).map((c) => c.pedido!);
	return [
		`**Cliente:** ${a.pessoa ? `<@${a.pessoa}>` : 'sem Discord vinculado'}${nome ? ` · ${escrito(nome, 80)}` : ''}`,
		`**Produto:** ${escrito(nomeDa(a), 150)}`,
		`**ID do pedido:** ${pedidos.length ? emCodigo(pedidos.at(-1)!, 60) : 'adicionada pela equipe'}`,
		`**E-mail:** ${email ? emCodigo(email, 120) : 'não informado'}`,
		`**Início:** ${emData(a.inicio)}`,
		`**Vencimento:** ${emData(a.venc)}`,
		`**Duração:** ${Math.max(0, Math.round((a.venc - a.inicio) / DIA))} dias`,
		`**Status:** ${SITUACOES[situacaoDa(a)]}`,
	];
}

function cartao(a: Readonly<Assinatura>, r: Registro): { completa: MessageCreateOptions; simples: () => MessageCreateOptions } {
	const [titulo, cor] = TITULOS[r.tipo];
	const extras = [r.motivo && `**Motivo:** ${escrito(r.motivo, 300)}`, r.por && `**Por:** <@${r.por}>`].filter((x): x is string => !!x);
	const acoes = [
		botao(`${ID_STM.cartao}:${a.n}`, 'Ver assinatura', { emoji: icone('olho') }),
		...(r.tipo === 'renovada' && r.pedido ? [botao(`${ID_STM.separar}:${a.n}:${r.pedido}`, 'Não era renovação', { emoji: icone('repetir') })] : []),
		...(r.link ? [botaoLink('Ir para o ticket', r.link)] : []),
	];
	const fim = `-# ${codigoDa(a.n)} • <t:${segundos(r.em)}:f>`;
	const base = { flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
	return {
		completa: { ...base, components: [container([texto(`## ${titulo}`), separador(), texto([...linhasDa(a), ...extras].join('\n')), linha(...acoes), texto(fim)], cor)] },
		simples: () => ({ ...base, components: [container([texto(`## ${titulo}\n**Vencimento:** ${emData(a.venc)}\n${fim}\n-# O Discord não aceitou a mensagem completa. Veja com /streaming buscar.`)], cor)] }),
	};
}

const POR_VEZ = 15;
/** Posta o que está na fila, em ordem. Se o canal falhar, para ali e continua na próxima volta. */
export const postarFila = (guild: Guild): Promise<void> => comTrava(`streamings:${guild.id}`, () => postar(guild));
async function postar(guild: Guild): Promise<void> {
	const { fila } = verDados(guild.id);
	if (!fila.length) return;
	const anotarErro = (motivo: string | null) => {
		if ((lerConfig(guild.id).erroDoCanal?.motivo ?? null) === motivo) return;
		mudarConfig(guild.id, (c) => void (c.erroDoCanal = motivo ? { em: Date.now(), motivo } : null));
		if (motivo) console.warn(`Streamings: não consigo escrever no canal da equipe: ${motivo}`);
	};
	const problema = problemaDoCanalDaEquipe(guild);
	if (problema) return anotarErro(problema);
	const canal = canalDeTexto(guild, lerConfig(guild.id).canalId)!;
	for (const r of fila.slice(0, POR_VEZ)) {
		const a = verAssinatura(guild.id, r.n);
		if (a) {
			const m = cartao(a, r);
			try {
				await comVersaoSimples(m.completa, m.simples, (x) => mandar(canal, x, { codigo: `stm:${guild.id}:${r.id}`, vezes: 1 }));
			} catch (e) {
				return anotarErro(explicarErro(e));
			}
		}
		mudarDados(guild.id, (d) => void (d.fila = d.fila.filter((x) => x.id !== r.id)));
	}
	anotarErro(null);
}
