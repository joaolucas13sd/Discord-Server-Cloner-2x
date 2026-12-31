/* A validação de ganhadores: ninguém recebe o prêmio antes de o administrador principal aprovar o print. O pedido na DM, as imagens, o cartão, as decisões, as três formas de entregar, o prazo, as falhas e as proteções. */
import fs from 'node:fs';
import { ChannelType, Collection, PermissionFlagsBits as P } from 'discord.js';
import { BOT_ID, DONO, SRC, ate, banco, botoesDe, camposDoModal, canal, cargo, checarModal, checarPainel, clicar, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, foraDoAr, idsDe, igual, membro, novoId, ok, textos, usuario } from './apoio/discord';

const mod = (x: string) => require(`${SRC}/${x}`);
const { PNG } = require('pngjs');
const V = mod('sorteios/validacao'), C = mod('sorteios/validacao-canal'), M = mod('sorteios/validacao-motor'), CFG = mod('sorteios/validacao-config'), B = mod('sorteios/banco'), D = mod('sorteios/validacao-dm');
const S = mod('sorteios/sorteador');
const { _filasVazias } = mod('logs/registrar');
const HORA = 60 * 60_000;
const EMOJI = { emojiDoUsuario: true };
let desvio = 0;
const agoraDeVerdade = Date.now;
Date.now = () => agoraDeVerdade() + desvio;

const png = (n: number) => {
	const p = new PNG({ width: 80, height: 80 });
	for (let k = 0; k < p.data.length; k += 4) p.data.set([n, 90, 200, 255], k);
	return PNG.sync.write(p) as Buffer;
};
const arquivos: Record<string, Buffer | null> = { 'um.png': png(10), 'dois.png': png(120), 'tres.png': png(200), 'falsa.png': Buffer.from('<html>não sou uma imagem</html>'.repeat(10)), 'grande.png': Buffer.concat([png(1), Buffer.alloc(9 * 1024 * 1024)]), 'sumiu.png': null };

