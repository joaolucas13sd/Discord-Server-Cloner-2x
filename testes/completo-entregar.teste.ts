/* /entregar, a webhook dos feedbacks e o Personalizar. */
import fs from 'node:fs';
import { ChannelType, DiscordAPIError, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { BOT_ID, DONO, OUTRO, SRC, banco, botaoDe, botoesDe, campoDoModal, campos, canal, cargo, checagens, checarPainel, clicar, client, comoJson, conferir, criarServidor, falhas, igual, membro, mensagem, menusDe, novoId, ok, textos, tratarInteracao, usuarios } from './apoio/discord';

const permissoes = require(`${SRC}/permissoes`);
const { PNG } = require('pngjs');
const solido = (r: number, g: number, b: number) => {
	const p = new PNG({ width: 32, height: 32 });
	for (let k = 0; k < p.data.length; k += 4) p.data.set([r, g, b, 255], k);
	return PNG.sync.write(p);
};
const IMG = 'https://cdn.exemplo.com/';
const imagens: Record<string, Buffer> = { 'roxo.png': solido(160, 40, 220), 'verde.png': solido(20, 200, 80) };
const DELIVERY = { type: 'lines', automatic: true };
const prod = (id: string, name: string, extra: any = {}) => ({ id, name, url: `https://loja.exemplo.com/p/${id}`, description: null, category_id: null, unit_amount: 1000, compare_at_amount: null, currency: 'BRL', active: true, has_variants: false, available_quantity: 0, inventory_tracked: true, delivery: DELIVERY, images: [{ url: `${IMG}roxo.png`, position: 0 }], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...extra });
const varr = (id: string, product_id: string, name: string, extra: any = {}) => ({ id, product_id, name, unit_amount: 1000, compare_at_amount: null, currency: 'BRL', active: true, available_quantity: 5, inventory_tracked: true, delivery: DELIVERY, image: null, position: 0, description: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...extra });
const produtos = [prod('prod_a', 'Streaming Premium', { has_variants: true, delivery: null }), prod('prod_b', 'Chave de Jogo'), prod('prod_c', 'Guia Digital', { delivery: { type: 'text', automatic: true } }), prod('prod_d', 'Serviço Manual', { delivery: { type: 'text', automatic: false } }), prod('prod_e', 'Discord Nitro 1 mês')];
const variantes = [varr('var_1', 'prod_a', '1 mês'), varr('var_2', 'prod_a', '3 meses', { image: `${IMG}verde.png` })];
const estoque: Record<string, { id: string; content: string }[]> = {
	var_1: [1, 2, 3, 4].map((n) => ({ id: `stl_a${n}`, content: `conta${n}@x.com:SENHA${n}` })),
	var_2: [],
	prod_b: [{ id: 'stl_b1', content: 'CHAVE-JOGO-1' }],
	prod_c: [{ id: 'stl_c1', content: 'https://guia.exemplo.com/abc' }],
	prod_e: [{ id: 'stl_e1', content: 'NITRO-1' }],
};
const falha = { semEscrita: false, sumir: '' as string, timeoutEm: '' as string, timeoutApaga: false, devolver: false };
const escritas: { metodo: string; rota: string; corpo: any; idem: string | null }[] = [];
const fila: any[] = [];
const filaCfg = { fora: false };
globalThis.fetch = (async (url: any, op: any = {}) => {
	const u = new URL(String(url));
	const h = op.headers ?? {};
	const json = (c: any, status = 200) => new Response(JSON.stringify(c), { status, headers: { 'content-type': 'application/json' } });
	if (u.hostname === 'cdn.exemplo.com') return imagens[u.pathname.slice(1)] ? new Response(imagens[u.pathname.slice(1)] as any, { status: 200, headers: { 'content-type': 'image/png' } }) : json({}, 404);
	if (u.hostname === 'kiro.exemplo.workers.dev') {
		if (filaCfg.fora) throw new TypeError('fetch failed');
		const auth = (h.authorization ?? h.Authorization) as string;
		if (auth !== `Bearer ${'b'.repeat(40)}`) return json({ ok: false, erro: 'nao_autorizado' }, 401);
		const ult = fila.at(-1)?.seq ?? 0;
		if (u.searchParams.has('ultimas')) return json({ ok: true, itens: fila.slice(-Number(u.searchParams.get('ultimas'))), ultimo_seq: ult });
		return json({ ok: true, itens: fila.filter((x) => x.seq > Number(u.searchParams.get('depois'))).slice(0, Number(u.searchParams.get('limite') ?? 100)), ultimo_seq: ult });
	}
	if (u.hostname !== 'api.ereemby.app') throw new Error(`internet: ${u.href}`);
	const rota = u.pathname.replace('/api/v2', '');
	const metodo = op.method ?? 'GET';
	if (metodo !== 'GET') escritas.push({ metodo, rota, corpo: op.body ? JSON.parse(op.body) : null, idem: h['Idempotency-Key'] ?? null });
	let m: RegExpExecArray | null;
	if ((m = /^\/(?:products|variants)\/([^/]+)\/stock$/.exec(rota))) {
		const l = (estoque[m[1]] ??= []);
		if (metodo === 'POST') {
			if (falha.devolver) return json({}, 500);
			for (const c of JSON.parse(op.body).lines) l.push({ id: `stl_volta${l.length}`, content: c });
			return json({ items: [] }, 201);
		}
		return json({ items: l.slice(0, Number(u.searchParams.get('page_size'))), next_cursor: null });
	}
	if ((m = /^\/stock\/([^/]+)$/.exec(rota))) {
		if (metodo === 'DELETE' && falha.semEscrita) return json({ error: { code: 'missing_permission' } }, 403);
		const dono = Object.values(estoque).find((l) => l.some((x) => x.id === m![1]));
		if (metodo === 'DELETE' && falha.sumir === m[1]) {
			dono!.splice(dono!.findIndex((x) => x.id === m![1]), 1);
			return json({}, 404);
		}
		if (metodo === 'DELETE' && falha.timeoutEm === m[1]) {
			falha.timeoutEm = '';
			if (falha.timeoutApaga) dono!.splice(dono!.findIndex((x) => x.id === m![1]), 1);
			throw new TypeError('fetch failed');
		}
		if (!dono) return json({}, 404);
		if (metodo === 'DELETE') dono.splice(dono.findIndex((x) => x.id === m![1]), 1);
		return json({ id: m[1], deleted: true });
	}
	if (rota === '/store') return json({ id: 'st_1', name: 'Loja Teste', url: 'https://loja.exemplo.com', icon: null, banner_url: null, currency: 'BRL' });
	if (rota === '/products') return json({ items: produtos, next_cursor: null });
	if (rota === '/variants') return json({ items: variantes.filter((v) => !u.searchParams.get('product') || v.product_id === u.searchParams.get('product')), next_cursor: null });
	if (rota === '/categories') return json({ items: [] });
	if ((m = /^\/orders\/(.+)$/.exec(rota))) return m[1] === '4455' ? json({ id: '4455', payment_status: 'paid', updated_at: '2026-12-10T00:00:00Z', paid_at: null, amount_total: 1, customer: { email: 'secreto@x.com', discord_id: '600000000000000011' } }) : json({}, 404);
	return json({}, 404);
}) as any;
process.env.EREEMBY_API_KEY = 'chave-de-teste';
delete process.env.EREEMBY_PUBLIC_KEY;
const saidas: string[] = [];
const logOriginal = console.log;
const avisosW: string[] = [];
console.warn = (...a: any[]) => void avisosW.push(a.map(String).join(' '));

(async () => {
	fs.mkdirSync(process.env.DATA_DIR!, { recursive: true });
	console.log = (...a: any[]) => {
		saidas.push(a.map(String).join(' '));
		logOriginal(...a);
	};
	let idEmoji = 300000000000000000n;
	const remotos: any[] = [];
	await require(`${SRC}/emojis`).sincronizarIcones({ get: async () => ({ items: remotos.map((e) => ({ ...e })) }), post: async (_r: string, { body }: any) => { const e = { id: String(idEmoji++), name: body.name, animated: false }; remotos.push(e); return e; }, delete: async () => {} }, BOT_ID);
	const g = criarServidor('810000000000000001', 'Loja', OUTRO);
	const cAdm = cargo(g, novoId(), 'Adm', 10, 0n);
	const cSup = cargo(g, novoId(), 'Sup', 9, 0n);
	const donoDoBot = membro(g, DONO, []);
	const donoDoServidor = g.members.cache.get(OUTRO);
	const adm = membro(g, '600000000000000020', [cAdm]);
	const sup = membro(g, '600000000000000021', [cSup]);
	const cliente = usuarios.get('600000000000000010');
	permissoes.salvarCargosDoTipo(g.id, 'admin', [cAdm.id]);
	permissoes.salvarCargosDoTipo(g.id, 'suporte', [cSup.id]);

	// A DM de mentira
	const dm = { fechada: false, falharEdicao: false, falharTudoDepois: false, msgs: [] as any[] };
	cliente.send = async (p: any) => {
		if (dm.fechada) throw new DiscordAPIError({ code: 50007, message: 'Cannot send messages to this user' }, 50007, 403, 'POST', '/x', {});
		if (dm.falharTudoDepois && dm.msgs.length) throw new Error('Internal Server Error');
		const msg: any = { p, edit: async (q: any) => { if (dm.falharEdicao || dm.falharTudoDepois) throw new Error('Internal Server Error'); msg.p = { ...msg.p, ...q }; msg.editada = true; return msg; }, delete: async () => void dm.msgs.splice(dm.msgs.indexOf(msg), 1) };
		dm.msgs.push(msg);
		return msg;
	};
	const entregar = async (quem: any, produto: string, categoria: string, quantidade: number, para = cliente) => {
		const { tratarInteracao: tratar } = require(`${SRC}/comandos`);
		const r: any = { edicoes: [] };
		await tratar({
			isAutocomplete: () => false, isButton: () => false, isStringSelectMenu: () => false, isModalSubmit: () => false, isChannelSelectMenu: () => false, isRoleSelectMenu: () => false, isUserSelectMenu: () => false,
			isChatInputCommand: () => true, isRepliable: () => true, inCachedGuild: () => true, commandName: 'entregar', guild: g, guildId: g.id, member: quem, memberPermissions: quem.permissions, user: quem.user, client,
			options: { getSubcommand: () => null, getString: (n: string) => (n === 'produto' ? produto : categoria), getUser: () => para, getInteger: () => quantidade },
			deferReply: async (o: any) => (r.adiado = o), editReply: async (p: any) => r.edicoes.push(p), followUp: async (p: any) => r.edicoes.push(p),
		});
		r.p = r.edicoes.at(-1);
		if (r.p?.components) checarPainel(`/entregar ${produto}`, r.p);
		r.t = textos(r.p);
		r.ok = botoesDe(r.p).find((b) => b.custom_id?.startsWith('etg:confirmar'))?.custom_id;
		r.nao = botoesDe(r.p).find((b) => b.custom_id?.startsWith('etg:cancelar'))?.custom_id;
		return r;
	};
	const completar = async (quem: any, foco: string, valor: string, produto = '') => {
		let resp: any;
		await tratarInteracao({ isButton: () => false, isStringSelectMenu: () => false, isUserSelectMenu: () => false, isModalSubmit: () => false, isCommand: () => false, isAutocomplete: () => true, isRepliable: () => false, inCachedGuild: () => true, commandName: 'entregar', guild: g, guildId: g.id, member: quem, memberPermissions: quem.permissions, user: quem.user, client, options: { getFocused: () => ({ name: foco, value: valor }), getString: () => produto }, respond: async (x: any) => (resp = x) });
		return resp;
	};

	logOriginal('/entregar: quem pode');
	for (const [quem, nome] of [[donoDoServidor, 'dono do servidor'], [adm, 'administrador'], [sup, 'suporte']] as const) {
		const r = await entregar(quem, 'prod_b', 'unico', 1);
		ok(r.t.includes('não pode usar') && !r.ok, `fechado de fábrica: ${nome} não usa`);
		igual(await completar(quem, 'produto', ''), [], `fechado de fábrica: ${nome} não vê a lista`);
	}
	logOriginal('/entregar: listas');
	let l = await completar(donoDoBot, 'produto', '');
	igual(l.length, 5, 'produtos: todos');
	ok(l.every((x: any) => x.name.length <= 100 && x.value.length <= 100), 'produtos: nos limites');
	igual((await completar(donoDoBot, 'produto', 'STREAM'))[0].value, 'prod_a', 'produtos: busca pelo nome');
	l = await completar(donoDoBot, 'categoria', '', 'prod_a');
	igual(l.map((x: any) => x.value), ['var_1', 'var_2'], 'categorias: as do produto');
	ok(l[0].name.includes('5 em estoque'), 'categorias: com o estoque');
	igual((await completar(donoDoBot, 'categoria', '', 'prod_b'))[0].value, 'unico', 'categoria: produto único');
	igual(await completar(donoDoBot, 'categoria', '', ''), [], 'categoria: sem produto, vazio');

	logOriginal('/entregar: confirmação');
	let r = await entregar(donoDoBot, 'prod_a', 'var_1', 2);
	ok(r.adiado.flags === MessageFlags.Ephemeral && r.ok && r.t.includes('Streaming Premium | 1 mês') && r.t.includes('**Quantidade:** 2'), 'confirmação: só para quem pediu, com o resumo', r.t);
	ok(!/SENHA|@x\.com/.test(JSON.stringify(r.edicoes)), 'confirmação: não mostra o conteúdo');
	igual([escritas.length, dm.msgs.length], [0, 0], 'antes de confirmar: nada sai');
	const quemMenu = menusDe(r.p).find((x) => x.custom_id.startsWith('etg:quem'));
	ok(quemMenu, 'o dono do bot vê quem pode entregar');
	const outroToca = await clicar(g, 'botao', r.ok, adm);
	ok(outroToca.texto.includes('não pode usar') && !escritas.length, 'outra pessoa não confirma');
	let c = await clicar(g, 'botao', r.ok, donoDoBot);
	ok(textos(c.ultimo).includes('Entreguei **2×'), 'entregou 2', textos(c.ultimo));
	igual(escritas.map((e) => `${e.metodo} ${e.rota}`), ['DELETE /stock/stl_a1', 'DELETE /stock/stl_a2'], 'tirou as duas primeiras da fila');
	igual(estoque.var_1.length, 2, 'sobraram duas');
	const dmT = textos(dm.msgs[0].p);
	ok(dm.msgs.length === 1 && dmT.includes('conta1@x.com:SENHA1') && dmT.includes('conta2@x.com:SENHA2') && dmT.includes('Loja Teste') && dmT.includes('Streaming Premium | 1 mês'), 'DM com as duas unidades', dmT);
	checarPainel('DM da entrega', { ...dm.msgs[0].p, flags: MessageFlags.IsComponentsV2 });
	const corDm = dm.msgs[0].p.components[0].toJSON().accent_color;
	ok(((corDm >> 16) & 255) > 120 && (corDm & 255) > 150 && ((corDm >> 8) & 255) < 90, `DM: cor do banner (roxo): ${corDm?.toString(16)}`);
	ok(!/SENHA/.test(comoJson(c.ultimo)), 'a resposta para a equipe não mostra o conteúdo');
	c = await clicar(g, 'botao', r.ok, donoDoBot);
	ok(textos(c.ultimo).includes('não vale mais') && escritas.length === 2, 'segundo toque: não entrega de novo');

	logOriginal('/entregar: liberar a equipe');
	r = await entregar(donoDoBot, 'prod_a', 'var_1', 1);
	const menu = menusDe(r.p)[0].custom_id;
	await clicar(g, 'lista', menu, donoDoBot, { values: ['admins'] });
	r = await entregar(adm, 'Streaming Premium', '1 mês', 1);
	ok(r.ok && !menusDe(r.p).length, 'administrador liberado (nome escrito à mão também vale), sem ver o menu do dono', r.t);
	const tenta = await clicar(g, 'lista', r.ok.replace('confirmar', 'quem'), adm, { values: ['suporte'] });
	void tenta;
	ok(!(await entregar(sup, 'prod_a', 'var_1', 1)).ok, 'administrador não libera o suporte; suporte continua de fora');
	c = await clicar(g, 'botao', r.nao, adm);
	ok(textos(c.ultimo).includes('cancelada') && estoque.var_1.length === 2, 'cancelar: nada sai');

	logOriginal('/entregar: recusas');
	const recusa = async (p: string, cat: string, n: number, trecho: string, para?: any) => {
		const x = await entregar(donoDoBot, p, cat, n, para);
		ok(!x.ok && x.t.includes(trecho), `recusa ${p}/${cat}: ${trecho}`, x.t);
	};
	await recusa('prod_a', 'var_1', 3, 'têm **2** unidades');
	await recusa('prod_a', 'var_2', 1, 'sem estoque');
	await recusa('prod_a', 'xyz', 1, 'Não achei essa categoria');
	await recusa('xyz', 'unico', 1, 'Não achei esse produto');
	await recusa('prod_d', 'unico', 1, 'entrega manual');
	await recusa('prod_b', 'unico', 1, 'bot', { ...cliente, bot: true });
	const nitro = await entregar(donoDoBot, 'prod_e', 'unico', 1);
	ok(nitro.ok && nitro.t.includes('por sua conta e risco'), 'produto barrado: avisa, mas deixa');

	logOriginal('/entregar: falhas');
	const zerar = () => { dm.msgs.length = 0; escritas.length = 0; };
	const faz = async (p: string, cat: string, n: number) => { zerar(); const x = await entregar(donoDoBot, p, cat, n); return clicar(g, 'botao', x.ok, donoDoBot); };
	dm.fechada = true;
	c = await faz('prod_b', 'unico', 1);
	ok(textos(c.ultimo).includes('está fechada') && !escritas.length && estoque.prod_b.length === 1, 'DM fechada: nada sai do estoque');
	dm.fechada = false;
	falha.semEscrita = true;
	c = await faz('prod_b', 'unico', 1);
	ok(textos(c.ultimo).includes('stock:write') && !dm.msgs.length && estoque.prod_b.length === 1, 'chave sem stock:write: explica e apaga o aviso da DM', textos(c.ultimo));
	falha.semEscrita = false;
	dm.falharTudoDepois = true;
	c = await faz('prod_b', 'unico', 1);
	ok(textos(c.ultimo).includes('voltaram para o estoque') && estoque.prod_b[0]?.content === 'CHAVE-JOGO-1' && !!escritas.find((e) => e.metodo === 'POST')?.idem, 'DM falhou no fim: devolve ao estoque', textos(c.ultimo));
	falha.devolver = true;
	c = await faz('prod_b', 'unico', 1);
	ok(c.ultimo.files?.length === 1 && c.ultimo.files[0].attachment.toString() === 'CHAVE-JOGO-1' && textos(c.ultimo).includes('guarde agora'), 'nem devolver: a equipe recebe o arquivo');
	falha.devolver = false;
	dm.falharTudoDepois = false;
	estoque.prod_b.push({ id: 'stl_b5', content: 'K5' }, { id: 'stl_b6', content: 'K6' });
	dm.falharEdicao = true;
	c = await faz('prod_b', 'unico', 1);
	ok(dm.msgs.length === 1 && textos(dm.msgs[0].p).includes('K5'), 'edição recusada: manda outra mensagem e apaga a primeira');
	dm.falharEdicao = false;
	estoque.var_1 = [{ id: 'stl_1', content: 'V1' }, { id: 'stl_2', content: 'V2' }, { id: 'stl_3', content: 'V3' }];
	falha.sumir = 'stl_1';
	c = await faz('prod_a', 'var_1', 2);
	ok(textos(dm.msgs[0].p).includes('V2') && textos(dm.msgs[0].p).includes('V3') && !textos(dm.msgs[0].p).includes('V1'), 'vendida no meio: pega a próxima');
	falha.sumir = '';
	estoque.var_1 = [{ id: 'stl_7', content: 'V7' }, { id: 'stl_8', content: 'V8' }];
	falha.timeoutEm = 'stl_7';
	falha.timeoutApaga = false;
	c = await faz('prod_a', 'var_1', 1);
	ok(textos(dm.msgs[0].p).includes('V7') && estoque.var_1.length === 1, 'sem resposta, mas a linha ainda estava lá: tenta de novo');
	falha.timeoutEm = 'stl_8';
	falha.timeoutApaga = true;
	c = await faz('prod_a', 'var_1', 1);
	ok(!dm.msgs.length && textos(c.ultimo).includes('`stl_8`') && !comoJson(c.ultimo).includes('V8'), 'sem resposta e a linha sumiu: não manda e diz qual conferir', textos(c.ultimo));

	logOriginal('/entregar: conteúdo');
	c = await faz('prod_c', 'unico', 5);
	ok(textos(dm.msgs[0].p).includes('guia.exemplo.com') && !escritas.length, 'conteúdo único: vai uma vez, sem mexer no estoque');
	estoque.var_1 = Array.from({ length: 25 }, (_, k) => ({ id: `stl_g${k}`, content: `${'z'.repeat(300)}${k}` }));
	c = await faz('prod_a', 'var_1', 25);
	ok(dm.msgs[0].p.files.length === 1 && dm.msgs[0].p.files[0].attachment.toString().split('\n').length === 25 && comoJson(dm.msgs[0].p).includes('attachment://entrega.txt'), 'entrega grande: vai num arquivo');
	checarPainel('DM com arquivo', { ...dm.msgs[0].p, files: dm.msgs[0].p.files, flags: MessageFlags.IsComponentsV2 });
	const guardado = JSON.stringify(banco.dadosDoServidor(g.id)) + saidas.join('\n') + avisosW.join('\n');
	ok(!/SENHA|CHAVE-JOGO|V7|zzz|guia\.exemplo/.test(guardado) && guardado.includes('Streaming Premium'), 'histórico e console: sem o conteúdo entregue');

	// ---------- Webhook ----------
	logOriginal('Feedbacks pelo webhook');
	const canalAv = require(`${SRC}/avaliacoes/canal`);
	const dadosAv = require(`${SRC}/avaliacoes/dados`);
	const wh = require(`${SRC}/avaliacoes/webhook`);
	const cFeed = canal(g, novoId(), 'feedbacks', ChannelType.GuildText);
	const ev = (seq: number, extra: any = {}) => ({ seq, recebida_em: new Date().toISOString(), id: String(1000 + seq), nota: 5, comentario: `Ótimo ${seq}`, opcoes: [], imagens: [], anonima: false, aprovada: true, produto_id: 'prod_a', variante_id: 'var_2', produto_nome: 'Streaming Premium', variante_nome: '3 meses', imagem: null, pedido_id: '4455', criada_em: new Date().toISOString(), ...extra });
	igual(canalAv.fonteDosFeedbacks(), null, 'sem chave e sem API: sem fonte');
	process.env.KIRO_API_URL = 'https://kiro.exemplo.workers.dev';
	process.env.KIRO_API_SEGREDO = 'b'.repeat(40);
	igual([canalAv.fonteDosFeedbacks(), wh.enderecoDoWebhook()], ['webhook', 'https://kiro.exemplo.workers.dev/v1/ereemby/webhook'], 'com a API: webhook');
	fila.push(ev(1), ev(2));
	await clicar(g, 'canais', 'avs:canal', donoDoServidor, { values: [cFeed.id] });
	c = await clicar(g, 'botao', 'avs:abrir', donoDoServidor);
	checarPainel('feedbacks (webhook)', c.ultimo);
	ok(textos(c.ultimo).includes('/v1/ereemby/webhook') && !botaoDe(c.ultimo, 'avs:chave') && botaoDe(c.ultimo, 'avs:ligar')?.disabled === false, 'painel: mostra o endereço, sem pedir a pk_');
	ok(!comoJson(c.ultimo).includes('bbbbbbbb'), 'painel: sem o segredo');
	await clicar(g, 'botao', 'avs:ligar', donoDoServidor);
	igual(dadosAv.lerAvaliacoesDoServidor(g.id).ativo, true, 'liga');
	igual(dadosAv.visualDe(dadosAv.lerAvaliacoesDoServidor(g.id)).topo, 'feedback', 'o banner de feedback vem ligado');
	c = await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['produto'] });
	checarPainel('personalizar (banner do produto)', c.ultimo);
	ok(textos(c.ultimo).includes('Os próximos feedbacks saem com: **Banner do produto**') && !/avs:pers:cor|Cor da barra/.test(comoJson(c.ultimo)), 'escolhe o topo; não há escolha de cor');
	igual([await canalAv.verificarAvaliacoes(client), cFeed.mensagens.length], [0, 0], 'as que já estavam na fila não são postadas');
	fila.push(ev(3), ev(4, { aprovada: false }), ev(5, { anonima: true }), ev(6, { produto_id: 'prod_sumiu', variante_id: null, variante_nome: null, produto_nome: 'Produto Antigo', imagem: `${IMG}verde.png`, pedido_id: '999' }));
	igual(await canalAv.verificarAvaliacoes(client), 3, 'três aprovadas tratadas');
	igual(cFeed.mensagens.length, 3, 'três postadas (a não aprovada não)');
	const corDe = (m: any) => m.p.components[0].toJSON().accent_color;
	const verde = (x: number) => ((x >> 8) & 255) > 150 && ((x >> 16) & 255) < 90;
	ok(textos(cFeed.mensagens[0].p).includes('**Cliente Dois** avaliou **') && comoJson(cFeed.mensagens[0].p).includes('Streaming Premium | 3 meses'), 'nome do Discord ligado no pedido, loja e produto', textos(cFeed.mensagens[0].p));
	ok(cFeed.mensagens.every((m: any) => corDe(m) === 0x7204bf), 'cor da barra: sempre a da marca');
	ok(textos(cFeed.mensagens[1].p).includes('Cliente anônimo') && !textos(cFeed.mensagens[1].p).includes('Cliente Dois'), 'anônima: sem o nome');
	ok(comoJson(cFeed.mensagens[2].p).includes('Produto Antigo') && textos(cFeed.mensagens[2].p).includes('Cliente da loja') && comoJson(cFeed.mensagens[2].p).includes('verde.png'), 'fora do catálogo: nome e imagem da compra');
	ok(!JSON.stringify(cFeed.mensagens.map((m: any) => comoJson(m.p))).includes('secreto@'), 'posts: sem e-mail');
	igual([await canalAv.verificarAvaliacoes(client), cFeed.mensagens.length], [0, 3], 'não repete');
	fila.push(ev(7));
	cFeed.falharEnvio = new Error('Internal Server Error');
	await canalAv.verificarAvaliacoes(client);
	const lidaDaFila = () => banco.verModulo(banco.GLOBAL, 'avaliacoes_site_leitura');
	const passouOTempo = () => banco.mudarModulo(banco.GLOBAL, 'avaliacoes_site_leitura', () => ({}), (l: any) => l.pendentes.forEach((p: any) => (p.proxima = 0)));
	igual([lidaDaFila().seqWebhook, lidaDaFila().pendentes.map((p: any) => p.seq)], [7, [7]], 'erro ao postar: a fila anda e a avaliação fica guardada para tentar de novo');
	cFeed.falharEnvio = null;
	await canalAv.verificarAvaliacoes(client);
	igual(cFeed.mensagens.length, 3, 'antes da hora dela, não insiste');
	passouOTempo();
	await canalAv.verificarAvaliacoes(client);
	igual([cFeed.mensagens.length, lidaDaFila().pendentes.length], [4, 0], 'na hora dela, posta');
	filaCfg.fora = true;
	await canalAv.verificarAvaliacoes(client);
	ok(canalAv.erroDaLeituraAtual(), 'API fora: o painel fica sabendo');
	filaCfg.fora = false;
	canalAv._esquecerPausa();
	const ult = await canalAv.postarUltimas(g, 5);
	igual([ult.postadas, ult.erro], [2, null], 'postar as últimas: só as que faltavam');

	// ---------- Personalizar ----------
	logOriginal('Personalizar');
	const previa = async () => { const x = await clicar(g, 'botao', 'avs:previa', donoDoServidor); return x.followUps[0]; };
	c = await clicar(g, 'botao', 'avs:pers', donoDoServidor);
	checarPainel('personalizar', c.ultimo);
	c = await clicar(g, 'botao', 'avs:pers:formato', donoDoServidor);
	checarPainel('personalizar (sem embed)', c.ultimo);
	ok(textos(c.ultimo).includes('sem embed'), 'sem embed');
	let f = await previa();
	const tipos = (x: any) => x.components.map((y: any) => (y.toJSON ? y.toJSON() : y).type);
	ok(!tipos(f).includes(17) && tipos(f).includes(12) && tipos(f).includes(9), 'sem embed: tudo solto na mensagem', tipos(f));
	fila.push(ev(8));
	await canalAv.verificarAvaliacoes(client);
	ok(!tipos(cFeed.mensagens.at(-1).p).includes(17), 'sem embed também no canal');
	await clicar(g, 'botao', 'avs:pers:formato', donoDoServidor);
	c = await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['nenhum'] });
	await clicar(g, 'botao', 'avs:pers:divisores', donoDoServidor);
	f = await previa();
	ok(!/"type":(12|14)\b/.test(comoJson(f)) && f.components[1].toJSON().accent_color === 0x7204bf, 'sem banner e sem linhas; a cor continua a da marca');
	c = await clicar(g, 'botao', 'avs:pers:textos', donoDoServidor);
	const mj = c.modal.toJSON();
	igual(mj.components.length, 5, 'formulário dos textos: cinco campos');
	ok(mj.components.every((x: any) => x.label.length <= 45 && (x.description ?? '').length <= 100 && (x.component.placeholder ?? '').length <= 100), 'formulário: nos limites');
	const padrao = dadosAv.PADRAO_TEXTOS_FEEDBACKS;
	igual(campoDoModal(c.modal, 'cabecalho'), padrao.cabecalho, 'formulário: com o texto atual');
	c = await clicar(g, 'modal', 'avs:m:textos', donoDoServidor, { campos: { ...padrao, cabecalho: '{cliente} deu {nota}/5 {nada}', extra: 'Obrigado pela preferência!', rodape: '' } });
	ok(textos(c.ultimo).includes('não conheço `{nada}`'), 'variável desconhecida: avisa');
	let tp = textos(await previa());
	ok(tp.includes('**Cliente Dois** deu 5/5 {nada}') && tp.includes('Obrigado pela preferência!') && !tp.includes('Produto:'), 'textos editados', tp);
	const msgAv = require(`${SRC}/avaliacoes/mensagem`);
	const base: any = { id: 'x', produtoId: null, varianteId: null, nota: 5, comentario: '{loja} '.repeat(10) + '*a*'.repeat(600), anonima: false, autor: { nome: 'A'.repeat(80), avatar: null }, imagens: Array.from({ length: 10 }, (_, k) => `${IMG}${'k'.repeat(80)}${k}.png`), opinioes: Array(10).fill('Entrega rápida demais'), resposta: '_r_'.repeat(400), criadaEm: Date.now() };
	for (const [nome, tx] of [['padrão', padrao], ['gigante', { cabecalho: '{produto}{coracoes}'.repeat(20), comentario: '{comentario}{comentario}', resposta: '{loja}'.repeat(60), rodape: 'x'.repeat(400), extra: 'y'.repeat(400) }], ['compridos', { cabecalho: 'x'.repeat(400), comentario: 'y'.repeat(300) + '{comentario}', resposta: 'z'.repeat(400), rodape: 'x'.repeat(400), extra: 'y'.repeat(400) }]] as any) {
		const m = msgAv.mensagemDaAvaliacao(base, { catalogo: undefined, loja: { nome: 'L', icone: null, url: null } }, { mostrarFotos: true, mostrarCliente: true, visual: { textos: tx } });
		const soma = [...comoJson(m).matchAll(/"content":"((?:[^"\\]|\\.)*)"/g)].reduce((n: number, x: any) => n + JSON.parse(`"${x[1]}"`).length, 0);
		ok(soma <= 4000, `textos ${nome}: ${soma} caracteres`);
		if (nome === 'padrão') ok(comoJson(m).includes('{loja}'), 'variável escrita pelo cliente não é trocada');
	}
	const vazia = msgAv.mensagemDaAvaliacao({ ...base, comentario: null, imagens: [], opinioes: [], resposta: null }, { catalogo: undefined, loja: null }, { mostrarFotos: true, mostrarCliente: true, visual: { textos: { cabecalho: '', comentario: '', resposta: '', rodape: '', extra: '' } } });
	ok(textos(vazia).length > 0, 'tudo apagado: não sai vazia');
	const antesDoSim = JSON.stringify(dadosAv.lerAvaliacoesDoServidor(g.id).visual);
	c = await clicar(g, 'botao', 'avs:pers:restaurar', donoDoServidor);
	checarPainel('restaurar o visual: confirmar', c.ultimo);
	igual(JSON.stringify(dadosAv.lerAvaliacoesDoServidor(g.id).visual), antesDoSim, 'restaurar: primeiro pergunta');
	c = await clicar(g, 'botao', 'avs:pers:restaurarsim', donoDoServidor);
	igual(dadosAv.visualDe(dadosAv.lerAvaliacoesDoServidor(g.id)), dadosAv.padraoVisual(), 'restaurar: volta ao de fábrica');

	// ---------- A arte de feedback ----------
	logOriginal('A arte de feedback');
	const arte = require(`${SRC}/avaliacoes/arte`);
	const jpg = require('jpeg-js');
	const abrir = (b: Buffer) => jpg.decode(b, { useTArray: true });
	const dif = (x: any, y: any, [x0, y0, x1, y1]: number[]) => {
		let n = 0;
		for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) { const i = (py * x.width + px) * 4; if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 90) n++; }
		return n;
	};
	const amarelo = (x: any, [x0, y0, x1, y1]: number[]) => {
		let n = 0;
		for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) { const i = (py * x.width + px) * 4; if (x.data[i] > 220 && x.data[i + 1] > 180 && x.data[i + 2] < 120) n++; }
		return n;
	};
	const dArte = { nome: 'Ana', nota: 5, produto: 'Conta', comentario: 'Muito bom', criadaEm: Date.UTC(2026, 11, 18, 2) };
	const cheia = await arte.desenharArte(dArte);
	const imCheia = abrir(cheia.imagem);
	igual([imCheia.width, imCheia.height, cheia.nomeInteiro, cheia.comentarioInteiro], [1400, 1116, true, true], 'arte: 1400 × 1116, com tudo dentro');
	const limites = [80, 198, 337, 492, 662, 840];
	for (const nota of [1, 2, 3, 4, 5]) {
		const im = abrir((await arte.desenharArte({ ...dArte, nota })).imagem);
		const acesas = limites.slice(0, 5).map((x, k) => amarelo(im, [x, 490, limites[k + 1], 654]) > 800);
		igual(acesas, [1, 2, 3, 4, 5].map((k) => k <= nota), `nota ${nota}: ${nota} estrela(s) acesa(s)`);
		ok(nota === 5 || dif(im, imCheia, [1090, 840, 1300, 960]) > 200, `nota ${nota}: o número muda`);
		igual(dif(im, imCheia, [850, 120, 1340, 780]), 0, `nota ${nota}: o Kiro não muda`);
	}
	ok(dif(abrir((await arte.desenharArte({ ...dArte, criadaEm: dArte.criadaEm + 6 * 3600_000 })).imagem), imCheia, [66, 465, 520, 500]) > 50, 'a data é a de Brasília (2 h UTC do dia 18 ainda é dia 17)');
	const grande = await arte.desenharArte({ ...dArte, comentario: 'palavra '.repeat(200) });
	igual([grande.nomeInteiro, grande.comentarioInteiro], [true, false], 'comentário enorme: avisa que não coube');
	const seguidas = await arte.desenharArte({ ...dArte, nome: 'W'.repeat(80), produto: 'M'.repeat(200), comentario: 'x'.repeat(1300) });
	igual([seguidas.nomeInteiro, seguidas.comentarioInteiro], [false, false], 'palavras sem fim: cortadas, e avisa');
	igual(dif(abrir(seguidas.imagem), imCheia, [850, 120, 1340, 780]), 1 * dif(abrir(seguidas.imagem), imCheia, [850, 655, 930, 780]), 'nada encosta no rosto do Kiro');
	ok(dif(abrir(seguidas.imagem), imCheia, [716, 392, 842, 500]) === 0, 'nome comprido: não passa do selo');
	igual(dif(abrir(seguidas.imagem), imCheia, [1080, 800, 1400, 1116]), 0, 'produto e comentário: não encostam na nota');
	igual(dif(abrir(seguidas.imagem), imCheia, [0, 990, 1400, 1116]), 0, 'nem saem do painel');
	const jp = await arte.desenharArte({ ...dArte, nome: 'たろう', comentario: 'とても良い' });
	igual([jp.nomeInteiro, jp.comentarioInteiro], [false, false], 'letras que a fonte não tem: avisa');
	igual([(await arte.desenharArte({ ...dArte, comentario: 'Top 😍' })).comentarioInteiro, (await arte.desenharArte({ ...dArte, comentario: '😍😍' })).comentarioInteiro, (await arte.desenharArte({ ...dArte, comentario: null })).comentarioInteiro], [true, false, true], 'emoji: sai da imagem; só emoji: vai escrito');

	const ultimoPost = () => cFeed.mensagens.at(-1);
	const nomeArte = 'feedback.jpg';
	{
		fila.push(ev(19));
		await canalAv.verificarAvaliacoes(client);
		const p = ultimoPost().p;
		const jb = p.components[0].toJSON();
		igual([p.files.length, p.files[0].name, jb.components[0].items[0].media.url, jb.components.map((x: any) => x.type)], [1, 'feedback-banner.gif', 'attachment://feedback-banner.gif', [12, 14, 9, 14, 10, 14, 1]], 'de fábrica: banner, nota com a foto, comentário e botão');
		igual(p.files[0].attachment.subarray(0, 6).toString(), 'GIF89a', 'o banner com brilho é um GIF');
		await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['parado'] });
		igual((await previa()).files[0].name, 'feedback-banner.png', 'parado: o PNG original');
		await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['xx'] });
		igual(dadosAv.visualDe(dadosAv.lerAvaliacoesDoServidor(g.id)).topo, 'parado', 'valor estranho no menu: nada muda');
		await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['arte'] });
	}
	fila.push(ev(20));
	await canalAv.verificarAvaliacoes(client);
	let post = ultimoPost();
	let j = post.p.components[0].toJSON();
	igual([post.p.files.length, post.p.files[0].name, j.components[0].items[0].media.url, j.accent_color], [1, nomeArte, `attachment://${nomeArte}`, 0x7204bf], 'post: a arte anexada, com a barra roxa');
	igual(abrir(post.p.files[0].attachment).width, 1400, 'post: a imagem abre');
	ok(/Cliente Dois.*5 estrelas para Streaming Premium/.test(j.components[0].items[0].description) && j.components[0].items[0].description.length <= 1024, 'post: a descrição da imagem diz tudo', j.components[0].items[0].description);
	ok(!textos(post.p).includes('avaliou **') && !textos(post.p).includes('> '), 'post: sem repetir em texto o que está na arte', textos(post.p));
	ok(comoJson(post.p).includes('VER PRODUTO') && !comoJson(post.p).includes('verde.png'), 'post: com o botão e sem o banner');
	fila.push(ev(21, { comentario: 'Comentário comprido demais para a imagem. '.repeat(25) }));
	await canalAv.verificarAvaliacoes(client);
	post = ultimoPost();
	ok(post.p.files.length === 1 && textos(post.p).includes('> Comentário comprido') && !textos(post.p).includes('avaliou **'), 'comentário que não coube: inteiro no texto', textos(post.p).slice(0, 200));

	// Editado no painel: o que a pessoa escreveu continua embaixo
	await clicar(g, 'modal', 'avs:m:textos', donoDoServidor, { campos: { ...padrao, cabecalho: 'Valeu, {cliente}!', extra: 'Volte sempre' } });
	fila.push(ev(22));
	await canalAv.verificarAvaliacoes(client);
	ok(textos(ultimoPost().p).includes('Valeu, **Cliente Dois**!') && textos(ultimoPost().p).includes('Volte sempre'), 'cabeçalho editado: aparece embaixo da arte');
	await clicar(g, 'botao', 'avs:pers:restaurarsim', donoDoServidor);
	c = await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['arte'] });

	// Quem avaliou escondido: o nome não vai na imagem nem na descrição
	await clicar(g, 'botao', 'avs:cliente', donoDoServidor);
	fila.push(ev(23));
	await canalAv.verificarAvaliacoes(client);
	ok(!comoJson(ultimoPost().p.components[0]).includes('Cliente Dois') && comoJson(ultimoPost().p.components[0]).includes('Feedback de Cliente da loja'), 'quem avaliou escondido: sem o nome');
	igual(dif(abrir(ultimoPost().p.files[0].attachment), abrir((await arte.desenharArte({ ...dArte, nome: 'Cliente da loja' })).imagem), [60, 395, 700, 465]), 0, 'quem avaliou escondido: a imagem também não mostra o nome');
	await clicar(g, 'botao', 'avs:cliente', donoDoServidor);
	const duas = await Promise.all([arte.arteDaAvaliacao(dArte), arte.arteDaAvaliacao({ ...dArte, nome: 'Cliente da loja' })]);
	ok(dif(abrir(duas[0].imagem), abrir(duas[1].imagem), [60, 395, 700, 465]) > 200, 'ao mesmo tempo, com e sem o nome: cada um com a sua imagem');

	// Painel, prévia e as já postadas
	c = await clicar(g, 'botao', 'avs:pers', donoDoServidor);
	checarPainel('personalizar (com a arte)', c.ultimo);
	ok(textos(c.ultimo).includes('Com a arte, o cabeçalho') && /"value":"arte"[^}]*"default":true/.test(comoJson(c.ultimo)), 'painel: a arte escolhida no menu');
	f = await previa();
	igual([f.files.length, f.files[0].name], [1, nomeArte], 'prévia: com a arte');
	c = await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['nenhum'] });
	c = await clicar(g, 'botao', 'avs:pers:atualizar', donoDoServidor);
	ok(textos(c.ultimo).includes('no canal') && ultimoPost().p.files.length === 0 && Array.isArray(ultimoPost().p.attachments) && !ultimoPost().p.attachments.length && textos(ultimoPost().p).includes('avaliou **'), 'atualizar sem a arte: a imagem sai e o texto volta', textos(c.ultimo).slice(0, 300));
	c = await clicar(g, 'lista', 'avs:pers:topo', donoDoServidor, { values: ['arte'] });
	await clicar(g, 'botao', 'avs:pers:atualizar', donoDoServidor);
	ok(ultimoPost().p.files.length === 1 && !textos(ultimoPost().p).includes('avaliou **'), 'atualizar com a arte: as já postadas ganham a imagem');

	// Sem "Anexar arquivos" no canal, ou com o fundo sumido: sai em texto, e nada para
	const permsAntes = cFeed.permissionsFor;
	const semAnexar = (p: any) => ({ ...p, has: (x: any) => (x === 'AttachFiles' || x === PermissionFlagsBits.AttachFiles ? false : p.has(x)), missing: (l: any) => [...p.missing(l), ...[l].flat().filter((x: any) => x === 'AttachFiles' || x === PermissionFlagsBits.AttachFiles)] });
	cFeed.permissionsFor = (...a: any[]) => semAnexar(permsAntes.apply(cFeed, a));
	fila.push(ev(24));
	await canalAv.verificarAvaliacoes(client);
	ok(ultimoPost().p.files.length === 0 && textos(ultimoPost().p).includes('avaliou **'), 'sem poder anexar: o feedback sai em texto');
	c = await clicar(g, 'botao', 'avs:pers', donoDoServidor);
	ok(textos(c.ultimo).includes('Anexar arquivos'), 'e o painel avisa');
	cFeed.permissionsFor = permsAntes;
	const fsNode = require('node:fs');
	const lerAntes = fsNode.promises.readFile;
	fsNode.promises.readFile = async (p: any, ...r: any[]) => { if (String(p).includes('fundo.png')) throw new Error('sumiu'); return lerAntes(p, ...r); };
	fila.push(ev(25));
	await canalAv.verificarAvaliacoes(client);
	fsNode.promises.readFile = lerAntes;
	ok(ultimoPost().p.files[0].name === 'feedback-banner.gif' && textos(ultimoPost().p).includes('avaliou **'), 'a arte falhou: sai com o banner de feedback');

	// Contas e atualizações: a cor do arquivo
	const { corDoArquivo } = require(`${SRC}/loja/cor-da-capa`);
	ok(verde(await corDoArquivo(imagens['verde.png'])), 'corDoArquivo: a cor principal');
	igual([await corDoArquivo(Buffer.from('x')), await corDoArquivo('/nao/existe.png')], [null, null], 'corDoArquivo: sem imagem, null');

	logOriginal(`  (${checagens} conferências)`);
	logOriginal(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	logOriginal('ERRO', e);
	process.exit(1);
});
