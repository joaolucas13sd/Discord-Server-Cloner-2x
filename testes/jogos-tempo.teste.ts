/* Postagem automática de jogos: respeita o intervalo, não repete jogo enquanto houver outro, sobrevive a reinícios e só posta o que a loja tem. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, banco, botaoDe, canal, checarModal, client, clicar, comoJson, conferir, criarServidor, erroDoDiscord, foraDoAr, igual, membro, menusDe, novoId, ok, textos } from './apoio/discord';
import { tela } from './apoio/entregas';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
const { buscarCatalogo } = require(`${SRC}/loja/ereemby`);
const { lerProdutos, resumoProdutos, salvarProdutos } = require(`${SRC}/loja/produtos`);
const { cadaQuanto, iniciarJogosNoTempo, pararJogosNoTempo, postarJogosDaVez, verificarJogosNoTempo } = require(`${SRC}/loja/jogos-tempo`);
const { lerJogosNoTempo, mudarJogosNoTempo, ordemDosJogos } = require(`${SRC}/loja/jogos-tempo-dados`);
const { lerIntervalo } = require(`${SRC}/loja/jogos-tempo-painel`);
const { definirCanalPadrao } = require(`${SRC}/logs/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const MIN = 60_000;
const HORA = 60 * MIN;
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const jogo = (n: string, extra: object = {}) => ({
	id: `prod_${n}`,
	name: `Jogo ${n}`,
	active: true,
	has_variants: false,
	unit_amount: 1990,
	compare_at_amount: null,
	currency: 'BRL',
	category_id: null,
	images: [],
	inventory_tracked: true,
	available_quantity: 5,
	delivery: null,
	created_at: '2026-01-01T00:00:00Z',
	url: `https://loja.example/${n}`,
	...extra,
});
const edicao = (n: string, qtd: number) => ({ id: `var_${n}`, product_id: 'prod_ed', name: `Edição ${n}`, unit_amount: 500, compare_at_amount: null, currency: 'BRL', active: true, inventory_tracked: true, available_quantity: qtd, delivery: null, image: null, position: 1, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });

conferir('jogos-tempo', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('790000000000000021', 'Jogos no tempo', DONO);
	const dono = membro(g, DONO, []);
	const comum = membro(g, OUTRO, []);
	const posts = canal(g, novoId(), 'jogos', ChannelType.GuildText);
	const registros = canal(g, novoId(), 'registros', ChannelType.GuildText);
	await definirCanalPadrao(g, registros.id);

	let fora = false;
	let produtos: any[] = ['A', 'B', 'C', 'D'].map((n) => jogo(n));
	/** `exatas`: o estoque que a loja mostra quando pergunto só desse produto. */
	let variantes: any[] = [];
	let exatas: any[] | null = null;
	globalThis.fetch = (async (u: unknown) => {
		const url = new URL(String(u));
		if (fora) throw foraDoAr();
		const rota = url.pathname.replace('/api/v2', '');
		if (rota === '/store') return json({ id: 'loja1', name: 'Loja', url: 'https://loja.example', icon: null, currency: 'BRL' });
		const lista: Record<string, any[]> = { '/products': produtos, '/variants': url.searchParams.has('product') && exatas ? exatas : variantes, '/categories': [] };
		return lista[rota] ? json({ items: lista[rota], next_cursor: null }) : json({}, 404);
	}) as typeof fetch;

	const deVerdade = Date.now;
	let adiante = 0;
	Date.now = () => deVerdade() + adiante;
	const passar = async (ms: number) => ((adiante += ms), await verificarJogosNoTempo(client));
	const saiu = () => posts.mensagens.map((m: any) => /(?:Jogo|Edição) \w+/.exec(textos(m.p))?.[0].split(' ')[1]);
	const novos = async (fazer: () => Promise<unknown>) => {
		const antes = posts.mensagens.length;
		await fazer();
		return saiu().slice(antes) as string[];
	};
	const avisos = async () => (await _filasVazias(), registros.mensagens.filter((m: any) => comoJson(m.p).includes('Postagem automática de jogos') && comoJson(m.p).includes('Motivo')).length);
	const abrir = async () => (await clicar(g, 'botao', 'jgt:abrir', dono)).ultimo;
	const tocar = async (id: string, mais: object = {}, tipo: any = 'botao') => (await clicar(g, tipo, id, dono, mais)).ultimo;
	const ler = () => lerJogosNoTempo(g.id);

	// ---------- Antes de configurar ----------
	igual([ler().ativo, ler().intervaloMin, ler().quantidade], [false, 1440, 1], 'começa desligada, um jogo a cada 24 horas');
	let p = await abrir();
	tela('jogos-desligada', p);
	ok(botaoDe(p, 'jgt:ligar').disabled && botaoDe(p, 'jgt:postar').disabled && textos(p).includes('Falta: escolher o canal'), 'sem canal nem produtos, não liga e diz o que falta');
	const c = lerProdutos(g.id);
	Object.assign(c.jogos, { canalId: posts.id, produtos: ['prod_A', 'prod_B', 'prod_C', 'prod_D', 'prod_ed'], escolheuProdutos: true });
	salvarProdutos(g.id, c);
	igual((await clicar(g, 'botao', 'jgt:ligar', comum)).ultimo?.components ? [ler().ativo, posts.mensagens.length] : [ler().ativo, posts.mensagens.length], [false, 0], 'quem não pode usar os Produtos não liga');

	// ---------- Ligar, e um jogo por vez ----------
	fora = true;
	p = await tocar('jgt:ligar');
	ok(textos(p).includes('Não liguei') && !ler().ativo && !ler().proxima, 'com a loja fora do ar, não liga e avisa');
	fora = false;
	const ciclo = await novos(() => tocar('jgt:ligar'));
	igual([ciclo.length, ler().ativo, ler().proxima - Date.now() > 24 * HORA - MIN], [1, true, true], 'ao ligar, o primeiro sai na hora e o próximo em 24 horas');
	ok(comoJson(posts.mensagens[0].p).includes('https://loja.example/') && comoJson(posts.mensagens[0].p).includes('Comprar Agora'), 'é o post de jogo de sempre, com o link da loja');
	igual(await novos(() => passar(23 * HORA)), [], 'antes da hora, nada sai');
	ciclo.push(...(await novos(() => passar(HORA + MIN))));
	igual(ciclo.length, 2, 'na hora, sai um');
	igual(await novos(() => passar(MIN)), [], 'e só um');
	igual([await novos(() => postarJogosDaVez(g, { agendada: true })), await postarJogosDaVez(g, { agendada: true })], [[], null], 'duas voltas do relógio ao mesmo tempo não postam duas vezes');
	// O bot reinicia: a hora guardada continua valendo
	pararJogosNoTempo();
	banco.salvarModulo(g.id, 'jogos_no_tempo', JSON.parse(JSON.stringify(banco.lerModulo(g.id, 'jogos_no_tempo', () => ({})))));
	iniciarJogosNoTempo(client);
	igual(await novos(() => verificarJogosNoTempo(client)), [], 'reiniciar não adianta o post');
	ciclo.push(...(await novos(() => passar(24 * HORA))), ...(await novos(() => passar(24 * HORA))));
	igual([...ciclo].sort(), ['A', 'B', 'C', 'D'], 'os quatro jogos saem antes de algum repetir');
	const repetidos = [...(await novos(() => passar(24 * HORA))), ...(await novos(() => passar(24 * HORA)))];
	igual(repetidos, ciclo.slice(0, 2), 'depois, volta o que saiu há mais tempo');
	// Desligado por três dias: sai um, não três
	igual((await novos(() => passar(80 * HORA))).length, 1, 'depois de dias desligado, sai um só');
	igual([await novos(() => passar(MIN)), ler().proxima > Date.now()], [[], true], 'e o seguinte espera o intervalo');

	// ---------- Só o que a loja tem agora ----------
	produtos = [...produtos.map((x) => ({ ...x, available_quantity: 0 })), jogo('E'), jogo('fora', { active: false })];
	igual(await novos(() => passar(25 * HORA)), [], 'tudo esgotado: nada sai (e o que não foi escolhido também não)');
	ok(ler().ultimoErro.motivo.includes('nenhum jogo com estoque') && ler().proxima - Date.now() > 20 * HORA, 'espero a próxima vez');
	igual(await avisos(), 1, 'e isso não vira registro de erro (só a loja fora do ar, ao ligar)');
	produtos = produtos.map((x) => (x.id === 'prod_B' ? { ...x, available_quantity: 47 } : x));
	igual(await novos(() => passar(25 * HORA)), ['B'], 'voltou o estoque de um: sai ele');
	ok(textos(posts.mensagens.at(-1).p).includes('47') && !ler().ultimoErro, 'com as unidades de agora');
	// Edições (variações): o estoque de cada uma é conferido na hora
	produtos = [jogo('ed', { has_variants: true, name: 'Edições', inventory_tracked: false, available_quantity: null })];
	variantes = [edicao('X', 3), edicao('Y', 3)];
	Date.now = deVerdade;
	adiante += 25 * HORA;
	Date.now = () => deVerdade() + adiante;
	await buscarCatalogo({ atualizar: true });
	exatas = [edicao('X', 0), edicao('Y', 2)];
	// A X é a primeira da fila
	mudarJogosNoTempo(g.id, (x: any) => (x.postados = ['var_Y']));
	igual(await novos(() => verificarJogosNoTempo(client)), ['Y'], 'a edição que esgotou agora fica de fora');
	exatas = null;
	variantes = [];
	produtos = ['A', 'B', 'C', 'D'].map((n) => jogo(n));

	// ---------- O painel ----------
	p = await tocar('jgt:quantidade', { values: ['3'] }, 'lista');
	igual([ler().quantidade, menusDe(p).find((m) => m.custom_id === 'jgt:quantidade').options.find((o: any) => o.default).value], [3, '3'], 'três jogos por vez');
	await tocar('jgt:quantidade', { values: ['99'] }, 'lista');
	igual(ler().quantidade, 3, 'um valor que não está no menu não vale');
	const tres = await novos(() => passar(25 * HORA));
	igual([tres.length, new Set(tres).size], [3, 3], 'saem três jogos diferentes');
	const ultima = ler().ultima;
	p = await tocar('jgt:intervalo', { values: ['360'] }, 'lista');
	igual([ler().intervaloMin, ler().proxima], [360, ultima + 6 * HORA], 'o intervalo novo vale na hora, contado da última postagem');
	ok(textos(p).includes('a cada 6 horas'), 'e o painel mostra');
	igual([(await novos(() => passar(5 * HORA))).length, (await novos(() => passar(HORA + MIN))).length], [0, 3], 'sem reiniciar, já sai no tempo novo');
	const m = await clicar(g, 'lista', 'jgt:intervalo', dono, { values: ['outro'] });
	checarModal('Intervalo', m.modal);
	const escrever = (tempo: string) => tocar('jgt:m:intervalo', { campos: { tempo } }, 'modal');
	p = await escrever('1h30');
	igual(ler().intervaloMin, 90, 'um tempo escrito à mão');
	ok(menusDe(p).find((x) => x.custom_id === 'jgt:intervalo').options.some((o: any) => o.default && o.label === 'A cada 1 hora e 30 minutos'), 'ele aparece no menu');
	for (const [t, motivo] of [['5 minutos', 'menor tempo'], ['40 dias', 'maior tempo'], ['quando der', 'Não entendi']]) {
		p = await escrever(t);
		ok(textos(p).includes(motivo) && ler().intervaloMin === 90, `${t}: não vale, e diz por quê`);
	}
	igual([lerIntervalo('36'), lerIntervalo('2 dias'), lerIntervalo('45 min'), lerIntervalo('0')], [2160, 2880, 45, null], 'só o número conta como horas');
	igual([60, 1440, 2880, 4320, 90, 10].map(cadaQuanto), ['a cada 1 hora', 'a cada 24 horas', 'a cada 48 horas', 'a cada 3 dias', 'a cada 1 hora e 30 minutos', 'a cada 10 minutos'], 'o tempo por extenso');
	mudarJogosNoTempo(g.id, (x: any) => (x.quantidade = 1));
	igual((await novos(() => tocar('jgt:postar'))).length, 1, 'Postar agora posta o próximo');
	ok(ler().proxima - Date.now() > 89 * MIN, 'e o intervalo recomeça');
	tela('jogos-ligada', await abrir());
	const doTipo = (await clicar(g, 'botao', 'prod:tipo:jogos', dono)).ultimo;
	tela('jogos-painel', doTipo);
	ok(textos(doTipo).includes('Postagem automática') && botaoDe(doTipo, 'jgt:abrir'), 'o painel de Jogos leva até ela');
	ok(resumoProdutos(g).includes('Jogos'), 'o painel principal mostra os Jogos ligados');

	// Um jogo novo que saiu sozinho (ou por Postar agora) também conta como já postado
	await clicar(g, 'lista', 'prod:postar:jogos', dono, { values: ['prod_C'] });
	igual(ler().postados.at(-1), 'prod_C', 'um jogo postado pelo outro painel vai para o fim da fila');

	// ---------- Erros ----------
	const antes = await avisos();
	fora = true;
	await passar(91 * MIN);
	igual([ler().ultimoErro.vezes, await avisos(), Math.round((ler().proxima - Date.now()) / MIN)], [1, antes, 15], 'a loja fora do ar: tento de novo em 15 minutos, sem alarme');
	await passar(16 * MIN);
	await passar(16 * MIN);
	await passar(16 * MIN);
	igual(await avisos(), antes + 1, 'a terceira falha seguida vira registro, uma vez só');
	ok(textos(await abrir()).includes('Problema'), 'e o painel mostra');
	fora = false;
	igual([(await novos(() => passar(16 * MIN))).length, ler().ultimoErro], [1, null], 'a loja voltou: sai um e o problema some');
	// O Discord recusa sempre um dos posts: sai outro no lugar
	const proximo = ordemDosJogos(['A', 'B', 'C', 'D'].map((n) => ({ id: `prod_${n}` })), ler().postados)[0].id.slice(5);
	posts.falharEnvio = (x: any) => (comoJson(x).includes(`Jogo ${proximo}`) ? erroDoDiscord(50035, 400) : undefined);
	const noLugar = await novos(() => passar(91 * MIN));
	ok(noLugar.length === 1 && noLugar[0] !== proximo, 'um post recusado não trava a fila');
	posts.falharEnvio = () => erroDoDiscord(50013, 403);
	igual(await novos(() => passar(91 * MIN)), [], 'sem permissão no canal, nada sai');
	igual(await avisos(), antes + 2, 'e o registro diz na hora');
	posts.falharEnvio = undefined;

	p = await tocar('jgt:ligar');
	igual([ler().ativo, ler().proxima, await novos(() => passar(200 * HORA))], [false, null, []], 'desligada, não sai mais nada');
	pararJogosNoTempo();
	Date.now = deVerdade;
});
