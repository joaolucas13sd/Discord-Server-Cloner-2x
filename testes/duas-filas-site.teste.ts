/* As duas filas de entrega nas mesmas rotas do site: uma busca só para as que estão ligadas, e o problema de uma não chega na outra. */
import { conferir, igual, membro, novoId, ok } from './apoio/discord';
import * as D from './apoio/decoracoes';
import { calma, lojaCom, mod } from './apoio/filas';
import * as N from './apoio/nitro';
import { MINUTO, andar, rotas, site } from './apoio/site';

const { DECORACOES } = D, { NITRO } = N;
const { mudarConfig } = mod('filas/dados');
const { bancoDa } = mod('filas/banco');
const { situacaoDoSite, estadoDoSite, falhaDosAvisos, lerDoSite } = mod('filas/site');
const { mudar } = mod('filas/acoes');
const { quantosNaSaida, historicoDe } = mod('filas/pedidos');
const DE_NITRO = '📂 FILA DE ESPERA', DE_DECORACOES = '🎨 DECORAÇÕES DE PERFIL';

/** As duas dão uma volta juntas, como no bot de verdade. */
const voltas = () => Promise.all([N.volta(), D.volta()]);
/** A volta do relógio, sem pressa: cada fila só fala com o site se já está na hora. */
const relogios = () => Promise.all([N.relogio(), D.relogio()]);
/** O que o bot pediu ao site enquanto `fazer` acontecia. */
async function chamadas(fazer: () => Promise<unknown>): Promise<[string, any][]> {
	const antes = site.pedidas.length;
	await fazer();
	return site.pedidas.slice(antes).filter((x) => x.rota.startsWith('nitro/')).map((x) => [x.rota.slice(6), x.dados]);
}
/** Quantas vezes o bot foi buscar os avisos, mesmo sem chegar lá. As novas tentativas da mesma chamada contam uma vez. */
async function idasAoSite(fazer: () => Promise<unknown>): Promise<number> {
	const { fetch } = globalThis;
	const ids = new Set<string>();
	globalThis.fetch = ((url: any, init: any) => {
		if (String(url).endsWith('/nitro/eventos/pegar')) ids.add(init.headers['webhook-id']);
		return fetch(url, init);
	}) as typeof fetch;
	await fazer();
	globalThis.fetch = fetch;
	return ids.size;
}
const buscas = (c: [string, any][]) => c.filter(([rota]) => rota === 'eventos/pegar').map(([, dados]) => dados);
const AS_DUAS = { limite: 10, filas: ['discord_nitro', 'profile_decoration'] }, SO_NITRO = { limite: 10 }, SO_DECORACOES = { limite: 10, filas: ['profile_decoration'] };

