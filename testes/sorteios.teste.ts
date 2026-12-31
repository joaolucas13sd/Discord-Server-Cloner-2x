/* Sorteios e leilões: servidor fora do ar na hora do fim, o anúncio que falha no meio e cliques repetidos. */
import { ChannelType } from 'discord.js';
import { DONO, OUTRO, SRC, ate, banco, canal, clicar, client, conferir, criarServidor, dms, esperar, falharVezes, foraDoAr, idsDe, igual, membro, novoId, ok, textos } from './apoio/discord';

const { encerrarSorteio, iniciarSorteador, pararSorteador } = require(`${SRC}/sorteios/sorteador`);
const { iniciarSorteioDiario, padraoDiario, pararSorteioDiario, verificarDiario } = require(`${SRC}/sorteios/diario`);
const { criarRascunho, encerrarLeilao, enviarLeilao, iniciarLeiloes, mudarLeilao, pararLeiloes, registrarLance } = require(`${SRC}/leilao/leiloeiro`);
const { verLeiloes } = require(`${SRC}/leilao/dados`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const MINUTO = 60_000;

/** Quantas vezes o bot marca "olhar de novo em menos de 1 segundo" enquanto `fazer` roda (um relógio girando em falso). */
async function giros(fazer: () => Promise<unknown>): Promise<number> {
	const original = globalThis.setTimeout;
	let n = 0;
	(globalThis as any).setTimeout = (f: any, ms: number, ...resto: any[]) => {
		if (ms >= 200 && ms < 1000) n++;
		return original(f, ms, ...resto);
	};
	try {
		await fazer();
	} finally {
		globalThis.setTimeout = original;
	}
	return n;
}

conferir('sorteios e leilões', async () => {
	_mudarEsperas([1, 1, 1]);
	require(`${SRC}/sorteios/banco`).abrir();
	const g = criarServidor('730000000000000001', 'Loja de teste', DONO);
	const dono = g.members.cache.get(DONO);
	const pessoa = membro(g, OUTRO, []);
	const c = canal(g, novoId(), 'sorteios', ChannelType.GuildText);
	const base = (id: string, mudar: any = {}) => ({
		id,
		guildId: g.id,
		titulo: `Prêmio ${id}`,
		descricao: 'Boa sorte!',
		vencedores: 1,
		duracao: { valor: 1, unidade: 'horas' },
		canalId: c.id,
		cargosPermitidos: [],
		cargosDuplos: [],
		premio: null,
		status: 'rascunho',
		participantes: {},
		mensagemId: null,
		terminaEm: null,
		ganhadores: [],
		entregas: {},
		autorId: DONO,
		criadoEm: Date.now(),
		enviadoEm: null,
		encerradoEm: null,
		...mudar,
	});
	const ver = (id: string) => banco.obterSorteio(id);
	const novos = (desde: number) => c.mensagens.slice(desde);

	// ---------- Enviar duas vezes ----------
	banco.criarSorteio(base('aaaa0001'));
	c.demorarEnvio = 20;
	const cliques = await Promise.all([1, 2, 3].map(() => clicar(g, 'botao', 'srt:enviar:aaaa0001', dono)));
	c.demorarEnvio = 0;
	igual([c.mensagens.length, ver('aaaa0001').status], [1, 'ativo'], 'três cliques em "Enviar": uma mensagem só');
	ok(cliques.every((x) => /aaaa0001/.test(JSON.stringify(x.ultimo))), 'e os três veem o sorteio que saiu');

	// ---------- O servidor fora do ar na hora do fim ----------
	banco.atualizarSorteio('aaaa0001', (x: any) => Object.assign(x, { participantes: { [OUTRO]: 1 }, terminaEm: Date.now() - 1000 }));
	for (const [caso, tirar, voltar] of [
		['servidor fora do ar', () => (g.available = false), () => (g.available = true)],
		['bot fora do servidor', () => client.guilds.cache.delete(g.id), () => client.guilds.cache.set(g.id, g)],
	] as const) {
		tirar();
		const n = await giros(async () => {
			iniciarSorteador(client);
			await esperar(700);
		});
		ok(n <= 1, `${caso}: o relógio não fica girando em falso`, n);
		igual([ver('aaaa0001').status, ver('aaaa0001').adiado ?? null], ['ativo', null], `${caso}: o sorteio espera`);
		pararSorteador();
		voltar();
	}

	// ---------- Voltou, mas o Discord falha ao atualizar a mensagem ----------
	{
		const antes = c.mensagens.length;
		c.falharEdicao = foraDoAr;
		iniciarSorteador(client);
		ok(await ate(() => ver('aaaa0001').status === 'encerrado' && ver('aaaa0001').aConcluir?.vezes === 1), 'encerra e guarda o que falta contar');
		igual([novos(antes).length, ver('aaaa0001').ganhadores], [0, [OUTRO]], 'sem conseguir tirar o botão "Participar", o anúncio espera');
		pararSorteador();
		c.falharEdicao = undefined;
		banco.atualizarSorteio('aaaa0001', (x: any) => (x.aConcluir.ate = 0));
		iniciarSorteador(client);
		ok(await ate(() => !ver('aaaa0001').aConcluir), 'na tentativa seguinte, termina');
		igual(novos(antes).length, 1, 'com um anúncio só');
		ok(/Sorteio encerrado/.test(JSON.stringify(c.mensagens[0].components.map((x: any) => x.toJSON()))), 'e a mensagem do sorteio mostra que ele acabou');
	}

	// ---------- Cancelar um sorteio que acabou de terminar ----------
	{
		banco.criarSorteio(base('aaaa0002', { status: 'ativo', enviadoEm: Date.now(), terminaEm: Date.now() + 60 * MINUTO, participantes: { [OUTRO]: 1 } }));
		// O sorteio termina enquanto o Discord confirma o clique
		const r = await clicar(g, 'botao', 'srt:cancelar-sim:aaaa0002', dono, {
			get recusa() {
				banco.atualizarSorteio('aaaa0002', (x: any) => Object.assign(x, { status: 'encerrado', ganhadores: [OUTRO], encerradoEm: Date.now() }));
				return undefined;
			},
		});
		igual(ver('aaaa0002').status, 'encerrado', 'um sorteio que terminou não vira cancelado');
		ok(/não cancelei/i.test(textos(r.ultimo)), 'e quem clicou fica sabendo');
		igual('erro' in (await encerrarSorteio('aaaa0002')), true, 'nem é encerrado duas vezes');
		pararSorteador();
	}

	// ---------- Sorteio diário ----------
	{
		const h = criarServidor('730000000000000002', 'Outra loja', DONO);
		const dia = Date.parse('2026-12-10T22:00:00Z');
		for (const s of [g, h]) banco.salvarModulo(s.id, 'sorteio_diario', { ...padraoDiario(), ativo: true, horario: 0, canalId: null });
		iniciarSorteioDiario(client);
		g.available = false;
		dms.length = 0;
		for (let k = 0; k < 3; k++) await verificarDiario(dia + k * 11 * MINUTO);
		const avisos = () => dms.filter((x) => /não saiu/.test(textos(x.p))).map((x) => (/Outra loja/.test(textos(x.p)) ? 'outra' : 'teste'));
		igual(avisos(), ['outra'], 'o servidor fora do ar não gasta as tentativas do dia (e não atrapalha o outro)');
		g.available = true;
		for (let k = 3; k < 6; k++) await verificarDiario(dia + k * 11 * MINUTO);
		igual(avisos(), ['outra', 'teste'], 'quando ele volta, as tentativas começam');
		pararSorteioDiario();
	}

	// ---------- Leilões ----------
	{
		const lance = (id: string, valor: number, quem = pessoa) => registrarLance(quem, id, valor);
		const criar = async (titulo: string) => {
			const { l } = criarRascunho(g, DONO, { titulo, descricao: '', inicial: 100, incremento: 100, duracao: 60 * MINUTO });
			mudarLeilao(g.id, l.id, (x: any) => (x.canalId = c.id));
			const r = await enviarLeilao(g, l.id);
			ok(r.ok, `${titulo}: enviado`, r);
			return l.id;
		};
		const ler = (id: string) => verLeiloes(g.id).leiloes[id];
		const mensagemDe = (id: string) => c.mensagens.find((m: any) => m.id === ler(id).mensagemId);
		banco.salvarModulo(g.id, 'leiloes', { ...(verLeiloes(g.id) ?? {}), config: { ...require(`${SRC}/leilao/dados`).padraoLeiloes().config, topico: false }, leiloes: {} });

		// Dois cliques em "Enviar de novo"
		const a = await criar('Conta rara');
		c.demorarEnvio = 20;
		const doLeilao = () => c.mensagens.filter((m: any) => idsDe(m.p).some((x: string) => x?.endsWith(a)));
		await Promise.all([clicar(g, 'botao', `lei:reenviar:${a}`, dono), clicar(g, 'botao', `lei:reenviar:${a}`, dono)]);
		c.demorarEnvio = 0;
		igual([doLeilao().length, doLeilao()[0]?.id === ler(a).mensagemId], [1, true], 'dois cliques em "Enviar de novo": fica uma mensagem só, a que vale');

		// O fim com o Discord fora do ar
		lance(a, 500);
		const antes = c.mensagens.length;
		c.falharEdicao = foraDoAr;
		const fim = await encerrarLeilao(g.id, a, g);
		ok(fim.ok && ler(a).aConcluir?.falta.includes('canal'), 'encerrou, e o anúncio espera a mensagem ser atualizada', ler(a).aConcluir);
		igual(c.mensagens.length, antes, 'sem anunciar pela metade');
		c.falharEdicao = undefined;
		mudarLeilao(g.id, a, (x: any) => (x.aConcluir.ate = 0));
		iniciarLeiloes(client);
		ok(await ate(() => !ler(a).aConcluir), 'na tentativa seguinte, termina');
		igual(c.mensagens.length, antes + 1, 'com um anúncio só');
		ok(!idsDe(mensagemDe(a).p).some((x: string) => x?.startsWith('leilao:lance')), 'e a mensagem do leilão não tem mais "Dar lance"');
		pararLeiloes();

		// Uma falha curta na edição nem aparece
		const b = await criar('Conta comum');
		lance(b, 500);
		c.falharEdicao = falharVezes(1, foraDoAr);
		await encerrarLeilao(g.id, b, g);
		igual(ler(b).aConcluir, null, 'uma falha curta é repetida na hora');
		c.falharEdicao = undefined;

		// O servidor sai do ar no meio do "dou-lhe"
		const d = await criar('Conta única');
		lance(d, 500);
		iniciarLeiloes(client);
		mudarLeilao(g.id, d, (x: any) => (x.dole = { etapa: 3, proxima: Date.now() - 1000, por: DONO }));
		g.available = false;
		const n = await giros(async () => {
			require(`${SRC}/leilao/leiloeiro`).reprogramarLeiloes();
			await esperar(600);
		});
		ok(n <= 1 && ler(d).status === 'ativo', 'servidor fora do ar: o leilão espera, sem girar em falso', n);
		pararLeiloes();
		g.available = true;
		iniciarLeiloes(client);
		igual([ler(d).status, ler(d).dole], ['ativo', null], 'e a contagem que ficou no meio recomeça do zero');
		mudarLeilao(g.id, d, (x: any) => (x.dole = { etapa: 3, proxima: Date.now() - 5 * MINUTO, por: DONO }));
		require(`${SRC}/leilao/leiloeiro`).reprogramarLeiloes();
		await esperar(400);
		igual([ler(d).status, ler(d).dole], ['ativo', null], 'uma contagem muito atrasada para, em vez de vender');
		mudarLeilao(g.id, d, (x: any) => (x.dole = { etapa: 3, proxima: Date.now() - 100, por: DONO }));
		require(`${SRC}/leilao/leiloeiro`).reprogramarLeiloes();
		ok(await ate(() => ler(d).status === 'encerrado', 2000), 'a contagem na hora certa vende');
		pararLeiloes();
	}
});
