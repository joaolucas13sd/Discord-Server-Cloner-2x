import { ButtonStyle } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { escrito, verMensagem } from '../logs/registrar';
import { caber, plural, segundos, voltarPara } from '../util/texto';
import { botao, container, emCodigo, encurtar, linha, lista, maiuscula, opcao, painel, separador, texto, type Painel } from '../util/ui';
import { linkDoPerfil } from './campos';
import { contasDa, type Compra, type Conta, type Entrega, type Pagamento, type Resultado } from './compras';
import { FILTROS, NA_PAGINA, NO_REGISTRO, eventosRecebidos, listar, totalDe, type EventoRecebido, type Filtro } from './consultas';
import { ID_RBX } from './ids';
import { avisoDaConta, dinheiro, metodoDa, nomeDoRoblox, pedidoDa, robuxDa } from './mensagem';

/** As telas da equipe: as compras guardadas, uma compra e o que o site mandou. Só aparecem para quem clicou. */

export const ENTREGAS = {
	aguardando: { nome: 'esperando a entrega', icone: 'ampulheta' },
	em_entrega: { nome: 'em entrega', icone: 'entrega' },
	entregue: { nome: 'entregue', icone: 'sucesso' },
	cancelada: { nome: 'entrega cancelada', icone: 'proibido' },
} as const satisfies Record<Entrega, { nome: string; icone: NomeIcone }>;
export const PAGAMENTOS = {
	aprovado: { nome: 'aprovado', icone: 'cor_verde' },
	reembolsado: { nome: 'reembolsado', icone: 'cor_amarelo' },
	cancelado: { nome: 'cancelado', icone: 'cor_vermelho' },
} as const satisfies Record<Pagamento, { nome: string; icone: NomeIcone }>;

/** Como está a entrega da compra inteira. */
export function entregaDa(contas: readonly Pick<Conta, 'entrega'>[]): string {
	const prontas = contas.filter((c) => c.entrega === 'entregue').length;
	return new Set(contas.map((c) => c.entrega)).size === 1 ? ENTREGAS[contas[0].entrega].nome : `${prontas} de ${contas.length} entregues`;
}
/** Quantos Robux a compra tem. null = algum produto não diz a quantidade. */
export const robuxDaCompra = (contas: readonly Pick<Conta, 'robux'>[]): number | null => (contas.every((c) => c.robux) ? contas.reduce((s, c) => s + c.robux!, 0) : null);
const quem = (c: Compra) => (c.pessoa ? `<@${c.pessoa}>` : c.cliente ? emCodigo(c.cliente, 40) : 'sem Discord');

/** O que aconteceu com a mensagem de uma conta. */
export function avisoNoCanal(c: Conta): string {
	if (c.aviso === 'enviado') return c.canal && c.mensagem ? verMensagem(c.guild, c.canal, c.mensagem) : 'mensagem enviada';
	if (c.aviso === 'sem_aviso') return 'sem mensagem no canal';
	const motivo = c.erro ? `: ${escrito(c.erro, 150)}` : '';
	return c.aviso === 'falhou' ? `${icone('aviso')} a mensagem não saiu${motivo}` : motivo ? `${icone('aviso')} a mensagem espera${motivo}` : 'a mensagem sai em instantes';
}

// ---------- As compras ----------

/** De quem são os Robux, e quantos: "@nome" e "1.000 Robux", ou "3 contas" e a soma. `naTela` é o mesmo que `quais`, com o nome em código. */
export function resumoDasContas(contas: readonly Conta[]): { quais: string; naTela: string; robux: string | null } {
	if (contas.length === 1) {
		const quais = nomeDoRoblox(contas[0]);
		return { quais, naTela: emCodigo(quais, 45), robux: robuxDa(contas[0]) };
	}
	const quais = plural(contas.length, 'conta', 'contas');
	const soma = robuxDaCompra(contas);
	return { quais, naTela: quais, robux: soma ? `${soma.toLocaleString('pt-BR')} Robux` : null };
}
/** Uma compra em duas linhas. */
export function daLista(c: Compra): string {
	const contas = contasDa(c);
	const comFalha = contas.filter((x) => x.aviso === 'falhou' || (x.aviso === 'esperando' && x.erro)).length;
	const semMensagem = contas.every((x) => x.aviso === 'sem_aviso');
	const { naTela, robux } = resumoDasContas(contas);
	return [
		[`${icone(PAGAMENTOS[c.pagamento].icone)} ${emCodigo(pedidoDa(c), 70)}${c.teste ? ' (teste)' : ''}`, naTela, robux && escrito(robux, 80), dinheiro(totalDe(c, contas), c.moeda)].filter(Boolean).join(' · '),
		`-# ${[`<t:${segundos(c.aprovado)}:d>`, quem(c), c.pagamento === 'aprovado' ? entregaDa(contas) : PAGAMENTOS[c.pagamento].nome, comFalha && `${icone('aviso')} ${plural(comFalha, 'mensagem não saiu', 'mensagens não saíram')}`, semMensagem && 'sem mensagem no canal'].filter(Boolean).join(' · ')}`,
	].join('\n');
}
/** Uma compra numa linha sem formatação, para o menu. */
function daOpcao(c: Compra) {
	const contas = contasDa(c);
	const { quais, robux } = resumoDasContas(contas);
	return opcao(c.id, encurtar([pedidoDa(c), quais, robux, c.cliente].filter(Boolean).join(' · '), 100), { descricao: maiuscula(c.pagamento === 'aprovado' ? entregaDa(contas) : PAGAMENTOS[c.pagamento].nome) });
}

