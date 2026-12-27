/* O que o site e o bot dizem um ao outro na fila de Nitro: o que é recusado, as assinaturas, os repetidos, os cancelamentos e as quedas de cada lado. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { SRC, comoJson, conferir, igual, ok, textos } from './apoio/discord';
import { NITRO, apagar, aviso, calma, canaisDosPedidos, canalDe, cartoes, comprar, loja, mod, mudarNoSite, pode, relogio, ver, volta } from './apoio/nitro';
import { DIA, HORA, MINUTO, andar, cl, iso, quantas, site } from './apoio/site';

const { historicoDe, contar, quantosNaSaida, listar } = mod('filas/pedidos');
const { lerAviso, situacaoDoSite, estadoDoSite, falhaDosAvisos } = mod('filas/site');
const { mudar } = mod('filas/acoes');

conferir('fila de Nitro: site', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, pessoas, registros } = await loja('810000000000000003');
	const { cliente, outroCliente, entregador } = pessoas;
	const historico = (id: string) => historicoDe(ver(g, id), 0).itens.map((h: any) => h.texto).join('\n');
	const total = () => canaisDosPedidos(g).length;

	// ---------- O que não abre canal ----------
	const motivos = new Set<string>();
	{
		const nitro = aviso(cliente.id).itens[0];
		const ruins: [string, string, any][] = [
			['tipo_invalido', 'um evento de outra coisa', { tipo: 'ROBUX_ORDER_PAID' }],
			['tipo_invalido', 'um nome que todo objeto tem', { tipo: 'constructor' }],
			['tipo_invalido', 'sem tipo', { tipo: undefined }],
			['pagamento_invalido', 'pagamento pendente', { pedido: { pagamento: 'pendente' } }],
			['pagamento_invalido', 'pagamento recusado', { pedido: { pagamento: 'recusado' } }],
			['pagamento_invalido', 'sem dizer o pagamento', { pedido: { pagamento: undefined } }],
			['pagamento_invalido', 'pagamento "true"', { pedido: { pagamento: true } }],
			['pagamento_invalido', 'compra paga, mas reembolsada', { pedido: { pagamento: 'reembolsado' } }],
			['pagamento_invalido', 'cancelamento de um pedido pago', { tipo: 'NITRO_ORDER_CANCELLED' }],
			['pagamento_invalido', 'pago, sem a data', { pedido: { aprovado_em: null } }],
			['pagamento_invalido', 'pago, com uma data que não existe', { pedido: { aprovado_em: 'ontem' } }],
			['pagamento_invalido', 'aprovado daqui a dois dias', { pedido: { aprovado_em: iso(Date.now() + 2 * DIA) } }],
			['pedido_antigo', 'aprovado muito antes de a fila existir', { pedido: { aprovado_em: iso(Date.now() - 8 * DIA) } }],
			['nao_e_nitro', 'uma compra de outro produto', { itens: [{ ...nitro, tipo: 'robux' }] }],
			['nao_e_nitro', 'o nome diz Nitro, mas o tipo não', { itens: [{ ...nitro, tipo: undefined }] }],
			['item_invalido', 'quantidade zero', { itens: [{ ...nitro, quantidade: 0 }] }],
			['item_invalido', 'quantidade quebrada', { itens: [{ ...nitro, quantidade: 1.5 }] }],
			['item_invalido', 'quantidade em texto', { itens: [{ ...nitro, quantidade: '1' }] }],
			['item_invalido', 'quantidade enorme', { itens: [{ ...nitro, quantidade: 101 }] }],
			['item_invalido', 'sem o nome do produto', { itens: [{ ...nitro, produto: '  ' }] }],
			['item_invalido', 'um item bom e um ruim', { itens: [nitro, { ...nitro, produto: null }] }],
			['formato', 'sem itens', { itens: [] }],
			['formato', 'itens que não são uma lista', { itens: { 0: nitro } }],
			['formato', 'um item que não é um objeto', { itens: [nitro, 'x'] }],
			['formato', 'itens demais', { itens: Array.from({ length: 51 }, () => nitro) }],
			['pedido_invalido', 'sem o ID do pedido', { pedido: { id: undefined } }],
			['pedido_invalido', 'um ID que quebra os botões', { pedido: { id: 'AM:1' } }],
			['pedido_invalido', 'um ID com menção', { pedido: { id: '<@&1>' } }],
			['pedido_invalido', 'um ID longo demais', { pedido: { id: 'A'.repeat(61) } }],
			['pedido_invalido', 'sem a sequência', { sequencia: undefined }],
			['pedido_invalido', 'sequência negativa', { sequencia: -1 }],
			['pedido_invalido', 'sequência em texto', { sequencia: '2' }],
			['discord_invalido', 'um Discord com letras', { cliente: { discord_id: 'lorena' } }],
			['discord_invalido', 'um Discord em número', { cliente: { discord_id: 123456789012345 } }],
			['discord_invalido', 'um Discord curto', { cliente: { discord_id: '123' } }],
			['valor_invalido', 'valor negativo', { pedido: { total_centavos: -1 } }],
			['valor_invalido', 'valor em reais', { pedido: { total_centavos: 8.99 } }],
			['valor_invalido', 'valor em texto', { pedido: { total_centavos: '899' } }],
			['valor_invalido', 'moeda que não existe', { pedido: { moeda: 'reais' } }],
		];
		for (const [motivo, nome, mais] of ruins) igual(lerAviso(NITRO, aviso(cliente.id, mais)), motivo, `recusado: ${nome}`);
		for (const [motivo] of ruins) motivos.add(motivo);
		igual([lerAviso(NITRO, { ...aviso(cliente.id), pedido: null }), lerAviso(NITRO, { ...aviso(cliente.id), cliente: [] }), lerAviso(NITRO, {})], ['formato', 'formato', 'tipo_invalido'], 'sem o pedido, sem o cliente ou vazio');
		for (const [, , mais] of ruins.slice(0, 12)) comprar(cliente.id, mais);
		const bom = comprar(cliente.id, { cliente: { nome: '  @everyone **Lô**  ' } });
		await volta();
		await volta();
		igual([total(), site.recusadosDe.nitro.length, site.avisosDe.nitro.length], [1, 12, 0], 'os recusados voltam para o site com o motivo, e o pedido bom do meio deles abre o canal');
		igual([...new Set(site.recusadosDe.nitro.map((r) => r.motivo))].sort(), ['pagamento_invalido', 'tipo_invalido'], 'cada um com o seu motivo');
		ok(!textos(cartoes(canalDe(g, bom))[0].p).includes('everyone'), 'o nome do cliente não entra na mensagem quando ele tem Discord');
		const r = await registros();
		ok(r.some((x) => x.includes('Avisos do site recusados') && x.includes('pagamento_invalido')), 'a equipe fica sabendo dos recusados', r);
		ok(r.some((x) => x.includes('(\\\\@everyone') || x.includes('@\u200beveryone') || x.includes('(@everyone')) && !r.some((x) => x.includes('**Lô**')), 'o nome vai para o registro sem virar formatação', r[0]);
	}
	const semValor = comprar(cliente.id, { pedido: { total_centavos: null, moeda: null }, itens: [{ produto: '`Nitro` <@&9> **x**', quantidade: 3, tipo: 'discord_nitro' }] });
	const emDolar = comprar(cliente.id, { pedido: { total_centavos: 999, moeda: 'USD' } });
	const doze = comprar(cliente.id, { itens: Array.from({ length: 12 }, (_, k) => ({ produto: `NITRO ${k + 1}`, quantidade: 1, tipo: 'discord_nitro' })) });
	await volta();
	const cartao = (id: string) => textos(cartoes(canalDe(g, id))[0].p);
	ok(!cartao(semValor).includes('Total') && cartao(semValor).includes('`3x Nitro <@&9> **x**`'), 'sem o valor, a linha do total não aparece; o nome do produto não vira formatação nem menção', cartao(semValor));
	ok(/US\$\s?9,99/.test(cartao(emDolar)), 'o valor na moeda do pedido', cartao(emDolar));
	ok(cartao(doze).includes('`1x NITRO 10`\n-# e mais 2') && !cartao(doze).includes('NITRO 11'), 'muitos itens: os 10 primeiros, e quantos faltam', cartao(doze));

	// ---------- As assinaturas ----------
	{
		const antes = total();
		const id = comprar(cliente.id);
		for (const como of ['sem', 'errada', 'velha', 'outra'] as const) {
			site.assinarResposta = como;
			await volta();
			igual([total(), ver(g, id), site.avisosDe.nitro.length], [antes, null, 1], `resposta com a assinatura "${como}": nada é lido`);
			ok(!situacaoDoSite(NITRO, g.id).bom && /sem a assinatura certa/.test(situacaoDoSite(NITRO, g.id).texto), 'o painel diz por quê', situacaoDoSite(NITRO, g.id).texto);
		}
		site.assinarResposta = 'certa';
		await volta();
		igual([total(), site.avisosDe.nitro.length, situacaoDoSite(NITRO, g.id).bom || /recusados/.test(situacaoDoSite(NITRO, g.id).texto)], [antes + 1, 0, true], 'com a assinatura certa, o pedido entra');
		const r = await registros();
		igual([r.filter((x) => /sem a assinatura certa/.test(x)).length, r.filter((x) => x.includes('O site voltou a responder')).length], [1, 1], 'um registro da falha e um da volta, sem repetir');
		site.segredoErrado = true;
		const outro = comprar(cliente.id);
		await volta();
		ok(!ver(g, outro) && /recusou o segredo/.test(situacaoDoSite(NITRO, g.id).texto), 'o site recusa um bot sem o segredo dele', situacaoDoSite(NITRO, g.id).texto);
		site.segredoErrado = false;
		await volta();
		ok(!!canalDe(g, outro), 'e volta sozinho quando acerta');
	}

	// ---------- Repetidos e fora de ordem ----------
	{
		const id = comprar(cliente.id);
		comprar(cliente.id, { pedido: { id } });
		mudarNoSite(id, cliente.id, 3, { pedido: { total_centavos: 1799 }, itens: [{ produto: 'DISCORD NITRO', opcao: '3 MESES', quantidade: 1, tipo: 'discord_nitro' }] });
		mudarNoSite(id, cliente.id, 2, { pedido: { total_centavos: 1 } });
		await volta();
		igual([canaisDosPedidos(g, id).length, cartoes(canalDe(g, id)).length, ver(g, id).total], [1, 1, 1799], 'vários avisos do mesmo pedido juntos: um canal só, com o aviso mais novo');
		ok(cartao(id).includes('`1x DISCORD NITRO - 3 MESES`'), 'os itens também', cartao(id));
		mudarNoSite(id, cliente.id, 3, { pedido: { total_centavos: 5 } });
		await volta();
		igual(ver(g, id).total, 1799, 'a mesma sequência outra vez não muda nada');
		mudarNoSite(id, cliente.id, 4, { pedido: { pagamento: 'reembolso_parcial', total_centavos: 900 } });
		await volta();
		igual([ver(g, id).situacao, ver(g, id).total, cartao(id).includes('`R$ 9,00`')], ['aguardando', 900, true], 'um reembolso de parte não tira o pedido da fila, e o cartão mostra o valor novo');
	}

	// ---------- Cancelamentos ----------
	{
		const id = comprar(cliente.id);
		await volta();
		const c = canalDe(g, id);
		const mudancas = site.mudancasDe.nitro.length;
		mudarNoSite(id, cliente.id, 2, { tipo: 'NITRO_ORDER_CANCELLED', pedido: { pagamento: 'reembolsado' } });
		await volta();
		igual([ver(g, id).situacao, ver(g, id).motivo, c.parent.name, c.name.startsWith('❌・')], ['cancelado', 'pagamento reembolsado', '📁 PEDIDOS FINALIZADOS', true], 'devolvido no site antes da entrega: sai da fila');
		ok(/Pedido cancelado/.test(cartao(id)) && !/reembolsado/.test(cartao(id)), 'o cartão conta ao cliente', cartao(id));
		igual(site.mudancasDe.nitro.length, mudancas, 'o site não recebe de volta o que ele mesmo disse');
		ok(/pagamento foi devolvido/.test(mudar(NITRO, g, id, 'entregue', entregador)) && ver(g, id).situacao === 'cancelado', 'e a equipe não consegue entregar um pedido devolvido');
		ok((await registros()).some((x) => x.includes('Cancelado pelo site') && x.includes(id) && x.includes('pagamento reembolsado')), 'fica registrado');
		mudarNoSite(id, cliente.id, 3);
		await volta();
		igual([ver(g, id).situacao, c.parent.name, pode(c, cliente, 'SendMessages')[0], cartoes(c).length], ['aguardando', '📂 FILA DE ESPERA', true, 1], 'o site confirmou o pagamento de novo: volta para a fila, no mesmo canal');

		// O cancelamento chega antes da compra
		const invertido = aviso(cliente.id).pedido.id;
		mudarNoSite(invertido, cliente.id, 5, { tipo: 'NITRO_ORDER_CANCELLED', pedido: { pagamento: 'cancelado' } });
		await volta();
		comprar(cliente.id, { pedido: { id: invertido } });
		await volta();
		igual([ver(g, invertido).situacao, canaisDosPedidos(g, invertido).length], ['cancelado', 0], 'o cancelamento chegou antes da compra: nenhum canal');

		// Depois da entrega
		const entregue = comprar(cliente.id);
		await volta();
		mudar(NITRO, g, entregue, 'entregue', entregador);
		await calma();
		mudarNoSite(entregue, cliente.id, 2, { tipo: 'NITRO_ORDER_CANCELLED', pedido: { pagamento: 'pago_apos_cancelar' } });
		await volta();
		igual([ver(g, entregue).situacao, ver(g, entregue).pago], ['entregue', false], 'devolvido depois da entrega: continua entregue');
		ok(/Depois da entrega, o site avisou/.test(historico(entregue)) && (await registros()).some((x) => x.includes('Devolvido depois da entrega') && x.includes(entregue)), 'mas a equipe fica sabendo');
		const devolvido = /O site avisou que esse pagamento foi devolvido ou cancelado/;
		const naTela = async (x: string) => devolvido.test((await cl(g, 'botao', `ntr:ver:${x}`, entregador, { efemera: true })).texto);
		igual([await naTela(entregue), await naTela(id)], [true, false], 'e a tela do pedido diz');
	}

	// ---------- O site fora do ar ----------
	{
		const id = comprar(cliente.id);
		await volta();
		const antes = site.mudancasDe.nitro.length;
		site.fora = true;
		mudar(NITRO, g, id, 'em_atendimento', entregador);
		mudar(NITRO, g, id, 'em_entrega', entregador);
		mudar(NITRO, g, id, 'entregue', entregador);
		await calma();
		igual([quantosNaSaida(NITRO, g.id), ver(g, id).situacao, canalDe(g, id).parent.name], [3, 'entregue', '📁 PEDIDOS FINALIZADOS'], 'com o site fora do ar, tudo funciona no Discord e as mudanças esperam');
		await volta();
		ok(/a loja não respondeu/.test(situacaoDoSite(NITRO, g.id).texto) && !/esperam o site/.test(situacaoDoSite(NITRO, g.id).texto), 'o painel conta, uma vez só', situacaoDoSite(NITRO, g.id).texto);
		const nova = comprar(outroCliente.id);
		site.fora = false;
		site.perde.add('nitro/status');
		await volta();
		site.perde.clear();
		igual([site.mudancasDe.nitro.length, quantosNaSaida(NITRO, g.id) > 2], [antes + 1, true], 'a resposta do site se perdeu: a mudança continua na fila');
		await volta();
		igual([site.mudancasDe.nitro.slice(antes).filter((x) => x.pedido_id === id).map((x) => x.situacao), quantosNaSaida(NITRO, g.id)], [['em_atendimento', 'em_entrega', 'entregue'], 0], 'o site volta: recebe tudo na ordem, sem repetir');
		ok(!!canalDe(g, nova), 'e os pedidos que esperavam no site entram');

		// O site recusa uma mudança: ela não segura as outras
		site.recusarMudanca = { status: 404, erro: 'pedido_nao_encontrado' };
		mudar(NITRO, g, nova, 'em_atendimento', entregador);
		await calma();
		igual(quantosNaSaida(NITRO, g.id), 0, 'uma mudança recusada sai da fila');
		ok(/O site recusou o aviso “Em atendimento”/.test(historico(nova)) && (await registros()).some((x) => x.includes('O site recusou uma mudança') && x.includes(nova)), 'e fica registrada', historico(nova));
		for (const status of [400, 409, 410, 422]) {
			site.recusarMudanca = { status, erro: 'nao_deu' };
			mudar(NITRO, g, nova, status % 2 ? 'aguardando' : 'em_atendimento', entregador);
			mudar(NITRO, g, nova, 'problema', entregador, 'teste');
			await calma();
			igual([quantosNaSaida(NITRO, g.id), falhaDosAvisos(NITRO)], [0, null], `o erro ${status} também é uma recusa: nada fica preso`);
		}
		// Uma resposta sem a assinatura certa não prova que o site recebeu
		site.recusarMudanca = null;
		site.assinarResposta = 'errada';
		mudar(NITRO, g, nova, 'em_atendimento', entregador);
		await calma();
		igual([quantosNaSaida(NITRO, g.id), /sem a assinatura certa/.test(falhaDosAvisos(NITRO)?.motivo ?? '')], [1, true], 'sem a assinatura certa na resposta, a mudança continua na fila');
		site.assinarResposta = 'certa';
		await volta();
		igual([quantosNaSaida(NITRO, g.id), site.mudancasDe.nitro.filter((x) => x.pedido_id === nova && x.situacao === 'em_atendimento').length], [0, 1], 'com ela, sai, e o site recebeu uma vez só');
		site.recusarMudanca = { status: 429, erro: 'calma' };
		mudar(NITRO, g, nova, 'em_entrega', entregador);
		await calma();
		igual([quantosNaSaida(NITRO, g.id), !!falhaDosAvisos(NITRO)], [1, true], 'pedir para esperar não é recusar: fica na fila');
		const vezes = quantas('nitro/status');
		await relogio();
		igual(quantas('nitro/status'), vezes, 'antes da hora, não insiste');
		site.recusarMudanca = null;
		await volta();
		igual([quantosNaSaida(NITRO, g.id), falhaDosAvisos(NITRO), site.mudancasDe.nitro.at(-1)!.situacao], [0, null, 'em_entrega'], 'depois vai');

		// O site ainda não tem a rota das mudanças
		site.recusarMudanca = { status: 404, erro: 'rota' };
		mudar(NITRO, g, nova, 'entregue', entregador);
		await calma();
		igual(quantosNaSaida(NITRO, g.id), 1, 'sem a rota no site, a mudança espera');
		ok(/1 mudança espera o site: o site ainda não recebe as mudanças/.test(situacaoDoSite(NITRO, g.id).texto), 'e o painel explica', situacaoDoSite(NITRO, g.id).texto);
		site.recusarMudanca = null;
		await volta();
		igual(quantosNaSaida(NITRO, g.id), 0, 'quando a rota existe, ela vai');
	}

	// ---------- O site sem as rotas da fila ----------
	{
		site.semFila = 'nitro';
		const espera = comprar(cliente.id);
		await volta();
		ok(estadoDoSite(NITRO).semRota && /ainda não manda os pedidos de Nitro/.test(situacaoDoSite(NITRO, g.id).texto), 'sem as rotas no site, o painel explica', situacaoDoSite(NITRO, g.id).texto);
		site.semFila = '';
		await relogio();
		igual(ver(g, espera), null, 'confiro de novo só depois de um tempo');
		andar(11 * MINUTO);
		await relogio();
		ok(!!canalDe(g, espera) && !estadoDoSite(NITRO).semRota, 'as rotas apareceram: os pedidos entram sozinhos');
	}

	// ---------- O banco fechado: nada se perde ----------
	{
		const id = comprar(cliente.id);
		mod('filas/banco').bancoDa(NITRO).fechar();
		await volta();
		igual(site.avisosDe.nitro.length, 1, 'sem o banco, o pedido não é confirmado: espera no site');
		mod('filas/banco').bancoDa(NITRO).abrir();
		await volta();
		ok(!!canalDe(g, id) && !site.avisosDe.nitro.length, 'o banco voltou: o pedido entra');
	}

	// ---------- Um canal que não dá para criar não segura a fila ----------
	{
		const cria = g.channels.create;
		const [cheio, normal] = [comprar(cliente.id, { cliente: { nome: 'x' } }), comprar(outroCliente.id)];
		g.channels.create = async (o: any) => {
			if (o.topic?.includes(cheio)) throw Object.assign(new (require('discord.js').DiscordAPIError)({ code: 30013, message: 'Maximum number of guild channels reached (500)' }, 30013, 400, 'POST', '/x', {}));
			return cria(o);
		};
		await volta();
		ok(!canalDe(g, cheio) && !!canalDe(g, normal), 'o outro pedido abre o canal dele');
		ok(/limite de 500 canais/.test(ver(g, cheio).erro) && contar(NITRO, g.id).comErro === 1, 'o motivo aparece em português', ver(g, cheio).erro);
		const r = (await registros()).filter((x) => x.includes('limite de 500 canais'));
		andar(HORA);
		await volta();
		igual([(await registros()).filter((x) => x.includes('limite de 500 canais')).length, r.length], [1, 1], 'e o registro não se repete a cada tentativa');
		g.channels.create = cria;
		andar(HORA);
		await volta();
		igual([!!canalDe(g, cheio), ver(g, cheio).erro, contar(NITRO, g.id).comErro], [true, null, 0], 'liberou espaço: o canal é criado sozinho');
	}

	// ---------- Só o que a fila precisa fica guardado ----------
	{
		const id = comprar(cliente.id, { cliente: { nome: 'Lorena', email: 'lorena@exemplo.com', cpf: '12345678909', telefone: '+5511999999999' }, pedido: { chave_pix: 'pix-secreto', conteudos: ['CONTEUDO-SECRETO'] } });
		await volta();
		const segredos = /lorena@exemplo|12345678909|5511999999999|pix-secreto|CONTEUDO-SECRETO/;
		const pasta = process.env.DATA_DIR!;
		mod('filas/banco').bancoDa(NITRO).fechar();
		const arquivos = (fs.readdirSync(pasta, { recursive: true }) as string[]).map((f) => path.join(pasta, f)).filter((f) => fs.statSync(f).isFile());
		ok(arquivos.some((f) => f.endsWith('nitro.db')) && !arquivos.some((f) => segredos.test(fs.readFileSync(f, 'latin1'))), 'e-mail, documento, telefone e o que foi comprado não ficam em nenhum arquivo, nem se o site mandar');
		mod('filas/banco').bancoDa(NITRO).abrir();
		ok(!(await registros()).some((x) => segredos.test(x)) && !segredos.test(canalDe(g, id).mensagens.map((m: any) => comoJson(m.p ?? m)).join()), 'nem nos registros ou no canal');
	}

	// ---------- O documento do site (docs/fila-de-nitro-site.md) ----------
	{
		const doc = fs.readFileSync(path.join(SRC, '..', 'docs', 'fila-de-nitro-site.md'), 'utf8');
		const [aviso1, mudanca] = [...doc.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
		const lido = lerAviso(NITRO, { ...aviso1, pedido: { ...aviso1.pedido, aprovado_em: iso() } });
		igual([lido.id, lido.pessoa, lido.total, lido.pago, lido.itens], [aviso1.pedido.id, aviso1.cliente.discord_id, 899, true, [{ produto: 'DISCORD NITRO', opcao: '1 MÊS', quantidade: 1 }]], 'o aviso de exemplo do documento é aceito');
		// Sem a primeira linha de cada tabela, que é o nome das colunas
		const secao = (titulo: string) => doc.replace(/^\|.*\n(?=\|---)/gm, '').split(/^#{2,3} /m).find((x) => x.startsWith(titulo))!;
		const primeiraColuna = (titulo: string) => [...secao(titulo).matchAll(/^\| `(\w+)` \|/gm)].map((m) => m[1]).sort();
		igual(primeiraColuna('Motivos de recusa'), [...motivos].sort(), 'os motivos de recusa do documento são os do bot');
		igual(primeiraColuna('As mudanças que o bot conta'), Object.keys(mod('filas/pedidos').SITUACOES).sort(), 'as situações também');
		igual(Object.keys(mudanca), Object.keys(site.mudancasDe.nitro.find((x) => x.atendente && x.canal)!), 'e a mudança de exemplo tem os mesmos campos da que o bot manda');
		const doDocumento = Object.fromEntries([...secao('Quando mandar').matchAll(/^\| `(\w+)` \| [^|]+ \| ([^|]+) \|$/gm)].map(([, tipo, lista]) => [tipo, [...lista.matchAll(/`(\w+)`/g)].map((m) => m[1])]));
		igual(Object.keys(doDocumento).sort(), ['NITRO_ORDER_CANCELLED', 'NITRO_ORDER_PAID', 'NITRO_ORDER_UPDATED'], 'os três eventos estão no documento');
		for (const [tipo, aceitos] of Object.entries(doDocumento))
			for (const pagamento of ['pago', 'reembolso_parcial', 'reembolsado', 'cancelado', 'pago_apos_cancelar', 'pendente', 'constructor'])
				igual(typeof lerAviso(NITRO, aviso(cliente.id, { tipo, pedido: { pagamento } })) === 'object', aceitos.includes(pagamento), `${tipo} com o pagamento "${pagamento}" é ${aceitos.includes(pagamento) ? 'aceito' : 'recusado'}, como no documento`);
		// O código de exemplo assina como o módulo da loja, e a conta do documento fecha
		const { assinar, responderAssinado } = new Function(`${/```js\n([\s\S]*?)```/.exec(doc)![1]}; return { assinar, responderAssinado };`)();
		const conta = Object.fromEntries([...secao('As respostas também são assinadas').matchAll(/^\| (.+?) \| `(.+?)` \|$/gm)].map((m) => [m[1].replace(/`/g, ''), m[2]]));
		igual(await assinar(conta.segredo, conta['webhook-id'], conta['webhook-timestamp'], conta['corpo da resposta']), conta['webhook-signature'], 'a conta de exemplo da assinatura');
		const { verificar } = await new Function('u', 'return import(u)')(pathToFileURL(path.join(SRC, 'pedidos', 'rdn-loja.mjs')).href);
		const resposta: Response = await responderAssinado(new Request('https://exemplo.dev', { headers: { 'webhook-id': 'x1' } }), conta.segredo, { id: 'x1', eventos: [] });
		igual(verificar(await resposta.text(), resposta.headers, conta.segredo).id, 'x1', 'a resposta feita com o código do documento passa na conferência');
	}

	// ---------- Só o servidor que recebe os pedidos ----------
	{
		mod('pedidos/dados').receberNesteServidor(null);
		comprar(cliente.id);
		const [antes, pedidas] = [total(), quantas('nitro/eventos/pegar')];
		await volta();
		igual([total(), quantas('nitro/eventos/pegar')], [antes, pedidas], 'um servidor que não recebe os pedidos do site não busca nada');
		mod('pedidos/dados').receberNesteServidor(g.id);
		await volta();
		igual(total(), antes + 1, 'o escolhido recebe');
	}

	// A fila mostra primeiro quem espera há mais tempo, pela aprovação, e não por quando chegou
	const velho = comprar(cliente.id, { pedido: { aprovado_em: iso(Date.now() - 3 * HORA) } });
	comprar(cliente.id);
	await volta();
	ok(listar(NITRO, g.id, 'aguardando', 0).itens.map((p: any) => p.aprovado).every((x: number, k: number, l: number[]) => !k || l[k - 1] <= x) && listar(NITRO, g.id, 'fila', 0, 100).itens.some((p: any) => p.id === velho), 'os mais antigos vêm primeiro');
	await apagar(canalDe(g, velho));
	igual(site.assinaturaRuim > 0, true, 'só as chamadas com o segredo errado foram recusadas pelo site');
}, { errosEsperados: /Fila de Nitro/ });
