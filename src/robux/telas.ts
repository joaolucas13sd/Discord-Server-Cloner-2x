import { ButtonStyle } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { escrito, verMensagem } from '../logs/registrar';
import { caber, plural, segundos, voltarPara } from '../util/texto';
import { botao, container, emCodigo, encurtar, linha, lista, maiuscula, opcao, painel, separador, texto, type Painel } from '../util/ui';
import { emRobux, linkDoPerfil } from './campos';
import { contasDa, type Compra, type Conta, type Entrega, type Pagamento, type Resultado } from './compras';
import { FILTROS, NA_PAGINA, NO_REGISTRO, contarEventos, eventosRecebidos, listar, robuxDaCompra, totalDe, type Filtro } from './consultas';
import { ID_RBX } from './ids';
import { avisoDaConta, dinheiro, metodoDa, nomeDoRoblox, pedidoDa, robuxDa } from './mensagem';

/** As telas da equipe: as compras guardadas, uma compra e o que o site mandou. Só aparecem para quem clicou. */

export const ENTREGAS = {
	aguardando: { nome: 'esperando a entrega', icone: 'ampulheta' },
	em_entrega: { nome: 'em entrega', icone: 'entrega' },
	entregue: { nome: 'entregue', icone: 'sucesso' },
	cancelada: { nome: 'entrega cancelada', icone: 'proibido' },
} as const satisfies Record<Entrega, { nome: string; icone: NomeIcone }>;
const PAGAMENTOS = {
	aprovado: { nome: 'aprovado', icone: 'cor_verde' },
	reembolsado: { nome: 'reembolsado', icone: 'cor_amarelo' },
	cancelado: { nome: 'cancelado', icone: 'cor_vermelho' },
} as const satisfies Record<Pagamento, { nome: string; icone: NomeIcone }>;

/** Como está a entrega da compra inteira. */
export function entregaDa(contas: readonly Pick<Conta, 'entrega'>[]): string {
	const prontas = contas.filter((c) => c.entrega === 'entregue').length;
	return new Set(contas.map((c) => c.entrega)).size === 1 ? ENTREGAS[contas[0].entrega].nome : `${prontas} de ${contas.length} entregues`;
}
/** Como está o pagamento da compra inteira. Uma conta reembolsada não derruba as outras. */
export function pagamentoDa(contas: readonly Pick<Conta, 'pagamento'>[]): { pago: boolean; nome: string; icone: NomeIcone } {
	const pagas = contas.filter((c) => c.pagamento === 'aprovado').length;
	const como = new Set(contas.map((c) => c.pagamento)).size === 1 ? PAGAMENTOS[contas[0].pagamento] : { nome: `aprovado em ${pagas} de ${contas.length} contas`, icone: 'cor_amarelo' as const };
	return { pago: pagas > 0, ...como };
}
/** A situação da compra numa frase curta: a entrega, enquanto o pagamento vale. */
export function situacaoDa(contas: readonly Pick<Conta, 'pagamento' | 'entrega'>[]): string {
	const { pago, nome } = pagamentoDa(contas);
	return pago ? entregaDa(contas) : nome;
}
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
export function resumoDasContas(c: Pick<Compra, 'quantas'>, contas: readonly Conta[]): { quais: string; naTela: string; robux: string | null } {
	if (c.quantas === 1) {
		const quais = nomeDoRoblox(contas[0]);
		return { quais, naTela: emCodigo(quais, 45), robux: robuxDa(contas[0]) };
	}
	const quais = plural(c.quantas, 'conta', 'contas');
	const soma = robuxDaCompra(c, contas);
	return { quais, naTela: quais, robux: soma ? emRobux(soma) : null };
}
/** Uma compra em duas linhas. */
export function daLista(c: Compra): string {
	const contas = contasDa(c);
	const comFalha = contas.filter((x) => x.aviso === 'falhou' || (x.aviso === 'esperando' && x.erro)).length;
	const semMensagem = contas.every((x) => x.aviso === 'sem_aviso');
	const { naTela, robux } = resumoDasContas(c, contas);
	return [
		[`${icone(pagamentoDa(contas).icone)} ${emCodigo(pedidoDa(c), 70)}`, naTela, robux && escrito(robux, 80), dinheiro(totalDe(c, contas), c.moeda)].filter(Boolean).join(' · '),
		`-# ${[`<t:${segundos(c.aprovado)}:d>`, quem(c), situacaoDa(contas), comFalha && `${icone('aviso')} ${plural(comFalha, 'mensagem não saiu', 'mensagens não saíram')}`, semMensagem && 'sem mensagem no canal'].filter(Boolean).join(' · ')}`,
	].join('\n');
}
/** Uma compra numa linha sem formatação, para o menu. */
function daOpcao(c: Compra) {
	const contas = contasDa(c);
	const { quais, robux } = resumoDasContas(c, contas);
	return opcao(c.id, encurtar([pedidoDa(c), quais, robux, c.cliente].filter(Boolean).join(' · '), 100), { descricao: maiuscula(situacaoDa(contas)) });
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
	const alertas = [avisoDaConta(c), varias && c.pagamento !== 'aprovado' && `o pedido desta conta foi ${c.pagamento}`].filter((x) => typeof x === 'string');
	return [
		[`${varias ? `**${c.n}.** ` : ''}${emCodigo(nomeDoRoblox(c), 45)}`, c.userId && emCodigo(c.userId, 20), robuxDa(c) && escrito(robuxDa(c), 80), dinheiro(c.valor, moeda), perfil].filter(Boolean).join(' · '),
		`-# ${icone(ENTREGAS[c.entrega].icone)} ${maiuscula(ENTREGAS[c.entrega].nome)}${c.entregue ? ` <t:${segundos(c.entregue)}:f>` : ''} · ${avisoNoCanal(c)}`,
		...alertas.map((x) => `-# ${icone('aviso')} ${maiuscula(x)}`),
	].join('\n');
}

