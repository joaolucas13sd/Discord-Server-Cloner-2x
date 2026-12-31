/* O código por e-mail na conversa do ticket: a IA (ou o bot sozinho) pede o e-mail, confere de quem é a conta, acha o mais novo e reenvia. */
import { ChannelType } from 'discord.js';
import { BOT_ID, DONO, OUTRO, SRC, ate, canal, cargo, checarPainel, clicar, client, conferir, criarServidor, escrever, esperar, foraDoAr, idsDe, igual, membro, novoId, ok, textos } from './apoio/discord';

process.env.EREEMBY_API_KEY = 'chave-de-teste';
const { lerEmails, mudarEmails, salvarAutorizacao, verEmails } = require(`${SRC}/emails/dados`);
const { PROVEDORES, _codigosNaMemoria, tempos } = require(`${SRC}/emails/monitor`);
const { esperaDoCodigo, _esquecerEntregas } = require(`${SRC}/emails/entrega`);
const { _esquecerConversas, atenderPedidoDeCodigo, emailsNoTexto, pedeCodigoPorEmail, retomarCodigosNaTela } = require(`${SRC}/emails/conversa`);
const { desligarPedido } = require(`${SRC}/emails/ligar`);
const { lerVersoes } = require(`${SRC}/emails/leitor`);
const { SERVICOS_PRONTOS } = require(`${SRC}/emails/servicos`);
const { lerTickets, opcaoPadrao, painelPadrao, salvarTickets } = require(`${SRC}/tickets/dados`);
const { lerConversa, montarTranscript } = require(`${SRC}/tickets/transcript`);
const { _mudarEsperas: _mudarEsperasDaIa } = require(`${SRC}/tickets/eventos`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);
const { lerIa, salvarIa } = require(`${SRC}/ia/dados`);
const { _reiniciarGroq } = require(`${SRC}/ia/groq`);
const { conectar } = require(`${SRC}/ia/provedor`);
const { definirCanalPadrao } = require(`${SRC}/logs/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);

const MINUTO = 60_000;
const CONTA = 'conta.disney@exemplo.com';
const LIVRE = 'conta.netflix@exemplo.com';
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

conferir('códigos no ticket', async () => {
	_mudarEsperas([1, 1, 1]);
	tempos.esperando = 0;
	Object.assign(esperaDoCodigo, { max: 60, passo: 10 });
	const g = criarServidor('745000000000000001', 'Loja de teste', DONO);
	const equipe = cargo(g, novoId(), 'Suporte', 5, 0n);
	const cliente = membro(g, OUTRO, []);
	const intruso = membro(g, '600000000000000010', []);
	const dono = membro(g, DONO, []);
	const abrir = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	const logs = canal(g, novoId(), 'registros', ChannelType.GuildText);
	await definirCanalPadrao(g, logs.id);
	client.rest.delete = async (rota: string) => {
		const [, c, m] = /channels\/(\d+)\/messages\/(\d+)/.exec(rota)!;
		await g.channels.cache.get(c).messages.delete(m);
	};

	// ---------- A loja: cada pedido com o que ela entregou ----------
	const agora = new Date().toISOString();
	const antes = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
	const pedidos: Record<string, any> = {};
	const pedido = (id: string, discord: string | null, nome: string, conteudo: string, em = agora, email = 'comprador@exemplo.com') =>
		(pedidos[id] = { id, payment_status: 'paid', paid_at: em, created_at: em, updated_at: em, amount_total: 1990, currency: 'BRL', customer: { email, discord_id: discord }, items: [{ name: nome, quantity: 1 }], line_items: [{ id: `li_${id}`, name: nome, quantity: 1, unit_amount: 1990, deliveries: [{ content: conteudo, created_at: em }] }] });
	pedido('ord_disney', OUTRO, 'Disney+ Premium 30 dias', `E-mail: ${CONTA}\nSenha: SenhaDaConta123`, antes(2));
	let lojaFora = false;
	const naLoja: string[] = [];
	globalThis.fetch = (async (u: unknown) => {
		const url = new URL(String(u));
		naLoja.push(url.pathname);
		if (lojaFora) throw foraDoAr();
		const id = /\/orders\/(\w+)$/.exec(url.pathname)?.[1];
		if (id) return pedidos[id] ? json(pedidos[id]) : json({ error: 'x' }, 404);
		return json({ items: /\/orders$/.test(url.pathname) ? Object.values(pedidos).filter((p) => (url.searchParams.has('search') ? p.customer.email === url.searchParams.get('search') : p.customer.discord_id === url.searchParams.get('discord_id'))) : [] });
	}) as typeof fetch;

	// ---------- A caixa ----------
	const contas = [{ id: 'ct1', servicoId: 'disney', endereco: CONTA }, { id: 'ct2', servicoId: 'netflix', endereco: LIVRE }];
	mudarEmails(g.id, (d: any) => d.caixas.push({ id: 'cx1', provedor: 'site', endereco: 'caixa@exemplo.com', nome: 'Caixa', ativa: true, contas, autorizadaPor: DONO, autorizadaEm: Date.now() - 90 * MINUTO, conexao: { estado: 'ok', motivo: null, em: 0 } }));
	salvarAutorizacao('cx1', 'link-de-teste');
	mudarEmails(g.id, (x: any) => (x.regras.porHora = 20));
	const caixa: { id: string; texto: string; em: number; para: string; de: string; assunto: string }[] = [];
	const chegou = (codigo: string, em = Date.now(), o: Partial<{ para: string; de: string; texto: string; assunto: string }> = {}) =>
		caixa.push({ id: `m${caixa.length}`, em, para: CONTA, de: 'nao-responda@disneyplus.com', assunto: 'Seu código de acesso único', texto: `Seu código de acesso é ${codigo}. Ele expira em 15 minutos. Texto particular da mensagem.`, ...o });
	PROVEDORES.site.listar = async (_: string, desde: number) => caixa.filter((m) => m.em >= desde).map((m) => ({ id: m.id, de: m.de }));
	PROVEDORES.site.ler = async (_: string, id: string) => {
		const m = caixa.find((x) => x.id === id)!;
		return { id, de: m.de, para: [m.para], assunto: m.assunto, recebidaEm: m.em, corpos: [m.texto], autenticacao: null };
	};

	// ---------- Os tickets ----------
	const d = lerTickets(g.id);
	d.paineis = [{ ...painelPadrao('p1'), canalId: abrir.id, opcoes: [{ ...opcaoPadrao('Compra'), id: 'o1', perguntas: [], categoriaId: null, ia: false, cargos: [equipe.id] }] }];
	d.config.espera = 0;
	d.config.limitePorPessoa = 20;
	salvarTickets(g.id, d);
	const novoTicket = async (quem: any = cliente) => {
		const tinha = new Set(Object.keys(lerTickets(g.id).abertos));
		_esquecerEntregas();
		await clicar(g, 'botao', 'tkt:abrir:p1:o1', quem, { channelId: abrir.id });
		return g.channels.cache.get(Object.keys(lerTickets(g.id).abertos).find((x) => !tinha.has(x))!);
	};
	const dito = (m: any) => (m.p?.content || textos(m.p ?? {})).replace(/<@\d+>/g, '<@cliente>');
	const ultima = (c: any) => dito(c.mensagens.at(-1));
	const doBot = (c: any) => c.mensagens.filter((m: any) => m.p).map(dito).join('\n');
	const vinculos = () => verEmails(g.id).vinculos;
	const consultas = () => verEmails(g.id).consultas ?? [];

	// ---------- Entender o que o cliente escreveu ----------
	for (const t of ['preciso do código de verificação', 'o disney tá pedindo um código, manda aí', 'não chegou o código', 'meu código de ativação por favor', 'quero o código que chega no email']) ok(pedeCodigoPorEmail(t), `"${t}" pede um código`);
	for (const t of ['tem código de cupom?', 'vocês vendem gift card?', 'qual o código do produto?', 'bom dia', 'meu código de rastreio não chegou']) ok(!pedeCodigoPorEmail(t), `"${t}" não pede`);
	igual(emailsNoTexto('é **Conta.Disney@Exemplo.com**, ou outro@x.com.br.'), [CONTA, 'outro@x.com.br'], 'os e-mails saem limpos do texto');

	// ---------- Sem a IA: pede o e-mail, liga pela entrega da loja e manda no canal ----------
	const t1 = await novoTicket();
	const antesDaBusca = naLoja.length;
	await escrever(t1, cliente, 'oi, preciso do código de verificação do disney');
	ok(/e-mail da compra/.test(ultima(t1)) && /e-mail da conta/.test(ultima(t1)) && !/pedido|ID/.test(ultima(t1)), 'pediu o código sem os e-mails: o bot pede os dois, e só eles', ultima(t1));
	igual(naLoja.length, antesDaBusca, 'sem o e-mail, não procura nada');
	chegou('111111', Date.now() - 5 * MINUTO);
	chegou('222222', Date.now() - 2 * MINUTO);
	await escrever(t1, cliente, `é ${CONTA}`);
	ok(/# `222222`/.test(ultima(t1)), 'com o e-mail, manda o código mais recente no canal', ultima(t1));
	ok(!/111111/.test(doBot(t1)), 'e não o mais velho');
	ok(!/Procurando/.test(doBot(t1)), 'o aviso de busca some quando o resultado chega');
	checarPainel('cartão do código', t1.mensagens.at(-1).p, { emojiDoUsuario: true });
	igual(vinculos().map((v: any) => [v.pedidoId, v.contaId, v.clienteId, v.criadoPor]), [['ord_disney', 'ct1', OUTRO, BOT_ID]], 'o pedido que entregou essa conta foi ligado sozinho');
	ok(Math.abs(vinculos()[0].venceEm - (Date.parse(antes(2)) + 30 * 86_400_000)) < MINUTO, 'e o prazo conta da entrega');
	const tudo = () => [doBot(t1), logs.mensagens.map(dito).join('\n'), JSON.stringify(lerEmails(g.id))].join('\n');
	ok(!/SenhaDaConta123|Texto particular/.test(tudo()), 'a senha entregue e o resto do e-mail não aparecem em lugar nenhum');
	await _filasVazias();
	const registro = logs.mensagens.map(dito).filter((t: string) => /Código encontrado/.test(t)).at(-1) ?? '';
	ok(/co•••@e•••\.com/.test(registro) && !registro.includes(CONTA) && !registro.includes('222222') && registro.includes(t1.id) && /Reenvio\W+não/i.test(registro), 'o registro traz o ticket e o e-mail mascarado, sem o código', registro);
	igual(consultas().map((c: any) => [c.achou, c.reenvio, c.email]), [[true, false, 'co•••@e•••.com']], 'a consulta fica no histórico do painel');
	ok(!/222222|111111/.test(JSON.stringify(lerEmails(g.id))), 'nenhum código vai para o disco');

	// ---------- Não funcionou: pede para tentar de novo e só manda um mais novo ----------
	await escrever(t1, cliente, 'deu erro aqui');
	ok(/um código novo/.test(ultima(t1)) && !/\d{6}/.test(ultima(t1)), 'deu erro: pede para tentar de novo', ultima(t1));
	await escrever(t1, cliente, 'pronto, pedi');
	ok(/ainda não chegou um código mais novo/.test(ultima(t1)), 'sem código novo: avisa e orienta', ultima(t1));
	igual(t1.mensagens.filter((m: any) => m.p && /# `222222`/.test(dito(m))).length, 1, 'e não repete o antigo');
	chegou('333333');
	await escrever(t1, cliente, 'já pedi de novo');
	ok(/# `333333`/.test(ultima(t1)) && /código novo/.test(ultima(t1)), 'chegou outro: manda o mais novo', ultima(t1));
	igual([consultas()[0].reenvio, consultas()[0].achou], [true, true], 'e fica registrado como reenvio');
	chegou('343434');
	const outro = idsDe(t1.mensagens.at(-1).p).find((x: string) => x.startsWith('cod:outro:'))!;
	const deFora = await clicar(g, 'botao', outro, intruso, { channelId: t1.id });
	ok(/Só quem abriu/.test(deFora.texto) && !/343434/.test(doBot(t1)), 'o botão não serve para outra pessoa');
	await clicar(g, 'botao', outro, cliente, { channelId: t1.id });
	ok(/# `343434`/.test(ultima(t1)), 'o botão "Preciso de outro código" manda o mais novo');

	// ---------- O transcript e o que a IA lê ----------
	const pagina = montarTranscript(await lerConversa(t1), { servidor: 'x', icone: null, titulo: 'x', linhas: [] }, { usuarios: new Map(), canais: new Map(), cargos: new Map() }).toString();
	ok(!/222222|333333|343434/.test(pagina) && /••••••/.test(pagina), 'o transcript sai sem os códigos');

	// ---------- Esconder, mesmo depois de reiniciar ----------
	const cartao = t1.mensagens.at(-1);
	const naTela = require(`${SRC}/armazenamento`).lerModulo(g.id, 'emails_na_tela', () => ({}));
	ok(naTela[cartao.id] && !/343434/.test(JSON.stringify(naTela)), 'guarda quando esconder, sem o código');
	_esquecerConversas();
	naTela[cartao.id].some = Date.now() - 1;
	require(`${SRC}/armazenamento`).salvarModulo(g.id, 'emails_na_tela', naTela);
	retomarCodigosNaTela(client);
	ok(await ate(() => /Escondi o código/.test(dito(cartao)) && !/343434/.test(dito(cartao)), 2000), 'reiniciou com um código à vista: ele é escondido na hora certa');
	ok(await ate(() => !require(`${SRC}/armazenamento`).lerModulo(g.id, 'emails_na_tela', () => ({}))[cartao.id], 1000), 'e sai da lista');

	// ---------- De quem é a conta ----------
	const t2 = await novoTicket(intruso);
	await escrever(t2, intruso, `me manda o código de acesso, o email é ${CONTA}`);
	const faltaDoCadastrado = ultima(t2);
	ok(/falta só um/.test(faltaDoCadastrado) && !/\d{6}/.test(faltaDoCadastrado), 'só o e-mail da conta não basta: pede o da compra', faltaDoCadastrado);
	await escrever(t2, intruso, 'intruso@exemplo.com');
	const recusaDoCadastrado = ultima(t2);
	ok(/não achei uma compra sua/.test(recusaDoCadastrado) && !/\d{6}/.test(recusaDoCadastrado), 'sabe o e-mail da conta, mas não comprou: não recebe', recusaDoCadastrado);
	igual(vinculos().length, 1, 'e nada é ligado');
	await escrever(t2, intruso, 'tenta outro@exemplo.com');
	ok(t2.mensagens.some((m: any) => /não consegui confirmar que a conta/.test(dito(m))) && /<@&/.test(doBot(t2)), 'na segunda vez, a equipe é chamada', doBot(t2));
	const t2b = await novoTicket(intruso);
	_esquecerConversas();
	await escrever(t2b, intruso, 'código de acesso do naoexiste@exemplo.com');
	igual(ultima(t2b), faltaDoCadastrado, 'e-mail cadastrado ou não: a mesma pergunta (não conta quais contas existem)');
	await escrever(t2b, intruso, 'intruso@exemplo.com');
	igual(ultima(t2b), recusaDoCadastrado, 'e a mesma resposta');
	chegou('353535');
	await escrever(t1, intruso, `código de verificação ${CONTA}`);
	ok(!/353535/.test(doBot(t1)), 'outra pessoa escrevendo no ticket do cliente não recebe nada');

	// ---------- Só os dois e-mails: sem Discord na loja, em qualquer ordem ----------
	const MAE = 'conta.mae@exemplo.com';
	const NA_MAO = 'conta.na.mao@exemplo.com';
	mudarEmails(g.id, (x: any) => x.caixas[0].contas.push({ id: 'cm', servicoId: 'disney', endereco: MAE }, { id: 'cn', servicoId: 'disney', endereco: NA_MAO }));
	pedido('ord_mae', null, 'Disney+ Premium', `${MAE}:senha`, antes(1), 'mae@exemplo.com');
	pedido('ord_filha', null, 'Disney+ Premium', 'Abra um ticket para receber a sua conta', antes(1), 'filha@exemplo.com');
	pedido('ord_alheio', '799999999999999999', 'Disney+ Premium', `${MAE}:senha`, antes(1), 'alheio@exemplo.com');
	const mae = membro(g, '600000000000000020', []);
	const filha = membro(g, '600000000000000021', []);
	const doEmail = (de: string, codigo: string) => chegou(codigo, Date.now(), { para: de });
	_esquecerConversas();
	let tm = await novoTicket(mae);
	await escrever(tm, mae, 'preciso do código de verificação');
	doEmail(MAE, '121212');
	await escrever(tm, mae, `compra: mae@exemplo.com\nconta: ${MAE}`);
	ok(/# `121212`/.test(ultima(tm)), 'os dois e-mails numa mensagem: recebe na hora', ultima(tm));
	igual(vinculos().filter((v: any) => v.clienteId === mae.id).map((v: any) => [v.pedidoId, v.contaId, v.criadoPor]), [['ord_mae', 'cm', BOT_ID]], 'ligado sozinho à compra desse e-mail');
	_esquecerConversas();
	tm = await novoTicket(mae);
	doEmail(MAE, '131313');
	await escrever(tm, mae, 'preciso do código de verificação de novo');
	ok(/# `131313`/.test(ultima(tm)), 'da próxima vez, nem os e-mails ele precisa escrever', ultima(tm));
	const tf = await novoTicket(filha);
	doEmail(NA_MAO, '141414');
	await escrever(tf, filha, `código de acesso do disney ${NA_MAO}`);
	ok(/falta só um/.test(ultima(tf)), 'um de cada vez também serve: pede o outro', ultima(tf));
	await escrever(tf, filha, 'filha@exemplo.com');
	ok(/# `141414`/.test(ultima(tf)), 'entrega feita à mão, sem a conta na loja: vale pela compra do serviço', ultima(tf));
	doEmail(MAE, '151515');
	_esquecerConversas();
	const tf2 = await novoTicket(filha);
	await escrever(tf2, filha, `código de acesso ${MAE} filha@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(tf2)) && !/151515/.test(doBot(tf2)), 'mas a mesma compra não abre a conta de outra pessoa', ultima(tf2));
	igual(consultas()[0].resultado, 'não confirmei que a conta é do cliente: essa compra já está ligada a outra conta', 'e o registro diz o porquê');
	_esquecerConversas();
	await escrever(tf2, filha, `código de acesso ${MAE} alheio@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(tf2)) && !/151515/.test(doBot(tf2)), 'compra ligada na loja a outro Discord: vai para a equipe', ultima(tf2));

	// Pelo botão: um formulário com os dois e-mails, e o código só para quem pediu
	const nova = membro(g, '600000000000000022', []);
	pedido('ord_nova', null, 'Disney+ Premium', `Login ${MAE} Senha x`, antes(1), 'nova@exemplo.com');
	_esquecerConversas();
	const tn = await novoTicket(nova);
	const semConta = await clicar(g, 'botao', 'cod:pedir', nova, { channelId: tn.id });
	ok(idsDe(semConta.ultimo).includes('cod:emails'), 'sem conta ligada: o botão oferece escrever os e-mails');
	const form = await clicar(g, 'botao', 'cod:emails', nova, { channelId: tn.id });
	igual(JSON.stringify(form.modal).match(/"custom_id":"[^"]+/g), ['"custom_id":"cod:m', '"custom_id":"compra', '"custom_id":"conta'], 'o formulário tem só dois campos');
	const mandar = (compra: string, conta: string, quem: any = nova) => clicar(g, 'modal', 'cod:m', quem, { channelId: tn.id, campos: { compra, conta } });
	ok(/não parece certo/.test((await mandar('nova', MAE)).texto), 'e-mail torto: pede para conferir');
	const errado = await mandar('nova@exemplo.com', 'naoexiste@exemplo.com');
	ok(/Não achei uma compra com esses e-mails/.test(errado.texto) && idsDe(errado.ultimo).includes('cod:emails'), 'e-mails que não batem: dá para tentar de novo', errado.texto);
	ok(/Só quem abriu/.test((await mandar('nova@exemplo.com', MAE, intruso)).texto), 'outra pessoa não usa o formulário do ticket');
	caixa.splice(caixa.findIndex((m) => /151515/.test(m.texto)), 1);
	_codigosNaMemoria().clear();
	setTimeout(() => doEmail(MAE, '161616'), 20);
	const certo = await mandar(' Nova@Exemplo.com', MAE.toUpperCase());
	ok(/161616/.test(textos(certo.ultimo)) && !/161616/.test(doBot(tn)), 'os dois certos: o código aparece só para quem pediu', certo.texto);
	checarPainel('código pelo formulário', certo.ultimo, { emojiDoUsuario: true });
	lojaFora = true;
	_esquecerEntregas();
	ok(/A loja não respondeu/.test((await mandar('nova@exemplo.com', NA_MAO)).texto), 'loja fora do ar: diz isso');
	lojaFora = false;
	mudarEmails(g.id, (x: any) => ((x.caixas[0].contas = x.caixas[0].contas.filter((k: any) => !['cm', 'cn'].includes(k.id))), (x.vinculos = x.vinculos.filter((v: any) => v.contaId === 'ct1' || v.contaId === 'ct2'))));
	for (const id of ['ord_mae', 'ord_filha', 'ord_alheio', 'ord_nova']) delete pedidos[id];
	_esquecerConversas();

	// O mesmo e-mail em outro serviço: a compra do Disney+ não dá o código do Netflix
	mudarEmails(g.id, (x: any) => x.caixas[0].contas.push({ id: 'ct3', servicoId: 'netflix', endereco: CONTA }));
	chegou('654321', Date.now(), { de: 'info@account.netflix.com', texto: 'Seu código de acesso é 654321. Ele expira em 15 minutos.' });
	const t3 = await novoTicket();
	await escrever(t3, cliente, `preciso do código do netflix, ${CONTA}`);
	ok(/a sua conta é do \*\*Disney\+\*\*/.test(ultima(t3)) && !/654321/.test(doBot(t3)), 'pediu outro serviço com o mesmo e-mail: não recebe o código dele', ultima(t3));
	mudarEmails(g.id, (x: any) => x.caixas[0].contas.pop());

	// Uma compra antiga, uma reembolsada e uma que a equipe desligou não ligam sozinhas
	pedido('ord_velho', OUTRO, 'Netflix Premium', `${LIVRE}:senha`, antes(45));
	chegou('717171', Date.now(), { para: LIVRE, de: 'info@account.netflix.com', texto: 'Seu código de acesso é 717171. Ele expira em 15 minutos.' });
	const t4 = await novoTicket();
	await escrever(t4, cliente, `código de acesso do netflix ${LIVRE} comprador@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(t4)), 'a compra passou do prazo: não vale', ultima(t4));
	pedido('ord_devolvido', OUTRO, 'Netflix Premium', `${LIVRE}:senha`);
	pedidos.ord_devolvido.payment_status = 'refunded';
	_esquecerConversas();
	await escrever(t4, cliente, `código de acesso do netflix ${LIVRE} comprador@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(t4)), 'reembolsada: não vale', ultima(t4));
	pedido('ord_parecido', OUTRO, 'Netflix Premium', `x${LIVRE}:senha`);
	_esquecerConversas();
	await escrever(t4, cliente, `código de acesso do netflix ${LIVRE} comprador@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(t4)), 'um e-mail parecido não é o mesmo e-mail');
	mudarEmails(g.id, (x: any) => (x.regras.sozinho = false));
	pedido('ord_novo', OUTRO, 'Netflix Premium', `Login: ${LIVRE}\nSenha: x`);
	_esquecerConversas();
	await escrever(t4, cliente, `código de acesso do netflix ${LIVRE} comprador@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(t4)), 'com "Ligar o pedido sozinho" desligado, só a equipe liga');
	mudarEmails(g.id, (x: any) => (x.regras.sozinho = true));
	_esquecerConversas();
	mudarEmails(g.id, (x: any) => x.caixas[0].contas.push({ id: 'ct4', servicoId: 'disney', endereco: LIVRE }));
	await escrever(t4, cliente, `código de acesso ${LIVRE}`);
	ok(/# `717171`/.test(ultima(t4)), 'ligado, a compra nova vale (e só para o serviço comprado)', ultima(t4));
	mudarEmails(g.id, (x: any) => (x.caixas[0].contas = x.caixas[0].contas.filter((k: any) => k.id !== 'ct4')));
	ok(desligarPedido(g, DONO, vinculos().find((v: any) => v.contaId === 'ct2').id), 'a equipe desliga');
	_esquecerConversas();
	await escrever(t4, cliente, `código de acesso do netflix ${LIVRE} comprador@exemplo.com`);
	ok(/não achei uma compra sua/.test(ultima(t4)) && !vinculos().some((v: any) => v.contaId === 'ct2'), 'o que a equipe desligou, o bot não liga de novo');
	_esquecerConversas();
	for (let k = 0; k < 8; k++) await atenderPedidoDeCodigo(g, t4.id, { emails: [LIVRE, 'comprador@exemplo.com'], servicoId: null });
	const conferidas = naLoja.length;
	await atenderPedidoDeCodigo(g, t4.id, { emails: [LIVRE, 'comprador@exemplo.com'], servicoId: null });
	igual(naLoja.length, conferidas, 'depois de várias tentativas, para de conferir na loja');

	// ---------- A loja fora do ar, a conta dividida e a troca de senha ----------
	_esquecerConversas();
	_esquecerEntregas();
	const t5 = await novoTicket();
	lojaFora = true;
	pedido('ord_loja', OUTRO, 'Netflix', LIVRE);
	await escrever(t5, cliente, `código de acesso ${LIVRE}`);
	ok(/a loja não respondeu/.test(ultima(t5)), 'a loja não respondeu: diz isso, e não que a conta não é dele', ultima(t5));
	lojaFora = false;
	mudarEmails(g.id, (x: any) => x.vinculos.push({ ...x.vinculos[0], id: 'v-outro', clienteId: intruso.id, pedidoId: 'ord_outro' }));
	_codigosNaMemoria().clear();
	chegou('818181', Date.now() - 5 * MINUTO);
	await escrever(t5, cliente, `código de acesso do disney ${CONTA}`);
	ok(!/818181/.test(doBot(t5)), 'conta com dois clientes: o código que chegou antes do pedido pode ser do outro', ultima(t5));
	mudarEmails(g.id, (x: any) => (x.vinculos = x.vinculos.filter((v: any) => v.id !== 'v-outro')));
	const S6 = SERVICOS_PRONTOS[0];
	const senha: [string, string[]] = ['Redefina sua senha', ['Seu código para redefinir a senha é 919191. Vale por 10 minutos.']];
	igual([lerVersoes(S6, ...senha).tipo, lerVersoes(S6, ...senha, true).codigo], ['bloqueada', '919191'], 'recuperação de senha: só com a regra ligada');
	igual(lerVersoes(S6, 'Altere seu e-mail', ['Seu código para alterar o e-mail é 929292.'], true).tipo, 'bloqueada', 'trocar o e-mail da conta continua com a equipe');
	chegou('919191', Date.now(), { assunto: senha[0], texto: senha[1][0] });
	_esquecerEntregas();
	const t6 = await novoTicket();
	await escrever(t6, cliente, `código de recuperação ${CONTA}`);
	ok(/só a equipe pode conferir/.test(doBot(t6)) && !/919191/.test(doBot(t6)), 'desligada: a equipe é chamada', doBot(t6));

	// ---------- Com a IA ----------
	const pedidosAIa: any[] = [];
	const respostas: any[] = [];
	_reiniciarGroq(async (url: any, init: any) => {
		if (/\/models$/.test(String(url))) return json({ data: [{ id: 'openai/gpt-oss-120b', active: true }] });
		pedidosAIa.push(JSON.parse(init.body));
		return json({ choices: [{ message: { content: JSON.stringify({ motivo: 'nenhum', email: '', servico: '', mensagem: '', ...respostas.shift() }) }, finish_reason: 'stop' }] });
	});
	await conectar('groq', 'gsk_chave_de_teste_nao_real_0123456789');
	const ia = lerIa(g.id);
	ia.ligada = true;
	salvarIa(g.id, ia);
	const e = lerTickets(g.id);
	e.paineis[0].opcoes[0].ia = true;
	salvarTickets(g.id, e);
	_mudarEsperasDaIa(5, 10);
	_esquecerConversas();
	const t7 = await novoTicket();
	ok(lerTickets(g.id).abertos[t7.id].ia.ligada, 'a IA atende');
	respostas.push({ acao: 'responder', mensagem: 'Claro! Qual é o e-mail da conta?' });
	await escrever(t7, cliente, 'não consigo entrar, ele quer um número que manda pra mim');
	ok(await ate(() => /Qual é o e-mail/.test(ultima(t7)), 2000), 'com a IA, é ela quem entende e pede o e-mail');
	const pedidoAIa = JSON.stringify(pedidosAIa.at(-1));
	ok(/buscar_codigo/.test(pedidoAIa) && /servico: \\+"disney\\+"/.test(pedidoAIa), 'a ferramenta de e-mail está entre as da IA');

	respostas.push({ acao: 'buscar_codigo', email: 'inventado@exemplo.com', servico: 'netflix' });
	await escrever(t7, cliente, 'acho que é o do netflix');
	ok(await ate(() => /Me manda aqui \*\*dois e-mails/.test(ultima(t7)), 2000), 'a IA inventou um e-mail: o bot pede os de verdade', ultima(t7));
	chegou('454545');
	respostas.push({ acao: 'buscar_codigo', email: CONTA, servico: 'disney', mensagem: 'Achei! Seu código é 000000' });
	await escrever(t7, cliente, CONTA);
	ok(await ate(() => /# `454545`/.test(ultima(t7)), 3000), 'a IA usa a ferramenta e o código sai no canal', ultima(t7));
	ok(!/000000/.test(doBot(t7)), 'um código escrito pela IA nunca é enviado');
	respostas.push({ acao: 'responder', mensagem: 'Peça outro código na tela e me avise.' });
	await escrever(t7, cliente, 'expirou');
	ok(await ate(() => /Peça outro código/.test(ultima(t7)), 2000), 'expirou: a IA pede para tentar de novo');
	const lido = JSON.stringify(pedidosAIa.at(-1).messages);
	ok(/Resultado da sua busca de código/.test(lido) && !/454545/.test(lido), 'a IA sabe que o código foi entregue, mas não lê o código');
	chegou('565656');
	respostas.push({ acao: 'buscar_codigo', email: CONTA, servico: '' });
	await escrever(t7, cliente, 'pedi');
	ok(await ate(() => /# `565656`/.test(ultima(t7)), 3000), 'confirmou: busca de novo e manda o mais novo', ultima(t7));

	// A IA fora do ar: o pedido de código não fica sem resposta
	const t8 = await novoTicket();
	_esquecerConversas();
	_reiniciarGroq(async () => json({ error: { message: 'x' } }, 503));
	chegou('676767');
	await escrever(t8, cliente, `preciso do código de acesso do disney: ${CONTA}`);
	ok(await ate(() => /# `676767`/.test(doBot(t8)), 5000), 'a IA fora do ar: o bot atende sozinho', doBot(t8));

	// ---------- O painel ----------
	const regras = await clicar(g, 'botao', 'eml:regras', dono);
	ok(['conversa', 'sozinho', 'recuperacao'].every((c) => JSON.stringify(regras.modal).includes(`"custom_id":"${c}"`)), 'as três opções estão em Regras');
	const tela = await clicar(g, 'botao', 'eml:consultas:0', dono);
	ok(/Consultas pelos tickets/.test(tela.texto) && /co•••@e•••\.com/.test(tela.texto) && !tela.texto.includes(CONTA), 'o painel mostra as consultas', tela.texto);
	mudarEmails(g.id, (x: any) => (x.regras.conversa = false));
	const t9 = await novoTicket();
	const e9 = lerTickets(g.id);
	e9.abertos[t9.id].ia.ligada = false;
	salvarTickets(g.id, e9);
	await escrever(t9, cliente, 'preciso do código de verificação');
	ok(idsDe(t9.mensagens.at(-1).p ?? {}).includes('cod:pedir'), 'desligado em Regras: volta a mandar só o botão');
	await esperar(5);
});
