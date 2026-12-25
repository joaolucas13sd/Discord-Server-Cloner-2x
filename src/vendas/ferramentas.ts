import { ButtonStyle, type ButtonBuilder } from 'discord.js';
import { icone } from '../emojis';
import { verKiro } from '../kiro/dados';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber } from '../kiro/tipos';
import { buscarCatalogo, buscarCupom, formatarPreco, lojaConfigurada, type Catalogo, type Cupom } from '../loja/ereemby';
import { itensDaLoja, temEstoque, type ItemDaLoja } from '../loja/itens';
import { oUnico, procurarNaLista } from '../util/busca';
import { listaCurta, plural, segundos, tabela } from '../util/texto';
import { botao, encurtar, trecho } from '../util/ui';
import { categoriasDoProduto, dadosDaLojaJa, estoqueEmTexto, nomeDaOpcao, nomeSeguro, opcaoPadrao, opcoesDeAgora, precoEmTexto, produtoAVenda, vitrineDasVendas, type ProdutoDaVitrine, type Vitrine } from './catalogo';
import { conferirCupom, descreverCupom, tentarCupom, type AlvoDoCupom } from './cupom';
import { alternarAviso, avisosDe, lerVendas, mudarVendas, temAviso } from './dados';
import { ID_VNDC } from './ids';
import { botaoDoSite } from './mensagens';
import { agendarAtualizacao, comprasDoMes, inicioDeHoje, maisVendidos, resumirCompras } from './vendas';

/** O que o Kiro faz com as vendas: os mesmos dados e as mesmas regras da vitrine e do painel. */

const semLoja = () => (lojaConfigurada() ? null : 'a loja não está conectada ao bot agora');
const DIA = 24 * 60 * 60_000;

/** A vitrine de agora: o que pode aparecer no Discord. */
async function aVenda(guildId: string) {
	const cfg = lerVendas(guildId);
	const cat = await buscarCatalogo();
	const v = vitrineDasVendas(cat, cfg);
	return { cfg, cat, v, lista: v.produtos.filter((p) => p.escolhido) };
}
const nomeDaCategoria = (cat: Catalogo, p: ProdutoDaVitrine) => (p.categoriaId ? (cat.categorias.get(p.categoriaId) ?? '') : '');
const achar = (cat: Catalogo, lista: readonly ProdutoDaVitrine[], escrito: string) =>
	procurarNaLista(lista, escrito, (p) => [p.nomeNaLoja, (cat.porProduto.get(p.id) ?? []).map((v) => v.name).join(' '), nomeDaCategoria(cat, p)]);

/** O produto de que a pessoa fala, ou a pergunta para saber qual. */
function umProduto(cat: Catalogo, lista: readonly ProdutoDaVitrine[], escrito: string): ProdutoDaVitrine {
	const achados = achar(cat, lista, escrito);
	const um = oUnico(achados, escrito, (p) => p.nomeNaLoja);
	if (um) return um;
	if (!achados.length) throw new FaltaSaber('produto', `Não achei nenhum produto com "${trecho(escrito, 60)}". Como ele aparece na loja?`);
	throw new FaltaSaber('produto', `Achei mais de um produto: ${listaCurta(achados.map((p) => `**${trecho(p.nome, 50)}**`), 6)}. Qual deles?`);
}

const situacao = (i: ItemDaLoja) => `${precoEmTexto(i, { simples: true })}, ${estoqueEmTexto(i.qtd)}`;
const linhaDoProduto = (p: ProdutoDaVitrine) => `${icone(p.esgotado ? 'cor_vermelho' : 'cor_verde')} **${trecho(p.nome, 70)}** · ${p.esgotado ? 'esgotado' : `${precoEmTexto(p.item)} · ${estoqueEmTexto(p.item.qtd)}`}`;
/** Quantos produtos ganham a lista de opções com o estoque lido agora (cada um é uma consulta à loja). */
const COM_OPCOES = 3;
const MAX_NA_LISTA = 12;

