/* Prêmios: um aviso que o Discord recusa, e as compras antigas que não tomam a vez das novas. Loja de mentira. */
import { ChannelType } from 'discord.js';
import { DONO, SRC, botoesDe, canal, client, comoJson, conferir, criarServidor, foraDoAr, igual, novoId, ok, privado, recusarSeTiver, textos } from './apoio/discord';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
const { definirCanal, premios, transacao } = require(`${SRC}/premios/banco`);
const { _esquecerAvisos, postarPremios } = require(`${SRC}/premios/canal`);
const { lerLojaJa, pararPremios } = require(`${SRC}/premios/loja`);
const { ID_PRP } = require(`${SRC}/premios/ids`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const HORA = 60 * 60_000;
const iso = (ms = Date.now()) => new Date(ms).toISOString();
/** Um pedido da raspadinha. Sem `entrega`, a loja ainda não entregou o código. */
const compra = (id: string, entrega: string | null, nome = 'Cliente Teste') => ({
	id,
	payment_status: 'paid',
	paid_at: iso(),
	updated_at: iso(),
	amount_total: 500,
	currency: 'BRL',
	customer_banned: false,
	customer: { name: nome },
	line_items: [{ id: `li_${id}`, product_id: 'prod_rasp', name: 'Raspadinha', unit_amount: 500, quantity: 1, deliveries: entrega ? [{ id: `dlv_${id}`, content: entrega }] : [], checkout_fields: [] }],
});

conferir('prêmios', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('780000000000000001', 'Loja de teste', DONO);
	const c = privado(canal(g, novoId(), 'logs-raspadinha', ChannelType.GuildText));
	definirCanal(g.id, 'pix', c.id);
	transacao((e: any) => {
		e.guildId = g.id;
		e.config = { ativo: true, desde: Date.now() - HORA, produtos: { pix: [{ id: 'prod_rasp', nome: 'Raspadinha' }], robux: [] } };
	});

	// ---------- A loja de mentira ----------
	const pedidos = new Map<string, any>();
	const buscados: string[] = [];
	globalThis.fetch = (async (u: unknown) => {
		const url = new URL(String(u));
		const rota = url.pathname.replace('/api/v2', '');
		const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
		if (rota === '/orders') return json({ items: [...pedidos.values()].filter((p) => p.updated_at > url.searchParams.get('updated_after')!), next_cursor: null });
		if (rota.startsWith('/orders/')) {
			const id = rota.slice('/orders/'.length);
			buscados.push(id);
			return pedidos.has(id) ? json(pedidos.get(id)) : json({ error: { code: 'not_found', message: 'x' } }, 404);
		}
		return json({ items: [], next_cursor: null });
	}) as typeof fetch;

	// ---------- Um aviso que o Discord recusa ----------
	/** O canal também recebe os registros: os avisos são as mensagens com o botão que abre o prêmio. */
	const avisos = () => c.mensagens.filter((m: any) => botoesDe(m.p).some((b: any) => b.custom_id?.startsWith(`${ID_PRP.ver}:`)));
	for (const n of [1, 2, 3]) pedidos.set(`ord_A${n}`, compra(`ord_A${n}`, `PX-TESTE-000${n}`, `Cliente A${n}`));
	igual(await lerLojaJa(client), null, 'a leitura da loja deu certo');
	igual(premios().premios.length, 3, 'as três compras viraram prêmios');
	transacao((e: any) => void e.premios.forEach((p: any) => (p.avisarEm = 0)));
	c.falharEnvio = recusarSeTiver('Cliente A2');
	await postarPremios(g);
	igual([avisos().length, premios().premios.map((p: any) => p.aviso)], [3, ['ok', 'ok', 'ok']], 'um aviso recusado não segura os seguintes');
	const simples = avisos()[1].p;
	ok(/#PREMIO-0002/.test(textos(simples)) && /não aceitou a mensagem completa/.test(textos(simples)) && !comoJson(simples).includes('Cliente A2'), 'ele sai na versão simples', textos(simples));
	igual(botoesDe(simples).map((b: any) => b.custom_id), [`${ID_PRP.ver}:2`], 'com o botão que abre os dados');
	ok(comoJson(avisos()[2].p).includes('Cliente A3'), 'os outros saem completos');

	// Recusado ao atualizar: a mesma mensagem fica com a versão simples, sem outra embaixo
	c.falharEnvio = undefined;
	c.falharEdicao = recusarSeTiver('Cliente A3');
	transacao((e: any) => void (e.premios[2].aviso = 'mudou'));
	await postarPremios(g);
	ok(avisos().length === 3 && /não aceitou a mensagem completa/.test(textos(avisos()[2].p)) && premios().premios[2].aviso === 'ok', 'recusado ao editar: a mesma mensagem recebe a versão simples');

	// Uma queda do Discord não vira versão simples
	c.falharEdicao = foraDoAr;
	transacao((e: any) => void (e.premios[0].aviso = 'mudou'));
	await postarPremios(g);
	ok(comoJson(avisos()[0].p).includes('Cliente A1') && premios().premios[0].aviso === 'mudou', 'Discord fora do ar: fica para depois, e a mensagem continua completa');
	c.falharEdicao = undefined;
	_esquecerAvisos();
	await postarPremios(g);
	igual(premios().premios[0].aviso, 'ok', 'e é atualizada quando ele volta');

	// ---------- Quem espera o código ----------
	// 60 compras de ontem que a loja ainda não entregou, vistas há pouco; e uma nova, que acabou de receber o código
	transacao((e: any) => {
		for (let k = 0; k < 60; k++) e.esperando[`ord_V${k}`] = { tipo: 'pix', desde: Date.now() - 24 * HORA, vistoEm: Date.now() - 10 * 60_000 };
		e.esperando.ord_NOVO = { tipo: 'pix', desde: Date.now() - 60_000, vistoEm: Date.now() - 60_000 };
	});
	const nova = compra('ord_NOVO', 'PX-TESTE-0099');
	nova.updated_at = iso(Date.now() - 24 * HORA);
	pedidos.set('ord_NOVO', nova);
	buscados.length = 0;
	igual(await lerLojaJa(client), null, 'a leitura deu certo');
	igual(buscados, ['ord_NOVO'], '60 compras antigas à espera não tomam a vez da nova');
	ok(premios().premios.some((p: any) => p.pedidoId === 'ord_NOVO') && !premios().esperando.ord_NOVO, 'ela vira prêmio e sai da espera');

	// As antigas voltam a ser olhadas de hora em hora, 50 por vez
	transacao((e: any) => void Object.values(e.esperando).forEach((x: any) => (x.vistoEm = Date.now() - 2 * HORA)));
	buscados.length = 0;
	await lerLojaJa(client);
	igual(buscados.length, 50, 'as antigas são olhadas de hora em hora, 50 por leitura');
	await lerLojaJa(client);
	igual([buscados.length, Object.keys(premios().esperando).length], [60, 0], 'e as que faltaram, na leitura seguinte');
	pararPremios();
});
