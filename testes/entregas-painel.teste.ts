/* O painel da Central de entregas: canal principal, tópicos, cargos, links, DM, teste da publicação, filtros, busca e o Diagnóstico. */
import { ChannelType } from './apoio/site';
import { botaoDe, canal, cargo, checarModal, conferir, foraDoAr, idsDe, igual, membro, menusDe, novoId, ok, privado, textos } from './apoio/discord';
import { abrirATodos, semPermissao } from './apoio/robux';
import { calma, cl, mod, servidor, tela } from './apoio/entregas';

const D = mod('entregues/dados'), E = mod('entregues/registro'), PN = mod('entregues/painel');
const CATEGORIAS = ['robux', 'gamepass', 'roleta', 'raspadinha', 'nitro', 'decoracoes', 'impulsos'];

conferir('o painel da Central de entregas', async () => {
	const s = await servidor('770000000000000091');
	const { g, chefe, entregador, maria, forum, cEntregador } = s;
	const toque = (id: string, quem: any = chefe) => cl(g, 'botao', id, quem, { efemera: true });
	const escolher = (tipo: string, id: string, values: string[], quem: any = chefe) => cl(g, tipo, id, quem, { efemera: true, values });
	privado(forum);
	/** O motor publica algumas por volta. */
	const tudoSai = async () => { for (let k = 0; k < 6; k++) await calma(); };
	const cfg = () => D.lerConfig(g.id);
	const t = (x: any) => textos(x.ultimo);

	// ---------- Desligada, sem nada escolhido ----------
	let x = await toque('ent:inicio');
	tela('Central sem nada', x.ultimo);
	ok(/desligadas: as entregas ficam só no registro/.test(t(x)) && /Canal principal\*\* · nenhum/.test(t(x)) && (t(x).match(/falta escolher o tópico/g) ?? []).length === 7, 'começa desligada, dizendo o que falta de cada produto', t(x));
	igual([PN.resumoDosEntregues(g.id), PN.problemasDaCentral(g)], ['desligada', []], 'desligada, nada disso é um problema');
	x = await cl(g, 'botao', 'ent:inicio', entregador, { efemera: true });
	ok(/não tem permissão/i.test(x.texto + t(x)), 'sem o cargo escolhido, o entregador ainda não abre', x.texto);

	// ---------- O canal principal ----------
	x = await toque('ent:ver:nitro');
	ok(botaoDe(x.ultimo, 'ent:criar:nitro')?.disabled === true && botaoDe(x.ultimo, 'ent:testar:nitro')?.disabled === true, 'sem canal principal, não dá para criar o tópico nem testar');
	x = await escolher('canais', 'ent:principal', [forum.id]);
	ok(cfg().canalId === forum.id && t(x).includes(`<#${forum.id}>`), 'escolhe o canal principal', t(x));
	x = await escolher('canais', 'ent:principal', []);
	igual(cfg().canalId, null, 'e tira');
	ok(/continuam valendo/.test(t(x)), 'dizendo que os tópicos escolhidos continuam');

	// ---------- Configurar sozinho ----------
	// Um tópico que a equipe já tinha criado, e o bot sem permissão
	const daVista = forum.permissionsFor;
	semPermissao(forum, 'SendMessagesInThreads');
	x = await toque('ent:sozinho');
	ok(/não criei os tópicos/.test(t(x)) && /Enviar mensagens em tópicos/i.test(t(x)) && !cfg().ativo && !forum.posts.length, 'sem permissão: diz qual falta, e não liga', t(x));
	forum.permissionsFor = daVista;
	const jaTinha = await forum.threads.create({ name: '💎・entregas-discord-nitro', message: { content: 'oi' } });
	x = await toque('ent:sozinho');
	tela('Central configurada', x.ultimo);
	ok(/criei 6 tópicos/.test(t(x)) && /usei 1 tópico que já existia/.test(t(x)) && cfg().destinos.nitro === jaTinha.id, 'cria os que faltam, e usa o que já existia', t(x));
	igual([cfg().ativo, cfg().canalId, cfg().entregadores], [true, forum.id, [cEntregador.id]], 'acha o canal e o cargo, e liga');
	igual(Object.keys(cfg().destinos).sort(), [...CATEGORIAS].sort(), 'cada produto tem o seu tópico');
	igual(new Set(Object.values(cfg().destinos)).size, 7, 'e nenhum é repetido');
	const quantos = g.channels.cache.size;
	await toque('ent:sozinho');
	igual(g.channels.cache.size, quantos, 'de novo: não cria nada');
	ok(/Os clientes não veem esses tópicos/.test(t(x)), 'o fórum está escondido: o painel avisa que a marcação não chega', t(x));
	abrirATodos(forum);
	x = await toque('ent:inicio');
	ok(!/Os clientes não veem/.test(t(x)), 'aberto aos clientes, o aviso some', t(x));
	igual(PN.resumoDosEntregues(g.id), 'ligada', 'o resumo diz que está tudo certo');

	// ---------- Os cargos ----------
	const doBot = cargo(g, novoId(), 'Outro Bot', 1, 0n);
	doBot.managed = true;
	const ajudante = cargo(g, novoId(), 'Ajudante', 1, 0n);
	x = await escolher('cargos', 'ent:entregadores', [ajudante.id, doBot.id, g.id]);
	igual(cfg().entregadores, [ajudante.id], 'o cargo de um bot e o @everyone ficam de fora');
	ok(/deixei de fora/i.test(t(x)), 'e o painel diz', t(x));
	const novo = membro(g, novoId(), [ajudante]);
	D.mudarConfig(g.id, (c: any) => void (c.entregadores = [g.id, ajudante.id]));
	igual([mod('entregues/equipe').ehEntregador(maria), mod('entregues/equipe').ehEntregador(novo)], [false, true], 'nem com o @everyone gravado nos dados todo mundo vira entregador');
	const PD = mod('pedidos/status');
	igual([PD.podeMexer(novo, 'robux', null), PD.podeMexer(entregador, 'robux', null)], [true, false], 'vale na hora: quem ganhou o cargo entrega, quem perdeu não');
	x = await cl(g, 'botao', 'ent:inicio', novo, { efemera: true });
	tela('Começo do entregador', x.ultimo);
	ok(/Suas entregas/.test(t(x)) && !/Canal principal/.test(t(x)) && !idsDe(x.ultimo).includes('ent:ligar'), 'o entregador abre só o começo dele');
	// Nenhum menu ou formulário de ajuste vale para ele, nem com um botão antigo
	const antes = JSON.stringify(cfg());
	for (const [tipo, id, mais] of [['canais', 'ent:principal', { values: [] }], ['cargos', 'ent:entregadores', { values: [] }], ['canais', 'ent:destino:nitro', { values: [] }], ['modal', 'ent:link:nitro', { campos: { link: 'https://golpe.exemplo' } }], ['botao', 'ent:dm:nitro', {}], ['botao', 'ent:criar:nitro', {}], ['botao', 'ent:testar:nitro', {}], ['botao', 'ent:sozinho', {}], ['lista', 'ent:filtro', { values: ['todas'] }], ['modal', 'ent:desfazer:1', { campos: { motivo: 'x' } }], ['botao', 'ent:avisar:1', {}]] as [string, string, any][]) {
		const y = await cl(g, tipo, id, novo, { efemera: true, ...mais });
		ok(/só os administradores/i.test(t(y)), `o entregador não usa ${id}`, t(y));
		const z = await cl(g, tipo, id, maria, { efemera: true, ...mais });
		ok(/não tem permissão/i.test(z.texto + t(z)), `nem um cliente (${id})`, z.texto);
	}
	igual(JSON.stringify(cfg()), antes, 'e nada mudou');
	await escolher('cargos', 'ent:entregadores', [cEntregador.id]);

	// ---------- A chave Pix ----------
	const ver = () => mod('pedidos/status').podeVerPix?.(entregador, 'raspadinha');
	const deAntes = ver();
	x = await toque('ent:pix');
	ok(cfg().verPix && /Corrigir continua só com quem cuida dos pagamentos/.test(t(x)), 'mostrar a chave Pix aos entregadores: o painel diz o que muda', t(x));
	ok(deAntes === undefined || (deAntes === false && ver() === true), 'e vale para eles');
	await toque('ent:pix');
	igual(cfg().verPix, false, 'e volta');

	// ---------- Um produto ----------
	x = await escolher('lista', 'ent:categoria', ['nitro']);
	tela('Ajustes de um produto', x.ultimo);
	ok(/Entregas · Discord Nitro/.test(t(x)) && t(x).includes('114392') && !idsDe(x.ultimo).includes('ent:criar:nitro'), 'mostra o destino, a DM e o link', t(x));
	const separado = canal(g, novoId(), 'so-nitro', ChannelType.GuildText);
	x = await escolher('canais', 'ent:destino:nitro', [separado.id]);
	igual(cfg().destinos.nitro, separado.id, 'um canal separado também serve');
	x = await toque('ent:testar:nitro');
	ok(/Mandei um exemplo/.test(t(x)) && separado.mensagens.length === 1 && /exemplo|teste/i.test(textos(separado.mensagens[0].p)), 'o teste sai lá, dizendo que é um exemplo', t(x));
	igual(E.contar(g.id).entregues, 0, 'e não registra nada');
	separado.falharEnvio = foraDoAr();
	ok(/o teste não saiu/i.test(t(await toque('ent:testar:nitro'))), 'o teste falhou: diz o motivo');
	separado.falharEnvio = undefined;
	semPermissao(separado, 'AttachFiles');
	x = await toque('ent:ver:nitro');
	ok(/Anexar arquivos/i.test(t(x)) && botaoDe(x.ultimo, 'ent:testar:nitro').disabled, 'sem uma permissão: diz qual, e não deixa testar', t(x));
	// O canal some
	g.channels.cache.delete(separado.id);
	x = await toque('ent:inicio');
	ok(/Discord Nitro\*\* · falta escolher outro tópico/.test(t(x)) && idsDe(x.ultimo).includes('ent:sozinho'), 'o canal sumiu: avisa, e oferece configurar de novo', t(x));
	x = await escolher('canais', 'ent:destino:nitro', []);
	ok(cfg().destinos.nitro === undefined && /esperam até você escolher outro/.test(t(x)), 'tirar o destino');
	igual(PN.problemasDaCentral(g), ['falta escolher o tópico de Discord Nitro'], 'ligada e sem destino: aparece no Diagnóstico');
	x = await toque('ent:criar:nitro');
	ok(/já existia/.test(t(x)) && cfg().destinos.nitro === jaTinha.id, 'criar o tópico acha o que já existe', t(x));

	// ---------- O link e a DM ----------
	checarModal('Link do botão', (await toque('ent:link:nitro')).modal);
	const trocar = (link: string) => cl(g, 'modal', 'ent:link:nitro', chefe, { efemera: true, campos: { link } });
	for (const ruim of ['http://loja.exemplo', 'javascript:alert(1)', 'loja', 'https://a@golpe.exemplo']) ok(/precisa começar com https/.test(t(await trocar(ruim))) && !cfg().links.nitro, `link recusado: ${ruim}`);
	await trocar('https://loja.exemplo/nitro');
	igual(D.linkDe(g.id, 'nitro'), 'https://loja.exemplo/nitro', 'o link troca');
	await trocar('');
	ok(D.linkDe(g.id, 'nitro').includes('114392') && !cfg().links.nitro, 'em branco, volta ao da loja');
	igual([D.dmLigada(g.id, 'nitro'), D.dmLigada(g.id, 'decoracoes'), D.dmLigada(g.id, 'robux')], [true, true, false], 'a DM vem ligada só nos pedidos manuais');
	await toque('ent:dm:nitro');
	igual(D.dmLigada(g.id, 'nitro'), false, 'e desliga por produto');
	await toque('ent:dm:nitro');

	// ---------- A lista, os filtros e a busca ----------
	const quem = { id: entregador.id, nome: 'edu' };
	const anotar = (categoria: string, pedido: string, mais: any = {}) => E.registrarEntrega({ guild: g.id, categoria, pedido, origem: 'site', produto: 'Um produto', valor: 100, moeda: 'BRL', dados: {}, pessoa: maria.id, usuario: 'maria', quem, em: Date.now(), prova: null, ...mais }).entrega;
	for (let k = 1; k <= 12; k++) anotar(CATEGORIAS[k % 4], `PED-${k}`);
	anotar('robux', 'PED-CONTA', { pessoa: null, usuario: null, quem: { id: chefe.id, nome: 'dono' }, dados: { roblox: { usuario: 'conta_x', id: '77' }, robux: 100 } });
	igual(E.registrarEntrega({ guild: g.id, categoria: 'robux', pedido: 'PED-CONTA', origem: 'site', produto: 'Outro', valor: 1, moeda: 'BRL', dados: {}, pessoa: null, usuario: null, quem, em: Date.now(), prova: null }).nova, false, 'o mesmo pedido de novo não vira outra entrega');
	igual(E.contar(g.id).entregues, 13, 'são treze');
	await tudoSai();
	igual([E.contar(g.id).publicadas, E.contar(g.id).esperando], [13, 0], 'e todas saem');
	x = await toque('ent:lista:todas:0');
	tela('Lista com páginas', x.ultimo);
	ok(/13 entregas · página 1 de 2/.test(t(x)) && botaoDe(x.ultimo, 'ent:lista:todas:1') && !botaoDe(x.ultimo, 'ent:lista:todas:1').disabled, 'a lista tem páginas', t(x));
	ok(/página 2 de 2/.test(t(await toque('ent:lista:todas:1'))), 'a segunda página');
	ok(/página 2 de 2/.test(t(await toque('ent:lista:todas:99'))) && /página 1 de 2/.test(t(await toque('ent:lista:nada:-5'))), 'uma página ou um filtro que não existe não quebra');
	const filtros = menusDe(x.ultimo).find((m: any) => m.custom_id === 'ent:filtro').options.map((o: any) => o.value);
	for (const f of filtros) tela(`Filtro ${f}`, (await escolher('lista', 'ent:filtro', [f])).ultimo);
	x = await escolher('lista', 'ent:filtro', ['gamepass']);
	ok(/Gamepass · 3 entregas/.test(t(x)) && !/Raspadinha Pix\*\*/.test(t(x)), 'o filtro mostra só as daquele produto', t(x));
	const buscar = (busca: string, q: any = chefe, id = 'ent:procurar') => cl(g, 'modal', id, q, { efemera: true, campos: { busca } });
	checarModal('Procurar', (await toque('ent:procurar')).modal);
	for (const busca of ['PED-CONTA', '#ped-conta', '@conta_x', '77']) ok(/## .*`#PED-CONTA`/.test(t(await buscar(busca))), `"${busca}" abre a entrega`);
	ok(/As 8 mais recentes com essa busca/.test(t(await buscar(maria.id))), 'pelo cliente', t(await buscar(maria.id)));
	for (const busca of ['%', '_', "' OR 1=1 --", 'nada']) ok(/não achei nenhuma entrega/i.test(t(await buscar(busca))), `"${busca}" não acha nada`);
	// O entregador procura só nas dele, mesmo com o formulário dos administradores
	ok(/não achei nenhuma entrega/i.test(t(await buscar('PED-CONTA', entregador))), 'o entregador não acha as dos outros');
	ok(/`#PED-3`/.test(t(await buscar('PED-3', entregador, 'ent:procurar:minhas'))), 'e acha as dele');
	const umaDele = E.entregaSalva(g.id, 'gamepass', 'PED-1');
	x = await escolher('lista', 'ent:abrir', [String(umaDele.chave)], entregador);
	tela('Entrega para o entregador', x.ultimo);
	ok(/`#PED-1`/.test(t(x)) && !idsDe(x.ultimo).some((id: string) => /publicar|avisar|desfazer/.test(id)), 'ele abre a dele, sem os botões de corrigir', idsDe(x.ultimo));

	// ---------- Falhas ----------
	igual(PN.problemasDaCentral(g), [], 'tudo publicado: nada no Diagnóstico');
	const robux = s.topico('robux');
	robux.falharEnvio = foraDoAr();
	anotar('robux', 'PED-FALHA');
	await calma();
	x = await escolher('lista', 'ent:filtro', ['falhas']);
	ok(/`#PED-FALHA`/.test(t(x)) && /1 entrega ficou com falha/.test(PN.problemasDaCentral(g).join()), 'a publicação falhou: aparece no filtro e no Diagnóstico', t(x));
	igual(E.entregaSalva(g.id, 'robux', 'PED-FALHA').publicacao, 'falta', 'e nunca como publicada');
	ok(/entrega/i.test(await s.registrado()), 'e a equipe é avisada nos registros');
	robux.falharEnvio = undefined;
	x = await toque('ent:publicar:todas');
	ok(/Tentando de novo 1 publicação/.test(t(x)), 'Tentar de novo', t(x));
	await calma();
	igual([E.entregaSalva(g.id, 'robux', 'PED-FALHA').publicacao, PN.problemasDaCentral(g)], ['publicada', []], 'e ela sai');
	E.gravar(umaDele, { dm: 'falhou', dmErro: 'DMs fechadas' });
	igual(PN.problemasDaCentral(g), [], 'uma DM fechada não é um problema da Central');
	ok(/`#PED-1`/.test(t(await escolher('lista', 'ent:filtro', ['semDm']))), 'e tem o filtro dela');

	// ---------- Desligar ----------
	x = await toque('ent:ligar');
	ok(!cfg().ativo && /sem publicação nem DM/.test(t(x)), 'desliga', t(x));
	const saiu = s.publicadas('robux').length;
	anotar('robux', 'PED-DESLIGADA');
	await calma();
	igual([s.publicadas('robux').length, E.entregaSalva(g.id, 'robux', 'PED-DESLIGADA').publicacao], [saiu, 'nao'], 'desligada: registra sem publicar');
	await toque('ent:ligar');
	await calma();
	igual(s.publicadas('robux').length, saiu, 'ligar de novo não publica o que é de antes');
	x = await toque(`ent:publicar:${E.entregaSalva(g.id, 'robux', 'PED-DESLIGADA').chave}`);
	igual(s.publicadas('robux').length, saiu + 1, 'mas a equipe pode publicar uma, se quiser');
	mod('entregues/motor').pararEntregues();
}, { errosEsperados: /Central de entregas/ });