function resumoDasCategorias(v: Vitrine): { linhas: string[]; dados: string } {
	const linhas = v.categorias.map((c) => {
		const baratos = c.produtos.filter((p) => !p.esgotado).map((p) => p.item);
		const menor = baratos.length ? baratos.reduce((a, b) => (b.preco < a.preco ? b : a)) : null;
		return { nome: c.nome, qtd: c.produtos.length, menor: menor ? formatarPreco(menor.preco, menor.moeda) : null };
	});
	return {
		linhas: linhas.map((c) => `${icone('seta')} **${trecho(c.nome, 60)}** · ${plural(c.qtd, 'produto', 'produtos')} · ${c.menor ? `a partir de ${c.menor}` : 'esgotados'}`),
		dados: linhas.map((c) => `${c.nome}: ${plural(c.qtd, 'produto', 'produtos')}, ${c.menor ? `a partir de ${c.menor}` : 'esgotados'}`).join('\n'),
	};
}

/** Sem um produto escolhido, confiro só as datas e os usos do cupom. */
const semProduto = (c: Cupom | null): AlvoDoCupom => ({ produtoId: c?.produtos[0] ?? '', varianteId: c?.variacoes[0] ?? null, categorias: c?.categorias ?? [], preco: c?.minimo ?? 0, moeda: 'BRL' });
const condicoes = (c: Cupom): string[] => [
	...(c.minimo !== null ? [`Vale em compras a partir de ${formatarPreco(c.minimo)}.`] : []),
	...(c.maximo !== null ? [`Vale em compras de até ${formatarPreco(c.maximo)}.`] : []),
	...(c.produtos.length + c.categorias.length + c.variacoes.length ? ['Vale só para alguns produtos: me diga qual você quer que eu confiro.'] : []),
];

