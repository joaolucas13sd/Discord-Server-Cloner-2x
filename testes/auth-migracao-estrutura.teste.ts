/* O servidor reserva está pronto? A comparação com o principal, o que impede uma migração, e "Completar o servidor": só cria o que falta, não apaga nada e continua de onde parou. */
import path from 'node:path';
import { ChannelType, OverwriteType, PermissionsBitField } from 'discord.js';
import { SRC, ate, botoesDe, canal, cargo, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, igual, novoId, ok, textos } from './apoio/discord';
import { DONA, acoes, andar, bancoDoAuth, canais, cargos, contas, equipe, g, mod } from './apoio/auth-mundo';
import { ID_MIG, P, autorizada, canaisDoReserva, clique, convites, derrubar, discord, levantar, m, montarMigracao, r, ultimaDm, verificada } from './apoio/auth-migracao';

const { dona, adm } = equipe;
const armazenamento = () => mod('armazenamento');
const por = (c: any, id: string, sim: bigint, nao: bigint) => c.permissionOverwrites.cache.set(id, { id, type: OverwriteType.Role, allow: new PermissionsBitField(sim), deny: new PermissionsBitField(nao) });
const permissoesDe = (c: any) => [...c.permissionOverwrites.cache.values()].map((o: any) => `${c.guild.roles.cache.get(o.id)?.name}:+${o.allow.bitfield}-${o.deny.bitfield}`).sort();
const la = (nome: string, s: any = r): any => [...s.channels.cache.values()].filter((c: any) => c.name === nome);
const cargoDe = (nome: string, s: any = r): any => [...s.roles.cache.values()].filter((c: any) => c.name === nome);
/** Tudo o que um servidor tem, para saber se algo mudou (menos os registros, e quando foi a última conferência). */
const foto = (s: any) => {
	const d = armazenamento().dadosDoServidor(s.id);
	if (d.modulos.auth_reserva) Object.assign(d.modulos.auth_reserva, { conferido: null, banidosEm: null });
	return JSON.stringify([[...s.roles.cache.values()].map((x: any) => [x.id, x.name, x.position, String(x.permissions.bitfield), x.color]), [...s.channels.cache.values()].map((c: any) => [c.id, c.name, c.topic, c.parentId, c.rawPosition, permissoesDe(c), c.name === 'logs-bot' ? 0 : c.mensagens.length]), d]);
};
const conferirAgora = (op?: any) => m.estrutura.conferirReserva(client, g.id, op);
/** O item da conferência com este título. */
const item = async (titulo: string, op?: any) => (await conferirAgora(op)).itens.find((x: any) => x.titulo === titulo);
const nivel = async (titulo: string, op?: any) => (await item(titulo, op))?.nivel;

