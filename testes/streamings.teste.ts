/* Administração de streamings: os avisos do site viram assinaturas de 30 dias, renovações somam, e a DM sai uma vez por dia nos últimos 7. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, HORA, MINUTO, andar, cl, cliente, est, iso, naDm, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, botoesDe, canal, cargo, checarModal, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, idsDe, igual, membro, menusDe, novoId, ok } from './apoio/discord';

const D = require(`${SRC}/streamings/dados`), A = require(`${SRC}/streamings/assinaturas`), rodada = require(`${SRC}/streamings/rodada`), S = require(`${SRC}/streamings/site`);
const comando = require(`${SRC}/streamings/comando`), painel = require(`${SRC}/streamings/painel`);
const dadosTk = require(`${SRC}/tickets/dados`);
const { partesNoFuso, FUSO_BRASILIA } = require(`${SRC}/util/tempo`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);

const NETFLIX = 'prod_178693887580184319350851395', DISNEY = 'prod_1786938888344551404784185285540265';
let n = 0;
const item = (mais: any = {}) => ({ id: `li_${++n}`, produto_id: NETFLIX, produto: 'Netflix', opcao_id: 'var_1', opcao: 'Perfil privado', categoria: 'Streamings', quantidade: 1, duracao_dias: 30, ...mais });
/** Um pedido como o site guarda; `avisar` põe na fila a situação dele de agora. */
const pedido = (discord: string | null, itens: any[] = [item()], mais: any = {}) => ({ seq: 0, id: `ord_S${++n}`, pagamento: 'pago', aprovado_em: iso(), discord, email: `c${n}@exemplo.com`, nome: null as string | null, itens, ...mais });
const avisar = (p: any, tipo = 'COMPRA_APROVADA', forcar: any = {}) => {
	const e = { id: `stm_${++n}`, versao: 1, tipo: `STREAMING_${tipo}`, criado_em: iso(), sequencia: ++p.seq, pedido: { id: p.id, pagamento: p.pagamento, aprovado_em: p.aprovado_em, encerrado_em: null }, cliente: { nome: p.nome, email: p.email, discord_id: p.discord, vinculado: !!p.discord }, itens: structuredClone(p.itens), ...forcar };
	site.avisosDe.streamings.push(e);
	return e;
};

