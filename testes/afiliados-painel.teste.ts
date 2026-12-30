/* O painel dos Afiliados: quem abre, ligar, o canal dos registros, as faixas com os cargos do Discord, as vendas, o teste e a prévia. */
import { ChannelType, MINUTO, andar, cl, cliente, est, podeTudo, site, vender } from './apoio/site';
import { BOT_ID, DONO, SRC, botaoDe, botoesDe, canal, cargo, checarModal, checarPainel, client, comoJson, conferir, criarServidor, efemera, esperar, idsDe, igual, membro, menusDe, novoId, ok, privado, textos } from './apoio/discord';
import { PermissionFlagsBits as P } from 'discord.js';

const mod = (x: string) => require(`${SRC}/${x}`);
const D = mod('afiliados/dados'), B = mod('afiliados/banco'), M = mod('afiliados/motor'), V = mod('afiliados/vendas'), C = mod('afiliados/canal');
const { _filasVazias } = mod('logs/registrar');

conferir('afiliados: painel', async () => {
	const g = criarServidor('770000000000000072', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const permissoes = mod('permissoes');
	const cAdm = cargo(g, novoId(), 'CEO', 20, P.Administrator), cCuida = cargo(g, novoId(), 'Cuida', 9, 0n), cCuidaCargos = cargo(g, novoId(), 'Cuida e dá cargos', 10, P.ManageRoles);
	permissoes.salvarCargosDaFuncao(g.id, 'afiliados', [cCuida.id, cCuidaCargos.id]);
	const chefe = membro(g, novoId(), [cAdm]), cuida = membro(g, novoId(), [cCuida]), comCargos = membro(g, novoId(), [cCuidaCargos]), comum = membro(g, novoId(), []);
	let icones = 990000000000000000n;
	await mod('emojis').sincronizarIcones({ get: async () => ({ items: [] }), post: async (_: string, { body }: any) => ({ id: String(icones++), name: body.name, animated: false }), delete: async () => {} }, BOT_ID);
	mod('pedidos/dados').receberNesteServidor(g.id);
	const toque = (id: string, quem: any = chefe, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const tela = (nome: string, r: any): string => {
		checarPainel(nome, r.ultimo);
		igual(r.ultimo.allowedMentions, { parse: [] }, `${nome}: não menciona ninguém`);
		igual(idsDe(r.ultimo).filter((id) => !/^(?:afl:|saq:inicio$|cfg:inicio$|painel:inicio$|log:ver:afiliados$)/.test(id)), [], `${nome}: todos os botões são daqui`);
		return textos(r.ultimo).replace(/ /g, ' ');
	};
	const config = () => D.lerConfig(g.id);
	B.abrir();

	// ---------- Quem abre ----------
	let x = await toque('cfg:inicio');
	checarPainel('Configurações', x.ultimo);
	ok(x.texto.includes('Afiliados') && !botaoDe(x.ultimo, 'afl:inicio')?.disabled, 'Configurações tem os Afiliados');
	x = await toque('painel:ir:configuracoes', cuida);
	ok(/## .*Afiliados/.test(textos(x.ultimo)), 'quem só cuida dos afiliados cai direto neles');
	for (const id of ['inicio', 'ligar', 'criarcanal', 'testar', 'previa', 'niveis', 'novo', 'editar:prata', 'apagar:prata', 'apagarsim:prata', 'vendas:0', 'repetir', 'atualizar']) {
		const y = await toque(`afl:${id}`, comum);
		ok(!y.modal && /permissão/i.test(y.texto) && !/comissão|Cargos de afiliado/.test(y.texto), `quem não cuida não usa afl:${id}`, y.texto.slice(0, 200));
	}
	const outro = await cl(g, 'cargos', 'afl:cargo:prata', comum, { efemera: true, values: [cCuida.id] });
	ok(/permissão/i.test(outro.texto) && config().niveis.every((n: any) => !n.cargoId), 'nem escolhe um cargo');

	// ---------- Desligado, e ligar ----------
	x = await toque('afl:inicio');
	let t = tela('desligado', x);
	ok(/Notificações\*\* · desligadas/.test(t) && /Registros\*\* · nenhum canal/.test(t) && /Cargos\*\* · 7 faixas, nenhuma com cargo/.test(t) && /Vendas\*\* · nenhuma ainda/.test(t), 'desligado: diz como está', t);
	x = await toque('afl:ligar');
	t = tela('ligado', x);
	const doCanal = g.channels.cache.find((c: any) => c.name === '🏆・logs-afiliados')!;
	ok(config().ativo && doCanal && /Liguei\./.test(t) && t.includes(`<#${doCanal.id}>`) && /Notificações\*\* · ligadas/.test(t), 'ligar cria o 🏆・logs-afiliados', t);
	const vale = (id: string, o: 'allow' | 'deny') => !!doCanal.permissionOverwrites.cache.get(id)?.[o].has(P.ViewChannel);
	igual([vale(g.id, 'deny'), vale(cCuida.id, 'allow')], [true, true], 'fechado para todos, e aberto para quem cuida');
	privado(doCanal);
	igual(C.canalDosRegistros(g)?.id, doCanal.id, 'e os registros vão para ele');
	x = await toque('afl:criarcanal');
	igual(g.channels.cache.filter((c: any) => /logs-afiliados/.test(c.name)).size, 1, 'pedir de novo não cria outro');
	podeTudo(doCanal);
	const registrado = async () => {
		await esperar(20);
		await _filasVazias();
		return doCanal.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n') as string;
	};

	// ---------- As faixas ----------
	x = await toque('afl:niveis');
	t = tela('faixas', x);
	ok(/Afiliado Bronze\*\* · a partir de R\$ 0,00/.test(t) && /Afiliado Lenda\*\* · a partir de R\$ 10\.000\.000,00/.test(t), 'mostra as sete', t);
	const abrir = (id: string, quem: any = chefe) => cl(g, 'lista', 'afl:nivel', quem, { efemera: true, values: [id] });
	x = await abrir('prata');
	t = tela('uma faixa', x);
	ok(/Afiliado Prata/.test(t) && /sem cargo do Discord/.test(t) && !!botaoDe(x.ultimo, 'afl:editar:prata') && menusDe(x.ultimo)[0].custom_id === 'afl:cargo:prata', 'abre uma', t);
	x = await toque('afl:novo');
	checarModal('faixa nova', x.modal);
	const enviar = (id: string, nome: string, minimo: string) => cl(g, 'modal', id, chefe, { efemera: true, campos: { nome, minimo } });
	const naLista = () => config().niveis.map((n: any) => `${n.nome}:${n.minimo / 100}`);
	const originais = naLista();
	for (const [nome, minimo, erro] of [['Afiliado Prata', '7.000', /já existe uma faixa com esse nome/i], ['Outra', '5.000', /já existe uma faixa com esse valor/i], ['Outra', 'muito', /não entendi o valor/i], ['Outra', '-5', /não entendi o valor/i], ['   ', '7.000', /escreva o nome/i]] as const) {
		t = tela(`faixa recusada (${nome}/${minimo})`, await enviar('afl:novo', nome, minimo));
		ok(erro.test(t), `recusa "${nome}" com "${minimo}"`, t.slice(0, 300));
	}
	igual(naLista(), originais, 'e nada mudou');
	x = await enviar('afl:novo', 'Afiliado  Rubi', 'R$ 25.000,50');
	t = tela('faixa criada', x);
	const rubi = config().niveis.find((n: any) => n.nome === 'Afiliado Rubi');
	igual([rubi?.minimo, naLista().indexOf('Afiliado Rubi:25000.5')], [2_500_050, 3], 'cria na ordem do valor');
	x = await toque(`afl:editar:${rubi.id}`);
	checarModal('mudar a faixa', x.modal);
	ok(/25\.000,50/.test(JSON.stringify(x.modal.toJSON())) && /Afiliado Rubi/.test(JSON.stringify(x.modal.toJSON())), 'o formulário vem preenchido');
	await enviar(`afl:editar:${rubi.id}`, 'Afiliado Safira', '60.000');
	igual(config().niveis.find((n: any) => n.id === rubi.id), { id: rubi.id, nome: 'Afiliado Safira', minimo: 6_000_000, cargoId: null }, 'muda o nome e o valor');
	x = await toque(`afl:apagar:${rubi.id}`);
	ok(/Apagar a faixa/.test(tela('apagar?', x)) && config().niveis.length === 8, 'apagar pergunta antes');
	x = await toque(`afl:apagarsim:${rubi.id}`);
	igual([naLista(), /Apaguei a faixa/.test(tela('apagada', x))], [originais, true], 'e só então apaga');
	ok(/essa faixa não existe mais/i.test(tela('faixa que sumiu', await toque(`afl:editar:${rubi.id}`))), 'um botão antigo diz que ela não existe mais');
	for (let k = config().niveis.length; k < 12; k++) await enviar('afl:novo', `Faixa ${k}`, String(200_000 + k));
	ok(/o limite é de 12 faixas/i.test(tela('cheia', await enviar('afl:novo', 'Mais uma', '9'))) && config().niveis.length === 12, 'até 12');
	ok(!!botaoDe((await toque('afl:niveis')).ultimo, 'afl:novo')?.disabled, 'com o botão apagado');
	D.guardarNiveis(g.id, config().niveis.slice(0, 7));

	// ---------- O cargo do Discord ----------
	const cPrata = cargo(g, novoId(), 'Afiliado Prata', 2, 0n), cAlto = cargo(g, novoId(), 'Sócio', 15, 0n), cPoder = cargo(g, novoId(), 'Moderador', 3, P.BanMembers), cBot = cargo(g, novoId(), 'Outro bot', 4, 0n, true);
	const dar = (nivel: string, id: string | null, quem: any = chefe) => cl(g, 'cargos', `afl:cargo:${nivel}`, quem, { efemera: true, values: id ? [id] : [] });
	const do_ = (id: string) => config().niveis.find((n: any) => n.id === id).cargoId;
	for (const [nome, quem, id, erro] of [['sem Gerenciar cargos', cuida, cPrata.id, /Gerenciar cargos/], ['um cargo acima do dele', comCargos, cAlto.id, /abaixo do seu cargo mais alto/], ['um cargo de moderação', chefe, cPoder.id, /permissões de moderação/], ['o cargo de um bot', chefe, cBot.id, /bot ou integração/], ['@everyone', chefe, g.id, /@everyone/]] as const) {
		t = tela(`cargo recusado: ${nome}`, await dar('prata', id, quem));
		ok(erro.test(t) && do_('prata') === null, `recusa ${nome}`, t.slice(0, 400));
	}
	t = tela('cargo escolhido', await dar('prata', cPrata.id, comCargos));
	ok(do_('prata') === cPrata.id && t.includes(`recebe <@&${cPrata.id}>`), 'quem pode dar cargos escolhe', t);
	ok(/já é o cargo de outra faixa/.test(tela('cargo repetido', await dar('ouro', cPrata.id))) && do_('ouro') === null, 'um cargo não serve para duas faixas');
	const declarados = mod('registro/registro').moduloDeclarado('afiliados').cargos(g);
	igual([declarados.length, declarados.find((c: any) => c.id === 'prata').ids], [7, [cPrata.id]], 'Configurações → Cargos mostra as faixas');
	ok(/Quem já tinha/.test(tela('cargo tirado', await dar('prata', null))) && do_('prata') === null, 'tira o cargo e diz que quem já tinha continua');
	await dar('prata', cPrata.id);
	ok(/faixa Afiliado Prata: cargo/.test(await registrado()), 'e as mudanças ficam nos registros');

	// ---------- Uma venda, a lista e as falhas ----------
	const lorena = cliente('lorena', g);
	site.afiliados.set('afi_lorena', { discord_id: lorena.id, nome: 'Lorena', vendas: [] });
	vender('afi_lorena', 600_000, 60_000);
	andar(MINUTO);
	x = await toque('afl:atualizar');
	t = tela('com uma venda', x);
	ok(/Vendas\*\* · 1 de 1 afiliado · R\$ 600,00 em comissões/.test(t) && lorena.chegou.length === 2, 'Atualizar busca na hora', t);
	ok(g.members.cache.get(lorena.id).roles.cache.has(cPrata.id), 'e ela ganha o cargo da faixa');
	const lista = () => toque('afl:vendas:0');
	t = tela('vendas', await lista());
	ok(/R\$ 600,00\*\* de comissão/.test(t) && t.includes(`<@${lorena.id}>`) && /DM enviada/.test(t), 'a venda aparece na lista', t);
	est.fechada.add(lorena.id);
	vender('afi_lorena', 1000, 100);
	andar(MINUTO);
	x = await toque('afl:atualizar');
	ok(/1 DM não chegou/.test(tela('com uma falha', x)) && !!botaoDe(x.ultimo, 'afl:repetir'), 'uma DM que não chegou aparece, com Tentar de novo');
	ok(/a DM não chegou/.test(tela('vendas com falha', await lista())), 'e na lista');
	est.fechada.delete(lorena.id);
	x = await toque('afl:repetir');
	ok(/Tentei 1 DM de novo/.test(tela('tentar de novo', x)) && lorena.chegou.length === 3 && !botaoDe(x.ultimo, 'afl:repetir'), 'tentar de novo manda');
	ok(/Não há DM/.test(tela('nada para tentar', await toque('afl:repetir'))), 'sem falha, diz que não há');
	for (let k = 0; k < 8; k++) vender('afi_lorena', 1000, 100, { em: Date.now() - k * 1000 });
	andar(MINUTO);
	await M.rodadaDosAfiliados(client);
	x = await lista();
	ok(/página 1 de 2/.test(tela('primeira página', x)) && botaoDe(x.ultimo, 'afl:vendas:1') && botaoDe(x.ultimo, 'afl:vendas:-1')?.disabled, 'com mais de 8, tem páginas');
	ok(/página 2 de 2/.test(tela('segunda página', await toque('afl:vendas:9'))), 'uma página que não existe vira a última');

	// ---------- O teste e a prévia ----------
	const quantasVendas = V.totalDeVendas(g.id);
	const dmDoChefe: any[] = [];
	chefe.user.send = async (p: any) => (dmDoChefe.push(p), { id: novoId(), channelId: novoId() });
	ok(/Mandei um teste na sua DM/.test(tela('teste', await toque('afl:testar'))), 'testar a DM');
	const teste = textos(dmDoChefe[0]).replace(/ /g, ' ');
	ok(dmDoChefe.length === 1 && /Teste pedido no painel/.test(teste) && /R\$ 0,00/.test(teste) && botoesDe(dmDoChefe[0]).length === 2, 'marcado como teste, com R$ 0,00', teste);
	checarPainel('DM de teste', dmDoChefe[0], { emojiDoUsuario: true });
	igual(V.totalDeVendas(g.id), quantasVendas, 'sem guardar nada');
	x = await toque('afl:previa');
	ok(efemera(x.adiado) && x.ultimo.files?.[0]?.attachment?.subarray(1, 4).toString('latin1') === 'PNG' && /tudo em zero/.test(textos(x.ultimo)), 'a prévia sai só para quem pediu, em zero');

	// ---------- A lista do site ----------
	site.niveisDeAfiliado = [{ id: 'n1', nome: 'Afiliado Prata', minimo_centavos: 0 }];
	vender('afi_lorena', 1000, 100);
	andar(MINUTO);
	await M.rodadaDosAfiliados(client);
	x = await toque('afl:niveis');
	t = tela('lista do site', x);
	ok(/Esta lista vem do site/.test(t) && !botaoDe(x.ultimo, 'afl:novo') && t.includes(`<@&${cPrata.id}>`), 'com a lista do site, não cria faixa, e o cargo continua', t);
	x = await abrir('n1');
	igual(idsDe(x.ultimo).filter((id) => /editar|apagar/.test(id)), [], 'nem muda ou apaga');
	ok(/a lista agora vem do site/i.test(tela('salvar na lista do site', await enviar('afl:editar:n1', 'X', '5'))) && config().niveis[0].nome === 'Afiliado Prata', 'nem por um formulário aberto antes');
	await toque('afl:apagarsim:n1');
	igual(config().niveis.length, 1, 'nem por um botão antigo');
	site.niveisDeAfiliado = null;

	// ---------- Desligar, e o site com problema ----------
	x = await toque('afl:ligar');
	ok(!config().ativo && /Desliguei/.test(tela('desligar', x)), 'desligar');
	ok(/ligue as notificações primeiro/i.test(tela('repetir desligado', await toque('afl:repetir'))), 'desligado, não manda de novo');
	site.semFila = 'afiliados';
	andar(11 * MINUTO);
	x = await toque('afl:ligar');
	t = tela('sem a rota', x);
	ok(/o site ainda não manda as vendas dos afiliados/.test(t), 'enquanto o site não tiver as rotas, o painel diz', t);
	site.semFila = '';
	g.channels.cache.delete(doCanal.id);
	ok(/falta o canal dos registros/i.test(tela('sem o canal', await toque('afl:inicio'))), 'se o canal for apagado, avisa');
	M.pararAfiliados();
});
