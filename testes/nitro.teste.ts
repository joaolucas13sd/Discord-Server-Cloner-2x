/* A fila de Nitro, da compra no site à entrega: um canal privado por pedido, a mensagem, os botões e o que o site fica sabendo. */
import { DONO, OUTRO, campoDoModal, checarModal, checarPainel, comoJson, conferir, efemera, idsDe, igual, membro, ok, permissoesNoCanal, textos } from './apoio/discord';
import { NITRO, calma, canaisDosPedidos, canalDe, cartoes, comprar, escreve, loja, mod, pode, ver, volta } from './apoio/nitro';
import { HORA, MINUTO, andar, cl, quantas, site } from './apoio/site';

const { historicoDe, contar } = mod('filas/pedidos');
const EMOJI = { emojiDoUsuario: true };

conferir('fila de Nitro', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await loja('810000000000000001', { ligar: false });
	const { cliente, outroCliente, entregador, outroEntregador, gerente, admin } = pessoas;
	const clicar = (id: string, quem: any, c: any, op: any = {}) => cl(g, 'botao', id, quem, { channelId: c.id, ...op });

	// ---------- Desligada, nada acontece ----------
	const p1 = comprar(cliente.id);
	await volta();
	igual([quantas('nitro/eventos/pegar'), canaisDosPedidos(g).length, site.avisosDe.nitro.length], [0, 0, 1], 'vem desligada: nada é buscado, e o pedido espera no site');

	// ---------- A compra vira um canal ----------
	mod('filas/dados').mudarConfig(NITRO, g.id, (c: any) => Object.assign(c, { ativo: true, desde: Date.now() }));
	await volta();
	const c1 = canalDe(g, p1);
	igual(site.avisosDe.nitro.length, 0, 'o site soube que o pedido chegou');
	ok(/^🕕・lorena・AM-[0-9a-f]{8}$/.test(c1.name) && p1.replace('_', '-').startsWith(c1.name.split('・')[2]), 'o nome do canal: relógio, usuário e o começo do ID', c1.name);
	igual([c1.parent.name, c1.parent.type], ['📂 FILA DE ESPERA', 4], 'fica na categoria da fila');
	ok(c1.topic === `Pedido #${p1} · 1x DISCORD NITRO - 1 MÊS`, 'o assunto do canal diz o pedido inteiro', c1.topic);

	// ---------- Quem vê ----------
	const COMUM = ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AttachFiles', 'EmbedLinks'] as const;
	const sim = COMUM.map(() => true), nao = COMUM.map(() => false);
	const estranho = membro(g, OUTRO, [cargos.membro]);
	igual(pode(c1, cliente, ...COMUM), sim, 'o cliente vê, lê e escreve');
	igual([pode(c1, cliente, 'ManageMessages', 'ManageChannels', 'MentionEveryone')], [[false, false, false]], 'o cliente não cuida do canal');
	for (const [nome, quem] of Object.entries({ entregador, outroEntregador, gerente, admin, bot: g.members.me })) igual(pode(c1, quem, ...COMUM), sim, `${nome} vê, lê e escreve`);
	for (const [nome, quem] of Object.entries({ outroCliente, estranho, todos: g.roles.everyone, membro: cargos.membro })) igual(pode(c1, quem, ...COMUM), nao, `${nome} não vê o canal`);
	igual([...c1.permissionOverwrites.cache.keys()].sort(), [g.id, g.members.me.id, cliente.id, cargos.gerente.id, cargos.entregador.id].sort(), 'ninguém mais tem permissão no canal');
	igual(pode(c1.parent, estranho, 'ViewChannel'), [false], 'a categoria também não aparece para os outros');

	// ---------- A mensagem, como na referência ----------
	igual([c1.mensagens.length, cartoes(c1).length], [1, 1], 'uma mensagem só');
	const m1 = c1.mensagens[0];
	const partes = m1.p.components.map((x: any) => x.toJSON());
	igual(partes.map((x: any) => x.type), [10, 17, 1], 'o texto solto em cima, o cartão e os botões embaixo dele');
	igual(partes[0].content, `<@${cliente.id}> Aguarde a entrega, ela será realizada neste mesmo canal.`, 'o texto do pedido');
	igual(partes[1].accent_color, undefined, 'sem linha do lado enquanto o pedido espera');
	igual(
		textos({ components: [partes[1]] }),
		[`### 📦 Pagamento confirmado`, '-# Pedido:', `-# **#${p1.replace('_', '\\_')}**`, '**Detalhes:**', '`1x DISCORD NITRO - 1 MÊS`', '', '**Total:** `R$ 8,99`', '**Status:** 🟡 `Pagamento confirmado, aguardando entrega`', '### 🚚 Entrega manual', '-# A equipe da Rei Dos Nitros finalizará a entrega neste mesmo canal.', '-# Aguarde o atendimento de um entregador.'].join('\n'),
		'o cartão mostra o pedido, os detalhes, o total e a situação',
	);
	igual(partes[2].components.map((b: any) => [b.custom_id, b.label, b.style]), [[`ntr:entregue:${p1}`, 'Já foi Entregue', 3], [`ntr:notificar:${p1}`, 'Notificar comprador', 1], [`ntr:status:${p1}`, 'Atualizar status', 2]], 'o botão verde, o azul e o cinza');
	igual(m1.p.allowedMentions, { parse: [], users: [cliente.id] }, 'só o cliente é marcado');
	checarPainel('Canal do pedido', { ...m1.p, allowedMentions: { parse: [] } }, EMOJI);

	// ---------- O site e os registros ----------
	const url = `https://discord.com/channels/${g.id}/${c1.id}`;
	igual(site.mudancasDe.nitro.map(({ id, em, ...x }) => x), [{ pedido_id: p1, situacao: 'aguardando', anterior: 'aguardando', atendente: null, motivo: null, canal: { id: c1.id, url } }], 'o site sabe qual é o canal');
	let r = await registros();
	ok(r.length === 1 && [`#${p1}`, `<@${cliente.id}> (Lorena)`, '1x DISCORD NITRO - 1 MÊS', 'R$ 8,99', `<#${c1.id}>`].every((x) => r[0].includes(x)), 'o registro do pedido novo: ID, cliente, produto, valor e canal', r);

	// ---------- Nada se repete ----------
	const avisoIgual = structuredClone(site.pedidas.find((p) => p.rota === 'nitro/eventos/confirmar')!.dados);
	igual([avisoIgual.ids.length, avisoIgual.recusados], [1, []], 'o aviso foi confirmado');
	comprar(cliente.id, { pedido: { id: p1 } });
	comprar(cliente.id, { pedido: { id: p1 } });
	await volta();
	await volta();
	igual([canaisDosPedidos(g).length, c1.mensagens.length, contar(NITRO, g.id).aguardando, site.mudancasDe.nitro.length], [1, 1, 1, 1], 'o mesmo pedido de novo não abre outro canal, nem manda outra mensagem');
	// O site não ouviu a confirmação: ele manda o mesmo aviso outra vez
	site.perde.add('nitro/eventos/confirmar');
	const p2 = comprar(outroCliente.id, { cliente: { nome: 'Carlos Alberto' }, pedido: { total_centavos: 123456 }, itens: [{ id: 'a', produto_id: 'p', produto: 'DISCORD NITRO', opcao: '1 ANO', quantidade: 2, tipo: 'discord_nitro' }, { id: 'b', produto_id: 'p', produto: 'NITRO BASIC', opcao: null, quantidade: 1, tipo: 'discord_nitro' }, { id: 'c', produto_id: 'q', produto: 'Robux', opcao: '1000', quantidade: 1, tipo: 'robux' }] });
	const guardado = structuredClone(site.avisosDe.nitro);
	await volta();
	site.perde.clear();
	site.avisosDe.nitro = guardado;
	andar(MINUTO + 1000);
	await volta();
	igual([canaisDosPedidos(g, p2).length, cartoes(canalDe(g, p2)).length, site.avisosDe.nitro.length], [1, 1, 0], 'a confirmação perdida não repete nada');

	// ---------- Cada cliente só vê o seu ----------
	const c2 = canalDe(g, p2);
	ok(c1.id !== c2.id && c2.name.startsWith('🕕・caio・'), 'cada compra tem o seu canal, com o nome de usuário do Discord, e não o do site', c2.name);
	igual([pode(c1, outroCliente, 'ViewChannel'), pode(c2, cliente, 'ViewChannel'), pode(c2, outroCliente, 'ViewChannel')], [[false], [false], [true]], 'um cliente não vê o canal do outro');
	const t2 = textos(cartoes(c2)[0].p);
	ok(t2.includes('`2x DISCORD NITRO - 1 ANO`\n`1x NITRO BASIC`\n') && t2.includes('`R$ 1.234,56`') && !t2.includes('Robux'), 'todos os itens de Nitro, e só eles', t2);
	const p3 = comprar(cliente.id);
	await volta();
	ok(canalDe(g, p3).id !== c1.id && canalDe(g, p3).parentId === c1.parentId, 'outra compra do mesmo cliente abre outro canal, na mesma categoria');

	// ---------- Quem não é da equipe não usa os botões ----------
	const antes = JSON.stringify(ver(g, p1));
	for (const [nome, quem] of Object.entries({ cliente, outroCliente, estranho }))
		for (const id of [`ntr:entregue:${p1}`, `ntr:entregue-sim:${p1}`, `ntr:notificar:${p1}`, `ntr:status:${p1}`, `ntr:ver:${p1}`, `ntr:hist:${p1}:0`, `ntr:canal:${p1}`, `ntr:apagar:${p1}`, 'ntr:fila:fila:0']) {
			const x = await clicar(id, quem, c1);
			ok(!x.modal && efemera(x.respostas[0]) && x.respostas.length === 1 && /[Ss]ó os entregadores autorizados/.test(x.texto) && !/Pedido AM|FILA DE ENTREGAS/.test(x.texto), `${nome} não usa ${id.split(':')[1]}`, x.texto);
		}
	for (const [id, op] of [[`ntr:mudar:${p1}`, { values: ['entregue'] }], ['ntr:abrir', { values: [p1] }], ['ntr:filtro', { values: ['entregues'] }]] as const) ok(/[Ss]ó os entregadores/.test((await cl(g, 'lista', id, cliente, { channelId: c1.id, ...op, values: [...op.values] })).texto), `o cliente não usa o menu ${id}`);
	for (const [id, campos] of [[`ntr:notificar:${p1}`, { mensagem: 'oi' }], [`ntr:motivo:cancelado:${p1}`, { motivo: 'quero' }]] as const) ok(/[Ss]ó os entregadores/.test((await cl(g, 'modal', id, cliente, { channelId: c1.id, campos })).texto), `o cliente não manda o formulário ${id}`);
	igual(JSON.stringify(ver(g, p1)), antes, 'nada mudou no pedido');
	igual(c1.mensagens.length, 1, 'nem no canal');
	ok((await registros()).some((x) => x.includes(`<@${cliente.id}>`) && /fila de entregas do Nitro/.test(x)), 'a tentativa fica registrada');

	// ---------- Entregador começa pelo canal ----------
	await escreve(c1, cliente, 'oi, já paguei');
	igual(ver(g, p1).situacao, 'aguardando', 'o cliente escrever não muda nada');
	await escreve(c1, entregador, 'oi! já vou entregar');
	igual([ver(g, p1).situacao, ver(g, p1).entregador], ['em_atendimento', entregador.id], 'o entregador escreveu: ele assumiu o pedido');
	ok(textos(m1.p).includes('**Status:** 🔵 `Em atendimento`') && m1.p.components.at(-1).toJSON().components.length === 3, 'a mesma mensagem mostra a situação nova', textos(m1.p));
	igual(site.mudancasDe.nitro.filter((x) => x.pedido_id === p1).at(-1), { ...site.mudancasDe.nitro.filter((x) => x.pedido_id === p1).at(-1), situacao: 'em_atendimento', anterior: 'aguardando', atendente: { id: entregador.id, nome: 'edu' }, motivo: null }, 'o site sabe quem começou');
	const quantasMudancas = site.mudancasDe.nitro.length;
	await escreve(c1, outroEntregador, 'posso ajudar?');
	igual([ver(g, p1).entregador, site.mudancasDe.nitro.length], [entregador.id, quantasMudancas], 'outro entregador escrever não tira o pedido de quem começou');
	await escreve(c2, estranho, 'posso ajudar?');
	igual(ver(g, p2).situacao, 'aguardando', 'alguém que não entrega escrever também não muda nada');
	const dele = comprar(outroEntregador.id);
	await volta();
	await escreve(canalDe(g, dele), outroEntregador, 'comprei um para mim');
	igual(ver(g, dele).situacao, 'aguardando', 'um entregador que comprou escreve como cliente: não assume o próprio pedido');
	await escreve(canalDe(g, dele), entregador, 'já te entrego');
	igual(ver(g, dele).entregador, entregador.id, 'quem assume é outro');
	mod('filas/dados').mudarConfig(NITRO, g.id, (c: any) => void (c.assumirAoEscrever = false));
	await escreve(c2, entregador, 'oi');
	igual(ver(g, p2).situacao, 'aguardando', 'com o ajuste desligado, escrever não muda nada');
	mod('filas/dados').mudarConfig(NITRO, g.id, (c: any) => void (c.assumirAoEscrever = true));

	// ---------- Atualizar status ----------
	let x = await clicar(`ntr:status:${p1}`, entregador, c1);
	ok(efemera(x.respostas[0]) && x.respostas.length === 1, 'a tela do pedido só aparece para quem clicou');
	checarPainel('Pedido', x.ultimo, EMOJI);
	ok([`<@${cliente.id}> (Lorena)`, 'vê o canal', '1x DISCORD NITRO - 1 MÊS', 'R$ 8,99', `<#${c1.id}>`, `<@${entregador.id}>`, 'Espera há'].every((t) => x.texto.includes(t)), 'a tela mostra tudo do pedido', x.texto);
	const mudar = (id: string, para: string, quem = entregador) => cl(g, 'lista', `ntr:mudar:${id}`, quem, { channelId: c1.id, efemera: true, values: [para] });
	x = await mudar(p1, 'em_entrega');
	ok(x.atualizacoes.length === 1 && /Agora está como \*\*Em processo de entrega/.test(x.texto), 'a mesma tela mostra a mudança', x.texto);
	await calma();
	ok(textos(m1.p).includes('🟣 `Entrega em andamento`'), 'o cliente vê que a entrega começou');
	x = await mudar(p1, 'entregue');
	ok(/Confirmar a entrega/.test(x.texto) && ver(g, p1).situacao === 'em_entrega', '"Entregue" pelo menu também pede a confirmação', x.texto);

	// ---------- Problema: pede o motivo ----------
	x = await mudar(p1, 'problema');
	checarModal('Motivo do problema', x.modal);
	igual(ver(g, p1).situacao, 'em_entrega', 'abrir o formulário não muda nada');
	x = await cl(g, 'modal', `ntr:motivo:problema:${p1}`, entregador, { channelId: c1.id, efemera: true, campos: { motivo: '   ' } });
	ok(/escreva o motivo/.test(x.texto) && ver(g, p1).situacao === 'em_entrega', 'sem motivo não vale');
	x = await cl(g, 'modal', `ntr:motivo:problema:${p1}`, entregador, { channelId: c1.id, efemera: true, campos: { motivo: 'O link **veio** vencido @everyone' } });
	await calma();
	igual([ver(g, p1).situacao, ver(g, p1).motivo], ['problema', 'O link **veio** vencido @everyone'], 'o problema fica guardado');
	const cartao = textos(m1.p);
	ok(cartao.includes('🔴 `Problema na entrega, a equipe está resolvendo`') && !cartao.includes('vencido') && m1.p.components[1].toJSON().accent_color === 0xfee75c, 'o cliente sabe que há um problema, mas não lê o motivo interno', cartao);
	igual(site.mudancasDe.nitro.at(-1)!.motivo, 'O link **veio** vencido @everyone', 'o site recebe o motivo');
	r = await registros();
	ok(r.at(-1)!.includes('Problema na entrega') && r.at(-1)!.includes('\\\\*\\\\*veio'), 'o registro mostra o motivo sem formatação', r.at(-1));

	// ---------- Notificar o comprador ----------
	x = await clicar(`ntr:notificar:${p1}`, entregador, c1);
	checarModal('Notificar comprador', x.modal);
	igual(campoDoModal(x.modal, 'mensagem') ?? '', '', 'a mensagem começa vazia');
	const notificar = (mensagem: string, quem = entregador, id = p1) => cl(g, 'modal', `ntr:notificar:${id}`, quem, { channelId: c1.id, campos: { mensagem } });
	const tinha = c1.mensagens.length;
	x = await notificar('  \n ');
	ok(c1.mensagens.length === tinha && /vazia/.test(x.texto), 'uma mensagem vazia não vai');
	x = await notificar('Seu Nitro chegou! @everyone <@&1> senha: abc123 https://discord.gift/Abc123');
	igual([c1.mensagens.length, efemera({ flags: x.adiado?.flags })], [tinha + 1, true], 'a mensagem vai no canal, e a confirmação só para quem mandou');
	const nota = c1.mensagens.at(-1);
	ok(textos(nota.p).startsWith(`<@${cliente.id}>\n`) && textos(nota.p).includes('Seu Nitro chegou!'), 'marca o cliente', textos(nota.p));
	igual(nota.p.allowedMentions, { parse: [], users: [cliente.id] }, 'e só ele, mesmo com @everyone no texto');
	const h = historicoDe(ver(g, p1), 0).itens[0];
	igual([h.tipo, h.por, h.texto.includes('Seu Nitro chegou!'), /Abc123|abc123/.test(h.texto)], ['notificacao', entregador.id, true, false], 'o histórico guarda quem mandou e quando, sem a senha nem o link do presente');
	r = await registros();
	ok(r.at(-1)!.includes(`<@${entregador.id}>`) && r.at(-1)!.includes('Seu Nitro chegou!') && !/abc123/i.test(r.at(-1)!), 'o registro também', r.at(-1));

	// ---------- Já foi entregue ----------
	x = await clicar(`ntr:entregue:${p1}`, outroEntregador, c1);
	checarPainel('Confirmar a entrega', x.ultimo, EMOJI);
	ok(efemera(x.respostas[0]) && /Confirmar a entrega/.test(x.texto) && ver(g, p1).situacao === 'problema', 'pede a confirmação antes');
	igual(idsDe(x.ultimo), [`ntr:entregue-sim:${p1}`, `ntr:ver:${p1}`], 'sim ou ainda não');
	x = await clicar(`ntr:ver:${p1}`, outroEntregador, c1, { efemera: true });
	ok(x.atualizacoes.length === 1 && ver(g, p1).situacao === 'problema', '"Ainda não" volta para o pedido');
	andar(2 * HORA);
	const agora = Date.now();
	x = await clicar(`ntr:entregue-sim:${p1}`, outroEntregador, c1, { efemera: true });
	ok(/Entrega registrada no seu nome/.test(x.texto), 'a confirmação', x.texto);
	await calma();
	const feito = ver(g, p1);
	igual([feito.situacao, feito.entregador, feito.motivo, Math.abs(feito.encerrado - agora) < 5000], ['entregue', outroEntregador.id, null, true], 'fica quem entregou, com a data e a hora');
	igual([cartoes(c1).length, cartoes(c1)[0].id], [1, m1.id], 'a mensagem original é a mesma, atualizada');
	const fim = textos(m1.p);
	ok(fim.includes('**Status:** 🟢 `Entregue`') && fim.includes(`### ✅ Entrega concluída\n-# Entregue por <@${outroEntregador.id}> em <t:${Math.floor(feito.encerrado / 1000)}:f>.`) && !/Aguarde|garantia|Responda/.test(fim), 'ela diz quem entregou e quando, e mais nada', fim);
	igual(idsDe(m1.p), [`ntr:notificar:${p1}`, `ntr:status:${p1}`], 'o botão da entrega sai');
	const ultima = c1.mensagens.at(-1);
	igual([textos(ultima.p), ultima.p.allowedMentions.users], [`<@${cliente.id}> Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!`, [cliente.id]], 'o cliente é avisado no canal');
	const aviso = site.mudancasDe.nitro.at(-1)!;
	igual([aviso.pedido_id, aviso.situacao, aviso.anterior, aviso.atendente, Math.abs(Date.parse(aviso.em) - agora) < 5000], [p1, 'entregue', 'problema', { id: outroEntregador.id, nome: 'eva' }, true], 'o site sabe que foi entregue, por quem e quando');
	r = await registros();
	const daEntrega = r.find((t) => t.includes('Entrega confirmada'))!;
	ok(['`#', p1, `<@${cliente.id}>`, '1x DISCORD NITRO - 1 MÊS', 'R$ 8,99', `<#${c1.id}>`, `<@${outroEntregador.id}>`, 'Problema na entrega → **Entregue**', '2 horas'].every((t) => daEntrega?.includes(t)), 'o registro da entrega tem tudo', daEntrega);

	// ---------- Sai da fila e vai para os finalizados ----------
	igual([c1.parent.name, c1.name.startsWith('✅・lorena・AM-')], ['📁 PEDIDOS FINALIZADOS', true], 'o canal vai para os finalizados');
	igual([pode(c1, cliente, 'ViewChannel', 'ReadMessageHistory', 'SendMessages', 'AddReactions'), pode(c1, outroCliente, 'ViewChannel'), pode(c1, entregador, 'SendMessages')], [[true, true, false, false], [false], [true]], 'o cliente ainda lê, mas não escreve; a equipe continua');
	igual([contar(NITRO, g.id).entregue, contar(NITRO, g.id).aguardando, contar(NITRO, g.id).problema], [1, 2, 0], 'os números mudam');
	x = await clicar(`ntr:entregue-sim:${p1}`, entregador, c1, { efemera: true });
	ok(ver(g, p1).entregador === outroEntregador.id && x.texto.includes(`já está como **Entregue**, com <@${outroEntregador.id}>`), 'confirmar de novo não muda quem entregou, e diz quem foi', x.texto);
	x = await mudar(p1, 'em_entrega', gerente);
	ok(/m pedido \*\*Entregue\*\* não muda para \*\*Em processo de entrega\*\*/.test(x.texto) && ver(g, p1).situacao === 'entregue', 'uma mudança que a tela não oferece é recusada até para quem cuida da fila', x.texto);
	const contadas = site.mudancasDe.nitro.length;
	await volta();
	await volta();
	igual([site.mudancasDe.nitro.length, c1.mensagens.at(-1).id], [contadas, ultima.id], 'as voltas seguintes não repetem nada');

	// ---------- Dois entregadores ao mesmo tempo ----------
	await Promise.all([clicar(`ntr:entregue-sim:${p2}`, entregador, c2, { efemera: true }), clicar(`ntr:entregue-sim:${p2}`, outroEntregador, c2, { efemera: true })]);
	await calma();
	igual([site.mudancasDe.nitro.filter((m) => m.pedido_id === p2 && m.situacao === 'entregue').length, c2.mensagens.filter((m: any) => m.p && /foi entregue\. Obrigado/.test(comoJson(m.p))).length], [1, 1], 'dois cliques juntos registram uma entrega só');

	// ---------- Cancelar ----------
	const c3 = canalDe(g, p3);
	x = await cl(g, 'lista', `ntr:mudar:${p3}`, entregador, { channelId: c3.id, efemera: true, values: ['cancelado'] });
	checarModal('Motivo do cancelamento', x.modal);
	x = await cl(g, 'modal', `ntr:motivo:cancelado:${p3}`, entregador, { channelId: c3.id, efemera: true, campos: { motivo: 'cliente desistiu' } });
	await calma();
	ok(/reembolso na loja/.test(x.texto) && textos(cartoes(c3)[0].p).includes('⚫ `Cancelado`') && c3.name.startsWith('❌・') && c3.parent.name === '📁 PEDIDOS FINALIZADOS', 'cancelado: o cartão, o nome e a categoria mudam', [x.texto, c3.name]);
	igual([site.mudancasDe.nitro.at(-1)!.situacao, site.mudancasDe.nitro.at(-1)!.motivo], ['cancelado', 'cliente desistiu'], 'o site sabe do cancelamento');
	ok(!c3.mensagens.some((m: any) => /Obrigado por comprar/.test(comoJson(m.p ?? m))), 'sem a mensagem de entregue');

	// ---------- Reabrir: só quem cuida da fila ----------
	x = await cl(g, 'botao', `ntr:ver:${p3}`, entregador, { efemera: true });
	ok(!x.texto.includes(`ntr:mudar:${p3}`), 'o entregador não vê como reabrir');
	x = await cl(g, 'lista', `ntr:mudar:${p3}`, entregador, { efemera: true, values: ['aguardando'] });
	ok(/[Ss]ó quem cuida da fila reabre/.test(x.texto) && ver(g, p3).situacao === 'cancelado', 'nem consegue pelo menu antigo', x.texto);
	x = await cl(g, 'lista', `ntr:mudar:${p3}`, gerente, { efemera: true, values: ['aguardando'] });
	await calma();
	igual([ver(g, p3).situacao, ver(g, p3).entregador, c3.parent.name, c3.name.startsWith('🕕・lorena・')], ['aguardando', null, '📂 FILA DE ESPERA', true], 'quem cuida da fila reabre: o canal volta para a espera');
	igual(pode(c3, cliente, 'ViewChannel', 'SendMessages', 'AddReactions'), [true, true, true], 'o cliente volta a escrever');
	igual(site.mudancasDe.nitro.at(-1)!.situacao, 'aguardando', 'o site também sabe');

	// ---------- Números e tempo ----------
	igual(contar(NITRO, g.id).media! > 0, true, 'a média do tempo de entrega');
	igual(site.assinaturaRuim, 0, 'todas as chamadas saíram assinadas');
	ok(permissoesNoCanal(c3, g.members.cache.get(DONO)).has(1024n), 'o dono do servidor vê tudo');
});
