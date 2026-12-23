/* Tickets e IA: o que acontece quando o Discord ou a loja não respondem, dois cliques seguidos e formulários com erro. */
import { ChannelType } from 'discord.js';
import {
	DONO,
	OUTRO,
	SRC,
	ate,
	campoDoModal,
	checarPainel,
	canal,
	cargo,
	clicar,
	client,
	conferir,
	criarServidor,
	dms,
	efemera,
	erroDoDiscord,
	escrever,
	esperar,
	falharVezes,
	foraDoAr,
	idsDe,
	igual,
	membro,
	novoId,
	ok,
	textos,
	usuario,
} from './apoio/discord';

const { opcaoPadrao, painelPadrao, lerTickets, salvarTickets } = require(`${SRC}/tickets/dados`);
const { conferirTickets, fecharTicket } = require(`${SRC}/tickets/atendimento`);
const { definirCanalDoPainel } = require(`${SRC}/tickets/comando`);
const { enviarPainel } = require(`${SRC}/tickets/paineis`);
const { _mudarEsperas: _mudarEsperasDaIa } = require(`${SRC}/tickets/eventos`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);
const { naVez } = require(`${SRC}/ia/comum`);
const { lerIa, salvarIa } = require(`${SRC}/ia/dados`);
const { _reiniciarGroq } = require(`${SRC}/ia/groq`);
const { conectar } = require(`${SRC}/ia/provedor`);
const { atualizarBase, baseDoSite } = require(`${SRC}/ia/conhecimento`);
const { conectarLoja, esquecerLoja } = require(`${SRC}/loja/ereemby`);

const HORA = 3_600_000;
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

