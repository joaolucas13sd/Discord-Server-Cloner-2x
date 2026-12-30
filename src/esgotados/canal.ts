import { ButtonStyle, MessageFlags, PermissionFlagsBits, type Guild, type MessageCreateOptions } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { icone } from '../emojis';
import { canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { CanalAutomatico } from '../registro/registro';
import { permissoesFaltando, problemaDaMencao, problemaDoCanal } from '../util/canais';
import { acharNoCanal, codigoDe, comVersaoSimples, esperaDaTentativa, falhaPassageira, mandar, sumiu } from '../util/discord';
import { plural, segundos } from '../util/texto';
import { botao, canalDeTexto, container, linha, separador, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerConfig, mudarAlerta, mudarConfig, verAlertas, type Alerta, type ConfigEsgotados } from './dados';
import { ID_ESG } from './ids';

/** O canal privado dos alertas: uma mensagem por esgotamento, que muda sozinha quando o item é reposto. */

export const CANAL: CanalAutomatico = { nome: 'logs-estoque', emoji: '📦', quemVe: 'administradores', funcao: 'esgotados' };

/** O que impede de escrever no canal agora (null = nada). */
export function problemaDoCanalDosAlertas(guild: Guild): string | null {
	const { canalId } = lerConfig(guild.id);
	const canal = canalDeTexto(guild, canalId);
	return (
		problemaDoCanal(guild, canalId, { escolher: 'escolher o canal dos alertas' }) ??
		(canal && canalPublico(guild, canal) ? 'todo mundo do servidor vê esse canal, e os alertas são só da administração: tire a permissão Ver canal de @everyone e dos cargos de membro, ou escolha outro' : null)
	);
}

/** Por que a menção escolhida não avisaria ninguém (null = avisa, ou ninguém é marcado). */
export function problemaDeMarcar(guild: Guild): string | null {
	const { todos, cargoId, canalId } = lerConfig(guild.id);
	const canal = canalDeTexto(guild, canalId);
	const eu = guild.members.me;
	const semTodos = todos && eu && (canal ? permissoesFaltando(guild, canal, ['MentionEveryone']).length > 0 : !eu.permissions.has(PermissionFlagsBits.MentionEveryone));
	return semTodos ? 'a marcação de @everyone não avisa ninguém: me dê a permissão **Mencionar @everyone, @here e todos os cargos** no canal' : problemaDaMencao(guild, cargoId, canalId);
}

// ---------- A mensagem ----------

/** Um texto que só esta mensagem tem: é por ele que acho a que já saiu. */
const marcaDe = (a: Pick<Alerta, 'id'>) => `Alerta ${a.id}`;
export const unidades = (n: number) => plural(n, 'unidade', 'unidades');
export const nomeCompleto = (a: Pick<Alerta, 'produto' | 'campo'>) => escrito(`${a.produto}${a.campo ? ` - ${a.campo}` : ''}`, 300);

export function mensagemDoAlerta(a: Alerta, c: Pick<ConfigEsgotados, 'todos' | 'cargoId'>, { teste = false } = {}): { completa: MessageCreateOptions; simples: () => MessageCreateOptions } {
	const r = a.reposto;
	const quando = (ms: number) => `<t:${segundos(ms)}:f> (<t:${segundos(ms)}:R>)`;
	const marcar = r || teste ? [] : [...(c.todos ? ['@everyone'] : []), ...(c.cargoId ? [`<@&${c.cargoId}>`] : [])];
	const montar = (rico: boolean): MessageCreateOptions => ({
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: marcar.length && c.todos ? ['everyone'] : [], ...(marcar.length && c.cargoId ? { roles: [c.cargoId] } : {}) },
		components: [
			...(marcar.length ? [texto(marcar.join(' '))] : []),
			container(
				[
					texto(
						r
							? `## ${rico ? icone('repetir') : '🔄'} Estoque reposto\nO estoque do produto **${nomeCompleto(a)}** tinha acabado, e já foi reposto.`
							: `## ${rico ? icone('repetir') : '🔄'} Alerta de estoque!\nO estoque do produto **${nomeCompleto(a)}** acabou!`,
					),
					separador(),
					texto(
						[
							`**Produto**\n${escrito(a.produto, 200)}`,
							`**Campo**\n${a.campo ? escrito(a.campo, 200) : 'Produto sem variações'}`,
							`**Estoque anterior**\n${a.antes === null ? 'Não informado pela loja' : unidades(a.antes)}`,
							...(r
								? [`**Reposto**\n${r.qtd === null ? 'Voltou a ter estoque e acabou de novo: veja o alerta mais recente' : `${unidades(r.qtd)} em ${quando(r.em)}${r.por ? ` · por <@${r.por}>` : ''}`}`, `**Tinha acabado**\n${quando(a.em)}`]
								: [`**Estoque atual**\n${unidades(0)}`, `**Horário**\n${quando(a.em)}`]),
						].join('\n\n'),
					),
					separador(),
					linha(botao(`${ID_ESG.editar}:${a.item}`, 'Editar estoque', { estilo: ButtonStyle.Primary, emoji: rico ? icone('pacote') : '📦', desativado: teste })),
					texto(teste ? '-# Isto é só um teste do painel, com um produto de exemplo.' : `-# ${marcaDe(a)}`),
				],
				r ? COR_DO_LOG.bom : COR_DO_LOG.ruim,
			),
		],
	});
	return { completa: montar(true), simples: () => montar(false) };
}