conferir('as duas filas: a busca no site', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await lojaCom([NITRO, DECORACOES], '830000000000000002');
	const { cliente, entregador } = pessoas;
	// Uma compra com os dois: o mesmo número em cada fila
	const id = N.comprar(cliente.id);
	D.comprar(cliente.id, { pedido: { id } });
	await voltas();
	ok(N.canalDe(g, id) && D.canalDe(g, id), 'a mesma compra abre um canal em cada fila');

	// ---------- Uma chamada só ----------
	{
		andar(6 * MINUTO);
		const [xn, xd] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		const c = await chamadas(relogios);
		igual(buscas(c), [AS_DUAS], 'as duas filas ligadas são pedidas numa chamada só');
		igual([N.canalDe(g, xn).parent.name, D.canalDe(g, xd).parent.name], [DE_NITRO, DE_DECORACOES], 'e cada aviso vai para a fila dele');
		const confirmados = c.filter(([rota]) => rota === 'eventos/confirmar').map(([, dados]) => dados);
		igual([confirmados.length, confirmados[0].ids.length, confirmados[0].ids.map((x: string) => x.slice(0, 4)).sort(), confirmados[0].recusados], [1, 2, ['nte_', 'pde_'], []], 'os avisos das duas são confirmados juntos');
		igual(c.filter(([rota]) => rota === 'saude').map(([, dados]) => dados), [{}, { fila: 'profile_decoration' }], 'e os números do site são pedidos para cada uma');
		igual(await chamadas(relogios), [], 'antes da hora, ninguém busca de novo');
		andar(10_000);
		igual([await chamadas(() => N.relogio()), await chamadas(() => D.relogio())], [[['eventos/pegar', AS_DUAS]], []], 'o relógio de uma já serve para a outra, e sem aviso novo é só a busca');
	}
	// Uma é ligada enquanto a outra já está buscando, e várias telas pedem ao mesmo tempo
	{
		mudarConfig(DECORACOES, g.id, (c: any) => void (c.ativo = false));
		andar(11_000);
		const c = await chamadas(async () => {
			const primeira = lerDoSite(NITRO, g);
			mudarConfig(DECORACOES, g.id, (x: any) => void (x.ativo = true));
			await Promise.all([primeira, ...[DECORACOES, NITRO, DECORACOES, NITRO].map((f) => lerDoSite(f, g))]);
		});
		igual(buscas(c), [SO_NITRO, AS_DUAS], 'nunca são duas buscas ao mesmo tempo');
	}
	// Mais avisos do que cabem numa vez: o limite vale para cada fila
	{
		const quem = Array.from({ length: 23 }, () => membro(g, novoId(), [cargos.membro]));
		const ds = quem.map((m) => D.comprar(m.id)), ns = quem.slice(0, 12).map((m) => N.comprar(m.id));
		const c = await chamadas(voltas);
		igual([buscas(c).length, c.filter(([rota]) => rota === 'eventos/confirmar').map(([, x]) => x.ids.length)], [3, [20, 12, 3]], 'vinte por vez, dez de cada fila, até acabar');
		igual([ds.filter((x) => D.canalDe(g, x)?.parent.name === DE_DECORACOES).length, ns.filter((x) => N.canalDe(g, x)?.parent.name === DE_NITRO).length, site.avisosDe.nitro.length + site.avisosDe.decoracoes.length], [23, 12, 0], 'e todos entram na mesma volta, cada um na fila dele');
		for (const [cheia, vazia] of [[N, D], [D, N]]) {
			const muitos = quem.slice(0, 11).map((m) => cheia.comprar(m.id)), um = vazia.comprar(quem[0].id);
			igual([buscas(await chamadas(voltas)).length, muitos.filter((x) => cheia.canalDe(g, x)).length, !!vazia.canalDe(g, um)], [2, 11, true], 'uma com mais de dez e a outra com um: continuo até acabar');
		}
	}
	// Só uma ligada
	for (const [desligada, ligada, corpo] of [[D, N, SO_NITRO], [N, D, SO_DECORACOES]] as const) {
		const [fd, fl] = [desligada === N ? NITRO : DECORACOES, ligada === N ? NITRO : DECORACOES];
		mudarConfig(fd, g.id, (c: any) => void (c.ativo = false));
		const [preso, passa] = [desligada.comprar(cliente.id), ligada.comprar(cliente.id)];
		igual(buscas(await chamadas(voltas)), [corpo], `só com a ${fl.nome} ligada, a chamada é ${JSON.stringify(corpo)}`);
		igual([desligada.ver(g, preso), !!ligada.canalDe(g, passa), site.avisosDe[fd.id].length], [null, true, 1], `o pedido da ${fd.nome} espera no site`);
		mudarConfig(fd, g.id, (c: any) => void (c.ativo = true));
		await voltas();
		ok(desligada.canalDe(g, preso), 'ligada de novo, ele entra');
	}

	// ---------- O site com problema numa fila só ----------
	for (const [quebrada, boa, soBoa, soQuebrada] of [[N, D, SO_DECORACOES, SO_NITRO], [D, N, SO_NITRO, SO_DECORACOES]] as const) {
		const [fq, fb] = [quebrada === N ? NITRO : DECORACOES, boa === N ? NITRO : DECORACOES];
		site.quebraCom = fq.id;
		const [preso, passa] = [quebrada.comprar(cliente.id), boa.comprar(cliente.id)];
		const antes = (await registros()).length;
		igual(buscas(await chamadas(voltas)).slice(0, 1), [AS_DUAS], 'a primeira chamada é das duas');
		igual([quebrada.ver(g, preso), !!boa.canalDe(g, passa), /erro 500/.test(situacaoDoSite(fq, g.id).texto), /^lido /.test(situacaoDoSite(fb, g.id).texto)], [null, true, true, true], `${fq.nome} com erro no site: ${fb.nome} continua, na mesma volta`);
		const doErro = (await registros()).slice(antes).filter((x) => x.includes('erro 500'));
		igual([doErro.length, doErro[0].includes(`Registros › ${fq.nome}`)], [1, true], 'e só a fila com problema registra a falha');
		andar(11_000);
		igual(buscas(await chamadas(relogios)), [soBoa], 'enquanto uma espera, só a outra é pedida');
		andar(MINUTO);
		igual(buscas(await chamadas(relogios)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))), [soBoa, soQuebrada].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))), 'na hora de tentar de novo, a que tem problema vai sozinha');
		site.quebraCom = '';
		andar(2 * MINUTO);
		const semVoltar = (await registros()).length;
		await relogios();
		const doFim = (await registros()).slice(semVoltar).filter((x) => x.includes('O site voltou a responder'));
		igual([doFim.length, doFim[0]?.includes(`Registros › ${fq.nome}`)], [1, true], 'a equipe fica sabendo que voltou, só na fila que tinha parado');
		ok(quebrada.canalDe(g, preso) && /^lido /.test(situacaoDoSite(fq, g.id).texto), `quando o site volta, ${fq.nome} pega o que esperava`);
		andar(11_000);
		igual(buscas(await chamadas(relogios)), [AS_DUAS], 'e as duas voltam a ser pedidas juntas');
	}
	// O que é do site inteiro vale para as duas: não adianta perguntar de novo por cada uma
	{
		const pegar = rotas['nitro/eventos/pegar'];
		const problemas: [string, RegExp, () => void, () => void][] = [
			['fora do ar', /não respondeu/, () => void (site.fora = true), () => void (site.fora = false)],
			['com outro segredo', /recusou o segredo/, () => void (site.segredoErrado = true), () => void (site.segredoErrado = false)],
			['sem as rotas', /ainda não manda os pedidos/, () => void (site.semFila = 'nitro'), () => void (site.semFila = '')],
			['com chamadas demais', /devagar/, () => void (rotas['nitro/eventos/pegar'] = () => {
				throw Object.assign(new Error('devagar'), { status: 429, erro: 'limite' });
			}), () => void (rotas['nitro/eventos/pegar'] = pegar)],
		];
		for (const [como, texto, quebrar, consertar] of problemas) {
			quebrar();
			igual(await idasAoSite(voltas), 1, `com o site ${como}, é uma busca só`);
			igual([NITRO, DECORACOES].map((f) => texto.test(situacaoDoSite(f, g.id).texto)), [true, true], `e as duas dizem`);
			consertar();
			await voltas();
			igual([NITRO, DECORACOES].map((f) => /^lido /.test(situacaoDoSite(f, g.id).texto)), [true, true], 'e as duas voltam');
		}
	}
	// O banco de uma não abre: os avisos dela esperam no site, e a outra é pedida sozinha
	for (const [f, corpo] of [[DECORACOES, SO_NITRO], [NITRO, SO_DECORACOES]] as const) {
		const { problema } = bancoDa(f);
		bancoDa(f).problema = () => 'não abriu';
		igual(buscas(await chamadas(voltas)), [corpo], `sem o banco da ${f.nome}, só a outra é pedida`);
		bancoDa(f).problema = problema;
	}
	// Uma não consegue guardar: a outra segue, e nada dela é confirmado
	for (const [quebrada, boa] of [[N, D], [D, N]] as const) {
		const fq = quebrada === N ? NITRO : DECORACOES;
		const [preso, passa] = [quebrada.comprar(cliente.id), boa.comprar(cliente.id)];
		const { transacao } = bancoDa(fq);
		bancoDa(fq).transacao = () => {
			throw new Error('o disco recusou');
		};
		await voltas();
		bancoDa(fq).transacao = transacao;
		igual([quebrada.ver(g, preso), site.avisosDe[fq.id].length, !!boa.canalDe(g, passa), /o disco recusou/.test(situacaoDoSite(fq, g.id).texto)], [null, 1, true, true], `sem conseguir guardar na ${fq.nome}, o aviso dela não é confirmado, e a outra segue`);
		await voltas();
		ok(quebrada.canalDe(g, preso) && !site.avisosDe[fq.id].length, 'na próxima, ele entra');
	}
	// A confirmação das duas se perde: nada se repete
	{
		const antes = [N.canaisDosPedidos(g).length, D.canaisDosPedidos(g).length];
		const [xn, xd] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		site.quebradas.add('nitro/eventos/confirmar');
		await voltas();
		igual([site.avisosDe.nitro.length, site.avisosDe.decoracoes.length], [1, 1], 'sem confirmar, os avisos continuam no site');
		site.quebradas.clear();
		await voltas();
		igual([N.canaisDosPedidos(g).length, D.canaisDosPedidos(g).length, N.canaisDosPedidos(g, xn).length, D.canaisDosPedidos(g, xd).length, site.avisosDe.nitro.length, site.avisosDe.decoracoes.length], [antes[0] + 1, antes[1] + 1, 1, 1, 0, 0], 'e o mesmo aviso de novo não abre outro canal');
	}

	// ---------- O site que ainda não tem a fila de decorações ----------
	{
		site.semDecoracoes = true;
		const [preso, passa] = [D.comprar(cliente.id), N.comprar(cliente.id)];
		await voltas();
		igual([D.ver(g, preso), !!N.canalDe(g, passa), /^lido /.test(situacaoDoSite(NITRO, g.id).texto)], [null, true, true], 'a fila de Nitro segue igual');
		ok(/o site ainda não manda os pedidos de Decorações de Perfil/.test(situacaoDoSite(DECORACOES, g.id).texto), 'e a de decorações diz o que falta', situacaoDoSite(DECORACOES, g.id).texto);
		andar(11_000);
		igual(buscas(await chamadas(relogios)), [SO_NITRO], 'daí em diante, só o Nitro é pedido, como sempre foi');
		andar(11 * MINUTO);
		igual(buscas(await chamadas(relogios)), [AS_DUAS], 'a cada 10 minutos, pergunto de novo pelas duas');

		// A mesma compra está nas duas, e este site só olharia a de Nitro
		const antes = site.mudancasDe.nitro.length;
		mudar(DECORACOES, g, id, 'em_entrega', entregador);
		await calma();
		andar(11_000);
		await relogios();
		igual([site.mudancasDe.nitro.length, quantosNaSaida(DECORACOES, g.id), falhaDosAvisos(DECORACOES)], [antes, 1, null], 'a mudança da decoração espera: não vai parar no Nitro do mesmo número');
		site.semDecoracoes = false;
		await voltas();
		igual([D.canalDe(g, preso)?.parent.name, quantosNaSaida(DECORACOES, g.id), site.mudancasDe.decoracoes.some((x) => x.pedido_id === id && x.situacao === 'em_entrega'), site.mudancasDe.nitro.some((x) => x.fila)], [DE_DECORACOES, 0, true, false], 'quando a fila chega ao site, o pedido entra e a mudança vai para a fila certa');
	}
	// Só as decorações ligadas, num site que só conhece o Nitro
	{
		site.semDecoracoes = true;
		mudarConfig(NITRO, g.id, (c: any) => void (c.ativo = false));
		const xn = N.comprar(cliente.id);
		const recusados = site.recusadosDe.nitro.length;
		const c = await chamadas(voltas);
		igual([c.map(([rota]) => rota), site.avisosDe.nitro.length, site.recusadosDe.nitro.length - recusados, N.ver(g, xn), D.ver(g, xn)], [['eventos/pegar'], 1, 0, null, null], 'os avisos do Nitro que ele manda no lugar ficam como estão: nem confirmados, nem recusados');
		site.semDecoracoes = false;
		mudarConfig(NITRO, g.id, (c: any) => void (c.ativo = true));
		await voltas();
		ok(N.canalDe(g, xn), 'e entram quando a fila de Nitro é ligada');
	}
	// O site não conhece a fila só na hora de receber a mudança
	{
		const [xn, xd] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		await voltas();
		site.recusarMudanca = { status: 400, erro: 'fila_invalida' };
		mudar(DECORACOES, g, xd, 'em_atendimento', entregador);
		await calma();
		igual([quantosNaSaida(DECORACOES, g.id), /ainda não recebe as mudanças/.test(situacaoDoSite(DECORACOES, g.id).texto), historicoDe(D.ver(g, xd), 0).itens.some((x: any) => x.tipo === 'falha')], [1, true, false], 'uma fila que o site não conhece não é uma recusa: a mudança espera');
		site.recusarMudanca = null;
		mudar(NITRO, g, xn, 'em_atendimento', entregador);
		await calma();
		igual([quantosNaSaida(NITRO, g.id), quantosNaSaida(DECORACOES, g.id)], [0, 1], 'e a do Nitro vai na hora');
		andar(11 * MINUTO);
		await relogios();
		igual([quantosNaSaida(DECORACOES, g.id), site.mudancasDe.decoracoes.at(-1)!.pedido_id], [0, xd], 'em 10 minutos, tento de novo');
	}
	// Uma resposta estranha não para o Nitro
	{
		const pegar = rotas['nitro/eventos/pegar'];
		const [xn, xd] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		rotas['nitro/eventos/pegar'] = (d) => {
			const r = pegar(d);
			return d.filas?.length === 2 ? { filas: ['profile_decoration'], eventos: r.eventos.filter((e: any) => e.fila === 'profile_decoration') } : r;
		};
		igual(buscas(await chamadas(voltas)), [AS_DUAS, SO_NITRO, SO_DECORACOES], 'se a resposta das duas esquece o Nitro, cada uma é pedida sozinha');
		igual([!!N.canalDe(g, xn), !!D.canalDe(g, xd), estadoDoSite(NITRO).semRota], [true, true, false], 'e nenhum pedido fica para trás');
		const outra: any = { ...N.aviso(cliente.id), fila: 'outra_fila' };
		rotas['nitro/eventos/pegar'] = (d) => {
			const r = pegar(d);
			return { ...r, eventos: [...r.eventos, outra] };
		};
		const c = await chamadas(voltas);
		igual([c.map(([rota]) => rota).filter((x) => x === 'eventos/confirmar'), N.ver(g, outra.pedido.id), D.ver(g, outra.pedido.id), /^lido /.test(situacaoDoSite(NITRO, g.id).texto)], [[], null, null, true], 'um aviso de uma fila que não pedi não entra em nenhuma, e não atrapalha');
		rotas['nitro/eventos/pegar'] = pegar;
		await voltas();
	}

	// Um aviso recusado conta só na fila dele, mesmo quando o site não diz os números
	{
		const saude = rotas['nitro/saude'];
		rotas['nitro/saude'] = () => {
			throw Object.assign(new Error('x'), { status: 500, erro: 'interno' });
		};
		andar(6 * MINUTO);
		D.comprar(cliente.id, { itens: [{ ...D.aviso(cliente.id).itens[0], tipo: 'discord_nitro' }] });
		await voltas();
		igual([NITRO, DECORACOES].map((f) => situacaoDoSite(f, g.id)).map((x: any) => [x.bom, /1 aviso recusado/.test(x.texto)]), [[true, false], [false, true]], 'o painel de cada fila mostra só os recusados dela');
		rotas['nitro/saude'] = saude;
	}

	// ---------- O documento do site ----------
	{
		const { doc } = D.conferirDocumento('fila-de-decoracoes-site.md');
		const linhas = [...doc.matchAll(/^\| (.+?) \| (.+?) \| (.+?) \|$/gm)].map((m) => m.slice(1));
		/** As colunas do Nitro e das decorações. */
		const daTabela = (nome: string) => linhas.find(([x]) => x === nome)!.slice(1);
		igual(daTabela('Buscar').map((x) => JSON.parse(x.replace(/`/g, ''))), [SO_NITRO, AS_DUAS], 'a busca é como o documento diz, só com o Nitro e com as duas');
		igual(daTabela('Tipos de aviso').map((x) => [...x.matchAll(/`(\w+)`/g)].map((m) => m[1])), [NITRO, DECORACOES].map((f) => ['PAID', 'UPDATED', 'CANCELLED'].map((x) => `${f.site.evento}_${x}`)), 'os tipos de aviso também');
		ok(daTabela('Contar uma mudança')[1].startsWith(`\`"fila": "${DECORACOES.site.tipo}"\``) && doc.includes(`\`${DECORACOES.site.recusa}\``), 'e o nome da fila e o motivo de recusa');
		for (const rota of ['eventos/pegar', 'eventos/confirmar', 'saude?fila=profile_decoration', 'status']) ok(doc.includes(`/v1/bot/nitro/${rota}\``), `a rota ${rota} está lá`);
	}
});
