/* O painel das Compras de Robux: quem abre, cada tela e cada botão, a lista com busca, o teste, e o que acontece sem o banco. */
import { MessageFlags } from 'discord.js';
import { ChannelType, DIA, HORA, MINUTO, cl, iso, site } from './apoio/site';
import { botaoDe, camposDoModal, canal, checarModal, checarPainel, comoJson, conferir, efemera, foraDoAr, idsDe, igual, menusDe, novoId, ok, privado, textos } from './apoio/discord';
import { abrirATodos, chegam, compra, conta, daLoja, evento, lida, lojaDeRobux, mod, roblox, semPermissao } from './apoio/robux';

const K = mod('robux/compras'), Q = mod('robux/consultas'), B = mod('robux/banco'), P = mod('pedidos/dados');

conferir('compras de Robux: painel', async () => {
	const s = await lojaDeRobux('770000000000000054', { ligar: false });
	const { g, compras, chefe, cuida, comum, lorena } = s;
	const ms = compras.mensagens as any[];
	const toque = (id: string, quem: any = chefe, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const menu = (id: string, valor: string, quem: any = chefe) => cl(g, 'lista', id, quem, { efemera: true, values: [valor] });
	const escolher = (id: string | null, quem: any = chefe) => cl(g, 'canais', 'rbx:canal', quem, { efemera: true, values: id ? [id] : [] });
	const buscar = (busca: string, quem: any = chefe) => cl(g, 'modal', 'rbx:procurar', quem, { efemera: true, campos: { busca } });
	const vistas = new Set<string>();
	/** Toda tela: dentro dos limites do Discord, sem mencionar ninguém e só com botões conhecidos. */
	const tela = (nome: string, r: any): string => {
		checarPainel(nome, r.ultimo);
		igual(r.ultimo.allowedMentions, { parse: [] }, `${nome}: não menciona ninguém`);
		const fora = idsDe(r.ultimo).filter((id) => !/^(?:rbx:|cfg:inicio$|painel:inicio$|log:ver:robux$)/.test(id));
		igual(fora, [], `${nome}: todos os botões são daqui`);
		for (const id of [...idsDe(r.ultimo), ...menusDe(r.ultimo).map((m) => m.custom_id)]) vistas.add(id.split(':').slice(0, 2).join(':'));
		return textos(r.ultimo);
	};
	const estado = (id: string) => K.contasDa({ guild: g.id, id }).map((c: any) => c.aviso);
	B.abrir();
	// A conta do exemplo
	roblox.contas.set('1', { nome: 'Roblox', exibicao: 'Roblox' });

	// ---------- Quem abre ----------
	{
		let x = await toque('cfg:inicio');
		ok(x.texto.includes('Compras de Robux') && !botaoDe(x.ultimo, 'rbx:inicio')?.disabled, 'Configurações tem as Compras de Robux', x.texto.slice(0, 300));
		x = await toque('painel:inicio', cuida);
		igual([!!botaoDe(x.ultimo, 'painel:ir:configuracoes')?.disabled, !!botaoDe(x.ultimo, 'painel:ir:tickets')?.disabled], [false, true], 'quem só cuida dos Robux entra pelo /painel, e o resto fica trancado');
		x = await toque('painel:ir:configuracoes', cuida);
		ok(/## .*Compras de Robux/.test(textos(x.ultimo)), 'e cai direto nas compras', textos(x.ultimo).slice(0, 200));
		igual(botaoDe(x.ultimo, 'painel:inicio')?.label !== undefined && !botaoDe(x.ultimo, 'cfg:inicio'), true, 'o Voltar leva para o painel, e não para as Configurações que não abrem');
		x = await toque('rbx:inicio');
		ok(!!botaoDe(x.ultimo, 'cfg:inicio'), 'para a administração, volta para as Configurações');
		const todos = ['inicio', 'ligar', 'criarcanal', 'testar', 'skin', 'atualizar', 'compras:todas:0', 'procurar', 'ver:ord_x', 'avisar:ord_x', 'repetir', 'recebidos:0', 'qualquer'];
		for (const quem of [comum, lorena]) {
			for (const id of todos) {
				const y = await toque(`rbx:${id}`, quem);
				ok(!y.modal && /permissão/i.test(y.texto) && !/Compras de Robux/.test(y.texto), `${quem.displayName} não usa rbx:${id}`, y.texto.slice(0, 200));
			}
			for (const [nome, y] of [['o menu do canal', await escolher(compras.id, quem)], ['o filtro', await menu('rbx:filtro', 'todas', quem)], ['abrir uma compra', await menu('rbx:abrir', 'ord_x', quem)], ['a busca', await buscar('lorena', quem)]] as const) ok(/permissão/i.test(y.texto) && !/Compras de Robux/.test(y.texto), `${quem.displayName} não usa ${nome}`);
		}
		igual([s.config().canalId, s.config().ativo, ms.length], [null, false, 0], 'e nada mudou');
	}

	// ---------- Desligadas ----------
	let x = await toque('rbx:inicio', cuida);
	let t = tela('desligadas', x);
	ok(/Mensagens no canal\*\* · desligadas/.test(t) && /Canal\*\* · nenhum/.test(t) && /Skin\*\* · ao lado do título/.test(t) && /Compras\*\* · nenhuma ainda/.test(t), 'desligadas: diz como está', t);
	igual([botaoDe(x.ultimo, 'rbx:ligar')?.label, !!botaoDe(x.ultimo, 'rbx:criarcanal'), !!botaoDe(x.ultimo, 'rbx:testar'), !!botaoDe(x.ultimo, 'rbx:repetir')], ['Ligar', true, false, false], 'com Ligar e Criar o canal');
	x = await toque('rbx:repetir');
	ok(/ligue as mensagens primeiro/i.test(tela('repetir desligada', x)), 'Tentar de novo com tudo desligado: diz para ligar');

	// O canal que ele cria sozinho
	x = await toque('rbx:criarcanal');
	t = tela('canal criado', x);
	const criado = g.channels.cache.find((c: any) => /compras-de-robux/.test(c.name))!;
	ok(criado && s.config().canalId === criado.id && t.includes(`As compras de Robux aparecem em <#${criado.id}>`), 'Criar o canal: cria, escolhe e diz qual', t);
	privado(criado);
	x = await toque('rbx:criarcanal');
	igual(g.channels.cache.filter((c: any) => /compras-de-robux/.test(c.name)).size, 1, 'pedir de novo usa o mesmo, sem criar outro');
	chegam(compra());
	await s.rodar(HORA);
	igual([daLoja.eventos.length, Q.contar(g.id).compras, Q.contarEventos(g.id)], [0, 0, 0], 'antes de ligar pela primeira vez, mesmo com o canal escolhido, nada fica guardado aqui');

	// Escolher o canal
	x = await escolher(null);
	ok(/Tirei o canal/.test(tela('sem canal', x)) && s.config().canalId === null, 'tirar o canal');
	const publico = abrirATodos(canal(g, novoId(), 'vendas', ChannelType.GuildText));
	x = await escolher(publico.id);
	ok(/Todo mundo vê esse canal: as mensagens saem sem o cliente e sem o número do pedido/.test(tela('canal que todos veem', x)), 'um canal público: explica o que não vai aparecer');
	const semEnvio = semPermissao(canal(g, novoId(), 'fechado', ChannelType.GuildText), 'SendMessages');
	x = await escolher(semEnvio.id);
	t = tela('canal sem permissão', x);
	ok(/não escrevo ali ainda: falta me dar permissão em <#\d+>: Enviar mensagens/.test(t) && (t.match(/Enviar mensagens/g) ?? []).length === 2, 'um canal onde não escrevo: diz qual permissão falta', t);
	x = await toque('rbx:ligar');
	ok(/não liguei: falta me dar permissão/i.test(tela('ligar sem permissão', x)) && !s.config().ativo, 'e não liga assim');
	x = await toque('rbx:testar');
	ok(/o teste não saiu: falta me dar permissão/i.test(tela('teste sem permissão', x)), 'nem testa');
	x = await escolher(compras.id, cuida);
	ok(tela('canal escolhido', x).includes(`As compras de Robux aparecem em <#${compras.id}>`) && s.config().canalId === compras.id, 'quem cuida dos Robux escolhe o canal');
	igual(menusDe(x.ultimo).find((m) => m.custom_id === 'rbx:canal')?.default_values?.map((v: any) => v.id), [compras.id], 'e o menu mostra o escolhido');

	// O teste
	x = await toque('rbx:testar');
	ok(new RegExp(`Mandei um exemplo em <#${compras.id}>\\.$`, 'm').test(tela('teste', x)) && ms.length === 1, 'o teste sai');
	ok(/TESTE|exemplo|teste/i.test(lida(ms[0]).texto) && lida(ms[0]).arquivo !== null, 'com a cara de uma compra, e dizendo que é teste', lida(ms[0]).texto);
	igual([Q.contar(g.id).compras, s.config().ativo], [0, false], 'sem virar uma compra e sem ligar nada');
	compras.falharEnvio = foraDoAr;
	x = await toque('rbx:testar');
	ok(/o teste não saiu: /i.test(tela('teste com o Discord fora', x)), 'com o Discord fora do ar, diz que não saiu');
	compras.falharEnvio = undefined;
	roblox.fora = true;
	x = await toque('rbx:testar');
	ok(/O Roblox não respondeu, e ele foi sem a skin/.test(tela('teste sem o Roblox', x)), 'com o Roblox fora do ar, diz que foi sem a skin');
	roblox.fora = false;
	ms.length = 0;

	// ---------- Ligar ----------
	x = await toque('rbx:ligar');
	t = tela('ligadas', x);
	ok(/Liguei\. Vale para as compras aprovadas a partir de agora\./.test(t) && /Mensagens no canal\*\* · ligadas/.test(t) && botaoDe(x.ultimo, 'rbx:ligar')?.label === 'Desligar' && s.config().desde !== null, 'ligar', t);
	const desde = s.config().desde;
	ok(/mensagens das compras ligadas/.test(await s.registrado()), 'e fica no canal de registros');
	x = await toque('rbx:skin');
	ok(/a skin aparece grande, embaixo do título/.test(tela('skin grande', x)) && s.config().skin === 'grande' && botaoDe(x.ultimo, 'rbx:skin')?.label === 'Skin ao lado', 'a skin grande');
	x = await toque('rbx:skin');
	ok(s.config().skin === 'lado' && /ao lado do título/.test(tela('skin ao lado', x)), 'e de volta ao lado');

	// Uma compra chega pelo botão Atualizar, sem esperar o relógio
	const primeira = [conta(), conta(), conta()];
	chegam(compra(primeira, { id: 'ord_painel1', cliente: { discord_id: lorena.id } }));
	x = await toque('rbx:atualizar');
	t = tela('com uma compra', x);
	ok(ms.length === 3 && /Compras\*\* · 1 guardadas? · 1 esperando a entrega/.test(t) && /Últimos 30 dias\*\* · R\$\s124,50 em 1 compra \(3\.000 Robux\)/.test(t), 'Atualizar busca no site na hora, e os números mudam', t);
	x = await toque('rbx:ligar');
	ok(/Desliguei\. Continuo guardando as compras, sem mandar mensagem\./.test(tela('desligar', x)) && !s.config().ativo, 'desligar');
	x = await toque('rbx:ligar');
	igual([s.config().ativo, s.config().desde], [true, desde], 'ligar de novo não muda desde quando vale');

	// O mesmo canal do aviso antigo
	P.salvarCanal(g.id, 'robux', compras.id);
	t = tela('mesmo canal', await toque('rbx:inicio'));
	ok(/Os Pedidos do site também avisam nesse canal: cada compra aparece duas vezes/.test(t), 'o canal que os Pedidos do site já usam: avisa', t);
	P.ligarCanal(g.id, 'robux', false);
	ok(!/duas vezes/.test(textos((await toque('rbx:inicio')).ultimo)), 'com o de lá desligado, não');
	P.ligarCanal(g.id, 'robux', true);
	P.salvarCanal(g.id, 'robux', publico.id);
	ok(!/duas vezes/.test(tela('canais diferentes', await toque('rbx:inicio'))), 'nem quando são dois canais');

	// ---------- A lista ----------
	let serie = 9000;
	/** Uma compra guardada direto no banco: ROBLOX-9001, ROBLOX-9002... */
	const guardar = (id: string, contas: any[], { numero = `ROBLOX-${++serie}`, ...mais }: any = {}, avisar = 'sem_aviso') => {
		for (const [k, c] of contas.entries()) K.guardarDaLoja(g.id, { numero: contas.length > 1 ? `${numero}-${k + 1}` : numero, sequencia: 1, compra: { id, cliente: 'Lorena', pessoa: lorena.id, total: null, moeda: 'BRL', metodo: 'pix', via: 'Via Plus', aprovado: Date.now(), quantas: contas.length, ...mais }, conta: c, n: k + 1, pagamento: 'aprovado', entrega: null, entregue: Date.now() }, avisar);
	};
	const umaConta = (k: number, mais: any = {}) => ({ usuario: `jogador_${k}`, userId: String(7_000_000 + k), exibicao: null, avatar: null, rosto: null, robux: 100, valor: 415, produto: null, ...mais });
	for (let k = 1; k <= 20; k++) guardar(`ord_lista${String(k).padStart(2, '0')}`, [umaConta(k)], { aprovado: Date.now() - k * HORA });
	x = await toque('rbx:compras:todas:0', cuida);
	t = tela('lista, página 1', x);
	const linhas = (y: any) => menusDe(y.ultimo).find((m) => m.custom_id === 'rbx:abrir')?.options.map((o: any) => o.value) ?? [];
	ok(/### Todas as compras · 21/.test(t) && linhas(x).length === 8 && linhas(x)[0] === 'ord_painel1', 'a lista: da mais nova para a mais antiga, oito por página', t);
	igual([botaoDe(x.ultimo, 'rbx:compras:todas:-1')?.disabled, botaoDe(x.ultimo, 'rbx:compras:todas:1')?.label], [true, 'Próxima (1 de 3)'], 'com as páginas');
	x = await toque('rbx:compras:todas:2');
	igual([linhas(x).length, linhas(x).at(-1), !!botaoDe(x.ultimo, 'rbx:compras:todas:3')?.disabled], [5, 'ord_lista20', true], 'a última página');
	tela('lista, última página', x);
	x = await toque('rbx:compras:todas:99');
	igual(linhas(x).length, 5, 'uma página que não existe mais mostra a última');
	x = await toque('rbx:compras:nada:0');
	ok(/Todas as compras/.test(tela('filtro que não existe', x)), 'um filtro que não existe mostra todas');

	// Os filtros
	const mudar = (id: string, para: any) => K.contasDa({ guild: g.id, id }).forEach((c: any) => K.gravarConta(c, para));
	mudar('ord_lista01', { entrega: 'entregue', entregue: Date.now() });
	mudar('ord_lista02', { aviso: 'falhou', erro: 'o Discord recusou o conteúdo' });
	mudar('ord_lista03', { aviso: 'esperando', proxima: Date.now() + DIA, erro: 'falta permissão' });
	mudar('ord_lista04', { pagamento: 'reembolsado' });
	const esperados: Record<string, [number, RegExp]> = { todas: [21, /Todas as compras/], entregar: [19, /Esperando a entrega/], entregues: [1, /Entregues/], falhas: [2, /Com falha no aviso/], sem_aviso: [18, /Sem mensagem no canal/], devolvidas: [1, /Reembolsadas ou canceladas/] };
	igual(menusDe((await toque('rbx:compras:todas:0')).ultimo).find((m) => m.custom_id === 'rbx:filtro')?.options.map((o: any) => o.value), Object.keys(esperados), 'os seis filtros');
	for (const [filtro, [quantas, nome]] of Object.entries(esperados)) {
		x = await menu('rbx:filtro', filtro);
		t = tela(`filtro ${filtro}`, x);
		ok(nome.test(t) && new RegExp(`· ${quantas}$`, 'm').test(t), `${filtro}: ${quantas}`, t.slice(0, 300));
	}
	x = await menu('rbx:filtro', 'devolvidas');
	ok(/reembolsado/.test(textos(x.ultimo)) && !/esperando a entrega/.test(textos(x.ultimo)), 'uma compra reembolsada não aparece como esperando a entrega');

	// ---------- Uma compra ----------
	x = await menu('rbx:abrir', 'ord_painel1');
	t = tela('uma compra de três contas', x);
	ok(/Pagamento\*\* · aprovado · Pix/.test(t) && /Entrega\*\* · esperando a entrega · Via Plus/.test(t) && /Valor\*\* · R\$\s124,50/.test(t) && t.includes(`Cliente** · <@${lorena.id}>`) && /### 3 contas do Roblox/.test(t), 'o pagamento e a entrega em linhas separadas', t);
	ok(primeira.every((c, k) => t.includes(`**${k + 1}.** \`@${c.usuario}\``) && t.includes(`https://www.roblox.com/users/${c.id}/profile`)), 'cada conta com o perfil dela', t);
	igual([!!botaoDe(x.ultimo, 'rbx:avisar:ord_painel1'), !!botaoDe(x.ultimo, 'rbx:ver:ord_painel1')], [false, true], 'nada a mandar de novo');
	mudar('ord_painel1', { entrega: 'entregue', entregue: Date.now() });
	t = tela('entregue', await toque('rbx:ver:ord_painel1'));
	ok(/Pagamento\*\* · aprovado/.test(t) && /Entrega\*\* · entregue/.test(t) && /Entregue <t:\d+:f>/.test(t), 'Atualizar mostra a entrega nova', t);
	mudar('ord_painel1', { entrega: 'aguardando', entregue: null });
	K.gravarConta(K.contasDa({ guild: g.id, id: 'ord_painel1' })[1], { pagamento: 'reembolsado', entrega: 'cancelada' });
	t = tela('uma conta reembolsada', await toque('rbx:ver:ord_painel1'));
	ok(/Pagamento\*\* · aprovado em 2 de 3 contas · Pix/.test(t) && (t.match(/O pedido desta conta foi reembolsado/g) ?? []).length === 1 && /0 de 3 entregues/.test(t), 'uma conta reembolsada não derruba as outras', t);
	mudar('ord_painel1', { pagamento: 'aprovado', entrega: 'entregue', entregue: Date.now() });
	{
		// O site ainda não mandou todas as contas
		const c = compra([conta(), conta(), conta()], { id: 'ord_faltam' });
		daLoja.eventos.push(c.eventos[0]);
		await s.rodar();
		t = tela('faltam contas', await toque('rbx:ver:ord_faltam'));
		ok(t.includes(`Compra \`#${c.numero}\``) && /### 3 contas do Roblox/.test(t) && /O site ainda não me mandou 2 contas desta compra/.test(t) && /Valor\*\* · R\$\s124,50/.test(t), 'só a primeira de três contas chegou: diz quantas faltam', t);
		daLoja.eventos.push(...c.eventos.slice(1));
		await s.rodar();
		ok(!/não me mandou/.test(textos((await toque('rbx:ver:ord_faltam')).ultimo)), 'com todas, não');
		B.rodar("DELETE FROM compras WHERE id = 'ord_faltam'");
		// Paga sem a conta do Roblox
		guardar('ord_semconta', [umaConta(0, { usuario: null, userId: null })]);
		t = tela('sem a conta do Roblox', await toque('rbx:ver:ord_semconta'));
		ok(/`conta não informada`/.test(t) && /Falta a conta do Roblox\. A equipe completa no painel do site/.test(t), 'paga sem a conta: a tela diz o que falta e quem completa', t);
		B.rodar("DELETE FROM compras WHERE id = 'ord_semconta'");
	}
	x = await toque('rbx:ver:ord_lista02');
	ok(/a mensagem não saiu: o Discord recusou o conteúdo/.test(tela('mensagem que não saiu', x)) && botaoDe(x.ultimo, 'rbx:avisar:ord_lista02')?.label === 'Tentar de novo', 'a que falhou diz por quê, com Tentar de novo');
	let antes = ms.length;
	x = await toque('rbx:avisar:ord_lista02', cuida);
	t = tela('mandada de novo', x);
	ok(ms.length === antes + 1 && estado('ord_lista02')[0] === 'enviado' && /Pedi 1 mensagem de novo/.test(t) && !botaoDe(x.ultimo, 'rbx:avisar:ord_lista02'), 'e a mensagem sai na hora', t);
	ok(/1 mensagem pedida de novo, do pedido `#ROBLOX-9002`/.test(await s.registrado()), 'com registro de quem pediu');
	x = await toque('rbx:ver:ord_lista05');
	igual([/sem mensagem no canal/.test(tela('sem mensagem', x)), botaoDe(x.ultimo, 'rbx:avisar:ord_lista05')?.label], [true, 'Mandar no canal'], 'a que não era para sair pode ser mandada');
	antes = ms.length;
	await toque('rbx:avisar:ord_lista05');
	igual([ms.length - antes, estado('ord_lista05')], [1, ['enviado']], 'e vai');
	x = await toque('rbx:avisar:ord_lista05');
	igual([ms.length - antes, /Não há mensagem para mandar de novo/.test(textos(x.ultimo))], [1, true], 'dois cliques não mandam duas');
	for (const [id, r] of [['ord_sumiu', await toque('rbx:ver:ord_sumiu')], ['pelo menu', await menu('rbx:abrir', 'ord_sumiu')], ['para mandar', await toque('rbx:avisar:ord_sumiu')]] as const) ok(/essa compra não está mais guardada/i.test(tela(`compra que não existe, ${id}`, r)), `uma compra que não existe (${id})`);

	// Tudo o que falhou, de uma vez
	mudar('ord_lista06', { aviso: 'falhou', erro: 'x' });
	antes = ms.length;
	x = await toque('rbx:inicio');
	ok(/não sa/.test(tela('com falhas', x)) && !!botaoDe(x.ultimo, 'rbx:repetir'), 'com falhas, aparece o Tentar de novo', textos(x.ultimo));
	x = await toque('rbx:repetir');
	igual([ms.length - antes, estado('ord_lista03')[0], estado('ord_lista06')[0], estado('ord_lista07')[0]], [2, 'enviado', 'enviado', 'sem_aviso'], 'manda as que falharam, e não as que não eram para sair');
	igual(!!botaoDe(x.ultimo, 'rbx:repetir'), false, 'e o botão some');

	// ---------- Procurar ----------
	x = await toque('rbx:procurar');
	checarModal('procurar', x.modal);
	igual(camposDoModal(x.modal), ['busca'], 'a busca tem um campo só');
	for (const [busca, achada] of [['ord_lista07', 'ord_lista07'], ['ROBLOX-9007', 'ord_lista07'], ['#ROBLOX-9007', 'ord_lista07'], ['roblox-9007', 'ord_lista07'], [`${K.verCompra(g.id, 'ord_painel1').numero}-2`, 'ord_painel1'], ['jogador_9', 'ord_lista09'], ['@JOGADOR_9', 'ord_lista09'], ['7000012', 'ord_lista12'], [primeira[1].usuario, 'ord_painel1']]) ok(textos((await buscar(busca)).ultimo).includes(achada), `procurar por ${busca} abre a compra`);
	x = await buscar('jogador_1');
	ok(/jogador_1`/.test(textos(x.ultimo)) && /Compra `#ROBLOX-9001`/.test(textos(x.ultimo)), 'o nome igual vale mais que um pedaço', textos(x.ultimo).slice(0, 200));
	x = await buscar('jogador');
	t = tela('vários achados', x);
	ok(/### Resultado da busca · 20/.test(t) && linhas(x).length === 8 && /Mostro as 8 mais novas/.test(t), 'várias: mostra as mais novas, e pede mais do nome', t.slice(0, 200));
	x = await buscar(lorena.id);
	ok(/### Resultado da busca · 21/.test(tela('pelo Discord', x)), 'pelo Discord de quem comprou');
	x = await buscar('ninguem`@everyone');
	ok(/não achei nenhuma compra com/i.test(tela('sem achados', x)), 'nenhuma: diz isso, e o texto da pessoa não estraga a tela');
	for (const busca of ['%%%', '___', 'jogador%1']) ok(/não achei nenhuma compra com/i.test(textos((await buscar(busca)).ultimo)), `procurar por ${busca} não acha tudo: são letras como as outras`);

	// ---------- O que o site mandou ----------
	{
		const boa = compra([conta()], { id: 'ord_boa' });
		const outroAviso = (tipo: string, pedido: any, mais: any = {}) => evento(boa, 0, tipo, { pedido, ...mais });
		daLoja.eventos.push(boa.eventos[0], outroAviso('ROBUX_PAYMENT_APPROVED', {}), outroAviso('ROBUX_DELIVERY_UPDATED', { sequencia: 2, status: 'entregue', entregue_em: iso() }), outroAviso('ROBUX_PAYMENT_APPROVED', { sequencia: 3 }, { robux: { quantidade: 1200 } }));
		await s.rodar();
	}
	x = await toque('rbx:recebidos:0');
	t = tela('avisos do site', x);
	igual(t.split('\n').filter((l) => l.includes('ROBUX_')).slice(0, 4).map((l) => /`(ROBUX_\w+)` · ([^·]+) ·/.exec(l)?.slice(1)), [['ROBUX_PAYMENT_APPROVED', 'trouxe dados novos'], ['ROBUX_DELIVERY_UPDATED', 'mudou o pagamento ou a entrega'], ['ROBUX_PAYMENT_APPROVED', 'nada mudou'], ['ROBUX_PAYMENT_APPROVED', 'compra nova']], 'cada aviso, do mais novo para o mais antigo, com o que ele fez');
	ok(/compra `ord_boa`/.test(t), 'e de qual compra ele é', t);
	for (let k = 0; k < 14; k++) K.anotarEvento(g.id, `rdn_velho${k}`, 'ROBUX_PAYMENT_APPROVED', `ord_v${k}`, 'repetida');
	x = await toque('rbx:recebidos:0');
	igual(botaoDe(x.ultimo, 'rbx:recebidos:1')?.label, 'Mais antigos (1 de 2)', 'com páginas');
	x = await toque('rbx:recebidos:1');
	igual([!!botaoDe(x.ultimo, 'rbx:recebidos:2')?.disabled, !!botaoDe(x.ultimo, 'rbx:recebidos:0')?.disabled], [true, false], 'até a última');
	tela('avisos antigos', x);

	// ---------- As telas mais cheias ----------
	{
		const cheia = Array.from({ length: 25 }, (_, k) => umaConta(500 + k, { usuario: `${'m'.repeat(17)}_${k}`.slice(0, 20), userId: String(1e15 + k), robux: 1_000_000, valor: 9_999_999, produto: 'P'.repeat(200) }));
		guardar(`ord_${'g'.repeat(56)}`, cheia, { cliente: '`*_~|<@&1>'.repeat(8), numero: `ROBLOX-${'8'.repeat(20)}`, via: '*'.repeat(40), metodo: '`x`'.repeat(13) }, 'sem_aviso');
		mudar(`ord_${'g'.repeat(56)}`, { aviso: 'falhou', erro: '*`'.repeat(150), conferida: 'nao_existe' });
		x = await toque(`rbx:ver:ord_${'g'.repeat(56)}`);
		ok(/### 25 contas do Roblox/.test(tela('25 contas, com tudo no máximo', x)) && /E mais \d+ contas/.test(textos(x.ultimo)), 'vinte e cinco contas cabem na tela, com o resto contado');
		for (let k = 0; k < 8; k++) guardar(`ord_${String(k).repeat(56)}`, cheia.slice(0, 1).map((c) => ({ ...c, userId: String(2e15 + k) })), { aprovado: Date.now() + MINUTO, cliente: 'Ç'.repeat(80), pessoa: null });
		tela('lista com tudo no máximo', await toque('rbx:compras:todas:0'));
		for (let k = 0; k < 12; k++) K.anotarEvento(g.id, `rdn_${String(k).padStart(2, '0')}${'z'.repeat(70)}`, `ROBUX_${'A'.repeat(50)}`, `ord_${'w'.repeat(56)}`, 'atualizou');
		tela('avisos com tudo no máximo', await toque('rbx:recebidos:0'));
	}

	// ---------- Pelos registros e pelas Configurações ----------
	{
		// O botão de uma mensagem do canal de registros abre só para quem clicou
		x = await cl(g, 'botao', 'rbx:recebidos:0', chefe, { efemera: false });
		ok(x.atualizacoes.length === 0 && x.respostas.length === 1 && efemera(x.respostas[0]), 'pelo canal de registros: abre à parte, só para quem clicou');
		x = await cl(g, 'botao', 'rbx:ver:ord_painel1', chefe, { efemera: false });
		ok(x.atualizacoes.length === 0 && efemera(x.respostas[0]), 'a compra também');
		x = await cl(g, 'botao', 'rbx:atualizar', chefe, { efemera: false });
		ok(x.atualizacoes.length === 0 && (Number(x.adiado?.flags) & MessageFlags.Ephemeral) !== 0, 'e o que demora também');

		const modulo = mod('registro/registro').moduloDeclarado('robux');
		const [dep] = modulo.canais(g);
		igual([dep.ids, dep.obrigatorio, dep.problema], [[compras.id], true, null], 'Configurações → Canais mostra o canal');
		dep.salvar([publico.id]);
		igual(s.config().canalId, publico.id, 'e troca por lá também');
		dep.salvar([compras.id]);
		x = await toque('log:ver:robux');
		ok(/Compra que não foi para o canal/.test(x.texto), 'os registros dele aparecem na central', x.texto.slice(0, 300));
	}

	// ---------- O Discord não aceita criar o canal ----------
	{
		const criar = g.channels.create;
		await escolher(null);
		await toque('rbx:ligar');
		igual(s.config().ativo, false, 'desligadas');
		criado.name = 'outro-nome';
		g.channels.create = async () => {
			throw foraDoAr();
		};
		x = await toque('rbx:criarcanal');
		ok(/não consegui criar o canal/i.test(tela('canal que não criou', x)) && s.config().canalId === null, 'o canal não foi criado: diz isso');
		x = await toque('rbx:ligar');
		ok(/não liguei: não consegui criar o canal/i.test(tela('ligar sem conseguir criar', x)) && !s.config().ativo, 'e não liga');
		g.channels.create = criar;
		x = await toque('rbx:ligar');
		t = tela('ligar criando o canal', x);
		ok(s.config().ativo && s.config().canalId !== null && /Liguei/.test(t) && /As compras de Robux aparecem em/.test(t), 'Ligar sem canal: cria um e liga', t);
		await escolher(compras.id);
	}

	// ---------- O que ficou para trás não enche o canal ----------
	{
		await toque('rbx:ligar');
		guardar('ord_velha', [umaConta(900)], { aprovado: Date.now() - 4 * DIA }, 'esperando');
		guardar('ord_recente', [umaConta(901)], { aprovado: Date.now() - DIA }, 'esperando');
		antes = ms.length;
		await toque('rbx:ligar');
		igual([ms.length - antes, estado('ord_velha'), estado('ord_recente')], [1, ['sem_aviso'], ['enviado']], 'ligar de novo: a de ontem sai, e a de quatro dias atrás fica só guardada');
	}

	// ---------- Sem o banco ----------
	{
		B.fechar();
		x = await toque('rbx:inicio');
		t = tela('sem o banco', x);
		ok(/O banco das compras não abriu/.test(t) && !/Compras\*\* ·/.test(t), 'sem o banco: diz isso, e não inventa números', t);
		igual(['rbx:compras:todas:0', 'rbx:recebidos:0'].map((id) => !!botaoDe(x.ultimo, id)?.disabled), [true, true], 'com os botões que precisam dele apagados');
		for (const id of ['repetir', 'recebidos:0', 'compras:todas:0', 'procurar', 'ver:ord_painel1', 'avisar:ord_painel1']) {
			const y = await toque(`rbx:${id}`);
			ok(!y.modal && /o banco das compras não abriu/i.test(y.texto), `rbx:${id} sem o banco: diz o que houve`, y.texto.slice(0, 200));
		}
		await toque('rbx:ligar');
		x = await toque('rbx:ligar');
		ok(s.config().ativo && B.problema() === null && /Liguei/.test(textos(x.ultimo)), 'Ligar tenta abrir o banco de novo');
		ok(/### Todas as compras · \d+/.test(tela('banco de volta', await toque('rbx:compras:todas:0'))), 'e as compras estão lá');
	}

	// ---------- O site ----------
	{
		mudar(`ord_${'g'.repeat(56)}`, { aviso: 'sem_aviso', erro: null });
		igual(mod('robux/painel').resumoDoRobux(g), 'ligadas', 'nas Configurações: ligadas, sem nada a dizer');
		site.fora = true;
		await s.rodar();
		x = await toque('rbx:inicio');
		t = tela('site fora do ar', x);
		ok(/Site\*\* · (?!lido)/.test(t), 'o site fora do ar aparece na tela', t);
		igual(mod('robux/painel').resumoDoRobux(g), 'ligadas, com um aviso', 'e nas Configurações');
		site.fora = false;
		await s.rodar(HORA);
		ok(/Site\*\* · lido <t:\d+:R>/.test(tela('site de volta', await toque('rbx:inicio'))), 'ele volta');
		// Outro servidor recebe os pedidos do site
		P.receberNesteServidor('770000000000000999');
		t = tela('sem os pedidos do site', await toque('rbx:inicio'));
		ok(/Site\*\* · falta receber os pedidos do site neste servidor/.test(t), 'os pedidos do site vão para outro servidor: diz o que falta', t);
		P.receberNesteServidor(g.id);
	}
	igual([...vistas].filter((id) => id.startsWith('rbx:')).sort(), (Object.values(mod('robux/ids').ID_RBX) as string[]).sort(), 'cada botão e cada menu apareceu em alguma tela');
	ok(!comoJson([...ms.map((m) => m.p)]).includes('@everyone'), 'nada menciona o servidor');
	mod('robux/canal').pararRobux();
}, { errosEsperados: /Compras de Robux: / });
