/* Encomendas e a fila do site: um item estragado, um aviso recusado, os dados que passam do prazo e botões antigos. */
import { ChannelType } from 'discord.js';
import { DONO, SRC, banco, botoesDe, canal, clicar, client, comoJson, conferir, criarServidor, foraDoAr, igual, novoId, ok, privado, recusarSeTiver, textos } from './apoio/discord';

process.env.SITE_API_URL = 'https://fila.example';
process.env.SITE_API_SEGREDO = 'segredo-de-teste';
const { leituraDaFila, lerFila, receberDaFila, receberNesteServidor } = require(`${SRC}/site/fila`);
const { MAX_ENCOMENDAS, guardarEncomenda, lerEncomendas, mudarEncomendas, verEncomendas } = require(`${SRC}/encomendas/dados`);
const { limparEncomendas, postarEncomendas, tentarDeNovo } = require(`${SRC}/encomendas/canal`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const DIA = 24 * 60 * 60_000;

conferir('encomendas', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('770000000000000001', 'Loja de teste', DONO);
	const dono = g.members.cache.get(DONO);
	const c = privado(canal(g, novoId(), 'encomendas', ChannelType.GuildText));
	receberNesteServidor(g.id);
	mudarEncomendas(g.id, (d: any) => Object.assign(d, { ativo: true, canalId: c.id }));

	// ---------- O Worker do site, de mentira ----------
	let fila: any[] = [];
	const confirmados: number[] = [];
	globalThis.fetch = (async (u: unknown, op: any = {}) => {
		const url = new URL(String(u));
		if (url.pathname === '/v1/bot/confirmar') {
			const { ate_seq } = JSON.parse(op.body);
			confirmados.push(ate_seq);
			fila = fila.filter((x) => x.seq > ate_seq);
			return new Response('{"ok":true}');
		}
		const depois = Number(url.searchParams.get('depois'));
		return new Response(JSON.stringify({ itens: fila.filter((x) => x.seq > depois).slice(0, Number(url.searchParams.get('limite'))), ultimo_seq: 1000 }));
	}) as typeof fetch;
	let seq = 0;
	const telefoneDo = (n: number) => `119${String(80000000 + n)}`;
	const encomenda = () => {
		const n = ++seq;
		fila.push({ seq: n, id: `encomenda-${String(n).padStart(4, '0')}`, tipo: 'encomenda', em: Date.now(), avisado: false, dados: { jogo: 'Jogo Teste', descricao: `Pedido número ${n}`, orcamento: 'R$ 50', nome: `Cliente ${n}`, whatsapp: telefoneDo(n) } });
	};
	const lista = () => lerEncomendas(g.id).lista;

	// ---------- Um item que o bot não consegue guardar ----------
	let estragado = true;
	const guardados: number[] = [];
	receberDaFila('estranho', {
		ligado: () => true,
		guardar: (_g: any, item: any) => {
			if (estragado) throw new Error('erro de teste');
			guardados.push(item.seq);
		},
	});
	encomenda();
	fila.push({ seq: ++seq, id: 'estranho-0001', tipo: 'estranho', em: Date.now(), avisado: false, dados: {} });
	for (let k = 0; k < 30; k++) encomenda();
	await lerFila(client);
	igual([lista().length, c.mensagens.length], [31, 31], 'os itens depois dele são guardados e avisados, mesmo em outra página');
	igual([confirmados.at(-1), fila[0].seq], [1, 2], 'só confirmo até antes dele: ele continua no Worker');
	ok(/não consegui guardar um item/.test(leituraDaFila().motivo), 'e o painel mostra o problema', leituraDaFila());
	await lerFila(client);
	igual([lista().length, c.mensagens.length], [31, 31], 'na leitura seguinte, nada se repete');
	estragado = false;
	await lerFila(client);
	igual([guardados, confirmados.at(-1), fila.length, leituraDaFila().motivo], [[2], 32, 0, null], 'corrigido o erro, ele entra e a fila anda');

	// ---------- Um aviso que o Discord recusa ----------
	encomenda();
	encomenda();
	c.falharEnvio = recusarSeTiver('Cliente 33');
	await lerFila(client);
	igual(c.mensagens.length, 33, 'um aviso recusado não segura o seguinte');
	const simples = c.mensagens[31];
	ok(/não aceitou a mensagem completa/.test(textos(simples.p)) && !comoJson(simples.p).includes(telefoneDo(33)), 'ele sai na versão simples', textos(simples.p));
	igual(botoesDe(simples.p).map((b: any) => b.custom_id), ['ens:mudar:32:atendendo', 'ens:mudar:32:cancelada'], 'com os botões para atender');
	c.falharEnvio = undefined;
	encomenda();
	c.falharEnvio = foraDoAr;
	await lerFila(client);
	igual(c.mensagens.length, 33, 'Discord fora do ar: o aviso espera');
	c.falharEnvio = undefined;
	tentarDeNovo(g);
	await postarEncomendas(g);

	// ---------- Botões antigos ----------
	const situacao = (numero: number) => lista().find((e: any) => e.numero === numero).situacao;
	await clicar(g, 'botao', 'ens:mudar:1:cancelada', dono, { channelId: c.id });
	const r = await clicar(g, 'botao', 'ens:mudar:1:concluida', dono, { channelId: c.id });
	igual(situacao(1), 'cancelada', 'concluir uma encomenda cancelada, por um botão antigo: não muda');
	ok(/mudou antes do seu clique.*Cancelada/.test(JSON.stringify(r.followUps)), 'e a pessoa entende o porquê', r.followUps);
	await clicar(g, 'botao', 'ens:mudar:1:aguardando', dono, { channelId: c.id });
	igual(situacao(1), 'aguardando', 'reabrir continua valendo');

	// ---------- Os dados que passam do prazo ----------
	const avisoDe = (numero: number) => c.mensagens.find((m: any) => m.id === lista().find((e: any) => e.numero === numero).mensagemId);
	const telefone = '(11) 98000-0003';
	ok(comoJson(avisoDe(2).p).includes(telefone), 'antes do prazo, o aviso tem o telefone', textos(avisoDe(2).p));
	mudarEncomendas(g.id, (d: any) => (d.lista[1].recebidaEm = Date.now() - 91 * DIA));
	c.falharEdicao = foraDoAr;
	await limparEncomendas(g);
	igual([lista()[1].dados, verEncomendas(g.id).porLimpar.length], [null, 1], 'passou do prazo com o Discord fora do ar: apago daqui e lembro do aviso');
	banco.salvarPendencias();
	ok(!JSON.stringify(verEncomendas(g.id).porLimpar).includes('98000'), 'sem guardar o dado de novo');
	c.falharEdicao = undefined;
	await limparEncomendas(g);
	ok(!comoJson(avisoDe(2).p).includes(telefone) && /foram apagados/.test(textos(avisoDe(2).p)), 'na hora seguinte, o aviso no canal também é limpo');
	igual(verEncomendas(g.id).porLimpar, [], 'e não volto mais nele');

	// A lista cheia: a mais antiga sai, e o aviso dela perde os dados
	const primeira = avisoDe(1);
	mudarEncomendas(g.id, (d: any) => {
		while (d.lista.length < MAX_ENCOMENDAS) d.lista.push({ ...d.lista[1], id: `cheia-${d.lista.length}`, numero: 5000 + d.lista.length, mensagemId: null, dados: null });
	});
	guardarEncomenda(g.id, { id: 'encomenda-final', em: Date.now(), avisado: false }, { jogo: 'J', descricao: 'd', orcamento: 'o', nome: 'n', whatsapp: '11988887777' });
	ok(!lista().some((e: any) => e.numero === 1), 'lista cheia: a primeira saiu');
	await limparEncomendas(g);
	ok(/foram apagados/.test(textos(primeira.p)), 'e o aviso dela no canal não fica com os dados para sempre');
}, { errosEsperados: /não consegui guardar o item 2/ });
