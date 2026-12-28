/* Pedidos do site contra uma loja de mentira que confere a assinatura. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DiscordAPIError, MessageFlags, PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, botoesDe, campos, canal, cargo, checagens, checarModal, checarPainel, clicar, client, comoJson, conferir, criarServidor, errosNoConsole, esperar, falhas, idsDe, igual, membro, mensagem, ok, registro, textos } from './apoio/discord';

const R = SRC;
const permissoes = require(`${SRC}/permissoes`);
const { pathToFileURL } = require('node:url');
const dados = require(`${SRC}/pedidos/dados`);
const evento = require(`${SRC}/pedidos/evento`);
const leitura = require(`${SRC}/pedidos/leitura`);
const canalPed = require(`${SRC}/pedidos/canal`);
const apiPed = require(`${SRC}/pedidos/api`);
const painelPed = require(`${SRC}/pedidos/painel`);
const ticketPed = require(`${SRC}/pedidos/ticket`);
const dadosTk = require(`${SRC}/tickets/dados`);
const armazem = require(`${SRC}/armazenamento`);
const perm = require(`${SRC}/permissoes`);
const registroCentral = require(`${SRC}/registro/registro`);
const conferirReg = require(`${SRC}/registro/conferir`);
const B = require(`${SRC}/premios/banco`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const LOJA = 'https://pedidos-loja.teste.workers.dev';
const SEGREDO = 'segredo-da-loja-com-mais-de-32-caracteres';
const PIX = '529.982.247-25';
const exemplos: any[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'apoio/eventos-da-loja.json'), 'utf8'));
let mod: any;
const est = { fora: false, status: 0, corpo: null as any, html: false, perderConfirmar: 0, naLinha: null as any };
const chamadas: { metodo: string; caminho: string; corpo: any; id: string }[] = [];
let fila: any[] = [];
const pedidos = new Map<string, any>();
const emails = new Map<string, string>();
const feitos = new Map<string, any>();
let nEvento = 0;
const copia = (x: any) => JSON.parse(JSON.stringify(x));
const emitir = (tipo: string, p: any, mais: any = {}) => fila.push({ ...copia(p), id: `rdn_teste-${String(++nEvento).padStart(6, '0')}`, versao: 1, tipo, criado_em: new Date(Date.now()).toISOString(), teste: false, ...mais });
const semChave = (p: any) => (p.pix ? { ...p, pix: { mascarada: p.pix.mascarada, tipo: p.pix.tipo } } : p);
function rota(metodo: string, u: URL, corpo: any): [number, any] {
	const nome = u.pathname.replace('/v1/bot/', '');
	const q = Object.fromEntries(u.searchParams);
	const um = (n: string) => pedidos.get(n) ?? [...pedidos.values()].find((p) => p.pedido.id_loja === n);
	const erro = (st: number, codigo: string, mensagem: string): [number, any] => [st, { erro: codigo, mensagem }];
	const mudar = (p: any, status: string, texto: string, tipo: string) => {
		p.pedido.status = status;
		p.pedido.status_texto = texto;
		p.pedido.sequencia++;
		emitir(tipo, p);
	};
	if (nome === 'saude') return [200, { ok: true }];
	if (nome === 'eventos') return [200, { eventos: copia(fila.slice(0, Number(q.limite))) }];
	if (nome === 'eventos/confirmar') return (fila = fila.filter((e) => !corpo.ids.includes(e.id))), [200, { ok: true }];
	if (nome === 'eventos/reenviar') return [200, { ok: true }];
	if (nome === 'teste') {
		const base = exemplos.find((e) => e.tipo === { robux: 'ROBUX_PAYMENT_APPROVED', gamepass: 'GAMEPASS_PAYMENT_APPROVED', roleta: 'ROULETTE_PAYMENT_APPROVED', raspadinha: 'SCRATCHCARD_PAYMENT_APPROVED' }[corpo.categoria as string]);
		emitir(corpo.entrega ? 'ROBUX_DELIVERY_UPDATED' : base.tipo, base, { teste: true });
		return [200, { ok: true }];
	}
	if (nome === 'pedidos') return [200, { pedidos: [...pedidos.values()].filter((p) => (!q.discord_id || p.cliente.discord_id === q.discord_id) && (!q.categoria || p.categoria === q.categoria) && (!q.abertos || !/entregue$|cancelado|reembolsado/.test(p.pedido.status))).map(semChave).map(copia) }];
	const p = um(q.numero ?? corpo?.numero);
	if (nome === 'pedido') return [200, { pedidos: p ? [copia(semChave(p))] : [] }];
	if (!p) return erro(404, 'nao_encontrado', 'Pedido não encontrado. Confira o número.');
	if (nome === 'vincular') {
		if (emails.get(p.pedido.numero) !== corpo.email) return erro(403, 'nao_confere', 'O número e o e-mail não conferem.');
		p.cliente.discord_id = corpo.discord_id;
		return [200, { pedidos: [copia(semChave(p))] }];
	}
	if (nome === 'ticket') {
		if (p.cliente.discord_id !== corpo.discord_id) return erro(403, 'precisa_vincular', 'Vincule o pedido primeiro.');
		p.atendimento.ticket_id = corpo.ticket_id;
		mudar(p, 'ticket_aberto', 'Ticket aberto', 'GAMEPASS_TICKET_OPENED');
		return [200, { pedido: copia(semChave(p)) }];
	}
	if (nome === 'status') {
		if (/entregue$/.test(corpo.status) && !corpo.comprovante) return erro(400, 'sem_comprovante', 'Informe o comprovante.');
		p.atendimento.atendente_id = corpo.atendente.id;
		p.atendimento.comprovante = corpo.comprovante ?? null;
		mudar(p, corpo.status, corpo.status.replace(/_/g, ' '), { robux: 'ROBUX_DELIVERY_UPDATED', gamepass: 'GAMEPASS_DELIVERY_UPDATED', roleta: 'ROULETTE_PRIZE_DELIVERY_UPDATED', raspadinha: 'SCRATCHCARD_PRIZE_PAYMENT_UPDATED' }[p.categoria as string]!);
		return [200, { pedido: copia(semChave(p)) }];
	}
	if (nome === 'pix') {
		if (corpo.chave) p.pix = { ...p.pix, chave: corpo.chave };
		return [200, { chave: p.pix.chave, tipo: 'cpf' }];
	}
	return erro(404, 'rota', 'Rota não encontrada.');
}
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.origin !== LOJA) throw new Error(`fetch inesperado: ${url.origin}`);
	const h = init.headers;
	const caminho = url.pathname + url.search;
	const corpo = init.body ?? '';
	chamadas.push({ metodo: init.method, caminho, corpo: corpo ? JSON.parse(corpo) : null, id: h['webhook-id'] });
	if (est.fora) throw new TypeError('fetch failed');
	if (est.html) return new Response('<html>', { status: 200 });
	if (est.status) return new Response(JSON.stringify(est.corpo ?? {}), { status: est.status });
	if (h['webhook-signature'] !== mod.assinar(SEGREDO, h['webhook-id'], h['webhook-timestamp'], `${init.method} ${caminho}\n${corpo}`)) return new Response(JSON.stringify({ erro: 'assinatura', mensagem: null }), { status: 401 });
	if (est.perderConfirmar && caminho.endsWith('/confirmar')) return est.perderConfirmar--, new Response('{}', { status: 500 });
	// O mesmo id não repete a ação
	const r = feitos.get(h['webhook-id']) ?? rota(init.method, url, corpo ? JSON.parse(corpo) : null);
	feitos.set(h['webhook-id'], r);
	if (est.naLinha) await est.naLinha();
	return new Response(JSON.stringify(r[1]), { status: r[0] });
}) as any;
let desloca = 0;
const agoraReal = Date.now;
const andar = (ms: number) => ((desloca += ms), (Date.now = () => agoraReal() + desloca));
/** O clique, com o texto das respostas simples junto. */
const cl = async (...a: any[]) => {
	const r = await (clicar as any)(...a);
	r.texto = [r.texto, ...[...r.respostas, ...r.followUps, ...r.edicoes].map((p: any) => (typeof p?.content === 'string' ? p.content : comoJson(p)))].join('\n');
	return r;
};
const tentou = async (f: () => Promise<any>) => { try { await f(); return null; } catch (e: any) { return e; } };
const doTipo = (t: string) => copia(exemplos.find((e) => e.tipo === t));
const tudoGravado = () => fs.readdirSync(process.env.DATA_DIR!, { recursive: true }).map((f: any) => path.join(process.env.DATA_DIR!, String(f))).filter((f: string) => fs.statSync(f).isFile()).map((f: string) => fs.readFileSync(f, 'latin1')).join('\n');