/** As compras, da mais nova para a mais antiga; ou o resultado de uma busca. */
export function painelCompras(guildId: string, filtro: Filtro = 'todas', pagina = 0, { aviso, achados }: { aviso?: string; achados?: Compra[] } = {}): Painel {
	const total = achados?.length ?? listar(guildId, filtro, 0, 0).total;
	const paginas = achados ? 1 : Math.max(1, Math.ceil(total / NA_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const nestas = achados?.slice(0, NA_PAGINA) ?? listar(guildId, filtro, p).itens;
	const cortadas = total - nestas.length;
	return painel(
		container([
			texto([`## ${icone('moedas')} Compras de Robux`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto([`### ${achados ? 'Resultado da busca' : FILTROS[filtro].nome}${total ? ` · ${total.toLocaleString('pt-BR')}` : ''}`, ...(nestas.length ? caber(nestas.map(daLista), 3200) : ['Nenhuma compra aqui.']), ...(achados && cortadas > 0 ? [`-# Mostro as ${NA_PAGINA} mais novas. Escreva mais do nome ou do pedido para achar as outras.`] : [])].join('\n')),
		]),
		...(nestas.length ? [linha(lista(ID_RBX.abrir, ...nestas.map(daOpcao)).setPlaceholder('Abrir uma compra'))] : []),
		linha(lista(ID_RBX.filtro, ...Object.entries(FILTROS).map(([id, { nome }]) => opcao(id, nome, { padrao: !achados && id === filtro }))).setPlaceholder('Mostrar outras')),
		linha(
			botao(`${ID_RBX.compras}:${filtro}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_RBX.compras}:${filtro}:${p + 1}`, `Próxima (${p + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(ID_RBX.procurar, 'Procurar', { estilo: ButtonStyle.Primary, emoji: icone('olho') }),
			botao(`${ID_RBX.compras}:${filtro}:${p}`, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(ID_RBX.inicio, 'Ajustes'),
		),
	);
}

/** Uma conta do Roblox da compra, com a entrega e a mensagem dela. */
export function daConta(c: Conta, moeda: string, varias: boolean): string {
	const perfil = c.userId && c.conferida !== 'nao_existe' ? `[perfil](${linkDoPerfil(c.userId)})` : null;
	const alerta = avisoDaConta(c);
	return [
		[`${varias ? `**${c.n}.** ` : ''}${emCodigo(nomeDoRoblox(c), 45)}`, c.userId && emCodigo(c.userId, 20), robuxDa(c) && escrito(robuxDa(c), 80), dinheiro(c.valor, moeda), perfil].filter(Boolean).join(' · '),
		`-# ${icone(ENTREGAS[c.entrega].icone)} ${maiuscula(ENTREGAS[c.entrega].nome)}${c.entregue ? ` <t:${segundos(c.entregue)}:f>` : ''} · ${avisoNoCanal(c)}`,
		...(alerta ? [`-# ${icone('aviso')} ${maiuscula(alerta)}`] : []),
	].join('\n');
}

/** Os dados de uma compra. O pagamento e a entrega aparecem separados. */
export const daCompra = (c: Compra, contas: readonly Conta[]): string =>
	[
		`${icone(PAGAMENTOS[c.pagamento].icone)} **Pagamento** · ${PAGAMENTOS[c.pagamento].nome}${c.metodo ? ` · ${escrito(metodoDa(c), 40)}` : ''}`,
		`${icone('entrega')} **Entrega** · ${entregaDa(contas)}${c.via ? ` · ${escrito(c.via, 40)}` : ''}`,
		`${icone('dinheiro')} **Valor** · ${dinheiro(totalDe(c, contas), c.moeda) ?? 'não informado'}`,
		`${icone('usuario')} **Cliente** · ${quem(c)}${c.pessoa && c.cliente ? ` · ${emCodigo(c.cliente, 60)}` : ''}`,
		`${icone('calendario')} **Aprovada** · <t:${segundos(c.aprovado)}:f>`,
	].join('\n');

/** Tudo de uma compra. */
export function painelCompra(c: Compra, aviso?: string): Painel {
	const contas = contasDa(c);
	const linhas = contas.map((x) => daConta(x, c.moeda, contas.length > 1));
	const cabem = caber(linhas, 2700);
	const parou = contas.some((x) => x.aviso === 'falhou' || (x.aviso === 'esperando' && x.erro));
	const semMensagem = contas.some((x) => x.aviso === 'sem_aviso');
	return painel(
		container([
			texto([`## ${icone('moedas')} Compra ${emCodigo(pedidoDa(c), 70)}`, ...(c.numero && c.numero !== c.id ? [`-# ID na loja: ${emCodigo(c.id, 70)}`] : []), ...(c.teste ? [`-# ${icone('teste')} Compra de teste`] : []), ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(daCompra(c, contas)),
			separador(),
			texto([`### ${contas.length > 1 ? `${contas.length} contas do Roblox` : 'Conta do Roblox'}`, ...cabem, ...(cabem.length < linhas.length ? [`-# E mais ${plural(linhas.length - cabem.length, 'conta', 'contas')}.`] : [])].join('\n')),
		]),
		linha(
			...(parou || semMensagem ? [botao(`${ID_RBX.avisar}:${c.id}`, parou ? 'Tentar de novo' : 'Mandar no canal', { estilo: ButtonStyle.Primary, emoji: icone(parou ? 'repetir' : 'canal') })] : []),
			botao(`${ID_RBX.ver}:${c.id}`, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(`${ID_RBX.compras}:todas:0`, 'Compras'),
		),
	);
}

// ---------- O que o site mandou ----------

const RESULTADOS = {
	registrada: { nome: 'compra nova', icone: 'cor_verde' },
	completou: { nome: 'completou uma compra', icone: 'cor_azul' },
	atualizou: { nome: 'mudou o pagamento ou a entrega', icone: 'cor_azul' },
	repetida: { nome: 'repetido, e nada mudou', icone: 'cor_cinza' },
	recusada: { nome: 'recusado', icone: 'cor_vermelho' },
} as const satisfies Record<Resultado, { nome: string; icone: NomeIcone }>;
const MOTIVOS = new Map([
	['tipo_invalido', 'não conheço esse tipo de aviso'],
	['formato', 'faltam partes do aviso'],
	['pedido_invalido', 'o ID ou o número do pedido não serve'],
	['pagamento_invalido', 'o pagamento não está aprovado'],
	['data_invalida', 'a data da aprovação não serve'],
	['valor_invalido', 'a quantidade, o valor ou a moeda não serve'],
	['discord_invalido', 'o Discord do cliente não serve'],
	['contas_invalidas', 'não há uma conta do Roblox que sirva'],
]);
export const motivoDa = (e: Pick<EventoRecebido, 'motivo'>) => e.motivo && (MOTIVOS.get(e.motivo) ?? e.motivo);

/** Os avisos do site, do mais novo para o mais antigo, com o que cada um fez aqui. */
export function painelRecebidos(guildId: string, pagina: number): Painel {
	const { total } = eventosRecebidos(guildId, 0, { quantos: 0 });
	const paginas = Math.max(1, Math.ceil(total / NO_REGISTRO));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const linhas = eventosRecebidos(guildId, p).itens.map((e) => {
		const r = RESULTADOS[e.resultado];
		return `${icone(r.icone)} ${emCodigo(e.tipo, 60)} · ${r.nome} · <t:${segundos(e.em)}:R>\n-# ${[`aviso ${emCodigo(e.id, 60)}`, e.compra && `pedido ${emCodigo(e.compra, 60)}`, motivoDa(e) && escrito(motivoDa(e), 100)].filter(Boolean).join(' · ')}`;
	});
	return painel(
		container([texto(`## ${icone('link')} Avisos do site\n-# O que o site contou sobre as compras de Robux nos últimos 180 dias.`), separador(), texto(caber(linhas, 3600).join('\n') || 'Nenhum aviso ainda.')]),
		linha(
			botao(`${ID_RBX.recebidos}:${p - 1}`, 'Mais novos', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_RBX.recebidos}:${p + 1}`, `Mais antigos (${p + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(`${ID_RBX.recebidos}:${p}`, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(ID_RBX.inicio, 'Ajustes'),
		),
	);
}