/** Os dados de uma compra. O pagamento e a entrega aparecem separados. */
export function daCompra(c: Compra, contas: readonly Conta[]): string {
	const pagamento = pagamentoDa(contas);
	return [
		`${icone(pagamento.icone)} **Pagamento** · ${pagamento.nome}${c.metodo ? ` · ${escrito(metodoDa(c), 40)}` : ''}`,
		`${icone('entrega')} **Entrega** · ${entregaDa(contas)}${c.via ? ` · ${escrito(c.via, 40)}` : ''}`,
		`${icone('dinheiro')} **Valor** · ${dinheiro(totalDe(c, contas), c.moeda) ?? 'não informado'}`,
		`${icone('usuario')} **Cliente** · ${quem(c)}${c.pessoa && c.cliente ? ` · ${emCodigo(c.cliente, 60)}` : ''}`,
		`${icone('calendario')} **Aprovada** · <t:${segundos(c.aprovado)}:f>`,
	].join('\n');
}

/** Tudo de uma compra. */
export function painelCompra(c: Compra, aviso?: string): Painel {
	const contas = contasDa(c);
	const varias = c.quantas > 1;
	const linhas = contas.map((x) => daConta(x, c.moeda, varias));
	const cabem = caber(linhas, 2700);
	const faltam = c.quantas - contas.length;
	const parou = contas.some((x) => x.aviso === 'falhou' || (x.aviso === 'esperando' && x.erro));
	const semMensagem = contas.some((x) => x.aviso === 'sem_aviso');
	return painel(
		container([
			texto([`## ${icone('moedas')} Compra ${emCodigo(pedidoDa(c), 70)}`, ...(c.numero && c.numero !== c.id ? [`-# ID na loja: ${emCodigo(c.id, 70)}`] : []), ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(daCompra(c, contas)),
			separador(),
			texto(
				[
					`### ${varias ? `${c.quantas} contas do Roblox` : 'Conta do Roblox'}`,
					...cabem,
					...(cabem.length < linhas.length ? [`-# E mais ${plural(linhas.length - cabem.length, 'conta', 'contas')}.`] : []),
					...(faltam ? [`-# ${icone('info')} O site ainda não me mandou ${plural(faltam, 'conta', 'contas')} desta compra.`] : []),
				].join('\n'),
			),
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
	completou: { nome: 'trouxe dados novos', icone: 'cor_azul' },
	atualizou: { nome: 'mudou o pagamento ou a entrega', icone: 'cor_azul' },
	repetida: { nome: 'nada mudou', icone: 'cor_cinza' },
} as const satisfies Record<Resultado, { nome: string; icone: NomeIcone }>;

/** Os avisos do site, do mais novo para o mais antigo, com o que cada um fez aqui. */
export function painelRecebidos(guildId: string, pagina: number): Painel {
	const paginas = Math.max(1, Math.ceil(contarEventos(guildId) / NO_REGISTRO));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const linhas = eventosRecebidos(guildId, p).map((e) => {
		const r = RESULTADOS[e.resultado];
		return `${icone(r.icone)} ${emCodigo(e.tipo, 60)} · ${r.nome} · <t:${segundos(e.em)}:R>\n-# aviso ${emCodigo(e.id, 60)} · compra ${emCodigo(e.compra, 60)}`;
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
