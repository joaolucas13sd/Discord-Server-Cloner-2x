/* A vigia do servidor principal: uma piscada não é uma queda, uma queda não começa nada sozinha, quem toma o servidor não leva os clientes, e a recuperação automática só age no que a equipe deixou pronto. */
import { DONO, canal, cargo, client, conferir, criarServidor, idsDe, igual, ok, usuario, usuarios } from './apoio/discord';
import { DIA, DONA, HORA, MINUTO, andar, bancoDoAuth, cliente, equipe, eventos, g, mod, outro, registros } from './apoio/auth-mundo';
import { ID_MIG, autorizada, caixa, clique, convites, derrubar, discord, entrarEm, levantar, ligarDm, m, minuto, montarMigracao, passar, r, situacaoDe, ultimaDm } from './apoio/auth-migracao';
import { Status } from 'discord.js';

const { adm, dona } = equipe;
const olho = mod('olho/dados');
const cfg = () => m.dados.lerReserva(g.id);
const incidentes = () => m.dados.listarIncidentes(g.id, 50);
const aberta = () => m.dados.migracaoAberta(g.id);
const noOlho = (central = outro.id) => olho.abertas(central).filter((o: any) => o.chave === `servidor:${g.id}`);
const esvaziar = () => {
	for (const id of usuarios.keys()) caixa(id).length = 0;
};
const historico = (tipo: string) => eventos.listarEventos(g.id, { tipo, porPagina: 100 }).eventos.length;
/** O servidor reserva fica igual ao principal: com isso, a conferência deixa começar. */
const igualar = () => {
	for (const c of g.roles.cache.values()) if (c.id !== g.id && !c.managed && ![...r.roles.cache.values()].some((x: any) => x.name === c.name)) cargo(r, `84${c.id.slice(2)}`, c.name, c.position, c.permissions.bitfield);
	for (const c of g.channels.cache.values()) if (![...r.channels.cache.values()].some((x: any) => x.name === c.name)) canal(r, `83${c.id.slice(2)}`, c.name, c.type);
};