export async function mandarExemplo(guild: Guild): Promise<void> {
	const c = lerConfig(guild.id);
	const m = mensagemDoAlerta({ id: 'exemplo', item: 'exemplo', produto: 'Produto de exemplo', campo: '(🟣) Variação de exemplo', antes: 1, em: Date.now() }, c, { teste: true });
	await comVersaoSimples(m.completa, m.simples, (x) => canalDeTexto(guild, c.canalId)!.send(x));
}

// ---------- A fila ----------

const falhas = new Map<string, { vezes: number; proxima: number }>();
/** Tentar agora, sem esperar a próxima vez. */
export const postarJa = (guildId: string) => void falhas.delete(guildId);
/** Mais que isto de uma vez (a loja inteira zerada) sai em levas, para não segurar o canal. */
const POR_VEZ = 10;

/** Manda os alertas que esperam, em ordem, e mostra as reposições nos que já saíram. Se o canal falhar, para ali e tenta de novo mais tarde. */
export async function postarAlertas(guild: Guild): Promise<void> {
	const f = falhas.get(guild.id);
	if (f && Date.now() < f.proxima) return;
	const anotar = (motivo: string | null) => {
		if (motivo) falhas.set(guild.id, { vezes: (f?.vezes ?? 0) + 1, proxima: Date.now() + esperaDaTentativa((f?.vezes ?? 0) + 1) });
		else postarJa(guild.id);
		if ((lerConfig(guild.id).erroDoCanal?.motivo ?? null) === motivo) return;
		mudarConfig(guild.id, (c) => void (c.erroDoCanal = motivo ? { em: Date.now(), motivo } : null));
		if (motivo) console.warn(`📦 Alertas de estoque: não consigo escrever no canal: ${motivo}`);
		void registrarEvento(guild, 'esgotados.falha', motivo ? { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] } : { titulo: 'O canal dos alertas de estoque voltou a funcionar', cor: COR_DO_LOG.bom });
	};
	const pendentes = verAlertas(guild.id).lista.filter((a) => !a.mensagem || a.atualizar);
	for (const { id } of pendentes.slice(0, POR_VEZ)) {
		const c = lerConfig(guild.id);
		if (!c.ativo) return;
		const a = verAlertas(guild.id).lista.find((x) => x.id === id);
		if (!a) continue;
		const versao = a.reposto?.em;
		try {
			if (!a.mensagem) {
				const problema = problemaDoCanalDosAlertas(guild);
				if (problema) return anotar(problema);
				const canal = canalDeTexto(guild, c.canalId)!;
				// Anoto antes de mandar: se eu cair agora, a próxima vez procura no canal antes de repetir
				const { desde } = a;
				mudarAlerta(guild.id, id, (x) => void (x.desde ??= Date.now()));
				if (problemaAoSalvar()) return anotar('não consigo gravar no disco: não posto assim, para não repetir depois');
				const m = mensagemDoAlerta(a, c);
				const saiu = (desde && (await acharNoCanal(canal, marcaDe(a)))) || (await comVersaoSimples(m.completa, m.simples, (x) => mandar(canal, x, { codigo: codigoDe('esgotado', guild.id, id), vezes: 0 }))).id;
				mudarAlerta(guild.id, id, (x) => {
					x.mensagem = { canal: canal.id, id: saiu };
					// Reposto enquanto eu mandava: a mensagem ainda mostra o alerta
					if (x.reposto?.em === versao && !desde) delete x.atualizar;
				});
			} else {
				const canal = canalDeTexto(guild, a.mensagem.canal);
				const m = mensagemDoAlerta(a, c);
				if (canal) await comVersaoSimples(m.completa, m.simples, (x) => canal.messages.edit(a.mensagem!.id, { components: x.components, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } })).catch((e: unknown) => {
					// Apagaram a mensagem (ou o canal): não há o que mudar
					if (!sumiu(e)) throw e;
				});
				mudarAlerta(guild.id, id, (x) => void (x.reposto?.em === versao && delete x.atualizar));
			}
		} catch (e) {
			return anotar(falhaPassageira(e) ? `o Discord não respondeu (${explicarErro(e)})` : explicarErro(e));
		}
	}
	anotar(null);
}
