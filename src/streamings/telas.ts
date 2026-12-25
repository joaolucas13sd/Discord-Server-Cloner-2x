import { ButtonStyle, UserSelectMenuBuilder, type Guild } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { caber, plural, segundos, voltarPara } from '../util/texto';
import { botao, container, emCodigo, encurtar, linha, lista, opcao, painel, separador, texto, trecho, type Painel } from '../util/ui';
import { linhasDa } from './canal';
import { DIAS_PADRAO, SITUACOES, clienteDa, codigoDa, diasRestantes, emData, listar, nomeDa, situacaoDa, type Assinatura, type Situacao } from './dados';
import { ID_STM } from './ids';

/** As telas das assinaturas: a lista, uma assinatura e o histórico. Só aparecem para quem cuida dos streamings. */

const POR_PAGINA = 10;
/** Os filtros da lista; "p<Discord ID>" mostra as de um cliente. */
export const FILTROS: Record<string, { nome: string; serve(a: Readonly<Assinatura>, s: Situacao): boolean }> = {
	vigentes: { nome: 'Em andamento', serve: (_, s) => s !== 'vencida' && s !== 'cancelada' },
	proxima: { nome: 'Próximas do vencimento', serve: (_, s) => s === 'proxima' },
	vencida: { nome: 'Vencidas', serve: (_, s) => s === 'vencida' },
	renovada: { nome: 'Renovadas', serve: (_, s) => s === 'renovada' },
	cancelada: { nome: 'Canceladas', serve: (_, s) => s === 'cancelada' },
	pediu: { nome: 'Pediram renovação', serve: (a) => !!a.pediuEm },
	semdiscord: { nome: 'Sem Discord', serve: (a, s) => !a.pessoa && s !== 'vencida' && s !== 'cancelada' },
	todas: { nome: 'Todas', serve: () => true },
};

const quem = (guild: Guild, a: Readonly<Assinatura>) => (a.pessoa ? (guild.members.cache.get(a.pessoa)?.displayName ?? a.pessoa) : (clienteDa(a).nome ?? 'sem Discord'));
export const emUmaLinha = (guild: Guild, a: Readonly<Assinatura>) => encurtar(`${codigoDa(a.n)} · ${nomeDa(a)} · ${quem(guild, a)}`, 100);

const daLista = (a: Readonly<Assinatura>) => {
	const s = situacaoDa(a);
	const falta = diasRestantes(a.venc);
	return `**${codigoDa(a.n)}** · ${trecho(nomeDa(a), 80)} · ${a.pessoa ? `<@${a.pessoa}>` : 'sem Discord'}\n-# ${SITUACOES[s]} · ${s === 'vencida' ? 'venceu' : 'vence'} em ${emData(a.venc)}${falta > 0 && s !== 'cancelada' ? ` (${plural(falta, 'dia', 'dias')})` : ''}`;
};

