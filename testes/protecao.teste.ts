/* Moderação, Anti-Raid e Lock-Unlock: convites editados na mensagem, Discord fora do ar e cliques junto com o relógio. */
import { ChannelType, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { DONO, OUTRO, SRC, ate, banco, canal, clicar, client, conferir, criarServidor, erroDoDiscord, escrever, esperar, falharVezes, foraDoAr, igual, membro, novoId, ok, textos } from './apoio/discord';

const { aoEditarMensagem, aoMensagemModeracao, padraoModeracao } = require(`${SRC}/protecao/moderacao`);
const { carregarConvites } = require(`${SRC}/automacoes/convites`);
const { _verificarLock, definirCanalDoLock, iniciarLock, pararLock } = require(`${SRC}/automacoes/lock`);
const { _mudarEsperas } = require(`${SRC}/util/discord`);

const MINUTO = 60_000;

conferir('proteção', async () => {
	_mudarEsperas([1, 1, 1]);
	const g = criarServidor('720000000000000001', 'Loja de teste', DONO);
	const pessoa = membro(g, OUTRO, []);
	const geral = canal(g, novoId(), 'geral', ChannelType.GuildText);

	// ---------- Anti-invite ----------
	{
		const apagadas: string[] = [];
		client.rest.delete = async (rota: string) => void apagadas.push(rota.split('/').at(-1)!);
		const convites: Record<string, any> = { daqui: { guild: { id: g.id } }, deoutro: { guild: { id: '999999999999999999' } } };
		const perguntas: string[] = [];
		let cair: (() => Error | undefined | void) | undefined;
		client.fetchInvite = async (codigo: string) => {
			perguntas.push(codigo);
			const e = cair?.();
			if (e) throw e;
			if (!convites[codigo]) throw erroDoDiscord(10006, 404);
			return convites[codigo];
		};
		const c = padraoModeracao();
		c.convites.ativo = true;
		banco.salvarModulo(g.id, 'moderacao', c);
		const mandar = async (texto: string) => {
			const m = await escrever(geral, pessoa, texto, { semEvento: true });
			return { m, apagou: await aoMensagemModeracao(m) };
		};

		ok((await mandar('entra aí: discord.gg/deoutro')).apagou, 'convite de outro servidor: apagado');
		ok(!(await mandar('nosso convite: discord.gg/daqui')).apagou, 'convite deste servidor: pode');
		ok((await mandar('discord.gg/naoexiste')).apagou, 'convite que não existe: apagado');

		// Editar a mensagem não escapa mais
		const { m, apagou } = await mandar('oi, tudo bem?');
		ok(!apagou && !apagadas.includes(m.id), 'mensagem comum: fica');
		m.content = 'oi, entra aqui https://discord.gg/deoutro';
		await aoEditarMensagem(m);
		ok(apagadas.includes(m.id), 'o convite colocado depois, editando a mensagem, também é apagado');
		const daEquipe = await escrever(geral, g.members.cache.get(DONO), 'olhem este: discord.gg/deoutro', { semEvento: true });
		await aoEditarMensagem(daEquipe);
		ok(!apagadas.includes(daEquipe.id), 'a equipe pode');
		const antes = perguntas.length;
		let perguntou = false;
		Object.defineProperty(m, 'member', { get: () => ((perguntou = true), pessoa) });
		m.content = 'só corrigi uma letra';
		await aoEditarMensagem(m);
		igual([perguntas.length, perguntou], [antes, false], 'uma edição sem convite não pergunta nada');

		// O Discord fora do ar não faz ninguém ser punido por um convite do próprio servidor
		convites.novo = { guild: { id: g.id } };
		cair = foraDoAr;
		ok(!(await mandar('discord.gg/novo')).apagou, 'sem saber de onde é o convite, ninguém é punido');
		cair = undefined;
		convites.novo = { guild: { id: '999999999999999999' } };
		ok((await mandar('discord.gg/novo')).apagou, 'e a dúvida não fica guardada: na próxima, a resposta vale');
		cair = falharVezes(1, foraDoAr);
		convites.outro = { guild: { id: '999999999999999999' } };
		ok((await mandar('discord.gg/outro')).apagou, 'uma falha curta é repetida na hora');
	}

	// ---------- Invite Tracker ----------
	{
		const ler = g.invites.fetch;
		const falhar = falharVezes(1, foraDoAr);
		g.invites.fetch = async () => {
			const e = falhar();
			if (e) throw e;
			return ler();
		};
		igual(await carregarConvites(g), true, 'convites: uma falha curta é repetida na hora');
		g.invites.fetch = async () => {
			throw foraDoAr();
		};
		igual(await carregarConvites(g), false, 'convites: com o Discord fora do ar, fica para depois, sem parar o bot');
		g.invites.fetch = ler;
	}

	// ---------- Lock-Unlock ----------
	{
		const c = canal(g, novoId(), 'chat', ChannelType.GuildText);
		const dono = g.members.cache.get(DONO);
		const enviar = PermissionFlagsBits.SendMessages;
		const everyone = () => c.permissionOverwrites.cache.get(g.id);
		const fechado = () => !!everyone()?.deny.has(enviar);
		// Fecha às 00:00 e abre às 23:59 de São Paulo: está fechado quase o dia inteiro
		const meioDia = Date.parse('2026-12-10T15:00:00Z');
		const regra = { id: 'r1', canalId: c.id, fecha: 0, abre: 23 * 60 + 59, ativo: true, avisar: true, estado: 'aberto', anterior: null, manual: null, ultimoAvisoId: null, ultimoErro: null };
		const guardar = (x: any) => banco.salvarModulo(g.id, 'lock', { regras: [x] });
		const agora = () => banco.verModulo(g.id, 'lock').regras[0];
		const mudarRegra = (mudar: (x: any) => void) => banco.mudarModulo(g.id, 'lock', () => ({}), (d: any) => mudar(d.regras[0]));
		c.permissionOverwrites.cache.set(g.id, { id: g.id, type: 0, allow: new PermissionsBitField(enviar), deny: new PermissionsBitField(0n) });
		client.rest.delete = async (rota: string) => c.messages.delete(rota.split('/').at(-1)!);
		banco.salvarModulo(g.id, 'lock', { regras: [] });
		iniciarLock(client);
		guardar(regra);

		// O Discord recusa a mudança por meia hora
		let pedidos = 0;
		c.falharPermissao = () => (pedidos++, erroDoDiscord(50013, 403));
		for (let k = 0; k < 30; k++) {
			_verificarLock(meioDia + k * MINUTO);
			await esperar(2);
		}
		ok(pedidos >= 3 && pedidos <= 6, 'recusado: as tentativas se espaçam (não é uma por minuto)', pedidos);
		igual(c.mensagens.length, 0, 'e nenhum aviso de "canal fechado" fica num canal que não fechou');
		ok(agora().ultimoErro && agora().estado === 'aberto', 'o painel mostra o problema');

		// Voltou: fecha, e abre como estava
		c.falharPermissao = undefined;
		_verificarLock(meioDia + 3 * 60 * MINUTO);
		ok(await ate(fechado, 1000), 'quando dá, o canal fecha');
		igual([c.mensagens.length, agora().estado, agora().ultimoErro], [1, 'fechado', null], 'com um aviso só');

		// O clique e o relógio ao mesmo tempo
		await Promise.all([clicar(g, 'botao', 'lock:abrir:r1', dono), clicar(g, 'botao', 'lock:fechar:r1', dono), clicar(g, 'botao', 'lock:abrir:r1', dono)]);
		igual([agora().estado, fechado(), everyone().allow.has(enviar)], ['aberto', false, true], 'três cliques seguidos: vale o último, e a permissão volta como era');

		// Uma permissão que falta: assim que alguém resolve, o canal fecha no minuto seguinte
		const outro = canal(g, novoId(), 'outro-chat', ChannelType.GuildText);
		const permissoes = c.permissionsFor;
		c.permissionsFor = () => new PermissionsBitField(PermissionFlagsBits.ViewChannel);
		mudarRegra((x) => (x.manual = null));
		for (let k = 0; k < 4; k++) {
			_verificarLock(meioDia + 4 * 60 * MINUTO + k * MINUTO);
			await esperar(2);
		}
		ok(agora().ultimoErro && !fechado(), 'sem a permissão: o canal não muda, e o painel mostra', agora());
		c.permissionsFor = permissoes;
		_verificarLock(meioDia + 4 * 60 * MINUTO + 4 * MINUTO);
		ok(await ate(fechado, 500), 'com a permissão de volta: fecha no minuto seguinte', agora().ultimoErro);

		// Mudar um horário de canal com o canal de antes fechado e o Discord fora do ar
		c.falharPermissao = foraDoAr;
		ok(/Não mudei/.test(await definirCanalDoLock(g, 'r1', outro.id)) && agora().canalId === c.id, 'mudar de canal sem conseguir abrir o de antes: fica como estava');
		c.falharPermissao = undefined;
		await definirCanalDoLock(g, 'r1', outro.id);
		igual([agora().canalId, fechado()], [outro.id, false], 'depois dá para mudar, e o canal de antes abre');
		await definirCanalDoLock(g, 'r1', c.id);

		// Apagar um horário com o canal fechado e o Discord fora do ar
		await clicar(g, 'botao', 'lock:fechar:r1', dono);
		c.falharPermissao = foraDoAr;
		const r = await clicar(g, 'botao', 'lock:apagar:r1', dono);
		ok(agora() && /Não apaguei/.test(textos(r.ultimo)), 'apagar sem conseguir abrir: o horário fica, para o canal não ficar fechado para sempre');
		c.falharPermissao = undefined;
		await clicar(g, 'botao', 'lock:apagar:r1', dono);
		ok(!agora() && !fechado(), 'depois dá para apagar, e o canal abre');

		// O servidor ainda não chegou (logo depois de uma queda)
		guardar({ ...regra, estado: 'aberto' });
		g.available = false;
		pedidos = 0;
		c.falharPermissao = () => void pedidos++;
		_verificarLock(meioDia);
		await esperar(5);
		igual([pedidos, agora().ultimoErro], [0, null], 'servidor fora do ar: espera, sem marcar erro');
		g.available = true;
		pararLock();
	}
});
