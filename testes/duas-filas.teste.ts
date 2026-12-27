/* As duas filas de entrega ligadas ao mesmo tempo: cada uma com a categoria, os canais, os pedidos e a equipe dela, e nada do que acontece numa mexe na outra. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType } from 'discord.js';
import { SRC, banco, cargo, client, comoJson, conferir, escrever, igual, membro, novoId, ok, textos } from './apoio/discord';
import * as D from './apoio/decoracoes';
import { apagar, calma, entra, escreve, lojaCom, mod, pode, sai } from './apoio/filas';
import * as N from './apoio/nitro';
import { MINUTO, andar, cl, rotas, site } from './apoio/site';

const { DECORACOES } = D, { NITRO } = N;
const { contar, perderCanal, historicoDe } = mod('filas/pedidos');
const { lerConfig, mudarConfig, filaDoCanal } = mod('filas/dados');
const { definirCategoria, resumoDaFila } = mod('filas/painel');
const { bancoDa } = mod('filas/banco');
const { pararFila, iniciarFila } = mod('filas/rodada');
const { situacaoDoSite, estadoDoSite, falhaDosAvisos } = mod('filas/site');
const { mudar } = mod('filas/acoes');
const { quantosNaSaida } = mod('filas/pedidos');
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
const buscas = (c: [string, any][]) => c.filter(([rota]) => rota === 'eventos/pegar').map(([, dados]) => dados);
const AS_DUAS = { limite: 10, filas: ['discord_nitro', 'profile_decoration'] }, SO_NITRO = { limite: 10 }, SO_DECORACOES = { limite: 10, filas: ['profile_decoration'] };

conferir('as duas filas juntas', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await lojaCom([NITRO, DECORACOES], '830000000000000001');
	const { cliente, outroCliente, entregador, gerente } = pessoas;
	const categorias = () => [...g.channels.cache.values()].filter((c: any) => c.type === ChannelType.GuildCategory).map((c: any) => c.name).sort();
	const clicar = (id: string, quem: any, c: any, op: any = {}) => cl(g, 'botao', id, quem, { channelId: c.id, ...op });

	// ---------- Uma compra com os dois: um canal em cada fila ----------
	const id = N.comprar(cliente.id, { pedido: { total_centavos: 899 } });
	igual(D.comprar(cliente.id, { pedido: { id, total_centavos: 1990 } }), id, 'o mesmo pedido nas duas');
	await voltas();
	const doNitro = N.canalDe(g, id), daDecoracao = D.canalDe(g, id);
	ok(doNitro && daDecoracao && doNitro.id !== daDecoracao.id, 'cada fila abriu o canal dela');
	igual([doNitro.parent.name, daDecoracao.parent.name, categorias()], [DE_NITRO, DE_DECORACOES, [DE_DECORACOES, DE_NITRO].sort()], 'cada canal na categoria da fila dele');
	igual([doNitro.name.replace(/[0-9a-f]{8}$/, ''), daDecoracao.name.replace(/[0-9a-f]{8}$/, '')], ['🕕・lorena・AM-', '🎨・lorena・AM-'], 'e cada um com o nome da fila dele');
	const [tn, td] = [textos(N.cartoes(doNitro)[0].p), textos(D.cartoes(daDecoracao)[0].p)];
	ok(tn.includes('Pagamento confirmado') && tn.includes('DISCORD NITRO - 1 MÊS') && tn.includes('R$ 8,99') && !/DECORAÇÃO|[Dd]ecoraç/.test(tn), 'o canal do Nitro só fala do Nitro', tn);
	ok(td.includes('🎨 PAGAMENTO CONFIRMADO') && td.includes(`DECORAÇÃO DE PERFIL - ${D.FAIXA}`) && td.includes('R$ 19,90') && !/DISCORD NITRO|1 MÊS/.test(td), 'o canal da decoração só fala da decoração', td);
	igual([contar(NITRO, g.id).aguardando, contar(DECORACOES, g.id).aguardando], [1, 1], 'cada fila conta o seu');
	igual([filaDoCanal(g.id, doNitro.id)?.id, filaDoCanal(g.id, daDecoracao.id)?.id, filaDoCanal(g.id, novoId())], ['nitro', 'decoracoes', null], 'o bot sabe de que fila é cada canal');
	igual([site.mudancasDe.nitro.map((x) => x.canal.id), site.mudancasDe.decoracoes.map((x) => x.canal.id)], [[doNitro.id], [daDecoracao.id]], 'e cada canal foi contado ao site na fila dele');
	igual([Object.keys(site.mudancasDe.nitro[0]), site.mudancasDe.decoracoes[0].fila], [['id', 'pedido_id', 'situacao', 'anterior', 'em', 'atendente', 'motivo', 'canal'], 'profile_decoration'], 'a mudança do Nitro é como sempre foi, e a da decoração diz a fila dela');

	// ---------- O botão de uma não mexe no pedido da outra, nem com o mesmo número ----------
	const antesD = JSON.stringify(D.ver(g, id));
	await clicar(`ntr:status:${id}`, entregador, doNitro);
	await cl(g, 'lista', `ntr:mudar:${id}`, entregador, { channelId: doNitro.id, efemera: true, values: ['em_entrega'] });
	await calma();
	igual([N.ver(g, id).situacao, JSON.stringify(D.ver(g, id)) === antesD, site.mudancasDe.decoracoes.length], ['em_entrega', true, 1], 'mudar o do Nitro não toca no da decoração');
	await escreve(daDecoracao, entregador, 'já vou aplicar');
	igual([D.ver(g, id).situacao, N.ver(g, id).situacao], ['em_atendimento', 'em_entrega'], 'escrever no canal da decoração só assume a decoração');
	const soDecoracao = D.comprar(outroCliente.id);
	const soNitro = N.comprar(outroCliente.id);
	await voltas();
	for (const [prefixo, pedido, f] of [['ntr', soDecoracao, D], ['dcr', soNitro, N]] as const) {
		const antes = JSON.stringify(f.ver(g, pedido));
		for (const acao of ['ver', 'status', 'entregue', 'entregue-sim', 'canal', 'apagar']) {
			const x = await clicar(`${prefixo}:${acao}:${pedido}`, gerente, f.canalDe(g, pedido));
			ok(/pedido não está mais guardado/.test(x.texto), `${prefixo}:${acao} não acha o pedido da outra fila`, x.texto.slice(0, 200));
		}
		igual(JSON.stringify(f.ver(g, pedido)), antes, `e o pedido continua como estava (${prefixo})`);
	}

	// ---------- Um canal apagado ou perdido volta na fila certa ----------
	await apagar(doNitro);
	await voltas();
	const outroDoNitro = N.canalDe(g, id);
	igual([outroDoNitro.id !== doNitro.id, outroDoNitro.id !== daDecoracao.id, outroDoNitro.parent.name, D.canalDe(g, id).id, N.canaisDosPedidos(g, id).length, D.canaisDosPedidos(g, id).length], [true, true, DE_NITRO, daDecoracao.id, 1, 1], 'o canal do Nitro foi refeito, e o da decoração é o mesmo');
	// O bot desligou logo depois de criar o canal: acho pelo assunto, e nunca o da outra fila
	perderCanal(D.ver(g, id));
	perderCanal(N.ver(g, id));
	igual([N.ver(g, id).canal, D.ver(g, id).canal], [null, null], 'os dois perderam o canal');
	await voltas();
	igual([N.canalDe(g, id).id, D.canalDe(g, id).id], [outroDoNitro.id, daDecoracao.id], 'com o mesmo número, cada fila acha o próprio canal');

	// ---------- Cada aviso só entra na fila certa ----------
	{
		const antes = [N.canaisDosPedidos(g).length, D.canaisDosPedidos(g).length];
		const trocados = [N.comprar(cliente.id, { tipo: 'PROFILE_DECORATION_ORDER_PAID' }), D.comprar(cliente.id, { tipo: 'NITRO_ORDER_PAID' })];
		const semItem = [
			N.comprar(cliente.id, { itens: [{ id: 'i', produto_id: 'p', produto: 'AURORA', opcao: null, quantidade: 1, tipo: 'profile_decoration' }] }),
			D.comprar(cliente.id, { itens: [{ id: 'i', produto_id: 'p', produto: 'DISCORD NITRO', opcao: '1 MÊS', quantidade: 1, tipo: 'discord_nitro' }] }),
		];
		await voltas();
		igual([site.recusadosDe.nitro.map((x) => x.motivo), site.recusadosDe.decoracoes.map((x) => x.motivo)], [['tipo_invalido', 'nao_e_nitro'], ['tipo_invalido', 'nao_e_decoracao']], 'o evento ou o produto da outra fila é recusado, com o motivo');
		igual([N.canaisDosPedidos(g).length, D.canaisDosPedidos(g).length, [...trocados, ...semItem].filter((x) => N.ver(g, x) || D.ver(g, x))], [...antes, []], 'e nenhum canal é criado, em fila nenhuma');
	}

	// ---------- Muitos pedidos ao mesmo tempo ----------
	{
		const quem = Array.from({ length: 6 }, () => membro(g, novoId(), [cargos.membro]));
		const ns = quem.map((m) => N.comprar(m.id)), ds = quem.map((m) => D.comprar(m.id));
		await voltas();
		igual([ns.map((x) => N.canalDe(g, x)?.parent.name), ds.map((x) => D.canalDe(g, x)?.parent.name)], [ns.map(() => DE_NITRO), ds.map(() => DE_DECORACOES)], 'doze pedidos juntos: cada um na categoria da fila dele');
		igual([categorias().length, new Set([...ns.map((x) => N.canalDe(g, x).id), ...ds.map((x) => D.canalDe(g, x).id)]).size], [2, 12], 'sem repetir canal nem categoria');
	}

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
		igual(buscas(await chamadas(relogios)), [], 'antes da hora, ninguém busca de novo');
		andar(10_000);
		igual([buscas(await chamadas(() => N.relogio())), buscas(await chamadas(() => D.relogio()))], [[AS_DUAS], []], 'o relógio de uma já serve para a outra');
	}
	// Mais avisos do que cabem numa vez: o limite vale para cada fila
	{
		const quem = Array.from({ length: 23 }, () => membro(g, novoId(), [cargos.membro]));
		const ds = quem.map((m) => D.comprar(m.id)), ns = quem.slice(0, 12).map((m) => N.comprar(m.id));
		const c = await chamadas(voltas);
		igual([buscas(c).length, c.filter(([rota]) => rota === 'eventos/confirmar').map(([, x]) => x.ids.length)], [3, [20, 12, 3]], 'vinte por vez, dez de cada fila, até acabar');
		igual([ds.filter((x) => D.canalDe(g, x)?.parent.name === DE_DECORACOES).length, ns.filter((x) => N.canalDe(g, x)?.parent.name === DE_NITRO).length, site.avisosDe.nitro.length + site.avisosDe.decoracoes.length], [23, 12, 0], 'e todos entram na mesma volta, cada um na fila dele');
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
		await relogios();
		ok(quebrada.canalDe(g, preso) && /^lido /.test(situacaoDoSite(fq, g.id).texto), `quando o site volta, ${fq.nome} pega o que esperava`);
		andar(11_000);
		igual(buscas(await chamadas(relogios)), [AS_DUAS], 'e as duas voltam a ser pedidas juntas');
	}
	// Sem resposta nenhuma, o problema é das duas
	{
		site.fora = true;
		await voltas();
		igual([NITRO, DECORACOES].map((f) => /não respondeu/.test(situacaoDoSite(f, g.id).texto)), [true, true], 'com o site fora do ar, as duas dizem');
		site.fora = false;
		await voltas();
		igual([NITRO, DECORACOES].map((f) => /^lido /.test(situacaoDoSite(f, g.id).texto)), [true, true], 'e as duas voltam');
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
		const outra = { ...N.aviso(cliente.id), fila: 'outra_fila' };
		rotas['nitro/eventos/pegar'] = (d) => {
			const r = pegar(d);
			return { ...r, eventos: [...r.eventos, outra] };
		};
		const c = await chamadas(voltas);
		igual([c.map(([rota]) => rota).filter((x) => x === 'eventos/confirmar'), N.ver(g, outra.pedido.id), D.ver(g, outra.pedido.id), /^lido /.test(situacaoDoSite(NITRO, g.id).texto)], [[], null, null, true], 'um aviso de uma fila que não pedi não entra em nenhuma, e não atrapalha');
		rotas['nitro/eventos/pegar'] = pegar;
		await voltas();
	}

	// ---------- Uma parada não para a outra ----------
	for (const [parada, viva] of [[N, D], [D, N]] as const) {
		const [fp, fv] = [parada === N ? NITRO : DECORACOES, viva === N ? NITRO : DECORACOES];
		const antes = contar(fp, g.id);
		bancoDa(fp).fechar();
		const [preso, passa] = [parada.comprar(cliente.id), viva.comprar(cliente.id)];
		await voltas();
		igual([!!viva.canalDe(g, passa), site.avisosDe[fp.id].length], [true, 1], `sem o banco da ${fp.nome}, a ${fv.nome} continua, e o pedido da parada espera no site`);
		ok(/banco não abriu/.test(resumoDaFila(fp, g.id)) && !/banco/.test(resumoDaFila(fv, g.id)), 'o painel diz qual está parada');
		await sai(outroCliente);
		await entra(g, outroCliente.user, cargos.membro);
		igual(pode(viva.canalDe(g, viva === N ? soNitro : soDecoracao), outroCliente, 'ViewChannel'), [true], 'quem sai e volta é atendido na fila que está de pé');
		ok(bancoDa(fp).abrir(), 'o banco volta');
		await voltas();
		igual([!!parada.canalDe(g, preso), contar(fp, g.id).aguardando], [true, antes.aguardando + 1], 'e nada se perdeu');
	}
	pararFila(DECORACOES);
	{
		const x = N.comprar(cliente.id);
		await N.volta();
		ok(N.canalDe(g, x), 'parar o serviço de uma não para o da outra');
	}
	iniciarFila(DECORACOES, client);
	await calma();
	{
		mudarConfig(NITRO, g.id, (c: any) => void (c.ativo = false));
		const [preso, passa] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		await voltas();
		igual([N.ver(g, preso), !!D.canalDe(g, passa)], [null, true], 'desligar uma no painel não desliga a outra');
		mudarConfig(NITRO, g.id, (c: any) => void (c.ativo = true));
		await voltas();
	}

	// ---------- Cada fila com os próprios entregadores ----------
	{
		const soDeco = cargo(g, novoId(), 'Decorador', 19, 0n);
		const decorador = membro(g, novoId(), [soDeco, cargos.membro]);
		mudarConfig(DECORACOES, g.id, (c: any) => void (c.entregadores = [soDeco.id]));
		await voltas();
		const [cn, cd] = [N.canalDe(g, soNitro), D.canalDe(g, soDecoracao)];
		igual([pode(cn, entregador, 'ViewChannel'), pode(cd, entregador, 'ViewChannel'), pode(cn, decorador, 'ViewChannel'), pode(cd, decorador, 'ViewChannel')], [[true], [false], [false], [true]], 'cada um só vê os canais da fila dele');
		for (const [nome, quem, botao, c] of [['o entregador do Nitro', entregador, `dcr:entregue-sim:${soDecoracao}`, cd], ['o entregador das decorações', decorador, `ntr:entregue-sim:${soNitro}`, cn]] as const) {
			const x = await clicar(botao, quem, c);
			ok(/[Ss]ó os entregadores autorizados/.test(x.texto), `${nome} não usa os botões da outra`, x.texto);
		}
		igual([N.ver(g, soNitro).situacao, D.ver(g, soDecoracao).situacao], ['aguardando', 'aguardando'], 'e nada mudou');
		await escreve(cd, entregador, 'posso entregar?');
		igual(D.ver(g, soDecoracao).situacao, 'aguardando', 'nem assume a outra escrevendo no canal dela');
		await escreve(cd, decorador, 'oi, sou eu que aplico');
		igual([D.ver(g, soDecoracao).entregador, N.ver(g, soNitro).entregador], [decorador.id, null], 'quem entrega ali assume');
		mudarConfig(DECORACOES, g.id, (c: any) => void (c.entregadores = [cargos.entregador.id]));
	}

	// ---------- Os ajustes de uma não mudam os da outra ----------
	{
		const antes = structuredClone(lerConfig(NITRO, g.id));
		mudarConfig(DECORACOES, g.id, (c: any) => Object.assign(c, { textos: { titulo: 'SUA DECORAÇÃO', entrega: 'Já vem.' }, cor: 0x112233, depois: 'manter', marcar: true, espera: 30 }));
		mod('filas/pedidos').refazerPendentes(DECORACOES, g.id);
		await voltas();
		igual(lerConfig(NITRO, g.id), antes, 'a configuração do Nitro é a mesma');
		const [cn, cd] = [N.cartoes(N.canalDe(g, soNitro))[0], D.cartoes(D.canalDe(g, soDecoracao))[0]];
		ok(textos(cd.p).includes('SUA DECORAÇÃO') && cd.p.components[1].toJSON().accent_color !== undefined && textos(cn.p).includes('Pagamento confirmado') && !textos(cn.p).includes('Já vem.') && cn.p.components[1].toJSON().accent_color === undefined, 'o texto e a cor novos só aparecem numa', [textos(cd.p), textos(cn.p)]);
		mudarConfig(DECORACOES, g.id, (c: any) => Object.assign(c, { textos: {}, cor: null, depois: 'arquivar', marcar: false, espera: 0 }));
	}

	// ---------- As categorias não se misturam ----------
	{
		const [dn, dd] = [lerConfig(NITRO, g.id).categoriaId, lerConfig(DECORACOES, g.id).categoriaId];
		ok(new RegExp(`Não mudei: <#${dn}> já é da \\*\\*Fila de Nitro\\*\\*`).test(definirCategoria(DECORACOES, g, 'categoriaId', dn)), 'a categoria do Nitro não serve para as decorações');
		ok(new RegExp(`Não mudei: <#${dd}> já é da \\*\\*Fila de Decorações de Perfil\\*\\*`).test(definirCategoria(NITRO, g, 'arquivoId', dd)), 'nem a das decorações para o Nitro');
		igual([lerConfig(NITRO, g.id).categoriaId, lerConfig(DECORACOES, g.id).categoriaId, lerConfig(NITRO, g.id).arquivoId], [dn, dd, null], 'e nada mudou');
		// A categoria do Nitro com o nome da outra (alguém renomeou), e a das decorações apagada
		g.channels.cache.get(dn).name = DE_DECORACOES;
		await g.channels.cache.get(dd).delete();
		const x = D.comprar(cliente.id);
		// Cada volta acerta até 25 canais: os que perderam a categoria vêm antes do pedido novo
		await voltas();
		await voltas();
		const c = D.canalDe(g, x);
		ok(c.parentId !== dn && c.parent.name === DE_DECORACOES && N.canalDe(g, soNitro).parentId === dn, 'nem pelo nome: a categoria que já é do Nitro não recebe uma decoração');
		g.channels.cache.get(dn).name = DE_NITRO;
	}

	// ---------- As entregas, uma de cada vez e juntas ----------
	{
		const quantasD = site.mudancasDe.decoracoes.length;
		const [cn, cd] = [N.canalDe(g, id), D.canalDe(g, id)];
		await clicar(`ntr:entregue-sim:${id}`, entregador, cn, { efemera: true });
		await calma();
		igual([N.ver(g, id).situacao, D.ver(g, id).situacao, cn.parent.name, site.mudancasDe.decoracoes.length], ['entregue', 'em_entrega', '📁 PEDIDOS FINALIZADOS', quantasD], 'entregar o Nitro de uma compra não entrega a decoração dela');
		igual(pode(cd, cliente, 'ViewChannel', 'SendMessages'), [true, true], 'e o cliente continua falando no canal da decoração');
		await clicar(`dcr:entregue-sim:${id}`, entregador, cd, { efemera: true });
		await calma();
		igual([D.ver(g, id).situacao, cd.parent.name, cn.parent.name], ['entregue', '📁 DECORAÇÕES FINALIZADAS', '📁 PEDIDOS FINALIZADOS'], 'cada uma arquiva na categoria dela');
		await Promise.all([clicar(`ntr:entregue-sim:${soNitro}`, entregador, N.canalDe(g, soNitro), { efemera: true }), clicar(`dcr:entregue-sim:${soDecoracao}`, entregador, D.canalDe(g, soDecoracao), { efemera: true })]);
		await calma();
		igual([contar(NITRO, g.id).entregue, contar(DECORACOES, g.id).entregue], [2, 2], 'duas entregas ao mesmo tempo, uma em cada fila');
		const h = [historicoDe(N.ver(g, id), 0).itens, historicoDe(D.ver(g, id), 0).itens].map((x) => JSON.stringify(x));
		ok(!h[0].includes(cd.id) && !h[1].includes(cn.id) && /Entregue/.test(h[0]) && /Entregue/.test(h[1]), 'o histórico de cada um é só dele');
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

	// ---------- Os registros ----------
	{
		const r = await registros();
		const [dn, dd] = [r.filter((t) => /DISCORD NITRO/.test(t)), r.filter((t) => t.includes(D.FAIXA))];
		ok(dn.length > 5 && dd.length > 5 && dn.every((t) => !t.includes('Tipo de produto')) && dd.every((t) => t.includes('**Tipo de produto:** DECORAÇÃO DE PERFIL')), 'só os registros das decorações levam o tipo de produto; os do Nitro são como sempre foram', [dn.length, dd.length]);
	}

	// ---------- Os outros módulos conhecem as duas ----------
	{
		const { aoMensagemModeracao, padraoModeracao } = require(`${SRC}/protecao/moderacao`);
		const cfg = padraoModeracao();
		cfg.convites.ativo = true;
		banco.salvarModulo(g.id, 'moderacao', cfg);
		client.rest.delete = async () => {};
		client.fetchInvite = async () => ({ guild: { id: '999999999999999999' } });
		const apagou = async (c: any, quem: any) => aoMensagemModeracao(await escrever(c, quem, 'discord.gg/fora', { semEvento: true }));
		const [xn, xd] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		await voltas();
		igual([await apagou(N.canalDe(g, xn), entregador), await apagou(D.canalDe(g, xd), entregador), await apagou(D.canalDe(g, xd), cliente)], [false, false, true], 'a moderação deixa o entregador trabalhar nos canais das duas filas');
		const passageiros: Set<string> = require(`${SRC}/backup/dados`).canaisDosTickets(banco.dadosDoServidor(g.id));
		const abertos = [...N.canaisDosPedidos(g), ...D.canaisDosPedidos(g)].map((c: any) => c.id);
		igual([abertos.length > 20, abertos.filter((c) => !passageiros.has(c))], [true, []], 'o backup sabe que os canais das duas vêm e vão');
		await sai(cliente);
		igual([N.ver(g, xn).acesso, D.ver(g, xd).acesso], ['fora', 'fora'], 'quando o cliente sai do servidor, as duas filas sabem');
		const deVolta = await entra(g, cliente.user, cargos.membro);
		igual([pode(N.canalDe(g, xn), deVolta, 'ViewChannel', 'SendMessages'), pode(D.canalDe(g, xd), deVolta, 'ViewChannel', 'SendMessages')], [[true, true], [true, true]], 'e os canais dele nas duas voltam junto com ele');
	}

	// ---------- Depois de um reinício ----------
	{
		const antes = [N, D].map((f) => f.canaisDosPedidos(g).map((c: any) => [c.id, c.parentId, c.mensagens.length]).sort());
		await Promise.all([N.reiniciar(), D.reiniciar()]);
		await voltas();
		igual([N, D].map((f) => f.canaisDosPedidos(g).map((c: any) => [c.id, c.parentId, c.mensagens.length]).sort()), antes, 'os canais das duas filas são os mesmos, sem mensagem repetida');
		const pasta = process.env.DATA_DIR!;
		const [n, d] = ['nitro', 'decoracoes'].map((x) => [fs.existsSync(path.join(pasta, `${x}.db`)), fs.readdirSync(path.join(pasta, `backups-${x}`)).length]);
		igual([n, d], [[true, 1], [true, 1]], 'cada fila tem o próprio banco e a própria cópia do dia');
		const conteudo = (x: string) => comoJson(bancoDa(x === 'nitro' ? NITRO : DECORACOES).todos('SELECT itens FROM pedidos'));
		ok(!conteudo('nitro').includes(D.FAIXA) && !/DISCORD NITRO/.test(conteudo('decoracoes')), 'e nenhum pedido está no banco da outra');
	}
});
