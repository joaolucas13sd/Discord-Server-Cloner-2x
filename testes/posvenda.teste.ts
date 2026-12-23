/* Entregas e avaliações por DM: o contrato do site (reservar, mandar, confirmar), sem repetir e sem vazar, contra um site e um Discord de mentira. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, HORA, LOJA, MINUTO, andar, avaliarNaLoja, avaliou, cl, cliente, daEntrega, entregaNova, est, feedbackDe, iso, kiro, loja, naDm, novidade, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarModal, checarPainel, client, comoJson, conferir, criarServidor, dms, esperar, idsDe, igual, membro, novoId, ok } from './apoio/discord';

const dados = require(`${SRC}/posvenda/dados`);
const rodada = require(`${SRC}/posvenda/rodada`);
const { ritmo } = require(`${SRC}/posvenda/entregas`);
const { formatoDe } = require(`${SRC}/posvenda/formatos`);
const dadosTk = require(`${SRC}/tickets/dados`);
const permissoes = require(`${SRC}/permissoes`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
ritmo.pausa = 0;

const textoDe = (m: any) => comoJson(m.p);
const pedidas = (u: any) => u.chegou.filter((m: any) => /SUA AVALIAÇÃO/.test(textoDe(m)));
const entregues = (u: any) => u.chegou.filter((m: any) => /PEDIDO ENTREGUE|Chegou,/.test(textoDe(m)));
const status = (id: string) => daEntrega(id).estado;
const rodar = () => rodada.rodadaDaPosVenda(client);
/** O relógio do feedback anda a cada minuto. */
const rodarTudo = async (vezes = 1) => {
	for (let k = 0; k < vezes; k++) {
		andar(61_000);
		await rodar();
	}
};

