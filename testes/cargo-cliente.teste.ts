/* O cargo 👑 Cliente: dado só com uma compra paga conferida na loja e no site, pendente para quem está fora, tirado quando todas são devolvidas. */
import fs from 'node:fs';
import { ChannelType, HORA, MINUTO, andar, cl, entregaNova, iso, loja, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, foraDoAr, idsDe, igual, membro, novoId, ok, usuario } from './apoio/discord';

const cc = require(`${SRC}/clientes/cargo`), dados = require(`${SRC}/clientes/cargo-dados`), rodada = require(`${SRC}/clientes/cargo-rodada`);
const api = require(`${SRC}/clientes/api`), vendas = require(`${SRC}/vendas/vendas`), eventos = require(`${SRC}/membros/eventos`);
const { lerVendas } = require(`${SRC}/vendas/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { _paraTestar } = require(`${SRC}/util/baixar`);
Object.assign(api.ritmo, { entreTentativas: 1, maiorEspera: 2, depoisDeCair: 0, repetida: 0 });
_paraTestar({ procurar: async () => [{ address: '203.0.113.9', family: 4 }] });

// ---------- A API de clientes do site e a lista de pedidos da loja ----------
const contas: Record<string, { nome: string; pedidos: any[] }> = {};
const rdn = { fora: false };
/** O site ignora o filtro e devolve as entregas de outro pedido. */
let entregasTrocadas: any[] | null = null;
const json = (st: number, c: any) => new Response(JSON.stringify(c), { status: st, headers: { 'content-type': 'application/json' } });
const deSempre = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	if (url.hostname === 'contas.exemplo.com') {
		if (rdn.fora) throw foraDoAr();
		const m = /customers\/(\d+)(\/orders)?$/.exec(url.pathname);
		const c = m && contas[m[1]];
		if (!c) return json(404, { error: 'not_found' });
		return m[2] ? json(200, { orders: c.pedidos, next_cursor: null }) : json(200, { customer: { discord_id: m[1], name: c.nome, email: `${c.nome.toLowerCase()}@exemplo.com`, connected_at: iso() } });
	}
	if (entregasTrocadas && url.pathname.endsWith('/entrega/lista')) return json(200, { entregas: entregasTrocadas });
	if (url.hostname === 'api.ereemby.app' && url.pathname === '/api/v2/orders') {
		if (loja.fora) throw foraDoAr();
		const q = url.searchParams;
		const [estados, dono, depois] = [q.get('payment_status')!.split(','), q.get('discord_id'), Date.parse(q.get('updated_after') ?? '')];
		return json(200, { items: [...loja.pedidos.values()].filter((p) => estados.includes(p.payment_status) && (!dono || p.customer.discord_id === dono) && !(Date.parse(p.updated_at) <= depois)), next_cursor: null });
	}
	return deSempre(u, init);
}) as any;
let n = 0;
/** Um pedido na loja. */
const compra = (dono: string | null, estado = 'paid', mais: any = {}) => {
	const id = `ord_C${++n}`;
	loja.pedidos.set(id, { id, payment_status: estado, paid_at: estado === 'pending' ? null : iso(), updated_at: iso(), amount_total: 1500, currency: 'BRL', customer: { discord_id: dono, email: `dono${n}@exemplo.com` }, line_items: [], ...mais });
	return id;
};
const mudar = (id: string, estado: string) => Object.assign(loja.pedidos.get(id), { payment_status: estado, updated_at: iso() });
const paga = (id: string) => {
	const p = loja.pedidos.get(id);
	return { id, pagoEm: Date.parse(p.paid_at), total: p.amount_total, moeda: 'BRL', metodo: 'pix', itens: [], cliente: { discordId: p.customer.discord_id, nome: null } };
};
const avisar = (tipo: string, discord_id: any, pedido: string | null) => site.avisosDeCompra.push({ id: `ccl_${++n}`, tipo, em: iso(), discord_id, pedido: pedido && { id: pedido } });

conferir('cargo de cliente', async () => {
	const G = criarServidor('770000000000000031', 'Rei dos Nitros', DONO);
	const cCliente = cargo(G, novoId(), '👑 Cliente', 3, 0n), cAdm = cargo(G, novoId(), 'Administração', 4, 0n);
	const chefe = membro(G, novoId(), [cAdm]);
	require(`${SRC}/permissoes`).salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);
	Object.assign(process.env, { RDN_API_URL: 'https://contas.exemplo.com', RDN_API_KEY: 'credencial-de-mentira-01' });
	require(`${SRC}/clientes/dados`).mudarIntegracao((d: any) => Object.assign(d, { ativo: true, guildId: G.id }));
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p)));
	const tem = (m: any) => m.roles.cache.has(cCliente.id);
	const novo = (mais: any[] = []) => membro(G, novoId(), mais);
	const rodar = () => rodada.rodadaDoCargo(client);
	const p = (m: any) => dados.verPessoa(G.id, m.id);
	const comprar = (id: string) => vendas.depoisDaCompra(G, paga(id));

	// ---------- Sem cargo escolhido ----------
	const ana = novo();
	const a1 = compra(ana.id);
	await comprar(a1);
	await eventos.aoEntrar(ana);
	ok(!p(ana) && cc.naFilaDoCargo(G.id) === 0, 'sem cargo escolhido, nada acontece');
	vendas.mudarPosCompra(G.id, (c: any) => (c.cargoId = cCliente.id));

	// ---------- Compra aprovada ----------
	contas[ana.id] = { nome: 'Ana', pedidos: [] };
	ok(await comprar(a1), 'a compra é tratada');
	ok(tem(ana), 'compra aprovada: ganha o cargo');
	let l = await registrado();
	igual(l.length, 1, 'um registro');
	ok([ana.id, a1, cCliente.id, 'Pagamento aprovado em', `<t:${Math.floor(paga(a1).pagoEm / 1000)}:f>`].every((t) => l[0].includes(t)) && !l[0].includes('ana@exemplo.com') && /a•+@/.test(l[0]), 'quem, compra, data, cargo e o e-mail mascarado', l[0]);
	igual(lerVendas(G.id).contagem.cargos, 1, 'conta nas estatísticas');
	await comprar(a1);
	avisar('COMPRA_APROVADA', ana.id, a1);
	avisar('COMPRA_APROVADA', ana.id, a1);
	await rodar();
	await rodar();
	igual([(await registrado()).length, site.avisosDeCompra.length, dados.historicoDe(G.id).length, tem(ana)], [1, 0, 1, true], 'compra repetida e avisos repetidos: nada em dobro');
	igual(Object.keys(p(ana).compras), [a1], 'e uma compra só');

	// ---------- Pendente, inventada ou de outra pessoa ----------
	const beto = novo();
	const b1 = compra(beto.id, 'pending');
	avisar('COMPRA_APROVADA', beto.id, b1);
	avisar('COMPRA_APROVADA', beto.id, 'ord_inventada');
	avisar('OUTRA_COISA', beto.id, a1);
	avisar('COMPRA_APROVADA', Number(beto.id), a1);
	await rodar();
	ok(!tem(beto) && p(beto).proxima > Date.now(), 'um aviso não basta: a loja diz que está pendente');
	mudar(b1, 'paid');
	loja.pedidos.get(b1).paid_at = iso();
	andar(2 * MINUTO);
	await rodar();
	ok(tem(beto) && p(beto).proxima === null, 'pagou: ganha na conferência seguinte');

	// ---------- Reembolsos ----------
	const a2 = compra(ana.id);
	await comprar(a2);
	await rodada.lerCancelados(G);
	andar(6 * MINUTO);
	mudar(a1, 'refunded');
	await rodar();
	ok(tem(ana), 'uma devolvida e outra paga: fica');
	andar(6 * MINUTO);
	mudar(a2, 'partially_refunded');
	avisar('COMPRA_CANCELADA', ana.id, a2);
	await rodar();
	ok(tem(ana) && p(ana).proxima === null && p(ana).compras[a2].valida, 'devolvida em parte: fica, sem dúvida');
	rdn.fora = true;
	andar(6 * MINUTO);
	mudar(a2, 'refunded');
	await rodar();
	ok(tem(ana) && p(ana).proxima > Date.now(), 'o site não respondeu: não tiro, confiro depois');
	rdn.fora = false;
	loja.fora = true;
	andar(2 * MINUTO);
	await rodar();
	ok(tem(ana), 'a loja não respondeu: também não');
	loja.fora = false;
	andar(30 * MINUTO);
	await rodar();
	ok(!tem(ana) && p(ana).situacao === 'sem_direito', 'todas devolvidas: sai');
	ok((await registrado()).at(-1)!.includes('canceladas ou reembolsadas'), 'com o motivo no registro');
	andar(6 * MINUTO);
	const antes = dados.historicoDe(G.id).length;
	await rodar();
	igual(dados.historicoDe(G.id).length, antes, 'uma vez só');
	const a3 = compra(ana.id);
	await comprar(a3);
	ok(tem(ana), 'comprou de novo: volta');

	// ---------- Fora do servidor ----------
	const longe = novoId();
	usuario(longe, 'Longe');
	const c1 = compra(longe);
	await comprar(c1);
	igual([p({ id: longe }).situacao, dados.historicoDe(G.id)[0].acao], ['fora', 'pendente'], 'fora do servidor: pendência guardada');
	const nHist = dados.historicoDe(G.id).length;
	await comprar(compra(longe));
	igual(dados.historicoDe(G.id).length, nHist, 'outra compra não repete a pendência');
	const chegou: any = membro(G, longe, []);
	chegou.pending = true;
	await eventos.aoEntrar(chegou);
	ok(!tem(chegou), 'ainda não aceitou as regras: espera');
	chegou.pending = false;
	await eventos.aoAtualizar({ pending: true } as any, chegou);
	ok(tem(chegou), 'aceitou as regras: ganha');
	const calma: any = novo();
	calma.pending = true;
	await comprar(compra(calma.id));
	ok(!tem(calma) && p(calma).situacao === 'fora', 'comprou antes de aceitar as regras: espera');
	const robo = membro(G, novoId(), [], { bot: true });
	await eventos.aoEntrar(robo);
	igual(cc.naFilaDoCargo(G.id), 0, 'bots não entram na fila');

	// Comprou antes de tudo isto, e a loja não tem o Discord: só o site sabe
	const caio = novo();
	const d1 = compra(null);
	contas[caio.id] = { nome: 'Caio', pedidos: [{ id: d1, number: '1', created_at: iso(), payment_status: 'paid', delivery_status: 'delivered', total_cents: 1500, items: [] }] };
	const curioso = novo();
	await eventos.aoEntrar(curioso);
	await eventos.aoEntrar(caio);
	igual(cc.naFilaDoCargo(G.id), 2, 'quem entra e não conheço vai para a fila');
	rdn.fora = true;
	await rodar();
	ok(cc.naFilaDoCargo(G.id) === 2 && !tem(caio), 'site fora do ar: continuam na fila');
	rdn.fora = false;
	await rodar();
	ok(tem(caio) && !tem(curioso) && !p(curioso) && cc.naFilaDoCargo(G.id) === 0, 'quem comprou ganha; quem não comprou não fica guardado');
	mudar(d1, 'refunded');
	igual((await cc.direitoDe(G, caio.id)).resposta, 'devolvida', 'o site ainda diz paga, mas a loja já devolveu: vale a loja');
	const soSite = novo();
	contas[soSite.id] = { nome: 'Eva', pedidos: [{ id: 'P-77', number: '77', created_at: iso(), payment_status: 'pending', total_cents: 1, items: [] }] };
	igual((await cc.direitoDe(G, soSite.id)).resposta, 'nenhuma', 'pendente no site não conta');
	contas[soSite.id].pedidos[0].payment_status = 'paid';
	igual((await cc.direitoDe(G, soSite.id)).resposta, 'paga', 'pedido que só existe no site: vale o site');

	// ---------- Compra sem Discord na loja ----------
	const duda = novo();
	const e1 = compra(null), e2 = compra(null);
	entregaNova(duda.id, ['x'], { pedido: { id: e1 } });
	await comprar(e1);
	await comprar(e2);
	await rodar();
	ok(tem(duda) && Object.keys(dados.verCargo(G.id).semDono).length === 1, 'o site diz de quem é a compra; a outra continua procurando');
	entregasTrocadas = [{ id: 'ent_x', discord_id: curioso.id, pedido: { id: e1 } }];
	andar(2 * MINUTO);
	await rodar();
	entregasTrocadas = null;
	ok(!p(curioso) && !tem(curioso), 'a entrega de outro pedido não serve');
	for (let k = 0; k < 7; k++) {
		andar(31 * MINUTO);
		await rodar();
	}
	igual([Object.keys(dados.verCargo(G.id).semDono).length, dados.historicoDe(G.id)[0].compra, dados.historicoDe(G.id)[0].motivo], [0, e2, 'o cliente não ligou o Discord à conta do site'], 'desiste e registra o motivo');

	// ---------- O Discord não deixa ----------
	const gabi = novo();
	const alto = cargo(G, novoId(), 'Alto', 99, 0n);
	vendas.mudarPosCompra(G.id, (c: any) => (c.cargoId = alto.id));
	await comprar(compra(gabi.id));
	ok(!gabi.roles.cache.has(alto.id) && p(gabi).proxima && dados.historicoDe(G.id)[0].acao === 'falha' && lerVendas(G.id).ultimoErro, 'cargo acima do bot: registra o motivo e tenta depois');
	const falhas1 = dados.historicoDe(G.id).length;
	andar(2 * MINUTO);
	await rodar();
	igual(dados.historicoDe(G.id).length, falhas1, 'o mesmo motivo não se repete no histórico');
	vendas.mudarPosCompra(G.id, (c: any) => (c.cargoId = cCliente.id));
	const add = gabi.roles.add;
	gabi.roles.add = async () => Promise.reject(erroDoDiscord(50013, 403));
	andar(HORA);
	await rodar();
	ok(!tem(gabi) && p(gabi).proxima, 'sem permissão: não marca como dado');
	gabi.roles.add = add;
	andar(HORA);
	await rodar();
	ok(tem(gabi) && !lerVendas(G.id).ultimoErro, 'arrumou: dá sozinho e o problema some do painel');

	// Um aviso chega no meio da conferência
	const lia = novo();
	const dar = lia.roles.add;
	lia.roles.add = async (r: any) => {
		andar(5);
		dados.marcarParaConferir(G.id, lia.id);
		return dar(r);
	};
	await comprar(compra(lia.id));
	ok(tem(lia) && p(lia).proxima, 'aviso no meio da conferência: confere outra vez');
	await rodar();
	igual(p(lia).proxima, null, 'e termina');

	// ---------- Site sem as rotas e disco cheio ----------
	site.semAvisosDeCompra = true;
	await rodar();
	ok(rodada.estadoDoCargo().semRota, 'site sem as rotas: sem alarme');
	site.semAvisosDeCompra = false;
	const pedidas = quantas('cargo-cliente/pegar');
	await rodar();
	igual(quantas('cargo-cliente/pegar'), pedidas, 'e só pergunto de novo depois');
	andar(11 * MINUTO);
	const hugo = novo();
	const h1 = compra(hugo.id);
	avisar('CONTA_VINCULADA', hugo.id, null);
	const renomear = fs.renameSync;
	(fs as any).renameSync = () => {
		throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
	};
	await rodar();
	(fs as any).renameSync = renomear;
	banco.salvarPendencias();
	igual(site.avisosDeCompra.length, 1, 'não gravou no disco: não confirma');
	await rodar();
	ok(tem(hugo) && site.avisosDeCompra.length === 0 && p(hugo).compras[h1].valida, 'ligou a conta: as compras antigas valem');

	// ---------- /cargo_cliente ----------
	const cmd = (quem: any, opcoes: any = {}) => cl(G, 'comando', 'x', quem, { commandName: 'cargo_cliente', opcoes });
	let x = await cmd(hugo, { pessoa: ana });
	ok(/só para os administradores/.test(x.texto) && !x.texto.includes('@exemplo.com'), 'cliente não usa');
	for (const id of ['cgc:geral:0', `cgc:sinc:${ana.id}`, 'cgc:todossim']) ok(/só para os administradores/.test((await cl(G, 'botao', id, hugo, { efemera: true })).texto), `nem clicando: ${id}`);
	x = await cmd(chefe, { pessoa: ana });
	checarPainel('situação', x.ultimo, { emojiDoUsuario: true });
	ok(x.adiado && /Tem direito/.test(x.texto) && x.texto.includes('ana@exemplo.com') && x.texto.includes(a3) && /Cargo tirado/.test(x.texto), 'situação, e-mail, compra e histórico', x.texto);
	ok(/Não tem direito/.test((await cmd(chefe, { id: curioso.id })).texto) && /não parece certo/.test((await cmd(chefe, { id: 'abcdefghijklmnopqr' })).texto), 'sem compra e ID torto');
	await ana.roles.remove(cCliente.id);
	x = await cl(G, 'botao', `cgc:sinc:${ana.id}`, chefe, { efemera: true });
	ok(tem(ana) && /Dei o cargo/.test(x.texto) && dados.historicoDe(G.id, ana.id)[0].por === chefe.id, 'sincronizar devolve o cargo e guarda quem pediu');
	ok(/Está certo/.test((await cl(G, 'botao', `cgc:sinc:${ana.id}`, chefe, { efemera: true })).texto), 'sincronizar de novo não muda nada');
	x = await cl(G, 'botao', `cgc:sinc:${curioso.id}`, chefe, { efemera: true });
	ok(!tem(curioso) && !p(curioso), 'sincronizar quem não comprou não dá o cargo');
	loja.fora = true;
	x = await cl(G, 'botao', `cgc:sinc:${curioso.id}`, chefe, { efemera: true });
	ok(/Não consegui conferir agora/.test(x.texto), 'loja fora: diz que não sabe');
	loja.fora = false;
	x = await cmd(chefe);
	checarPainel('geral', x.ultimo, { emojiDoUsuario: true });
	ok(/Com o cargo pelo bot/.test(x.texto) && idsDe(x.ultimo).includes('cgc:todos'), 'visão geral');
	checarPainel('página 2', (await cl(G, 'botao', 'cgc:geral:1', chefe, { efemera: true })).ultimo, { emojiDoUsuario: true });
	const iris = novo();
	compra(iris.id);
	checarPainel('conferir todos?', (await cl(G, 'botao', 'cgc:todos', chefe, { efemera: true })).ultimo, { emojiDoUsuario: true });
	igual(cc.naFilaDoCargo(G.id), 0, 'só depois de confirmar');
	const buscar = G.members.fetch;
	G.members.fetch = async (o?: any) => (o ? buscar.call(G.members, o) : G.members.cache);
	await cl(G, 'botao', 'cgc:todossim', chefe, { efemera: true });
	ok(cc.naFilaDoCargo(G.id) > 0, 'entram na fila');
	for (let k = 0; k < 5; k++) await rodar();
	G.members.fetch = buscar;
	ok(tem(iris) && !tem(curioso) && !tem(chefe) && !tem(robo) && cc.naFilaDoCargo(G.id) === 0, 'quem já tinha comprado ganha; os outros não');

	// ---------- Nada de dados abertos ----------
	const guardado = JSON.stringify(dados.verCargo(G.id)) + (await registrado()).join('');
	ok(!/[a-z]{3,}\d*@exemplo\.com/.test(guardado), 'nenhum e-mail inteiro no disco nem no canal de registros');
	ok(require(`${SRC}/backup/restaurar`).SO_DE_LA.includes(dados.MODULO_CARGO), 'e não vai para um servidor novo no backup');
}, { errosEsperados: /fetch failed|Cargo de cliente|ENOSPC|Depois da compra/ });
