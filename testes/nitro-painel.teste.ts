/* A fila de Nitro para a equipe: o painel e os ajustes, quem usa o quê, a fila e o histórico em páginas, o /nitro e o que os outros módulos sabem dela. */
import { ChannelType, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { OUTRO, SRC, banco, botaoDe, botoesDe, campoDoModal, cargo, checarModal, checarPainel, client, conferir, efemera, escrever, idsDe, igual, membro, menusDe, novoId, ok, textos } from './apoio/discord';
import { NITRO, calma, canaisDosPedidos, canalDe, cartoes, comprar, escreve, loja, mod, mudarNoSite, pode, relogio, ver, volta } from './apoio/nitro';
import { DIA, HORA, andar, cl, iso, quantas, site } from './apoio/site';

const { contar, historicoDe, procurar } = mod('filas/pedidos');
const { mudar } = mod('filas/acoes');
const { lerConfig, mudarConfig } = mod('filas/dados');
const { resumoDaFila, problemasDaFila } = mod('filas/painel');
const EMOJI = { emojiDoUsuario: true };

conferir('fila de Nitro: painel', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await loja('810000000000000005', { ligar: false });
	const { cliente, outroCliente, entregador, gerente, admin } = pessoas;
	const estranho = membro(g, OUTRO, [cargos.membro]);
	mudarConfig(NITRO, g.id, (c: any) => void (c.entregadores = []));
	const abrir = (quem: any) => cl(g, 'botao', 'nitro:inicio', quem, { efemera: true });

	// ---------- Quem abre os ajustes ----------
	let x = await cl(g, 'botao', 'painel:inicio', admin, { efemera: true });
	checarPainel('Painel de Controle', x.ultimo, EMOJI);
	ok(x.texto.includes('**Fila de Nitro** · desligada') && botaoDe(x.ultimo, 'painel:ir:nitro')?.disabled !== true, 'o /painel mostra a fila', x.texto.slice(0, 300));
	x = await cl(g, 'botao', 'painel:ir:nitro', gerente, { efemera: true });
	ok(/FILA DE ENTREGAS DO NITRO/.test(x.texto), 'quem tem a função abre pelo /painel');
	for (const [nome, quem] of Object.entries({ entregador, cliente, estranho }))
		for (const id of ['nitro:inicio', 'nitro:ligar', 'nitro:ajustes', 'nitro:textos', 'nitro:padrao', 'nitro:testar', 'nitro:atualizar', 'painel:ir:nitro']) {
			const y = await cl(g, 'botao', id, quem, { efemera: true });
			ok(!y.modal && /não tem permissão|sem permissão|permissão/i.test(y.texto) && !/FILA DE ENTREGAS/.test(y.texto), `${nome} não usa ${id}`, y.texto.slice(0, 200));
		}
	igual([lerConfig(NITRO, g.id).ativo, (await cl(g, 'cargos', 'nitro:cargos', entregador, { efemera: true, values: [cargos.membro.id] }), lerConfig(NITRO, g.id).entregadores)], [false, []], 'e nada mudou');

	// ---------- Desligada ----------
	x = await abrir(admin);
	checarPainel('Fila de Nitro (desligada)', x.ultimo, EMOJI);
	ok(/desligada: os pedidos novos esperam no site/.test(x.texto) && /nenhum cargo de entregador escolhido/i.test(x.texto) && x.texto.includes('**📂 FILA DE ESPERA**, que eu crio sozinho'), 'diz o que falta', x.texto);
	igual(botaoDe(x.ultimo, 'nitro:ligar').label, 'Ligar', 'o botão de ligar');

	// ---------- Ligar ----------
	const p0 = comprar(cliente.id);
	const permissoes = g.members.me.roles.botRole.permissions;
	g.members.me.roles.botRole.permissions = new PermissionsBitField(permissoes.bitfield & ~P.ManageRoles);
	x = await cl(g, 'botao', 'nitro:ligar', admin, { efemera: true });
	ok(/Não liguei: falta ao bot a permissão Gerenciar cargos/.test(x.texto) && !lerConfig(NITRO, g.id).ativo, 'sem uma permissão, não liga, e diz qual', x.texto);
	g.members.me.roles.botRole.permissions = permissoes;
	x = await cl(g, 'botao', 'nitro:ligar', admin, { efemera: true });
	ok(/Liguei/.test(x.texto) && /Escolha os cargos dos entregadores/.test(x.texto) && !!canalDe(g, p0), 'liga, e os pedidos que esperavam entram na hora', x.texto);
	checarPainel('Fila de Nitro (ligada)', x.ultimo, EMOJI);
	const { desde } = lerConfig(NITRO, g.id);
	ok(Math.abs(desde - Date.now()) < 5000 && botaoDe(x.ultimo, 'nitro:ligar').label === 'Desligar', 'guarda quando foi ligada');
	igual(pode(canalDe(g, p0), entregador, 'ViewChannel'), [false], 'sem o cargo escolhido, o entregador não vê nada');

	// ---------- Os entregadores ----------
	const doBot = cargo(g, novoId(), 'Outro bot', 15, 0n, true);
	x = await cl(g, 'cargos', 'nitro:cargos', gerente, { efemera: true, values: [cargos.entregador.id, g.id, doBot.id] });
	igual(lerConfig(NITRO, g.id).entregadores, [cargos.entregador.id], '@everyone e o cargo de um bot ficam de fora');
	ok(/Deixei de fora 2 cargos que não servem/.test(x.texto) && x.texto.includes(`<@&${cargos.entregador.id}> entrega os pedidos`), 'e a tela conta', x.texto);
	await relogio();
	igual([pode(canalDe(g, p0), entregador, 'ViewChannel', 'SendMessages', 'ManageMessages'), pode(canalDe(g, p0), cliente, 'ManageMessages')], [[true, true, true], [false]], 'os canais já abertos mudam na próxima volta');
	const segundo = cargo(g, novoId(), 'Entregador 2', 18, 0n);
	await cl(g, 'cargos', 'nitro:cargos', gerente, { efemera: true, values: [cargos.entregador.id, segundo.id] });
	const novato = membro(g, novoId(), [segundo]);
	await relogio();
	igual(pode(canalDe(g, p0), novato, 'ViewChannel'), [true], 'mais de um cargo pode entregar');
	await cl(g, 'cargos', 'nitro:cargos', gerente, { efemera: true, values: [cargos.entregador.id] });
	await relogio();
	igual([pode(canalDe(g, p0), novato, 'ViewChannel'), canalDe(g, p0).permissionOverwrites.cache.has(segundo.id)], [[false], false], 'quem sai da lista para de ver');
	ok(/[Ss]ó os entregadores/.test((await cl(g, 'botao', `ntr:status:${p0}`, novato, { channelId: canalDe(g, p0).id })).texto), 'e de usar os botões');
	// @everyone nunca vale, nem gravado por outro caminho (um backup, por exemplo)
	{
		const { cargosDosEntregadores, cargosQueVeem } = mod('filas/equipe');
		mudarConfig(NITRO, g.id, (c: any) => void c.entregadores.push(g.id));
		mod('permissoes').salvarCargosDaFuncao(g.id, 'nitro', [cargos.gerente.id, g.id]);
		igual([cargosDosEntregadores(NITRO, g), cargosQueVeem(NITRO, g).includes(g.id)], [[cargos.entregador.id], false], '@everyone não vira entregador nem vê os canais');
		mod('permissoes').salvarCargosDaFuncao(g.id, 'nitro', [cargos.gerente.id]);
		mudarConfig(NITRO, g.id, (c: any) => void (c.entregadores = [cargos.entregador.id]));
	}
	// O cargo apagado do servidor não conta
	const temporario = cargo(g, novoId(), 'Temporário', 17, 0n);
	mudarConfig(NITRO, g.id, (c: any) => void c.entregadores.push(temporario.id));
	g.roles.cache.delete(temporario.id);
	x = await abrir(admin);
	igual([x.texto.includes(temporario.id), problemasDaFila(NITRO, g)], [false, []], 'um cargo que não existe mais é ignorado');
	ok((await registros()).some((r) => r.includes('entregadores:') && r.includes(`<@${gerente.id}>`)) && (await registros()).some((r) => r.includes('fila ligada') && r.includes(`<@${admin.id}>`)), 'os registros dizem quem mudou o quê');

	// ---------- Configurações → Cargos e Canais ----------
	x = await cl(g, 'cargos', 'cfg:dep:cargos:nitro:0:entregadores', admin, { efemera: true, values: [cargos.entregador.id, segundo.id] });
	igual(lerConfig(NITRO, g.id).entregadores.filter((id: string) => g.roles.cache.has(id)), [cargos.entregador.id, segundo.id], 'os mesmos cargos mudam por Configurações → Cargos');
	await cl(g, 'cargos', 'nitro:cargos', admin, { efemera: true, values: [cargos.entregador.id] });
	const pendentes = canalDe(g, p0).parent;
	for (const [dep, campo] of [['pendentes', 'categoriaId'], ['finalizados', 'arquivoId']] as const) {
		await cl(g, 'canais', `cfg:dep:canais:nitro:0:${dep}`, admin, { efemera: true, values: [pendentes.id] });
		igual(lerConfig(NITRO, g.id)[campo], pendentes.id, `a categoria dos ${dep} também`);
		await cl(g, 'canais', `cfg:dep:canais:nitro:0:${dep}`, admin, { efemera: true, values: [] });
		igual(lerConfig(NITRO, g.id)[campo], null, `e volta a ser automática (${dep})`);
	}
	await cl(g, 'canais', 'cfg:dep:canais:nitro:0:pendentes', cliente, { efemera: true, values: [pendentes.id] });
	igual(lerConfig(NITRO, g.id).categoriaId, null, 'o cliente não mexe nelas');

	// ---------- Ajustes ----------
	x = await cl(g, 'botao', 'nitro:ajustes', gerente, { efemera: true });
	checarModal('Ajustes da fila', x.modal);
	igual([campoDoModal(x.modal, 'espera'), campoDoModal(x.modal, 'apagar'), campoDoModal(x.modal, 'marcar'), campoDoModal(x.modal, 'assumir')], ['0', '0', false, true], 'o formulário mostra o que está valendo');
	const salvar = (campos: any) => cl(g, 'modal', 'nitro:ajustes', gerente, { efemera: true, campos: { espera: '0', apagar: '0', marcar: false, assumir: true, ...campos } });
	const era = JSON.stringify(lerConfig(NITRO, g.id));
	for (const [campos, motivo] of [[{ espera: '-1' }, 'os minutos vão de 0 a 10.080'], [{ espera: '10081' }, 'os minutos'], [{ espera: 'dez' }, 'os minutos'], [{ espera: '1,5' }, 'os minutos'], [{ apagar: '366' }, 'os dias vão de 0 a 365'], [{ apagar: '' }, 'os dias']] as const) {
		x = await salvar(campos);
		ok(x.texto.includes(motivo) && JSON.stringify(lerConfig(NITRO, g.id)) === era, `não aceita ${JSON.stringify(campos)}`, x.texto.slice(0, 300));
	}
	x = await salvar({ espera: '15', apagar: '30', marcar: true, assumir: false });
	const c = lerConfig(NITRO, g.id);
	igual([c.espera, c.apagarDepois, c.marcar, c.assumirAoEscrever], [15, 30, true, false], 'salva');
	ok(/Arquivar · 15 minutos depois · os arquivados somem em 30 dias/.test(x.texto) && /marcados em cada pedido novo/.test(x.texto), 'e o painel mostra', x.texto);
	for (const [depois, texto] of [['esconder', /Arquivar e tirar o cliente · 15 minutos depois/], ['manter', /\*\*Depois da entrega\*\* · Deixar como está\\n/], ['apagar', /\*\*Depois da entrega\*\* · Apagar o canal · 15 minutos depois\\n/], ['arquivar', /Arquivar · 15 minutos/]] as const) {
		x = await cl(g, 'lista', 'nitro:depois', gerente, { efemera: true, values: [depois] });
		ok(lerConfig(NITRO, g.id).depois === depois && texto.test(x.texto), `depois da entrega: ${depois}`, x.texto.slice(0, 900));
	}
	await cl(g, 'lista', 'nitro:depois', gerente, { efemera: true, values: ['constructor'] });
	igual(lerConfig(NITRO, g.id).depois, 'arquivar', 'um valor que não existe é ignorado');

	// ---------- Marcar os entregadores ----------
	const p1 = comprar(outroCliente.id);
	await volta();
	const c1 = canalDe(g, p1);
	igual([c1.mensagens.length, c1.mensagens[1].p.allowedMentions, textos(c1.mensagens[1].p).includes(`<@&${cargos.entregador.id}> Pedido novo na fila.`)], [2, { parse: [], roles: [cargos.entregador.id] }, true], 'com o ajuste ligado, os entregadores são marcados no pedido novo');
	mudar(NITRO, g, p1, 'em_entrega', entregador);
	await calma();
	igual(c1.mensagens.length, 2, 'e só nele');
	await escreve(canalDe(g, p0), entregador, 'oi');
	igual(ver(g, p0).situacao, 'aguardando', 'sem "assumir ao escrever", o pedido não muda');
	await salvar({});

	// ---------- Textos e cor ----------
	x = await cl(g, 'botao', 'nitro:textos', gerente, { efemera: true });
	checarModal('Textos e cor', x.modal);
	igual([campoDoModal(x.modal, 'topo'), campoDoModal(x.modal, 'cor') || ''], [NITRO.textos.topo, ''], 'começa com os textos do padrão, e sem cor');
	const textosNovos = { topo: 'Oi {cliente}! {pedido} · {produto} @everyone', titulo: 'Compra aprovada', entrega: 'Já vamos.\n\nObrigado!', fim: NITRO.textos.fim, cor: '#8b5cf6' };
	x = await cl(g, 'modal', 'nitro:textos', gerente, { efemera: true, campos: { ...textosNovos, cor: 'roxo' } });
	ok(/a cor vai em hexadecimal/.test(x.texto) && !Object.keys(lerConfig(NITRO, g.id).textos).length, 'uma cor errada não salva nada');
	x = await cl(g, 'modal', 'nitro:textos', gerente, { efemera: true, campos: textosNovos });
	ok(/2 canais abertos mudam em instantes/.test(x.texto) && Object.keys(lerConfig(NITRO, g.id).textos).sort().join() === 'entrega,titulo,topo', 'salva só o que mudou', [x.texto.slice(0, 300), lerConfig(NITRO, g.id).textos]);
	const mensagens = canalDe(g, p0).mensagens.length;
	await relogio();
	const m0 = cartoes(canalDe(g, p0))[0];
	ok(textos(m0.p).startsWith(`Oi <@${cliente.id}>! #${p0} · 1x DISCORD NITRO - 1 MÊS @everyone`) && /### Compra aprovada/.test(textos(m0.p)) && textos(m0.p).endsWith('-# Já vamos.\n-# Obrigado!') && m0.p.components[1].toJSON().accent_color === 0x8b5cf6, 'os canais abertos mostram os textos novos', textos(m0.p));
	igual([m0.p.allowedMentions, canalDe(g, p0).mensagens.length], [{ parse: [] }, mensagens], 'editando a mesma mensagem, sem marcar ninguém');
	const comTextos = (await abrir(gerente)).ultimo;
	ok(!!botaoDe(comTextos, 'nitro:padrao'), 'aparece o botão de voltar ao padrão');
	igual(idsDe({ components: [comTextos.components.at(-1)] }), ['nitro:ajustes', 'nitro:textos', 'nitro:padrao', 'log:ver:nitro', 'painel:inicio'], 'na mesma linha dos outros: esta fila não faz perguntas ao cliente');
	x = await cl(g, 'botao', 'nitro:padrao', gerente, { efemera: true });
	await relogio();
	ok(textos(m0.p).includes(NITRO.textos.topo.replace('{cliente}', `<@${cliente.id}>`)) && !botaoDe(x.ultimo, 'nitro:padrao') && lerConfig(NITRO, g.id).cor === null && m0.p.components[1].toJSON().accent_color === undefined, 'que volta tudo, e a linha do lado some');
	await cl(g, 'modal', 'nitro:textos', gerente, { efemera: true, campos: { ...textosNovos, cor: '#8b5cf6' } });
	await cl(g, 'modal', 'nitro:textos', gerente, { efemera: true, campos: { ...textosNovos, cor: '  ' } });
	await relogio();
	igual([lerConfig(NITRO, g.id).cor, m0.p.components[1].toJSON().accent_color], [null, undefined], 'apagar a cor também tira a linha');
	await cl(g, 'botao', 'nitro:padrao', gerente, { efemera: true });
	await relogio();

	// ---------- A fila em páginas ----------
	mudar(NITRO, g, p0, 'entregue', entregador);
	mudar(NITRO, g, p1, 'cancelado', entregador, 'teste');
	await calma();
	const ids: string[] = [];
	for (let k = 0; k < 10; k++) ids.push(comprar(cliente.id, { cliente: { nome: `Cliente ${k} **x**` }, pedido: { aprovado_em: iso(Date.now() - (10 - k) * HORA) } }));
	await volta();
	mudar(NITRO, g, ids[1], 'em_atendimento', entregador);
	mudar(NITRO, g, ids[2], 'em_entrega', entregador);
	mudar(NITRO, g, ids[3], 'problema', entregador, 'link **vencido**');
	await calma();
	x = await cl(g, 'botao', 'ntr:fila:fila:0', entregador, { efemera: true });
	checarPainel('Fila, página 1', x.ultimo, EMOJI);
	const curto = (id: string) => mod('filas/pedidos').idCurto({ fila: NITRO, id });
	const naOrdem = (t: string, lista: string[]) => lista.map((id) => t.indexOf(`**${curto(id)}**`)).every((n, k, l) => n > 0 && (!k || l[k - 1] < n));
	ok(naOrdem(x.texto, ids.slice(0, 8)) && !x.texto.includes(`**${curto(ids[8])}**`) && x.texto.includes(`**1º** 🟡 **${curto(ids[0])}**`), 'do que espera há mais tempo para o mais novo, com o lugar na fila', x.texto.slice(0, 1200));
	ok(/Aguardando entrega: \*\*7\*\*/.test(x.texto) && /Em andamento: \*\*2\*\*/.test(x.texto) && /Com problema: \*\*1\*\*/.test(x.texto) && /Entregues: \*\*1\*\*/.test(x.texto) && /Cancelados: \*\*1\*\*/.test(x.texto) && /O pedido mais antigo espera há 10 horas/.test(x.texto), 'os números de cada situação e o mais antigo', x.texto.slice(0, 500));
	ok(/espera há 10 horas/.test(x.texto) && /espera há 3 horas/.test(x.texto), 'há quanto tempo cada um espera');
	igual([botaoDe(x.ultimo, 'ntr:fila:fila:-1').disabled, botaoDe(x.ultimo, 'ntr:fila:fila:1').disabled ?? false], [true, false], 'as setas');
	igual(idsDe(x.ultimo).includes('nitro:inicio'), false, 'o entregador não vê os ajustes');
	ok(idsDe((await cl(g, 'botao', 'ntr:fila:fila:0', gerente, { efemera: true })).ultimo).includes('nitro:inicio'), 'quem cuida da fila vê');
	x = await cl(g, 'botao', 'ntr:fila:fila:1', entregador, { efemera: true });
	ok(naOrdem(x.texto, ids.slice(8)) && x.texto.includes(`**9º** 🟡 **${curto(ids[8])}**`) && botaoDe(x.ultimo, 'ntr:fila:fila:2').disabled, 'a segunda página continua a contagem', x.texto.slice(0, 900));
	for (const [pagina, vale] of [['99', '9º'], ['-5', '1º'], ['x', '1º']] as const) ok((await cl(g, 'botao', `ntr:fila:fila:${pagina}`, entregador, { efemera: true })).texto.includes(`**${vale}**`), `uma página que não existe (${pagina}) mostra a mais perto`);
	const filtro = async (f: string) => (await cl(g, 'lista', 'ntr:filtro', entregador, { efemera: true, values: [f] })).texto;
	const quais = (t: string) => [p0, p1, ...ids].filter((id) => t.includes(`**${curto(id)}**`));
	igual([quais(await filtro('andamento')), quais(await filtro('problema')), quais(await filtro('entregues')), quais(await filtro('cancelados')), quais(await filtro('aguardando')).length], [[ids[1], ids[2]], [ids[3]], [p0], [p1], 7], 'os filtros');
	ok(/link|Todos os pendentes/.test(await filtro('constructor')), 'um filtro que não existe mostra todos');
	x = await cl(g, 'lista', 'ntr:abrir', entregador, { efemera: true, values: [ids[3]] });
	checarPainel('Pedido com problema', x.ultimo, EMOJI);
	ok(x.texto.includes(curto(ids[3])) && /Problema na entrega: link/.test(x.texto) && !x.texto.includes(': link **vencido**'), 'o menu abre o pedido, com o motivo sem formatação', x.texto.slice(0, 700));
	x = await cl(g, 'lista', 'ntr:abrir', entregador, { efemera: true, values: ['AM_nao-existe'] });
	ok(/não está mais guardado/.test(x.texto), 'um pedido que não existe não dá erro');

	// ---------- O histórico ----------
	for (let k = 0; k < 10; k++) mod('filas/pedidos').anotar(ver(g, ids[0]), 'situacao', `passo ${k}`, entregador.id);
	x = await cl(g, 'botao', `ntr:hist:${ids[0]}:0`, entregador, { efemera: true });
	checarPainel('Histórico', x.ultimo, EMOJI);
	ok(x.texto.includes('passo 9') && x.texto.includes('passo 2') && !x.texto.includes('passo 1\\n') && x.texto.includes(`<@${entregador.id}>`), 'do mais novo para o mais velho, com quem fez');
	x = await cl(g, 'botao', `ntr:hist:${ids[0]}:1`, entregador, { efemera: true });
	ok(x.texto.includes('passo 1') && x.texto.includes('Pagamento aprovado: o site mandou o pedido') && botoesDe(x.ultimo)[1].disabled, 'até a chegada do pedido', x.texto.slice(0, 900));

	// ---------- A média dos últimos 30 dias ----------
	igual(contar(NITRO, g.id).recentes, 1, 'uma entrega nos últimos 30 dias');
	andar(31 * DIA);
	igual([contar(NITRO, g.id).recentes, contar(NITRO, g.id).media, contar(NITRO, g.id).entregue], [0, null, 1], 'a antiga sai da média, mas continua contada');

	// ---------- /nitro ----------
	const comando = (quem: any, pedido?: string, channelId?: string) => cl(g, 'comando', '', quem, { commandName: 'nitro', opcoes: { pedido }, channelId });
	x = await comando(cliente);
	ok(efemera(x.respostas[0]) && /só os entregadores do Nitro/i.test(x.texto) && !/FILA/.test(x.texto), 'o cliente não usa o /nitro', x.texto);
	await comando(membro(g, novoId(), [cargos.membro]));
	ok((await registros()).some((r) => r.includes('Tentou usar') && r.includes('`/nitro`')), 'e a tentativa fica nos registros');
	x = await comando(entregador);
	ok(efemera(x.respostas[0]) && /FILA DE ENTREGAS DO NITRO/.test(x.texto), 'o entregador abre a fila, só para ele');
	x = await comando(entregador, undefined, canalDe(g, ids[4]).id);
	ok(x.texto.includes(`Pedido ${curto(ids[4])}`), 'dentro do canal de um pedido, abre o pedido');
	for (const termo of [ids[5], `#${ids[5]}`, curto(ids[5]), curto(ids[5]).toLowerCase(), curto(ids[5]).slice(3)]) {
		x = await comando(entregador, termo);
		ok(x.texto.includes(`Pedido ${curto(ids[5])}`), `acha pelo ID: ${termo}`, x.texto.slice(0, 200));
	}
	x = await comando(entregador, '-4000-');
	checarPainel('Busca com muitos resultados', x.ultimo, EMOJI);
	ok(/achei \d+ pedidos, e mostro 8/i.test(x.texto) && /Resultado da busca/.test(x.texto) && botoesDe(x.ultimo)[1].disabled, 'muitos resultados: mostra os primeiros e avisa', x.texto.slice(0, 500));
	for (const termo of ['nada-disso', '%%%', "x' OR 1=1", 'ab', '___']) {
		x = await comando(entregador, termo);
		ok(/não achei nenhum pedido/i.test(x.texto), `não acha: ${termo}`, x.texto.slice(0, 300));
	}
	const respostas: any[] = [];
	const auto = async (quem: any, foco: string) => {
		await mod('filas/comando').comandoDaFila(NITRO).autocompletar({ guild: g, guildId: g.id, member: quem, memberPermissions: quem.permissions, options: { getFocused: () => foco }, respond: async (r: any) => void respostas.push(r) });
		return respostas.at(-1);
	};
	igual((await auto(entregador, '')).map((r: any) => r.value), ids, 'sem escrever nada, sugere a fila na ordem');
	igual((await auto(entregador, curto(ids[7]))).map((r: any) => r.value), [ids[7]], 'escrevendo, acha');
	ok((await auto(entregador, '-4000-')).every((r: any) => r.name.length <= 100 && r.value.length <= 100) && respostas.at(-1).length <= 25, 'dentro dos limites do Discord');
	igual(await auto(cliente, ''), [], 'o cliente não descobre os pedidos dos outros pelas sugestões');
	igual(procurar(NITRO, g.id, `${'a'.repeat(61)}`), [], 'um texto longo demais não procura nada');

	// ---------- Desligar ----------
	x = await cl(g, 'botao', 'nitro:ligar', gerente, { efemera: true });
	ok(/Desliguei/.test(x.texto) && !lerConfig(NITRO, g.id).ativo, 'desliga');
	igual(resumoDaFila(NITRO, g.id), 'desligada, com 10 pedidos na fila', 'o resumo lembra dos pendentes');
	const pedidas = quantas('nitro/eventos/pegar');
	comprar(cliente.id);
	mudarNoSite(ids[0], cliente.id, 2, { tipo: 'NITRO_ORDER_CANCELLED', pedido: { pagamento: 'cancelado' } });
	mudar(NITRO, g, ids[9], 'entregue', entregador);
	await volta();
	igual([quantas('nitro/eventos/pegar'), ver(g, ids[9]).situacao, canalDe(g, ids[9]).parent.name, site.mudancasDe.nitro.at(-1)!.pedido_id], [pedidas, 'entregue', '📁 PEDIDOS FINALIZADOS', ids[9]], 'desligada, os pedidos abertos continuam até o fim, e nada novo entra');
	x = await cl(g, 'botao', 'nitro:ligar', gerente, { efemera: true });
	igual([lerConfig(NITRO, g.id).desde, ver(g, ids[0]).situacao], [desde, 'cancelado'], 'ligar de novo busca o que esperou, e lembra de quando começou');

	// ---------- Os outros módulos ----------
	// Moderação: o entregador manda links do Nitro no canal do pedido
	{
		const { aoMensagemModeracao, aoEditarMensagem, padraoModeracao } = require(`${SRC}/protecao/moderacao`);
		const cfg = padraoModeracao();
		cfg.convites.ativo = true;
		cfg.selfbot.ativo = true;
		banco.salvarModulo(g.id, 'moderacao', cfg);
		const apagadas: string[] = [];
		client.rest.delete = async (rota: string) => void apagadas.push(rota.split('/').at(-1)!);
		client.fetchInvite = async () => ({ guild: { id: '999999999999999999' } });
		const manda = async (canal: any, quem: any, texto: string) => {
			const m = await escrever(canal, quem, texto, { semEvento: true });
			return { m, apagou: await aoMensagemModeracao(m) };
		};
		const pedido = canalDe(g, ids[5]);
		const geral = await g.channels.create({ name: 'geral', type: ChannelType.GuildText });
		igual([(await manda(pedido, entregador, 'discord.gg/fora')).apagou, (await manda(geral, entregador, 'discord.gg/fora')).apagou, (await manda(pedido, cliente, 'discord.gg/fora')).apagou], [false, true, true], 'nos canais dos pedidos, a moderação deixa o entregador trabalhar; fora deles, e para o cliente, continua igual');
		ok(!(await manda(geral, cliente, 'https://promos.discord.gg/AbCdEf')).apagou && (await manda(geral, cliente, 'https://discord.gg/AbCdEf')).apagou, 'um presente de Nitro (promos.discord.gg) não é um convite');
		const { m } = await manda(pedido, entregador, 'oi');
		m.content = 'discord.gg/fora';
		await aoEditarMensagem(m);
		ok(!apagadas.includes(m.id), 'editando também');
	}
	// Backup: os canais dos pedidos são passageiros
	{
		const passageiros: Set<string> = require(`${SRC}/backup/dados`).canaisDosTickets(banco.dadosDoServidor(g.id));
		const abertos = canaisDosPedidos(g).map((y: any) => y.id);
		igual([abertos.length > 5, abertos.filter((id) => !passageiros.has(id))], [true, []], 'o backup sabe que os canais dos pedidos vêm e vão');
	}
	// Registros e diagnóstico
	{
		const { moduloDeclarado } = require(`${SRC}/registro/registro`);
		const m = moduloDeclarado('nitro');
		igual([m.problemas(g), m.funcao, m.logs.length], [[], 'nitro', 8], 'sem problemas, o diagnóstico fica limpo');
		const permissoesDeAntes = g.members.me.roles.botRole.permissions;
		g.members.me.roles.botRole.permissions = new PermissionsBitField(permissoesDeAntes.bitfield & ~P.ManageChannels);
		ok(m.problemas(g).some((t: string) => /Gerenciar canais/.test(t)), 'e conta quando falta uma permissão');
		x = await abrir(admin);
		ok(/Falta ao bot a permissão Gerenciar canais/.test(x.texto), 'o painel também');
		g.members.me.roles.botRole.permissions = permissoesDeAntes;
		x = await cl(g, 'botao', 'log:ver:nitro', admin, { efemera: true });
		ok(/Registros de Fila de Nitro/.test(x.texto), 'o botão dos registros abre os do módulo', x.texto.slice(0, 200));
	}
	// Muitos canais no servidor
	{
		const falsos = Array.from({ length: 450 - g.channels.cache.size }, () => novoId());
		for (const id of falsos) g.channels.cache.set(id, { id, type: ChannelType.GuildVoice, name: 'x', children: { cache: new Map() } });
		x = await abrir(admin);
		ok(/O servidor tem 450 dos 500 canais/.test(x.texto), 'perto do limite de canais, o painel avisa', x.texto.slice(0, 900));
		for (const id of falsos) g.channels.cache.delete(id);
	}
	// O banco não abre
	{
		mod('filas/banco').bancoDa(NITRO).fechar();
		x = await abrir(admin);
		checarPainel('Fila de Nitro (sem o banco)', x.ultimo, EMOJI);
		ok(/O banco dos pedidos não abriu/.test(x.texto) && resumoDaFila(NITRO, g.id) === 'parada: o banco não abriu', 'o painel abre e diz o que houve', x.texto.slice(0, 500));
		for (const [tipo, id, op] of [['botao', `ntr:status:${ids[5]}`, {}], ['botao', 'ntr:fila:fila:0', { efemera: true }], ['comando', '', { commandName: 'nitro', opcoes: {} }]] as const) ok(/A fila está parada/.test((await cl(g, tipo as any, id, entregador, op as any)).texto), `sem o banco, ${id || '/nitro'} explica`);
		igual(await auto(entregador, ''), [], 'e as sugestões ficam vazias');
		x = await cl(g, 'botao', 'nitro:testar', admin, { efemera: true });
		ok(/o banco dos pedidos não abre/i.test(x.texto), 'o teste também explica');
		await escreve(canaisDosPedidos(g)[0], entregador, 'oi');
		mod('filas/banco').bancoDa(NITRO).abrir();
	}
	igual([historicoDe(ver(g, ids[5]), 0).total > 0, menusDe((await abrir(admin)).ultimo).length], [true, 2], 'e volta a funcionar');
}, { errosEsperados: /Fila de Nitro/ });
