/* Compras de Robux: cada conta de uma compra aprovada vira uma mensagem, com a skin e o perfil, sem repetir, mesmo com falha no site, no Roblox ou no Discord. */
import fs from 'node:fs';
import path from 'node:path';
import { DIA, HORA, MINUTO, andar, iso, site } from './apoio/site';
import { DONO, checarPainel, client, comoJson, conferir, erroDoDiscord, foraDoAr, igual, mensagem, novoId, ok } from './apoio/discord';
import { abrirATodos, chegam, compra, conta, daLoja, lida, lojaDeRobux, mod, naCdn, roblox, semPermissao, skinDe } from './apoio/robux';

const C = mod('robux/canal'), K = mod('robux/compras'), Q = mod('robux/consultas'), B = mod('robux/banco'), P = mod('robux/painel'), D = mod('robux/dados');

conferir('compras de Robux', async () => {
	const loja = await lojaDeRobux('770000000000000051', { ligar: false });
	const { g, compras, lorena, rodar, registrado } = loja;
	const ms = compras.mensagens as any[];
	const doPedido = (id: string) => ms.filter((m) => m.p).map(lida).filter((m) => m.texto.includes(id));
	const contasDe = (id: string): any[] => K.contasDa({ guild: g.id, id });
	const mudar = (como: (c: any) => void) => D.mudarConfig(g.id, como);
	B.abrir();

	// ---------- Antes de ligar ----------
	chegam(compra());
	await rodar();
	igual([Q.contar(g.id).compras, Q.contarEventos(g.id), daLoja.eventos.length], [0, 0, 0], 'antes de ligar: os Pedidos do site leem o aviso, e nada fica guardado aqui');
	mudar((c) => Object.assign(c, { ativo: true, desde: Date.now() - MINUTO, canalId: compras.id }));

	// ---------- 1. Compra aprovada, com a skin, o nome e o perfil ----------
	{
		const dela = conta({ perfil_url: 'https://roubo.exemplo/users/1/profile', nome_exibicao: 'Nome Do Site' });
		const pago = Date.now() - 30_000;
		const c = compra([dela], { cliente: { nome: 'Lorena *Silva*', discord_id: lorena.id }, pedido: { pago_em: iso(pago) } });
		chegam(c);
		await rodar();
		igual([ms.length, daLoja.eventos.length], [1, 0], 'recebimento: uma compra, uma mensagem, e o aviso é confirmado');
		const [m] = ms.map(lida);
		checarPainel('Compra realizada', ms[0].p);
		const em = Math.floor(pago / 1000);
		const falta = [`Compra realizada — \`@${dela.usuario}\``, '**Compra aprovada**', `realizada com êxito pelo cliente <@${lorena.id}>!`, `Compra realizada em <t:${em}:d> às <t:${em}:t>.`, '**Informações da compra:**', `**Usuário Roblox:** \`${dela.usuario}\` · \`${roblox.contas.get(dela.id)!.exibicao}\``, `**User ID:** \`${dela.id}\``, '**Robux comprados:** `1.000 Robux`', '**Entrega:** `Via Plus`', '**Método de pagamento:** `Pix`', `**Pedido:** \`#${c.numero}\``].filter((t) => !m.texto.includes(t));
		igual(falta, [], 'a mensagem tem tudo o que o documento pede');
		ok(/\*\*Valor à vista:\*\* `R\$\s41,50`/.test(m.texto) && !/Conta \d|Total do pedido|Atenção|só um teste/.test(m.texto), 'o valor em reais, e com uma conta só não há numeração', m.texto);
		igual(m.cor, 0x57f287, 'destaque lateral verde');
		igual(m.botoes, [['Produto Entregue', undefined, 3], ['Ver Perfil', `https://www.roblox.com/users/${dela.id}/profile`, 5], ['Adquirir também', 'https://www.reidosnitros.com.br/robux', 5]], 'Ver Perfil: montado com o User ID, e nunca com o link que veio pronto');
		igual([m.imagem, m.onde, m.nome], ['attachment://skin.jpg', 'lado', 'skin.jpg'], 'a skin vai anexada, ao lado do título');
		ok(m.arquivo?.equals(await skinDe(dela.avatar_url)), 'e é a skin desta conta, do personagem inteiro');
		igual(ms[0].p.allowedMentions, { parse: [] }, 'não chama ninguém');
		ok(!comoJson(ms[0].p).includes('roubo.exemplo') && !roblox.pedidas.some((u) => u.includes('roubo')), 'o link que veio pronto não aparece nem é aberto');
		const [x] = contasDe(c.id);
		igual([x.aviso, x.mensagem, x.canal, x.imagem, x.conferida, x.comecou !== null], ['enviado', ms[0].id, compras.id, 'avatar', 'certa', true], 'fica anotado o que saiu e onde');
		igual([x.pagamento, x.entrega, x.entregue], ['aprovado', 'aguardando', null], 'pagamento aprovado não é entrega: ela continua esperando');
	}

	// ---------- 2. Sem repetir ----------
	{
		const c = compra();
		const [e] = c.eventos;
		daLoja.eventos.push(e, structuredClone(e), { ...structuredClone(e), id: 'rdn_outro_aviso' });
		await rodar();
		igual([doPedido(c.numero).length, daLoja.eventos.length], [1, 0], 'duplicidade: o mesmo aviso, e outro da mesma compra, dão uma mensagem só');
		igual(Q.eventosRecebidos(g.id, 0).slice(0, 2).map((x: any) => [x.id, x.resultado]).sort(), [[e.id, 'registrada'], ['rdn_outro_aviso', 'repetida']].sort(), 'e os dois ficam registrados com o que fizeram');
		// O site não recebe a confirmação, e manda tudo de novo
		site.quebradas.add('eventos/confirmar');
		const d = compra();
		chegam(d);
		await rodar();
		site.quebradas.clear();
		igual(daLoja.eventos.length, 1, 'sem a confirmação, o aviso continua no site');
		await rodar(HORA);
		igual([doPedido(d.numero).length, contasDe(d.id).length, daLoja.eventos.length], [1, 1, 0], 'duplicidade: o aviso volta, e a mensagem continua uma');
		// Três voltas ao mesmo tempo
		const f = compra();
		chegam(f);
		compras.demorarEnvio = 20;
		await Promise.all([rodar(), rodar(), rodar()]);
		compras.demorarEnvio = 0;
		igual(doPedido(f.numero).length, 1, 'duplicidade: duas voltas do relógio nunca andam juntas');
	}

	// ---------- 3. Dez contas ----------
	{
		const contas = Array.from({ length: 10 }, (_, k) => conta({ robux: 100 * (k + 1), centavos: 415 * (k + 1) }));
		const c = compra(contas, { cliente: { discord_id: novoId() } });
		chegam(c);
		const antes = ms.length;
		await rodar();
		const dela = ms.slice(antes).map(lida);
		igual(dela.length, 10, 'dez contas: dez mensagens');
		igual(dela.map((m) => /Conta (\d+\/\d+)/.exec(m.texto)?.[1]), contas.map((_, k) => `${k + 1}/10`), 'numeradas e na ordem: Conta 1/10 até Conta 10/10');
		igual(dela.map((m) => /Compra realizada — `@(\w+)`/.exec(m.texto)?.[1]), contas.map((x) => x.usuario), 'cada uma com o nome certo');
		igual(dela.map((m) => m.perfil), contas.map((x) => `https://www.roblox.com/users/${x.id}/profile`), 'cada uma com o próprio Ver Perfil');
		const certas: Buffer[] = [];
		for (const x of contas) certas.push(await skinDe(x.avatar_url));
		igual(dela.map((m) => certas.findIndex((b) => m.arquivo!.equals(b))), contas.map((_, k) => k), 'cada uma com a skin da própria conta');
		igual(dela.map((m) => /Robux comprados:\*\* `([\d.]+) Robux`/.exec(m.texto)?.[1]), contas.map((x) => x.robux.toLocaleString('pt-BR')), 'cada uma com os seus Robux');
		ok(dela.every((m, k) => m.texto.includes(`**Pedido:** \`#${c.numero}\` · \`${c.numero}-${k + 1}\``) && /Total do pedido:\*\* `R\$\s228,25`/.test(m.texto)), 'todas com o mesmo pedido, o número de cada conta e o total da compra', dela[0].texto);
		igual(new Set(dela.map((m) => m.marca)).size, 10, 'cada mensagem tem a sua marca');
		ok(dela[0].texto.includes('pelo cliente `Lorena`') && !dela[0].texto.includes('<@'), 'quem não está no servidor aparece pelo nome, sem menção');
		igual([Q.contar(g.id).compras, K.verCompra(g.id, c.id).quantas, contasDe(c.id).length], [5, 10, 10], 'numa compra só');
		checarPainel('Uma de dez contas', ms.at(-1).p);
	}
	// O site só sabe o total: o valor de cada conta não é inventado
	{
		const c = compra([conta({ centavos: null }), conta({ centavos: null })], { compra: { total_price: 83 } });
		const d = compra([conta({ centavos: null })], { compra: { total_price: 41.5 } });
		chegam(c, d);
		await rodar();
		const delas = doPedido(c.numero);
		ok(delas.length === 2 && delas.every((m) => /Total do pedido:\*\* `R\$\s83,00`/.test(m.texto) && !/Valor à vista/.test(m.texto)), 'sem o valor de cada conta, aparece só o total do pedido', delas[0]?.texto);
		ok(/Valor à vista:\*\* `R\$\s41,50`/.test(doPedido(d.numero)[0].texto), 'numa conta só, o total é o valor dela');
	}
	// A mesma conta duas vezes na mesma compra são duas mensagens
	{
		const x = conta();
		const c = compra([x, { ...x, robux: 400 }]);
		chegam(c);
		await rodar();
		igual(doPedido(c.numero).map((m) => /Conta \d\/2/.exec(m.texto)?.[0]), ['Conta 1/2', 'Conta 2/2'], 'a mesma conta duas vezes na compra: as duas aparecem');
	}

	// ---------- 4. O que vem errado não vira mensagem errada ----------
	{
		/** Manda uma compra de uma conta e devolve o que apareceu dela. */
		const uma = async (mais: any, c = conta(), mexer = (_: any) => {}) => {
			const x = compra([c], mais);
			mexer(x.eventos[0]);
			chegam(x);
			await rodar();
			return doPedido(x.numero)[0] ?? null;
		};
		for (const id of ['12a', '-5', '0', '0123', 5_000_001, true, null, {}, '1'.repeat(19)]) {
			const c = conta();
			const m = await uma({ roblox: { id } }, c);
			ok(m.texto.includes(`**User ID:** \`${c.id}\``) && m.perfil === `https://www.roblox.com/users/${c.id}/profile`, `User ID ${JSON.stringify(id)}: não vale, e acho o certo pelo nome na API do Roblox`, m.texto);
		}
		for (const quantidade of [0, -1000, 1.5, 1e12, '1000', null, true]) ok((await uma({ robux: { quantidade } })).texto.includes('**Robux comprados:** `1.000 Robux`'), `quantidade ${JSON.stringify(quantidade)}: vale a do nome do produto`);
		ok((await uma({ robux: null, produto: { nome: 'Pacote 400 + 100 Robux' } }, conta(), (e) => void (e.robux = 'x'))).texto.includes('**Robux comprados:** `Pacote 400 + 100 Robux`'), 'e se o nome também não diz, aparece o nome, sem adivinhar');
		for (const robux of [{ conta: 3, contas: 2 }, { contas: 100 }, { contas: '2' }, { conta: -1, contas: 0 }]) ok(!/Conta \d|Total do pedido/.test((await uma({ robux })).texto), `conta impossível (${JSON.stringify(robux)}): é uma conta só`);
		ok(/Valor à vista:\*\* `R\$\s41,50`/.test((await uma({ valor: { centavos: -1 } })).texto), 'valor negativo: vale o total da compra');
		ok(/Valor à vista:\*\* não informado/.test((await uma({ valor: { centavos: '4150' }, compra: { total_price: '41,50' } })).texto), 'sem nenhum valor que sirva: não informado');
		ok(/Método de pagamento:\*\* não informado/.test((await uma({ compra: { order_id: 'ROBLOX-9999', payment_method: 'SALDO' } })).texto), 'o resumo de outra compra não vale para esta');
		for (const x of ['x', null, [], 7]) ok(/Método de pagamento:\*\* não informado/.test((await uma({}, conta(), (e) => void (e.compra = x))).texto), `resumo da compra ${JSON.stringify(x)}: não informado`);
		ok((await uma({ compra: { payment_method: 'SALDO + PIX' } })).texto.includes('**Método de pagamento:** `Saldo + Pix`'), 'saldo e Pix juntos: "Saldo + Pix"');
		let m = await uma({ cliente: { nome: '@everyone `x` <@&1>', discord_id: '@lorena' }, compra: { payment_method: '`x` **y**' } });
		ok(m.texto.includes('pelo cliente `@everyone x <@&1>`!') && !/\*\*y\*\*/.test(m.texto.replace(/`[^`]*`/g, '')), 'o que o cliente escreveu não vira menção nem formatação', m.texto);
		m = await uma({ criado_em: '2030-01-01T00:00:00.000Z', pedido: { pago_em: 'ontem' } });
		ok(m === null || m.texto.includes(`<t:${Date.parse('2030-01-01T00:00:00.000Z') / 1000}:d>`), 'data que não é uma data: vale a do aviso', m?.texto);
		for (const id of ['a b', 'x:y', '<@&1>']) {
			const x = compra([conta()], { id });
			chegam(x);
			await rodar();
			ok(!K.verCompra(g.id, id) && K.verCompra(g.id, x.numero) && doPedido(x.numero).length === 1, `um ID da loja que não é um ID (${id}): a compra fica pelo número dela`);
		}
		// O que não está pago, ou não é um pedido, não vira compra, e não segura os outros
		const antes = [ms.length, Q.contar(g.id).compras];
		const ruins = [{ pedido: { pagamento: 'pendente' } }, { pedido: { pagamento: true } }, { pedido: { pagamento: null } }, { pedido: { pagamento: 'nao_localizado' } }, { tipo: 'ROBUX_PURCHASE_CREATED', pedido: { pagamento: 'pendente' } }, { tipo: 'toString' }, { pedido: { numero: '<@&1>' } }, { pedido: { status: null } }, { categoria: 'gamepass' }];
		for (const mais of ruins) chegam(compra([conta()], mais));
		const [semPedido, certa] = [compra(), compra()];
		semPedido.eventos[0].pedido = null;
		chegam(semPedido, certa);
		await rodar();
		igual([ms.length - antes[0], Q.contar(g.id).compras - antes[1], doPedido(certa.numero).length], [1, 1, 1], 'sem pagamento aprovado, ou fora do formato: nada é guardado, e a compra certa passa');
		igual(daLoja.eventos.length, 0, 'e o site não fica com nenhum');
	}

	// ---------- 5. O site e o bot com segredos diferentes ----------
	{
		const c = compra();
		chegam(c);
		const antes = ms.length;
		site.segredoErrado = true;
		await rodar(HORA);
		igual([ms.length - antes, daLoja.eventos.length, K.verCompra(g.id, c.id)], [0, 1, null], 'o site recusa a assinatura: nada é lido nem confirmado');
		ok(!P.situacaoDoSite(g.id).bom && /segredo|assinatura/i.test(P.situacaoDoSite(g.id).texto), 'e o painel diz por quê', P.situacaoDoSite(g.id).texto);
		site.segredoErrado = false;
		await rodar(HORA);
		ok(ms.length - antes === 1 && !daLoja.eventos.length && P.situacaoDoSite(g.id).bom && /^lido /.test(P.situacaoDoSite(g.id).texto), 'com o segredo certo, volta ao normal', P.situacaoDoSite(g.id).texto);
	}

	// ---------- 6. A imagem falha ----------
	{
		const mandar = async (c: any) => (chegam(c), await rodar(), doPedido(c.numero).at(-1)!);
		// O endereço que o site mandou venceu: a API do Roblox tem outro
		const a = conta();
		roblox.quebradas.add(a.avatar_url);
		let m = await mandar(compra([a]));
		ok(m.arquivo!.equals(await skinDe(naCdn(a.id, 'Avatar', 'api'))), 'a imagem do site venceu: atualiza pela API oficial');
		// O Roblox ainda está desenhando
		const b = conta({ avatar_url: null, rosto_url: null });
		roblox.desenhando = 2;
		m = await mandar(compra([b]));
		ok(m.arquivo!.equals(await skinDe(naCdn(b.id, 'Avatar', 'api'))), 'o Roblox ainda desenha: espera e pergunta de novo');
		// Sem o personagem inteiro
		const c = conta({ avatar_url: null });
		roblox.sem.Avatar.add(c.id);
		const cc = compra([c]);
		m = await mandar(cc);
		ok(m.arquivo!.equals(await skinDe(naCdn(c.id, 'AvatarHeadshot'), 'lado')), 'sem o avatar completo, vai o rosto que o site mandou');
		igual(contasDe(cc.id)[0].imagem, 'rosto', 'e fica anotado que é só o rosto');
		// Um endereço de fora do Roblox não é aberto nem publicado
		for (const avatar_url of ['https://roubo.exemplo/skin.png', 'https://tr.rbxcdn.com.roubo.exemplo/skin.png', 'https://roubo.exemplo/?de=tr.rbxcdn.com', 'http://tr.rbxcdn.com/roubo.png', 'https://a:b@tr.rbxcdn.com/roubo.png', 'https://tr.rbxcdn.com:8443/roubo.png', 'data:image/png;base64,roubo', 'roubo']) {
			const x = conta({ avatar_url });
			m = await mandar(compra([x]));
			ok(m.arquivo!.equals(await skinDe(naCdn(x.id, 'Avatar', 'api'))) && !roblox.pedidas.some((u) => u.includes('roubo')) && !comoJson(ms.at(-1).p).includes('roubo'), `uma imagem de ${avatar_url}: não abre nem publica, e usa a da API`);
		}
		// Um rosto no lugar do personagem
		const r = conta();
		m = await mandar(compra([{ ...r, avatar_url: r.rosto_url }]));
		ok(m.arquivo!.equals(await skinDe(naCdn(r.id, 'Avatar', 'api'))), 'o site mandou um rosto como avatar: procura o personagem inteiro');

		// Nada carrega: a mensagem sai assim mesmo, e é completada depois
		roblox.fora = true;
		roblox.cdnFora = true;
		const z = conta({ usuario: 'nome_do_site' });
		const cz = compra([z]);
		m = await mandar(cz);
		igual([m.imagem, m.arquivo, m.texto.includes('@nome_do_site'), m.botoes.length], [null, null, true, 3], 'Roblox fora do ar: a mensagem sai sem a skin, com o resto');
		checarPainel('Sem a skin', ms.at(-1).p);
		const antes = ms.length;
		await rodar(3 * MINUTO);
		igual([contasDe(cz.id)[0].refeitas, ms.at(-1).editada ?? 0], [2, 0], 'continua fora: tenta de novo mais tarde, sem mexer na mensagem');
		roblox.fora = false;
		roblox.cdnFora = false;
		await rodar(11 * MINUTO);
		const depois = lida(ms.at(-1));
		ok(ms.length === antes && depois.arquivo!.equals(await skinDe(z.avatar_url)) && depois.imagem === 'attachment://skin.jpg', 'o Roblox voltou: a skin entra na mesma mensagem');
		igual([contasDe(cz.id)[0].refazer, contasDe(cz.id)[0].imagem], [null, 'avatar'], 'e ela está pronta');
		const editada = ms.at(-1).editada;
		await rodar(3 * HORA);
		igual(ms.at(-1).editada, editada, 'pronta, não é mais mexida');
		// O nome é o do User ID, e a equipe fica sabendo
		ok(depois.texto.includes(`Compra realizada — \`@${roblox.contas.get(z.id)!.nome}\``) && /Atenção:\*\* o site mandou o nome `@nome_do_site`, que não é o deste User ID/.test(depois.texto), 'o nome que não é o do User ID: mostra o verdadeiro e avisa', depois.texto);

		// O Roblox desiste depois de algumas tentativas, e a mensagem fica como está
		roblox.cdnFora = true;
		const y = compra();
		await mandar(y);
		for (const espera of [3, 11, 31, 61]) await rodar(espera * MINUTO);
		igual(contasDe(y.id)[0].refazer, null, 'depois de quatro voltas, para de tentar');
		roblox.cdnFora = false;

		// Uma imagem que não é uma imagem
		const lixo = conta({ rosto_url: null });
		roblox.sem.Avatar.add(lixo.id);
		roblox.sem.AvatarHeadshot.add(lixo.id);
		const deAntes = globalThis.fetch;
		globalThis.fetch = (async (u: any, i: any) => (String(u) === lixo.avatar_url ? new Response('<html>'.repeat(50), { headers: { 'content-type': 'image/png' } }) : deAntes(u, i))) as any;
		m = await mandar(compra([lixo]));
		globalThis.fetch = deAntes;
		igual([m.imagem, m.arquivo], [null, null], 'o arquivo não é uma imagem: não vai para a mensagem');
	}
	// A API responde sobre outra pessoa
	{
		const x = conta();
		const deAntes = globalThis.fetch;
		globalThis.fetch = (async (u: any, i: any) => (String(u).endsWith(`/v1/users/${x.id}`) ? new Response(JSON.stringify({ id: 999, name: 'outra_pessoa', displayName: 'Outra' })) : deAntes(u, i))) as any;
		const c = compra([x]);
		chegam(c);
		await rodar();
		globalThis.fetch = deAntes;
		const [m] = doPedido(c.numero);
		ok(m.texto.includes(`@${x.usuario}`) && !m.texto.includes('outra_pessoa') && m.perfil!.includes(x.id), 'uma resposta da API sobre outra conta não vale', m.texto);
	}
	// Uma conta que o Roblox não conhece
	{
		const c = compra([conta({ id: '999999999', avatar_url: null, rosto_url: null })]);
		chegam(c);
		await rodar();
		const [m] = doPedido(c.numero);
		ok(m.perfil === null && /Atenção:\*\* este User ID não existe no Roblox/.test(m.texto), 'um User ID que não existe: sem botão, e a mensagem avisa', m.texto);
	}

	// ---------- 7. O Discord falha ----------
	{
		const antes = ms.length;
		compras.falharEnvio = () => erroDoDiscord(50001, 403);
		chegam(compra([conta(), conta()]), compra());
		await rodar();
		igual([ms.length - antes, daLoja.eventos.length, Q.contar(g.id).esperando], [0, 0, 3], 'o canal recusa: nada se perde, e as três contas esperam aqui');
		ok(/As compras não estão indo para o canal/.test(await registrado()) && loja.config().erroDoCanal, 'a equipe fica sabendo');
		const avisos = (await registrado()).split('As compras não estão indo').length;
		await rodar(3 * MINUTO);
		igual((await registrado()).split('As compras não estão indo').length, avisos, 'uma vez só por motivo');
		let tentativas = 0;
		compras.falharEnvio = () => (tentativas++, foraDoAr());
		await rodar(HORA);
		igual(ms.length - antes, 0, 'o Discord fora do ar: continuam esperando');
		C.mandarJa(g.id);
		tentativas = 0;
		for (let k = 0; k < 10; k++) await rodar();
		igual(tentativas, 2, 'e em dois minutos e meio tento só duas vezes, com uma espera maior a cada uma');
		compras.falharEnvio = undefined;
		await rodar(HORA);
		igual(ms.slice(antes).map((m) => /Conta \d\/2/.exec(lida(m).texto)?.[0] ?? 'uma'), ['Conta 1/2', 'Conta 2/2', 'uma'], 'o canal voltou: saem todas, uma vez cada e na ordem');
		ok(/O canal das compras voltou a funcionar/.test(await registrado()) && loja.config().erroDoCanal === null, 'e a equipe sabe que voltou');

		// Falta uma permissão
		const daVista = compras.permissionsFor;
		semPermissao(compras, 'SendMessages');
		chegam(compra());
		await rodar();
		igual(Q.contar(g.id).esperando, 1, 'sem permissão de escrever: espera');
		ok(/Enviar mensagens/i.test(loja.config().erroDoCanal?.motivo ?? ''), 'e o motivo diz qual falta', loja.config().erroDoCanal);
		compras.permissionsFor = daVista;
		await rodar(HORA);
		igual(Q.contar(g.id).esperando, 0, 'com a permissão, sai');
		// Sem poder anexar, a skin vai pelo endereço dela
		semPermissao(compras, 'AttachFiles');
		const x = conta();
		chegam(compra([x]));
		await rodar();
		compras.permissionsFor = daVista;
		igual([lida(ms.at(-1)).imagem, lida(ms.at(-1)).arquivo], [x.avatar_url, null], 'sem Anexar arquivos: a skin vai pelo endereço do Roblox');

		// Uma mensagem que o Discord não aceita sai na versão simples
		compras.falharEnvio = (p: any) => (p.files ? erroDoDiscord(50035, 400) : undefined);
		const s = compra();
		chegam(s);
		await rodar();
		const simples = lida(ms.at(-1));
		ok(simples.texto.includes(s.contas[0].usuario) && simples.arquivo === null && !/<:\w+:\d+>/.test(simples.texto) && !!simples.perfil, 'recusada: sai a versão simples, com os dados e o botão', simples.texto);
		// Nem a simples: só essa para, e as outras seguem
		compras.falharEnvio = (p: any) => (comoJson(p).includes('recusa_esta') ? erroDoDiscord(50035, 400) : undefined);
		roblox.contas.set('77', { nome: 'recusa_esta', exibicao: 'x' });
		const [p, q] = [compra([conta({ usuario: 'recusa_esta', id: null })]), compra()];
		chegam(p, q);
		await rodar();
		igual([contasDe(p.id)[0].aviso, contasDe(q.id)[0].aviso, Q.contar(g.id).falhas], ['falhou', 'enviado', 1], 'uma que o Discord nunca aceita não segura as outras');
		const geral = await registrado();
		ok(/Uma compra não foi para o canal/.test(geral) && geral.includes(`rbx:ver:${p.id}`), 'e o registro tem o botão que abre a compra');
		compras.falharEnvio = undefined;
		// A equipe manda de novo
		igual(Q.pedirAvisos(g.id), 1, 'tentar de novo: só a que falhou');
		await rodar();
		igual([contasDe(p.id)[0].aviso, doPedido(p.numero).length], ['enviado', 1], 'e ela sai');
	}

	// ---------- 8. Recuperação ----------
	{
		// A mensagem chegou, mas a resposta do Discord se perdeu, e o bot caiu
		const mandar = compras.send;
		compras.send = async (p: any) => {
			await mandar(p);
			throw new TypeError('fetch failed');
		};
		const c = compra([conta(), conta()]);
		chegam(c);
		await rodar();
		compras.send = mandar;
		igual([doPedido(c.numero).length, contasDe(c.id).map((x) => x.aviso)], [1, ['esperando', 'esperando']], 'a resposta se perdeu: não sei se chegou');
		C.pararRobux();
		andar(HORA);
		C.iniciarRobux(client);
		await C.rodadaDoRobux(client);
		C.pararRobux();
		B.abrir();
		igual([doPedido(c.numero).length, contasDe(c.id).map((x) => x.aviso)], [2, ['enviado', 'enviado']], 'depois do reinício: acha a que saiu, não repete, e manda a outra');
		igual(contasDe(c.id)[0].mensagem, ms.at(-2).id, 'e guarda qual é a mensagem');

		// O bot cai antes de mandar
		const d = compra();
		compras.falharEnvio = foraDoAr;
		chegam(d);
		await rodar();
		compras.falharEnvio = undefined;
		C.pararRobux();
		andar(HORA);
		C.iniciarRobux(client);
		await C.rodadaDoRobux(client);
		C.pararRobux();
		B.abrir();
		igual(doPedido(d.numero).length, 1, 'caiu antes de mandar: sai uma vez depois do reinício');

		// O banco se perde e volta de uma cópia de quando duas compras ainda esperavam: uma eu já tinha tentado mandar, a outra não
		const [e, n] = [compra(), compra()];
		compras.falharEnvio = foraDoAr;
		chegam(e);
		await rodar();
		chegam(n);
		await rodar();
		igual([e, n].map((x) => contasDe(x.id)[0].comecou !== null), [true, false], 'o canal falhou com a primeira, e a segunda espera sem eu tentar');
		fs.rmSync(path.join(process.env.DATA_DIR!, 'backups-robux'), { recursive: true });
		B.copiarDoDia();
		compras.falharEnvio = undefined;
		await rodar(HORA);
		igual([e, n].map((x) => doPedido(x.numero).length), [1, 1], 'as mensagens saem depois da cópia');
		// Estas compras de duas contas nem estão na cópia. O site já deu os avisos de uma por entregues, e quem a traz de volta é a
		// lista de pedidos; da outra ele não recebeu a confirmação, e manda os avisos de novo
		const [f, h] = [compra([conta(), conta()]), compra([conta(), conta()])];
		chegam(f, h);
		await rodar();
		chegam(h);
		daLoja.pedidos.push(...f.eventos);
		// Muita conversa depois dela
		for (let k = 0; k < 230; k++) ms.push(mensagem(compras, { id: DONO, displayName: 'Dono' }, `conversa ${k}`, { em: Date.now() }));
		C.pararRobux();
		const arquivo = path.join(process.env.DATA_DIR!, 'robux.db');
		for (const f of [`${arquivo}-wal`, `${arquivo}-shm`]) fs.rmSync(f, { force: true });
		fs.writeFileSync(arquivo, 'isto não é um banco'.repeat(500));
		C.iniciarRobux(client);
		for (const espera of [0, HORA, 11 * MINUTO]) await rodar(espera);
		C.pararRobux();
		ok(B.abrir() && [e, n].every((x) => contasDe(x.id)[0]?.aviso === 'enviado'), 'o banco estragado volta da cópia');
		igual([e, n].map((x) => doPedido(x.numero).length), [1, 1], 'e as compras que já tinham saído não são repetidas, mesmo com muita conversa depois delas');
		for (const [x, como] of [[f, 'pela lista de pedidos'], [h, 'pelo aviso repetido']] as const) {
			const nomes: string[] = x.contas.map((c) => c.usuario);
			igual([contasDe(x.id).map((c) => [c.usuario, c.aviso]), nomes.map((n) => ms.filter((m) => m.p && lida(m).texto.includes(`\`@${n}\``)).length)], [nomes.map((n) => [n, 'enviado']), [1, 1]], `nem a que a cópia não tinha, quando ela volta ${como}`);
		}
		daLoja.pedidos.length = 0;
		for (let k = ms.length - 1; k >= 0; k--) if (!ms[k].p) ms.splice(k, 1);
	}

	// ---------- 9. Desligar, e o que é antigo ----------
	{
		const antes = ms.length;
		mudar((c) => void (c.desde = Date.now() - 10 * DIA));
		const velha = compra([conta()], { pedido: { pago_em: iso(Date.now() - 4 * DIA) } });
		chegam(velha);
		await rodar();
		igual([ms.length - antes, contasDe(velha.id)[0].aviso], [0, 'sem_aviso'], 'uma compra de quatro dias atrás é guardada sem mensagem');
		mudar((c) => void (c.ativo = false));
		const c = compra();
		chegam(c);
		await rodar();
		igual([ms.length - antes, daLoja.eventos.length, contasDe(c.id)[0].aviso], [0, 0, 'sem_aviso'], 'desligado: continua guardando, sem mensagem');
		mudar((x) => void (x.ativo = true));
		await rodar();
		igual(ms.length - antes, 0, 'ligado de novo, as de antes não saem sozinhas');
		igual(Q.pedirAvisos(g.id, { compra: c.id, semAviso: true }), 1, 'mas a equipe pode mandar uma');
		await rodar();
		igual(doPedido(c.numero).length, 1, 'e ela sai');

		// Desligam com uma compra esperando
		const ligar = (sim: boolean) => mudar((x) => void (x.ativo = sim));
		compras.falharEnvio = foraDoAr;
		chegam(compra());
		await rodar();
		compras.falharEnvio = undefined;
		ligar(false);
		const [mandadas, pedidas] = [ms.length, roblox.pedidas.length];
		await rodar(HORA);
		igual([ms.length - mandadas, roblox.pedidas.length - pedidas], [0, 0], 'desligado com uma compra esperando: ela não sai, e eu nem procuro a skin');
		ligar(true);
		roblox.aoPedir = () => {
			roblox.aoPedir = null;
			ligar(false);
		};
		await rodar(HORA);
		igual(ms.length - mandadas, 0, 'desligam enquanto eu procuro a skin: também não sai');
		ligar(true);
		await rodar(HORA);
		igual(ms.length - mandadas, 1, 'ligado de novo, ela sai');
	}

	// ---------- 10. O canal que todo mundo vê ----------
	{
		const daVista = compras.permissionsFor;
		abrirATodos(compras);
		const c = compra([conta(), conta()], { cliente: { nome: 'Lorena Silva', discord_id: lorena.id } });
		chegam(c);
		await rodar();
		compras.permissionsFor = daVista;
		const t = ms.slice(-2).map((m) => comoJson(m.p)).join('\n');
		ok(/Compra de Robux realizada com êxito!/.test(t) && !t.includes('Lorena Silva') && !t.includes(lorena.id) && !t.includes(c.numero) && !t.includes(c.id), 'canal aberto a todos: sem o cliente e sem o pedido', t);
		ok(t.includes(c.contas[0].usuario) && /Conta 1\/2/.test(t) && /1\.000 Robux/.test(t), 'com a conta, a skin e a quantidade');
	}

	// ---------- 11. A skin grande e o teste ----------
	{
		mudar((c) => void (c.skin = 'grande'));
		const x = conta();
		chegam(compra([x]));
		await rodar();
		const m = lida(ms.at(-1));
		igual([m.onde, m.imagem], ['grande', 'attachment://skin.jpg'], 'skin grande: embaixo do título');
		ok(m.arquivo!.equals(await skinDe(x.avatar_url, 'grande')), 'desenhada no tamanho dela');
		checarPainel('Skin grande', ms.at(-1).p);
		mudar((c) => void (c.skin = 'lado'));
		const antes = Q.contar(g.id).compras;
		roblox.contas.set('1', { nome: 'Roblox', exibicao: 'Roblox' });
		ok(await C.mandarTeste(g, DONO), 'o teste do painel carrega a skin');
		const teste = lida(ms.at(-1));
		ok(/só um teste/.test(teste.texto) && teste.texto.includes('@Roblox') && teste.perfil === 'https://www.roblox.com/users/1/profile', 'e diz que é um teste');
		checarPainel('Teste', ms.at(-1).p);
		// O teste que a equipe pede em Pedidos do site não é uma compra
		const mandadas = ms.length;
		chegam(compra([conta()], { teste: true, numero: 'ROBLOX-TESTE', id: 'teste' }));
		await rodar();
		igual([Q.contar(g.id).compras, ms.length - mandadas, daLoja.eventos.length], [antes, 0, 0], 'nem ele, nem o teste dos Pedidos do site viram uma compra');
	}

	// ---------- 12. Muitas de uma vez, e o site fora do ar ----------
	{
		const antes = ms.length;
		const muitas = Array.from({ length: 28 }, () => compra());
		chegam(...muitas);
		await rodar();
		await rodar();
		igual([ms.length - antes, daLoja.eventos.length], [28, 0], 'mais avisos do que cabem numa resposta: lê em partes');
		igual(ms.slice(antes).map((m) => /#(ROBLOX-\d+)/.exec(lida(m).texto)?.[1]), muitas.map((c) => c.numero), 'e as mensagens saem na ordem');
		site.fora = true;
		await rodar(HORA);
		ok(!P.situacaoDoSite(g.id).bom && /não respondeu/.test(P.situacaoDoSite(g.id).texto), 'o site fora do ar: o painel diz', P.situacaoDoSite(g.id).texto);
		site.fora = false;
		const c = compra();
		chegam(c);
		await rodar(HORA);
		igual([P.situacaoDoSite(g.id).bom, doPedido(c.numero).length], [true, 1], 'ele volta, e as compras também');
	}
	// ---------- 13. A limpeza ----------
	{
		const antigos = Q.contarEventos(g.id);
		const c = compra();
		chegam(c);
		await rodar();
		const { compras: guardadas } = Q.contar(g.id);
		const ficou = () => [!!K.verCompra(g.id, c.id), contasDe(c.id).length, Q.contar(g.id).compras];
		andar(179 * DIA);
		Q.limpar();
		igual([Q.contarEventos(g.id), ficou()], [antigos + 1, [true, 1, guardadas]], 'em 179 dias, nada sai do banco');
		andar(2 * DIA);
		Q.limpar();
		igual([Q.contarEventos(g.id), ficou()], [0, [true, 1, guardadas]], 'depois de 180 dias saem os avisos do site, e as compras continuam todas');
	}
	const todas = ms.map((m) => lida(m).marca).filter((m) => m !== 2_000_000_000);
	igual(new Set(todas).size, todas.length, 'no fim de tudo, nenhuma mensagem repetida no canal');
	C.pararRobux();
}, { errosEsperados: /banco|robux\.db/i });
