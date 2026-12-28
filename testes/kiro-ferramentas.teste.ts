/*
 * As 66 ferramentas do Kiro, uma a uma, com os módulos de verdade: o que cada uma responde, o que a IA recebe dela, o que
 * muda depois da confirmação (e só depois) e como ela conta que não deu. Quem pode usar cada uma está em kiro-acesso.
 */
import { readFileSync } from 'node:fs';
import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { BOT_ID, SRC, banco, checarPainel, client, conferir, erroDoDiscord, escrever, idsDe, igual, mensagem, ok, textos } from './apoio/discord';
import { DIA, HORA, LOJA, MINUTO, andar, daEntrega, entregaNova, iso, kiro as avaliacoes, site } from './apoio/site';
import { CONTAS, SEGREDOS, abrirTicket, aSos, atividade, canais, cargos, compraDeRobux, confirmar, entregaFeita, g, ia, iaFora, memoria, montar, mudancasNoSite, pedidoDoSite, pedidosDoSite, pessoas, registroDasFerramentas as registro, usar, venda, vitrine } from './apoio/kiro';

const mod = (nome: string) => require(`${SRC}/${nome}`);
const { painelDaResposta, painelDaConfirmacao } = mod('kiro/mensagens');
const { iniciarAlteracoes, mandarAlteracoes } = mod('logs/alteracoes');
type Reg = Record<string, any>;

/** Estas mostram as bolinhas coloridas do Olho de Deus. */
const COM_BOLINHAS = new Set(['ultimos_erros', 'saude_do_bot']);
/** Tudo o que a IA recebeu das ferramentas, para procurar o que não podia estar lá. */
const paraAIa: string[] = [];
const usadas = new Set<string>();
const porQue = (s: any) => `${s.tipo}: ${s.motivo ?? s.resultado?.resposta ?? s.pedido?.mudanca?.titulo ?? ''}`;

interface Visto {
	/** O que a pessoa vê, com os blocos. */
	tela: string;
	/** O que a IA recebe. */
	dados: string;
	botoes: string[];
	resultado: Reg;
}
function olhar(id: string, s: any): Visto {
	if (s.tipo !== 'feito') return { tela: '', dados: '', botoes: [], resultado: {} };
	usadas.add(id);
	const { resultado } = s;
	const p = painelDaResposta(g.id, { texto: resultado.resposta, resultado, lembrar: '' });
	checarPainel(`tela de ${id}`, p, { emojiDoUsuario: COM_BOLINHAS.has(id) });
	const dados = resultado.dados ?? [resultado.resposta, ...(resultado.blocos ?? [])].join('\n');
	paraAIa.push(dados);
	return { tela: textos(p), dados, botoes: idsDe(p), resultado };
}

/** Uma ferramenta que faz o que foi pedido. */
async function diz(quem: any, id: string, parametros: Reg, resposta: RegExp, nome: string, lugar: any = aSos): Promise<Visto> {
	const s = await usar(quem, id, parametros, lugar);
	ok(s.tipo === 'feito' && resposta.test(s.resultado.resposta), `${id}: ${nome}`, porQue(s));
	return olhar(id, s);
}
/** Uma recusa, uma falha ou uma pergunta, com o motivo de cada uma. */
async function naoDa(tipo: 'negado' | 'falha' | 'falta', quem: any, id: string, parametros: Reg, motivo: RegExp, nome: string, lugar: any = aSos) {
	const s = await usar(quem, id, parametros, lugar);
	ok(s.tipo === tipo && motivo.test(s.motivo), `${id}: ${nome}`, porQue(s));
}
/** Uma mudança: a confirmação mostra o que muda, nada muda antes dela, e depois muda de verdade. Sem `estado`, quem chama confere o efeito. */
async function muda(quem: any, id: string, parametros: Reg, o: { titulo: string; mostra?: RegExp[]; botao: string; resposta: RegExp; estado?: () => unknown }, nome: string, lugar: any = aSos): Promise<Visto> {
	const agora = () => JSON.stringify(o.estado?.() ?? null);
	const antes = agora();
	const s = await usar(quem, id, parametros, lugar);
	ok(s.tipo === 'confirmar', `${id}: ${nome}: pede a confirmação`, porQue(s));
	if (s.tipo !== 'confirmar') return olhar(id, s);
	const p = painelDaConfirmacao(s.pedido, s.ferramenta);
	checarPainel(`confirmação de ${id}`, p);
	const t = textos(p);
	igual([s.pedido.mudanca.titulo, s.pedido.mudanca.botao], [o.titulo, o.botao], `${id}: ${nome}: o título e o botão`);
	for (const r of o.mostra ?? []) ok(r.test(t), `${id}: ${nome}: a confirmação mostra ${r.source}`, t);
	igual(agora(), antes, `${id}: ${nome}: nada mudou antes de confirmar`);
	const r = await confirmar(quem, s, s.pedido.mudanca.palavra, lugar);
	ok(r.tipo === 'feito' && o.resposta.test(r.resultado.resposta), `${id}: ${nome}: a resposta`, porQue(r));
	if (o.estado) ok(agora() !== antes, `${id}: ${nome}: mudou de verdade`);
	return olhar(id, r);
}
const noTicket = (c: any, dono: any) => ({ tipo: 'ticket', canalId: c.id, audiencia: 5, donoDoTicket: dono.id });