setInterval(() => {}, 1000);
(async () => {
	mod = await import(pathToFileURL(`${SRC}/pedidos/rdn-loja.mjs`).href);
	// As esperas do módulo da loja (800 e 1600 ms) e do teste: encurto
	const timeoutReal = globalThis.setTimeout;
	(globalThis as any).setTimeout = (f: any, ms: number, ...r: any[]) => timeoutReal(f, ms === 800 || ms === 1600 ? 2 : ms, ...r);
	igual(createHash('sha256').update(fs.readFileSync(`${SRC}/pedidos/rdn-loja.mjs`)).digest('hex'), '7886ca412cfce46970f6a9e1ed8567c3cf1cb3a70182574b367361f0473bc6d9', 'o módulo da loja como ela mandou, sem mudanças');
	painelPed.esperaDoTeste.ms = 2;
	require(`${SRC}/entregues/banco`).abrir();

	const emojis = require(`${SRC}/emojis`);
	const remotos: any[] = [];
	let idEmoji = 890000000000000000n;
	await emojis.sincronizarIcones({ get: async () => ({ items: remotos.map((x) => ({ ...x })) }), post: async (_r: string, { body }: any) => (remotos.push({ id: String(idEmoji++), name: body.name, animated: false }), remotos.at(-1)), delete: async () => {} }, BOT_ID);
	emojis.marcarTemaEscolhido();
	console.log('Contrato: assinatura, eventos e destino');
	igual(exemplos.length, 15, 'os 15 exemplos');
	for (const e of exemplos) {
		const l = evento.lerEvento(e);
		ok(l && l.id === e.id && l.pedido.numero === e.pedido.numero && l.pedido.sequencia === e.pedido.sequencia, `lê ${e.tipo}`);
		igual(evento.canalDo(l), mod.canalDo(e), `mesmo canal do módulo: ${e.tipo}`);
		ok(!e.pix?.chave || (!JSON.stringify(l.pedido).includes(e.pix.chave) && l.chavePix === e.pix.chave), `${e.tipo}: a chave Pix fica só no evento`);
		const nl = copia(e); nl.pedido.pagamento = 'nao_localizado';
		igual(evento.canalDo(evento.lerEvento(nl)), mod.canalDo(nl), `não localizado: ${e.tipo}`);
		const m = canalPed.mensagemDoEvento(l);
		checarPainel(e.tipo, m, { emojiDoUsuario: true });
		const t = (textos(m));
		const emb = mod.embedDo(e);
		ok(t.includes(emb.title.replace(/^[^A-ZÀ-Ú]+/, '').replace(/^TESTE · \S+ /, '').replace(': ', ' — ')), `${e.tipo}: mesmo título`, [t.slice(0, 80), emb.title]);
		ok(t.includes(e.pedido.numero) && (e.pedido.pagamento === 'nao_localizado' ? /Pedido não localizado/.test(t) : t.includes(e.valor.texto)) && new RegExp(`Status:\\*\\* <:\\w+:\\d+> ${canalPed.situacaoDe(l.pedido)[1]}$`, 'm').test(t), `${e.tipo}: número, valor e status`, t);
		igual(m.allowedMentions, { parse: [] }, `${e.tipo}: não marca ninguém`);
	}
	console.log('Mensagens da Roleta');
	const { FESTAS: ROLETA } = require(`${SRC}/pedidos/festas`);
	const festa = (tipo: string, vez = 0, mudar = (_: any) => {}) => { const y = doTipo(tipo); mudar(y); return textos(canalPed.mensagemDoEvento(evento.lerEvento(y), { vez, variar: true })); };
	/** O texto padrão, o do documento da Rei dos Nitros. */
	const padrao = (tipo: string, mudar = (_: any) => {}) => { const y = doTipo(tipo); mudar(y); return textos(canalPed.mensagemDoEvento(evento.lerEvento(y))); };
	for (const [tipo, m] of [['ROBUX_PAYMENT_APPROVED', 'robux'], ['GAMEPASS_PAYMENT_APPROVED', 'gamepass'], ['ROULETTE_PAYMENT_APPROVED', 'participacao'], ['ROULETTE_RESULT_GENERATED', 'resultado'], ['SCRATCHCARD_PAYMENT_APPROVED', 'raspadinhaPaga'], ['SCRATCHCARD_RESULT_GENERATED', 'raspadinhaPremiada']] as any[]) {
		const { titulos, frases } = ROLETA[m];
		const todas = Array.from({ length: titulos.length * frases.length }, (_, v) => festa(tipo, v));
		igual(new Set(todas).size, titulos.length * frases.length, `${m}: nenhuma combinação se repete antes de usar todas`);
		ok(todas.every((x, v) => !/\{\w+\}/.test(x) && x.includes(tipo.startsWith('ROBUX') ? 'Cliente de teste' : 'Maria') && (!v || (x.split('\n')[1] !== todas[v - 1].split('\n')[1]))), `${m}: título diferente a cada vez, com o nome`, todas[0]);
		ok(todas.every((x) => x.length < 1500), `${m}: tamanho`);
	}
	let fr = festa('ROULETTE_RESULT_GENERATED');
	ok(/10\.000 Robux/.test(fr) && (fr.match(/Prêmio:/g) ?? []).length === 1 && fr.includes('`Maria`'), 'o prêmio em destaque, uma vez só, e o usuário para copiar', fr);
	ok(festa('ROULETTE_PAYMENT_APPROVED').includes('`MariaRBX`') && !festa('ROULETTE_PAYMENT_APPROVED').includes('@MariaRBX'), 'o usuário do Roblox sai entre crases, sem @');
	// O canal das entregas: cada status com a sua mensagem
	{
		const st = (tipo: string, status: string, vez = 0, mudar = (_: any) => {}) => festa(tipo, vez, (y) => { Object.assign(y.pedido, { status, status_texto: `texto ${status.replace(/_/g, ' ')}`, pagamento: 'pago' }); mudar(y); });
		const E = 'ROBUX_DELIVERY_UPDATED', GP = 'GAMEPASS_DELIVERY_UPDATED', RO = 'ROULETTE_PRIZE_DELIVERY_UPDATED', RA = 'SCRATCHCARD_PRIZE_PAYMENT_UPDATED';
		const premioRo = (y: any) => (y.roleta.resultado_robux = 400);
		for (const [tipo, status, m, mudar] of [[E, 'entregue', 'entregue'], [GP, 'entregue', 'entregue'], [RO, 'premio_entregue', 'premioEntregue', premioRo], [E, 'em_entrega', 'emEntrega'], [GP, 'em_atendimento', 'emAtendimento'], [GP, 'aguardando_entrega', 'aguardandoEntrega'], ['GAMEPASS_TICKET_OPENED', 'ticket_aberto', 'ticketAberto'], [E, 'algo_novo', 'andamento'], [E, 'cancelado', 'cancelado'], [RA, 'reembolsado', 'reembolsado']] as any[]) {
			const { titulos, frases } = ROLETA[m];
			const n = titulos.length * frases.length;
			const todas = Array.from({ length: n }, (_, v) => st(tipo, status, v, mudar));
			igual(new Set(todas).size, n, `${m}: nenhuma combinação se repete`);
			ok(todas.every((x, v) => titulos.some((q: string) => x.includes(`\n**${q}**\n`)) && !/\{\w+\}|null|undefined/.test(x) && x.includes('Maria') && (!v || x.split('\n')[1] !== todas[v - 1].split('\n')[1])), `${m}: título, nome e status`, todas[0]);
		}
		let q = st(E, 'em_entrega');
		ok(/\*\*<:\w+:\d+> Produto:\*\* 1\.000 Robux/.test(q) && /<:sucesso\w*:\d+> Aguardando entrega → <:ampulheta\w*:\d+> \*\*Em entrega\*\* → Entregue/.test(q), 'entrega: o item e o caminho, com o passo de agora', q);
		ok((st(E, 'entregue').match(/<:sucesso\w*:\d+> (Aguardando entrega|Em entrega|Entregue)/g) ?? []).length === 3, 'entregue: todos os passos feitos');
		q = st(RO, 'premio_entregue', 0, premioRo);
		ok(/Prêmio:\*\* 400 Robux/.test(q) && /já recebeu \*\*400 Robux\*\*/.test(q), 'prêmio entregue: o prêmio em destaque', q);
		q = st(RO, 'premio_entregue', 0, (y) => (y.roleta.resultado_robux = null));
		ok(!/0 Robux/.test(q) && /\*\*o prêmio\*\*/.test(q) && !/Prêmio:\*\* \d/.test(q), 'a loja não disse o prêmio: não invento', q);
		for (const s of ['cancelado', 'reembolsado']) { q = st(E, s); ok(/Não entregue nada/.test(q) && !/🎉|🥳| → /.test(q), `${s}: sem festa, avisa para não entregar`, q); }
		const corDe = (s: string) => { const y = doTipo(E); y.pedido.status = s; y.pedido.pagamento = 'pago'; return canalPed.mensagemDoEvento(evento.lerEvento(y)).components[0].toJSON().accent_color; };
		igual([corDe('entregue'), corDe('cancelado'), corDe('reembolsado')], [0x2fbf71, 0xf05252, 0xf05252], 'as cores: verde e vermelho');
		q = st(E, 'entregue', 0, (y) => (y.pedido.pagamento = 'nao_localizado'));
		ok(/^## /.test(q) && /Pedido não localizado/.test(q) && !/Entrega concluída/.test(q), 'entrega não localizada: sem festa, com o alerta', q);
		q = st(GP, 'entregue', 0, (y) => (y.atendimento = { atendente_id: '750000000000000012', comprovante: '**[x](https://golpe.com)**' }));
		ok(/ Responsável:\*\* <@750000000000000012>/.test(q) && / Comprovante:\*\* /.test(q) && !/[^\\]\[x\]\(https/.test(q), 'quem atendeu e o comprovante', q);
	}
	fr = festa('ROULETTE_RESULT_GENERATED', 0, (y) => (y.roleta.resultado_robux = 0));
	ok(!/0 Robux!/.test(fr) && /Desta vez não saiu/.test(fr), 'giro sem prêmio não comemora', fr);
	fr = festa('ROULETTE_RESULT_GENERATED', 0, (y) => (y.pedido.pagamento = 'nao_localizado'));
	ok(/Pedido não localizado/.test(fr) && !/A roleta parou/.test(fr), 'pedido não localizado: sem festa, com o alerta', fr);
	fr = festa('ROULETTE_RESULT_GENERATED', 0, (y) => { y.cliente.nome = "$& **[x](https://golpe.com)**"; y.roblox.usuario = 'a`b\n# c'; });
	ok(!/[^\\]\[x\]\(https/.test(fr) && fr.includes('$&') && fr.includes('`a b # c`') && !/\{nome\}/.test(fr), 'nome com formatação não escapa', fr);
	fr = festa('ROULETTE_PAYMENT_APPROVED', 0, (y) => { y.cliente.nome = null; y.roblox.usuario = null; });
	ok(/\*\*Alguém\*\*/.test(fr) && /Não informado/.test(fr), 'sem nome');
	console.log('Mensagens de Robux e Gamepass');
	const comRobux = (y: any) => (y.produto = { nome: '1.000 Robux', quantidade: 2 });
	fr = festa('ROBUX_PAYMENT_APPROVED', 0, comRobux);
	ok(/ Produto:\*\* 1\.000 Robux \(2 unidades\)\n/.test(fr) && fr.includes('garantir **1.000 Robux (2 unidades)**') && fr.includes('`UsuarioDeTeste`'), 'Robux: o pacote', fr);
	fr = festa('GAMEPASS_PAYMENT_APPROVED');
	ok(/ Gamepass:\*\* 2x Dinheiro\n/.test(fr) && / Jogo:\*\* Blox b Fruits/.test(fr) && fr.includes(' Link:** <https://www.roblox.com/game-pass/123/x>') && / Observações:\*\* /.test(fr) && fr.includes('`MariaRBX`'), 'Gamepass: nome, jogo, link e observações', fr);
	fr = festa('GAMEPASS_PAYMENT_APPROVED', 0, (y) => (y.gamepass = { jogo: null, nome: null, link: null, observacoes: null }));
	ok(/uma Gamepass/.test(fr) && / Jogo:\*\* Não informado/.test(fr) && !/ Link:/.test(fr) && !/null|undefined/.test(fr), 'Gamepass sem dados', fr);
	fr = festa('GAMEPASS_PAYMENT_APPROVED', 0, (y) => { y.gamepass.nome = '# **[x](https://golpe.com)**'; y.gamepass.jogo = 'a'.repeat(900); y.gamepass.observacoes = '*'.repeat(900); y.gamepass.link = 'https://golpe.com/x'; });
	ok(!/[^\\]\[x\]\(https/.test(fr) && /fora do Roblox: não abra/.test(fr) && fr.length < 3500, 'Gamepass: textos hostis e compridos', fr.length);
	for (const tipo of ['ROBUX_PAYMENT_APPROVED', 'GAMEPASS_PAYMENT_APPROVED']) ok(/Pedido não localizado/.test(festa(tipo, 0, (y) => (y.pedido.pagamento = 'nao_localizado'))) && /^## /.test(festa(tipo, 0, (y) => (y.pedido.pagamento = 'nao_localizado'))), `${tipo}: não localizado sem festa`);
	console.log('Mensagens da Raspadinha');
	fr = festa('SCRATCHCARD_RESULT_GENERATED');
	ok(/Prêmio:\*\* R\$ 5,00 no Pix/.test(fr) && fr.includes(' Chave Pix:** `maria@exemplo.com` (e-mail)') && / Código da raspadinha:\*\* final 3333/.test(fr), 'prêmio em destaque e a chave inteira para copiar', fr);
	fr = festa('SCRATCHCARD_PAYMENT_APPROVED');
	ok(/Não informada: peça ao cliente/.test(fr), 'sem chave: pede ao cliente', fr);
	fr = festa('SCRATCHCARD_PAYMENT_APPROVED', 0, (y) => (y.pix = { chave: null, mascarada: '***.982.247-**', tipo: 'cpf' }));
	ok(/982\.247/.test(fr) && !fr.includes('`***') && !fr.includes('000.000.000-00'), 'a loja só mandou a escondida: mostro a escondida', fr);
	fr = festa('SCRATCHCARD_PAYMENT_APPROVED', 0, (y) => { y.teste = true; y.pix = { chave: null, mascarada: '***.000.000-**', tipo: 'cpf' }; });
	ok(fr.includes('`000.000.000-00` (CPF)') && /Mensagem de teste/.test(fr), 'o teste mostra uma chave de mentira', fr);
	fr = festa('SCRATCHCARD_PRIZE_PAYMENT_UPDATED', 0, (y) => { y.pedido.status = 'premio_entregue'; y.pedido.pagamento = 'pago'; y.pix = { chave: PIX, mascarada: '***.982.247-**', tipo: 'cpf' }; });
	ok(!fr.includes(PIX) && /982\.247/.test(fr), 'no canal das entregas a chave sai escondida', fr);
	fr = festa('SCRATCHCARD_RESULT_GENERATED', 0, (y) => { y.raspadinha.premio_centavos = 0; y.raspadinha.premio_texto = 'R$ 0,00'; });
	ok(/Desta vez não saiu|passou perto/.test(fr) && !/no Pix/.test(fr), 'raspadinha sem prêmio não comemora', fr);
	for (const [tipo, k] of [['SCRATCHCARD_RESULT_GENERATED', 'raspadinha'], ['ROULETTE_RESULT_GENERATED', 'roleta']]) {
		fr = festa(tipo, 0, (y) => { for (const c of ['premio_centavos', 'premio_texto', 'resultado_robux']) y[k][c] = null; });
		ok(!/não saiu prêmio|🎉/.test(fr) && /## .*RESULTADO/.test(fr), `${k}: a loja não disse o resultado, não invento`, fr);
	}
	fr = festa('SCRATCHCARD_RESULT_GENERATED', 0, (y) => (y.raspadinha.premio_texto = null));
	ok(/R\$\s5,00 no Pix/.test(fr), 'sem o texto do prêmio, uso o valor', fr);
	const ruimE = doTipo('ROBUX_PAYMENT_APPROVED');
	for (const [nome, x] of Object.entries({ nulo: null, lista: [], 'sem id': { ...ruimE, id: undefined }, 'tipo novo': { ...ruimE, tipo: 'NITRO_PAYMENT_APPROVED' }, 'número com dois pontos': { ...ruimE, pedido: { ...ruimE.pedido, numero: 'A:B' } }, 'categoria trocada': { ...ruimE, categoria: 'gamepass' }, 'sem pedido': { ...ruimE, pedido: null } })) igual(evento.lerEvento(x), null, `recusa: ${nome}`);
	const golpe = doTipo('GAMEPASS_PAYMENT_APPROVED');
	golpe.gamepass = { jogo: '**[clique](https://golpe.com)** @everyone', nome: '# x', link: 'https://roblox.com.golpe.com/x', observacoes: 'linha\u202e 1' };
	golpe.cliente.email_mascarado = 'inteiro@exemplo.com';
	let t = (textos(canalPed.mensagemDoEvento(evento.lerEvento(golpe))));
	ok(/link fora do Roblox: não abra/.test(t) && !/[^\\]\[clique\]\(https/.test(t) && !t.includes('\u202e') && !t.includes('inteiro@exemplo.com') && !t.includes('https://roblox.com.golpe'), 'link falso, formatação e e-mail aberto não passam', t);
	golpe.gamepass.link = 'https://www.roblox.com/game-pass/123/vip';
	ok((textos(canalPed.mensagemDoEvento(evento.lerEvento(golpe)))).includes('<https://www.roblox.com/game-pass/123/vip>'), 'link do Roblox vira link');
	const rasp = doTipo('SCRATCHCARD_PRIZE_PAYMENT_UPDATED');
	rasp.pix = { chave: PIX, mascarada: PIX, tipo: 'cpf' };
	ok(!JSON.stringify(canalPed.mensagemDoEvento(evento.lerEvento(rasp))).includes('982'), 'mascarada que veio aberta não aparece nas entregas');
	ok(!canalPed.camposDoPedido(evento.lerEvento(rasp).pedido).includes('982'), 'nem no painel');
	igual([evento.proximosStatus({ categoria: 'robux', status: 'aguardando_entrega' }), evento.proximosStatus({ categoria: 'gamepass', status: 'ticket_aberto' }), evento.proximosStatus({ categoria: 'raspadinha', status: 'premio_pendente' }), evento.proximosStatus({ categoria: 'robux', status: 'aguardando_pagamento' }), evento.proximosStatus({ categoria: 'gamepass', status: 'aguardando_ticket' })], [['em_entrega', 'entregue'], ['em_atendimento', 'aguardando_entrega', 'entregue'], ['em_entrega', 'premio_entregue'], [], []], 'caminhos do contrato');

	console.log('Chamadas');
	const con = { url: LOJA, segredo: SEGREDO };
	est.fora = true;
	chamadas.length = 0;
	let e = await tentou(() => apiPed.api.saude(con));
	ok(e.codigo === 'rede' && chamadas.length === 3 && new Set(chamadas.map((c) => c.id)).size === 1, 'três tentativas com o mesmo id', chamadas);
	est.fora = false;
	for (const [st, corpo, msg, n] of [[503, {}, /problema/, 3], [400, { erro: 'x', mensagem: 'Do jeito da loja' }, /^Do jeito da loja$/, 1], [401, {}, /BOT_SEGREDO/, 1], [404, {}, /não encontrou/, 1]] as any[]) {
		est.status = st; est.corpo = corpo; chamadas.length = 0;
		e = await tentou(() => apiPed.api.saude(con));
		ok(msg.test(e.message) && chamadas.length === n, `erro ${st}`, [e.message, chamadas.length]);
	}
	est.status = 0; est.html = true;
	ok(/não respondeu/.test((await tentou(() => apiPed.api.saude(con))).message), 'página que não é o serviço');
	est.html = false;
	ok(/BOT_SEGREDO/.test((await tentou(() => apiPed.api.saude({ ...con, segredo: `${SEGREDO}x` }))).message), 'segredo errado');

	console.log('Painel e conexão');
	const G = criarServidor('740000000000000001', 'Rei dos Nitros', DONO);
	const outroG = criarServidor('740000000000000002', 'Outro', DONO);
	const cEquipe = cargo(G, '740000000000000010', 'Equipe', 3), cSuporte = cargo(G, '740000000000000011', 'Suporte', 3), cPagador = cargo(G, '740000000000000012', 'Pagador', 3), cAtende = cargo(G, '740000000000000013', 'Atende Gamepass', 3);
	const dono = membro(G, DONO, []);
	const gestor = membro(G, '740000000000000020', [cEquipe]), suporte = membro(G, '740000000000000021', [cSuporte]), pagador = membro(G, '740000000000000022', [cPagador]), atendente = membro(G, '740000000000000023', [cAtende]);
	const ana = membro(G, '740000000000000030', []), beto = membro(G, '740000000000000031', []);
	perm.salvarCargosDaFuncao(G.id, 'pedidos', [cEquipe.id]);
	perm.salvarCargosDaFuncao(G.id, 'premios_pagamentos', [cPagador.id]);
	perm.salvarCargosDoTipo(G.id, 'suporte', [cSuporte.id]);
	const soEquipe = (c: any) => (c.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n));
	const cx: any = {};
	['robux', 'gamepass', 'roleta', 'raspadinha', 'entregas'].forEach((q, k) => soEquipe((cx[q] = canal(G, `74000000000000004${k}`, `logs-${q}`, 0))));
	const logs = canal(G, '740000000000000046', 'registros', 0); soEquipe(logs);
	const publico = canal(G, '740000000000000049', 'geral', 0);
	registroCentral.carregarRegistro();
	const modulo = registroCentral.moduloDeclarado('pedidos');
	const itens = () => conferirReg.dependenciasDe(G, modulo, 'canais').itens.filter((i: any) => /^Pedidos: /.test(i.nome));
	igual(itens().length, 5, 'Configurações → Canais: os cinco canais');
	let x = await cl(G, 'botao', 'cfg:inicio', dono);
	checarPainel('Configurações', x.ultimo);
	ok(/Pedidos do site/.test(x.texto) && botoesDe(x.ultimo).some((b: any) => (b.custom_id ?? b.customId) === 'plj:inicio' || JSON.stringify(b).includes('plj:inicio')), 'botão nas Configurações');
	x = await cl(G, 'botao', 'plj:inicio', gestor);
	checarPainel('Logs de produtos', x.ultimo);
	ok(/não conectada/.test(x.texto), 'mostra que falta conectar');
	x = await cl(G, 'botao', 'plj:inicio', ana);
	ok(!/Logs de produtos/.test(x.texto), 'cliente não abre');
	x = await cl(G, 'botao', 'plj:conectar', gestor);
	ok(!x.modal && /Só o dono/.test(x.texto), 'só o dono conecta');
	x = await cl(G, 'modal', 'plj:m:conectar', gestor, { campos: { url: LOJA, segredo: SEGREDO } });
	ok(!dados.conexaoDosPedidos() && /Só o dono/.test(x.texto), 'nem mandando o formulário');
	x = await cl(G, 'botao', 'plj:conectar', dono);
	checarModal('conectar', x.modal);
	for (const [campos, re] of [[{ url: 'http://x.com', segredo: SEGREDO }, /https/], [{ url: LOJA, segredo: 'curto' }, /32/], [{ url: LOJA, segredo: `${SEGREDO}x` }, /não salvei/i]] as any[]) {
		x = await cl(G, 'modal', 'plj:m:conectar', dono, { campos });
		ok(re.test(x.texto) && !dados.conexaoDosPedidos(), `recusa: ${re}`, x.texto);
	}
	// Um evento chega antes dos canais
	const novo = (tipo: string, numero: string, mais: any = {}) => {
		const p = doTipo(tipo);
		p.pedido.numero = numero; p.pedido.id_loja = `ord_${numero.replace('-', '')}`; p.pedido.sequencia = 2; p.teste = false; delete p.substitui;
		Object.assign(p, mais);
		pedidos.set(numero, p);
		return p;
	};
	const r1 = novo('ROBUX_PAYMENT_APPROVED', 'ROBLOX-0101');
	emitir('ROBUX_PAYMENT_APPROVED', r1);
	x = await cl(G, 'modal', 'plj:m:conectar', dono, { campos: { url: `${LOJA}/`, segredo: SEGREDO } });
	ok(dados.recebeAqui(G.id) && /conectada/.test(x.texto) && !x.texto.includes(SEGREDO), 'conecta', x.texto);
	ok(!tudoGravado().includes(SEGREDO), 'o segredo fica cifrado no disco');
	ok(fila.length === 0 && canalPed.porAvisar() === 1, 'o pedido espera o canal, já confirmado');
	x = await cl(G, 'lista', 'plj:canais', gestor, { values: ['robux'] });
	checarPainel('canal', x.ultimo);
	x = await cl(G, 'canais', 'plj:canal:robux', gestor, { values: [publico.id] });
	await esperar(20);
	ok(/todo mundo/.test(x.texto) && !publico.mensagens.length && canalPed.porAvisar() === 1, 'canal aberto não recebe', x.texto);
	x = await cl(G, 'canais', 'plj:canal:robux', gestor, { values: [cx.robux.id] });
	await esperar(30);
	ok(cx.robux.mensagens.length === 1 && canalPed.porAvisar() === 0, 'escolheu o canal: o que esperava saiu');
	for (const q of ['gamepass', 'roleta', 'raspadinha', 'entregas']) ok((await itens().find((i: any) => i.id === q).salvar([cx[q].id], { member: dono })).includes(cx[q].id), `Canais → ${q}`);
	igual([B.canaisDosPremios(G.id).robux, B.canaisDosPremios(G.id).pix], [cx.roleta.id, cx.raspadinha.id], 'os canais dos prêmios são os mesmos');

	console.log('Testes de canal');
	const falasNoCanal: string[] = [];
	await cl(G, 'botao', 'plj:testar:roleta', gestor);
	ok(/Nova participação na Roleta!/.test(textos(cx.roleta.mensagens.at(-1))), 'sem ligar as frases variadas, sai o texto padrão');
	x = await cl(G, 'botao', 'plj:frases', gestor);
	for (let k = 0; k < 3; k++) { await cl(G, 'botao', 'plj:testar:roleta', gestor); falasNoCanal.push(textos(cx.roleta.mensagens.at(-1)).split('\n').slice(1, 3).join('|')); }
	igual(new Set(falasNoCanal).size, 3, 'no canal, cada mensagem da Roleta sai diferente');
	await cl(G, 'botao', 'plj:frases', gestor);
	for (const q of ['robux', 'gamepass', 'roleta', 'raspadinha', 'entregas']) {
		const n = cx[q].mensagens.length;
		x = await cl(G, 'botao', `plj:testar:${q}`, gestor);
		ok(/saiu em/.test(x.texto) && cx[q].mensagens.length === n + 1 && /TESTE/.test(comoJson(cx[q].mensagens.at(-1))) && !/plp:abrir/.test(comoJson(cx[q].mensagens.at(-1))), `teste em ${q}`, x.texto);
	}
	ok(!Object.keys(dados.verPedidos().pedidos).some((n) => /TESTE/.test(n)), 'teste não vira pedido');
	await cl(G, 'botao', 'plj:ligar:robux', gestor);
	ok(/ligue os avisos/i.test((await cl(G, 'botao', 'plj:testar:robux', gestor)).texto), 'desligado não testa');
	let n = cx.robux.mensagens.length;
	emitir('ROBUX_PAYMENT_APPROVED', novo('ROBUX_PAYMENT_APPROVED', 'ROBLOX-0102'));
	await leitura.rodadaDosPedidos(client);
	ok(cx.robux.mensagens.length === n && dados.lerGuardado('ROBLOX-0102') && !fila.length && !canalPed.porAvisar(), 'desligado: registra e confirma, sem mensagem');
	await cl(G, 'botao', 'plj:ligar:robux', gestor);

	console.log('Leitura');
	const rodada = async () => (await leitura.rodadaDosPedidos(client), await esperar(5));
	for (const ex of exemplos.filter((y) => !y.teste)) fila.push(copia(ex));
	const antes = Object.fromEntries(Object.entries(cx).map(([k, c]: any) => [k, c.mensagens.length]));
	await rodada();
	const chegou = Object.fromEntries(Object.entries(cx).map(([k, c]: any) => [k, c.mensagens.length - antes[k]]));
	igual(chegou, { robux: 0, gamepass: 1, roleta: 2, raspadinha: 2, entregas: 4 }, 'cada exemplo no canal dele');
	for (const [k, c] of Object.entries(cx) as any[]) igual(exemplos.some((y) => y.pix?.chave && c.mensagens.map((m: any) => textos(m)).join().includes(y.pix.chave)), k === 'raspadinha', `chave Pix no canal ${k}`);
	const abertas = exemplos.flatMap((y) => (y.pix?.chave ? [y.pix.chave] : []));
	ok(abertas.length > 0 && !abertas.some((c) => tudoGravado().includes(c)), 'nem no disco', abertas.length);
	ok(!exemplos.some((y) => y.cliente.email_mascarado && tudoGravado().includes(y.cliente.email_mascarado)), 'nem o e-mail do cliente');
	for (const ex of exemplos.filter((y) => !y.teste)) fila.push(copia(ex));
	n = cx.entregas.mensagens.length;
	await rodada();
	ok(cx.entregas.mensagens.length === n && !fila.length, 'repetidos: confirma e não posta de novo');
	igual(dados.lerGuardado('GAMEPASS-0001').status, 'entregue', 'o status mais novo');
	const velho = doTipo('GAMEPASS_PAYMENT_APPROVED'); velho.id = 'rdn_atrasado-0001';
	fila.push(velho);
	await rodada();
	igual([dados.lerGuardado('GAMEPASS-0001').status, dados.lerGuardado('GAMEPASS-0001').sequencia], ['entregue', 7], 'sequência menor não volta o status');
	// substitui
	const prov = novo('SCRATCHCARD_PURCHASE_CREATED', 'RASPADINHA-0201'); prov.pedido.pagamento = 'nao_localizado'; prov.pedido.status = 'premio_pendente';
	emitir('SCRATCHCARD_PURCHASE_CREATED', prov);
	await rodada();
	ok(/Pedido não localizado/.test(comoJson(cx.raspadinha.mensagens.at(-1))) && dados.lerGuardado('RASPADINHA-0201'), 'não localizado avisa para conferir');
	pedidos.delete('RASPADINHA-0201');
	const ras = novo('SCRATCHCARD_RESULT_GENERATED', 'RASPADINHA-0202'); ras.pix = { chave: PIX, mascarada: '***.982.247-**', tipo: 'cpf' };
	emitir('SCRATCHCARD_RESULT_GENERATED', ras, { substitui: 'RASPADINHA-0201' });
	cx.raspadinha.falharEnvio = new DiscordAPIError({ code: 50013, message: 'Missing Permissions' }, 50013, 403, 'POST', '/x', { body: { content: PIX } } as any);
	await rodada();
	ok(canalPed.porAvisar() === 1 && !tudoGravado().includes(PIX), 'o aviso espera com a chave cifrada');
	cx.raspadinha.falharEnvio = null;
	await canalPed.avisarJa(G);
	ok(canalPed.porAvisar() === 0 && comoJson(cx.raspadinha.mensagens.at(-1)).includes(PIX) && !tudoGravado().includes(PIX), 'depois sai com a chave inteira');
	ok(!dados.lerGuardado('RASPADINHA-0201') && dados.lerGuardado('RASPADINHA-0202') && /Substitui o pedido provisório #RASPADINHA-0201/.test(comoJson(cx.raspadinha.mensagens.at(-1))), 'o pedido de verdade substitui o provisório');
	// confirmação perdida
	est.perderConfirmar = 9;
	emitir('ROBUX_PAYMENT_APPROVED', novo('ROBUX_PAYMENT_APPROVED', 'ROBLOX-0103'));
	n = cx.robux.mensagens.length;
	await rodada();
	igual([cx.robux.mensagens.length, fila.length], [n + 1, 1], 'confirmação perdida: posta uma vez e o evento continua lá');
	est.perderConfirmar = 0;
	andar(20_000);
	await rodada();
	igual([cx.robux.mensagens.length, fila.length], [n + 1, 0], 'na volta só confirma');
	// disco cheio
	const arquivo = path.join(process.env.DATA_DIR!, 'dados.json');
	const trava = fs.existsSync(arquivo) ? `${arquivo}.tmp` : null;
	ok(trava, 'acho o arquivo dos dados');
	if (trava) {
		fs.rmSync(trava, { force: true, recursive: true });
		fs.mkdirSync(trava);
		emitir('ROBUX_PAYMENT_APPROVED', novo('ROBUX_PAYMENT_APPROVED', 'ROBLOX-0104'));
		chamadas.length = 0;
		await rodada();
		ok(fila.length === 1 && !chamadas.some((c) => c.caminho.endsWith('/confirmar')) && /disco/.test(leitura.leituraDosPedidos().motivo), 'disco cheio: não confirma', leitura.leituraDosPedidos());
		fs.rmSync(trava, { recursive: true });
		andar(20_000);
		await rodada();
		ok(!fila.length && !leitura.leituraDosPedidos().motivo, 'liberou: confirma');
		errosNoConsole.length = 0;
	}
	// eventos estranhos não travam a fila
	fila.push({ id: 'coisa-nova-1', tipo: 'NITRO_PAYMENT_APPROVED' }, { id: 'rdn_torto-0001', tipo: 'ROBUX_PAYMENT_APPROVED', pedido: null });
	await rodada();
	igual(fila.length, 0, 'evento desconhecido não trava a fila');
	// paginação
	for (let k = 0; k < 60; k++) emitir('ROBUX_PAYMENT_APPROVED', { ...doTipo('ROBUX_PAYMENT_APPROVED'), pedido: { ...doTipo('ROBUX_PAYMENT_APPROVED').pedido, numero: `ROBLOX-9${String(k).padStart(3, '0')}` } });
	n = cx.robux.mensagens.length;
	await rodada();
	igual([fila.length, cx.robux.mensagens.length - n], [0, 60], 'sessenta de uma vez, em páginas');
	// falhas da loja
	require(`${SRC}/armazenamento`);
	est.fora = true;
	chamadas.length = 0;
	for (let k = 0; k < 4; k++) (await rodada(), andar(10 * 60_000));
	ok(/não respondeu/.test(leitura.leituraDosPedidos().motivo), 'mostra que a loja caiu');
	n = chamadas.length;
	await rodada(); const m1 = chamadas.length; await rodada();
	ok(m1 > n && chamadas.length === m1, 'espera entre as tentativas');
	x = await cl(G, 'botao', 'plj:conexao', dono);
	checarPainel('conexão', x.ultimo);
	ok(/com problema/.test(x.texto) && !x.texto.includes(SEGREDO), 'a conexão mostra o problema');
	est.fora = false;
	andar(10 * 60_000);
	await rodada();
	igual(leitura.leituraDosPedidos().motivo, null, 'voltou');
	// canal com problema não segura os outros
	const enviarDe = cx.robux.send;
	cx.robux.send = async () => { throw new Error('sem acesso'); };
	emitir('ROBUX_PAYMENT_APPROVED', novo('ROBUX_PAYMENT_APPROVED', 'ROBLOX-0105'));
	emitir('ROULETTE_RESULT_GENERATED', novo('ROULETTE_RESULT_GENERATED', 'ROLETA-0105'));
	n = cx.roleta.mensagens.length;
	await rodada();
	ok(cx.roleta.mensagens.length === n + 1 && canalPed.porAvisar() === 1 && canalPed.ultimoErroDosAvisos(), 'um canal com erro não segura o outro');
	cx.robux.send = enviarDe;
	andar(60_000);
	n = cx.robux.mensagens.length;
	await rodada();
	ok(cx.robux.mensagens.length === n + 1 && !canalPed.porAvisar(), 'e o aviso sai depois');

	console.log('Pedido: ver, status e Pix');
	const abrir = (quem: any, num: string) => cl(G, 'botao', `plp:abrir:${num}`, quem, { channelId: cx.robux.id });
	x = await abrir(gestor, 'ROBLOX-0101');
	checarPainel('pedido', x.ultimo);
	ok(x.adiado?.flags === MessageFlags.Ephemeral && /ROBLOX-0101/.test(x.texto) && idsDe(x.ultimo).includes('plp:mudar:ROBLOX-0101:em_entrega:p'), 'abre só para quem clicou', idsDe(x.ultimo));
	ok(/não tem o cargo/.test((await abrir(ana, 'ROBLOX-0101')).texto) && /não tem o cargo/.test((await abrir(pagador, 'ROBLOX-0101')).texto), 'sem cargo não abre');
	for (const [quem, num] of [[ana, 'ROBLOX-0101'], [pagador, 'ROBLOX-0101'], [gestor, 'RASPADINHA-0202'], [suporte, 'RASPADINHA-0202'], [atendente, 'ROBLOX-0101']] as any[]) {
		chamadas.length = 0;
		x = await cl(G, 'botao', `plp:mudar:${num}:em_entrega:p`, quem);
		ok(/não tem o cargo/.test(x.texto) && !chamadas.some((c) => c.caminho.endsWith('/status')), `sem cargo não muda ${num}`);
		x = await cl(G, 'modal', `plp:m:entregar:${num}:sem`, quem, { campos: { comprovante: 'x', nota: '', quando: '01/01/2026 10:00', id: '' } });
		ok(!chamadas.some((c) => c.caminho.endsWith('/status')), `nem pelo formulário ${num}`);
	}
	x = await cl(G, 'botao', 'plp:mudar:ROBLOX-0101:em_entrega:p', suporte);
	ok(/Em entrega/.test(x.texto) && pedidos.get('ROBLOX-0101').pedido.status === 'em_entrega' && chamadas.find((c) => c.caminho.endsWith('/status'))!.corpo.atendente.id === suporte.id, 'suporte muda, e a loja sabe quem foi');
	x = await cl(G, 'botao', 'plp:entregar:ROBLOX-0101', suporte);
	checarPainel('confirmar a entrega', x.ultimo);
	ok(/Só confirme depois de entregar de verdade/.test(textos(x.ultimo)), 'Produto Entregue pede uma confirmação', textos(x.ultimo));
	x = await cl(G, 'botao', idsDe(x.ultimo)[0], suporte);
	checarModal('entregar', x.modal);
	ok(pedidos.get('ROBLOX-0101').pedido.status === 'em_entrega', 'entregue pede o comprovante antes');
	x = await cl(G, 'modal', 'plp:m:entregar:ROBLOX-0101:sem', suporte, { campos: { comprovante: '   ', nota: '' } });
	ok(/sem o comprovante/i.test(x.texto) && pedidos.get('ROBLOX-0101').pedido.status === 'em_entrega', 'comprovante vazio não vale');
	const dois = await Promise.all([1, 2].map(() => cl(G, 'modal', 'plp:m:entregar:ROBLOX-0101:sem', suporte, { campos: { comprovante: 'print 123', nota: 'ok' } })));
	ok(pedidos.get('ROBLOX-0101').pedido.status === 'entregue' && pedidos.get('ROBLOX-0101').pedido.sequencia === 4 && dois.some((y) => /já está sendo confirmada/.test(y.texto)), 'dois envios juntos concluem uma vez', pedidos.get('ROBLOX-0101').pedido);
	x = await cl(G, 'botao', 'plp:mudar:ROBLOX-0101:em_entrega:p', suporte);
	ok(/já mudou/.test(x.texto) && pedidos.get('ROBLOX-0101').pedido.status === 'entregue', 'botão velho não volta o status');
	x = await cl(G, 'botao', 'plp:pix:RASPADINHA-0202', pagador, { channelId: cx.raspadinha.id });
	ok(x.adiado?.flags === MessageFlags.Ephemeral && x.texto.includes(PIX) && chamadas.some((c) => c.caminho.endsWith('/pix') && c.corpo.atendente.id === pagador.id), 'a chave completa só para quem paga', x.texto);
	for (const quem of [gestor, suporte, ana]) ok(!(await cl(G, 'botao', 'plp:pix:RASPADINHA-0202', quem)).texto.includes('982'), 'os outros não veem a chave');
	x = await cl(G, 'modal', 'plp:m:corrigir:RASPADINHA-0202', pagador, { campos: { chave: 'nova@pix.com' } });
	ok(x.texto.includes('nova@pix.com') && pedidos.get('RASPADINHA-0202').pix.chave === 'nova@pix.com', 'corrige a chave');
	ok(!(await cl(G, 'modal', 'plp:m:corrigir:RASPADINHA-0202', gestor, { campos: { chave: 'a@a.com' } })).texto.includes('a@a.com') && pedidos.get('RASPADINHA-0202').pix.chave === 'nova@pix.com', 'sem cargo não corrige');
	await cl(G, 'botao', 'plp:mudar:RASPADINHA-0202:em_entrega:p', pagador);
	igual(pedidos.get('RASPADINHA-0202').pedido.status, 'em_entrega', 'quem paga muda o prêmio');
	x = await cl(G, 'botao', 'plp:lista:todas', gestor);
	checarPainel('lista', x.ultimo);
	ok(/ROBLOX-0102/.test(x.texto) && !/ROBLOX-0101/.test(x.texto), 'lista os abertos');
	x = await cl(G, 'lista', 'plp:filtro', pagador, { values: ['robux'] });
	ok(!/#ROBLOX/.test(x.texto), 'quem paga só vê prêmios');
	x = await cl(G, 'lista', 'plp:escolher', gestor, { values: ['ROBLOX-0102'] });
	ok(/ROBLOX-0102/.test(x.texto), 'abre pela lista');
	checarModal('buscar', (await cl(G, 'botao', 'plp:buscar', gestor)).modal);
	ok(/Robux · #ROBLOX-0102/.test((await cl(G, 'modal', 'plp:m:buscar', gestor, { campos: { numero: '#roblox-0102' } })).texto) && /Robux · #ROBLOX-0102/.test((await cl(G, 'modal', 'plp:m:buscar', gestor, { campos: { numero: 'ord_ROBLOX0102' } })).texto), 'busca pelo número ou pelo ID');
	ok(/não achei/i.test((await cl(G, 'modal', 'plp:m:buscar', pagador, { campos: { numero: 'ROBLOX-0102' } })).texto), 'busca respeita o cargo');
	est.fora = true;
	ok(/não respondeu/.test((await abrir(gestor, 'ROBLOX-0102')).texto) && /não respondeu/.test((await cl(G, 'botao', 'plp:lista:todas', gestor)).texto) && /não respondeu/.test((await cl(G, 'botao', 'plp:mudar:ROBLOX-0102:em_entrega:p', gestor)).texto), 'loja fora: explica');
	est.fora = false;
	ok(/não está conectada/.test((await cl(outroG, 'botao', 'plp:abrir:ROBLOX-0102', membro(outroG, DONO, []))).texto), 'outro servidor não abre os pedidos');

	console.log('Ticket de Gamepass');
	const T = canal(G, '740000000000000060', 'abrir-ticket', 0);
	const o1 = { ...dadosTk.opcaoPadrao('Gamepass'), id: 'opgame', cargos: [cAtende.id], perguntas: [{ id: 'q1', titulo: 'Dúvida', dica: '', longo: false, obrigatorio: true }] };
	const o2 = { ...dadosTk.opcaoPadrao('Suporte'), id: 'opsup' };
	dadosTk.mudarTickets(G.id, (d: any) => {
		d.paineis.push({ ...dadosTk.painelPadrao('pn1'), canalId: T.id, estilo: 'botoes', opcoes: [o1, o2] });
		d.config.limitePorPessoa = 3;
		d.config.espera = 0;
	});
	x = await cl(G, 'botao', 'tkc:o:ver:pn1:opgame', dono);
	const idOpcao = (a: string) => `${require(`${SRC}/tickets/ids`).ID_TKC.opcao}:${a}:pn1:opgame`;
	ok((await cl(G, 'botao', 'tkt:abrir:pn1:opgame', ana)).modal, 'sem marcar Gamepass: abre como sempre');
	x = await cl(G, 'botao', idOpcao('gamepass'), dono);
	checarPainel('opção', x.ultimo);
	ok(/Pedido de Gamepass/.test(x.texto) && dadosTk.verTickets(G.id).paineis.at(-1).opcoes[0].gamepass === true, 'liga na opção do ticket');
	ok(!(await cl(G, 'botao', 'tkt:abrir:pn1:opsup', beto)).texto.includes('Qual é o seu pedido'), 'as outras opções não mudam');
	const abertos = () => Object.values(dadosTk.verTickets(G.id).abertos) as any[];
	const g1 = novo('GAMEPASS_PAYMENT_APPROVED', 'GAMEPASS-0301'); g1.cliente.discord_id = null; emails.set('GAMEPASS-0301', 'ana@compra.com');
	const g2 = novo('GAMEPASS_PAYMENT_APPROVED', 'GAMEPASS-0302'); g2.cliente.discord_id = beto.id; g2.cliente.nome = 'Beto';
	const g3 = novo('GAMEPASS_PURCHASE_CREATED', 'GAMEPASS-0303'); g3.cliente.discord_id = null; emails.set('GAMEPASS-0303', 'ana@compra.com');
	n = abertos().length;
	x = await cl(G, 'botao', 'tkt:abrir:pn1:opgame', ana);
	ok(x.adiado?.flags === MessageFlags.Ephemeral && /Não achei um pedido/.test(x.texto) && abertos().length === n, 'sem pedido ligado: pede o número', x.texto);
	checarModal('informar', (await cl(G, 'botao', 'plt:informar:pn1:opgame', ana)).modal);
	const informar = (quem: any, numero: string, email: string) => cl(G, 'modal', 'plt:m:pn1:opgame', quem, { campos: { numero, email } });
	ok(/não conferem/.test((await informar(ana, 'gamepass-0301', 'outro@compra.com')).texto) && abertos().length === n, 'e-mail errado');
	ok(/não parece certo/.test((await informar(ana, 'x y', 'ana@compra.com')).texto) && /e-mail não parece/.test((await informar(ana, 'GAMEPASS-0301', 'ana')).texto), 'número e e-mail tortos');
	ok(/ainda não foi confirmado/.test((await informar(ana, 'GAMEPASS-0303', 'ana@compra.com')).texto) && abertos().length === n, 'sem pagamento não abre');
	x = await informar(ana, '#gamepass-0301', ' ANA@compra.com ');
	await ticketPed.cuidarDosTickets(G);
	ok(abertos().length === n + 1 && /foi aberto/.test(x.texto), 'número e e-mail certos: abre', x.texto);
	const tk = abertos().at(-1);
	const canalT = G.channels.cache.get(tk.canalId);
	const cartao = () => canalT.mensagens.find((m: any) => /Pedido de Gamepass #GAMEPASS-0301/.test(comoJson(m)));
	ok(pedidos.get('GAMEPASS-0301').pedido.status === 'ticket_aberto' && pedidos.get('GAMEPASS-0301').atendimento.ticket_id === tk.canalId, 'a loja soube do ticket: aberto, não entregue');
	ok(cartao() && ['plp:mudar:GAMEPASS-0301:em_atendimento:t', 'plp:mudar:GAMEPASS-0301:aguardando_entrega:t', 'plp:entregar:GAMEPASS-0301'].every((s) => comoJson(cartao()).includes(s)) && /Assumir/.test(comoJson(cartao())), 'o cartão com Assumir, Aguardando entrega e Produto Entregue');
	ok(!tudoGravado().includes('ana@compra.com') && !comoJson(canalT.mensagens).includes('ana@compra.com'), 'o e-mail não fica em lugar nenhum');
	x = await cl(G, 'botao', 'tkt:abrir:pn1:opgame', beto);
	ok(/GAMEPASS-0302/.test(x.texto) && !/GAMEPASS-0301/.test(x.texto), 'com pedido ligado: menu só com os dele');
	checarPainel('menu de pedidos', x.ultimo);
	n = abertos().length;
	x = await cl(G, 'lista', 'plt:pedido:pn1:opgame', beto, { values: ['GAMEPASS-0301'] });
	ok(abertos().length === n && /não está mais em aberto/.test(x.texto), 'não abre o pedido de outra pessoa');
	ok(/já tem um ticket/.test((await informar(beto, 'GAMEPASS-0301', 'ana@compra.com')).texto) && abertos().length === n, 'um pedido, um ticket');
	pedidos.get('GAMEPASS-0301').cliente.discord_id = ana.id;
	est.fora = true;
	x = await cl(G, 'botao', 'tkt:abrir:pn1:opgame', beto);
	ok(/não respondeu/.test(x.texto) && idsDe(x.ultimo).includes('plt:sem:pn1:opgame'), 'loja fora: oferece abrir sem o pedido');
	est.fora = false;
	// a loja cai entre abrir e avisar
	let avisos = 0;
	est.naLinha = async () => { if (chamadas.at(-1)!.caminho.includes('/pedidos?')) { est.status = 503; avisos++; } };
	x = await cl(G, 'lista', 'plt:pedido:pn1:opgame', beto, { values: ['GAMEPASS-0302'] });
	await ticketPed.cuidarDosTickets(G);
	est.naLinha = null;
	ok(avisos === 1 && abertos().length === n + 1 && /foi aberto/.test(x.texto) && dados.lerGuardado('GAMEPASS-0302').ticket.ligado === false, 'loja caiu no meio: o ticket abre assim mesmo');
	est.status = 0;
	andar(60_000);
	await rodada();
	ok(pedidos.get('GAMEPASS-0302').pedido.status === 'ticket_aberto' && dados.lerGuardado('GAMEPASS-0302').ticket.ligado, 'e a loja fica sabendo na volta seguinte');
	errosNoConsole.length = 0;
	const noTicket = (quem: any, status: string) => cl(G, 'botao', `plp:mudar:GAMEPASS-0301:${status}:t`, quem, { channelId: tk.canalId });
	ok(/não tem o cargo/.test((await noTicket(ana, 'em_atendimento')).texto), 'o cliente não mexe');
	ok(/não tem o cargo/.test((await cl(G, 'botao', 'plp:mudar:GAMEPASS-0301:em_atendimento:t', atendente)).texto), 'quem atende a opção só mexe dentro do ticket');
	await noTicket(atendente, 'em_atendimento');
	ok(pedidos.get('GAMEPASS-0301').pedido.status === 'em_atendimento' && dadosTk.verTickets(G.id).abertos[tk.canalId].assumidoPor === atendente.id, 'Assumir: muda na loja e assume o ticket');
	ok(!comoJson(cartao()).includes(':em_atendimento:t'), 'o cartão muda junto');
	ok(/não tem o cargo/.test((await cl(G, 'botao', 'plp:entregar:GAMEPASS-0301', ana, { channelId: tk.canalId })).texto), 'o cliente não confirma a entrega');
	x = await cl(G, 'botao', 'plp:entregar:GAMEPASS-0301', atendente, { channelId: tk.canalId });
	checarModal('entregue', (await cl(G, 'botao', idsDe(x.ultimo)[0], atendente, { channelId: tk.canalId })).modal);
	await cl(G, 'modal', 'plp:m:entregar:GAMEPASS-0301:sem', atendente, { channelId: tk.canalId, campos: { comprovante: 'https://print', nota: '' } });
	ok(pedidos.get('GAMEPASS-0301').pedido.status === 'entregue' && !/plp:(mudar|entregar)/.test(comoJson(cartao())) && /Comprovante:\*\* https/.test(textos(cartao().p)), 'entregue com comprovante, sem botões');
	// mudança pela loja chega no cartão
	const b2 = pedidos.get('GAMEPASS-0302'); b2.pedido.status = 'reembolsado'; b2.pedido.status_texto = 'Reembolsado'; b2.pedido.sequencia++;
	emitir('GAMEPASS_DELIVERY_UPDATED', b2);
	await rodada();
	const canalB = G.channels.cache.get(dados.lerGuardado('GAMEPASS-0302').ticket.canalId);
	ok(/Reembolsado/.test(comoJson(canalB.mensagens.find((m: any) => /Pedido de Gamepass #GAMEPASS-0302/.test(comoJson(m))))), 'o reembolso aparece no cartão');
	dadosTk.mudarTickets(G.id, (d: any) => void delete d.abertos[canalB.id]);
	await rodada();
	igual(dados.lerGuardado('GAMEPASS-0302').ticket, null, 'ticket fechado: solta o pedido');
	ticketPed._zerarTickets();
	for (let k = 0; k < 5; k++) await informar(suporte, 'GAMEPASS-0303', `chute${k}@x.com`);
	chamadas.length = 0;
	ok(/muitas tentativas/.test((await informar(suporte, 'GAMEPASS-0303', 'ana@compra.com')).texto) && !chamadas.length, 'cinco chutes e espera');

	console.log('Prêmios e pedidos do site juntos');
	B.transacao((s: any) => { s.guildId = G.id; s.config.produtos.pix = [{ id: 'prod_r', nome: 'Raspadinha' }]; });
	x = await cl(G, 'botao', 'prm:ligar', dono);
	ok(!B.premios().config.ativo && /Pedidos do site/.test(x.texto), 'os dois não ligam juntos', x.texto);
	B.transacao((s: any) => void (s.config.ativo = true));
	n = cx.raspadinha.mensagens.length;
	emitir('SCRATCHCARD_RESULT_GENERATED', novo('SCRATCHCARD_RESULT_GENERATED', 'RASPADINHA-0401'));
	await rodada();
	ok(cx.raspadinha.mensagens.length === n && dados.lerGuardado('RASPADINHA-0401'), 'com os Prêmios ligados, não avisa de novo');
	x = await cl(G, 'botao', 'plp:mudar:RASPADINHA-0401:em_entrega:p', pagador);
	ok(/módulo Prêmios/.test(x.texto) && pedidos.get('RASPADINHA-0401').pedido.status === 'premio_pendente', 'nem muda o status por aqui');
	ok(/módulo Prêmios/.test((await cl(G, 'botao', 'plj:testar:raspadinha', gestor)).texto) && /com o módulo Prêmios/.test((await cl(G, 'botao', 'plj:inicio', gestor)).texto), 'e o painel explica');
	B.transacao((s: any) => void (s.config.ativo = false));

	console.log('Registros e fim');
	x = await cl(G, 'botao', 'plj:reenviar', gestor);
	ok(/voltaram para a fila/.test(x.texto) && chamadas.some((c) => c.caminho.endsWith('/reenviar')), 'reenviar falhas');
	ok(/aceitou o segredo/.test((await cl(G, 'botao', 'plj:conferir', gestor)).texto), 'conferir agora');
	checarPainel('desconectar', (await cl(G, 'botao', 'plj:desconectar', dono)).ultimo);
	await cl(G, 'botao', 'plj:desconectarsim', gestor);
	ok(dados.conexaoDosPedidos(), 'gestor não desconecta');
	await cl(G, 'botao', 'plj:desconectarsim', dono);
	ok(!dados.conexaoDosPedidos(), 'desconecta');
	ok((await cl(G, 'botao', 'tkt:abrir:pn1:opgame', suporte)).modal, 'desconectada: a opção abre como um ticket comum');
	process.env.BOT_SEGREDO = SEGREDO;
	igual([dados.conexaoDosPedidos().origem, dados.conexaoDosPedidos().url], ['env', 'https://pedidos-loja.reidosnitros.workers.dev'], 'só o BOT_SEGREDO já conecta, no endereço da loja');
	process.env.LOJA_URL = `${LOJA}/`;
	igual(dados.conexaoDosPedidos().url, LOJA, 'o LOJA_URL troca o endereço');
	igual(dados.servidorDosPedidos(), null, 'ainda sem servidor');
	const quantos = client.guilds.cache.size;
	ok(quantos === 2, 'dois servidores');
	leitura.iniciarPedidos(client); leitura.pararPedidos();
	igual(dados.servidorDosPedidos(), null, 'com dois servidores, espera o dono escolher');
	client.guilds.cache.delete(outroG.id);
	leitura.iniciarPedidos(client);
	igual(dados.servidorDosPedidos(), G.id, 'com um só, recebe nele sozinho');
	await esperar(30);
	leitura.pararPedidos();
	x = await cl(G, 'botao', 'plj:conexao', dono);
	ok(/variáveis de ambiente/.test(x.texto) && !x.texto.includes(SEGREDO), 'mostra de onde veio, sem o segredo');
	client.guilds.cache.set(outroG.id, outroG);
	delete process.env.BOT_SEGREDO; process.env.LOJA_SEGREDO = SEGREDO;
	igual(dados.conexaoDosPedidos()?.origem, 'env', 'o LOJA_SEGREDO do contrato também vale');
	await cl(G, 'botao', 'plj:aqui', dono);
	ok(dados.recebeAqui(G.id), 'e o dono escolhe o servidor');
	delete process.env.LOJA_URL; delete process.env.LOJA_SEGREDO;
	await _filasVazias();
	const dito = [...errosNoConsole, ...tudoGravado().split('\n')].join('\n');
	ok(!dito.includes(PIX) && !dito.includes('nova@pix.com') && !dito.includes(SEGREDO), 'nem chave Pix nem segredo no disco e no console');
	igual(publico.mensagens.length, 0, 'nada no canal público');
	ok(!errosNoConsole.filter((y) => !/SQLite is an experimental/.test(y)).length, 'nenhum erro no console', errosNoConsole.slice(0, 3));
	console.log(`\n${falhas ? `${falhas} falhas em ` : ''}${checagens} conferências${falhas ? '' : ' certas'}`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('❌ parou:', e);
	process.exit(1);
});
