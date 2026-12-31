/* E-mails e códigos: cofre, leitor, Gmail e Outlook de mentira, monitor, entrega no ticket e painel. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { BOT_ID, DONO, OUTRO, SRC, banco, botaoDe, botoesDe, campoDoModal, campos, canal, cargo, checagens, checarModal, checarPainel, clicar, client, comoJson, conferir, criarServidor, efemera, errosNoConsole, escrever, esperar, falhas, igual, membro, mensagem, menusDe, novoId, ok, registro, textos, usuario } from './apoio/discord';

const R = SRC;
const permissoes = require(`${SRC}/permissoes`);
process.env.EREEMBY_API_KEY = 'chave-de-teste';
const cofre = require(`${SRC}/util/cofre`);
const servicos = require(`${SRC}/emails/servicos`);
const leitor = require(`${SRC}/emails/leitor`);
const dadosE = require(`${SRC}/emails/dados`);
const monitor = require(`${SRC}/emails/monitor`);
const entrega = require(`${SRC}/emails/entrega`);
const conectar = require(`${SRC}/emails/conectar`);
const { ID_EML, ID_COD } = require(`${SRC}/emails/ids`);
const dadosDosTickets = require(`${SRC}/tickets/dados`);
const registroCentral = require(`${SRC}/registro/registro`);
const S = (id: string) => servicos.SERVICOS_PRONTOS.find((s: any) => s.id === id);
const MIN = 60_000;

// ---------- Os provedores de mentira ----------
type Msg = { id: string; de: string; para: string; assunto: string; texto?: string; html?: string; em: number; auth?: string; extras?: { name: string; value: string }[] };
const caixaGmail: Msg[] = [];
const caixaOutlook: Msg[] = [];
const pedidos: Record<string, any> = {};
const est = { gmailStatus: 200, gmailCorpo: {} as any, renovar: 'ok', ms: 'pendente', loja: 200, scope: 'https://www.googleapis.com/auth/gmail.readonly', endereco: 'streaming@gmail.com', msEndereco: 'contas@outlook.com', revogados: [] as string[], acessoVale: 'a1', site: 200, siteCorpo: {} as any, siteCab: {} as any };
const caixasDoSite: Record<string, Msg[]> = {};
const chamadas: { url: string; corpo: string; metodo: string }[] = [];
const contar = (parte: string) => chamadas.filter((c) => c.url.includes(parte)).length;
const json = (corpo: any, status = 200, h: any = {}) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...h } });
const jwt = (o: any) => `x.${Buffer.from(JSON.stringify(o)).toString('base64url')}.y`;
const passouGmail = (d: string) => `mx.google.com; dkim=pass header.i=@${d} header.s=s1 header.b=abc; spf=pass (google.com: domain designates 1.2.3.4) smtp.mailfrom=x@bounce.${d}; dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=${d}`;
let n = 0;
const msg = (dominio: string, para: string, assunto: string, texto: string, op: Partial<Msg> = {}): Msg => ({ id: `m${++n}`, de: `Serviço <nao-responda@${dominio}>`, para, assunto, texto, em: Date.now(), auth: passouGmail(dominio), ...op });
globalThis.fetch = (async (u: any, init: any = {}) => {
	const url = new URL(String(u));
	const corpo = String(init.body ?? '');
	chamadas.push({ url: url.toString(), corpo, metodo: init.method ?? 'GET' });
	const q = new URLSearchParams(corpo);
	if (url.host === 'oauth2.googleapis.com') {
		if (url.pathname === '/revoke') {
			est.revogados.push(q.get('token')!);
			return json({});
		}
		if (q.get('grant_type') === 'authorization_code') return q.get('code') === 'bom' && (q.get('code_verifier') ?? '').length >= 43 ? json({ access_token: est.acessoVale, expires_in: 3599, refresh_token: 'renova-google', scope: est.scope }) : json({ error: 'invalid_grant' }, 400);
		if (est.renovar === 'grant') return json({ error: 'invalid_grant' }, 400);
		if (est.renovar === 'fora') return json({}, 503);
		return json({ access_token: est.acessoVale, expires_in: 3599 });
	}
	if (url.host === 'gmail.googleapis.com') {
		if ((init.headers?.Authorization ?? '') !== `Bearer ${est.acessoVale}`) return json({ error: { code: 401 } }, 401);
		if (est.gmailStatus !== 200) return json(est.gmailCorpo, est.gmailStatus);
		if (url.pathname.endsWith('/profile')) return json({ emailAddress: est.endereco });
		const m = /\/messages\/(.+)$/.exec(url.pathname);
		if (!m) {
			const consulta = url.searchParams.get('q')!;
			const doms = [...consulta.matchAll(/from:(\S+?)[ }]/g)].map((x) => x[1]);
			const depois = Number(/after:(\d+)/.exec(consulta)![1]) * 1000;
			return json({ messages: caixaGmail.filter((x) => x.em >= depois && doms.some((d) => x.de.includes(d))).map((x) => ({ id: x.id })) });
		}
		const x = caixaGmail.find((y) => y.id === decodeURIComponent(m[1]));
		if (!x) return json({}, 404);
		const partes = [x.texto !== undefined && { mimeType: 'text/plain', body: { data: Buffer.from(x.texto).toString('base64url') } }, x.html !== undefined && { mimeType: 'text/html', body: { data: Buffer.from(x.html).toString('base64url') } }].filter(Boolean);
		return json({ id: x.id, internalDate: String(x.em), payload: { mimeType: 'multipart/alternative', headers: [{ name: 'Delivered-To', value: est.endereco }, ...(x.auth ? [{ name: 'Authentication-Results', value: x.auth }] : []), ...(x.extras ?? []), { name: 'From', value: x.de }, { name: 'To', value: x.para }, { name: 'Subject', value: x.assunto }], parts: partes } });
	}
	if (url.host === 'login.microsoftonline.com') {
		if (url.pathname.endsWith('/devicecode')) return json({ device_code: 'disp-secreto', user_code: 'ABCD-EFGH', verification_uri: 'https://microsoft.com/devicelogin', expires_in: 900, interval: 5 });
		if (q.get('grant_type')!.includes('device_code')) {
			if (est.ms === 'pendente') return json({ error: 'authorization_pending' }, 400);
			if (est.ms === 'recusado') return json({ error: 'authorization_declined' }, 400);
			return json({ access_token: 'ms-a', refresh_token: 'renova-ms-1', expires_in: 3600, id_token: jwt({ email: est.msEndereco }) });
		}
		return json({ access_token: 'ms-a', refresh_token: 'renova-ms-2', expires_in: 3600 });
	}
	if (url.host === 'graph.microsoft.com') {
		const m = /\/messages\/([^?]+)$/.exec(url.pathname);
		const dar = (x: Msg) => ({ id: x.id, subject: x.assunto, from: { emailAddress: { address: x.de.replace(/^.*<|>$/g, '') } }, toRecipients: [{ emailAddress: { address: x.para } }], receivedDateTime: new Date(x.em).toISOString(), body: { contentType: 'text', content: x.texto }, internetMessageHeaders: [{ name: 'Authentication-Results', value: x.auth }, ...(x.extras ?? [])] });
		if (!m) return json({ value: caixaOutlook.map((x) => ({ id: x.id, from: dar(x).from, receivedDateTime: dar(x).receivedDateTime })) });
		const x = caixaOutlook.find((y) => y.id === decodeURIComponent(m[1]));
		return x ? json(dar(x)) : json({}, 404);
	}
	if (url.host === 'hdbsoftware.com.br') {
		if (est.site !== 200) return json(est.siteCorpo, est.site, est.siteCab);
		const m = /^\/api\/email\/([^/]+)\/(mensagens|leitura)$/.exec(url.pathname);
		const cx = m && caixasDoSite[m[1]];
		if (!cx) return json({ error: 'Conta não encontrada.' }, 404);
		const dar = (x: Msg) => ({ id: x.id, subject: x.assunto, fromName: 'S', fromAddress: x.de.replace(/^.*<|>$/g, ''), receivedAt: new Date(x.em).toISOString(), preview: 'p', isRead: false });
		if (m![2] === 'mensagens') {
			const pular = Number(url.searchParams.get('skip'));
			const todas = [...cx].sort((a, b) => b.em - a.em);
			return json({ mensagens: todas.slice(pular, pular + 25).map(dar), hasMore: pular + 25 < todas.length });
		}
		const x = cx.find((y) => y.id === url.searchParams.get('id'));
		if (!x) return json({ error: 'x' }, 404);
		return json({ ...dar(x), to: [{ name: x.para, address: x.para }], cc: [], bodyType: x.html ? 'html' : 'text', body: x.html ?? x.texto, attachments: [] });
	}
	if (url.host === 'api.ereemby.app') {
		if (est.loja !== 200) return json({}, est.loja);
		const m = /\/orders\/(.+)$/.exec(url.pathname);
		if (m) return pedidos[m[1]] ? json(pedidos[m[1]]) : json({}, 404);
		if (url.pathname.endsWith('/orders')) return json({ items: Object.values(pedidos).filter((p: any) => (url.searchParams.has('search') ? p.customer.email === url.searchParams.get('search') : p.payment_status === 'paid' && p.customer.discord_id === url.searchParams.get('discord_id'))) });
		return json({ items: [] });
	}
	return json({}, 404);
}) as any;
const pedido = (id: string, discordId: string | null, extra: any = {}) =>
	(pedidos[id] = { id, payment_status: 'paid', updated_at: '2026-12-20T00:00:00Z', paid_at: '2026-12-20T00:00:00Z', amount_total: 1990, currency: 'BRL', items: [{ product_id: 'p1', name: 'Disney+ 30 dias', quantity: 1, price: 1990 }], customer: { email: `${id.toLowerCase()}.pessoal@cliente.com`, discord_id: discordId, name: 'Fulano' }, ...extra });
/** Os pedidos conferidos ficam 30 s na memória: os testes não esperam. */
const zerar = () => entrega._esquecerEntregas();

