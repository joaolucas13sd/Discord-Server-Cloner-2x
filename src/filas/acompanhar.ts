import { ButtonStyle, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { registrarNegado } from '../logs/negado';
import { ID_PAINEL } from '../painel/ids';
import { ruim, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, container, linha, lista, mostrar, opcao, painel, separador, texto, type Interacao, type Painel } from '../util/ui';
import { bancoDa } from './banco';
import { podeCuidar, podeEntregar } from './equipe';
import type { Fila } from './fila';
import { ID_FILAS } from './ids';
import { resumoDaFila } from './painel';
import { FILTROS, contar, ehFiltro, type Contas, type Filtro } from './pedidos';
import { filasDe, numerosDaFila, painelFila } from './telas';
import { FILAS } from './todas';

/** As filas uma ao lado da outra (/painel → Filas de entrega): quantos pedidos cada uma tem, e o caminho para a lista de qualquer uma. Cada pessoa só vê as filas em que entrega. */

const CONTA: Partial<Record<Filtro, (c: Contas) => number>> = {
	fila: (c) => c.aguardando + c.em_atendimento + c.em_entrega + c.problema,
	andamento: (c) => c.em_atendimento + c.em_entrega,
	problema: (c) => c.problema,
	entregues: (c) => c.entregue,
	cancelados: (c) => c.cancelado,
};

/** "Discord Nitro: todos os pendentes (3)". */
function opcoesDa(f: Fila, guildId: string) {
	const contas = contar(f, guildId);
	return Object.entries(CONTA).map(([filtro, conta]) => opcao(`${f.id}:${filtro}`, `${f.curto}: ${FILTROS[filtro as Filtro].nome.toLowerCase()} (${conta(contas)})`, { emoji: icone(f.icone) }));
}

export function painelDasFilas(member: GuildMember): Painel {
	const { id } = member.guild;
	const filas = filasDe(member);
	const abertas = filas.filter((f) => !bancoDa(f).problema());
	return painel(
		container([
			texto(`## ${icone('painel')} FILAS DE ENTREGA\n-# Cada fila tem os próprios pedidos, canais e entregadores.`),
			...filas.flatMap((f) => [separador(), texto([`### ${icone(f.icone)} ${f.curto} · ${resumoDaFila(f, id)}`, ...(abertas.includes(f) ? [numerosDaFila(f, id)] : [])].join('\n'))]),
		]),
		...(abertas.length ? [linha(lista(ID_FILAS.abrir, ...abertas.flatMap((f) => opcoesDa(f, id))).setPlaceholder('Abrir os pedidos'))] : []),
		linha(
			...abertas.map((f) => botao(`${f.equipe.fila}:fila:0`, f.curto, { estilo: ButtonStyle.Primary, emoji: icone(f.icone) })),
			botao(ID_FILAS.inicio, 'Atualizar', { emoji: icone('repetir') }),
			...(filas.some((f) => podeCuidar(f, member)) ? [voltarPara(ID_PAINEL.inicio)] : []),
		),
	);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('filas:')) return false;
	const [qual, filtro = ''] = i.isStringSelectMenu() ? i.values[0].split(':') : [];
	const f = FILAS.find((x) => x.id === qual);
	if (f ? !podeEntregar(f, i.member, i.memberPermissions) : !filasDe(i.member).length) {
		registrarNegado(i, 'as filas de entrega');
		await i.reply({ ...painel(container([texto(ruim('só os entregadores autorizados abrem as filas de entrega'))])), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	await mostrar(i, f && !bancoDa(f).problema() ? painelFila(f, i.member, ehFiltro(filtro) ? filtro : 'fila') : painelDasFilas(i.member));
	return true;
}
