/* Compras de Robux, um pedido do site por conta: contas que chegam uma a uma, conta trocada ou completada pela equipe, avisos fora de ordem ou do formato antigo, e a entrega, que só um aviso de entrega muda. */
import { DIA, HORA, MINUTO, iso, loja as ereemby, quantas, site } from './apoio/site';
import { comoJson, conferir, foraDoAr, igual, novoId, ok } from './apoio/discord';
import { abrirATodos, chegam, compra, conta, daLoja, deAntes, evento, lida, lojaDeRobux, mod, naCdn, roblox, semConta, skinDe } from './apoio/robux';

const K = mod('robux/compras'), Q = mod('robux/consultas'), B = mod('robux/banco'), D = mod('robux/dados'), P = mod('pedidos/dados');

conferir('compras de Robux pelos pedidos do site', async () => {
	// ---------- O banco da primeira versão, com o que já estava nele ----------
	{
		const velho = mod('util/banco').criarBanco({ nome: 'robux', titulo: 'x', versoes: B._VERSOES.slice(0, 1) });
		velho.abrir();
		const por = (tabela: string, campos: any) => velho.rodar(`INSERT INTO ${tabela} (${Object.keys(campos)}) VALUES (${Object.keys(campos).map(() => '?')})`, ...(Object.values(campos) as any[]));
		const daCompra = { guild: '1', moeda: 'BRL', aprovado: Date.now(), recebido: Date.now() };
		por('compras', { ...daCompra, id: 'ord_uma', numero: 'ROBLOX-0001', origem: 'loja', cliente: 'Lorena', metodo: 'pix' });
		por('compras', { ...daCompra, id: 'ord_duas', numero: null, origem: 'site', pagamento: 'reembolsado', total: 8300 });
		por('compras', { ...daCompra, id: 'teste', numero: 'ROBLOX-TESTE', origem: 'site', teste: 1 });
		for (const [k, [id, numero]] of [['ord_uma', 'ROBLOX-0001'], ['ord_duas', 'ROBLOX-0002'], ['ord_duas', 'ROBLOX-0003'], ['teste', 'ROBLOX-TESTE']].entries()) por('contas', { guild: '1', compra: id, n: k === 2 ? 2 : 1, marca: 1_000_000_000 + k, numero, usuario: `velha_${k}`, aviso: 'enviado', mensagem: `9${k}`, entrega: k ? 'entregue' : 'aguardando' });
		for (const [id, c, resultado] of [['a1', 'ord_uma', 'registrada'], ['a2', null, 'recusada'], ['a3', 'teste', 'registrada']]) por('eventos', { guild: '1', id, tipo: 'x', compra: c, em: Date.now(), resultado });
		velho.fechar();
		ok(B.abrir() && B.recuperado() === null, 'o banco da versão anterior abre, sem precisar de uma cópia');
		igual(K.lerCompras('guild = ? ORDER BY id', '1').map((c: any) => [c.id, c.numero, c.quantas, c.total, c.metodo]), [['ord_duas', null, 2, 8300, null], ['ord_uma', 'ROBLOX-0001', 1, null, 'pix']], 'as compras continuam, cada uma com quantas contas tem, e o teste sai');
		igual(K.lerContas('ORDER BY chave').map((c: any) => [c.usuario, c.pagamento, c.entrega, c.aviso, c.mensagem]), [['velha_0', 'aprovado', 'aguardando', 'enviado', '90'], ['velha_1', 'reembolsado', 'entregue', 'enviado', '91'], ['velha_2', 'reembolsado', 'entregue', 'enviado', '92']], 'cada conta fica com o pagamento da compra dela, e o resto não muda');
		igual(Q.eventosRecebidos('1', 0).map((x: any) => x.id).sort(), ['a1', 'a3'], 'e o aviso que eu tinha recusado sai da lista');
		B.rodar('DELETE FROM compras');
		B.rodar('DELETE FROM eventos');
	}

	const s = await lojaDeRobux('770000000000000052');
	const { g, compras, lorena, rodar } = s;
	const ms = compras.mensagens as any[];
	const doPedido = (id: string) => ms.map(lida).filter((m) => m.texto.includes(id));
	const contasDe = (id: string): any[] => K.contasDa({ guild: g.id, id });
	const chega = async (e: any, espera?: number) => {
		daLoja.eventos.push(e);
		await rodar(espera);
		return e;
	};
	/** Outro aviso do mesmo pedido, com o que mudou. */
	const depois = (e: any, tipo: string, pedido: any, mais: any = {}) => chega({ ...e, ...mais, tipo: `ROBUX_${tipo}`, id: `rdn_${novoId()}`, pedido: { ...e.pedido, sequencia: e.pedido.sequencia + 1, ...pedido } });
	const paga = async (c = compra()) => (await chega(c.eventos[0]), c);

	// ---------- Uma compra de uma conta, do pagamento ao reembolso ----------
	{
		const dele = conta();
		await chega(evento(compra([dele]), 0, 'ROBUX_PURCHASE_CREATED'));
		igual([ms.length, Q.contar(g.id).compras], [0, 0], 'compra feita e ainda não paga: nem mensagem, nem linha');
		const c = await paga(compra([dele], { id: 'ord_uma' }));
		const [e] = c.eventos;
		igual([ms.length, daLoja.eventos.length], [1, 0], 'pagamento aprovado: a mensagem sai na mesma volta');
		igual([contasDe('ord_uma')[0].pagamento, contasDe('ord_uma')[0].entrega], ['aprovado', 'aguardando'], 'pagamento aprovado: a entrega continua esperando');
		await depois(e, 'DELIVERY_UPDATED', { status: 'em_entrega', sequencia: 2 });
		igual([contasDe('ord_uma')[0].pagamento, contasDe('ord_uma')[0].entrega], ['aprovado', 'em_entrega'], 'em entrega');
		await depois(e, 'DELIVERY_UPDATED', { status: 'entregue', sequencia: 4, entregue_em: iso() });
		igual([contasDe('ord_uma')[0].entrega, contasDe('ord_uma')[0].entregue !== null], ['entregue', true], 'entregue, com a hora');
		await depois(e, 'DELIVERY_UPDATED', { status: 'em_entrega', sequencia: 3 });
		igual(contasDe('ord_uma')[0].entrega, 'entregue', 'um aviso atrasado não desfaz a entrega');
		await depois(e, 'PAYMENT_APPROVED', { sequencia: 4 });
		igual([contasDe('ord_uma')[0].entrega, ms.length, ms[0].editada ?? 0], ['entregue', 1, 0], 'o pagamento repetido não muda a entrega, não manda outra mensagem e não mexe na que saiu');

		// O dinheiro volta
		await depois(e, 'DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado', sequencia: 5 });
		igual([contasDe('ord_uma')[0].pagamento, contasDe('ord_uma')[0].entrega], ['reembolsado', 'entregue'], 'reembolso depois da entrega: são dois estados');
		ok(ms.length === 1 && ms[0].editada === 1 && /Atenção:\*\* este pedido foi reembolsado depois/.test(lida(ms[0]).texto), 'e a mensagem que já saiu avisa', lida(ms[0]).texto);
		await depois(e, 'PAYMENT_APPROVED', { sequencia: 5 });
		igual(contasDe('ord_uma')[0].pagamento, 'reembolsado', 'um pagamento repetido, sem nada mais novo, não desfaz o reembolso');
		await depois(e, 'PAYMENT_APPROVED', { sequencia: 6 });
		ok(contasDe('ord_uma')[0].pagamento === 'aprovado' && !/reembolsado/.test(lida(ms[0]).texto), 'um mais novo desfaz, e a mensagem também');
	}
	{
		// Um pagamento aprovado que diz "entregue" no mesmo aviso
		const [e] = compra([conta()], { id: 'ord_diz', pedido: { status: 'entregue', entregue_em: iso() } }).eventos;
		await chega(e);
		igual(contasDe('ord_diz')[0].entrega, 'aguardando', 'um aviso de pagamento nunca marca a entrega, diga o que disser');
		await depois(e, 'DELIVERY_UPDATED', { status: 'cancelado', pagamento: 'cancelado' });
		igual([contasDe('ord_diz')[0].pagamento, contasDe('ord_diz')[0].entrega], ['cancelado', 'cancelada'], 'cancelado antes da entrega');
		ok(/este pedido foi cancelado depois/.test(lida(ms.at(-1)).texto), 'e a mensagem avisa');
	}

	// ---------- As contas de uma compra chegam uma a uma ----------
	{
		const contas = [conta({ robux: 1000, centavos: 4150 }), conta({ robux: 500, centavos: 2075 }), conta({ robux: 200, centavos: 830 })];
		const c = compra(contas, { id: 'ord_tres' });
		await chega(c.eventos[0]);
		const primeira = ms.at(-1);
		ok(/Conta 1\/3/.test(lida(primeira).texto) && /Total do pedido:\*\* `R\$\s70,55`/.test(lida(primeira).texto) && lida(primeira).texto.includes(`**Pedido:** \`#${c.numero}\` · \`${c.numero}-1\``), 'a primeira conta já sabe que são três, e quanto custou tudo', lida(primeira).texto);
		await chega(c.eventos[2]);
		await chega(c.eventos[1]);
		igual(doPedido(c.numero).map((m) => /Conta (\d\/\d)/.exec(m.texto)?.[1]), ['1/3', '3/3', '2/3'], 'cada conta tem o número dela, chegue na ordem que chegar');
		igual([contasDe('ord_tres').map((x) => [x.n, x.usuario]), primeira.editada ?? 0], [contas.map((x, k) => [k + 1, x.usuario]), 0], 'numa compra só, sem mexer no que já saiu');
		// A entrega e o dinheiro são de cada conta
		const vendido = () => Q.totais(g.id, 0).find((t: any) => t.moeda === 'BRL').valor;
		const antesDoReembolso = vendido();
		await depois(c.eventos[1], 'DELIVERY_UPDATED', { status: 'entregue', entregue_em: iso() });
		await depois(c.eventos[2], 'DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
		igual(antesDoReembolso - vendido(), 830, 'e só o valor dela sai do total vendido');
		const nosFiltros = () => ['entregar', 'entregues'].map((f) => Q.listar(g.id, f, 0, 100).itens.some((x: any) => x.id === 'ord_tres'));
		igual(nosFiltros(), [true, false], 'com uma conta esperando, a compra ainda não está entre as entregues');
		igual(contasDe('ord_tres').map((x) => [x.pagamento, x.entrega]), [['aprovado', 'aguardando'], ['aprovado', 'entregue'], ['reembolsado', 'cancelada']], 'a entrega e o reembolso valem para uma conta só');
		igual(doPedido(c.numero).map((m) => /o pedido desta conta foi reembolsado depois/.test(m.texto)), [false, true, false], 'e só a mensagem dela avisa');
		await depois(c.eventos[0], 'DELIVERY_UPDATED', { status: 'entregue', entregue_em: iso() });
		igual(nosFiltros(), [false, true], 'entregue a última, ela passa para as entregues');
	}
	{
		// O site conta mais uma conta do que tinha dito
		const c = compra([conta(), conta()], { id: 'ord_mais' });
		chegam(c);
		await rodar();
		const maior = { ...c, contas: [...c.contas, conta()] };
		await chega(evento(maior, 2, 'ROBUX_PAYMENT_APPROVED'));
		igual(doPedido(c.numero).map((m) => /Conta (\d\/\d)/.exec(m.texto)?.[1]), ['1/3', '2/3', '3/3'], 'uma conta a mais: as mensagens que já saíram são acertadas');
	}

	// ---------- A equipe troca ou completa a conta no painel do site ----------
	{
		const [certa, errada, outra] = [conta(), conta(), conta()];
		const c = compra([errada, outra], { id: 'ord_troca' });
		chegam(c);
		await rodar();
		const [dela, daOutra] = ms.slice(-2);
		const trocada = { ...c, contas: [certa, outra] };
		await chega(evento(trocada, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: `${c.numero}-1`, pedido: { sequencia: 2 } }));
		const m = lida(dela);
		ok(ms.at(-1) === daOutra && m.texto.includes(`Compra realizada — \`@${certa.usuario}\``) && m.texto.includes(`\`${certa.id}\``) && !m.texto.includes(errada.usuario) && /Conta 1\/2/.test(m.texto), 'conta trocada: a mesma mensagem mostra a nova', m.texto);
		igual([m.botoes[0][1], m.arquivo!.equals(await skinDe(certa.avatar_url)), daOutra.editada ?? 0], [`https://www.roblox.com/users/${certa.id}/profile`, true, 0], 'com o perfil e a skin dela, e a outra conta não muda');
		// O mesmo aviso de novo, sem nada de novo
		const { editada } = dela;
		await chega(evento(trocada, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: `${c.numero}-1`, pedido: { sequencia: 3 } }));
		igual([dela.editada, ms.at(-1) === daOutra, Q.eventosRecebidos(g.id, 0)[0].resultado], [editada, true, 'repetida'], 'a equipe manda o aviso de novo: nada muda');
		// O aviso velho chega atrasado
		await depois(c.eventos[0], 'PAYMENT_APPROVED', { sequencia: 1 });
		igual([contasDe('ord_troca')[0].usuario, dela.editada], [certa.usuario, editada], 'e o da conta antiga, atrasado, não desfaz a troca');
		// Trocada com o Roblox fora do ar: a skin da outra pessoa não fica na mensagem
		Object.assign(roblox, { fora: true, cdnFora: true });
		const nova = conta();
		await chega(evento({ ...c, contas: [nova, outra] }, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: `${c.numero}-1`, pedido: { sequencia: 4 } }));
		Object.assign(roblox, { fora: false, cdnFora: false });
		igual([lida(dela).texto.includes(nova.usuario), lida(dela).arquivo], [true, null], 'sem conseguir a skin nova, a antiga sai assim mesmo');
		await rodar(3 * MINUTO);
		ok(lida(dela).arquivo!.equals(await skinDe(nova.avatar_url)), 'e a certa entra depois');
	}
	{
		// Paga sem a conta
		const vazia = { ...conta(), ...semConta };
		const c = await paga(compra([vazia], { id: 'ord_semconta' }));
		const m = ms.at(-1);
		ok(/Compra realizada — `conta não informada`/.test(lida(m).texto) && /Atenção:\*\* falta a conta do Roblox\. A equipe completa no painel do site/.test(lida(m).texto), 'paga sem a conta: a mensagem sai dizendo que falta', lida(m).texto);
		igual([lida(m).botoes, lida(m).arquivo, /Usuário Roblox:\*\* não informado/.test(lida(m).texto)], [[], null, true], 'sem perfil nem skin inventados');
		const dele = conta();
		await chega(evento({ ...c, contas: [dele] }, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: c.numero, pedido: { sequencia: 2 } }));
		ok(ms.at(-1) === m && lida(m).texto.includes(`@${dele.usuario}`) && !/Atenção/.test(lida(m).texto) && lida(m).arquivo!.equals(await skinDe(dele.avatar_url)), 'a equipe completa: a mesma mensagem ganha a conta, a skin e o perfil', lida(m).texto);
	}
	{
		// Só o nome mudou de maiúsculas, ou o site já não manda a imagem: é a mesma conta
		const x = conta();
		const c = await paga(compra([x], { id: 'ord_mesma' }));
		const m = ms.at(-1);
		await chega(evento({ ...c, contas: [{ ...x, usuario: x.usuario.toUpperCase(), avatar_url: null, rosto_url: null }] }, 0, 'ROBUX_PAYMENT_APPROVED', { pedido: { sequencia: 2 } }));
		igual([m.editada ?? 0, contasDe('ord_mesma')[0].avatar], [0, x.avatar_url], 'a mesma conta com outras maiúsculas e sem as imagens: nada muda, e a skin fica');
		// O mesmo nome com outro User ID é outra conta: a pessoa pode ter trocado de nome, e alguém pegou o antigo
		const outra = conta();
		roblox.contas.get(outra.id)!.nome = x.usuario;
		await chega(evento({ ...c, contas: [{ ...outra, usuario: x.usuario }] }, 0, 'ROBUX_PAYMENT_APPROVED', { pedido: { sequencia: 3 } }));
		ok(lida(m).texto.includes(`**User ID:** \`${outra.id}\``) && lida(m).arquivo!.equals(await skinDe(outra.avatar_url)), 'o mesmo nome com outro User ID: a mensagem mostra a conta certa', lida(m).texto);
		// E o mesmo User ID sem o nome é a mesma conta
		await chega(evento({ ...c, contas: [{ ...outra, usuario: null, avatar_url: null, rosto_url: null }] }, 0, 'ROBUX_PAYMENT_APPROVED', { pedido: { sequencia: 4 } }));
		igual([contasDe('ord_mesma')[0].usuario, contasDe('ord_mesma')[0].avatar], [x.usuario, outra.avatar_url], 'só o User ID, sem o nome: continua a mesma conta');
	}

	// ---------- Fora de ordem ----------
	{
		const x = conta();
		const c = compra([x], { id: 'ord_ordem', compra: { payment_method: 'SALDO' } });
		await depois(c.eventos[0], 'DELIVERY_UPDATED', { status: 'em_entrega', sequencia: 2 }, { compra: undefined });
		const m = ms.at(-1);
		ok(contasDe('ord_ordem')[0].entrega === 'em_entrega' && /Método de pagamento:\*\* não informado/.test(lida(m).texto), 'o aviso da entrega chega primeiro: ele abre a compra, com o que sabe', lida(m).texto);
		await chega(c.eventos[0]);
		ok(ms.at(-1) === m && /Método de pagamento:\*\* `Saldo`/.test(lida(m).texto) && contasDe('ord_ordem')[0].entrega === 'em_entrega', 'o do pagamento chega depois: só completa o que faltava', lida(m).texto);
		igual(Q.eventosRecebidos(g.id, 0)[0].resultado, 'completou', 'e fica anotado assim');
		const { editada } = m;
		await chega(evento(c, 0, 'ROBUX_PAYMENT_APPROVED', { compra: { payment_method: 'PIX' } }));
		ok(/Método de pagamento:\*\* `Saldo`/.test(lida(m).texto) && m.editada === editada, 'outro atrasado, com um dado diferente, não troca o que já se sabe', lida(m).texto);
		// Duas contas, e só uma chegou: o total ainda não dá para saber
		const d = compra([conta({ robux: 700, centavos: 2900 }), conta({ robux: 300, centavos: 1200 })], { id: 'ord_metade' });
		await depois(d.eventos[0], 'DELIVERY_UPDATED', { status: 'em_entrega', sequencia: 2 }, { compra: undefined });
		ok(/Total do pedido:\*\* não informado/.test(lida(ms.at(-1)).texto), 'uma conta de duas, sem o resumo da compra: o total não é o valor de uma só', lida(ms.at(-1)).texto);
		const [cd, contasDela] = [K.verCompra(g.id, 'ord_metade'), contasDe('ord_metade')];
		igual([Q.totalDe(cd, contasDela), Q.robuxDaCompra(cd, contasDela)], [null, null], 'nem os Robux da compra');
	}

	// ---------- O que o site mandava antes ----------
	{
		const dele = conta();
		ereemby.pedidos.set('ord_antes', { id: 'ord_antes', payment_method: 'pix' });
		const e = await chega(deAntes(compra([dele], { id: 'ord_antes', cliente: { discord_id: lorena.id } }).eventos[0]));
		const m = lida(ms.at(-1));
		const falta = [`Compra realizada — \`@${dele.usuario}\``, `cliente <@${lorena.id}>`, `**User ID:** \`${dele.id}\``, '**Robux comprados:** `1.000 Robux`', '**Entrega:** `Via Plus`', '**Método de pagamento:** `Pix`', `**Pedido:** \`#${e.pedido.numero}\``].filter((t) => !m.texto.includes(t));
		igual(falta, [], 'um aviso sem os campos novos: a mensagem sai com os dados do pedido, e o jeito de pagar que está na loja');
		ok(m.arquivo!.equals(await skinDe(naCdn(dele.id, 'Avatar', 'api'))) && m.botoes[0][1] === `https://www.roblox.com/users/${dele.id}/profile`, 'com a skin da API do Roblox e o perfil');
		const dobro = await chega(deAntes(compra([conta()], { produto: { quantidade: 2 } }).eventos[0]));
		ok(/Robux comprados:\*\* `2\.000 Robux`/.test(doPedido(dobro.pedido.numero)[0].texto), 'duas unidades de "1.000 Robux" são 2.000 Robux', doPedido(dobro.pedido.numero)[0].texto);
	}
	{
		// O nome do produto não diz quantos Robux são
		const e = await chega(deAntes(compra([conta()], { produto: { nome: 'Pacote 400 + 100 Robux', metodo_entrega: 'manual' } }).eventos[0]));
		const [m] = doPedido(e.pedido.numero);
		ok(/Robux comprados:\*\* `Pacote 400 \+ 100 Robux`/.test(m.texto) && /Método de pagamento:\*\* não informado/.test(m.texto) && /Entrega:\*\* `Manual`/.test(m.texto), 'o que o pedido não diz não é inventado', m.texto);
	}
	{
		// Dois pedidos com números diferentes e o mesmo ID na loja
		const [a, b] = [conta(), conta()];
		const um = await chega(deAntes(compra([a], { id: 'ord_dupla' }).eventos[0]));
		ok(!/Conta \d/.test(doPedido(um.pedido.numero)[0].texto), 'o primeiro pedido: uma conta só');
		const dois = await chega(deAntes(compra([b], { id: 'ord_dupla' }).eventos[0]));
		const dela = ms.map(lida).filter((m) => m.texto.includes(a.usuario) || m.texto.includes(b.usuario));
		igual(dela.map((m) => /Conta (\d\/\d)/.exec(m.texto)?.[1]), ['1/2', '2/2'], 'o segundo da mesma compra é outra conta, e a primeira mensagem é acertada');
		ok(dela.every((m) => m.texto.includes('`#ord_dupla`')) && dela[0].texto.includes(um.pedido.numero) && dela[1].texto.includes(dois.pedido.numero), 'as duas com o mesmo pedido, e cada uma com o seu número');
		await depois(dois, 'DELIVERY_UPDATED', { status: 'entregue', entregue_em: iso() });
		igual(contasDe('ord_dupla').map((c) => c.entrega), ['aguardando', 'entregue'], 'a entrega é de cada conta');
	}

	// ---------- O que não é compra de Robux paga daqui em diante ----------
	{
		const antes = [ms.length, Q.contar(g.id).compras];
		await chega({ ...compra([conta()], { id: 'ord_gp' }).eventos[0], tipo: 'GAMEPASS_PAYMENT_APPROVED', categoria: 'gamepass' });
		await chega(compra([conta()], { teste: true, numero: 'ROBLOX-TESTE', id: 'teste' }).eventos[0]);
		await chega(compra([conta()], { pedido: { pago_em: iso(D.lerConfig(g.id).desde - HORA) } }).eventos[0]);
		await depois(compra().eventos[0], 'DELIVERY_UPDATED', { status: 'cancelado', pagamento: 'cancelado' });
		for (const pagamento of ['nao_localizado', 'pendente']) await chega(compra([conta()], { pedido: { pagamento } }).eventos[0]);
		igual([[ms.length, Q.contar(g.id).compras], daLoja.eventos.length], [antes, 0], 'gamepass, o teste do outro painel, uma compra de antes de ligar e o que não está pago ficam de fora');
	}

	// ---------- Um erro daqui não segura os outros pedidos ----------
	{
		B.fechar();
		const c = await paga(compra([conta()], { id: 'ord_sembanco' }));
		igual([daLoja.eventos.length, P.lerGuardado(c.numero) !== null], [0, true], 'sem o banco das compras, o pedido é lido, guardado e confirmado como sempre');
		B.abrir();
		daLoja.pedidos.push(...c.eventos);
		await rodar();
		igual([contasDe('ord_sembanco')[0]?.pagamento, doPedido(c.numero).length], ['aprovado', 1], 'com o banco de volta, a lista de pedidos do site traz a compra, e a mensagem sai');
		await rodar(2 * HORA);
		igual(doPedido(c.numero).length, 1, 'conferir a lista de novo não repete nada');
		const pedidas = quantas('pedidos');
		await rodar();
		await rodar(10 * MINUTO);
		igual(quantas('pedidos'), pedidas, 'depois de conferir, só daqui a uma hora');
	}
	{
		// Uma compra que nunca chegou como aviso, e uma entrega que se perdeu
		const [perdida] = compra([conta()], { id: 'ord_perdida', pedido: { status: 'em_entrega', sequencia: 2 } }).eventos;
		Object.assign(daLoja.pedidos[0].pedido, { status: 'entregue', entregue_em: iso(), sequencia: 9 });
		const [antiga] = compra([conta()], { id: 'ord_antiga', pedido: { pago_em: iso(D.lerConfig(g.id).desde - DIA) } }).eventos;
		const naoPaga = evento(compra([conta()], { id: 'ord_naopaga' }), 0, 'ROBUX_PURCHASE_CREATED');
		const [semData] = compra([conta()], { id: 'ord_semdata', pedido: { pago_em: null } }).eventos;
		daLoja.pedidos.push(perdida, antiga, naoPaga, semData);
		await rodar(HORA + MINUTO);
		igual([contasDe('ord_perdida')[0]?.entrega, doPedido(perdida.pedido.numero).length], ['em_entrega', 1], 'de hora em hora, a lista do site acha a compra que faltou, já com a entrega, e a mensagem sai');
		igual(contasDe('ord_sembanco')[0].entrega, 'entregue', 'e a entrega que se perdeu');
		igual(['ord_antiga', 'ord_naopaga', 'ord_semdata'].map((id) => K.verCompra(g.id, id)), [null, null, null], 'as de antes de ligar, as não pagas e as pagas não se sabe quando continuam de fora');
	}
	{
		// O banco voltou de uma cópia antiga e o bot já reiniciou: a compra some daqui, mas a mensagem dela está no canal
		const c = await paga(compra([conta()], { id: 'ord_sumida' }));
		B.rodar('DELETE FROM compras WHERE id = ?', 'ord_sumida');
		daLoja.pedidos.push(...c.eventos);
		await rodar(HORA + MINUTO);
		igual([contasDe('ord_sumida').map((x) => x.aviso), doPedido(c.numero).length], [['enviado'], 1], 'a lista do site traz a compra de volta, e eu acho a mensagem em vez de repetir');
		// Ela tinha chegado sem o ID da loja, e volta com ele
		const d = compra([conta()], { id: 'ord_semid' });
		await chega({ ...d.eventos[0], pedido: { ...d.eventos[0].pedido, id_loja: null } });
		igual([contasDe(d.numero).length, doPedido(d.numero).length], [1, 1], 'sem o ID da loja, vale o número da compra');
		B.rodar('DELETE FROM compras WHERE id = ?', d.numero);
		daLoja.pedidos.push(...d.eventos);
		await rodar(HORA + MINUTO);
		igual([contasDe('ord_semid').map((x) => x.aviso), doPedido(d.numero).length], [['enviado'], 1], 'e de volta com o ID, a mensagem dela também é achada');
	}
	{
		// O site fora do ar na hora de conferir
		site.quebradas.add('pedidos');
		const antes = ms.length;
		await rodar(2 * HORA);
		site.quebradas.delete('pedidos');
		await rodar(6 * MINUTO);
		igual(ms.length, antes, 'a lista fora do ar não estraga nada');
		daLoja.pedidos.length = 0;
	}

	// ---------- Cada servidor com o que é dele ----------
	{
		const outro = await lojaDeRobux('770000000000000053');
		P.receberNesteServidor(g.id);
		const antes = outro.compras.mensagens.length;
		const c = await paga();
		igual([outro.compras.mensagens.length - antes, Q.contar(outro.g.id).compras, doPedido(c.numero).length], [0, 0, 1], 'o servidor que não recebe os pedidos do site não vê nenhuma compra');
	}

	// ---------- Os dados mudam enquanto eu preparo a mensagem ----------
	{
		/** O site conta agora que são outros Robux. */
		const muda = (c: any, robux: number) => mod('robux/loja').receberDaLoja(g.id, [mod('pedidos/evento').lerEvento(evento({ ...c, contas: [{ ...c.contas[0], robux }] }, 0, 'ROBUX_PAYMENT_APPROVED', { pedido: { sequencia: 2 } }))]);
		const quantos = (c: any) => doPedido(c.numero).map((m) => /`([\d.]+ Robux)`/.exec(m.texto)?.[1]);
		const c = compra();
		roblox.aoPedir = () => {
			roblox.aoPedir = null;
			muda(c, 2500);
		};
		await paga(c);
		igual(quantos(c), [], 'o pedido muda enquanto eu procuro a skin: não mando com os dados velhos');
		await rodar();
		igual(quantos(c), ['2.500 Robux'], 'e na volta seguinte sai com os novos');
		// E enquanto o Discord recebe a mensagem
		const d = compra();
		const mandar = compras.send;
		compras.send = async (p: any) => {
			compras.send = mandar;
			muda(d, 3500);
			return mandar(p);
		};
		await paga(d);
		await rodar();
		igual(quantos(d), ['3.500 Robux'], 'os dados mudam no meio do envio: a mensagem é acertada em seguida, sem sair outra');
	}

	// ---------- O reembolso ----------
	const reembolsar = (c: any) => depois(c.eventos[0], 'DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
	{
		const daVista = compras.permissionsFor;
		abrirATodos(compras);
		const c = await paga(compra([conta()], { id: 'ord_aberta' }));
		const m = ms.at(-1);
		await reembolsar(c);
		await rodar(HORA);
		compras.permissionsFor = daVista;
		igual([contasDe('ord_aberta')[0].pagamento, /reembolsad/.test(comoJson(m.p))], ['reembolsado', false], 'canal aberto a todos: o reembolso é guardado, e a mensagem não conta');
	}
	{
		// Com as mensagens desligadas
		const ligar = (sim: boolean) => D.mudarConfig(g.id, (x: any) => void (x.ativo = sim));
		const c = await paga(compra([conta()], { id: 'ord_desligado' }));
		const m = ms.at(-1);
		ligar(false);
		await reembolsar(c);
		await rodar(HORA);
		igual([contasDe('ord_desligado')[0].pagamento, /reembolsad/.test(lida(m).texto)], ['reembolsado', false], 'desligado: o reembolso é guardado, sem mexer no canal');
		ligar(true);
		await rodar(HORA);
		ok(/reembolsado depois/.test(lida(m).texto), 'ligado de novo, a mensagem que já tinha saído avisa');
	}
	{
		// Com o Roblox fora do ar
		const semRoblox = (fora: boolean) => Object.assign(roblox, { fora, cdnFora: fora });
		const mandada = async (id: string) => {
			const c = await paga(compra([conta()], { id }));
			semRoblox(true);
			await reembolsar(c);
			return ms.at(-1);
		};
		let m = await mandada('ord_semroblox1');
		await rodar(3 * MINUTO);
		ok(lida(m).arquivo && !/reembolsado/.test(lida(m).texto), 'sem conseguir a skin de novo, a mensagem não perde a que tem');
		semRoblox(false);
		await rodar(HORA);
		ok(lida(m).arquivo && /reembolsado depois/.test(lida(m).texto), 'o Roblox volta: o aviso entra, e a skin fica');
		m = await mandada('ord_semroblox2');
		for (const espera of [3, 11, 31]) await rodar(espera * MINUTO);
		ok(!/reembolsado/.test(lida(m).texto), 'ainda espera');
		await rodar(61 * MINUTO);
		ok(/reembolsado depois/.test(lida(m).texto), 'o Roblox não volta: na última tentativa, o aviso do reembolso vale mais que a skin');
		semRoblox(false);
		igual(contasDe('ord_semroblox2')[0].refazer, null, 'e a mensagem está pronta');
	}
	{
		// Com o Discord fora do ar
		compras.falharEdicao = foraDoAr;
		const c = await paga(compra([conta()], { id: 'ord_edicao' }));
		await reembolsar(c);
		ok(!/reembolsado/.test(doPedido(c.numero)[0].texto), 'o Discord não aceitou a mudança agora');
		compras.falharEdicao = undefined;
		await rodar(HORA);
		ok(/reembolsado depois/.test(doPedido(c.numero)[0].texto) && doPedido(c.numero).length === 1, 'e a mensagem é acertada mais tarde, sem sair outra');
		// Alguém apagou a mensagem
		const d = await paga(compra([conta()], { id: 'ord_apagada' }));
		ms.pop();
		await reembolsar(d);
		await rodar(HORA);
		igual([doPedido(d.numero).length, contasDe('ord_apagada')[0].refazer], [0, null], 'uma mensagem que a equipe apagou não volta');
	}
	const marcas = ms.map((m) => lida(m).marca);
	igual(new Set(marcas).size, marcas.length, 'no fim de tudo, nenhuma mensagem repetida no canal');
	mod('robux/canal').pararRobux();
}, { errosEsperados: /Compras de Robux: não guardei/ });
