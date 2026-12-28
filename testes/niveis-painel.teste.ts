/* O painel dos Níveis de clientes: quem abre, ligar, o canal dos registros, os cargos, os clientes, reprocessar, o histórico, o teste e a prévia. */
import { MINUTO, andar, cl, cliente, iso, podeTudo, quantas, site } from './apoio/site';
import { BOT_ID, DONO, SRC, botaoDe, botoesDe, cargo, checarModal, checarPainel, client, comoJson, conferir, criarServidor, efemera, esperar, idsDe, igual, membro, menusDe, novoId, ok, privado, textos } from './apoio/discord';
import { PermissionFlagsBits as P } from 'discord.js';

const mod = (x: string) => require(`${SRC}/${x}`);
const D = mod('niveis/dados'), B = mod('niveis/banco'), M = mod('niveis/motor'), C = mod('niveis/clientes'), Canal = mod('niveis/canal');
const { _filasVazias } = mod('logs/registrar');

let n = 0;
const comprar = (u: any, reais: number) => {
	const c = site.clientes.get(u.id) ?? { vinculado: true, sequencia: 0, compras: [] as any[] };
	site.clientes.set(u.id, c);
	c.compras.push({ id: `ord_P${++n}`, pagamento: 'pago', valor_centavos: reais * 100, criada_em: iso(), aprovada_em: iso(), reembolsada_em: null });
};