/** Uma lista pronta (o resultado de uma busca) ou a do filtro, em páginas. */
export function painelLista(guild: Guild, filtro: string, pagina = 0, aviso?: string, achadas?: Readonly<Assinatura>[]): Painel {
	const pessoa = /^p(\d{17,20})$/.exec(filtro)?.[1];
	const f = Object.hasOwn(FILTROS, filtro) ? FILTROS[filtro] : FILTROS.vigentes;
	const agora = Date.now();
	const todas = achadas ?? listar(guild.id).filter((a) => (pessoa ? a.pessoa === pessoa : f.serve(a, situacaoDa(a, agora)))).sort((x, y) => (pessoa || filtro === 'todas' || filtro === 'cancelada' ? y.n - x.n : x.venc - y.venc));
	const paginas = achadas ? 1 : Math.max(1, Math.ceil(todas.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const nestas = todas.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const titulo = achadas ? 'Resultado da busca' : pessoa ? 'Assinaturas do cliente' : f.nome;
	return painel(
		container([
			texto([`## 📺 ${titulo}`, `-# ${pessoa ? `<@${pessoa}> · ` : ''}${plural(todas.length, 'assinatura', 'assinaturas')}${todas.length > nestas.length && achadas ? `: mostro as ${nestas.length} mais novas` : ''}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(nestas.length ? caber(nestas.map(daLista), 3000).join('\n') : 'Nenhuma aqui.'),
		]),
		...(nestas.length ? [linha(lista(ID_STM.abrir, ...nestas.map((a) => opcao(String(a.n), emUmaLinha(guild, a), { descricao: `${SITUACOES[situacaoDa(a)]} · ${emData(a.venc)}` }))).setPlaceholder('Abrir uma assinatura'))] : []),
		linha(lista(ID_STM.lista, ...Object.entries(FILTROS).map(([id, x]) => opcao(id, x.nome, { padrao: !achadas && !pessoa && id === filtro }))).setPlaceholder('Mostrar outras')),
		linha(
			botao(`${ID_STM.lista}:${achadas ? 'todas' : filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_STM.lista}:${achadas ? 'todas' : filtro}:${p + 1}`, `Próxima (${p + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			voltarPara(ID_STM.inicio, 'Streamings'),
		),
	);
}

export function painelAssinatura(a: Readonly<Assinatura>, aviso?: string): Painel {
	const s = situacaoDa(a);
	const falta = diasRestantes(a.venc);
	const ultimo = a.avisos.at(-1);
	const menu = new UserSelectMenuBuilder().setCustomId(`${ID_STM.pessoa}:${a.n}`).setPlaceholder(a.pessoa ? 'Trocar o Discord do cliente' : 'Ligar ao Discord do cliente').setMinValues(1).setMaxValues(1);
	return painel(
		container([
			texto([`## 📺 ${codigoDa(a.n)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(linhasDa(a).join('\n')),
			separador(),
			texto(
				[
					...(s === 'cancelada' ? [`${icone('fechar')} **Cancelada:** ${escrito(a.cancelada!.motivo, 200)}${a.cancelada!.por ? ` · <@${a.cancelada!.por}>` : ''} · <t:${segundos(a.cancelada!.em)}:f>`] : [`${icone('ampulheta')} **Dias restantes:** ${Math.max(0, falta)}`]),
					`${icone('email')} **Último aviso:** ${ultimo ? `${ultimo.ok ? 'chegou' : `não chegou (${escrito(ultimo.motivo, 120)})`} · <t:${segundos(ultimo.em)}:R>` : 'nenhum ainda'}`,
					...(a.pediuEm ? [`${icone('repetir')} **Pediu renovação** <t:${segundos(a.pediuEm)}:R>`] : []),
				].join('\n'),
			),
		]),
		linha(menu),
		linha(
			botao(`${ID_STM.renovar}:${a.n}`, `Renovar ${DIAS_PADRAO} dias`, { estilo: ButtonStyle.Success, emoji: icone('repetir'), desativado: s === 'cancelada' }),
			s === 'cancelada' ? botao(`${ID_STM.reativar}:${a.n}`, 'Reativar', { emoji: icone('ligar') }) : botao(`${ID_STM.cancelar}:${a.n}`, 'Cancelar', { estilo: ButtonStyle.Danger, emoji: icone('fechar') }),
			botao(`${ID_STM.historico}:${a.n}`, 'Histórico', { emoji: icone('calendario') }),
			voltarPara(`${ID_STM.lista}:vigentes:0`, 'Lista'),
		),
	);
}

export function painelHistorico(a: Readonly<Assinatura>): Painel {
	const compras = [...a.compras].reverse().map((c) => `${icone(c.desfeita ? 'fechar' : 'sucesso')} ${emData(c.em)} · ${c.pedido ? emCodigo(c.pedido, 60) : 'pela equipe'} · ${c.dias} dias${c.desfeita ? ' · devolvida, não conta' : ''}${c.por ? ` · <@${c.por}>` : ''}`);
	const avisos = [...a.avisos].reverse().map((x) => `${icone(x.ok ? 'sucesso' : 'aviso')} <t:${segundos(x.em)}:f> · ${plural(x.dias, 'dia restante', 'dias restantes')} · vencimento ${emData(x.venc)}${x.ok ? '' : `\n-# Não chegou: ${escrito(x.motivo, 150)}`}`);
	return painel(
		container([
			texto(`## ${icone('calendario')} Histórico da ${codigoDa(a.n)}`),
			separador(),
			texto(['### Compras e renovações', ...caber(compras, 1200)].join('\n')),
			separador(),
			texto(['### Avisos na DM', ...(avisos.length ? caber(avisos, 2200) : ['Nenhum ainda.'])].join('\n')),
		]),
		linha(voltarPara(`${ID_STM.ver}:${a.n}`)),
	);
}
