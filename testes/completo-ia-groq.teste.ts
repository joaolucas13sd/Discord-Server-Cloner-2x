/* IA grátis (Groq): a chave e o modelo no painel, os limites, a troca entre Claude e Groq, dúvidas e imagens. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { BOT_ID, DONO, SRC, banco, botaoDe, campos, canal, cargo, checagens, checarModal, checarPainel, clicar, conferir, criarServidor, dms, efemera, errosNoConsole, escrever, esperar, falhas, idsDe, igual, membro, mensagem, novoId, ok, textos, vistos } from './apoio/discord';

const R = SRC;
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

/** Espera as coisas em segundo plano acontecerem (a IA responde depois de uma espera curta nos testes). */
const ESPERA_IA = 60;
const esperarIa = (ms = ESPERA_IA * 4) => esperar(ms);
// ---------- A API do Groq de mentira ----------
const CHAVE_GROQ = 'gsk_chave_de_teste_NAO_REAL_0123456789abcdef';
const CHAVE_GROQ_ENV = 'gsk_chave_do_env_NAO_REAL_9876543210';
const pedidosGroq: PedidoIa[] = [];
let filaGroq: Resposta[] = [];
let padraoGroq: Resposta = () => respostaGroq(JSON.stringify({ acao: 'responder', mensagem: 'Olá! Como posso ajudar?', motivo: 'nenhum' }));
let modelosGroq: any[] = [
	{ id: 'openai/gpt-oss-20b', active: true },
	{ id: 'whisper-large-v3', active: true },
	{ id: 'meta-llama/llama-prompt-guard-2-86m', active: true },
	{ id: 'openai/gpt-oss-safeguard-20b', active: true },
	{ id: 'canopylabs/orpheus-v1-english', active: true },
	{ id: 'groq/compound', active: true },
	{ id: 'llama-3.3-70b-versatile', active: true },
	{ id: 'openai/gpt-oss-120b', active: true },
	{ id: 'modelo-desligado', active: false },
];
let cabecalhosGroq: Record<string, string> = { 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': '95', 'x-ratelimit-limit-tokens': '8000', 'x-ratelimit-remaining-tokens': '7000' };
const respostaGroq = (conteudo: string, extra: any = {}) => ({
	id: `chatcmpl-${pedidosGroq.length}`,
	object: 'chat.completion',
	model: 'openai/gpt-oss-120b',
	choices: [{ index: 0, message: { role: 'assistant', content: conteudo }, finish_reason: 'stop' }],
	usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
	...extra,
});
const decisaoGroq = (acao: string, mensagem: string, motivo = 'nenhum') => respostaGroq(JSON.stringify({ acao, mensagem, motivo }));
const erroGroq = (status: number, mensagem: string, codigo = '', cabecalhos: Record<string, string> = {}) =>
	new Response(JSON.stringify({ error: { message: mensagem, type: status === 429 || status === 413 ? 'tokens' : 'invalid_request_error', code: codigo } }), {
		status,
		headers: { 'content-type': 'application/json', ...cabecalhos },
	});
/** As imagens do Discord que o bot baixou (quando o Groq não consegue abrir pelo link). */
const baixadasDoDiscord: string[] = [];
/** Endereços que não são do Groq nem do Discord (o bot nunca deve pedir). */
const enderecosDeFora: string[] = [];
/** Um PNG de 1×1. */
const PNG_PEQUENO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fetchGroq = async (url: any, init: any = {}) => {
	const u = String(url);
	if (/^https:\/\/(?:cdn|media)\.discordapp\.(?:com|net)\//.test(u)) {
		baixadasDoDiscord.push(u);
		if (u.includes('/sumiu')) return new Response('Not Found', { status: 404 });
		if (u.includes('/grande')) return new Response(Buffer.alloc(3 * 1024 * 1024, 7), { status: 200, headers: { 'content-type': 'image/png' } });
		if (u.includes('/texto')) return new Response('oi', { status: 200, headers: { 'content-type': 'text/plain' } });
		if (u.includes('/medio')) return new Response(Buffer.alloc(1.5 * 1024 * 1024, 5), { status: 200, headers: { 'content-type': 'image/jpeg' } });
		if (u.includes('/enorme')) return new Response(PNG_PEQUENO, { status: 200, headers: { 'content-type': 'image/png', 'content-length': String(50 * 1024 * 1024) } });
		return new Response(PNG_PEQUENO, { status: 200, headers: { 'content-type': 'image/png' } });
	}
	if (!u.startsWith('https://api.groq.com/')) {
		enderecosDeFora.push(u);
		throw new Error(`endereço de fora: ${u}`);
	}
	const headers: Record<string, string> = {};
	new Headers(init.headers).forEach((v, k) => (headers[k] = v));
	const p: PedidoIa = { url: u, metodo: init.method ?? 'GET', corpo: init.body ? JSON.parse(String(init.body)) : null, headers };
	pedidosGroq.push(p);
	if (u === 'https://api.groq.com/openai/v1/models') {
		if (chaveDo(headers) === 'gsk_recusada') return erroGroq(401, 'Invalid API Key', 'invalid_api_key');
		return new Response(JSON.stringify({ object: 'list', data: modelosGroq }), { status: 200, headers: { 'content-type': 'application/json' } });
	}
	if (u !== 'https://api.groq.com/openai/v1/chat/completions') throw new Error(`Groq: endereço inesperado ${u}`);
	const proxima = filaGroq.length ? filaGroq.shift() : padraoGroq;
	const r = typeof proxima === 'function' ? await proxima(p) : proxima;
	if (r instanceof Response) return r;
	return new Response(JSON.stringify(r), { status: 200, headers: { 'content-type': 'application/json', ...cabecalhosGroq } });
};
const conversasGroq = () => pedidosGroq.filter((p) => /chat\/completions$/.test(p.url));
const ultimoGroq = () => conversasGroq().at(-1)!;
const textoDaMensagem = (m: any): string => (typeof m.content === 'string' ? m.content : m.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n'));
const tamanhoDoPedido = (p: PedidoIa) => p.corpo.messages.reduce((s: number, m: any) => s + textoDaMensagem(m).length, 0);
const sistemaDo = (p: PedidoIa) => String(p.corpo.messages[0]?.content ?? '');

/** Um site grande: 300 produtos em 10 categorias, com descrições, e páginas de texto. */
function siteGrande(): string {
	const linhas = ['Informações do site da loja (lidas em 15/12/2026 10:00).', '', '# Produtos (preços e disponibilidade de agora)'];
	const categorias = ['Contas de Jogos', 'Moedas', 'Assinaturas', 'Gift Cards', 'Skins', 'Cursos', 'Softwares', 'Itens raros', 'Boosts', 'Diversos'];
	let n = 0;
	for (const c of categorias) {
		linhas.push(`## ${c}`);
		for (let k = 0; k < 30; k++) {
			n++;
			const nome = c === 'Gift Cards' && k === 17 ? 'Gift Card Steam Argentina 50 USD' : `Produto ${n} de ${c}`;
			linhas.push(`- ${nome} — R$ ${(10 + n).toFixed(2).replace('.', ',')} — disponível — https://loja.teste/produtos/p${n}`);
			linhas.push(`  Descrição longa do item número ${n}, entrega automática por e-mail, suporte da loja e garantia de sete dias para qualquer problema.`);
		}
	}
	linhas.push('', '# Páginas do site');
	linhas.push('## Termos de uso (https://loja.teste/termos)');
	for (let k = 0; k < 40; k++) linhas.push(`Cláusula ${k + 1}: o cliente concorda com as regras gerais da loja e com a política de privacidade, que pode mudar sem aviso prévio.`);
	linhas.push('## Reembolso (https://loja.teste/reembolso)', 'O reembolso de compras pagas por Pix é feito em até 48 horas depois da aprovação da equipe.');
	return linhas.join('\n');
}

(async () => {
	delete process.env.ANTHROPIC_API_KEY;
	delete process.env.GROQ_API_KEY;
	// O site lido (grande) antes de qualquer módulo abrir a base
	const SITE = siteGrande();
	fs.mkdirSync(process.env.DATA_DIR!, { recursive: true });
	fs.writeFileSync(
		path.join(process.env.DATA_DIR!, 'ia-base.json'),
		JSON.stringify({ atualizadoEm: Date.now(), texto: SITE, fontes: [{ tipo: 'loja', titulo: 'Loja Teste', url: 'https://loja.teste', caracteres: SITE.length }], avisos: [], produtos: 300, posts: 0, paginas: 2 }),
	);
	const emojis = require(`${SRC}/emojis`);
	const dados = require(`${SRC}/tickets/dados`);
	const atendimento = require(`${SRC}/tickets/atendimento`);
	const eventos = require(`${SRC}/tickets/eventos`);
	const iaDados = require(`${SRC}/ia/dados`);
	const claude = require(`${SRC}/ia/claude`);
	const groq = require(`${SRC}/ia/groq`);
	const provedor = require(`${SRC}/ia/provedor`);
	const atendente = require(`${SRC}/ia/atendente`);
	const aprendizado = require(`${SRC}/ia/aprendizado`);
	const conhecimento = require(`${SRC}/ia/conhecimento`);
	const comum = require(`${SRC}/ia/comum`);
	claude._reiniciarIa(fetchIa);
	groq._reiniciarGroq(fetchGroq);
	eventos._mudarEsperas(ESPERA_IA, ESPERA_IA * 2);
	ok(conhecimento.baseDoSite()?.texto.length === SITE.length && SITE.length > 60_000, `o site grande está na base (${SITE.length} caracteres)`);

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

	// ---------- Partes soltas ----------
	console.log('Partes soltas');
	// A fila das IAs: no máximo 2 pedidos ao mesmo tempo (somando as duas), e a fila não cresce sem fim
	{
		let agora = 0;
		let maximo = 0;
		const tarefa = () =>
			comum.naVez(async () => {
				agora++;
				maximo = Math.max(maximo, agora);
				await esperar(20);
				agora--;
				return 1;
			});
		const feitos = await Promise.all(Array.from({ length: 6 }, tarefa));
		igual([feitos.length, maximo], [6, 2], 'fila: no máximo 2 ao mesmo tempo');
		let soltar!: () => void;
		const presas = new Promise<void>((r) => (soltar = r));
		const ocupando = Array.from({ length: 42 }, () => comum.naVez(() => presas));
		let recusa: any = null;
		// (com prazo: se a fila não recusar, o pedido ficaria esperando para sempre)
		const extra = comum.naVez(async () => 1).catch((e: any) => (recusa = e));
		await Promise.race([extra, esperar(300)]);
		igual(recusa?.tipo, 'ocupada', 'fila: cheia, recusa (a IA está ocupada demais)');
		soltar();
		await Promise.all([...ocupando, extra]);
		igual(await comum.naVez(async () => 'livre'), 'livre', 'fila: depois de esvaziar, anda de novo');
	}
	igual(
		['7.66s', '2m59.56s', '1h2m3s', '500ms', '12', '', null, 'abc'].map((x) => groq.duracaoEmSegundos(x)),
		[7.66, 179.56, 3723, 0.5, 12, null, null, null],
		'duração: os formatos do Groq',
	);
	igual(groq.extrairJson('```json\n{"acao":"responder"}\n```'), '{"acao":"responder"}', 'json: tira o ```json');
	igual(groq.extrairJson('Claro! {"a":1} espero ter ajudado'), '{"a":1}', 'json: acha o objeto no meio do texto');
	let erroJson: any = null;
	try {
		groq.extrairJson('[1,2]');
	} catch (e) {
		erroJson = e;
	}
	ok(erroJson?.tipo === 'resposta', 'json: lista não serve (erro "resposta")');
	const palavras = groq.palavrasDe('Quanto custa o Gift Card da Steam na Argentina? Obrigado!');
	ok(palavras.has('gift') && palavras.has('steam') && palavras.has('argentina') && palavras.has('custa') && !palavras.has('obrigado') && !palavras.has('da'), `palavras: sem acento e sem as comuns (${[...palavras]})`);
	const consulta = groq.palavrasDe('gift card steam argentina');
	const recorte = groq.escolherTrechos(`<site>\n${SITE}\n</site>`, consulta, 6000);
	ok(recorte.length <= 6000, `trechos: cabe no espaço (${recorte.length})`);
	ok(recorte.includes('Gift Card Steam Argentina 50 USD — R$') && recorte.includes('## Gift Cards'), 'trechos: o produto da conversa e a categoria dele');
	ok(recorte.startsWith('<site>') && recorte.trimEnd().endsWith('</site>') && recorte.includes('só os trechos que têm a ver com a conversa'), 'trechos: as marcas do site e o aviso do corte');
	ok(recorte.indexOf('# Produtos') < recorte.indexOf('## Gift Cards'), 'trechos: os títulos na ordem do site');
	const reembolso = groq.escolherTrechos(`<site>\n${SITE}\n</site>`, groq.palavrasDe('como funciona o reembolso do pix?'), 5000);
	ok(reembolso.includes('O reembolso de compras pagas por Pix') && reembolso.includes('## Reembolso'), 'trechos: acha a página certa');
	const semConsulta = groq.escolherTrechos(`<site>\n${SITE}\n</site>`, new Set(), 3000);
	ok(semConsulta.includes('Produto 1 de Contas de Jogos') && semConsulta.length <= 3000, 'trechos: sem nada da conversa, o começo do site');
	const pequeno = '<site>\nloja pequena\n</site>';
	igual(groq.escolherTrechos(pequeno, consulta, 6000), pequeno, 'trechos: o que cabe fica inteiro');
	// A conversa e o orçamento
	const muitas = Array.from({ length: 30 }, (_, k) => ({ papel: k % 2 ? 'assistant' : 'user', texto: `${k === 0 ? '[Ticket #0001 · Assunto: Compras]\n' : ''}mensagem número ${k} ${'bla '.repeat(150)}` }));
	muitas.push({ papel: 'user', texto: 'última pergunta sobre o gift card steam argentina', imagens: [{ url: 'https://cdn.discordapp.com/a.png' }, { url: 'https://cdn.discordapp.com/b.png' }] } as any);
	const REGRAS = 'Você é a Luna, a assistente.\n'.repeat(40);
	const msgs = groq.montarMensagens({ sistema: [{ texto: REGRAS }, { texto: `<site>\n${SITE}\n</site>`, guardar: true }, { texto: '<equipe>\nPagamento: Pix.\n</equipe>', guardar: true }], falas: muitas }, 12_000);
	const total = msgs.reduce((s: number, m: any) => s + m.content.length, 0);
	ok(total <= 12_000 + 400, `orçamento: cabe (${total} de 12000)`);
	ok(msgs[0].role === 'system' && msgs[0].content.startsWith(REGRAS.trim().slice(0, 50)) && msgs[0].content.includes(REGRAS.trim()), 'orçamento: as regras vão inteiras');
	ok(msgs[0].content.includes('Pagamento: Pix.'), 'orçamento: o que a equipe ensinou vai');
	ok(msgs[0].content.includes('Gift Card Steam Argentina'), 'orçamento: o produto da conversa vai');
	ok(msgs[1].content.startsWith('[Ticket #0001'), 'orçamento: a primeira fala (com os dados do ticket) fica');
	ok(msgs.at(-1).content.includes('última pergunta') && msgs.at(-1).content.includes('2 imagens anexadas: você não vê imagens neste pedido'), 'orçamento: a última fala e o aviso das imagens');
	ok(msgs.some((m: any) => m.content.includes('mensagens mais antigas não couberam')), 'orçamento: avisa o que ficou de fora');
	ok(!JSON.stringify(msgs).includes('cdn.discordapp.com'), 'orçamento: as imagens não vão (o Groq não vê)');
	const papeis = msgs.slice(1).map((m: any) => m.role);
	ok(papeis.every((r: string, k: number) => k === 0 || r !== papeis[k - 1]), 'orçamento: as falas se alternam');

	// ---------- Servidor ----------
	const g = criarServidor('900000000000000001', 'Loja Teste', DONO);
	const canalPainel = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	const canalDuvidas = canal(g, novoId(), 'duvidas', ChannelType.GuildText);
	const categoria = canal(g, novoId(), 'TICKETS', ChannelType.GuildCategory);
	const cargoSuporte = cargo(g, novoId(), 'Suporte', 5, 0n);
	const gerente = membro(g, '600000000000000022', [cargo(g, novoId(), 'Gerente', 7, PermissionFlagsBits.ManageGuild)]);
	const suporte = membro(g, '600000000000000023', [cargoSuporte]);
	const cliente = membro(g, '600000000000000031', []);
	const cliente2 = membro(g, '600000000000000032', []);
	const curioso = membro(g, '600000000000000035', []);
	const dono = g.members.cache.get(DONO);
	banco.mudarConfig(g.id, (c: any) => {
		c.cargoSuporte = cargoSuporte.id;
	});
	// Sem o Kiro, a IA de atendimento funciona como sempre: só conversa (com ele ligado, a conferência é a do Kiro)
	require(`${SRC}/kiro/dados`).mudarKiro(g.id, (c: any) => void (c.ativo = false));
	const d = () => dados.lerTickets(g.id);
	const ia = () => iaDados.lerIa(g.id);
	const abertoDe = (userId: string) => Object.values(d().abertos).find((t: any) => t.donoId === userId) as any;
	const canalDoTicket = (t: any) => g.channels.cache.get(t.canalId);
	const ultimaNoCanal = (c: any) => c.mensagens.at(-1);
	const paineisVistos: string[] = [];
	const ver = (r: any) => {
		if (r?.ultimo) paineisVistos.push(textos(r.ultimo));
		return r;
	};

	// ---------- IA: escolher o Groq ----------
	console.log('IA: Groq');
	let r = ver(await clicar(g, 'botao', 'painel:ir:tickets', gerente));
	r = ver(await clicar(g, 'botao', 'iac:inicio', gerente));
	checarPainel('tela da IA (sem chave)', r.ultimo);
	ok(/IA:\*\* Claude \(pago\)/.test(textos(r.ultimo)) && /sem chave/.test(textos(r.ultimo)), 'tela da IA: sem chave, o Claude por padrão');
	r = ver(await clicar(g, 'botao', 'iac:chave', gerente));
	ok(!r.modal && /Só o dono do bot/.test(textos(r.ultimo)), 'chave: só o dono do bot');
	r = await clicar(g, 'botao', 'iac:chave', dono);
	const modalChave = checarModal('formulário da chave (duas IAs)', r.modal);
	const menuProvedor = modalChave.components.map((c: any) => c.component).find((c: any) => c?.custom_id === 'provedor');
	igual(menuProvedor?.options?.map((o: any) => [o.value, !!o.default]), [['claude', true], ['groq', false]], 'chave: escolher entre Claude e Groq (o de agora marcado)');
	const campoChave = modalChave.components.map((c: any) => c.component).find((c: any) => c?.custom_id === 'chave');
	ok(campoChave && !campoChave.value && campoChave.required === false, 'chave: vazia e não obrigatória (vazia troca de IA ou desconecta)');
	ok(/console\.groq\.com/.test(JSON.stringify(modalChave)) && /gsk_/.test(JSON.stringify(modalChave)) && /platform\.claude\.com/.test(JSON.stringify(modalChave)), 'chave: explica onde criar cada chave');
	// Recusada
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: 'gsk_recusada' } }));
	ok(/o Groq recusou a chave/.test(textos(r.ultimo)) && !groq.groqConfigurado() && !provedor.iaConfigurada(), 'chave: recusada pelo Groq não salva');
	ok(!textos(r.ultimo).includes('Invalid API Key'), 'chave: o erro em português (sem o texto do Groq)');
	// Vazia sem nenhuma chave
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '', provedor: ['groq'] } }));
	ok(/cole a chave do Groq/i.test(textos(r.ultimo)), 'chave: escolher o Groq sem chave pede a chave');
	// Conecta (a cara da chave diz que é do Groq, mesmo com o Claude marcado)
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: CHAVE_GROQ, provedor: ['claude'] } }));
	ok(groq.groqConfigurado() && provedor.provedorDaIa() === 'groq' && groq.origemDaChaveDoGroq() === 'painel', 'chave: conectou o Groq (pela cara da chave)');
	ok(/IA conectada \(Groq · GPT-OSS 120B\)/.test(textos(r.ultimo)), `chave: avisa a IA e o modelo (${textos(r.ultimo).slice(0, 160)})`);
	const conferida = pedidosGroq.filter((p) => /\/models$/.test(p.url)).at(-1);
	igual(chaveDo(conferida?.headers), CHAVE_GROQ, 'chave: conferida no Groq (Bearer)');
	igual(groq.modelosDoGroq(), ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile'], 'modelos: só os de conversa, os melhores primeiro');
	igual(groq.modeloDoGroq(), 'openai/gpt-oss-120b', 'modelos: o padrão é o GPT-OSS 120B');
	ok(pedidosIa.length === 0, 'chave: nada foi para a Anthropic');
	// Quem não é dono não salva, nem mandando o formulário direto
	const pedidosAntesDoGerente = pedidosGroq.length;
	r = ver(await clicar(g, 'modal', 'iac:m:chave', gerente, { campos: { chave: 'gsk_de_quem_nao_e_dono_000', provedor: ['groq'] } }));
	ok(/Só o dono do bot/.test(textos(r.ultimo)) && groq.chaveDoGroq() === CHAVE_GROQ && pedidosGroq.length === pedidosAntesDoGerente, 'chave: quem não é dono não salva (nem pelo formulário)');
	r = ver(await clicar(g, 'botao', 'iac:inicio', gerente));
	checarPainel('tela da IA (Groq)', r.ultimo);
	const telaGroq = textos(r.ultimo);
	ok(/IA:\*\* Groq \(grátis\)/.test(telaGroq) && /Chave:\*\* conectada/.test(telaGroq) && /Modelo:\*\* GPT-OSS 120B/.test(telaGroq), 'tela da IA: Groq, chave e modelo');
	ok(/Nenhum modelo da chave do Groq vê imagens/.test(telaGroq) && !botaoDe(r.ultimo, 'iac:modelo')?.disabled, 'tela da IA: avisa das imagens e libera o modelo');
	// Modelo
	r = await clicar(g, 'botao', 'iac:modelo', dono);
	const modalModelo = checarModal('formulário do modelo (Groq)', r.modal);
	const menuModelo = modalModelo.components.map((c: any) => c.component).find((c: any) => c?.custom_id === 'modelo');
	igual(menuModelo?.options?.map((o: any) => [o.value, o.label, !!o.default]), [['openai/gpt-oss-120b', 'GPT-OSS 120B', true], ['openai/gpt-oss-20b', 'GPT-OSS 20B', false], ['llama-3.3-70b-versatile', 'llama-3.3-70b-versatile', false]], 'modelo: os do Groq');
	r = ver(await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['openai/gpt-oss-20b'] } }));
	igual(groq.modeloDoGroq(), 'openai/gpt-oss-20b', 'modelo: trocado');
	ok(/Modelo trocado para Groq · GPT-OSS 20B/.test(textos(r.ultimo)), 'modelo: avisa');
	r = ver(await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['claude-opus-5-5'] } }));
	ok(/escolha um dos modelos da lista/i.test(textos(r.ultimo)) && groq.modeloDoGroq() === 'openai/gpt-oss-20b', 'modelo: um do Claude não vale no Groq');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['openai/gpt-oss-120b'] } });
	r = ver(await clicar(g, 'modal', 'iac:m:modelo', gerente, { campos: { modelo: ['openai/gpt-oss-20b'] } }));
	ok(/Só o dono do bot/.test(textos(r.ultimo)) && groq.modeloDoGroq() === 'openai/gpt-oss-120b', 'modelo: só o dono troca');

	// ---------- Ticket com o Groq ----------
	console.log('Ticket com o Groq');
	await clicar(g, 'modal', 'iac:m:ensinar', gerente, { campos: { regras: 'Garantia de 7 dias.', pagamento: 'Pix e cartão.', entrega: 'Na hora.', extras: '' } });
	await clicar(g, 'modal', 'iac:m:limites', gerente, { campos: { nome: 'Luna', porticket: '50', pordia: '500' } });
	r = await clicar(g, 'botao', 'tkc:criar', gerente);
	const p1 = d().paineis[0];
	const o1 = p1.opcoes[0];
	await clicar(g, 'modal', `tkc:m:canal:${p1.id}`, gerente, { campos: { canal: [canalPainel] } });
	await clicar(g, 'modal', `tkc:m:categoria:${p1.id}:${o1.id}`, gerente, { campos: { categoria: [categoria] } });
	await clicar(g, 'botao', `tkc:p:enviar:${p1.id}`, gerente);
	ok(o1.ia && ia().ligada, 'a opção atende com a IA');
	await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, cliente, { channelId: canalPainel.id });
	const t1 = abertoDe(cliente.id);
	const c1 = canalDoTicket(t1);
	ok(t1?.ia.ligada, 'ticket: a IA atende');
	let antes = conversasGroq().length;
	filaGroq = [decisaoGroq('responder', 'O Gift Card Steam Argentina 50 USD custa R$ 87,00.')];
	await escrever(c1, cliente, 'oi, quanto custa o gift card steam argentina?', { imagens: [{ nome: 'print.png', url: 'https://cdn.discordapp.com/attachments/1/2/print.png' }] });
	await esperarIa();
	igual(conversasGroq().length, antes + 1, 'ticket: um pedido ao Groq');
	const p = ultimoGroq();
	igual(chaveDo(p.headers), CHAVE_GROQ, 'pedido: a chave no cabeçalho');
	ok(!JSON.stringify(p.corpo).includes(CHAVE_GROQ), 'pedido: a chave nunca vai no corpo');
	igual(p.corpo.model, 'openai/gpt-oss-120b', 'pedido: o modelo escolhido');
	igual([p.corpo.response_format?.type, p.corpo.response_format?.json_schema?.strict], ['json_schema', true], 'pedido: o JSON Schema à risca (strict)');
	igual(p.corpo.response_format?.json_schema?.schema?.required, ['acao', 'mensagem', 'motivo'], 'pedido: o formato do ticket');
	igual([p.corpo.reasoning_effort, p.corpo.include_reasoning], ['low', false], 'pedido: pouco raciocínio e fora da resposta');
	ok(p.corpo.max_completion_tokens > 0 && p.corpo.max_completion_tokens <= 1600, `pedido: resposta curta (${p.corpo.max_completion_tokens} tokens)`);
	ok(!('max_tokens' in p.corpo) && !('logprobs' in p.corpo) && !('n' in p.corpo), 'pedido: só os campos que o Groq aceita');
	const sis1 = sistemaDo(p);
	ok(/Você é Luna/.test(sis1) && sis1.includes('# Quando chamar a equipe'), 'pedido: as regras do ticket');
	ok(sis1.includes('Gift Card Steam Argentina 50 USD') && sis1.includes('Garantia de 7 dias.'), 'pedido: o produto da conversa e o que a equipe ensinou');
	const tamanho1 = tamanhoDoPedido(p);
	ok(tamanho1 <= (8000 * 0.6 - 1600) * 3 + 500, `pedido: cabe no limite por minuto do plano grátis (${tamanho1} caracteres)`);
	ok(tamanho1 < SITE.length / 4, 'pedido: bem menor que o site inteiro');
	ok(!JSON.stringify(p.corpo.messages).includes('cdn.discordapp.com') && JSON.stringify(p.corpo.messages).includes('Uma imagem anexada'), 'pedido: a imagem vira um aviso');
	ok(ultimaNoCanal(c1).p.content.startsWith('O Gift Card Steam Argentina 50 USD custa R$ 87,00.') && !ultimaNoCanal(c1).p.content.includes('assistente virtual'), 'ticket: a resposta do Groq no canal (sem rodapé)');
	igual(d().abertos[c1.id].ia.respostas, 1, 'ticket: conta a resposta');
	// Os limites vistos aparecem no painel
	r = ver(await clicar(g, 'botao', 'iac:inicio', gerente));
	ok(/Plano do Groq: restam 95 de 100 pedidos por dia/.test(textos(r.ultimo)) && /8\.000 tokens por minuto/.test(textos(r.ultimo)), `tela da IA: os limites do plano (${textos(r.ultimo).split('\n').find((l: string) => l.includes('Plano')) ?? ''})`);
	// A conta tem um plano maior: o pedido cresce
	cabecalhosGroq = { ...cabecalhosGroq, 'x-ratelimit-limit-tokens': '30000' };
	filaGroq = [decisaoGroq('responder', 'Sim, entrega na hora.')];
	await escrever(c1, cliente, 'e a entrega é na hora?');
	await esperarIa();
	filaGroq = [decisaoGroq('responder', 'Pode pagar com Pix.')];
	await escrever(c1, cliente, 'aceita pix?');
	await esperarIa();
	const tamanho3 = tamanhoDoPedido(ultimoGroq());
	ok(tamanho3 > tamanho1 * 1.8, `limite maior: o pedido cresce (${tamanho1} → ${tamanho3})`);
	cabecalhosGroq = { ...cabecalhosGroq, 'x-ratelimit-limit-tokens': '8000' };
	filaGroq = [decisaoGroq('responder', 'Ok.')];
	await escrever(c1, cliente, 'ok');
	await esperarIa();
	// 413: grande demais para o minuto → aprende e diminui
	antes = conversasGroq().length;
	filaGroq = [
		erroGroq(413, 'Request too large for model `openai/gpt-oss-120b` in organization `org_teste` service tier `on_demand` on tokens per minute (TPM): Limit 6000, Requested 9000, please reduce your message size and try again.', 'rate_limit_exceeded'),
		decisaoGroq('responder', 'Respondi depois de diminuir.'),
	];
	await escrever(c1, cliente, 'tem desconto no gift card?');
	await esperarIa(600);
	igual(conversasGroq().length, antes + 2, '413: tenta de novo');
	const [grande, menor] = conversasGroq().slice(-2);
	ok(tamanhoDoPedido(menor) < tamanhoDoPedido(grande) * 0.75, `413: o segundo pedido é menor (${tamanhoDoPedido(grande)} → ${tamanhoDoPedido(menor)})`);
	ok(ultimaNoCanal(c1).p.content.startsWith('Respondi depois de diminuir.'), '413: responde');
	ok(!textos(ultimaNoCanal(c1).p).includes('org_teste'), '413: nada do erro do Groq no canal');
	// 413 pela conta do Groq (o tokenizador dele conta mais do que a minha conta): diminui na proporção que ele
	// disse, e o pedido seguinte cabe com folga. E sem pedir de novo "sem as imagens" (o Groq nem as recebe).
	const contaDoGroq = (p: PedidoIa) => Math.ceil(tamanhoDoPedido(p) / 1.6) + Number(p.corpo.max_completion_tokens ?? 0);
	const grandeDemais = (p: PedidoIa) =>
		erroGroq(413, `Request too large for model \`openai/gpt-oss-120b\` in organization \`org_teste\` service tier \`on_demand\` on tokens per minute (TPM): Limit 6000, Requested ${contaDoGroq(p)}, please reduce your message size and try again.`, 'rate_limit_exceeded');
	antes = conversasGroq().length;
	filaGroq = [grandeDemais, (p: PedidoIa) => (contaDoGroq(p) > 6000 ? grandeDemais(p) : decisaoGroq('responder', 'Coube pela conta do Groq.'))];
	await escrever(c1, cliente, 'e quanto custa o frete?');
	await esperarIa(600);
	igual(conversasGroq().length, antes + 2, '413 pela conta do Groq: um pedido a mais, só');
	const [primeiro413, refeito413] = conversasGroq().slice(-2);
	ok(contaDoGroq(primeiro413) > 6000, `413 pela conta do Groq: o primeiro passou do limite (${contaDoGroq(primeiro413)})`);
	const conta = contaDoGroq(refeito413);
	ok(conta <= 6000 * 0.88 && conta >= 6000 * 0.6, `413 pela conta do Groq: o pedido refeito usa uns 80% do limite (${conta} de 6000)`);
	ok(ultimaNoCanal(c1).p.content.startsWith('Coube pela conta do Groq.'), '413 pela conta do Groq: responde');
	// 429 por minuto: espera o que o Groq pede e tenta de novo
	antes = conversasGroq().length;
	filaGroq = [
		erroGroq(429, 'Rate limit reached for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Used 7900, Requested 500. Please try again in 0.2s.', 'rate_limit_exceeded', { 'retry-after': '0' }),
		decisaoGroq('responder', 'Respondi depois de esperar.'),
	];
	const usoAntes = ia().uso.pedidos;
	await escrever(c1, cliente, 'e o prazo?');
	await esperarIa(900);
	igual(conversasGroq().length, antes + 2, '429 por minuto: espera e tenta de novo');
	igual(ia().uso.pedidos - usoAntes, 1, '429 por minuto: espera dentro do mesmo pedido (não conta outro pedido do dia)');
	ok(ultimaNoCanal(c1).p.content.startsWith('Respondi depois de esperar.'), '429 por minuto: responde');
	// <think> e ```json
	filaGroq = [respostaGroq('<think>vou pensar {talvez}</think>\n<think>mais um pouco {de novo}</think>\n```json\n{"acao":"responder","mensagem":"Sem o pensamento.","motivo":"nenhum"}\n```')];
	await escrever(c1, cliente, 'qual o horário?');
	await esperarIa();
	ok(ultimaNoCanal(c1).p.content.startsWith('Sem o pensamento.') && !/vou pensar|mais um pouco/.test(ultimaNoCanal(c1).p.content), 'resposta: sem o raciocínio (dois blocos) e sem as crases');
	// 400: o modelo não aceita o JSON Schema → passa para o modo JSON
	antes = conversasGroq().length;
	filaGroq = [erroGroq(400, "response_format 'json_schema' is not supported with this model", 'invalid_request_error'), decisaoGroq('responder', 'Respondi no modo JSON.')];
	await escrever(c1, cliente, 'tem cupom?');
	await esperarIa(600);
	const [comSchema, semSchema] = conversasGroq().slice(-2);
	ok(conversasGroq().length === antes + 2 && comSchema.corpo.response_format.type === 'json_schema' && semSchema.corpo.response_format.type === 'json_object', '400 no schema: tenta no modo JSON');
	ok(sistemaDo(semSchema).includes('JSON Schema') && sistemaDo(semSchema).includes('"acao"'), 'modo JSON: o schema vai no texto');
	ok(ultimaNoCanal(c1).p.content.startsWith('Respondi no modo JSON.'), 'modo JSON: responde');
	// 400: o modelo não aceita o raciocínio → tenta sem
	filaGroq = [erroGroq(400, '`reasoning_effort` is not supported with this model', 'invalid_request_error'), decisaoGroq('responder', 'Respondi sem raciocínio.')];
	await escrever(c1, cliente, 'tem frete?');
	await esperarIa(600);
	const semRaciocinio = ultimoGroq();
	ok(!('reasoning_effort' in semRaciocinio.corpo) && !('include_reasoning' in semRaciocinio.corpo) && ultimaNoCanal(c1).p.content.startsWith('Respondi sem raciocínio.'), '400 no raciocínio: tenta sem');
	// O modelo foi aposentado: passa para o próximo da lista
	modelosGroq = modelosGroq.filter((m) => m.id !== 'openai/gpt-oss-120b');
	filaGroq = [erroGroq(400, 'The model `openai/gpt-oss-120b` has been decommissioned and is no longer supported.', 'model_decommissioned'), decisaoGroq('responder', 'Respondi com outro modelo.')];
	await escrever(c1, cliente, 'tem garantia?');
	await esperarIa(600);
	igual([ultimoGroq().corpo.model, groq.modeloDoGroq()], ['openai/gpt-oss-20b', 'openai/gpt-oss-20b'], 'modelo aposentado: passa para o próximo');
	ok(ultimaNoCanal(c1).p.content.startsWith('Respondi com outro modelo.'), 'modelo aposentado: responde');
	modelosGroq.push({ id: 'openai/gpt-oss-120b', active: true });
	await groq.atualizarModelosDoGroq();
	ok(groq.modelosDoGroq().includes('openai/gpt-oss-120b') && groq.modeloDoGroq() === 'openai/gpt-oss-20b', 'conferir os modelos: o escolhido continua');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['openai/gpt-oss-120b'] } });
	// Um modelo sem JSON Schema à risca: o schema vai no texto, modo JSON
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['llama-3.3-70b-versatile'] } });
	filaGroq = [decisaoGroq('responder', 'Respondi com o Llama.')];
	await escrever(c1, cliente, 'vocês têm discord de parceria?');
	await esperarIa();
	const pLlama = ultimoGroq();
	ok(pLlama.corpo.response_format?.type === 'json_object' && !('reasoning_effort' in pLlama.corpo) && sistemaDo(pLlama).includes('JSON Schema'), 'outro modelo: modo JSON, sem raciocínio');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['openai/gpt-oss-120b'] } });
	// 400 que o Groq não resolve, com imagem na conversa: não pede de novo "sem as imagens" (o Groq nem as recebe)
	antes = conversasGroq().length;
	filaGroq = [erroGroq(400, 'Please reduce the length of the messages or completion.', 'invalid_request_error'), decisaoGroq('responder', 'Não devia sair.')];
	await escrever(c1, cliente, 'mandei o print do erro', { imagens: [{ nome: 'erro.png', url: 'https://cdn.discordapp.com/attachments/1/2/erro.png' }] });
	await esperarIa(600);
	ok(conversasGroq().length === antes + 1 && !d().abertos[c1.id].ia.ligada && !textos(ultimaNoCanal(c1).p).includes('Não devia sair.'), '400 com imagem na conversa: um pedido só, e chama a equipe');
	await clicar(g, 'botao', 'tkt:g:ia', suporte, { channelId: c1.id, efemera: true });
	ok(d().abertos[c1.id].ia.ligada, '400 com imagem: a equipe liga a IA de novo');
	filaGroq = [];
	// Resposta cortada (length): chama a equipe
	filaGroq = [respostaGroq('{"acao":"respon', { choices: [{ index: 0, message: { role: 'assistant', content: '{"acao":"respon' }, finish_reason: 'length' }] })];
	await escrever(c1, cliente, 'última dúvida');
	await esperarIa();
	ok(!d().abertos[c1.id].ia.ligada && /fora do ar|equipe/.test(textos(ultimaNoCanal(c1).p)), 'resposta cortada: a IA para e chama a equipe');
	// Limite do dia do modelo escolhido: o próximo da chave responde na hora, e a IA continua no ticket
	await clicar(g, 'botao', `tkt:abrir:${p1.id}:${o1.id}`, cliente2, { channelId: canalPainel.id });
	const t2 = abertoDe(cliente2.id);
	const c2 = canalDoTicket(t2);
	antes = conversasGroq().length;
	const modelosDesde = (n: number) => conversasGroq().slice(n).map((x) => x.corpo.model);
	const porDia = () =>
		erroGroq(429, 'Rate limit reached for model `openai/gpt-oss-120b` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 1s.', 'rate_limit_exceeded', { 'retry-after': '1' });
	filaGroq = [porDia(), decisaoGroq('responder', 'Respondi com o modelo reserva.')];
	await escrever(c2, cliente2, 'boa tarde, tudo bem?');
	await esperarIa(600);
	igual(modelosDesde(antes), ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], 'limite do dia de um modelo: o próximo da chave responde');
	ok(ultimaNoCanal(c2).p.content.startsWith('Respondi com o modelo reserva.') && d().abertos[c2.id].ia.ligada, 'limite do dia de um modelo: o cliente tem resposta e a IA continua');
	// Enquanto o escolhido descansa, vai direto para o reserva
	antes = conversasGroq().length;
	filaGroq = [decisaoGroq('responder', 'De novo com o reserva.')];
	await escrever(c2, cliente2, 'e agora?');
	await esperarIa();
	igual(modelosDesde(antes), ['openai/gpt-oss-20b'], 'limite do dia de um modelo: não pede de novo ao que descansa');
	// O limite do dia de todos: não volta a um que já passou dele, tenta de novo uma vez (pelo ticket) e chama a equipe
	groq._reiniciarGroq(fetchGroq);
	antes = conversasGroq().length;
	filaGroq = [porDia(), porDia(), porDia(), porDia()];
	await escrever(c2, cliente2, 'boa tarde, preciso de ajuda');
	await esperarIa(800);
	igual(modelosDesde(antes), ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b'], 'limite do dia de todos: um pedido a cada modelo e, na segunda tentativa, um só');
	ok(!d().abertos[c2.id].ia.ligada && d().abertos[c2.id].ia.parou?.tipo === 'erro', `limite do dia: chama a equipe (${d().abertos[c2.id].ia.parou?.tipo})`);
	ok(avisosNoConsole.some((x) => x.includes('o plano grátis do Groq chegou no limite de hoje')), 'limite do dia: o motivo no console, em português');
	// Chave recusada no meio do caminho
	await clicar(g, 'botao', 'tkt:g:ia', suporte, { channelId: c2.id, efemera: true });
	filaGroq = [erroGroq(401, 'Invalid API Key', 'invalid_api_key')];
	await escrever(c2, cliente2, 'alguém?');
	await esperarIa();
	ok(!d().abertos[c2.id].ia.ligada && avisosNoConsole.some((x) => x.includes('o Groq recusou a chave da IA')), 'chave recusada: chama a equipe');
	filaGroq = [];

	// ---------- Dúvidas, resumo e aprender com o Groq ----------
	console.log('Dúvidas, resumo e aprender');
	await clicar(g, 'modal', 'iac:m:duvidas', gerente, { campos: { canais: [canalDuvidas], citar: [], espera: '0' } });
	filaGroq = [respostaGroq(JSON.stringify({ acao: 'responder', mensagem: 'O reembolso por Pix sai em até 48 horas.' }))];
	await escrever(canalDuvidas, curioso, 'como funciona o reembolso do pix?');
	await esperar(150);
	const pDuvida = ultimoGroq();
	igual(pDuvida.corpo.response_format?.json_schema?.schema?.required, ['acao', 'mensagem'], 'dúvida: o formato do canal de dúvidas');
	ok(sistemaDo(pDuvida).includes('O reembolso de compras pagas por Pix'), 'dúvida: o trecho certo do site');
	ok(ultimaNoCanal(canalDuvidas).p.content.startsWith('O reembolso por Pix sai em até 48 horas.'), 'dúvida: responde');
	filaGroq = [respostaGroq('<think>vou resumir com cuidado</think>\n**Problema**: quer o gift card.\n**O que falta**: conferir o pedido.')];
	const conversaLonga = Array.from({ length: 80 }, (_, k) => `${k % 2 ? 'Equipe' : 'Cliente'}: mensagem ${k} ${'texto '.repeat(60)}`).join('\n');
	const resumo = await atendente.resumirParaAEquipe(g.id, 'Loja Teste', conversaLonga);
	const pResumo = ultimoGroq();
	ok(resumo.startsWith('**Problema**') && !resumo.includes('vou resumir') && !pResumo.corpo.response_format, 'resumo: texto, sem o raciocínio e sem formato JSON');
	ok(tamanhoDoPedido(pResumo) <= (8000 * 0.6 - 1200) * 3 + 400 && JSON.stringify(pResumo.corpo.messages).includes('mensagem 79'), `resumo: cabe, com o fim da conversa (${tamanhoDoPedido(pResumo)})`);
	await clicar(g, 'botao', 'iac:aprender', gerente);
	if (!ia().aprender) await clicar(g, 'botao', 'iac:aprender', gerente);
	filaGroq = [respostaGroq(JSON.stringify({ estilo: 'Tom simpático, frases curtas e emojis de vez em quando.', exemplos: ['Opa, tudo certo? Já te ajudo!'], licoes: [{ problema: 'Cliente quer saber o prazo do reembolso', solucao: 'Até 48 horas depois da aprovação.' }] }))];
	const novas = await aprendizado.aprender(
		g.id,
		[
			{ quem: 'cliente', texto: 'quero reembolso do meu pedido, quanto tempo demora?' },
			{ quem: 'equipe', texto: 'Opa, tudo certo? O reembolso sai em até 48 horas depois da aprovação, fica tranquilo que já estou vendo aqui para você.' },
		],
		'ticket',
	);
	const pAprender = ultimoGroq();
	igual([novas, pAprender.corpo.response_format?.json_schema?.strict, pAprender.corpo.response_format?.json_schema?.schema?.required], [1, true, ['estilo', 'exemplos', 'licoes']], 'aprender: pelo Groq, no formato à risca');

	// ---------- Imagens com o Groq (o Qwen 3.8 27B vê imagens) ----------
	console.log('Imagens com o Groq');
	const linksDe = (msgs: any[]) => msgs.flatMap((m: any) => (Array.isArray(m.content) ? m.content.filter((c: any) => c.type === 'image_url').map((c: any) => c.image_url.url) : []));
	const temAviso = (p: PedidoIa, trecho: string) => JSON.stringify(p.corpo.messages).includes(trecho);
	// O pedido com imagens: as mais recentes vão (quantas couberem); as outras viram um aviso
	const fotos = [
		{ papel: 'user', texto: '[Ticket #0009 · Assunto: Compras]\nolha a primeira', imagens: [{ url: 'https://cdn.discordapp.com/attachments/9/1/a.png' }] },
		{ papel: 'assistant', texto: 'Recebi a primeira.' },
		{ papel: 'user', texto: 'agora mais duas', imagens: [{ url: 'https://cdn.discordapp.com/attachments/9/1/b.png' }, { url: 'https://cdn.discordapp.com/attachments/9/1/c.png' }] },
	];
	const comFotos = groq.montarMensagens({ sistema: [{ texto: 'Regras da loja.' }], falas: fotos }, 12_000, undefined, 2);
	igual(linksDe(comFotos), ['https://cdn.discordapp.com/attachments/9/1/b.png', 'https://cdn.discordapp.com/attachments/9/1/c.png'], 'imagens: as 2 mais recentes vão no pedido');
	ok(typeof comFotos[1].content === 'string' && comFotos[1].content.includes('olha a primeira\n[Uma imagem anexada que não vai neste pedido: use o que a conversa já diz dela.]'), 'imagens: a mais antiga vira um aviso');
	const falaComFotos: any = comFotos.at(-1);
	ok(Array.isArray(falaComFotos.content) && falaComFotos.content.length === 3 && falaComFotos.content[0].type === 'text' && falaComFotos.content[0].text === 'agora mais duas', 'imagens: o texto e depois as imagens, na mesma fala');
	ok(!JSON.stringify(comFotos).includes('você não vê imagens'), 'imagens: sem o aviso de que não vê');
	igual(linksDe(groq.montarMensagens({ sistema: [{ texto: 'Regras da loja.' }], falas: fotos }, 12_000, undefined, 3)).length, 3, 'imagens: com espaço, as 3');
	const semFotos = groq.montarMensagens({ sistema: [{ texto: 'Regras da loja.' }], falas: fotos }, 12_000);
	ok(linksDe(semFotos).length === 0 && JSON.stringify(semFotos).includes('2 imagens anexadas: você não vê imagens neste pedido. Use o que a conversa já diz delas'), 'imagens: para o modelo que não vê, um aviso');
	const daEquipe = groq.montarMensagens({ sistema: [{ texto: 'Regras da loja.' }], falas: [{ papel: 'user', texto: 'oi' }, { papel: 'assistant', texto: 'veja', imagens: [{ url: 'https://cdn.discordapp.com/attachments/9/2/x.png' }] }, { papel: 'user', texto: 'ok' }] }, 12_000, undefined, 2);
	ok(linksDe(daEquipe).length === 0 && daEquipe.every((m: any) => typeof m.content === 'string'), 'imagens: só as do cliente vão');
	// Sem o Qwen na chave: ninguém vê imagens
	ok(groq.modeloQueVeImagens() === null && !groq.groqVeImagens() && !(provedor.provedorDaIa() === "claude" || groq.groqVeImagens()), 'sem o Qwen na chave: nenhum modelo vê imagens');
	// A chave tem o Qwen: ele lê as imagens, e o modelo escolhido continua o mesmo
	modelosGroq.push({ id: 'qwen/qwen3.8-27b', active: true });
	await groq.atualizarModelosDoGroq();
	igual(groq.modelosDoGroq(), ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile'], 'imagens: o Qwen aparece nos modelos');
	igual([groq.modeloDoGroq(), groq.modeloQueVeImagens(), groq.groqVeImagens(), (provedor.provedorDaIa() === "claude" || groq.groqVeImagens()), provedor.refazerSemImagens()], ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', true, true, false], 'imagens: o escolhido continua; o Qwen lê as imagens');
	r = ver(await clicar(g, 'botao', 'iac:inicio', gerente));
	ok(/quem lê é o Qwen 3\.8 27B/.test(textos(r.ultimo)) && !/Nenhum modelo da chave/.test(textos(r.ultimo)), 'tela da IA: diz quem lê as imagens');
	r = await clicar(g, 'botao', 'iac:modelo', dono);
	const opQwen = checarModal('formulário do modelo (com o Qwen)', r.modal)
		.components.map((c: any) => c.component)
		.find((c: any) => c?.custom_id === 'modelo')
		?.options?.find((o: any) => o.value === 'qwen/qwen3.8-27b');
	ok(opQwen?.label === 'Qwen 3.8 27B' && /Vê imagens/.test(opQwen?.description ?? ''), 'modelo: o Qwen na lista, dizendo que vê imagens');
	// Escolhido o Qwen, ele mesmo lê as imagens
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['qwen/qwen3.8-27b'] } });
	igual(groq.modeloQueVeImagens(), 'qwen/qwen3.8-27b', 'imagens: o Qwen escolhido lê as imagens');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['openai/gpt-oss-120b'] } });
	// Outros modelos que veem imagens: o Qwen é o preferido; sem ele, o Muse Spark; escolhido um que vê, ele
	modelosGroq.push({ id: 'meta-models/muse-spark-open', active: true }, { id: 'llama-3.2-90b-vision-preview', active: true });
	await groq.atualizarModelosDoGroq();
	igual(groq.modeloQueVeImagens(), 'qwen/qwen3.8-27b', 'imagens: o Qwen é o preferido');
	modelosGroq = modelosGroq.filter((m) => m.id !== 'qwen/qwen3.8-27b');
	await groq.atualizarModelosDoGroq();
	igual(groq.modeloQueVeImagens(), 'meta-models/muse-spark-open', 'imagens: sem o Qwen, o Muse Spark');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['llama-3.2-90b-vision-preview'] } });
	igual(groq.modeloQueVeImagens(), 'llama-3.2-90b-vision-preview', 'imagens: escolhido um que vê imagens, ele lê');
	await clicar(g, 'modal', 'iac:m:modelo', dono, { campos: { modelo: ['openai/gpt-oss-120b'] } });
	modelosGroq = modelosGroq.filter((m) => !['meta-models/muse-spark-open', 'llama-3.2-90b-vision-preview'].includes(m.id));
	modelosGroq.push({ id: 'qwen/qwen3.8-27b', active: true });
	await groq.atualizarModelosDoGroq();
	igual([groq.modeloDoGroq(), groq.modeloQueVeImagens()], ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'], 'imagens: de volta ao GPT-OSS 120B, com o Qwen');

	// Ticket: a imagem nova vai para o Qwen, pelo link do Discord
	if (!d().abertos[c1.id].ia.ligada) await clicar(g, 'botao', 'tkt:g:ia', suporte, { channelId: c1.id, efemera: true });
	antes = conversasGroq().length;
	filaGroq = [decisaoGroq('responder', 'Vi no print: o pedido #4521 está pago.')];
	await escrever(c1, cliente, 'olha o print do meu pedido', { imagens: [{ nome: 'pedido.png', url: 'https://cdn.discordapp.com/attachments/1/2/pedido.png' }] });
	await esperarIa();
	igual(conversasGroq().length, antes + 1, 'imagem no ticket: um pedido só');
	const pFoto = ultimoGroq();
	igual(pFoto.corpo.model, 'qwen/qwen3.8-27b', 'imagem no ticket: o pedido vai para o Qwen');
	const linksFoto = linksDe(pFoto.corpo.messages);
	ok(linksFoto.at(-1) === 'https://cdn.discordapp.com/attachments/1/2/pedido.png' && linksFoto.length <= 2, `imagem no ticket: vai pelo link do Discord (no máximo 2 no plano grátis: ${linksFoto.length})`);
	const falaDaFoto = pFoto.corpo.messages.at(-1);
	ok(falaDaFoto.role === 'user' && falaDaFoto.content[0].type === 'text' && falaDaFoto.content[0].text.includes('olha o print do meu pedido'), 'imagem no ticket: o texto do cliente junto da imagem');
	ok(pFoto.corpo.messages[0].role === 'system' && sistemaDo(pFoto).includes('# Quando chamar a equipe') && sistemaDo(pFoto).includes('Garantia de 7 dias.'), 'imagem no ticket: as mesmas regras');
	igual([pFoto.corpo.response_format?.type, pFoto.corpo.response_format?.json_schema?.strict, pFoto.corpo.response_format?.json_schema?.schema?.required], ['json_schema', true, ['acao', 'mensagem', 'motivo']], 'imagem no ticket: o formato do ticket, à risca');
	igual([pFoto.corpo.reasoning_effort, 'include_reasoning' in pFoto.corpo], ['none', false], 'imagem no ticket: sem raciocínio (do jeito do Qwen)');
	ok(!temAviso(pFoto, 'você não vê imagens'), 'imagem no ticket: sem o aviso de que não vê');
	ok(ultimaNoCanal(c1).p.content.startsWith('Vi no print: o pedido #4521 está pago.'), 'imagem no ticket: a resposta do Qwen no canal');
	// Imagem e logo depois um texto (antes da resposta): a imagem é nova, vai para o Qwen
	filaGroq = [decisaoGroq('responder', 'Vi o comprovante do Pix.')];
	await escrever(c1, cliente, 'olha esse', { imagens: [{ nome: 'pix.png', url: 'https://cdn.discordapp.com/attachments/1/2/pix.png' }] });
	await escrever(c1, cliente, 'é o comprovante do pix');
	await esperarIa();
	const pImagemETexto = ultimoGroq();
	ok(pImagemETexto.corpo.model === 'qwen/qwen3.8-27b' && linksDe(pImagemETexto.corpo.messages).includes('https://cdn.discordapp.com/attachments/1/2/pix.png'), 'imagem e depois um texto: vai para o Qwen');
	ok(textoDaMensagem(pImagemETexto.corpo.messages.at(-1)).includes('olha esse\né o comprovante do pix'), 'imagem e depois um texto: as duas mensagens juntas');
	// Sem imagem nova: a conversa segue no modelo escolhido, com o aviso no lugar das imagens
	filaGroq = [decisaoGroq('responder', 'Já confiro aqui.')];
	await escrever(c1, cliente, 'obrigado! e agora?');
	await esperarIa();
	const pDepois = ultimoGroq();
	ok(pDepois.corpo.model === 'openai/gpt-oss-120b' && linksDe(pDepois.corpo.messages).length === 0 && temAviso(pDepois, 'você não vê imagens neste pedido. Use o que a conversa já diz'), 'sem imagem nova: o modelo escolhido, com o aviso');
	// O Qwen chegou no limite do dia: o modelo escolhido responde, sem as imagens
	antes = conversasGroq().length;
	const avisosAntes = avisosNoConsole.length;
	filaGroq = [
		erroGroq(429, 'Rate limit reached for model `qwen/qwen3.8-27b` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 7m12s.', 'rate_limit_exceeded', { 'retry-after': '432' }),
		decisaoGroq('responder', 'Não consigo abrir a imagem agora: me diz o número do pedido?'),
	];
	await escrever(c1, cliente, 'e esse outro print?', { imagens: [{ nome: 'outro.png', url: 'https://cdn.discordapp.com/attachments/1/2/outro.png' }] });
	await esperarIa(600);
	igual(conversasGroq().length, antes + 2, 'Qwen no limite do dia: mais um pedido, sem esperar');
	const [pQwenDia, pReserva] = conversasGroq().slice(-2);
	igual([pQwenDia.corpo.model, pReserva.corpo.model], ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b'], 'Qwen no limite do dia: depois do Qwen, o escolhido');
	ok(linksDe(pReserva.corpo.messages).length === 0 && temAviso(pReserva, 'Uma imagem anexada: você não vê imagens neste pedido'), 'Qwen no limite do dia: o escolhido recebe o aviso no lugar da imagem');
	ok(ultimaNoCanal(c1).p.content.startsWith('Não consigo abrir a imagem agora') && d().abertos[c1.id].ia.ligada, 'Qwen no limite do dia: o cliente tem resposta e a IA continua');
	ok(avisosNoConsole.slice(avisosAntes).some((x) => x.includes('O Qwen 3.8 27B (o modelo do Groq que vê imagens) chegou no limite de pedidos de hoje: a IA responde sem ver as imagens.')), 'Qwen no limite do dia: o motivo no console');
	// O Qwen fora do ar (500): também vai sem as imagens
	antes = conversasGroq().length;
	filaGroq = [erroGroq(500, 'Internal Server Error', 'internal_server_error'), decisaoGroq('responder', 'Respondi sem ver.')];
	await escrever(c1, cliente, 'conseguiu ver?', { imagens: [{ nome: 'de-novo.png', url: 'https://cdn.discordapp.com/attachments/1/2/de-novo.png' }] });
	await esperarIa(600);
	ok(conversasGroq().length === antes + 2 && ultimoGroq().corpo.model === 'openai/gpt-oss-120b' && ultimaNoCanal(c1).p.content.startsWith('Respondi sem ver.'), 'Qwen fora do ar: o escolhido responde');
	ok(avisosNoConsole.some((x) => x.includes('não respondeu (o Groq está fora do ar ou sem capacidade agora): a IA responde sem ver as imagens.')), 'Qwen fora do ar: o motivo no console');
	// Chave recusada: não adianta outro modelo (a chave é a mesma)
	antes = conversasGroq().length;
	filaGroq = [erroGroq(401, 'Invalid API Key', 'invalid_api_key'), decisaoGroq('responder', 'Não devia sair.')];
	await escrever(c1, cliente, 'mais um', { imagens: [{ nome: 'mais.png', url: 'https://cdn.discordapp.com/attachments/1/2/mais.png' }] });
	await esperarIa(600);
	ok(conversasGroq().length === antes + 1 && !d().abertos[c1.id].ia.ligada && !textos(ultimaNoCanal(c1).p).includes('Não devia sair.'), 'imagem com a chave recusada: um pedido só, e chama a equipe');
	await clicar(g, 'botao', 'tkt:g:ia', suporte, { channelId: c1.id, efemera: true });

	// Canal de dúvidas: três imagens no plano grátis, vão as 2 mais recentes
	const tres = (pasta: string) => [1, 2, 3].map((k) => ({ nome: `p${k}.png`, url: `https://cdn.discordapp.com/attachments/1/${pasta}/p${k}.png` }));
	filaGroq = [decisaoGroq('responder', 'Vi os prints.')];
	await escrever(canalDuvidas, curioso, 'olha esses prints', { imagens: tres('4') });
	await esperar(300);
	const pTres = ultimoGroq();
	igual([pTres.corpo.model, linksDe(pTres.corpo.messages)], ['qwen/qwen3.8-27b', ['https://cdn.discordapp.com/attachments/1/4/p2.png', 'https://cdn.discordapp.com/attachments/1/4/p3.png']], 'dúvida com 3 imagens: vão as 2 mais recentes (plano grátis)');
	ok(temAviso(pTres, 'Uma imagem anexada que não vai neste pedido') && temAviso(pTres, 'canal de dúvidas'), 'dúvida com 3 imagens: a outra vira um aviso');
	igual(pTres.corpo.response_format?.json_schema?.schema?.properties?.acao?.enum, ['responder', 'nao_sei'], 'dúvida com imagem: o formato do canal de dúvidas');
	// As 2 imagens contam 4096 tokens: o texto e a resposta ficam com o resto (95% de 8000)
	const restoDasImagens = Math.floor(8000 * 0.95) - 2 * 2048;
	igual(pTres.corpo.max_completion_tokens, Math.floor(restoDasImagens * 0.35), 'dúvida com 3 imagens: a resposta cabe no que sobra das imagens');
	const textoComImagens = tamanhoDoPedido(pTres);
	ok(textoComImagens <= (restoDasImagens - pTres.corpo.max_completion_tokens) * 3 + 400 && textoComImagens > 4000, `dúvida com 3 imagens: o texto cabe no que sobra (${textoComImagens} caracteres)`);
	ok(ultimaNoCanal(canalDuvidas).p.content.startsWith('Vi os prints.'), 'dúvida com imagem: responde pelo Qwen');
	// O Groq não conseguiu abrir as imagens pelo link: o bot baixa e manda em base64 (a que não baixar fica de fora)
	baixadasDoDiscord.length = 0;
	antes = conversasGroq().length;
	filaGroq = [erroGroq(400, 'Failed to retrieve media from url', 'invalid_request_error'), decisaoGroq('responder', 'Li o comprovante.')];
	await escrever(canalDuvidas, curioso, 'meu comprovante', {
		imagens: [
			{ nome: 'velha.png', url: 'https://cdn.discordapp.com/attachments/1/5/velha.png' },
			{ nome: 'comprovante.png', url: 'https://cdn.discordapp.com/attachments/1/5/comprovante.png' },
			{ nome: 'sumiu.png', url: 'https://cdn.discordapp.com/attachments/1/5/sumiu.png' },
		],
	});
	await esperar(300);
	igual(conversasGroq().length, antes + 2, 'imagem que o Groq não abre: tenta de novo uma vez');
	const pBaixada = ultimoGroq();
	igual([pBaixada.corpo.model, linksDe(pBaixada.corpo.messages)], ['qwen/qwen3.8-27b', [`data:image/png;base64,${PNG_PEQUENO.toString('base64')}`]], 'imagem que o Groq não abre: o bot baixa e manda em base64');
	ok(temAviso(pBaixada, '2 imagens anexadas que não vão neste pedido'), 'imagem que o Groq não abre: a que não baixou e a que não cabe viram um aviso');
	igual(baixadasDoDiscord, ['https://cdn.discordapp.com/attachments/1/5/sumiu.png', 'https://cdn.discordapp.com/attachments/1/5/comprovante.png'], 'imagem que o Groq não abre: baixa só as 2 que cabem no pedido (as mais recentes)');
	ok(ultimaNoCanal(canalDuvidas).p.content.startsWith('Li o comprovante.'), 'imagem que o Groq não abre: responde');
	// Nenhuma baixou (grande demais, ou não é imagem): o modelo escolhido responde
	baixadasDoDiscord.length = 0;
	antes = conversasGroq().length;
	filaGroq = [erroGroq(400, 'Failed to retrieve media from url', 'invalid_request_error'), decisaoGroq('responder', 'Não consegui abrir: pode descrever?')];
	await escrever(canalDuvidas, curioso, 'e esses?', {
		imagens: [
			{ nome: 'grande.png', url: 'https://cdn.discordapp.com/attachments/1/6/grande.png' },
			{ nome: 'texto.png', url: 'https://cdn.discordapp.com/attachments/1/6/texto.png' },
		],
	});
	await esperar(400);
	const [pNaoBaixou, pSemVer] = conversasGroq().slice(-2);
	igual([conversasGroq().length - antes, pNaoBaixou.corpo.model, pSemVer.corpo.model, baixadasDoDiscord.length], [2, 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 2], 'nenhuma baixou: o escolhido responde');
	ok(linksDe(pSemVer.corpo.messages).length === 0 && temAviso(pSemVer, '2 imagens anexadas: você não vê imagens neste pedido') && ultimaNoCanal(canalDuvidas).p.content.startsWith('Não consegui abrir'), 'nenhuma baixou: com o aviso das imagens');
	// O Discord diz que a imagem é enorme: o bot nem baixa
	antes = conversasGroq().length;
	filaGroq = [erroGroq(400, 'Failed to retrieve media from url', 'invalid_request_error'), decisaoGroq('responder', 'Grande demais.')];
	await escrever(canalDuvidas, curioso, 'essa é grande', { imagens: [{ nome: 'enorme.png', url: 'https://cdn.discordapp.com/attachments/1/11/enorme.png' }] });
	await esperar(400);
	ok(conversasGroq().length === antes + 2 && ultimoGroq().corpo.model === 'openai/gpt-oss-120b' && ultimaNoCanal(canalDuvidas).p.content.startsWith('Grande demais.'), 'imagem enorme (pelo tamanho que o Discord diz): não vai');
	// Duas médias (1,5 MB cada) passam do que vai num pedido (2,5 MB): vai a mais recente
	filaGroq = [erroGroq(400, 'Failed to retrieve media from url', 'invalid_request_error'), decisaoGroq('responder', 'Vi a mais recente.')];
	await escrever(canalDuvidas, curioso, 'duas médias', {
		imagens: [
			{ nome: 'medio1.jpg', url: 'https://cdn.discordapp.com/attachments/1/12/medio1.jpg' },
			{ nome: 'medio2.jpg', url: 'https://cdn.discordapp.com/attachments/1/12/medio2.jpg' },
		],
	});
	await esperar(600);
	const pMedias = ultimoGroq();
	const linksMedios = linksDe(pMedias.corpo.messages);
	ok(pMedias.corpo.model === 'qwen/qwen3.8-27b' && linksMedios.length === 1 && linksMedios[0].startsWith('data:image/jpeg;base64,') && temAviso(pMedias, 'Uma imagem anexada que não vai neste pedido'), `duas imagens médias: vai só uma (até 2,5 MB no pedido: ${linksMedios.length})`);
	// Um link que não é do Discord: o bot não baixa
	enderecosDeFora.length = 0;
	filaGroq = [erroGroq(400, 'Failed to retrieve media from url', 'invalid_request_error'), decisaoGroq('responder', 'Não abri.')];
	await escrever(canalDuvidas, curioso, 'e essa?', { imagens: [{ nome: 'fora.png', url: 'https://exemplo.com/fora.png' }] });
	await esperar(400);
	ok(enderecosDeFora.length === 0 && ultimoGroq().corpo.model === 'openai/gpt-oss-120b', 'link de fora do Discord: o bot não baixa');
	// O modelo não aceita instruções de sistema junto com imagens: elas vão no começo da primeira fala
	baixadasDoDiscord.length = 0;
	antes = conversasGroq().length;
	filaGroq = [erroGroq(400, "messages[0]: the role 'system' is not supported together with image inputs on this model", 'invalid_request_error'), decisaoGroq('responder', 'É o Gift Card Steam.')];
	await escrever(canalDuvidas, curioso, 'que produto é esse?', { imagens: [{ nome: 'produto.png', url: 'https://cdn.discordapp.com/attachments/1/7/produto.png' }] });
	await esperar(300);
	igual(conversasGroq().length, antes + 2, 'sem sistema com imagem: tenta de novo uma vez');
	const [pComSistema, pSemSistema] = conversasGroq().slice(-2);
	const regrasDaDuvida = String(pComSistema.corpo.messages[0].content);
	ok(pComSistema.corpo.messages[0].role === 'system' && pSemSistema.corpo.messages.every((m: any) => m.role !== 'system'), 'sem sistema com imagem: sem a mensagem de sistema');
	const falaSemSistema = pSemSistema.corpo.messages[0];
	ok(
		falaSemSistema.role === 'user' && textoDaMensagem(falaSemSistema).startsWith(regrasDaDuvida) && textoDaMensagem(pSemSistema.corpo.messages.at(-1)).includes('que produto é esse?') && linksDe([pSemSistema.corpo.messages.at(-1)])[0] === 'https://cdn.discordapp.com/attachments/1/7/produto.png',
		'sem sistema com imagem: as regras no começo da fala, com a imagem',
	);
	ok(baixadasDoDiscord.length === 0 && ultimaNoCanal(canalDuvidas).p.content.startsWith('É o Gift Card Steam.'), 'sem sistema com imagem: responde (sem baixar nada)');
	// Um plano maior (o Groq diz o limite nas respostas): vão as 3
	cabecalhosGroq = { ...cabecalhosGroq, 'x-ratelimit-limit-tokens': '250000' };
	filaGroq = [decisaoGroq('responder', 'Vi.'), decisaoGroq('responder', 'Vi as três.')];
	await escrever(canalDuvidas, curioso, 'e esse aqui?', { imagens: [{ nome: 'um.png', url: 'https://cdn.discordapp.com/attachments/1/8/um.png' }] });
	await esperar(300);
	await escrever(canalDuvidas, curioso, 'de novo os três', { imagens: tres('9') });
	await esperar(300);
	const pGrande = ultimoGroq();
	igual(linksDe(pGrande.corpo.messages), ['https://cdn.discordapp.com/attachments/1/9/p1.png', 'https://cdn.discordapp.com/attachments/1/9/p2.png', 'https://cdn.discordapp.com/attachments/1/9/p3.png'], 'plano maior: vão as 3 imagens');
	ok(!temAviso(pGrande, 'não vai neste pedido') && ultimaNoCanal(canalDuvidas).p.content.startsWith('Vi as três.'), 'plano maior: sem aviso, e responde');
	// Um limite por minuto pequeno demais para uma imagem: vai para o escolhido, com o aviso
	cabecalhosGroq = { ...cabecalhosGroq, 'x-ratelimit-limit-tokens': '4000' };
	filaGroq = [decisaoGroq('responder', 'Vi.'), decisaoGroq('responder', 'Sem espaço para a imagem.')];
	await escrever(canalDuvidas, curioso, 'olha essa', { imagens: [{ nome: 'pequena.png', url: 'https://cdn.discordapp.com/attachments/1/13/pequena.png' }] });
	await esperar(300);
	await escrever(canalDuvidas, curioso, 'e mais essa', { imagens: [{ nome: 'pequena2.png', url: 'https://cdn.discordapp.com/attachments/1/13/pequena2.png' }] });
	await esperar(300);
	ok(ultimoGroq().corpo.model === 'openai/gpt-oss-120b' && linksDe(ultimoGroq().corpo.messages).length === 0 && ultimaNoCanal(canalDuvidas).p.content.startsWith('Sem espaço para a imagem.'), 'limite por minuto pequeno: a imagem não cabe, vai para o escolhido');
	cabecalhosGroq = { ...cabecalhosGroq, 'x-ratelimit-limit-tokens': '8000' };
	groq._reiniciarGroq(fetchGroq);

	// O Qwen foi aposentado: o bot confere os modelos de novo, e a resposta vem sem as imagens
	modelosGroq = modelosGroq.filter((m) => m.id !== 'qwen/qwen3.8-27b');
	antes = conversasGroq().length;
	filaGroq = [erroGroq(404, 'The model `qwen/qwen3.8-27b` does not exist or you do not have access to it.', 'model_not_found'), decisaoGroq('responder', 'Respondi sem a imagem.')];
	await escrever(c1, cliente, 'mais um print', { imagens: [{ nome: 'ultimo.png', url: 'https://cdn.discordapp.com/attachments/1/2/ultimo.png' }] });
	await esperarIa(600);
	const [pAposentado, pDoEscolhido] = conversasGroq().slice(-2);
	igual([conversasGroq().length - antes, pAposentado.corpo.model, pDoEscolhido.corpo.model], [2, 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'], 'Qwen aposentado: o escolhido responde');
	ok(linksDe(pDoEscolhido.corpo.messages).length === 0 && temAviso(pDoEscolhido, 'você não vê imagens neste pedido'), 'Qwen aposentado: o escolhido recebe o aviso no lugar da imagem');
	ok(ultimaNoCanal(c1).p.content.startsWith('Respondi sem a imagem.') && groq.modeloQueVeImagens() === null && groq.modeloDoGroq() === 'openai/gpt-oss-120b', 'Qwen aposentado: sai da lista, e o escolhido continua');
	antes = conversasGroq().length;
	filaGroq = [decisaoGroq('responder', 'Sem o Qwen, um pedido só.')];
	await escrever(c1, cliente, 'outro print', { imagens: [{ nome: 'outro2.png', url: 'https://cdn.discordapp.com/attachments/1/2/outro2.png' }] });
	await esperarIa();
	ok(conversasGroq().length === antes + 1 && ultimoGroq().corpo.model === 'openai/gpt-oss-120b' && temAviso(ultimoGroq(), 'você não vê imagens neste pedido'), 'sem o Qwen: a imagem vira um aviso, num pedido só');
	r = ver(await clicar(g, 'botao', 'iac:inicio', gerente));
	ok(/Nenhum modelo da chave do Groq vê imagens/.test(textos(r.ultimo)), 'tela da IA: sem o Qwen, avisa que nenhum modelo vê imagens');

	// ---------- Trocar de IA ----------
	console.log('Trocar de IA');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: CHAVE_FALSA, provedor: ['groq'] } }));
	ok(provedor.provedorDaIa() === 'claude' && claude.iaConfigurada() && /IA conectada \(Claude Opus 5\.5\)/.test(textos(r.ultimo)), 'trocar: a chave do Claude passa a valer (pela cara dela)');
	ok(/outra IA \(Groq\) também tem chave/.test(textos(r.ultimo)), 'trocar: avisa que o Groq também tem chave');
	if (!d().abertos[c2.id].ia.ligada) await clicar(g, 'botao', 'tkt:g:ia', suporte, { channelId: c2.id, efemera: true });
	fila = [decisao('responder', 'Agora respondo pelo Claude.')];
	antes = conversasGroq().length;
	await escrever(c2, cliente2, 'oi de novo');
	await esperarIa();
	ok(pedidosDeMensagem().length === 1 && conversasGroq().length === antes && ultimaNoCanal(c2).p.content.startsWith('Agora respondo pelo Claude.'), 'trocar: o ticket passa a usar o Claude');
	ok(JSON.stringify(ultimoPedido().corpo.messages).includes('"type":"image"') === false, 'trocar: o Claude recebe o pedido normal');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '', provedor: ['groq'] } }));
	ok(provedor.provedorDaIa() === 'groq' && /agora quem atende é o Groq \(Groq · GPT-OSS 120B\)/.test(textos(r.ultimo)), 'trocar: chave vazia com o Groq escolhido troca para ele');
	// Colar a chave da outra IA passa para ela, mesmo com a de agora tendo chave
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: CHAVE_FALSA, provedor: ['groq'] } }));
	ok(provedor.provedorDaIa() === 'claude' && /IA conectada \(Claude Opus 5\.5\)/.test(textos(r.ultimo)), 'trocar: colar a chave do Claude com o Groq atendendo passa para o Claude');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '', provedor: ['groq'] } }));
	ok(provedor.provedorDaIa() === 'groq', 'trocar: e volta para o Groq pela chave vazia');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '', provedor: ['groq'] } }));
	ok(groq.groqConfigurado() && provedor.provedorDaIa() === 'groq' && idsDe(r.ultimo).includes('iac:chavetirar:groq'), 'trocar: vazia com a IA de agora primeiro pergunta');
	r = ver(await clicar(g, 'botao', 'iac:chavetirar:groq', dono));
	ok(!groq.groqConfigurado() && provedor.provedorDaIa() === 'claude' && /Chave do Groq apagada: agora quem atende é o Claude/.test(textos(r.ultimo)), 'trocar: vazia com a IA de agora desconecta e volta para a outra');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '', provedor: ['groq'] } }));
	ok(/cole a chave do Groq/i.test(textos(r.ultimo)) && provedor.provedorDaIa() === 'claude', 'trocar: o Groq sem chave não troca');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: 'gsk' + ' com espaço' } }));
	ok(/não tem espaços/i.test(textos(r.ultimo)), 'chave: com espaço avisa');
	// Uma chave sem cara conhecida vale para a IA escolhida
	const antesDosModelos = pedidosGroq.length;
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: CHAVE_GROQ.replace('gsk_', 'xyz_'), provedor: ['groq'] } }));
	ok(pedidosGroq.length === antesDosModelos + 1 && provedor.provedorDaIa() === 'groq', 'chave sem cara conhecida: vale a IA escolhida');
	await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: CHAVE_GROQ } });
	// O .env vale mais
	process.env.GROQ_API_KEY = CHAVE_GROQ_ENV;
	igual(groq.origemDaChaveDoGroq(), 'env', '.env: vale mais que o painel');
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: '', provedor: ['groq'] } }));
	ok(/\.env \(GROQ_API_KEY\)/.test(textos(r.ultimo)) && groq.groqConfigurado(), '.env: vazia não desconecta');
	const antesEnv = pedidosGroq.length;
	r = ver(await clicar(g, 'modal', 'iac:m:chave', dono, { campos: { chave: 'gsk_outra_chave_de_teste' } }));
	ok(/\.env \(GROQ_API_KEY\)/.test(textos(r.ultimo)) && pedidosGroq.length === antesEnv, '.env: não troca pelo painel');
	filaGroq = [decisaoGroq('responder', 'Pela chave do .env.')];
	if (!d().abertos[c2.id].ia.ligada) await clicar(g, 'botao', 'tkt:g:ia', suporte, { channelId: c2.id, efemera: true });
	await escrever(c2, cliente2, 'e agora?');
	await esperarIa();
	ok(chaveDo(ultimoGroq().headers) === CHAVE_GROQ_ENV && ultimaNoCanal(c2).p.content.startsWith('Pela chave do .env.'), '.env: os pedidos usam a chave do .env');
	r = ver(await clicar(g, 'botao', 'iac:inicio', gerente));
	ok(/Chave:\*\* conectada \(no \.env\)/.test(textos(r.ultimo)), '.env: o painel mostra');
	delete process.env.GROQ_API_KEY;
	// Ao ligar: confere os modelos; o escolhido sumiu → o melhor que tiver
	modelosGroq = [{ id: 'openai/gpt-oss-20b', active: true }];
	groq.iniciarGroq();
	await esperar(80);
	groq.pararGroq();
	igual([groq.modelosDoGroq(), groq.modeloDoGroq()], [['openai/gpt-oss-20b'], 'openai/gpt-oss-20b'], 'ao ligar: confere os modelos e troca o que sumiu');

	// ---------- Segurança ----------
	console.log('Segurança');
	const todasAsMensagens = JSON.stringify([...g.channels.cache.values()].flatMap((c: any) => c.mensagens ?? []).map((m: any) => m.p ?? m.content)) + JSON.stringify(dms.map((x) => x.p));
	for (const chave of [CHAVE_GROQ, CHAVE_GROQ_ENV, CHAVE_FALSA]) {
		const nome = chave.slice(0, 12);
		ok(!todasAsMensagens.includes(chave), `a chave ${nome}… não aparece em nenhuma mensagem`);
		ok(!paineisVistos.some((t) => t.includes(chave)), `a chave ${nome}… não aparece nos painéis`);
		ok(![...avisosNoConsole, ...errosNoConsole, ...logsNoConsole].some((x) => x.includes(chave)), `a chave ${nome}… não aparece no console`);
		ok(conversasGroq().every((q) => !JSON.stringify(q.corpo).includes(chave)), `a chave ${nome}… nunca vai no corpo dos pedidos`);
	}
	ok(![...avisosNoConsole, ...errosNoConsole].some((x) => /org_teste|Invalid API Key|decommissioned/.test(x)), 'console: sem o texto dos erros do Groq');
	const copia = JSON.stringify(banco.dadosDoServidor(g.id));
	ok(copia.length > 50, 'backup: os dados do servidor existem');
	ok(!copia.includes(CHAVE_GROQ) && !copia.includes('ia-groq'), 'backup: a chave do Groq não vai no backup do servidor');
	ok(pedidosDeFora.every((u) => /^https:\/\/cdn\.discordapp\.com\//.test(u)), `internet: nada além das IAs de mentira (${pedidosDeFora.join(' ')})`);
	ok(pedidosGroq.every((q) => q.url.startsWith('https://api.groq.com/openai/v1/')), 'Groq: só a API do Groq');
	atendimento.pararRelogioDosTickets();
	eventos._esquecerEventos();

	console.log(falhas ? `\n${falhas} falha(s) ❌` : `\n${checagens} conferências certas ✅`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('ERRO', e);
	process.exit(1);
});