conferir('níveis de clientes: painel', async () => {
	const g = criarServidor('770000000000000082', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const cAdm = cargo(g, novoId(), 'CEO', 20, P.Administrator), cCuida = cargo(g, novoId(), 'Cuida', 9, 0n), cCuidaCargos = cargo(g, novoId(), 'Cuida e dá cargos', 10, P.ManageRoles);
	mod('permissoes').salvarCargosDaFuncao(g.id, 'niveis', [cCuida.id, cCuidaCargos.id]);
	const chefe = membro(g, novoId(), [cAdm]), cuida = membro(g, novoId(), [cCuida]), comCargos = membro(g, novoId(), [cCuidaCargos]), comum = membro(g, novoId(), []);
	let icones = 990000000000000000n;
	await mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(icones++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);
	const buscar = g.members.fetch;
	g.members.fetch = async (o?: any) => (o?.user ? new Map(o.user.flatMap((id: string) => (g.members.cache.has(id) ? [[id, g.members.cache.get(id)]] : []))) : buscar(o));
	const toque = (id: string, quem: any = chefe, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const tela = (nome: string, r: any): string => {
		checarPainel(nome, r.ultimo);
		igual(r.ultimo.allowedMentions, { parse: [] }, `${nome}: não menciona ninguém`);
		igual(idsDe(r.ultimo).filter((id) => !/^(?:niv:|cfg:inicio$|painel:inicio$|log:ver:niveis$)/.test(id)), [], `${nome}: todos os botões são daqui`);
		return textos(r.ultimo).replace(/\u00a0/g, ' ');
	};
	const config = () => D.lerConfig(g.id);
	const cargoDo = (id: string) => config().niveis.find((x: any) => x.id === id).cargoId;
	site.comPerfil = true;
	B.abrir();

	// ---------- Quem abre ----------
	let x = await toque('cfg:inicio');
	checarPainel('Configurações', x.ultimo);
	ok(x.texto.includes('Níveis de clientes') && !botaoDe(x.ultimo, 'niv:inicio')?.disabled, 'Configurações tem os Níveis de clientes');
	x = await toque('painel:ir:configuracoes', cuida);
	ok(/## .*Níveis de clientes/.test(textos(x.ultimo)), 'quem só cuida deles cai direto neles');
	const alguem = cliente('alguem', g);
	for (const id of ['inicio', 'ligar', 'criarcanal', 'testar', 'previa', 'niveis', 'criarcargos', 'editar:ouro', 'clientes:0', 'historico:0', 'todos', 'atualizar', ...['cliente', 'reprocessar', 'imagem'].map((k) => `${k}:${alguem.id}`)]) {
		const y = await toque(`niv:${id}`, comum);
		ok(!y.modal && /permissão/i.test(y.texto) && !/Cargos dos níveis|Nível do cliente/.test(y.texto), `quem não cuida não usa niv:${id}`, y.texto.slice(0, 200));
	}
	await cl(g, 'cargos', 'niv:cargo:ouro', comum, { efemera: true, values: [cCuida.id] });
	igual(config().niveis.filter((v: any) => v.cargoId), [], 'nem escolhe um cargo');

	// ---------- Desligado, e ligar ----------
	x = await toque('niv:inicio');
	let t = tela('desligado', x);
	ok(/Cargos automáticos\*\* · desligados/.test(t) && /Registros\*\* · nenhum canal/.test(t) && /0 de 7 escolhidos/.test(t) && /falta conectar o site/i.test(t), 'desligado: diz como está e o que falta', t);
	ok(/não liguei: falta conectar o site/i.test(tela('sem o site', await toque('niv:ligar'))) && !config().ativo, 'sem o site, não liga');
	mod('pedidos/dados').receberNesteServidor(g.id);
	x = await toque('niv:ligar');
	t = tela('ligado', x);
	const doCanal = g.channels.cache.find((c: any) => c.name === '🏆・logs-clientes')!;
	ok(config().ativo && doCanal && /Liguei\./.test(t) && t.includes(`<#${doCanal.id}>`) && /Cargos automáticos\*\* · ligados/.test(t) && /nenhum nível tem um cargo/i.test(t), 'ligar cria o 🏆・logs-clientes e diz que faltam os cargos', t);
	const vale = (id: string, o: 'allow' | 'deny') => !!doCanal.permissionOverwrites.cache.get(id)?.[o].has(P.ViewChannel);
	igual([vale(g.id, 'deny'), vale(cCuida.id, 'allow')], [true, true], 'fechado para todos, e aberto para quem cuida');
	privado(doCanal);
	igual(Canal.canalDosRegistros(g)?.id, doCanal.id, 'e os registros vão para ele');
	await toque('niv:criarcanal');
	igual(g.channels.cache.filter((c: any) => /logs-clientes/.test(c.name)).size, 1, 'pedir de novo não cria outro');
	podeTudo(doCanal);
	const registrado = async () => (await esperar(20), await _filasVazias(), doCanal.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n') as string);

	// ---------- Os cargos ----------
	t = tela('cargos', await toque('niv:niveis'));
	ok(/Cliente Bronze\*\* · a partir de R\$ 100,00/.test(t) && /Cliente Diamante\*\* · a partir de R\$ 2\.000,00/.test(t), 'mostra os sete', t);
	x = await cl(g, 'lista', 'niv:nivel', chefe, { efemera: true, values: ['ouro'] });
	ok(/Cliente Ouro/.test(tela('um nível', x)) && !!botaoDe(x.ultimo, 'niv:editar:ouro') && menusDe(x.ultimo)[0].custom_id === 'niv:cargo:ouro', 'abre um');
	const cPronto = cargo(g, novoId(), 'cliente safira', 2, 0n), cAlto = cargo(g, novoId(), 'Sócio', 15, 0n), cPoder = cargo(g, novoId(), 'Moderador', 3, P.BanMembers), cBot = cargo(g, novoId(), 'Outro bot', 4, 0n, true);
	const dar = (nivel: string, id: string | null, quem: any = chefe) => cl(g, 'cargos', `niv:cargo:${nivel}`, quem, { efemera: true, values: id ? [id] : [] });
	for (const [nome, quem, id, erro] of [['sem Gerenciar cargos', cuida, cPronto.id, /Gerenciar cargos/], ['um cargo acima do dele', comCargos, cAlto.id, /abaixo do seu cargo mais alto/], ['um cargo de moderação', chefe, cPoder.id, /permissões de moderação/], ['o cargo de um bot', chefe, cBot.id, /bot ou integração/], ['@everyone', chefe, g.id, /@everyone/]] as const) {
		t = tela(`cargo recusado: ${nome}`, await dar('safira', id, quem));
		ok(erro.test(t) && cargoDo('safira') === null, `recusa ${nome}`, t.slice(0, 400));
	}
	ok(/Gerenciar cargos/.test(tela('criar sem poder', await toque('niv:criarcargos', cuida))) && g.roles.cache.filter((r: any) => /^Cliente /.test(r.name)).size === 0, 'só quem gerencia cargos cria os que faltam');
	t = tela('cargos criados', await toque('niv:criarcargos'));
	const criados = g.roles.cache.filter((r: any) => /^Cliente /.test(r.name));
	igual([config().niveis.every((v: any) => g.roles.cache.has(v.cargoId)), cargoDo('safira'), criados.size, criados.every((r: any) => r.permissions.bitfield === 0n)], [true, cPronto.id, 6, true], 'cria os que faltam, sem permissão nenhuma, e aproveita o que já tem o nome');
	ok(!botaoDe((await toque('niv:niveis')).ultimo, 'niv:criarcargos'), 'sem faltar nenhum, o botão some');
	ok(/já é o cargo de outro nível/.test(tela('cargo repetido', await dar('ouro', cPronto.id))), 'um cargo não serve para dois níveis');
	igual(mod('registro/registro').moduloDeclarado('niveis').cargos(g).map((c: any) => c.ids.length), [1, 1, 1, 1, 1, 1, 1], 'Configurações → Cargos mostra os sete');

	// ---------- Nome e valor ----------
	x = await toque('niv:editar:ouro');
	checarModal('mudar o nível', x.modal);
	const enviar = (id: string, nome: string, minimo: string) => cl(g, 'modal', `niv:editar:${id}`, chefe, { efemera: true, campos: { nome, minimo } });
	const original = structuredClone(config().niveis);
	for (const [nome, minimo, erro] of [['Cliente Rubi', '500', /já existe um nível com esse nome/i], ['Ouro', '250', /maior que o de Cliente Platina/], ['Ouro', '750', /menor que o de Cliente Esmeralda/], ['Ouro', 'muito', /não entendi o valor/i], ['Ouro', '0', /não entendi o valor/i], ['  ', '500', /escreva o nome/i]] as const) {
		t = tela(`nível recusado (${nome}/${minimo})`, await enviar('ouro', nome, minimo));
		ok(erro.test(t), `recusa "${nome}" com "${minimo}"`, t.slice(0, 300));
	}
	igual(config().niveis, original, 'e nada mudou');
	await enviar('ouro', 'Cliente  Ouro Real', 'R$ 499,50');
	igual([config().niveis[2].nome, config().niveis[2].minimo, config().niveis[2].cargoId], ['Cliente Ouro Real', 49_950, original[2].cargoId], 'muda o nome e o valor, e o cargo continua');
	await enviar('ouro', 'Cliente Ouro', '500');
	ok(/Cliente Ouro Real: a partir de/.test((await registrado()).replace(/\u00a0/g, ' ')), 'as mudanças ficam nos registros');
	ok(/esse nível não existe/i.test(tela('nível que não existe', await toque('niv:editar:cobre'))), 'um nível inventado não abre');

	// ---------- Os clientes ----------
	const lorena = cliente('lorena', g), breno = cliente('breno', g);
	comprar(lorena, 600);
	x = await cl(g, 'usuarios', 'niv:escolher', chefe, { efemera: true, values: [lorena.id] });
	t = tela('cliente', x);
	const lor = () => g.members.cache.get(lorena.id);
	ok(/Cliente Ouro/.test(t) && /Total:\*\* R\$ 600,00/.test(t) && t.includes(`<@&${cargoDo('ouro')}>`) && /primeira leitura/.test(t) && lor().roles.cache.has(cargoDo('ouro')), 'escolher a pessoa pergunta ao site, acerta o cargo e mostra o nível', t);
	lor().roles.cache.delete(cargoDo('ouro'));
	lor().roles.cache.set(cargoDo('bronze'), g.roles.cache.get(cargoDo('bronze')));
	t = tela('divergência', await toque(`niv:cliente:${lorena.id}`));
	ok(/o certo é/.test(t) && /Toque em Reprocessar/.test(t), 'um cargo trocado à mão aparece', t);
	let antes = quantas('clientes/perfil');
	x = await toque(`niv:reprocessar:${lorena.id}`);
	ok(/acertei o cargo/.test(tela('reprocessar', x)) && quantas('clientes/perfil') === antes + 1, 'Reprocessar pergunta ao site e corrige');
	igual([lor().roles.cache.has(cargoDo('ouro')), lor().roles.cache.has(cargoDo('bronze'))], [true, false], 'e ela fica só com o certo');
	ok(/Reprocessamento/.test(await registrado()), 'quem pediu fica nos registros');
	ok(/Está tudo certo/.test(tela('reprocessar de novo', await toque(`niv:reprocessar:${lorena.id}`))), 'sem nada errado, diz que está certo');
	x = await cl(g, 'usuarios', 'niv:escolher', chefe, { efemera: true, values: [breno.id] });
	ok(/não está ligado a nenhuma conta/i.test(tela('sem conta', x)) && !!botaoDe(x.ultimo, `niv:imagem:${breno.id}`)?.disabled && !C.verCliente(g.id, breno.id), 'quem não tem conta: diz isso e não guarda nada');
	x = await toque(`niv:imagem:${lorena.id}`);
	ok(efemera(x.adiado) && x.ultimo.files?.[0]?.attachment?.subarray(1, 4).toString('latin1') === 'PNG', 'a imagem do perfil sai só para quem pediu');
	site.fora = true;
	ok(/não consegui conferir/i.test(tela('site fora', await toque(`niv:reprocessar:${lorena.id}`))) && lor().roles.cache.has(cargoDo('ouro')), 'com o site fora, avisa e não mexe no cargo');
	site.fora = false;
	ok(!/Nível do cliente/.test(textos((await toque('niv:cliente:123')).ultimo)), 'um ID torto não abre nada');

	// ---------- Listas e conferir todos ----------
	const muitos = Array.from({ length: 11 }, (_, k) => cliente(`c${k}`, g));
	muitos.forEach((u, k) => comprar(u, 110 + k));
	antes = C.contar(g.id).clientes;
	x = await toque('niv:todos');
	ok(/Vou conferir todos/.test(tela('conferir todos', x)), 'Conferir todos');
	for (let k = 0; k < 5; k++) {
		andar(MINUTO);
		await M.rodadaDosNiveis(client);
	}
	igual([C.contar(g.id).clientes, muitos.every((u) => g.members.cache.get(u.id).roles.cache.has(cargoDo('bronze')))], [12, true], 'acha os que faltavam e dá o cargo de cada um');
	x = await toque('niv:clientes:0');
	t = tela('clientes', x);
	ok(/página 1 de 2/.test(t) && t.indexOf(lorena.id) > 0 && t.indexOf(lorena.id) < t.indexOf(muitos[10].id) && t.indexOf(muitos[10].id) < t.indexOf(muitos[9].id), 'a lista vai de quem gastou mais a quem gastou menos', t);
	ok(/página 2 de 2/.test(tela('última página', await toque('niv:clientes:9'))), 'uma página que não existe vira a última');
	t = tela('histórico', await toque('niv:historico:0'));
	ok(/12 mudanças/.test(t) && /nenhum → \*\*Cliente Bronze\*\*/.test(t), 'o histórico de todos', t);

	// ---------- O teste, a prévia e desligar ----------
	const dmDoChefe: any[] = [];
	chefe.user.send = async (p: any) => (dmDoChefe.push(p), { id: novoId(), channelId: novoId() });
	ok(/Mandei um teste na sua DM/.test(tela('teste', await toque('niv:testar'))), 'testar a DM');
	const teste = textos(dmDoChefe[0]).replace(/\u00a0/g, ' ');
	ok(dmDoChefe.length === 1 && /Teste pedido no painel/.test(teste) && /R\$ 0,00/.test(teste) && botoesDe(dmDoChefe[0]).length === 1 && C.contar(g.id).esperando === 0, 'marcado como teste, com R$ 0,00, sem guardar nada', teste);
	x = await toque('niv:previa');
	ok(efemera(x.adiado) && x.ultimo.files?.length === 1 && /tudo em zero/.test(x.ultimo.content), 'a prévia sai só para quem pediu, em zero');
	x = await toque('niv:ligar');
	ok(!config().ativo && /Desliguei/.test(tela('desligar', x)) && lor().roles.cache.has(cargoDo('ouro')), 'desligar não tira o cargo de ninguém');
	ok(/ligue os cargos automáticos primeiro/i.test(tela('todos desligado', await toque('niv:todos'))), 'desligado, não confere todos');
	g.channels.cache.delete(doCanal.id);
	await toque('niv:ligar');
	g.channels.cache.delete(Canal.canalDosRegistros(g)!.id);
	ok(/falta o canal dos registros/i.test(tela('sem o canal', await toque('niv:inicio'))), 'se o canal for apagado, avisa');
	B.fechar();
	M.pararNiveis();
});