// Os timers do bot não seguram o processo
setInterval(() => {}, 1000);
(async () => {
	// ---------- Cofre ----------
	console.log('Cofre');
	const arq = path.join(process.env.DATA_DIR!, 'cofre.chave');
	const c1 = cofre.cifrar('segredo-1', 'a:1');
	ok(!c1.includes('segredo') && cofre.decifrar(c1, 'a:1') === 'segredo-1', 'cifra e abre');
	ok(c1 !== cofre.cifrar('segredo-1', 'a:1'), 'nunca sai igual');
	ok(cofre.decifrar(c1, 'a:2') === null, 'não abre em outro lugar');
	ok(cofre.decifrar(`${c1.slice(0, -2)}xx`, 'a:1') === null && cofre.decifrar(null, 'a:1') === null && cofre.decifrar('v1.a.b', 'a:1') === null, 'mexido, vazio ou torto: null');
	ok((fs.statSync(arq).mode & 0o777) === 0o600 && /^[0-9a-f]{64}$/.test(fs.readFileSync(arq, 'utf8')), 'a chave sorteada só o dono do processo lê');
	cofre._esquecerCofre();
	ok(cofre.decifrar(c1, 'a:1') === 'segredo-1', 'depois de reiniciar, continua abrindo');
	process.env.COFRE_CHAVE = 'uma frase longa do dono do bot';
	ok(cofre.decifrar(c1, 'a:1') === null && cofre.decifrar(cofre.cifrar('x', 'u'), 'u') === 'x', 'com a chave do .env, o que era da outra não abre');
	delete process.env.COFRE_CHAVE;
	fs.copyFileSync(arq, `${arq}.x`);
	fs.writeFileSync(arq, 'estragado');
	cofre._esquecerCofre();
	let lancou = false;
	try {
		cofre.cifrar('x', 'u');
	} catch {
		lancou = true;
	}
	ok(lancou && fs.readFileSync(arq, 'utf8') === 'estragado', 'arquivo estragado: não é trocado em silêncio');
	fs.renameSync(`${arq}.x`, arq);
	cofre._esquecerCofre();

	// ---------- Leitor ----------
	console.log('Leitor');
	const ler = (s: string, assunto: string, corpo: string) => {
		const l = leitor.lerMensagem(S(s), assunto, corpo);
		return l.tipo === 'codigo' ? l.codigo : l.tipo;
	};
	const casos: [string, string, string, string, string][] = [
		['Disney+ em português', 'disney', 'Seu código de acesso único para o Disney+', 'É necessário verificar o endereço de e-mail associado à sua conta MyDisney com este código de acesso único, que vencerá em 15 minutos.\n\n482913\n\nSe você não solicitou, altere sua senha.\n© 2026 Disney. Todos os direitos reservados.', '482913'],
		['Netflix 4 dígitos', 'netflix', 'Netflix: seu código de acesso', 'Digite este código para entrar\n\n 7391\n\nInsira o código acima no seu aparelho para acessar a Netflix. Este código expira em 15 minutos.\nNetflix Inc., 121 Albright Way, Los Gatos, CA 95032, U.S.A.', '7391'],
		['Netflix em inglês', 'netflix', 'Your sign-in code', 'Enter this code to sign in\n4821\nThis code will expire in 15 minutes.\n© 1997-2026 Netflix, Inc.', '4821'],
		['HBO Max', 'hbomax', 'Time Sensitive: Your One-Time HBO Max Code', 'Here is your one-time code: 830221. It expires in 15 minutes.\nCall 1-855-442-6629 for help.', '830221'],
		['Prime no assunto', 'prime', '551204 é seu código da Amazon', 'Para entrar, use o código 551204. Não compartilhe este código com ninguém.', '551204'],
		['Spotify com espaço', 'spotify', 'Your Spotify login code', 'Your code is\n123 456\nIt is valid for 20 minutes.', '123456'],
		['um número por quadradinho', 'disney', 'Código', 'Seu código:\n9 1 8 2 7 3\nvence em 10 minutos', '918273'],
		['no meio da frase', 'crunchyroll', 'Verify your login', 'Use verification code 77213 to finish signing in.', '77213'],
		['ano não é código', 'netflix', 'Novidades', 'Os melhores filmes de 2026 chegaram. Código promocional não disponível.', 'sem_codigo'],
		['número de pedido', 'prime', 'Seu pedido', 'Pedido nº 123456 enviado. CEP 012345.', 'sem_codigo'],
		['preço', 'spotify', 'Recibo', 'Total: R$ 123456', 'sem_codigo'],
		['link com número', 'netflix', 'Atualize a residência', 'Toque no link para receber o código: https://www.netflix.com/account/travel/verify?nftoken=123456', 'sem_codigo'],
		['dois códigos', 'disney', 'Códigos', 'Seu código é 111222. Seu código é 333444.', 'duvida'],
		['troca de senha', 'disney', 'Redefinir sua senha', 'Use o código 482913 para redefinir a sua senha.', 'bloqueada'],
		['troca de senha em inglês', 'spotify', 'Reset your password', 'Your code: 482913', 'bloqueada'],
		['troca de e-mail', 'netflix', 'Confirme', 'Você pediu para alterar o e-mail da conta. Código: 4821', 'bloqueada'],
		['compra', 'prime', 'Código', 'Confirme a sua compra com o código 551204', 'bloqueada'],
		['sem nada', 'disney', 'Bem-vindo', 'Aproveite o Disney+', 'sem_codigo'],
		['tamanho errado', 'disney', 'Código', 'Seu código é 1234', 'sem_codigo'],
		['telefone', 'hbomax', 'Ajuda', 'Seu código chegou? Ligue 0800 123456', 'sem_codigo'],
	];
	for (const [nome, s, a, c, certo] of casos) igual(ler(s, a, c), certo, `leitor: ${nome}`);
	igual(leitor.lerMensagem(S('spotify'), 'code', 'Your code is\n123 456\nIt is valid for 20 minutes.').minutos, 20, 'validade da mensagem');
	igual(leitor.lerMensagem(S('spotify'), 'code', 'Your code is\n123456\nIt is valid for 3 hours.').minutos, 30, 'validade no máximo 30');
	igual(leitor.lerMensagem(S('spotify'), 'code', 'Your code is\n123456').minutos, 15, 'sem dizer: 15 minutos');
	igual(leitor.lerMensagem({ ...S('disney'), letras: true }, 'Seu código', 'Seu código:\nA7K2P9').codigo, 'A7K2P9', 'código com letras, quando o serviço usa');
	igual(leitor.lerMensagem({ ...S('disney'), palavras: ['chave mágica'] }, 'Oi', 'A chave mágica é 482913').codigo, '482913', 'palavra a mais do serviço');
	igual(leitor.lerMensagem({ ...S('disney'), bloqueios: ['controle dos pais'] }, 'Seu código', 'Código do controle dos pais: 482913').tipo, 'bloqueada', 'bloqueio a mais do serviço');
	const html = '<html><head><title>999888</title><style>.a{width:123456px}</style></head><body><p>Seu c&oacute;digo de acesso &eacute;:</p><table><tr><td>4</td><td>8</td><td>2</td><td>9</td><td>1</td><td>3</td></tr></table><p>Vence em 10&nbsp;minutos</p></body></html>';
	const lh = leitor.lerVersoes(S('disney'), 'Disney+', [leitor.htmlParaTexto(html)]);
	ok(lh.codigo === '482913' && lh.minutos === 10, 'HTML com um número em cada célula', lh);
	igual(leitor.lerVersoes(S('disney'), 'x', ['Seu código é 111222', 'Seu código é 333444']).tipo, 'duvida', 'texto e HTML com códigos diferentes: não envia');
	igual(leitor.lerVersoes(S('disney'), 'x', ['Veja no navegador', 'Seu código é 333444']).codigo, '333444', 'só o HTML traz o código');
	const t0 = Date.now();
	leitor.lerMensagem(S('disney'), 'a'.repeat(5000), `${'codigo 1 2 3 '.repeat(20000)}${'<'.repeat(50000)}`);
	leitor.htmlParaTexto('<!--'.repeat(20000) + '<style '.repeat(20000));
	ok(Date.now() - t0 < 3000, `mensagem enorme não trava (${Date.now() - t0} ms)`);

	console.log('Autenticidade');
	const aut = leitor.mensagemAutentica;
	ok(aut(passouGmail('netflix.com'), S('netflix')) && aut(passouGmail('account.netflix.com'), S('netflix')), 'DMARC do domínio e do subdomínio');
	ok(!aut(passouGmail('netflix.com.br.ru'), S('netflix')) && !aut(passouGmail('meunetflix.com'), S('netflix')), 'domínio parecido não vale');
	ok(!aut('mx.google.com; spf=pass smtp.mailfrom=netflix.com; dkim=fail header.d=netflix.com; dmarc=fail header.from=netflix.com', S('netflix')), 'DMARC que falhou não vale');
	ok(!aut('mx.google.com; dkim=pass header.d=golpe.com (header.from=netflix.com); dmarc=none', S('netflix')), 'comentário não engana');
	ok(!aut('mx.google.com; spf=pass smtp.mailfrom="x;dmarc=pass header.from=netflix.com;y"@golpe.com; dkim=pass header.d=golpe.com', S('netflix')), 'texto entre aspas não engana');
	ok(!aut('mx.google.com; spf=pass smtp.mailfrom="x\\";dmarc=pass header.from=netflix.com;\\"y"@golpe.com', S('netflix')), 'nem com aspas escapadas');
	ok(!aut('mx.google.com; dkim=pass header.d=netflix.com; dmarc=fail header.from=netflix.com', S('netflix')), 'DMARC que falhou vence o resto');
	ok(!aut('mx.google.com; spf=pass smtp.mailfrom="x;dmarc=pass header.from=netflix.com', S('netflix')), 'aspas sem fechar: não vale');
	ok(!aut(null, S('netflix')), 'sem conferência não vale');
	ok(aut('spf=pass (sender IP is 1.1.1.1) smtp.mailfrom=mail.netflix.com; dkim=pass (signature was verified) header.d=netflix.com;dmarc=pass action=none header.from=netflix.com;compauth=pass reason=100', S('netflix')), 'formato do Outlook');

	console.log('Serviços');
	ok('erro' in servicos.lerDominios('gmail.com') && 'erro' in servicos.lerDominios('') && 'erro' in servicos.lerDominios('com') && 'erro' in servicos.lerDominios('a b!'), 'domínios que não valem');
	igual(servicos.lerDominios('no-reply@Paramountplus.com, https://www.viacom.com/x').dominios, ['paramountplus.com', 'viacom.com'], 'domínios limpos');
	igual(servicos.lerTamanhos('4 a 8').tamanhos, [4, 5, 6, 7, 8], 'faixa');
	igual(servicos.lerTamanhos('6 letras e números'), { tamanhos: [6], letras: true }, 'com letras');
	ok(servicos.lerTamanhos('2') === null && servicos.lerTamanhos('abc') === null && servicos.lerTamanhos('4 a 99999999') === null, 'tamanhos fora');
	ok(servicos.servicoDoRemetente(servicos.SERVICOS_PRONTOS, 'Netflix <info@account.netflix.com>')?.id === 'netflix' && !servicos.servicoDoRemetente(servicos.SERVICOS_PRONTOS, '"x@netflix.com" <a@golpe.com>'), 'remetente de verdade, não o nome');

	// ---------- Servidor ----------
	const G = '700000000000000100';
	const g = criarServidor(G, 'Rei dos Testes', DONO);
	const dono = g.members.cache.get(DONO);
	const emojis = require(`${SRC}/emojis`);
	const remotos: any[] = [];
	let idEmoji = 880000000000000000n;
	await emojis.sincronizarIcones({ get: async () => ({ items: remotos.map((e) => ({ ...e })) }), post: async (_r: string, { body }: any) => (remotos.push({ id: String(idEmoji++), name: body.name, animated: false }), remotos.at(-1)), delete: async () => {} }, BOT_ID);
	emojis.marcarTemaEscolhido();
	const [A, B, X, E] = ['710000000000000001', '710000000000000002', '710000000000000003', '710000000000000004'];
	for (const [id, nome] of [[A, 'Ana'], [B, 'Beto'], [X, 'Xavier'], [E, 'Equipe']]) usuario(id, nome);
	const ana = membro(g, A, []);
	const beto = membro(g, B, []);
	const xavier = membro(g, X, []);
	const suporte = cargo(g, novoId(), 'Suporte', 5, 0n);
	const daEquipe = membro(g, E, [suporte]);
	permissoes.salvarCargosDoTipo(G, 'suporte', [suporte.id]);
	const logs = canal(g, novoId(), 'logs', ChannelType.GuildText);
	const config = require(`${SRC}/logs/dados`);
	const abrirTicket = (quem: string, numero: number) => {
		const c = canal(g, novoId(), `ticket-${numero}`, ChannelType.GuildText);
		dadosDosTickets.mudarTickets(G, (d: any) => {
			if (!d.paineis.length) d.paineis.push(dadosDosTickets.painelPadrao('p1'));
			d.abertos[c.id] = { canalId: c.id, numero, painelId: 'p1', opcaoId: d.paineis[0].opcoes[0].id, donoId: quem, abertoEm: Date.now(), respostas: [], mensagemId: null, assumidoPor: null, adicionados: [], ia: { ligada: false, respostas: 0, parou: null }, ultimaDoCliente: 0, ultimaDaEquipe: 0, avisadoInativo: false, callId: null, chamouEm: 0, notificouEm: 0, lembrouEm: 0 };
		});
		return c;
	};
	const tAna = abrirTicket(A, 1);
	const tBeto = abrirTicket(B, 2);
	const tX = abrirTicket(X, 3);
	void config;
	const eml = async (nome: string, id: string, op: any = {}, tipo: any = 'botao', quem: any = dono) => {
		const r = await clicar(g, tipo, id, quem, op);
		if (r.modal) checarModal(nome, r.modal);
		else if (r.ultimo?.components) checarPainel(nome, r.ultimo);
		return r;
	};

	// ---------- Painel vazio e permissões ----------
	console.log('Painel');
	let r = await clicar(g, 'botao', 'painel:ir:configuracoes', dono);
	checarPainel('Configurações', r.ultimo);
	ok(botaoDe(r.ultimo, ID_EML.inicio) && /Gerenciamento de e-mails/.test(textos(r.ultimo)) && /nenhuma caixa conectada/.test(textos(r.ultimo)), 'as Configurações têm o Gerenciamento de e-mails');
	r = await eml('Início vazio', ID_EML.inicio);
	ok(/Para começar/.test(r.texto) && /nunca peço a senha/.test(r.texto), 'explica como começar');
	r = await clicar(g, 'botao', ID_EML.inicio, ana);
	ok(efemera(r.ultimo) && !/Gerenciamento/.test(textos(r.ultimo)), 'cliente não abre o painel');
	r = await clicar(g, 'botao', ID_EML.inicio, daEquipe);
	ok(!/Monitoramento/.test(textos(r.ultimo)), 'suporte sem a função liberada também não');
	r = await eml('Conectar sem app', ID_EML.conectar);
	ok(botaoDe(r.ultimo, `${ID_EML.com}:google`).disabled && /falta configurar/.test(r.texto), 'sem o aplicativo, não dá para conectar');
	r = await eml('Aplicativos', ID_EML.apps);
	const outroAdmin = membro(g, OUTRO, [cargo(g, novoId(), 'Admin', 40, PermissionFlagsBits.Administrator)]);
	r = await clicar(g, 'botao', `${ID_EML.app}:google`, outroAdmin);
	ok(!r.modal && /Só o dono do bot/.test(JSON.stringify(r.respostas)), 'aplicativo: só o dono do bot');
	r = await clicar(g, 'modal', `${ID_EML.modal}:app:google`, outroAdmin, { campos: { id: 'x.apps.googleusercontent.com', segredo: 's' } });
	ok(!dadosE.aplicativoDe('google'), 'nem mandando o formulário direto');
	r = await eml('Modal do Google', `${ID_EML.app}:google`);
	await eml('Google com ID torto', `${ID_EML.modal}:app:google`, { campos: { id: 'abc', segredo: 's' } }, 'modal');
	ok(!dadosE.aplicativoDe('google'), 'ID torto não é salvo');
	r = await eml('Google salvo', `${ID_EML.modal}:app:google`, { campos: { id: '123-abc.apps.googleusercontent.com', segredo: 'GOCSPX-supersecreto' } }, 'modal');
	ok(!r.texto.includes('supersecreto') && !r.texto.includes('123-abc') && dadosE.aplicativoDe('google').segredo === 'GOCSPX-supersecreto', 'salvo, e nada volta para a tela');
	r = await eml('Modal do Google de novo', `${ID_EML.app}:google`);
	ok(!JSON.stringify(r.modal.toJSON()).includes('123-abc'), 'o formulário não vem preenchido');
	await eml('Microsoft salvo', `${ID_EML.modal}:app:microsoft`, { campos: { id: '11111111-2222-3333-4444-555555555555' } }, 'modal');

	// ---------- Conectar o Gmail ----------
	console.log('Conectar');
	r = await eml('Modal conectar', `${ID_EML.com}:google`);
	r = await eml('Sem marcar a autorização', `${ID_EML.modal}:conectar:google:`, { campos: { nome: 'Contas 1', autorizo: false } }, 'modal');
	ok(/tem a autorização dele/.test(r.texto) && !conectar.conexaoComecada(G, DONO), 'sem a declaração, não começa');
	r = await eml('Autorizar no Google', `${ID_EML.modal}:conectar:google:`, { campos: { nome: 'Contas 1', autorizo: true } }, 'modal');
	const link = new URL(botoesDe(r.ultimo).find((b: any) => b.url).url);
	ok(link.host === 'accounts.google.com' && link.searchParams.get('scope') === 'https://www.googleapis.com/auth/gmail.readonly' && link.searchParams.get('code_challenge_method') === 'S256' && link.searchParams.get('access_type') === 'offline' && link.toString().length <= 512, 'link do Google: só leitura, PKCE', link.toString().length);
	const estado = link.searchParams.get('state')!;
	const colar = (endereco: string, quem = dono) => clicar(g, 'modal', `${ID_EML.modal}:colar`, quem, { campos: { endereco } });
	ok(/outra tentativa/.test((await colar('http://127.0.0.1:53682/?state=outro&code=bom')).texto), 'endereço de outra tentativa: recusa');
	ok(/começa com http/.test((await colar('https://golpe.com/?state=x&code=bom')).texto) && /não parece um endereço/.test((await colar('bom')).texto), 'endereço errado: explica');
	ok(/venceu/.test((await colar(`http://127.0.0.1:53682/?state=${estado}&code=bom`, outroAdmin)).texto) && !dadosE.lerEmails(G).caixas.length, 'outra pessoa não termina a conexão');
	est.scope = 'openid';
	r = await colar(`http://127.0.0.1:53682/?state=${estado}&code=bom`);
	ok(/faltou marcar a permissão/i.test(r.texto) && !dadosE.lerEmails(G).caixas.length, 'permissão desmarcada no Google: avisa');
	est.scope = 'https://www.googleapis.com/auth/gmail.readonly';
	const conectarGoogle = async (caixaId = '', quem: any = dono) => {
		const x = await clicar(g, 'modal', `${ID_EML.modal}:conectar:google:${caixaId}`, quem, { campos: { nome: 'Contas 1', autorizo: true } });
		const st = new URL(botoesDe(x.ultimo).find((b: any) => b.url).url).searchParams.get('state');
		return colar(`http://127.0.0.1:53682/?state=${st}&code=bom&scope=x`, quem);
	};
	r = await conectarGoogle();
	checarPainel('Caixa conectada', r.ultimo);
	let d = dadosE.lerEmails(G);
	const cx = d.caixas[0];
	ok(d.caixas.length === 1 && cx.endereco === 'streaming@gmail.com' && cx.conexao.estado === 'ok' && cx.autorizadaPor === DONO, 'caixa conectada', cx);
	const cru = () => fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	await esperar(30);
	ok(!cru().includes('renova-google') && !cru().includes('supersecreto') && dadosE.lerAutorizacao(cx.id) === 'renova-google', 'a autorização e a chave ficam cifradas no disco');
	ok(!JSON.stringify(banco.dadosDoServidor(G)).includes(banco.verModulo('*', 'emails_tokens')[cx.id]), 'e fora do backup do servidor');
	r = await conectarGoogle();
	ok(/já está conectada/.test(r.texto) && !est.revogados.length && dadosE.lerEmails(G).caixas.length === 1, 'a mesma caixa duas vezes: recusa, sem derrubar a que existe');
	est.endereco = 'outra@gmail.com';
	r = await conectarGoogle(cx.id);
	ok(/outra conta/.test(r.texto) && dadosE.lerEmails(G).caixas[0].endereco === 'streaming@gmail.com' && est.revogados.length === 1, 'reconectar com outra conta: recusa');
	est.endereco = 'streaming@gmail.com';

	// ---------- Contas ----------
	console.log('Contas');
	const novaConta = (servico: string, endereco: string, caixa = cx.id) => eml('Conta nova', `${ID_EML.modal}:conta:${caixa}`, { campos: { servico: [servico], endereco } }, 'modal');
	r = await eml('Modal conta', `${ID_EML.contaNova}:${cx.id}`);
	ok(/não parece certo/.test((await novaConta('disney', 'abc')).texto), 'e-mail torto');
	await novaConta('disney', 'Streaming+Disney@Gmail.com');
	ok(/já está cadastrada/.test((await novaConta('disney', 'streaming+disney@gmail.com')).texto), 'conta repetida');
	await novaConta('netflix', 'streaming@gmail.com');
	d = dadosE.lerEmails(G);
	const [disney, netflix] = d.caixas[0].contas;
	igual(disney.endereco, 'streaming+disney@gmail.com', 'endereço em minúsculas');
	r = await clicar(g, 'modal', `${ID_EML.modal}:conta:${cx.id}`, xavier, { campos: { servico: ['disney'], endereco: 'a@b.com' } });
	ok(dadosE.lerEmails(G).caixas[0].contas.length === 2, 'quem não é da equipe não cadastra conta');

	// ---------- Ligar pedidos ----------
	console.log('Pedidos');
	pedido('ord_ANA', A);
	pedido('ord_BETO', B);
	pedido('ord_SEMDISCORD', null);
	pedido('ord_REEMB', A, { payment_status: 'refunded' });
	/** O formulário só tem o cliente e o e-mail da compra. */
	const ligar = (contaId: string, quem: any, id: string) => eml('Ligar pedido', `${ID_EML.modal}:pedido:${contaId}`, { campos: { cliente: [{ id: quem.id, bot: false }], compra: `${id.toLowerCase()}.pessoal@cliente.com` } }, 'modal');
	r = await eml('Modal ligar pedido', `${ID_EML.ligarPedido}:${disney.id}`);
	igual(JSON.stringify(r.modal).match(/"custom_id":"(?!eml)[^"]+/g), ['"custom_id":"cliente', '"custom_id":"compra'], 'ligar pedido: só o cliente e o e-mail da compra');
	ok(/não achei nenhuma compra paga/i.test((await ligar(disney.id, ana, 'ord_REEMB')).texto), 'pedido reembolsado: recusa');
	r = await ligar(disney.id, ana, 'ord_NADA');
	ok(/não achei nenhuma compra paga/i.test(r.texto) && !r.texto.includes('ord_nada.pessoal'), 'e-mail sem compra: diz isso, com o e-mail escondido', r.texto);
	est.loja = 500;
	zerar();
	ok(/loja não respondeu/.test((await ligar(disney.id, ana, 'ord_ANA')).texto) && !dadosE.lerEmails(G).vinculos.length, 'loja fora do ar: não liga');
	est.loja = 200;
	await ligar(disney.id, ana, 'ord_ANA');
	igual(dadosE.lerEmails(G).vinculos.map((v: any) => [v.clienteId, v.pedidoId, v.contaId]), [[A, 'ord_ANA', disney.id]], 'pedido ligado');
	await ligar(disney.id, ana, 'ord_ANA');
	igual(dadosE.lerEmails(G).vinculos.length, 1, 'ligar de novo só renova');

	// Pelo ticket, por quem é do suporte com a função liberada
	r = await clicar(g, 'botao', 'tkt:ger', daEquipe, { channelId: tBeto.id });
	ok(botaoDe(r.ultimo, ID_EML.ticket), 'o Gerenciar do ticket tem "Conta e códigos"');
	checarPainel('Gerenciar do ticket', r.ultimo);
	r = await clicar(g, 'botao', ID_EML.ticket, daEquipe, { channelId: tBeto.id });
	ok(/permiss/i.test(r.texto) && !menusDe(r.ultimo).length, 'sem a função: sem acesso');
	permissoes.salvarCargosDaFuncao(G, 'emails', [suporte.id]);
	r = await eml('Ticket: pedidos', ID_EML.ticket, { channelId: tBeto.id }, 'botao', daEquipe);
	igual(menusDe(r.ultimo)[0]?.options.map((o: any) => o.value), ['ord_BETO'], 'só os pedidos do cliente do ticket');
	ok(!r.texto.includes('pessoal@cliente.com'), 'sem o e-mail do comprador');
	r = await eml('Ticket: contas', ID_EML.ticketPedido, { channelId: tBeto.id, values: ['ord_BETO'] }, 'lista', daEquipe);
	const menuConta = menusDe(r.ultimo)[0];
	const antesT = tBeto.mensagens.length;
	r = await eml('Ticket: ligado', menuConta.custom_id, { channelId: tBeto.id, values: [netflix.id] }, 'lista', daEquipe);
	ok(/Pedido ligado/.test(r.texto) && tBeto.mensagens.length === antesT + 1 && botaoDe(tBeto.mensagens.at(-1).p, ID_COD.pedir), 'ligou, e o cliente recebeu o botão no ticket');
	r = await eml('Ticket: os e-mails', ID_EML.ticketOutro, { channelId: tX.id }, 'botao', daEquipe);
	igual(JSON.stringify(r.modal).match(/"custom_id":"(?!eml)[^"]+/g), ['"custom_id":"compra', '"custom_id":"conta'], 'no ticket: só o e-mail da compra e o da conta');
	const pelosEmails = (compra: string, conta: string) => eml('Ticket: pelos e-mails', `${ID_EML.modal}:tkoutro`, { channelId: tX.id, campos: { compra, conta } }, 'modal', daEquipe);
	const doX = () => dadosE.lerEmails(G).vinculos.filter((v: any) => v.clienteId === X);
	ok(/não está cadastrada/.test((await pelosEmails('ord_semdiscord.pessoal@cliente.com', 'nada@gmail.com')).texto) && !doX().length, 'conta que não existe: diz o que falta');
	est.loja = 500;
	ok(/loja não respondeu/.test((await pelosEmails('ord_semdiscord.pessoal@cliente.com', disney.endereco)).texto) && !doX().length, 'loja fora do ar: não liga');
	est.loja = 200;
	const antesX = tX.mensagens.length;
	r = await pelosEmails(' Streaming+Disney@Gmail.com ', 'ORD_SEMDISCORD.pessoal@cliente.com');
	ok(/Pedido ligado/.test(r.texto) && botaoDe(tX.mensagens.at(-1).p, ID_COD.pedir) && tX.mensagens.length === antesX + 1, 'os dois e-mails bastam, até trocados, e o cliente recebe o botão', r.texto);
	igual(doX().map((v: any) => [v.pedidoId, v.contaId, v.porEmails, v.criadoPor]), [['ord_SEMDISCORD', disney.id, true, E]], 'com quem ligou registrado');
	// O mesmo e-mail em dois serviços, e a compra não diz qual: falta só escolher. A compra está noutro Discord
	pedido('ord_OUTRODC', '710000000000000099', { items: [{ product_id: 'p2', name: 'Combo', quantity: 1, price: 1990 }], line_items: [{ id: 'l1', name: 'Combo', quantity: 1, unit_amount: 1990, deliveries: [] }] });
	dadosE.mudarEmails(G, (x: any) => x.caixas[0].contas.push({ id: 'dupla', servicoId: 'disney', endereco: netflix.endereco }));
	r = await pelosEmails('ord_outrodc.pessoal@cliente.com', netflix.endereco);
	igual(menusDe(r.ultimo)[0]?.options.map((o: any) => o.value).sort(), [netflix.id, 'dupla'].sort(), 'o e-mail serve a dois serviços: só essas duas para escolher');
	r = await eml('Ticket: escolhida', menusDe(r.ultimo)[0].custom_id, { channelId: tX.id, values: [netflix.id] }, 'lista', daEquipe);
	igual(doX().map((v: any) => v.pedidoId), ['ord_SEMDISCORD', 'ord_OUTRODC'], 'a equipe liga mesmo com a compra noutro Discord');
	zerar();
	igual(await entrega.recusaDoPedido(doX()[1]), null, 'e na hora do código ela continua valendo');
	ok(await entrega.recusaDoPedido({ ...doX()[1], porEmails: undefined }), 'sem a equipe, não');
	dadosE.mudarEmails(G, (x: any) => ((x.vinculos = x.vinculos.filter((v: any) => v.pedidoId !== 'ord_OUTRODC')), (x.caixas[0].contas = x.caixas[0].contas.filter((k: any) => k.id !== 'dupla'))));
	r = await clicar(g, 'botao', ID_EML.remover.concat(`:${cx.id}`), daEquipe);
	ok(/Administrador/.test(JSON.stringify(r.respostas)), 'suporte com a função não remove caixa');
	r = await clicar(g, 'botao', `${ID_EML.removerSim}:${cx.id}`, daEquipe);
	ok(dadosE.lerEmails(G).caixas.length === 1, 'nem pulando a confirmação');
	r = await clicar(g, 'botao', 'painel:ir:configuracoes', daEquipe);
	ok(/Gerenciamento de e-mails/.test(textos(r.ultimo)) && !botaoDe(r.ultimo, 'cfg:cargos'), 'quem só tem essa função abre direto o painel dela');

	// ---------- Entrega ----------
	console.log('Entrega');
	entrega.esperaDoCodigo.max = 400;
	entrega.esperaDoCodigo.passo = 20;
	monitor.tempos.esperando = 15;
	monitor.tempos.normal = 1;
	const pedir = async (nome: string, quem: any, c: any, id: string = ID_COD.pedir, op: any = {}) => {
		const x = await clicar(g, op.values ? 'lista' : 'botao', id, quem, { channelId: c.id, ...op });
		checarPainel(nome, x.ultimo);
		return x;
	};
	const todas = (x: any) => [...x.respostas, ...x.atualizacoes, ...x.edicoes].map(textos).join('\n');
	r = await pedir('Não chegou', ana, tAna);
	ok(/ainda não chegou/.test(r.texto) && botaoDe(r.ultimo, ID_COD.equipe) && efemera(r.respostas[0]), 'nada chegou: diz isso, deixa verificar de novo e chamar a equipe');
	setTimeout(() => caixaGmail.push(msg('disneyplus.com', 'streaming+disney@gmail.com', 'Seu código de acesso único para o Disney+', 'Use este código:\n482913\nVence em 15 minutos.')), 60);
	r = await pedir('Código entregue', ana, tAna);
	ok(/482913/.test(textos(r.ultimo)) && /Estamos verificando sua solicitação/.test(todas(r)) && /Aguarde enquanto validamos o pedido/.test(todas(r)), 'o código chega durante a espera e é entregue', textos(r.ultimo));
	ok(efemera(r.respostas[0]) && !tAna.mensagens.some((m: any) => comoJson(m.p).includes('482913')), 'só a cliente vê: nada no canal');
	d = dadosE.lerEmails(G);
	igual([d.historico[0].status, d.historico[0].entrega?.clienteId, d.historico[0].entrega?.pedidoId], ['codigo', A, 'ord_ANA'], 'histórico com quem recebeu');
	await esperar(30);
	ok(!cru().includes('482913'), 'o código não está no disco');
	ok(!JSON.stringify([...monitor._codigosNaMemoria().values()]).includes('482913'), 'nem legível na memória');
	zerar();
	r = await pedir('O mesmo código', ana, tAna);
	ok(/482913/.test(textos(r.ultimo)) && /é o mesmo/.test(textos(r.ultimo)), 'pedir de novo sem outro código: mostra o mesmo, avisando');
	r = await pedir('Conta dividida', xavier, tX);
	ok(!/482913/.test(todas(r)) && /ainda não chegou/.test(r.texto), 'outro cliente da mesma conta não recebe o código da Ana');

	// Isolamento
	r = await pedir('Beto', beto, tBeto);
	ok(!/482913/.test(todas(r)), 'cliente de outra conta não vê o código');
	r = await pedir('No ticket dos outros', beto, tAna);
	ok(/Só quem abriu este ticket/.test(r.texto), 'no ticket de outra pessoa: recusa');
	r = await pedir('Equipe clicou', daEquipe, tAna);
	ok(/Só o cliente deste ticket/.test(r.texto), 'a equipe também não vê o código');
	const vAna = dadosE.lerEmails(G).vinculos.find((v: any) => v.clienteId === A).id;
	r = await pedir('Vínculo de outro', beto, tBeto, `${ID_COD.de}:${vAna}`);
	ok(/terminou/.test(r.texto), 'usar o ID do vínculo de outra pessoa não funciona');
	r = await pedir('Fora do ticket', ana, logs);
	ok(/só funciona dentro do seu ticket/.test(r.texto), 'fora do ticket');

	// Mensagens que não servem
	const tentar = async (m: Msg) => {
		zerar();
		caixaGmail.push(m);
		return pedir('Mensagem que não serve', beto, tBeto);
	};
	r = await tentar(msg('netflix.com', 'streaming@gmail.com', 'Seu código', 'Seu código é 5566', { auth: 'mx.google.com; spf=softfail; dmarc=fail header.from=netflix.com' }));
	ok(!/5566/.test(todas(r)) && dadosE.lerEmails(G).historico.some((h: any) => h.status === 'nao_autentica'), 'mensagem falsa (DMARC falhou): ignorada');
	r = await tentar(msg('netflix.com', 'streaming@gmail.com', 'Seu código', 'Seu código é 5577', { auth: undefined, extras: [{ name: 'Authentication-Results', value: 'falso.com; dmarc=pass header.from=netflix.com' }] }));
	ok(!/5577/.test(todas(r)), 'cabeçalho de conferência que não é do Gmail: ignorado');
	r = await tentar(msg('netflix.com', 'streaming+outra@gmail.com', 'Seu código', 'Seu código é 5588'));
	ok(!/5588/.test(todas(r)) && dadosE.lerEmails(G).historico.some((h: any) => h.status === 'sem_conta'), 'código de uma conta que não é a dele: não entrega');
	r = await tentar(msg('netflix.com', 'streaming@gmail.com', 'Redefinir sua senha', 'Use o código 5599'));
	ok(!/5599/.test(todas(r)) && /só a equipe pode conferir/.test(r.texto), 'troca de senha: só a equipe');
	r = await tentar(msg('netflix.com', 'undisclosed-recipients:;', 'Seu código', 'Seu código é 5510', { em: Date.now() - 2 * 60 * MIN }));
	ok(dadosE.lerEmails(G).historico.length > 0, 'mensagem sem destinatário escrito não quebra nada');
	caixaGmail.splice(0);
	dadosE.mudarEmails(G, (x: any) => (x.historico = x.historico.filter((h: any) => h.status !== 'bloqueada')));

	// O que muda no meio da espera
	zerar();
	setTimeout(() => {
		pedidos.ord_BETO.payment_status = 'refunded';
		entrega._esquecerEntregas();
		caixaGmail.push(msg('netflix.com', 'streaming@gmail.com', 'Seu código', 'Seu código é 6601'));
	}, 50);
	r = await pedir('Reembolso no meio', beto, tBeto);
	ok(!/6601/.test(todas(r)) && /não está mais como pago/.test(r.texto), 'reembolsado durante a espera: não entrega');
	pedidos.ord_BETO.payment_status = 'paid';
	zerar();
	est.loja = 500;
	r = await pedir('Loja fora', beto, tBeto);
	ok(!/6601/.test(todas(r)) && /loja não respondeu/.test(r.texto), 'loja fora do ar: não entrega');
	est.loja = 200;
	zerar();
	r = await pedir('Conta só dele: código de antes do clique', beto, tBeto);
	ok(/6601/.test(textos(r.ultimo)), 'conta de um cliente só: vale o código que chegou logo antes');
	zerar();
	setTimeout(() => clicar(g, 'botao', `${ID_EML.desligarPedido}:${dadosE.lerEmails(G).vinculos.find((v: any) => v.clienteId === B).id}:0`, dono), 30);
	setTimeout(() => caixaGmail.push(msg('netflix.com', 'streaming@gmail.com', 'Seu código', 'Seu código é 6602')), 80);
	r = await pedir('Desligado no meio', beto, tBeto);
	ok(!/6602/.test(todas(r)) && /terminou/.test(r.texto), 'pedido desligado durante a espera: não entrega');

	// Conta dividida: códigos antigos não valem; um de cada vez
	zerar();
	caixaGmail.push(msg('disneyplus.com', 'streaming+disney@gmail.com', 'Código', 'Seu código é 700001', { em: Date.now() - 3 * MIN }));
	dadosE.mudarEmails(G, (x: any) => x.vinculos.forEach((v: any) => (v.criadoEm = Date.now() - 60 * MIN)));
	r = await pedir('Dividida, código velho', xavier, tX);
	ok(!/700001/.test(todas(r)), 'conta dividida: código que chegou antes do pedido não vai para outro');
	zerar();
	setTimeout(() => caixaGmail.push(msg('disneyplus.com', 'streaming+disney@gmail.com', 'Código', 'Seu código é 700002')), 60);
	const [ra, rx] = await Promise.all([pedir('Ao mesmo tempo 1', ana, tAna), pedir('Ao mesmo tempo 2', xavier, tX)]);
	ok([ra, rx].filter((x) => /700002/.test(todas(x))).length === 1 && /Outro pedido desta conta/.test(todas(ra) + todas(rx)), 'dois ao mesmo tempo: só um recebe');
	const [r1, r2] = await Promise.all([pedir('Duas vezes 1', ana, tAna), pedir('Duas vezes 2', ana, tAna)]);
	ok(/Já estou procurando/.test(todas(r1) + todas(r2)), 'dois cliques: uma busca só');

	// Limite por hora
	zerar();
	dadosE.mudarEmails(G, (x: any) => (x.regras.porHora = 1));
	const leiturasAntes = contar('/messages');
	r = await pedir('Limite', ana, tAna);
	ok(/limite de códigos por hora/.test(r.texto) && contar('/messages') === leiturasAntes, 'limite por hora: nem consulta a caixa');
	dadosE.mudarEmails(G, (x: any) => (x.regras.porHora = 5));
	dadosE.mudarEmails(G, (x: any) => (x.vinculos.find((v: any) => v.clienteId === A).venceEm = Date.now() - 1));
	r = await pedir('Prazo vencido', ana, tAna);
	ok(/Nenhuma conta ligada/.test(r.texto) && botaoDe(r.ultimo, ID_COD.emails), 'prazo vencido: não recebe mais, e pode escrever os e-mails');
	dadosE.mudarEmails(G, (x: any) => (x.vinculos.find((v: any) => v.clienteId === A).venceEm = Date.now() + 60 * MIN));

	// Escolher entre dois pedidos
	pedido('ord_ANA2', A, { paid_at: new Date().toISOString() });
	await ligar(netflix.id, ana, 'ord_ANA2');
	r = await pedir('Escolher a conta', ana, tAna);
	igual(menusDe(r.ultimo)[0]?.options.length, 2, 'dois pedidos: pergunta qual');
	const vNet = dadosE.lerEmails(G).vinculos.find((v: any) => v.pedidoId === 'ord_ANA2').id;
	setTimeout(() => caixaGmail.push(msg('netflix.com', 'streaming@gmail.com', 'Seu código', 'Seu código é 6603')), 40);
	zerar();
	r = await pedir('Escolheu', ana, tAna, ID_COD.qual, { values: [vNet], efemera: true });
	ok(!/6602/.test(todas(r)), 'código que chegou antes da compra não é entregue');
	ok(/6603/.test(textos(r.ultimo)) && !r.respostas.length, 'escolheu a Netflix: na mesma mensagem');

	// Chamar a equipe
	const antesC = tAna.mensagens.length;
	r = await pedir('Falar com a equipe', ana, tAna, ID_COD.equipe);
	ok(tAna.mensagens.length === antesC + 1 && /código de verificação/.test(comoJson(tAna.mensagens.at(-1).p)), 'chamou a equipe no ticket');
	r = await pedir('Falar com a equipe de novo', ana, tAna, ID_COD.equipe);
	ok(tAna.mensagens.length === antesC + 1 && /já foi chamada/.test(r.texto), 'sem marcar a equipe toda hora');

	// Escrever no ticket
	dadosE.mudarEmails(G, (d: any) => { d.regras.conversa = false; });
	let qtd = tAna.mensagens.length;
	await escrever(tAna, ana, 'oi, o disney tá pedindo um código');
	ok(tAna.mensagens.length === qtd + 2 && botaoDe(tAna.mensagens.at(-1).p, ID_COD.pedir), 'escreveu pedindo o código: aparece o botão');
	await escrever(tAna, ana, 'código');
	igual(tAna.mensagens.length, qtd + 3, 'sem repetir o botão toda hora');
	for (const t of ['tem código de cupom?', 'meu gift card não resgata o código', 'bom dia']) ok(!entrega.pareceUmPedidoDeCodigo(t), `"${t}" não é pedido de código`);

	// ---------- Monitor ----------
	console.log('Monitor');
	const comeco = dadosE.lerEmails(G).historico.length;
	await monitor.rodada(client, Date.now() + MIN);
	await monitor.rodada(client, Date.now() + 2 * MIN);
	igual(dadosE.lerEmails(G).historico.length, comeco, 'a mesma mensagem nunca entra duas vezes');
	caixaGmail.push(msg('disneyplus.com', 'streaming+disney@gmail.com', 'Código', 'Seu código é 800001'), msg('lojaqualquer.com', 'streaming@gmail.com', 'Seu código', 'Seu código é 999999'));
	await monitor.rodada(client, Date.now() + 3 * MIN);
	ok(monitor.temCodigo(G, disney.id, Date.now() - MIN), 'o monitoramento sozinho acha o código');
	igual(dadosE.lerEmails(G).historico.length, comeco + 1, 'mensagem de fora dos serviços nem é lida nem registrada');
	// Reiniciar
	monitor.pararEmails();
	ok(!monitor.temCodigo(G, disney.id, 0), 'parou: nenhum código na memória');
	await monitor.rodada(client, Date.now() + 4 * MIN);
	ok(monitor.temCodigo(G, disney.id, Date.now() - MIN) && dadosE.lerEmails(G).historico.length === comeco + 1, 'depois de reiniciar: o código que ainda vale volta, sem repetir o histórico');
	const entreguesAntes = [...monitor._codigosNaMemoria().values()].filter((c: any) => c.clienteId === A).length;
	ok(entreguesAntes >= 1, 'e o que já foi entregue continua sendo só de quem recebeu');
	ok(!monitor.pegarCodigo(G, disney.id, { id: B, pedidoId: 'ord_BETO' }, Date.now() + MIN), 'sem código novo: nada');
	// Vencido
	caixaGmail.push(msg('disneyplus.com', 'streaming+disney@gmail.com', 'Código', 'Seu código é 800002. Expira em 5 minutos.', { em: Date.now() - 6 * MIN }));
	const guardadosAntes = monitor._codigosNaMemoria().size;
	await monitor.lerCaixa(G, cx.id);
	igual(monitor._codigosNaMemoria().size, guardadosAntes, 'código que já chegou vencido não entra');
	ok(![...monitor._codigosNaMemoria().values()].some((c: any) => c.recebidoEm < Date.now() - 5 * MIN && c.venceEm < Date.now()), 'código vencido nem é guardado');
	// Erros
	const situacao = () => dadosE.lerEmails(G).caixas[0].conexao;
	est.acessoVale = 'a2';
	await monitor.lerCaixa(G, cx.id);
	igual(situacao().estado, 'ok', 'acesso vencido antes da hora: renova e continua');
	est.gmailStatus = 429;
	await monitor.lerCaixa(G, cx.id);
	await monitor.lerCaixa(G, cx.id);
	igual(situacao().estado, 'ok', 'duas falhas passageiras: ainda não avisa');
	await monitor.lerCaixa(G, cx.id);
	ok(situacao().estado === 'falha' && /esperar/.test(situacao().motivo), 'na terceira, avisa');
	const antesDaEspera = contar('/messages');
	await monitor.lerParaQuemEspera(G, cx.id);
	igual(contar('/messages'), antesDaEspera + 0, 'com o provedor pedindo para esperar, nem quem espera força a leitura');
	est.gmailStatus = 403;
	est.gmailCorpo = { error: { status: 'PERMISSION_DENIED', errors: [{ reason: 'accessNotConfigured' }] } };
	await monitor.lerCaixa(G, cx.id);
	ok(/Gmail API está ativada/.test(situacao().motivo), 'Gmail API desligada: diz o que fazer');
	est.gmailStatus = 200;
	await monitor.lerCaixa(G, cx.id);
	igual(situacao().estado, 'ok', 'voltou sozinha');
	est.renovar = 'grant';
	est.acessoVale = 'a3';
	await monitor.lerCaixa(G, cx.id);
	igual(situacao().estado, 'reconectar', 'autorização tirada: pede para reconectar');
	const antesR = contar('oauth2.googleapis.com');
	await monitor.rodada(client, Date.now() + 60 * MIN);
	igual(contar('oauth2.googleapis.com'), antesR, 'e para de tentar sozinha');
	ok(registroCentral.moduloDeclarado('emails').problemas(g).some((x: string) => /conectada de novo/.test(x)), 'aparece no Diagnóstico');
	r = await eml('Início com problema', ID_EML.inicio);
	ok(/precisa reconectar/.test(r.texto), 'e no painel');
	zerar();
	r = await pedir('Sem acesso à caixa', xavier, tX);
	ok(/sem acesso à caixa/.test(r.texto), 'o cliente fica sabendo, sem ficar esperando');
	est.renovar = 'ok';
	est.acessoVale = 'a4';
	r = await conectarGoogle(cx.id);
	ok(situacao().estado === 'ok' && dadosE.lerEmails(G).caixas[0].contas.length === 2, 'reconectar mantém as contas');

	// ---------- Outlook ----------
	console.log('Outlook');
	r = await eml('Autorizar na Microsoft', `${ID_EML.modal}:conectar:microsoft:`, { campos: { nome: '', autorizo: true } }, 'modal');
	ok(/ABCD-EFGH/.test(r.texto) && !r.texto.includes('disp-secreto'), 'mostra o código curto, e não o segredo');
	r = await eml('Ainda não autorizou', ID_EML.jaAutorizei);
	ok(/ainda não recebeu/.test(r.texto), 'ainda não autorizou: espera');
	est.ms = 'pronto';
	r = await eml('Outlook conectado', ID_EML.jaAutorizei);
	const ox = dadosE.lerEmails(G).caixas.find((c: any) => c.provedor === 'microsoft');
	ok(ox?.endereco === 'contas@outlook.com', 'Outlook conectado');
	await novaConta('hbomax', 'contas@outlook.com', ox.id);
	const hbo = dadosE.lerEmails(G).caixas.find((c: any) => c.id === ox.id).contas[0];
	const authMs = (dom: string) => `spf=pass (sender IP is 1.1.1.1) smtp.mailfrom=x.${dom}; dkim=pass (signature was verified) header.d=${dom};dmarc=pass action=none header.from=${dom};compauth=pass reason=100`;
	caixaOutlook.push(msg('service.hbomax.com', 'contas@outlook.com', 'Time Sensitive: Your One-Time HBO Max Code', 'Your one-time code: 830221', { auth: authMs('service.hbomax.com') }), msg('banco.com', 'contas@outlook.com', 'Seu token', 'token 123456', { id: 'privada' }));
	caixaOutlook.push(msg('hbomax.com', 'contas@outlook.com', 'Code', 'Your one-time code: 111111', { auth: 'dmarc=fail header.from=hbomax.com', extras: [{ name: 'Authentication-Results', value: authMs('hbomax.com') }] }));
	await monitor.lerCaixa(G, ox.id);
	ok(monitor.temCodigo(G, hbo.id, 0) && !chamadas.some((c) => c.url.includes('privada')), 'acha o código da HBO Max e não abre as outras mensagens');
	igual(dadosE.lerEmails(G).historico.filter((h: any) => h.caixaId === ox.id).map((h: any) => h.status).sort(), ['codigo', 'nao_autentica'], 'vale só a primeira conferência, a do Outlook');
	monitor.pararEmails();
	await monitor.lerCaixa(G, ox.id);
	igual(dadosE.lerAutorizacao(ox.id), 'renova-ms-2', 'a autorização nova da Microsoft substitui a antiga');

	// ---------- Link do fornecedor ----------
	console.log('Link do site');
	{
		const site = require(`${SRC}/emails/provedores/site`);
		const LINK = 'https://hdbsoftware.com.br/email/conta-secreta';
		for (const t of [LINK, ` ${LINK}/ `, 'hdbsoftware.com.br/email/conta-secreta', 'http://www.hdbsoftware.com.br/email/conta-secreta?x=1#y']) igual(site.lerLinkDoSite(t), { link: LINK }, `link aceito: ${t}`);
		for (const t of ['', 'abc', 'https://golpe.com/email/x', 'https://hdbsoftware.com.br.golpe.com/email/x', 'https://hdbsoftware.com.br@golpe.com/email/x', 'https://a:b@hdbsoftware.com.br/email/x', 'https://hdbsoftware.com.br:8080/email/x', 'https://hdbsoftware.com.br/email/', 'https://hdbsoftware.com.br/email/a/../../api', 'https://hdbsoftware.com.br/email/a%2Fb', 'file:///etc/passwd', 'http://127.0.0.1/email/x']) ok('erro' in site.lerLinkDoSite(t), `link recusado: ${t}`);

		const login = 'Identificamos um novo login na sua conta.\nSe não foi você, saiba o que fazer.\nVocê pode alterar sua senha nas configurações.';
		igual(leitor.lerMensagem(S('disney'), 'Identificamos um novo login', login).tipo, 'sem_codigo', 'aviso de novo login: não chama a equipe');
		igual(leitor.lerMensagem(S('disney'), 'Novo login: redefina sua senha', login).tipo, 'bloqueada', 'pedido de troca de senha no assunto continua bloqueado');
		igual(leitor.lerMensagem(S('disney'), 'Aviso', login).tipo, 'bloqueada', 'sem o assunto de login, continua bloqueada');

		const enviar = (campos: any, caixa = '', quem: any = dono) => clicar(g, 'modal', `${ID_EML.modal}:site:${caixa}`, quem, { campos: { servico: ['disney'], endereco: 'Lucia@Fornecedor.com', link: LINK, autorizo: true, ...campos } });
		const doSite = () => dadosE.lerEmails(G).caixas.filter((c: any) => c.provedor === 'site');
		r = await eml('Conectar com link', ID_EML.conectar);
		ok(botaoDe(r.ultimo, `${ID_EML.com}:site`) && !botaoDe(r.ultimo, `${ID_EML.com}:site`).disabled, 'o botão Link do site');
		r = await eml('Modal do link', `${ID_EML.com}:site`);
		ok(r.modal.toJSON().components.length === 4 && !/"custom_id":"senha"/.test(JSON.stringify(r.modal.toJSON())), 'formulário: serviço, e-mail, link e autorização, sem senha');
		const antesDoSite = contar('hdbsoftware');
		ok(/tem a autorização dele/.test((await enviar({ autorizo: false })).texto), 'sem a declaração, não conecta');
		ok(/só sei ler caixas do site/.test((await enviar({ link: 'https://golpe.com/email/x' })).texto) && !chamadas.some((c) => c.url.includes('golpe.com')), 'outro site: recusa sem abrir');
		ok(/não parece certo/.test((await enviar({ endereco: 'abc' })).texto) && contar('hdbsoftware') === antesDoSite, 'e-mail torto: nem abre o site');
		caixasDoSite['conta-secreta'] = [];
		r = await enviar({}, '', daEquipe);
		ok(/permissão \*\*Administrador\*\*/.test(JSON.stringify(r.respostas)) && !doSite().length && contar('hdbsoftware') === antesDoSite, 'equipe com a função, sem ser Administrador: não conecta');
		delete caixasDoSite['conta-secreta'];
		r = await enviar({}, '', xavier);
		ok(!doSite().length && contar('hdbsoftware') === antesDoSite, 'quem não é administrador não conecta');
		ok(/não achou esta caixa/.test((await enviar({})).texto) && !doSite().length, 'link que não existe: avisa e não guarda');

		caixasDoSite['conta-secreta'] = [msg('trx.mail2.disneyplus.com', 'outro@fornecedor.com', 'Seu código de acesso único para o Disney+', 'Seu código: 111222', { em: Date.now() - 3 * 60 * MIN })];
		r = await enviar({});
		checarPainel('Conectada pelo link', r.ultimo);
		ok(/foram para outro e-mail/.test(r.texto) && doSite().length === 1, 'e-mail diferente do da caixa: conecta e avisa', r.texto);
		await clicar(g, 'botao', `${ID_EML.removerSim}:${doSite()[0].id}`, dono);
		caixasDoSite['conta-secreta'][0].para = 'lucia@fornecedor.com';
		r = await enviar({});
		const sx = doSite()[0];
		ok(/conta cadastrada/.test(r.texto) && !/outro e-mail|não consegui conferir/.test(r.texto) && sx.contas.length === 1 && sx.contas[0].endereco === 'lucia@fornecedor.com' && sx.conexao.estado === 'ok', 'conecta e cadastra a conta num formulário só', r.texto);
		await esperar(30);
		const tudo = JSON.stringify([r.respostas, dadosE.lerEmails(G)]) + r.texto;
		ok(!tudo.includes('conta-secreta') && !cru().includes('conta-secreta') && dadosE.lerAutorizacao(sx.id) === LINK, 'o link fica cifrado e não aparece na tela, na auditoria nem no disco');
		ok(!JSON.stringify(banco.dadosDoServidor(G)).includes(banco.verModulo('*', 'emails_tokens')[sx.id]), 'e fora do backup do servidor');
		ok(/já está cadastrada/.test((await enviar({})).texto), 'a mesma conta de novo: recusa');
		await enviar({ servico: ['netflix'] });
		ok(doSite().length === 1 && doSite()[0].contas.length === 2, 'o mesmo link com outra conta: usa a mesma caixa');

		const conta = doSite()[0].contas[0];
		for (let k = 0; k < 30; k++) caixasDoSite['conta-secreta'].push(msg('disneyplus.com', 'lucia@fornecedor.com', 'Identificamos um novo login', login, { em: Date.now() - k * 1000 }));
		caixasDoSite['conta-secreta'].push(msg('trx.mail2.disneyplus.com', 'lucia@fornecedor.com', 'Seu código de acesso único para o Disney+', '', { texto: undefined, html: '<html><head><style>.a{width:600px}</style></head><body><p>Seu código de acesso único:</p><table><tr><td>482913</td></tr></table></body></html>', em: Date.now() - 40_000 }));
		caixasDoSite['conta-secreta'].push(msg('trx.mail2.disneyplus.com', 'vizinho@fornecedor.com', 'Seu código de acesso único para o Disney+', 'Seu código: 777888', { em: Date.now() - 45_000 }), msg('banco.com', 'lucia@fornecedor.com', 'Token', 'token 123456', { id: 'privada-do-site', em: Date.now() - 50_000 }));
		await monitor.lerCaixa(G, sx.id);
		ok(chamadas.some((c) => c.url.includes('skip=25')), 'lê a segunda página');
		ok(!chamadas.some((c) => c.url.includes('leitura') && c.url.includes('privada-do-site')), 'não abre mensagem de quem não é serviço');
		ok(!chamadas.some((c) => c.url.includes('hdbsoftware') && c.metodo !== 'GET'), 'no site só leio: nenhum pedido que muda a caixa');
		ok(!monitor.precisaDaEquipe(G, conta.id, 0), 'os avisos de login não mandam o cliente para a equipe');
		const c1 = monitor.pegarCodigo(G, conta.id, { id: A, pedidoId: 'ord_x' }, 0);
		igual(c1?.codigo, '482913', 'acha o código no HTML do site');
		ok(!monitor.temCodigo(G, conta.id, 0), 'o código de outro e-mail da mesma caixa não vai para esta conta');
		const lidas = contar('/leitura');
		await monitor.lerCaixa(G, sx.id);
		igual(contar('/leitura'), lidas, 'não abre a mesma mensagem duas vezes');

		const falha = async (status: number, corpo: any, cab: any = {}) => { Object.assign(est, { site: status, siteCorpo: corpo, siteCab: cab }); await monitor.lerCaixa(G, sx.id); est.site = 200; return doSite()[0].conexao; };
		igual((await falha(404, {})).estado, 'ok', '404 sem explicação: tenta de novo, sem derrubar a caixa');
		await falha(429, {}, { 'retry-after': '120' });
		igual((await falha(503, {})).estado, 'falha', 'três falhas seguidas: avisa');
		await monitor.lerCaixa(G, sx.id);
		igual(doSite()[0].conexao.estado, 'ok', 'voltou a funcionar');
		igual((await falha(404, { error: 'Conta não encontrada.' })).estado, 'reconectar', 'a caixa saiu do site: pede o link novo');

		r = await eml('Reconectar pelo link', `${ID_EML.reconectar}:${sx.id}`);
		ok(r.modal.toJSON().components.length === 2 && !JSON.stringify(r.modal.toJSON()).includes('conta-secreta'), 'reconectar: só o link, sem mostrar o antigo');
		caixasDoSite['conta-nova'] = [];
		r = await enviar({ link: 'https://hdbsoftware.com.br/email/conta-nova' }, sx.id);
		ok(/Link trocado/.test(r.texto) && dadosE.lerAutorizacao(sx.id) === 'https://hdbsoftware.com.br/email/conta-nova' && doSite()[0].contas.length === 2 && doSite()[0].conexao.estado === 'ok', 'troca o link e mantém as contas');
		await eml('Tela da caixa do site', `${ID_EML.caixa}:${sx.id}`);
		r = await eml('Remover a caixa do site', `${ID_EML.removerSim}:${sx.id}`);
		ok(!doSite().length && dadosE.lerAutorizacao(sx.id) === null && /link continua funcionando/.test(r.texto), 'remover apaga o link daqui e avisa que ele segue valendo no site');

		console.log('Vários links');
		const L = (n: string) => `https://hdbsoftware.com.br/email/${n}`;
		const lista = (t: string) => { const x = site.lerListaDeLinks(t); return [x.itens.map((k: any) => [k.endereco, k.link]), x.linksSemEmail, x.sobrou]; };
		const par = [['ana1@hotmail.com', L('ana1')], ['bia2@outlook.com', L('bia2')]];
		igual(lista(`ana1@hotmail.com:${L('ana1')} bia2@outlook.com:${L('bia2')}`), [par, 0, false], 'dois na mesma linha, separados por espaço');
		igual(lista(`Ana1@Hotmail.com:${L('ana1')}\r\n\r\nbia2@outlook.com : ${L('bia2')}\n`), [par, 0, false], 'um por linha');
		igual(lista(`ana1@hotmail.com | hdbsoftware.com.br/email/ana1, bia2@outlook.com;${L('bia2')};`), [[['ana1@hotmail.com', 'hdbsoftware.com.br/email/ana1'], par[1]], 0, false], 'outros separadores e link sem https');
		igual(lista(`ana1@hotmail.com\n${L('ana1')}\nbia2@outlook.com\n${L('bia2')}`), [par, 0, false], 'o link na linha de baixo');
		igual(lista(`ana1@hotmail.com:Senha#9:${L('ana1')}`), [[par[0]], 0, true], 'lista com senha: a senha fica de fora');
		igual(lista(`ana1@hotmail.com:x@senha.com:${L('ana1')}`), [[['ana1@hotmail.com', null]], 0, true], 'dois e-mails para um link: não adivinho');
		igual(lista(`ana1@hotmail.com\nbia2@outlook.com:${L('bia2')}\n${L('caio')}\ndani@x.com`), [[['ana1@hotmail.com', null], par[1], ['dani@x.com', null]], 1, false], 'e-mail sem link não pega o link do outro');
		igual(lista('nada aqui'), [[], 0, false], 'sem e-mail nenhum');

		const vinda = (n: string, para: string) => (caixasDoSite[n] = [msg('trx.mail2.disneyplus.com', para, 'Seu código de acesso único para o Disney+', 'Seu código: 111222', { em: Date.now() - 3 * 60 * MIN })]);
		const varios = (t: string, extra: any = {}, quem: any = dono) => clicar(g, 'modal', `${ID_EML.modal}:varios`, quem, { campos: { servico: ['disney'], lista: t, autorizo: true, ...extra } });
		r = await eml('Conectar com vários', ID_EML.conectar);
		ok(botaoDe(r.ultimo, ID_EML.varios) && !botaoDe(r.ultimo, ID_EML.varios).disabled, 'o botão Vários links');
		r = await eml('Modal de vários', `${ID_EML.varios}:netflix`);
		const campos = r.modal.toJSON().components;
		ok(campos.length === 3 && campos[0].component.options.find((o: any) => o.default)?.value === 'netflix', 'formulário: serviço já escolhido, lista e autorização', campos);
		const antesDaLista = contar('hdbsoftware');
		ok(/permissão \*\*Administrador\*\*/.test(JSON.stringify((await varios(`ana1@hotmail.com:${L('ana1')}`, {}, daEquipe)).respostas)), 'só o Administrador manda a lista');
		ok(/tem a autorização deles/.test((await varios(`ana1@hotmail.com:${L('ana1')}`, { autorizo: false })).texto), 'sem a declaração, não conecta');
		ok(/não achei nenhum e-mail/i.test((await varios('oi')).texto) && !doSite().length && contar('hdbsoftware') === antesDaLista, 'lista sem e-mail: explica, sem abrir o site');
		for (const [n, e] of [['ana1', 'ana1@hotmail.com'], ['bia2', 'bia2@outlook.com'], ['junto', 'eva@x.com']]) vinda(n, e);
		r = await varios(`ana1@hotmail.com:${L('ana1')} bia2@outlook.com:${L('bia2')}\ncaio@x.com:${L('nao-existe')}\ndani@x.com:https://golpe.com/email/x\nzeca@x.com\neva@x.com:SenhaSecreta1:${L('junto')}\nfabi@x.com:${L('junto')}\nana1@hotmail.com:${L('ana1')}`);
		checarPainel('Resultado da lista', r.ultimo);
		const dela = (e: string) => dadosE.lerEmails(G).caixas.find((c: any) => c.contas.some((k: any) => k.endereco === e));
		ok(/4 de 7 e-mails adicionados/.test(r.texto) && doSite().length === 3 && doSite().every((c: any) => c.contas.every((k: any) => k.servicoId === 'disney')), 'os certos entram no mesmo serviço, os errados não seguram os outros', r.texto);
		ok(dadosE.lerAutorizacao(dela('ana1@hotmail.com').id) === L('ana1') && dadosE.lerAutorizacao(dela('bia2@outlook.com').id) === L('bia2') && dela('eva@x.com').id === dela('fabi@x.com').id, 'cada e-mail com o seu link; o mesmo link vira uma caixa só');
		ok(/Não achou esta caixa|não achou esta caixa/.test(r.texto) && /só sei ler caixas do site/i.test(r.texto) && /não achei o link/i.test(r.texto) && /foram para outro e-mail/.test(r.texto), 'diz o motivo de cada um', r.texto);
		await esperar(30);
		const visivel = r.texto + JSON.stringify(dadosE.lerEmails(G)) + cru();
		ok(!/SenhaSecreta1|email\/(ana1|bia2|junto|nao-existe)/.test(visivel) && !chamadas.some((c) => c.url.includes('golpe.com')), 'nem a senha nem os links aparecem na tela, na auditoria e no disco');
		const antesDeRepetir = contar('hdbsoftware');
		r = await varios(`ana1@hotmail.com:${L('ana1')}\nbia2@outlook.com:${L('bia2')}`);
		ok(/Já estavam cadastrados/.test(r.texto) && doSite().length === 3 && contar('hdbsoftware') === antesDeRepetir, 'a mesma lista de novo: não duplica nem abre o site');
		await varios(`ana1@hotmail.com:${L('ana1')}`, { servico: ['netflix'] });
		ok(doSite().length === 3 && dela('ana1@hotmail.com').contas.length === 2, 'o mesmo e-mail em outro serviço usa a mesma caixa');
		Object.assign(est, { site: 429, siteCorpo: {}, siteCab: {} });
		const antesDoLimite = contar('hdbsoftware');
		r = await varios(Array.from({ length: 30 }, (_, k) => `lim${k}@x.com:${L(`lim${k}`)}`).join('\n'));
		est.site = 200;
		ok(/pediu para esperar/i.test(r.texto) && contar('hdbsoftware') - antesDoLimite <= 3 && /5 ficaram de fora/i.test(r.texto) && /0 de 25 e-mails/.test(r.texto) && doSite().length === 3, 'o site pediu para esperar: paro de insistir; e são 25 por vez', r.texto);
		checarPainel('Lista cheia', r.ultimo);
		const daAna = dela('ana1@hotmail.com');
		r = await eml('Caixa com Mais e-mails', `${ID_EML.caixa}:${daAna.id}`);
		ok(botaoDe(r.ultimo, `${ID_EML.varios}:disney`), 'na caixa: Mais e-mails, com o serviço dela');
		r = await eml('Conta com Mais e-mails', `${ID_EML.conta}:${daAna.contas[1].id}`);
		ok(botaoDe(r.ultimo, `${ID_EML.varios}:netflix`), 'na conta também');
		for (const c of doSite()) await clicar(g, 'botao', `${ID_EML.removerSim}:${c.id}`, dono);
	}

	// ---------- As outras telas ----------
	console.log('Telas');
	for (const f of ['tudo', 'codigos', 'entregues', 'conferir']) {
		r = await eml(`Histórico: ${f}`, ID_EML.filtro, { values: [f] }, 'lista');
		ok(!/482913|700002|6603/.test(r.texto), 'histórico sem códigos');
	}
	await eml('Histórico: página 2', `${ID_EML.historico}:tudo:1`);
	r = await eml('Auditoria', `${ID_EML.auditoria}:0`);
	ok(/Adicionou a conta|Ligou o pedido|Reconectou|Conectou/.test(textos(r.ultimo)), 'auditoria');
	await eml('Pedidos ligados', `${ID_EML.pedidos}:0`);
	r = await eml('Confirmar desligar', `${ID_EML.pedido}:0`, { values: [vNet] }, 'lista');
	r = await eml('Serviços', ID_EML.servicos);
	r = await eml('Serviço', ID_EML.servico, { values: ['prime'] }, 'lista');
	r = await eml('Modal serviço', `${ID_EML.servicoEditar}:prime`);
	igual(campoDoModal(r.modal, 'dominios'), 'primevideo.com\namazon.com\namazon.com.br', 'formulário com o que vale agora');
	r = await eml('Serviço novo', `${ID_EML.modal}:servico:`, { campos: { nome: 'Paramount+', dominios: 'paramountplus.com', tamanho: '6', palavras: '', bloqueios: '' } }, 'modal');
	const par = dadosE.servicosDe(dadosE.lerEmails(G)).find((s: any) => s.nome === 'Paramount+');
	ok(par, 'serviço novo sem mexer no código');
	ok(/já é do Netflix/.test((await eml('Domínio repetido', `${ID_EML.modal}:servico:`, { campos: { nome: 'Falso', dominios: 'netflix.com', tamanho: '6' } }, 'modal')).texto), 'domínio de outro serviço');
	await eml('Prime mudado', `${ID_EML.modal}:servico:prime`, { campos: { nome: 'Prime', dominios: 'primevideo.com', tamanho: '4 a 6' } }, 'modal');
	igual(dadosE.nomeDoServico(dadosE.lerEmails(G), 'prime'), 'Prime', 'serviço pronto editado');
	await eml('Prime original', `${ID_EML.servicoVoltar}:prime`);
	igual(dadosE.nomeDoServico(dadosE.lerEmails(G), 'prime'), 'Prime Video', 'voltou ao original');
	await novaConta(par.id, 'streaming@gmail.com');
	ok(/usa este serviço/.test((await eml('Remover em uso', `${ID_EML.servicoVoltar}:${par.id}`)).texto), 'serviço em uso não sai');
	r = await eml('Modal regras', ID_EML.regras);
	r = await eml('Regras tortas', `${ID_EML.modal}:regras`, { campos: { hora: '99', dias: '3' } }, 'modal');
	igual(dadosE.lerEmails(G).regras.porHora, 5, 'regra fora do limite não vale');
	await eml('Regras', `${ID_EML.modal}:regras`, { campos: { hora: '3', dias: '0' } }, 'modal');
	igual(dadosE.lerEmails(G).regras, { porHora: 3, dias: 0, conversa: false, sozinho: false, recuperacao: false }, 'regras salvas');
	r = await eml('Testar', `${ID_EML.testar}:${cx.id}`);
	ok(/deu tudo certo/.test(r.texto), 'testar a caixa');
	r = await eml('Pausar caixa', `${ID_EML.ativar}:${cx.id}`);
	zerar();
	r = await pedir('Caixa pausada', xavier, tX);
	ok(/pausada/.test(r.texto), 'caixa pausada: o cliente é avisado');
	await eml('Ativar caixa', `${ID_EML.ativar}:${cx.id}`);
	await eml('Pausar tudo', ID_EML.ligar);
	const lidas = contar('/messages');
	await monitor.rodada(client, Date.now() + 99 * MIN);
	igual(contar('/messages'), lidas, 'pausado: não lê nada');
	await eml('Ligar tudo', ID_EML.ligar);
	await eml('Conta', `${ID_EML.conta}:${disney.id}`);
	await eml('Conta pelo menu', `${ID_EML.contas}:${cx.id}`, { values: [netflix.id] }, 'lista');
	await eml('Editar conta', `${ID_EML.contaEditar}:${netflix.id}`);
	await eml('Remover conta?', `${ID_EML.contaRemover}:${netflix.id}`);
	await eml('Conta removida', `${ID_EML.contaRemoverSim}:${netflix.id}`);
	ok(!dadosE.lerEmails(G).vinculos.some((v: any) => v.contaId === netflix.id), 'conta removida: os pedidos ligados a ela saem');
	for (const id of [`${ID_EML.caixa}:nada`, `${ID_EML.conta}:nada`, `${ID_EML.remover}:nada`, `${ID_EML.testar}:nada`, `${ID_EML.ativar}:nada`, 'eml:desconhecido']) await eml(`Sumiu (${id})`, id);
	r = await eml('Remover caixa?', `${ID_EML.remover}:${cx.id}`);
	r = await eml('Caixa removida', `${ID_EML.removerSim}:${cx.id}`);
	d = dadosE.lerEmails(G);
	ok(!d.caixas.some((c: any) => c.id === cx.id) && !d.vinculos.some((v: any) => v.caixaId === cx.id) && dadosE.lerAutorizacao(cx.id) === null && est.revogados.at(-1) === 'renova-google', 'caixa removida: contas, pedidos e autorização saem, e o Google é avisado');
	ok(!monitor.temCodigo(G, disney.id, 0), 'os códigos dela também');

	// Muitas caixas e contas: as telas cabem
	dadosE.mudarEmails(G, (x: any) => {
		x.caixas = Array.from({ length: 50 }, (_, k) => ({ id: `c${k}`, provedor: 'google', endereco: `caixa-com-nome-bem-comprido-${k}@empresa-de-exemplo.com.br`, nome: 'N'.repeat(60), ativa: true, contas: Array.from({ length: 25 }, (_, j) => ({ id: `k${k}-${j}`, servicoId: 'disney', endereco: `conta-com-nome-comprido-${k}-${j}@empresa-de-exemplo.com.br` })), autorizadaPor: DONO, autorizadaEm: 1, conexao: { estado: 'falha', motivo: 'm'.repeat(300), em: 1 } }));
		x.vinculos = Array.from({ length: 60 }, (_, k) => ({ id: `v${k}`, caixaId: 'c0', contaId: 'k0-0', clienteId: String(710000000000000100n + BigInt(k)), pedidoId: `ord_${'X'.repeat(60)}`, confirmadoPelaEquipe: false, criadoPor: DONO, criadoEm: k, venceEm: k % 2 ? null : 5 }));
		x.historico = Array.from({ length: 400 }, (_, k) => ({ id: `h${k}`, caixaId: 'c0', servicoId: 'disney', contaId: 'k0-0', recebidaEm: k, status: 'duvida', entrega: { em: 1, clienteId: A, pedidoId: `ord_${'X'.repeat(60)}` } }));
		x.auditoria = Array.from({ length: 150 }, () => ({ em: 1, por: DONO, oQue: 'q'.repeat(200) }));
	});
	r = await eml('Cheio: início', ID_EML.inicio);
	igual(menusDe(r.ultimo)[0].options.length, 25, 'o menu mostra 25 caixas');
	r = await eml('Cheio: início, página 2', `${ID_EML.inicio}:1`);
	ok(menusDe(r.ultimo)[0].options[0].value === 'c25' && botaoDe(r.ultimo, `${ID_EML.inicio}:2`)?.disabled && !botaoDe(r.ultimo, `${ID_EML.inicio}:0`).disabled, 'e as outras 25 na segunda página');
	await eml('Cheio: caixa', `${ID_EML.caixa}:c0`);
	await eml('Cheio: conta', `${ID_EML.conta}:k0-0`);
	await eml('Cheio: pedidos', `${ID_EML.pedidos}:0`);
	await eml('Cheio: histórico', `${ID_EML.historico}:tudo:3`);
	await eml('Cheio: auditoria', `${ID_EML.auditoria}:0`);
	r = await eml('Cheio: contas no ticket', ID_EML.ticketPedido, { channelId: tBeto.id, values: ['ord_BETO'] }, 'lista');
	igual(menusDe(r.ultimo).length, 4, 'até 100 contas nos menus');
	checarPainel('Cheio: diagnóstico', (await clicar(g, 'botao', 'cfg:diag', dono)).ultimo);
	ok(!errosNoConsole.length, 'nenhum erro no console', errosNoConsole.slice(0, 3));
	monitor.pararEmails();
	console.log(`\n${falhas ? `${falhas} falhas em ` : ''}${checagens} conferências${falhas ? '' : ' certas'}`);
	process.exit(falhas ? 1 : 0);
})().catch((e) => {
	console.log('❌ parou:', e);
	process.exit(1);
});
