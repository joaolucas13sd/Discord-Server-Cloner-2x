/* Compras de Robux pelos Pedidos do site, que já mandam uma conta por pedido: a mensagem sai sem o aviso completo, os dois avisos nunca viram duas mensagens, e só um aviso de entrega muda a entrega. */
import { DIA, HORA, MINUTO, andar, iso, loja as ereemby, site } from './apoio/site';
import { client, comoJson, conferir, foraDoAr, igual, novoId, ok } from './apoio/discord';
import { abrirATodos, aviso, conta, daLoja, daLojaNovo, fila, lida, lojaDeRobux, mod, roblox } from './apoio/robux';

const K = mod('robux/compras'), Q = mod('robux/consultas'), B = mod('robux/banco'), D = mod('robux/dados'), P = mod('pedidos/dados');
const { rodadaDosPedidos } = mod('pedidos/leitura');

conferir('compras de Robux pelos Pedidos do site', async () => {
	const s = await lojaDeRobux('770000000000000052');
	const { g, compras, lorena } = s;
	const ms = compras.mensagens as any[];
	const doPedido = (id: string) => ms.map(lida).filter((m) => m.texto.includes(id));
	const contasDe = (id: string): any[] => K.contasDa({ guild: g.id, id });
	const compra = (id: string) => K.verCompra(g.id, id);
	/** O tempo passa, e os dois relógios (o dos pedidos e o das compras) dão uma volta. */
	const rodar = async (ms = 16_000) => {
		andar(ms);
		await rodadaDosPedidos(client);
		await s.rodar(0);
	};
	/** Uma conta do Roblox como os Pedidos do site mandam. */
	const naLoja = () => {
		const c = conta();
		return { usuario: c.usuario as string, id: String(c.user_id) };
	};
	const chega = async (tipo: string, mais: any = {}, ms?: number) => {
		const e = daLojaNovo(tipo, mais);
		daLoja.eventos.push(e);
		await rodar(ms);
		return e;
	};
	/** Outro aviso do mesmo pedido, com o que mudou. */
	const depois = (e: any, tipo: string, pedido: any) => chega(tipo, { ...e, tipo, id: `rdn_${novoId()}`, pedido: { ...e.pedido, sequencia: e.pedido.sequencia + 1, ...pedido } });
	B.abrir();
	site.semFila = 'robux';

	// ---------- O que o site já manda hoje ----------
	{
		await chega('ROBUX_PURCHASE_CREATED', { roblox: naLoja() });
		igual([ms.length, Q.contar(g.id).compras], [0, 0], 'compra feita e ainda não paga: nem mensagem, nem linha');
		const dele = naLoja();
		ereemby.pedidos.set('ord_pix1', { id: 'ord_pix1', payment_method: 'pix' });
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: dele, pedido: { id_loja: 'ord_pix1' }, cliente: { discord_id: lorena.id } });
		igual([ms.length, daLoja.eventos.length], [1, 0], 'pagamento aprovado: a mensagem sai, mesmo sem o aviso completo');
		const [m] = ms.map(lida);
		const falta = [`Compra realizada — \`@${dele.usuario}\``, `cliente <@${lorena.id}>`, `**User ID:** \`${dele.id}\``, '**Robux comprados:** `1.000 Robux`', '**Entrega:** `Via Plus`', '**Método de pagamento:** `Pix`', `**Pedido:** \`#${e.pedido.numero}\``].filter((t) => !m.texto.includes(t));
		igual(falta, [], 'com os dados do pedido, e o jeito de pagar que está na loja');
		ok(m.arquivo && m.onde === 'lado' && m.botoes[0][1] === `https://www.roblox.com/users/${dele.id}/profile`, 'com a skin da API do Roblox e o perfil');
		igual([compra('ord_pix1').pagamento, contasDe('ord_pix1')[0].entrega], ['aprovado', 'aguardando'], 'pagamento aprovado: a entrega continua esperando');

		// A entrega anda por conta própria
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'em_entrega', sequencia: 2 });
		igual([compra('ord_pix1').pagamento, contasDe('ord_pix1')[0].entrega], ['aprovado', 'em_entrega'], 'em entrega');
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'entregue', sequencia: 4, entregue_em: iso() });
		igual([contasDe('ord_pix1')[0].entrega, contasDe('ord_pix1')[0].entregue !== null], ['entregue', true], 'entregue, com a hora');
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'em_entrega', sequencia: 3 });
		igual(contasDe('ord_pix1')[0].entrega, 'entregue', 'um aviso atrasado não desfaz a entrega');
		await depois(e, 'ROBUX_PAYMENT_APPROVED', { sequencia: 4 });
		igual([contasDe('ord_pix1')[0].entrega, ms.length], ['entregue', 1], 'o pagamento repetido não muda a entrega nem manda outra mensagem');

		// O dinheiro volta
		const editada = ms[0].editada ?? 0;
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado', sequencia: 5 });
		igual([compra('ord_pix1').pagamento, contasDe('ord_pix1')[0].entrega], ['reembolsado', 'entregue'], 'reembolso depois da entrega: são dois estados');
		await rodar();
		ok(ms.length === 1 && ms[0].editada > editada && /Atenção:\*\* esta compra foi reembolsada depois/.test(lida(ms[0]).texto), 'e a mensagem que já saiu avisa', lida(ms[0]).texto);
	}
	{
		// Um pagamento aprovado que diz "entregue" no mesmo aviso
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { status: 'entregue', entregue_em: iso() } });
		igual(contasDe(e.pedido.id_loja)[0].entrega, 'aguardando', 'um aviso de pagamento nunca marca a entrega, diga o que disser');
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'cancelado', pagamento: 'cancelado' });
		igual([compra(e.pedido.id_loja).pagamento, contasDe(e.pedido.id_loja)[0].entrega], ['cancelado', 'cancelada'], 'cancelado antes da entrega');
	}
	{
		// O nome do produto não diz quantos Robux são
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), produto: { nome: 'Pacote 400 + 100 Robux', quantidade: 1, metodo_entrega: 'manual' } });
		const [m] = doPedido(e.pedido.numero);
		ok(/Robux comprados:\*\* `Pacote 400 \+ 100 Robux`/.test(m.texto) && /Método de pagamento:\*\* não informado/.test(m.texto) && /Entrega:\*\* `Manual`/.test(m.texto), 'o que o pedido não diz não é inventado', m.texto);
		// O que não é compra de Robux
		const antes = [ms.length, Q.contar(g.id).compras];
		await chega('GAMEPASS_PAYMENT_APPROVED', { categoria: 'gamepass', pedido: { numero: 'GAMEPASS-0009', id_loja: 'ord_gp' } });
		await chega('ROBUX_PAYMENT_APPROVED', { teste: true, pedido: { numero: 'ROBLOX-TESTE', id_loja: 'teste' } });
		await chega('ROBUX_PAYMENT_APPROVED', { pedido: { pago_em: iso(D.lerConfig(g.id).desde - HORA) } });
		igual([[ms.length, Q.contar(g.id).compras], daLoja.eventos.length], [antes, 0], 'gamepass, o teste do outro painel e uma compra de antes de ligar ficam de fora');
	}

	{
		// Um pedido que eu não conheço e que não está pago não abre uma compra
		const antes = [ms.length, Q.contar(g.id).compras];
		await chega('ROBUX_DELIVERY_UPDATED', { roblox: naLoja(), pedido: { status: 'cancelado', pagamento: 'cancelado' } });
		await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { pagamento: 'nao_localizado' } });
		await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { pagamento: 'pendente' } });
		igual([ms.length, Q.contar(g.id).compras], antes, 'sem o pagamento aprovado, nenhum aviso abre uma compra');
	}

	// ---------- Dois pedidos da mesma compra ----------
	{
		const [a, b] = [naLoja(), naLoja()];
		const um = await chega('ROBUX_PAYMENT_APPROVED', { roblox: a, pedido: { id_loja: 'ord_dupla' } });
		ok(!/Conta \d/.test(doPedido(um.pedido.numero)[0].texto), 'o primeiro pedido: uma conta só');
		const dois = await chega('ROBUX_PAYMENT_APPROVED', { roblox: b, pedido: { id_loja: 'ord_dupla' } });
		await rodar();
		const dela = ms.map(lida).filter((m) => m.texto.includes(a.usuario) || m.texto.includes(b.usuario));
		igual(dela.map((m) => /Conta (\d\/\d)/.exec(m.texto)?.[1]), ['1/2', '2/2'], 'o segundo da mesma compra é outra conta, e a primeira mensagem é acertada');
		ok(dela.every((m) => m.texto.includes('`#ord_dupla`')) && dela[0].texto.includes(um.pedido.numero) && dela[1].texto.includes(dois.pedido.numero), 'as duas com o mesmo pedido, e cada uma com o seu número');
		await depois(dois, 'ROBUX_DELIVERY_UPDATED', { status: 'entregue', entregue_em: iso() });
		igual(contasDe('ord_dupla').map((c) => c.entrega), ['aguardando', 'entregue'], 'a entrega é de cada conta');
	}

	// ---------- Os dois avisos da mesma compra ----------
	site.semFila = '';
	await rodar(11 * MINUTO);
	{
		// O pedido chega antes do aviso completo: espera um pouco por ele
		const contas = [conta(), conta(), conta()];
		const antes = ms.length;
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: contas[0].usuario, id: String(contas[0].user_id) }, pedido: { id_loja: 'ord_juntos1' } });
		igual(ms.length - antes, 0, 'o site já manda o aviso completo: espero um pouco por ele');
		fila().push(aviso(contas, { pedido: { id: 'ord_juntos1', numero: e.pedido.numero } }));
		await rodar();
		igual(doPedido(e.pedido.numero).map((m) => /Conta (\d\/\d)/.exec(m.texto)?.[1]), ['1/3', '2/3', '3/3'], 'e as três contas saem de uma vez, sem repetir a primeira');
		igual([contasDe('ord_juntos1').length, compra('ord_juntos1').origem], [3, 'site'], 'numa compra só');
	}
	{
		// O aviso completo atrasa: a mensagem sai com o que há, e é completada depois
		const contas = [conta({ nome_de_exibicao: 'Nome Do Site' }), conta()];
		roblox.fora = true;
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: contas[0].usuario, id: String(contas[0].user_id) }, pedido: { id_loja: 'ord_juntos2' } });
		await rodar(10 * MINUTO);
		igual(doPedido(e.pedido.numero).length, 1, 'dez minutos depois, a mensagem sai com os dados do pedido');
		fila().push(aviso(contas, { pedido: { id: 'ord_juntos2', numero: e.pedido.numero } }));
		await rodar();
		roblox.fora = false;
		await rodar(HORA);
		const dela = doPedido(e.pedido.numero);
		igual(dela.map((m) => /Conta (\d\/\d)/.exec(m.texto)?.[1]), ['1/2', '2/2'], 'o aviso completo chega: a mensagem é acertada, e a outra conta ganha a dela');
		ok(dela.every((m) => m.arquivo), 'as duas com a skin');
	}
	{
		// A mensagem já está pronta, com a skin, quando o aviso completo chega: sem o número do pedido, e com as contas em outra ordem
		const [a, b] = [conta(), conta()];
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: 'nome_antigo', id: null }, pedido: { id_loja: 'ord_juntos5' } });
		const numero = e.pedido.numero;
		await rodar(10 * MINUTO);
		const primeira = ms.at(-1);
		fila().push(aviso([a, { ...b, numero }], { pedido: { id: 'ord_juntos5', numero: null } }));
		await rodar();
		igual(contasDe('ord_juntos5').map((c) => [c.usuario, c.numero, c.mensagem === primeira.id]), [[a.usuario, null, false], [b.usuario, numero, true]], 'a conta que já tinha mensagem é achada pelo número, mesmo com outro nome e em outra posição');
		igual(compra('ord_juntos5').numero, numero, 'e a compra não perde o número que tinha');
		ok(/Conta 2\/2/.test(lida(primeira).texto) && lida(primeira).texto.includes(`@${b.usuario}`) && doPedido('ord_juntos5').length + doPedido(numero).length >= 2, 'a mensagem pronta é acertada na hora', lida(primeira).texto);
	}
	{
		// O aviso completo primeiro; os pedidos depois, um por conta
		const contas = [conta({ numero: 'ROBLOX-7001' }), conta({ numero: 'ROBLOX-7002' })];
		fila().push(aviso(contas, { pedido: { id: 'ord_juntos3', numero: null } }));
		await rodar();
		const antes = ms.length;
		for (const [k, c] of contas.entries()) await chega('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: c.usuario, id: String(c.user_id) }, pedido: { id_loja: 'ord_juntos3', numero: `ROBLOX-700${k + 1}` } });
		igual([ms.length - antes, contasDe('ord_juntos3').length], [0, 2], 'os pedidos de uma compra que já saiu não mandam nada');
		await chega('ROBUX_DELIVERY_UPDATED', { roblox: { usuario: contas[1].usuario, id: String(contas[1].user_id) }, pedido: { id_loja: 'ord_juntos3', numero: 'ROBLOX-7002', sequencia: 2, status: 'entregue', entregue_em: iso() } });
		igual(contasDe('ord_juntos3').map((c) => c.entrega), ['aguardando', 'entregue'], 'mas a entrega de cada um vale para a conta certa');
		// Sem o número de cada conta, vale o pedido inteiro
		fila().push(aviso([conta(), conta()], { pedido: { id: 'ord_juntos4', numero: 'ROBLOX-7100' } }));
		await rodar();
		await chega('ROBUX_DELIVERY_UPDATED', { roblox: naLoja(), pedido: { id_loja: 'ord_juntos4', numero: 'ROBLOX-7100', sequencia: 2, status: 'entregue', entregue_em: iso() } });
		igual(contasDe('ord_juntos4').map((c) => c.entrega), ['entregue', 'entregue'], 'o pedido da compra inteira entrega todas');
	}

	// ---------- Um erro daqui não segura os outros pedidos ----------
	{
		B.fechar();
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_sembanco' } });
		igual([daLoja.eventos.length, P.lerGuardado(e.pedido.numero) !== null], [0, true], 'sem o banco das compras, o pedido é lido, guardado e confirmado como sempre');
		B.abrir();
		daLoja.pedidos.push(e);
		await rodar();
		igual(compra('ord_sembanco')?.pagamento, 'aprovado', 'com o banco de volta, a lista de pedidos do site traz a compra');
		await rodar(10 * MINUTO);
		igual(doPedido(e.pedido.numero).length, 1, 'e a mensagem sai');
		await rodar(2 * HORA);
		igual(doPedido(e.pedido.numero).length, 1, 'conferir a lista de novo não repete nada');
	}
	{
		// Uma compra que nunca chegou como aviso, e uma entrega que se perdeu
		const perdida = daLojaNovo('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_perdida', status: 'em_entrega', sequencia: 2 } });
		const [entregue] = daLoja.pedidos;
		Object.assign(entregue.pedido, { status: 'entregue', entregue_em: iso(), sequencia: 9 });
		const antiga = daLojaNovo('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_antiga', pago_em: iso(D.lerConfig(g.id).desde - DIA) } });
		const naoPaga = daLojaNovo('ROBUX_PURCHASE_CREATED', { roblox: naLoja(), pedido: { id_loja: 'ord_naopaga' } });
		daLoja.pedidos.push(perdida, antiga, naoPaga);
		await rodar(HORA + MINUTO);
		igual(contasDe('ord_perdida')[0]?.entrega, 'em_entrega', 'de hora em hora, a lista do site acha a compra que faltou, já com a entrega');
		await rodar(10 * MINUTO);
		igual(doPedido(perdida.pedido.numero).length, 1, 'e a mensagem dela sai');
		igual(contasDe('ord_sembanco')[0].entrega, 'entregue', 'e a entrega que se perdeu');
		igual([compra('ord_antiga'), compra('ord_naopaga')], [null, null], 'as de antes de ligar e as não pagas continuam de fora');
	}
	{
		// O banco voltou de uma cópia antiga e o bot já reiniciou: a compra some daqui, mas a mensagem dela está no canal
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_sumida' } });
		await rodar(10 * MINUTO);
		B.rodar('DELETE FROM compras WHERE id = ?', 'ord_sumida');
		daLoja.pedidos.push(e);
		await rodar(HORA + MINUTO);
		await rodar(10 * MINUTO);
		igual([contasDe('ord_sumida').map((c) => c.aviso), doPedido(e.pedido.numero).length], [['enviado'], 1], 'a lista do site traz a compra de volta, e eu acho a mensagem em vez de repetir');
	}
	{
		// O site fora do ar na hora de conferir
		site.quebradas.add('pedidos');
		const antes = ms.length;
		await rodar(2 * HORA);
		site.quebradas.delete('pedidos');
		await rodar(6 * MINUTO);
		igual(ms.length, antes, 'a lista fora do ar não estraga nada');
	}

	// ---------- Cada servidor com o que é dele ----------
	{
		const outro = await lojaDeRobux('770000000000000053');
		P.receberNesteServidor(g.id);
		const antes = outro.compras.mensagens.length;
		await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja() });
		igual([outro.compras.mensagens.length - antes, Q.contar(outro.g.id).compras], [0, 0], 'o servidor que não recebe os pedidos do site não vê nenhuma compra');
	}

	// ---------- Os dados mudam enquanto eu preparo a mensagem ----------
	{
		const c = conta();
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: c.usuario, id: String(c.user_id) }, pedido: { id_loja: 'ord_nomeio' } });
		const completo = mod('robux/site').lerAviso(aviso([{ ...c, robux: 2500 }], { pedido: { id: 'ord_nomeio', numero: e.pedido.numero } }));
		roblox.aoPedir = () => {
			roblox.aoPedir = null;
			K.guardarDoSite(g.id, completo, 'esperando');
		};
		await rodar(10 * MINUTO);
		igual(doPedido(e.pedido.numero).length, 0, 'o aviso completo chega enquanto eu procuro a skin: não mando com os dados velhos');
		await rodar();
		igual(doPedido(e.pedido.numero).map((m) => /`([\d.]+ Robux)`/.exec(m.texto)?.[1]), ['2.500 Robux'], 'e na volta seguinte sai com os novos');
		// E enquanto o Discord recebe a mensagem
		const f = conta();
		const g2 = await chega('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: f.usuario, id: String(f.user_id) }, pedido: { id_loja: 'ord_noenvio' } });
		const mandar = compras.send;
		compras.send = async (p: any) => {
			compras.send = mandar;
			K.guardarDoSite(g.id, mod('robux/site').lerAviso(aviso([{ ...f, robux: 3500 }], { pedido: { id: 'ord_noenvio', numero: g2.pedido.numero } })), 'esperando');
			return mandar(p);
		};
		await rodar(10 * MINUTO);
		await rodar();
		igual(doPedido(g2.pedido.numero).map((m) => /`([\d.]+ Robux)`/.exec(m.texto)?.[1]), ['3.500 Robux'], 'os dados mudam no meio do envio: a mensagem é acertada em seguida, sem sair outra');
	}

	// ---------- O reembolso num canal que todo mundo vê ----------
	{
		const daVista = compras.permissionsFor;
		abrirATodos(compras);
		const c = naLoja();
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: c, pedido: { id_loja: 'ord_aberta' } });
		await rodar(10 * MINUTO);
		const m = ms.find((x) => comoJson(x.p).includes(c.usuario));
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
		await rodar(HORA);
		compras.permissionsFor = daVista;
		igual([compra('ord_aberta').pagamento, /reembolsada/.test(comoJson(m.p))], ['reembolsado', false], 'canal aberto a todos: o reembolso é guardado, e a mensagem não conta');
	}

	// ---------- O reembolso chega com as mensagens desligadas ----------
	{
		const ligar = (sim: boolean) => mod('robux/dados').mudarConfig(g.id, (x: any) => void (x.ativo = sim));
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_desligado' } });
		await rodar(10 * MINUTO);
		const m = ms.find((x) => comoJson(x.p).includes(e.pedido.numero));
		ligar(false);
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
		await rodar(HORA);
		igual([compra('ord_desligado').pagamento, /reembolsada/.test(lida(m).texto)], ['reembolsado', false], 'desligado: o reembolso é guardado, sem mexer no canal');
		ligar(true);
		await rodar(HORA);
		ok(/reembolsada depois/.test(lida(m).texto), 'ligado de novo, a mensagem que já tinha saído avisa');
	}

	// ---------- O reembolso chega com o Roblox fora do ar ----------
	{
		const semRoblox = (fora: boolean) => Object.assign(roblox, { fora, cdnFora: fora });
		const mandada = async (id: string) => {
			const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: id } });
			await rodar(10 * MINUTO);
			semRoblox(true);
			await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
			return ms.find((m) => comoJson(m.p).includes(e.pedido.numero));
		};
		let m = await mandada('ord_semroblox1');
		await rodar(3 * MINUTO);
		ok(lida(m).arquivo && !/reembolsada/.test(lida(m).texto), 'sem conseguir a skin de novo, a mensagem não perde a que tem');
		semRoblox(false);
		await rodar(HORA);
		ok(lida(m).arquivo && /reembolsada depois/.test(lida(m).texto), 'o Roblox volta: o aviso entra, e a skin fica');
		m = await mandada('ord_semroblox2');
		for (const espera of [3, 11, 31]) await rodar(espera * MINUTO);
		ok(!/reembolsada/.test(lida(m).texto), 'ainda espera');
		await rodar(61 * MINUTO);
		ok(/reembolsada depois/.test(lida(m).texto), 'o Roblox não volta: na última tentativa, o aviso do reembolso vale mais que a skin');
		semRoblox(false);
		igual(contasDe('ord_semroblox2')[0].refazer, null, 'e a mensagem está pronta');
	}

	// ---------- O Discord fora do ar no meio de tudo ----------
	{
		compras.falharEdicao = foraDoAr;
		const e = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_edicao' } });
		await rodar(10 * MINUTO);
		await depois(e, 'ROBUX_DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
		ok(!/reembolsada/.test(doPedido(e.pedido.numero)[0].texto), 'o Discord não aceitou a mudança agora');
		compras.falharEdicao = undefined;
		await rodar(HORA);
		ok(/reembolsada depois/.test(doPedido(e.pedido.numero)[0].texto) && doPedido(e.pedido.numero).length === 1, 'e a mensagem é acertada mais tarde, sem sair outra');
		// Alguém apagou a mensagem
		const f = await chega('ROBUX_PAYMENT_APPROVED', { roblox: naLoja(), pedido: { id_loja: 'ord_apagada' } });
		await rodar(10 * MINUTO);
		ms.splice(ms.findIndex((m) => comoJson(m.p).includes(f.pedido.numero)), 1);
		await depois(f, 'ROBUX_DELIVERY_UPDATED', { status: 'reembolsado', pagamento: 'reembolsado' });
		await rodar(HORA);
		igual([doPedido(f.pedido.numero).length, contasDe('ord_apagada')[0].refazer], [0, null], 'uma mensagem que a equipe apagou não volta');
	}
	const marcas = ms.map((m) => lida(m).marca);
	igual(new Set(marcas).size, marcas.length, 'no fim de tudo, nenhuma mensagem repetida no canal');
	mod('robux/canal').pararRobux();
}, { errosEsperados: /Compras de Robux: não guardei/ });
