/* Notificações de restock, do botão do site até a DM: o Worker de verdade, a fila, o bot e um Discord de mentira. */
import { PermissionsBitField } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, canal, cargo, checarModal, checarPainel, clicar, client, comoJson, conferir, criarServidor, dms, erroDoDiscord, esperar, falharVezes, foraDoAr, igual, membro, ok, usuario, usuarios } from './apoio/discord';
import { HORA, LOJA, MIN, SEGREDO, SITE, andar, cliente, conta, esquecer, linhas, loja, montarSite, noSite, produto, site, variante, env } from './apoio/restock';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
process.env.SITE_API_URL = SITE;
process.env.SITE_API_SEGREDO = SEGREDO;
const envio = require(`${SRC}/restock/envio`);
const estoque = require(`${SRC}/restock/estoque`);
const dados = require(`${SRC}/restock/dados`);
const fila = require(`${SRC}/site/fila`);
const permissoes = require(`${SRC}/permissoes`);
const registroCentral = require(`${SRC}/registro/registro`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
envio.ritmo.umSegundo = 0;

const pessoa = (n: number) => `7700000000000001${String(n).padStart(2, '0')}`;
const G = criarServidor('770000000000000001', 'Rei dos Nitros', DONO);
const donoDoBot = membro(G, DONO, []);

const texto = (p: any) => JSON.stringify(p.components?.map((c: any) => c.toJSON?.() ?? c) ?? p);
const recebidas = (id: string) => dms.filter((d) => d.para === id);
/** O bot conta o estoque, lê a fila do site e manda as DMs. */
async function rodada(ms = 3 * MIN) {
	andar(ms);
	esquecer();
	await envio.rodadaDoRestock(client);
	await fila.lerFila(client);
	await envio.rodadaDoRestock(client);
	await envio.rodadaDoRestock(client);
}
const qtd = (n: string, q: number) => {
	const x = [...loja.produtos, ...loja.variantes].find((p) => p.id.endsWith(`_${n}`));
	x.available_quantity = q;
};
const pedidoDe = (id: string, item: string) => linhas('SELECT * FROM restock_pedidos WHERE discord_id = ? AND item = ? ORDER BY seq DESC', id, item)[0];
const evento = () => dados.verFila().at(-1);

conferir('notificações de restock', async () => {
	await montarSite();
	registroCentral.carregarRegistro();
	const logs = canal(G, '770000000000000040', 'registros', 0);
	logs.permissionsFor = (x: any) => new PermissionsBitField(x?.id === BOT_ID ? PermissionsBitField.All : 0n);
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async (de = 0) => (await esperar(20), await _filasVazias(), logs.mensagens.slice(de).map((m: any) => comoJson(m)).join('\n'));
	for (let n = 1; n <= 40; n++) usuario(pessoa(n), `Cliente${n}`);
	loja.categorias = [{ id: 'cat_1', name: 'Streaming', parent_id: null }];
	loja.produtos = [produto('disney', { name: 'Disney+ Premium', category_id: 'cat_1' }), produto('nitro', { name: 'Nitro Boost' }), produto('contas', { name: 'Conta Fortnite', has_variants: true }), produto('cheio', { name: 'Sempre tem', available_quantity: 9 })];
	loja.variantes = [variante('a1', 'contas', 'Conta A', 0), variante('b2', 'contas', 'Conta B', 0)];

	// ---------- O painel, antes de ligar ----------
	let r = await clicar(G, 'botao', 'rst:inicio', donoDoBot);
	checarPainel('Restock sem servidor', r.ultimo, { emojiDoUsuario: true });
	ok(/receber o que vem do site neste servidor/.test(r.texto), 'diz o que falta', r.texto);
	r = await clicar(G, 'botao', 'rst:ligar', donoDoBot);
	ok(!dados.lerRestock(G.id).ativo && /não liguei/i.test(r.texto), 'sem o que falta, não liga');
	fila.receberNesteServidor(G.id);
	site.status = 404;
	r = await clicar(G, 'botao', 'rst:ligar', donoDoBot);
	ok(!dados.lerRestock(G.id).ativo && /Worker ainda é o antigo/.test(r.texto), 'com o Worker antigo, não liga e explica', r.texto);
	site.status = 0;
	r = await clicar(G, 'botao', 'rst:ligar', donoDoBot);
	checarPainel('Restock ligado', r.ultimo, { emojiDoUsuario: true });
	ok(dados.lerRestock(G.id).ativo && /Notificações ligadas/.test(r.texto), 'liga');
	await esperar(30);
	await rodada();
	igual(linhas('SELECT COUNT(*) AS n FROM restock_itens')[0].n, 5, 'a loja inteira foi contada: 3 produtos e 2 opções');
	igual(linhas("SELECT nome, categoria, estoque FROM restock_itens WHERE id = 'disney'"), [{ nome: 'Disney+ Premium', categoria: 'Streaming', estoque: 0 }], 'com o nome, a categoria e o estoque');
	igual(linhas("SELECT nome FROM restock_itens WHERE id = 'a1'")[0].nome, 'Conta Fortnite · Conta A', 'a opção leva o nome do produto');
	igual(linhas('SELECT COUNT(*) AS n FROM fila')[0].n, 0, 'contar pela primeira vez não é reposição');

	// ---------- O fluxo inteiro ----------
	for (let n = 1; n <= 12; n++) igual((await cliente(pessoa(n), 'inscrever', 'prod_disney')).status, 200, `cliente ${n} pediu o aviso`);
	for (const n of [1, 2]) await cliente(pessoa(n), 'inscrever', 'prod_nitro');
	usuarios.get(pessoa(3)).send = async () => {
		throw erroDoDiscord(50007, 403);
	};
	usuarios.delete(pessoa(4));
	await cliente(pessoa(5), 'cancelar', 'prod_disney');
	await rodada();
	igual(dms.length, 0, 'sem reposição, ninguém recebe nada');
	qtd('disney', 7);
	let antes = logs.mensagens.length;
	await rodada();
	igual([1, 2, 6, 7, 8, 9, 10, 11, 12].map((n) => recebidas(pessoa(n)).length), Array(9).fill(1), 'cada cliente recebeu uma DM');
	igual([recebidas(pessoa(3)).length, recebidas(pessoa(5)).length], [0, 0], 'DM fechada e pedido cancelado não');
	const dm = texto(recebidas(pessoa(1))[0].p);
	for (const t of ['REABASTECIMENTO!', 'Cliente1', 'Disney+ Premium', 'novamente disponível em nosso site', 'Em estoque', '**Quantidade disponível:** 7', 'COMPRAR PRODUTO', `${LOJA}/products/disney`, 'https://img.exemplo.com/disney.png']) ok(dm.includes(t), `a DM tem: ${t}`, dm);
	ok(/(Bom dia|Boa tarde|Boa noite), Cliente1/.test(dm) && !/\{[A-Z_]+\}/.test(dm) && !dm.includes('Nitro Boost'), 'sem variável sobrando nem outro produto');
	igual(recebidas(pessoa(1))[0].p.allowedMentions, { parse: [] }, 'sem menções');
	igual([pedidoDe(pessoa(1), 'disney').situacao, pedidoDe(pessoa(3), 'disney').situacao, pedidoDe(pessoa(4), 'disney').situacao, pedidoDe(pessoa(5), 'disney').situacao, pedidoDe(pessoa(1), 'nitro').situacao], ['notificado', 'esperando', 'cancelado', 'cancelado', 'esperando'], 'cada pedido ficou com a situação certa');
	ok(/DM fechada/.test(pedidoDe(pessoa(3), 'disney').motivo) && /não existe mais/.test(pedidoDe(pessoa(4), 'disney').motivo), 'com o motivo da falha');
	igual(linhas("SELECT status, COUNT(*) AS n FROM restock_envios GROUP BY status ORDER BY status"), [{ status: 'enviada', n: 9 }, { status: 'falhou', n: 2 }], 'e o histórico dos envios');
	igual([evento().estado, evento().interessados, evento().entregas.length], ['feito', 11, 11], 'a reposição terminou');
	const log = await registrado(antes);
	for (const t of ['Produto reabastecido', 'Clientes encontrados', 'Avisos enviados', 'Avisos que falharam', 'Resultado da reposição', 'DM fechada', 'Disney+ Premium']) ok(log.includes(t), `registro: ${t}`);
	ok(!log.includes(SEGREDO) && !log.includes('sessao-de-') && !log.includes('cliente@exemplo.com'), 'sem segredos nos registros');
	await rodada();
	await rodada();
	igual(dms.length, 9, 'as rodadas seguintes não repetem nada');

	// ---------- Evento repetido ----------
	antes = logs.mensagens.length;
	const linha = linhas("SELECT * FROM fila WHERE tipo = 'restock'")[0];
	env.DB.db.prepare('UPDATE fila SET id = id').run();
	banco.mudarModulo('*', 'fila_do_site', () => ({}), (d: any) => void (d.seq = 0));
	await rodada();
	igual([dms.length, dados.verFila().length], [9, 1], 'a mesma reposição de novo não avisa ninguém', linha?.id);

	// ---------- Voltar a esperar, e outro produto ----------
	qtd('disney', 0);
	await rodada();
	igual((await cliente(pessoa(1), 'inscrever', 'prod_disney')).repetido, false, 'quem já foi avisado pode pedir de novo');
	igual((await cliente(pessoa(1), 'inscrever', 'prod_disney')).repetido, true, 'dois toques contam um pedido');
	usuarios.get(pessoa(3)).send = async (p: any) => void dms.push({ para: pessoa(3), p });
	qtd('disney', 2);
	qtd('nitro', 5);
	await rodada();
	igual([recebidas(pessoa(1)).length, recebidas(pessoa(2)).length, recebidas(pessoa(3)).length, recebidas(pessoa(6)).length], [3, 2, 1, 1], 'cada produto avisa os seus, e quem tinha a DM fechada recebe na próxima reposição');
	ok(texto(recebidas(pessoa(2))[1].p).includes('Nitro Boost'), 'com o produto certo');

	// ---------- As opções de um produto ----------
	await cliente(pessoa(20), 'inscrever', 'var_a1');
	await cliente(pessoa(21), 'inscrever', 'b2');
	await rodada();
	loja.variantes[0].atrasado = 0;
	qtd('a1', 1);
	await rodada();
	igual([recebidas(pessoa(20)).length, recebidas(pessoa(21)).length], [1, 0], 'a cópia atrasada do catálogo não atrapalha, e só a opção que voltou avisa');
	ok(texto(recebidas(pessoa(20))[0].p).includes('Conta Fortnite · Conta A'), 'com o nome da opção');
	loja.variantes[1].atrasado = 4;
	estoque.esquecerEstoque();
	await rodada();
	igual(recebidas(pessoa(21)).length, 0, 'nem com o bot recém-ligado a cópia atrasada vira uma reposição falsa');
	delete loja.variantes[1].atrasado;

	// ---------- O Discord cai no meio ----------
	qtd('nitro', 0);
	await rodada();
	for (let n = 22; n <= 27; n++) await cliente(pessoa(n), 'inscrever', 'nitro');
	const original = usuarios.get(pessoa(22)).send;
	const falha = falharVezes(1, () => erroDoDiscord(0, 503));
	usuarios.get(pessoa(22)).send = async (p: any) => {
		const e = falha();
		if (e) throw e;
		return original(p);
	};
	qtd('nitro', 3);
	await rodada();
	igual([22, 23, 24, 25, 26, 27].map((n) => recebidas(pessoa(n)).length), [0, 1, 1, 1, 1, 1], 'uma falha não segura os outros');
	igual([evento().entregas[0].estado, evento().entregas[0].falhas, evento().estado], ['pendente', 1, 'enviando'], 'e fica para tentar de novo');
	await envio.rodadaDoRestock(client);
	igual(recebidas(pessoa(22)).length, 0, 'mas não antes do intervalo');
	await rodada(6 * MIN);
	igual([recebidas(pessoa(22)).length, evento().estado], [1, 'feito'], 'depois do intervalo, chega');

	// Fora do ar para todo mundo: três seguidas param a rodada, e o limite de tentativas vira falha
	await clicar(G, 'modal', 'rst:m:envio', donoDoBot, { campos: { tentativas: '2', intervalo: '1', pausa: '2', validade: '24', dominios: '' } });
	qtd('nitro', 0);
	await rodada();
	for (let n = 22; n <= 27; n++) await cliente(pessoa(n), 'inscrever', 'nitro');
	const envios = new Map([22, 23, 24, 25, 26, 27].map((n) => [n, usuarios.get(pessoa(n)).send]));
	let tentadas = 0;
	for (const n of envios.keys())
		usuarios.get(pessoa(n)).send = async () => {
			tentadas++;
			throw foraDoAr();
		};
	qtd('nitro', 3);
	andar(3 * MIN);
	await envio.rodadaDoRestock(client);
	await fila.lerFila(client);
	await esperar(20);
	igual(tentadas, 3, 'três falhas seguidas: paro e espero, sem gastar as tentativas dos outros');
	for (let k = 0; k < 4; k++) await rodada(3 * MIN);
	igual([evento().estado, dados.contar(evento()).falhou], ['feito', 6], 'acabaram as tentativas: falhou');
	igual(linhas("SELECT COUNT(*) AS n FROM restock_pedidos WHERE item = 'nitro' AND situacao = 'esperando'")[0].n, 6, 'e todos continuam na lista de espera');
	for (const [n, f] of envios) usuarios.get(pessoa(n)).send = f;
	r = await clicar(G, 'botao', `rst:ev:${evento().id}`, donoDoBot);
	checarPainel('Reposição com falhas', r.ultimo, { emojiDoUsuario: true });
	await cliente(pessoa(27), 'cancelar', 'nitro');
	r = await clicar(G, 'botao', `rst:denovo:${evento().id}`, donoDoBot);
	ok(/6 avisos voltaram/.test(r.texto), 'o painel manda tentar de novo', r.texto);
	await esperar(30);
	await rodada(1000);
	igual([22, 23, 24, 25, 26, 27].map((n) => recebidas(pessoa(n)).length), [2, 2, 2, 2, 2, 1], 'e chega para todos, menos para quem cancelou nesse meio tempo');
	igual(dados.contar(evento()), { enviada: 5, falhou: 0, cancelada: 1, pendente: 0 }, 'as contas batem');

	// ---------- O bot reinicia no meio ----------
	qtd('nitro', 0);
	await rodada();
	for (let n = 28; n <= 33; n++) await cliente(pessoa(n), 'inscrever', 'nitro');
	envio.iniciarRestock(client);
	const enviar30 = usuarios.get(pessoa(30)).send;
	usuarios.get(pessoa(30)).send = async (p: any) => {
		const x = await enviar30(p);
		envio.pararRestock();
		return x;
	};
	qtd('nitro', 4);
	andar(3 * MIN);
	await envio.rodadaDoRestock(client);
	await fila.lerFila(client);
	await esperar(60);
	igual([28, 29, 30, 31, 32, 33].map((n) => recebidas(pessoa(n)).length), [1, 1, 1, 0, 0, 0], 'desligado no terceiro: para ali');
	banco.salvarPendencias();
	const noDisco = JSON.parse(JSON.stringify(dados.verFila().at(-1)));
	igual(noDisco.entregas.map((x: any) => x.estado), ['enviada', 'enviada', 'enviada', 'pendente', 'pendente', 'pendente'], 'e o que já foi está anotado');
	usuarios.get(pessoa(30)).send = enviar30;
	envio.iniciarRestock(client);
	await rodada(MIN);
	igual([28, 29, 30, 31, 32, 33].map((n) => recebidas(pessoa(n)).length), Array(6).fill(1), 'ligado de novo: continua do quarto, sem repetir');
	const codigos = dms.map((d) => d.p.nonce);
	ok(codigos.every((c) => typeof c === 'string' && c) && new Set(codigos).size === codigos.length && dms.every((d) => d.p.enforceNonce), 'cada DM tem um código só dela');
	envio.pararRestock();

	// ---------- O site cai ----------
	qtd('nitro', 0);
	await rodada();
	await cliente(pessoa(34), 'inscrever', 'nitro');
	site.fora = true;
	qtd('nitro', 2);
	antes = logs.mensagens.length;
	for (let k = 0; k < 4; k++) await rodada();
	igual(recebidas(pessoa(34)).length, 0, 'site fora do ar: nada');
	ok(/está com problema/.test(await registrado(antes)), 'e o registro avisa');
	r = await clicar(G, 'botao', 'rst:atualizar', donoDoBot);
	ok(/não consegui buscar os números/i.test(r.texto), 'o painel também', r.texto);
	site.fora = false;
	site.perder = '/resultados';
	await rodada();
	igual([recebidas(pessoa(34)).length, evento().entregas[0].contar], [1, true], 'voltou: a DM sai, mesmo com a resposta do resultado perdida');
	site.perder = '';
	for (let k = 0; k < 2; k++) await rodada();
	igual([recebidas(pessoa(34)).length, evento().entregas[0].contar, pedidoDe(pessoa(34), 'nitro').situacao], [1, undefined, 'notificado'], 'e o resultado chega depois, uma vez só');
	ok(/voltou ao normal/.test(await registrado(antes)), 'o registro conta que voltou');

	// A loja fora do ar, ou vazia, não quer dizer que tudo acabou
	loja.fora = true;
	await rodada();
	loja.fora = false;
	const guardados = loja.produtos;
	loja.produtos = [];
	await rodada();
	igual(linhas("SELECT disponivel FROM restock_itens WHERE id = 'cheio'")[0].disponivel, 1, 'loja sem resposta ou vazia: o estoque guardado continua');
	loja.produtos = guardados.filter((p) => p.id !== 'prod_cheio');
	await rodada();
	igual(linhas("SELECT ativo, disponivel FROM restock_itens WHERE id = 'cheio'"), [{ ativo: 0, disponivel: 0 }], 'um produto que saiu da loja fica fora');
	loja.produtos = guardados;

	// ---------- Links e dados que não servem ----------
	const naFila = async (id: string, d: any) => {
		env.DB.db.prepare("INSERT INTO fila (id, tipo, dados, resumo, origem, em) VALUES (?, 'restock', ?, ?, 'x', ?)").run(id, JSON.stringify(d), id, Date.now());
		await rodada();
	};
	antes = logs.mensagens.length;
	const total = dms.length;
	const n0 = dados.verFila().length;
	for (const [k, d] of [{}, { item: 'nitro', nome: 'X', link: 'http://blast.erbystores.com/x' }, { item: 'nitro', nome: 'X', link: 'javascript:alert(1)' }, { item: 'nitro', nome: 'X', link: LOJA, quantidade: -1 }].entries()) await naFila(`rs_torto_${k}`, d);
	igual(dados.verFila().length, n0, 'eventos tortos nem entram');
	ok(/Reposição recusada/.test(await registrado(antes)), 'e ficam no registro');
	await naFila('rs_golpe_01', { item: 'nitro', nome: 'Nitro', link: 'https://blast.erbystores.com.golpe.com/x', interessados: 1 });
	igual([evento().estado, dms.length], ['recusado', total], 'um link de fora da loja não vai para ninguém');
	ok(/não é da loja/.test(evento().motivo), 'com o motivo');
	await naFila('rs_naoexiste', { item: 'nitro', nome: 'Nitro', link: `${LOJA}/x`, interessados: 1 });
	igual([evento().estado, dms.length], ['recusado', total], 'nem uma reposição que o site não conhece');
	await naFila('rs_antigo_01', { item: 'nitro', nome: 'Nitro', link: `${LOJA}/x`, interessados: 1, reposto_em: Date.now() - 30 * HORA });
	igual(evento().estado, 'vencido', 'nem uma reposição velha');

	// Acabou de novo antes do aviso
	qtd('disney', 0);
	await rodada();
	await cliente(pessoa(35), 'inscrever', 'disney');
	dados.mudarRestock(G.id, (c: any) => void (c.tentativas = 5));
	usuarios.get(pessoa(35)).send = async () => {
		throw foraDoAr();
	};
	qtd('disney', 1);
	await rodada();
	qtd('disney', 0);
	await rodada(5 * MIN);
	ok(evento().entregas[0].estado === 'falhou' && /acabou de novo/.test(evento().entregas[0].motivo) && pedidoDe(pessoa(35), 'disney').situacao === 'esperando', 'acabou de novo: não aviso à toa, e o cliente continua esperando', evento());

	// Desligado: nada sai, e os pedidos ficam
	await clicar(G, 'botao', 'rst:ligar', donoDoBot);
	qtd('disney', 5);
	await rodada();
	igual([dados.lerRestock(G.id).ativo, pedidoDe(pessoa(35), 'disney').situacao], [false, 'esperando'], 'desligado, não aviso');
	usuario(pessoa(35), 'Cliente35');
	await clicar(G, 'botao', 'rst:ligar', donoDoBot);
	await esperar(30);
	await rodada();
	igual(recebidas(pessoa(35)).length, 1, 'ligado de novo, quem esperava recebe');

	// ---------- O painel ----------
	usuario('770000000000000099', 'Equipe');
	const cRst = cargo(G, '770000000000000010', 'Restock', 3, 0n);
	const equipe = membro(G, '770000000000000099', [cRst]);
	const curioso = membro(G, pessoa(36), []);
	for (const id of ['rst:inicio', 'rst:ligar', 'rst:espera', 'rst:navegador', 'rst:mensagem', `rst:item:nitro:0`, `rst:denovo:${evento().id}`]) {
		site.chamadas.length = 0;
		r = await clicar(G, 'botao', id, curioso);
		ok(/permissão/.test(JSON.stringify(r.respostas)) && !site.chamadas.length, `sem a função, ${id} não abre`, r.respostas);
	}
	permissoes.salvarCargosDaFuncao(G.id, 'restock', [cRst.id]);
	for (let n = 1; n <= 12; n++) await cliente(pessoa(n), 'inscrever', 'b2');
	esquecer();
	r = await clicar(G, 'botao', 'rst:atualizar', equipe);
	checarPainel('Restock', r.ultimo, { emojiDoUsuario: true });
	ok(/Clientes aguardando/.test(r.texto) && /Mais procurados/.test(r.texto) && /Últimas reposições/.test(r.texto) && /Produtos monitorados/.test(r.texto), 'os números', r.texto);
	r = await clicar(G, 'botao', 'rst:espera', equipe);
	checarPainel('Lista de espera', r.ultimo, { emojiDoUsuario: true });
	ok(/🥇 \*\*Conta Fortnite · Conta B\*\* · 13 clientes/.test(r.texto) && /🟡 Média/.test(r.texto), 'o ranking e a prioridade', r.texto);
	r = await clicar(G, 'lista', 'rst:abriritem', equipe, { values: ['b2'], valores: ['b2'] });
	checarPainel('Produto', r.ultimo, { emojiDoUsuario: true });
	ok(r.texto.includes(`<@${pessoa(21)}>`) && /Próxima \(1\/2\)/.test(r.texto) && /Clientes esperando/.test(r.texto), 'quem espera pelo produto', r.texto);
	r = await clicar(G, 'botao', 'rst:item:b2:1', equipe);
	igual((r.texto.match(/• <@/g) ?? []).length, 3, 'a segunda página');
	r = await clicar(G, 'botao', 'rst:item:naoexiste:0', equipe);
	ok(/não consegui abrir/i.test(r.texto), 'um produto que não existe: explica');
	r = await clicar(G, 'botao', 'rst:eventos', equipe);
	checarPainel('Reposições', r.ultimo, { emojiDoUsuario: true });

	r = await clicar(G, 'botao', 'rst:navegador', equipe);
	const link = /https:\/\/[^"\\]+#entrar=[0-9a-f]{64}/.exec(JSON.stringify([...r.respostas, ...r.edicoes].map(comoJson)))?.[0] ?? '';
	ok(link.startsWith(`${SITE}/admin/lista-de-espera#`), 'o link do navegador', link);
	const entrar = () => noSite('/admin/lista-de-espera/api/entrar', { method: 'POST', headers: { Origin: SITE, 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: link.split('=')[1] }) });
	igual([(await entrar()).status, (await entrar()).status], [200, 401], 'abre uma vez só');
	ok(!(await registrado()).includes('entrar='), 'e nunca aparece nos registros');

	// ---------- A mensagem ----------
	checarModal('mensagem', (await clicar(G, 'botao', 'rst:editar', equipe)).modal);
	checarModal('envio', (await clicar(G, 'botao', 'rst:envio', equipe)).modal);
	await clicar(G, 'modal', 'rst:m:mensagem', equipe, { campos: { titulo: 'Voltou: {NOME_DO_PRODUTO}', texto: 'Oi {USUARIO}, são {QUANTIDADE}. {OUTRA}', botao: 'Quero' } });
	checarPainel('Mensagem', (await clicar(G, 'botao', 'rst:mensagem', equipe)).ultimo, { emojiDoUsuario: true });
	dms.length = 0;
	r = await clicar(G, 'botao', 'rst:testar', equipe);
	ok(/Mandei na sua DM/.test(r.texto) && dms.length === 1 && /Oi Equipe, são \d+\. \{OUTRA\}/.test(texto(dms[0].p)) && /só um teste/.test(texto(dms[0].p)), 'o teste vai só para quem pediu', dms.map((d) => texto(d.p)));
	await clicar(G, 'botao', 'rst:imagem', equipe);
	dms.length = 0;
	await clicar(G, 'botao', 'rst:testar', equipe);
	ok(!texto(dms[0].p).includes('img.exemplo.com'), 'sem a imagem quando desligada');
	r = await clicar(G, 'modal', 'rst:m:mensagem', equipe, { campos: { titulo: ' ', texto: 'x', botao: 'y' } });
	ok(/não salvei/i.test(r.texto) && dados.lerRestock(G.id).titulo.startsWith('Voltou'), 'título vazio não');
	await clicar(G, 'botao', 'rst:padrao', equipe);
	igual(dados.lerRestock(G.id).titulo, '👋 REABASTECIMENTO!', 'volta ao padrão');
	const comEnvio = (campos: any) => clicar(G, 'modal', 'rst:m:envio', equipe, { campos: { tentativas: '3', intervalo: '5', pausa: '2', validade: '24', dominios: '', ...campos } });
	for (const ruim of [{ tentativas: '0' }, { intervalo: 'x' }, { pausa: '99' }, { validade: '100' }, { dominios: 'nao é site' }, { dominios: 'localhost' }]) ok(/não salvei/i.test((await comEnvio(ruim)).texto) && dados.lerRestock(G.id).tentativas === 5, `envio que não serve: ${JSON.stringify(ruim)}`);
	await comEnvio({ dominios: 'https://Loja2.com.br/x' });
	igual([dados.lerRestock(G.id).tentativas, dados.lerRestock(G.id).dominios], [3, ['loja2.com.br']], 'envio salvo');

	// ---------- A sessão do cliente ----------
	conta.fora = true;
	esquecer();
	igual((await cliente(pessoa(1), 'inscrever', 'nitro')).status, 502, 'Minha Conta fora do ar: diz para tentar depois');
	conta.fora = false;
}, { errosEsperados: /Discord ID/ });
