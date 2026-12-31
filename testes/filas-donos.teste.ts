/* Quem comprou sem o Discord conectado e se identificou depois: ganha o canal da entrega que já existe, e é levado até ele. */
import { canal, checarPainel, client, comoJson, conferir, foraDoAr, igual, membro, novoId, ok } from './apoio/discord';
import { NITRO, calma, canalDe, comprar, entra, loja, mod, mudarNoSite, pode, reiniciar, ver, volta } from './apoio/nitro';
import { andar, cl, cliente as conta, iso, loja as naLoja, MINUTO, podeTudo } from './apoio/site';

const D = mod('filas/donos'), E = mod('identificacao/entrega'), P = mod('filas/pedidos'), idf = mod('identificacao/dados'), V = mod('identificacao/verificacao'), Tk = mod('tickets/dados'), api = mod('clientes/api');
const API = 'https://site.exemplo.com';
/** A conta do site de cada Discord, com os pedidos dela. */
const contas = new Map<string, string[]>();
const est = { fora: false, consultas: 0 };
const antes = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any) => {
	const url = new URL(String(u));
	if (url.origin !== API) return antes(u, init);
	est.consultas++;
	if (est.fora) throw foraDoAr();
	const [, id, pedidos] = /customers\/(\d+)(\/orders)?/.exec(url.pathname)!;
	const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
	if (!contas.has(id)) return json({ error: 'not_found' }, 404);
	if (!pedidos) return json({ customer: { discord_id: id, name: 'Lorena', email: 'lorena@exemplo.com', connected_at: iso() } });
	const item = { id: 'it1', product_id: 'p1', name: 'Discord Nitro', quantity: 1, unit_price_cents: 899, total_cents: 899, delivery_status: 'pending' };
	return json({ orders: contas.get(id)!.map((x) => ({ id: x, number: null, created_at: iso(), payment_status: 'paid', delivery_status: 'pending', total_cents: 899, items: [item] })), next_cursor: null });
}) as any;