conferir('administração de streamings', async () => {
	const G = criarServidor('770000000000000041', 'Rei dos Nitros', DONO);
	const cAdm = cargo(G, novoId(), 'Administração', 4, 0n);
	const chefe = membro(G, novoId(), [cAdm]), sup = membro(G, novoId(), []);
	require(`${SRC}/permissoes`).salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n'));
	const rodar = async (ms = MINUTO + 1000) => (andar(ms), await rodada.rodadaDosStreamings(client));
	const lista = () => D.listar(G.id), ver = (k: number) => D.verAssinatura(G.id, k), ultima = () => lista().at(-1);
	const sit = (k: number) => D.situacaoDa(ver(k));
	const dms = (u: any) => u.chegou.filter((m: any) => /PRÓXIMA DO VENCIMENTO/.test(comoJson(m.p)));
	/** Anda até esta hora de Brasília, `dias` dias à frente. */
	const irPara = (dias: number, hora: number) => {
		const p = partesNoFuso(Date.now(), FUSO_BRASILIA);
		andar(dias * DIA + (hora - p.hora) * HORA - p.minuto * MINUTO);
	};
	const cmd = (sub: string, opcoes: any = {}, quem = chefe) => cl(G, 'comando', 'x', quem, { commandName: 'streaming', opcoes: { sub, ...opcoes } });

	// ---------- Desligada, permissão e ligar ----------
	const ana = cliente('Ana', G), bia = cliente('Bia', G), caio = cliente('Caio', G);
	const p1 = pedido(ana.id, undefined, { email: 'ana.compra@exemplo.com', nome: 'Ana Silva' });
	const e1 = avisar(p1);
	await rodar();
	igual([quantas('streamings/eventos/pegar'), lista().length], [0, 0], 'vem desligada: nada é buscado, e o aviso espera no site');
	ok(!/ADMINISTRAÇÃO DE STREAMINGS/.test((await cl(G, 'botao', 'stm:inicio', sup)).texto) && !/Em andamento/.test((await cmd('listar', {}, sup)).texto), 'só quem cuida dos streamings usa o painel e o comando');
	let x = await cl(G, 'botao', 'stm:inicio', chefe);
	checarPainel('Streamings', x.ultimo, { emojiDoUsuario: true });
	const criados: any[] = [];
	const criar = G.channels.create;
	G.channels.create = async (o: any) => (criados.push(o), podeTudo(await criar(o)));
	irPara(1, 8);
	x = await cl(G, 'botao', 'stm:ligar', chefe);
	checarPainel('Ligada', x.ultimo, { emojiDoUsuario: true });
	const doCanal = criados.find((o) => o.name === '📺・admin-streamings');
	ok(doCanal && doCanal.permissionOverwrites.some((o: any) => o.id === G.roles.everyone.id && o.deny.length), 'cria o canal 📺・admin-streamings, fechado para todos', criados.map((c) => c.name));
	const adm = G.channels.cache.get(D.lerConfig(G.id).canalId);
	const cartoes = () => adm.mensagens.map((m: any) => comoJson(m.p ?? m));

	// ---------- Compra aprovada ----------
	igual([lista().length, site.avisosDe.streamings.length], [1, 0], 'liga, busca, registra e confirma');
	const a1 = ver(1);
	igual([a1.pessoa, a1.produto, a1.opcao, D.diasRestantes(a1.venc, a1.inicio), a1.compras[0].pedido, sit(1)], [ana.id, 'Netflix', 'Perfil privado', 30, p1.id, 'ativa'], 'cliente, produto, pedido e 30 dias');
	ok(!/ana\.compra|Ana Silva/.test(JSON.stringify(D.verDados(G.id))) && D.clienteDa(a1).email === 'ana.compra@exemplo.com', 'nome e e-mail cifrados no disco');
	igual(cartoes().length, 1, 'um cartão no canal');
	ok(['📥 NOVA ASSINATURA REGISTRADA', `<@${ana.id}>`, 'Netflix (Perfil privado)', p1.id, 'ana.compra@exemplo.com', D.emData(a1.inicio), D.emData(a1.venc), '30 dias', '🟢 ATIVA', 'ST-0001'].every((t) => cartoes()[0].includes(t)), 'o cartão tem tudo o que o documento pede', cartoes()[0]);
	site.avisosDe.streamings.push(e1);
	avisar(p1);
	await rodar();
	igual([lista().length, cartoes().length, site.avisosDe.streamings.length], [1, 1, 0], 'o mesmo aviso, e outro do mesmo pedido: confirma e não repete');
	ok(!/ana\.compra/.test(await registrado()), 'sem e-mail nos registros');

	// ---------- Vários itens e quantidade ----------
	avisar(pedido(bia.id, [item({ quantidade: 2 }), item({ produto_id: DISNEY, produto: 'Disney', opcao: null, duracao_dias: null })]));
	await rodar();
	igual(lista().slice(1).map((a: any) => [a.n, a.produto, D.diasRestantes(a.venc, a.inicio)]), [[2, 'Netflix', 30], [3, 'Netflix', 30], [4, 'Disney', 30]], '2 unidades são duas assinaturas, e cada item é a sua');

	// ---------- Recusas ----------
	const ruins: [string, any][] = [
		['formato', { itens: [] }], ['formato', { cliente: null }], ['formato', { itens: [item(), 'x'] }],
		['pedido_invalido', { pedido: { id: 'a b', pagamento: 'pago', aprovado_em: iso() } }], ['pedido_invalido', { sequencia: '1' }],
		['pagamento_invalido', { pedido: { id: 'ord_x', pagamento: 'pendente', aprovado_em: iso() } }], ['pagamento_invalido', { pedido: { id: 'ord_x', pagamento: 'pago', aprovado_em: null } }],
		['discord_invalido', { cliente: { nome: null, email: null, discord_id: '12', vinculado: true } }],
		['item_invalido', { itens: [item({ quantidade: 0 })] }], ['item_invalido', { itens: [item({ duracao_dias: 401 })] }], ['item_invalido', { itens: [item(), item({ produto: null })] }],
	];
	for (const [, f] of ruins) avisar(pedido(ana.id), 'COMPRA_APROVADA', f);
	const caioP = pedido(null);
	avisar(caioP);
	await rodar();
	igual(site.recusadosDe.streamings.map((r) => r.motivo), ruins.map((r) => r[0]), 'recusa com o motivo do contrato');
	igual([site.avisosDe.streamings.length, lista().length, ultima().pessoa], [0, 5, null], 'os recusados não seguram os certos; sem Discord também registra');
	ok(/Avisos do site recusados/.test(await registrado()), 'a equipe sabe dos recusados');
	ok(/sem Discord vinculado/.test(cartoes().at(-1)), 'o cartão diz que falta o Discord');

	// ---------- Discord ligado depois ----------
	caioP.discord = caio.id;
	avisar(caioP, 'CLIENTE_ATUALIZADO');
	await rodar();
	igual([ver(5).pessoa, lista().length], [caio.id, 5], 'vinculou depois: a assinatura ganha o Discord');
	const velho = avisar(caioP, 'CLIENTE_ATUALIZADO', { cliente: { nome: null, email: null, discord_id: null, vinculado: false } });
	velho.sequencia = 1;
	await rodar();
	igual([ver(5).pessoa, site.avisosDe.streamings.length], [caio.id, 0], 'aviso com sequência velha: confirma e ignora');

	// ---------- Os 7 avisos ----------
	const venc1 = ver(1).venc;
	igual([dms(ana).length, dms(bia).length], [0, 0], 'longe do vencimento ninguém recebe');
	irPara(D.diasRestantes(venc1) - 8, 11);
	await rodar(0);
	igual(dms(ana).length, 0, '8 dias antes: ainda não');
	irPara(1, 9);
	await rodar(0);
	igual([dms(ana).length, sit(1)], [0, 'proxima'], '7 dias antes, cedo demais: espera a hora escolhida');
	irPara(0, 10);
	await rodar(0);
	await rodar();
	await rodar(3 * HORA);
	igual(dms(ana).length, 1, 'às 10h sai uma, e só uma no dia');
	let dm = comoJson(dms(ana)[0].p);
	ok(['⏳ SUA ASSINATURA ESTÁ PRÓXIMA DO VENCIMENTO!', '**Netflix**', D.emData(venc1), '**Dias restantes:** 7', 'Deseja continuar aproveitando seu acesso?', 'SOLICITAR RENOVAÇÃO'].every((t) => dm.includes(t)) && !/exemplo\.com|ord_/.test(dm), 'a mensagem do documento, sem e-mail nem pedido', dm);
	// Reinício: o estado vem do disco
	rodada.pararStreamings();
	rodada.iniciarStreamings(client);
	await esperar(20);
	rodada.pararStreamings();
	igual(dms(ana).length, 1, 'reiniciar não repete');
	// Dois dias desligado: sai só o de hoje
	irPara(3, 15);
	await rodar(0);
	dm = comoJson(dms(ana)[0].p);
	ok(dms(ana).length === 2 && dm.includes('**Dias restantes:** 4'), 'depois de 2 dias parado, manda o de hoje e não os atrasados', dm);

	// ---------- Falhas de DM ----------
	const falhas = () => cartoes().filter((c: string) => c.includes('NÃO RECEBEU')).length;
	const antesDaFalha = falhas();
	est.fechada.add(ana.id);
	irPara(1, 10);
	await rodar(0);
	await rodar();
	irPara(1, 10);
	await rodar(0);
	igual([falhas() - antesDaFalha, ver(1).avisos.map((v: any) => [v.dias, v.ok])], [1, [[7, true], [4, true], [3, false], [2, false]]], 'DM fechada: um cartão no período, e cada dia no histórico');
	est.fechada.clear();
	est.foraDepois.add(ana.id);
	irPara(1, 10);
	await rodar(0);
	igual([dms(ana).length, !!ver(1).envio], [3, true], 'a resposta do Discord se perdeu: fica para conferir');
	await rodar(5 * MINUTO);
	igual([dms(ana).length, ver(1).envio, ver(1).avisos.at(-1).ok], [3, null, true], 'acha a DM que já tinha chegado e não manda outra');

	// ---------- O botão da DM ----------
	const bot = botoesDe(dms(ana)[0].p)[0].custom_id;
	ok(/só de quem fez a assinatura/.test((await cl(G, 'botao', bot, naDm(bia), { dm: true })).texto), 'outra pessoa não usa o botão');
	ok(/atendimento não está disponível/.test((await cl(G, 'botao', bot, naDm(ana), { dm: true })).texto), 'sem tickets, explica');
	const t = dadosTk.lerTickets(G.id);
	t.config.espera = 0;
	const novaOpcao = (nome: string, compras = false) => ({ ...dadosTk.opcaoPadrao(nome), compras });
	const pTk = { ...dadosTk.painelPadrao(dadosTk.novoIdDePainel(t)), opcoes: [novaOpcao('Dúvidas'), novaOpcao('Renovação de assinatura')] };
	t.paineis.push(pTk);
	dadosTk.salvarTickets(G.id, t);
	x = await cl(G, 'botao', bot, naDm(ana), { dm: true });
	const abertos = () => Object.values(dadosTk.verTickets(G.id).abertos) as any[];
	igual([abertos().length, abertos()[0]?.donoId, abertos()[0]?.opcaoId], [1, ana.id, pTk.opcoes[1].id], 'abre o ticket de verdade, no assunto de renovação');
	ok(/Netflix \(Perfil privado\)/.test(JSON.stringify(abertos()[0].respostas)) && /ST-0001/.test(JSON.stringify(abertos()[0].respostas)), 'o ticket já diz o streaming e a assinatura');
	await rodar();
	ok(cartoes().some((c: string) => c.includes('PEDIU RENOVAÇÃO') && c.includes(abertos()[0].canalId)), 'o canal da equipe recebe o pedido com o link do ticket');
	ok(/já tem um ticket aberto/.test((await cl(G, 'botao', bot, naDm(ana), { dm: true })).texto) && abertos().length === 1, 'tocar de novo não abre outro');

	// ---------- Renovação ----------
	const outras = JSON.stringify([ver(2), ver(3), ver(4), ver(5)].map((a: any) => a.venc));
	avisar(pedido(ana.id, [item({ opcao: 'Conta completa' })]));
	await rodar();
	igual([D.diasRestantes(ver(1).venc, venc1), sit(1), ver(1).opcao, ver(1).pediuEm, lista().length], [30, 'renovada', 'Conta completa', null, 5], 'renova a que ela pediu, mesmo com outro plano: soma 30 dias');
	igual(JSON.stringify([ver(2), ver(3), ver(4), ver(5)].map((a: any) => a.venc)), outras, 'as outras assinaturas não mudam');
	ok(/🔄 ASSINATURA RENOVADA/.test(cartoes().at(-1)) && /🔵 RENOVADA/.test(cartoes().at(-1)), 'registra a renovação');
	const chegaram = dms(ana).length;
	irPara(1, 12);
	await rodar(0);
	igual(dms(ana).length, chegaram, 'os avisos antigos param');
	ok(/já foi renovada e vale até/.test((await cl(G, 'botao', bot, naDm(ana), { dm: true })).texto), 'o botão antigo diz que já renovou');
	// "Não era renovação"
	const sep = idsDe(adm.mensagens.at(-1).p ?? adm.mensagens.at(-1)).find((id: string) => id.startsWith('stm:separar'));
	const doisCartoes = adm.mensagens.flatMap((m: any) => idsDe(m.p ?? m)).filter((id: string) => id?.startsWith('stm:separar')).at(-1);
	x = await cl(G, 'botao', sep ?? doisCartoes, chefe);
	checarPainel('Separada', x.ultimo, { emojiDoUsuario: true });
	igual([ver(1).venc, lista().length, ultima().compras[0].pedido !== ver(1).compras[0].pedido, ultima().pessoa], [venc1, 6, true, ana.id], 'separar: volta a data de antes e cria a outra');
	igual([ver(1).opcao, D.clienteDa(ver(1)).email, ultima().opcao, D.clienteDa(ultima()).email === 'ana.compra@exemplo.com'], ['Perfil privado', 'ana.compra@exemplo.com', 'Conta completa', false], 'e cada uma fica com o seu plano e o seu e-mail');
	ok(/já não está nesta assinatura/.test((await cl(G, 'botao', sep ?? doisCartoes, chefe)).texto) && lista().length === 6, 'separar de novo não repete');

	// ---------- Vencimento ----------
	irPara(3, 12);
	await rodar(0);
	await rodar();
	igual([sit(1), cartoes().filter((c: string) => c.includes('🔴 ASSINATURA VENCIDA') && c.includes('ST-0001')).length], ['vencida', 1], 'venceu: registra uma vez');
	const semDiscordNem = pedido(null, [item({ opcao: 'Perfil privado' })], { email: 'ANA.compra@exemplo.com' });
	avisar(semDiscordNem);
	await rodar();
	igual([sit(1), D.diasRestantes(ver(1).venc), ver(1).pessoa], ['renovada', 30, ana.id], 'depois de vencer, sem Discord e com o mesmo e-mail: renova a partir da compra');
	const outra = cliente('Outra', G);
	avisar(pedido(outra.id, [item()], { email: 'ana.compra@exemplo.com' }));
	await rodar();
	igual([ultima().n, ultima().pessoa], [7, outra.id], 'Discords diferentes são clientes diferentes, mesmo com o e-mail igual');

	// ---------- Reembolso e cancelamento ----------
	semDiscordNem.pagamento = 'reembolsado';
	avisar(semDiscordNem, 'COMPRA_REEMBOLSADA');
	await rodar();
	igual([ver(1).venc, ver(1).cancelada, sit(1)], [venc1, null, 'vencida'], 'reembolso da renovação: tira só os dias dela');
	caioP.pagamento = 'cancelado';
	avisar(caioP, 'COMPRA_CANCELADA');
	await rodar();
	igual([sit(5), ver(5).cancelada.motivo], ['cancelada', 'compra cancelada'], 'a única compra cancelada: a assinatura acaba');
	ok(/⚫ ASSINATURA CANCELADA/.test(cartoes().at(-1)), 'registra o cancelamento');
	caioP.pagamento = 'reembolso_parcial';
	avisar(caioP);
	await rodar();
	ok(sit(5) !== 'cancelada' && lista().length === 7, 'voltou a valer: reativa a mesma, sem criar outra');

	// ---------- Site fora, disco cheio, segredo, rota ----------
	const p9 = pedido(bia.id, [item({ produto_id: DISNEY, produto: 'Disney', opcao: null })]);
	avisar(p9);
	const vencBia = ver(4).venc;
	const escrever = fs.writeFileSync;
	(fs as any).writeFileSync = (arq: any, ...r: any[]) => {
		if (path.basename(String(arq)).startsWith('dados')) throw Object.assign(new Error('x'), { code: 'ENOSPC' });
		return (escrever as any)(arq, ...r);
	};
	await rodar();
	(fs as any).writeFileSync = escrever;
	igual(site.avisosDe.streamings.length, 1, 'disco cheio: não confirma');
	banco.salvarModulo(G.id, 'teste', { ok: 1 });
	await rodar(HORA);
	igual([site.avisosDe.streamings.length, D.diasRestantes(ver(4).venc, Math.max(vencBia, Date.parse(p9.aprovado_em)))], [0, 30], 'com espaço de novo, confirma e conta uma vez só');
	site.fora = true;
	await rodar();
	ok(/Compras de streaming/.test(JSON.stringify(require(`${SRC}/registro/registro`).moduloDeclarado('streamings').problemas(G))), 'site fora: aparece no Diagnóstico');
	site.fora = false;
	site.segredoErrado = true;
	await rodar(HORA);
	ok(/recusou o segredo/.test((await cl(G, 'botao', 'stm:inicio', chefe)).texto), 'segredo errado aparece no painel');
	site.segredoErrado = false;
	site.semFila = 'streamings';
	await rodar(HORA);
	ok(/o site ainda não manda as compras de streaming/.test((await cl(G, 'botao', 'stm:inicio', chefe)).texto), 'site antigo: diz isso em vez de erro');
	site.semFila = '';
	await rodar(11 * MINUTO);
	ok(!S.estadoDoSite().semRota && !S.estadoDoSite().falha, 'volta sozinho quando o site ganha as rotas');

	// ---------- Canal da equipe com problema ----------
	const antesDoCanal = cartoes().length;
	const permissoes = adm.permissionsFor;
	adm.permissionsFor = () => new (require('discord.js').PermissionsBitField)(require('discord.js').PermissionsBitField.All);
	avisar(pedido(novoId()));
	await rodar();
	igual([cartoes().length, D.verDados(G.id).fila.length > 0], [antesDoCanal, true], 'canal público: o e-mail não vai para lá, e o registro espera');
	ok(/todo mundo do servidor vê esse canal/.test((await cl(G, 'botao', 'stm:inicio', chefe)).texto), 'o painel explica');
	adm.permissionsFor = permissoes;
	const mandarNoCanal = adm.send;
	adm.send = async () => { throw erroDoDiscord(50001, 403); };
	await rodar();
	ok(D.verDados(G.id).fila.length > 0 && !!D.lerConfig(G.id).erroDoCanal, 'o Discord recusou: continua na fila');
	adm.send = mandarNoCanal;
	await rodar();
	igual([D.verDados(G.id).fila.length, D.lerConfig(G.id).erroDoCanal], [0, null], 'voltou: posta tudo o que faltava');

	// ---------- Comandos ----------
	const manual = cliente('Manual', G), quemManual = { user: manual, id: manual.id };
	x = await cmd('adicionar', { cliente: quemManual, streaming: DISNEY, plano: 'Perfil público', pedido: 'ord_MANUAL', email: 'm@exemplo.com' });
	checarPainel('Adicionada', x.ultimo, { emojiDoUsuario: true });
	const m = ultima().n;
	igual([ver(m).pessoa, ver(m).pessoaPor, D.diasRestantes(ver(m).venc)], [manual.id, chefe.id, 30], 'adicionar');
	ok(/já tem assinatura/.test((await cmd('adicionar', { cliente: quemManual, streaming: DISNEY, pedido: 'ord_MANUAL' })).texto), 'o mesmo pedido não entra duas vezes');
	const quantasHa = lista().length;
	avisar(pedido(null, [item({ produto_id: DISNEY, produto: 'Disney' })], { id: 'ord_MANUAL' }));
	await rodar();
	igual([lista().length, ver(m).pessoa], [quantasHa, manual.id], 'o aviso do site do pedido que a equipe já registrou não duplica, nem tira o Discord dela');
	for (const [o, r] of [[{ inicio: '31/02/2026' }, /não entendi o início/i], [{ pedido: 'a b' }, /o pedido tem só letras/i], [{ email: 'x' }, /esse e-mail não parece/i]] as const) ok(r.test((await cmd('adicionar', { cliente: quemManual, streaming: DISNEY, ...o })).texto) && lista().length === quantasHa, `adicionar recusa ${JSON.stringify(o)}`);
	const cod = D.codigoDa(m), vencM = ver(m).venc;
	await cmd('renovar', { assinatura: cod, dias: 15 });
	igual(D.diasRestantes(ver(m).venc, vencM), 15, 'renovar soma os dias escolhidos');
	const alvo = D.emData(Date.now() + 5 * DIA);
	x = await cmd('vencimento', { assinatura: cod.toLowerCase(), data: alvo });
	igual([D.emData(ver(m).venc), D.diasRestantes(ver(m).venc), sit(m)], [alvo, 5, 'proxima'], 'vencimento: até o fim do dia escolhido');
	ok(/não entendi a data/i.test((await cmd('vencimento', { assinatura: cod, data: 'amanhã' })).texto), 'data torta não muda nada');
	await cmd('renovar', { assinatura: cod });
	igual(D.diasRestantes(ver(m).venc), 35, 'renovar depois de escolher a data soma nela');
	await cmd('cancelar', { assinatura: cod, motivo: 'pediu para sair' });
	igual([sit(m), ver(m).cancelada.motivo], ['cancelada', 'pediu para sair'], 'cancelar com motivo');
	ok(/reative antes/.test((await cmd('renovar', { assinatura: cod })).texto), 'cancelada não renova');
	const novaDepois = lista().length;
	avisar(pedido(manual.id, [item({ produto_id: DISNEY, produto: 'Disney', opcao: 'Perfil público' })]));
	await rodar();
	igual([sit(m), lista().length], ['cancelada', novaDepois + 1], 'compra nova de quem cancelou: outra assinatura');
	await cl(G, 'botao', `stm:reativar:${m}`, chefe, { efemera: true });
	igual([sit(m), D.diasRestantes(ver(m).venc)], ['renovada', 35], 'reativar volta como era');
	ok([await cmd('buscar', { texto: 'ana.compra@exemplo.com' }), await cmd('buscar', { texto: cod }), await cmd('cliente', { usuario: { user: manual } }), await cmd('listar', { mostrar: 'todas' })].every((r, k) => (checarPainel(`consulta ${k}`, r.ultimo, { emojiDoUsuario: true }), /ST-0/.test(r.texto))), 'buscar, cliente e listar');
	ok(/Não achei/.test((await cmd('buscar', { texto: 'zzz' })).texto), 'busca vazia');
	const respondido: any[] = [];
	const auto = (quem: any, foco: string) => comando.autocompletar({ guild: G, guildId: G.id, member: quem, memberPermissions: quem.permissions, options: { getFocused: () => foco, getSubcommand: () => 'renovar' }, respond: async (r: any) => void respondido.push(r) });
	await auto(chefe, String(m));
	await auto(sup, '');
	igual([respondido[0][0].value, respondido[1]], [cod, []], 'a lista ao escrever: só para a equipe');

	// ---------- A renovação certa, entre duas iguais ----------
	const dupla = cliente('Dupla', G);
	const pDupla = pedido(dupla.id, [item()]);
	avisar(pDupla);
	await rodar();
	const primeira = ultima().n;
	await cmd('adicionar', { cliente: { user: dupla, id: dupla.id }, streaming: NETFLIX, plano: 'Perfil público', dias: 60 });
	const segunda = ultima().n;
	const vencPrimeira = ver(primeira).venc, vencSegunda = ver(segunda).venc;
	A.pediuRenovacao(G.id, segunda, null, null);
	avisar(pedido(dupla.id, [item()]));
	await rodar();
	igual([ver(primeira).venc, D.diasRestantes(ver(segunda).venc, vencSegunda)], [vencPrimeira, 30], 'renova a que a pessoa pediu, e não a outra que combina');
	avisar(pDupla, 'CLIENTE_ATUALIZADO', { cliente: { nome: null, email: pDupla.email, discord_id: dupla.id, vinculado: false } });
	await rodar();
	igual([ver(primeira).pessoa, ver(segunda).pessoa], [null, dupla.id], 'desvinculou: vinculado falso vale mais que o ID; a que a equipe registrou continua');

	// ---------- Site fora na hora do aviso ----------
	const espera = cliente('Espera', G);
	await cmd('adicionar', { cliente: { user: espera, id: espera.id }, streaming: NETFLIX, dias: 5 });
	site.fora = true;
	irPara(1, 10);
	await rodar(0);
	await rodar(HORA);
	igual(dms(espera).length, 0, 'sem ler o site, espera: a pessoa pode ter acabado de renovar');
	await rodar(3 * HORA);
	igual(dms(espera).length, 1, 'depois de 3 horas fora, avisa mesmo assim');
	site.fora = false;
	await rodar(HORA);

	// ---------- Telas ----------
	x = await cl(G, 'lista', 'stm:abrir', chefe, { values: ['1'], efemera: true });
	checarPainel('Assinatura', x.ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'botao', 'stm:hist:1', chefe, { efemera: true });
	checarPainel('Histórico', x.ultimo, { emojiDoUsuario: true });
	ok(/Não chegou: DM fechada/.test(x.texto) && /devolvida, não conta/.test(x.texto), 'o histórico tem os avisos e as compras');
	x = await cl(G, 'botao', 'stm:cartao:1', chefe);
	ok(x.respostas.length === 1 && !x.atualizacoes.length && (Number(x.respostas[0].flags) & 64) !== 0, 'o botão do canal responde só para quem clicou');
	x = await cl(G, 'botao', 'stm:cancelar:1', chefe, { efemera: true });
	checarPainel('Confirmar', x.ultimo, { emojiDoUsuario: true });
	ok(!ver(1).cancelada, 'cancelar pelo painel pede confirmação');
	await cl(G, 'usuarios', 'stm:pessoa:1', chefe, { usuarios: [bia], values: [bia.id], efemera: true });
	igual([ver(1).pessoa, ver(1).pessoaPor], [bia.id, chefe.id], 'a equipe troca o Discord do cliente');
	for (const f of ['vigentes', 'proxima', 'vencida', 'renovada', 'cancelada', 'pediu', 'semdiscord', 'todas']) checarPainel(`lista ${f}`, (await cl(G, 'lista', 'stm:lista', chefe, { values: [f], efemera: true })).ultimo, { emojiDoUsuario: true });
	checarModal('Hora', (await cl(G, 'botao', 'stm:ajustes', chefe)).modal);
	await cl(G, 'modal', 'stm:m:ajustes', chefe, { campos: { hora: '14' } });
	await cl(G, 'modal', 'stm:m:ajustes', chefe, { campos: { hora: '99' } });
	igual(D.lerConfig(G.id).hora, 14, 'a hora muda, e uma impossível é recusada');
	x = await cl(G, 'lista', 'stm:assunto', chefe, { values: [`${pTk.id}|${pTk.opcoes[0].id}`] });
	igual(D.lerConfig(G.id).ticket, { painelId: pTk.id, opcaoId: pTk.opcoes[0].id }, 'escolhe o assunto do ticket');
	const inicio = await cl(G, 'botao', 'stm:inicio', chefe);
	ok(menusDe(inicio.ultimo).length === 2, 'o painel tem o canal e o assunto');
	const daDm = (chefe.user as any).send;
	(chefe.user as any).send = async (p: any) => ((x = p), { id: '1' });
	await cl(G, 'botao', 'stm:testar', chefe);
	(chefe.user as any).send = daDm;
	ok(/Netflix/.test(comoJson(x)), 'o teste chega na DM de quem pediu');

	// ---------- Muitas, e desligar ----------
	for (let k = 0; k < 23; k++) avisar(pedido(novoId()));
	const total = lista().length;
	await rodar();
	igual([lista().length - total, site.avisosDe.streamings.length], [23, 0], 'mais de 10 avisos: lê em partes na mesma volta');
	await rodar();
	checarPainel('Cheia', (await cl(G, 'botao', 'stm:lista:todas:1', chefe, { efemera: true })).ultimo, { emojiDoUsuario: true });
	await cl(G, 'botao', 'stm:ligar', chefe);
	const buscas = quantas('streamings/eventos/pegar');
	irPara(25, 15);
	const tudo = [ana, bia, caio].flatMap(dms).length;
	await rodar(0);
	igual([quantas('streamings/eventos/pegar'), [ana, bia, caio].flatMap(dms).length, /desligada/.test(painel.resumoDosStreamings(G.id))], [buscas, tudo, true], 'desligada: não busca nem manda');
}, { errosEsperados: /Não consegui gravar os dados/ });
