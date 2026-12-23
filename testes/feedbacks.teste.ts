/* Feedbacks do site: uma avaliação que não saiu volta sozinha, só no servidor que faltou, e não segura as outras. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, banco, canal, client, comoJson, conferir, criarServidor, erroDoDiscord, foraDoAr, igual, novoId, ok, usuario } from './apoio/discord';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
const { lerAvaliacoesDoServidor, salvarAvaliacoesDoServidor } = require(`${SRC}/avaliacoes/dados`);
const { MAX_TENTATIVAS, _esquecerPausa, ligarAvaliacoes, verificarAvaliacoes } = require(`${SRC}/avaliacoes/canal`);
const { _esquecerAutores, autorDaAvaliacao } = require(`${SRC}/avaliacoes/webhook`);
const { definirCanalDosFeedbacks } = require(`${SRC}/avaliacoes/painel`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const produto = { id: 'prod_1', name: 'Netflix 30 dias', active: true, has_variants: false, unit_amount: 1990, currency: 'BRL', category_id: null, images: [], inventory_tracked: false, url: 'https://loja.example/netflix' };

conferir('feedbacks', async () => {
	_mudarEsperas([1, 1, 1]);
	const a = criarServidor('750000000000000001', 'Loja A', DONO);
	const b = criarServidor('750000000000000002', 'Loja B', DONO);
	const ca = canal(a, novoId(), 'feedbacks', ChannelType.GuildText);
	const cb = canal(b, novoId(), 'feedbacks', ChannelType.GuildText);

	// ---------- A loja e a API do Kiro, de mentira ----------
	const publicas: any[] = [];
	const fila: any[] = [];
	const pedidosPorSeq: number[] = [];
	let respostaDoPedido = () => json({ id: 'ord_1', payment_status: 'paid', updated_at: '2026-12-20T00:00:00Z', paid_at: '2026-12-20T00:00:00Z', amount_total: 1990, currency: 'BRL', items: [], customer: { discord_id: OUTRO } });
	globalThis.fetch = (async (u: unknown) => {
		const url = new URL(String(u));
		if (url.host === 'kiro.example') {
			const depois = Number(url.searchParams.get('depois'));
			pedidosPorSeq.push(depois);
			return json({ itens: fila.filter((x) => x.seq > depois).slice(0, Number(url.searchParams.get('limite'))), ultimo_seq: fila.at(-1)?.seq ?? 0 });
		}
		const rota = url.pathname.replace('/api/v2', '');
		if (rota === '/public-store/reviews') return json({ items: [...publicas].reverse(), next_cursor: null });
		if (rota.endsWith('/store')) return json({ id: 'loja1', name: 'Loja', url: 'https://loja.example', icon: null, currency: 'BRL', reviews_enabled: true });
		if (rota.startsWith('/orders/')) return respostaDoPedido();
		return json({ items: rota === '/products' ? [produto] : [], next_cursor: null });
	}) as typeof fetch;

	const leitura = () => banco.verModulo(banco.GLOBAL, 'avaliacoes_site_leitura');
	const passouOTempo = () => banco.mudarModulo(banco.GLOBAL, 'avaliacoes_site_leitura', () => ({}), (l: any) => l.pendentes.forEach((p: any) => (p.proxima = 0)));
	const vezesNo = (c: any, texto: string) => c.mensagens.filter((m: any) => comoJson(m.p).includes(texto)).length;
	const rodada = () => verificarAvaliacoes(client);
	const ligar = async () => {
		for (const [g, c] of [[a, ca], [b, cb]]) {
			const cfg = lerAvaliacoesDoServidor(g.id);
			salvarAvaliacoesDoServidor(g.id, { ...cfg, canalId: c.id, visual: { ...cfg.visual, arte: false } });
			await ligarAvaliacoes(g.id, true);
		}
	};

	/** As mesmas conferências para as duas fontes: cada uma põe a avaliação no lugar dela. */
	const conferirFonte = async (fonte: string, avaliar: (comentario: string) => void) => {
		const n = (x: string) => `${fonte} ${x}`;
		avaliar(n('primeira'));
		cb.falharEnvio = () => erroDoDiscord(0, 503);
		await rodada();
		igual([vezesNo(ca, n('primeira')), vezesNo(cb, n('primeira')), leitura().pendentes.map((p: any) => p.servidores)], [1, 0, [[b.id]]], `${fonte}: o servidor que falhou fica guardado`);

		// As próximas não esperam por ela
		cb.falharEnvio = undefined;
		avaliar(n('segunda'));
		await rodada();
		igual([vezesNo(ca, n('segunda')), vezesNo(cb, n('segunda')), vezesNo(cb, n('primeira'))], [1, 1, 0], `${fonte}: a seguinte sai na hora; a que falhou espera a vez dela`);
		passouOTempo();
		await rodada();
		igual([vezesNo(ca, n('primeira')), vezesNo(cb, n('primeira')), leitura().pendentes.length], [1, 1, 0], `${fonte}: na hora dela, sai só no servidor que faltava`);

		// O servidor fora do ar no Discord
		b.available = false;
		avaliar(n('terceira'));
		await rodada();
		b.available = true;
		passouOTempo();
		await rodada();
		igual([vezesNo(ca, n('terceira')), vezesNo(cb, n('terceira'))], [1, 1], `${fonte}: o servidor que estava fora do ar recebe quando volta`);

		// Sem permissão: tenta por um bom tempo e depois desiste
		cb.falharEnvio = () => erroDoDiscord(50013, 403);
		avaliar(n('quarta'));
		let rodadas = 0;
		do {
			await rodada();
			passouOTempo();
			rodadas++;
		} while (leitura().pendentes.length && rodadas < 50);
		igual(rodadas, MAX_TENTATIVAS, `${fonte}: ${MAX_TENTATIVAS} tentativas, e para`);

		// Alguém trocou o canal: a que esperava vai logo
		avaliar(n('quinta'));
		await rodada();
		cb.falharEnvio = undefined;
		definirCanalDosFeedbacks(b, cb.id);
		await rodada();
		igual([vezesNo(cb, n('quinta')), vezesNo(cb, n('quarta'))], [1, 0], `${fonte}: ao escolher o canal, a que esperava sai na rodada seguinte`);
		igual(vezesNo(ca, n('')), 5, `${fonte}: o outro servidor recebeu cada uma, uma vez só`);
	};

	// ---------- Pela chave pública da loja ----------
	process.env.EREEMBY_PUBLIC_KEY = 'pk_ereemby_TesteDaLoja123';
	await ligar();
	let numero = 0;
	await conferirFonte('Pública:', (comment) => {
		publicas.push({ id: `rev_${++numero}`, product_id: 'prod_1', variant_id: null, rating: 5, comment, anonymous: true, author: null, images: [], tags: [], staff_response: null, created_at: new Date(Date.now() + numero).toISOString() });
	});

	// ---------- Pelo webhook (a fila da API do Kiro) ----------
	process.env.KIRO_API_URL = 'https://kiro.example';
	process.env.KIRO_API_SEGREDO = 'segredo-de-teste';
	_esquecerPausa();
	await ligar();
	await conferirFonte('Webhook:', (comentario) => {
		fila.push({ seq: fila.length + 1, id: `r${fila.length + 1}`, nota: 5, criada_em: new Date().toISOString(), produto_id: 'prod_1', comentario, anonima: true, aprovada: true });
	});

	// ---------- Quem avaliou ----------
	{
		usuario(OUTRO, 'Maria');
		const av = { pedidoId: 'ord_1', anonima: false };
		const certo = respostaDoPedido;
		respostaDoPedido = () => json({}, 503);
		igual(await autorDaAvaliacao(av, client), null, 'a loja fora do ar: sem o nome por agora');
		respostaDoPedido = certo;
		igual((await autorDaAvaliacao(av, client))?.nome, 'Maria', 'e a dúvida não fica guardada: na próxima, o nome vem');
		_esquecerAutores();
		const buscar = client.users.fetch;
		client.users.fetch = async () => {
			throw foraDoAr();
		};
		igual(await autorDaAvaliacao(av, client), null, 'o Discord fora do ar: igual');
		client.users.fetch = buscar;
		igual((await autorDaAvaliacao(av, client))?.nome, 'Maria', 'e volta quando ele volta');
	}
	ok(!pedidosPorSeq.some((x) => x < 0), 'a fila é lida sempre de uma posição que existe');
});