conferir('o cliente que se identifica depois da compra', async () => {
	let icones = 880000000000000000n;
	await mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(icones++), name: body.name, animated: false }), delete: async () => ({}) });
	mod('emojis').marcarTemaEscolhido();
	mod('util/discord')._mudarEsperas([1, 1, 1]);
	Object.assign(api.ritmo, { entreTentativas: 1, maiorEspera: 2, depoisDeCair: 0, repetida: 0 });
	mod('util/baixar')._paraTestar({ procurar: async () => [{ address: '203.0.113.9', family: 4 }] });
	process.env.EREEMBY_API_KEY = 'chave-de-mentira-da-loja';
	const { g, pessoas, registros } = await loja('830000000000000001');
	const { cliente, outroCliente, admin } = pessoas;
	const historico = (id: string) => P.historicoDe(ver(g, id), 0).itens.map((h: any) => h.texto).join('\n');
	const opcao = { ...Tk.opcaoPadrao('Compras'), id: 'op1', compras: true };
	Tk.mudarTickets(g.id, (d: any) => void d.paineis.push({ ...Tk.painelPadrao('pn1'), opcoes: [opcao] }));
	let n = 0;
	const abre = (dono: any) => {
		const c = podeTudo(canal(g, novoId(), `ticket-${++n}`, 0));
		Tk.mudarTickets(g.id, (d: any) => {
			d.abertos[c.id] = { canalId: c.id, numero: n, painelId: 'pn1', opcaoId: 'op1', donoId: dono.id, abertoEm: Date.now(), respostas: [], mensagemId: null, assumidoPor: null, adicionados: [], ia: { ligada: false, respostas: 0, parou: null }, ultimaDoCliente: 0, ultimaDaEquipe: 0, avisadoInativo: false, callId: null, chamouEm: 0, notificouEm: 0, lembrouEm: 0 };
		});
		return c;
	};
	const naLista = (id: string) => ({ pedido: id, item: 'li1', nome: 'Discord Nitro 1 mês', valor: 899, em: Date.now(), numero: null, situacao: 'pendente' });
	const vende = (id: string) => naLoja.pedidos.set(id, { id, created_at: iso(), paid_at: iso(), payment_status: 'paid', fulfillment_status: 'unfulfilled', amount_total: 899, customer: { email: 'lorena@exemplo.com' }, line_items: [{ id: 'li1', name: 'Discord Nitro 1 mês', unit_amount: 899, quantity: 1, deliveries: [] }] });
	let k = 0;
	/** O site manda a compra para a fila com o mesmo ID da loja. */
	const compra = (pessoa: string | null) => comprar(pessoa, { pedido: { id: `ord_b25b4a1b${String(++k).padStart(8, '0')}` } });
	const daFila = async (pessoa: string | null) => {
		const id = compra(pessoa);
		vende(id);
		await volta();
		return id;
	};
	const confirma = async (c: any, quem: any, ids: string[], digita = (x: string) => x) => {
		const codigo = V.criarCodigo(c.id, quem.id, `${c.id}@exemplo.com`, ids.map(naLista));
		const r = await cl(g, 'modal', 'idt:m:codigo', quem, { channelId: c.id, campos: { codigo: digita(codigo) } });
		await calma();
		return r;
	};
	const convites = (c: any) => c.mensagens.filter((m: any) => /O canal da sua entrega está pronto|Os canais das suas entregas/.test(comoJson(m.p ?? m)));
	const cartao = (c: any) => c.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n');

	// ---------- O caso do cliente: comprou sem conectar, abriu um ticket e confirmou o e-mail ----------
	const a = await daFila(null);
	const doPedido = canalDe(g, a);
	igual([ver(g, a).pessoa, pode(doPedido, cliente, 'ViewChannel')], [null, [false]], 'o canal nasce só com a equipe');
	const t = abre(cliente);
	await confirma(t, cliente, [a], () => '000000');
	igual(ver(g, a).pessoa, null, 'com o código errado, nada muda');
	await confirma(t, cliente, [a]);
	igual([ver(g, a).pessoa, ver(g, a).achado, ver(g, a).acesso], [cliente.id, 'email', 'tem'], 'confirmou o e-mail da compra: o pedido é dele');
	igual([pode(doPedido, cliente, 'ViewChannel', 'SendMessages'), pode(doPedido, outroCliente, 'ViewChannel'), canalDe(g, a).id], [[true, true], [false], doPedido.id], 'ele entra no canal que já existia, e mais ninguém');
	ok(doPedido.name.includes('lorena'), 'o canal ganha o nome dele', doPedido.name);
	igual(doPedido.mensagens.filter((m: any) => m.p?.allowedMentions?.users?.includes(cliente.id)).length, 1, 'e chama ele uma vez');
	igual(convites(t).length, 1, 'o ticket leva ele até lá');
	checarPainel('Canal da entrega', convites(t)[0].p);
	ok(comoJson(convites(t)[0].p).includes(`https://discord.com/channels/${g.id}/${doPedido.id}`) && convites(t)[0].p.allowedMentions.users[0] === cliente.id, 'com o botão do canal certo');
	ok((await registros()).some((r) => /Achei o cliente deste pedido/.test(r) && /confirmou o e-mail/.test(r)) && /confirmou o e-mail da compra num ticket/.test(historico(a)), 'fica nos registros e no histórico');
	let r = await cl(g, 'lista', 'idt:escolher', cliente, { channelId: t.id, values: ['0'] });
	await calma();
	ok(r.texto.includes(`<#${doPedido.id}>`), 'ao escolher a compra, a resposta aponta o canal', r.texto);
	ok(/O seu pedido tem um canal de entrega/.test(cartao(t)) && /Ir para a entrega/.test(cartao(t)), 'e o cartão do pedido também');
	checarPainel('Pedido selecionado', t.mensagens.map((m: any) => m.p ?? m).find((m: any) => /O seu pedido tem um canal/.test(comoJson(m))));
	await E.ligarDosTickets(g);
	igual([convites(t).length, doPedido.mensagens.filter((m: any) => m.p?.allowedMentions?.users?.includes(cliente.id)).length], [1, 1], 'conferir de novo não repete nada');

	// ---------- O site continua sem saber ----------
	mudarNoSite(a, null, 2);
	await volta();
	igual([ver(g, a).pessoa, pode(canalDe(g, a), cliente, 'ViewChannel')], [cliente.id, [true]], 'um aviso do site sem o Discord não tira ele do canal');
	await reiniciar();
	igual([ver(g, a).pessoa, ver(g, a).achado], [cliente.id, 'email'], 'nem reiniciar');
	mudarNoSite(a, outroCliente.id, 3);
	await volta();
	igual([ver(g, a).pessoa, ver(g, a).achado, pode(canalDe(g, a), cliente, 'ViewChannel'), pode(canalDe(g, a), outroCliente, 'ViewChannel')], [outroCliente.id, null, [false], [true]], 'se o site diz que é outra conta, vale o site');
	await E.ligarDosTickets(g);
	igual(ver(g, a).pessoa, outroCliente.id, 'e o ticket não toma o pedido de volta');
	mudarNoSite(a, null, 4);
	await volta();
	igual(ver(g, a).pessoa, null, 'quem o site ligou e depois desconectou sai, como antes');
	Tk.mudarTickets(g.id, (d: any) => void delete d.abertos[t.id]);

	// ---------- Quem não pode entrar ----------
	const b = await daFila(null);
	const alheio = abre(outroCliente);
	idf.mudarAndamento(g.id, alheio.id, (x: any) => Object.assign(x, { etapa: 'pedido', compras: [], escolhida: naLista(b) }));
	await E.ligarDosTickets(g);
	await cl(g, 'botao', 'idt:atualizar', outroCliente, { channelId: alheio.id });
	igual([ver(g, b).pessoa, /canal de entrega/.test(cartao(alheio))], [null, false], 'um pedido que a equipe abriu pelo número não prova de quem ele é');
	const cancelado = await daFila(null);
	mudarNoSite(cancelado, null, 2, { tipo: 'NITRO_ORDER_CANCELLED', pedido: { pagamento: 'reembolsado' } });
	await volta();
	const pago = await daFila(cliente.id);
	const t2 = abre(outroCliente);
	await confirma(t2, outroCliente, [cancelado, pago]);
	igual([ver(g, cancelado).pessoa, ver(g, pago).pessoa, convites(t2).length], [null, cliente.id, 0], 'o cancelado e o que já tem dono ficam como estão');
	igual(P.darDono(NITRO, g.id, pago, outroCliente.id, 'email'), null, 'nem pedindo direto ao banco');
	igual([D.canalDaEntrega(g.id, pago, cliente.id), D.canalDaEntrega(g.id, pago, outroCliente.id)], [canalDe(g, pago).id, null], 'só o dono recebe o link do canal');
	const entregue = await daFila(null);
	mod('filas/banco').bancoDa(NITRO).rodar("UPDATE pedidos SET situacao = 'entregue', encerrado = ? WHERE id = ?", Date.now(), entregue);
	igual([P.darDono(NITRO, g.id, entregue, cliente.id, 'email'), ver(g, entregue).pessoa], [null, null], 'um já entregue não muda');

	// ---------- O pedido chega à fila depois da identificação ----------
	const atrasado = compra(null);
	vende(atrasado);
	await confirma(t2, outroCliente, [atrasado]);
	await volta();
	igual(ver(g, atrasado).pessoa, null, 'o pedido chegou depois');
	Tk.mudarTickets(g.id, (d: any) => void delete d.abertos[alheio.id]);
	await D.iniciarDonos(client, E.ligarDosTickets);
	igual([ver(g, atrasado).pessoa, pode(canalDe(g, atrasado), outroCliente, 'ViewChannel'), convites(t2).length], [outroCliente.id, [true], 1], 'o relógio encontra ele no ticket aberto');

	// ---------- Conectou o Discord no site ----------
	mod('clientes/dados').salvarConexao({ url: API, chave: 'credencial-de-mentira-0001', pagina: null }, g.id);
	mod('clientes/dados').mudarIntegracao((d: any) => void (d.ativo = true));
	const { contarNovidade } = mod('clientes/ouvintes');
	const conectou = (u: any, compra: string | null = null) => contarNovidade(g, { pessoa: u.id, compra: compra && { id: compra, valor: 899, aprovada: Date.now() }, pressa: true });
	contas.set(cliente.id, [b, pago, cancelado]);
	est.fora = true;
	conectou(cliente);
	await D.conferirQuemConectou(client);
	igual(ver(g, b).pessoa, null, 'com o site fora, espera');
	est.fora = false;
	const feitas = est.consultas;
	await D.conferirQuemConectou(client);
	igual(est.consultas, feitas, 'e não insiste na hora');
	andar(2 * MINUTO);
	await D.conferirQuemConectou(client);
	igual([ver(g, b).pessoa, ver(g, b).achado, pode(canalDe(g, b), cliente, 'ViewChannel')], [cliente.id, 'site', [true]], 'conectou o Discord no site: ganha o canal sem abrir ticket');
	mudarNoSite(b, cliente.id, 2);
	await volta();
	igual([ver(g, b).pessoa, ver(g, b).achado], [cliente.id, null], 'quando o site confirma, passa a valer o que ele diz');
	const c = await daFila(null);
	conectou(outroCliente, c);
	await calma();
	igual(ver(g, c).pessoa, outroCliente.id, 'o aviso da compra dele também serve');

	// ---------- Fora do servidor ----------
	const longe = conta('nina');
	const d = await daFila(null);
	conectou(longe, d);
	await calma();
	igual([ver(g, d).pessoa, ver(g, d).acesso, D.canalDaEntrega(g.id, d, longe.id)], [longe.id, 'fora', null], 'quem ainda não está no servidor espera');
	const m = await entra(g, longe);
	igual([ver(g, d).acesso, pode(canalDe(g, d), m, 'ViewChannel')], ['tem', [true]], 'e ganha o canal quando entra');

	// ---------- No ticket, pela conta do site ----------
	const e1 = await daFila(null), e2 = await daFila(null);
	const mia = membro(g, conta('mia').id, []);
	const t3 = abre(mia);
	contas.set(mia.id, [e1, e2]);
	r = await cl(g, 'botao', 'idt:conectei', mia, { channelId: t3.id });
	await calma();
	igual([ver(g, e1).pessoa, ver(g, e2).pessoa, ver(g, e1).achado, convites(t3).length], [mia.id, mia.id, 'site', 1], '"Já conectei" abre os canais dos dois pedidos, num aviso só');
	checarPainel('Canais das entregas', convites(t3)[0].p);
	const f = await daFila(null);
	const leo = membro(g, conta('leo').id, []);
	contas.set(leo.id, [f]);
	const t4 = abre(leo);
	await cl(g, 'lista', 'idt:usar', admin, { channelId: t4.id, values: [`${f}|0`] });
	await calma();
	igual(ver(g, f).pessoa, leo.id, 'a equipe escolhe a compra na conta do site do cliente: vale para ele');
	D.pararDonos();
	const depois = await daFila(null);
	conectou(cliente, depois);
	await calma();
	igual(ver(g, depois).pessoa, null, 'desligado, não ouve mais');
});
