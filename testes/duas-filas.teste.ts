/* As duas filas de entrega ligadas ao mesmo tempo: cada uma com a categoria, os canais, os pedidos e a equipe dela, e nada do que acontece numa mexe na outra. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType } from 'discord.js';
import { SRC, banco, cargo, client, comoJson, conferir, escrever, igual, membro, novoId, ok, textos } from './apoio/discord';
import * as D from './apoio/decoracoes';
import { apagar, calma, entra, escreve, lojaCom, mod, pode, sai } from './apoio/filas';
import * as N from './apoio/nitro';
import { MINUTO, andar, cl, quantas, site } from './apoio/site';

const { DECORACOES } = D, { NITRO } = N;
const { contar, perderCanal, historicoDe } = mod('filas/pedidos');
const { lerConfig, mudarConfig, filaDoCanal } = mod('filas/dados');
const { definirCategoria, resumoDaFila } = mod('filas/painel');
const { bancoDa } = mod('filas/banco');
const { pararFila, iniciarFila } = mod('filas/rodada');
const { situacaoDoSite } = mod('filas/site');
const DE_NITRO = '📂 FILA DE ESPERA', DE_DECORACOES = '🎨 DECORAÇÕES DE PERFIL';

/** As duas dão uma volta juntas, como no bot de verdade. */
const voltas = () => Promise.all([N.volta(), D.volta()]);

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
	ok(tn.includes('Pagamento confirmado') && tn.includes('DISCORD NITRO - 1 MÊS') && tn.includes('R$ 8,99') && !/AURORA|DECORAÇÃO|decoração/.test(tn), 'o canal do Nitro só fala do Nitro', tn);
	ok(td.includes('🎨 PAGAMENTO CONFIRMADO') && td.includes('DECORAÇÃO DE PERFIL - AURORA') && td.includes('R$ 19,90') && !/DISCORD NITRO|1 MÊS/.test(td), 'o canal da decoração só fala da decoração', td);
	igual([contar(NITRO, g.id).aguardando, contar(DECORACOES, g.id).aguardando], [1, 1], 'cada fila conta o seu');
	igual([filaDoCanal(g.id, doNitro.id)?.id, filaDoCanal(g.id, daDecoracao.id)?.id, filaDoCanal(g.id, novoId())], ['nitro', 'decoracoes', null], 'o bot sabe de que fila é cada canal');
	igual([site.mudancasDe.nitro.map((x) => x.canal.id), site.mudancasDe.decoracoes.map((x) => x.canal.id)], [[doNitro.id], [daDecoracao.id]], 'e cada canal foi contado ao site pela rota da fila dele');
	igual([site.mudancasDe.nitro[0].id.slice(0, 4), site.mudancasDe.decoracoes[0].id.slice(0, 4)], ['ntb_', 'dcb_'], 'com o começo do ID de cada uma');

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

	// ---------- O site com problema numa rota só ----------
	for (const [quebrada, boa] of [[N, D], [D, N]] as const) {
		const [fq, fb] = [quebrada === N ? NITRO : DECORACOES, boa === N ? NITRO : DECORACOES];
		site.quebradas.add(`${fq.id}/eventos/pegar`);
		site.quebradas.add(`${fq.id}/status`);
		const [preso, passa] = [quebrada.comprar(cliente.id), boa.comprar(cliente.id)];
		await voltas();
		igual([quebrada.ver(g, preso), !!boa.canalDe(g, passa), /erro 500/.test(situacaoDoSite(fq, g.id).texto), /^lido /.test(situacaoDoSite(fb, g.id).texto)], [null, true, true, true], `${fq.nome} sem resposta do site: ${fb.nome} continua`);
		site.quebradas.clear();
		andar(MINUTO);
		await voltas();
		ok(quebrada.canalDe(g, preso) && /^lido /.test(situacaoDoSite(fq, g.id).texto), `quando o site volta, ${fq.nome} pega o que esperava`);
	}
	// O site que ainda não tem a parte nova
	{
		site.semFila = 'decoracoes';
		const [preso, passa] = [D.comprar(cliente.id), N.comprar(cliente.id)];
		await voltas();
		igual([D.ver(g, preso), !!N.canalDe(g, passa)], [null, true], 'antes de o site ter as rotas novas, a fila de Nitro segue igual');
		ok(/o site ainda não manda os pedidos de Decorações de Perfil/.test(situacaoDoSite(DECORACOES, g.id).texto), 'e a fila nova diz o que falta', situacaoDoSite(DECORACOES, g.id).texto);
		site.semFila = '';
		await voltas();
		ok(D.canalDe(g, preso), 'quando as rotas chegam, o pedido entra');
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
		const pedidas = quantas('decoracoes/eventos/pegar');
		mudarConfig(NITRO, g.id, (c: any) => void (c.ativo = false));
		const [preso, passa] = [N.comprar(cliente.id), D.comprar(cliente.id)];
		await voltas();
		igual([N.ver(g, preso), !!D.canalDe(g, passa), quantas('decoracoes/eventos/pegar') > pedidas], [null, true, true], 'desligar uma no painel não desliga a outra');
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
		igual([N.ver(g, id).situacao, D.ver(g, id).situacao, cn.parent.name, site.mudancasDe.decoracoes.length], ['entregue', 'em_atendimento', '📁 PEDIDOS FINALIZADOS', quantasD], 'entregar o Nitro de uma compra não entrega a decoração dela');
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

	// ---------- Os registros ----------
	{
		const r = await registros();
		const [dn, dd] = [r.filter((t) => /DISCORD NITRO/.test(t)), r.filter((t) => /AURORA/.test(t))];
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
		ok(!/AURORA/.test(conteudo('nitro')) && !/DISCORD NITRO/.test(conteudo('decoracoes')), 'e nenhum pedido está no banco da outra');
	}
});
