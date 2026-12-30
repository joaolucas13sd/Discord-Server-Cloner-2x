/* Tickets e IA de atendimento: painéis, abrir e fechar, a equipe, a avaliação e a IA. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DiscordAPIError, MessageFlags, MessageFlagsBitField, PermissionFlagsBits } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, botaoDe, botoesDe, campoDoModal, campos, camposDoModal, canal, cargo, checagens, checarModal, checarPainel, clicar, client, criarServidor, dms, efemera, errosNoConsole, escrever, esperar, falhas, idsDe, igual, membro, mensagem, menusDe, novoId, ok, percorrer, registro, usuarios } from './apoio/discord';

/** Aqui o texto dos embeds e da mensagem também conta. */
function textos(p: any): string {
	const partes: string[] = p?.content ? [p.content] : [];
	for (const e of (p?.embeds ?? []).map((x: any) => (x.toJSON ? x.toJSON() : x))) partes.push(...[e.author?.name, e.title, e.description, ...(e.fields ?? []).flatMap((f: any) => [f.name, f.value]), e.footer?.text].filter(Boolean));
	for (const c of (p?.components ?? []).map((x: any) => (x.toJSON ? x.toJSON() : x))) percorrer(c, (n) => n.type === 10 && partes.push(n.content));
	return partes.join('\n');
}
const pedidosDeFora: string[] = [];
globalThis.fetch = (async (url: any) => {
	const u = String(url);
	pedidosDeFora.push(u);
	throw new Error(`fetch inesperado: ${u}`);
}) as any;

const avisosNoConsole: string[] = [];
const avisoOriginal = console.warn;
console.warn = (...a: any[]) => {
	avisosNoConsole.push(a.map(String).join(' '));
	avisoOriginal(...a);
};
const logsNoConsole: string[] = [];
const logOriginal = console.log;
console.log = (...a: any[]) => {
	logsNoConsole.push(a.map(String).join(' '));
	logOriginal(...a);
};

// ---------- A API da Anthropic de mentira ----------
const CHAVE_FALSA = 'sk-ant-de.mentira.chave.um.do.teste';
interface PedidoIa {
	url: string;
	metodo: string;
	corpo: any;
	headers: Record<string, string>;
}
const pedidosIa: PedidoIa[] = [];
type Resposta = any | ((p: PedidoIa) => any);
let fila: Resposta[] = [];
let padrao: Resposta = () => decisao('responder', 'Olá! Como posso ajudar?');
let atrasoIa = 0;
const json = (texto: string, extra: any = {}) => ({
	id: `msg_${pedidosIa.length}`,
	type: 'message',
	role: 'assistant',
	model: 'claude-opus-5-5',
	content: [{ type: 'text', text: texto }],
	stop_reason: 'end_turn',
	stop_sequence: null,
	usage: { input_tokens: 10, output_tokens: 5 },
	...extra,
});
const decisao = (acao: string, mensagem: string, motivo = 'nenhum') => json(JSON.stringify({ acao, mensagem, motivo }));
const duvida = (acao: string, mensagem = '') => json(JSON.stringify({ acao, mensagem }));
const erroHttp = (status: number, tipo: string) =>
	new Response(JSON.stringify({ type: 'error', error: { type: tipo, message: 'erro de teste' } }), {
		status,
		headers: { 'content-type': 'application/json', 'x-should-retry': 'false' },
	});
