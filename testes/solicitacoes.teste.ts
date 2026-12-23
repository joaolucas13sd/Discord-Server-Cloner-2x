/* Reembolsos e garantias: a compra certa, os termos do site, a conferência do que a IA respondeu, a chave Pix e a passagem para os responsáveis. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, ate, canal, cargo, checarModal, checarPainel, clicar, conferir, criarServidor, dms, escrever, idsDe, igual, membro, novoId, ok, textos } from './apoio/discord';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
process.env.EREEMBY_THEME_TOKEN = 'token-de-teste';
const { secoesDosTermos, textoDosTermos } = require(`${SRC}/loja/termos`);
const { regrasDoAnuncio } = require(`${SRC}/loja/descricao`);
const { conferirParecer, diasCorridos, prazosProprios } = require(`${SRC}/solicitacoes/analise`);
const { MODULO_CASOS, lerConfig, mudarCaso, mudarConfig, podeCuidar, termosEmUso, termosGuardados, verCasos } = require(`${SRC}/solicitacoes/dados`);
const { cuidarDasSolicitacoes, encaminharSemAnalise, falaDeReembolsoOuGarantia } = require(`${SRC}/solicitacoes/caso`);
const { lerTickets, opcaoPadrao, painelPadrao, salvarTickets } = require(`${SRC}/tickets/dados`);
const { _mudarEsperas: _mudarEsperasDaIa } = require(`${SRC}/tickets/eventos`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);
const { lerIa, salvarIa } = require(`${SRC}/ia/dados`);
const { _reiniciarGroq } = require(`${SRC}/ia/groq`);
const { conectar } = require(`${SRC}/ia/provedor`);
const { definirCanalPadrao } = require(`${SRC}/logs/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { buscarCatalogo } = require(`${SRC}/loja/ereemby`);
const { client } = require('./apoio/discord');

const DIA = 86_400_000;
const CPF = '529.982.247-25';
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

const li = (...t: string[]) => `<ul>${t.map((x) => `<li>${x}</li>`).join('')}</ul>`;
const secao = (n: number, titulo: string, corpo: string) => `<section class="sec" id="s${n}"><h2 class="h"><span class="n">${n}</span>${titulo}</h2><div>${corpo}</div></section>`;
const TERMOS = `{% comment %} segredo do tema {% endcomment %}<style>.a{color:red}</style><nav><a href="/">Início</a></nav><h1>Termos</h1><p>Última atualização: 01/11/2026</p>
<details class="toc"><summary>Índice</summary><a href="#s6">Arrependimento do índice</a></details>
${secao(2, 'Definições', '<dl><div><dt>Item de resgate único</dt><dd>Código que só pode ser ativado uma vez.</dd></div></dl>')}
${secao(6, 'Arrependimento e reembolso', '<p>O Cliente pode desistir da compra em até 7 dias corridos da compra ou da entrega nos produtos que podem voltar à venda no mesmo estado, como as contas exclusivas. Pedidos ainda não entregues podem ser cancelados a qualquer momento, com reembolso integral.</p><p>Itens de resgate único não admitem arrependimento depois da entrega. Isso não afasta a garantia.</p>')}
${secao(7, 'Garantia', li('Todos os produtos da Loja têm garantia de no mínimo 7 (sete) dias corridos, contados da entrega.', 'Seguem o prazo anunciado: 20 (vinte) dias em todas as assinaturas (categoria Assinaturas); 60 (sessenta) dias no Minecraft.', 'Passado o prazo de garantia, problemas que surgirem não são de responsabilidade da Loja.'))}
${secao(11, 'Atendimento', `<p>${'O atendimento é pelo Discord oficial da loja, de segunda a sexta. '.repeat(8)}</p>`)}`;
const R_GARANTIA = 'Todos os produtos da Loja têm garantia de no mínimo 7 (sete) dias corridos, contados da entrega.';
const R_ARREPENDIMENTO = 'O Cliente pode desistir da compra em até 7 dias corridos da compra ou da entrega nos produtos que podem voltar à venda no mesmo estado, como as contas exclusivas.';
const R_NAO_ENTREGUE = 'Pedidos ainda não entregues podem ser cancelados a qualquer momento, com reembolso integral.';
const R_RESGATE = 'Itens de resgate único não admitem arrependimento depois da entrega.';

conferir('reembolsos e garantias', async () => {
	_mudarEsperas([1, 1, 1]);
	_mudarEsperasDaIa(5, 10);

	// ---------- Ler os termos ----------
	const texto = textoDosTermos(TERMOS);
	igual(secoesDosTermos(texto).map((s: any) => s.titulo), ['Termos', '2. Definições', '6. Arrependimento e reembolso', '7. Garantia', '11. Atendimento'], 'cada seção dos termos é separada');
	ok(!/segredo do tema|color:red|Arrependimento do índice|<|\{%/.test(texto), 'sem código, comentários nem índice', texto.slice(0, 300));
	ok(/Item de resgate único: Código que só/.test(texto) && /- Todos os produtos/.test(texto), 'definições e listas ficam legíveis');
	igual(regrasDoAnuncio('Conta linda\nGarantia de 30 dias\nJogue muito\nNão fazemos troca'), 'Garantia de 30 dias\nNão fazemos troca', 'do anúncio, só as linhas que valem');

	// ---------- A conferência do que a IA diz ----------
	const termos = { texto, secoes: secoesDosTermos(texto) };
	const agora = Date.now();
	const fatos = (o: any = {}) => ({ produto: 'Conta Valorant', categoria: 'Contas', anuncio: '', descricao: '', pedido: 'p', valor: 'R$ 10', quantidade: 1, pagamento: 'paid', compradoEm: agora - 3 * DIA, entrega: 'entregue', detalheDaEntrega: '', entregas: 1, entregueEm: agora - 3 * DIA, ...o });
	const boa = { resultado: 'valido', tipo: 'garantia', motivo: 'parou de funcionar', defeito: true, base: 'prazo', regra: R_GARANTIA, prazo_dias: 7, conta_de: 'entrega', certeza: 'alta', explicacao: 'Está no prazo.', alternativas: '', pergunta: '' };
	const parecer = (r: any = {}, f: any = {}, tipo = 'garantia') => conferirParecer({ ...boa, ...r }, fatos(f), termos, tipo, agora);
	const velho = (dias: number) => ({ compradoEm: agora - dias * DIA, entregueEm: agora - dias * DIA });
	const resultado = (nome: string, esperado: string, r: any, f: any = {}) => {
		const p = parecer(r, f);
		igual(p.resultado, esperado, nome + (esperado === 'humano' ? ` (${p.porque})` : ''));
		if (esperado === 'humano') ok(p.porque.length > 5, `${nome}: diz o porquê`);
	};
	igual([parecer().resultado, parecer().secao], ['valido', '7. Garantia'], 'dentro do prazo, com a regra dos termos: válido');
	resultado('no último dia ainda vale', 'valido', {}, velho(7));
	resultado('aprovado depois do prazo', 'humano', {}, velho(8));
	resultado('regra inventada', 'humano', { regra: 'A loja dá garantia de 7 dias para qualquer motivo do cliente.' });
	resultado('regra curta demais', 'humano', { regra: '7 dias' });
	resultado('prazo que não está na regra', 'humano', { prazo_dias: 15 });
	resultado('aprovado sem prazo', 'humano', { prazo_dias: 0 });
	resultado('sem certeza', 'humano', { certeza: 'baixa' });
	resultado('pagamento não aprovado', 'humano', {}, { pagamento: 'refunded' });
	resultado('sem a data da entrega', 'humano', {}, { entregueEm: null });
	resultado('ainda não entregue', 'humano', {}, { entrega: 'aguardando', entregas: 0, entregueEm: null });
	resultado('pedido cancelado', 'humano', {}, { entrega: 'cancelado' });
	resultado('prazo vencido', 'invalido', { resultado: 'invalido' }, velho(8));
	resultado('negado pelo prazo antes da hora', 'humano', { resultado: 'invalido' }, velho(7));
	resultado('negar conta da data mais nova', 'humano', { resultado: 'invalido', conta_de: 'compra' }, { compradoEm: agora - 20 * DIA, entregueEm: agora - 2 * DIA });
	resultado('assinatura tem prazo próprio de 20 dias', 'humano', { resultado: 'invalido' }, { ...velho(15), categoria: 'Assinaturas', produto: 'Streaming' });
	resultado('assinatura depois dos 20 dias', 'invalido', { resultado: 'invalido' }, { ...velho(21), categoria: 'Assinaturas', produto: 'Streaming' });
	resultado('anúncio com garantia maior', 'humano', { resultado: 'invalido' }, { ...velho(15), anuncio: 'Garantia total de 30 dias' });
	resultado('anúncio não encontrado', 'humano', { resultado: 'invalido' }, { ...velho(15), anuncio: null });
	resultado('defeito negado por outro motivo', 'humano', { resultado: 'invalido', base: 'uso_indevido', prazo_dias: 0 });
	const troca = { tipo: 'reembolso', defeito: false };
	resultado('resgate único não tem arrependimento', 'invalido', { ...troca, resultado: 'invalido', base: 'tipo_de_produto', regra: R_RESGATE, prazo_dias: 0, conta_de: 'nenhum' });
	resultado('não entregue pode cancelar', 'valido', { ...troca, base: 'nao_entregue', regra: R_NAO_ENTREGUE, prazo_dias: 0, conta_de: 'nenhum' }, { entrega: 'aguardando', entregas: 0, entregueEm: null });
	resultado('negar com uma regra inventada', 'humano', { ...troca, resultado: 'invalido', base: 'tipo_de_produto', regra: 'Esta loja nunca devolve o dinheiro de ninguém.', prazo_dias: 0, conta_de: 'nenhum' });
	resultado('"não entregue" de algo entregue', 'humano', { ...troca, base: 'nao_entregue', regra: R_NAO_ENTREGUE, prazo_dias: 0 });
	resultado('falta um dado, com a pergunta', 'falta_dado', { resultado: 'falta_dado', pergunta: 'Que erro aparece?' });
	resultado('falta um dado, sem a pergunta', 'humano', { resultado: 'falta_dado' });
	resultado('resposta quebrada', 'humano', { resultado: 'aprovado!!' });
	igual(parecer({ regra: 'Garantia total de 30 dias neste anúncio', prazo_dias: 30 }, { ...velho(20), anuncio: 'Garantia total de 30 dias neste anúncio' }).secao, 'Anúncio do produto', 'a regra pode vir do anúncio');
	ok(!/teste@exemplo\.com/.test(parecer({ motivo: 'meu e-mail é teste@exemplo.com' }).motivo), 'o motivo guardado não leva dados pessoais');
	igual(prazosProprios(texto, { produto: 'Conta Minecraft Java', categoria: null, anuncio: '' }), [60], 'o prazo do Minecraft é achado nos termos');
	igual(diasCorridos(Date.parse('2026-05-01T23:50:00-03:00'), Date.parse('2026-05-08T00:10:00-03:00')), 7, 'os dias são do calendário da loja');
	for (const [t, r] of [['quero meu dinheiro de volta', 'reembolso'], ['quero reembolso', 'reembolso'], ['tem garantia?', 'garantia'], ['cancelar minha compra', 'reembolso'], ['bom dia', null]] as const) igual(falaDeReembolsoOuGarantia(t), r, `"${t}"`);

	// ---------- O servidor, a loja e a IA ----------
	const g = criarServidor('746000000000000001', 'Loja de teste', DONO);
	const equipe = cargo(g, novoId(), 'Suporte', 5, 0n);
	const financeiro = cargo(g, novoId(), 'Financeiro', 6, 0n);
	const garantias = cargo(g, novoId(), 'Garantias', 7, 0n);
	const cliente = membro(g, OUTRO, []);
	const atendente = membro(g, '600000000000000010', [equipe]);
	const caixa = membro(g, '600000000000000011', [financeiro]);
	const dono = membro(g, DONO, []);
	const abrir = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	const logs = canal(g, novoId(), 'registros', ChannelType.GuildText);
	const central = canal(g, novoId(), 'solicitacoes', ChannelType.GuildText);
	await definirCanalPadrao(g, logs.id);

	const pedidos: Record<string, any> = {};
	const pedido = (id: string, discord: string, nome: string, dias: number, entregue = true) => {
		const em = new Date(Date.now() - dias * DIA).toISOString();
		pedidos[id] = { id, payment_status: 'paid', paid_at: em, created_at: em, updated_at: em, amount_total: 1990, currency: 'BRL', customer: { email: 'comprador@exemplo.com', discord_id: discord }, items: [{ name: nome, quantity: 1 }], line_items: [{ id: `li_${id}`, product_id: `prod_${nome}`, name: nome, quantity: 1, unit_amount: 1990, deliveries: entregue ? [{ content: 'login: SENHA-ENTREGUE', created_at: em }] : [] }] };
	};
	let temaFora = false;
	let paginas = [{ id: 'f1', directory: 'pages/regras.liquid', content: TERMOS }, { id: 'f2', directory: 'pages/terms.liquid', content: '<p>Veja os termos em /regras</p>' }, { id: 'f3', directory: 'pages/privacidade.liquid', content: `<p>${'privacidade '.repeat(200)}</p>` }];
	const lidos: string[] = [];
	const produto = (nome: string, descricao: string) => ({ id: `prod_${nome}`, name: nome, slug: nome, status: 'active', category_id: 'c1', has_variants: false, price: 1990, description: descricao, updated_at: '2026-01-01T00:00:00Z' });
	globalThis.fetch = (async (u: unknown, init: any) => {
		const url = new URL(String(u));
		if (init?.headers?.['x-theme-token']) {
			if (temaFora) return json({}, 500);
			if (/\/files$/.test(url.pathname)) return json({ files: paginas.map(({ id, directory }) => ({ id, directory })) });
			const f = paginas.find((x) => url.pathname.endsWith(`/file/${x.id}`));
			lidos.push(f?.directory ?? '?');
			return f ? json({ content: f.content }) : json({}, 404);
		}
		const id = /\/orders\/(\w+)$/.exec(url.pathname)?.[1];
		if (id) return pedidos[id] ? json(pedidos[id]) : json({ error: 'x' }, 404);
		if (/\/orders$/.test(url.pathname)) return json({ items: Object.values(pedidos).filter((p) => p.customer.discord_id === url.searchParams.get('discord_id')) });
		if (/\/products$/.test(url.pathname)) return json({ items: [produto('Conta Valorant', '<p>Conta exclusiva</p>'), produto('Steam Key', '<p>Chave</p>')], next_cursor: null });
		if (/\/categories$/.test(url.pathname)) return json({ items: [{ id: 'c1', name: 'Contas' }] });
		if (/\/store$/.test(url.pathname)) return json({ id: 'l', name: 'Loja', url: 'https://loja.exemplo', icon: null, currency: 'BRL' });
		return json({ items: [], next_cursor: null });
	}) as typeof fetch;
	await buscarCatalogo();
	const pedidosAIa: any[] = [];
	const respostas: any[] = [];
	let iaFora = false;
	_reiniciarGroq(async (url: any, init: any) => {
		if (/\/models$/.test(String(url))) return json({ data: [{ id: 'openai/gpt-oss-120b', active: true }] });
		if (iaFora) return json({ error: { message: 'x' } }, 503);
		pedidosAIa.push(JSON.parse(init.body));
		return json({ choices: [{ message: { content: JSON.stringify({ motivo: 'nenhum', mensagem: '', pedido: 'nenhum', ...respostas.shift() }) }, finish_reason: 'stop' }] });
	});
	await conectar('groq', 'gsk_chave_de_teste_nao_real_0123456789');
	const ia = lerIa(g.id);
	ia.ligada = true;
	salvarIa(g.id, ia);
	const d = lerTickets(g.id);
	d.paineis = [{ ...painelPadrao('p1'), canalId: abrir.id, opcoes: [{ ...opcaoPadrao('Compra'), id: 'o1', perguntas: [], categoriaId: null, ia: true, cargos: [equipe.id] }] }];
	d.config.espera = 0;
	d.config.limitePorPessoa = 30;
	salvarTickets(g.id, d);
	const novoTicket = async () => {
		const tinha = new Set(Object.keys(lerTickets(g.id).abertos));
		await clicar(g, 'botao', 'tkt:abrir:p1:o1', cliente, { channelId: abrir.id });
		return g.channels.cache.get(Object.keys(lerTickets(g.id).abertos).find((x) => !tinha.has(x))!);
	};
	const dito = (m: any) => m.p?.content || textos(m.p ?? {});
	const doBot = (c: any) => c.mensagens.filter((m: any) => m.p).map(dito).join('\n');
	const caso = (c: any) => verCasos(g.id).filter((x: any) => x.canalId === c.id).at(-1);
	const botao = (c: any, acao: string) => `slt:${acao}:${caso(c).numero}`;
	const analise = (o: any = {}) => ({ ...boa, ...o });
	const pedir = async (c: any, frase: string, pedido: string, ...depois: any[]) => {
		respostas.push({ acao: 'analisar_pedido', pedido }, ...depois);
		await escrever(c, cliente, frase);
	};
	const chegou = async (c: any, etapa: string) => ok(await ate(() => caso(c)?.etapa === etapa, 3000), `chega em "${etapa}"`, `${caso(c)?.etapa} ${doBot(c)}`);

	// ---------- O painel ----------
	const tela = await clicar(g, 'botao', 'slc:inicio', dono);
	checarPainel('configuração', tela.ultimo, { emojiDoUsuario: true });
	ok(/Reembolsos e garantias/.test(tela.texto) && /Falta os termos/.test(tela.texto), 'a tela diz o que falta', tela.texto);
	ok(/não|permiss|só/i.test((await clicar(g, 'botao', 'slc:inicio', atendente)).texto), 'quem não tem a função não abre');
	await clicar(g, 'cargos', 'slc:cargosr', dono, { values: [financeiro.id] });
	await clicar(g, 'cargos', 'slc:cargosg', dono, { values: [garantias.id] });
	await clicar(g, 'canais', 'slc:canaldef', dono, { values: [central.id] });
	igual([lerConfig(g.id).cargosReembolso, lerConfig(g.id).cargosGarantia, lerConfig(g.id).canalId], [[financeiro.id], [garantias.id], central.id], 'cargos e canal são salvos pelo painel');
	const lida = await clicar(g, 'botao', 'slc:termosler', dono);
	ok(/Termos lidos/.test(lida.texto) && /7\. Garantia/.test(lida.texto), 'os termos são lidos do site', lida.texto);
	checarPainel('termos', lida.ultimo, { emojiDoUsuario: true });
	ok(!lidos.includes('pages/privacidade.liquid') && termosGuardados(g.id).site.paginas.join() === 'pages/regras.liquid', 'só as páginas de regras, sem os avisos curtos');
	const arquivo = await clicar(g, 'botao', 'slc:termosver', dono);
	ok(JSON.stringify(arquivo.respostas).length > 10, 'dá para baixar o texto');
	const modal = await clicar(g, 'botao', 'slc:termosesc', dono);
	checarModal('regras da equipe', modal.modal);
	await clicar(g, 'modal', 'slc:m:termos', dono, { campos: { texto: '## Política de Reembolso\nGift cards usados não têm reembolso em nenhuma hipótese.' } });
	ok(/Política de Reembolso/.test(JSON.stringify(termosEmUso(g.id).secoes)) && /7\. Garantia/.test(JSON.stringify(termosEmUso(g.id).secoes)), 'as regras da equipe se somam aos termos do site');
	temaFora = true;
	ok(/não consegui ler/i.test((await clicar(g, 'botao', 'slc:termosler', dono)).texto) && termosEmUso(g.id).texto.includes(R_GARANTIA), 'com o tema fora do ar, vale a última leitura');
	temaFora = false;

	// ---------- Reembolso válido: PIX e responsáveis ----------
	pedido('ord_1', OUTRO, 'Conta Valorant', 3);
	const t1 = await novoTicket();
	await pedir(t1, 'comprei errado, queria desistir da compra', 'reembolso', analise({ ...troca, regra: R_ARREPENDIMENTO, conta_de: 'compra', motivo: 'desistiu da compra', explicacao: 'Sua compra tem 3 dias e o prazo é de 7.' }));
	await chegou(t1, 'pagamento');
	const daAnalise = JSON.stringify(pedidosAIa.at(-1));
	ok(daAnalise.includes('Todos os produtos da Loja têm garantia') && daAnalise.includes('Gift cards usados') && /há 3 dias corridos/.test(daAnalise) && daAnalise.includes('Conta Valorant'), 'a IA recebe os termos inteiros e os dados da compra');
	ok(!/SENHA-ENTREGUE|comprador@exemplo/.test(JSON.stringify(pedidosAIa)), 'e nunca o que foi entregue nem o e-mail');
	ok(/atende aos termos de reembolso/.test(doBot(t1)) && doBot(t1).includes('desistir da compra em até 7 dias') && /6\. Arrependimento/.test(doBot(t1)), 'o cliente vê a conclusão e a regra', doBot(t1));
	checarPainel('resultado válido', t1.mensagens.at(-1).p, { emojiDoUsuario: true });
	ok(!doBot(t1).includes(`<@&${financeiro.id}>`), 'a equipe só é marcada depois da chave');
	ok(/Só o cliente/.test((await clicar(g, 'botao', botao(t1, 'pix'), atendente, { channelId: t1.id })).texto), 'outra pessoa não informa a chave');
	checarModal('chave PIX', (await clicar(g, 'botao', botao(t1, 'pix'), cliente, { channelId: t1.id })).modal);
	const errada = await clicar(g, 'modal', `slt:m:pix:${caso(t1).numero}`, cliente, { channelId: t1.id, campos: { chave: '123.456.789-00' } });
	ok(/não parece certa/.test(errada.texto) && !caso(t1).pix, 'chave errada não passa', errada.texto);
	await escrever(t1, cliente, `minha chave pix é ${CPF}`);
	await chegou(t1, 'equipe');
	ok(!t1.mensagens.some((m: any) => String(m.content ?? '').includes(CPF)), 'a mensagem com a chave é apagada');
	ok(doBot(t1).includes(`<@&${financeiro.id}>`) && !doBot(t1).includes(`<@&${garantias.id}>`), 'marca o cargo dos reembolsos');
	ok(t1.permissionOverwrites.cache.get(financeiro.id)?.allow.has('ViewChannel'), 'e dá acesso ao ticket para ele');
	ok(!lerTickets(g.id).abertos[t1.id].ia.ligada, 'a IA para');
	const cartao = central.mensagens.find((m: any) => /· solicitação #1/.test(dito(m)));
	checarPainel('cartão da equipe', cartao.p, { emojiDoUsuario: true });
	for (const [nome, trecho] of [['cliente', `<@${OUTRO}>`], ['ticket', t1.id], ['produto', 'Conta Valorant'], ['pedido', 'ord_1'], ['resultado', 'Atende aos termos'], ['regra', 'desistir da compra'], ['status', 'Aguardando o pagamento'], ['responsável', 'ninguém ainda']]) ok(dito(cartao).includes(trecho), `o cartão mostra: ${nome}`, dito(cartao));
	await _filasVazias();
	const semPix = [doBot(t1), doBot(central), doBot(logs), JSON.stringify(verCasos(g.id)), require('fs').readFileSync(`${process.env.DATA_DIR}/dados.json`, 'utf8')].join('\n');
	ok(!semPix.includes(CPF) && !semPix.includes('52998224725'), 'a chave não aparece no ticket, nos registros nem no disco');

	// A equipe
	ok(/Só os responsáveis/.test((await clicar(g, 'botao', botao(t1, 'verpix'), atendente, { channelId: central.id })).texto), 'quem não é responsável não vê a chave');
	ok(podeCuidar(caixa, 'reembolso') && !podeCuidar(caixa, 'garantia'), 'cada cargo cuida do seu tipo');
	const ver = await clicar(g, 'botao', botao(t1, 'verpix'), caixa, { channelId: central.id });
	ok(ver.texto.includes('52998224725') && (ver.respostas.at(-1).flags & 64) === 64, 'o responsável vê a chave, só para ele', ver.texto);
	await _filasVazias();
	ok(/Chave PIX consultada/.test(doBot(central) + doBot(logs)) && !(doBot(central) + doBot(logs)).includes('52998224725'), 'a consulta fica registrada, sem a chave');
	await clicar(g, 'botao', botao(t1, 'assumir'), caixa, { channelId: central.id, mensagemId: cartao.id });
	await ate(() => dito(cartao).includes(`<@${caixa.id}>`), 1000);
	ok(dito(cartao).includes(`<@${caixa.id}>`), 'assumir atualiza o cartão');
	await clicar(g, 'botao', botao(t1, 'concluir'), caixa, { channelId: central.id });
	await ate(() => /Reembolso feito/.test(dito(cartao)), 1000);
	igual([caso(t1).etapa, caso(t1).pix, /Reembolso feito/.test(dito(cartao)), idsDe(cartao.p).length], ['concluida', null, true, 0], 'concluir apaga a chave e tira os botões');
	ok(/marcou o reembolso/.test(doBot(t1)), 'o cliente é avisado no ticket');
	ok(/já terminou/.test((await clicar(g, 'botao', botao(t1, 'concluir'), caixa, { channelId: central.id })).texto), 'não dá para concluir duas vezes');

	// ---------- A mesma compra de novo: uma pessoa decide ----------
	const t2 = await novoTicket();
	const usados = pedidosAIa.length;
	await pedir(t2, 'quero o dinheiro de volta', 'reembolso');
	await chegou(t2, 'equipe');
	ok(/já tem a solicitação #1/.test(caso(t2).observacao) && pedidosAIa.length === usados + 1, 'compra já reembolsada não é analisada de novo');

	// ---------- Duas compras, garantia válida ----------
	delete pedidos.ord_1;
	pedido('ord_2', OUTRO, 'Conta Valorant', 2);
	pedido('ord_3', OUTRO, 'Steam Key', 30);
	const t3 = await novoTicket();
	await pedir(t3, 'a conta que comprei parou de entrar', 'garantia');
	ok(await ate(() => /Qual compra é/.test(doBot(t3)), 3000), 'com duas compras, pergunta qual é');
	checarPainel('escolha da compra', t3.mensagens.at(-1).p, { emojiDoUsuario: true });
	ok(/Só o cliente/.test((await clicar(g, 'lista', botao(t3, 'compra'), atendente, { channelId: t3.id, values: ['0'] })).texto), 'só o cliente escolhe');
	respostas.push(analise({ motivo: 'a conta não entra' }));
	const n = caso(t3).opcoes.findIndex((x: any) => x.nome === 'Conta Valorant');
	await clicar(g, 'lista', botao(t3, 'compra'), cliente, { channelId: t3.id, values: [String(n)] });
	await chegou(t3, 'equipe');
	ok(/está na garantia/.test(doBot(t3)) && doBot(t3).includes(`<@&${garantias.id}>`) && /considerada válida/.test(doBot(t3)) && doBot(t3).includes('ord_2') && /Motivo: a conta não entra/.test(doBot(t3)), 'garantia válida: marca o cargo com produto, pedido e motivo', doBot(t3));
	igual(caso(t3).pagamento, null, 'garantia não pede chave PIX');
	await clicar(g, 'modal', `slt:m:recusar:${caso(t3).numero}`, dono, { channelId: central.id, campos: { motivo: 'Testamos e a conta entra normalmente.' } });
	ok(caso(t3).etapa === 'recusada' && /Testamos e a conta entra/.test(doBot(t3)), 'recusar manda o motivo ao cliente');

	// ---------- Fora do prazo: explica, e o cliente pode pedir uma pessoa ----------
	delete pedidos.ord_2;
	const t4 = await novoTicket();
	await pedir(t4, 'minha key não funciona', 'garantia', analise({ resultado: 'falta_dado', pergunta: 'Qual erro aparece ao ativar?' }));
	await chegou(t4, 'dados');
	ok(/Qual erro aparece/.test(doBot(t4)), 'faltou um dado: pergunta');
	respostas.push(analise({ resultado: 'invalido', explicacao: 'Sinto muito pelo problema. A garantia era de 7 dias.', alternativas: 'Consultar a equipe.' }));
	await escrever(t4, cliente, 'diz que já foi usada');
	await chegou(t4, 'negada');
	ok(/não está na garantia/.test(doBot(t4)) && /7 \(sete\) dias corridos/.test(doBot(t4)) && /O que dá para fazer/.test(doBot(t4)) && !doBot(t4).includes(`<@&${garantias.id}>`), 'negada: motivo, regra e alternativas, sem marcar ninguém');
	checarPainel('resultado negado', t4.mensagens.at(-1).p, { emojiDoUsuario: true });
	await clicar(g, 'botao', botao(t4, 'humano'), cliente, { channelId: t4.id });
	ok(caso(t4).etapa === 'equipe' && doBot(t4).includes(`<@&${garantias.id}>`), 'discordou: uma pessoa analisa');
	const t5 = await novoTicket();
	await pedir(t5, 'a key não ativou', 'garantia');
	await chegou(t5, 'equipe');

	// ---------- A IA erra, some, ou não é o assunto ----------
	delete pedidos.ord_3;
	pedido('ord_4', OUTRO, 'Conta Valorant', 40);
	const t6 = await novoTicket();
	await pedir(t6, 'conta caiu, quero garantia', 'garantia', analise());
	await chegou(t6, 'equipe');
	ok(caso(t6).resultado === 'humano' && /já passaram 40 dias/.test(caso(t6).observacao) && !/está na garantia/.test(doBot(t6)), 'IA aprovou fora do prazo: não aprova, passa para uma pessoa', caso(t6).observacao);
	mudarCaso(g.id, caso(t6).numero, (c: any) => (c.etapa = 'cancelada'));
	const t7 = await novoTicket();
	iaFora = true;
	await escrever(t7, cliente, 'quero reembolso da minha conta');
	await chegou(t7, 'equipe');
	ok(doBot(t7).includes(`<@&${financeiro.id}>`) && caso(t7).resultado === 'humano', 'IA fora do ar: vai para os responsáveis');
	iaFora = false;
	mudarCaso(g.id, caso(t7).numero, (c: any) => (c.etapa = 'cancelada'));
	const t8 = await novoTicket();
	respostas.push({ acao: 'responder', mensagem: 'A garantia mínima é de 7 dias.' });
	await escrever(t8, cliente, 'qual é o prazo da garantia?');
	ok(await ate(() => /mínima é de 7 dias/.test(doBot(t8)), 3000) && !caso(t8), 'uma dúvida sobre a garantia não abre solicitação');

	// ---------- Não entregue, em saldo ----------
	delete pedidos.ord_4;
	pedido('ord_5', OUTRO, 'Conta Valorant', 1, false);
	const t9 = await novoTicket();
	await pedir(t9, 'não recebi e não quero mais', 'reembolso', analise({ ...troca, base: 'nao_entregue', regra: R_NAO_ENTREGUE, prazo_dias: 0, conta_de: 'nenhum' }));
	await chegou(t9, 'pagamento');
	await clicar(g, 'botao', botao(t9, 'saldo'), cliente, { channelId: t9.id });
	ok(caso(t9).etapa === 'equipe' && caso(t9).pagamento === 'saldo' && /saldo na loja/.test(doBot(t9)), 'o cliente pode receber em saldo');
	await clicar(g, 'modal', `slt:m:pix:${caso(t9).numero}`, cliente, { channelId: t9.id, campos: { chave: CPF } });
	ok(caso(t9).pagamento === 'pix' && doBot(t9).split(`<@&${financeiro.id}>`).length === 2, 'e trocar para PIX sem marcar a equipe de novo');
	await clicar(g, 'modal', `slt:m:recusar:${caso(t9).numero}`, caixa, { channelId: central.id, campos: { motivo: 'x' } });
	igual(caso(t9).pix, null, 'recusada também apaga a chave');

	// ---------- Compra de outra pessoa e sem compra ----------
	delete pedidos.ord_5;
	pedido('ord_6', '600000000000000099', 'Conta Valorant', 1);
	const t10 = await novoTicket();
	await pedir(t10, 'quero reembolso', 'reembolso');
	ok(await ate(() => !!caso(t10) && /compra/.test(doBot(t10).slice(-600)), 3000) && !caso(t10).compra && !JSON.stringify(caso(t10)).includes('ord_6'), 'nunca usa a compra de outra pessoa', doBot(t10));

	// ---------- Desligada, ticket fechado, espera e relógio ----------
	delete pedidos.ord_5;
	pedido('ord_7', OUTRO, 'Conta Valorant', 1);
	const t11 = await novoTicket();
	await pedir(t11, 'desisti da compra', 'reembolso', analise({ ...troca, regra: R_ARREPENDIMENTO, conta_de: 'compra' }));
	await chegou(t11, 'pagamento');
	const relogio = Date.now;
	Date.now = () => relogio() + 2 * 3_600_000;
	await cuidarDasSolicitacoes(client);
	Date.now = relogio;
	ok(caso(t11).etapa === 'equipe' && /ainda não disse como/.test(caso(t11).observacao) && doBot(t11).includes(`<@&${financeiro.id}>`), 'uma hora sem dizer como receber: a equipe é avisada');
	const meio = caso(t10).etapa;
	delete lerTickets(g.id).abertos[t10.id];
	const semT10 = lerTickets(g.id);
	delete semT10.abertos[t10.id];
	salvarTickets(g.id, semT10);
	await cuidarDasSolicitacoes(client);
	igual(caso(t10).etapa, meio === 'equipe' ? 'equipe' : 'cancelada', 'o que ficou no meio de um ticket fechado é cancelado');
	const semT11 = lerTickets(g.id);
	delete semT11.abertos[t11.id];
	salvarTickets(g.id, semT11);
	await clicar(g, 'botao', botao(t11, 'concluir'), caixa, { channelId: central.id });
	ok(JSON.stringify(dms).includes('marcou o reembolso'), 'com o ticket fechado, o aviso vai na DM');

	mudarConfig(g.id, (c: any) => (c.ativo = false));
	const t12 = await novoTicket();
	respostas.push({ acao: 'chamar_equipe', motivo: 'precisa_da_equipe', mensagem: '' });
	await escrever(t12, cliente, 'quero reembolso');
	ok(await ate(() => !lerTickets(g.id).abertos[t12.id].ia.ligada, 3000) && !caso(t12), 'desligada: vai para a equipe, como antes');
	ok(!JSON.stringify(pedidosAIa.at(-1)).includes('analisar_pedido'), 'e a IA nem conhece a ferramenta');
	igual(await encaminharSemAnalise(g, t12.id, ['quero reembolso'], 'x'), false, 'nem encaminha');

	const lista = await clicar(g, 'botao', 'slc:lista', dono);
	checarPainel('lista', lista.ultimo, { emojiDoUsuario: true });
	const aberta = await clicar(g, 'lista', 'slc:abrir', dono, { values: ['1'] });
	ok(/solicitação #1/.test(aberta.texto), 'a lista abre cada solicitação', aberta.texto);
	const { SO_DE_LA } = require(`${SRC}/backup/restaurar`);
	ok([...SO_DE_LA].includes(MODULO_CASOS), 'as solicitações não vão para outro servidor no backup');
});
