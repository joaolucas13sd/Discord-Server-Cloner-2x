/* Compras de Robux: cada robux.purchase.approved vira uma mensagem por conta do Roblox, com a skin e o perfil, sem repetir, mesmo com falha no site, no Roblox ou no Discord. */
import fs from 'node:fs';
import path from 'node:path';
import { DIA, HORA, MINUTO, andar, iso, quantas, site } from './apoio/site';
import { DONO, checarPainel, client, comoJson, conferir, erroDoDiscord, esperar, foraDoAr, igual, mensagem, novoId, ok } from './apoio/discord';
import { abrirATodos, aviso, conta, daLoja, daLojaNovo, fila, lida, lojaDeRobux, mod, naCdn, roblox, semPermissao, skinDe } from './apoio/robux';

const C = mod('robux/canal'), K = mod('robux/compras'), Q = mod('robux/consultas'), B = mod('robux/banco'), S = mod('robux/site'), D = mod('robux/dados');

conferir('compras de Robux', async () => {
	const loja = await lojaDeRobux('770000000000000051', { ligar: false });
	const { g, compras, lorena, rodar, registrado } = loja;
	const ms = compras.mensagens as any[];
	const doPedido = (id: string) => ms.filter((m) => m.p).map(lida).filter((m) => m.texto.includes(id));
	const contasDe = (id: string): any[] => K.contasDa({ guild: g.id, id });
	B.abrir();

	// ---------- Antes de ligar ----------
	const cedo = aviso();
	fila().push(cedo);
	await rodar();
	igual([quantas('robux/eventos/pegar'), fila().length], [0, 1], 'antes de ligar: não busca, e o aviso espera no site');
	D.mudarConfig(g.id, (c: any) => Object.assign(c, { ativo: true, desde: Date.now() - MINUTO, canalId: compras.id }));

	// ---------- 1. Compra aprovada, com a skin, o nome e o perfil ----------
	{
		const dela = conta({ perfil_url: 'https://roubo.exemplo/users/1/profile' });
		const c = aviso([dela], { cliente: { nome: 'Lorena *Silva*', discord_id: lorena.id }, pedido: { aprovado_em: '2026-12-27T23:11:00.000Z' } });
		fila().length = 0;
		fila().push(c);
		await rodar();
		igual([ms.length, fila().length], [1, 0], 'recebimento: uma compra, uma mensagem, e o aviso é confirmado');
		const [m] = ms.map(lida);
		checarPainel('Compra realizada', ms[0].p);
		const em = Date.parse('2026-12-27T23:11:00.000Z') / 1000;
		const falta = [`Compra realizada — \`@${dela.usuario}\``, '**Compra aprovada**', `realizada com êxito pelo cliente <@${lorena.id}>!`, `Compra realizada em <t:${em}:d> às <t:${em}:t>.`, '**Informações da compra:**', `**Usuário Roblox:** \`${dela.usuario}\` · \`${dela.nome_de_exibicao}\``, `**User ID:** \`${dela.user_id}\``, '**Robux comprados:** `1.000 Robux`', '**Entrega:** `Via Plus`', '**Método de pagamento:** `Pix`', `**Pedido:** \`#${c.pedido.numero}\``].filter((t) => !m.texto.includes(t));
		igual(falta, [], 'a mensagem tem tudo o que o documento pede');
		ok(/\*\*Valor à vista:\*\* `R\$\s41,50`/.test(m.texto) && !/Conta \d|Total do pedido|Atenção|só um teste/.test(m.texto), 'o valor em reais, e com uma conta só não há numeração', m.texto);
		igual(m.cor, 0x57f287, 'destaque lateral verde');
		igual(m.botoes, [['Ver Perfil', `https://www.roblox.com/users/${dela.user_id}/profile`, 5]], 'Ver Perfil: montado com o User ID, e nunca com o link que veio pronto');
		igual([m.imagem, m.onde, m.nome], ['attachment://skin.jpg', 'lado', 'skin.jpg'], 'a skin vai anexada, ao lado do título');
		ok(m.arquivo?.equals(await skinDe(dela.avatar_url)), 'e é a skin desta conta, do personagem inteiro');
		igual(ms[0].p.allowedMentions, { parse: [] }, 'não chama ninguém');
		ok(!comoJson(ms[0].p).includes('roubo.exemplo') && !roblox.pedidas.some((u) => u.includes('roubo')), 'o link que veio pronto não aparece nem é aberto');
		const [x] = contasDe(c.pedido.id);
		igual([x.aviso, x.mensagem, x.canal, x.imagem, x.conferida, x.comecou !== null], ['enviado', ms[0].id, compras.id, 'avatar', 'certa', true], 'fica anotado o que saiu e onde');
		igual([K.verCompra(g.id, c.pedido.id).pagamento, x.entrega, x.entregue], ['aprovado', 'aguardando', null], 'pagamento aprovado não é entrega: ela continua esperando');
	}

	// ---------- 2. Sem repetir ----------
	{
		const c = aviso([conta()]);
		fila().push(c, structuredClone(c), { ...structuredClone(c), id: 'rbx_outro_id' });
		await rodar();
		igual([doPedido(c.pedido.numero).length, fila().length], [1, 0], 'duplicidade: o mesmo aviso, e outro da mesma compra, dão uma mensagem só');
		igual(Q.eventosRecebidos(g.id, 0).itens.slice(0, 2).map((e: any) => [e.id, e.resultado]).sort(), [[c.id, 'registrada'], ['rbx_outro_id', 'repetida']].sort(), 'e os dois ficam registrados com o que fizeram');
		// A resposta da confirmação se perde: o site manda tudo de novo
		site.perde.add('robux/eventos/confirmar');
		const d = aviso([conta()]);
		fila().push(d);
		await rodar();
		site.perde.clear();
		fila().push(d);
		await rodar(HORA);
		igual([doPedido(d.pedido.numero).length, contasDe(d.pedido.id).length], [1, 1], 'duplicidade: a confirmação se perdeu e o aviso voltou, e a mensagem continua uma');
		// Três voltas ao mesmo tempo
		const e = aviso([conta()]);
		fila().push(e);
		compras.demorarEnvio = 20;
		await Promise.all([rodar(), rodar(), rodar()]);
		compras.demorarEnvio = 0;
		igual(doPedido(e.pedido.numero).length, 1, 'duplicidade: duas voltas do relógio nunca andam juntas');
	}

	// ---------- 3. Dez contas ----------
	{
		const contas = Array.from({ length: 10 }, (_, k) => conta({ robux: 100 * (k + 1), valor_centavos: 415 * (k + 1) }));
		const c = aviso(contas, { cliente: { nome: 'Lorena', discord_id: novoId() } });
		fila().push(c);
		const antes = ms.length;
		await rodar();
		const dela = ms.slice(antes).map(lida);
		igual(dela.length, 10, 'dez contas: dez mensagens');
		igual(dela.map((m) => /Conta (\d+\/\d+)/.exec(m.texto)?.[1]), contas.map((_, k) => `${k + 1}/10`), 'numeradas e na ordem: Conta 1/10 até Conta 10/10');
		igual(dela.map((m) => /Compra realizada — `@(\w+)`/.exec(m.texto)?.[1]), contas.map((x) => x.usuario), 'cada uma com o nome certo');
		igual(dela.map((m) => m.botoes[0][1]), contas.map((x) => `https://www.roblox.com/users/${x.user_id}/profile`), 'cada uma com o próprio Ver Perfil');
		const certas: Buffer[] = [];
		for (const x of contas) certas.push(await skinDe(x.avatar_url));
		igual(dela.map((m) => certas.findIndex((b) => m.arquivo!.equals(b))), contas.map((_, k) => k), 'cada uma com a skin da própria conta');
		igual(dela.map((m) => /Robux comprados:\*\* `([\d.]+) Robux`/.exec(m.texto)?.[1]), contas.map((x) => x.robux.toLocaleString('pt-BR')), 'cada uma com os seus Robux');
		ok(dela.every((m) => m.texto.includes(`#${c.pedido.numero}`) && /Total do pedido:\*\* `R\$\s228,25`/.test(m.texto)), 'todas com o mesmo pedido, e com o total dele');
		igual(new Set(dela.map((m) => m.marca)).size, 10, 'cada mensagem tem a sua marca');
		ok(dela[0].texto.includes('pelo cliente `Lorena`') && !dela[0].texto.includes('<@'), 'quem não está no servidor aparece pelo nome, sem menção');
		checarPainel('Uma de dez contas', ms.at(-1).p);
	}
	// O site só sabe o total: o valor de cada conta não é inventado
	{
		const c = aviso([conta({ valor_centavos: null }), conta({ valor_centavos: null })], { pedido: { total_centavos: 8300 } });
		fila().push(c);
		await rodar();
		const delas = doPedido(c.pedido.numero);
		ok(delas.length === 2 && delas.every((m) => /Total do pedido:\*\* `R\$\s83,00`/.test(m.texto) && !/Valor à vista/.test(m.texto)), 'sem o valor de cada conta, aparece só o total do pedido', delas[0]?.texto);
		const d = aviso([conta({ valor_centavos: null })], { pedido: { total_centavos: 4150 } });
		fila().push(d);
		await rodar();
		ok(/Valor à vista:\*\* `R\$\s41,50`/.test(doPedido(d.pedido.numero)[0].texto), 'numa conta só, o total é o valor dela');
	}
	// A mesma conta duas vezes na mesma compra são duas mensagens
	{
		const x = conta();
		const c = aviso([x, { ...x, robux: 400 }]);
		fila().push(c);
		await rodar();
		igual(doPedido(c.pedido.numero).map((m) => /Conta \d\/2/.exec(m.texto)?.[0]), ['Conta 1/2', 'Conta 2/2'], 'a mesma conta duas vezes na compra: as duas aparecem');
	}

	// ---------- 4. O que não serve é recusado ----------
	{
		const ruins: [string, any][] = [
			['tipo_invalido', { ...aviso(), tipo: 'robux.purchase.refused' }], ['tipo_invalido', { ...aviso(), tipo: 'toString' }],
			['formato', { ...aviso(), pedido: null }], ['formato', { ...aviso(), contas: {} }], ['formato', { ...aviso(), contas: ['x'] }], ['formato', { ...aviso(), cliente: 'Lorena' }],
			['pedido_invalido', aviso(undefined, { pedido: { id: 'a b' } })], ['pedido_invalido', aviso(undefined, { pedido: { id: null } })], ['pedido_invalido', aviso(undefined, { pedido: { numero: '<@&1>' } })],
			['pagamento_invalido', aviso(undefined, { pedido: { pagamento: 'pendente' } })], ['pagamento_invalido', aviso(undefined, { pedido: { pagamento: true } })],
			['data_invalida', aviso(undefined, { pedido: { aprovado_em: null } })], ['data_invalida', aviso(undefined, { pedido: { aprovado_em: iso(Date.now() + 3 * DIA) } })],
			['valor_invalido', aviso(undefined, { pedido: { total_centavos: '41,50' } })], ['valor_invalido', aviso(undefined, { pedido: { moeda: 'reais' } })], ['valor_invalido', aviso([conta({ robux: 0 })])], ['valor_invalido', aviso([conta({ robux: -1000 })])], ['valor_invalido', aviso([conta({ robux: '1000' })])], ['valor_invalido', aviso([conta({ valor_centavos: -1 })])],
			['discord_invalido', aviso(undefined, { cliente: { nome: 'x', discord_id: '@lorena' } })],
			['contas_invalidas', aviso([])], ['contas_invalidas', aviso(Array.from({ length: 26 }, () => conta()))], ['contas_invalidas', aviso([conta({ user_id: '12a' })])], ['contas_invalidas', aviso([conta({ user_id: -5 })])], ['contas_invalidas', aviso([conta({ user_id: 0 })])], ['contas_invalidas', aviso([conta({ user_id: '0123' })])], ['contas_invalidas', aviso([conta({ user_id: null, usuario: '' })])], ['contas_invalidas', aviso([conta({ numero: 'x y' })])],
		];
		const certo = aviso();
		fila().push(...ruins.map((r) => r[1]), certo);
		const antes = ms.length;
		await rodar();
		igual(site.recusadosDe.robux.map((r) => r.motivo), ruins.map((r) => r[0]), 'recusa cada aviso com o motivo do contrato');
		igual([ms.length - antes, fila().length], [1, 0], 'e os recusados não seguram os certos');
		igual(Q.eventosRecebidos(g.id, 0, { so: 'recusada' }).total, ruins.length, 'as recusas ficam registradas aqui');
		const geral = await registrado();
		ok(/Avisos do site recusados/.test(geral) && !geral.includes('Lorena') && !geral.includes('lorena_'), 'o registro geral sabe das recusas, sem dados de cliente');
	}

	// ---------- 5. A resposta precisa ser mesmo do site ----------
	{
		const c = aviso();
		fila().push(c);
		const antes = ms.length;
		for (const como of ['sem', 'errada', 'velha', 'outra'] as const) {
			site.assinarResposta = como;
			await rodar(HORA);
			igual([ms.length - antes, fila().length, K.verCompra(g.id, c.pedido.id)], [0, 1, null], `assinatura ${como}: nada é guardado, mandado nem confirmado`);
		}
		ok(/assinatura/i.test(S.situacaoDoSite(g.id).texto) && !S.situacaoDoSite(g.id).bom, 'e o painel diz por quê', S.situacaoDoSite(g.id).texto);
		site.assinarResposta = 'certa';
		await rodar(HORA);
		ok(ms.length - antes === 1 && !fila().length && /^lido /.test(S.situacaoDoSite(g.id).texto), 'com a assinatura certa, volta ao normal', S.situacaoDoSite(g.id).texto);
	}

	// ---------- 6. A imagem falha ----------
	{
		const mandar = async (c: any) => (fila().push(c), await rodar(), doPedido(c.pedido.numero).at(-1)!);
		// O endereço que o site mandou não carrega: a API do Roblox tem outro
		const a = conta();
		roblox.quebradas.add(a.avatar_url);
		let m = await mandar(aviso([a]));
		ok(m.arquivo!.equals(await skinDe(naCdn(a.user_id, 'Avatar', 'api'))), 'a imagem do site não carrega: atualiza pela API oficial');
		// O Roblox ainda está desenhando
		const b = conta({ avatar_url: null, headshot_url: null });
		roblox.desenhando = 2;
		m = await mandar(aviso([b]));
		ok(m.arquivo!.equals(await skinDe(naCdn(b.user_id, 'Avatar', 'api'))), 'o Roblox ainda desenha: espera e pergunta de novo');
		// Sem o personagem inteiro
		const c = conta({ avatar_url: null });
		roblox.sem.Avatar.add(String(c.user_id));
		m = await mandar(aviso([c]));
		ok(m.arquivo!.equals(await skinDe(naCdn(c.user_id, 'AvatarHeadshot'), 'lado')), 'sem o avatar completo, vai o headshot');
		igual(contasDe(ms.length ? K.lerCompras('guild = ? ORDER BY recebido DESC, rowid DESC LIMIT 1', g.id)[0].id : '')[0].imagem, 'rosto', 'e fica anotado que é só o rosto');
		// Um endereço de fora do Roblox não é aberto nem publicado
		for (const avatar_url of ['https://roubo.exemplo/skin.png', 'https://tr.rbxcdn.com.roubo.exemplo/skin.png', 'https://roubo.exemplo/?de=tr.rbxcdn.com', 'http://tr.rbxcdn.com/roubo.png', 'https://a:b@tr.rbxcdn.com/roubo.png', 'https://tr.rbxcdn.com:8443/roubo.png', 'data:image/png;base64,roubo', 'roubo']) {
			const x = conta({ avatar_url });
			m = await mandar(aviso([x]));
			ok(m.arquivo!.equals(await skinDe(naCdn(x.user_id, 'Avatar', 'api'))) && !roblox.pedidas.some((u) => u.includes('roubo')) && !comoJson(ms.at(-1).p).includes('roubo'), `uma imagem de ${avatar_url}: não abre nem publica, e usa a da API`);
		}
		// Um rosto no lugar do personagem
		const r = conta();
		m = await mandar(aviso([{ ...r, avatar_url: r.headshot_url }]));
		ok(m.arquivo!.equals(await skinDe(naCdn(r.user_id, 'Avatar', 'api'))), 'o site mandou um rosto como avatar: procura o personagem inteiro');

		// Nada carrega: a mensagem sai assim mesmo, e é completada depois
		roblox.fora = true;
		roblox.cdnFora = true;
		const z = conta({ usuario: 'nome_do_site' });
		const cz = aviso([z]);
		m = await mandar(cz);
		igual([m.imagem, m.arquivo, m.texto.includes('@nome_do_site'), m.botoes.length], [null, null, true, 1], 'Roblox fora do ar: a mensagem sai sem a skin, com o resto');
		checarPainel('Sem a skin', ms.at(-1).p);
		const antes = ms.length;
		await rodar(3 * MINUTO);
		igual([contasDe(cz.pedido.id)[0].refeitas, ms.at(-1).editada ?? 0], [2, 0], 'continua fora: tenta de novo mais tarde, sem mexer na mensagem');
		roblox.fora = false;
		roblox.cdnFora = false;
		await rodar(11 * MINUTO);
		const depois = lida(ms.at(-1));
		ok(ms.length === antes && depois.arquivo!.equals(await skinDe(z.avatar_url)) && depois.imagem === 'attachment://skin.jpg', 'o Roblox voltou: a skin entra na mesma mensagem');
		igual([contasDe(cz.pedido.id)[0].refazer, contasDe(cz.pedido.id)[0].imagem], [null, 'avatar'], 'e ela está pronta');
		const editada = ms.at(-1).editada;
		await rodar(3 * HORA);
		igual(ms.at(-1).editada, editada, 'pronta, não é mais mexida');
		// O nome é o do User ID, e a equipe fica sabendo
		ok(depois.texto.includes(`Compra realizada — \`@${roblox.contas.get(String(z.user_id))!.nome}\``) && /Atenção:\*\* o site mandou o nome `@nome_do_site`, que não é o deste User ID/.test(depois.texto), 'o nome que não é o do User ID: mostra o verdadeiro e avisa', depois.texto);

		// O Roblox desiste depois de algumas tentativas, e a mensagem fica como está
		roblox.cdnFora = true;
		const y = aviso([conta()]);
		await mandar(y);
		for (const espera of [3, 11, 31, 61]) await rodar(espera * MINUTO);
		igual(contasDe(y.pedido.id)[0].refazer, null, 'depois de quatro voltas, para de tentar');
		roblox.cdnFora = false;

		// Uma imagem que não é uma imagem
		const lixo = conta({ headshot_url: null });
		roblox.sem.Avatar.add(String(lixo.user_id));
		roblox.sem.AvatarHeadshot.add(String(lixo.user_id));
		const deAntes = globalThis.fetch;
		globalThis.fetch = (async (u: any, i: any) => (String(u) === lixo.avatar_url ? new Response('<html>'.repeat(50), { headers: { 'content-type': 'image/png' } }) : deAntes(u, i))) as any;
		m = await mandar(aviso([lixo]));
		globalThis.fetch = deAntes;
		igual([m.imagem, m.arquivo], [null, null], 'o arquivo não é uma imagem: não vai para a mensagem');
	}
	// A API responde sobre outra pessoa
	{
		const x = conta();
		const deAntes = globalThis.fetch;
		globalThis.fetch = (async (u: any, i: any) => (String(u).endsWith(`/v1/users/${x.user_id}`) ? new Response(JSON.stringify({ id: 999, name: 'outra_pessoa', displayName: 'Outra' })) : deAntes(u, i))) as any;
		const c = aviso([x]);
		fila().push(c);
		await rodar();
		globalThis.fetch = deAntes;
		const [m] = doPedido(c.pedido.numero);
		ok(m.texto.includes(`@${x.usuario}`) && !m.texto.includes('outra_pessoa') && m.botoes[0][1].includes(String(x.user_id)), 'uma resposta da API sobre outra conta não vale', m.texto);
	}
	// Contas que o Roblox não conhece
	{
		const semId = conta({ user_id: null, avatar_url: null, headshot_url: null });
		const falsa = conta({ user_id: 999_999_999, avatar_url: null, headshot_url: null });
		const [a, b] = [aviso([semId]), aviso([falsa])];
		fila().push(a, b);
		await rodar();
		const id = [...roblox.contas].find(([, c]) => c.nome === semId.usuario)![0];
		igual(doPedido(a.pedido.numero)[0].botoes, [['Ver Perfil', `https://www.roblox.com/users/${id}/profile`, 5]], 'só com o nome de usuário: acha o User ID na API do Roblox');
		const m = doPedido(b.pedido.numero)[0];
		ok(m.botoes.length === 0 && /Atenção:\*\* este User ID não existe no Roblox/.test(m.texto), 'um User ID que não existe: sem botão, e a mensagem avisa', m.texto);
	}

	// ---------- 7. O Discord falha ----------
	{
		const antes = ms.length;
		const [a, b] = [aviso([conta(), conta()]), aviso([conta()])];
		compras.falharEnvio = () => erroDoDiscord(50001, 403);
		fila().push(a, b);
		await rodar();
		igual([ms.length - antes, fila().length, Q.contar(g.id).esperando], [0, 0, 3], 'o canal recusa: nada se perde, e as três contas esperam aqui');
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
		fila().push(aviso());
		await rodar();
		igual(Q.contar(g.id).esperando, 1, 'sem permissão de escrever: espera');
		ok(/Enviar mensagens/i.test(loja.config().erroDoCanal?.motivo ?? ''), 'e o motivo diz qual falta', loja.config().erroDoCanal);
		compras.permissionsFor = daVista;
		await rodar(HORA);
		igual(Q.contar(g.id).esperando, 0, 'com a permissão, sai');
		// Sem poder anexar, a skin vai pelo endereço dela
		semPermissao(compras, 'AttachFiles');
		const x = conta();
		fila().push(aviso([x]));
		await rodar();
		compras.permissionsFor = daVista;
		igual([lida(ms.at(-1)).imagem, lida(ms.at(-1)).arquivo], [x.avatar_url, null], 'sem Anexar arquivos: a skin vai pelo endereço do Roblox');

		// Uma mensagem que o Discord não aceita sai na versão simples
		compras.falharEnvio = (p: any) => (p.files ? erroDoDiscord(50035, 400) : undefined);
		const s = aviso();
		fila().push(s);
		await rodar();
		const simples = lida(ms.at(-1));
		ok(simples.texto.includes(s.contas[0].usuario) && simples.arquivo === null && !/<:\w+:\d+>/.test(simples.texto) && simples.botoes.length === 1, 'recusada: sai a versão simples, com os dados e o botão', simples.texto);
		// Nem a simples: só essa para, e as outras seguem
		compras.falharEnvio = (p: any) => (comoJson(p).includes('recusa_esta') ? erroDoDiscord(50035, 400) : undefined);
		const ruim = conta({ usuario: 'recusa_esta', user_id: null });
		roblox.contas.set('77', { nome: 'recusa_esta', exibicao: 'x' });
		const [p, q] = [aviso([ruim]), aviso()];
		fila().push(p, q);
		await rodar();
		igual([contasDe(p.pedido.id)[0].aviso, contasDe(q.pedido.id)[0].aviso, Q.contar(g.id).falhas], ['falhou', 'enviado', 1], 'uma que o Discord nunca aceita não segura as outras');
		const geral = await registrado();
		ok(/Uma compra não foi para o canal/.test(geral) && geral.includes(`rbx:ver:${p.pedido.id}`), 'e o registro tem o botão que abre a compra');
		compras.falharEnvio = undefined;
		// A equipe manda de novo
		igual(Q.pedirAvisos(g.id), 1, 'tentar de novo: só a que falhou');
		await rodar();
		igual([contasDe(p.pedido.id)[0].aviso, doPedido(p.pedido.numero).length], ['enviado', 1], 'e ela sai');
	}

	// ---------- 8. Recuperação ----------
	{
		// A mensagem chegou, mas a resposta do Discord se perdeu, e o bot caiu
		const mandar = compras.send;
		compras.send = async (p: any) => {
			await mandar(p);
			throw new TypeError('fetch failed');
		};
		const c = aviso([conta(), conta()]);
		fila().push(c);
		await rodar();
		compras.send = mandar;
		igual([doPedido(c.pedido.numero).length, contasDe(c.pedido.id).map((x) => x.aviso)], [1, ['esperando', 'esperando']], 'a resposta se perdeu: não sei se chegou');
		C.pararRobux();
		andar(HORA);
		C.iniciarRobux(client);
		await C.rodadaDoRobux(client);
		C.pararRobux();
		B.abrir();
		igual([doPedido(c.pedido.numero).length, contasDe(c.pedido.id).map((x) => x.aviso)], [2, ['enviado', 'enviado']], 'depois do reinício: acha a que saiu, não repete, e manda a outra');
		igual(contasDe(c.pedido.id)[0].mensagem, ms.at(-2).id, 'e guarda qual é a mensagem');

		// O bot cai antes de mandar
		const d = aviso([conta()]);
		compras.falharEnvio = foraDoAr;
		fila().push(d);
		await rodar();
		compras.falharEnvio = undefined;
		C.pararRobux();
		andar(HORA);
		C.iniciarRobux(client);
		await C.rodadaDoRobux(client);
		C.pararRobux();
		B.abrir();
		igual(doPedido(d.pedido.numero).length, 1, 'caiu antes de mandar: sai uma vez depois do reinício');

		// O banco se perde e volta de uma cópia de quando duas compras ainda esperavam: uma eu já tinha tentado mandar, a outra não
		const e = aviso([conta()]);
		const n = aviso([conta()]);
		compras.falharEnvio = foraDoAr;
		fila().push(e);
		await rodar();
		fila().push(n);
		await rodar();
		igual([e, n].map((x) => contasDe(x.pedido.id)[0].comecou !== null), [true, false], 'o canal falhou com a primeira, e a segunda espera sem eu tentar');
		fs.rmSync(path.join(process.env.DATA_DIR!, 'backups-robux'), { recursive: true });
		B.copiarDoDia();
		compras.falharEnvio = undefined;
		await rodar(HORA);
		igual([e, n].map((x) => doPedido(x.pedido.numero).length), [1, 1], 'as mensagens saem depois da cópia');
		// Estas compras de duas contas nem estão na cópia. O site já deu o aviso de uma por entregue, e quem a traz de volta é a lista
		// de pedidos; da outra ele não recebeu a confirmação, e manda o aviso de novo
		const f = aviso([conta(), conta()]);
		const h = aviso([conta(), conta()]);
		fila().push(f, h);
		await rodar();
		fila().push(h);
		for (const [k, x] of f.contas.entries()) daLoja.pedidos.push(daLojaNovo('ROBUX_PAYMENT_APPROVED', { roblox: { usuario: x.usuario, id: String(x.user_id) }, pedido: { id_loja: f.pedido.id, numero: `ROBLOX-F00${k}` } }));
		// Muita conversa depois dela
		for (let k = 0; k < 230; k++) ms.push(mensagem(compras, { id: DONO, displayName: 'Dono' }, `conversa ${k}`, { em: Date.now() }));
		C.pararRobux();
		const arquivo = path.join(process.env.DATA_DIR!, 'robux.db');
		for (const f of [`${arquivo}-wal`, `${arquivo}-shm`]) fs.rmSync(f, { force: true });
		fs.writeFileSync(arquivo, 'isto não é um banco'.repeat(500));
		C.iniciarRobux(client);
		await C.rodadaDoRobux(client);
		for (const espera of [HORA, 11 * MINUTO]) {
			andar(espera);
			await C.rodadaDoRobux(client);
		}
		C.pararRobux();
		ok(B.abrir() && [e, n].every((x) => contasDe(x.pedido.id)[0]?.aviso === 'enviado'), 'o banco estragado volta da cópia');
		igual([e, n].map((x) => doPedido(x.pedido.numero).length), [1, 1], 'e as compras que já tinham saído não são repetidas, mesmo com muita conversa depois delas');
		for (const [x, como] of [[f, 'pela lista de pedidos'], [h, 'pelo aviso repetido']] as const) {
			const nomes: string[] = x.contas.map((c: any) => c.usuario);
			igual([contasDe(x.pedido.id).map((c) => [c.usuario, c.aviso]), nomes.map((n) => ms.filter((m) => m.p && lida(m).texto.includes(`\`@${n}\``)).length)], [nomes.map((n) => [n, 'enviado']), [1, 1]], `nem a que a cópia não tinha, quando ela volta ${como}`);
		}
		daLoja.pedidos = [];
		for (let k = ms.length - 1; k >= 0; k--) if (!ms[k].p) ms.splice(k, 1);
	}

	// ---------- 9. Desligar, e o que é antigo ----------
	{
		const antes = ms.length;
		const velha = aviso(undefined, { pedido: { aprovado_em: iso(Date.now() - 4 * DIA) } });
		fila().push(velha);
		await rodar();
		igual([ms.length - antes, contasDe(velha.pedido.id)[0].aviso], [0, 'sem_aviso'], 'uma compra de quatro dias atrás é guardada sem mensagem');
		D.mudarConfig(g.id, (c: any) => void (c.ativo = false));
		const c = aviso();
		fila().push(c);
		await rodar();
		igual([ms.length - antes, fila().length, contasDe(c.pedido.id)[0].aviso], [0, 0, 'sem_aviso'], 'desligado: continua guardando, sem mensagem');
		D.mudarConfig(g.id, (x: any) => void (x.ativo = true));
		await rodar();
		igual(ms.length - antes, 0, 'ligado de novo, as de antes não saem sozinhas');
		igual(Q.pedirAvisos(g.id, { compra: c.pedido.id, semAviso: true }), 1, 'mas a equipe pode mandar uma');
		await rodar();
		igual(doPedido(c.pedido.numero).length, 1, 'e ela sai');

		// Desligam com uma compra esperando
		const ligar = (sim: boolean) => D.mudarConfig(g.id, (x: any) => void (x.ativo = sim));
		compras.falharEnvio = foraDoAr;
		fila().push(aviso());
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
		const c = aviso([conta(), conta()], { cliente: { nome: 'Lorena Silva', discord_id: lorena.id } });
		fila().push(c);
		await rodar();
		compras.permissionsFor = daVista;
		const t = ms.slice(-2).map((m) => comoJson(m.p)).join('\n');
		ok(/Compra de Robux realizada com êxito!/.test(t) && !t.includes('Lorena Silva') && !t.includes(lorena.id) && !t.includes(c.pedido.numero) && !t.includes(c.pedido.id), 'canal aberto a todos: sem o cliente e sem o pedido', t);
		ok(t.includes(c.contas[0].usuario) && /Conta 1\/2/.test(t) && /1\.000 Robux/.test(t), 'com a conta, a skin e a quantidade');
	}

	// ---------- 11. A skin grande e o teste ----------
	{
		D.mudarConfig(g.id, (c: any) => void (c.skin = 'grande'));
		const x = conta();
		fila().push(aviso([x]));
		await rodar();
		const m = lida(ms.at(-1));
		igual([m.onde, m.imagem], ['grande', 'attachment://skin.jpg'], 'skin grande: embaixo do título');
		ok(m.arquivo!.equals(await skinDe(x.avatar_url, 'grande')), 'desenhada no tamanho dela');
		checarPainel('Skin grande', ms.at(-1).p);
		D.mudarConfig(g.id, (c: any) => void (c.skin = 'lado'));
		const antes = Q.contar(g.id).compras;
		roblox.contas.set('1', { nome: 'Roblox', exibicao: 'Roblox' });
		ok(await C.mandarTeste(g, DONO), 'o teste do painel carrega a skin');
		const teste = lida(ms.at(-1));
		ok(/só um teste/.test(teste.texto) && teste.texto.includes('@Roblox') && teste.botoes[0][1] === 'https://www.roblox.com/users/1/profile', 'e diz que é um teste');
		checarPainel('Teste', ms.at(-1).p);
		igual(Q.contar(g.id).compras, antes, 'sem guardar nada');
		// Um aviso de teste do site: sai marcado, e não conta nos totais
		const c = aviso(undefined, { teste: true });
		fila().push(c);
		await rodar();
		ok(/só um teste/.test(doPedido(c.pedido.numero)[0].texto) && Q.contar(g.id).compras === antes, 'uma compra de teste do site sai marcada e não entra nas contas');
	}

	// ---------- 12. Muitas de uma vez, e o site que ainda não tem a rota ----------
	{
		const antes = ms.length;
		for (let k = 0; k < 14; k++) fila().push(aviso());
		await rodar();
		await rodar();
		igual([ms.length - antes, fila().length], [14, 0], 'mais de dez avisos: lê em partes, na ordem');
		site.semFila = 'robux';
		await rodar(HORA);
		ok(/ainda não manda o aviso completo/.test(S.situacaoDoSite(g.id).texto) && S.estadoDoSite().semRota, 'o site sem a rota nova: diz isso em vez de erro');
		site.semFila = '';
		await rodar(11 * MINUTO);
		ok(!S.estadoDoSite().semRota, 'e percebe sozinho quando ela aparece');
		site.fora = true;
		await rodar(HORA);
		await esperar(5);
		ok(/não respondeu/.test(await registrado()), 'o site fora do ar aparece no registro');
		site.fora = false;
		await rodar(HORA);
		ok(/O site voltou a responder/.test(await registrado()), 'e a volta também');
	}
	// ---------- 13. A limpeza ----------
	{
		const antigos = Q.eventosRecebidos(g.id, 0).total;
		const [teste, real] = [aviso(undefined, { teste: true }), aviso()];
		fila().push(teste, real);
		await rodar();
		const compras = Q.contar(g.id).compras;
		const ficou = (c: any) => [!!K.verCompra(g.id, c.pedido.id), contasDe(c.pedido.id).length];
		andar(6 * DIA);
		Q.limpar();
		igual([ficou(teste), ficou(real)], [[true, 1], [true, 1]], 'em 6 dias, nada sai do banco');
		andar(2 * DIA);
		Q.limpar();
		igual([ficou(teste), ficou(real), Q.contar(g.id).compras], [[false, 0], [true, 1], compras], 'depois de 7 dias, só a compra de teste sai, com a conta dela');
		igual(Q.eventosRecebidos(g.id, 0).total, antigos + 2, 'os avisos do site ficam mais tempo');
		andar(180 * DIA);
		Q.limpar();
		igual([Q.eventosRecebidos(g.id, 0).total, ficou(real), Q.contar(g.id).compras], [0, [true, 1], compras], 'depois de 180 dias saem os avisos, e as compras de verdade continuam todas');
	}
	const todas = ms.map((m) => lida(m).marca).filter((m) => m !== 2_000_000_000);
	igual(new Set(todas).size, todas.length, 'no fim de tudo, nenhuma mensagem repetida no canal');
	C.pararRobux();
}, { errosEsperados: /banco|robux\.db/i });
