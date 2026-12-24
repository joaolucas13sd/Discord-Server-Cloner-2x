/* Novas inscrições na lista de espera: do site para o canal dos administradores, com os quatro botões, contra um site e um Discord de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, HORA, LOJA, MINUTO, andar, cl, cliente, inscrever, podeTudo, quantas, saiuDaLista, site } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, dms, erroDoDiscord, esperar, foraDoAr, idsDe, igual, membro, novoId, ok } from './apoio/discord';

let ins = require(`${SRC}/restock/inscricoes`), reg = require(`${SRC}/restock/inscricoes-dados`);
const pedidosDoSite = require(`${SRC}/pedidos/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
ins.ritmo.pausa = 0;
const botoesDe = (p: any) => idsDe(p).filter((id: string) => id.startsWith('lde:'));
const rodar = () => ins.rodadaDasInscricoes(client);
// 22:05:09 do dia anterior em Brasília
const DE_NOITE = Date.parse('2026-03-11T01:05:09Z');

conferir('novas inscrições na lista de espera', async () => {
	const G = criarServidor('770000000000000012', 'Rei dos Nitros', DONO);
	const cConf = cargo(G, novoId(), 'Restock', 3, 0n);
	const cAdm = cargo(G, novoId(), 'Administração', 4, 0n);
	const chefe = membro(G, novoId(), [cAdm]), conf = membro(G, novoId(), [cConf]);
	const permissoes = require(`${SRC}/permissoes`);
	permissoes.salvarCargosDaFuncao(G.id, 'restock', [cConf.id]);
	permissoes.salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText)), geral = podeTudo(canal(G, novoId(), 'geral', ChannelType.GuildText));
	const adms = podeTudo(canal(G, novoId(), 'lista-de-espera', ChannelType.GuildText)), aberto = canal(G, novoId(), 'chat', ChannelType.GuildText);
	const chegou = () => adms.mensagens.length;
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));
	const naTela = async (id: string, quem: any = chefe, op: any = {}) => cl(G, op.values ? 'lista' : 'botao', id, quem, { channelId: adms.id, ...op });
	const ultima = () => comoJson(adms.mensagens.at(-1).p);
	const escolher = async (c: any) => cl(G, 'canais', 'rst:inscanal', conf, { values: c ? [c.id] : [] });
	/** O próximo aviso chega no canal, mas o Discord não responde. */
	const perdeResposta = () => {
		const mandar = adms.send;
		adms.send = async (p: any) => {
			adms.send = mandar;
			await mandar(p);
			throw foraDoAr();
		};
	};
	const situacao = (id: string) => reg.verInscricao(id)?.aviso;

	// ---------- Antes de o site ter esta parte ----------
	await rodar();
	igual(site.pedidas.length, 0, 'sem escolher o servidor dos Pedidos do site, não busca');
	pedidosDoSite.receberNesteServidor(G.id);
	site.semInscricoes = true;
	await rodar();
	await rodar();
	ok(ins.estadoDasInscricoes().semRota && !ins.estadoDasInscricoes().falhaDoSite, 'site sem a rota: não é uma falha');
	let x = await cl(G, 'botao', 'rst:inscricoes', conf);
	checarPainel('Novas inscrições sem a rota', x.ultimo, { emojiDoUsuario: true });
	ok(/O site ainda não manda as inscrições/.test(x.texto), 'e o painel diz');
	site.semInscricoes = false;
	const ana = cliente('Ana', G);
	const a1 = inscrever(ana.id, { cliente: { nome: 'Ana Site', email: 'ana@exemplo.com' }, criada_em: new Date(DE_NOITE).toISOString() });
	await rodar();
	igual(quantas('restock/inscricoes/pegar'), 0, 'e não insiste antes de 10 minutos');
	andar(11 * MINUTO);

	// ---------- O canal ----------
	await rodar();
	igual([situacao(a1), dms.length, ins.estadoDasInscricoes().falhaDoAviso], ['falta', 0, null], 'sem canal escolhido: registra e guarda, e nada vai por DM');
	x = await cl(G, 'botao', 'rst:inscricoes', conf);
	ok(/Falta escolher o canal dos administradores/.test(x.texto) && /Esperando o canal\*\* · 1/.test(x.texto), 'e o painel diz', x.texto);
	x = await escolher(aberto);
	ok(/não vou postar ali ainda: falta deixar o canal só para os administradores/.test(x.texto), 'um canal que todos veem não serve', x.texto);
	checarPainel('Canal aberto', x.ultimo, { emojiDoUsuario: true });
	await rodar();
	igual([aberto.mensagens.length, situacao(a1)], [0, 'falta'], 'e não posta nele');
	const declarado = require(`${SRC}/registro/registro`).modulosDeclarados?.().find((m: any) => m.id === 'restock')?.canais(G)[0];
	if (declarado) igual([declarado.obrigatorio, /só para os administradores/.test(declarado.problema)], [true, true], 'o Diagnóstico também sabe');

	// ---------- O aviso ----------
	let noEnvio: any;
	adms.falharEnvio = () => void (noEnvio = [situacao(a1), site.eventosDeInscricao.length]);
	x = await escolher(adms);
	ok(/As novas inscrições chegam em/.test(x.texto), 'escolhido o canal privado');
	await rodar();
	adms.falharEnvio = undefined;
	igual(noEnvio, ['mandando', 0], 'grava e confirma ao site antes de mandar');
	igual([chegou(), dms.length, situacao(a1), site.assinaturaRuim], [1, 0, 'enviado', 0], 'um aviso, só no canal dos administradores, com a chamada assinada');
	checarPainel('Aviso de inscrição', adms.mensagens.at(-1).p, { emojiDoUsuario: true });
	const t = ultima();
	for (const s of ['📥 NOVA INSCRIÇÃO NA LISTA DE ESPERA', '👤 CLIENTE', '**Nome:** Ana', '**Usuário:** @ana', ana.id, 'E-mail:**', '🛒 PRODUTO DESEJADO', 'Nitro Gaming (1 mês)', 'prod_nitro', '**Data:** 10/03/2026', '**Horário:** 22:05:09', 'Brasília (GMT-3)', '**Posição:** 1º', '**Interessados neste produto:** 1', `${LOJA}/products/nitro?variant=var_1`]) ok(t.includes(s), `o aviso traz: ${s}`, t);
	igual(botoesDe(adms.mensagens.at(-1).p), [`lde:lista:${a1}:0`, `lde:cliente:${a1}`, `lde:remover:${a1}`], 'e os botões');
	ok(!t.includes('ana@exemplo.com'), 'o e-mail sai mascarado no canal', t);
	ok(!(await registrado()).includes(ana.id) && !geral.mensagens.length && !(await registrado()).includes('ana@exemplo.com'), 'nada em outro canal');

	// ---------- Uma vez só ----------
	await rodar();
	igual(chegou(), 1, 'não repete');
	site.eventosDeInscricao.push({ id: 'iev_de_novo', tipo: 'INSCRICAO_CRIADA', inscricao: { ...site.inscricoes.get(a1), posicao: 1, interessados: 1 } });
	site.perde.add('restock/inscricoes/confirmar');
	await rodar();
	site.perde.clear();
	await rodar();
	igual([chegou(), site.eventosDeInscricao.length], [1, 0], 'nem com o mesmo evento de novo, nem se a confirmação se perder');
	const a2 = inscrever(ana.id);
	await rodar();
	igual([chegou(), situacao(a2)], [1, 'repetida'], 'a mesma pessoa no mesmo produto: registra e não avisa');
	const a3 = inscrever(ana.id, { produto: { opcao_id: 'var_2', opcao: '1 ano' } });
	await rodar();
	igual([chegou(), situacao(a3)], [2, 'enviado'], 'outra opção é outra lista');
	saiuDaLista(a1);
	saiuDaLista(a2);
	const a4 = inscrever(ana.id);
	await rodar();
	igual([chegou(), situacao(a4), reg.verInscricao(a1).ativa], [3, 'enviado', false], 'quem saiu e entrou de novo gera um aviso novo');
	site.inscricoes.get(a4)!.ativa = false;
	const a5 = inscrever(ana.id);
	await rodar();
	igual([chegou(), situacao(a5)], [4, 'enviado'], 'mesmo se o site não contou que a primeira saiu');

	// ---------- Sem Discord e dados ruins ----------
	const s1 = inscrever(null, { cliente: { nome: 'Bia', email: 'bia@exemplo.com' } });
	await rodar();
	ok(/Sem conta do Discord vinculada/.test(ultima()) && /Bia/.test(ultima()), 'sem Discord: registra e sinaliza', ultima());
	const s2 = inscrever(null, { cliente: { email: 'BIA@exemplo.com' } });
	await rodar();
	igual([situacao(s1), situacao(s2)], ['enviado', 'repetida'], 'e o e-mail também evita o repetido');
	const mau = inscrever('123', { produto: { id: 'prod_mau', nome: '**[clique](https://golpe.com)** @everyone', link: 'https://golpe.com/x' }, cliente: { nome: '[oi](https://golpe.com)', email: 'x` @everyone' }, posicao: -4, interessados: 'muitos' });
	await rodar();
	const m = ultima();
	ok(!m.includes('"url":"https://golpe.com') && !/(?<!\\\\)\[(clique|oi)\]?\(/.test(m) && !m.includes('x` @'), 'link de fora, formatação e e-mail inválido não passam', m);
	ok(/Sem conta do Discord/.test(m) && /sem ordem definida/.test(m) && /o site não informou/.test(m), 'e o que falta é dito');
	ok(/\*\*E-mail:\*\* o site não informou/.test(m), 'o e-mail inválido some inteiro');
	igual(adms.mensagens.at(-1).p.allowedMentions, { parse: [] }, 'sem marcar ninguém');
	checarPainel('Aviso com dados ruins', adms.mensagens.at(-1).p, { emojiDoUsuario: true });
	const antes = chegou();
	site.eventosDeInscricao.push({ id: 'iev_torto', tipo: 'INSCRICAO_CRIADA', inscricao: { id: 'a b', produto: null } }, { id: 'iev_outro', tipo: 'OUTRA_COISA', inscricao: {} }, { id: 'iev_proto', tipo: 'INSCRICAO_ENCERRADA', inscricao: { id: '__proto__' } });
	await rodar();
	igual([chegou(), site.eventosDeInscricao.length], [antes, 0], 'um evento torto não trava a fila');
	ok(/inscrições que não entendi/.test(await registrado()), 'e vira registro');

	// ---------- Os botões ----------
	const caio = cliente('Caio'), pessoas = Array.from({ length: 11 }, (_, k) => cliente(`Pessoa${k}`));
	const lista = [caio, ...pessoas].map((p) => inscrever(p.id, { produto: { id: 'prod_lista', opcao_id: null, opcao: null }, cliente: { email: `${p.username}@exemplo.com` } }));
	await rodar();
	ok(/\*\*Posição:\*\* 12º/.test(ultima()), 'a posição e a quantidade são do site');
	for (const id of [`lde:lista:${lista[0]}:0`, `lde:cliente:${lista[0]}`, `lde:remover:${lista[0]}`, `lde:tirar:${lista[0]}`]) {
		x = await naTela(id, conf);
		ok(/só dos administradores/.test(x.texto) && !x.texto.includes(caio.id), `${id.split(':')[1]}: quem não é administrador não usa`);
	}
	ok(site.inscricoes.get(lista[0])!.ativa, 'e não tira ninguém');
	x = await naTela(`lde:lista:${lista[0]}:0`);
	checarPainel('Lista de espera', x.ultimo, { emojiDoUsuario: true });
	ok(/12 pessoas esperando/.test(x.texto) && x.texto.includes(caio.id) && !x.texto.includes(pessoas[10].id), 'a lista do produto, 10 por página', x.texto);
	x = await naTela(`lde:lista:${lista[0]}:1`, chefe, { efemera: true });
	ok(x.texto.includes(pessoas[10].id) && !x.texto.includes(caio.id), 'a segunda página');
	x = await naTela('lde:abrir', chefe, { efemera: true, values: [lista[11]] });
	ok(x.texto.includes(pessoas[10].id), 'dali abre o cliente');
	x = await naTela(`lde:cliente:${lista[0]}`);
	checarPainel('Cliente', x.ultimo, { emojiDoUsuario: true });
	ok(['Caio', caio.id, 'No servidor:** não', 'esperando o produto', 'caio@exemplo.com'].every((s) => x.texto.includes(s)), 'o cliente', x.texto);
	x = await naTela(`lde:remover:${lista[0]}`);
	checarPainel('Confirmar', x.ultimo, { emojiDoUsuario: true });
	ok(/Remover da lista de espera\?/.test(x.texto) && site.inscricoes.get(lista[0])!.ativa, 'remover pede confirmação');
	site.fora = true;
	ok(/não deu certo/i.test((await naTela(`lde:tirar:${lista[0]}`)).texto) && reg.verInscricao(lista[0]).ativa, 'site fora: diz que não removeu');
	site.fora = false;
	x = await naTela(`lde:tirar:${lista[0]}`);
	igual([site.inscricoes.get(lista[0])!.ativa, site.inscricoes.get(lista[0])!.removida_por.id, reg.verInscricao(lista[0]).ativa, site.inscricoes.get(lista[1])!.ativa], [false, chefe.id, false, true], 'confirmado: sai só esta, e o site sabe quem tirou');
	ok(/Removi da lista/.test(x.texto) && comoJson(adms.mensagens.find((c: any) => comoJson(c.p).includes(lista[0])).p).includes('Removida da lista'), 'e o aviso passa a mostrar');
	ok(/já não estava/i.test((await naTela(`lde:tirar:${lista[0]}`)).texto), 'de novo: já não estava');
	ok(/removeu uma inscrição/.test(await registrado()) && !(await registrado()).includes(caio.id), 'no registro, sem o cliente');
	site.semInscricoes = true;
	ok(/não deu certo/i.test((await naTela(`lde:lista:${lista[1]}:0`)).texto), 'site sem a rota: a lista explica');
	site.semInscricoes = false;

	// ---------- O canal que não funciona ----------
	const n1 = chegou();
	adms.falharEnvio = erroDoDiscord(50013, 403);
	const f1 = inscrever(cliente('Fabi').id), f2 = inscrever(cliente('Gil').id);
	await rodar();
	igual([situacao(f1), situacao(f2), site.eventosDeInscricao.length], ['mandando', 'falta', 0], 'o Discord recusou: as inscrições ficam guardadas');
	ok(/Não consegui avisar de uma inscrição/.test(await registrado()), 'e o canal de registros avisa');
	x = await cl(G, 'botao', 'rst:inscricoes', conf);
	ok(/O aviso não saiu/.test(x.texto) && /Esperando o canal\*\* · 2/.test(x.texto), 'e o painel também', x.texto);
	adms.falharEnvio = undefined;
	await rodar();
	igual(chegou(), n1, 'espera antes de tentar de novo');
	andar(HORA);
	await rodar();
	igual([chegou() - n1, situacao(f1), situacao(f2)], [2, 'enviado', 'enviado'], 'com o canal de volta, saem as duas');
	perdeResposta();
	const g1 = inscrever(cliente('Hugo').id);
	await rodar();
	igual(situacao(g1), 'mandando', 'chegou, mas a resposta se perdeu');
	andar(HORA);
	await rodar();
	igual([chegou() - n1, situacao(g1)], [3, 'enviado'], 'procura no canal e não repete');

	// ---------- O site fora do ar ----------
	const g2 = inscrever(cliente('Iris').id);
	site.quebradas.add('restock/inscricoes/pegar');
	for (let k = 0; k < 4; k++) await rodar(), andar(HORA);
	ok(ins.estadoDasInscricoes().falhaDoSite.vezes >= 3 && /Não consigo ler as inscrições/.test(await registrado()), 'site com problema: avisa na terceira');
	site.quebradas.clear();
	await rodar();
	ok(situacao(g2) === 'enviado' && /voltaram ao normal/.test(await registrado()), 'e volta sozinho');

	// ---------- O disco não grava ----------
	const renomear = fs.renameSync;
	(fs as any).renameSync = () => {
		throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
	};
	const n4 = chegou(), g3 = inscrever(cliente('Nina').id);
	await rodar();
	igual([chegou() - n4, site.eventosDeInscricao.length], [0, 1], 'sem gravar, não confirma ao site nem manda');
	(fs as any).renameSync = renomear;
	banco.salvarPendencias();
	andar(HORA);
	await rodar();
	igual([chegou() - n4, situacao(g3), site.eventosDeInscricao.length], [1, 'enviado', 0], 'com o disco de volta, sai uma vez');

	// ---------- O painel ----------
	const n2 = chegou();
	x = await cl(G, 'botao', 'rst:instestar', conf);
	igual(chegou(), n2 + 1, 'o teste chega no canal');
	ok(/só um teste/.test(ultima()), 'e diz que é teste');
	checarPainel('Aviso de teste', adms.mensagens.at(-1).p, { emojiDoUsuario: true });
	for (const id of botoesDe(adms.mensagens.at(-1).p)) ok(/só um teste/.test((await naTela(id)).texto), `${id}: no teste, explica`);
	await cl(G, 'botao', 'rst:insligar', conf);
	const h1 = inscrever(cliente('Julia').id);
	await rodar();
	igual([chegou(), situacao(h1)], [n2 + 1, 'desligado'], 'desligado: registra sem avisar');
	x = await cl(G, 'botao', 'rst:insligar', conf);
	checarPainel('Novas inscrições', x.ultimo, { emojiDoUsuario: true });
	const h2 = inscrever(cliente('Kaio').id);
	x = await cl(G, 'botao', 'rst:inscricoes:agora', conf);
	igual([situacao(h1), situacao(h2)], ['desligado', 'enviado'], 'ligado de novo: só as novas, e Atualizar busca na hora');
	await escolher(null);
	const h3 = inscrever(cliente('Leo').id);
	await rodar();
	igual(situacao(h3), 'falta', 'sem canal, espera');
	banco.salvarPendencias();
	const depois = chegou();
	perdeResposta();
	await escolher(adms);
	await rodar();
	igual([situacao(h3), chegou() - depois], ['mandando', 1], 'escolhido o canal, sai na hora');
	igual(dms.length, 0, 'e nada foi por DM em nenhum momento');

	// ---------- No disco e depois de reiniciar ----------
	banco.salvarPendencias();
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	ok(disco.includes(a1) && !disco.includes('ana@exemplo.com') && !disco.includes('bia@exemplo.com'), 'registrado no banco, com o e-mail cifrado');
	ins.pararInscricoes();
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve(SRC))) delete require.cache[k];
	ins = require(`${SRC}/restock/inscricoes`);
	reg = require(`${SRC}/restock/inscricoes-dados`);
	ins.ritmo.pausa = 0;
	igual(situacao(h3), 'mandando', 'o bot novo lê o que ficou no meio');
	await rodar();
	igual([chegou() - depois, situacao(h3)], [1, 'enviado'], 'e não manda de novo');
	andar(91 * 24 * HORA);
	reg.limparInscricoes();
	ok(!reg.verInscricao(a1) && reg.verInscricao(h3), 'as encerradas saem depois de 90 dias; as ativas ficam');
}, { errosEsperados: /Unknown|fetch failed|Lista de espera:|Inscrições|ENOSPC/ });
