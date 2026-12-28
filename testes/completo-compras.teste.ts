/* Sistema de Compras: a compra no ticket, contra uma Ereemby e um serviço de e-mail de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { MessageFlags, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, campos, canal, cargo, checagens, checarModal, checarPainel, clicar, comoJson, criarServidor, errosNoConsole, esperar, falhas, igual, membro, ok, registro, textos } from './apoio/discord';

const R = SRC;
const permissoes = require(`${SRC}/permissoes`);
const idf = require(`${SRC}/identificacao/dados`);
const ver = require(`${SRC}/identificacao/verificacao`);
const fluxo = require(`${SRC}/identificacao/fluxo`);
const envio = require(`${SRC}/identificacao/envio`);
const ped = require(`${SRC}/identificacao/pedido`);
const cartaoIdt = require(`${SRC}/identificacao/cartao`);
const loja = require(`${SRC}/loja/ereemby`);
const dadosPed = require(`${SRC}/pedidos/dados`);
const apiPed = require(`${SRC}/pedidos/api`);
const dadosTk = require(`${SRC}/tickets/dados`);
const eventosTk = require(`${SRC}/tickets/eventos`);
const armazem = require(`${SRC}/armazenamento`);
const perm = require(`${SRC}/permissoes`);
const registroCentral = require(`${SRC}/registro/registro`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
process.env.EREEMBY_API_KEY = 'chave-de-mentira-da-loja';
const CHAVE_BREVO = 'xkeysib-chave-de-mentira-000000';
const CHAVE_RESEND = 're_chave_de_mentira_000000';
const SEGREDO_ENTREGUE = 'conta-secreta:senha-secreta';
const est = { fora: false, status: 0, emailStatus: 0, emailMsg: '', emailFora: false, senderAtivo: true, semCustomers: true };
const chamadas: URL[] = [];
const caixa: { para: string; assunto: string; texto: string; html: string; via: string }[] = [];
const bancoEree: any[] = [];
const DIA = 86_400_000;
let nPedido = 0;
const compra = (email: string, nome: string, mais: any = {}, item: any = {}) => {
	const n = ++nPedido;
	const o = {
		id: `ord_teste${String(n).padStart(4, '0')}`, created_at: new Date(Date.now() - n * DIA).toISOString(), paid_at: new Date(Date.now() - n * DIA).toISOString(),
		payment_status: 'paid', fulfillment_status: 'fulfilled', amount_total: 1799, customer: { email },
		line_items: [{ id: `li_${n}`, name: nome, unit_amount: 1799, quantity: 1, deliveries: [{ id: `d${n}`, content: SEGREDO_ENTREGUE, created_at: new Date(Date.now() - n * DIA + 5000).toISOString() }], ...item }], ...mais,
	};
	bancoEree.push(o);
	return o;
};
const jsonR = (st: number, c: any) => new Response(JSON.stringify(c), { status: st });
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.hostname === 'api.brevo.com' || url.hostname === 'api.resend.com') {
		if (est.emailFora) throw new TypeError('fetch failed');
		if (est.emailStatus) return jsonR(est.emailStatus, { message: est.emailMsg });
		if (url.pathname === '/v3/senders') return jsonR(200, { senders: [{ id: 1, email: 'Suporte@loja.com', active: est.senderAtivo }] });
		const b = JSON.parse(init.body);
		const brevo = url.hostname === 'api.brevo.com';
		if (brevo ? init.headers['api-key'] !== CHAVE_BREVO : init.headers.Authorization !== `Bearer ${CHAVE_RESEND}`) return jsonR(401, { message: 'Key not found' });
		caixa.push({ para: brevo ? b.to[0].email : b.to[0], assunto: b.subject, texto: brevo ? b.textContent : b.text, html: brevo ? b.htmlContent : b.html, via: brevo ? 'brevo' : 'resend' });
		return jsonR(brevo ? 201 : 200, { id: 'x' });
	}
	if (url.hostname !== 'api.ereemby.app') throw new Error(`fetch inesperado: ${url.origin}`);
	chamadas.push(url);
	if (init.method && init.method !== 'GET') throw new Error('escreveu na loja');
	if (est.fora) throw new TypeError('fetch failed');
	if (est.status) return jsonR(est.status, {});
	const rota = url.pathname.replace('/api/v2', '');
	if (rota === '/store') return jsonR(200, { id: 's', name: 'Rei dos Nitros', url: 'https://x', icon: null, banner_url: null, currency: 'BRL' });
	if (rota === '/orders') {
		const s = (url.searchParams.get('search') ?? '').toLowerCase(), st = url.searchParams.get('payment_status')?.split(',');
		const todos = bancoEree.filter((o) => (!s || JSON.stringify([o.customer.email, o.line_items.map((l: any) => l.name)]).toLowerCase().includes(s)) && (!st || st.includes(o.payment_status)));
		const de = Number(url.searchParams.get('cursor') ?? 0), t = Number(url.searchParams.get('page_size'));
		return jsonR(200, { items: todos.slice(de, de + t), next_cursor: de + t < todos.length ? String(de + t) : null });
	}
	const o = bancoEree.find((x) => rota === `/orders/${x.id}`);
	return o ? jsonR(200, o) : jsonR(404, {});
}) as any;
let desloca = 0;
const agoraReal = Date.now;
const andar = (ms: number) => ((desloca += ms), (Date.now = () => agoraReal() + desloca));
const cl = async (...a: any[]) => {
	const r = await (clicar as any)(...a);
	r.texto = [r.texto, ...[...r.respostas, ...r.followUps, ...r.edicoes].map((p: any) => (typeof p?.content === 'string' ? p.content : comoJson(p)))].join('\n');
	return r;
};
const tentou = async (f: () => Promise<any>) => { try { await f(); return null; } catch (e: any) { return e; } };
const tudoGravado = () => (armazem.salvarPendencias?.(), fs.readdirSync(process.env.DATA_DIR!, { recursive: true }).map((f: any) => path.join(process.env.DATA_DIR!, String(f))).filter((f: string) => fs.statSync(f).isFile()).map((f: string) => fs.readFileSync(f, 'latin1')).join('\n'));
const codigoDe = () => /: (\d{6})\n/.exec(caixa.at(-1)!.texto)![1];

setInterval(() => {}, 1000);
(async () => {
	const emojis = require(`${SRC}/emojis`);
	const remotos: any[] = [];
	let idEmoji = 890000000000000000n;
	await emojis.sincronizarIcones({ get: async () => ({ items: remotos.map((x) => ({ ...x })) }), post: async (_r: string, { body }: any) => (remotos.push({ id: String(idEmoji++), name: body.name, animated: false }), remotos.at(-1)), delete: async () => {} }, BOT_ID);
	emojis.marcarTemaEscolhido();

	console.log('Partes');
	for (const [d, e] of [[' Ana@Compra.com ', 'ana@compra.com'], ['ana', null], ['a@b', null], ['a b@c.com', null], ['a@@c.com', null], ['a@c..com', null], ['a<b@c.com', null], ['', null], [`${'x'.repeat(300)}@c.com`, null]] as any[]) igual(ver.lerEmail(d), e, `e-mail: ${d.slice(0, 20)}`);
	igual([ver.mascararEmail('lucia@gmail.com'), ver.mascararEmail('abc@x.com.br')], ['lu•••@g•••.com', 'a•••@x•••.br'], 'e-mail escondido');
	const nc = (m: string, produto: string) => fluxo.nomeDoCanal(m, { produto, numero: 7, cliente: 'João Silva' });
	igual(nc(idf.NOME_PADRAO, '3 Meses de NitroX'), '🔥・3-meses-de-nitrox', 'nome do exemplo');
	igual(nc('📩・{numero}-{cliente}', 'x').includes('joao-silva'), true, 'número e cliente');
	igual(nc(idf.NOME_PADRAO, '🔥🔥'), '🔥・compra', 'produto só com emoji');
	ok(nc(`${'a'.repeat(50)}{produto}`, 'b '.repeat(200)).length <= 100, 'até 100 letras');
	const base = (p: any = {}, i: any = {}) => ({ id: 'ord_x', pagamento: 'paid', entrega: 'unfulfilled', criadaEm: 1, total: 1, discordId: null, itens: [{ id: '1', nome: 'A', valor: 1, quantidade: 1, entregas: 0, entregueEm: null, ...i }], ...p });
	const sit = (p: any, i?: any) => { const c = base(p, i); return ped.situacaoDaEntrega(c, c.itens[0]).status; };
	igual([sit({}), sit({ entrega: 'fulfilled' }), sit({ entrega: 'awaiting_stock' }), sit({}, { entregas: 1, entregueEm: 5 }), sit({ entrega: 'partially_fulfilled' }), sit({ pagamento: 'refunded' }, { entregas: 1 }), sit({ pagamento: 'canceled_paid' }), sit({ pagamento: 'expired' }), sit({ pagamento: 'pending' }), sit({ pagamento: 'partially_refunded' }, { entregas: 1 }), sit({ pagamento: 'novo_status', entrega: 'novo' })],
		['aguardando', 'aguardando', 'aguardando', 'entregue', 'pendencia', 'cancelado', 'cancelado', 'cancelado', 'aguardando', 'entregue', 'aguardando'], 'pago não é entregue: só com entrega registrada');
	igual([loja.lerCompraDetalhada(null), loja.lerCompraDetalhada({ id: 'ord_1' }), loja.lerCompraDetalhada({ id: 'ord_1', payment_status: 'paid', created_at: 'x' })], [null, null, null], 'pedido torto não entra');
	igual(loja.lerCompraDetalhada({ id: 'ord_1', payment_status: 'paid', created_at: '2026-01-01T00:00:00Z', amount_total: 5 }).itens[0].nome, 'Compra no site', 'pedido sem itens');

	console.log('Compras de mentira');
	const pNitro = compra('Ana@Compra.com', '3 Meses de NitroX');
	const pAguarda = compra('ana@compra.com', 'Conta Streaming', { fulfillment_status: 'awaiting_stock' }, { deliveries: [] });
	const pDois = compra('ana@compra.com', 'Item Um', { fulfillment_status: 'partially_fulfilled', amount_total: 3000 });
	pDois.line_items.push({ id: 'li_b', name: 'Item Dois', unit_amount: 1201, quantity: 1, deliveries: [] } as any);
	const pReemb = compra('ana@compra.com', 'Robux', { payment_status: 'refunded' });
	compra('ana@compra.com', 'Nunca pago', { payment_status: 'expired' });
	for (let k = 0; k < 20; k++) compra('ana@compra.com', `Produto ${k}`);
	compra('outra+ana@compra.com', 'DE OUTRA PESSOA');
	compra('zeca@x.com', 'nome com ana@compra.com');
	const daAna = await loja.buscarComprasPorEmail('ANA@compra.com');
	igual([daAna.length, daAna[0].id, daAna.some((c: any) => /OUTRA|nome com|Nunca/.test(c.itens[0].nome))], [24, pNitro.id, false], 'só o e-mail exato, das mais novas');
	ok(!JSON.stringify(daAna).includes('secreta') && !JSON.stringify(daAna).toLowerCase().includes('ana@'), 'sem o conteúdo entregue nem o e-mail');
	for (let k = 0; k < 250; k++) compra('muitas@x.com', `M${k}`);
	igual([(await loja.buscarComprasPorEmail('muitas@x.com')).length, idf.naLista(await loja.buscarComprasPorEmail('muitas@x.com')).length], [250, 100], 'várias páginas da loja, até 100 na lista');
	igual([await loja.buscarCompraDetalhada('ord_naoexiste'), await loja.buscarCompraDetalhada('../store')], [null, null], 'pedido que não existe');

	console.log('Painel');
	const G = criarServidor('750000000000000001', 'Rei dos Nitros', DONO);
	const cSup = cargo(G, '750000000000000010', 'Suporte', 3), cGer = cargo(G, '750000000000000011', 'Gerente', 3), cConf = cargo(G, '750000000000000012', 'Config', 3);
	const dono = membro(G, DONO, []);
	const sup = membro(G, '750000000000000020', [cSup]), ger = membro(G, '750000000000000021', [cGer]), conf = membro(G, '750000000000000022', [cConf]);
	const ana = membro(G, '750000000000000030', []), beto = membro(G, '750000000000000031', []);
	perm.salvarCargosDoTipo(G.id, 'suporte', [cSup.id]);
	perm.salvarCargosDaFuncao(G.id, 'identificacao', [cConf.id]);
	registroCentral.carregarRegistro();
	const modulo = registroCentral.moduloDeclarado('identificacao');
	igual(modulo.problemas(G), [], 'desligado: nada no Diagnóstico');
	const logs = canal(G, '750000000000000046', 'registros', 0);
	logs.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n);
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	let x = await cl(G, 'botao', 'cfg:inicio', dono);
	checarPainel('Configurações', x.ultimo);
	ok(/Sistema de Compras/.test(x.texto) && x.texto.includes('idc:inicio'), 'está nas Configurações');
	x = await cl(G, 'botao', 'idc:inicio', dono);
	checarPainel('Sistema de Compras', x.ultimo, { emojiDoUsuario: true });
	ok(!/Identificação automática/.test((await cl(G, 'botao', 'idc:inicio', ana)).texto) && !/Identificação automática/.test((await cl(G, 'botao', 'idc:inicio', sup)).texto) && /Identificação automática/.test((await cl(G, 'botao', 'idc:inicio', conf)).texto), 'só quem configura abre');
	x = await cl(G, 'botao', 'idc:ligar', dono);
	ok(/ainda não dá para ligar/i.test(x.texto) && !idf.lerConfig(G.id).ativo, 'sem o serviço de e-mail não liga');
	x = await cl(G, 'botao', 'idc:testar', dono);
	ok(/site respondeu/.test(x.texto), 'testa o site', x.texto);
	est.status = 403;
	x = await cl(G, 'botao', 'idc:testar', dono);
	ok(/orders:read/.test(x.texto), 'diz qual permissão falta');
	est.status = 0;
	x = await cl(G, 'botao', 'idc:email', dono);
	checarPainel('E-mail de verificação', x.ultimo);
	x = await cl(G, 'lista', 'idc:servico', conf, { values: ['brevo'] });
	ok(!x.modal && /Só o dono/.test(x.texto), 'só o dono do bot conecta');
	const conectar = (quem: any, s: string, chave: string, remetente = 'suporte@loja.com') => cl(G, 'modal', `idc:m:envio:${s}`, quem, { campos: { chave, remetente, nome: 'Rei dos Nitros' } });
	ok(/Só o dono/.test((await conectar(conf, 'brevo', CHAVE_BREVO)).texto) && !envio.envioDeEmail(), 'nem mandando o formulário');
	checarModal('conectar', (await cl(G, 'lista', 'idc:servico', dono, { values: ['brevo'] })).modal);
	ok(/copie ela inteira/.test((await conectar(dono, 'brevo', 'curta')).texto) && /remetente não parece/.test((await conectar(dono, 'brevo', CHAVE_BREVO, 'x')).texto), 'chave e remetente tortos');
	est.senderAtivo = false;
	ok(/não está ativo/.test((await conectar(dono, 'brevo', CHAVE_BREVO)).texto) && !envio.envioDeEmail(), 'remetente parado na Brevo');
	est.senderAtivo = true; est.emailStatus = 401; est.emailMsg = 'Key of dono@casa.com not found';
	x = await conectar(dono, 'brevo', CHAVE_BREVO);
	ok(/recusou a chave/.test(x.texto) && !x.texto.includes('dono@casa.com') && !envio.envioDeEmail(), 'chave recusada, sem repetir o endereço', x.texto);
	est.emailStatus = 0;
	x = await conectar(dono, 'brevo', CHAVE_BREVO);
	ok(/Brevo conectada/.test(x.texto) && !x.texto.includes(CHAVE_BREVO), 'conecta', x.texto);
	const mc = (await cl(G, 'lista', 'idc:servico', dono, { values: ['brevo'] })).modal;
	ok(!JSON.stringify(mc.toJSON()).includes(CHAVE_BREVO), 'a chave não volta no formulário');
	ok(!tudoGravado().includes(CHAVE_BREVO), 'a chave fica cifrada no disco');
	checarModal('teste', (await cl(G, 'botao', 'idc:testaremail', dono)).modal);
	x = await cl(G, 'modal', 'idc:m:teste', dono, { campos: { email: 'dono@casa.com' } });
	ok(/aceitou o e-mail/.test(x.texto) && caixa.at(-1)!.para === 'dono@casa.com' && /\[Teste\]/.test(caixa.at(-1)!.assunto), 'e-mail de teste');
	est.emailStatus = 429;
	ok(/limite de envios/.test((await cl(G, 'modal', 'idc:m:teste', dono, { campos: { email: 'dono@casa.com' } })).texto), 'limite do serviço');
	est.emailStatus = 0;
	for (const m of ['textos', 'status', 'canal']) checarModal(m, (await cl(G, 'botao', `idc:${m}`, dono)).modal);
	ok(/precisa ter/.test((await cl(G, 'modal', 'idc:m:canal', dono, { campos: { nome: 'fixo', pagina: '10' } })).texto) && /5 a 25/.test((await cl(G, 'modal', 'idc:m:canal', dono, { campos: { nome: '{produto}', pagina: '40' } })).texto), 'nome e página tortos');
	await cl(G, 'modal', 'idc:m:canal', dono, { campos: { nome: '', pagina: '10' } });
	igual([idf.lerConfig(G.id).nomeDoCanal, idf.lerConfig(G.id).porPagina], [idf.NOME_PADRAO, 10], 'vazio volta ao padrão');
	await cl(G, 'modal', 'idc:m:status', dono, { campos: { entregue: 'Já chegou', aguardando: '', pendencia: '', cancelado: '' } });
	igual(idf.lerConfig(G.id).status, { ...idf.STATUS_PADRAO, entregue: 'Já chegou' }, 'status da equipe');
	await cl(G, 'modal', 'idc:m:textos', dono, { campos: { pergunta: '', encontradasTitulo: 'Suas compras', encontradasTexto: '', selecionadoTitulo: '', selecionadoTexto: '' } });
	igual(idf.lerConfig(G.id).textos, { ...idf.TEXTOS_PADRAO, encontradasTitulo: 'Suas compras' }, 'mensagens da equipe');
	x = await cl(G, 'botao', 'idc:cargos', dono);
	checarPainel('cargos', x.ultimo);
	x = await cl(G, 'botao', 'idc:ligar', dono);
	ok(idf.lerConfig(G.id).ativo && /Agora escolha onde usar/.test(x.texto), 'liga e diz o próximo passo', x.texto);

	console.log('Tickets');
	const T = canal(G, '750000000000000060', 'abrir-ticket', 0);
	const q = { id: 'q1', titulo: 'O que houve', dica: '', longo: false, obrigatorio: true };
	dadosTk.mudarTickets(G.id, (d: any) => {
		d.paineis.push({ ...dadosTk.painelPadrao('pn1'), canalId: T.id, estilo: 'botoes', opcoes: [
			{ ...dadosTk.opcaoPadrao('Produto com erro'), id: 'opcompra', perguntas: [q], gamepass: true },
			{ ...dadosTk.opcaoPadrao('Outro'), id: 'opoutro' },
			{ ...dadosTk.opcaoPadrao('Cinco'), id: 'opcinco', compras: true, perguntas: [1, 2, 3, 4, 5].map((k) => ({ ...q, id: `q${k}`, titulo: `P${k}` })) },
		] });
		d.config.limitePorPessoa = 20;
		d.config.espera = 0;
	});
	x = await cl(G, 'botao', `${require(`${SRC}/tickets/ids`).ID_TKC.opcao}:compras:pn1:opcompra`, dono);
	checarPainel('opção do ticket', x.ultimo);
	igual([dadosTk.verTickets(G.id).paineis.at(-1).opcoes[0].compras, dadosTk.verTickets(G.id).paineis.at(-1).opcoes[0].gamepass], [true, false], 'liga na opção e desliga a de Gamepass');
	const abertos = () => Object.values(dadosTk.verTickets(G.id).abertos) as any[];
	const abrir = async (quem: any, email: string, op = 'opcompra', manter = false) => {
		// Os casos antigos são de quem abre o primeiro ticket
		if (!manter) idf.cadastrarEmail(G.id, quem.id, null);
		andar(1000);
		const n = abertos().length;
		const r = await cl(G, 'modal', `tkt:form:pn1:${op}`, quem, { campos: { compra_email: email, q1: 'não funciona', q2: 'a', q3: 'a', q4: 'a', q5: 'a' } });
		await esperar(40);
		const t = abertos().length > n ? abertos().at(-1) : null;
		return { r, t, c: t && G.channels.cache.get(t.canalId) };
	};
	const cartao = (c: any) => c.mensagens.filter((m: any) => /"idt:/.test(comoJson(m)));
	const txt = (c: any) => comoJson(cartao(c).at(-1));
	const et = (t: any) => idf.verAndamento(G.id, t.canalId)?.etapa;
	const no = async (t: any, tipo: any, id: string, quem: any, op: any = {}) => { const r = await cl(G, tipo, id, quem, { channelId: t.canalId, ...op }); await esperar(20); return r; };
	x = await cl(G, 'botao', 'tkt:abrir:pn1:opcompra', ana);
	checarModal('abertura', x.modal);
	ok(JSON.stringify(x.modal.toJSON()).includes('E-mail'.toLowerCase()) && JSON.stringify(x.modal.toJSON()).includes('compra_email') && x.modal.toJSON().components[0].component.required === false, 'o formulário pergunta o e-mail (opcional)');
	checarModal('cinco', (await cl(G, 'botao', 'tkt:abrir:pn1:opcinco', ana)).modal);
	x = await cl(G, 'botao', 'tkt:abrir:pn1:opoutro', beto);
	await esperar(20);
	ok(!x.modal && !cartao(G.channels.cache.get(abertos().at(-1).canalId)).length, 'as outras opções não mudam');
	let a: any = await abrir(ana, 'errado');
	ok(!a.t && /não parece certo/.test(a.r.texto), 'e-mail torto: não gasta o ticket');

	console.log('Do e-mail ao pedido');
	caixa.length = 0;
	a = await abrir(ana, 'ana@compra.com');
	ok(a.t && et(a.t) === 'codigo' && caixa.length === 1 && caixa[0].para === 'ana@compra.com', 'abre e manda o código', [a.r.texto, caixa]);
	ok(/an•••@c•••\.com|a•••@c•••\.com/.test(txt(a.c)) && !/NitroX/.test(txt(a.c)), 'o cartão só mostra o e-mail escondido', txt(a.c));
	checarPainel('código', cartao(a.c).at(-1).p);
	checarModal('código', (await no(a.t, 'botao', 'idt:codigo', ana)).modal);
	checarModal('e-mail', (await no(a.t, 'botao', 'idt:email', ana)).modal);
	const cod = codigoDe();
	const errado = cod === '000001' ? '000002' : '000001';
	ok(/Só quem abriu/.test((await no(a.t, 'modal', 'idt:m:codigo', beto, { campos: { codigo: cod } })).texto) && /Só quem abriu/.test((await no(a.t, 'modal', 'idt:m:codigo', sup, { campos: { codigo: cod } })).texto) && et(a.t) === 'codigo', 'ninguém confirma pelo cliente');
	x = await no(a.t, 'modal', 'idt:m:codigo', ana, { campos: { codigo: errado } });
	ok(/não confere/.test(x.texto) && /Restam 4/.test(x.texto) && et(a.t) === 'codigo', 'código errado');
	x = await no(a.t, 'botao', 'idt:reenviar', ana);
	ok(/espere/i.test(x.texto) && caixa.length === 1, 'um código por minuto');
	andar(61_000);
	x = await no(a.t, 'botao', 'idt:reenviar', ana);
	ok(caixa.length === 2 && /anterior não vale/.test(x.texto), 'outro código');
	if (cod !== codigoDe()) ok(/não confere/.test((await no(a.t, 'modal', 'idt:m:codigo', ana, { campos: { codigo: cod } })).texto), 'o código antigo não vale');
	const antigos = cartao(a.c).length;
	await no(a.t, 'modal', 'idt:m:codigo', ana, { campos: { codigo: ` ${codigoDe().slice(0, 3)} ${codigoDe().slice(3)} ` } });
	ok(et(a.t) === 'escolher' && cartao(a.c).length === antigos, 'confirmado: a lista no lugar do cartão');
	checarPainel('lista', cartao(a.c).at(-1).p, { emojiDoUsuario: true });
	let menu: any = JSON.parse(txt(a.c).match(/\{[^{}]*"custom_id":"idt:escolher".*?\]/)?.[0]?.concat('}') ?? 'null');
	ok(/Suas compras/.test(txt(a.c)) && /\*\*25\*\*/.test(txt(a.c)) && menu.options.length === 10 && menu.options[0].label === '3 Meses de NitroX' && /R\$ 17,99 · \d\d\/\d\d\/\d{4} · ord_teste0001/.test(menu.options[0].description), '25 itens, 10 por página, das mais novas', txt(a.c));
	ok(!/OUTRA PESSOA|nome com|Nunca pago/.test(JSON.stringify(idf.verAndamento(G.id, a.t.canalId))), 'nada de outra pessoa');
	await no(a.t, 'botao', 'idt:pag:2', ana);
	ok(/3 de 3/.test(txt(a.c)) && !/3 Meses de NitroX/.test(txt(a.c)), 'última página');
	await no(a.t, 'botao', 'idt:pag:99', ana);
	ok(/3 de 3/.test(txt(a.c)), 'página que não existe');
	ok(/Só quem abriu/.test((await no(a.t, 'lista', 'idt:escolher', beto, { values: ['0'] })).texto), 'outra pessoa não escolhe');
	ok(/não está mais na lista/.test((await no(a.t, 'lista', 'idt:escolher', ana, { values: ['999'] })).texto), 'compra fora da lista');
	est.fora = true;
	ok(/não consegui abrir/i.test((await no(a.t, 'lista', 'idt:escolher', ana, { values: ['0'] })).texto) && et(a.t) === 'escolher', 'site fora ao escolher: dá para tentar de novo');
	est.fora = false;
	const nomeAntes = a.c.name;
	x = await no(a.t, 'lista', 'idt:escolher', ana, { values: ['0'] });
	ok(!x.texto.includes('secreta'), 'nada do que foi entregue abre para o cliente');
	ok(/Ticket para tratar sobre o produto \*\*3 Meses de NitroX\*\*/.test(x.texto) && x.followUps.every((p: any) => p.flags & MessageFlags.Ephemeral), 'a confirmação só para o cliente');
	checarPainel('pedido', cartao(a.c).at(-1).p);
	let c1 = txt(a.c);
	ok(['PEDIDO SELECIONADO', 'Detalhes', 'Entrega', 'Estatísticas', 'R$ 17,99', 'Pago', 'Já chegou', 'Data da entrega', pNitro.id, ana.id, 'Explique abaixo'].every((s) => c1.includes(s)), 'o cartão do pedido completo', c1);
	ok(!c1.includes('secreta') && !c1.toLowerCase().includes('ana@compra'), 'sem o conteúdo entregue nem o e-mail');
	igual(a.c.name, '🔥・3-meses-de-nitrox', 'o canal muda de nome');
	ok(cartao(a.c).at(-1).p.allowedMentions.users[0] === ana.id, 'marca o cliente');
	ok(dadosTk.verTickets(G.id).abertos[a.t.canalId].respostas.some((r: any) => r.pergunta === 'Compra' && r.resposta.includes(pNitro.id)), 'a compra fica nas respostas do ticket');

	console.log('Produto entregue');
	const verE = (t: any, quem: any) => no(t, 'botao', 'idt:entregue', quem);
	const soPrivado = (r: any) => [...r.followUps, ...r.respostas].every((p: any) => p.flags & MessageFlags.Ephemeral);
	ok(c1.includes('idt:entregue'), 'o cartão tem o botão');
	const cAdm = cargo(G, '750000000000000013', 'Admin do bot', 3);
	const adm = membro(G, '750000000000000023', [cAdm]);
	perm.salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	for (const quem of [dono, adm]) { x = await verE(a.t, quem); ok(x.texto.includes(SEGREDO_ENTREGUE) && soPrivado(x), 'o administrador vê, só para si'); }
	checarPainel('produto entregue', x.followUps.at(-1));
	for (const quem of [ana, beto, sup, ger, conf]) { x = await verE(a.t, quem); ok(!x.texto.includes('secreta') && /Só administradores/.test(x.texto) && soPrivado(x), 'cliente, suporte e quem configura não veem'); }
	const item0 = pNitro.line_items[0] as any, entregasAntes = item0.deliveries;
	item0.deliveries = [1, 2].map((k) => ({ id: `u${k}`, content: `chave-${k}`, created_at: new Date().toISOString() }));
	x = await verE(a.t, adm);
	ok(/Unidade 1/.test(x.texto) && /chave-2/.test(x.texto), 'várias unidades');
	item0.deliveries = [{ id: 'g', content: 'x'.repeat(5000), created_at: new Date().toISOString() }];
	x = await verE(a.t, adm);
	ok(x.followUps.at(-1).files.length === 1 && /attachment:\/\/entrega.txt/.test(x.texto) && soPrivado(x), 'conteúdo grande vai num arquivo');
	item0.deliveries = [{ id: 'g', content: '  ', created_at: new Date().toISOString() }];
	ok(/sem conteúdo para mostrar/.test((await verE(a.t, adm)).texto), 'entrega vazia');
	item0.deliveries = entregasAntes;
	pNitro.payment_status = 'refunded';
	x = await verE(a.t, adm);
	ok(x.texto.includes(SEGREDO_ENTREGUE), 'reembolsada: o administrador ainda vê o que saiu');
	pNitro.payment_status = 'paid';
	est.fora = true;
	ok(/não consegui abrir/i.test((await verE(a.t, adm)).texto), 'site fora');
	est.fora = false;
	console.log('Compra errada, sem compra e atualizar');
	x = await no(a.t, 'botao', 'idt:trocar', ana);
	ok(et(a.t) === 'escolher', 'volta à lista sem pedir outro código');
	const pos = (id: string, nome: string) => String(idf.verAndamento(G.id, a.t.canalId).compras.findIndex((c: any) => c.pedido === id && c.nome === nome));
	await no(a.t, 'lista', 'idt:escolher', ana, { values: [pos(pDois.id, 'Item Dois')] });
	c1 = txt(a.c);
	ok(/Entrega com pendência/.test(c1) && /R\$ 12,01/.test(c1) && /R\$ 30,00/.test(c1) && !/Data da entrega/.test(c1) && a.c.name === '🔥・item-dois', 'item que falta numa compra entregue em parte', c1);
	await no(a.t, 'botao', 'idt:trocar', ana);
	await no(a.t, 'lista', 'idt:escolher', ana, { values: [pos(pReemb.id, 'Robux')] });
	ok(/Pedido cancelado/.test(txt(a.c)) && /Reembolsado/.test(txt(a.c)), 'reembolsado');
	await no(a.t, 'botao', 'idt:trocar', ana);
	await no(a.t, 'lista', 'idt:escolher', ana, { values: [pos(pAguarda.id, 'Conta Streaming')] });
	ok(!txt(a.c).includes('idt:entregue') && /não tem uma entrega/.test((await no(a.t, 'botao', 'idt:entregue', adm)).texto), 'sem entrega: sem o botão');
	ok(/Aguardando entrega/.test(txt(a.c)) && /Pago/.test(txt(a.c)) && !/Já chegou/.test(txt(a.c)), 'pago e não entregue');
	(pAguarda.line_items[0] as any).deliveries = [{ id: 'd', content: SEGREDO_ENTREGUE, created_at: new Date(Date.now()).toISOString() }];
	await no(a.t, 'botao', 'idt:atualizar', ana);
	ok(/Já chegou/.test(txt(a.c)), 'Atualizar vê a entrega nova');
	bancoEree.splice(bancoEree.indexOf(pAguarda), 1);
	ok(/não existe mais/.test((await no(a.t, 'botao', 'idt:atualizar', ana)).texto) && et(a.t) === 'pedido', 'pedido que sumiu');
	igual(dadosTk.verTickets(G.id).abertos[a.t.canalId].respostas.filter((r: any) => r.pergunta === 'Compra').length, 1, 'uma compra só nas respostas');
	await no(a.t, 'botao', 'idt:fora', ana);
	ok(et(a.t) === 'fora' && a.c.name === nomeAntes && !dadosTk.verTickets(G.id).abertos[a.t.canalId].respostas.some((r: any) => r.pergunta === 'Compra') && /Atendimento sem uma compra/.test(txt(a.c)), 'não é sobre um produto: o nome volta', a.c.name);
	await no(a.t, 'botao', 'idt:trocar', ana);
	ok(et(a.t) === 'escolher', 'e dá para voltar atrás');
	a.c.setName = async () => { throw new Error('Missing Permissions'); };
	await no(a.t, 'lista', 'idt:escolher', ana, { values: ['0'] });
	ok(et(a.t) === 'pedido' && /nome do canal/.test(fluxo.falhaDaIdentificacao(G.id)?.motivo), 'sem poder renomear, o atendimento segue');

	console.log('Privacidade e limites');
	caixa.length = 0;
	const b1: any = await abrir(beto, 'ninguem@nada.com');
	const semCompra = txt(b1.c).replace(/\*\*[^*]*@[^*]*\*\*/, 'E').replace(/<t:\d+:t>/g, 'T');
	andar(61_000);
	const b2: any = await abrir(beto, 'ana@compra.com');
	const comCompra = txt(b2.c).replace(/\*\*[^*]*@[^*]*\*\*/, 'E').replace(/<t:\d+:t>/g, 'T');
	const semId = (s: string) => s.replace(/"(id|url|channelId)":"[^"]*"/g, '').replace(/\d{17,20}/g, '');
	igual(semId(semCompra), semId(comCompra), 'o cartão é igual com ou sem compras');
	ok(caixa.length === 1 && caixa[0].para === 'ana@compra.com' && !/NitroX/.test(txt(b2.c)), 'digitar o e-mail de outra pessoa não mostra nada');
	for (let k = 0; k < 5; k++) x = await no(b2.t, 'modal', 'idt:m:codigo', beto, { campos: { codigo: codigoDe() === '000001' ? '000002' : '000001' } });
	ok(et(b2.t) === 'email' && /muitos códigos errados/.test(txt(b2.c)), 'cinco erros: recomeça');
	await no(b2.t, 'modal', 'idt:m:codigo', beto, { campos: { codigo: codigoDe() } });
	ok(et(b2.t) === 'email', 'e o código certo já não serve');
	for (let k = 0; k < 5; k++) await no(b1.t, 'modal', 'idt:m:codigo', beto, { campos: { codigo: '123456' } });
	ok(et(b1.t) === 'email', 'sem compras, nenhum código serve');
	for (let k = 0; k < 6; k++) { andar(61_000); x = await no(b1.t, 'modal', 'idt:m:email', beto, { campos: { email: `x${k}@nada.com` } }); }
	ok(/muitos pedidos de código/.test(x.texto), 'limite por pessoa', x.texto);
	andar(3_700_000);
	caixa.length = 0;
	await no(b1.t, 'modal', 'idt:m:email', beto, { campos: { email: 'ana@compra.com' } });
	andar(11 * 60_000);
	await no(b1.t, 'modal', 'idt:m:codigo', beto, { campos: { codigo: codigoDe() } });
	ok(et(b1.t) === 'email' && /não vale mais/.test(txt(b1.c)), 'código vencido');
	for (let k = 0; k < 4; k++) { andar(61_000); x = await no(k % 2 ? b1.t : b2.t, 'modal', 'idt:m:email', beto, { campos: { email: 'ana@compra.com' } }); }
	ok(caixa.length === 4 && /muitos pedidos/.test(x.texto), 'limite por e-mail: a caixa dos outros não enche', [caixa.length, x.texto]);
	ok(/não parece certo/.test((await no(b1.t, 'modal', 'idt:m:email', beto, { campos: { email: 'a b' } })).texto), 'e-mail torto no ticket');

	console.log('Falhas');
	andar(3_700_000);
	est.fora = true;
	const f1: any = await abrir(ana, 'ana@compra.com');
	ok(f1.t && et(f1.t) === 'email' && /Tentar de novo/.test(txt(f1.c)) && /não consegui consultar o site/i.test(txt(f1.c)) && !/fetch failed/.test(txt(f1.c)), 'site fora: o ticket abre e dá para tentar de novo');
	ok(modulo.problemas(G).length === 1, 'aparece no Diagnóstico');
	est.fora = false;
	andar(61_000);
	est.emailFora = true;
	await no(f1.t, 'modal', 'idt:m:email', ana, { campos: { email: 'ana@compra.com' } });
	await esperar(30);
	ok(et(f1.t) === 'email' && /não consegui enviar o código/i.test(txt(f1.c)), 'o e-mail não saiu: volta e explica', txt(f1.c));
	est.emailFora = false;
	const f2: any = await abrir(ana, '');
	ok(et(f2.t) === 'fora', 'sem e-mail no formulário: segue sem compra');
	await no(f2.t, 'botao', 'idt:trocar', ana);
	ok(et(f2.t) === 'email', 'e pode informar depois');
	const f3: any = await abrir(ana, '', 'opcinco');
	ok(et(f3.t) === 'email', 'com 5 perguntas, o cartão pede o e-mail');
	cartao(f3.c).at(-1).delete && await cartao(f3.c).at(-1).delete();
	await no(f3.t, 'botao', 'idt:fora', ana);
	ok(cartao(f3.c).length === 1, 'cartão apagado: manda outro');
	x = await cl(G, 'botao', 'idt:fora', ana, { channelId: T.id });
	ok(/já foi fechado/.test(x.texto), 'fora de um ticket');

	console.log('Equipe');
	ok(/Só a equipe/.test((await no(f2.t, 'botao', 'idt:consultar', ana)).texto) && /Só a equipe/.test((await no(f2.t, 'modal', 'idt:m:consultar', ana, { campos: { pedido: pNitro.id } })).texto) && /Só a equipe/.test((await no(f2.t, 'botao', `idt:ligar:${pNitro.id}:0`, ana)).texto), 'o cliente não consulta');
	checarModal('consultar', (await no(f2.t, 'botao', 'idt:consultar', sup)).modal);
	x = await no(f2.t, 'modal', 'idt:m:consultar', sup, { campos: { pedido: `#${pDois.id}` } });
	ok(/Item Um/.test(x.texto) && /Usar: Item Dois/.test(x.texto) && !x.texto.includes('secreta') && !x.texto.includes('ana@compra') && x.adiado.flags & MessageFlags.Ephemeral, 'a equipe consulta', x.texto);
	checarPainel('consulta', x.followUps.at(-1) ?? x.ultimo);
	ok(/não parece certo/.test((await no(f2.t, 'modal', 'idt:m:consultar', sup, { campos: { pedido: 'abc' } })).texto) && /não existe/.test((await no(f2.t, 'modal', 'idt:m:consultar', sup, { campos: { pedido: 'ord_nao' } })).texto), 'ID torto e pedido inexistente');
	await no(f2.t, 'botao', `idt:ligar:${pDois.id}:1`, sup);
	ok(et(f2.t) === 'pedido' && /Item Dois/.test(txt(f2.c)) && txt(f2.c).includes(ana.id), 'e liga o pedido ao ticket');
	await cl(G, 'cargos', 'idc:cargosdef', dono, { values: [cGer.id] });
	ok(/Só a equipe/.test((await no(f2.t, 'botao', 'idt:consultar', sup)).texto) && (await no(f2.t, 'botao', 'idt:consultar', ger)).modal, 'com cargos escolhidos, só eles');

	console.log('Discord ligado na loja');
	andar(3_700_000);
	pNitro.customer = { email: 'ana@compra.com', discord_id: ana.id } as any;
	caixa.length = 0;
	let d1: any = await abrir(ana, 'ana@compra.com');
	ok(et(d1.t) === 'codigo' && caixa.length === 1, 'desligado: sempre o código');
	await cl(G, 'botao', 'idc:discord', dono);
	d1 = await abrir(ana, 'ana@compra.com');
	ok(et(d1.t) === 'escolher' && caixa.length === 1, 'ligado: a dona da conta entra direto');
	andar(61_000);
	d1 = await abrir(beto, 'ana@compra.com');
	ok(et(d1.t) === 'codigo', 'outra pessoa ainda precisa do código');

	console.log('Serviço de pedidos');
	const antesPed = apiPed.api.pedido;
	dadosPed.salvarConexao({ url: 'https://pedidos.teste', segredo: 'segredo-de-mentira-com-mais-de-32-letras' }, G.id);
	const nele = async (lista: any[]) => { apiPed.api.pedido = async () => lista; return ped.carregarCompra(G.id, pRob.id, pRob.line_items[0].id); };
	const pRob = compra('ana@compra.com', '1000 Robux', { fulfillment_status: 'awaiting_stock' }, { deliveries: [] });
	const doServ = (status: string, idLoja = pRob.id) => ({ numero: 'ROBLOX-1', idLoja, status, statusTexto: status, produto: { nome: '1000 Robux', quantidade: 1 } });
	igual([(await nele([doServ('entregue')])).status, (await nele([doServ('em_entrega')])).status, (await nele([doServ('cancelado')])).status, (await nele([doServ('entregue'), doServ('em_entrega')])).status, (await nele([doServ('entregue', 'ord_outro')])).status], ['entregue', 'aguardando', 'cancelado', 'pendencia', 'aguardando'], 'o status da equipe vale para Robux');
	// A Loja de Robux: uma compra com um pedido por conta
	const daConta = (k: number, status: string) => ({ ...doServ(status), numero: `ROBLOX-0012-${k}`, produto: { nome: `1000 Robux (conta ${k} de 2)`, quantidade: 1 } });
	const [nenhuma, uma, todas] = [await nele([daConta(1, 'aguardando_entrega'), daConta(2, 'aguardando_entrega')]), await nele([daConta(1, 'entregue'), daConta(2, 'em_entrega')]), await nele([daConta(1, 'entregue'), daConta(2, 'entregue')])];
	igual([nenhuma, uma, todas].map((s) => s.status), ['aguardando', 'pendencia', 'entregue'], 'duas contas: só está entregue quando as duas estão');
	igual([nenhuma, uma, todas].map((s) => s.detalhe), ['0 de 2 pedidos entregues. Pedido #ROBLOX-0012-1: aguardando\\_entrega.', '1 de 2 pedidos entregues. Pedido #ROBLOX-0012-2: em\\_entrega.', '2 de 2 pedidos entregues. Pedido #ROBLOX-0012-1: entregue.'], 'e diz quantas já foram e qual falta');
	igual((await nele([doServ('em_entrega')])).detalhe, 'Pedido #ROBLOX-1: em\\_entrega.', 'uma conta só: sem a conta de quantos');
	// Numa compra com outros produtos, o pedido é achado pelo nome, sem o "(conta 1 de 2)"
	const mista = compra('ana@compra.com', '1000 Robux', { fulfillment_status: 'awaiting_stock' }, { deliveries: [] });
	mista.line_items.push({ ...mista.line_items[0], id: 'li_outro', name: 'Conta Max' });
	apiPed.api.pedido = async () => [{ ...daConta(1, 'entregue'), idLoja: mista.id }, { ...daConta(2, 'em_entrega'), idLoja: mista.id }];
	igual((await ped.carregarCompra(G.id, mista.id, mista.line_items[0].id)).status, 'pendencia', 'com outros produtos na compra: os pedidos das contas são os do item de Robux');
	ok(!/pedidos entregues/.test((await ped.carregarCompra(G.id, mista.id, 'li_outro')).detalhe ?? ''), 'e não os do outro item');
	apiPed.api.pedido = async () => { throw new Error('fora'); };
	igual((await ped.carregarCompra(G.id, pRob.id)).status, 'aguardando', 'serviço fora: vale a loja');
	apiPed.api.pedido = antesPed;

	console.log('E-mail cadastrado');
	{
		andar(3_700_000);
		const valia = idf.lerConfig(G.id).discordVale;
		idf.mudarConfig(G.id, (c: any) => void (c.discordVale = false));
		const perguntas = dadosTk.verTickets(G.id).paineis.at(-1).opcoes[0].perguntas;
		let e: any = await abrir(ana, 'ana@compra.com');
		const nCaixa = caixa.length;
		ok(idf.emailCadastrado(G.id, ana.id) === null, 'sem o código, nada fica cadastrado');
		x = await no(e.t, 'modal', 'idt:m:codigo', ana, { campos: { codigo: codigoDe() } });
		ok(idf.emailCadastrado(G.id, ana.id) === 'ana@compra.com' && /cadastrado/.test(x.texto) && soPrivado(x) && !x.texto.includes('ana@compra'), 'o código certo cadastra', x.texto);
		ok(!tudoGravado().toLowerCase().includes('ana@compra'), 'no disco, só cifrado');
		ok(idf.emailCadastrado(G.id, beto.id) === null && idf.emailCadastrado('799999999999999999', ana.id) === null, 'cada pessoa, em cada servidor');
		ok(/Mudar o e-mail cadastrado/.test(txt(e.c)) && /•••@/.test(txt(e.c)), 'a lista tem o botão de mudar', txt(e.c));
		// O próximo ticket: sem perguntar
		const abre = await cl(G, 'botao', 'tkt:abrir:pn1:opcompra', ana);
		await esperar(40);
		ok(abre.modal ? !JSON.stringify(abre.modal.toJSON()).includes('compra_email') : true, 'o formulário não pergunta o e-mail');
		ok(/compra_email/.test(JSON.stringify((await cl(G, 'botao', 'tkt:abrir:pn1:opcompra', beto)).modal.toJSON())), 'para os outros, continua perguntando');
		e = abre.modal ? await abrir(ana, 'intruso@outro.com', 'opcompra', true) : { t: abertos().at(-1), c: G.channels.cache.get(abertos().at(-1).canalId) };
		ok(e.t && et(e.t) === 'escolher' && caixa.length === nCaixa && /NitroX/.test(txt(e.c)), 'já abre com as compras, sem código', txt(e.c));
		checarPainel('lista com cadastro', cartao(e.c).at(-1).p, { emojiDoUsuario: true });
		await no(e.t, 'lista', 'idt:escolher', ana, { values: ['0'] });
		ok(et(e.t) === 'pedido' && /Mudar o e-mail cadastrado/.test(txt(e.c)), 'o pedido também tem o botão');
		checarPainel('pedido com cadastro', cartao(e.c).at(-1).p);
		// Só o dono do ticket
		for (const quem of [beto, sup, dono]) for (const id of ['idt:email', 'idt:cadastrado']) { x = await no(e.t, 'botao', id, quem); ok(!x.modal && /Só quem abriu/.test(x.texto), 'os outros não mexem no e-mail'); }
		// Mudar: o antigo vale até o código do novo
		x = await no(e.t, 'botao', 'idt:email', ana);
		checarModal('mudar', x.modal);
		ok(/Mudar o e-mail cadastrado/.test(JSON.stringify(x.modal.toJSON())) && !JSON.stringify(x.modal.toJSON()).includes('ana@compra') && x.modal.toJSON().components[0].component.required === false, 'o formulário de mudar não mostra o atual');
		await no(e.t, 'modal', 'idt:m:email', ana, { campos: { email: 'beto@compra.com' } });
		ok(et(e.t) === 'codigo' && idf.emailCadastrado(G.id, ana.id) === 'ana@compra.com' && !/NitroX/.test(txt(e.c)), 'digitar o e-mail de outro não troca nem mostra nada', txt(e.c));
		checarPainel('código com cadastro', cartao(e.c).at(-1).p);
		await no(e.t, 'botao', 'idt:cadastrado', ana);
		ok(et(e.t) === 'escolher' && /NitroX/.test(txt(e.c)), 'desistiu de mudar: volta às compras');
		ok(/não vale mais/.test(txt(e.c) + (await no(e.t, 'modal', 'idt:m:codigo', ana, { campos: { codigo: codigoDe() } })).texto + txt(e.c)) && idf.emailCadastrado(G.id, ana.id) === 'ana@compra.com', 'o código da troca abandonada não serve');
		// O mesmo e-mail: sem código
		const nc = caixa.length;
		await no(e.t, 'modal', 'idt:m:email', ana, { campos: { email: ' ANA@compra.com ' } });
		ok(et(e.t) === 'escolher' && caixa.length === nc, 'o mesmo e-mail não pede código');
		// Site fora
		est.fora = true;
		await no(e.t, 'botao', 'idt:cadastrado', ana);
		ok(et(e.t) === 'email' && /Ver as minhas compras/.test(txt(e.c)) && /não consegui consultar/i.test(txt(e.c)), 'site fora: explica e deixa tentar');
		checarPainel('e-mail com cadastro', cartao(e.c).at(-1).p);
		est.fora = false;
		await no(e.t, 'botao', 'idt:cadastrado', ana);
		igual(et(e.t), 'escolher', 'tentou de novo e deu');
		// Sem perguntas na opção: abre direto
		dadosTk.mudarTickets(G.id, (d: any) => void (d.paineis.at(-1).opcoes[0].perguntas = []));
		andar(1000);
		const antesN = abertos().length;
		x = await cl(G, 'botao', 'tkt:abrir:pn1:opcompra', ana);
		await esperar(40);
		const ult = abertos().at(-1);
		ok(!x.modal && abertos().length === antesN + 1 && et(ult) === 'escolher', 'sem perguntas: abre direto com as compras');
		// A equipe não puxa as compras pelo cadastro
		await no(ult, 'botao', 'idt:fora', ana);
		idf.mudarAndamento(G.id, ult.canalId, (y: any) => void (y.compras = []));
		await no(ult, 'botao', 'idt:trocar', dono);
		igual(et(ult), 'email', 'a equipe não abre as compras do cliente');
		await no(ult, 'botao', 'idt:trocar', ana);
		igual(et(ult), 'escolher', 'o cliente abre');
		// Apagar
		x = await no(ult, 'modal', 'idt:m:email', ana, { campos: { email: '' } });
		ok(idf.emailCadastrado(G.id, ana.id) === null && et(ult) === 'email' && /Apaguei/.test(x.texto) && !/NitroX/.test(txt(G.channels.cache.get(ult.canalId))), 'vazio apaga o cadastro');
		ok(/não parece certo/.test((await no(ult, 'modal', 'idt:m:email', ana, { campos: { email: '' } })).texto), 'sem cadastro, vazio não vale');
		// Chave do cofre trocada: pergunta de novo
		armazem.mudarModulo(G.id, 'identificacao_emails', () => ({}), (d: any) => void (d[ana.id] = { email: 'v1.a.b.c', em: 1 }));
		ok(idf.emailCadastrado(G.id, ana.id) === null, 'cadastro que não abre: pergunta de novo');
		idf.cadastrarEmail(G.id, ana.id, null);
		dadosTk.mudarTickets(G.id, (d: any) => void (d.paineis.at(-1).opcoes[0].perguntas = perguntas));
		idf.mudarConfig(G.id, (c: any) => void (c.discordVale = valia));
		// O Discord ligado na loja também cadastra
		if (valia) { await abrir(ana, 'ana@compra.com'); igual(idf.emailCadastrado(G.id, ana.id), 'ana@compra.com', 'confirmado pelo Discord: cadastra'); idf.cadastrarEmail(G.id, ana.id, null); }
	}
	console.log('Resend, desligar e o que fica guardado');
	ok(/Resend conectada/.test((await conectar(dono, 'resend', CHAVE_RESEND)).texto), 'troca para a Resend');
	await cl(G, 'modal', 'idc:m:teste', dono, { campos: { email: 'dono@casa.com' } });
	igual(caixa.at(-1)!.via, 'resend', 'e envia por ela');
	dadosTk.mudarTickets(G.id, (d: any) => void delete d.abertos[b1.t.canalId]);
	await no(f2.t, 'botao', 'idt:fora', ana);
	ok(!idf.verAndamento(G.id, b1.t.canalId), 'ticket fechado: some o que havia dele');
	await cl(G, 'botao', 'idc:ligar', dono);
	x = await cl(G, 'botao', 'tkt:abrir:pn1:opcompra', ana);
	ok(!JSON.stringify(x.modal.toJSON()).includes('compra_email'), 'desligado: o formulário de sempre');
	const s1: any = await abrir(ana, '');
	ok(s1.t && !cartao(s1.c).length, 'e o ticket de sempre');
	checarPainel('desconectar', (await cl(G, 'botao', 'idc:desconectar', dono)).ultimo);
	await cl(G, 'botao', 'idc:desconectarsim', dono);
	ok(!envio.envioDeEmail(), 'desconecta');
	await _filasVazias();
	const nosLogs = logs.mensagens.map(comoJson).join('\n');
	const faltam = ['código enviado', 'e-mail confirmado', 'Compra escolhida', 'Pedido consultado', 'Produto entregue visto', 'Falha nas compras', 'Serviço de envio'].filter((s) => !nosLogs.includes(s));
	igual(faltam, [], 'os registros');
	const guardado = tudoGravado(), tela = [...G.channels.cache.values()].flatMap((c: any) => c.mensagens.map(comoJson)).join('\n');
	ok(tela.includes('PEDIDO SELECIONADO') && guardado.includes(pNitro.id), 'a varredura enxerga as telas e o disco');
	for (const s of ['ana@compra.com', 'ninguem@nada.com', SEGREDO_ENTREGUE, CHAVE_BREVO, CHAVE_RESEND]) ok(![guardado, tela, errosNoConsole.join('\n')].some((g) => g.toLowerCase().includes(s.toLowerCase())), `não aparece em lugar nenhum: ${s.slice(0, 12)}`);
	ok(!caixa.some((m) => { const c = /: (\d{6})\n/.exec(m.texto)?.[1]; return c && c !== '000000' && nosLogs.includes(c); }), 'nenhum código nos registros');
	ok(!errosNoConsole.filter((y) => !/SQLite is an experimental/.test(y)).length, 'nenhum erro no console', errosNoConsole.slice(0, 3));
	console.log(`\n${falhas ? `${falhas} falhas em ` : ''}${checagens} conferências${falhas ? '' : ' certas'}`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('❌ parou:', e);
	process.exit(1);
});
