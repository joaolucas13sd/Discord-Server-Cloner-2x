/* A fila das Decorações de Perfil, da compra no site à entrega, com os textos e os nomes dela. O motor é o da fila de Nitro: o resto dele está nos testes nitro*. */
import { ChannelType } from 'discord.js';
import { OUTRO, campoDoModal, canal, checarModal, checarPainel, comoJson, conferir, efemera, igual, membro, novoId, ok, textos } from './apoio/discord';
import { DECORACOES, FAIXA, apagar, calma, canaisDosPedidos, canalDe, cartoes, comprar, escreve, loja, mod, mudarNoSite, pode, reiniciar, ver, volta } from './apoio/decoracoes';
import { DIA, HORA, MINUTO, andar, cl, quantas, site } from './apoio/site';

const { historicoDe, contar } = mod('filas/pedidos');
const { mudarConfig } = mod('filas/dados');
const EMOJI = { emojiDoUsuario: true };
const FILA = '🎨 DECORAÇÕES DE PERFIL', FINALIZADAS = '📁 DECORAÇÕES FINALIZADAS';
const COMUM = ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'AttachFiles', 'EmbedLinks'] as const;
const sim = COMUM.map(() => true), nao = COMUM.map(() => false);
const SENHA = '-# Nunca pedimos a sua senha. A garantia é de 7 dias, contados da entrega.';
/** O bloco do cartão com o que o cliente precisa responder. */
const perguntas = (p: any) => textos(p).split('### ').find((b) => b.startsWith('💬'))?.trim().split('\n').slice(1) ?? null;