conferir('as ferramentas do Kiro', async () => {
	// Um produto que as regras do Discord não deixam mostrar
	vitrine.produtos.push({ ...vitrine.produtos[3], id: 'prod_barrado', name: 'Conta Discord com Nitro', category_id: 'cat_contas', unit_amount: 1500 });
	await montar();
	iniciarAlteracoes(client);
	const { dona, ceo, adm, gerente, suporte, atendente, pedidos, ana, beto, duda, comum, outro } = pessoas;

	// ---------- A loja ----------
	const vendas = () => mod('vendas/dados').lerVendas(g.id);
	{
		const resumo = await diz(comum, 'buscar_produtos', {}, /^Temos 4 produtos em 3 categorias\./, 'sem busca, conta o que há');
		ok(/Contas: 2 produtos, a partir de R\$\s34,90/.test(resumo.dados) && /Gift Cards: 1 produto, esgotados/.test(resumo.dados), 'buscar_produtos: cada categoria com o menor preço', resumo.dados);
		igual(resumo.botoes, [LOJA], 'buscar_produtos: o botão da loja');
		const um = await diz(comum, 'buscar_produtos', { busca: 'valorant' }, /^\*\*Conta Valorant Radiante\*\*: \*\*R\$\s59,90\*\*, 2 em estoque\.$/, 'um produto, com preço e estoque');
		igual(um.botoes, [`${LOJA}/products/prod_valorant`, 'vndc:prod:prod_valorant'], 'buscar_produtos: comprar no site e os detalhes');
		const opcoes = await diz(comum, 'buscar_produtos', { busca: 'spotify' }, /^\*\*Spotify Premium\*\*: /, 'um produto com opções');
		ok(/1 mês: R\$\s9,90, .*5.*; 3 meses: R\$\s24,90, .*esgotado/i.test(opcoes.dados) && /1 mês/.test(opcoes.tela), 'buscar_produtos: cada opção com preço e estoque', opcoes.dados);
		// O estoque de cada opção é lido na hora
		vitrine.variantes[0].available_quantity = 4;
		andar(61_000);
		ok(/1 mês: R\$\s9,90, .*4/.test((await diz(comum, 'buscar_produtos', { busca: 'spotify' }, /Spotify/, 'de novo')).dados), 'buscar_produtos: o estoque das opções é o de agora');
		await diz(comum, 'buscar_produtos', { busca: 'steam' }, /^\*\*Gift Card Steam 50\*\*: está esgotado agora\.$/, 'um esgotado');
		const contas = await diz(comum, 'buscar_produtos', { busca: 'contas' }, /^Achei 2 produtos\.$/, 'pela categoria');
		ok(/Conta Valorant Radiante \(Contas\)/.test(contas.dados) && /Minecraft Java \(Contas\)/.test(contas.dados) && !/Discord com Nitro/.test(contas.tela + contas.dados), 'buscar_produtos: o que as regras do Discord barram não aparece', contas.dados);
		igual(contas.botoes, ['vndc:prod:prod_valorant', 'vndc:prod:prod_minecraft'], 'buscar_produtos: um botão por produto');
		await diz(comum, 'buscar_produtos', { estoque: 'esgotados' }, /^\*\*Gift Card Steam 50\*\*/, 'só os esgotados');
		await diz(comum, 'buscar_produtos', { estoque: 'com estoque' }, /^Achei 3 produtos\.$/, 'só com estoque');
		await diz(comum, 'buscar_produtos', { busca: 'playstation' }, /^Não achei nenhum produto com "playstation" na loja\.$/, 'o que não existe não é inventado');
		await diz(comum, 'buscar_produtos', { busca: 'valorant', estoque: 'esgotados' }, /^Não achei produto esgotado com "valorant" na loja\.$/, 'busca e estoque juntos');

		// Cupom
		await diz(comum, 'conferir_cupom', { codigo: 'bemvindo10' }, /^O cupom \*\*BEMVINDO10\*\* vale: .*10.*\n-# Use o código no pagamento, no site\.$/s, 'um que vale');
		await diz(comum, 'conferir_cupom', { codigo: 'BEMVINDO10', produto: 'valorant' }, /Em \*\*Conta Valorant Radiante\*\*, de R\$\s59,90 por \*\*R\$\s53,91\*\*\./, 'com o desconto no produto');
		await diz(comum, 'conferir_cupom', { codigo: 'BEMVINDO10', produto: 'spotify' }, /Em \*\*Spotify Premium \(1 mês\)\*\*, de R\$\s9,90 por \*\*R\$\s8,91\*\*\./, 'na opção mais em conta com estoque');
		await diz(comum, 'conferir_cupom', { codigo: 'ACABOU' }, /^Cupom \*\*ACABOU\*\*: /, 'um que acabou');
		await diz(comum, 'conferir_cupom', { codigo: 'NATAL2026' }, /^Cupom \*\*NATAL2026\*\*: /, 'um que não existe');
		await naoDa('falha', comum, 'conferir_cupom', { codigo: 'CHUTE6' }, /^foram muitas tentativas de cupom seguidas\. Tente de novo <t:\d+:R>$/, 'ninguém fica chutando códigos');
		await naoDa('falta', ana, 'conferir_cupom', {}, /^Qual é o código do cupom\?$/, 'sem o código, pergunta');
		await naoDa('falta', ana, 'conferir_cupom', { codigo: 'BEMVINDO10', produto: 'playstation' }, /^Não achei nenhum produto com "playstation"\. Como ele aparece na loja\?$/, 'um produto que não existe');

		// Os cupons que a equipe escolheu divulgar: só os que valem agora, e nenhum outro
		const { mudarKiro } = mod('kiro/dados');
		await diz(comum, 'cupons_da_loja', {}, /^A loja não está divulgando nenhum cupom agora\. Se você tem um código, me diga que eu confiro\.$/, 'nenhum escolhido');
		await diz(dona, 'cupons_da_loja', {}, /nenhum cupom agora\..*\n-# Os que eu divulgo você escolhe em \*\*\/painel → Kiro\*\*\.$/s, 'a dona fica sabendo onde escolher');
		const fim = Date.now() + 3 * DIA;
		vitrine.cupons.push(
			{ code: 'EQUIPE90', percent_off: 90, amount_off: null, use_count: 0, max_uses: null, active: true },
			{ code: 'GIFT5', percent_off: null, amount_off: 500, min_order_amount: 5000, max_order_amount: 20000, product_ids: ['prod_steam'], use_count: 0, max_uses: null, max_uses_per_customer: 1, ends_at: iso(fim), active: true },
			{ code: 'ONTEM', percent_off: 20, amount_off: null, use_count: 0, max_uses: null, ends_at: iso(Date.now() - DIA), active: true },
		);
		mudarKiro(g.id, (c: Reg) => void (c.cupons = ['BEMVINDO10', 'GIFT5', 'ACABOU', 'ONTEM', 'SUMIU']));
		const cupons = await diz(comum, 'cupons_da_loja', {}, /^Estes cupons valem agora\. É só usar o código no pagamento, no site\.$/, 'os que valem');
		ok(/\*\*BEMVINDO10\*\* · 10% de desconto/.test(cupons.tela) && /\*\*GIFT5\*\* · R\$\s5,00 de desconto/.test(cupons.tela), 'cupons_da_loja: cada um com o desconto', cupons.tela);
		for (const condicao of [/a partir de R\$\s50,00/, /de até R\$\s200,00/, /só para alguns produtos/, /Cada cliente pode usar uma vez/, new RegExp(`Vale até <t:${Math.floor(fim / 1000)}:f>`)]) ok(condicao.test(cupons.tela), `cupons_da_loja: conta a condição ${condicao}`, cupons.tela);
		ok(!/ACABOU|ONTEM|SUMIU|EQUIPE90/.test(cupons.tela + cupons.dados), 'cupons_da_loja: nem os que não valem, nem os que a equipe não escolheu', cupons.tela);
		mudarKiro(g.id, (c: Reg) => void (c.cupons = ['BEMVINDO10']));
		await diz(ana, 'cupons_da_loja', {}, /^Este cupom vale agora\. /, 'um só');
		andar(2 * MINUTO);
		vitrine.fora = true;
		await naoDa('falha', ana, 'cupons_da_loja', {}, /^a loja não respondeu agora\. Tente de novo daqui a pouco$/, 'com a loja fora do ar, não inventa, e o cliente não lê o erro técnico');
		ok(/fetch failed/.test((await atividade('kiro.falha', 1))[0].texto), 'cupons_da_loja: o registro guarda o motivo técnico');
		await naoDa('falha', suporte, 'cupons_da_loja', {}, /^não consegui falar com a Ereemby \(fetch failed\)$/, 'a equipe vê o motivo como veio');
		vitrine.fora = false;
		mudarKiro(g.id, (c: Reg) => void (c.cupons = []));

		// Aviso de estoque
		const temAviso = () => mod('vendas/dados').temAviso(g.id, ana.id, 'prod_steam', null);
		await diz(ana, 'meus_avisos_de_estoque', {}, /^Você não tem nenhum aviso de estoque esperando\.$/, 'nenhum aviso ainda');
		await naoDa('falha', ana, 'avisar_estoque', { produto: 'valorant' }, /^\*\*Conta Valorant Radiante\*\* está com estoque agora: dá para comprar já$/, 'com estoque, não precisa de aviso');
		await naoDa('falta', ana, 'avisar_estoque', { produto: 'contas' }, /^Achei mais de um produto: \*\*.*Valorant.*\*\*, \*\*.*Minecraft.*\*\*\. Qual deles\?$/, 'com dois, pergunta qual');
		await naoDa('falta', ana, 'avisar_estoque', {}, /^Qual produto você quer que eu acompanhe\?$/, 'sem o produto, pergunta');
		await naoDa('falha', ana, 'avisar_estoque', { produto: 'steam', acao: 'cancelar' }, /^você não tem um aviso de \*\*Gift Card Steam 50\*\*$/, 'não cancela o que não existe');
		await muda(ana, 'avisar_estoque', { produto: 'steam' }, { titulo: 'Avisar quando chegar', mostra: [/DM quando \*\*Gift Card Steam 50\*\* voltar/], botao: 'Quero o aviso', resposta: /^Pronto: te aviso na DM quando \*\*Gift Card Steam 50\*\* voltar\./, estado: temAviso }, 'pedir o aviso');
		await naoDa('falha', ana, 'avisar_estoque', { produto: 'steam' }, /^você já vai receber o aviso de \*\*Gift Card Steam 50\*\*$/, 'um aviso só');
		const avisos = await diz(ana, 'meus_avisos_de_estoque', {}, /^Você tem 1 aviso de estoque\.$/, 'o aviso pedido');
		ok(/Gift Card Steam 50/.test(avisos.tela) && avisos.botoes.length === 1, 'meus_avisos_de_estoque: qual é, e o botão para cancelar', avisos);
		await muda(ana, 'avisar_estoque', { produto: 'steam', acao: 'cancelar' }, { titulo: 'Cancelar o aviso de estoque', mostra: [/não recebe mais a DM/], botao: 'Cancelar o aviso', resposta: /^Cancelei o aviso de \*\*Gift Card Steam 50\*\*\.$/, estado: temAviso }, 'cancelar o aviso');
		mod('vendas/dados').mudarVendas(g.id, (c: any) => void (c.avisos = false));
		await naoDa('falha', ana, 'avisar_estoque', { produto: 'steam' }, /^os avisos de estoque estão desligados neste servidor$/, 'com os avisos desligados');
		mod('vendas/dados').mudarVendas(g.id, (c: any) => void (c.avisos = true));

		// A equipe
		const estoque = await diz(suporte, 'estoque_da_loja', {}, /^1 produto está sem estoque, de 5 à venda\. Contando cada opção, são 2 esgotadas e 1 com 3 unidades ou menos\.$/, 'a loja inteira');
		ok(/Produtos sem estoque nenhum: Gift Card Steam 50\n/.test(estoque.dados) && /Acabando: Conta Valorant Radiante \(2\)/.test(estoque.dados), 'estoque_da_loja: quais são', estoque.dados);
		ok(/Esgotados/.test(estoque.tela) && /Acabando/.test(estoque.tela) && /Spotify Premium: 3 meses/.test(estoque.tela), 'estoque_da_loja: as duas tabelas', estoque.tela);
		ok(!/### .*Acabando/.test((await diz(suporte, 'estoque_da_loja', { filtro: 'esgotados' }, /sem estoque/, 'só os esgotados')).tela), 'estoque_da_loja: o filtro tira a outra tabela');
		ok(!/### .*Esgotados/.test((await diz(suporte, 'estoque_da_loja', { filtro: 'acabando' }, /sem estoque/, 'só os que acabam')).tela), 'estoque_da_loja: e o contrário');
		const semana = await diz(adm, 'resumo_de_vendas', { periodo: '7 dias' }, /^Nos últimos 7 dias: 5 vendas pagas, somando \*\*R\$\s916,60\*\*\.$/, 'a semana');
		ok(/Valor médio: R\$\s183,32/.test(semana.dados) && /Nos 7 dias anteriores: 0 vendas/.test(semana.dados) && /Mais vendidos: .*Minecraft Java \(2\)/.test(semana.dados), 'resumo_de_vendas: a média, a semana de antes e os mais vendidos', semana.dados);
		ok(!/anterior|Ontem/.test((await diz(adm, 'resumo_de_vendas', { periodo: '30 dias' }, /^Nos últimos 30 dias: 5 vendas pagas/, 'o mês')).dados), 'resumo_de_vendas: no mês, não compara com o que a loja não traz');
		const [hoje, ontem] = [await diz(adm, 'resumo_de_vendas', {}, /^Hoje: /, 'sem período, hoje'), await diz(adm, 'resumo_de_vendas', { periodo: 'ontem' }, /^Ontem: /, 'ontem')].map((x) => Number(/: (\d+) venda/.exec(x.dados)?.[1]));
		igual(hoje + ontem, 2, 'resumo_de_vendas: as duas últimas compras ficam entre hoje e ontem');

		// O que muda na vitrine do Discord
		await naoDa('falha', adm, 'pausar_vendas', { acao: 'retomar' }, /^as vendas pelo Discord já estão abertas$/, 'já estão abertas');
		await muda(adm, 'pausar_vendas', { acao: 'pausar' }, { titulo: 'Pausar as vendas pelo Discord', mostra: [/O site continua vendendo/], botao: 'Pausar', resposta: /^Vendas pelo Discord pausadas\. O site continua vendendo\.$/, estado: () => vendas().pausado }, 'pausar');
		igual((await diz(comum, 'buscar_produtos', { busca: 'valorant' }, /Valorant/, 'com as vendas pausadas')).botoes, [`${LOJA}/products/prod_valorant`], 'buscar_produtos: pausado, só o site');
		await naoDa('falha', adm, 'pausar_vendas', { acao: 'pausar' }, /^as vendas pelo Discord já estão pausadas$/, 'já estão pausadas');
		await muda(adm, 'pausar_vendas', { acao: 'retomar' }, { titulo: 'Retomar as vendas pelo Discord', botao: 'Retomar', resposta: /^Vendas pelo Discord retomadas\.$/, estado: () => vendas().pausado }, 'retomar');
		const some = () => vendas().tirados;
		await muda(adm, 'esconder_produto', { produto: 'minecraft', acao: 'esconder' }, { titulo: 'Esconder um produto no Discord', mostra: [/\*\*Minecraft Java\*\* sai da vitrine/, /No site, nada muda/], botao: 'Esconder', resposta: /^\*\*Minecraft Java\*\* saiu da vitrine do Discord\./, estado: some }, 'esconder');
		await diz(comum, 'buscar_produtos', { busca: 'minecraft' }, /^Não achei nenhum produto com "minecraft"/, 'o escondido não aparece');
		await naoDa('falha', adm, 'esconder_produto', { produto: 'minecraft', acao: 'esconder' }, /^\*\*Minecraft Java\*\* já está fora no Discord$/, 'já está fora');
		await muda(adm, 'esconder_produto', { produto: 'minecraft', acao: 'mostrar' }, { titulo: 'Mostrar um produto no Discord', mostra: [/volta para a vitrine/], botao: 'Mostrar', resposta: /^\*\*Minecraft Java\*\* voltou para a vitrine do Discord\./, estado: some }, 'mostrar de novo');
		await naoDa('falha', adm, 'esconder_produto', { produto: 'minecraft', acao: 'mostrar' }, /^\*\*Minecraft Java\*\* já aparece no Discord$/, 'já aparece');
		await muda(adm, 'esconder_produto', { produto: 'Conta Discord com Nitro', acao: 'mostrar' }, { titulo: 'Mostrar um produto no Discord', mostra: [/por causa das regras do Discord .*: o servidor pode ser punido por isso/], botao: 'Mostrar', resposta: /voltou para a vitrine/, estado: () => vendas().liberados }, 'um barrado, com o aviso das regras');
		await muda(adm, 'esconder_produto', { produto: 'Conta Discord com Nitro', acao: 'esconder' }, { titulo: 'Esconder um produto no Discord', botao: 'Esconder', resposta: /saiu da vitrine/, estado: () => vendas().liberados }, 'e ele volta a ficar barrado');
		igual([vendas().tirados, vendas().liberados], [[], []], 'esconder_produto: no fim, tudo como estava');

		// A loja fora do ar
		vitrine.fora = true;
		andar(5 * MINUTO);
		await naoDa('falha', suporte, 'consultar_pedido', { numero: 'ord_ana1' }, /loja|Ereemby|respond/i, 'com a loja fora, conta o motivo');
		vitrine.fora = false;
		andar(MINUTO);
	}

	// ---------- As compras da pessoa ----------
	{
		const minhas = await diz(ana, 'meus_pedidos', {}, /^Você tem 2 compras\. Nenhuma das mais novas espera entrega\.$/, 'as compras dela, da conta do site');
		ok(/Conta Valorant Radiante/.test(minhas.dados) && /Minecraft Java/.test(minhas.dados) && !/Produto Do Terceiro|Spotify/.test(minhas.dados + minhas.tela), 'meus_pedidos: só as dela', minhas.dados);
		await diz(ana, 'meus_pedidos', { busca: 'netflix' }, /^Não achei uma compra sua com "netflix"\. As suas mais novas: .*Minecraft Java/, 'uma que ela não comprou');
		const daBusca = await diz(beto, 'meus_pedidos', { busca: 'spotify' }, /^\*\*Spotify Premium \(1 mês\)\*\*: /, 'pelo e-mail que a pessoa confirmou');
		ok(!daBusca.dados.includes('beto@'), 'meus_pedidos: sem o e-mail', daBusca.dados);
		await diz(duda, 'meus_pedidos', {}, /^\*\*Minecraft Java\*\*: /, 'pelo Discord que está na loja');
		// Robux: a loja diz que foi pago, e o site diz em que passo a entrega está
		pedidoDoSite('ROBLOX-0003', 'robux', duda.id);
		venda('ord_site_roblox0003', { discord: duda.id, email: 'duda@exemplo.com', produto: '1.000 Robux', produtoId: 'prod_robux', valor: 3990, ha: HORA, entregue: false });
		andar(10 * MINUTO);
		const robux = await diz(duda, 'meus_pedidos', { busca: 'ROBLOX-0003' }, /^\*\*1\.000 Robux\*\*: Aguardando entrega\.$/, 'o passo do site, pelo número de lá');
		ok(/#ROBLOX-0003/.test(robux.dados), 'meus_pedidos: com o número do site', robux.dados);
		await diz(duda, 'meus_pedidos', {}, /^Você tem 2 compras\. 1 ainda espera a entrega\.$/, 'quantas ainda não chegaram');
		pedidosDoSite.delete('ROBLOX-0003');

		const cadastro = await diz(ana, 'meu_cadastro', {}, /^Isto é o que a loja sabe de você:$/, 'a conta ligada');
		ok(/an•+@/.test(cadastro.tela) && !cadastro.tela.includes(SEGREDOS.email) && !cadastro.dados.includes('@') && /está ligada/.test(cadastro.dados), 'meu_cadastro: o e-mail escondido, e a IA nem isso', cadastro);
		const doBeto = await diz(beto, 'meu_cadastro', {}, /^Isto é o que a loja sabe de você:$/, 'só o e-mail confirmado');
		igual(doBeto.dados, 'Não há conta do site ligada a este Discord. Há um e-mail de compra confirmado aqui.', 'meu_cadastro: a IA sabe que há um e-mail, e não qual');
		// O site fora do ar não vira "você não tem conta"
		CONTAS.fora = true;
		andar(HORA);
		const semSite = await diz(comum, 'meu_cadastro', {}, /^Isto é o que a loja sabe de você:$/, 'com o site fora');
		ok(/Não consegui ler a sua conta no site/.test(semSite.tela) && semSite.dados === 'Não consegui ler a conta do site agora.', 'meu_cadastro: com o site fora, não diz que não há conta', semSite);
		CONTAS.fora = false;
		andar(HORA);
	}

	// ---------- Os pedidos do site ----------
	{
		const todos = await diz(dona, 'pedidos_pendentes', {}, /^4 pedidos esperam a equipe: 1 de Robux, 1 de Gamepass, 2 encomendas\.$/, 'tudo o que espera');
		ok(/#ROBLOX-0001: 1\.000 Robux, Aguardando entrega, desde /.test(todos.dados) && /#GAMEPASS-0001/.test(todos.dados) && !/0002/.test(todos.dados + todos.tela), 'pedidos_pendentes: quais são, sem os entregues', todos.dados);
		igual(todos.botoes, ['plp:lista:todas'], 'pedidos_pendentes: a lista, na conversa particular');
		igual((await diz(dona, 'pedidos_pendentes', { categoria: 'robux' }, /^1 pedido espera a equipe: 1 de Robux\.$/, 'uma categoria', { tipo: 'canal', canalId: canais.equipe.id, audiencia: 3 })).botoes, ['plp:abrir:ROBLOX-0001'], 'pedidos_pendentes: num canal, o botão do pedido');
		await diz(pedidos, 'pedidos_pendentes', {}, /^2 pedidos esperam a equipe: 1 de Robux, 1 de Gamepass\.$/, 'quem não cuida das encomendas não as conta');
		await diz(dona, 'pedidos_pendentes', { categoria: 'roleta' }, /^Nenhum pedido espera a equipe agora\.$/, 'nada esperando');
		site.fora = true;
		await naoDa('falha', dona, 'pedidos_pendentes', {}, /site|respond/i, 'com o site fora, conta o motivo');
		site.fora = false;

		for (const jeito of ['ROBLOX-0001', '#roblox-0001', 'roblox 0001'].entries()) await diz(suporte, 'consultar_pedido', { numero: jeito[1] }, /^O pedido \*\*#ROBLOX-0001\*\* \(1\.000 Robux\) está em “Aguardando entrega”\.$/, `o número escrito "${jeito[1]}"`);
		const um = await diz(suporte, 'consultar_pedido', { numero: 'ROBLOX-0001' }, /ROBLOX-0001/, 'de novo');
		ok(/Valor: R\$\s39,90\n/.test(um.dados) && /Ticket: não tem\n/.test(um.dados) && /Próximos passos possíveis: .*Em entrega/.test(um.dados), 'consultar_pedido: o que a equipe precisa saber', um.dados);
		igual(um.botoes, ['plp:abrir:ROBLOX-0001'], 'consultar_pedido: o botão que abre o pedido');
		const daLoja = await diz(dona, 'consultar_pedido', { numero: 'ord_ana1' }, /^Pedido `ord_ana1`: pag[oa]\. /, 'uma compra da loja');
		ok(/Itens: Conta Valorant Radiante: entregue$/.test(daLoja.dados) && /R\$\s59,90/.test(daLoja.dados), 'consultar_pedido: os itens e a entrega, sem o conteúdo', daLoja.dados);
		await naoDa('falha', dona, 'consultar_pedido', { numero: 'ord_naoexiste' }, /^não achei o pedido \*\*ord\\?_naoexiste\*\* na loja$/, 'um que a loja não tem');
		await naoDa('falha', dona, 'consultar_pedido', { numero: 'ROBLOX-9999' }, /^não achei o pedido \*\*ROBLOX-9999\*\* no site$/, 'um que o site não tem');
		await naoDa('falta', dona, 'consultar_pedido', { numero: 'aquele de ontem' }, /^Não entendi o número\. Ele é como ROBLOX-0001/, 'um número que não é número');

		const situacao = () => [pedidosDoSite.get('ROBLOX-0001')!.pedido.status, mudancasNoSite.length];
		await naoDa('falha', suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0001', status: 'aguardando entrega' }, /já está em “Aguardando entrega”$/, 'onde ele já está');
		await naoDa('falta', suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0001', status: 'cancelado' }, /^Para qual status\? Dá para escolher: em atendimento, aguardando entrega, em entrega, entregue\.$/, 'cancelar não é por aqui');
		await muda(suporte, 'mudar_status_do_pedido', { numero: 'roblox-0001', status: 'em entrega', observacao: 'mandando agora' }, { titulo: 'Mudar o status de um pedido', mostra: [/\*\*Pedido:\*\* \*\*#ROBLOX-0001\*\*/, /\*\*Agora:\*\* Aguardando entrega/, /\*\*Depois:\*\* Em entrega/, /\*\*Observação:\*\* mandando agora/], botao: 'Mudar o status', resposta: /^O pedido \*\*#ROBLOX-0001\*\* agora está em “Em entrega”\.$/, estado: situacao }, 'avançar');
		igual([mudancasNoSite[0].status, mudancasNoSite[0].atendente.id], ['em_entrega', suporte.id], 'mudar_status_do_pedido: o site sabe quem foi');
		await naoDa('falta', suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0001', status: 'entregue' }, /^Qual é o comprovante da entrega/, 'sem comprovante não conclui');
		await muda(suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0001', status: 'entregue', comprovante: 'https://exemplo.com/print.png' }, { titulo: 'Mudar o status de um pedido', mostra: [/\*\*Comprovante:\*\* .*exemplo\.com\/print\.png/, /Eu não entrego nem pago: só confirme se isso já foi feito/], botao: 'Confirmar a entrega', resposta: /agora está em “Entregue”/, estado: situacao }, 'concluir');
		await naoDa('falha', suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0001', status: 'em entrega' }, /está em “Entregue” e não vai para “Em entrega”\. Daqui para a frente, só a loja muda$/, 'um entregue não volta');
		// Uma compra da Loja de Robux com duas contas: um pedido por conta
		for (const [k, [usuario, robux]] of ([['ana_principal', 1000], ['ana_reserva', 500]] as const).entries())
			pedidoDoSite(`ROBLOX-0012-${k + 1}`, 'robux', ana.id, k ? 'em_entrega' : 'aguardando_entrega', { roblox: { usuario, id: `900000${k + 1}`, verificado: true }, produto: { nome: `${robux.toLocaleString('pt-BR')} Robux (conta ${k + 1} de 2)`, quantidade: 1, metodo_entrega: 'plus' }, robux: { quantidade: robux, conta: k + 1, contas: 2, total_da_compra: 1500 }, compra: { order_id: 'ROBLOX-0012', payment_method: 'SALDO + PIX', total_price: 79.8 } });
		for (const x of [1, 2]) pedidosDoSite.get(`ROBLOX-0012-${x}`)!.pedido.id_loja = 'ord_duascontas';
		for (const busca of ['ROBLOX-0012', '#roblox-0012', 'ord_duascontas']) {
			const compra = await diz(suporte, 'consultar_pedido', { numero: busca }, /^A compra \*\*#ROBLOX-0012\*\* tem 2 pedidos, cada um com a entrega dele\.$/, `a compra inteira, por "${busca}"`);
			ok(/#ROBLOX-0012-1: conta @ana_principal \(1 de 2\), 1\.000 Robux, Aguardando entrega\n#ROBLOX-0012-2: conta @ana_reserva \(2 de 2\), 500 Robux, Em entrega$/.test(compra.dados), 'consultar_pedido: cada conta da compra, com quanto recebe e como está', compra.dados);
			igual(compra.botoes, ['plp:abrir:ROBLOX-0012'], 'consultar_pedido: o botão abre a compra');
		}
		const conta = await diz(suporte, 'consultar_pedido', { numero: 'ROBLOX-0012-2' }, /^O pedido \*\*#ROBLOX-0012-2\*\* \(500 Robux\) está em “Em entrega”\.$/, 'uma conta só');
		ok(/@ana_reserva \(2 de 2\)/.test(conta.dados) && /Saldo \+ Pix/i.test(conta.dados), 'consultar_pedido: de quem são os Robux e como pagou', conta.dados);
		await naoDa('falta', suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0012', status: 'entregue', comprovante: 'x' }, /^Essa compra tem 2 pedidos: #ROBLOX-0012-1 \(`@ana_principal`\), #ROBLOX-0012-2 \(`@ana_reserva`\)\. Qual deles\?$/, 'para mudar, pergunta qual das contas');
		await muda(suporte, 'mudar_status_do_pedido', { numero: 'ROBLOX-0012-2', status: 'entregue', comprovante: 'print' }, { titulo: 'Mudar o status de um pedido', mostra: [/#ROBLOX-0012-2/], botao: 'Confirmar a entrega', resposta: /agora está em “Entregue”/, estado: () => ['ROBLOX-0012-1', 'ROBLOX-0012-2'].map((n) => pedidosDoSite.get(n)!.pedido.status) }, 'uma conta por vez');
		igual(['ROBLOX-0012-1', 'ROBLOX-0012-2'].map((n) => pedidosDoSite.get(n)!.pedido.status), ['aguardando_entrega', 'entregue'], 'mudar_status_do_pedido: a outra conta continua esperando');
		// Paga sem a conta do Roblox
		pedidoDoSite('ROBLOX-0013', 'robux', ana.id, 'aguardando_entrega', { roblox: { usuario: null, id: null, verificado: false } });
		// Pelo ID da loja, só o site sabe o que é: quem não cuida de prêmios não vê o de uma Roleta
		pedidoDoSite('ROLETA-0077', 'roleta', ana.id, 'premio_pendente', { roleta: { resultado_robux: 400 } });
		pedidosDoSite.get('ROLETA-0077')!.pedido.id_loja = 'ord_daroleta';
		await naoDa('negado', suporte, 'consultar_pedido', { numero: 'ord_daroleta' }, /não tem o cargo/, 'o ID de um prêmio, por quem não cuida deles');
		await naoDa('negado', suporte, 'mudar_status_do_pedido', { numero: 'ord_daroleta', status: 'entregue', comprovante: 'x' }, /não tem o cargo/, 'nem para mudar');
		pedidosDoSite.delete('ROLETA-0077');
		ok(/falta a conta do Roblox/i.test((await diz(suporte, 'consultar_pedido', { numero: 'ROBLOX-0013' }, /#ROBLOX-0013/, 'sem a conta')).dados), 'consultar_pedido: a compra paga sem a conta diz o que falta');
		for (const n of ['ROBLOX-0012-1', 'ROBLOX-0012-2', 'ROBLOX-0013']) pedidosDoSite.delete(n);
		// Os prêmios têm o módulo deles, que é quem paga
		pedidoDoSite('RASPADINHA-0001', 'raspadinha', ana.id);
		await naoDa('falha', dona, 'mudar_status_do_pedido', { numero: 'RASPADINHA-0001', status: 'entregue', comprovante: 'x' }, /^o módulo Prêmios está ligado e cuida deste prêmio: mude o status por lá$/, 'um prêmio é no módulo Prêmios');
		pedidosDoSite.delete('RASPADINHA-0001');
	}

	// ---------- Encomendas, pedidos de estoque, prêmios e lista de espera ----------
	{
		const enc = mod('encomendas/dados');
		const abertas = await diz(suporte, 'encomendas_abertas', {}, /^2 encomendas em aberto: 2 esperando atendimento\.$/, 'as duas');
		ok(/#ENCOMENDA-0001, Roblox, orçamento R\$ 50, Aguardando atendimento, recebida há /.test(abertas.dados), 'encomendas_abertas: qual é cada uma', abertas.dados);
		const como = (n: number) => () => enc.verEncomendas(g.id).lista.find((e: any) => e.numero === n).situacao;
		await naoDa('falha', suporte, 'mudar_encomenda', { encomenda: '9', acao: 'atender' }, /^não há uma encomenda #ENCOMENDA-0009$/, 'uma que não existe');
		await naoDa('falha', suporte, 'mudar_encomenda', { encomenda: '1', acao: 'reabrir' }, /^ela já está aguardando atendimento$/, 'já está assim');
		await naoDa('falta', suporte, 'mudar_encomenda', { encomenda: 'a do Roblox', acao: 'atender' }, /^Isso não parece um número\. Qual é o número da encomenda\?$/, 'o número é um número');
		await muda(suporte, 'mudar_encomenda', { encomenda: '#1', acao: 'atender' }, { titulo: 'Atender uma encomenda', mostra: [/#ENCOMENDA-0001 · Roblox/, /Aguardando atendimento → \*\*Em atendimento\*\*/], botao: 'Atender', resposta: /^#ENCOMENDA-0001 está \*\*Em atendimento\*\*\./, estado: como(1) }, 'atender');
		await muda(suporte, 'mudar_encomenda', { encomenda: '1', acao: 'concluir' }, { titulo: 'Concluir uma encomenda', botao: 'Concluir', resposta: /está \*\*Concluída\*\*\./, estado: como(1) }, 'concluir');
		await naoDa('falha', suporte, 'mudar_encomenda', { encomenda: '1', acao: 'cancelar' }, /^ela está concluída, e daí não dá para cancelar$/, 'uma concluída não é cancelada');
		await diz(suporte, 'encomendas_abertas', {}, /^1 encomenda em aberto: 1 esperando atendimento\.$/, 'a que sobrou');
		await muda(suporte, 'mudar_encomenda', { encomenda: '2', acao: 'cancelar' }, { titulo: 'Cancelar uma encomenda', botao: 'Cancelar', resposta: /está \*\*Cancelada\*\*\./, estado: como(2) }, 'cancelar');
		await diz(suporte, 'encomendas_abertas', {}, /^Nenhuma encomenda em aberto\.$/, 'nenhuma');
		enc.mudarEncomendas(g.id, (d: any) => void (d.ativo = false));
		await naoDa('falha', suporte, 'encomendas_abertas', {}, /^as encomendas do site estão desligadas$/, 'com o módulo desligado');
		enc.mudarEncomendas(g.id, (d: any) => void (d.ativo = true));

		const reposicao = await diz(suporte, 'pedidos_de_estoque', {}, /^3 pedidos de estoque esperam aviso, de 2 produtos\.$/, 'os que esperam');
		ok(/\nNitro Gaming: 2 pedidos\nConta Fortnite: 1 pedido$/.test(reposicao.dados), 'pedidos_de_estoque: escrito de dois jeitos, conta junto', reposicao.dados);
		for (const k of [0, 1, 2]) mod('estoque/dados').marcarAvisado(g.id, `pe${k}`, suporte.id);
		await diz(suporte, 'pedidos_de_estoque', {}, /^Nenhum pedido de estoque esperando\.$/, 'todos avisados');

		const premios = await diz(dona, 'premios_pendentes', {}, /^2 prêmios esperam a equipe: 1 da Raspadinha Pix \(R\$\s50,00\) e 1 da Roleta Robux \(500 Robux\)\.$/, 'os dois tipos');
		ok(!premios.tela.includes('Ganhador') && !premios.tela.includes(SEGREDOS.pix), 'premios_pendentes: sem o nome e sem a chave Pix, nem na tela', premios.tela);
		await diz(dona, 'premios_pendentes', { tipo: 'robux' }, /^1 prêmio espera a equipe: 1 da Roleta Robux \(500 Robux\)\.$/, 'um tipo só');
		mod('premios/banco').transacao((e: any) => void (e.config.ativo = false));
		await naoDa('falha', dona, 'premios_pendentes', {}, /^os prêmios estão desligados neste servidor$/, 'com o módulo desligado');
		mod('premios/banco').transacao((e: any) => void (e.config.ativo = true));

		const { mudarRestock } = mod('restock/dados');
		mudarRestock(g.id, (c: any) => void (c.ativo = false));
		await naoDa('falha', suporte, 'lista_de_espera', {}, /^as notificações de restock estão desligadas neste servidor$/, 'com o módulo desligado');
		mudarRestock(g.id, (c: any) => void (c.ativo = true));
		await diz(suporte, 'lista_de_espera', {}, /^12 pessoas esperam a volta de algum produto pelo Discord\.$/, 'quem espera');
		site.saudeDoWhatsapp = { esperando: 3, para_avisar: 1, avisados: 2 };
		const comWhats = await diz(suporte, 'lista_de_espera', {}, /^12 pessoas esperam a volta de algum produto pelo Discord, e 3 pelo WhatsApp\.$/, 'e pelo WhatsApp');
		ok(/WhatsApp: 3 esperando, 1 para avisar/.test(comWhats.dados), 'lista_de_espera: a parte do WhatsApp', comWhats.dados);
		site.fora = true;
		await naoDa('falha', suporte, 'lista_de_espera', {}, /site|respond/i, 'com o site fora, não inventa o número');
		site.fora = false;
	}

	// ---------- Entregas por DM, clientes, streamings e avaliações ----------
	{
		const falhou = entregaNova(ana.id, [SEGREDOS.entregue]);
		Object.assign(daEntrega(falhou), { estado: 'falha_no_envio', motivo: 'a DM está fechada' });
		daEntrega(entregaNova(duda.id, [SEGREDOS.entregue])).estado = 'entregue_por_dm';
		andar(MINUTO);
		const entregas = await diz(dona, 'entregas_por_dm', {}, /^Entregas na DM: 1 feita, 1 com falha, 1 esperando a equipe\.$/, 'os números');
		ok(/\nFalha: .*: a DM está fechada/.test(entregas.dados) && /\nPedidos de avaliação: \d+ esperando/.test(entregas.dados), 'entregas_por_dm: por que falhou, e os pedidos de avaliação', entregas.dados);
		const { mudarEntregas, mudarFeedback } = mod('posvenda/dados');
		mudarEntregas(g.id, (c: any) => void (c.ativo = false));
		ok(/^As entregas por DM estão desligadas neste servidor\.\nPedidos de avaliação:/.test((await diz(dona, 'entregas_por_dm', {}, /^As entregas por DM estão desligadas neste servidor\.$/, 'só os pedidos de avaliação ligados')).dados), 'entregas_por_dm: a IA sabe que as entregas estão desligadas');
		mudarFeedback(g.id, (c: any) => void (c.ativo = false));
		await naoDa('falha', dona, 'entregas_por_dm', {}, /^as entregas e os pedidos de avaliação por DM estão desligados$/, 'com os dois desligados');
		mudarEntregas(g.id, (c: any) => void (c.ativo = true));
		mudarFeedback(g.id, (c: any) => void (c.ativo = true));

		const ficha = await diz(dona, 'ver_cliente', { pessoa: `<@${ana.id}>` }, new RegExp(`^<@${ana.id}> tem 2 pedidos no site: 2 entregues, 0 sem entrega e 0 cancelados ou reembolsados\\.$`), 'um cliente');
		ok(/^O cliente tem 2 pedidos no site/.test(ficha.dados) && /#1001, .*Conta Valorant Radiante/.test(ficha.dados) && !/Ana|@/.test(ficha.dados), 'ver_cliente: a IA recebe as compras, sem o nome e sem o e-mail', ficha.dados);
		igual(ficha.botoes, [`cli:atualizar:${ana.id}`], 'ver_cliente: a ficha completa fica no botão, para quem pode');
		await diz(dona, 'ver_cliente', { pessoa: 'ana cliente' }, new RegExp(`^<@${ana.id}> tem`), 'pelo nome no servidor');
		await diz(dona, 'ver_cliente', { pessoa: comum.id }, /não ligou este Discord a nenhuma conta do site\.$/, 'quem não tem conta');
		await naoDa('falta', dona, 'ver_cliente', { pessoa: 'fulano de tal' }, /^Não achei essa pessoa no servidor\./, 'um nome que não existe');
		CONTAS.fora = true;
		await naoDa('falha', dona, 'ver_cliente', { pessoa: ana.id }, /site|respond/i, 'com o site fora, conta o motivo');
		CONTAS.fora = false;
		andar(HORA);

		const st = mod('streamings/dados');
		await diz(ana, 'minhas_assinaturas', {}, /^A sua assinatura de \*\*Netflix \(Perfil privado\)\*\* vence em \d\d\/\d\d\/\d{4}, \d dias?\.$/, 'quando vence');
		await diz(comum, 'minhas_assinaturas', {}, /^Não achei nenhuma assinatura ligada ao seu Discord\./, 'quem não tem nenhuma');
		const todas = await diz(dona, 'assinaturas_dos_clientes', {}, /^2 assinaturas em andamento\. 1 vence nos próximos 7 dias\.$/, 'as em andamento');
		ok(/ST-0001, Netflix \(Perfil privado\): perto de vencer, vence em /.test(todas.dados) && !todas.dados.includes('<@') && todas.tela.includes(`<@${ana.id}>`), 'assinaturas_dos_clientes: a IA não recebe de quem é; a tela mostra', todas);
		await diz(dona, 'assinaturas_dos_clientes', { filtro: 'vencidas' }, /^Nenhuma assinatura \(vencidas\)\. 1 vence/, 'nenhuma vencida');
		await diz(dona, 'assinaturas_dos_clientes', { busca: 'disney' }, /^1 assinatura com essa busca\./, 'pelo serviço');
		mod('streamings/assinaturas').cancelar(g.id, 1, 'pediu', dona.id);
		await diz(ana, 'minhas_assinaturas', {}, /^Nenhuma assinatura sua está valendo agora\.$/, 'uma cancelada não vale mais');
		await diz(dona, 'assinaturas_dos_clientes', { filtro: 'canceladas' }, /^1 assinatura \(canceladas\)\. Nenhuma vence nos próximos 7 dias\.$/, 'as canceladas');
		st.mudarConfig(g.id, (c: any) => void (c.ativo = false));
		await naoDa('falha', dona, 'assinaturas_dos_clientes', {}, /^a administração de streamings está desligada$/, 'com o módulo desligado');
		st.mudarConfig(g.id, (c: any) => void (c.ativo = true));

		const notas = await diz(comum, 'avaliacoes_da_loja', {}, /^Nota média 5,0 de 5 nas 2 avaliações mais recentes\.$/, 'a nota');
		ok(/- 5\/5, Conta Valorant Radiante: "Chegou na hora, recomendo!"/.test(notas.dados), 'avaliacoes_da_loja: o que disseram, com o produto', notas.dados);
		avaliacoes.fila.push({ seq: 3, id: 'av_ruim', nota: 2, criada_em: iso(), aprovada: true, pedido_id: 'ord_x9', produto_id: 'prod_minecraft', variante_id: null, comentario: 'Demorou' });
		andar(HORA);
		await diz(comum, 'avaliacoes_da_loja', {}, /^Nota média 4,0 de 5 nas 3 avaliações mais recentes\.$/, 'uma nota ruim também conta');
		await diz(comum, 'avaliacoes_da_loja', { produto: 'minecraft' }, /^Nota média 2,0 de 5 na única avaliação recente de "minecraft"\.$/, 'de um produto');
		await diz(comum, 'avaliacoes_da_loja', { produto: 'netflix' }, /^Não achei avaliações recentes de "netflix"\.$/, 'de um produto sem avaliação');
	}

	// ---------- Tickets ----------
	const abertos = () => Object.values<any>(mod('tickets/dados').lerTickets(g.id).abertos);
	const numeroDo = (c: any) => abertos().find((t) => t.canalId === c.id)?.numero;
	{
		await naoDa('falta', comum, 'abrir_ticket', {}, /^Conte em poucas palavras o que você precisa, para eu abrir o ticket\.$/, 'sem o motivo, pergunta');
		const aberto = await muda(comum, 'abrir_ticket', { motivo: 'Minha conta não entra', assunto: 'compra' }, { titulo: 'Abrir um ticket', mostra: [/\*\*Assunto:\*\* Compra/, /\*\*Motivo:\*\* Minha conta não entra/, /só para você e a equipe/], botao: 'Abrir o ticket', resposta: /^O seu ticket está aberto\./, estado: () => abertos().length }, 'abrir');
		const [t] = abertos();
		igual([t.donoId, t.opcaoId, t.respostas], [comum.id, 'com', [{ pergunta: 'O que você precisa?', resposta: 'Minha conta não entra' }]], 'abrir_ticket: no assunto certo e com o motivo escrito');
		igual(aberto.botoes, [`https://discord.com/channels/${g.id}/${t.canalId}`], 'abrir_ticket: o botão leva até ele');
		const doComum = g.channels.cache.get(t.canalId);
		const meus = await diz(comum, 'meus_tickets', {}, /^Você tem 1 ticket aberto\.$/, 'o dela');
		ok(/Abertos: #0001 \(esperando a equipe\)\nÚltimos fechados: nenhum/.test(meus.dados), 'meus_tickets: em que pé está', meus.dados);
		await diz(outro, 'meus_tickets', {}, /^Você não tem nenhum ticket aberto\.$/, 'quem não tem nenhum');
		const { config } = mod('tickets/dados').lerTickets(g.id);
		mod('tickets/dados').mudarTickets(g.id, (d: any) => void (d.config.limitePorPessoa = 1));
		await naoDa('falha', comum, 'abrir_ticket', { motivo: 'de novo' }, new RegExp(`^você já tem um ticket aberto: <#${t.canalId}>$`), 'o limite por pessoa vale');
		mod('tickets/dados').mudarTickets(g.id, (d: any) => void (d.config.limitePorPessoa = config.limitePorPessoa));

		// O horário
		await diz(comum, 'horario_do_atendimento', {}, /^A equipe não tem um horário fixo/, 'sem horário');
		mod('tickets/dados').mudarTickets(g.id, (d: any) => Object.assign(d.config.horario, { ligado: true, inicio: 0, fim: 1439, dias: [0, 1, 2, 3, 4, 5, 6] }));
		await diz(comum, 'horario_do_atendimento', {}, /\(horário de Brasília\)\. Agora está dentro do horário\.$/, 'dentro dele');
		mod('tickets/dados').mudarTickets(g.id, (d: any) => Object.assign(d.config.horario, { dias: [] }));
		await diz(comum, 'horario_do_atendimento', {}, /Agora está fora do horário: dá para abrir o ticket/, 'fora dele');
		mod('tickets/dados').mudarTickets(g.id, (d: any) => Object.assign(d.config.horario, config.horario));

		// A equipe
		const daAna = await abrirTicket(ana, 'sup');
		andar(MINUTO);
		await escrever(daAna, ana, 'Oi, preciso trocar a senha da conta');
		andar(20 * MINUTO);
		const lista = await diz(suporte, 'tickets_abertos', {}, /^2 tickets abertos: \d com o cliente esperando resposta e 2 sem atendente\.$/, 'todos');
		ok(/#0002, Suporte, aberto há .*, sem atendente, cliente espera há /.test(lista.dados) && !/<@|<#/.test(lista.dados), 'tickets_abertos: quem espera há mais tempo, e a IA não sabe quem é', lista.dados);
		await diz(atendente, 'tickets_abertos', {}, /^1 ticket aberto: /, 'quem atende um assunto só vê os dele');
		await naoDa('falta', suporte, 'assumir_ticket', {}, /^Qual é o número do ticket\?$/, 'fora do ticket, pergunta qual');
		await naoDa('falha', suporte, 'assumir_ticket', { ticket: '9' }, /^não há um ticket aberto com o número 0009$/, 'um que não existe');
		const quem = () => abertos().find((x) => x.canalId === daAna.id)?.assumidoPor;
		// Dentro do ticket, o número não é preciso
		igual((await muda(suporte, 'assumir_ticket', {}, { titulo: 'Assumir um ticket', mostra: [/\*\*Ticket:\*\* \*\*#0002\*\*/, /A IA para de responder nele/], botao: 'Assumir', resposta: /^Você está atendendo o ticket \*\*#0002\*\*\.$/, estado: quem }, 'assumir', noTicket(daAna, ana))).botoes, [], 'assumir_ticket: no próprio ticket, sem o botão para ir até ele');
		igual(quem(), suporte.id, 'assumir_ticket: quem pediu é quem atende');
		ok(daAna.mensagens.some((m: any) => /assumiu o atendimento/.test(textos(m))), 'assumir_ticket: o cliente é avisado no ticket');
		await naoDa('falha', suporte, 'assumir_ticket', { ticket: '2' }, /^você já está atendendo esse ticket$/, 'já é dele');
		await naoDa('falha', gerente, 'assumir_ticket', { ticket: '2' }, new RegExp(`^<@${suporte.id}> já está atendendo\\. Para trocar, use \\*\\*Painel Staff`), 'ninguém toma o de outro');
		await diz(suporte, 'tickets_abertos', { filtro: 'meus' }, /1 combina com o que você pediu\.$/, 'os que ele atende');
		await diz(suporte, 'tickets_abertos', { filtro: 'sem atendente' }, /e 1 sem atendente\. 1 combina com o que você pediu\.$/, 'os que ninguém atende');

		// O resumo é da IA, com a conversa do ticket
		const { estado } = mod('estado');
		estado.intentConteudo = false;
		await naoDa('falha', suporte, 'resumir_ticket', { ticket: '2' }, /^a IA dos tickets está desligada neste servidor$/, 'sem a IA');
		estado.intentConteudo = true;
		ia.fila.push('**Problema**: senha da conta');
		const resumo = await diz(suporte, 'resumir_ticket', { ticket: '2' }, /^Resumo do ticket \*\*#0002\*\*:$/, 'o resumo');
		ok(/\*\*Problema\*\*: senha da conta/.test(resumo.tela) && JSON.stringify(ia.pedidos.at(-1)!.corpo.messages).includes('preciso trocar a senha'), 'resumir_ticket: a IA leu a conversa', resumo.tela);
		await naoDa('falha', suporte, 'resumir_ticket', { ticket: '1' }, /^o ticket ainda não tem conversa para resumir$/, 'sem conversa');
		ia.fila.push(iaFora(500), iaFora(500), iaFora(500));
		await naoDa('falha', suporte, 'resumir_ticket', { ticket: '2' }, /./, 'com a IA fora, conta o motivo');
		ia.fila.length = 0;

		// Fechar
		await naoDa('negado', comum, 'fechar_ticket', { ticket: '2' }, /^você só fecha o seu próprio ticket$/, 'o de outra pessoa');
		const quantos = () => abertos().map((x) => x.numero);
		await muda(comum, 'fechar_ticket', { ticket: '1', motivo: 'resolvi' }, { titulo: 'Fechar um ticket', mostra: [/\*\*#0001\*\*/, /O canal é apagado, e isso não tem volta/, /\*\*Motivo:\*\* resolvi/], botao: 'Fechar o ticket', resposta: /^Fechei o ticket \*\*#0001\*\*\. O canal some em alguns segundos\.$/, estado: quantos }, 'o próprio');
		igual(mod('tickets/dados').lerTickets(g.id).fechados.at(-1).fechadoPor, comum.id, 'fechar_ticket: quem fechou fica registrado');
		ok(doComum.mensagens.some((m: any) => /resolvi/.test(textos(m))), 'fechar_ticket: o motivo aparece no canal');
		const semana = await diz(adm, 'resumo_do_atendimento', {}, /^Nos últimos 7 dias, 1 ticket fechado, sem avaliações\. Agora há 1 aberto\.$/, 'a semana');
		ok(/Quem mais atendeu na semana: ninguém/.test(semana.dados), 'resumo_do_atendimento: quem atendeu', semana.dados);

		// Todos de uma vez
		for (const p of [comum, outro, beto]) await abrirTicket(p, 'sup');
		igual(quantos().length, 4, 'há quatro tickets abertos');
		const recados: string[] = [];
		const s = await mod('kiro/executar').usarFerramenta({ client, guild: g, pessoaId: adm.id, lugar: aSos }, 'fechar_todos_os_tickets', { motivo: 'Manutenção' });
		const tela = textos(painelDaConfirmacao(s.pedido, s.ferramenta));
		ok(/Fechar os 4 tickets abertos/.test(tela) && /#0002, #0003, #0004, #0005/.test(tela) && /1 deles está sendo atendido por alguém da equipe/.test(tela) && /FECHAR TODOS/.test(tela) && /\*\*Motivo:\*\* Manutenção/.test(tela), 'fechar_todos_os_tickets: a confirmação diz tudo o que vai acontecer', tela);
		// Um que não fecha não some da conta
		const teimoso = g.channels.cache.get(abertos()[0].canalId);
		teimoso.falharLeitura = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('x'), { code: 'ECONNRESET' }) });
		const r = await mod('kiro/executar').confirmarPedido({ client, guild: g, pessoaId: adm.id, lugar: aSos, andamento: (x: string) => recados.push(x) }, s.pedido, 'fechar todos');
		ok(r.tipo === 'feito' && /^3 tickets fechados\. 1 continua aberto\.$/.test(r.resultado.resposta), 'fechar_todos_os_tickets: conta os que fecharam e o que não', porQue(r));
		ok(olhar('fechar_todos_os_tickets', r).tela.includes(`<#${teimoso.id}>: `), 'fechar_todos_os_tickets: qual ficou aberto, e por quê');
		ok(recados.some((x) => /^Fechando os tickets: \d de 4$/.test(x)), 'fechar_todos_os_tickets: avisa o andamento', recados);
		teimoso.falharLeitura = undefined;
		await muda(adm, 'fechar_todos_os_tickets', {}, { titulo: 'Fechar o ticket aberto', mostra: [/\*\*Motivo:\*\* Encerramento de todos os tickets/], botao: 'Fechar todos', resposta: /^1 ticket fechado\.$/, estado: quantos }, 'o que sobrou');
		await naoDa('falha', adm, 'fechar_todos_os_tickets', {}, /^não há nenhum ticket aberto$/, 'sem nenhum aberto');
	}

	// ---------- Termos, garantia e reembolso ----------
	{
		await diz(comum, 'termos_da_loja', {}, /^Os termos da loja falam de: Arrependimento e reembolso, Garantia, Atendimento\. Sobre qual assunto você quer saber\?$/, 'os assuntos');
		const garantia = await diz(comum, 'termos_da_loja', { busca: 'garantia' }, /^Os termos da loja, em "7\. Garantia":$/, 'um assunto');
		ok(/7 \(sete\) dias corridos/.test(garantia.dados) && /> .*7 \(sete\) dias/.test(garantia.tela), 'termos_da_loja: o que está escrito', garantia.dados);
		await diz(comum, 'termos_da_loja', { busca: 'criptomoeda' }, /^Os termos da loja falam de: /, 'um assunto que não está lá não é inventado');

		const dela = await diz(ana, 'garantia_e_reembolso', { produto: 'valorant' }, /^\*\*Conta Valorant Radiante\*\*: comprado em .* e entregue em .*, há \d+ dias?\. Quem decide sobre garantia e reembolso é a equipe, no ticket\.$/, 'os fatos da compra');
		ok(/Prazo escrito para este produto: 30 dias\. Já se passaram \d+\./.test(dela.dados) && /Não diga que está aprovado nem negado/.test(dela.dados) && /Nenhuma solicitação aberta/.test(dela.dados), 'garantia_e_reembolso: o prazo do anúncio, sem decidir', dela.dados);
		await naoDa('falta', ana, 'garantia_e_reembolso', {}, /^De qual compra\? \*\*Conta Valorant Radiante\*\*, \*\*Minecraft Java\*\*$/, 'com duas compras, pergunta');
		await naoDa('falha', ana, 'garantia_e_reembolso', { produto: 'netflix' }, /^não achei uma compra sua com "netflix"$/, 'uma que ela não fez');

		await diz(ana, 'minhas_solicitacoes', {}, /^Você não tem nenhum pedido de reembolso nem de garantia\./, 'nenhuma ainda');
		await diz(dona, 'solicitacoes_abertas', {}, /^Nenhuma solicitação em aberto\.$/, 'nenhuma na equipe');
		const sol = mod('solicitacoes/dados');
		const ticket = await abrirTicket(ana, 'sup');
		const caso = (tipo: string, etapa: string) => {
			const c = sol.criarCaso(g.id, { canalId: ticket.id, ticket: numeroDo(ticket), clienteId: ana.id, tipo });
			sol.mudarCaso(g.id, c.numero, (x: any) => Object.assign(x, { etapa, resultado: 'valido', motivo: 'não gostou', compra: { pedido: 'ord_ana1', numero: null, nome: 'Conta Valorant Radiante', valor: 5990, em: Date.now() - 3 * DIA } }));
			return c.numero;
		};
		const [reembolso, troca, terceiro] = [caso('reembolso', 'equipe'), caso('garantia', 'equipe'), caso('reembolso', 'dados')];
		const abertas = await diz(dona, 'solicitacoes_abertas', {}, /^3 solicitações em aberto: 2 esperando a equipe\.$/, 'as três');
		ok(new RegExp(`#${reembolso}, Reembolso, Conta Valorant Radiante: `).test(abertas.dados) && !abertas.dados.includes('<@') && abertas.tela.includes(`<@${ana.id}>`), 'solicitacoes_abertas: a IA não recebe de quem é', abertas.dados);
		await diz(ana, 'minhas_solicitacoes', {}, /^Você tem 3 solicitações, 3 em andamento\.$/, 'as dela');
		await diz(dona, 'conferir_garantia', { pessoa: ana.id, produto: 'valorant' }, /^\*\*Conta Valorant Radiante\*\*: comprado em /, 'a equipe confere a de um cliente');
		await naoDa('falha', dona, 'conferir_garantia', { pessoa: comum.id }, /^não achei uma compra ligada ao Discord desse cliente$/, 'quem não comprou');

		const etapa = (n: number) => () => sol.acharCaso(g.id, n).etapa;
		await naoDa('falta', adm, 'decidir_solicitacao', { solicitacao: String(reembolso), decisao: 'recusar' }, /^Qual é o motivo da recusa\? O cliente recebe esse texto\.$/, 'recusar precisa do motivo');
		await naoDa('falha', adm, 'decidir_solicitacao', { solicitacao: '99', decisao: 'concluir' }, /^não há uma solicitação #99$/, 'uma que não existe');
		await muda(adm, 'decidir_solicitacao', { solicitacao: String(reembolso), decisao: 'concluir' }, { titulo: 'Marcar o reembolso como feito', mostra: [new RegExp(`#${reembolso}, de <@${ana.id}>`), /Eu \*\*não transfiro dinheiro\*\*/, new RegExp(`você digita \\*\\*CONCLUIR ${reembolso}\\*\\*`)], botao: 'Concluir', resposta: new RegExp(`^Solicitação #${reembolso} concluída\\. Avisei o cliente\\.$`), estado: etapa(reembolso) }, 'um reembolso feito');
		ok(ticket.mensagens.some((m: any) => /marcou o reembolso de \*\*Conta Valorant Radiante\*\* como feito/.test(textos(m))), 'decidir_solicitacao: o aviso chega no ticket');
		await naoDa('falha', adm, 'decidir_solicitacao', { solicitacao: String(reembolso), decisao: 'recusar', motivo: 'x' }, new RegExp(`^a solicitação #${reembolso} já terminou: `), 'uma encerrada não muda');
		await muda(adm, 'decidir_solicitacao', { solicitacao: String(troca), decisao: 'recusar', motivo: 'O prazo acabou' }, { titulo: 'Recusar o pedido de garantia', mostra: [/\*\*Motivo:\*\* O prazo acabou/], botao: 'Recusar', resposta: new RegExp(`^Solicitação #${troca} recusada\\. Avisei o cliente\\.$`), estado: etapa(troca) }, 'uma garantia recusada');
		// Sem o ticket e com a DM fechada, ele não diz que avisou
		mod('tickets/dados').mudarTickets(g.id, (d: any) => void delete d.abertos[ticket.id]);
		const mandar = ana.user.send;
		ana.user.send = async () => {
			throw erroDoDiscord(50007, 403);
		};
		await muda(adm, 'decidir_solicitacao', { solicitacao: String(terceiro), decisao: 'concluir' }, { titulo: 'Marcar o reembolso como feito', botao: 'Concluir', resposta: new RegExp(`^Solicitação #${terceiro} concluída\\. Não consegui avisar o cliente: não há um ticket aberto dele, e a DM está fechada\\.$`), estado: etapa(terceiro) }, 'sem ter como avisar');
		ana.user.send = mandar;
		await diz(ana, 'minhas_solicitacoes', {}, /^Você tem 3 solicitações, todas encerradas\.$/, 'todas encerradas');
	}

	// ---------- O servidor ----------
	{
		const servidor = await diz(comum, 'informacoes_do_servidor', {}, /^O servidor \*\*Rei Dos Nitros\*\* tem 10 membros e existe desde /, 'o que é público');
		ok(/geral = <#\d+>/.test(servidor.dados) && !['equipe', 'admins', 'registros'].some((c) => servidor.dados.includes((canais as any)[c].id) || servidor.tela.includes((canais as any)[c].id)), 'informacoes_do_servidor: só os canais que todos veem', servidor.dados);
		const regras = await diz(comum, 'regras_do_servidor', {}, new RegExp(`^As regras do servidor ficam em <#${canais.regras.id}>\\.$`), 'onde ficam');
		ok(/Respeite todo mundo\./.test(regras.dados) && /Nada de propaganda\./.test(regras.tela), 'regras_do_servidor: o que está escrito', regras);
		// Uma regra que é uma imagem não é inventada
		const guardadas = canais.regras.mensagens.splice(0);
		mensagem(canais.regras, dona, '', { imagens: [{ url: 'https://cdn.discordapp.com/attachments/1/2/regras.png', nome: 'regras.png' }] });
		andar(HORA);
		await diz(comum, 'regras_do_servidor', {}, /Elas estão numa imagem, que eu não consigo ler por aqui\.$/, 'quando são uma imagem');
		canais.regras.falharLeitura = erroDoDiscord(50001, 403);
		await naoDa('falha', comum, 'regras_do_servidor', {}, /^o Discord não deixou: não consigo acessar esse canal$/, 'quando o Discord recusa a leitura');
		canais.regras.falharLeitura = undefined;
		const { permissionsFor } = canais.regras;
		canais.regras.permissionsFor = (quem: any) => (quem?.id === BOT_ID ? new PermissionsBitField(PermissionFlagsBits.ViewChannel) : permissionsFor.call(canais.regras, quem));
		await naoDa('falha', comum, 'regras_do_servidor', {}, new RegExp(`^as regras ficam em <#${canais.regras.id}>, mas eu não consigo ler as mensagens de lá$`), 'sem permissão para ler');
		canais.regras.permissionsFor = permissionsFor;
		canais.regras.mensagens.splice(0, 9, ...guardadas);
	}

	// ---------- Quem usa o quê ----------
	{
		const { cargosDaFuncao, cargosDeSuporte } = mod('permissoes');
		const lista = await diz(dona, 'permissoes_do_bot', {}, /^1 cargo de administrador do bot, 1 de suporte e 1 função liberada para outros cargos\.$/, 'como está');
		ok(/@Suporte/i.test(lista.dados) && lista.tela.includes(`<@&${cargos.suporte.id}>`), 'permissoes_do_bot: quais cargos', lista.dados);
		const sorteios = () => cargosDaFuncao(g.id, 'sorteios');
		await muda(dona, 'mudar_permissao', { acao: 'dar', cargo: `<@&${cargos.vip.id}>`, area: 'sorteios' }, { titulo: 'Liberar uma parte do bot', mostra: [/\*\*O quê:\*\* .*[Ss]orteios/, new RegExp(`\\*\\*Cargo:\\*\\* <@&${cargos.vip.id}>`), /\*\*Antes:\*\* nenhum cargo/, new RegExp(`\\*\\*Depois:\\*\\* <@&${cargos.vip.id}>`), /você digita \*\*LIBERAR\*\*/], botao: 'Liberar', resposta: new RegExp(`^Pronto: <@&${cargos.vip.id}> agora está em ".*[Ss]orteios.*"\\.$`), estado: sorteios }, 'liberar');
		igual(sorteios(), [cargos.vip.id], 'mudar_permissao: o cargo ficou na lista de verdade');
		await mandarAlteracoes();
		const [mudou] = await atividade('alteracoes.configuracao');
		ok(mudou?.texto.includes(`<@${dona.id}>`) && mudou.texto.includes(`<@&${cargos.vip.id}>`), 'mudar_permissao: o registro das configurações diz que foi a dona, e não o bot', mudou?.texto);
		await naoDa('falha', dona, 'mudar_permissao', { acao: 'dar', cargo: cargos.vip.id, area: 'sorteios' }, /já está em "/, 'duas vezes não');
		await muda(dona, 'mudar_permissao', { acao: 'tirar', cargo: cargos.vip.name, area: 'sorteios' }, { titulo: 'Tirar uma permissão do bot', mostra: [/\*\*Depois:\*\* nenhum cargo/, /você digita \*\*TIRAR\*\*/], botao: 'Tirar', resposta: /saiu de "/, estado: sorteios }, 'tirar, pelo nome do cargo');
		await naoDa('falha', dona, 'mudar_permissao', { acao: 'tirar', cargo: cargos.vip.id, area: 'sorteios' }, /não está em "/, 'tirar o que não está');
		await naoDa('falha', dona, 'mudar_permissao', { acao: 'dar', cargo: g.id, area: 'sorteios' }, /^não libero nada para @everyone/, 'nunca para todo mundo');
		await naoDa('falha', dona, 'mudar_permissao', { acao: 'dar', cargo: cargos.deBot.id, area: 'sorteios' }, /é de um bot ou de uma integração, e não de uma pessoa$/, 'nem para um cargo de bot');
		await naoDa('falta', dona, 'mudar_permissao', { acao: 'dar', cargo: 'Cargo Que Não Existe', area: 'sorteios' }, /^Não achei esse cargo\. Marque ele com @/, 'um cargo que não existe');
		await naoDa('falta', dona, 'mudar_permissao', { acao: 'dar', cargo: cargos.vip.id, area: 'foguetes' }, /^Não achei a permissão "foguetes"\. Algumas são: /, 'uma parte que não existe');
		await naoDa('falta', dona, 'mudar_permissao', { cargo: cargos.vip.id, area: 'sorteios' }, /^Você quer dar ou tirar a permissão\?$/, 'sem dizer o que fazer');
		// O CEO não mexe em quem está acima dele, nem dá a administração sem a permissão de verdade
		await naoDa('negado', ceo, 'mudar_permissao', { acao: 'dar', cargo: cargos.ceo.id, area: 'suporte' }, /está acima do seu cargo mais alto, ou no mesmo lugar$/, 'um cargo acima do dele');
		igual(cargosDeSuporte(g.id), [cargos.suporte.id], 'mudar_permissao: e nada mudou');

		const falta = await diz(adm, 'diagnostico_das_configuracoes', {}, /^(\d+ pontos? precisam? de atenção em |Tudo certo: conferi )/, 'o que falta configurar');
		ok(falta.dados.split('\n').length > 1 && !/<@&?\d|<#\d/.test(falta.dados), 'diagnostico_das_configuracoes: módulo por módulo, para a IA sem menções', falta.dados.slice(0, 400));
	}

	// ---------- Olho de Deus ----------
	{
		const olho = mod('olho/dados');
		const erros = await diz(adm, 'ultimos_erros', {}, /^\d+ problemas? abertos?\.$/, 'os abertos');
		ok(/OLHO-0001 \(.*, bot, há .*, 3 vezes\) Loja: .*500/.test(erros.dados) && erros.botoes.length > 0, 'ultimos_erros: o que é, desde quando, e o botão dos detalhes', erros);
		await diz(adm, 'ultimos_erros', { origem: 'site' }, /^Nenhum problema aberto do site\.$/, 'só de um lado');
		await diz(adm, 'ultimos_erros', { quais: 'resolvidos' }, /^Nenhum problema resolvido no histórico\.$/, 'os resolvidos');
		const saude = await diz(adm, 'saude_do_bot', {}, /^\S+ .*conferência de agora/, 'como o bot está');
		ok(/Ligado há/.test(saude.dados) && /Memória · \d+ MB/.test(saude.dados) && /Site · /.test(saude.dados) && !/<a?:\w+:\d+>/.test(saude.dados), 'saude_do_bot: memória, conexão, serviços e site', saude.dados);

		await naoDa('falta', dona, 'corrigir_ocorrencia', { ocorrencia: 'aquela' }, /^Não achei a ocorrência "aquela"\. Qual é o número dela\?/, 'um número que não existe');
		await naoDa('falha', dona, 'corrigir_ocorrencia', { ocorrencia: 'OLHO-0001' }, /^OLHO-0001 não tem uma correção que eu possa fazer\. /, 'o que ele não sabe corrigir');
		const nova = (chave: string, tipo: string) =>
			olho.anotarProblema(g.id, { chave, origem: 'bot', area: 'Comandos', problema: 'Os comandos sumiram do Discord', gravidade: 'alto', evidencias: [], causas: [], solucoes: ['registrar de novo'], tipo: 'estado', correcao: { tipo } });
		nova('teste:comandos', 'comandos');
		nova('teste:travado', 'reiniciar');
		const ids = [...olho.abertas(g.id)].filter((o: any) => o.area === 'Comandos').map((o: any) => [o.correcao.tipo, o.id]);
		const { comandos: deComandos, reiniciar: deReiniciar } = Object.fromEntries(ids) as Record<string, string>;
		let registrados = 0;
		let reinicios = 0;
		let quebrar = false;
		mod('olho/inventario').declararInventario({
			registrarComandos: async () => {
				if (quebrar) throw new Error('o Discord recusou');
				registrados++;
			},
			reiniciar: async () => void reinicios++,
		});
		await naoDa('falha', dona, 'corrigir_ocorrencia', { ocorrencia: deReiniciar }, /é reiniciar o bot\. Peça "reinicie o bot"$/, 'a que pede o reinício');
		await muda(dona, 'corrigir_ocorrencia', { ocorrencia: deComandos }, { titulo: 'Autorizar a correção', mostra: [new RegExp(deComandos), /Os comandos sumiram do Discord/, /Mando de novo ao Discord a lista dos comandos/], botao: 'Corrigir', resposta: new RegExp(`^(Pronto: ${deComandos} foi resolvida\\.|Fiz a correção de ${deComandos}\\. )`), estado: () => registrados }, 'corrigir');
		igual(registrados, 1, 'corrigir_ocorrencia: a correção foi feita uma vez');
		// Uma correção que falha é contada como falha
		quebrar = true;
		const pedido = await usar(dona, 'corrigir_ocorrencia', { ocorrencia: deComandos });
		const r = pedido.tipo === 'confirmar' ? await confirmar(dona, pedido, pedido.pedido.mudanca.palavra) : pedido;
		ok(r.tipo === 'falha' && new RegExp(`^a correção de ${deComandos} não deu certo: `).test(r.motivo), 'corrigir_ocorrencia: quando não dá certo, ele diz', porQue(r));
		olho.resolver(g.id, deComandos, 'teste');
		await naoDa('falha', dona, 'corrigir_ocorrencia', { ocorrencia: deComandos }, new RegExp(`^${deComandos} já foi resolvida$`), 'uma já resolvida');
		await diz(adm, 'ultimos_erros', { quais: 'resolvidos' }, /^1 problema resolvido\.$/, 'agora há um no histórico');

		mod('olho/ferramentas')._mudarEsperaDoReinicio(5);
		const estava = reinicios;
		await muda(dona, 'reiniciar_bot', {}, { titulo: 'Reiniciar o bot', mostra: [/Salvo tudo e reinicio o bot/, /você digita \*\*REINICIAR\*\*/], botao: 'Reiniciar', resposta: /^Autorizado\. Em alguns segundos eu salvo tudo e reinicio\./ }, 'reiniciar');
		igual(reinicios, estava, 'reiniciar_bot: a resposta sai antes de o bot parar');
		await new Promise((f) => setTimeout(f, 40));
		igual(reinicios, estava + 1, 'reiniciar_bot: e ele reinicia uma vez só');

		const recados: string[] = [];
		const a = await mod('kiro/executar').usarFerramenta({ client, guild: g, pessoaId: dona.id, lugar: aSos, andamento: (t: string) => recados.push(t) }, 'auditoria_geral', {});
		ok(a.tipo === 'feito' && /^Auditoria terminada: \d+ pontos? precisam? de atenção\. O relatório completo está no arquivo\.$/.test(a.resultado.resposta), 'auditoria_geral: o resultado', porQue(a));
		const v = olhar('auditoria_geral', a);
		igual(recados.map((t) => /\((\d) de 4\)…$/.exec(t)?.[1]), ['1', '2', '3', '4'], 'auditoria_geral: conta em que parte está');
		const relatorio = String(v.resultado.arquivo.conteudo);
		ok(/^auditoria-\d{4}-\d\d-\d\d\.txt$/.test(v.resultado.arquivo.nome) && ['Bot e site', 'Configurações dos módulos', 'Backup', 'Acesso e registros'].every((p) => relatorio.includes(`== ${p} ==`)), 'auditoria_geral: o arquivo tem as quatro partes', relatorio.slice(0, 500));
		ok(/Não há nenhum backup deste servidor\./.test(relatorio) && relatorio.includes('OLHO-0001'), 'auditoria_geral: o que ela achou é o que há', relatorio.slice(0, 800));
		ok(!Object.values(SEGREDOS).some((x) => relatorio.includes(x)), 'auditoria_geral: nada secreto no arquivo');
		// Com o Olho de Deus desligado, ela confere do mesmo jeito e diz que ninguém é avisado
		olho.mudarConfig(g.id, (c: any) => void (c.ativo = false));
		await naoDa('falha', adm, 'ultimos_erros', {}, /^o Olho de Deus, que guarda os erros, está desligado\./, 'com o Olho de Deus desligado');
		ok(String((await diz(dona, 'auditoria_geral', {}, /^Auditoria terminada: /, 'com o Olho de Deus desligado')).resultado.arquivo.conteudo).includes('O Olho de Deus está desligado: ninguém é avisado quando algo falha.'), 'auditoria_geral: sem o Olho de Deus, ela avisa disso');
		olho.mudarConfig(g.id, (c: any) => void (c.ativo = true));
	}

	// ---------- Backup ----------
	{
		const { versoesDe, versaoAtual } = mod('backup/dados');
		await diz(dona, 'situacao_do_backup', {}, /^Este servidor ainda não tem nenhum backup\.$/, 'nenhum ainda');
		const feito = await muda(dona, 'fazer_backup', {}, { titulo: 'Fazer um backup agora', mostra: [/Nada muda no servidor, e os backups de antes continuam guardados/], botao: 'Fazer o backup', resposta: /Backup feito e conferido \(versão 1\)/, estado: () => versoesDe(g.id).length }, 'o primeiro');
		ok(/O backup automático ficou ligado/.test(feito.tela), 'fazer_backup: o primeiro liga o automático', feito.tela);
		const como = await diz(dona, 'situacao_do_backup', {}, /^O último backup é de .* atrás e está inteiro\. O automático está ligado/, 'depois dele');
		ok(/Versão 1 \(/.test(como.dados) && /Para restaurar, use \/backup restaurar/.test(como.dados), 'situacao_do_backup: o que ele guarda, e que restaurar não é por aqui', como.dados);
		// Um backup estragado não é dado como bom
		const v = versaoAtual(g.id);
		const { writeFileSync, readdirSync } = await import('node:fs');
		const { join } = await import('node:path');
		const pastas = readdirSync(process.env.DATA_DIR!, { recursive: true, encoding: 'utf8' }).filter((p) => p.endsWith(`${v.partes.estrutura}.gz`));
		igual(pastas.length, 1, 'o arquivo da estrutura está no disco');
		writeFileSync(join(process.env.DATA_DIR!, pastas[0]), 'lixo');
		await diz(dona, 'situacao_do_backup', {}, /^Nenhum dos backups deste servidor abre\. Faça um novo agora\.$/, 'um estragado');
	}

	// ---------- Registros, anúncios e mensagens automáticas ----------
	{
		await mod('logs/registrar')._filasVazias();
		const tudo = await diz(dona, 'registros_do_bot', {}, /^Achei \d+ registros\. Os mais novos aparecem abaixo, e todos estão no arquivo\.$/, 'tudo o que o bot guardou');
		ok(/^registros-\d{4}-\d\d-\d\d\.txt$/.test(tudo.resultado.arquivo.nome) && !/<@\d/.test(tudo.dados), 'registros_do_bot: o arquivo, e a IA só com as contagens', tudo.dados);
		await diz(dona, 'registros_do_bot', { busca: 'reiniciar o bot', periodo: '7 dias' }, /^Achei \d+ registros? com "reiniciar o bot" nos últimos 7 dias\./, 'uma busca');
		await diz(dona, 'registros_do_bot', { busca: 'dinossauro' }, /^Não achei nenhum registro com "dinossauro" entre os que você pode ver\.$/, 'o que não aconteceu');

		const naoMarca = () => canais.geral.mensagens.length;
		await muda(adm, 'enviar_mensagem', { canal: `<#${canais.geral.id}>`, titulo: 'Novidade', texto: 'Chegou produto novo, @everyone!' }, { titulo: 'Enviar uma mensagem no canal', mostra: [new RegExp(`\\*\\*Canal:\\*\\* <#${canais.geral.id}>`), /\*\*Título:\*\* Novidade/, /Chegou produto novo/, /Ninguém é marcado/], botao: 'Enviar em #geral', resposta: new RegExp(`^Enviei a mensagem em <#${canais.geral.id}>\\.$`), estado: naoMarca }, 'enviar');
		const enviada = canais.geral.mensagens.at(-1);
		igual(enviada.p.allowedMentions, { parse: [] }, 'enviar_mensagem: nem escrevendo @everyone alguém é marcado');
		ok(/Chegou produto novo/.test(textos(enviada)), 'enviar_mensagem: o texto é o que foi confirmado', textos(enviada));
		await naoDa('falta', adm, 'enviar_mensagem', { canal: 'canal que não existe', texto: 'oi' }, /^Não achei esse canal entre os que você vê\. Marque ele com #\.$/, 'um canal que não existe');
		await naoDa('falta', adm, 'enviar_mensagem', { canal: canais.geral.id }, /\?$|\.$/, 'sem o texto, pergunta');
		canais.geral.falharEnvio = erroDoDiscord(50013, 403);
		const s = await usar(adm, 'enviar_mensagem', { canal: canais.geral.id, texto: 'De novo' });
		const r = s.tipo === 'confirmar' ? await confirmar(adm, s) : s;
		ok(r.tipo === 'falha' && new RegExp(`^não consegui enviar em <#${canais.geral.id}>: `).test(r.motivo), 'enviar_mensagem: quando o Discord recusa, ele não diz que enviou', porQue(r));
		canais.geral.falharEnvio = undefined;

		await diz(adm, 'mensagens_automaticas', {}, /^2 mensagens automáticas, 1 ligada\. Para mudar, use \/mensagens_automáticas\.$/, 'as que há');
		for (const k of ['ag0', 'ag1']) banco.apagarAgendamento(k);
		await diz(adm, 'mensagens_automaticas', {}, /^Não há nenhuma mensagem automática\./, 'nenhuma');

		const aoVivo = await diz(comum, 'sorteios_e_leiloes', {}, /^Agora há 1 sorteio e 1 leilão para participar\.$/, 'os que todos veem');
		ok(/Sorteio de Natal/.test(aoVivo.dados) && !/Sorteio da equipe|PREMIO-SECRETO/.test(aoVivo.dados + aoVivo.tela), 'sorteios_e_leiloes: nem o da equipe, nem o que o prêmio entrega', aoVivo.dados);
		banco.apagarSorteio('s1');
		await diz(comum, 'sorteios_e_leiloes', {}, /^Agora há 1 leilão para participar\.$|^Agora há 0 sorteios e 1 leilão/, 'só o leilão');
	}

	// ---------- A verificação das contas (Auth) ----------
	{
		const auth = { banco: mod('auth/banco'), contas: mod('auth/contas'), dados: mod('auth/dados'), eventos: mod('auth/eventos'), migracao: mod('auth/migracao/dados') };
		const verificar = (quem: any, dias: number | null = null) => {
			auth.contas.registrarConta(g.id, { id: quem.id, nome: 'nome.no.discord', apelido: 'Apelido Secreto' }, dias);
			auth.contas.marcarPendente(g.id, quem.id, null);
		};
		const antes = Date.now();
		auth.banco.fecharBanco();
		await naoDa('falha', comum, 'minha_verificacao', {}, /^não consigo ver as contas verificadas agora$/, 'com o banco fechado');
		await naoDa('falha', adm, 'situacao_do_auth', {}, /^não consigo ver as contas verificadas agora$/, 'com o banco fechado');
		auth.banco.abrirBanco();
		auth.dados.mudarConfig(g.id, (c: any) => void (c.ativo = false));
		await naoDa('falha', comum, 'minha_verificacao', {}, /^este servidor não usa a verificação de contas$/, 'com a verificação desligada');
		const desligada = await diz(adm, 'situacao_do_auth', {}, /^A verificação está desligada, com 0 contas verificadas\. \d pontos? precisam? de atenção\.$/, 'a equipe vê mesmo desligada');
		ok(/Problema: falta o Client Secret do aplicativo/.test(desligada.dados) && desligada.botoes.includes('auth:inicio'), 'situacao_do_auth: o que falta para ligar, e o botão do painel', desligada.dados);

		// Ligada, com o login ainda sem o segredo
		auth.dados.mudarConfig(g.id, (c: any) => Object.assign(c, { ativo: true, aparencia: { ...c.aparencia, porque: 'Só gente de verdade entra em **{servidor}**.' } }));
		const semLogin = await diz(comum, 'minha_verificacao', {}, /^A sua conta ainda não está verificada neste servidor\. O login está fora do ar agora, e não é nada com a sua conta: tente mais tarde\.$/, 'com o login fora do ar, não manda a pessoa clicar à toa');
		igual(semLogin.botoes, [], 'minha_verificacao: e fica sem o botão');
		verificar(ana, 3);
		igual((await diz(ana, 'minha_verificacao', {}, /^A sua conta está verificada, e vale até <t:\d+:D>\.$/, 'verificada, com o login fora do ar')).botoes, [], 'minha_verificacao: sem oferecer renovar o que não dá');

		// O login pronto
		mod('site/fila').salvarConexaoDoSite({ url: 'https://worker.exemplo.com', segredo: 'segredo-de-teste-0123456789abcdef' }, g.id);
		auth.dados.guardarSegredo('client-secret-de-teste');
		igual(mod('auth/acoes').faltaNoLogin(BOT_ID), [], 'o login do Discord está pronto');
		const nova = await diz(comum, 'minha_verificacao', {}, /^A sua conta ainda não está verificada neste servidor\. Toque no botão e autorize na página oficial do Discord: eu só vejo o seu nome e o seu ID\.$/, 'quem ainda não se verificou');
		igual(nova.botoes, ['verif:comecar'], 'minha_verificacao: o botão começa o login');
		igual(nova.resultado.botoes[0].data.label, 'Verificar minha conta', 'minha_verificacao: o botão diz o que faz');
		ok(/Por que verificar: Só gente de verdade entra em Rei Dos Nitros\./.test(nova.dados) && !/<|\*/.test(nova.dados), 'minha_verificacao: a IA sabe para que serve, em texto simples', nova.dados);
		igual((await diz(ana, 'minha_verificacao', {}, /^A sua conta está verificada, e vale até <t:\d+:D>\. Já dá para renovar\.$/, 'perto de vencer')).botoes, ['verif:renovar'], 'minha_verificacao: oferece renovar');
		verificar(beto);
		igual((await diz(beto, 'minha_verificacao', {}, /^A sua conta está verificada\.$/, 'sem prazo')).botoes, [], 'minha_verificacao: nada a fazer');

		// O convite do servidor reserva só aparece quando a loja pede
		auth.migracao.mudarReserva(g.id, (c: any) => void (c.pedir = true));
		auth.migracao.guardarResposta(g.id, beto.id, true, {});
		const comReserva = await diz(beto, 'minha_verificacao', {}, /^A sua conta está verificada\.$/, 'com o pedido do servidor reserva');
		ok(/Servidor reserva · você autorizou em /.test(comReserva.dados) && /Servidor reserva\*\* · você autorizou em/.test(comReserva.tela), 'minha_verificacao: a resposta da pessoa', comReserva);
		igual(comReserva.botoes, ['verif:reserva'], 'minha_verificacao: e o botão para mudar de ideia');
		igual((await diz(comum, 'minha_verificacao', {}, /ainda não está verificada/, 'sem conta não há o que autorizar')).botoes, ['verif:comecar'], 'minha_verificacao: primeiro a conta');

		// Num canal com outras pessoas, isto é só dela
		const { apareceAqui } = mod('kiro/niveis');
		const ferramenta = registro.acharFerramenta('minha_verificacao');
		igual([{ tipo: 'canal', canalId: canais.geral.id, audiencia: 5 }, { tipo: 'ticket', canalId: 'x', audiencia: 5, donoDoTicket: ana.id }, { tipo: 'ticket', canalId: 'x', audiencia: 5, donoDoTicket: beto.id }, aSos].map((l) => apareceAqui(ferramenta, l, ana.id)), [false, true, false, true], 'minha_verificacao: só aparece para a própria pessoa');

		// Quem não quis o convite, e quem mudou de ideia
		verificar(duda);
		verificar(outro);
		auth.migracao.guardarResposta(g.id, duda.id, false, {});
		ok(/reserva · 1 autorizou · 1 não quer · 2 sem resposta/.test((await diz(adm, 'situacao_do_auth', {}, /com 4 contas verificadas/, 'quem respondeu')).dados), 'situacao_do_auth: quem não quis');
		auth.migracao.guardarResposta(g.id, outro.id, true, {});
		auth.migracao.guardarResposta(g.id, outro.id, false, {});

		// A que venceu, e a equipe com os números
		auth.eventos.anotar(g, 'falhou', { certo: false, pessoa: comum.user, detalhe: 'a pessoa não autorizou' });
		auth.eventos.anotar(g, 'concluida', { pessoa: ana.user });
		for (const [k, situacao] of ['concluida', 'falhou', 'expirada'].entries()) auth.banco.rodar('INSERT INTO sessoes (id, guild, pessoa, canal, criada, ate, situacao, fim) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', `s${k}`, g.id, ana.id, null, Date.now(), Date.now() + MINUTO, situacao, Date.now() + 1000);
		andar(4 * DIA);
		igual(auth.contas.vencerContas().map((c: any) => c.pessoa), [ana.id], 'a conta da Ana venceu');
		const vencida = await diz(ana, 'minha_verificacao', {}, /^A sua verificação venceu\. Toque no botão/, 'vencida');
		igual(vencida.botoes, ['verif:comecar', 'verif:reserva'], 'minha_verificacao: verifica de novo');
		igual(vencida.resultado.botoes[0].data.label, 'Verificar de novo', 'minha_verificacao: e o botão diz isso');
		igual([nova, comReserva, vencida].map((v) => v.resultado.registro), ['conta ainda não verificada', 'conta verificada', 'verificação vencida'], 'minha_verificacao: o registro conta só a situação');
		const numeros = await diz(adm, 'situacao_do_auth', {}, /^A verificação está ligada, com 3 contas verificadas\. 2 pontos precisam de atenção\.$/, 'os números');
		for (const [oQue, r] of [['as novas', /Verificadas · 0 nas últimas 24 horas · 1 em 7 dias · 1 em 30 dias/], ['os logins', /Logins em 30 dias · 1 de 3 terminaram/], ['as vencidas', /Contas · 1 vencida · 0 desvinculadas · 1 esperando cargo/], ['quem autorizou', /Convite do servidor reserva · 1 autorizou · 2 não querem · 1 sem resposta/], ['o motivo dos que não terminaram', /Login que não terminou: a pessoa não autorizou \(1\)/], ['o que falta', /Problema: o painel de verificação não está em nenhum canal\nProblema: 1 conta espera os cargos/], ['a migração', /Migração de emergência · servidor reserva ainda não escolhido/]] as [string, RegExp][]) ok(r.test(numeros.dados), `situacao_do_auth: conta ${oQue}`, numeros.dados);
		ok(!/nome\.no\.discord|Apelido Secreto|\d{17,}|<|\*/.test(numeros.dados), 'situacao_do_auth: só números, sem o nome nem o ID de ninguém', numeros.dados);
		ok(/-# <:aviso\w*:\d+> o painel de verificação não está em nenhum canal\n-# <:aviso\w*:\d+> 1 conta espera os cargos/.test(numeros.tela), 'situacao_do_auth: a equipe vê o que falta', numeros.tela);
		const noCanal = await diz(adm, 'situacao_do_auth', {}, /ligada/, 'num canal da equipe', { tipo: 'canal', canalId: canais.admins.id, audiencia: 2 });
		igual(noCanal.botoes, [], 'situacao_do_auth: num canal, o painel não toma o lugar da mensagem');
		await naoDa('negado', suporte, 'situacao_do_auth', {}, /não está disponível para o seu nível/, 'o atendimento não vê');

		// Sem a IA, as perguntas claras ainda chegam na ferramenta certa
		const pistas = (t: string) => registro.ferramentasDeclaradas().filter((f: any) => f.modulo === 'Auth' && f.pistas.test(t)).map((f: any) => f.id);
		for (const t of ['como eu me verifico?', 'nao consigo me verificar', 'minha verificacao venceu', 'quero verificar minha conta', 'eu to verificado?']) igual(pistas(t), ['minha_verificacao'], `pistas: "${t}"`);
		for (const t of ['quantas pessoas se verificaram?', 'como esta o auth', 'e o servidor reserva?']) igual(pistas(t), ['situacao_do_auth'], `pistas: "${t}"`);
		for (const t of ['pode me verificar o status do pedido?', 'verifica o meu pedido', 'qual o codigo de verificacao?', 'me verifica isso']) igual(pistas(t), [], `pistas: "${t}" é outro assunto`);

		// No ticket, a IA de atendimento só oferece quando a conversa fala disso
		const noCardapio = (t: string) => mod('kiro/contexto').cardapioDoTicket(g, t).ids.includes('minha_verificacao');
		igual([noCardapio('não consigo me verificar no servidor'), noCardapio('quanto custa o minecraft?')], [true, false], 'minha_verificacao: no ticket, só quando é o assunto');

		mod('site/fila').salvarConexaoDoSite(null, null);
		auth.dados.guardarSegredo(null);
		andar(antes - Date.now());
	}

	// ---------- As entregas ----------
	{
		mod('entregues/banco').rodar('DELETE FROM entregas');
		await diz(ana, 'minhas_entregas_recebidas', {}, /^Não achei nenhuma entrega registrada no seu Discord\./, 'sem entregas');
		await diz(adm, 'entregas_da_equipe', { busca: 'nada-assim' }, /^Nenhuma entrega assim\.$/, 'o que não existe não é inventado');
		const dela = entregaFeita('ENTREGA-0101', ana.id);
		const alheia = entregaFeita('ENTREGA-0102', '699999999999999999', { categoria: 'nitro', produto: 'Discord Nitro', origem: 'manual', dados: {} });
		const uma = await diz(ana, 'minhas_entregas_recebidas', {}, /^A equipe já entregou 1 pedido seu\.$/, 'só a própria');
		ok(/#ENTREGA-0101/.test(uma.tela) && !/0102|688888888888888888/.test(uma.tela + uma.dados), 'minhas_entregas_recebidas: sem as dos outros nem quem entregou', uma.tela + uma.dados);
		const todas = await diz(adm, 'entregas_da_equipe', {}, /^2 entregas registradas, 0 publicadas\.$/, 'o resumo');
		ok(/#ENTREGA-0101/.test(todas.tela) && /#ENTREGA-0102/.test(todas.tela) && !todas.dados.includes(ana.id), 'entregas_da_equipe: a administração vê todas, e a IA não recebe o cliente', todas.dados);
		igual(todas.botoes, ['ent:lista:todas:0'], 'entregas_da_equipe: abre a lista');
		for (const busca of ['ENTREGA-0101', '#entrega-0101', 'ana_principal', ana.id]) {
			const x = await diz(gerente, 'entregas_da_equipe', { busca }, /^1 entrega com essa busca\.$/, `por ${busca}`);
			igual(x.botoes, [`ent:entrega:${dela.chave}`], 'entregas_da_equipe: abre essa entrega');
		}
		await diz(adm, 'entregas_da_equipe', { filtro: 'discord nitro' }, /^1 entrega \(discord nitro\)\.$/, 'só as de um produto');
		await diz(adm, 'entregas_da_equipe', { filtro: 'com falha' }, /^Nenhuma entrega assim\.$/, 'nenhuma com falha');
		igual(alheia.pessoa, '699999999999999999', 'a outra é de outra pessoa');
	}

	// ---------- As compras de Robux ----------
	{
		const K = mod('robux/compras');
		const doPedido = (id: string): any[] => K.contasDa({ guild: g.id, id });
		const [daAna, alheia] = ['ord_rbx_roblox0101', 'ord_rbx_roblox0102'];
		const comoEsta = (id: string, mudar: Reg, k?: number) => doPedido(id).forEach((c, n) => (k ?? n) === n && K.gravarConta(c, mudar));

		// O cliente: só as dele, com o pagamento e a entrega separados
		const uma = await diz(ana, 'minhas_compras_de_robux', {}, /^A sua compra `#ROBLOX-0101`, de 1\.400 Robux para 2 contas: esperando a entrega\.$/, 'a própria compra');
		ok(/`@ana_principal` · 1\.000 Robux · esperando a entrega/.test(uma.tela) && /`@ana_reserva` · 400 Robux/.test(uma.tela) && /R\$\s56,00/.test(uma.tela), 'minhas_compras_de_robux: cada conta, com a quantidade e a entrega', uma.tela);
		ok(/2 contas: @ana_principal, @ana_reserva; 1\.400 Robux; R\$\s56,00; pagamento aprovado, com Pix; entrega: esperando a entrega/.test(uma.dados), 'minhas_compras_de_robux: a IA recebe os dois estados separados', uma.dados);
		igual(uma.botoes, [], 'minhas_compras_de_robux: sem os botões da equipe');
		comoEsta(daAna, { entrega: 'entregue', entregue: Date.now() }, 0);
		await diz(ana, 'minhas_compras_de_robux', {}, /: 1 de 2 entregues\.$/, 'uma conta entregue e a outra não');
		comoEsta(daAna, { entrega: 'entregue', entregue: Date.now() });
		await diz(ana, 'minhas_compras_de_robux', {}, / para 2 contas: entregue\.$/, 'tudo entregue');
		await diz(comum, 'minhas_compras_de_robux', {}, /^Não achei nenhuma compra de Robux ligada ao seu Discord\. .*abra um ticket para a equipe ver\.$/, 'quem não comprou');

		// A administração
		const resumo = await diz(adm, 'compras_de_robux', {}, /^Nos últimos 30 dias: 2 compras de Robux, 1\.480 Robux, R\$\s59,20\. 1 espera a entrega\.$/, 'o resumo do mês');
		ok(/#ROBLOX-0101/.test(resumo.tela) && /#ROBLOX-0102/.test(resumo.tela) && /jogador_alheio/.test(resumo.dados), 'compras_de_robux: a administração vê as de todo mundo', resumo.tela);
		igual(resumo.botoes, ['rbx:compras:todas:0'], 'compras_de_robux: abre a lista');
		await diz(adm, 'compras_de_robux', { dias: '1' }, /^No último dia: 1 compra de Robux, 1\.400 Robux/, 'só o último dia');
		for (const [busca, como] of [['ROBLOX-0101', 'número do pedido'], ['#roblox-0101', 'número do jeito que a pessoa escreve'], [daAna, 'ID do pedido'], ['ana_reserva', 'usuário do Roblox'], ['@ANA_Reserva', 'usuário com @ e maiúsculas'], ['9000002', 'User ID'], [ana.id, 'Discord de quem comprou']]) {
			const achou = await diz(gerente, 'compras_de_robux', { busca }, /^A compra `#ROBLOX-0101`, de 1\.400 Robux para 2 contas: pagamento aprovado, entregue\.$/, `pelo ${como}`);
			igual(achou.botoes, [`rbx:ver:${daAna}`], `compras_de_robux: pelo ${como}, abre essa compra`);
		}
		await diz(adm, 'compras_de_robux', { busca: 'ninguem_com_esse_nome' }, /^Nenhuma compra de Robux com essa busca\.$/, 'o que não existe não é inventado');
		await diz(adm, 'compras_de_robux', { filtro: 'esperando a entrega' }, /^1 compra de Robux \(esperando a entrega\)\.$/, 'só as que esperam');
		await diz(adm, 'compras_de_robux', { filtro: 'entregues' }, /^1 compra de Robux \(entregues\)\.$/, 'só as entregues');
		await diz(adm, 'compras_de_robux', { filtro: 'reembolsadas ou canceladas' }, /^Nenhuma compra de Robux \(reembolsadas ou canceladas\)\.$/, 'nenhuma devolvida');
		const devolvida = compraDeRobux('ROBLOX-0104', '699999999999999999', [['jogador_alheio', '9000003', 5000]]);
		comoEsta(devolvida, { pagamento: 'reembolsado' });
		await diz(adm, 'compras_de_robux', {}, /^Nos últimos 30 dias: 2 compras de Robux, 1\.480 Robux, R\$\s59,20\. 1 espera a entrega\.$/, 'uma devolvida não entra nos totais');
		await diz(adm, 'compras_de_robux', { filtro: 'reembolsadas ou canceladas' }, /^1 compra de Robux \(reembolsadas ou canceladas\)\.$/, 'mas a devolvida aparece no filtro dela');
		mod('robux/banco').rodar('DELETE FROM compras WHERE id = ?', devolvida);

		// As falhas
		await diz(adm, 'falhas_das_compras_de_robux', {}, /^Nenhuma falha nas compras de Robux\.$/, 'nada errado');
		comoEsta(alheia, { aviso: 'falhou', erro: 'o Discord recusou o conteúdo' });
		const falhas = await diz(adm, 'falhas_das_compras_de_robux', {}, /^1 compra está com mensagem que não saiu\.$/, 'uma mensagem que não saiu');
		ok(/#ROBLOX-0102/.test(falhas.tela) && /o Discord recusou o conteúdo/.test(falhas.dados), 'falhas_das_compras_de_robux: diz qual e por quê', falhas.dados);

		// Sem o banco, ou antes de ligar, ele diz isso em vez de inventar
		mod('robux/banco').fechar();
		for (const id of ['minhas_compras_de_robux', 'compras_de_robux']) await naoDa('falha', id === 'compras_de_robux' ? adm : ana, id, {}, /o banco das compras de Robux não abriu/, 'sem o banco');
		mod('robux/banco').abrir();
		compraDeRobux('ROBLOX-0103', ana.id, [['ana_principal', '9000001', 80]]);
		await diz(ana, 'minhas_compras_de_robux', {}, /^Você tem 2 compras de Robux\. 1 ainda espera a entrega\.$/, 'mais de uma');

		// Sem a IA, e no ticket: pelas palavras
		const pistas = (t: string) => registro.ferramentasDeclaradas().filter((f: any) => f.modulo === 'Compras de Robux' && f.pistas.test(t)).map((f: any) => f.id);
		for (const t of ['cade meus robux?', 'comprei robux e nao chegou', 'os robux ainda nao cairam', 'nao recebi os robux', 'minhas compras de robux']) igual(pistas(t), ['minhas_compras_de_robux'], `pistas: "${t}"`);
		for (const t of ['compras de robux', 'quais foram as vendas de robux da semana', 'pedidos de robux em aberto']) igual(pistas(t), ['compras_de_robux'], `pistas: "${t}"`);
		for (const t of ['falhas das compras de robux', 'deu erro em alguma compra de robux?', 'algum problema com os robux?']) igual(pistas(t), ['falhas_das_compras_de_robux'], `pistas: "${t}"`);
		for (const t of ['quanto custa 1000 robux?', 'voces vendem robux?', 'quero comprar robux']) igual(pistas(t), [], `pistas: "${t}" é outro assunto`);
		const noCardapio = (t: string) => mod('kiro/contexto').cardapioDoTicket(g, t).ids.includes('minhas_compras_de_robux');
		igual([noCardapio('comprei robux e ainda não chegou'), noCardapio('cadê meus robux?'), noCardapio('quanto custa o minecraft?')], [true, true, false], 'minhas_compras_de_robux: no ticket, só quando é o assunto');
	}

	// ---------- O próprio Kiro ----------
	{
		const daDona = await diz(dona, 'o_que_posso_fazer', {}, /faço 66 coisas por você\.$/, 'a proprietária');
		const deTodos = await diz(comum, 'o_que_posso_fazer', {}, /faço \d+ coisas por você\.$/, 'um membro');
		ok(/Auditoria geral/.test(daDona.dados) && !/Auditoria geral|Resumo de vendas|Ver um cliente/.test(deTodos.dados + deTodos.tela), 'o_que_posso_fazer: cada um só ouve o que é dele', deTodos.dados);
		const noCanal = await diz(dona, 'o_que_posso_fazer', {}, /faço \d+ coisas por você\.$/, 'num canal com mais gente', { tipo: 'canal', canalId: canais.geral.id, audiencia: 5 });
		ok(!/Auditoria geral/.test(noCanal.dados + noCanal.tela) && /A equipe tem mais ferramentas: pergunte em `\/kiro`/.test(noCanal.tela), 'o_que_posso_fazer: no canal, a lista da equipe não aparece', noCanal.tela);

		memoria.guardarPreferencia(g.id, ana.id, 'prefiro respostas curtas');
		memoria.anotarConversa(g.id, ana.id, 'oi', 'olá', 0);
		const lembro = await diz(ana, 'minha_memoria', {}, /^Isto é tudo o que eu guardo de você:$/, 'o que ele guarda');
		ok(/prefiro respostas curtas/.test(lembro.tela) && lembro.botoes.includes('kib:esquecer'), 'minha_memoria: a preferência, e o botão para apagar', lembro.tela);
		await muda(ana, 'esquecer_de_mim', {}, { titulo: 'Esquecer tudo sobre você', mostra: [/Os seus pedidos, tickets e registros não mudam/], botao: 'Esquecer', resposta: /^Pronto: esqueci as suas preferências e a nossa conversa\.$/, estado: () => memoria.lerMemoriaDe(g.id, ana.id) }, 'esquecer');
		igual((await diz(ana, 'minha_memoria', {}, /./, 'depois de esquecer')).botoes, [], 'minha_memoria: vazia, sem o botão');

		await mod('logs/registrar')._filasVazias();
		await diz(dona, 'atividade_do_kiro', {}, /^\d+ registros nos últimos 7 dias: /, 'o que ele fez');
	}

	// ---------- Nada que não podia ----------
	{
		igual(registro.ferramentasDeclaradas().map((f: any) => f.id).filter((id: string) => !usadas.has(id)), [], 'todas as ferramentas foram usadas');
		igual(registro.ferramentasDeclaradas().length, 66, 'são 66');
		await mod('logs/registrar')._filasVazias();
		await mod('armazenamento').salvarPendencias?.();
		const PROIBIDO = { ...SEGREDOS, comprador: 'Nome Do Comprador', ganhador: 'Ganhador Secreto', premio: 'PREMIO-SECRETO', daEncomenda: 'Fulano Do Site', whatsapp: '11988887777', telefone: '98888-7777' };
		const registros = (await atividade('kiro.', 1000)).map((x) => x.texto).join('\n');
		for (const [oQue, valor] of Object.entries(PROIBIDO)) {
			igual(paraAIa.filter((t) => t.includes(valor)).map((t) => t.slice(0, 60)), [], `a IA nunca recebe: ${oQue}`);
			ok(!registros.includes(valor), `os registros do Kiro nunca têm: ${oQue}`);
		}
		const noDisco = readFileSync(`${process.env.DATA_DIR}/dados.json`, 'utf8');
		for (const oQue of ['entregue', 'pix', 'codigoPix'] as const) ok(!noDisco.includes(SEGREDOS[oQue]), `o disco nunca tem aberto: ${oQue}`);
	}
}, { errosEsperados: /a ferramenta "regras_do_servidor" falhou/ });
