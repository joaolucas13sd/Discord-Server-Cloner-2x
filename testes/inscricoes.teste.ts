/* Novas inscrições na lista de espera: do site para a DM do dono do bot, com os quatro botões, contra um site e um Discord de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, HORA, LOJA, MINUTO, andar, cl, cliente, est, inscrever, naDm, podeTudo, quantas, saiuDaLista, site } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, dms, esperar, idsDe, igual, membro, novoId, ok } from './apoio/discord';

let ins = require(`${SRC}/restock/inscricoes`);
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
	const chefe = cliente('Chefe', G), conf = membro(G, novoId(), [cConf]);
	const mChefe = G.members.cache.get(chefe.id);
	mChefe.roles.cache.set(cConf.id, cConf);
	client.application.owner = { id: chefe.id };
	require(`${SRC}/permissoes`).salvarCargosDaFuncao(G.id, 'restock', [cConf.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText)), geral = podeTudo(canal(G, novoId(), 'geral', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));
	const naTela = async (id: string, quem: any = chefe, op: any = {}) => cl(G, op.values ? 'lista' : 'botao', id, naDm(quem), { dm: true, ...op });
	const ultima = () => comoJson(chefe.chegou[0].p);
	const situacao = (id: string) => ins.verInscricao(id)?.aviso;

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

	// ---------- O aviso ----------
	let noEnvio: any;
	est.aoMandar = () => void (noEnvio = [situacao(a1), site.eventosDeInscricao.length]);
	await rodar();
	est.aoMandar = null;
	igual(noEnvio, ['mandando', 0], 'grava e confirma ao site antes de mandar');
	igual([chefe.chegou.length, dms.length, situacao(a1), site.assinaturaRuim], [1, 1, 'enviado', 0], 'uma DM, só para o dono, com a chamada assinada');
	checarPainel('DM de inscrição', chefe.chegou[0].p, { emojiDoUsuario: true });
	const t = ultima();
	for (const s of ['📥 NOVA INSCRIÇÃO NA LISTA DE ESPERA', '👤 CLIENTE', '**Nome:** Ana', '**Usuário:** @ana', ana.id, 'ana@exemplo.com', '🛒 PRODUTO DESEJADO', 'Nitro Gaming (1 mês)', 'prod_nitro', '**Data:** 10/03/2026', '**Horário:** 22:05:09', 'Brasília (GMT-3)', '**Posição:** 1º', '**Interessados neste produto:** 1', `${LOJA}/products/nitro?variant=var_1`]) ok(t.includes(s), `a DM traz: ${s}`, t);
	igual(botoesDe(chefe.chegou[0].p), [`lde:lista:${a1}:0`, `lde:cliente:${a1}`, `lde:remover:${a1}`], 'e os botões');
	ok(!(await registrado()).includes(ana.id) && !geral.mensagens.length && !(await registrado()).includes('ana@exemplo.com'), 'nada em canal nenhum');

	// ---------- Uma vez só ----------
	await rodar();
	igual(chefe.chegou.length, 1, 'não repete');
	site.eventosDeInscricao.push({ id: 'iev_de_novo', tipo: 'INSCRICAO_CRIADA', inscricao: { ...site.inscricoes.get(a1), posicao: 1, interessados: 1 } });
	site.perde.add('restock/inscricoes/confirmar');
	await rodar();
	site.perde.clear();
	await rodar();
	igual([chefe.chegou.length, site.eventosDeInscricao.length], [1, 0], 'nem com o mesmo evento de novo, nem se a confirmação se perder');
	const a2 = inscrever(ana.id);
	await rodar();
	igual([chefe.chegou.length, situacao(a2)], [1, 'repetida'], 'a mesma pessoa no mesmo produto: registra e não avisa');
	const a3 = inscrever(ana.id, { produto: { opcao_id: 'var_2', opcao: '1 ano' } });
	await rodar();
	igual([chefe.chegou.length, situacao(a3)], [2, 'enviado'], 'outra opção é outra lista');
	saiuDaLista(a1);
	saiuDaLista(a2);
	const a4 = inscrever(ana.id);
	await rodar();
	igual([chefe.chegou.length, situacao(a4), ins.verInscricao(a1).ativa], [3, 'enviado', false], 'quem saiu e entrou de novo gera um aviso novo');
	site.inscricoes.get(a4)!.ativa = false;
	const a5 = inscrever(ana.id);
	await rodar();
	igual([chefe.chegou.length, situacao(a5)], [4, 'enviado'], 'mesmo se o site não contou que a primeira saiu');

	// ---------- Sem Discord e dados ruins ----------
	const s1 = inscrever(null, { cliente: { nome: 'Bia', email: 'bia@exemplo.com' } });
	await rodar();
	ok(/Sem conta do Discord vinculada/.test(ultima()) && /Bia/.test(ultima()) && /bia@exemplo\.com/.test(ultima()), 'sem Discord: registra e sinaliza', ultima());
	const s2 = inscrever(null, { cliente: { email: 'BIA@exemplo.com' } });
	await rodar();
	igual([situacao(s1), situacao(s2)], ['enviado', 'repetida'], 'e o e-mail também evita o repetido');
	const mau = inscrever('123', { produto: { id: 'prod_mau', nome: '**[clique](https://golpe.com)** @everyone', link: 'https://golpe.com/x' }, cliente: { nome: '[oi](https://golpe.com)', email: 'x` @everyone' }, posicao: -4, interessados: 'muitos' });
	await rodar();
	const m = ultima();
	ok(!m.includes('"url":"https://golpe.com') && !/(?<!\\\\)\[(clique|oi)\]?\(/.test(m) && !m.includes('x` @'), 'link de fora, formatação e e-mail inválido não passam', m);
	ok(/Sem conta do Discord/.test(m) && /sem ordem definida/.test(m) && /o site não informou/.test(m), 'e o que falta é dito');
	ok(/\*\*E-mail:\*\* o site não informou/.test(m), 'o e-mail inválido some inteiro');
	igual(chefe.chegou[0].p.allowedMentions, { parse: [] }, 'sem marcar ninguém');
	checarPainel('DM com dados ruins', chefe.chegou[0].p, { emojiDoUsuario: true });
	const antes = chefe.chegou.length;
	site.eventosDeInscricao.push({ id: 'iev_torto', tipo: 'INSCRICAO_CRIADA', inscricao: { id: 'a b', produto: null } }, { id: 'iev_outro', tipo: 'OUTRA_COISA', inscricao: {} }, { id: 'iev_proto', tipo: 'INSCRICAO_ENCERRADA', inscricao: { id: '__proto__' } });
	await rodar();
	igual([chefe.chegou.length, site.eventosDeInscricao.length], [antes, 0], 'um evento torto não trava a fila');
	ok(/inscrições que não entendi/.test(await registrado()), 'e vira registro');

	// ---------- Os botões ----------
	const caio = cliente('Caio'), pessoas = Array.from({ length: 11 }, (_, k) => cliente(`Pessoa${k}`));
	const lista = [caio, ...pessoas].map((p) => inscrever(p.id, { produto: { id: 'prod_lista', opcao_id: null, opcao: null } }));
	await rodar();
	ok(/\*\*Posição:\*\* 12º/.test(ultima()), 'a posição e a quantidade são do site');
	for (const id of [`lde:lista:${lista[0]}:0`, `lde:cliente:${lista[0]}`, `lde:remover:${lista[0]}`, `lde:tirar:${lista[0]}`]) {
		x = await naTela(id, caio);
		ok(/só do dono do bot/.test(x.texto) && !x.texto.includes(caio.id), `${id.split(':')[1]}: outra pessoa não usa`);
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
	ok(['Caio', caio.id, 'No servidor:** não', 'esperando o produto'].every((s) => x.texto.includes(s)), 'o cliente', x.texto);
	x = await naTela(`lde:remover:${lista[0]}`);
	checarPainel('Confirmar', x.ultimo, { emojiDoUsuario: true });
	ok(/Remover da lista de espera\?/.test(x.texto) && site.inscricoes.get(lista[0])!.ativa, 'remover pede confirmação');
	site.fora = true;
	ok(/não deu certo/i.test((await naTela(`lde:tirar:${lista[0]}`)).texto) && ins.verInscricao(lista[0]).ativa, 'site fora: diz que não removeu');
	site.fora = false;
	x = await naTela(`lde:tirar:${lista[0]}`);
	igual([site.inscricoes.get(lista[0])!.ativa, site.inscricoes.get(lista[0])!.removida_por.id, ins.verInscricao(lista[0]).ativa, site.inscricoes.get(lista[1])!.ativa], [false, chefe.id, false, true], 'confirmado: sai só esta, e o site sabe quem tirou');
	ok(/Removi da lista/.test(x.texto) && comoJson(chefe.chegou.find((c: any) => comoJson(c.p).includes(lista[0])).p).includes('Removida da lista'), 'e a DM passa a mostrar');
	ok(/já não estava/i.test((await naTela(`lde:tirar:${lista[0]}`)).texto), 'de novo: já não estava');
	ok(/removeu uma inscrição/.test(await registrado()) && !(await registrado()).includes(caio.id), 'no registro, sem o cliente');
	site.semInscricoes = true;
	ok(/não deu certo/i.test((await naTela(`lde:lista:${lista[1]}:0`)).texto), 'site sem a rota: a lista explica');
	site.semInscricoes = false;

	// ---------- A DM que não chega ----------
	est.fechada.add(chefe.id);
	const n1 = chefe.chegou.length;
	const f1 = inscrever(cliente('Fabi').id), f2 = inscrever(cliente('Gil').id);
	await rodar();
	igual([situacao(f1), situacao(f2), site.eventosDeInscricao.length], ['mandando', 'falta', 0], 'DM fechada: as inscrições ficam guardadas');
	ok(/a DM do dono está fechada/.test(await registrado()), 'e o canal de registros avisa');
	x = await cl(G, 'botao', 'rst:inscricoes', conf);
	ok(/O aviso não chegou/.test(x.texto) && /Esperando a DM\*\* · 2/.test(x.texto), 'e o painel também', x.texto);
	est.fechada.clear();
	await rodar();
	igual(chefe.chegou.length, n1, 'espera antes de tentar de novo');
	andar(HORA);
	await rodar();
	igual([chefe.chegou.length - n1, situacao(f1), situacao(f2)], [2, 'enviado', 'enviado'], 'com a DM aberta, saem as duas');
	est.foraDepois.add(chefe.id);
	const g1 = inscrever(cliente('Hugo').id);
	await rodar();
	andar(HORA);
	await rodar();
	igual([chefe.chegou.length - n1, situacao(g1)], [3, 'enviado'], 'chegou, mas a resposta se perdeu: procura na DM e não repete');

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
	const n4 = chefe.chegou.length, g3 = inscrever(cliente('Nina').id);
	await rodar();
	igual([chefe.chegou.length - n4, site.eventosDeInscricao.length], [0, 1], 'sem gravar, não confirma ao site nem manda');
	(fs as any).renameSync = renomear;
	banco.salvarPendencias();
	andar(HORA);
	await rodar();
	igual([chefe.chegou.length - n4, situacao(g3), site.eventosDeInscricao.length], [1, 'enviado', 0], 'com o disco de volta, sai uma vez');

	// ---------- O painel ----------
	x = await cl(G, 'botao', 'rst:insligar', conf);
	ok(/só o dono do bot/i.test(x.texto), 'só o dono liga e desliga');
	const n2 = chefe.chegou.length;
	ok(/só o dono do bot/i.test((await cl(G, 'botao', 'rst:instestar', conf)).texto), 'e testa');
	x = await cl(G, 'botao', 'rst:instestar', mChefe);
	igual(chefe.chegou.length, n2 + 1, 'o teste chega na DM');
	ok(/só um teste/.test(ultima()), 'e diz que é teste');
	checarPainel('DM de teste', chefe.chegou[0].p, { emojiDoUsuario: true });
	for (const id of botoesDe(chefe.chegou[0].p)) ok(/só um teste/.test((await naTela(id)).texto), `${id}: no teste, explica`);
	await cl(G, 'botao', 'rst:insligar', mChefe);
	const h1 = inscrever(cliente('Julia').id);
	await rodar();
	igual([chefe.chegou.length, situacao(h1)], [n2 + 1, 'desligado'], 'desligado: registra sem avisar');
	x = await cl(G, 'botao', 'rst:insligar', mChefe);
	checarPainel('Novas inscrições', x.ultimo, { emojiDoUsuario: true });
	const h2 = inscrever(cliente('Kaio').id);
	x = await cl(G, 'botao', 'rst:inscricoes:agora', conf);
	igual([situacao(h1), situacao(h2)], ['desligado', 'enviado'], 'ligado de novo: só as novas, e Atualizar busca na hora');
	client.application.owner = null;
	client.application.fetch = async () => null;
	const h3 = inscrever(cliente('Leo').id);
	await rodar();
	igual(situacao(h3), 'falta', 'sem saber quem é o dono, não manda para ninguém');
	client.application.owner = { id: chefe.id };
	andar(HORA);

	// ---------- No disco e depois de reiniciar ----------
	banco.salvarPendencias();
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	ok(disco.includes(a1) && !disco.includes('ana@exemplo.com') && !disco.includes('bia@exemplo.com'), 'registrado no banco, com o e-mail cifrado');
	est.foraDepois.add(chefe.id);
	const n3 = chefe.chegou.length;
	await rodar();
	banco.salvarPendencias();
	ins.pararInscricoes();
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve(SRC))) delete require.cache[k];
	ins = require(`${SRC}/restock/inscricoes`);
	ins.ritmo.pausa = 0;
	igual(situacao(h3), 'mandando', 'o bot novo lê o que ficou no meio');
	await rodar();
	igual([chefe.chegou.length - n3, situacao(h3)], [1, 'enviado'], 'e não manda de novo');
	andar(91 * 24 * HORA);
	ins.limparInscricoes();
	ok(!ins.verInscricao(a1) && ins.verInscricao(h3), 'as encerradas saem depois de 90 dias; as ativas ficam');
}, { errosEsperados: /Unknown|fetch failed|Lista de espera:|Inscrições|ENOSPC/ });