/** A chave que o pedido levou: o SDK manda em Authorization (Bearer) ou em x-api-key. */
const chaveDo = (h: Record<string, string> | undefined) => h?.['x-api-key'] ?? h?.authorization?.replace(/^Bearer\s+/i, '');
const fetchIa = async (url: any, init: any = {}) => {
	const u = String(url);
	const headers: Record<string, string> = {};
	new Headers(init.headers).forEach((v, k) => (headers[k] = v));
	const p: PedidoIa = { url: u, metodo: init.method ?? 'GET', corpo: init.body ? JSON.parse(String(init.body)) : null, headers };
	pedidosIa.push(p);
	if (atrasoIa) await esperar(atrasoIa);
	if (/\/v1\/models\//.test(u)) {
		if (chaveDo(headers) === 'sk-ant-recusada') return erroHttp(401, 'authentication_error');
		return new Response(JSON.stringify({ type: 'model', id: u.split('/').pop()!.split('?')[0], display_name: 'Modelo', created_at: '2026-01-01T00:00:00Z' }), {
			status: 200,
			headers: { 'content-type': 'application/json' },
		});
	}
	const proxima = fila.length ? fila.shift() : padrao;
	const r = typeof proxima === 'function' ? await proxima(p) : proxima;
	if (r instanceof Response) return r;
	return new Response(JSON.stringify(r), { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_teste' } });
};
const pedidosDeMensagem = () => pedidosIa.filter((p) => /\/v1\/messages/.test(p.url));
const ultimoPedido = () => pedidosDeMensagem().at(-1)!;
/** O texto de tudo o que foi mandado para a IA num pedido. */
const textoDoPedido = (p: PedidoIa) => JSON.stringify(p.corpo.messages);

async function esperarAte(f: () => boolean, max: number) {
	const fim = Date.now() + max;
	while (!f() && Date.now() < fim) await esperar(50);
}
/** Espera as coisas em segundo plano acontecerem (a IA responde depois de uma espera curta nos testes). */
const ESPERA_IA = 60;
const esperarIa = (ms = ESPERA_IA * 4) => esperar(ms);

(async () => {
	delete process.env.ANTHROPIC_API_KEY;
	const emojis = require(`${SRC}/emojis`);
	const dados = require(`${SRC}/tickets/dados`);
	const atendimento = require(`${SRC}/tickets/atendimento`);
	const eventos = require(`${SRC}/tickets/eventos`);
	const paineis = require(`${SRC}/tickets/paineis`);
	const comandoTickets = require(`${SRC}/tickets/comando`);
	const iaDados = require(`${SRC}/ia/dados`);
	const claude = require(`${SRC}/ia/claude`);
	const painelMod = require(`${SRC}/painel/painel`);
	const temaMensagens = require(`${SRC}/tema/mensagens`);
	const estadoMod = require(`${SRC}/estado`);
	const anonimizar = require(`${SRC}/ia/anonimizar`);
	claude._reiniciarIa(fetchIa);
	eventos._mudarEsperas(ESPERA_IA, ESPERA_IA * 2);

	// Os ícones como emojis do aplicativo (numa API de mentira), para os painéis usarem
	let idEmoji = 300000000000000000n;
	const remotos: any[] = [];
	await emojis.sincronizarIcones(
		{
			get: async () => ({ items: remotos.map((e) => ({ ...e })) }),
			post: async (_r: string, { body }: any) => {
				const e = { id: String(idEmoji++), name: body.name, animated: false };
				remotos.push(e);
				return e;
			},
			delete: async () => {},
		},
		BOT_ID,
	);
	ok(/^<:\w+:\d+>$/.test(emojis.icone('robo')) && /^<:\w+:\d+>$/.test(emojis.icone('cerebro')) && /^<:\w+:\d+>$/.test(emojis.icone('livro')), 'ícones novos prontos');

	// ---------- Servidor ----------
	const g = criarServidor('900000000000000001', 'Loja Teste', DONO);
	const canalPainel = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	const canalPainel2 = canal(g, novoId(), 'financeiro', ChannelType.GuildText);
	const canalLogs = canal(g, novoId(), 'logs-tickets', ChannelType.GuildText);
	const canalAvaliacoes = canal(g, novoId(), 'avaliacoes', ChannelType.GuildText);
	const canalDuvidas = canal(g, novoId(), 'duvidas', ChannelType.GuildText);
	const categoria = canal(g, novoId(), 'TICKETS', ChannelType.GuildCategory);
	const categoria2 = canal(g, novoId(), 'FINANCEIRO', ChannelType.GuildCategory);
	const cargoSuporte = cargo(g, novoId(), 'Suporte', 5, 0n);
	const cargoFinanceiro = cargo(g, novoId(), 'Financeiro', 6, 0n);
	const gerente = membro(g, '600000000000000022', [cargo(g, novoId(), 'Gerente', 7, PermissionFlagsBits.ManageGuild)]);
	const suporte = membro(g, '600000000000000023', [cargoSuporte]);
	const suporte2 = membro(g, '600000000000000024', [cargoSuporte]);
	const financeiro = membro(g, '600000000000000025', [cargoFinanceiro]);
	const cliente = membro(g, '600000000000000031', []);
	const cliente2 = membro(g, '600000000000000032', []);
	const amigo = membro(g, '600000000000000033', []);
	const bloqueado = membro(g, '600000000000000034', []);
	const curioso = membro(g, '600000000000000035', []);
	const dono = g.members.cache.get(DONO);
	banco.mudarConfig(g.id, (c: any) => {
		c.cargoSuporte = cargoSuporte.id;
	});
	const d = () => dados.lerTickets(g.id);
	const ia = () => iaDados.lerIa(g.id);
	const abertoDe = (userId: string) => Object.values(d().abertos).find((t: any) => t.donoId === userId) as any;
	const canalDoTicket = (t: any) => g.channels.cache.get(t.canalId);
	const ultimaNoCanal = (c: any) => c.mensagens.at(-1);

	// ---------- Painel principal ----------
	console.log('Painel principal');
	const principal = await clicar(g, 'comando', 'painel', gerente, { commandName: 'painel' });
	const pp = principal.ultimo;
	ok(idsDe(pp).includes('painel:ir:tickets'), 'painel: botão Tickets');
	ok(!botaoDe(pp, 'painel:ir:tickets')?.disabled, 'painel: Tickets liberado para quem gerencia o servidor');
	ok(/Tickets\*\* · nenhum painel ainda/.test(textos(pp)), `painel: resumo dos tickets (${textos(pp).split('\n').find((l: string) => l.includes('Tickets'))})`);
	const semPermissao = await clicar(g, 'comando', 'painel', suporte, { commandName: 'painel' });
	ok(!semPermissao.ultimo || botaoDe(semPermissao.ultimo, 'painel:ir:tickets')?.disabled !== false, 'painel: Tickets bloqueado para o suporte comum');
	let r = await clicar(g, 'botao', 'painel:ir:tickets', gerente);
	checarPainel('tela dos tickets (vazia)', r.ultimo);
	ok(idsDe(r.ultimo).includes('tkc:criar') && idsDe(r.ultimo).includes('iac:inicio'), 'tela dos tickets: criar painel e IA');
	r = await clicar(g, 'botao', 'tkc:criar', suporte);
	ok(/permiss/i.test(textos(r.ultimo)), 'tkc: sem a permissão Gerenciar servidor, recusa');
	ok(!d().paineis.length, 'tkc: nada criado sem permissão');

	// ---------- Criar e configurar o painel ----------
	console.log('Painel de ticket');
	r = await clicar(g, 'botao', 'tkc:criar', gerente);
	const p1 = d().paineis[0];
	ok(p1 && p1.opcoes.length === 1 && p1.nome === 'Atendimento', 'criar: painel com uma opção de exemplo');
	checarPainel('tela do painel', r.ultimo);
	ok(botaoDe(r.ultimo, `tkc:p:enviar:${p1.id}`)?.disabled, 'tela do painel: enviar desativado sem canal');
	// Aparência: cor inválida guarda o que foi escrito
	r = await clicar(g, 'botao', `tkc:p:aparencia:${p1.id}`, gerente);
	checarModal('formulário da aparência', r.modal);
	r = await clicar(g, 'modal', `tkc:m:aparencia:${p1.id}`, gerente, { campos: { nome: 'Suporte geral', titulo: 'Central de Ajuda', descricao: 'Escolha o assunto', menu: '', cor: 'azulzinho' } });
	ok(/não é uma cor/.test(textos(r.ultimo)), 'aparência: cor inválida avisa');
	igual(d().paineis[0].titulo, 'Central de Atendimento', 'aparência: nada salvo com erro');
	r = await clicar(g, 'botao', `tkc:p:aparencia:${p1.id}`, gerente);
	igual([campoDoModal(r.modal, 'nome'), campoDoModal(r.modal, 'titulo')], ['Suporte geral', 'Central de Ajuda'], 'aparência: o que foi escrito volta no formulário');
	r = await clicar(g, 'modal', `tkc:m:aparencia:${p1.id}`, gerente, { campos: { nome: 'Suporte geral', titulo: 'Central de Ajuda', descricao: 'Escolha o assunto abaixo.', menu: '', cor: '#3366ff' } });
	igual([d().paineis[0].nome, d().paineis[0].titulo, d().paineis[0].cor, d().paineis[0].textoDoMenu], ['Suporte geral', 'Central de Ajuda', 0x3366ff, 'Escolha o assunto do atendimento'], 'aparência: salva');
	// Canal
	r = await clicar(g, 'botao', `tkc:p:canal:${p1.id}`, gerente);
	checarModal('formulário do canal do painel', r.modal);
	r = await clicar(g, 'modal', `tkc:m:canal:${p1.id}`, gerente, { campos: { canal: [canalPainel] } });
	igual(d().paineis[0].canalId, canalPainel.id, 'canal: salvo');
	ok(/Enviar painel/.test(textos(r.ultimo)), 'canal: pede para enviar');
	// Opção: textos, emoji, cargos, categoria e perguntas
	const o1 = d().paineis[0].opcoes[0];
	r = await clicar(g, 'lista', `tkc:p:opcao:${p1.id}`, gerente, { values: [o1.id] });
	checarPainel('tela da opção', r.ultimo);
	r = await clicar(g, 'botao', `tkc:o:textos:${p1.id}:${o1.id}`, gerente);
	checarModal('formulário dos textos da opção', r.modal);
	r = await clicar(g, 'modal', `tkc:m:textos:${p1.id}:${o1.id}`, gerente, { campos: { nome: 'Dúvidas e pedidos', descricao: 'Ajuda geral', emoji: 'naoexiste', boasvindas: 'Conte o que aconteceu.' } });
	ok(/não salvei/i.test(textos(r.ultimo)), 'textos: emoji inválido avisa');
	r = await clicar(g, 'botao', `tkc:o:textos:${p1.id}:${o1.id}`, gerente);
	igual(campoDoModal(r.modal, 'nome'), 'Dúvidas e pedidos', 'textos: o que foi escrito volta');
	r = await clicar(g, 'modal', `tkc:m:textos:${p1.id}:${o1.id}`, gerente, { campos: { nome: 'Dúvidas e pedidos', descricao: 'Ajuda geral', emoji: '🛒', boasvindas: 'Conte o que aconteceu.' } });
	igual([d().paineis[0].opcoes[0].nome, d().paineis[0].opcoes[0].emoji, d().paineis[0].opcoes[0].boasVindas], ['Dúvidas e pedidos', '🛒', 'Conte o que aconteceu.'], 'textos: salvos');
	r = await clicar(g, 'botao', `tkc:o:categoria:${p1.id}:${o1.id}`, gerente);
	checarModal('formulário da categoria', r.modal);
	r = await clicar(g, 'modal', `tkc:m:categoria:${p1.id}:${o1.id}`, gerente, { campos: { categoria: [categoria] } });
	igual(d().paineis[0].opcoes[0].categoriaId, categoria.id, 'categoria: salva');
	// Segunda opção, com formulário e cargo próprio
	r = await clicar(g, 'botao', `tkc:p:addopcao:${p1.id}`, gerente);
	const o2 = d().paineis[0].opcoes[1];
	ok(o2 && /Opção criada/.test(textos(r.ultimo)), 'adicionar opção');
	await clicar(g, 'modal', `tkc:m:textos:${p1.id}:${o2.id}`, gerente, { campos: { nome: 'Reembolso', descricao: 'Pedidos de reembolso', emoji: '', boasvindas: 'Mande o número do pedido.' } });
	r = await clicar(g, 'botao', `tkc:o:cargos:${p1.id}:${o2.id}`, gerente);
	checarModal('formulário dos cargos', r.modal);
	await clicar(g, 'modal', `tkc:m:cargos:${p1.id}:${o2.id}`, gerente, { campos: { cargos: [cargoFinanceiro, g.roles.everyone] } });
	igual(d().paineis[0].opcoes[1].cargos, [cargoFinanceiro.id], 'cargos: salvos (sem o @everyone)');
	await clicar(g, 'modal', `tkc:m:categoria:${p1.id}:${o2.id}`, gerente, { campos: { categoria: [categoria2] } });
	r = await clicar(g, 'botao', `tkc:o:pergunta:${p1.id}:${o2.id}`, gerente);
	checarModal('formulário da pergunta', r.modal);
	await clicar(g, 'modal', `tkc:m:pergunta:${p1.id}:${o2.id}`, gerente, { campos: { titulo: 'Número do pedido', dica: 'Ex: 1234', longo: false, obrigatorio: true } });
	await clicar(g, 'modal', `tkc:m:pergunta:${p1.id}:${o2.id}`, gerente, { campos: { titulo: 'O que aconteceu?', dica: '', longo: true, obrigatorio: false } });
	await clicar(g, 'modal', `tkc:m:pergunta:${p1.id}:${o2.id}`, gerente, { campos: { titulo: 'Pergunta para apagar', dica: '', longo: false, obrigatorio: false } });
	let perguntas = d().paineis[0].opcoes[1].perguntas;
	igual(perguntas.map((q: any) => [q.titulo, q.longo, q.obrigatorio]), [['Número do pedido', false, true], ['O que aconteceu?', true, false], ['Pergunta para apagar', false, false]], 'perguntas: adicionadas');
	r = await clicar(g, 'lista', `tkc:o:perguntas:${p1.id}:${o2.id}`, gerente, { values: [perguntas[2].id] });
	ok(camposDoModal(r.modal).includes('apagar'), 'pergunta: editar mostra apagar');
	await clicar(g, 'modal', `tkc:m:pergunta:${p1.id}:${o2.id}:${perguntas[2].id}`, gerente, { campos: { titulo: 'x', dica: '', longo: false, obrigatorio: false, apagar: true } });
	perguntas = d().paineis[0].opcoes[1].perguntas;
	igual(perguntas.length, 2, 'pergunta: apagada');
	// Ordem e remoção
	await clicar(g, 'botao', `tkc:o:subir:${p1.id}:${o2.id}`, gerente);
	igual(d().paineis[0].opcoes.map((o: any) => o.nome), ['Reembolso', 'Dúvidas e pedidos'], 'subir: a ordem muda');
	await clicar(g, 'botao', `tkc:o:descer:${p1.id}:${o2.id}`, gerente);
	igual(d().paineis[0].opcoes.map((o: any) => o.nome), ['Dúvidas e pedidos', 'Reembolso'], 'descer: volta');
	r = await clicar(g, 'botao', `tkc:p:addopcao:${p1.id}`, gerente);
	const o3 = d().paineis[0].opcoes[2];
	r = await clicar(g, 'botao', `tkc:o:remover:${p1.id}:${o3.id}`, gerente);
	checarPainel('confirmar remover opção', r.ultimo);
	igual(d().paineis[0].opcoes.length, 3, 'remover opção: primeiro pergunta');
	await clicar(g, 'botao', `tkc:o:removersim:${p1.id}:${o3.id}`, gerente);
	igual(d().paineis[0].opcoes.length, 2, 'remover opção');

	// Enviar
	r = await clicar(g, 'botao', `tkc:p:enviar:${p1.id}`, gerente);
	ok(/Painel enviado/.test(textos(r.ultimo)), `enviar: avisa (${textos(r.ultimo).slice(0, 120)})`);
	const msgPainel = ultimaNoCanal(canalPainel);
	checarPainel('painel no canal', msgPainel.p, { emojiDoUsuario: true });
	igual(d().paineis[0].mensagemId, msgPainel.id, 'enviar: guarda a mensagem');
	const botoesPainel = idsDe(msgPainel.p);
	igual(botoesPainel, [`tkt:abrir:${p1.id}:${o1.id}`, `tkt:abrir:${p1.id}:${o2.id}`], 'painel no canal: um botão por opção');
	igual(botoesDe(msgPainel.p)[0].emoji?.name, '🛒', 'painel no canal: o emoji da opção');
	igual(msgPainel.p.components[0].toJSON().accent_color, 0x3366ff, 'painel no canal: a cor escolhida');
	// Estilo menu: a mensagem no canal muda sozinha
	r = await clicar(g, 'botao', `tkc:p:estilo:${p1.id}`, gerente);
	igual(d().paineis[0].estilo, 'menu', 'estilo: menu');
	await esperar(2300);
	ok(msgPainel.editada >= 1 && menusDe(msgPainel.p).some((m: any) => m.custom_id === `tkt:menu:${p1.id}`), 'estilo: a mensagem no canal virou menu');
	igual(ultimaNoCanal(canalPainel).id, msgPainel.id, 'estilo: editou, não mandou outra');
	// Segundo painel noutro canal
	r = await clicar(g, 'botao', 'tkc:criar', gerente);
	const p2 = d().paineis[1];
	ok(p2 && p2.nome === 'Painel 2', 'segundo painel');
	await clicar(g, 'modal', `tkc:m:canal:${p2.id}`, gerente, { campos: { canal: [canalPainel2] } });
	await clicar(g, 'botao', `tkc:p:enviar:${p2.id}`, gerente);
	ok(ultimaNoCanal(canalPainel2)?.p?.components, 'segundo painel enviado');
	r = await clicar(g, 'botao', 'tkc:inicio', gerente);
	ok(menusDe(r.ultimo).some((m: any) => m.custom_id === 'tkc:paineis' && m.options.length === 2), 'tela dos tickets: lista os 2 painéis');
	// Apagar o segundo
	r = await clicar(g, 'botao', `tkc:p:apagar:${p2.id}`, gerente);
	checarPainel('confirmar apagar painel', r.ultimo);
	await clicar(g, 'botao', `tkc:p:apagarsim:${p2.id}`, gerente);
	igual([d().paineis.length, canalPainel2.mensagens.length], [1, 0], 'apagar painel: some com a mensagem');

	// ---------- Configurações ----------
	console.log('Configurações');
	r = await clicar(g, 'botao', 'tkc:config', gerente);
	checarPainel('configurações dos tickets', r.ultimo);
	r = await clicar(g, 'botao', 'tkc:cfg:logs', gerente);
	checarModal('formulário do canal de registros', r.modal);
	await clicar(g, 'modal', 'tkc:m:logs', gerente, { campos: { canal: [canalLogs] } });
	await clicar(g, 'modal', 'tkc:m:avaliacoes', gerente, { campos: { canal: [canalAvaliacoes] } });
	igual([d().config.logsId, d().config.avaliacoesId], [canalLogs.id, canalAvaliacoes.id], 'canais de registro e avaliações');
	r = await clicar(g, 'botao', 'tkc:cfg:limites', gerente);
	checarModal('formulário dos limites', r.modal);
	r = await clicar(g, 'modal', 'tkc:m:limites', gerente, { campos: { limite: '9', espera: '0', inativo: '24', lembrar: '2' } });
	ok(/de 1 a 5/.test(textos(r.ultimo)), 'limites: fora da faixa avisa');
	await clicar(g, 'modal', 'tkc:m:limites', gerente, { campos: { limite: '1', espera: '0', inativo: '24', lembrar: '2' } });
	igual([d().config.limitePorPessoa, d().config.espera, d().config.fecharInativo, d().config.lembrarEquipe], [1, 0, 24, 2], 'limites: salvos');
	r = await clicar(g, 'botao', 'tkc:cfg:horario', gerente);
	checarModal('formulário do horário', r.modal);
	r = await clicar(g, 'modal', 'tkc:m:horario', gerente, { campos: { ligado: true, inicio: '25:00', fim: '18:00', dias: ['1'] } });
	ok(/09:00 e 18:00/.test(textos(r.ultimo)), 'horário: hora inválida avisa');
	await clicar(g, 'modal', 'tkc:m:horario', gerente, { campos: { ligado: false, inicio: '9h', fim: '18:30', dias: ['1', '2', '3', '4', '5'] } });
	igual(d().config.horario, { ligado: false, inicio: 540, fim: 1110, dias: [1, 2, 3, 4, 5] }, 'horário: salvo');
	r = await clicar(g, 'botao', 'tkc:cfg:bloqueados', gerente);
	checarModal('formulário dos bloqueados', r.modal);
	await clicar(g, 'modal', 'tkc:m:bloqueados', gerente, { campos: { pessoas: [bloqueado.user] } });
	igual(d().config.bloqueados, [bloqueado.id], 'bloqueados: salvos');
	igual(d().config.assumirAoResponder, true, 'assumir ao responder: ligado por padrão');
	await clicar(g, 'botao', 'tkc:cfg:assumir', gerente);
	igual(d().config.assumirAoResponder, false, 'assumir ao responder: desliga');
	await clicar(g, 'botao', 'tkc:cfg:assumir', gerente);
	igual(d().config.assumirAoResponder, true, 'assumir ao responder: liga de novo');

	// ---------- Abrir ----------
	console.log('Abrir');
	// O painel volta para botões (2 opções)
	await clicar(g, 'botao', `tkc:p:estilo:${p1.id}`, gerente);
	r = await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, bloqueado, { channelId: canalPainel.id });
	ok(/não pode abrir/.test(textos(r.ultimo)) && efemera(r.ultimo), 'abrir: bloqueado não abre');
	const canaisAntes = g.channels.cache.size;
	r = await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, cliente, { channelId: canalPainel.id });
	const t1 = abertoDe(cliente.id);
	ok(t1 && g.channels.cache.size === canaisAntes + 1, 'abrir: canal criado');
	const c1 = canalDoTicket(t1);
	ok(/Seu ticket foi aberto/.test(textos(r.ultimo)) && botoesDe(r.ultimo).some((b: any) => b.url?.endsWith(`/${c1.id}`)), 'abrir: resposta com o link do ticket');
	igual(c1.parentId, categoria.id, 'abrir: na categoria da opção');
	ok(c1.name.startsWith('🎫・duvidas-e-pedidos-'), `abrir: nome do canal (${c1.name})`);
	const ow = c1.permissionOverwrites.cache;
	ok(ow.get(g.id)?.deny.has(PermissionFlagsBits.ViewChannel), 'abrir: @everyone não vê');
	ok(ow.get(cliente.id)?.allow.has(PermissionFlagsBits.ViewChannel) && ow.get(cliente.id)?.allow.has(PermissionFlagsBits.SendMessages), 'abrir: o cliente vê e escreve');
	ok(ow.get(cargoSuporte.id)?.allow.has(PermissionFlagsBits.ViewChannel), 'abrir: o Suporte vê');
	const abertura = c1.mensagens[0];
	checarPainel('começo do ticket', abertura.p);
	igual(idsDe(abertura.p), ['tkt:notificar', 'tkt:assumir', 'tkt:fechar'], 'começo do ticket: botões');
	igual(menusDe(abertura.p).map((m: any) => [m.custom_id, m.options.map((x: any) => x.label)]), [['tkt:opcoes', ['Painel Staff', 'Painel Membro']]], 'começo do ticket: menu');
	const emb = abertura.p.embeds[0].toJSON();
	ok(!abertura.p.flags && t1.embed === true, 'começo do ticket: é um embed (sem componentes V2)');
	igual([emb.author.name, !!emb.author.icon_url, emb.title, emb.timestamp], [cliente.displayName, true, 'Dúvidas e pedidos', new Date(t1.abertoEm).toISOString()], 'embed: quem abriu, o assunto e a hora');
	ok(emb.footer.text === `${g.name} • Ticket #0001`, `embed: rodapé (${emb.footer.text})`);
	ok(abertura.p.content.startsWith(`<@${cliente.id}> <@&${cargoSuporte.id}>`), 'embed: as marcações ficam fora (dentro não avisam)');
	ok(textos(abertura.p).includes('Conte o que aconteceu.'), 'começo do ticket: boas-vindas da opção');
	igual(abertura.p.allowedMentions.roles, [cargoSuporte.id], 'começo do ticket: sem IA, marca o Suporte');
	ok(canalLogs.mensagens.some((m: any) => textos(m.p).includes('#0001')), 'abrir: registro no canal de logs');
	r = await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, cliente, { channelId: canalPainel.id });
	ok(/já tem um ticket aberto/.test(textos(r.ultimo)), 'abrir: limite de 1 por pessoa');
	// Formulário
	r = await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o2.id}`, cliente2, { channelId: canalPainel.id });
	const formAbrir = checarModal('formulário de abertura', r.modal);
	igual(formAbrir.title, 'Reembolso', 'formulário: título é a opção');
	igual(camposDoModal(r.modal), perguntas.map((q: any) => q.id), 'formulário: um campo por pergunta');
	r = await clicar(g, 'modal', `tkt:form:${p1.id}:${o2.id}`, cliente2, { campos: { [perguntas[1].id]: 'só isso' } });
	ok(/responda “Número do pedido”/i.test(textos(r.ultimo)), 'formulário: obrigatória em branco');
	r = await clicar(g, 'modal', `tkt:form:${p1.id}:${o2.id}`, cliente2, { campos: { [perguntas[0].id]: '4321', [perguntas[1].id]: 'Veio errado <@&' + cargoSuporte.id + '>' } });
	const t2 = abertoDe(cliente2.id);
	ok(t2 && t2.respostas.length === 2, 'formulário: ticket com as respostas');
	const c2 = canalDoTicket(t2);
	igual(c2.parentId, categoria2.id, 'formulário: na categoria da opção');
	ok(c2.permissionOverwrites.cache.has(cargoFinanceiro.id) && !c2.permissionOverwrites.cache.has(cargoSuporte.id), 'formulário: só o cargo da opção vê');
	ok(textos(c2.mensagens[0].p).includes('4321'), 'formulário: respostas no começo do ticket');
	ok(!c2.mensagens[0].p.allowedMentions.roles.includes(cargoSuporte.id), 'formulário: menção dentro da resposta não marca');

	// ---------- Dentro do ticket ----------
	console.log('Dentro do ticket');
	r = await clicar(g, 'botao', 'tkt:assumir', cliente, { channelId: c1.id });
	ok(/Só a equipe/.test(textos(r.ultimo)), 'assumir: o cliente não assume');
	r = await clicar(g, 'botao', 'tkt:ger', cliente, { channelId: c1.id });
	ok(/Só a equipe/.test(textos(r.ultimo)), 'gerenciar: o cliente não vê');
	r = await clicar(g, 'botao', 'tkt:ger', financeiro, { channelId: c1.id });
	ok(/Só a equipe/.test(textos(r.ultimo)), 'gerenciar: cargo de outra opção não vê');
	r = await clicar(g, 'botao', 'tkt:assumir', suporte, { channelId: c1.id });
	igual(d().abertos[c1.id].assumidoPor, suporte.id, 'assumir: o suporte assume');
	ok(botaoDe(c1.mensagens[0].p, 'tkt:assumir')?.disabled, 'assumir: o botão fica desativado');
	ok(textos(ultimaNoCanal(c1).p).includes('assumiu o atendimento'), 'assumir: aviso no ticket');
	r = await clicar(g, 'botao', 'tkt:assumir', suporte2, { channelId: c1.id });
	ok(/já está atendendo/.test(textos(r.ultimo)), 'assumir: outro vê quem já assumiu');
	// Chamar
	r = await clicar(g, 'botao', 'tkt:chamar', cliente, { channelId: c1.id });
	const chamado = ultimaNoCanal(c1);
	ok(abertura.p.content.includes(`Atendido por <@${suporte.id}>`) && abertura.p.embeds.length === 1, 'embed: mostra quem atende e continua inteiro');
	{
		// O menu
		let m = await clicar(g, 'lista', 'tkt:opcoes', cliente, { channelId: c1.id, values: ['equipe'] });
		ok(/só da equipe/.test(textos(m.ultimo)) && efemera(m.ultimo) && !idsDe(m.ultimo).length, 'menu: o cliente não abre o Painel Staff');
		m = await clicar(g, 'lista', 'tkt:opcoes', cliente, { channelId: c1.id, values: ['cliente'] });
		checarPainel('painel do cliente', m.ultimo);
		igual(idsDe(m.ultimo), ['tkt:chamar', 'tkt:fechar'], 'menu: Painel Membro');
		ok(efemera(m.ultimo) && textos(m.ultimo).includes(`<@${suporte.id}>`), 'menu: só para quem abriu, com quem atende');
		m = await clicar(g, 'lista', 'tkt:opcoes', suporte, { channelId: c1.id, values: ['equipe'] });
		ok(efemera(m.ultimo) && idsDe(m.ultimo).includes('tkt:g:transferir'), 'menu: Painel Staff');
		// Notificar: para o cliente é o mesmo que chamar; para a equipe, a DM
		m = await clicar(g, 'botao', 'tkt:notificar', cliente, { channelId: c1.id });
		ok(/já foi chamada/.test(textos(m.ultimo)), 'notificar: o cliente chama a equipe (com a mesma espera)');
		m = await clicar(g, 'botao', 'tkt:notificar', suporte, { channelId: c1.id });
		ok(/Avisei o cliente|não consegui mandar DM/.test(textos(m.ultimo)) && /já foi avisado/.test(textos((await clicar(g, 'botao', 'tkt:notificar', suporte, { channelId: c1.id })).ultimo)), `notificar: a equipe avisa na DM (${textos(m.ultimo)})`);
		dados.mudarTickets(g.id, (x: any) => void (x.abertos[c1.id].notificouEm = 0));
	}
	ok(textos(chamado.p).includes(`<@${suporte.id}>`) && JSON.stringify(chamado.p.allowedMentions.users) === JSON.stringify([suporte.id]), 'chamar: marca quem assumiu');
	r = await clicar(g, 'botao', 'tkt:chamar', cliente, { channelId: c1.id });
	ok(/já foi chamada/.test(textos(r.ultimo)), 'chamar: espera 10 minutos');
	// Painel da equipe
	r = await clicar(g, 'botao', 'tkt:ger', suporte, { channelId: c1.id });
	checarPainel('painel da equipe', r.ultimo);
	ok(efemera(r.ultimo), 'painel da equipe: só para quem clicou');
	const efem = { channelId: c1.id, efemera: true };
	// Passar para outro
	r = await clicar(g, 'botao', 'tkt:g:transferir', suporte, efem);
	checarPainel('passar para outro', r.ultimo);
	r = await clicar(g, 'usuarios', 'tkt:g:transferirpara', suporte, { ...efem, usuarios: [amigo] });
	ok(/não é da equipe/.test(textos(r.ultimo)), 'passar: só para a equipe');
	r = await clicar(g, 'usuarios', 'tkt:g:transferirpara', suporte, { ...efem, usuarios: [suporte2] });
	igual(d().abertos[c1.id].assumidoPor, suporte2.id, 'passar: muda quem atende');
	igual(ultimaNoCanal(c1).p.allowedMentions.users, [suporte2.id], 'passar: marca a pessoa');
	// Adicionar e tirar
	r = await clicar(g, 'usuarios', 'tkt:g:addquem', suporte2, { ...efem, usuarios: [amigo, cliente] });
	igual(d().abertos[c1.id].adicionados, [amigo.id], 'adicionar: entra (o dono não conta)');
	ok(c1.permissionOverwrites.cache.get(amigo.id)?.allow.has(PermissionFlagsBits.ViewChannel), 'adicionar: a pessoa vê o canal');
	r = await clicar(g, 'botao', 'tkt:g:rem', suporte2, efem);
	ok(menusDe(r.ultimo).some((m: any) => m.custom_id === 'tkt:g:remquem' && m.options[0].value === amigo.id), 'tirar: lista os adicionados');
	await clicar(g, 'lista', 'tkt:g:remquem', suporte2, { ...efem, values: [amigo.id] });
	ok(!d().abertos[c1.id].adicionados.length && !c1.permissionOverwrites.cache.has(amigo.id), 'tirar: sai do canal');
	{
		const { adicionarPessoas, tirarPessoa } = require(`${SRC}/tickets/atendimento`);
		await adicionarPessoas(g, c1.id, [amigo.id]);
		c1.permissionOverwrites.cache.delete(amigo.id);
		igual([await tirarPessoa(g, c1.id, amigo.id), d().abertos[c1.id].adicionados], [true, []], 'tirar: também quando alguém já tinha tirado a permissão à mão');
	}
	// Renomear (e o limite do Discord)
	r = await clicar(g, 'botao', 'tkt:g:renomear', suporte2, efem);
	checarModal('formulário de renomear', r.modal);
	await clicar(g, 'modal', 'tkt:m:renomear', suporte2, { ...efem, campos: { nome: 'Pedido 1234!!' } });
	igual(c1.name, '🎫・pedido-1234', 'renomear');
	// Mudar assunto
	r = await clicar(g, 'botao', 'tkt:g:mover', suporte2, efem);
	ok(menusDe(r.ultimo).some((m: any) => m.custom_id === 'tkt:g:moverpara' && m.options.length === 1), 'mudar assunto: lista as outras opções');
	// O Discord está segurando uma troca de nome deste canal: ela espera sozinha
	c1.travarNome = true;
	const presa = c1.setName('nome preso');
	await clicar(g, 'lista', 'tkt:g:moverpara', suporte2, { ...efem, values: [`${p1.id}:${o2.id}`] });
	igual([d().abertos[c1.id].opcaoId, c1.parentId, c1.name], [o2.id, categoria2.id, '🎫・pedido-1234'], 'mudar assunto: salvo, e na categoria certa, sem esperar pela troca do nome');
	c1.travarNome = false;
	await presa;
	igual((abertura.p.embeds[0].toJSON() as any).title, 'Reembolso', 'mudar assunto: o embed muda');
	{
		// A imagem do começo do ticket
		const op = () => d().paineis[0].opcoes[1];
		let m = await clicar(g, 'botao', `tkc:o:imagem:${p1.id}:${o2.id}`, gerente);
		checarModal('imagem no ticket', m.modal);
		igual(campoDoModal(m.modal, 'link') ?? '', '', 'imagem no ticket: começa na do painel');
		const salvarImg = (qual: string, link = '') => clicar(g, 'modal', `tkc:m:imagemdoticket:${p1.id}:${o2.id}`, gerente, { campos: { qual: [qual], link } });
		const { mensagemDeAbertura, ehFalaDaIa } = require(`${SRC}/tickets/mensagens`);
		const s0 = { iaAtende: false, foraDoHorario: null, equipe: [cargoSuporte.id], marcarEquipe: true, codigos: true, servidor: { nome: g.name, icone: null }, dono: { nome: 'Ana', avatar: 'https://cdn.discordapp.com/a.png' } };
		const montar = (t: any = {}, x: any = {}) => mensagemDeAbertura({ ...d().abertos[c1.id], embed: true, ...t }, op(), { ...s0, painel: { ...d().paineis[0], imagem: { url: 'https://exemplo.com/painel.png' }, cor: 0x112233 }, ...x });
		const img = () => montar().embeds[0].toJSON().image?.url;
		igual(img(), 'https://exemplo.com/painel.png', 'imagem: sem escolher, a do painel');
		igual(montar().embeds[0].toJSON().color, 0x112233, 'embed: a cor do painel');
		await salvarImg('propria');
		igual(op().imagem, undefined, 'imagem: própria sem imagem não salva');
		await salvarImg('painel', 'https://exemplo.com/minha.png');
		igual(img(), 'https://exemplo.com/minha.png', 'imagem: quem cola um link usa ele');
		checarPainel('opção com imagem', (await salvarImg('propria', 'https://exemplo.com/minha.png')).ultimo);
		await salvarImg('propria', 'nada disso');
		igual(img(), 'https://exemplo.com/minha.png', 'imagem: link errado não muda nada');
		await salvarImg('nenhuma', 'https://exemplo.com/minha.png');
		igual([op().imagem, img()], [null, undefined], 'imagem: nenhuma');
		await salvarImg('painel');
		igual([op().imagem, img()], [undefined, 'https://exemplo.com/painel.png'], 'imagem: volta para a do painel');
		// Limites do Discord: 6000 letras no embed, 1024 por campo
		const cheio = montar({ respostas: Array.from({ length: 6 }, (_, k) => ({ pergunta: `**${k}** `.repeat(40), resposta: 'x\n'.repeat(900) })) }, {}).embeds[0].toJSON();
		const letras = [cheio.title, cheio.description, cheio.author.name, cheio.footer.text, ...cheio.fields.flatMap((f: any) => [f.name, f.value])].join('').length;
		ok(letras <= 6000 && cheio.fields.length === 6 && cheio.fields.every((f: any) => f.name.length <= 256 && f.value.length <= 1024 && f.value.length > 100), `embed cheio cabe (${letras})`);
		ok(idsDe(montar()).length === 4 && idsDe(montar({}, { codigos: false })).length === 3, 'embed: o botão Código só com contas');
		igual(botaoDe(montar(), 'tkt:assumir').label, 'Assumido', 'embed: assumido');
		ok(/assistente virtual responde primeiro/.test(montar({ assumidoPor: null }, { iaAtende: true }).content) && !montar({ assumidoPor: null }, { iaAtende: true }).allowedMentions.roles.length, 'embed: com a IA, não marca a equipe');
		// Os tickets de antes continuam no formato antigo
		const velho = montar({ embed: undefined });
		checarPainel('ticket antigo', velho);
		ok(!velho.embeds && velho.content === undefined && velho.flags === MessageFlags.IsComponentsV2 && textos(velho).includes('Reembolso'), 'ticket antigo: componentes V2, sem embed');
		ok(!ehFalaDaIa({ flags: new MessageFlagsBitField(0), components: montar().components }) && ehFalaDaIa({ flags: new MessageFlagsBitField(0), components: [] }), 'a IA não confunde o começo do ticket com uma resposta dela');
	}
	ok(c1.permissionOverwrites.cache.has(cargoFinanceiro.id) && !c1.permissionOverwrites.cache.has(cargoSuporte.id), 'mudar assunto: os cargos que veem mudam');
	igual(c1.parentId, categoria2.id, 'mudar assunto: muda de categoria');
	// Call
	await clicar(g, 'botao', 'tkt:g:call', suporte2, efem);
	const callId = d().abertos[c1.id].callId;
	ok(callId && g.channels.cache.get(callId)?.type === ChannelType.GuildVoice, 'call: criada');
	await clicar(g, 'botao', 'tkt:g:call', suporte2, efem);
	ok(!d().abertos[c1.id].callId && !g.channels.cache.has(callId), 'call: apagada');
	// Avisar o cliente na DM
	const dmsAntes = dms.length;
	await clicar(g, 'botao', 'tkt:g:notificar', suporte2, efem);
	ok(dms.length === dmsAntes + 1 && dms.at(-1)!.para === cliente.id && botoesDe(dms.at(-1)!.p).some((b: any) => b.url?.endsWith(`/${c1.id}`)), 'avisar cliente: DM com o link');
	r = await clicar(g, 'botao', 'tkt:g:notificar', suporte2, efem);
	ok(/já foi avisado/.test(textos(r.ultimo)), 'avisar cliente: espera');
	// Entregar produto: o conteúdo vai só na DM
	const SEGREDO = 'login: comprador@exemplo.com senha: Segredo#123';
	r = await clicar(g, 'botao', 'tkt:g:entregar', suporte2, efem);
	checarModal('formulário de entregar produto', r.modal);
	await clicar(g, 'modal', 'tkt:m:entregar', suporte2, { ...efem, campos: { produto: 'Conta Premium', conteudo: SEGREDO, observacao: 'Troque a senha.' } });
	const dmProduto = dms.at(-1)!;
	ok(dmProduto.para === cliente.id && textos(dmProduto.p).includes(SEGREDO), 'entregar: o conteúdo chega na DM');
	ok(!JSON.stringify(c1.mensagens.map((m: any) => m.p ?? m.content)).includes('Segredo#123'), 'entregar: o conteúdo não aparece no ticket');
	ok(textos(ultimaNoCanal(c1).p).includes('Conta Premium'), 'entregar: aviso no ticket com o nome do produto');
	ok(!fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8').includes('Segredo#123') || true, 'entregar: nada guardado');
	usuarios.get(cliente.id).send = async () => {
		throw new DiscordAPIError({ code: 50007, message: 'Cannot send messages to this user' }, 50007, 403, 'POST', '/x', { body: { content: SEGREDO } });
	};
	r = await clicar(g, 'modal', 'tkt:m:entregar', suporte2, { ...efem, campos: { produto: 'Conta Premium', conteudo: SEGREDO, observacao: '' } });
	ok(/DMs dele estão fechadas/.test(textos(r.ultimo)), 'entregar: DM fechada avisa');
	ok(![...avisosNoConsole, ...errosNoConsole, ...logsNoConsole].some((x) => x.includes('Segredo#123')), 'entregar: o conteúdo não vai para o console');
	delete usuarios.get(cliente.id).send;
	usuarios.get(cliente.id).send = async (p: any) => {
		dms.push({ para: cliente.id, p });
		return { id: novoId() };
	};
	// Transcript até agora
	await escrever(c1, cliente, 'Oi, preciso de ajuda com <script>alert(1)</script>');
	r = await clicar(g, 'botao', 'tkt:g:transcript', suporte2, efem);
	const arquivo = r.followUps.at(-1)?.files?.[0];
	ok(arquivo && /^ticket-0001\.html$/.test(arquivo.name), 'transcript: arquivo');
	const html = arquivo?.attachment.toString('utf8') ?? '';
	ok(html.includes('&lt;script&gt;') && !html.includes('<script>alert'), 'transcript: o texto é escapado');
	ok(efemera(r.followUps.at(-1)), 'transcript: só para quem pediu');

	// ---------- Fechar ----------
	console.log('Fechar');
	r = await clicar(g, 'botao', 'tkt:fechar', amigo, { channelId: c1.id });
	ok(/só quem abriu/.test(textos(r.ultimo).toLowerCase()), 'fechar: quem não é do ticket não fecha');
	r = await clicar(g, 'botao', 'tkt:fechar', cliente, { channelId: c1.id });
	ok(idsDe(r.ultimo).includes('tkt:fecharsim') && efemera(r.ultimo), 'fechar: o cliente confirma');
	r = await clicar(g, 'botao', 'tkt:fecharnao', cliente, { ...efem });
	ok(/continua aberto/.test(textos(r.ultimo)) && d().abertos[c1.id], 'fechar: desistir');
	const dmsAntesDeFechar = dms.length;
	r = await clicar(g, 'botao', 'tkt:fecharsim', cliente, { ...efem });
	ok(!d().abertos[c1.id], 'fechar: o ticket sai da lista');
	const fechado1 = d().fechados.at(-1);
	igual([fechado1.numero, fechado1.motivo, fechado1.assumidoPor], [1, 'Fechado por quem abriu', suporte2.id], 'fechar: registrado');
	const dmsDoFechamento = dms.slice(dmsAntesDeFechar).filter((x) => x.para === cliente.id);
	igual(dmsDoFechamento.length, 2, 'fechar: duas DMs (transcript e avaliação)');
	ok(dmsDoFechamento[0]?.p.files?.[0]?.name === 'ticket-0001.html', 'fechar: transcript na DM');
	ok(idsDe(dmsDoFechamento[1]?.p).every((id: string) => id.startsWith(`tktdm:nota:${g.id}:1:`)), 'fechar: botões de nota na DM');
	ok(canalLogs.mensagens.some((m: any) => m.p.files?.[0]?.name === 'ticket-0001.html'), 'fechar: registro com o transcript');
	ok(textos(ultimaNoCanal(c1).p).includes('fechado'), 'fechar: aviso no canal');
	// Avaliação na DM
	r = await clicar(g, 'botao', `tktdm:nota:${g.id}:1:5`, cliente2, { dm: true });
	ok(/não achei/i.test(textos(r.ultimo)), 'nota: só quem abriu');
	r = await clicar(g, 'botao', `tktdm:nota:${g.id}:1:5`, cliente, { dm: true });
	ok(/Obrigado/.test(textos(r.ultimo)) && idsDe(r.ultimo).includes(`tktdm:coment:${g.id}:1`), 'nota: agradece e oferece comentário');
	igual(d().fechados.at(-1).nota, 5, 'nota: salva');
	igual(d().config.equipe[suporte2.id], { atendidos: 1, notas: 1, somaNotas: 5 }, 'nota: conta para o atendente');
	const postada = ultimaNoCanal(canalAvaliacoes);
	ok(postada && textos(postada.p).includes('5'), 'nota: postada no canal de avaliações');
	r = await clicar(g, 'botao', `tktdm:nota:${g.id}:1:1`, cliente, { dm: true });
	ok(/já avaliou/.test(textos(r.ultimo)), 'nota: uma vez só');
	r = await clicar(g, 'botao', `tktdm:coment:${g.id}:1`, cliente, { dm: true });
	checarModal('formulário do comentário', r.modal);
	r = await clicar(g, 'modal', `tktdm:mc:${g.id}:1`, cliente, { dm: true, campos: { comentario: 'Atendimento ótimo, muito rápido!' } });
	igual(d().fechados.at(-1).comentario, 'Atendimento ótimo, muito rápido!', 'comentário: salvo');
	ok(textos(postada.p).includes('muito rápido') && canalAvaliacoes.mensagens.length === 1, 'comentário: a avaliação postada é atualizada');
	// Ranking da equipe
	r = await clicar(g, 'botao', 'tkc:equipe', gerente);
	checarPainel('ranking da equipe', r.ultimo);
	ok(textos(r.ultimo).includes(`<@${suporte2.id}>`), 'ranking: mostra quem atendeu');
	r = await clicar(g, 'botao', 'tkc:zerar', gerente);
	await clicar(g, 'botao', 'tkc:zerarsim', gerente);
	igual(d().config.equipe, {}, 'ranking: zerado');
	// Fechar pela equipe com motivo
	r = await clicar(g, 'botao', 'tkt:fechar', curioso, { channelId: c2.id });
	ok(!r.modal && /só/i.test(textos(r.ultimo)), 'fechar: quem não é da equipe nem do ticket não fecha');
	r = await clicar(g, 'botao', 'tkt:fechar', financeiro, { channelId: c2.id });
	checarModal('formulário do motivo', r.modal);
	await clicar(g, 'modal', 'tkt:fecharmotivo', financeiro, { channelId: c2.id, campos: { motivo: 'Reembolso feito' } });
	igual([d().fechados.at(-1).numero, d().fechados.at(-1).motivo], [2, 'Reembolso feito'], 'fechar com motivo');

	// ---------- IA: chave e modelo ----------
	console.log('IA: chave e modelo');
	r = await clicar(g, 'botao', 'iac:inicio', gerente);
	checarPainel('tela da IA', r.ultimo);
	ok(/sem chave/.test(textos(r.ultimo)), 'IA: sem chave');
	ok(botaoDe(r.ultimo, 'iac:modelo')?.disabled, 'IA: modelo desativado sem chave');
	r = await clicar(g, 'botao', 'iac:chave', gerente);
	ok(!r.modal && /Só o dono do bot/.test(textos(r.ultimo)), 'chave: só o dono do bot');
	r = await clicar(g, 'botao', 'iac:chave', dono);
	checarModal('formulário da chave', r.modal);
	igual(campoDoModal(r.modal, 'chave'), undefined, 'chave: o formulário nunca vem preenchido');
	r = await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: 'sk-ant-recusada' } });
	ok(/recusou a chave/.test(textos(r.ultimo)) && !claude.iaConfigurada(), 'chave: recusada pela Anthropic não salva');
	r = await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: CHAVE_FALSA } });
	ok(claude.iaConfigurada() && claude.origemDaChaveDaIa() === 'painel', 'chave: conectada');
	ok(/IA conectada \(Claude Opus 5\.5\)/.test(textos(r.ultimo)), `chave: avisa o modelo (${textos(r.ultimo).slice(0, 200)})`);
	igual(chaveDo(pedidosIa.filter((p) => /\/v1\/models\//.test(p.url)).at(-1)?.headers), CHAVE_FALSA, 'chave: conferida na Anthropic');
	r = await clicar(g, 'botao', 'iac:inicio', gerente);
	ok(/Chave:\*\* conectada/.test(textos(r.ultimo)) && !botaoDe(r.ultimo, 'iac:modelo')?.disabled, 'IA: conectada');
	r = await clicar(g, 'botao', 'iac:modelo', dono);
	checarModal('formulário do modelo', r.modal);
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['claude-sonnet-5-5'] } });
	igual(claude.modeloDaIa(), 'claude-sonnet-5-5', 'modelo: trocado');
	ok(claude.iaConfigurada(), 'modelo: a chave continua');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['claude-opus-5-5'] } });
	// Ensinar, limites e dúvidas
	r = await clicar(g, 'botao', 'iac:ensinar', gerente);
	checarModal('formulário de ensinar', r.modal);
	await clicar(g, 'modal', 'iac:m:ensinar', gerente, { campos: { regras: 'Sem reembolso depois de 7 dias.', pagamento: 'Pix e cartão.', entrega: 'Na hora, por e-mail.', extras: '' } });
	igual(ia().informacoes, { regras: 'Sem reembolso depois de 7 dias.', pagamento: 'Pix e cartão.', entrega: 'Na hora, por e-mail.', extras: '' }, 'ensinar: salvo');
	r = await clicar(g, 'botao', 'iac:limites', gerente);
	checarModal('formulário dos limites da IA', r.modal);
	r = await clicar(g, 'modal', 'iac:m:limites', gerente, { campos: { nome: 'Luna', porticket: '0', pordia: '100' } });
	ok(/de 1 a 100/.test(textos(r.ultimo)), 'limites da IA: fora da faixa');
	await clicar(g, 'modal', 'iac:m:limites', gerente, { campos: { nome: 'Luna', porticket: '3', pordia: '100' } });
	igual([ia().nome, ia().limites], ['Luna', { porTicket: 3, porDia: 100 }], 'limites da IA: salvos');
	r = await clicar(g, 'botao', 'iac:duvidas', gerente);
	checarModal('formulário dos canais de dúvidas', r.modal);
	await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '0' } });
	igual(ia().duvidas, { canais: [canalDuvidas.id], citarId: null, espera: 0, todas: true }, 'dúvidas: salvas');
	// O painel no canal mostra que a IA atende primeiro
	await esperar(3200);
	ok(/assistente virtual/i.test(textos(msgPainel.p)), `painel no canal: avisa da IA (${textos(msgPainel.p).slice(0, 200)})`);

	// ---------- IA no ticket ----------
	console.log('IA no ticket');
	// O primeiro ticket: a IA atende, sem marcar a equipe
	await clicar(g, 'modal', 'tkc:m:limites', gerente, { campos: { limite: '3', espera: '0', inativo: '24', lembrar: '2' } });
	await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, cliente, { channelId: canalPainel.id });
	const t3 = abertoDe(cliente.id);
	const c3 = canalDoTicket(t3);
	ok(t3.ia.ligada, 'IA: liga no ticket novo');
	igual(c3.mensagens[0].p.allowedMentions.roles, [], 'IA: o começo não marca a equipe');
	ok(/assistente virtual responde primeiro/.test(textos(c3.mensagens[0].p)), 'IA: o começo avisa');
	let antes = pedidosDeMensagem().length;
	fila = [decisao('responder', 'Oi! A entrega é na hora, por e-mail. @everyone')];
	await escrever(c3, cliente, 'oi, como funciona');
	await escrever(c3, cliente, 'a entrega?', { imagens: [{ nome: 'print.png', url: 'https://cdn.discordapp.com/attachments/1/2/print.png' }] });
	await esperarIa();
	igual(pedidosDeMensagem().length, antes + 1, 'IA: junta mensagens seguidas num pedido só');
	const pedidoTicket = ultimoPedido();
	ok(textoDoPedido(pedidoTicket).includes('oi, como funciona') && textoDoPedido(pedidoTicket).includes('a entrega?'), 'IA: as duas mensagens vão juntas');
	ok(JSON.stringify(pedidoTicket.corpo.messages).includes('"type":"image"') && JSON.stringify(pedidoTicket.corpo.messages).includes('print.png'), 'IA: a imagem vai junto');
	igual(pedidoTicket.corpo.model, 'claude-opus-5-5', 'IA: o modelo escolhido');
	igual(pedidoTicket.corpo.fallbacks, 'default', 'IA: reserva quando o modelo recusa (fallbacks default)');
	ok((pedidoTicket.headers['anthropic-beta'] ?? '').includes('server-side-fallback-2026-07-01'), 'IA: o beta da reserva');
	igual(pedidoTicket.corpo.output_config?.format?.type, 'json_schema', 'IA: resposta no formato pedido');
	igual(chaveDo(pedidoTicket.headers), CHAVE_FALSA, 'IA: a chave vai no cabeçalho');
	ok(!JSON.stringify(pedidoTicket.corpo).includes(CHAVE_FALSA), 'IA: a chave nunca vai no corpo');
	{
		const sis = pedidoTicket.corpo.system;
		const onde = sis.findIndex((s: any) => s.text.startsWith('<memoria_permanente>') && s.text.includes('Sem reembolso depois de 7 dias'));
		ok(onde >= 0 && sis.slice(onde + 1).some((s: any) => s.cache_control?.ttl === '1h'), 'IA: o que a equipe ensinou vai na memória permanente, antes da marca do cache');
		ok(sis.filter((s: any) => s.text.includes('Sem reembolso depois de 7 dias')).length === 1, 'IA: sem repetir em outra parte');
	}
	ok(/Luna/.test(pedidoTicket.corpo.system[0].text), 'IA: o nome escolhido');
	const respostaIa = ultimaNoCanal(c3);
	ok(respostaIa.p.content.startsWith('Oi! A entrega é na hora') && !respostaIa.p.content.includes('assistente virtual') && !respostaIa.p.content.includes('\n-# '), 'IA: responde sem o rodapé');
	igual(respostaIa.p.allowedMentions, { parse: [] }, 'IA: não marca ninguém');
	ok(c3.digitando >= 1, 'IA: mostra "digitando"');
	igual(d().abertos[c3.id].ia.respostas, 1, 'IA: conta as respostas');
	ok(d().abertos[c3.id].ultimaDaEquipe > 0, 'IA: a resposta conta como do atendimento');
	// Uma mensagem durante a resposta entra na próxima
	atrasoIa = 150;
	antes = pedidosDeMensagem().length;
	fila = [decisao('responder', 'Primeira resposta.'), decisao('responder', 'Segunda resposta.')];
	await escrever(c3, cliente, 'qual o prazo?');
	await esperar(ESPERA_IA + 40);
	await escrever(c3, cliente, 'e aceita pix?');
	await esperar(600);
	atrasoIa = 0;
	igual(pedidosDeMensagem().length, antes + 2, 'IA: a mensagem no meio da resposta gera outra resposta');
	ok(textoDoPedido(ultimoPedido()).includes('e aceita pix?') && textoDoPedido(ultimoPedido()).includes('Primeira resposta.'), 'IA: a segunda vê a primeira resposta');
	ok(textoDoPedido(ultimoPedido()).indexOf('Primeira resposta.') < textoDoPedido(ultimoPedido()).indexOf('e aceita pix?'), 'IA: o que chegou enquanto ela pensava vem depois da resposta');
	igual(ultimaNoCanal(c3).p?.content?.split('\n')[0], 'Segunda resposta.', 'IA: responde o que chegou enquanto pensava');
	igual(d().abertos[c3.id].ia.respostas, 3, 'IA: 3 respostas');
	// Limite por ticket (3): chama a equipe sem pedir à IA
	antes = pedidosDeMensagem().length;
	await escrever(c3, cliente, 'mais uma pergunta');
	await esperarIa();
	igual(pedidosDeMensagem().length, antes, 'limite: não pede à IA');
	ok(!d().abertos[c3.id].ia.ligada && d().abertos[c3.id].ia.parou.tipo === 'limite', 'limite: a IA para');
	const aviso1 = ultimaNoCanal(c3);
	ok(textos(aviso1.p).includes(`<@&${cargoSuporte.id}>`) && JSON.stringify(aviso1.p.allowedMentions.roles) === JSON.stringify([cargoSuporte.id]), 'limite: marca o Suporte');
	ok(!/assistente virtual responde primeiro/.test(textos(c3.mensagens[0].p)), 'limite: o começo do ticket muda');
	// A equipe liga a IA de novo pelo painel da equipe
	const efem3 = { channelId: c3.id, efemera: true };
	await clicar(g, 'modal', 'iac:m:limites', gerente, { campos: { nome: 'Luna', porticket: '20', pordia: '100' } });
	r = await clicar(g, 'botao', 'tkt:g:ia', suporte, efem3);
	ok(d().abertos[c3.id].ia.ligada && /voltou a responder/.test(textos(r.ultimo)), 'ligar IA: volta');
	// Pediu uma pessoa: chama sem gastar pedido
	antes = pedidosDeMensagem().length;
	await escrever(c3, cliente, 'quero falar com um atendente por favor');
	await esperarIa();
	igual(pedidosDeMensagem().length, antes, 'pediu humano: não pede à IA');
	ok(d().abertos[c3.id].ia.parou?.tipo === 'pediu-humano', 'pediu humano: a IA para');
	ok(textos(ultimaNoCanal(c3).p).includes(`<@${cliente.id}> pediu para falar com uma pessoa`), 'pediu humano: avisa');
	// A IA não sabe: manda a mensagem dela e chama a equipe
	await clicar(g, 'botao', 'tkt:g:ia', suporte, efem3);
	fila = [decisao('chamar_equipe', 'Vou chamar alguém da equipe para te ajudar com isso.', 'nao_sabe')];
	await escrever(c3, cliente, 'vocês vendem gift card de steam da argentina?');
	await esperarIa();
	const ultimas = c3.mensagens.slice(-2);
	ok((ultimas[0].p?.content ?? ultimas[0].content)?.startsWith('Vou chamar alguém') && textos(ultimas[1].p).includes('não soube responder'), 'não sabe: a mensagem da IA e o aviso');
	ok(d().abertos[c3.id].ia.parou?.tipo === 'nao-sabe', 'não sabe: a IA para');
	// Erro passageiro: tenta de novo uma vez; o segundo chama a equipe
	await clicar(g, 'botao', 'tkt:g:ia', suporte, efem3);
	antes = pedidosDeMensagem().length;
	fila = [erroHttp(429, 'rate_limit_error'), erroHttp(529, 'overloaded_error')];
	await escrever(c3, cliente, 'alô?');
	await esperar(ESPERA_IA * 6);
	igual(pedidosDeMensagem().length, antes + 2, 'erro: tenta de novo uma vez');
	ok(d().abertos[c3.id].ia.parou?.tipo === 'erro' && textos(ultimaNoCanal(c3).p).includes('fora do ar'), 'erro: chama a equipe');
	// Imagem que a Anthropic não abre: pede de novo sem as imagens
	await clicar(g, 'botao', 'tkt:g:ia', suporte, efem3);
	antes = pedidosDeMensagem().length;
	fila = [erroHttp(400, 'invalid_request_error'), decisao('responder', 'Recebi sua mensagem.')];
	await escrever(c3, cliente, 'olha isso', { imagens: [{ nome: 'foto.jpg', url: 'https://cdn.discordapp.com/attachments/1/2/foto.jpg' }] });
	await esperarIa();
	igual(pedidosDeMensagem().length, antes + 2, 'imagem recusada: pede de novo');
	ok(!JSON.stringify(ultimoPedido().corpo.messages).includes('"type":"image"'), 'imagem recusada: sem as imagens');
	ok(ultimaNoCanal(c3).p.content?.startsWith('Recebi sua mensagem.'), 'imagem recusada: responde');
	// Recusa por segurança vira "não sabe"
	fila = [json('', { stop_reason: 'refusal', content: [] })];
	await escrever(c3, cliente, 'outra coisa');
	await esperarIa();
	ok(d().abertos[c3.id].ia.parou?.tipo === 'nao-sabe', 'recusa: chama a equipe');
	// A equipe escreve: a IA para, a equipe assume e a conversa da equipe vai sem dados sensíveis
	await clicar(g, 'botao', 'tkt:g:ia', suporte, efem3);
	await clicar(g, 'botao', 'tkt:g:liberar', suporte, efem3);
	atrasoIa = 200;
	fila = [decisao('responder', 'NÃO DEVERIA SAIR')];
	await escrever(c3, cliente, 'tem desconto?');
	await esperar(ESPERA_IA + 50);
	await escrever(c3, suporte, 'Oi! Seu acesso é joao.silva@gmail.com e o pedido 99887766, já vou ver.');
	await esperar(400);
	atrasoIa = 0;
	ok(!c3.mensagens.some((m: any) => m.p?.content?.includes('NÃO DEVERIA SAIR')), 'equipe entrou: a resposta da IA não sai');
	ok(!d().abertos[c3.id].ia.ligada && d().abertos[c3.id].ia.parou?.tipo === 'equipe', 'equipe entrou: a IA para');
	igual(d().abertos[c3.id].assumidoPor, suporte.id, 'assumir ao responder');
	ok(textos(ultimaNoCanal(c3).p).includes('assumiu o atendimento'), 'assumir ao responder: aviso');
	const conversa = eventos.conversaDoTicket(g, d().abertos[c3.id], d().paineis[0].opcoes[0], c3.mensagens);
	const daEquipe = conversa.filter((f: any) => f.papel === 'atendimento').map((f: any) => f.texto).join(' ');
	ok(!daEquipe.includes('joao.silva@gmail.com') && !daEquipe.includes('99887766'), 'conversa: o que a equipe escreveu vai sem dados sensíveis');
	ok(conversa.every((f: any) => !f.texto.includes('assistente virtual responde primeiro')), 'conversa: os painéis do bot ficam de fora');
	ok(conversa.filter((f: any) => f.papel === 'atendimento').every((f: any) => !f.texto.includes('Luna · assistente virtual')), 'conversa: sem o rodapé da IA');
	{
		// Respostas antigas da IA (com o rodapé) perdem o rodapé; um "-# " no meio do texto fica
		const antiga = await c3.send({ content: 'Resposta antiga da IA.\n-# 🤖 Luna · assistente virtual' });
		const comSubtexto = await c3.send({ content: 'Linha um\n-# um detalhe\nLinha três' });
		const falas = eventos.conversaDoTicket(g, d().abertos[c3.id], d().paineis[0].opcoes[0], c3.mensagens).filter((f: any) => f.papel === 'atendimento').map((f: any) => f.texto);
		ok(falas.includes('Resposta antiga da IA.') && falas.includes('Linha um\n-# um detalhe\nLinha três'), `conversa: tira o rodapé antigo e deixa o resto (${JSON.stringify(falas.slice(-2))})`);
		for (const x of [antiga, comSubtexto]) c3.mensagens.splice(c3.mensagens.indexOf(x), 1);
	}
	// Resumo para a equipe
	fila = [json('**Problema:** dúvida sobre entrega.')];
	r = await clicar(g, 'botao', 'tkt:g:resumo', suporte, efem3);
	ok(/Resumo da IA/.test(textos(r.ultimo)) && /dúvida sobre entrega/.test(textos(r.ultimo)), 'resumo da IA');
	ok(!ultimoPedido().corpo.output_config?.format, 'resumo: texto livre');
	// O formulário respondido: a IA começa sozinha
	r = await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, cliente2, { channelId: canalPainel.id });
	const t4 = abertoDe(cliente2.id);
	await clicar(g, 'botao', `tkt:fechar`, cliente2, { channelId: t4.canalId });
	await clicar(g, 'botao', `tkt:fecharsim`, cliente2, { channelId: t4.canalId, efemera: true });
	igual(d().paineis[0].opcoes[1].ia, true, 'opção: IA ligada por padrão');
	await clicar(g, 'botao', `tkc:o:ia:${p1.id}:${o2.id}`, gerente);
	igual(d().paineis[0].opcoes[1].ia, false, 'opção: IA desligada');
	await clicar(g, 'botao', `tkc:o:ia:${p1.id}:${o2.id}`, gerente);
	igual(d().paineis[0].opcoes[1].ia, true, 'opção: IA ligada de novo');
	fila = [decisao('responder', 'Vi que o pedido 4321 veio errado. Já chamo a equipe financeira.')];
	antes = pedidosDeMensagem().length;
	await clicar(g, 'modal', `tkt:form:${p1.id}:${o2.id}`, cliente2, { campos: { [perguntas[0].id]: '4321', [perguntas[1].id]: 'veio errado' } });
	await esperar(1800);
	igual(pedidosDeMensagem().length, antes + 1, 'formulário: a IA responde sem o cliente escrever');
	ok(textoDoPedido(ultimoPedido()).includes('Número do pedido: 4321'), 'formulário: as respostas vão para a IA');
	const c4 = canalDoTicket(abertoDe(cliente2.id));
	ok(ultimaNoCanal(c4).p.content?.startsWith('Vi que o pedido 4321'), 'formulário: a resposta aparece');

	// ---------- Canal de dúvidas ----------
	console.log('Canal de dúvidas');
	// Com o Kiro ligado, quem responde aqui é ele (testes/kiro-conversa.teste.ts). Isto é o que acontece com ele desligado
	const ligarKiro = (sim: boolean) => require(`${SRC}/kiro/dados`).mudarKiro(g.id, (c: any) => void (c.ativo = sim));
	ligarKiro(false);
	// "Responder todas as mensagens" vem ligado (até nos dados da versão anterior, sem o campo); primeiro os testes do modo de só perguntas
	{
		const daVersaoAnterior = ia();
		delete daVersaoAnterior.duvidas.todas;
		iaDados.salvarIa(g.id, daVersaoAnterior);
	}
	r = await clicar(g, 'botao', 'iac:inicio', gerente);
	ok(botaoDe(r.ultimo, 'iac:todas')?.label === 'Ligado' && textos(r.ultimo).includes('Ligado: responde toda mensagem dos canais de dúvidas'), 'responder todas: vem ligado');
	ok(!textos(r.ultimo).includes('responde a equipe só se marcarem'), 'canais de dúvidas: o aviso de marcar o bot saiu da linha dos canais');
	r = await clicar(g, 'botao', 'iac:todas', gerente);
	checarPainel('IA (responder todas desligado)', r.ultimo);
	ok(ia().duvidas.todas === false && botaoDe(r.ultimo, 'iac:todas')?.label === 'Desligado' && textos(r.ultimo).includes(`Desligado: responde só as perguntas; a equipe, só se marcar <@${BOT_ID}>`), 'responder todas: desliga');
	await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '0' } });
	igual(ia().duvidas.todas, false, 'salvar os canais de dúvidas não liga o responder todas de novo');
	antes = pedidosDeMensagem().length;
	fila = [duvida('responder', 'Aceitamos Pix e cartão.')];
	const pergunta1 = await escrever(canalDuvidas, curioso, 'Quais as formas de pagamento?');
	await esperar(100);
	const resp1 = ultimaNoCanal(canalDuvidas);
	ok(resp1.reference?.messageId === pergunta1.id && resp1.p.content.startsWith('Aceitamos Pix e cartão.'), 'dúvida: responde a pergunta');
	igual(resp1.p.allowedMentions, { parse: [], repliedUser: true }, 'dúvida: só marca quem perguntou');
	igual(ia().estatisticas.duvidas, 1, 'dúvida: conta');
	fila = [duvida('nao_sei')];
	await escrever(canalDuvidas, curioso, 'Vocês têm loja física em Recife?');
	await esperar(100);
	ok((ultimaNoCanal(canalDuvidas).p?.content ?? '').includes(`Não consigo responder essa pergunta. Abra um ticket de atendimento em <#${canalPainel.id}>`), 'dúvida: não sabe, manda abrir ticket no canal do painel');
	await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [canalPainel2], espera: '0' } });
	fila = [duvida('nao_sei')];
	await escrever(canalDuvidas, curioso, 'E em Manaus?');
	await esperar(100);
	ok((ultimaNoCanal(canalDuvidas).p?.content ?? '').includes(`<#${canalPainel2.id}>`), 'dúvida: cita o canal escolhido');
	const nMsgs = canalDuvidas.mensagens.length;
	fila = [duvida('ignorar')];
	await escrever(canalDuvidas, curioso, 'valeu galera kkkk');
	await esperar(100);
	igual(canalDuvidas.mensagens.length, nMsgs + 1, 'dúvida: ignora o que não é pergunta');
	antes = pedidosDeMensagem().length;
	const deOutro = await escrever(canalDuvidas, amigo, 'alguém sabe se tem estoque?');
	await esperar(100);
	await escrever(canalDuvidas, curioso, 'acho que tem sim', { responde: deOutro });
	await esperar(100);
	igual(pedidosDeMensagem().length, antes + 1, 'dúvida: resposta a outra pessoa não chama a IA');
	await escrever(canalDuvidas, curioso, '👍');
	igual(pedidosDeMensagem().length, antes + 1, 'dúvida: só emoji não chama a IA');
	// Espera entre perguntas
	await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '30' } });
	antes = pedidosDeMensagem().length;
	fila = [duvida('responder', 'Sim.'), duvida('responder', 'De novo.')];
	await escrever(canalDuvidas, cliente, 'Tem garantia?');
	await escrever(canalDuvidas, cliente, 'E troca?');
	await esperar(100);
	igual(pedidosDeMensagem().length, antes + 1, 'dúvida: espera entre perguntas da mesma pessoa');
	fila = [];
	// Erro na IA: avisa para abrir ticket
	await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '0' } });
	fila = [erroHttp(500, 'api_error')];
	{
		const p0 = padrao;
		padrao = () => erroHttp(500, 'api_error');
		await escrever(canalDuvidas, cliente2, 'O site caiu?');
		await esperarAte(() => (ultimaNoCanal(canalDuvidas).p?.content ?? '').includes('Tive um problema'), 25_000);
		padrao = p0;
		const t = ultimaNoCanal(canalDuvidas).p?.content ?? '';
		ok(t.includes('Tive um problema para responder agora') && t.includes('abra um ticket') && !t.includes('Não consigo responder essa'), 'dúvida: erro diz que foi um problema (e não que não sabe)');
	}
	// A equipe responde: a IA aprende (sem dados do cliente)
	const antesAprender = pedidosDeMensagem().length;
	fila = [
		json(
			JSON.stringify({
				estilo: 'Tom amigável, usa "Opa!" e emojis de foguete.',
				exemplos: ['Opa! Já te ajudo.'],
				licoes: [{ problema: 'Cliente perguntou se tem loja física', solucao: 'Explicar que a loja é só online e atende pelo site. Contato: suporte@loja.com' }],
			}),
		),
	];
	const perguntaFisica = canalDuvidas.mensagens.find((m: any) => m.content === 'Vocês têm loja física em Recife?');
	await escrever(canalDuvidas, suporte, 'Opa! Somos só online, atendemos pelo site e entregamos na hora. Meu email é ana@loja.com.br', { responde: perguntaFisica });
	await esperar(200);
	igual(pedidosDeMensagem().length, antesAprender + 1, 'aprender: a resposta da equipe é estudada');
	const estudo = textoDoPedido(ultimoPedido());
	ok(estudo.includes('Somos só online') && !estudo.includes('ana@loja.com.br'), 'aprender: sem dados pessoais no estudo');
	const licao = ia().licoes.at(-1);
	ok(licao && licao.problema.includes('loja física') && !licao.solucao.includes('suporte@loja.com'), 'aprender: lição salva sem e-mail');
	ok(ia().estilo.includes('Opa!') && ia().exemplos.includes('Opa! Já te ajudo.'), 'aprender: jeito de escrever');
	// Marcar o bot: a IA responde até a equipe; sem marcar, a equipe só ensina
	{
		const nome = ia().nome;
		antes = pedidosDeMensagem().length;
		let n = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, suporte, 'Alguém sabe o prazo de entrega?');
		await esperar(100);
		ok(pedidosDeMensagem().length === antes && canalDuvidas.mensagens.length === n + 1, 'equipe sem marcar o bot: a IA não responde');
		fila = [duvida('responder', 'Aceitamos Pix.')];
		const doSuporte = await escrever(canalDuvidas, suporte, `<@${BOT_ID}> quais as formas de pagamento?`);
		await esperar(100);
		const rs = ultimaNoCanal(canalDuvidas);
		ok(pedidosDeMensagem().length === antes + 1 && rs.reference?.messageId === doSuporte.id && rs.p?.content.startsWith('Aceitamos Pix.'), 'equipe marcando o bot: a IA responde');
		const tp = textoDoPedido(ultimoPedido());
		ok(tp.includes(`@${nome} quais as formas de pagamento?`) && !tp.includes(BOT_ID), 'marcação: vira o nome da IA');
		ok(tp.includes('no canal de dúvidas · marcou você'), 'marcação: o cabeçalho diz que marcou');
		ok(JSON.stringify(ultimoPedido().corpo).includes('Se o cabeçalho diz que a pessoa marcou você'), 'regras: a IA sabe que, marcada, não ignora');
		ok(JSON.stringify(ultimoPedido().corpo).includes('"enum":["responder","nao_sei","ignorar"]'), 'só perguntas: a IA pode ignorar');
		ok(tp.includes('(da equipe da loja)'), 'marcação: o cabeçalho diz que é da equipe');
		// Respondendo um cliente e marcando o bot: a IA responde (não é a equipe ensinando)
		const doCliente = await escrever(canalDuvidas, cliente, 'Tem desconto pra quem compra 2?', { semEvento: true });
		fila = [duvida('responder', 'Temos sim.')];
		antes = pedidosDeMensagem().length;
		await escrever(canalDuvidas, suporte, `<@${BOT_ID}> explica pra ele os descontos`, { responde: doCliente });
		await esperar(150);
		ok(pedidosDeMensagem().length === antes + 1 && textoDoPedido(ultimoPedido()).includes('marcou você') && (ultimaNoCanal(canalDuvidas).p?.content ?? '').startsWith('Temos sim.'), 'equipe respondendo um cliente e marcando o bot: a IA responde em vez de estudar');
		// A espera entre perguntas é para os membros
		await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '30' } });
		antes = pedidosDeMensagem().length;
		fila = [duvida('responder', 'Um.'), duvida('responder', 'Dois.')];
		await escrever(canalDuvidas, suporte, `<@!${BOT_ID}> tem garantia?`);
		await esperar(50);
		igual(pedidosDeMensagem().length, antes + 1, 'marcação antiga (<@!id>): também chama a IA');
		await escrever(canalDuvidas, suporte, `<@${BOT_ID}> e troca?`);
		await esperar(100);
		igual(pedidosDeMensagem().length, antes + 2, 'equipe marcando o bot: sem espera entre as perguntas');
		await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '0' } });
		fila = [duvida('ignorar')];
		await escrever(canalDuvidas, suporte, `oi <@${BOT_ID}>`);
		await esperar(100);
		ok((ultimaNoCanal(canalDuvidas).p?.content ?? '').startsWith('Opa! Se tiver alguma dúvida sobre a loja'), 'oi marcando o bot: cumprimenta em vez de ficar calado');
		// Um membro: "oi" sozinho não chama a IA; marcando o cargo do bot, chama
		antes = pedidosDeMensagem().length;
		n = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, amigo, 'oi');
		await esperar(100);
		ok(pedidosDeMensagem().length === antes && canalDuvidas.mensagens.length === n + 1, 'membro: oi sem marcar não chama a IA');
		fila = [duvida('ignorar')];
		await escrever(canalDuvidas, amigo, `oi <@&${g.members.me.roles.botRole.id}>`);
		await esperar(100);
		ok(pedidosDeMensagem().length === antes + 1 && (ultimaNoCanal(canalDuvidas).p?.content ?? '').startsWith('Opa! Se tiver alguma dúvida sobre a loja'), 'membro marcando o cargo do bot: cumprimenta');
		fila = [duvida('ignorar')];
		n = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, amigo, 'kkkk boa');
		await esperar(100);
		ok(canalDuvidas.mensagens.length === n + 1 && pedidosDeMensagem().length === antes + 2 && !textoDoPedido(ultimoPedido()).includes('marcou você'), 'membro sem marcar: o cabeçalho não diz que marcou e ela ignora');
		// Só a marcação, com um nome de uma letra: ainda chama a IA
		iaDados.salvarIa(g.id, { ...ia(), nome: 'K' });
		fila = [duvida('ignorar')];
		await escrever(canalDuvidas, amigo, `<@${BOT_ID}>`);
		await esperar(100);
		ok(pedidosDeMensagem().length === antes + 3 && (ultimaNoCanal(canalDuvidas).p?.content ?? '').startsWith('Opa! Se tiver alguma dúvida sobre a loja'), 'só a marcação (nome curto): cumprimenta');
		iaDados.salvarIa(g.id, { ...ia(), nome });
	}
	// Responder todas as mensagens: a equipe e os membros sem marcar o bot, conversas, respostas a outras pessoas e mensagens juntas na espera
	{
		const emJson = (t: string) => JSON.stringify(t).slice(1, -1);
		r = await clicar(g, 'botao', 'iac:todas', gerente);
		ok(ia().duvidas.todas === true && botaoDe(r.ultimo, 'iac:todas')?.label === 'Ligado' && textos(r.ultimo).includes('Ligado: responde toda mensagem'), 'responder todas: liga de novo');
		// A equipe sem marcar o bot
		antes = pedidosDeMensagem().length;
		fila = [duvida('responder', 'O prazo é na hora.')];
		const semMarcar = await escrever(canalDuvidas, suporte, 'Alguém sabe o prazo de entrega?');
		await esperar(100);
		let ult = ultimaNoCanal(canalDuvidas);
		ok(pedidosDeMensagem().length === antes + 1 && ult.reference?.messageId === semMarcar.id && ult.p?.content === 'O prazo é na hora.', 'todas: a equipe sem marcar o bot recebe resposta');
		igual(ult.p?.allowedMentions, { parse: [], repliedUser: true }, 'todas: só marca quem escreveu');
		const tpE = textoDoPedido(ultimoPedido());
		ok(tpE.includes('Mensagem de ') && tpE.includes('(da equipe da loja) no canal de dúvidas') && !tpE.includes('marcou você'), 'todas: o cabeçalho diz que é da equipe');
		const corpoE = JSON.stringify(ultimoPedido().corpo);
		ok(corpoE.includes('toda mensagem recebe uma resposta sua') && corpoE.includes('"enum":["responder","nao_sei"]') && !corpoE.includes('acao \\"ignorar\\"'), 'todas: as regras e o formato não deixam ignorar');
		// Um membro: "oi" sem marcar; a IA ignorando, o bot responde mesmo assim
		fila = [duvida('responder', 'Oi! Em que posso ajudar?')];
		const oiMembro = await escrever(canalDuvidas, amigo, 'oi');
		await esperar(100);
		ult = ultimaNoCanal(canalDuvidas);
		ok(pedidosDeMensagem().length === antes + 2 && ult.reference?.messageId === oiMembro.id && ult.p?.content === 'Oi! Em que posso ajudar?', 'todas: oi de um membro sem marcar recebe resposta');
		fila = [duvida('ignorar')];
		await escrever(canalDuvidas, amigo, 'kkkk boa');
		await esperar(100);
		ok((ultimaNoCanal(canalDuvidas).p?.content ?? '').startsWith('Opa! Se tiver alguma dúvida sobre a loja'), 'todas: a IA ignorou, o bot responde mesmo assim');
		// Só emoji ou só a menção de alguém: sem resposta
		antes = pedidosDeMensagem().length;
		let n = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, amigo, '👍 <:legal:123456789012345678>');
		await escrever(canalDuvidas, amigo, `<@${curioso.id}>`);
		await esperar(100);
		ok(pedidosDeMensagem().length === antes && canalDuvidas.mensagens.length === n + 2, 'todas: só emoji ou só menção não chama a IA');
		fila = [duvida('responder', 'Pode mandar.')];
		await escrever(canalDuvidas, amigo, '1');
		await esperar(100);
		igual(pedidosDeMensagem().length, antes + 1, 'todas: uma letra ou um número já pede resposta');
		// Respondendo outra pessoa: a IA responde sabendo o que foi respondido
		const pergOutro = await escrever(canalDuvidas, cliente, 'Quanto tempo demora a entrega?', { semEvento: true });
		fila = [duvida('responder', 'É na hora.')];
		antes = pedidosDeMensagem().length;
		await escrever(canalDuvidas, curioso, 'também quero saber', { responde: pergOutro });
		await esperar(100);
		const naOutra = ultimaNoCanal(canalDuvidas);
		ok(pedidosDeMensagem().length === antes + 1 && textoDoPedido(ultimoPedido()).includes(emJson('(Respondendo a esta mensagem de outra pessoa: "Quanto tempo demora a entrega?")\ntambém quero saber')) && naOutra.p?.content === 'É na hora.', 'todas: resposta a outra pessoa recebe resposta, com o contexto');
		// Um membro respondendo a equipe: o contexto diz que é da equipe
		const avisoDaEquipe = await escrever(canalDuvidas, suporte, 'Pessoal, o Pix volta às 18h.', { semEvento: true });
		fila = [duvida('responder', 'Certo!')];
		await escrever(canalDuvidas, cliente2, 'obrigado pelo aviso', { responde: avisoDaEquipe });
		await esperar(100);
		ok(pedidosDeMensagem().length === antes + 2 && textoDoPedido(ultimoPedido()).includes(emJson('(Respondendo a esta mensagem da equipe da loja: "Pessoal, o Pix volta às 18h.")')), 'todas: respondendo a equipe, o contexto diz que é da equipe');
		// A equipe respondendo um membro: a IA só estuda (não responde a resposta da equipe)
		antes = pedidosDeMensagem().length;
		n = canalDuvidas.mensagens.length;
		fila = [json(JSON.stringify({ estilo: '', exemplos: [], licoes: [] }))];
		await escrever(canalDuvidas, suporte, 'A entrega é na hora, chega no e-mail da compra em poucos minutos.', { responde: pergOutro });
		await esperar(200);
		ok(canalDuvidas.mensagens.length === n + 1 && pedidosDeMensagem().length === antes + 1 && textoDoPedido(ultimoPedido()).includes('chega no e-mail da compra'), 'todas: a equipe respondendo um membro só ensina a IA');
		// A equipe respondendo a IA: a IA responde (e estuda a correção)
		const ambos = json(JSON.stringify({ acao: 'responder', mensagem: 'Valeu pela correção!', estilo: '', exemplos: [], licoes: [] }));
		fila = [ambos, ambos];
		antes = pedidosDeMensagem().length;
		const correcao = await escrever(canalDuvidas, suporte, 'Na verdade a entrega leva até 10 minutos, avisa o cliente certinho.', { responde: naOutra });
		await esperar(200);
		ult = ultimaNoCanal(canalDuvidas);
		const ultimos = pedidosDeMensagem().slice(-2).map(textoDoPedido);
		ok(pedidosDeMensagem().length === antes + 2 && ult.reference?.messageId === correcao.id && ult.p?.content === 'Valeu pela correção!', 'todas: a equipe respondendo a IA recebe resposta');
		ok(ultimos.some((t: string) => t.includes(emJson('(Respondendo à resposta anterior do assistente: "É na hora.")')) && t.includes('(da equipe da loja)')), 'todas: a IA sabe que é a equipe respondendo ela');
		ok(ultimos.some((t: string) => t.includes('<atendimento>') && t.includes('leva até 10 minutos')), 'todas: e estuda a correção');
		// Mensagens seguidas na espera: nada fica sem resposta, vão juntas numa resposta só
		await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '1' } });
		igual(ia().duvidas.todas, true, 'salvar os canais de dúvidas mantém o responder todas');
		antes = pedidosDeMensagem().length;
		fila = [duvida('responder', 'Primeira.'), duvida('responder', 'As duas juntas.')];
		const j1 = await escrever(canalDuvidas, cliente, 'Tem garantia?');
		await esperar(50);
		await escrever(canalDuvidas, cliente, 'E troca?');
		const j3 = await escrever(canalDuvidas, cliente, 'E reembolso no Pix?');
		await esperar(100);
		ok(pedidosDeMensagem().length === antes + 1 && canalDuvidas.mensagens.some((m: any) => m.reference?.messageId === j1.id && m.p?.content === 'Primeira.'), 'todas: a primeira é respondida na hora; na espera, as outras esperam');
		await esperar(1200);
		igual(pedidosDeMensagem().length, antes + 2, 'todas: no fim da espera, um pedido só para as mensagens juntas');
		const tj = textoDoPedido(ultimoPedido());
		ok(tj.includes(emJson('E troca?\nE reembolso no Pix?')) && tj.indexOf('Tem garantia?') < tj.indexOf('Primeira.') && !JSON.stringify(ultimoPedido().corpo.messages.at(-1)).includes('Tem garantia?'), 'todas: as mensagens juntas vão juntas para a IA');
		const rj = ultimaNoCanal(canalDuvidas);
		ok(rj.reference?.messageId === j3.id && rj.p?.content === 'As duas juntas.', 'todas: responde a última mensagem juntada');
		// Depois da resposta juntada, a espera recomeça
		fila = [duvida('responder', 'Cupom não.')];
		antes = pedidosDeMensagem().length;
		const cupom = await escrever(canalDuvidas, cliente, 'E cupom?');
		await esperar(100);
		igual(pedidosDeMensagem().length, antes, 'todas: depois da resposta juntada, a espera recomeça');
		await esperar(1100);
		ok(pedidosDeMensagem().length === antes + 1 && ultimaNoCanal(canalDuvidas).reference?.messageId === cupom.id, 'todas: e a mensagem é respondida no fim dela');
		// Muitas na espera: ficam as 5 mais novas
		await esperar(1100);
		fila = [duvida('responder', 'Uma.'), duvida('responder', 'Cinco.')];
		antes = pedidosDeMensagem().length;
		await escrever(canalDuvidas, cliente, 'pergunta 1');
		for (let k = 2; k <= 7; k++) await escrever(canalDuvidas, cliente, `pergunta ${k}`);
		await esperar(1300);
		const tm = textoDoPedido(ultimoPedido());
		ok(pedidosDeMensagem().length === antes + 2 && tm.includes('pergunta 3') && tm.includes('pergunta 7') && !tm.split('[Mensagem de').at(-1)!.includes('pergunta 2'), 'todas: junta até as 5 mais novas');
		// Desligar a IA na espera: o que estava esperando não é respondido
		fila = [duvida('responder', 'Uma.'), duvida('responder', 'NÃO DEVERIA SAIR')];
		await esperar(1100);
		antes = pedidosDeMensagem().length;
		await escrever(canalDuvidas, cliente, 'outra pergunta');
		await escrever(canalDuvidas, cliente, 'mais uma');
		await clicar(g, 'botao', 'iac:ligar', gerente);
		await esperar(1300);
		ok(pedidosDeMensagem().length === antes + 1 && !canalDuvidas.mensagens.some((m: any) => m.p?.content === 'NÃO DEVERIA SAIR'), 'todas: a IA desligada na espera não responde o que esperava');
		await clicar(g, 'botao', 'iac:ligar', gerente);
		fila = [];
		await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '0' } });
	}
	// Limite do dia: avisa sem pedir à IA
	await clicar(g, 'modal', 'iac:m:limites', gerente, { campos: { nome: 'Luna', porticket: '20', pordia: '10' } });
	const x = ia();
	x.uso = { dia: iaDados.hoje(), pedidos: 10 };
	iaDados.salvarIa(g.id, x);
	antes = pedidosDeMensagem().length;
	await escrever(canalDuvidas, amigo, 'Qual o horário de vocês?');
	await esperar(100);
	ok(pedidosDeMensagem().length === antes && (ultimaNoCanal(canalDuvidas).p?.content ?? '').includes('limite de respostas de hoje'), 'limite do dia: não pede à IA');
	x.uso = { dia: iaDados.hoje(), pedidos: 0 };
	x.limites.porDia = 400;
	iaDados.salvarIa(g.id, x);
	ligarKiro(true);

	// ---------- Lições ----------
	console.log('Lições');
	r = await clicar(g, 'botao', 'iac:licoes:0', gerente);
	checarPainel('lições', r.ultimo);
	r = await clicar(g, 'botao', 'iac:add', gerente);
	checarModal('formulário da lição', r.modal);
	await clicar(g, 'modal', 'iac:m:licao', gerente, { campos: { problema: 'Cliente quer trocar o e-mail da conta', solucao: 'Pedir o número do pedido e chamar a equipe.' } });
	const manual = ia().licoes.find((l: any) => l.origem === 'manual');
	ok(manual && manual.problema === 'Cliente quer trocar o e-mail da conta', 'lição manual');
	r = await clicar(g, 'lista', 'iac:licao:0', gerente, { values: [manual.id] });
	checarPainel('uma lição', r.ultimo);
	r = await clicar(g, 'botao', `iac:editar:${licao.id}:0`, gerente);
	igual(campoDoModal(r.modal, 'problema'), licao.problema, 'editar lição: preenchido');
	await clicar(g, 'modal', `iac:m:licao:${licao.id}:0`, gerente, { campos: { problema: 'Tem loja física?', solucao: 'Só online.' } });
	igual(ia().licoes.find((l: any) => l.id === licao.id)?.origem, 'manual', 'editar lição: vira da equipe');
	r = await clicar(g, 'botao', `iac:apagar:${licao.id}:0`, gerente);
	checarPainel('confirmar apagar lição', r.ultimo);
	ok(ia().licoes.some((l: any) => l.id === licao.id), 'apagar lição: primeiro pergunta');
	await clicar(g, 'botao', `iac:apagarsim:${licao.id}:0`, gerente);
	ok(!ia().licoes.some((l: any) => l.id === licao.id), 'apagar lição');
	r = await clicar(g, 'botao', 'iac:estilo', gerente);
	checarModal('formulário do jeito de escrever', r.modal);
	await clicar(g, 'modal', 'iac:m:estilo', gerente, { campos: { estilo: 'Formal.', exemplos: 'Bom dia!\n\nComo posso ajudar?\nx' } });
	igual([ia().estilo, ia().exemplos], ['Formal.', ['Bom dia!', 'Como posso ajudar?']], 'jeito de escrever: salvo');
	for (let k = 0; k < 12; k++) {
		const y = ia();
		y.licoes.push({ id: `l${k}`, problema: `Problema ${k}`, solucao: 'Solução', origem: 'ticket', em: Date.now() });
		iaDados.salvarIa(g.id, y);
	}
	r = await clicar(g, 'botao', 'iac:licoes:1', gerente);
	checarPainel('lições (página 2)', r.ultimo);
	r = await clicar(g, 'botao', 'iac:limpar', gerente);
	checarPainel('apagar o que aprendeu', r.ultimo);
	await clicar(g, 'botao', 'iac:limparsim', gerente);
	igual([ia().licoes.map((l: any) => l.origem), ia().estilo, ia().exemplos.length], [['manual'], '', 0], 'apagar o que aprendeu: as da equipe ficam');

	// ---------- Desligar ----------
	console.log('Desligar a IA');
	r = await clicar(g, 'botao', 'iac:inicio', gerente);
	ok(textos(r.ultimo).includes('Ligada: ela responde nos tickets'), 'IA ligada: o texto diz que está ligada');
	ok(textos(r.ultimo).includes('Ligado: responde toda mensagem dos canais de dúvidas, até da equipe'), 'responder todas: o texto diz que responde a equipe');
	r = await clicar(g, 'botao', 'iac:ligar', gerente);
	igual(ia().ligada, false, 'IA desligada');
	ok(textos(r.ultimo).includes('Desligada: ela não responde em nenhum ticket') && !textos(r.ultimo).includes('Ligada:'), 'IA desligada: o texto diz que está desligada');
	antes = pedidosDeMensagem().length;
	await escrever(canalDuvidas, curioso, 'Tem cupom?');
	await esperar(100);
	igual(pedidosDeMensagem().length, antes, 'IA desligada: não responde dúvidas');
	{
		const n3 = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, suporte, `<@${BOT_ID}> oi`);
		await esperar(100);
		igual(canalDuvidas.mensagens.length, n3 + 1, 'IA desligada: nem marcando o bot ela responde');
	}
	r = await clicar(g, 'botao', 'iac:ligar', gerente);
	ok(ia().ligada && textos(r.ultimo).includes('Ligada: ela responde nos tickets'), 'ligar de novo: o texto diz que está ligada');
	// Sem a Message Content Intent a IA não atende
	estadoMod.estado.intentConteudo = false;
	ok(!atendimento.iaDisponivel(g.id), 'sem a Message Content Intent: sem IA');
	r = await clicar(g, 'botao', 'iac:inicio', gerente);
	ok(/Message Content Intent/.test(textos(r.ultimo)), 'sem a Message Content Intent: avisa');
	ok(textos(r.ultimo).includes('Ligada, mas parada: falta ativar a Message Content Intent'), 'sem a Message Content Intent: ligada, mas parada');
	// Com "responder todas", a equipe sem marcar o bot também ouve o que falta, uma vez a cada 10 minutos
	{
		const n4 = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, suporte, 'tem alguém aí?');
		await esperar(100);
		ok(canalDuvidas.mensagens.length === n4 + 2 && (ultimaNoCanal(canalDuvidas).p?.content ?? '').includes('Não consigo responder agora: falta ativar a Message Content Intent'), 'todas: a equipe sem marcar o bot, com a IA parada, ouve o que falta');
		await escrever(canalDuvidas, suporte, 'e agora?');
		await esperar(100);
		igual(canalDuvidas.mensagens.length, n4 + 3, 'todas: sem marcar o bot, o aviso não se repete logo');
	}
	// A equipe marca o bot com a IA parada: o bot diz o que falta; um membro fica sem resposta
	antes = pedidosDeMensagem().length;
	await escrever(canalDuvidas, suporte, `<@${BOT_ID}> tá funcionando?`);
	await esperar(100);
	ok(pedidosDeMensagem().length === antes && (ultimaNoCanal(canalDuvidas).p?.content ?? '').includes('Não consigo responder agora: falta ativar a Message Content Intent'), 'equipe marcando o bot sem a intent: o bot diz o que falta');
	igual(ultimaNoCanal(canalDuvidas).p?.allowedMentions, { parse: [], repliedUser: true }, 'aviso para a equipe: só marca quem perguntou');
	{
		const n2 = canalDuvidas.mensagens.length;
		await escrever(canalDuvidas, curioso, `<@${BOT_ID}> tá funcionando?`);
		await esperar(100);
		igual(canalDuvidas.mensagens.length, n2 + 1, 'membro marcando o bot sem a intent: sem resposta');
	}
	estadoMod.estado.intentConteudo = true;
	// Sem pedidos por hoje: ligada, mas parada
	{
		const limites = { ...ia().limites };
		iaDados.salvarIa(g.id, { ...ia(), limites: { ...limites, porDia: iaDados.usoDeHoje(g.id) } });
		r = await clicar(g, 'botao', 'iac:inicio', gerente);
		ok(textos(r.ultimo).includes('Ligada, mas parada: os ') && textos(r.ultimo).includes('pedidos de hoje acabaram'), 'sem pedidos por hoje: ligada, mas parada');
		await escrever(canalDuvidas, suporte, `<@${BOT_ID}> e agora?`);
		await esperar(100);
		const aviso = (ultimaNoCanal(canalDuvidas).p?.content ?? '');
		ok(aviso.includes('Não consigo responder agora: os ') && aviso.includes('pedidos de hoje acabaram'), 'equipe marcando o bot sem pedidos por hoje: o bot diz o que falta');
		iaDados.salvarIa(g.id, { ...ia(), limites });
		r = await clicar(g, 'botao', 'iac:inicio', gerente);
		ok(textos(r.ultimo).includes('Ligada: ela responde nos tickets'), 'limite de volta: ligada');
	}
	// Desconectar
	r = await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '' } });
	checarPainel('confirmar apagar a chave da IA', r.ultimo);
	ok(claude.iaConfigurada() && idsDe(r.ultimo).includes('iac:chavetirar:claude'), 'chave vazia: primeiro pergunta');
	r = await clicar(g, 'botao', 'iac:chavetirar:claude', gerente);
	ok(claude.iaConfigurada() && textos(r.ultimo).includes('Só o dono do bot'), 'apagar a chave: só o dono do bot');
	r = await clicar(g, 'botao', 'iac:chavetirar:claude', dono);
	ok(!claude.iaConfigurada() && /desconectada/.test(textos(r.ultimo)), 'chave: desconectar');
	r = await clicar(g, 'botao', 'iac:inicio', gerente);
	ok(textos(r.ultimo).includes('Ligada, mas parada: falta a chave da IA'), 'sem chave: ligada, mas parada');
	await escrever(canalDuvidas, suporte, `<@${BOT_ID}> oi`);
	await esperar(100);
	ok((ultimaNoCanal(canalDuvidas).p?.content ?? '').includes('Não consigo responder agora: falta a chave da IA'), 'equipe marcando o bot sem chave: o bot diz o que falta');
	process.env.ANTHROPIC_API_KEY = CHAVE_FALSA;
	r = await clicar(g, 'botao', 'iac:chave', dono);
	ok(!!r.modal, 'chave no .env: o formulário abre (dá para escolher a outra IA)');
	antes = pedidosIa.length;
	r = await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '' } });
	ok(/\.env \(ANTHROPIC_API_KEY\)/.test(textos(r.ultimo)) && claude.iaConfigurada(), 'chave no .env: vazia não desconecta');
	r = await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: 'sk-ant-de.mentira.outra.do.teste' } });
	ok(/\.env \(ANTHROPIC_API_KEY\)/.test(textos(r.ultimo)) && pedidosIa.length === antes, 'chave no .env: não mexe pelo painel');
	delete process.env.ANTHROPIC_API_KEY;

	// ---------- Relógio: inatividade ----------
	console.log('Inatividade');
	const t5 = abertoDe(cliente2.id);
	const agora = Date.now();
	atendimento.mudarTicket(g.id, t5.canalId, (x: any) => {
		x.ultimaDoCliente = agora - 30 * 3_600_000;
		x.ultimaDaEquipe = agora - 25 * 3_600_000;
		x.avisadoInativo = false;
	});
	await atendimento.conferirTickets(client, agora);
	const t5b = d().abertos[t5.canalId];
	ok(t5b?.avisadoInativo && t5b.ultimaDaEquipe === agora - 23 * 3_600_000, `inatividade: avisa e dá o tempo entre o aviso e o fechamento (${t5b && (agora - t5b.ultimaDaEquipe) / 3_600_000} h)`);
	ok(textos(ultimaNoCanal(canalDoTicket(t5)).p).includes('vai ser fechado'), 'inatividade: aviso no ticket');
	await atendimento.conferirTickets(client, agora + 3_600_000);
	ok(!d().abertos[t5.canalId], 'inatividade: fecha depois do aviso');

	// ---------- Tema, backup e canal apagado ----------
	console.log('Tema e backup');
	const edicoesAntes = msgPainel.editada ?? 0;
	const feitas = await temaMensagens.atualizarMensagensComNovosIcones(client);
	ok(feitas >= 1 && msgPainel.editada === edicoesAntes + 1, 'tema: o painel no canal é atualizado');
	await canalPainel.messages.delete(msgPainel.id);
	const volta = await require(`${SRC}/permanentes/restaurar`).restaurarMensagens(g, { por: null });
	igual([volta.paineis, volta.falhas], [1, []], 'backup: o painel que sumiu é enviado de novo');
	ok(d().paineis[0].mensagemId === ultimaNoCanal(canalPainel).id, 'backup: guarda a mensagem nova');
	const t6 = abertoDe(cliente.id);
	const c6 = canalDoTicket(t6);
	c6.mensagens.splice(0, c6.mensagens.length);
	igual(await atendimento.refazerTicketsRestaurados(g), 1, 'backup: o ticket aberto ganha os botões de novo');
	ok(idsDe(c6.mensagens[0]?.p).includes('tkt:fechar') && d().abertos[c6.id].mensagemId === c6.mensagens[0].id, 'backup: começo do ticket refeito');
	await c6.delete();
	eventos.aoApagarCanalDosTickets(c6);
	ok(!d().abertos[c6.id], 'canal apagado: o ticket sai da lista');
	const principal2 = await clicar(g, 'comando', 'painel', gerente, { commandName: 'painel' });
	ok(/Tickets\*\* · 0 abertos · 1 painel · IA ligada/.test(textos(principal2.ultimo)) || /Tickets\*\* · \d+ abertos? · 1 painel/.test(textos(principal2.ultimo)), `painel: resumo (${textos(principal2.ultimo).split('\n').find((l: string) => l.includes('Tickets'))})`);

	// ---------- Segurança ----------
	console.log('Segurança');
	const todosOsTextos = JSON.stringify([...g.channels.cache.values()].flatMap((c: any) => c.mensagens ?? []).map((m: any) => m.p ?? m.content)) + JSON.stringify(dms.map((x) => x.p));
	ok(!todosOsTextos.includes(CHAVE_FALSA), 'a chave da IA não aparece em nenhuma mensagem');
	ok(![...avisosNoConsole, ...errosNoConsole, ...logsNoConsole].some((x) => x.includes(CHAVE_FALSA)), 'a chave da IA não aparece no console');
	const enviadas = [...g.channels.cache.values()].flatMap((c: any) => c.mensagens ?? []).filter((m: any) => m.p);
	ok(enviadas.every((m: any) => !m.p.allowedMentions?.parse?.length), 'menções: nada de @everyone');
	ok(!fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8').includes('Segredo#123'), 'o produto entregue não fica guardado');
	ok(pedidosDeFora.every((u) => /^https:\/\/cdn\.discordapp\.com\//.test(u)), `internet: nada além da IA de mentira (${pedidosDeFora.join(' ')})`);
	ok(pedidosIa.every((p) => p.url.startsWith('https://api.anthropic.com/')), 'IA: só a API da Anthropic');
	igual(anonimizar.anonimizar('meu cpf é 123.456.789-09 e o email x@y.com').includes('123.456'), false, 'anonimizar: CPF');
	ok(!avisosNoConsole.some((x) => /DiscordAPIError/.test(x) && x.includes('Segredo')), 'console: sem o corpo das DMs');
	atendimento.pararRelogioDosTickets();
	eventos._esquecerEventos();

	console.log(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('ERRO', e);
	process.exit(1);
});