conferir('entregas e avaliações por DM', async () => {
	const G = criarServidor('770000000000000001', 'Rei dos Nitros', DONO);
	const cConf = cargo(G, novoId(), 'Entregas DM', 3, 0n);
	const dono = membro(G, DONO, []), conf = membro(G, novoId(), [cConf]), sup = membro(G, novoId(), []);
	permissoes.salvarCargosDaFuncao(G.id, 'posvenda', [cConf.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText)), geral = podeTudo(canal(G, novoId(), 'geral', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));

	// ---------- Formatos ----------
	const f = (nome: string, conteudos: string[], doSite: string | null = null) => formatoDe({ nome, categoria: null, conteudos }, doSite);
	igual([f('Netflix', ['a@b.com:senha1']), f('Jogo', ['https://arquivos.exemplo.com/x']), f('Nitro', ['ABCD-1234']), f('1.000 Robux', [], 'confirmacao'), f('Nitro', ['x'], 'conta')], ['conta', 'arquivo', 'codigo', 'confirmacao', 'conta'], 'reconhece o formato, e o do site vale mais');

	// ---------- Painel, permissão e ligar ----------
	const ana = cliente('Ana', G), bia = cliente('Bia', G);
	const CODIGO = 'ANAA-SEGR-0001';
	const e1 = entregaNova(ana.id, [CODIGO]);
	let x = await cl(G, 'botao', 'pve:inicio', conf);
	checarPainel('Entregas sem conexão', x.ultimo, { emojiDoUsuario: true });
	ok(/Falta receber os pedidos do site neste servidor/.test(x.texto), 'diz o que falta');
	ok(/antes de ligar, falta/i.test((await cl(G, 'botao', 'pve:ligar', conf)).texto) && !dados.lerEntregas(G.id).ativo, 'sem a conexão não liga');
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);
	await rodar();
	igual([quantas('entrega/pegar'), quantas('feedback/pegar')], [0, 0], 'os dois vêm desligados: nada é buscado');
	x = await cl(G, 'botao', 'pvf:inicio', conf);
	checarPainel('Feedback', x.ultimo, { emojiDoUsuario: true });
	ok(/Falta ligar o \*\*Sistema de Entregas/.test(x.texto), 'as avaliações dependem das entregas');
	ok(!/SISTEMA DE ENTREGAS/.test((await cl(G, 'botao', 'pve:inicio', sup)).texto), 'quem não tem o cargo não abre');
	x = await cl(G, 'botao', 'pve:ligar', conf);
	checarPainel('Confirmar', x.ultimo, { emojiDoUsuario: true });
	ok(/antes da primeira busca não são enviadas/.test(x.texto) && !dados.lerEntregas(G.id).ativo, 'ligar pede confirmação e explica');

	// ---------- Compra liberada → DM → confirmação ----------
	await cl(G, 'botao', 'pve:ligar:sim', conf);
	let noEnvio: any = null;
	est.aoMandar = () => void (noEnvio = JSON.stringify(dados.verMemoria()));
	await rodar();
	est.aoMandar = null;
	ok(JSON.parse(noEnvio).entregas[e1]?.estado === 'mandando' && !noEnvio.includes(CODIGO), 'antes de mandar já está anotado, sem o conteúdo');
	igual([entregues(ana).length, status(e1), site.assinaturaRuim], [1, 'entregue_por_dm', 0], 'o produto chega na DM e o site fica sabendo, com assinatura');
	const dm = entregues(ana)[0];
	checarPainel('DM da entrega', dm.p, { emojiDoUsuario: true });
	const t = textoDe(dm);
	ok([CODIGO, 'Nitro Gaming', daEntrega(e1).pedido.numero, 'Ana', `${LOJA}/account/my_purchases?pedido=${daEntrega(e1).pedido.id}`, `pvdm:pedido:${e1}`].every((s) => t.includes(s)) && !t.includes('pvdm:ticket'), 'com o produto, o pedido e os botões que servem', t);
	const r1 = site.pedidas.find((p) => p.rota === 'entrega/resultado')!.dados.resultados[0];
	igual(r1, { id: e1, ok: true, discord_id: ana.id, mensagem_id: dm.id, canal_id: dm.channelId }, 'a confirmação leva a mensagem de verdade');
	igual([dms.filter((d) => d.para !== ana.id).length, geral.mensagens.length], [0, 0], 'e em mais nenhum lugar');
	await rodar();
	igual(entregues(ana).length, 1, 'não repete');
	// O site esqueceu a confirmação e devolveu a mesma entrega
	daEntrega(e1).estado = 'pronto_para_entrega';
	await rodar();
	igual([entregues(ana).length, status(e1)], [1, 'entregue_por_dm'], 'nem se o site devolver uma que já saiu: só confirmo de novo');

	// ---------- DM fechada, fora do servidor, sem conta ----------
	const caio = cliente('Caio', G), davi = cliente('Davi'), edu = cliente('Edu', G);
	est.fechada.add(caio.id).add(davi.id);
	est.some.add(edu.id);
	const [e2, e3, e4, e5] = [entregaNova(caio.id, ['CAIO-SEGR-1']), entregaNova(davi.id, ['DAVI-SEGR-1']), entregaNova(edu.id, ['EDUU-SEGR-1']), entregaNova(bia.id, ['BIAA-SEGR-1'])];
	await rodar();
	igual([e2, e3, e4].map((id) => [status(id), daEntrega(id).motivo]), [['falha_no_envio', 'dm_fechada'], ['falha_no_envio', 'fora_do_servidor'], ['falha_no_envio', 'usuario_inexistente']], 'não chegou = não é entregue, com o motivo');
	igual([status(e5), entregues(bia).length], ['entregue_por_dm', 1], 'e a dos outros sai');
	ok(/abrir a DM/.test(await registrado()) && /entrar no servidor/.test(await registrado()), 'a equipe sabe o que fazer');

	// ---------- As telas da equipe ----------
	x = await cl(G, 'botao', 'pve:inicio', conf);
	checarPainel('Entregas', x.ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'botao', 'pve:inicio:agora', conf);
	ok(/Precisam da equipe\*\* · 3/.test(x.texto) && /Entregues na DM\*\* · 2/.test(x.texto) && /Falhas no envio\*\* · 3/.test(x.texto), 'os números do site', x.texto);
	const pr = entregaNova(ana.id, [], { estado: 'aguardando_preparacao' });
	for (const fl of ['equipe', 'preparo', 'falhas', 'entregues', 'todas', 'toString']) checarPainel(`Lista ${fl}`, (await cl(G, 'botao', `pve:lista:${fl}`, conf)).ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'botao', 'pve:lista:falhas', conf);
	ok(/DM fechada ou bot bloqueado/.test(x.texto) && !/SEGR/.test(x.texto), 'a lista diz o motivo, sem o conteúdo');
	checarModal('procurar', (await cl(G, 'botao', 'pve:procurar', conf)).modal);
	x = await cl(G, 'modal', 'pve:m:procurar', conf, { campos: { pedido: daEntrega(e2).pedido.numero } });
	ok(x.texto.includes(daEntrega(e2).pedido.numero) && /1 entrega/.test(x.texto), 'procura pelo número do pedido');
	x = await cl(G, 'lista', 'pve:abrir', conf, { values: [e2] });
	checarPainel('Entrega', x.ultimo, { emojiDoUsuario: true });
	ok(x.texto.includes(caio.id) && /Falhou/.test(x.texto) && !/SEGR/.test(x.texto), 'a tela da entrega, sem o conteúdo');
	const desativados = (p: any) => (JSON.parse(comoJson(p)) as any[]).flatMap((l) => l.components ?? []).filter((b: any) => b.disabled).map((b: any) => b.custom_id.split(':')[1]);
	igual(desativados(x.ultimo), ['liberar'], 'falhou: dá para reenviar ou cancelar');
	est.fechada.delete(caio.id);
	x = await cl(G, 'botao', `pve:reenviar:${e2}`, conf);
	await rodar();
	igual([entregues(caio).length, status(e2), daEntrega(e2).reenviada_por.id], [1, 'entregue_por_dm', conf.id], 'Reenviar manda de novo, com quem pediu');
	igual(desativados((await cl(G, 'botao', `pve:pedido:${e2}`, conf)).ultimo), ['liberar', 'reenviar', 'cancelar'], 'entregue: nada para fazer');
	ok(/não deu certo/i.test((await cl(G, 'botao', `pve:reenviar:${e2}`, conf)).texto), 'reenviar o que já chegou: o site recusa e a tela diz');
	igual(entregues(caio).length, 1, 'e não repete');
	checarModal('liberar', (await cl(G, 'botao', `pve:liberar:${pr}`, conf)).modal);
	await cl(G, 'modal', `pve:m:liberar:${pr}`, conf, { campos: { conteudo: 'PREP-SEGR-1', instrucoes: 'Use hoje.' } });
	await rodar();
	ok(status(pr) === 'entregue_por_dm' && /PREP-SEGR-1/.test(textoDe(entregues(ana)[0])) && /Use hoje\./.test(textoDe(entregues(ana)[0])), 'Liberar manda o que a equipe preparou');
	checarModal('cancelar', (await cl(G, 'botao', `pve:cancelar:${e3}`, conf)).modal);
	await cl(G, 'modal', `pve:m:cancelar:${e3}`, conf, { campos: { nota: 'Cliente pediu' } });
	igual([status(e3), daEntrega(e3).nota], ['cancelado', 'Cliente pediu'], 'Cancelar, com o motivo');
	const rbx = entregaNova(ana.id, [], { estado: 'aguardando_preparacao', pedido: { itens_acompanhados: [{ tipo: 'robux' }] } });
	x = await cl(G, 'botao', `pve:pedido:${rbx}`, conf);
	ok(desativados(x.ultimo).includes('liberar') && /saem sozinhos/.test(x.texto), 'Robux e Gamepass não são liberados à mão');
	checarModal('formato', (await cl(G, 'botao', `pve:formato:${e1}`, conf)).modal);
	const semRegra = { formato: ['conta'], liberacao: ['manual'], instrucoes: 'Entre e troque a senha.', link: '' };
	await cl(G, 'modal', `pve:m:formato:${e1}`, conf, { campos: semRegra });
	igual({ ...site.formatos.at(-1), atendente: site.formatos.at(-1)?.atendente.id }, { formato: 'conta', liberacao: 'manual', instrucoes: 'Entre e troque a senha.', alvo: 'produto:prod_nitro', atendente: conf.id }, 'o formato vale para o produto');
	const antesDoLink = site.formatos.length;
	ok(/https/.test((await cl(G, 'modal', `pve:m:formato:${e1}`, conf, { campos: { ...semRegra, link: 'http://x.com' } })).texto) && site.formatos.length === antesDoLink, 'link sem https não salva');
	await cl(G, 'modal', `pve:m:formato:${e1}`, conf, { campos: { ...semRegra, formato: ['tirar'] } });
	igual([site.formatos.at(-1)!.alvo, site.formatos.at(-1)!.remover, site.formatos.at(-1)!.formato], ['produto:prod_nitro', true, undefined], 'e a regra sai');
	for (const b of ['reenviar', 'liberar', 'cancelar', 'formato', 'pedido']) ok(!(await cl(G, 'botao', `pve:${b}:${e4}`, sup)).modal && status(e4) === 'falha_no_envio', `${b}: quem não tem o cargo não usa`);

	// ---------- Discord fora do ar e resposta perdida ----------
	const gabi = cliente('Gabi', G), hugo = cliente('Hugo', G);
	est.foraAntes.add(gabi.id);
	est.foraDepois.add(hugo.id);
	const [e6, e7] = [entregaNova(gabi.id, ['GABI-SEGR-1']), entregaNova(hugo.id, ['HUGO-SEGR-1'])];
	const falhasAntes = logs.mensagens.length;
	await rodar();
	igual([status(e6), status(e7), entregues(hugo).length], ['pronto_para_entrega', 'pronto_para_entrega', 1], 'sem resposta do Discord não é "entregue"');
	await registrado();
	igual(logs.mensagens.length, falhasAntes, 'e uma falha passageira não enche os registros');
	est.foraAntes.clear();
	andar(20 * MINUTO);
	await rodar();
	igual([entregues(gabi).length, entregues(hugo).length, status(e6), status(e7)], [1, 1, 'entregue_por_dm', 'entregue_por_dm'], 'depois chega uma vez só: acho na DM a que já tinha saído');
	igual(daEntrega(e7).mensagem_id, entregues(hugo)[0].id, 'e confirmo com a mensagem certa');

	// Três seguidas: para
	const fila = Array.from({ length: 6 }, (_, k) => cliente(`Fila ${k}`, G));
	for (const u of fila) est.foraAntes.add(u.id);
	const daFila = fila.map((u, k) => entregaNova(u.id, [`FILA-SEGR-${k}`]));
	await rodar();
	igual(daFila.map(status), ['pronto_para_entrega', 'pronto_para_entrega', 'pronto_para_entrega', 'enviando_por_discord', 'pronto_para_entrega', 'pronto_para_entrega'], 'três falhas seguidas: espera a próxima rodada');
	est.foraAntes.clear();
	andar(20 * MINUTO);
	await rodar();
	ok(daFila.every((id) => status(id) === 'entregue_por_dm') && fila.every((u) => entregues(u).length === 1), 'e todos recebem uma vez');

	// ---------- Site fora do ar, confirmação perdida e recusada ----------
	const iris = cliente('Iris', G);
	const e8 = entregaNova(iris.id, ['IRIS-SEGR-1']);
	site.fora = true;
	for (let k = 0; k < 3; k++) await rodar();
	ok(iris.chegou.length === 0 && /não respondeu/.test(rodada.falhaDaPosVenda('entregas')?.motivo), 'site fora: nada sai, e a falha fica à vista');
	ok(/O envio das entregas está com problema/.test(await registrado()), 'com um registro na terceira');
	site.fora = false;
	site.quebradas.add('entrega/resultado');
	await rodar();
	igual([entregues(iris).length, status(e8)], [1, 'enviando_por_discord'], 'mandou, mas a confirmação não passou');
	andar(4 * MINUTO);
	await rodar();
	site.quebradas.clear();
	site.perde.add('entrega/resultado');
	await rodar();
	site.perde.clear();
	await rodar();
	igual([entregues(iris).length, status(e8), daEntrega(e8).confirmacoes, rodada.falhaDaPosVenda('entregas')], [1, 'entregue_por_dm', 1, null], 'ela vai depois, sem outra DM');
	ok(/voltou ao normal/.test(await registrado()), 'e avisa que voltou');
	const vazio = cliente('Vazio', G);
	const e9 = entregaNova(vazio.id, []);
	const e10 = entregaNova('não é um id', ['ZZZZ-SEGR-1']);
	await rodar();
	igual([vazio.chegou.length, daEntrega(e9).motivo, daEntrega(e10).motivo], [0, 'temporario', 'temporario'], 'sem conteúdo ou sem um Discord válido, nada sai');
	Object.assign(daEntrega(e9), { estado: 'cancelado' });
	Object.assign(daEntrega(e10), { estado: 'cancelado' });
	const conta = entregaNova(vazio.id, [], { entrega: { formato: 'confirmacao', conteudos: [] }, produto: { nome: '1.000 Robux' } });
	await rodar();
	ok(status(conta) === 'entregue_por_dm' && /1\.000 Robux/.test(textoDe(entregues(vazio)[0])), 'a confirmação de Robux vai sem conteúdo');
	const grande = entregaNova(vazio.id, Array.from({ length: 120 }, (_, k) => `CHAVE-SEGR-${k}-${'x'.repeat(60)}`));
	await rodar();
	ok(status(grande) === 'entregue_por_dm' && entregues(vazio)[0].p.files?.length === 1, 'uma entrega grande vai em arquivo');

	// ---------- Os botões da DM ----------
	const op = { dm: true };
	const pedidoId = daEntrega(e1).pedido.id;
	loja.pedidos.set(pedidoId, { id: pedidoId, payment_status: 'paid', fulfillment_status: 'fulfilled', paid_at: iso(), created_at: iso(), updated_at: iso(), amount_total: 1990, customer: { discord_id: ana.id, email: 'cliente@exemplo.com' }, line_items: [{ id: 'li_1', product_id: 'prod_nitro', name: 'Nitro Gaming', quantity: 1, unit_amount: 1990, deliveries: [{ id: 'dlv_1', content: CODIGO, created_at: iso() }] }] });
	x = await cl(G, 'botao', `pvdm:pedido:${e1}`, naDm(ana), op);
	checarPainel('Meu pedido', x.ultimo, { emojiDoUsuario: true });
	ok(/Meu pedido/.test(x.texto) && /R\$/.test(x.texto) && !x.texto.includes(CODIGO), 'Meu pedido mostra a situação, sem o conteúdo', x.texto);
	igual(Number(x.adiado.flags), 64, 'só para quem clicou');
	for (const b of ['pedido', 'ticket', 'parar']) ok(/só de quem fez a compra/.test((await cl(G, 'botao', `pvdm:${b}:${e1}`, naDm(bia), op)).texto), `${b}: outra pessoa não usa`);
	loja.fora = true;
	ok(/A loja não respondeu/.test((await cl(G, 'botao', `pvdm:pedido:${e1}`, naDm(ana), op)).texto), 'loja fora: diz para tentar de novo');
	loja.fora = false;
	ok(/não está disponível/.test((await cl(G, 'botao', `pvdm:ticket:${e1}`, naDm(ana), op)).texto), 'sem assunto de ticket: explica');
	const cat = canal(G, novoId(), 'Tickets', ChannelType.GuildCategory);
	const tk = dadosTk.lerTickets(G.id);
	const opc = (nome: string, mais: any = {}) => ({ ...dadosTk.opcaoPadrao(nome), ...mais });
	tk.paineis.push({ ...dadosTk.painelPadrao(dadosTk.novoIdDePainel(tk)), opcoes: [opc('Dúvidas'), opc('Compras', { compras: true }), opc('Gamepass', { gamepass: true })] });
	tk.config.categoriaId = cat.id;
	dadosTk.salvarTickets(G.id, tk);
	x = await cl(G, 'botao', 'pve:botoes', conf);
	checarPainel('Botões', x.ultimo, { emojiDoUsuario: true });
	ok(/Compras/.test(x.texto) && !/Gamepass/.test(x.texto), 'os assuntos que servem');
	x = await cl(G, 'botao', `pvdm:ticket:${e1}`, naDm(ana), op);
	const aberto = Object.values(dadosTk.lerTickets(G.id).abertos ?? dadosTk.lerTickets(G.id).tickets ?? {}).find((k: any) => k.donoId === ana.id);
	ok(/Atendimento aberto/.test(x.texto) && /discord\.com\/channels/.test(x.texto) && JSON.stringify(aberto ?? '').includes(pedidoId), 'Atendimento abre um ticket de verdade com o pedido', x.texto);

	// ---------- Ajustes das entregas ----------
	x = await cl(G, 'botao', 'pve:mensagem', conf);
	checarPainel('Mensagem', x.ultimo, { emojiDoUsuario: true });
	checarModal('textos', (await cl(G, 'botao', 'pve:editar', conf)).modal);
	checarModal('instruções', (await cl(G, 'lista', 'pve:instrucoes', conf, { values: ['conta'] })).modal);
	checarModal('nomes', (await cl(G, 'botao', 'pve:nomes', conf)).modal);
	await cl(G, 'modal', 'pve:m:mensagem', conf, { campos: { titulo: 'Chegou, {USUARIO}', abertura: 'Pedido {PEDIDO} da {LOJA}: {PRODUTO} {NADA}', agradecimento: '' } });
	await cl(G, 'modal', 'pve:m:instrucoes:codigo', conf, { campos: { instrucoes: 'Resgate em {LOJA}.' } });
	await cl(G, 'modal', 'pve:m:botoes', conf, { campos: { avaliar: 'Dar nota', ticket: 'Ajuda', pedido: 'Ver pedido' } });
	await cl(G, 'botao', 'pve:alternar:pedido', conf);
	const nina = cliente('Nina {PEDIDO}', G);
	const e11 = entregaNova(nina.id, ['NINA-1111-2222']);
	await rodar();
	const tn = textoDe(entregues(nina)[0]);
	ok([`Pedido ${daEntrega(e11).pedido.numero} da Rei Dos Nitros: Nitro Gaming {NADA}`, 'Resgate em Rei Dos Nitros.', 'Dar nota', 'Ajuda', `pvdm:ticket:${e11}`].every((s) => tn.includes(s)) && !tn.includes('pvdm:pedido') && !tn.includes('Agradecemos') && tn.includes('Nina {PEDIDO}'), 'a mensagem usa os ajustes, e um nome não vira variável', tn);
	ok(/não podem ficar vazios/.test((await cl(G, 'modal', 'pve:m:mensagem', conf, { campos: { titulo: ' ', abertura: '', agradecimento: '' } })).texto), 'título vazio não salva');
	await cl(G, 'botao', 'pve:padrao', conf);
	igual([dados.lerEntregas(G.id).titulo, dados.lerEntregas(G.id).instrucoes], [dados.PADRAO_DA_ENTREGA.titulo, {}], 'volta ao padrão');
	const escolha = dadosTk.lerTickets(G.id).paineis[0];
	await cl(G, 'lista', 'pve:opcao', conf, { values: [`${escolha.id}:${escolha.opcoes[0].id}`] });
	igual(dados.lerEntregas(G.id).ticket, { painelId: escolha.id, opcaoId: escolha.opcoes[0].id }, 'escolhe o assunto do ticket');
	const antesDoTeste = dms.length;
	x = await cl(G, 'botao', 'pve:testar', dono);
	ok(/Mandei o exemplo/.test(x.texto) && dms.length === antesDoTeste + 1 && dms.at(-1)!.para === DONO && comoJson(dms.at(-1)!.p).includes('EXEMPLO-1234-ABCD'), 'o teste vai para quem pediu');
	checarPainel('DM de teste', dms.at(-1)!.p, { emojiDoUsuario: true });

	// ---------- Avaliações: ligar ----------
	x = await cl(G, 'botao', 'pvf:ligar', conf);
	checarPainel('Confirmar feedback', x.ultimo, { emojiDoUsuario: true });
	await cl(G, 'botao', 'pvf:ligar:sim', conf);
	await rodarTudo(2);
	igual([pedidas(ana).length, site.eventosDeFeedback.length], [0, 0], 'as entregas de antes de ligar não recebem pedido, e o site sabe que li');

	// ---------- O pedido, os lembretes e a avaliação ----------
	const joao = cliente('João', G);
	const e12 = entregaNova(joao.id, ['JOAO-SEGR-1']);
	site.quebradas.add('feedback/confirmar');
	await rodarTudo();
	igual([pedidas(joao).length, site.eventosDeFeedback.length], [0, 1], 'sem conseguir confirmar, a novidade continua no site');
	site.quebradas.clear();
	await rodarTudo();
	igual([pedidas(joao).length, site.eventosDeFeedback.length], [1, 0], 'depois da DM da entrega, uma pede a avaliação');
	const af = pedidas(joao)[0];
	checarPainel('DM da avaliação', af.p, { emojiDoUsuario: true });
	ok(textoDe(af).includes(feedbackDe(e12).link) && !textoDe(af).includes('pvdm:parar') && !textoDe(af).includes('JOAO-SEGR'), 'com o link do site para aquele pedido, sem o conteúdo');
	andar(4 * HORA);
	await rodarTudo();
	igual(pedidas(joao).length, 1, 'antes das 5 horas não lembra');
	andar(HORA);
	await rodarTudo();
	igual(pedidas(joao).length, 2, 'depois de 5 horas lembra');
	// A loja manda a avaliação para o bot, e ele repassa ao site
	avaliarNaLoja(daEntrega(e12).pedido.id);
	andar(5 * HORA);
	await rodarTudo(2);
	igual([pedidas(joao).length, dados.verCiclo(feedbackDe(e12).id).status, site.avaliacoes.length], [2, 'concluido', 1], 'avaliou: para na hora');
	igual(Object.keys(site.avaliacoes[0]).sort(), ['criada_em', 'id', 'pedido_id', 'produto_id', 'variante_id'], 'o site recebe só o que precisa');
	andar(DIA);
	await rodarTudo();
	igual(pedidas(joao).length, 2, 'e não volta');

	// O site diz na hora de lembrar
	const kika = cliente('Kika', G), lia = cliente('Lia', G), max = cliente('Max', G);
	const [e13, e14, e15] = [entregaNova(kika.id, ['KIKA-SEGR-1']), entregaNova(lia.id, ['LIAA-SEGR-1']), entregaNova(max.id, ['MAXX-SEGR-1'])];
	await rodarTudo(2);
	igual([kika, lia, max].map((u) => pedidas(u).length), [1, 1, 1], 'cada um recebe o seu');
	feedbackDe(e13).status = 'concluido';
	novidade('FEEDBACK_CANCELADO', Object.assign(feedbackDe(e14), { status: 'cancelado' }));
	feedbackDe(e15).lembrado = Date.now() + 5 * HORA;
	andar(5 * HORA);
	await rodarTudo();
	igual([[kika, lia, max].map((u) => pedidas(u).length), [e13, e14, e15].map((id) => dados.verCiclo(feedbackDe(id).id).status)], [[1, 1, 1], ['concluido', 'cancelado', 'pendente']], 'avaliou, cancelou ou "recente": nenhuma DM');
	andar(3 * HORA);
	await rodarTudo();
	igual(pedidas(max).length, 2, 'o "recente" tenta de novo depois');

	// Avaliações fora do ar: melhor não lembrar do que lembrar quem já avaliou
	kiro.fora = true;
	andar(6 * HORA);
	await rodarTudo(3);
	ok(pedidas(max).length === 2 && rodada.falhaDaPosVenda('avaliacoes') && !rodada.falhaDaPosVenda('entregas'), 'sem ler as avaliações, nenhum lembrete sai, e as entregas seguem');
	ok(/O envio dos pedidos de avaliação está com problema/.test(await registrado()), 'com um registro');
	kiro.fora = false;
	await rodarTudo();
	igual(pedidas(max).length, 3, 'e volta sozinho');
	const sinais = () => site.pedidas.filter((p) => p.rota === 'feedback/avaliacoes' && !p.dados.avaliacoes.length).length;
	const sinaisAntes = sinais();
	andar(31 * MINUTO);
	await rodarTudo();
	andar(31 * MINUTO);
	await rodarTudo();
	igual(sinais() - sinaisAntes, 2, 'sem avaliações, o site ainda ouve o bot mais de uma vez por hora');
	for (let k = 0; k < 7; k++) avaliarNaLoja(`ord_X${k}`);
	await rodarTudo();
	igual(site.avaliacoes.length, 8, 'várias avaliações vão de 5 em 5');
	site.aviso = 'Falta o webhook da Ereemby.';
	await rodarTudo();
	x = await cl(G, 'botao', 'pvf:inicio', conf);
	checarPainel('Feedback ligado', x.ultimo, { emojiDoUsuario: true });
	ok(/O site avisa: Falta o webhook/.test(x.texto), 'o aviso do site aparece no painel');
	site.aviso = null;

	// ---------- Link estranho, DM fechada, máximo e parar ----------
	const nico = cliente('Nico', G), otto = cliente('Otto', G), pia = cliente('Pia', G);
	const e16 = entregaNova(nico.id, ['NICO-SEGR-1']), e17 = entregaNova(otto.id, ['OTTO-SEGR-1']), e18 = entregaNova(pia.id, ['PIAA-SEGR-1']);
	await rodar();
	feedbackDe(e16).link = 'https://loja.exemplo.com.golpe.com/x';
	est.fechada.add(otto.id);
	await cl(G, 'botao', 'pvf:parar', conf);
	await rodarTudo();
	igual([pedidas(nico).length, /não é da loja/.test(rodada.falhaDaPosVenda('avaliacoes')?.motivo)], [0, true], 'um link de fora da loja não sai');
	Object.assign(feedbackDe(e16), { status: 'concluido' });
	await rodarTudo(3);
	igual([dados.verCiclo(feedbackDe(e17).id).status, feedbackDe(e17).motivo], ['erro', 'dm_fechada'], 'DM fechada: encerra e conta ao site, sem insistir');
	ok(pedidas(pia).length === 1 && textoDe(pedidas(pia)[0]).includes(`pvdm:parar:${feedbackDe(e18).id}`), 'com o botão de parar');
	const fbPia = feedbackDe(e18).id;
	ok(/só de quem fez a compra/.test((await cl(G, 'botao', `pvdm:parar:${fbPia}`, naDm(bia), op)).texto) && dados.verCiclo(fbPia).status === 'pendente', 'outra pessoa não para');
	x = await cl(G, 'botao', `pvdm:parar:${fbPia}`, naDm(pia), op);
	igual([/não mando mais lembretes/.test(x.texto), dados.verCiclo(fbPia).status, feedbackDe(e18).motivo], [true, 'cancelado', 'cliente_recusou'], 'o cliente para, e o site fica sabendo');
	checarModal('lembretes', (await cl(G, 'botao', 'pvf:lembretes', conf)).modal);
	await cl(G, 'modal', 'pvf:m:lembretes', conf, { campos: { intervalo: '2', maximo: '2' } });
	const rui = cliente('Rui', G);
	const e19 = entregaNova(rui.id, ['RUII-SEGR-1']);
	await rodarTudo(2);
	for (let k = 0; k < 3; k++) {
		andar(2 * HORA);
		await rodarTudo();
	}
	igual([pedidas(rui).length, feedbackDe(e19).motivo], [2, 'limite'], 'o máximo encerra');
	for (const fl of ['pendentes', 'avaliados', 'parados', 'toString']) checarPainel(`Avaliações ${fl}`, (await cl(G, 'botao', `pvf:lista:${fl}:0`, conf)).ultimo, { emojiDoUsuario: true });
	checarModal('mensagem do feedback', (await cl(G, 'botao', 'pvf:mensagem', conf)).modal);
	const antesDoFb = dms.length;
	await cl(G, 'botao', 'pvf:testar', dono);
	ok(dms.length === antesDoFb + 1 && /my_purchases\?pedido=ord_EXEMPLO/.test(comoJson(dms.at(-1)!.p)), 'o teste do feedback vai para quem pediu');

	// ---------- Só DM, sem segredo nos registros nem no disco ----------
	await registrado();
	igual(geral.mensagens.length, 0, 'nada em canal público');
	const escritos = logs.mensagens.map((m: any) => comoJson(m)).join('\n');
	banco.salvarPendencias();
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	const resultados = JSON.stringify(site.pedidas.filter((p) => p.rota !== 'entrega/liberar'));
	igual(['-SEGR-', 'CHAVE-SEGR', 'NINA-1111', 'cliente@exemplo.com'].filter((s) => escritos.includes(s) || disco.includes(s) || resultados.includes(s)), [], 'o conteúdo e o e-mail não ficam nos registros, no disco nem voltam ao site');
	ok(!/AVALIAR PRODUTO|PEDIDO ENTREGUE/.test(escritos), 'o canal de registros não pede avaliação');

	// ---------- Desligar no meio e reinício ----------
	const sol = cliente('Sol', G), tito = cliente('Tito', G), uma = cliente('Uma', G);
	const e20 = entregaNova(sol.id, ['SOLL-SEGR-1']);
	await rodarTudo(2);
	est.foraDepois.add(tito.id);
	const [e21, e22] = [entregaNova(tito.id, ['TITO-SEGR-1']), entregaNova(uma.id, ['UMAA-SEGR-1'])];
	site.quebradas.add('entrega/resultado');
	await rodar();
	banco.salvarPendencias();
	rodada.pararPosVenda();
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve(SRC))) delete require.cache[k];
	const de = (m: string) => require(`${SRC}/posvenda/${m}`);
	const novos = { dados: de('dados'), rodada: de('rodada') };
	de('entregas').ritmo.pausa = 0;
	ok(novos.dados !== dados && novos.dados.verEntrega(e22)?.contar && novos.dados.verCiclo(feedbackDe(e20).id)?.enviados === 1, 'o bot novo lê tudo do disco');
	site.quebradas.clear();
	for (let k = 0; k < 3; k++) {
		andar(10 * MINUTO);
		await novos.rodada.rodadaDaPosVenda(client);
	}
	igual([[sol, tito, uma].map((u) => entregues(u).length), pedidas(sol).length, [e21, e22].map(status)], [[1, 1, 1], 1, ['entregue_por_dm', 'entregue_por_dm']], 'depois do reinício nada se repete, nem o que estava no meio');
	andar(2 * HORA);
	for (let k = 0; k < 3; k++) await novos.rodada.rodadaDaPosVenda(client);
	igual(pedidas(sol).length, 2, 'e os lembretes continuam na hora certa');
	avaliou(feedbackDe(e20));
	andar(200 * DIA);
	await novos.rodada.rodadaDaPosVenda(client);
	igual(pedidas(sol).length, 2, 'e param com a avaliação');
	andar(91 * DIA);
	novos.dados.limparMemoria();
	ok(!novos.dados.verEntrega(e1) && !novos.dados.verCiclo(feedbackDe(e12).id), 'o que terminou há mais de 90 dias sai');
}, { errosEsperados: /Unknown|fetch failed/ });
