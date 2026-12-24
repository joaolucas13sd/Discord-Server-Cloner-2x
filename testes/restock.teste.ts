/* Notificações de restock: o contrato do site (reservar, mandar na DM, confirmar), contra um site e um Discord de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, LOJA, MINUTO, andar, cl, cliente, est, podeTudo, quantas, reposicao, site } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarModal, checarPainel, client, comoJson, conferir, criarServidor, dms, esperar, idsDe, igual, membro, novoId, ok } from './apoio/discord';

const dados = require(`${SRC}/restock/dados`);
const envio = require(`${SRC}/restock/envio`);
const pedidosDoSite = require(`${SRC}/pedidos/dados`);
const permissoes = require(`${SRC}/permissoes`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
envio.ritmo.umSegundo = 0;
const rodar = () => envio.rodadaDoRestock(client);
const avisosDe = (u: any) => u.chegou.filter((m: any) => /REABASTECIMENTO/.test(comoJson(m.p)));
const estado = (id: string) => site.avisos.get(id)!.estado;

conferir('avisos de restock', async () => {
	const G = criarServidor('770000000000000011', 'Rei dos Nitros', DONO);
	const cConf = cargo(G, novoId(), 'Restock', 3, 0n);
	const dono = membro(G, DONO, []), conf = membro(G, novoId(), [cConf]), sup = membro(G, novoId(), []);
	permissoes.salvarCargosDaFuncao(G.id, 'restock', [cConf.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText)), geral = podeTudo(canal(G, novoId(), 'geral', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));

	// ---------- Sem a conexão, não roda ----------
	const ana = cliente('Ana', G);
	const [a1] = reposicao([ana.id]);
	await rodar();
	igual([quantas('restock/pegar'), dms.length], [0, 0], 'sem escolher o servidor dos Pedidos do site, não busca');
	let x = await cl(G, 'botao', 'rst:inicio', conf);
	checarPainel('Restock sem conexão', x.ultimo, { emojiDoUsuario: true });
	ok(/Falta receber os pedidos do site neste servidor/.test(x.texto), 'e o painel diz o que falta');
	pedidosDoSite.receberNesteServidor(G.id);
	const segredo = process.env.BOT_SEGREDO;
	delete process.env.BOT_SEGREDO;
	await rodar();
	igual([quantas('restock/pegar'), envio.falhaDoRestock()], [0, null], 'sem o segredo também não, e isso não é uma falha');
	process.env.BOT_SEGREDO = segredo;

	// ---------- Envio normal ----------
	let noEnvio: string | undefined;
	est.aoMandar = () => void (noEnvio = dados.verAviso(a1)?.estado);
	await rodar();
	est.aoMandar = null;
	igual(noEnvio, 'mandando', 'antes de mandar já está anotado');
	igual([avisosDe(ana).length, estado(a1), site.assinaturaRuim], [1, 'enviado', 0], 'conectado, já vem ligado: a DM sai e o site fica sabendo, com assinatura');
	const dm = avisosDe(ana)[0];
	checarPainel('DM de restock', dm.p, { emojiDoUsuario: true });
	const t = comoJson(dm.p);
	ok(['Ana!', 'Nitro Gaming (1 mês)', 'COMPRAR PRODUTO', 'Quantidade disponível:** 7', `${LOJA}/products/nitro?variant=var_1`].every((s) => t.includes(s)), 'com o produto, a quantidade e o link da opção certa', t);
	igual(site.pedidas.find((p) => p.rota === 'restock/resultado')!.dados, { resultados: [{ id: a1, ok: true }] }, 'no formato do contrato');
	await rodar();
	igual(avisosDe(ana).length, 1, 'e não repete');
	Object.assign(site.avisos.get(a1)!, { estado: 'fila', ate: 0 });
	await rodar();
	igual([avisosDe(ana).length, estado(a1)], [1, 'enviado'], 'nem se o site devolver um que já saiu');

	// ---------- DM fechada, fora do servidor, conta que não existe ----------
	const beto = cliente('Beto', G), caio = cliente('Caio'), duda = cliente('Duda', G), eva = cliente('Eva', G), fabi = cliente('Fabi');
	est.fechada.add(beto.id).add(caio.id);
	est.semServidor.add(fabi.id);
	est.some.add(duda.id);
	const [b1, c1, d1, e1, f1] = reposicao([beto.id, caio.id, duda.id, eva.id, fabi.id]);
	await rodar();
	igual([b1, c1, d1, f1].map((id) => site.avisos.get(id)!.motivo), ['dm_fechada', 'fora_do_servidor', 'usuario_inexistente', 'fora_do_servidor'], 'cada motivo vai certo para o site');
	igual([avisosDe(eva).length, estado(e1)], [1, 'enviado'], 'e uma falha não segura os outros');
	andar(DIA);
	const antes = dms.length;
	await rodar();
	igual(dms.length, antes, 'quem falhou de vez não recebe outra tentativa');

	// ---------- Discord fora do ar ----------
	const gabi = cliente('Gabi', G);
	est.foraAntes.add(gabi.id);
	const [g1] = reposicao([gabi.id]);
	await rodar();
	igual([gabi.chegou.length, estado(g1)], [0, 'fila'], 'Discord fora: volta para a fila do site');
	est.foraAntes.clear();
	andar(4 * MINUTO);
	await rodar();
	igual([avisosDe(gabi).length, estado(g1)], [1, 'enviado'], 'e sai depois');
	// Três seguidas: para, sem gastar a vez dos outros
	const fila = Array.from({ length: 6 }, (_, n) => cliente(`Fila ${n}`, G));
	for (const u of fila) est.foraAntes.add(u.id);
	const idsDaFila = reposicao(fila.map((u) => u.id));
	await rodar();
	igual(idsDaFila.map(estado), ['fila', 'fila', 'fila', 'reservado', 'reservado', 'reservado'], 'depois de três falhas seguidas, espera');
	est.foraAntes.clear();
	andar(4 * MINUTO);
	await rodar();
	igual([idsDaFila.every((id) => estado(id) === 'enviado'), fila.every((u) => avisosDe(u).length === 1)], [true, true], 'e todos recebem uma vez');

	// E não busca outro lote enquanto o Discord não responde
	dados.mudarRestock(G.id, (c: any) => void (c.pausa = 30));
	const lote = Array.from({ length: 5 }, (_, n) => cliente(`Lote ${n}`, G));
	for (const u of lote) est.foraAntes.add(u.id);
	const idsDoLote = reposicao(lote.map((u) => u.id));
	await rodar();
	igual(idsDoLote.map((id) => site.avisos.get(id)!.tentativa), [1, 1, 1, 0, 0], 'os outros nem são reservados');
	est.foraAntes.clear();
	andar(4 * MINUTO);
	await rodar();
	ok(lote.every((u) => avisosDe(u).length === 1), 'e recebem depois');
	dados.mudarRestock(G.id, (c: any) => void (c.pausa = 2));

	// O Discord entregou, mas a resposta não chegou
	const hugo = cliente('Hugo', G);
	est.foraDepois.add(hugo.id);
	const [h1] = reposicao([hugo.id]);
	await rodar();
	igual([avisosDe(hugo).length, estado(h1)], [1, 'fila'], 'sem a resposta do Discord, não digo que chegou');
	andar(20 * MINUTO);
	await rodar();
	igual([avisosDe(hugo).length, estado(h1)], [1, 'enviado'], 'acho a mensagem na DM e confirmo, sem repetir');

	// ---------- Loja fora do ar ----------
	const iris = cliente('Iris', G);
	const [i1] = reposicao([iris.id]);
	site.fora = true;
	for (let k = 0; k < 3; k++) await rodar();
	igual(iris.chegou.length, 0, 'site fora do ar: nada sai');
	ok(/não respondeu/.test(envio.falhaDoRestock()?.motivo), 'e a falha fica à vista', envio.falhaDoRestock());
	ok(/Os avisos de restock estão com problema/.test(await registrado()), 'com um registro na terceira');
	site.fora = false;
	await rodar();
	igual([avisosDe(iris).length, estado(i1), envio.falhaDoRestock()], [1, 'enviado', null], 'volta sozinho');
	ok(/voltaram ao normal/.test(await registrado()), 'e avisa');

	// Mandou, mas a confirmação não passou
	const joao = cliente('João', G);
	const [j1] = reposicao([joao.id]);
	site.quebradas.add('restock/resultado');
	await rodar();
	igual([avisosDe(joao).length, estado(j1)], [1, 'reservado'], 'a DM saiu e o site não soube');
	andar(4 * MINUTO);
	await rodar();
	site.quebradas.clear();
	await rodar();
	igual([avisosDe(joao).length, estado(j1)], [1, 'enviado'], 'a confirmação vai depois, sem outra DM');

	// ---------- O que veio do site não é confiável ----------
	const nina = cliente('Nina', G);
	const [n1] = reposicao([nina.id]);
	site.avisos.get(n1)!.link = 'https://loja.exemplo.com.golpe.com/x';
	await rodar();
	igual([nina.chegou.length, /não é da loja/.test(envio.falhaDoRestock()?.motivo)], [0, true], 'um link de fora da loja não sai');
	site.avisos.get(n1)!.estado = 'falha';
	await rodar();

	// ---------- Painel ----------
	x = await cl(G, 'botao', 'rst:atualizar', conf);
	checarPainel('Restock', x.ultimo, { emojiDoUsuario: true });
	ok(/Esperando\*\* · 12/.test(x.texto) && /Enviados\*\* · 1[0-9]/.test(x.texto) && /Últimas reposições/.test(x.texto), 'os números do site e as últimas reposições', x.texto);
	const ids = idsDe(x.ultimo).filter((id: string) => id.startsWith('rst:'));
	igual(ids, ['rst:ligar', 'rst:mensagem', 'rst:envio', 'rst:inscricoes', 'rst:atualizar'], 'os botões');
	ok(!/NOTIFICAÇÕES DE RESTOCK/.test((await cl(G, 'botao', 'rst:ligar', sup)).texto), 'quem não tem o cargo não usa');
	x = await cl(G, 'botao', 'plj:inicio', dono);
	checarPainel('Pedidos do site', x.ultimo, { emojiDoUsuario: true });
	ok(/Avisos de restock\*\* · 12 esperando · \d+ na fila · \d+ enviados · \d+ falhas/.test(x.texto), 'os Pedidos do site também mostram os números', x.texto);
	site.fora = true;
	ok(/não consegui buscar os números/i.test((await cl(G, 'botao', 'rst:atualizar', conf)).texto), 'site fora: explica');
	site.fora = false;
	checarModal('mensagem', (await cl(G, 'botao', 'rst:editar', conf)).modal);
	checarModal('envio', (await cl(G, 'botao', 'rst:envio', conf)).modal);
	const cfg = () => banco.verModulo(G.id, 'restock');
	await cl(G, 'modal', 'rst:m:mensagem', conf, { campos: { titulo: 'Voltou: {NOME_DO_PRODUTO}', texto: 'Oi, {USUARIO}', botao: 'Quero' } });
	await cl(G, 'modal', 'rst:m:envio', conf, { campos: { pausa: '5', dominios: 'https://outra.com.br/x' } });
	igual([cfg().titulo, cfg().pausa, cfg().dominios], ['Voltou: {NOME_DO_PRODUTO}', 5, ['outra.com.br']], 'salva os ajustes');
	ok(/a pausa vai de 1 a 30/.test((await cl(G, 'modal', 'rst:m:envio', conf, { campos: { pausa: '99', dominios: '' } })).texto) && cfg().pausa === 5, 'pausa fora do limite não salva');
	x = await cl(G, 'botao', 'rst:testar', conf);
	igual([dms.at(-1)!.para, /só um teste/.test(comoJson(dms.at(-1)!.p)) && /Voltou: Nitro Gaming/.test(comoJson(dms.at(-1)!.p))], [conf.id, true], 'o teste vai para quem pediu');

	// Desligar
	x = await cl(G, 'botao', 'rst:ligar', conf);
	ok(/3 dias/.test(x.texto) && cfg().ativo === false, 'desligar avisa que o botão some do site');
	const buscas = quantas('restock/pegar');
	const rosa = cliente('Rosa', G);
	reposicao([rosa.id]);
	await rodar();
	igual([quantas('restock/pegar'), rosa.chegou.length], [buscas, 0], 'desligado: não busca nem manda');

	// ---------- Privacidade ----------
	const escritos = await registrado();
	igual([ana, beto, caio, eva, joao].filter((u) => escritos.includes(u.id)).length, 0, 'os registros nunca mostram quem pediu o aviso');
	ok(/Avisos enviados/.test(escritos) && geral.mensagens.length === 0, 'só os números, e nada em outro canal');
	banco.salvarPendencias();
	const disco = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8'));
	const guardado = JSON.stringify(disco, (k, v) => (k === 'configs' ? undefined : v));
	ok(guardado.includes(a1) && !new RegExp(`"restock_envios".*${ana.id}`).test(guardado.slice(guardado.indexOf('restock_envios'), guardado.indexOf('restock_envios') + 20_000)), 'e a memória não guarda o Discord de ninguém');

	// ---------- Reinício entre enviar e confirmar ----------
	await cl(G, 'botao', 'rst:ligar', conf);
	await rodar();
	const lia = cliente('Lia', G), max = cliente('Max', G);
	const [l1, m1] = reposicao([lia.id, max.id]);
	est.foraDepois.add(max.id);
	site.quebradas.add('restock/resultado');
	await rodar();
	banco.salvarPendencias();
	envio.pararRestock();
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve(SRC))) delete require.cache[k];
	const envio2 = require(`${SRC}/restock/envio`);
	const dados2 = require(`${SRC}/restock/dados`);
	envio2.ritmo.umSegundo = 0;
	ok(envio2 !== envio && dados2.verAviso(l1)?.contar, 'o bot novo lê a memória do disco');
	site.quebradas.clear();
	andar(20 * MINUTO);
	await envio2.rodadaDoRestock(client);
	// O site espera um pouco antes de devolver o que ficou como temporário
	andar(4 * MINUTO);
	await envio2.rodadaDoRestock(client);
	igual([lia.chegou.length, max.chegou.length, estado(l1), estado(m1)], [1, 1, 'enviado', 'enviado'], 'depois do reinício ninguém recebe duas vezes');
	andar(91 * DIA);
	dados2.limparMemoria();
	ok(!dados2.verAviso(a1), 'os IDs saem depois de 90 dias');
}, { errosEsperados: /Unknown|fetch failed|Restock:/ });