declararFerramentas(
	'Vendas',
	{
		id: 'buscar_produtos',
		nome: 'Produtos, preços e estoque',
		paraQue: 'acha produtos da loja pelo nome ou pela categoria e traz preço, opções e estoque de agora. Sem "busca", mostra as categorias',
		emoji: 'sacola',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'sempre',
		parametros: [
			{ nome: 'busca', oQue: 'o nome do produto ou da categoria', max: 150 },
			{ nome: 'estoque', oQue: 'só se a pessoa pedir', opcoes: ['com estoque', 'esgotados'] },
		],
		pistas: /\b(produtos?|catalogo|quanto custa|precos?)\b/,
		parada: semLoja,
		async executar({ guild }, { busca = '', estoque }) {
			const { cfg, cat, v, lista } = await aVenda(guild.id);
			const site = botaoDoSite((await dadosDaLojaJa()).site, 'Ver a loja');
			if (!busca && !estoque) {
				if (!v.categorias.length) return { resposta: 'Nenhum produto está à venda por aqui agora.', botoes: site ? [site] : [], pronta: true };
				const { linhas, dados } = resumoDasCategorias(v);
				return { resposta: `Temos ${plural(v.naMensagem, 'produto', 'produtos')} em ${plural(v.categorias.length, 'categoria', 'categorias')}. Me diga o que você procura que eu mostro os preços e o estoque.`, dados, blocos: [linhas.slice(0, 25).join('\n')], botoes: site ? [site] : [] };
			}
			const servem = achar(cat, lista, busca).filter((p) => !estoque || p.esgotado === (estoque === 'esgotados'));
			if (!servem.length) return { resposta: `Não achei ${estoque === 'esgotados' ? 'produto esgotado' : estoque ? 'produto com estoque' : 'nenhum produto'}${busca ? ` com "${trecho(busca, 60)}"` : ''} na loja.`, botoes: site ? [site] : [] };
			const aqui = servem.slice(0, MAX_NA_LISTA);
			const dados: string[] = [`${servem.length} encontrados.`];
			const blocos: string[] = [];
			const semOpcoes: string[] = [];
			let atrasado = false;
			for (const [k, p] of aqui.entries()) {
				const base = `${p.nome} (${nomeDaCategoria(cat, p) || 'sem categoria'})`;
				if (k >= COM_OPCOES) {
					semOpcoes.push(linhaDoProduto(p));
					dados.push(`- ${base}: ${situacao(p.item)}`);
					continue;
				}
				const { itens, exato } = await opcoesDeAgora(cat, p.item.produto);
				atrasado ||= !exato;
				const opcoes = itens.slice(0, 10);
				const entrega = itens.length && itens.every((i) => i.automatica) ? ', entrega automática' : '';
				if (itens.length <= 1) {
					const item = itens[0] ?? p.item;
					blocos.push(`${linhaDoProduto({ ...p, item, esgotado: !temEstoque(item) })}`);
					dados.push(`- ${base}: ${situacao(item)}${entrega}`);
				} else {
					blocos.push([`**${trecho(p.nome, 80)}**`, ...opcoes.map((i) => `${icone(temEstoque(i) ? 'cor_verde' : 'cor_vermelho')} ${nomeDaOpcao(i, 60)} · ${precoEmTexto(i)} · ${estoqueEmTexto(i.qtd)}`), ...(itens.length > opcoes.length ? [`-# e mais ${itens.length - opcoes.length} opções`] : [])].join('\n'));
					dados.push(`- ${base}${entrega}. Opções: ${opcoes.map((i) => `${nomeDaOpcao(i, 60)}: ${situacao(i)}`).join('; ')}`);
				}
			}
			if (semOpcoes.length) blocos.push([...semOpcoes, ...(servem.length > aqui.length ? [`-# e mais ${servem.length - aqui.length}`] : [])].join('\n'));
			const so = servem.length === 1 ? servem[0] : null;
			const botoes: ButtonBuilder[] = [];
			const comprar = so && botaoDoSite(so.item.url, 'Comprar no site');
			if (comprar) botoes.push(comprar);
			if (!cfg.pausado) for (const p of aqui.slice(0, so ? 1 : 3)) botoes.push(botao(`${ID_VNDC.produto}:${p.id}`, so ? 'Detalhes e cupom' : encurtar(p.nome, 60), { estilo: ButtonStyle.Primary, emoji: icone('sacola') }));
			else if (!comprar && site) botoes.push(site);
			return {
				resposta: so ? `**${trecho(so.nome, 80)}**: ${so.esgotado ? 'está esgotado agora.' : `${precoEmTexto(so.item)}, ${estoqueEmTexto(so.item.qtd)}.`}` : `Achei ${plural(servem.length, 'produto', 'produtos')}.`,
				dados: `${dados.join('\n')}${atrasado ? '\nO estoque pode estar um pouco atrasado: a loja não respondeu agora.' : ''}`,
				blocos: so && blocos.length === 1 && !blocos[0].includes('\n') ? [] : blocos,
				botoes,
			};
		},
	},
	{
		id: 'cupons_da_loja',
		nome: 'Cupons da loja',
		paraQue: 'mostra os cupons que a loja divulga e que valem agora',
		emoji: 'desconto',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		pistas: /\bcupons\b|\b(?:tem|algum|qual)\b.*\bcupom\b/,
		parada: semLoja,
		async executar({ guild, nivel }) {
			const lidos = await Promise.all(verKiro(guild.id).cupons.map(buscarCupom));
			const valem = lidos.flatMap((c) => {
				const r = conferirCupom(c, semProduto(c));
				return c && r.ok ? [`${icone('desconto')} **${trecho(c.codigo, 40)}** · ${descreverCupom(c, 'BRL')}${[...condicoes(c), ...r.avisos].map((x) => `\n-# ${x}`).join('')}`] : [];
			});
			const registro = `cupons divulgados: ${valem.length}`;
			if (!valem.length) return { resposta: `A loja não está divulgando nenhum cupom agora. Se você tem um código, me diga que eu confiro.${nivel <= 2 ? '\n-# Os que eu divulgo você escolhe em **/painel → Kiro**.' : ''}`, registro, pronta: true };
			return { resposta: valem.length > 1 ? 'Estes cupons valem agora. É só usar o código no pagamento, no site.' : 'Este cupom vale agora. É só usar o código no pagamento, no site.', blocos: [valem.join('\n')], registro, pronta: true };
		},
	},
	{
		id: 'conferir_cupom',
		nome: 'Conferir cupom',
		paraQue: 'diz se um código de cupom que a pessoa tem vale, o desconto e as condições',
		emoji: 'desconto',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		parametros: [
			{ nome: 'codigo', oQue: 'o código do cupom', obrigatorio: true, pergunta: 'Qual é o código do cupom?', max: 40 },
			{ nome: 'produto', oQue: 'o produto em que a pessoa quer usar', max: 100 },
		],
		parada: semLoja,
		async executar({ guild, member }, { codigo, produto }) {
			const espera = tentarCupom(guild.id, member.id);
			if (espera) throw new ErroDaFerramenta(`foram muitas tentativas de cupom seguidas. Tente de novo <t:${segundos(espera)}:R>`);
			const { cat, lista } = await aVenda(guild.id);
			const p = produto ? umProduto(cat, lista, produto) : null;
			const item = p && (opcaoPadrao((await opcoesDeAgora(cat, p.item.produto)).itens) ?? p.item);
			const cupom = await buscarCupom(codigo);
			const nome = `**${trecho(codigo.toUpperCase(), 40)}**`;
			const r = conferirCupom(cupom, item ? { produtoId: item.produto.id, varianteId: item.variante?.id ?? null, categorias: categoriasDoProduto(cat, item.produto), preco: item.preco, moeda: item.moeda } : semProduto(cupom));
			const registro = `cupom conferido: ${r.ok ? 'vale' : 'não vale'}`;
			if (!r.ok) return { resposta: `Cupom ${nome}: ${r.motivo}.`, registro };
			const linhas = [
				...(item ? [`Em **${trecho(item.variante ? `${p!.nome} (${nomeDaOpcao(item, 50)})` : p!.nome, 100)}**, de ${formatarPreco(item.preco, item.moeda)} por **${formatarPreco(r.final, item.moeda)}**.`] : []),
				...(item ? [] : condicoes(cupom!)),
				...r.avisos,
			];
			return { resposta: `O cupom ${nome} vale: ${descreverCupom(cupom!, 'BRL')}.${linhas.length ? `\n${linhas.join('\n')}` : ''}\n-# Use o código no pagamento, no site.`, registro, pronta: true };
		},
	},
	{
		id: 'avisar_estoque',
		nome: 'Avisar quando chegar',
		paraQue: 'avisa a pessoa na DM quando um produto esgotado voltar, ou cancela esse aviso',
		emoji: 'notificar',
		categoria: 'alteracao',
		nivel: 5,
		noTicket: 'assunto',
		parametros: [
			{ nome: 'produto', oQue: 'o produto', obrigatorio: true, pergunta: 'Qual produto você quer que eu acompanhe?', max: 100 },
			{ nome: 'acao', oQue: 'avisar se a pessoa não pedir para cancelar', opcoes: ['avisar', 'cancelar'] },
		],
		parada: semLoja,
		async mudanca({ guild, member }, { produto, acao = 'avisar' }) {
			const { cfg, cat, lista } = await aVenda(guild.id);
			const p = umProduto(cat, lista, produto);
			const tem = temAviso(guild.id, member.id, p.id, null);
			const nome = `**${trecho(p.nome, 80)}**`;
			if (acao === 'cancelar') {
				if (!tem) throw new ErroDaFerramenta(`você não tem um aviso de ${nome}`);
				return { titulo: 'Cancelar o aviso de estoque', linhas: [`Você não recebe mais a DM quando ${nome} voltar.`], botao: 'Cancelar o aviso' };
			}
			if (!cfg.avisos) throw new ErroDaFerramenta('os avisos de estoque estão desligados neste servidor');
			if (tem) throw new ErroDaFerramenta(`você já vai receber o aviso de ${nome}`);
			if (!p.esgotado) throw new ErroDaFerramenta(`${nome} está com estoque agora: dá para comprar já`);
			return { titulo: 'Avisar quando chegar', linhas: [`Você recebe uma DM quando ${nome} voltar ao estoque.`, 'O aviso vale uma vez e some depois de 60 dias.'], botao: 'Quero o aviso' };
		},
		async executar({ guild, member }, { produto, acao = 'avisar' }) {
			const { cat, lista } = await aVenda(guild.id);
			const p = umProduto(cat, lista, produto);
			// Só troca se ainda for o contrário do que a pessoa pediu
			if (temAviso(guild.id, member.id, p.id, null) === (acao === 'avisar')) throw new ErroDaFerramenta('isso já estava feito');
			const r = alternarAviso(guild.id, member.id, p.id, null);
			if (r === 'limite') throw new ErroDaFerramenta('você já tem avisos demais. Cancele algum antes de pedir outro');
			if (r === 'cheio') throw new ErroDaFerramenta('a lista de avisos deste servidor está cheia agora');
			return { resposta: r === 'ligado' ? `Pronto: te aviso na DM quando **${trecho(p.nome, 80)}** voltar. Deixe as mensagens diretas deste servidor abertas para receber.` : `Cancelei o aviso de **${trecho(p.nome, 80)}**.`, registro: `aviso de estoque ${r}: ${trecho(p.nome, 60)}` };
		},
	},
	{
		id: 'meus_avisos_de_estoque',
		nome: 'Meus avisos de estoque',
		paraQue: 'os avisos de "quando chegar" que a pessoa pediu',
		emoji: 'notificar',
		categoria: 'consulta',
		nivel: 5,
		pessoal: true,
		pistas: /\bmeus avisos\b/,
		parada: semLoja,
		async executar({ guild, member }) {
			const meus = avisosDe(guild.id, member.id);
			if (!meus.length) return { resposta: 'Você não tem nenhum aviso de estoque esperando.' };
			const { cat } = await aVenda(guild.id);
			const linhas = meus.map((a) => `${icone('notificar')} **${nomeSeguro(cat.produtos.find((p) => p.id === a.p)?.name ?? 'Produto que saiu da loja', 80)}** · pedido <t:${segundos(a.em)}:R>`);
			return { resposta: `Você tem ${plural(meus.length, 'aviso', 'avisos')} de estoque.`, blocos: [linhas.join('\n')], botoes: [botao(ID_VNDC.avisos, 'Ver e cancelar avisos', { emoji: icone('notificar') })], registro: plural(meus.length, 'aviso', 'avisos') };
		},
	},
	{
		id: 'estoque_da_loja',
		nome: 'Relatório de estoque',
		paraQue: 'para a equipe: quantos produtos e opções estão esgotados ou acabando na loja inteira, e quais',
		emoji: 'estoque',
		categoria: 'consulta',
		nivel: 3,
		parametros: [{ nome: 'filtro', oQue: 'sem isto, esgotados e acabando', opcoes: ['esgotados', 'acabando'] }],
		pistas: /\b(sem estoque|esgotad[oa]s?|acabando|relatorio de estoque)\b/,
		parada: semLoja,
		async executar(_, { filtro }) {
			const ACABANDO = 3;
			const itens = itensDaLoja(await buscarCatalogo());
			const porProduto = new Map<string, ItemDaLoja[]>();
			for (const i of itens) porProduto.set(i.produto.id, [...(porProduto.get(i.produto.id) ?? []), i]);
			const inteiros = [...porProduto.values()].filter((l) => !l.some(temEstoque));
			const esgotadas = itens.filter((i) => !temEstoque(i));
			const acabando = itens.filter((i) => i.qtd !== null && i.qtd > 0 && i.qtd <= ACABANDO).sort((a, b) => a.qtd! - b.qtd!);
			const nome = (i: ItemDaLoja) => (i.variante ? `${i.produto.name.trim()}: ${nomeDaOpcao(i, 60)}` : i.produto.name.trim());
			const tabelaDe = (lista: ItemDaLoja[]) => `${tabela(['Produto', 'Estoque', 'Preço'], lista.slice(0, 20).map((i) => [nome(i), i.qtd ?? '—', formatarPreco(i.preco, i.moeda)]), 52)}${lista.length > 20 ? `\n-# e mais ${lista.length - 20}` : ''}`;
			const resposta = `${plural(inteiros.length, 'produto está sem estoque', 'produtos estão sem estoque')}, de ${porProduto.size} à venda. Contando cada opção, são ${plural(esgotadas.length, 'esgotada', 'esgotadas')} e ${acabando.length} com ${ACABANDO} unidades ou menos.`;
			const blocos = [
				...(filtro !== 'acabando' && esgotadas.length ? [`### ${icone('cor_vermelho')} Esgotados\n${tabelaDe(esgotadas)}`] : []),
				...(filtro !== 'esgotados' && acabando.length ? [`### ${icone('aviso')} Acabando\n${tabelaDe(acabando)}`] : []),
			];
			return { resposta, blocos, dados: `${resposta}\nProdutos sem estoque nenhum: ${inteiros.map((l) => l[0].produto.name.trim()).slice(0, 40).join('; ') || 'nenhum'}\nAcabando: ${acabando.slice(0, 30).map((i) => `${nome(i)} (${i.qtd})`).join('; ') || 'nenhum'}` };
		},
	},
	{
		id: 'resumo_de_vendas',
		nome: 'Resumo de vendas',
		paraQue: 'as vendas pagas do site num período: quantas, total, valor médio e os mais vendidos',
		emoji: 'grafico',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'produtos',
		parametros: [{ nome: 'periodo', oQue: 'sem isto, hoje', opcoes: ['hoje', 'ontem', '7 dias', '30 dias'] }],
		pistas: /\b(vendas|faturamento|vendemos|mais vendidos?)\b/,
		parada: semLoja,
		andamento: 'Lendo as vendas na loja',
		async executar(_, { periodo = 'hoje' }) {
			const { compras, completas } = await comprasDoMes();
			const hoje = inicioDeHoje();
			const inicio = { hoje, ontem: hoje - DIA, '7 dias': hoje - 6 * DIA, '30 dias': 0 }[periodo] ?? hoje;
			const fim = periodo === 'ontem' ? hoje : Infinity;
			const doPeriodo = compras.filter((c) => c.pagoEm >= inicio && c.pagoEm < fim);
			const r = resumirCompras(doPeriodo, 0);
			const nome = { hoje: 'Hoje', ontem: 'Ontem', '7 dias': 'Nos últimos 7 dias', '30 dias': 'Nos últimos 30 dias' }[periodo] ?? 'Hoje';
			// O mesmo tanto de tempo logo antes, quando ele cabe nos 30 dias que a loja traz
			const antes = periodo === '30 dias' ? null : resumirCompras(compras.filter((c) => c.pagoEm >= inicio - (periodo === '7 dias' ? 7 * DIA : DIA) && c.pagoEm < inicio), 0);
			const medio = r.qtd ? Math.round(r.total / r.qtd) : 0;
			const top = maisVendidos(doPeriodo, 8);
			const resposta = `${nome}: ${plural(r.qtd, 'venda paga', 'vendas pagas')}, somando **${formatarPreco(r.total, r.moeda)}**.`;
			const linhas = [
				...(r.qtd ? [`${icone('dinheiro')} **Valor médio:** ${formatarPreco(medio, r.moeda)}`] : []),
				...(antes ? [`${icone('historico')} **${periodo === '7 dias' ? 'Nos 7 dias anteriores' : periodo === 'ontem' ? 'Anteontem' : 'Ontem, o dia inteiro'}:** ${plural(antes.qtd, 'venda', 'vendas')} · ${formatarPreco(antes.total, antes.moeda)}`] : []),
				...(completas ? [] : [`${icone('aviso')} A loja tem mais vendas do que consigo ler de uma vez: os números são das mais novas.`]),
			];
			return {
				resposta,
				blocos: [...(linhas.length ? [linhas.join('\n')] : []), ...(top.length ? [`### ${icone('trofeu')} Mais vendidos\n${tabela(['Produto', 'Qtd'], top.map((p) => [p.nome, p.qtd]), 48)}`] : [])],
				dados: [resposta, ...linhas, `Mais vendidos: ${top.map((p) => `${p.nome} (${p.qtd})`).join('; ') || 'nenhum'}`].join('\n').replace(/<a?:\w+:\d+>\s?|\*\*/g, ''),
				registro: `${nome}: ${plural(r.qtd, 'venda', 'vendas')}`,
			};
		},
	},
	{
		id: 'pausar_vendas',
		nome: 'Pausar ou retomar as vendas',
		paraQue: 'pausa ou retoma as vendas pelo Discord (o site continua vendendo)',
		emoji: 'pausar',
		categoria: 'alteracao',
		nivel: 2,
		funcao: 'produtos',
		parametros: [{ nome: 'acao', oQue: 'o que fazer', obrigatorio: true, pergunta: 'Você quer pausar ou retomar as vendas?', opcoes: ['pausar', 'retomar'] }],
		mudanca({ guild }, { acao }) {
			const pausar = acao === 'pausar';
			if (lerVendas(guild.id).pausado === pausar) throw new ErroDaFerramenta(`as vendas pelo Discord já estão ${pausar ? 'pausadas' : 'abertas'}`);
			return { titulo: pausar ? 'Pausar as vendas pelo Discord' : 'Retomar as vendas pelo Discord', linhas: [pausar ? 'A vitrine e os posts avisam que as vendas estão pausadas e não abrem os produtos.' : 'A vitrine e os posts voltam a abrir os produtos.', 'O site continua vendendo do mesmo jeito.'], botao: pausar ? 'Pausar' : 'Retomar' };
		},
		executar({ guild }, { acao }) {
			mudarVendas(guild.id, (c) => void (c.pausado = acao === 'pausar'));
			agendarAtualizacao(guild, 500);
			return { resposta: acao === 'pausar' ? 'Vendas pelo Discord pausadas. O site continua vendendo.' : 'Vendas pelo Discord retomadas.' };
		},
	},
	{
		id: 'esconder_produto',
		nome: 'Esconder ou mostrar um produto',
		paraQue: 'tira um produto da vitrine do Discord ou coloca de volta (não muda o site)',
		emoji: 'olho',
		categoria: 'alteracao',
		nivel: 2,
		funcao: 'produtos',
		parametros: [
			{ nome: 'produto', oQue: 'o produto', obrigatorio: true, pergunta: 'Qual produto?', max: 100 },
			{ nome: 'acao', oQue: 'o que fazer', obrigatorio: true, pergunta: 'Você quer esconder ou mostrar o produto?', opcoes: ['esconder', 'mostrar'] },
		],
		parada: semLoja,
		async mudanca({ guild }, { produto, acao }) {
			const { cat, v } = await aVenda(guild.id);
			const p = umProduto(cat, v.produtos, produto);
			const mostrar = acao === 'mostrar';
			const nome = `**${trecho(p.nomeNaLoja, 80)}**`;
			if (p.escolhido === mostrar) throw new ErroDaFerramenta(`${nome} já ${mostrar ? 'aparece' : 'está fora'} no Discord`);
			return {
				titulo: `${mostrar ? 'Mostrar' : 'Esconder'} um produto no Discord`,
				linhas: [`${nome} ${mostrar ? 'volta para a' : 'sai da'} vitrine.`, 'No site, nada muda.', ...(mostrar && p.regra ? [`${icone('aviso')} Ele estava fora por causa das regras do Discord (${p.regra}): o servidor pode ser punido por isso.`] : [])],
				botao: mostrar ? 'Mostrar' : 'Esconder',
			};
		},
		async executar({ guild }, { produto, acao }) {
			const { cat, v } = await aVenda(guild.id);
			const p = umProduto(cat, v.produtos, produto);
			const mostrar = acao === 'mostrar';
			mudarVendas(guild.id, (c) => {
				// Um produto barrado pelas regras só aparece se estiver entre os liberados; os outros, se não estiverem entre os tirados
				const lista = p.regra ? 'liberados' : 'tirados';
				const fora = c[lista].filter((id) => id !== p.id);
				c[lista] = mostrar === !!p.regra ? [...fora, p.id] : fora;
			});
			agendarAtualizacao(guild);
			// Confiro no que ficou salvo, e não no que pretendia fazer
			const ficou = !!produtoAVenda(vitrineDasVendas(cat, lerVendas(guild.id)), p.id);
			if (ficou !== mostrar) throw new ErroDaFerramenta('a mudança não ficou salva. Tente pelo painel, em Vendas no Discord');
			return { resposta: `**${trecho(p.nomeNaLoja, 80)}** ${mostrar ? 'voltou para a' : 'saiu da'} vitrine do Discord. As mensagens dos canais mudam em alguns segundos.` };
		},
	},
);