// ---------- A loja ----------
const loja = { linhas: [{ id: 'stl_1', content: 'NITRO-SEGREDO-1' }], fora: false };
const produto = (id: string, name: string, automatic: boolean) => ({ id, name, url: `https://loja.exemplo.com/p/${id}`, description: null, category_id: null, unit_amount: 1000, compare_at_amount: null, currency: 'BRL', active: true, has_variants: false, available_quantity: 1, inventory_tracked: true, delivery: { type: 'lines', automatic }, images: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
process.env.EREEMBY_API_KEY = 'chave-de-teste';
globalThis.fetch = (async (url: any, op: any = {}) => {
	const u = new URL(String(url));
	const json = (c: any, status = 200) => new Response(JSON.stringify(c), { status, headers: { 'content-type': 'application/json' } });
	if (u.hostname === 'cdn.discordapp.com') {
		const a = arquivos[u.pathname.split('/').at(-1)!];
		return a ? new Response(a as any) : new Response('', { status: 404 });
	}
	if (u.hostname !== 'api.ereemby.app') throw new Error(`internet: ${u.href}`);
	if (loja.fora) throw foraDoAr();
	const rota = u.pathname.replace('/api/v2', '');
	if (/^\/products\/[^/]+\/stock$/.test(rota)) {
		if (op.method === 'POST') loja.linhas.push(...JSON.parse(op.body).lines.map((content: string, k: number) => ({ id: `stl_v${k}`, content })));
		return json({ items: loja.linhas, next_cursor: null });
	}
	const m = /^\/stock\/(.+)$/.exec(rota);
	if (m) return (loja.linhas = loja.linhas.filter((l) => l.id !== m[1])), json({ id: m[1], deleted: true });
	if (rota === '/products') return json({ items: [produto('prod_n', 'Discord Nitro', true), produto('prod_m', 'Serviço', false)], next_cursor: null });
	if (rota === '/store') return json({ id: 'st_1', name: 'Loja', url: 'https://loja.exemplo.com', icon: null, banner_url: null, currency: 'BRL' });
	return json({ items: [], next_cursor: null });
}) as any;

conferir('validação de ganhadores', async () => {
	mod('emojis').marcarTemaEscolhido();
	mod('util/discord')._mudarEsperas([1, 1, 1]);
	const g = criarServidor('770000000000000111', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const cAdm = cargo(g, novoId(), 'Administrador', 20, P.Administrator);
	const cSorteios = cargo(g, novoId(), 'Sorteios', 5, 0n);
	mod('permissoes').salvarCargosDaFuncao(g.id, 'sorteios', [cSorteios.id]);
	const chefe = membro(g, novoId(), []), adm = membro(g, novoId(), [cAdm]), doSorteio = membro(g, novoId(), [cSorteios]), comum = membro(g, novoId(), []);
	const dono = g.members.cache.get(DONO);
	const geral = canal(g, novoId(), 'sorteios', ChannelType.GuildText);
	const logs = canal(g, novoId(), 'registros', ChannelType.GuildText);
	await mod('logs/dados').definirCanalPadrao(g, logs.id);
	const tela = (nome: string, p: any) => {
		checarPainel(nome, { ...p, allowedMentions: { parse: [] } }, EMOJI);
		if (!process.env.TELAS) return;
		let j = comoJson(p);
		for (const f of p.files ?? []) j = j.replaceAll(`attachment://${f.name}`, `data:image/png;base64,${f.attachment.toString('base64')}`);
		fs.writeFileSync(`${process.env.TELAS}/${nome}.json`, `{"components":${j}}`);
	};

	// ---------- As DMs ----------
	interface Pessoa { id: string; user: any; m: any; msgs: any[]; falha?: () => Error; perde?: boolean }
	const pessoas = new Map<string, Pessoa>();
	function ganhador(nome: string): Pessoa {
		const id = novoId();
		const p: Pessoa = { id, user: null, m: null, msgs: [] };
		const canalDaDm: any = {
			id: `9${id.slice(1)}`,
			isSendable: () => true,
			send: async (x: any) => doBot(x),
			messages: {
				fetch: async (q: any) => {
					if (typeof q !== 'string') return new Collection([...p.msgs].reverse().slice(0, q.limit).map((m) => [m.id, m]));
					const m = p.msgs.find((y) => y.id === q);
					if (!m) throw erroDoDiscord(10008, 404);
					return m;
				},
			},
		};
		const doBot = async (x: any) => {
			if (p.falha) throw p.falha();
			checarPainel(`DM de ${nome}`, x, EMOJI);
			const m: any = { edit: async (y: any) => Object.assign(m.p, y) && m, delete: async () => void p.msgs.splice(p.msgs.indexOf(m), 1), id: novoId(), channelId: canalDaDm.id, author: { id: BOT_ID, bot: true }, createdTimestamp: Date.now(), components: x.components, attachments: new Collection(), p: x };
			p.msgs.push(m);
			if (p.perde) throw (p.perde = false, foraDoAr());
			return m;
		};
		p.user = usuario(id, nome, { send: doBot, createDM: async () => canalDaDm, canalDaDm });
		p.m = membro(g, id, []);
		pessoas.set(id, p);
		return p;
	}
	/** A pessoa escreve na DM do bot. `semEvento` = o bot estava desligado. */
	async function escrever(p: Pessoa, texto: string, imagens: string[] = [], semEvento = false) {
		const m: any = { id: novoId(), channelId: p.user.canalDaDm.id, channel: p.user.canalDaDm, author: p.user, client, content: texto, guildId: null, inGuild: () => false, createdTimestamp: Date.now(), components: [], attachments: new Collection(imagens.map((nome, k) => [String(k), { name: nome, url: `https://cdn.discordapp.com/attachments/1/2/${nome}`, size: arquivos[nome]?.length ?? 100, contentType: nome.endsWith('.pdf') ? 'application/pdf' : 'image/png' }])) };
		p.msgs.push(m);
		if (!semEvento) await D.aoMensagemNaDm(m);
		return m;
	}
	const recebidas = (p: Pessoa) => p.msgs.filter((m) => m.p).map((m) => textos(m.p));
	const ultima = (p: Pessoa) => recebidas(p).at(-1) ?? '';

	// ---------- Os sorteios ----------
	let n = 0;
	const novo = (mudar: any = {}) => {
		const id = `bbbb${String(++n).padStart(4, '0')}`;
		banco.criarSorteio({ id, guildId: g.id, titulo: 'Gift card de R$ 50', descricao: 'd', vencedores: 1, duracao: { valor: 1, unidade: 'horas' }, canalId: geral.id, cargosPermitidos: [], cargosDuplos: [], premio: { texto: 'CODIGO-SECRETO-123', porLinha: false, usadas: 0 }, status: 'ativo', participantes: {}, mensagemId: null, terminaEm: Date.now() + 9000 * HORA, ganhadores: [], entregas: {}, autorId: DONO, criadoEm: Date.now(), enviadoEm: Date.now(), encerradoEm: null, ...mudar });
		return id;
	};
	const ver = (id: string) => banco.obterSorteio(id);
	const encerrar = async (id: string, ...quem: Pessoa[]) => {
		banco.atualizarSorteio(id, (s: any) => Object.assign(s, { participantes: Object.fromEntries(quem.map((p) => [p.id, 1])), vencedores: Math.max(1, quem.length) }));
		await S.encerrarSorteio(id);
		return V.doSorteio(g.id, id);
	};
	const estado = (id: number) => V.verValidacao(id).estado;
	const rodar = async (ms = 0) => ((desvio += ms), await M.rodadaDaValidacao(client), await _filasVazias());
	const doCanal = () => C.canalDaAprovacao(g);
	const cartao = (id: number) => doCanal()?.mensagens.filter((m: any) => m.p && comoJson(m.p).includes(`**Validação:** \`#${id}\``)) ?? [];
	const lido = (id: number) => textos(cartao(id)[0].p);
	const rotulos = (id: number) => botoesDe(cartao(id)[0].p).map((b: any) => b.label);
	const idDoBotao = (id: number, acao: string) => botoesDe(cartao(id)[0].p).find((b: any) => b.custom_id.startsWith(`srtv:${acao}:`))?.custom_id;
	const tocar = (customId: string, quem: any = chefe, op: any = {}) => clicar(g, 'botao', customId, quem, op);
	const formulario = (acao: string, id: number, motivo: string, quem: any = chefe) => clicar(g, 'modal', `srtv:m:${acao}:${id}:${V.versaoDe(id)}`, quem, { campos: { motivo } });
	const tudo = () => [...doCanal()?.mensagens ?? [], ...logs.mensagens, ...geral.mensagens].map((m: any) => comoJson(m.p ?? m)).join('\n');
	const registros = async () => {
		await esperar(10);
		await _filasVazias();
		const t = logs.mensagens.map((m: any) => textos(m.p ?? m)).join('\n');
		return t as string;
	};

	// ---------- Sem o banco, nada sai ----------
	const [ana, bia, caio, davi, edu, fabi, gil, hugo, iris, joao] = ['Ana', 'Bia', 'Caio', 'Davi', 'Edu', 'Fabi', 'Gil', 'Hugo', 'Iris', 'Joao'].map(ganhador);
	S.iniciarSorteador(client);
	const s0 = novo();
	await encerrar(s0, ana);
	ok(ver(s0).aConcluir && !recebidas(ana).length, 'sem o banco da validação, o prêmio não sai e o sorteio tenta de novo');
	mod('sorteios/banco').abrir();
	S.iniciarSorteador(client);
	banco.atualizarSorteio(s0, (x: any) => (x.aConcluir.ate = 0));
	S.reprogramarSorteios();
	ok(await ate(() => !ver(s0).aConcluir), 'com o banco de volta, ele termina');


	// ---------- 1. O pedido na DM ----------
	const [v1] = V.doSorteio(g.id, s0);
	let t = ultima(ana);
	const falta = ['🎉 PARABÉNS! VOCÊ GANHOU!', 'Você foi o vencedor do sorteio', '**Prêmio:** Gift card de R$ 50', 'Antes de receber seu prêmio, precisamos confirmar se você cumpriu todos os requisitos do sorteio.', '📸 **Envie um print comprovando que você cumpriu o requisito solicitado.**', 'O print deverá mostrar claramente as informações necessárias para a validação.', 'aguarde a análise da administração', '⚠️ Seu prêmio somente será liberado após a aprovação.'].filter((x) => !t.includes(x));
	igual([falta, recebidas(ana).length, v1.estado], [[], 1, 'aguardando_prova'], 'a DM do ganhador tem tudo o que o documento pede, e vai uma vez');
	ok(!t.includes('CODIGO-SECRETO'), 'e o prêmio não vai junto');
	tela('dm-pedido', ana.msgs[0].p);
	igual(doCanal() ?? null, null, 'o canal só nasce quando tem o que aprovar');
	await rodar(9 * HORA);
	igual([recebidas(ana).length, estado(v1.id)], [1, 'aguardando_prova'], 'o relógio não repete a DM nem entrega nada');

	// ---------- 2. A prova ----------
	await escrever(comum as any && { ...ana, id: comum.id, user: { ...comum.user, bot: false, canalDaDm: ana.user.canalDaDm } } as any, 'oi');
	igual(recebidas(ana).length, 1, 'quem não ganhou nada não recebe resposta');
	await escrever(ana, 'eu cumpri tudo!');
	ok(/sem imagem não vale como comprovação/.test(ultima(ana)) && estado(v1.id) === 'aguardando_prova', 'texto sem imagem não vale', ultima(ana));
	await escrever(ana, 'sério');
	igual(recebidas(ana).length, 2, 'e a explicação não se repete a cada linha');
	desvio += 61_000;
	await escrever(ana, '', ['doc.pdf']);
	ok(/sem imagem não vale/.test(ultima(ana)), 'um PDF não é uma imagem');
	for (const [nome, erro] of [['falsa.png', /não é uma imagem/], ['grande.png', /passa de 8 MB/], ['sumiu.png', /não consegui baixar/i]] as const) {
		await escrever(ana, '', [nome]);
		ok(erro.test(ultima(ana)) && estado(v1.id) === 'aguardando_prova', `recusada: ${nome}`, ultima(ana));
	}
	igual([V.provasDe(v1.id).length, doCanal() ?? null], [0, null], 'nada disso foi guardado');
	// O administrador principal é outro, sem cargo nenhum
	await C.trocarPrincipal(g, chefe.id);
	const enviada = Date.now();
	await escrever(ana, 'aqui', ['um.png', 'dois.png']);
	ok(/PROVA RECEBIDA/.test(ultima(ana)), 'a imagem certa é aceita', ultima(ana));
	ok(await ate(() => cartao(v1.id).length === 1 && estado(v1.id) === 'aguardando_aprovacao'), 'e vai para o canal na hora');

	// ---------- 3. O canal e o cartão ----------
	const c = doCanal();
	igual(c.name, '🔎・aprovação-sorteios', 'o canal nasce sozinho, com o nome do documento');
	const veem = (m: any) => c.permissionsFor(m).has(P.ViewChannel);
	igual([chefe, adm, dono, doSorteio, comum, ana.m, g.roles.everyone].map(veem), [true, true, true, false, false, false, false], 'só a administração e o administrador principal veem');
	await rodar();
	const m1 = cartao(v1.id)[0];
	tela('cartao-prova', m1.p);
	t = lido(v1.id);
	igual(['🎁 VALIDAÇÃO DE GANHADOR — SORTEIO', `🏆 **Ganhador:** <@${ana.id}>`, `🆔 **Discord ID:** \`${ana.id}\``, '🎁 **Prêmio:** Gift card de R$ 50', `🎲 **ID do sorteio:** \`${s0}\``, `📅 **Data da vitória:** <t:${Math.floor(v1.ganhou / 1000)}:f>`, '📸 **PROVA ENVIADA** · 2 imagens', '🟡 **Status:** Aguardando aprovação administrativa.'].filter((x) => !t.includes(x)), [], 'o cartão tem tudo o que o documento pede');
	igual([m1.p.files.length, m1.p.files[0].attachment.equals(arquivos['um.png'])], [2, true], 'com as imagens');
	igual(rotulos(v1.id), ['APROVAR PROVA', 'REJEITAR PROVA', 'SOLICITAR NOVA PROVA'], 'e os três botões');
	igual(m1.p.allowedMentions, { users: [chefe.id] }, 'chama só o administrador principal');
	const provas = V.provasDe(v1.id);
	ok(provas.length === 2 && provas[0].em >= enviada && provas.every((p: any) => V.lerProva(p.arquivo)), 'as imagens ficam guardadas, com a hora');

	// ---------- 6. Quem pode aprovar ----------
	const versao1 = idDoBotao(v1.id, 'aprovar');
	for (const [nome, quem, motivo] of [['um administrador', adm, /só o administrador principal/i], ['o dono do servidor', dono, /só o administrador principal/i], ['quem cuida dos sorteios', doSorteio, /só a administração/i], ['o próprio ganhador', ana.m, /só a administração/i], ['um membro', comum, /só a administração/i]] as const)
		for (const acao of ['aprovar', 'rejeitar', 'outra']) {
			const r = await tocar(idDoBotao(v1.id, acao), quem);
			ok(!r.modal && motivo.test(textos(r.ultimo)), `${nome} não usa ${acao}`, textos(r.ultimo));
			if (acao !== 'aprovar') ok(motivo.test(textos((await formulario(acao, v1.id, 'x', quem)).ultimo)), `nem mandando o formulário de ${acao}`);
		}
	igual([estado(v1.id), V.passosDe(v1.id).length, tudo().includes('CODIGO-SECRETO')], ['aguardando_aprovacao', 2, false], 'nada mudou, e o prêmio não aparece em lugar nenhum');

	// ---------- 4. Rejeitar ----------
	let r = await tocar(idDoBotao(v1.id, 'rejeitar'));
	checarModal('Rejeitar', r.modal);
	igual(camposDoModal(r.modal), ['motivo'], 'rejeitar pede o motivo');
	const imagensDa1 = V.versaoDe(v1.id);
	r = await formulario('rejeitar', v1.id, 'O print não mostra o seu nome.');
	igual(estado(v1.id), 'rejeitada', 'rejeitada');
	t = ultima(ana);
	ok(['SUA PROVA PRECISA SER REVISADA!', 'A administração não conseguiu validar sua comprovação.', 'O print não mostra o seu nome.', 'Envie uma nova imagem seguindo as orientações para continuar.'].every((x) => t.includes(x)), 'o ganhador recebe o motivo e pode reenviar', t);
	tela('dm-rejeitada', ana.msgs.at(-1).p);
	t = lido(v1.id);
	ok(t.includes('Prova rejeitada') && t.includes(`<@${chefe.id}>`) && t.includes('O print não mostra o seu nome.') && cartao(v1.id).length === 1, 'o mesmo cartão mostra quem rejeitou e por quê', t);
	r = await tocar(versao1);
	ok(/já foi rejeitada/.test(textos(r.ultimo)) && estado(v1.id) === 'rejeitada', 'uma prova rejeitada não é aprovada depois', textos(r.ultimo));

	// ---------- Nova tentativa: o botão antigo não vale ----------
	await escrever(ana, '', ['tres.png']);
	ok(await ate(() => estado(v1.id) === 'aguardando_aprovacao'), 'a nova imagem volta para a aprovação');
	await rodar();
	ok(cartao(v1.id)[0].p.files.length === 1 && /tentativa 2/.test(lido(v1.id)) && V.provasDe(v1.id).length === imagensDa1 + 1, 'o cartão mostra a nova, e as antigas continuam guardadas');
	ok(c.mensagens.some((m: any) => comoJson(m.p).includes('nova prova') && JSON.stringify(m.p.allowedMentions) === JSON.stringify({ users: [chefe.id] })), 'e o administrador principal é chamado');
	igual(c.mensagens.length, 2, 'uma vez só');
	r = await tocar(versao1);
	ok(/chegou outra imagem/i.test(textos(r.ultimo)) && estado(v1.id) === 'aguardando_aprovacao', 'o botão da prova antiga não aprova a nova', textos(r.ultimo));

	// ---------- Solicitar nova prova ----------
	r = await tocar(idDoBotao(v1.id, 'outra'));
	checarModal('Nova prova', r.modal);
	await formulario('outra', v1.id, 'Mande a tela inteira.');
	ok(estado(v1.id) === 'nova_prova' && ultima(ana).includes('Mande a tela inteira.') && /Nova prova solicitada/.test(lido(v1.id)), 'nova prova pedida, com a orientação', ultima(ana));
	await escrever(ana, '', ['um.png']);
	ok(await ate(() => estado(v1.id) === 'aguardando_aprovacao'), 'chegou');
	await escrever(ana, 'mais uma', ['dois.png']);
	ok(/Juntei/.test(ultima(ana)) && V.verValidacao(v1.id).tentativa === 3, 'outra imagem durante a análise se junta à mesma tentativa', ultima(ana));
	await escrever(ana, '', ['um.png', 'dois.png', 'tres.png']);
	ok(/limite é 4/.test(ultima(ana)), 'até quatro imagens', ultima(ana));
	await rodar();

	// ---------- 5. Aprovar e entregar ----------
	const dms = recebidas(ana).length;
	const [a1, a2] = await Promise.all([tocar(idDoBotao(v1.id, 'aprovar')), tocar(idDoBotao(v1.id, 'aprovar'))]);
	igual([a1, a2].filter((x) => /Prêmio entregue/.test(textos(x.ultimo))).length, 1, 'de dois cliques juntos, um só aprova');
	igual(recebidas(ana).slice(dms).map((x) => (x.includes('CODIGO-SECRETO-123') ? 'prêmio' : x.includes('SUA PROVA FOI APROVADA!') && x.includes('Seu prêmio está sendo preparado para entrega!') ? 'aprovada' : x)), ['aprovada', 'prêmio'], 'primeiro a DM da aprovação, depois o prêmio, uma vez');
	igual([estado(v1.id), V.verValidacao(v1.id).quem, ver(s0).entregas[ana.id].ok, ver(s0).validando], ['entregue', chefe.id, true, undefined], 'e fica marcado como entregue, com quem aprovou');
	ok(/Prêmio entregue/.test(lido(v1.id)) && !rotulos(v1.id).length, 'o cartão termina sem botões', rotulos(v1.id));
	tela('cartao-entregue', cartao(v1.id)[0].p);
	tela('dm-aprovada', ana.msgs.at(-2).p);
	for (const [acao, b] of [['aprovar', versao1], ['tentar', `srtv:tentar:${v1.id}`], ['entregue', `srtv:entregue:${v1.id}`]]) {
		r = await tocar(b);
		ok(/já foi entregue/.test(textos(r.ultimo)), `depois de entregue, ${acao} não faz nada`, textos(r.ultimo));
	}
	await rodar(HORA);
	igual(recebidas(ana).length, dms + 2, 'e nada se repete');
	let reg = await registros();
	ok(['Prova recebida', 'Prova rejeitada', 'Nova prova solicitada', 'Prova aprovada', 'Prêmio de sorteio entregue'].every((x) => reg.includes(x)), 'os registros contam cada passo', reg.slice(0, 1500));
	ok(!tudo().includes('CODIGO-SECRETO'), 'sem o prêmio em nenhum canal');
	igual(V.passosDe(v1.id).map((p: any) => p.tipo), ['ganhou', 'prova', 'rejeitada', 'prova', 'nova_prova', 'prova', 'prova', 'aprovada', 'entregue'], 'e o histórico fica inteiro');

	// ---------- A validação de outro sorteio não serve ----------
	const g2 = criarServidor('770000000000000112', 'Outro servidor', chefe.id);
	const s2 = novo({ titulo: 'Assinatura', premio: null, requisitos: { ativo: true, titulo: 't', descricao: 'Siga a página.', link: 'https://exemplo.com/x', botao: 'b' }, entrou: { [bia.id]: 1_800_000_000_000 } });
	const [v2] = await encerrar(s2, bia);
	t = recebidas(bia)[0];
	ok(t.includes('Siga a página.') && comoJson(bia.msgs[0].p).includes('https://exemplo.com/x'), 'o pedido usa os requisitos daquele sorteio', t);
	r = await clicar(g2, 'botao', `srtv:aprovar:${v2.id}:0`, membro(g2, chefe.id, []));
	ok(/não achei/i.test(textos(r.ultimo)), 'de outro servidor, a validação não existe');
	r = await tocar(`srtv:aprovar:${v2.id}:0`);
	ok(/ainda não mandou a prova/.test(textos(r.ultimo)) && estado(v2.id) === 'aguardando_prova', 'sem prova, não dá para aprovar', textos(r.ultimo));

	// ---------- Pela equipe ----------
	await escrever(bia, '', ['um.png']);
	await rodar();
	ok(/Declarou ter cumprido/.test(lido(v2.id)), 'o cartão diz quando ela declarou ter cumprido');
	r = await tocar(idDoBotao(v2.id, 'aprovar'));
	igual([estado(v2.id), V.verValidacao(v2.id).metodo], ['aprovada', 'equipe'], 'sem um texto de prêmio, a equipe entrega');
	ok(/A equipe entrega/.test(textos(r.ultimo)) && /A equipe vai entregar o seu prêmio/.test(ultima(bia)), 'os dois ficam sabendo', ultima(bia));
	igual(rotulos(v2.id), ['Marcar como entregue'], 'o cartão pede para marcar');
	tela('cartao-equipe', cartao(v2.id)[0].p);
	await rodar(HORA);
	igual(estado(v2.id), 'aprovada', 'e não some sozinho');
	r = await tocar(`srtv:entregue:${v2.id}`, bia.m);
	ok(/só a administração/i.test(textos(r.ultimo)), 'o ganhador não marca');
	r = await tocar(`srtv:entregue:${v2.id}`, adm);
	igual(estado(v2.id), 'entregue', 'alguém da administração marca');

	// ---------- Do estoque da loja ----------
	const doDiario = (id: string, mudar: any = {}) => novo({ titulo: 'Sorteio do dia', diario: true, produto: { id, campoId: id, nome: 'Discord Nitro', doEstoque: true }, premio: { texto: 'A equipe já vai falar com você.', porLinha: false, usadas: 0 }, ...mudar });
	const s3 = doDiario('prod_n');
	const [v3] = await encerrar(s3, caio);
	await escrever(caio, '', ['um.png']);
	await rodar();
	ok(/1 unidade do estoque da loja/.test(lido(v3.id)), 'o cartão diz de onde sai o prêmio');
	await C.trocarPrincipal(g, DONO);
	loja.fora = true;
	r = await tocar(idDoBotao(v3.id, 'aprovar'), dono);
	ok(estado(v3.id) === 'erro_entrega' && /não chegou/.test(textos(r.ultimo)), 'a loja fora do ar: erro na entrega, e não entregue', textos(r.ultimo));
	igual([loja.linhas.length, rotulos(v3.id)], [1, ['Tentar de novo', 'Marcar como entregue']], 'nada saiu do estoque, e dá para tentar de novo');
	tela('cartao-erro', cartao(v3.id)[0].p);
	loja.fora = false;
	await rodar(9 * HORA);
	igual(loja.linhas.length, 1, 'o relógio nunca tira do estoque sozinho');
	r = await tocar(`srtv:tentar:${v3.id}`, adm);
	ok(/só o administrador principal/i.test(textos(r.ultimo)) && loja.linhas.length === 1, 'só o principal tenta de novo');
	r = await tocar(`srtv:tentar:${v3.id}`, dono);
	ok(estado(v3.id) === 'entregue' && !loja.linhas.length && comoJson(caio.msgs.at(-1).p).includes('NITRO-SEGREDO-1'), 'com a loja de volta, tentar de novo leva uma unidade do estoque para a DM', [estado(v3.id), textos(r.ultimo)]);
	ok(!tudo().includes('NITRO-SEGREDO') && !comoJson(r.ultimo).includes('NITRO-SEGREDO'), 'e a chave não aparece em mais nenhum lugar');
	loja.linhas = [{ id: 'stl_4', content: 'NITRO-SEGREDO-4' }];
	await C.trocarPrincipal(g, chefe.id);
	const [v4] = await encerrar(doDiario('prod_n'), davi);
	await escrever(davi, '', ['um.png']);
	await rodar();
	r = await tocar(idDoBotao(v4.id, 'aprovar'));
	ok(estado(v4.id) === 'aprovada' && loja.linhas.length === 1 && /não pode usar o \/entregar/.test(textos(r.ultimo)), 'quem aprova sem poder usar o /entregar não tira do estoque: vai para a equipe', textos(r.ultimo));
	await C.trocarPrincipal(g, DONO);
	loja.linhas = [];
	const s5 = doDiario('prod_n'), s6 = doDiario('prod_m');
	for (const [s, p, motivo] of [[s5, edu, /sem estoque/], [s6, fabi, /entrega manual/]] as const) {
		const [v] = await encerrar(s, p);
		await escrever(p, '', ['um.png']);
		await rodar();
		await tocar(idDoBotao(v.id, 'aprovar'), dono);
		ok(V.verValidacao(v.id).metodo === 'equipe' && motivo.test(lido(v.id)) && ultima(p).includes('A equipe já vai falar com você.'), 'sem como tirar do estoque, a equipe entrega, com o texto do diário', [lido(v.id), ultima(p)]);
	}
	// Não chegou na DM: volta para o estoque
	loja.linhas = [{ id: 'stl_9', content: 'NITRO-SEGREDO-9' }];
	const s7 = doDiario('prod_n');
	const [v7] = await encerrar(s7, gil);
	await escrever(gil, '', ['um.png']);
	await rodar();
	gil.falha = () => erroDoDiscord(50007, 403);
	r = await tocar(idDoBotao(v7.id, 'aprovar'), dono);
	igual([estado(v7.id), loja.linhas.map((l) => l.content)], ['erro_entrega', ['NITRO-SEGREDO-9']], 'DM fechada: não entregue, e a unidade volta ao estoque');
	gil.falha = undefined;
	r = await tocar(`srtv:tentar:${v7.id}`, dono);
	igual([estado(v7.id), loja.linhas.length], ['entregue', 0], 'com a DM aberta, tentar de novo entrega');

	// ---------- O bot caiu no meio ----------
	const s8 = novo({ premio: { texto: 'LINHA-1\nLINHA-2', porLinha: true, usadas: 0 } });
	const [v8, v8b] = (await encerrar(s8, hugo, iris)).sort((a: any) => (a.pessoa === hugo.id ? -1 : 1));
	for (const p of [hugo, iris]) await escrever(p, '', ['um.png']);
	await rodar();
	V.decidir(g, v8.id, 1, 'aprovada', DONO);
	hugo.perde = true;
	await rodar();
	const doisAvisos = () => recebidas(hugo).filter((x) => x.includes('APROVADA')).length;
	igual(doisAvisos(), 1, 'a DM saiu, mas a resposta do Discord se perdeu');
	await rodar(HORA);
	await rodar(HORA);
	igual([doisAvisos(), recebidas(hugo).filter((x) => /LINHA-\d/.test(x)).length, estado(v8.id)], [1, 1, 'entregue'], 'ao voltar, acho a DM em vez de repetir, e o prêmio sai uma vez');
	V.decidir(g, v8b.id, 1, 'aprovada', DONO);
	iris.falha = foraDoAr;
	await rodar();
	igual(estado(v8b.id), 'aprovada', 'uma queda do Discord não vira erro: tento de novo');
	iris.falha = undefined;
	await rodar(HORA);
	await rodar(HORA);
	const linhas = [hugo, iris].map((p) => /LINHA-\d/.exec(recebidas(p).join('\n'))?.[0]);
	igual([[...linhas].sort(), estado(v8b.id)], [['LINHA-1', 'LINHA-2'], 'entregue'], 'cada um recebeu uma linha diferente');

	// Aprovada, e o bot caiu antes de tirar do estoque: quem decide é a equipe
	loja.linhas = [{ id: 'stl_5', content: 'NITRO-SEGREDO-5' }];
	const teo = ganhador('Teo');
	const [v5] = await encerrar(doDiario('prod_n'), teo);
	await escrever(teo, '', ['um.png']);
	await rodar();
	V.decidir(g, v5.id, 1, 'aprovada', DONO);
	await rodar(HORA);
	igual([estado(v5.id), loja.linhas.length], ['erro_entrega', 1], 'o relógio não tira do estoque no lugar de quem aprovou');

	// ---------- Só a aprovação de verdade libera ----------
	const s9 = novo();
	const [v9] = await encerrar(s9, joao);
	await escrever(joao, '', ['um.png']);
	for (const [nome, sql] of [['sem quem aprovou', "UPDATE validacoes SET estado = 'aprovada', quem = NULL WHERE id = ?"], ['aprovada pelo próprio ganhador', "UPDATE validacoes SET estado = 'aprovada', quem = pessoa WHERE id = ?"]]) {
		B.rodar(sql, v9.id);
		await rodar(HORA);
		ok(!recebidas(joao).join().includes('CODIGO-SECRETO'), `${nome}: nada sai`);
	}
	B.rodar("UPDATE validacoes SET estado = 'aguardando_aprovacao', quem = NULL WHERE id = ?", v9.id);
	await C.trocarPrincipal(g, joao.id);
	await rodar();
	r = await tocar(`srtv:aprovar:${v9.id}:1`, joao.m);
	ok(/ninguém aprova a própria prova/.test(textos(r.ultimo)) && estado(v9.id) === 'aguardando_aprovacao', 'o administrador principal que ganhou não aprova a própria prova', textos(r.ultimo));
	await C.trocarPrincipal(g, chefe.id);

	// ---------- Apagar o sorteio ----------
	r = await clicar(g, 'botao', `srt:apagar:${s9}`, dono, { efemera: true });
	ok(/ainda espera/.test(textos(r.ultimo)), 'apagar avisa que alguém espera', textos(r.ultimo));
	await clicar(g, 'botao', `srt:apagar-sim:${s9}`, dono, { efemera: true });
	await rodar();
	r = await tocar(`srtv:aprovar:${v9.id}:1`);
	ok(estado(v9.id) === 'cancelada' && /foi cancelada/.test(textos(r.ultimo)) && !recebidas(joao).join().includes('CODIGO-SECRETO'), 'apagado, a validação é cancelada e nada sai');

	// ---------- Prazo ----------
	const kaka = ganhador('Kaka'), lia = ganhador('Lia'), mel = ganhador('Mel');
	const s10 = novo();
	const [v10] = await encerrar(s10, kaka);
	igual(Math.round((v10.prazo - v10.ganhou) / HORA), 72, 'o prazo padrão é de 72 horas');
	await rodar(71 * HORA);
	igual(estado(v10.id), 'aguardando_prova', 'antes do prazo, espera');
	await rodar(2 * HORA);
	ok(estado(v10.id) === 'prazo' && /O PRAZO TERMINOU/.test(ultima(kaka)), 'venceu: o ganhador fica sabendo');
	await escrever(kaka, '', ['um.png']);
	ok(estado(v10.id) === 'prazo' && /PRAZO TERMINOU/.test(ultima(kaka)), 'uma imagem depois do prazo não vale');
	r = await formulario('outra', v10.id, 'Pode mandar até amanhã.');
	igual(estado(v10.id), 'nova_prova', 'a administração pode reabrir');

	// ---------- Reenvio desligado ----------
	CFG.mudarConfig(g.id, (c: any) => (c.reenvio = false));
	await escrever(kaka, '', ['um.png']);
	await rodar();
	await formulario('rejeitar', v10.id, 'Não vale.');
	ok(/avisa por aqui se você puder enviar/.test(ultima(kaka)), 'sem reenvio, a DM não pede outra imagem', ultima(kaka));
	desvio += 61_000;
	await escrever(kaka, '', ['dois.png']);
	igual([estado(v10.id), /no momento não posso receber outra/.test(ultima(kaka))], ['rejeitada', true], 'e a imagem não é aceita');
	CFG.mudarConfig(g.id, (c: any) => (c.reenvio = true));

	// ---------- Dois prêmios esperando ----------
	const [v11] = await encerrar(novo({ titulo: 'Prêmio A' }), lia);
	const [v12] = await encerrar(novo({ titulo: 'Prêmio B' }), lia);
	const comImagem = await escrever(lia, '', ['tres.png']);
	const menu = JSON.parse(comoJson(lia.msgs.at(-1).p))[0].components.flatMap((x: any) => x.components ?? []).find((x: any) => x.options);
	igual([menu.custom_id, menu.options.map((o: any) => o.label)], [`srtvdm:escolher:${comImagem.id}`, ['Prêmio A', 'Prêmio B']], 'com dois prêmios, pergunto de qual é');
	tela('dm-escolher', lia.msgs.at(-1).p);
	igual([estado(v11.id), estado(v12.id)], ['aguardando_prova', 'aguardando_prova'], 'sem escolher sozinho');
	client.users.fetch = ((antes) => async (id: string) => pessoas.get(id)?.user ?? antes(id))(client.users.fetch);
	const escolher = (p: Pessoa, qual: number, id = comImagem.id) => clicar(g, 'lista', `srtvdm:escolher:${id}`, { user: p.user, id: p.id }, { dm: true, values: [String(qual)] });
	r = await escolher(kaka, v12.id);
	ok(estado(v12.id) === 'aguardando_prova', 'outra pessoa não escolhe por ela');
	r = await escolher(lia, v12.id);
	igual([estado(v11.id), ['prova_recebida', 'aguardando_aprovacao'].includes(estado(v12.id))], ['aguardando_prova', true], 'a imagem vai para o prêmio escolhido');
	r = await escolher(lia, v11.id, '123');
	ok(/envie de novo/.test(textos(r.ultimo)) && estado(v11.id) === 'aguardando_prova', 'se a imagem sumiu, peço de novo');

	// ---------- DM fechada, e a imagem que chegou com o bot desligado ----------
	mel.falha = () => erroDoDiscord(50007, 403);
	const [v13] = await encerrar(novo(), mel);
	igual([V.ultimoAviso(v13.id).estado, estado(v13.id)], ['falhou', 'aguardando_prova'], 'DM fechada: a validação continua aberta');
	ok(/Ganhador sem DM/.test(await registros()), 'e a equipe fica sabendo');
	mel.falha = undefined;
	desvio += 1000;
	await escrever(mel, 'desculpa', ['dois.png'], true);
	M.iniciarValidacao(client);
	ok(await ate(() => estado(v13.id) === 'aguardando_aprovacao'), 'ao ligar, acho a imagem que chegou com o bot desligado', estado(v13.id));
	M.pararValidacao();
	igual([B.problema() !== null, (await tocar(`srtv:ver:${v13.id}`, adm)).erro], [true, ''], 'desligado, o painel abre o banco de novo sem erro');

	// ---------- O cartão apagado, e outro canal ----------
	const antigo = cartao(v13.id)[0];
	c.mensagens.splice(c.mensagens.indexOf(antigo), 1);
	await C.aoApagarValidacoes(g, c.id, [antigo.id]);
	igual(cartao(v13.id).length, 1, 'apagaram o cartão: ele volta');
	const aberto = canal(g, novoId(), 'aberto', ChannelType.GuildText);
	ok(/não vou postar ali ainda/.test(C.definirCanal(g, aberto.id)), 'um canal que os membros veem é recusado');
	await rodar();
	igual(aberto.mensagens.length, 0, 'e nada vai para ele');
	const outro = canal(g, novoId(), 'outro', ChannelType.GuildText);
	outro.permissionOverwrites.cache.set(g.id, { id: g.id, type: 0, allow: new (require('discord.js').PermissionsBitField)(0n), deny: new (require('discord.js').PermissionsBitField)(P.ViewChannel) });
	C.definirCanal(g, outro.id);
	await rodar();
	ok(outro.mensagens.some((m: any) => comoJson(m.p).includes(`\`#${v13.id}\``)) && !c.mensagens.some((m: any) => comoJson(m.p).includes(`**Validação:** \`#${v13.id}\``)), 'trocar o canal leva o que está em aberto');
	c.mensagens.push(...[]);

	// ---------- Sem print ----------
	const nina = ganhador('Nina');
	const [v14] = await encerrar(novo({ prova: { pedir: false, texto: '' } }), nina);
	ok(estado(v14.id) === 'aguardando_aprovacao' && /não precisa enviar nada/.test(ultima(nina)), 'um sorteio sem print ainda espera a aprovação');
	await rodar();
	igual(rotulos(v14.id), ['APROVAR PRÊMIO', 'REJEITAR PROVA', 'PEDIR UMA PROVA'], 'com os botões certos');
	igual(botoesDe(cartao(v14.id)[0].p).map((b: any) => !!b.disabled), [false, true, false], 'sem prova, não há o que rejeitar');
	await rodar(HORA);
	ok(!recebidas(nina).join().includes('CODIGO-SECRETO'), 'nada sai sozinho');
	await tocar(idDoBotao(v14.id, 'aprovar'));
	ok(estado(v14.id) === 'entregue' && recebidas(nina).join().includes('CODIGO-SECRETO'), 'aprovado, sai');

	// ---------- Sortear outro, e o prêmio de antes da validação ----------
	const s15 = novo();
	const otto = ganhador('Otto'), pam = ganhador('Pam');
	await encerrar(s15, otto);
	banco.atualizarSorteio(s15, (x: any) => (x.participantes[pam.id] = 1));
	await S.sortearOutro(s15, g);
	igual(V.doSorteio(g.id, s15).map((v: any) => [v.pessoa, v.estado]), [[otto.id, 'aguardando_prova'], [pam.id, 'aguardando_prova']], 'o novo ganhador passa pela mesma validação');
	const s16 = novo({ status: 'encerrado', encerradoEm: Date.now(), terminaEm: Date.now(), ganhadores: [otto.id, pam.id], entregas: { [otto.id]: { ok: true }, [pam.id]: { ok: false, motivo: 'DM fechada' } } });
	r = await clicar(g, 'botao', `srt:ver:${s16}`, dono, { efemera: true });
	ok(idsDe(r.ultimo).includes(`srt:validar:${s16}`) && !comoJson(r.ultimo).includes('reentregar'), 'um prêmio antigo que não chegou não é mais reenviado direto', idsDe(r.ultimo));
	r = await clicar(g, 'botao', `srt:validar:${s16}`, dono, { efemera: true });
	igual(V.doSorteio(g.id, s16).map((v: any) => v.pessoa), [pam.id], 'ele passa pela validação, e quem já recebeu não');
	tela('sorteio-encerrado', r.ultimo);

	// Um sorteio que acabou antes da atualização, com o prêmio pela metade
	const s17 = novo({ status: 'encerrado', encerradoEm: Date.now(), terminaEm: Date.now(), ganhadores: [otto.id, pam.id], entregas: { [otto.id]: { ok: true } }, aConcluir: { anunciar: null, outro: false, vezes: 0, ate: 0 } });
	S.reprogramarSorteios();
	ok(await ate(() => !ver(s17).aConcluir), 'ele termina');
	igual(V.doSorteio(g.id, s17).map((v: any) => v.pessoa), [pam.id], 'só quem ainda não recebeu passa pela validação');

	// ---------- Um administrador que ganhou ----------
	const sol = ganhador('Sol');
	sol.m = membro(g, sol.id, [cAdm]);
	sol.m.user = sol.user;
	const [v18] = await encerrar(novo({ premio: null }), sol);
	await escrever(sol, '', ['um.png']);
	await rodar();
	const doV18 = () => outro.mensagens.find((m: any) => comoJson(m.p).includes(`**Validação:** \`#${v18.id}\``));
	await tocar(botoesDe(doV18().p)[0].custom_id);
	r = await tocar(`srtv:entregue:${v18.id}`, sol.m);
	ok(/outra pessoa da administração marca/.test(textos(r.ultimo)) && estado(v18.id) === 'aprovada', 'um administrador que ganhou não marca o próprio prêmio', textos(r.ultimo));

	// ---------- 9. O painel ----------
	r = await tocar('srtv:inicio', dono, { efemera: true });
	tela('validacao-painel', r.ultimo);
	ok(textos(r.ultimo).includes(`<@${chefe.id}>`), 'o painel mostra o administrador principal');
	r = await tocar('srtv:inicio', doSorteio, { efemera: true });
	ok(/só a administração/i.test(textos(r.ultimo)), 'e só a administração abre');
	r = await clicar(g, 'usuarios', 'srtv:principal', adm, { efemera: true, values: [adm.id] });
	igual(CFG.lerConfig(g.id).principal, chefe.id, 'um administrador comum não se põe como principal');
	for (const [id, motivo] of [[BOT_ID, /bot/i], ['123456789012345678', /não está no servidor/]] as const) ok(motivo.test(textos((await clicar(g, 'usuarios', 'srtv:principal', dono, { efemera: true, values: [id] })).ultimo)), 'nem um bot nem quem está fora');
	await clicar(g, 'usuarios', 'srtv:principal', chefe, { efemera: true, values: [adm.id] });
	igual(CFG.lerConfig(g.id).principal, adm.id, 'o principal passa para outra pessoa');
	r = await tocar('srtv:ajustes', dono, { efemera: true });
	checarModal('Ajustes', r.modal);
	await clicar(g, 'modal', 'srtv:m:ajustes', dono, { efemera: true, campos: { prazo: '999', reenvio: true, pedido: '' } });
	igual(CFG.lerConfig(g.id).prazoHoras, 72, 'prazo fora do limite: nada muda');
	await clicar(g, 'modal', 'srtv:m:ajustes', dono, { efemera: true, campos: { prazo: '0', reenvio: false, pedido: 'Mostre o seu perfil.' } });
	igual([CFG.lerConfig(g.id).prazoHoras, CFG.lerConfig(g.id).reenvio, CFG.lerConfig(g.id).pedido], [0, false, 'Mostre o seu perfil.'], 'ajustes salvos');
	const rui = ganhador('Rui');
	const [v17] = await encerrar(novo(), rui);
	ok(v17.prazo === null && recebidas(rui)[0].includes('Mostre o seu perfil.'), 'sem prazo, e com o pedido padrão');
	for (const f of ['pendentes', 'analise', 'aprovadas', 'rejeitadas', 'encerradas', 'todas']) {
		r = await clicar(g, 'lista', 'srtv:filtro', dono, { efemera: true, values: [f] });
		tela(`validacao-lista-${f}`, r.ultimo);
	}
	r = await tocar('srtv:lista:todas:1', dono, { efemera: true });
	ok(/página 2 de/.test(textos(r.ultimo)), 'as listas têm páginas');
	r = await clicar(g, 'lista', 'srtv:abrir', dono, { efemera: true, values: [String(v1.id)] });
	tela('validacao-detalhe', r.ultimo);
	t = textos(r.ultimo);
	ok(['Rejeitada por', 'O print não mostra o seu nome.', 'Nova prova pedida por', 'Aprovada por', 'Prêmio entregue', '**Imagens guardadas:** 5 em 3 tentativas'].every((x) => t.includes(x)), 'o histórico de uma validação está todo lá', t);
	r = await tocar(`srtv:imagens:${v1.id}:1`, adm, { efemera: true });
	ok(r.ultimo.files.length === 2 && botoesDe(r.ultimo).length === 3, 'as imagens de cada tentativa podem ser vistas', botoesDe(r.ultimo).length);
	const antesDeAvisar = recebidas(rui).length;
	r = await tocar(`srtv:avisar:${v17.id}`, adm, { efemera: true });
	igual(recebidas(rui).length, antesDeAvisar + 1, 'avisar de novo repete o pedido');
	// Nada do que foi feito aqui deixou um prêmio num canal
	ok(!/CODIGO-SECRETO|NITRO-SEGREDO|LINHA-\d/.test(tudo() + outro.mensagens.map((m: any) => comoJson(m.p)).join()), 'nenhum prêmio em canal nenhum');
}, { errosEsperados: /não consegui abrir a validação dos ganhadores/ });