conferir('tickets', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('710000000000000001', 'Loja de teste', DONO);
	const equipe = cargo(g, novoId(), 'Suporte', 5, 0n);
	const cliente = membro(g, OUTRO, []);
	usuario('600000000000000021', 'Ana');
	usuario('600000000000000022', 'Beto');
	const ana = membro(g, '600000000000000021', [equipe]);
	const beto = membro(g, '600000000000000022', [equipe]);
	const canalPainel = canal(g, novoId(), 'abrir-ticket', ChannelType.GuildText);
	const canalNovo = canal(g, novoId(), 'suporte', ChannelType.GuildText);
	const avaliacoes = canal(g, novoId(), 'avaliacoes', ChannelType.GuildText);
	const pergunta = { id: 'q1', titulo: 'O que houve?', dica: '', longo: true, obrigatorio: true };
	const opcao = { ...opcaoPadrao('Compra'), id: 'o1', cargos: [equipe.id], perguntas: [pergunta], categoriaId: null };
	const painel = { ...painelPadrao('p1'), canalId: canalPainel.id, opcoes: [opcao] };
	const d = lerTickets(g.id);
	d.paineis = [painel];
	d.config.avaliacoesId = avaliacoes.id;
	d.config.fecharInativo = 24;
	d.config.limitePorPessoa = 10;
	d.config.espera = 0;
	salvarTickets(g.id, d);
	const dados = () => lerTickets(g.id);

	const abrir = async () => {
		const antes = new Set(Object.keys(dados().abertos));
		await clicar(g, 'modal', 'tkt:form:p1:o1', cliente, { channelId: canalPainel.id, campos: { q1: 'não recebi' } });
		const id = Object.keys(dados().abertos).find((x) => !antes.has(x))!;
		return g.channels.cache.get(id);
	};

	// ---------- Fechar sem perder a conversa ----------
	{
		const c = await abrir();
		await escrever(c, cliente, 'meu pedido não chegou', { semEvento: true });
		const quantas = c.mensagens.length;
		c.falharLeitura = foraDoAr;
		let r = await clicar(g, 'botao', 'tkt:fecharsim', cliente, { channelId: c.id });
		ok(dados().abertos[c.id] && !dados().fechados.length, 'fechar com o Discord fora do ar: o ticket continua aberto');
		ok(/não fechei o ticket.*tente de novo/i.test(textos(r.ultimo)), 'e a pessoa fica sabendo', textos(r.ultimo));
		igual(c.mensagens.length, quantas, 'nada é escrito no ticket');
		igual(dms.length, 0, 'e nenhuma DM sai');

		// Uma falha curta não atrapalha
		c.falharLeitura = falharVezes(1, foraDoAr);
		// Dois cliques ao mesmo tempo: fecha uma vez só
		const [a, b] = await Promise.all([clicar(g, 'botao', 'tkt:fecharsim', cliente, { channelId: c.id }), clicar(g, 'botao', 'tkt:fecharsim', cliente, { channelId: c.id })]);
		igual(dados().fechados.length, 1, 'dois cliques em fechar: um fechamento');
		igual(dms.map((x) => /encerrado/.test(textos(x.p))), [true, false], 'o resumo e o pedido de avaliação saem uma vez');
		ok([a, b].some((x) => /já (está fechando|foi fechado)/.test(textos(x.ultimo))), 'o segundo clique explica');
		ok(dms[0].p.files?.length === 1, 'a DM leva o transcript');
	}

	// Sem permissão de ler o histórico, esperar não adianta: fecha sem o transcript
	{
		const c = await abrir();
		dms.length = 0;
		c.falharLeitura = erroDoDiscord(50001, 403);
		igual(await fecharTicket(g, c.id, { porId: ana.id, porNome: 'Ana', motivo: '' }), null, 'sem permissão de ler: fecha mesmo assim');
		ok(!dados().abertos[c.id] && !dms[0].p.files?.length, 'e a DM vai sem o arquivo');
		igual(await fecharTicket(g, c.id, { porId: ana.id, porNome: 'Ana', motivo: '' }), 'ele já foi fechado', 'fechar de novo diz que já foi');
	}

	// ---------- Assumir ----------
	{
		const c = await abrir();
		await clicar(g, 'botao', 'tkt:g:assumir', ana, { channelId: c.id, efemera: true });
		igual(dados().abertos[c.id].assumidoPor, ana.id, 'a Ana assume');
		const r = await clicar(g, 'botao', 'tkt:g:assumir', beto, { channelId: c.id, efemera: true });
		igual(dados().abertos[c.id].assumidoPor, ana.id, 'o painel antigo do Beto não tira o ticket da Ana');
		ok(new RegExp(`<@${ana.id}> já está atendendo`).test(textos(r.ultimo)), 'e explica');

		// O transcript que não deu para ler não vira um arquivo vazio
		c.falharLeitura = foraDoAr;
		const t = await clicar(g, 'botao', 'tkt:g:transcript', ana, { channelId: c.id, efemera: true });
		ok(/não consegui ler a conversa/i.test(textos(t.ultimo)) && !t.followUps.length, 'transcript com o Discord fora do ar: avisa');
		c.falharLeitura = undefined;
	}

	// ---------- /close_all_tickets ----------
	{
		const dono = membro(g, DONO, []);
		const comando = (quem: any, opcoes: any = {}, op: any = {}) => clicar(g, 'comando', 'close_all_tickets', quem, { commandName: 'close_all_tickets', opcoes, ...op });
		const confirmar = (quem: any, op: any = {}) => clicar(g, 'botao', 'tkf:sim', quem, { efemera: true, ...op });
		const abertos = () => Object.keys(dados().abertos);
		await Promise.all(abertos().map((id) => fecharTicket(g, id, { porId: ana.id, porNome: 'Ana', motivo: '' })));
		ok(/nenhum ticket aberto/.test(textos((await comando(dono)).ultimo)), 'sem tickets: avisa');

		const [c1, c2] = [await abrir(), await abrir(), await abrir()];
		await clicar(g, 'botao', 'tkt:g:assumir', ana, { channelId: c2.id, efemera: true });
		for (const quem of [ana, cliente]) {
			ok(/Só administradores/.test(textos((await comando(quem)).ultimo)), 'a equipe e o cliente não usam o comando');
			ok(/Só administradores/.test(textos((await confirmar(quem)).ultimo)) && abertos().length === 3, 'nem o botão');
		}
		ok(/confirmação venceu/.test(textos((await confirmar(dono)).ultimo)) && abertos().length === 3, 'sem usar o comando antes, o botão não fecha nada');
		let r = await comando(dono, { motivo: 'Manutenção' });
		checarPainel('confirmação', r.ultimo, { emojiDoUsuario: true });
		ok(efemera(r.ultimo) && /Fechar os 3 tickets abertos/.test(textos(r.ultimo)) && /1 deles está sendo atendido/.test(textos(r.ultimo)) && /Manutenção/.test(textos(r.ultimo)) && abertos().length === 3, 'só pergunta, e não fecha', textos(r.ultimo));
		await clicar(g, 'botao', 'tkf:nao', dono, { efemera: true });
		await confirmar(dono);
		igual(abertos().length, 3, 'desistiu: continuam abertos');

		// Um que o Discord não deixa ler agora, e outro aberto depois da confirmação
		await comando(dono, { motivo: 'Manutenção' });
		const c4 = await abrir();
		c2.falharLeitura = foraDoAr;
		dms.length = 0;
		const antes = dados().fechados.length;
		const [x, y] = await Promise.all([confirmar(dono, { channelId: c1.id }), confirmar(dono)]);
		r = [x, y].find((z) => /fechados\./.test(textos(z.ultimo)));
		igual(abertos().sort(), [c2.id, c4.id].sort(), 'fecha os que apareceram na confirmação, e segue quando um falha');
		ok(r && /2 tickets fechados/.test(textos(r.ultimo)) && /1 continua aberto/.test(textos(r.ultimo)) && textos(r.ultimo).includes(c2.id), 'e conta o que aconteceu', [x, y].map((z) => textos(z.ultimo)));
		igual(dados().fechados.slice(antes).map((f: any) => [f.motivo, f.fechadoPor]), [['Manutenção', DONO], ['Manutenção', DONO]], 'com o motivo e quem fechou');
		igual(dados().fechados.at(-1).numero, dados().fechados.slice(antes).map((f: any) => f.numero).sort((a: number, b: number) => a - b)[0], 'o canal em que a pessoa está fica por último');
		igual(dms.filter((m) => m.p.files?.length).length, 2, 'cada cliente recebe o transcript');
		c2.falharLeitura = undefined;
		await comando(dono);
		await confirmar(dono);
		igual([abertos().length, dados().fechados.at(-1).motivo], [0, 'Encerramento de todos os tickets'], 'de novo: fecha o que faltava');
	}

	// ---------- A verificação dos tickets parados ----------
	{
		const ruim = await abrir();
		const bom = await abrir();
		const agora = Date.now();
		const e = dados();
		for (const c of [ruim, bom]) Object.assign(e.abertos[c.id], { ultimaDaEquipe: agora - 30 * HORA, ultimaDoCliente: agora - 31 * HORA, avisadoInativo: true });
		salvarTickets(g.id, e);
		Object.defineProperty(ruim, 'send', { value: () => { throw new Error('quebrou'); } });
		await conferirTickets(client, agora);
		ok(!dados().abertos[bom.id], 'um ticket com problema não impede o próximo de fechar');
	}

	// ---------- O formulário com erro ----------
	{
		const r = await clicar(g, 'modal', 'tkt:form:p1:o1', cliente, { channelId: canalPainel.id, campos: { q1: '' } });
		ok(/responda/i.test(textos(r.ultimo)) && idsDe(r.ultimo).includes('tkt:abrir:p1:o1'), 'faltou uma resposta: tem o botão Corrigir', textos(r.ultimo));
		const e = dados();
		e.paineis[0].opcoes[0].perguntas.push({ id: 'q2', titulo: 'Pedido', dica: '', longo: false, obrigatorio: false });
		salvarTickets(g.id, e);
		await clicar(g, 'modal', 'tkt:form:p1:o1', cliente, { channelId: canalPainel.id, campos: { q1: '', q2: 'KIRO-123' } });
		let m = await clicar(g, 'botao', 'tkt:abrir:p1:o1', cliente, { channelId: canalPainel.id });
		igual(campoDoModal(m.modal, 'q2'), 'KIRO-123', 'Corrigir: o que foi escrito volta no formulário');
		m = await clicar(g, 'botao', 'tkt:abrir:p1:o1', cliente, { channelId: canalPainel.id });
		igual(campoDoModal(m.modal, 'q2'), undefined, 'e só uma vez');
	}

	// ---------- O painel no canal ----------
	{
		canalPainel.mensagens.length = 0;
		canalPainel.demorarEnvio = 20;
		await Promise.all([enviarPainel(g, 'p1'), enviarPainel(g, 'p1'), enviarPainel(g, 'p1')]);
		igual(canalPainel.mensagens.length, 1, 'três cliques em enviar: um painel só no canal');
		canalPainel.demorarEnvio = 0;
		const original = canalPainel.mensagens[0].id;

		canalNovo.falharEnvio = erroDoDiscord(50013, 403);
		const texto = await definirCanalDoPainel(g, 'p1', canalNovo.id);
		ok(/continua em/.test(texto), 'mudar para um canal que recusa: avisa', texto);
		igual([dados().paineis[0].canalId, dados().paineis[0].mensagemId, canalPainel.mensagens.length], [canalPainel.id, original, 1], 'e o painel antigo continua no lugar');

		canalNovo.falharEnvio = undefined;
		ok(/mudou para/.test(await definirCanalDoPainel(g, 'p1', canalNovo.id)), 'mudar de canal');
		igual([canalPainel.mensagens.length, canalNovo.mensagens.length, dados().paineis[0].mensagemId], [0, 1, canalNovo.mensagens[0]?.id], 'o novo chega antes de o antigo sair');
	}

	// ---------- A avaliação ----------
	{
		const { numero } = dados().fechados.at(-1);
		avaliacoes.demorarEnvio = 20;
		await clicar(g, 'botao', `tktdm:nota:${g.id}:${numero}:5`, cliente, { dm: true });
		igual(avaliacoes.mensagens.length, 1, 'a nota sai no canal das avaliações');
		avaliacoes.falharEdicao = foraDoAr;
		await clicar(g, 'modal', `tktdm:mc:${g.id}:${numero}`, cliente, { dm: true, campos: { comentario: 'ótimo' } });
		igual(avaliacoes.mensagens.length, 1, 'o comentário com o Discord fora do ar não posta a avaliação de novo');
	}

	// ---------- A IA não conseguiu ler o ticket ----------
	{
		const pedidos: any[] = [];
		_reiniciarGroq(async (url: any, init: any) => {
			if (/\/models$/.test(String(url))) return json({ data: [{ id: 'openai/gpt-oss-120b', active: true }] });
			pedidos.push(JSON.parse(init.body));
			return json({ choices: [{ message: { content: JSON.stringify({ acao: 'responder', mensagem: 'Já vou ver isso!', motivo: 'nenhum' }) }, finish_reason: 'stop' }] });
		});
		await conectar('groq', 'gsk_chave_de_teste_nao_real_0123456789');
		const c = lerIa(g.id);
		c.ligada = true;
		salvarIa(g.id, c);
		const e = dados();
		Object.assign(e.paineis[0].opcoes[0], { ia: true, perguntas: [] });
		salvarTickets(g.id, e);
		_mudarEsperasDaIa(5, 10);
		await clicar(g, 'botao', 'tkt:abrir:p1:o1', cliente, { channelId: canalNovo.id });
		const t = Object.values(dados().abertos).at(-1) as any;
		const canalDoTicket = g.channels.cache.get(t.canalId);
		ok(t.ia.ligada, 'o ticket abre com a IA atendendo');
		canalDoTicket.falharLeitura = falharVezes(1, foraDoAr);
		await escrever(canalDoTicket, cliente, 'cadê o meu pedido?');
		ok(await ate(() => canalDoTicket.mensagens.some((m: any) => /Já vou ver isso/.test(m.p?.content ?? '')), 3000), 'a primeira leitura falhou: a IA tenta de novo e responde');
		igual(pedidos.length, 1, 'com um pedido só');
	}

	// ---------- A fila da IA ----------
	{
		let agora = 0;
		let pico = 0;
		const tarefa = () =>
			naVez(async () => {
				pico = Math.max(pico, ++agora);
				await esperar(1);
				agora--;
			});
		const rodada = Array.from({ length: 12 }, tarefa);
		// Quem chega bem na hora em que uma vaga é passada não entra na frente
		for (let k = 0; k < 12; k++) {
			await esperar(1);
			rodada.push(tarefa());
		}
		await Promise.all(rodada);
		igual([pico, agora], [2, 0], 'nunca mais de 2 pedidos à IA ao mesmo tempo');
	}

	// ---------- A base do site com a loja fora do ar ----------
	{
		let fora = false;
		globalThis.fetch = (async (url: any) => {
			const u = new URL(String(url));
			if (u.hostname !== 'api.ereemby.app') return new Response('<html><title>Loja</title><body><p>Perguntas frequentes: a entrega é na hora, pelo site.</p></body></html>', { headers: { 'content-type': 'text/html' } });
			if (fora && /products/.test(u.pathname)) throw foraDoAr();
			if (/\/store$/.test(u.pathname)) return json({ id: 's1', name: 'Loja', url: 'https://loja.exemplo', currency: 'BRL' });
			if (/\/products$/.test(u.pathname)) return json({ items: [{ id: 'p1', name: 'Conta Premium', active: true, unit_amount: 1990, currency: 'BRL', url: 'https://loja.exemplo/p/1', has_variants: false, category_id: null }] });
			return json({ items: [] });
		}) as any;
		await conectarLoja('chave-de-teste-nao-real');
		const primeira = await atualizarBase();
		ok(/Conta Premium/.test(primeira.texto) && !primeira.incompleta, 'a base lê os produtos', primeira.avisos);
		fora = true;
		esquecerLoja();
		const segunda = await atualizarBase();
		ok(/Conta Premium/.test(segunda.texto), 'com a loja fora do ar, os produtos lidos antes continuam na base', segunda.avisos);
		ok(segunda.incompleta && /não consegui ler de novo/.test(segunda.texto) && segunda.produtos === 1, 'e ela diz que essa parte é antiga');
		ok(baseDoSite().avisos.some((a: string) => /produtos.*uso o que li em/.test(a)), 'o painel avisa');
	}
});