conferir('a vigia do servidor principal', async () => {
	await montarMigracao();
	olho.mudarConfig(outro.id, (c: any) => (c.ativo = true));
	const p = await autorizada('Cliente'), semServidor = await autorizada('Só No Principal');
	await entrarEm(outro, p, { aviso: false });
	await entrarEm(r, adm, { aviso: false });
	await mod('backup/fazer').fazerBackup(g, dona.id);
	esvaziar();

	// ---------- Tudo no ar ----------
	{
		m.dados.mudarReserva(g.id, (c: any) => (c.visto = null));
		await minuto(3);
		igual([incidentes(), noOlho(), caixa(dona).length], [[], [], 0], 'com tudo no ar, nenhum aviso');
		igual(cfg().visto, { nome: g.name, donoId: DONA, desde: 0, antes: null }, 'mas anoto o nome e o dono: depois da queda não tenho a quem perguntar');
		g.name = 'Rei Dos Nitros 2';
		await minuto();
		igual([cfg().visto.nome, caixa(dona).length], ['Rei Dos Nitros 2', 0], 'o nome novo é anotado, sem aviso');
		g.name = 'Rei Dos Nitros';
		await minuto();
	}

	// ---------- Uma piscada ----------
	{
		derrubar(g, 'fora');
		await m.vigia.rodadaDaVigia(client);
		await minuto();
		levantar(g);
		await minuto(3);
		igual([incidentes(), caixa(dona).length], [[], 0], 'menos de 2 minutos fora é uma piscada do Discord');
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto();
		levantar(g);
		await minuto();
		derrubar(g, 'removido');
		await minuto(2);
		levantar(g);
		await minuto(2);
		igual([incidentes(), caixa(dona).length], [[], 0], 'e duas piscadas não somam uma queda');
	}

	// ---------- Uma queda do Discord ----------
	{
		m.dados.mudarReserva(g.id, (c: any) => ((c.sozinho = 1), (c.responsaveis = [adm.id])));
		igualar();
		derrubar(g, 'fora');
		await m.vigia.rodadaDaVigia(client);
		const desde = Date.now();
		igual(incidentes(), [], 'na hora, ainda é só uma suspeita');
		await minuto(2);
		const [i] = incidentes();
		igual([incidentes().length, i.tipo, Math.abs(i.inicio - desde) < 50, i.confirmado, i.fim], [1, 'fora', true, null, null], 'confirmada em 2 minutos, com a hora em que começou');
		igual([caixa(dona).length, caixa(adm).length, caixa(p).length], [1, 1, 0], 'quem comanda recebe na DM; os clientes, não');
		ok(/fora do ar/.test(ultimaDm(dona)) && /instabilidade do próprio Discord/.test(ultimaDm(dona)) && /não começo nenhuma migração por causa disso/.test(ultimaDm(dona)), 'a mensagem explica que costuma voltar sozinho', ultimaDm(dona));
		igual(idsDe(caixa(dona)[0].p), [`mig:abrir:${g.id}`], 'com o botão que abre a migração');
		const [o] = noOlho();
		igual([noOlho().length, o.gravidade, o.area, o.modulo, o.tipo], [1, 'critico', 'Servidor principal', 'auth', 'estado'], 'e o Olho de Deus abre uma ocorrência crítica');
		ok(o.causas.length && o.solucoes.length && o.evidencias.length === 2, 'com evidência, causa e o que fazer');
		// Dias fora, com a recuperação automática ligada
		for (let k = 0; k < 60; k++) andar(HORA), await minuto();
		igual([aberta(), convites.length, incidentes().length, caixa(dona).length, noOlho().length], [null, 0, 1, 1, 1], 'mesmo dois dias fora, uma instabilidade nunca começa uma migração, e o aviso não se repete');
		m.dados.mudarIncidente(i.id, { confirmado: Date.now() - 50 * HORA });
		await minuto();
		igual([aberta(), convites.length], [null, 0], 'nem com uma confirmação errada no registro: só vale para um servidor que não existe mais');
		m.dados.mudarIncidente(i.id, { confirmado: null });
		levantar(g);
		await minuto();
		igual([incidentes()[0].fim !== null, noOlho().length, caixa(dona).length], [true, 0, 2], 'quando ele volta, tudo se fecha');
		ok(/voltou/.test(ultimaDm(dona)) && /ficou 2 dias/.test(ultimaDm(dona)), 'com o tempo que ficou fora', ultimaDm(dona));
		igual(olho.resolvidas(outro.id).find((x: any) => x.chave === `servidor:${g.id}`)?.resolvida.como.startsWith('O servidor voltou depois de 2 dias'), true, 'também no Olho de Deus');
		await minuto(3);
		igual(caixa(dona).length, 2, 'e o retorno é avisado uma vez');
		ok((await registros()).some((l) => /O servidor principal voltou/.test(l)) && historico('incidente') >= 2, 'a queda e a volta ficam no histórico e nos registros');
		esvaziar();
	}

	// ---------- Quando não dá para saber ----------
	{
		client.guilds.cache.delete(g.id);
		discord.mudo = true;
		await minuto(10);
		igual([incidentes().length, caixa(dona).length], [1, 0], 'com o Discord inteiro sem responder, não concluo que o servidor sumiu');
		discord.mudo = false;
		client.ws.shards.first().status = Status.Reconnecting;
		await minuto(10);
		igual([incidentes().length, caixa(dona).length], [1, 0], 'nem com o bot desconectado');
		client.ws.shards.first().status = Status.Ready;
		levantar(g);
		// O banco fechado
		bancoDoAuth.fecharBanco();
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		levantar(g);
		ok(bancoDoAuth.abrirBanco(), 'com o banco fechado, a vigia espera sem quebrar');
		m.vigia._esquecerVigia();
	}

	// ---------- O servidor se perdeu, e ninguém deixou a recuperação automática ----------
	{
		m.dados.mudarReserva(g.id, (c: any) => (c.sozinho = null));
		const antes = convites.length;
		derrubar(g, 'fora');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		derrubar(g, 'removido');
		await minuto();
		const [i] = incidentes();
		igual([i.tipo, i.confirmado !== null, caixa(dona).length], ['removido', true, 2], 'fora do ar e depois removido: o mesmo incidente muda, e quem comanda é avisado de novo');
		ok(/foi apagado, ou me tiraram dele/.test(ultimaDm(dona)) && /2 pessoas autorizaram/.test(ultimaDm(dona)) && /Nenhuma migração começa sem vocês/.test(ultimaDm(dona)), 'a mensagem diz o que houve e que a decisão é da equipe', ultimaDm(dona));
		igual(noOlho().length, 1, 'uma ocorrência só');
		ok(/não estou mais nele/.test(noOlho()[0].problema), 'com o problema de agora', noOlho()[0].problema);
		for (let k = 0; k < 100; k++) andar(HORA), await minuto();
		igual([aberta(), caixa(dona).length, convites.length], [null, 2, antes], 'quatro dias depois, nada começou sozinho, e ninguém foi incomodado de novo');
		levantar(g);
		await minuto();
		esvaziar();
	}

	// ---------- A recuperação automática ----------
	{
		m.dados.mudarReserva(g.id, (c: any) => (c.sozinho = 3));
		// O reserva ainda não está pronto
		const guardados = [...r.channels.cache.entries()];
		for (const [id, c] of guardados) if (id.startsWith('83') && !['830000000000000001', '830000000000000002'].includes(id)) r.channels.cache.delete(id);
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		const caiu = Date.now();
		await minuto(2);
		ok(/começo a migração sozinho em <t:/.test(ultimaDm(dona)), 'a mensagem da queda diz quando eu começo', ultimaDm(dona));
		const confirmado = incidentes()[0].confirmado;
		andar(3 * HORA - 2 * MINUTO);
		await minuto();
		igual([aberta(), Date.now() - confirmado < 3 * HORA], [null, true], 'um minuto antes, nada');
		await minuto();
		igual([aberta(), caixa(dona).length], [null, 2], 'na hora, a estrutura não estava pronta: não começo');
		ok(/Não consegui começar a migração sozinho/.test(ultimaDm(dona)) && /não está pronto/.test(ultimaDm(dona)), 'e digo por quê', ultimaDm(dona));
		const testes = convites.length;
		await minuto(9);
		igual(convites.length, testes, 'sem testar de novo a cada minuto');
		await minuto(30);
		igual(caixa(dona).length, 2, 'continuo tentando, sem repetir o aviso');
		for (const [id, c] of guardados) r.channels.cache.set(id, c);
		await minuto(11);
		const x = aberta();
		ok(x, 'com o reserva pronto, a migração começa sozinha');
		igual([x.por, x.cenario, incidentes()[0].sozinho !== null], [null, null, true], 'e fica registrado que foi a recuperação automática');
		ok(/o servidor principal não existe mais desde \d\d\/\d\d\/\d{4}/.test(x.motivo), 'com o motivo', x.motivo);
		ok(/Comecei a migração/.test(ultimaDm(dona)) && /3 horas/.test(ultimaDm(dona)) && /pausar ou cancelar/.test(ultimaDm(dona)), 'e quem comanda fica sabendo na hora', ultimaDm(dona));
		await passar(30);
		igual([situacaoDe(x.id, p), situacaoDe(x.id, semServidor), caixa(p).length, caixa(semServidor).length], ['notificada', 'sem_servidor', 1, 0], 'só recebe quem autorizou, e quem o Discord deixa eu alcançar');
		// O servidor volta
		levantar(g);
		await minuto();
		igual([aberta().situacao, /a equipe decide/.test(aberta().espera)], ['pausada', true], 'se o servidor volta, eu paro o que comecei sozinho');
		ok(caixa(dona).some((k) => /voltou/.test(JSON.stringify(k.p))), 'e aviso');
		m.motor.cancelar(client, x.id, dona.id);
		void caiu;
		esvaziar();

		// A equipe cancelou a que eu comecei: não insisto
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		andar(3 * HORA);
		await minuto(2);
		const y = aberta();
		ok(y && y.por === null, 'numa outra queda, vale de novo');
		m.motor.cancelar(client, y.id, dona.id);
		andar(DIA);
		await minuto(5);
		igual(aberta(), null, 'cancelada pela equipe, não começo outra por cima da decisão dela');
		levantar(g);
		await minuto();

		// A equipe já cuidou disso
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		andar(HORA);
		const z = m.motor.comecar(client, g.id, { motivo: 'a equipe começou', por: dona.id });
		m.motor.encerrar(client, z.id, dona.id);
		andar(3 * HORA);
		await minuto(15);
		igual([aberta(), incidentes()[0].sozinho], [null, null], 'se a equipe já migrou depois da queda, a automática não repete');
		// O servidor volta com uma migração da equipe aberta
		const w = m.motor.comecar(client, g.id, { motivo: 'a equipe de novo', por: dona.id });
		esvaziar();
		levantar(g);
		await minuto();
		igual(m.dados.migracaoDe(w.id).situacao, 'andando', 'uma migração que a equipe começou não para sozinha quando o servidor volta');
		ok(/A migração continua: pause ou cancele/.test(ultimaDm(dona)), 'mas eu lembro a equipe', ultimaDm(dona));
		m.motor.cancelar(client, w.id, dona.id);

		// Uma queda da qual voltei antes da hora
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		andar(2 * HORA);
		await minuto();
		levantar(g);
		await minuto();
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		andar(2 * HORA);
		await minuto(3);
		igual(aberta(), null, 'o tempo conta de novo a cada queda: duas de duas horas não viram uma de quatro');
		levantar(g);
		await minuto();
		m.dados.mudarReserva(g.id, (c: any) => (c.sozinho = null));
		esvaziar();
	}

	// ---------- O dono mudou ----------
	{
		const novo = usuario('600000000000000060', 'Dono Novo').id, segundo = usuario('600000000000000061', 'Segunda Conta').id;
		for (const id of [novo, segundo]) ligarDm(id), await entrarEm(g, { id }, { aviso: false });
		const nivel = async (id: string) => m.acesso.nivelDe(client, g.id, id, g.members.cache.get(id) ?? null);
		igual([await nivel(DONA), await nivel(novo)], [3, 0], 'antes, manda o dono de sempre');
		g.ownerId = novo;
		igual([await nivel(DONA), await nivel(novo)], [3, 1], 'no mesmo segundo da troca, antes de eu anotar, o novo só acompanha');
		await minuto();
		igual([cfg().visto.donoId, cfg().visto.antes, await nivel(DONA), await nivel(novo)], [novo, DONA, 3, 1], 'anotada a troca, por três dias quem manda continua sendo o anterior');
		igual([caixa(DONA).length, caixa(novo).length], [1, 1], 'os dois são avisados, uma vez');
		ok(/era de <@600000000000000020> e agora é de <@600000000000000060>/.test(ultimaDm(DONA)) && /quem toma um servidor não consegue levar os clientes/.test(ultimaDm(DONA)), 'com o motivo da espera', ultimaDm(DONA));
		ok((await registros()).some((l) => /O dono do servidor principal mudou/.test(l)), 'e vai para os registros');
		// Uma segunda troca não faz do invasor o "dono anterior"
		andar(HORA);
		g.ownerId = segundo;
		igual([await nivel(DONA), await nivel(novo), await nivel(segundo)], [3, 0, 1], 'passar o servidor para uma segunda conta não dá o comando a ninguém (nem no primeiro segundo)');
		await minuto();
		igual([cfg().visto.donoId, cfg().visto.antes, await nivel(DONA), await nivel(novo), await nivel(segundo)], [segundo, DONA, 3, 0, 1], 'quem manda continua sendo quem mandava antes de tudo');
		// E mesmo que ele apague o servidor
		derrubar(g, 'removido');
		igual([await m.acesso.nivelDe(client, g.id, DONA, null), await m.acesso.nivelDe(client, g.id, segundo, null)], [3, 0], 'apagado o servidor, quem comanda pela DM é a dona de verdade');
		igual([m.acesso.donoDe(client, g.id).id, m.acesso.donoDe(client, g.id).novo?.id], [DONA, segundo], 'e o painel continua dizendo que o dono tinha mudado');
		levantar(g);
		// Devolvido
		g.ownerId = DONA;
		await minuto();
		igual([cfg().visto, await nivel(DONA), await nivel(segundo)], [{ nome: g.name, donoId: DONA, desde: 0, antes: null }, 3, 0], 'devolvido ao dono de antes, tudo volta ao normal na hora');
		ok(/continua sendo a mesma pessoa/.test(ultimaDm(DONA)), 'sem dizer que há uma espera', ultimaDm(DONA));
		// Uma troca de verdade
		g.ownerId = novo;
		await minuto();
		andar(3 * DIA - 2 * MINUTO);
		igual([await nivel(DONA), await nivel(novo)], [3, 1], 'um minuto antes de completar três dias');
		andar(2 * MINUTO);
		igual([await nivel(DONA), await nivel(novo)], [0, 3], 'três dias depois, o dono novo assume');
		await minuto();
		// Sem reserva escolhido, a troca também é anotada: senão um dono novo nunca assumiria
		m.dados.mudarReserva(g.id, (c: any) => (c.servidorId = null));
		g.ownerId = DONA;
		await minuto();
		igual([cfg().visto.donoId, await nivel(novo)], [DONA, 3], 'sem servidor reserva, a troca de dono também espera');
		andar(3 * DIA);
		igual([await nivel(DONA), await nivel(novo)], [3, 0], 'e também termina');
		await minuto();
		m.dados.mudarReserva(g.id, (c: any) => ((c.servidorId = r.id), (c.visto = { nome: g.name, donoId: DONA, desde: 0, antes: null }), (c.conferido = { em: Date.now(), graves: 0, avisos: 0, restrito: true })));
		igual(await m.acesso.nivelDe(client, g.id, DONO, null), 3, 'o dono do bot sempre pode intervir');
		esvaziar();
	}

	// ---------- A conferência diária ----------
	{
		const antes = convites.length;
		await minuto(5);
		igual(convites.length, antes, 'conferido há pouco, não confiro de novo');
		andar(DIA);
		await minuto(5);
		igual([convites.length, convites.at(-1)!.apagado, cfg().conferido.graves, caixa(dona).length], [antes + 1, true, 0, 0], 'uma vez por dia eu confiro o reserva: crio um convite de teste e apago');
		// Alguém tirou a minha permissão, ou os canais, do reserva
		const guardados = [...r.channels.cache.entries()];
		r.channels.cache.clear();
		andar(DIA);
		await minuto(3);
		igual([cfg().conferido.graves > 0, caixa(dona).length], [true, 1], 'se ele deixou de estar pronto, aviso antes da emergência');
		ok(/deixou de estar pronto/.test(ultimaDm(dona)) && /Convites/.test(ultimaDm(dona)) && /a migração não começa: resolva antes/.test(ultimaDm(dona)), 'com o que falta', ultimaDm(dona));
		ok(mod('auth/migracao/comum').problemasDaReserva(g).some((x: string) => /não está pronto/.test(x)), 'e o Diagnóstico mostra');
		andar(DIA);
		await minuto(3);
		igual(caixa(dona).length, 1, 'sem repetir todo dia');
		for (const [k, v] of guardados) r.channels.cache.set(k, v);
		andar(DIA);
		await minuto(3);
		igual([cfg().conferido.graves, caixa(dona).length], [0, 1], 'resolvido, volta a ficar pronto');
		// Fora do reserva
		derrubar(r, 'removido');
		andar(DIA);
		await minuto(3);
		ok(caixa(dona).length === 2 && /não estou mais nele/i.test(ultimaDm(dona)), 'se me tiram do reserva, também aviso', ultimaDm(dona));
		ok(mod('auth/migracao/comum').problemasDaReserva(g).some((x: string) => /não estou mais no servidor reserva/.test(x)), 'e o Diagnóstico mostra');
		levantar(r);
		andar(DIA);
		await minuto(3);
		derrubar(r, 'fora');
		andar(DIA);
		await minuto(3);
		igual(caixa(dona).length, 2, 'com o reserva instável no Discord, espero ele voltar para conferir');
		levantar(r);
		await minuto();
		esvaziar();
	}

	// ---------- O reserva assume ----------
	{
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		igual([noOlho().length, incidentes()[0].fim], [1, null], 'com o principal perdido, há uma ocorrência aberta');
		await clique(dona, ID_MIG.deixarSim, { em: null });
		igual([cfg().servidorId, noOlho().length, incidentes()[0].fim !== null], [null, 0, true], 'quando o reserva vira o principal, o problema do servidor antigo é fechado');
		const total = caixa(dona).length;
		andar(DIA);
		await minuto(10);
		igual([caixa(dona).length, incidentes()[0].fim !== null, noOlho().length], [total, true, 0], 'e eu paro de vigiar um servidor que não existe mais');
		levantar(g);
		m.dados.mudarReserva(g.id, (c: any) => (c.servidorId = r.id));
		esvaziar();
	}

	// ---------- A central no próprio servidor que caiu ----------
	{
		olho.mudarConfig(outro.id, (c: any) => (c.ativo = false));
		olho.mudarConfig(g.id, (c: any) => (c.ativo = true));
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		igual([noOlho(g.id).length, caixa(dona).length], [1, 1], 'mesmo com a central no servidor que caiu, a ocorrência é guardada e a DM chega');
		levantar(g);
		await minuto();
		igual(noOlho(g.id).length, 0, 'e se fecha na volta');
		olho.mudarConfig(g.id, (c: any) => (c.ativo = false));
		derrubar(g, 'removido');
		await m.vigia.rodadaDaVigia(client);
		await minuto(2);
		igual([incidentes()[0].fim, caixa(dona).length], [null, 3], 'sem o Olho de Deus ligado, o histórico e a DM continuam');
		levantar(g);
		await minuto();
		esvaziar();
	}

	// ---------- Dois principais com o mesmo reserva, e um defeito em um deles ----------
	{
		const terceiro = criarServidor('900000000000000007', 'Terceiro', DONA);
		m.dados.mudarReserva(outro.id, (c: any) => ((c.servidorId = r.id), (c.visto = { nome: outro.name, donoId: outro.ownerId, desde: 0, antes: null })));
		m.dados.mudarReserva(terceiro.id, (c: any) => ((c.servidorId = r.id), (c.visto = { nome: terceiro.name, donoId: DONA, desde: 0, antes: null })));
		derrubar(outro, 'removido');
		await Promise.all([m.vigia.rodadaDaVigia(client), m.vigia.rodadaDaVigia(client), m.vigia.rodadaDaVigia(client)]);
		await minuto(2);
		igual([m.dados.listarIncidentes(outro.id).length, m.dados.incidenteAberto(g.id), m.dados.incidenteAberto(terceiro.id)], [1, null, null], 'cada servidor com o seu incidente, e três voltas ao mesmo tempo contam uma vez');
		levantar(outro);
		await minuto();
		igual(m.dados.incidenteAberto(outro.id), null, 'e cada um volta por si');
	}
});