conferir('fila das Decorações de Perfil', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await loja('820000000000000001', { ligar: false });
	const { cliente, outroCliente, entregador, outroEntregador, gerente, admin } = pessoas;
	const estranho = membro(g, OUTRO, [cargos.membro]);
	const categorias = (nome: string) => [...g.channels.cache.values()].filter((c: any) => c.type === ChannelType.GuildCategory && c.name === nome);
	const clicar = (id: string, quem: any, c: any, op: any = {}) => cl(g, 'botao', id, quem, { channelId: c.id, ...op });
	const mudar = (id: string, para: string, quem = entregador) => cl(g, 'lista', `dcr:mudar:${id}`, quem, { channelId: canalDe(g, id).id, efemera: true, values: [para] });

	// ---------- Desligada, nada acontece ----------
	const p1 = comprar(cliente.id, { pedido: { total_centavos: 1990 } });
	await volta();
	igual([quantas('nitro/eventos/pegar'), canaisDosPedidos(g).length, site.avisosDe.decoracoes.length], [0, 0, 1], 'vem desligada: nada é buscado, e o pedido espera no site');

	// ---------- A compra vira um canal, na categoria dela ----------
	mudarConfig(DECORACOES, g.id, (c: any) => Object.assign(c, { ativo: true, desde: Date.now() }));
	await volta();
	const c1 = canalDe(g, p1);
	igual(site.avisosDe.decoracoes.length, 0, 'o site soube que o pedido chegou');
	ok(/^🎨・lorena・ord-[0-9a-f]{8}$/.test(c1.name) && p1.replace('_', '-').startsWith(c1.name.split('・')[2]), 'o nome do canal: 🎨・usuário・pedido', c1.name);
	igual([c1.parent.name, c1.parent.type, categorias(FILA).length], [FILA, ChannelType.GuildCategory, 1], 'fica na categoria das decorações, que eu criei');
	igual(categorias('📂 FILA DE ESPERA').length, 0, 'e nada foi criado para a fila de Nitro');
	igual(c1.topic, `Decoração de perfil #${p1} · 1x DECORAÇÃO DE PERFIL - ${FAIXA}`, 'o assunto do canal diz o pedido inteiro');

	// ---------- Quem vê ----------
	igual([pode(c1, cliente, ...COMUM), pode(c1, cliente, 'ManageMessages', 'ManageChannels', 'MentionEveryone')], [sim, [false, false, false]], 'o cliente vê e escreve, e não cuida do canal');
	for (const [nome, quem] of Object.entries({ entregador, outroEntregador, gerente, admin, bot: g.members.me })) igual(pode(c1, quem, ...COMUM), sim, `${nome} vê, lê e escreve`);
	for (const [nome, quem] of Object.entries({ outroCliente, estranho, todos: g.roles.everyone, membro: cargos.membro })) igual(pode(c1, quem, ...COMUM), nao, `${nome} não vê o canal`);
	igual([...c1.permissionOverwrites.cache.keys()].sort(), [g.id, g.members.me.id, cliente.id, cargos.gerente.id, cargos.entregador.id].sort(), 'ninguém mais tem permissão no canal');

	// ---------- A mensagem do pedido, como o modelo ----------
	igual([c1.mensagens.length, cartoes(c1).length], [1, 1], 'uma mensagem só');
	const m1 = c1.mensagens[0];
	const partes = m1.p.components.map((x: any) => x.toJSON());
	igual(partes.map((x: any) => x.type), [10, 17, 1], 'o texto solto em cima, o cartão e os botões embaixo dele');
	igual(partes[0].content, `<@${cliente.id}> Aguarde a entrega, ela será realizada neste mesmo canal.`, 'o texto do pedido, com o cliente marcado');
	igual(
		textos({ components: [partes[1]] }).split('\n').filter(Boolean),
		[
			'### 🎨 PAGAMENTO CONFIRMADO',
			'-# Pedido:',
			`-# **#${p1.replace('_', '\\_')}**`,
			'**Detalhes:**',
			`\`1x DECORAÇÃO DE PERFIL - ${FAIXA}\``,
			'**Total:** `R$ 19,90`',
			'**Status:** 🟡 `Pagamento confirmado, aguardando entrega`',
			'### 💬 Responda aqui no canal',
			`1. Mande a **print da decoração** que você escolheu na loja do Discord. A faixa que você comprou é \`${FAIXA}\`.`,
			'2. É para você ou é **presente** para outra pessoa?',
			SENHA,
			'### 🎨 Entrega manual',
			'-# A equipe da Rei Dos Nitros finalizará a decoração neste mesmo canal.',
			'-# Aguarde o atendimento de um entregador.',
		],
		'o cartão tem o título, o pedido, os detalhes, o total, a situação, o que o cliente precisa responder e a entrega manual',
	);
	igual(partes[1].accent_color, undefined, 'sem linha do lado, como as outras mensagens');
	igual(
		partes[2].components.map((b: any) => [b.custom_id, b.label, b.style]),
		[[`dcr:entregue:${p1}`, 'Já foi Entregue', 3], [`dcr:notificar:${p1}`, 'Notificar comprador', 1], [`dcr:status:${p1}`, 'Atualizar status', 2]],
		'o botão verde e o azul, como na fila de Nitro, e o de status',
	);
	igual(m1.p.allowedMentions, { parse: [], users: [cliente.id] }, 'só o cliente é marcado');
	checarPainel('Canal do pedido', { ...m1.p, allowedMentions: { parse: [] } }, EMOJI);

	// ---------- O site e os registros ----------
	igual(
		site.mudancasDe.decoracoes.map(({ id, em, ...x }) => [/^ntb_/.test(id), x]),
		[[true, { fila: 'profile_decoration', pedido_id: p1, situacao: 'aguardando', anterior: 'aguardando', atendente: null, motivo: null, canal: { id: c1.id, url: `https://discord.com/channels/${g.id}/${c1.id}` } }]],
		'o site sabe qual é o canal',
	);
	let r = await registros();
	ok(r.length === 1 && ['**Tipo de produto:** DECORAÇÃO DE PERFIL', `#${p1}`, `<@${cliente.id}> (Lorena)`, `1x DECORAÇÃO DE PERFIL - ${FAIXA}`, 'R$ 19,90', `<#${c1.id}>`].every((t) => r[0].includes(t)), 'o registro do pedido novo: tipo de produto, ID, cliente, produto, valor e canal', r);

	// ---------- O nome do produto ----------
	{
		const nomes: [string, string | null, string][] = [
			['Decoração de Perfil - Aurora', null, 'DECORAÇÃO DE PERFIL - Aurora'],
			['DECORAÇÕES DE PERFIL | Espada', '30 dias', 'DECORAÇÃO DE PERFIL - Espada - 30 dias'],
			['decoracao de perfil', 'Chama azul', 'DECORAÇÃO DE PERFIL - Chama azul'],
			['Decoração de Perfil', null, 'DECORAÇÃO DE PERFIL'],
			['Decoração de Perfilados', null, 'DECORAÇÃO DE PERFIL - Decoração de Perfilados'],
			['Moldura Decoração de Perfil', null, 'DECORAÇÃO DE PERFIL - Moldura Decoração de Perfil'],
		];
		for (const [produto, opcao, esperado] of nomes) {
			const id = comprar(outroCliente.id, { itens: [{ id: 'i', produto_id: 'p', produto, opcao, quantidade: 1, tipo: 'profile_decoration' }] });
			await volta();
			const t = textos(cartoes(canalDe(g, id))[0].p);
			ok(t.includes(`\`1x ${esperado}\``), `"${produto}"${opcao ? ` + "${opcao}"` : ''} aparece como "${esperado}"`, t);
		}
	}

	// ---------- O que o cliente responde no canal ----------
	{
		const item = (mais: any = {}) => ({ id: 'i', produto_id: 'p', produto: 'Decorações de Perfil', opcao: FAIXA, quantidade: 1, decoracao: null, descricao: null, tipo: 'profile_decoration', ...mais });
		const PRESENTE = 'É para você ou é **presente** para outra pessoa?';
		const casos: [string, any[], string[]][] = [
			['a decoração escrita na compra', [item({ decoracao: 'Aurora' })], [PRESENTE, SENHA]],
			['três, de duas faixas', [item({ quantidade: 2 }), item({ opcao: 'Decorações de R$28,99' })], [`1. Mande a print das **3 decorações** que você escolheu na loja do Discord. As faixas que você comprou são \`${FAIXA}\`, \`Decorações de R$28,99\`.`, `2. ${PRESENTE}`, SENHA]],
			['uma com o nome e outra sem', [item({ decoracao: 'Aurora' }), item({ opcao: 'Decorações de R$28,99' })], ['1. Mande a **print da decoração** que você escolheu na loja do Discord. A faixa que você comprou é `Decorações de R$28,99`.', `2. ${PRESENTE}`, SENHA]],
			['duas iguais, em linhas separadas', [item(), item()], [`1. Mande a print das **2 decorações** que você escolheu na loja do Discord. A faixa que você comprou é \`${FAIXA}\`.`, `2. ${PRESENTE}`, SENHA]],
			['cinco faixas', ['A', 'B', 'C', 'D', 'E'].map((opcao) => item({ opcao })), ['1. Mande a print das **5 decorações** que você escolheu na loja do Discord. As faixas que você comprou são `A`, `B`, `C` e mais 2.', `2. ${PRESENTE}`, SENHA]],
			['sem a faixa', [item({ opcao: null })], ['1. Mande a **print da decoração** que você escolheu na loja do Discord.', `2. ${PRESENTE}`, SENHA]],
			['a decoração vazia', [item({ decoracao: '  ', opcao: null })], ['1. Mande a **print da decoração** que você escolheu na loja do Discord.', `2. ${PRESENTE}`, SENHA]],
			['a decoração que não é um texto', [item({ decoracao: { nome: 'x' }, opcao: null })], ['1. Mande a **print da decoração** que você escolheu na loja do Discord.', `2. ${PRESENTE}`, SENHA]],
		];
		for (const [nome, itens, esperado] of casos) {
			const id = comprar(outroCliente.id, { itens });
			await volta();
			igual(perguntas(cartoes(canalDe(g, id))[0].p), esperado, `o que o canal pergunta: ${nome}`);
		}

		// O site conta depois qual é: a mesma mensagem muda
		const id = comprar(outroCliente.id);
		await volta();
		const c = canalDe(g, id);
		mudarNoSite(id, outroCliente.id, 2, { itens: [item({ decoracao: 'Aurora' })] });
		await volta();
		igual([c.mensagens.length, textos(c.mensagens[0].p).includes(`\`1x DECORAÇÃO DE PERFIL - ${FAIXA} - Aurora\``), perguntas(c.mensagens[0].p)], [1, true, [PRESENTE, SENHA]], 'quando a decoração chega depois, ela aparece no cartão e a print não é mais pedida');
		mudarNoSite(id, outroCliente.id, 3, { pedido: { pagamento: 'reembolsado' } });
		await volta();
		igual([ver(g, id).situacao, perguntas(c.mensagens[0].p), textos(c.mensagens[0].p).includes('garantia')], ['cancelado', null, false], 'um pedido cancelado não pergunta nada');

		// O nome da decoração é o cliente que escreve
		const golpe = '`x`\n# @everyone [clique aqui](https://golpe.exemplo) <@&123456789012345678> **oi** ' + 'z'.repeat(200);
		const ruim = comprar(outroCliente.id, { itens: [item({ decoracao: golpe })] });
		await volta();
		const cr = canalDe(g, ruim), mr = cartoes(cr)[0].p;
		const doCartao = textos(mr).split('\n').find((l) => l.includes('golpe.exemplo'))!;
		ok(/^`[^`]+`$/.test(doCartao) && mr.allowedMentions.parse.length === 0 && !mr.allowedMentions.roles, 'o que o cliente escreveu fica entre crases, numa linha, sem marcar ninguém', doCartao);
		// Com a barra antes do colchete, o Discord mostra o texto, e não um link
		const semLink = (t: string) => /\\\[clique aqui\]\(/.test(t) && !/(?<!\\)\[clique aqui\]\(/.test(t);
		ok(!cr.topic.includes('\n') && semLink(cr.topic), 'no assunto do canal, não vira link', cr.topic);
		igual([ver(g, ruim).itens[0].decoracao.length, ver(g, ruim).itens[0].decoracao.startsWith('`x` # @everyone')], [120, true], 'e guardo até 120 letras, numa linha');
		const doRegistro = (await registros()).find((x) => x.includes('golpe.exemplo'))!;
		ok(semLink(doRegistro) && !doRegistro.includes(' **oi**'), 'nem nos registros', doRegistro);

		igual(DECORACOES.perguntas!.escolha(1, 1), DECORACOES.perguntas!.textos.escolha, 'o formulário mostra a pergunta de quem compra uma só');

		// As perguntas que a equipe trocou no painel
		const trocar = (novas: any) => mudarConfig(DECORACOES, g.id, (x: any) => void (x.perguntas = novas));
		/** O bloco inteiro, com o título, se houver. */
		const bloco = (p: any) => p.components[1].toJSON().components.map((x: any) => x.content).find((t?: string) => t?.includes('Nunca pedimos'))?.split('\n') ?? null;
		const TITULO = '### 💬 Responda aqui no canal', aurora = item({ decoracao: 'Aurora' }), ESCOLHA = 'Qual você quer? São {quantidade}, da faixa {faixa}.';
		const trocadas: [string, any, any[], (id: string) => string[]][] = [
			['a da decoração, com a faixa e a quantidade', { escolha: ESCOLHA }, [item()], () => [TITULO, `1. Qual você quer? São 1, da faixa \`${FAIXA}\`.`, `2. ${PRESENTE}`, SENHA]],
			['três, de duas faixas', { escolha: ESCOLHA }, [item({ quantidade: 2 }), item({ opcao: 'Decorações de R$28,99' }), item({ ...aurora, opcao: 'OUTRA' })], () => [TITULO, `1. Qual você quer? São 3, da faixa \`${FAIXA}\`, \`Decorações de R$28,99\`.`, `2. ${PRESENTE}`, SENHA]],
			['sem a faixa, o nome do produto', { escolha: ESCOLHA }, [item({ opcao: null }), item({ opcao: null })], () => [TITULO, '1. Qual você quer? São 2, da faixa `Decorações de Perfil`.', `2. ${PRESENTE}`, SENHA]],
			['a decoração escrita na compra', { escolha: ESCOLHA }, [aurora], () => [TITULO, PRESENTE, SENHA]],
			['três outras perguntas', { titulo: 'Oi, {cliente}!', outras: 'É presente?\nPara {quantidade}x {faixa}, qual conta?\nPode ser hoje?' }, [aurora], () => [`### Oi, <@${outroCliente.id}>!`, '1. É presente?', `2. Para 1x \`${FAIXA}\`, qual conta?`, '3. Pode ser hoje?', SENHA]],
			['só as outras', { escolha: '' }, [item()], () => [TITULO, PRESENTE, SENHA]],
			['só a da decoração', { escolha: 'Qual você quer?', outras: '' }, [item()], () => [TITULO, 'Qual você quer?', SENHA]],
			['sem título', { titulo: '' }, [aurora], () => [PRESENTE, SENHA]],
			['nenhuma', { escolha: '', outras: '' }, [item()], () => [SENHA]],
			['nenhuma, para quem já disse qual é', { outras: '' }, [aurora], () => [SENHA]],
			['os dados do pedido', { outras: '{pedido} {produto} {cliente} {nada} {constructor}' }, [aurora], (id) => [TITULO, `#${id} 1x DECORAÇÃO DE PERFIL - ${FAIXA} - Aurora <@${outroCliente.id}> {nada} {constructor}`, SENHA]],
		];
		for (const [nome, novas, itens, esperado] of trocadas) {
			trocar(novas);
			const n = comprar(outroCliente.id, { itens });
			await volta();
			const p = cartoes(canalDe(g, n))[0].p;
			igual(bloco(p), esperado(n), `as perguntas da equipe: ${nome}`);
			checarPainel('Perguntas da equipe', { ...p, allowedMentions: { parse: [] } }, EMOJI);
		}
		trocar(undefined);

		// O maior pedido possível ainda cabe na mensagem
		const { MAX_TEXTO, MAX_PERGUNTA } = mod('filas/dados');
		mudarConfig(DECORACOES, g.id, (x: any) => void (x.textos = { topo: 'T'.repeat(MAX_TEXTO.topo), titulo: 'I'.repeat(MAX_TEXTO.titulo), entrega: 'E'.repeat(MAX_TEXTO.entrega) }));
		const enorme = comprar(outroCliente.id, { itens: Array.from({ length: 50 }, (_, k) => item({ produto: 'P'.repeat(100), opcao: `${k}`.padEnd(80, 'O'), decoracao: k < 40 ? 'D'.repeat(120) : null, quantidade: 100 })) });
		await volta();
		const grande = cartoes(canalDe(g, enorme))[0].p;
		checarPainel('O maior cartão', { ...grande, allowedMentions: { parse: [] } }, EMOJI);
		const mostra = textos(grande).split('\n').filter((l) => l.startsWith('`100x'));
		igual([mostra.length > 5, new RegExp(`^-# e mais ${50 - mostra.length}$`, 'm').test(textos(grande)), perguntas(grande)!.length], [true, true, 3], 'o cartão mostra os primeiros itens, diz quantos faltam e continua perguntando');
		// Também com as maiores perguntas que o formulário aceita, e com textos que crescem ao receber os dados do pedido
		const dez = Array.from({ length: 10 }, () => 'Q'.repeat(59)).join('\n');
		for (const [nome, novas, quantas] of [
			['as maiores perguntas', { titulo: 'T'.repeat(MAX_PERGUNTA.titulo), escolha: 'E'.repeat(MAX_PERGUNTA.escolha), outras: dez }, 11],
			['só {produto}', { titulo: '{produto}'.repeat(8), escolha: '{produto}'.repeat(33), outras: Array(10).fill('{produto}'.repeat(6)).join('\n') }, 2],
		] as const) {
			ok(Object.entries(novas).every(([k, v]) => v.length <= MAX_PERGUNTA[k]), `${nome}: cabe no formulário`);
			trocar(novas);
			const n = comprar(outroCliente.id, { itens: Array.from({ length: 50 }, (_, k) => item({ produto: 'P'.repeat(100), opcao: `${k}`.padEnd(80, 'O'), quantidade: 100 })) });
			await volta();
			const { p } = cartoes(canalDe(g, n))[0], t = textos(p);
			checarPainel(`O maior cartão, com ${nome}`, { ...p, allowedMentions: { parse: [] } }, EMOJI);
			const vistos = t.split('\n').filter((l) => l.startsWith('`100x')).length;
			ok(vistos >= 3 && t.includes(`-# e mais ${50 - vistos}`) && bloco(p).filter((l: string) => /^\d+\. /.test(l)).length >= quantas && bloco(p).at(-1) === SENHA, `${nome}: ainda aparecem os primeiros itens, as perguntas e o aviso da senha`, [vistos, bloco(p).length]);
		}
		trocar(undefined);
		mudarConfig(DECORACOES, g.id, (x: any) => void (x.textos = {}));
	}

	// ---------- Quem ainda não conectou o Discord ----------
	{
		const id = comprar(null, { cliente: { nome: null, discord_usuario: 'lore.deco' } });
		await volta();
		const c = canalDe(g, id);
		igual([ver(g, id).cliente, c.name, [...c.permissionOverwrites.cache.values()].filter((x: any) => x.type === 1).map((x: any) => x.id)], ['lore.deco', `🎨・lore-deco・ord-${id.slice(4, 12)}`, [g.members.me.id]], 'sem o Discord conectado, o canal é só da equipe, com o nome que o site conhece');
		mudarNoSite(id, cliente.id, 2);
		await volta();
		igual([pode(c, cliente, 'ViewChannel', 'SendMessages'), c.name, perguntas(cartoes(c)[0].p)!.length], [[true, true], `🎨・lorena・ord-${id.slice(4, 12)}`, 3], 'quando conecta, o cliente entra no canal e encontra as perguntas');
	}

	// ---------- Só o que é decoração, e só o que foi pago ----------
	{
		const antes = [canaisDosPedidos(g).length, site.recusadosDe.decoracoes.length];
		const misto = comprar(cliente.id, { itens: [{ id: 'a', produto_id: 'p', produto: 'AURORA', opcao: null, quantidade: 2, tipo: 'profile_decoration' }, { id: 'b', produto_id: 'p', produto: 'DISCORD NITRO', opcao: '1 ANO', quantidade: 1, tipo: 'discord_nitro' }] });
		await volta();
		const t = textos(cartoes(canalDe(g, misto))[0].p);
		ok(t.includes('`2x DECORAÇÃO DE PERFIL - AURORA`') && !t.includes('NITRO'), 'de um pedido com os dois, só a decoração entra aqui', t);
		const ruins = [
			comprar(cliente.id, { itens: [{ id: 'b', produto_id: 'p', produto: 'DISCORD NITRO', opcao: '1 ANO', quantidade: 1, tipo: 'discord_nitro' }] }),
			comprar(cliente.id, { tipo: 'NITRO_ORDER_PAID' }),
			comprar(cliente.id, { pedido: { pagamento: 'pendente' } }),
			comprar(cliente.id, { pedido: { pagamento: 'cancelado' } }),
		];
		await volta();
		igual([canaisDosPedidos(g).length - antes[0], site.recusadosDe.decoracoes.slice(antes[1]).map((x) => x.motivo), ruins.map((id) => ver(g, id))], [1, ['nao_e_decoracao', 'tipo_invalido', 'pagamento_invalido', 'pagamento_invalido'], [null, null, null, null]], 'sem decoração, com outro evento ou sem o pagamento aprovado, nenhum canal é criado, e o site sabe o motivo');
	}

	// ---------- Nada se repete ----------
	const quantos = canaisDosPedidos(g).length;
	comprar(cliente.id, { pedido: { id: p1 } });
	comprar(cliente.id, { pedido: { id: p1 } });
	await volta();
	site.perde.add('nitro/eventos/confirmar');
	const p2 = comprar(outroCliente.id);
	const guardado = structuredClone(site.avisosDe.decoracoes);
	await volta();
	site.perde.clear();
	site.avisosDe.decoracoes = guardado;
	andar(MINUTO + 1000);
	await volta();
	igual([canaisDosPedidos(g).length, canaisDosPedidos(g, p1).length, canaisDosPedidos(g, p2).length, c1.mensagens.length, categorias(FILA).length], [quantos + 1, 1, 1, 1, 1], 'o mesmo pedido de novo, ou uma confirmação perdida, não abre outro canal nem outra categoria');
	const c2 = canalDe(g, p2);
	igual([pode(c1, outroCliente, 'ViewChannel'), pode(c2, cliente, 'ViewChannel'), pode(c2, outroCliente, 'ViewChannel')], [[false], [false], [true]], 'um cliente não vê o canal do outro');
	await reiniciar();
	await volta();
	igual([canaisDosPedidos(g).length, c1.mensagens.length, canalDe(g, p1).id], [quantos + 1, 1, c1.id], 'depois de um reinício, os canais são os mesmos');

	// ---------- Quem não é da equipe ----------
	for (const [nome, quem] of Object.entries({ cliente, outroCliente, estranho }))
		for (const id of [`dcr:entregue:${p1}`, `dcr:entregue-sim:${p1}`, `dcr:notificar:${p1}`, `dcr:status:${p1}`, `dcr:ver:${p1}`, 'dcr:fila:fila:0']) {
			const x = await clicar(id, quem, c1);
			ok(!x.modal && efemera(x.respostas[0]) && /[Ss]ó os entregadores autorizados/.test(x.texto), `${nome} não usa ${id.split(':')[1]}`, x.texto);
		}
	ok((await registros()).some((x) => x.includes(`<@${cliente.id}>`) && /fila de entregas das Decorações de Perfil/.test(x)), 'a tentativa fica registrada, com o nome desta fila');

	// ---------- Em atendimento e problema ----------
	await escreve(c1, entregador, 'oi! já vou aplicar');
	igual([ver(g, p1).situacao, ver(g, p1).entregador, site.mudancasDe.decoracoes.at(-1)!.situacao], ['em_atendimento', entregador.id, 'em_atendimento'], 'o entregador escreveu: assumiu o pedido, e o site sabe');
	await mudar(p1, 'problema');
	await cl(g, 'modal', `dcr:motivo:problema:${p1}`, entregador, { channelId: c1.id, efemera: true, campos: { motivo: 'conta sem acesso' } });
	await calma();
	igual([ver(g, p1).situacao, textos(m1.p).includes('🔴 `Problema na entrega, a equipe está resolvendo`'), contar(DECORACOES, g.id).problema], ['problema', true, 1], 'um problema fica marcado no pedido, no cartão e nos números');

	// ---------- Notificar o comprador ----------
	let x = await clicar(`dcr:notificar:${p1}`, entregador, c1);
	checarModal('Notificar comprador', x.modal);
	igual([campoDoModal(x.modal, 'mensagem') ?? '', JSON.stringify(x.modal.toJSON()).includes('Ex.: Sua decoração está pronta. Me avise quando puder receber.')], ['', true], 'o formulário começa vazio, com um exemplo de decoração');
	x = await cl(g, 'modal', `dcr:notificar:${p1}`, entregador, { channelId: c1.id, campos: { mensagem: 'Sua decoração está pronta! @everyone' } });
	const nota = c1.mensagens.at(-1);
	igual([textos(nota.p).startsWith(`<@${cliente.id}>\n`), textos(nota.p).includes('Sua decoração está pronta!'), nota.p.allowedMentions], [true, true, { parse: [], users: [cliente.id] }], 'a mensagem vai no canal e marca só o cliente');
	const h = historicoDe(ver(g, p1), 0).itens[0];
	igual([h.tipo, h.por, Math.abs(h.em - Date.now()) < 5000], ['notificacao', entregador.id, true], 'fica registrado quem mandou e quando');
	r = await registros();
	ok(['Cliente notificado', '**Tipo de produto:** DECORAÇÃO DE PERFIL', `<@${entregador.id}>`, 'Sua decoração está pronta!', `#${p1}`].every((t) => r.at(-1)!.includes(t)), 'e o registro diz o tipo de produto', r.at(-1));

	// ---------- Já foi entregue ----------
	x = await clicar(`dcr:entregue:${p1}`, outroEntregador, c1);
	ok(efemera(x.respostas[0]) && /Confirmar a entrega/.test(x.texto) && ver(g, p1).situacao === 'problema', 'pede a confirmação antes', x.texto);
	andar(2 * HORA);
	const agora = Date.now();
	x = await clicar(`dcr:entregue-sim:${p1}`, outroEntregador, c1, { efemera: true });
	await calma();
	const feito = ver(g, p1);
	igual([feito.situacao, feito.entregador, Math.abs(feito.encerrado - agora) < 5000], ['entregue', outroEntregador.id, true], 'fica quem entregou, com a data e a hora');
	const fim = textos(m1.p);
	ok(fim.includes('**Status:** 🟢 `Entregue`') && fim.includes(`Entregue por <@${outroEntregador.id}> em <t:${Math.floor(feito.encerrado / 1000)}:f>.`) && !fim.includes('Aguarde o atendimento'), 'a mesma mensagem mostra a entrega', fim);
	igual([perguntas(m1.p), fim.split('\n').find((l) => l.includes('garantia'))], [null, `-# A garantia de 7 dias vai até <t:${Math.floor((feito.encerrado + 7 * DIA) / 1000)}:D>.`], 'as perguntas saem, e fica até quando vale a garantia');
	igual(textos(c1.mensagens.at(-1).p), `<@${cliente.id}> Seu pedido foi entregue. Obrigado por comprar na Rei Dos Nitros!`, 'o cliente é avisado no canal');
	const contado = site.mudancasDe.decoracoes.at(-1)!;
	igual([contado.pedido_id, contado.situacao, contado.atendente, Math.abs(Date.parse(contado.em) - agora) < 5000], [p1, 'entregue', { id: outroEntregador.id, nome: 'eva' }, true], 'o site sabe que foi entregue, por quem e quando');
	igual([c1.parent.name, c1.name.startsWith('✅・lorena・ord-'), categorias(FINALIZADAS).length], [FINALIZADAS, true, 1], 'o canal vai para as decorações finalizadas');
	igual([pode(c1, cliente, 'ViewChannel', 'SendMessages'), pode(c1, outroCliente, 'ViewChannel')], [[true, false], [false]], 'o cliente ainda lê, mas não escreve');
	r = await registros();
	const daEntrega = r.find((t) => t.includes('Entrega confirmada'))!;
	ok(['**Tipo de produto:** DECORAÇÃO DE PERFIL', `#${p1}`, `<@${cliente.id}>`, `1x DECORAÇÃO DE PERFIL - ${FAIXA}`, 'R$ 19,90', `<#${c1.id}>`, `<@${outroEntregador.id}>`, 'Problema na entrega → **Entregue**', '2 horas'].every((t) => daEntrega?.includes(t)), 'o registro da entrega tem tudo', daEntrega);
	ok(r.every((t) => t.includes('**Tipo de produto:** DECORAÇÃO DE PERFIL') || t.includes('fila de entregas das Decorações de Perfil')), 'todo registro desta fila diz que é uma decoração de perfil', r.find((t) => !t.includes('DECORAÇÃO DE PERFIL')));
	igual(historicoDe(feito, 0).itens.map((y: any) => y.tipo).filter((t: string) => t === 'situacao' || t === 'notificacao').length >= 4, true, 'o histórico do pedido fica guardado');

	// ---------- Se alguém apagar o canal ----------
	{
		await apagar(c2);
		await volta();
		const outro = canalDe(g, p2);
		ok(outro && outro.id !== c2.id && outro.parent.name === FILA && cartoes(outro).length === 1 && pode(outro, outroCliente, 'ViewChannel')[0], 'o canal volta, na mesma categoria e com a mesma mensagem');
		igual(canaisDosPedidos(g, p2).length, 1, 'e é um só');
	}

	// ---------- O site devolveu o dinheiro ----------
	{
		const id = comprar(cliente.id);
		await volta();
		const c = canalDe(g, id);
		mudarNoSite(id, cliente.id, 5, { pedido: { pagamento: 'reembolsado' } });
		await volta();
		igual([ver(g, id).situacao, c.name.startsWith('❌・'), c.parent.name], ['cancelado', true, FINALIZADAS], 'o reembolso feito no site cancela o pedido e tira o canal da fila');
	}

	// ---------- A categoria que já existia ----------
	{
		const { g: g2, pessoas: p } = await loja('820000000000000002');
		const minha = canal(g2, novoId(), '🎨 Decorações de Perfil', ChannelType.GuildCategory);
		mod('pedidos/dados').receberNesteServidor(g2.id);
		const id = comprar(p.cliente.id);
		await volta();
		igual([canalDe(g2, id).parentId, [...g2.channels.cache.values()].filter((c: any) => c.type === ChannelType.GuildCategory).length], [minha.id, 1], 'uma categoria com esse nome já existia: uso a dela, sem criar outra');
		ok(!canaisDosPedidos(g, id).length && comoJson(canalDe(g2, id).mensagens[0].p).includes(FAIXA), 'e só o servidor que recebe os pedidos ganha o canal');
	}
});