conferir('a estrutura do servidor reserva', async () => {
	await montarMigracao();
	mod('registro/registro').carregarRegistro();
	mod('emojis').marcarTemaEscolhido();
	const log = console.log;
	console.log = (...a: any[]) => /^(💾|♻️)/u.test(String(a[0])) || log(...a);

	// ---------- A loja de verdade ----------
	const cat = (id: string, nome: string) => canal(g, id, nome, ChannelType.GuildCategory);
	const loja = cat('820000000000000001', 'Loja'), atend = cat('820000000000000002', 'Atendimento'), doTime = cat('820000000000000003', 'Equipe');
	const c = {
		regras: canal(g, '820000000000000004', 'regras', ChannelType.GuildText, { parentId: loja.id, opcoes: { topic: 'Leia antes' } }),
		avisos: canal(g, '820000000000000005', 'avisos', ChannelType.GuildAnnouncement, { parentId: loja.id }),
		abrir: canal(g, '820000000000000006', 'abrir-ticket', ChannelType.GuildText, { parentId: atend.id }),
		chat: canal(g, '820000000000000007', 'equipe-chat', ChannelType.GuildText, { parentId: doTime.id }),
		call: canal(g, '820000000000000008', 'Call', ChannelType.GuildVoice, { parentId: loja.id }),
		aberto: canal(g, '820000000000000009', 'ticket-0001', ChannelType.GuildText, { parentId: atend.id }),
	};
	for (const x of [c.regras, c.avisos, c.abrir]) por(x, g.id, 0n, P.SendMessages);
	for (const x of [doTime, c.chat, canais.logs, c.aberto]) por(x, g.id, 0n, P.ViewChannel), por(x, cargos.suporte.id, P.ViewChannel, 0n);
	const tk = mod('tickets/dados');
	const d = tk.lerTickets(g.id);
	d.paineis.push({ ...tk.painelPadrao('p1'), canalId: c.abrir.id, opcoes: [{ ...tk.opcaoPadrao('Suporte'), id: 'o1', categoriaId: atend.id, cargos: [cargos.suporte.id], perguntas: [] }] });
	d.config.contador = 57;
	d.config.estatisticas.abertos = 57;
	d.abertos[c.aberto.id] = { canalId: c.aberto.id, numero: 57, donoId: dona.id, painelId: 'p1', opcaoId: 'o1', aberto: Date.now() };
	tk.salvarTickets(g.id, d);
	await mod('tickets/paineis').enviarPainel(g, 'p1');
	await mod('auth/paineis').publicarPainel(g, canais.verificar.id);
	mod('permissoes').salvarCargosDoTipo(g.id, 'admin', [cargos.adm.id]);
	mod('permissoes').salvarCargosDoTipo(g.id, 'suporte', [cargos.suporte.id]);
	// O reserva já tinha coisas da equipe
	const { regras, geral } = canaisDoReserva;
	regras.topic = 'As regras do reserva';
	const vipDeLa = cargo(r, novoId(), 'vip', 3, 0n, false, { color: 0x123456 });
	const soLa = canal(r, novoId(), 'só-daqui', ChannelType.GuildText);
	await soLa.send({ content: 'uma conversa da equipe' });

	// ---------- Antes de completar ----------
	{
		const antes = foto(r);
		const x = await conferirAgora();
		igual(Object.fromEntries(x.itens.map((k: any) => [k.titulo, k.nivel])), { Convites: 'ok', Categorias: 'grave', Canais: 'grave', Cargos: 'grave', Permissões: 'aviso', 'Mensagens da loja': 'aviso', Atendimento: 'grave', 'Quem comanda': 'ok', Registros: 'aviso', Verificação: 'aviso', 'Banidos do principal': 'ok' }, 'cada parte da estrutura tem a sua situação');
		igual([x.graves, x.avisos, x.base], [4, 4, 'agora'], 'com a conta do que impede e do que só avisa');
		const canaisDoItem = x.itens.find((k: any) => k.titulo === 'Canais').detalhe;
		ok(/faltam 6 de 8/.test(canaisDoItem) && !/ticket-0001/.test(canaisDoItem), 'o canal de um ticket aberto não conta como estrutura', canaisDoItem);
		ok(/faltam 7 de 8/.test(x.itens.find((k: any) => k.titulo === 'Cargos').detalhe), 'um cargo com o mesmo nome é o mesmo, sem olhar maiúsculas');
		igual(foto(r), antes, 'conferir não muda nada no reserva');
		igual([convites.length, convites[0].apagado, convites[0].o.targetUsersFile, convites[0].o.maxUses], [1, true, [DONA], 1], 'o convite de teste é só da dona do servidor, e é apagado');
		igual([m.dados.lerReserva(g.id).conferido.graves, m.dados.lerReserva(g.id).conferido.restrito], [4, true], 'o resultado fica guardado');
		await autorizada('Cliente');
		const i = await m.estrutura.iniciarMigracao(client, g.id, { motivo: 'x', por: dona.id });
		ok(/não está pronto \(Categorias: faltam 3 de 3/.test(i.erro) && !m.dados.migracaoAberta(g.id), 'e uma migração de verdade não começa', i.erro);
		const { em } = m.dados.lerReserva(g.id).conferido;
		andar(5000);
		await conferirAgora({ aFundo: false });
		igual([convites.length, m.dados.lerReserva(g.id).conferido.em], [2, em], 'a conferência rápida (ao abrir a tela) não cria convites, nem conta como uma conferência completa');
	}

	// ---------- Completar ----------
	{
		const [principal, eventosDeTicket] = [foto(g), JSON.stringify(tk.verTickets(g.id).abertos)];
		const [idRegras, idGeral, idVip, idSoLa] = [regras.id, geral.id, vipDeLa.id, soLa.id];
		const t = await clique(dona, ID_MIG.preparar);
		ok(/Não apago nada/.test(t.t) && /Só o que falta/.test(t.t) && /Igualar também/.test(t.t), 'explico as duas formas antes', t.t);
		const f = await clique(dona, ID_MIG.prepararSim, { resto: ['completar'] });
		ok(/Completando o servidor reserva/.test(textos(f.atualizacoes[0])), 'e mostro que estou trabalhando');
		ok(f.edicoes.filter((x: any) => /Completando o servidor reserva/.test(textos(x))).length <= 2, 'sem mudar a tela a cada canal: o Discord limita quantas vezes', f.edicoes.length);
		ok(/Terminei: 9 canais criados · 7 cargos criados · 3 que já existiam · 1 painel de ticket publicado · 1 painel de verificação publicado/.test(f.t) && /Pronto para receber os clientes/.test(f.t), 'no fim, digo o que fiz e se ficou pronto', f.t);
		ok(/Servidor reserva/.test(ultimaDm(dona)) && /Terminei/.test(ultimaDm(dona)) && /Pronto para receber/.test(ultimaDm(dona)), 'e o resultado também vai na DM, porque pode demorar');
		igual(foto(g), principal, 'o servidor principal continua exatamente igual');
		igual(JSON.stringify(tk.verTickets(g.id).abertos), eventosDeTicket, 'com os tickets dele');
		// O que já existia fica
		igual([r.channels.cache.has(idRegras), r.channels.cache.has(idGeral), r.channels.cache.has(idSoLa), r.roles.cache.has(idVip)], [true, true, true, true], 'nada do reserva foi apagado, nem o canal "geral"');
		igual([regras.topic, regras.parentId, permissoesDe(regras), vipDeLa.color, soLa.mensagens.length], ['As regras do reserva', null, [], 0x123456, 1], 'e o que já existia fica como estava');
		// O que faltava
		for (const nome of ['Loja', 'Atendimento', 'Equipe', 'verifique-se', 'logs-bot', 'avisos', 'abrir-ticket', 'equipe-chat', 'Call']) igual(la(nome).length, 1, `${nome} existe uma vez`);
		for (const nome of ['regras', 'geral']) igual(la(nome).length, 1, `${nome} não foi duplicado`);
		igual(la('ticket-0001').length, 0, 'o canal de um ticket aberto não é copiado');
		igual([la('abrir-ticket')[0].parent.name, la('equipe-chat')[0].parent.name, la('Call')[0].type], ['Atendimento', 'Equipe', ChannelType.GuildVoice], 'cada um na sua categoria');
		igual([permissoesDe(la('equipe-chat')[0]), permissoesDe(la('abrir-ticket')[0])], [permissoesDe(c.chat), permissoesDe(c.abrir)], 'com as permissões do principal, para os cargos de lá');
		igual(cargoDe('ADM').map((x: any) => String(x.permissions.bitfield)), [String(P.Administrator)], 'os cargos têm as permissões do principal');
		igual([...r.members.cache.values()].filter((x: any) => x.roles.cache.some((k: any) => ['ADM', 'Suporte', 'Moderador'].includes(k.name))).length, 0, 'mas ninguém ganha um cargo por causa disso');
		// O que o bot usa
		const { modulos, servidor } = armazenamento().dadosDoServidor(r.id);
		const [p] = modulos.tickets.paineis;
		igual([p.canalId, p.opcoes[0].categoriaId, p.opcoes[0].cargos], [la('abrir-ticket')[0].id, la('Atendimento')[0].id, [cargoDe('Suporte')[0].id]], 'o painel de tickets aponta para os canais e cargos de lá');
		igual([modulos.tickets.abertos, modulos.tickets.fechados, modulos.tickets.config.contador, modulos.tickets.config.estatisticas.abertos], [{}, [], 0, 0], 'sem os tickets nem os números do principal');
		igual(la('abrir-ticket')[0].mensagens.length, 1, 'publicado uma vez');
		igual([modulos.auth.ativo, modulos.auth.dar, modulos.auth.paineis.map((x: any) => x.canalId)], [true, [cargoDe('Verificado')[0].id], [la('verifique-se')[0].id]], 'a verificação funciona lá, com os cargos de lá');
		igual([servidor.cargosAdmin, servidor.cargosSuporte, servidor.cargosPorFuncao.auth], [[cargoDe('ADM')[0].id], [cargoDe('Suporte')[0].id], [cargoDe('Cuida do Auth')[0].id]], 'e a equipe é a mesma');
		igual(modulos.logs.canalId, la('logs-bot')[0].id, 'os registros já têm canal');
		igual(Object.keys(modulos).filter((x) => ['auth_reserva', 'auth_aplicativo', 'clientes_do_site', 'olho'].includes(x)), [], 'nenhuma conexão nem o próprio reserva vai junto');
		ok(!comoJson(modulos).includes('8000000000000000') && !comoJson(modulos).includes('8200000000000000'), 'nenhum ID do principal ficou para trás');
		// De novo
		const [canaisAntes, cargosAntes] = [r.channels.cache.size, r.roles.cache.size];
		const de2 = await clique(dona, ID_MIG.prepararSim, { resto: ['completar'] });
		igual([r.channels.cache.size, r.roles.cache.size, la('abrir-ticket')[0].mensagens.length], [canaisAntes, cargosAntes, 1], 'completar de novo não duplica nada');
		ok(/Terminei: 19 que já existiam/.test(de2.t) && /Permissões\*\* · diferentes em #regras/.test(de2.t), 'e diz o que ficou diferente', de2.t);
	}

	// ---------- Igualar ----------
	{
		const id = la('avisos')[0].id;
		await clique(dona, ID_MIG.prepararSim, { resto: ['igualar'] });
		igual([regras.topic, regras.parent?.name, permissoesDe(regras)], ['Leia antes', 'Loja', permissoesDe(c.regras)], 'igualar deixa os canais que já existiam como no principal');
		igual([cargoDe('VIP').length, cargoDe('vip').length, vipDeLa.color], [1, 0, 0], 'e os cargos também');
		igual([la('avisos')[0].id === id, la('só-daqui').length, soLa.mensagens.length], [true, 1, 1], 'sem recriar nada, e sem mexer no que só existe lá');
		igual(await nivel('Permissões'), 'ok', 'as permissões ficam iguais');
		const x = await conferirAgora();
		igual([x.graves, x.itens.filter((k: any) => k.nivel === 'aviso').map((k: any) => k.titulo)], [0, ['Mensagens da loja']], 'só falta a equipe publicar as próprias mensagens');
		ok(/#avisos/.test((await item('Mensagens da loja')).detalhe) && /#regras/.test((await item('Mensagens da loja')).detalhe), 'e eu digo onde');
		for (const nome of ['avisos', 'regras']) await la(nome)[0].send({ content: 'oi' });
		igual((await conferirAgora()).avisos, 0, 'com elas, está tudo certo');
		const i = await m.estrutura.iniciarMigracao(client, g.id, { motivo: 'agora sim', por: dona.id });
		ok(!i.erro && m.dados.migracaoAberta(g.id), 'e a migração começa', i.erro);
		m.motor.cancelar(client, i.id, dona.id);
	}

	// ---------- O que seria perigoso ----------
	{
		const mudar = async (titulo: string, esperado: string, porque: RegExp, fazer: () => void | (() => void), nome: string) => {
			const voltar = fazer();
			const x = await item(titulo);
			ok(x?.nivel === esperado && porque.test(x.detalhe), nome, x);
			if (esperado === 'grave') ok(!!(await m.estrutura.iniciarMigracao(client, g.id, { motivo: 'x', por: dona.id })).erro, `${nome}: a migração não começa`);
			voltar?.();
			igual(await nivel(titulo), 'ok', `${nome}: resolvido, volta ao normal`);
		};
		const chat = la('equipe-chat')[0];
		const guardar = (x: any) => {
			const antes = [...x.permissionOverwrites.cache.entries()];
			return () => (x.permissionOverwrites.cache.clear(), antes.forEach(([k, v]) => x.permissionOverwrites.cache.set(k, v)));
		};
		await mudar('Permissões', 'grave', /só da equipe no principal, e no reserva todos veem: #equipe-chat/, () => {
			const v = guardar(chat);
			chat.permissionOverwrites.cache.delete(r.id);
			return v;
		}, 'um canal da equipe aberto para todos');
		// Um servidor fechado: @everyone não vê nada, e o que abre um canal é a permissão dele
		{
			const [aqui, de] = [g.roles.everyone.permissions, r.roles.everyone.permissions];
			for (const s of [g, r]) s.roles.everyone.permissions = new PermissionsBitField(s.roles.everyone.permissions.bitfield & ~P.ViewChannel);
			await mudar('Permissões', 'grave', /só da equipe no principal, e no reserva todos veem: #equipe-chat/, () => {
				const v = guardar(chat);
				por(chat, r.id, P.ViewChannel, 0n);
				return v;
			}, 'num servidor fechado, um canal da equipe com permissão para todos verem');
			[g.roles.everyone.permissions, r.roles.everyone.permissions] = [aqui, de];
		}
		await mudar('Permissões', 'grave', /@everyone: pode mais/, () => {
			const p = r.roles.everyone.permissions;
			r.roles.everyone.permissions = new PermissionsBitField(p.bitfield | P.ManageChannels);
			return () => (r.roles.everyone.permissions = p);
		}, 'todos com Gerenciar canais');
		await mudar('Permissões', 'grave', /só da equipe no principal|@everyone: pode mais/, () => {
			const p = r.roles.everyone.permissions;
			r.roles.everyone.permissions = new PermissionsBitField(P.Administrator);
			return () => (r.roles.everyone.permissions = p);
		}, 'todos com Administrador');
		await mudar('Permissões', 'grave', /@Verificado: pode mais/, () => {
			const [x] = cargoDe('Verificado');
			const p = x.permissions;
			x.permissions = new PermissionsBitField(P.BanMembers);
			return () => (x.permissions = p);
		}, 'o cargo dos clientes podendo banir');
		await mudar('Permissões', 'aviso', /só existe lá, com Administrador: @Chefe/, () => {
			const x = cargo(r, novoId(), 'Chefe', 9, P.Administrator);
			return () => r.roles.cache.delete(x.id);
		}, 'um cargo com Administrador que só existe lá');
		await mudar('Permissões', 'aviso', /diferentes em #abrir-ticket/, () => {
			const [x] = la('abrir-ticket');
			const v = guardar(x);
			x.permissionOverwrites.cache.delete(r.id);
			return v;
		}, 'um canal com permissões diferentes');
		await mudar('Atendimento', 'grave', /não há painel de tickets publicado/, () => {
			const [x] = la('abrir-ticket');
			const antes = [...x.mensagens];
			x.mensagens.length = 0;
			return () => x.mensagens.push(...antes);
		}, 'o painel de tickets apagado');
		await mudar('Canais', 'aviso', /faltam 1 de 8: #Call|faltam 1 de 8: #call/i, () => {
			const [x] = la('Call');
			r.channels.cache.delete(x.id);
			return () => r.channels.cache.set(x.id, x);
		}, 'um canal a menos');
		await mudar('Canais', 'grave', /faltam 2 de 8/, () => {
			const x = [la('Call')[0], la('geral')[0]];
			x.forEach((k) => r.channels.cache.delete(k.id));
			return () => x.forEach((k) => r.channels.cache.set(k.id, k));
		}, 'um quarto dos canais a menos');
		await mudar('Quem comanda', 'aviso', new RegExp(`<@${adm.id}> ainda não entrou neste servidor`), () => {
			m.dados.mudarReserva(g.id, (x: any) => (x.responsaveis = [adm.id]));
			return () => m.dados.mudarReserva(g.id, (x: any) => (x.responsaveis = []));
		}, 'quem comanda fora do reserva');
		await mudar('Verificação', 'aviso', /desligada lá/, () => {
			mod('auth/dados').mudarConfig(r.id, (x: any) => (x.ativo = false));
			return () => mod('auth/dados').mudarConfig(r.id, (x: any) => (x.ativo = true));
		}, 'a verificação desligada lá');
		await mudar('Verificação', 'aviso', /ligada, mas sem painel em nenhum canal/, () => {
			const { paineis } = mod('auth/dados').lerConfig(r.id);
			mod('auth/dados').mudarConfig(r.id, (x: any) => (x.paineis = []));
			return () => mod('auth/dados').mudarConfig(r.id, (x: any) => (x.paineis = paineis));
		}, 'a verificação sem painel');
		await mudar('Registros', 'aviso', /nenhum registro tem canal/, () => {
			const [x] = la('logs-bot');
			r.channels.cache.delete(x.id);
			return () => r.channels.cache.set(x.id, x);
		}, 'sem canal de registros');
		// Dois canais com o mesmo nome contam como dois
		const dois = canal(g, novoId(), 'geral', ChannelType.GuildText);
		ok(/faltam 1 de 9: #geral/.test((await item('Canais')).detalhe), 'dois canais "geral" no principal pedem dois no reserva');
		g.channels.cache.delete(dois.id);
		// Um de anúncios vira de texto num servidor sem Comunidade
		igual([c.avisos.type, la('avisos')[0].type, await nivel('Canais')], [ChannelType.GuildAnnouncement, ChannelType.GuildText, 'ok'], 'um canal de anúncios que virou de texto é o mesmo canal');
		// Acento e maiúsculas
		const [call] = la('Call');
		call.name = 'CÁLL';
		igual(await nivel('Canais'), 'ok', 'acento e maiúsculas não contam');
		call.name = 'Call';
	}

	// ---------- Os convites ----------
	{
		const ver = async () => [await item('Convites'), m.dados.lerReserva(g.id).conferido.restrito];
		discord.listaDoConvite = [0, 1, 1, 2];
		let [x, restrito] = await ver();
		igual([x.nivel, /uma pessoa só, a que autorizou/.test(x.detalhe), restrito, discord.listaDoConvite.length], ['ok', true, true, 0], 'espero o Discord preparar o convite que só uma conta usa');
		discord.listaDoConvite = [1, 3];
		[x, restrito] = await ver();
		igual([x.nivel, /uma entrada só/.test(x.detalhe), restrito], ['ok', true, false], 'se ele não consegue, uso o convite de uma entrada só');
		discord.listaDoConvite = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
		[x, restrito] = await ver();
		igual([restrito, discord.listaDoConvite.length], [false, 2], 'e não espero para sempre');
		discord.listaDoConvite = [];
		discord.semConviteRestrito = true;
		[x, restrito] = await ver();
		igual([x.nivel, restrito, convites.at(-1)!.o.targetUsersFile, convites.at(-1)!.apagado], ['ok', false, undefined, true], 'nem quando ele recusa esse tipo de convite');
		discord.semConviteRestrito = false;
		discord.falharConvite = () => erroDoDiscord(50013, 403);
		[x, restrito] = await ver();
		igual([x.nivel, restrito, /Criar convite/.test(x.detalhe)], ['grave', false, true], 'sem permissão para criar convites, não dá para migrar');
		discord.falharConvite = undefined;
		const doBot = r.members.me.roles.cache.find((k: any) => k.managed);
		const p = doBot.permissions;
		doBot.permissions = new PermissionsBitField(P.ViewChannel | P.SendMessages);
		for (const k of r.channels.cache.values()) por(k, doBot.id, 0n, P.CreateInstantInvite);
		x = await item('Convites');
		igual([x.nivel, /não há canal em que eu possa criar convites/.test(x.detalhe)], ['grave', true], 'nem sem um canal em que eu possa convidar');
		ok(/Gerenciar cargos e Gerenciar canais/.test((await item('As minhas permissões'))?.detalhe ?? ''), 'e digo que permissões me faltam');
		const semPoder = await clique(dona, ID_MIG.preparar);
		igual([/me dê a permissão \*\*Administrador\*\*/i.test(semPoder.t), botoesDe(semPoder.ultimo).filter((b: any) => String(b.custom_id).startsWith(ID_MIG.prepararSim)).map((b: any) => !!b.disabled)], [true, [true, true]], 'sem Administrador, completar fica apagado');
		doBot.permissions = p;
		for (const k of r.channels.cache.values()) k.permissionOverwrites.cache.delete(doBot.id);
		// O canal que a equipe escolheu
		m.dados.mudarReserva(g.id, (k: any) => (k.canalId = la('geral')[0].id));
		await conferirAgora();
		igual(convites.at(-1)!.canal, la('geral')[0].id, 'o convite leva ao canal que a equipe escolheu');
		r.channels.cache.delete(la('geral')[0].id);
		await conferirAgora();
		igual(convites.at(-1)!.canal, regras.id, 'e, se ele sumir, ao de regras');
		r.channels.cache.set(geral.id, geral);
		m.dados.mudarReserva(g.id, (k: any) => (k.canalId = null));

		// Onde o convite abre, quando sou eu que escolho
		const { canalDoConvite } = mod('auth/migracao/comum');
		const s = criarServidor('900000000000000010', 'Onde Abre', DONA, { permissoesReais: true });
		const feito = (nome: string, posicao: number, tipo: number = ChannelType.GuildText) => canal(s, novoId(), nome, tipo, { posicao });
		const [falaDoBot, call, equipe, segundo, primeiro, sistema, dasRegras] = [feito('sem-convite', 0), feito('Call', 0, ChannelType.GuildVoice), feito('equipe', 1), feito('segundo', 5), feito('primeiro', 3), feito('sistema', 8), feito('regras', 9)];
		por(equipe, s.id, 0n, P.ViewChannel);
		const meu = s.members.me.roles.cache.find((k: any) => k.managed);
		meu.permissions = new PermissionsBitField(P.ViewChannel | P.SendMessages | P.CreateInstantInvite);
		por(falaDoBot, meu.id, 0n, P.CreateInstantInvite), por(equipe, meu.id, P.ViewChannel, 0n);
		const abre = (escolhido: string | null = null) => canalDoConvite(s, escolhido)?.name;
		igual(abre(), 'primeiro', 'o primeiro, na ordem do servidor, que todos veem e em que eu posso convidar: nunca um canal da equipe');
		s.systemChannelId = sistema.id;
		igual(abre(), 'sistema', 'antes dele, o canal do sistema');
		s.rulesChannelId = dasRegras.id;
		igual(abre(), 'regras', 'e antes, o de regras');
		igual([segundo, falaDoBot, call].map((k) => abre(k.id)), ['segundo', 'regras', 'regras'], 'o escolhido vale se eu puder convidar nele, e se for de texto');
		client.guilds.cache.delete(s.id);
	}

	// ---------- O Discord falha, ou o reserva some, no meio da conferência ----------
	{
		const { fetch } = r.roles;
		r.roles.fetch = async () => {
			throw erroDoDiscord(0, 503);
		};
		const x = await item('Servidor reserva');
		ok(x?.nivel === 'grave' && /não consegui ler os cargos e os canais do servidor/.test(x.detalhe), 'se não consigo ver como ele está agora, não digo que está pronto', x);
		const parou = await clique(dona, ID_MIG.prepararSim, { resto: ['completar'] });
		ok(/Parei no meio: não consegui ler os cargos/.test(parou.t) && /Tente de novo: continuo sem duplicar nada/.test(parou.t), 'e completar para, dizendo por quê', parou.t);
		ok(/Parei no meio/.test(ultimaDm(dona)), 'na DM também');
		r.roles.fetch = fetch;
		for (const [como, porque] of [['fora', /está fora do ar no Discord agora/], ['removido', /eu não estou mais nele/]] as const) {
			derrubar(r, como);
			const y = await item('Servidor reserva');
			ok(y?.nivel === 'grave' && porque.test(y.detalhe), `o reserva ${como}: não dá para mandar ninguém para lá`, y);
			ok(/não está pronto \(Servidor reserva/.test((await m.estrutura.iniciarMigracao(client, g.id, { motivo: 'x', por: dona.id })).erro), `o reserva ${como}: a migração não começa`);
			levantar(r);
		}
		// Alguém deixa de usar o reserva enquanto eu confiro
		const andando = conferirAgora();
		m.dados.mudarReserva(g.id, (k: any) => ((k.servidorId = null), (k.conferido = null)));
		await andando;
		igual(m.dados.lerReserva(g.id).conferido, null, 'uma conferência que terminou tarde não fica valendo para o próximo servidor');
		await conferirAgora();
		igual(m.dados.lerReserva(g.id).conferido, null, 'e sem reserva não há o que guardar');
		m.dados.mudarReserva(g.id, (k: any) => (k.servidorId = r.id));
	}

	// ---------- O principal caiu ----------
	{
		await mod('backup/fazer').fazerBackup(g, dona.id);
		derrubar(g, 'removido');
		let x = await conferirAgora();
		igual([x.base, x.graves], ['backup', 0], 'sem o principal, comparo com o último backup dele');
		r.channels.cache.delete(la('abrir-ticket')[0].id);
		const [abrirDeLa, chatDeLa] = [la('abrir-ticket'), la('equipe-chat')];
		r.channels.cache.delete(chatDeLa[0].id);
		x = await conferirAgora();
		igual([x.itens.find((k: any) => k.titulo === 'Canais').nivel, x.itens.find((k: any) => k.titulo === 'Atendimento').nivel], ['grave', 'grave'], 'e o que falta continua impedindo');
		// Dá para completar mesmo sem o principal
		const f = await clique(dona, ID_MIG.prepararSim, { em: null, resto: ['completar'] });
		ok(/2 canais criados/.test(f.t) && /1 painel de ticket publicado/.test(f.t) && /Pronto para receber/.test(f.t), 'completo pelo backup, até pela DM', f.t);
		igual([la('abrir-ticket').length, la('equipe-chat').length, abrirDeLa.length], [1, 1, 0], 'uma vez cada');
		levantar(g);
		// Um ataque no principal: metade dos canais sumiu. O que vale é o backup de antes
		const guardados = [...g.channels.cache.entries()];
		for (const [id] of guardados.slice(3)) g.channels.cache.delete(id);
		const versao = mod('backup/dados').versaoAtual(g.id).n;
		x = await conferirAgora();
		igual([x.base, x.graves], ['backup', 0], 'se o principal perdeu metade dos canais de uma vez, a comparação é com o backup de antes');
		const total = r.channels.cache.size;
		await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		igual([r.channels.cache.size, mod('backup/dados').versaoAtual(g.id).n], [total, versao], 'e completar não troca o backup bom pelo do servidor atacado');
		for (const [k, v] of guardados) g.channels.cache.set(k, v);
		// Sem backup e sem principal
		const semNada = criarServidor('900000000000000008', 'Sem Backup', DONA);
		m.dados.mudarReserva(semNada.id, (k: any) => (k.servidorId = r.id));
		client.guilds.cache.delete(semNada.id);
		x = await m.estrutura.conferirReserva(client, semNada.id);
		igual([x.base, x.itens.find((k: any) => k.titulo === 'Comparação')?.nivel], [null, 'aviso'], 'sem o principal e sem backup, digo que não há como comparar');
		igual((await m.estrutura.prepararReserva(client, semNada.id, { por: dona.id })).erro, 'ainda não há um backup do servidor principal', 'nem como completar');
		m.dados.mudarReserva(semNada.id, (k: any) => (k.servidorId = null));
		// O reserva fora do ar
		derrubar(r, 'fora');
		igual([(await item('Servidor reserva')).detalhe, (await m.estrutura.prepararReserva(client, g.id, { por: dona.id })).erro], ['está fora do ar no Discord agora', 'não consigo ver o servidor reserva agora'], 'com o reserva fora do ar, espero');
		levantar(r);
	}

	// ---------- O que a equipe do reserva já escolheu ----------
	{
		const { salvarServidor } = { salvarServidor: (f: (x: any) => void) => ((x) => (f(x.servidor), armazenamento().colocarDadosNoServidor(r.id, { servidor: x.servidor, boasVindas: x.boasVindas, modulos: {}, agendamentos: [] })))(armazenamento().dadosDoServidor(r.id)) };
		const sumido = '899999999999999999';
		const doReserva = cargo(r, novoId(), 'Só do Reserva', 2, 0n);
		const boasVindas = (canalId: string, texto: string) => ({ ativo: true, canalId, texto });
		armazenamento().colocarDadosNoServidor(g.id, { servidor: null, boasVindas: boasVindas(canais.geral.id, 'a do principal'), modulos: {}, agendamentos: [] });
		salvarServidor((x) => ((x.cargosSuporte = [sumido]), (x.cargosPorFuncao = { auth: [doReserva.id], sorteios: [sumido] }), (x.canalEntradas = soLa.id), (x.canalSaidas = sumido)));
		armazenamento().colocarDadosNoServidor(g.id, { servidor: { ...armazenamento().dadosDoServidor(g.id).servidor, canalEntradas: canais.geral.id, canalSaidas: canais.geral.id, cargosPorFuncao: { auth: [cargos.liberado.id], sorteios: [cargos.liberado.id], tickets: [cargos.deBot.id] } }, boasVindas: null, modulos: {}, agendamentos: [] });
		mod('auth/dados').mudarConfig(r.id, (x: any) => ((x.dar = [sumido]), (x.tirar = [])));
		// Um painel só dele, com um ticket aberto, e o que veio do principal perdeu a categoria e os cargos
		const t = tk.lerTickets(r.id);
		t.paineis.push({ ...tk.painelPadrao('p9'), nome: 'Do reserva', canalId: soLa.id, opcoes: [{ ...tk.opcaoPadrao('Outro'), id: 'o9', perguntas: [], categoriaId: null, cargos: [doReserva.id] }] });
		Object.assign(t.paineis[0].opcoes[0], { categoriaId: sumido, cargos: [sumido], nome: 'Nome mudado aqui' });
		t.abertos['830000000000000777'] = { canalId: '830000000000000777', numero: 5, donoId: dona.id, painelId: 'p9', opcaoId: 'o9', aberto: 1 };
		t.config.contador = 5;
		t.config.limitePorPessoa = 3;
		tk.salvarTickets(r.id, t);
		// E um segundo painel no principal, com um cargo de outro bot
		const p2 = tk.lerTickets(g.id);
		p2.paineis.push({ ...tk.painelPadrao('p2'), canalId: c.abrir.id, opcoes: [{ ...tk.opcaoPadrao('Parcerias'), id: 'o2', perguntas: [], categoriaId: atend.id, cargos: [cargos.deBot.id, cargos.suporte.id] }] });
		tk.salvarTickets(g.id, p2);
		await mod('tickets/paineis').enviarPainel(g, 'p2');
		const mensagens = la('abrir-ticket')[0].mensagens.length;
		const x = await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		const { servidor, boasVindas: bv, modulos } = armazenamento().dadosDoServidor(r.id);
		const suporte = cargoDe('Suporte')[0].id;
		igual([servidor.cargosSuporte, servidor.canalSaidas, servidor.cargosPorFuncao.sorteios], [[suporte], la('geral')[0].id, [cargoDe('Cuida do Auth')[0].id]], 'uma escolha que apontava para algo apagado volta a ser como a do principal');
		igual([servidor.canalEntradas, servidor.cargosPorFuncao.auth, servidor.cargosPorFuncao.tickets], [soLa.id, [doReserva.id], []], 'a que funciona fica como a equipe deixou, e o cargo de outro bot não vem');
		igual([bv.texto, bv.canalId], ['a do principal', la('geral')[0].id], 'as boas-vindas também');
		igual([modulos.auth.dar, modulos.auth.tirar], [[cargoDe('Verificado')[0].id], []], 'na verificação, só conserto o que quebrou: não tirar nenhum cargo é uma escolha');
		const [p1, p9, dois] = ['p1', 'p9', 'p2'].map((id) => modulos.tickets.paineis.find((k: any) => k.id === id));
		igual([p1.opcoes[0].categoriaId, p1.opcoes[0].cargos, p1.opcoes[0].nome], [la('Atendimento')[0].id, [suporte], 'Nome mudado aqui'], 'nos tickets, a categoria e os cargos voltam, e o que a equipe mudou fica');
		igual([p9.canalId, p9.opcoes[0].cargos, Object.keys(modulos.tickets.abertos), modulos.tickets.config.contador, modulos.tickets.config.limitePorPessoa], [soLa.id, [doReserva.id], ['830000000000000777'], 5, 3], 'o painel e os tickets abertos do reserva continuam');
		igual([x.paineisDeTicket, dois.canalId, dois.opcoes[0].cargos, la('abrir-ticket')[0].mensagens.length - mensagens], [1, la('abrir-ticket')[0].id, [suporte], 1], 'e o painel novo do principal é publicado, sem o cargo de outro bot');
		// As boas-vindas do reserva, quando funcionam, ficam
		armazenamento().colocarDadosNoServidor(r.id, { servidor: null, boasVindas: boasVindas(soLa.id, 'a do reserva'), modulos: {}, agendamentos: [] });
		await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		igual(armazenamento().dadosDoServidor(r.id).boasVindas.texto, 'a do reserva', 'boas-vindas que funcionam não são trocadas');
	}

	// ---------- Quando muita coisa dá errado ----------
	{
		const antes = [...g.roles.cache.keys()];
		const nome = (k: number) => `${'*_~`|>'.repeat(15)}${k}`;
		for (let k = 0; k < 7; k++) cargo(g, novoId(), nome(k), 2, 0n);
		const criarCargo = r.roles.create;
		r.roles.create = async () => {
			throw erroDoDiscord(50013, 403);
		};
		const f = await clique(dona, ID_MIG.prepararSim, { resto: ['completar'] });
		r.roles.create = criarCargo;
		const tela = textos(f.ultimo);
		ok(/Não deu certo: /.test(tela) && /\(\+3\)/.test(tela) && /1 problema impede uma migração/.test(tela), 'digo o que não deu certo, sem lista sem fim', tela);
		ok(/preciso da permissão Gerenciar cargos/.test(tela), 'e do que eu preciso', tela);
		ok(tela.length <= 4000, 'e a tela cabe no Discord', tela.length);
		ok(tela.indexOf('**Cargos**') < tela.indexOf('**Convites**') && tela.indexOf('**Cargos**') > 0, 'com o que impede em primeiro lugar', tela);
		ok(/Não deu certo/.test(ultimaDm(dona)), 'na DM também');
		igual(cargoDe('ADM').length, 1, 'e nada do que já existia se perde');
		const de2 = await clique(dona, ID_MIG.prepararSim, { resto: ['completar'] });
		ok(/7 cargos criados/.test(de2.t) && /Pronto para receber/.test(de2.t), 'tentar de novo termina o que faltou', de2.t);
		for (const id of g.roles.cache.keys()) if (!antes.includes(id)) g.roles.cache.delete(id);
		for (const x of [...r.roles.cache.values()] as any[]) if (x.name.startsWith('*_~')) r.roles.cache.delete(x.id);
		// O backup de antes não sai: sem ter como voltar, não mudo o que já existe
		const fazer = mod('backup/fazer');
		const guardar = fazer.fazerBackup;
		const temQuebra = Object.getOwnPropertyDescriptor(fazer, 'fazerBackup');
		if (temQuebra?.writable) {
			fazer.fazerBackup = async (s: any, ...a: any[]) => {
				if (s.id === r.id) throw new Error('disco cheio');
				return guardar(s, ...a);
			};
			const tentou = await clique(dona, ID_MIG.prepararSim, { resto: ['igualar'] });
			ok(/parei no meio/.test(tentou.t) && /não mudei nada/.test(tentou.t), 'igualar sem conseguir guardar como estava: não mudo nada, e digo por quê', tentou.t);
			fazer.fazerBackup = guardar;
		}
		// O Discord falhou uma vez só
		let vez = 0;
		const novo = canal(g, novoId(), 'promoções', ChannelType.GuildText);
		r.falharCriacao = () => (vez++ === 0 ? erroDoDiscord(0, 503) : undefined);
		await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		r.falharCriacao = undefined;
		await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		igual(la('promoções').length, 1, 'uma falha do Discord no meio não cria o canal duas vezes');
		g.channels.cache.delete(novo.id);
		r.channels.cache.delete(la('promoções')[0].id);
	}

	// ---------- Um servidor reserva criado agora ----------
	{
		// O Discord cria sozinho o "geral" e as categorias de texto e de voz. Aqui, até eles ficam: eu disse que não apago nada
		const novo = criarServidor('900000000000000009', 'Reserva Nova', DONA, { criadoHa: 60_000 });
		const doDiscord = canal(novo, novoId(), 'Canais de Texto', ChannelType.GuildCategory);
		const general = canal(novo, novoId(), 'general', ChannelType.GuildText, { parentId: doDiscord.id });
		await general.send({ content: 'combinando a mudança com a equipe' });
		m.dados.mudarReserva(g.id, (k: any) => (k.servidorId = novo.id));
		const x = await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		igual([x.canais, novo.channels.cache.has(general.id), novo.channels.cache.has(doDiscord.id), general.mensagens.length], [11, true, true, 1], 'num servidor recém-criado, nem os canais que o Discord fez são apagados', x);
		igual([la('geral', novo).length, la('abrir-ticket', novo)[0].mensagens.length], [1, 2], 'e o que faltava é criado, com os dois painéis de ticket');
		// Nem quando ele assume: os clientes que chegaram podem estar conversando ali
		await mod('backup/fazer').fazerBackup(g, dona.id);
		const y = await mod('backup/restaurar').restaurarBackup(novo, mod('backup/dados').lerBackup(g.id), { feedbacks: false, config: true, servidor: false, limparPadrao: true });
		igual([y.canais > 0, novo.channels.cache.has(general.id), novo.channels.cache.has(doDiscord.id), general.mensagens.length], [true, true, true, 1], 'restaurar tudo no reserva, poucos dias depois de criado, também não apaga nada', y);
		m.dados.mudarReserva(g.id, (k: any) => (k.servidorId = r.id));
		client.guilds.cache.delete(novo.id);
	}

	// ---------- As duas verificações ----------
	{
		// Quem já confirmou a conta no principal e entrar no reserva não confirma de novo
		const p = await autorizada('Vai Junto');
		contas.registrarConta(r.id, { id: dona.id, nome: 'dona', apelido: 'Dona' }, null);
		await m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		igual([contas.contaDe(r.id, p.id), contas.contaDe(r.id, dona.id)?.nome], [null, 'dona'], 'completar não leva as contas dos clientes: elas vão quando cada um entra');
	}

	// ---------- O reserva vira o principal: a restauração completa ----------
	{
		const p = await autorizada('Já Confirmou'), saiu = verificada('Desvinculou'), nosDois = verificada('Nos Dois');
		await acoes.desvincular(g, saiu.id, saiu.id);
		contas.registrarConta(r.id, { id: nosDois.id, nome: 'como_estava_la', apelido: null }, null);
		const contaDeLa = JSON.stringify(contas.contaDe(r.id, nosDois.id));
		g.dados = null;
		armazenamento().mudarModulo(g.id, 'so_do_teste', () => ({ valor: null }), (x: any) => (x.valor = canais.geral.id));
		await mod('backup/fazer').fazerBackup(g, dona.id);
		derrubar(g, 'removido');
		const [antesDosCanais, antesDosCargos, mensagens] = [r.channels.cache.size, r.roles.cache.size, la('abrir-ticket')[0].mensagens.length];
		const x = await mod('backup/restaurar').restaurarBackup(r, mod('backup/dados').lerBackup(g.id), { feedbacks: false, config: true, servidor: true, limparPadrao: true });
		igual([x.criados, r.channels.cache.size, r.roles.cache.size], [['#ticket-0001'], antesDosCanais + 1, antesDosCargos], 'restaurar tudo no reserva aproveita os canais e cargos que já estão lá: só o ticket aberto no principal é criado');
		igual(la('só-daqui').length, 1, 'sem apagar o que só existe lá');
		const { modulos } = armazenamento().dadosDoServidor(r.id);
		igual(modulos.so_do_teste.valor, la('geral')[0].id, 'as configurações vêm todas, com os canais de lá');
		igual([Object.keys(modulos.tickets.abertos).includes('830000000000000777'), modulos.tickets.paineis.some((k: any) => k.id === 'p9'), modulos.tickets.config.contador], [true, true, 57], 'os tickets do reserva continuam, e a contagem segue da maior');
		igual(la('abrir-ticket')[0].mensagens.length, mensagens, 'os painéis que já estavam publicados não são repetidos');
		igual([contas.contaDe(r.id, p.id)?.nome, 'auth_reserva' in modulos], [contas.contaDe(g.id, p.id).nome, false], 'quem já confirmou a conta não confirma de novo, e o reserva não vira reserva dele mesmo');
		igual([contas.contaDe(r.id, saiu.id), JSON.stringify(contas.contaDe(r.id, nosDois.id))], [null, contaDeLa], 'quem se desvinculou não volta a ter conta, e a que já existia lá fica como estava');
		levantar(g);
		armazenamento().mudarModulo(g.id, 'so_do_teste', () => ({ valor: null }), (k: any) => (k.valor = null));
	}

	// ---------- O bot cai no meio (por último: a memória é toda trocada) ----------
	{
		const guardados = [...r.channels.cache.values()].filter((k: any) => ['Loja', 'avisos', 'Call', 'abrir-ticket', 'Atendimento'].includes(k.name));
		for (const k of guardados) await k.delete();
		let criados = 0;
		const criar = r.channels.create;
		r.channels.create = async (o: any) => {
			const novo = await criar(o);
			return ++criados === 3 ? new Promise(() => {}) : novo;
		};
		void m.estrutura.prepararReserva(client, g.id, { por: dona.id });
		await ate(() => criados === 3);
		await esperar(30);
		ok(!!mod('backup/diario').lerDiario(r.id), '(o bot parou no meio, com um canal criado e não anotado)');
		igual((await m.estrutura.prepararReserva(client, g.id, { por: dona.id })).erro, 'já estou arrumando esse servidor: espere terminar', 'enquanto isso, um segundo pedido espera');
		armazenamento().salvarPendencias();
		bancoDoAuth.fecharBanco();
		r.channels.create = criar;
		for (const nome of Object.keys(require.cache)) if (nome.startsWith(path.resolve(SRC))) delete require.cache[nome];
		mod('registro/registro').carregarRegistro();
		ok(mod('auth/banco').abrirBanco(), 'o banco abre de novo');
		await mod('backup/restaurar').retomarRestauracoes(client);
		igual(['Loja', 'avisos', 'Call', 'abrir-ticket', 'Atendimento'].map((n) => la(n).length), [1, 1, 1, 1, 1], 'ao voltar, continuo de onde parei, sem repetir nenhum canal');
		igual([la('avisos')[0].parent?.name, la('abrir-ticket')[0].mensagens.length, mod('backup/diario').lerDiario(r.id)], ['Loja', 2, null], 'com os painéis de ticket publicados');
		const x = await mod('auth/migracao/estrutura').conferirReserva(client, g.id);
		igual(x.graves, 0, 'e o reserva fica pronto', x.itens.filter((k: any) => k.nivel === 'grave'));
	}
	console.log = log;
});
