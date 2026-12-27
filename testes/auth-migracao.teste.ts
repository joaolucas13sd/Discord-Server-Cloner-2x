/* A migração de emergência, do lado do cliente e por dentro: a autorização, os convites, as DMs, quem entrou, e tudo o que pode dar errado no caminho. */
import { ate, botaoDe, botoesDe, client, comoJson, conferir, efemera, erroDoDiscord, errosNoConsole, falharVezes, idsDe, igual, ok, textos, usuarios } from './apoio/discord';
import { DIA, HORA, MINUTO, acoes, andar, bancoDoAuth, canais, cliente, contas, dados, equipe, g, mod, noDisco, outro, registros, tiposDe, tocar, verificar } from './apoio/auth-mundo';
import { autorizada, caixa, cliqueNaDm, conviteDe, convites, convitesDe, derrubar, discord, entrarEm, levantar, ligarDm, m, minuto, montarMigracao, passar, r, responder, sairDe, situacaoDe, ultimaDm, usarConvite, verificada, volta } from './apoio/auth-migracao';

const { adm, dona } = equipe;
const { comecar, pausar, retomar, cancelar, encerrar, repetirAsFalhas } = m.motor;
const auto = (p: any) => m.dados.autorizacaoDe(g.id, p.id);
const iniciar = (motivo = 'o servidor foi invadido', principal = g.id) => {
	const x = comecar(client, principal, { motivo, por: dona.id });
	ok(!x.erro, 'a migração começa', x.erro);
	return x;
};
const agora = (id: number) => m.dados.migracaoDe(id);
/** Fecha o que estiver aberto e esvazia as caixas, para a próxima parte começar do zero. */
const limpar = () => {
	const x = m.dados.migracaoAberta(g.id);
	if (x) cancelar(client, x.id, dona.id);
	for (const id of usuarios.keys()) caixa(id).length = 0;
	for (const c of [...r.members.cache.keys()]) if (c.startsWith('61')) r.members.cache.delete(c);
	bancoDoAuth.rodar('DELETE FROM autorizacoes');
	bancoDoAuth.rodar('DELETE FROM convites_soltos');
	Object.assign(discord, { falharConvite: undefined, falharApagarConvite: undefined, falharDm: undefined, semConviteRestrito: false });
	m.motor._esquecerPedidosDeConvite();
};
const recebeu = (...p: any[]) => p.map((x) => caixa(x).length);
/** O que o histórico diz desta migração. */
const avisosDe = (id: number, o: string): string[] =>
	mod('auth/eventos')
		.listarEventos(g.id, { tipo: 'migracao', porPagina: 500 })
		.eventos.map((e: any) => String(e.detalhe))
		.filter((d: string) => d.startsWith(`migração ${id}: ${o}`));

conferir('a migração (cliente e motor)', async () => {
	await montarMigracao();

	// ---------- A autorização ----------
	{
		const semConta = cliente('Sem Conta');
		let t = await tocar(semConta, 'verif:reserva', { efemera: true });
		ok(/Primeiro confirme a sua conta/.test(textos(t.r.ultimo)) && idsDe(t.r.ultimo).includes('verif:comecar') && !idsDe(t.r.ultimo).includes('verif:reservasim'), 'sem a conta confirmada, não há o que autorizar', textos(t.r.ultimo));
		await responder(semConta);
		igual(auto(semConta), null, 'e nem um botão antigo registra nada');

		const ana = verificada('Ana');
		t = await tocar(ana, 'verif:reserva');
		const tela = textos(t.r.ultimo);
		ok(efemera(t.r.respostas[0]), 'a explicação aparece só para a pessoa');
		for (const parte of [/O que você autoriza/, /na sua DM o convite do servidor reserva, \*\*só\*\* se houver uma emergência/, /O que não acontece/, /Ninguém entra no servidor por você/, /Não uso a sua conta/, /Você ainda não respondeu/, /Não autorizar não muda nada/]) ok(parte.test(tela), `a explicação diz ${parte}`, tela);
		igual(idsDe(t.r.ultimo).slice(0, 2), ['verif:reservasim', 'verif:reservanao'], 'as duas respostas estão lá, lado a lado');
		igual(auto(ana), null, 'abrir a explicação não é autorizar');

		const antes = Date.now();
		ok(/Autorizado! Mandei um comprovante/.test(await responder(ana)), 'autorizar confirma na hora');
		const a = auto(ana);
		igual([a.resposta, a.guild, a.pessoa, a.versao, a.origem, a.por], ['aceita', g.id, ana.id, 1, 'discord', null], 'fica registrado quem autorizou, onde e qual texto leu');
		ok(a.em >= antes && a.aceita_em === a.em, 'com a data');
		igual(recebeu(ana), [1], 'um comprovante na DM');
		ok(/Autorização registrada/.test(ultimaDm(ana)) && /Quem entra é você/.test(ultimaDm(ana)) && /Guarde esta mensagem/.test(ultimaDm(ana)), 'o comprovante explica', ultimaDm(ana));
		igual(idsDe(caixa(ana)[0].p), [`autdm:preciso:${g.id}`, `autdm:revogar:${g.id}`], 'e tem como pedir o convite e como revogar');
		ok(/Você já tinha autorizado/.test(await responder(ana)), 'autorizar de novo não muda nada');
		igual([recebeu(ana), tiposDe(ana.id)], [[1], ['autorizou']], 'nem manda outra mensagem, nem repete o registro');
		ok(/você autorizou em <t:/.test(textos((await tocar(ana, 'verif:conta')).r.ultimo)), 'a conta mostra a autorização');

		const bia = verificada('Bia');
		ok(/Tudo bem, não te mando nada/.test(await responder(bia, false)), 'dizer não também é uma resposta');
		igual([auto(bia).resposta, auto(bia).aceita_em, tiposDe(bia.id), recebeu(bia), bia.roles.cache.has(mod('auth/dados').lerConfig(g.id).dar[0])], ['recusada', null, ['recusou'], [0], true], 'fica registrada, sem DM, e a verificação continua igual');
		await responder(bia, false);
		igual(tiposDe(bia.id), ['recusou'], 'repetir o não também não repete o registro');
		await responder(bia, true);
		igual([auto(bia).resposta, recebeu(bia)], ['aceita', [1]], 'dá para mudar de ideia');
		const quando = auto(bia).aceita_em;
		andar(1000);
		ok(/Autorização revogada/.test(await responder(bia, false)), 'e revogar com um clique');
		igual([auto(bia).resposta, auto(bia).aceita_em === quando, auto(bia).em > quando, tiposDe(bia.id)], ['revogada', true, true, ['recusou', 'autorizou', 'revogou']], 'a revogação guarda as duas datas, e tudo fica no histórico');

		const caio = verificada('Caio');
		discord.dmFechada.add(caio.id);
		ok(/a sua DM está fechada para mim, e o convite não chegaria/.test(await responder(caio)) && auto(caio).resposta === 'aceita', 'com a DM fechada, a autorização vale, e a pessoa fica sabendo do problema antes da emergência');
		discord.dmFechada.delete(caio.id);

		// Quem autorizou e quem recusou
		const n = m.dados.contarAutorizacoes(g.id);
		igual([n.elegiveis, n.aceita, n.recusada, n.revogada, n.semResposta], [3, 2, 0, 1, 0], 'a contagem separa cada resposta');
		igual([m.dados.autorizadas(g.id), m.dados.listarAutorizacoes(g.id, 'revogada').itens.map((x: any) => x.pessoa)], [[ana.id, caio.id], [bia.id]], 'e as listas dizem quem');

		// Só vale com a conta vinculada
		await acoes.desvincular(g, caio.id, caio.id);
		igual([m.dados.estaAutorizada(g.id, caio.id), auto(caio).resposta, auto(caio).por, ['revogou', 'desvinculada'].every((t) => tiposDe(caio.id).includes(t))], [false, 'revogada', null, true], 'desvincular a conta derruba a autorização junto');
		const duda = await autorizada('Duda');
		await acoes.desvincular(g, duda.id, adm.id);
		igual([auto(duda).resposta, auto(duda).por], ['revogada', adm.id], 'se foi a equipe, fica escrito quem');
		contas.registrarConta(g.id, { id: duda.id, nome: 'duda', apelido: 'Duda' }, null);
		igual(m.dados.estaAutorizada(g.id, duda.id), false, 'verificar de novo não reativa uma autorização antiga');

		// Um botão que ficou aberto de antes de desvincular
		await acoes.desvincular(g, duda.id, duda.id);
		await responder(duda);
		igual([auto(duda).resposta, contas.contaDe(g.id, duda.id).situacao], ['revogada', 'desvinculada'], 'sem a conta vinculada, um botão antigo não autoriza nada');

		// Uma pessoa não responde por outra, e o servidor também conta
		igual([m.dados.estaAutorizada(outro.id, ana.id), m.dados.estaAutorizada(g.id, ana.id)], [false, true], 'a autorização de um servidor não vale em outro');

		// A equipe parou de pedir
		m.dados.mudarReserva(g.id, (c: any) => (c.pedir = false));
		const eva = verificada('Eva');
		ok(/a loja não está pedindo/.test(await responder(eva)) && !auto(eva), 'com o pedido desligado, um botão antigo não registra um sim');
		ok(!idsDe((await tocar(eva, 'verif:conta')).r.ultimo).includes('verif:reserva') && idsDe((await tocar(ana, 'verif:conta')).r.ultimo).includes('verif:reserva'), 'o botão some para quem nunca respondeu, e continua para quem autorizou');
		await responder(ana, false);
		igual(auto(ana).resposta, 'revogada', 'e revogar funciona sempre');
		m.dados.mudarReserva(g.id, (c: any) => (c.pedir = true));

		// Onde o botão aparece: nas respostas que só a pessoa vê, e nunca no painel do canal
		igual(idsDe(mod('auth/paineis').mensagemDoPainel(g)), ['verif:comecar', 'verif:porque'], 'o painel do canal só tem os botões da verificação');
		m.dados.mudarReserva(g.id, (c: any) => (c.pedir = false));
		ok(!idsDe((await verificar(cliente('Sem Pedido'))).final).includes('verif:reserva'), 'quem se verifica só vê o botão enquanto a equipe pede');
		m.dados.mudarReserva(g.id, (c: any) => ((c.pedir = true), (c.nota = 'O reserva é o "Rei 2" @everyone **sério**')));
		const nova = cliente('Nova');
		ligarDm(nova.id);
		const v = await verificar(nova);
		ok(idsDe(v.final).includes('verif:reserva'), 'quem acabou de se verificar já vê o botão', idsDe(v.final));
		t = await tocar(nova, 'verif:reserva');
		ok(/A loja diz:\*\* O reserva é o/.test(textos(t.r.ultimo)) && !/\*\*sério\*\*/.test(textos(t.r.ultimo)), 'o texto da equipe entra na explicação, sem formatação escondida', textos(t.r.ultimo));

		// Apagar os dados
		await responder(nova);
		contas.apagarDadosDaPessoa(g.id, nova.id);
		igual([auto(nova), m.dados.estaAutorizada(g.id, nova.id)], [null, false], 'apagar os dados da pessoa apaga a autorização');
		limpar();
	}

	// ---------- Uma migração inteira ----------
	{
		igual(comecar(client, g.id, { motivo: 'x', por: dona.id }).erro, 'ninguém autorizou receber o convite ainda', 'sem ninguém autorizado, não começa');
		const lia = await autorizada('Lia'), leo = await autorizada('Leo'), jaLa = await autorizada('Já Lá'), fechada = await autorizada('Fechada'), saiu = await autorizada('Saiu'), sumiu = await autorizada('Sumiu');
		const semResposta = verificada('Sem Resposta'), recusou = verificada('Recusou'), revogou = await autorizada('Revogou'), semConta = cliente('Só No Servidor');
		await responder(recusou, false), await responder(revogou, false);
		for (const p of [semResposta, recusou, revogou]) caixa(p).length = 0;
		await entrarEm(r, jaLa);
		discord.dmFechada.add(fechada.id);
		sairDe(g, saiu);
		const buscar = client.users.fetch;
		client.users.fetch = async (id: string) => {
			if (id === sumiu.id) throw erroDoDiscord(10013, 404);
			return buscar(id);
		};
		sairDe(g, sumiu);
		const antes = convites.length;
		const x = iniciar('o servidor foi invadido e estamos recuperando');
		igual(comecar(client, g.id, { motivo: 'de novo', por: adm.id }).erro, 'já há uma migração andando', 'duas ao mesmo tempo, não');
		igual([x.guild, x.reserva, x.por, x.cenario, x.elegiveis], [g.id, r.id, dona.id, null, m.dados.contarAutorizacoes(g.id).elegiveis], 'fica registrado quem começou, de onde e para onde');
		igual(m.dados.listarPessoas(x.id, m.relatorio.TODAS).total, 6, 'na fila só entra quem autorizou');
		const membros = r.members.cache.size;

		await volta();
		igual([recebeu(lia, leo), situacaoDe(x.id, lia)], [[1, 0], 'notificada'], 'uma pessoa de cada vez, na ordem em que autorizaram');
		await passar(9);
		igual(recebeu(leo), [0], 'a próxima espera o ritmo escolhido (10 segundos)');
		await passar(1);
		igual(recebeu(leo), [1], 'e então recebe');
		await passar(60);
		igual([lia, leo, jaLa, fechada, saiu, sumiu].map((p) => situacaoDe(x.id, p)), ['notificada', 'notificada', 'ja_estava', 'dm_fechada', 'sem_servidor', 'falhou'], 'cada um com a sua situação');
		igual(recebeu(lia, leo, jaLa, semResposta, recusou, revogou, semConta), [1, 1, 0, 0, 0, 0, 0], 'quem não autorizou, recusou, revogou ou já estava lá não recebe nada');
		igual(r.members.cache.size, membros, 'e ninguém foi colocado no servidor');
		await passar(300, 5);
		igual(recebeu(lia, leo), [1, 1], 'ninguém recebe a mesma notificação duas vezes');

		// O convite
		const [codigo] = convitesDe(lia);
		const c = conviteDe(codigo)!;
		igual([c.servidor, c.canal, c.o.maxUses, c.o.maxAge, c.o.unique, c.o.targetUsersFile, c.o.temporary, c.o.roles], [r.id, r.rulesChannelId, 1, 7 * 86_400, true, [lia.id], undefined, undefined], 'o convite é oficial, para uma entrada, por 7 dias, só para a conta dela');
		igual(new Set(convites.slice(antes).map((k) => k.codigo)).size, convites.length - antes, 'cada pessoa com o seu');
		igual(await usarConvite(semConta, codigo), false, 'outra pessoa não consegue usar');

		// A mensagem
		const dm = ultimaDm(lia);
		for (const parte of [/Motivo\*\* · o servidor foi invadido e estamos recuperando/, /Servidor principal\*\* · Rei Dos Nitros: está sendo trocado/, /Servidor de contingência\*\* · Reserva da Loja/, /Como entrar\*\* · toque em \*\*Entrar no servidor\*\* e confirme no Discord/, /Atendimento\*\* · abra um ticket/, /Você autorizou este aviso em <t:\d+:D>/, /nunca peço senha, código ou pagamento/, /Olá, Lia!/]) ok(parte.test(dm), `a mensagem diz ${parte}`, dm);
		const links = JSON.stringify(caixa(lia)[0].p.components).match(/https?:[^"\\\s)]+/g) ?? [];
		igual([...new Set(links)], [`https://discord.gg/${codigo}`], 'o único link é o convite oficial');
		igual(botoesDe(caixa(lia)[0].p).map((b) => b.label), ['Entrar no servidor', 'Gerar outro convite', 'Revogar autorização'], 'com os três botões');
		ok(caixa(lia)[0].p.allowedMentions.parse.length === 0, 'sem marcar ninguém');

		// Quem entrou
		ok(await usarConvite(lia, codigo), 'a própria pessoa entra pelo convite');
		igual([situacaoDe(x.id, lia), m.dados.pessoaDa(x.id, lia.id).convite, tiposDe(lia.id).at(-1)], ['entrou', null, 'entrou'], 'a entrada fica registrada na hora');
		igual([contas.contaDe(r.id, lia.id)?.situacao, contas.contaDe(r.id, revogou.id), contas.contaDe(r.id, semResposta.id)], ['ativa', null, null], 'a verificação dela já vale no reserva, e a de mais ninguém');
		igual(await usarConvite(lia, codigo), false, 'o convite não serve de novo');
		// O aviso do Discord se perdeu (o bot estava desligado): a conferência acha
		await entrarEm(r, leo, { aviso: false });
		igual(situacaoDe(x.id, leo), 'notificada', 'sem o aviso, ainda não sei');
		const daFechada = m.dados.pessoaDa(x.id, fechada.id);
		await minuto(11);
		igual([situacaoDe(x.id, leo), contas.contaDe(r.id, leo.id)?.situacao], ['entrou', 'ativa'], 'em até 10 minutos eu confiro e descubro');
		const conferida = m.dados.pessoaDa(x.id, fechada.id);
		igual([conferida.conferida_em > daFechada.conferida_em, conferida.em], [true, daFechada.em], 'conferir quem ainda não entrou não muda a data dela na lista');

		// Os números
		const n = m.relatorio.numerosDe(agora(x.id));
		igual([n.elegiveis, n.autorizados, n.notificacoes, n.entradas, n.jaEstavam, n.naFila, n.comConvite, n.semEntrega, n.pendencias, n.revogadas, n.taxa], [x.elegiveis, 6, 2, 3, 1, 0, 0, 3, 3, 0, 50], 'o relatório bate com o que aconteceu');
		igual(m.dados.motivosDasFalhas(x.id).map((k: any) => k.n), [1, 1, 1], 'e diz por que cada um não recebeu');

		// A equipe tenta de novo com quem não recebeu
		discord.dmFechada.delete(fechada.id);
		igual(repetirAsFalhas(client, x.id, adm.id), 3, 'os três voltam para a fila');
		await passar(60);
		igual([situacaoDe(x.id, fechada), situacaoDe(x.id, saiu), recebeu(fechada)], ['notificada', 'sem_servidor', [1]], 'quem abriu a DM recebe');
		client.users.fetch = buscar;

		// O fim
		igual(agora(x.id).situacao, 'andando', 'enquanto alguém ainda pode entrar, ela continua aberta');
		andar(8 * DIA);
		await volta();
		igual([agora(x.id).situacao, agora(x.id).fim !== null], ['concluida', true], 'com o último convite vencido, ela termina sozinha');
		ok(/A migração terminou/.test(ultimaDm(dona)), 'e quem comanda recebe os números', ultimaDm(dona));
		const logs = (await registros()).join('\n');
		ok(/Migração de emergência: começou/.test(logs) && /Migração de emergência: terminou/.test(logs) && /entrou no servidor reserva/i.test(logs), 'tudo no canal de registros');
		igual(convites.filter((k) => logs.includes(k.codigo)).length, 0, 'sem nenhum código de convite nos registros');
		igual(await usarConvite(fechada, convitesDe(fechada)[0]), false, 'um convite vencido não serve');
		discord.dmFechada.clear();
		limpar();
	}

	// ---------- O principal fora do ar ----------
	{
		const gil = await autorizada('Gil');
		await entrarEm(r, gil, { aviso: false });
		sairDe(r, gil);
		derrubar(g, 'removido');
		const x = iniciar('o servidor foi apagado');
		await passar(5);
		igual([situacaoDe(x.id, gil), recebeu(gil)], ['sem_servidor', [0]], 'sem o principal e fora do reserva, o Discord não deixa eu mandar a DM: fica registrado');
		levantar(g);
		repetirAsFalhas(client, x.id, dona.id);
		g.available = false;
		const s = usuarios.get(gil.id);
		const enviar = s.send;
		s.send = async (p: any) => ((g.available = true), await enviar(p).finally(() => (g.available = false)));
		await passar(12);
		g.available = true;
		s.send = enviar;
		ok(/Rei Dos Nitros: indisponível agora/.test(ultimaDm(gil)), 'com o principal fora, a mensagem diz que ele está indisponível', ultimaDm(gil));
		limpar();
	}

	// ---------- Revogar no meio ----------
	{
		const primeira = await autorizada('Primeira'), segunda = await autorizada('Segunda');
		const x = iniciar();
		await volta();
		const [codigo] = convitesDe(primeira);
		// Pelo botão da DM do convite
		let t = await cliqueNaDm(primeira, `autdm:revogar:${g.id}`);
		ok(/Revogar a autorização\?/.test(t.t) && /o que você recebeu deixa de valer/.test(t.t), 'revogar pela DM pede confirmação e explica', t.t);
		t = await cliqueNaDm(primeira, idsDe(t.ultimo)[0]);
		ok(/Autorização revogada/.test(t.t), 'e confirma');
		await m.motor.apagarConvites(client);
		igual([situacaoDe(x.id, primeira), conviteDe(codigo)!.apagado, await usarConvite(primeira, codigo)], ['revogou', true, false], 'o convite que ela tinha deixa de valer no Discord');
		await responder(segunda, false);
		await passar(30);
		igual([situacaoDe(x.id, segunda), recebeu(segunda)], ['revogou', [0]], 'quem revoga na fila não recebe nada');
		igual(m.relatorio.numerosDe(agora(x.id)).revogadas, 2, 'e o relatório conta as revogações');
		igual([agora(x.id).situacao], ['concluida'], 'sem mais ninguém, ela termina');
		ok(/já não vale/.test((await cliqueNaDm(primeira, `autdm:revogar:${g.id}`)).t), 'revogar de novo diz que já não vale');
		// Autorizar com a migração aberta entra na fila
		const outraVez = await autorizada('Outra Vez');
		const y = iniciar();
		await volta();
		const chegou = await autorizada('Chegou Agora');
		await responder(primeira);
		caixa(primeira).length = 0;
		await passar(30);
		igual([situacaoDe(y.id, chegou), situacaoDe(y.id, primeira), recebeu(outraVez, chegou, primeira)], ['notificada', 'notificada', [1, 1, 1]], 'quem autoriza durante a migração também recebe, uma vez só');
		// Desvincular a conta no meio
		const [doChegou] = convitesDe(chegou);
		await acoes.desvincular(g, chegou.id, chegou.id);
		await m.motor.apagarConvites(client);
		igual([situacaoDe(y.id, chegou), conviteDe(doChegou)!.apagado], ['revogou', true], 'quem desvincula a conta sai da migração, e o convite dela deixa de valer');
		// A autorização foi guardada, e o bot parou antes de pôr a pessoa na fila
		const fora = verificada('Fora Da Fila');
		m.dados.guardarResposta(g.id, fora.id, true);
		igual(situacaoDe(y.id, fora), undefined, 'autorizada, mas fora da fila');
		ok(/Você já tinha autorizado/.test(await responder(fora)) && situacaoDe(y.id, fora) === 'pendente', 'tocar de novo em Autorizar põe a pessoa na fila');
		limpar();
	}

	// ---------- Entre criar o convite e mandar ----------
	{
		const p = await autorizada('No Meio');
		const x = iniciar();
		const criar = r.invites.create;
		r.invites.create = async (...a: any[]) => {
			const k = await criar(...a);
			await responder(p, false);
			return k;
		};
		await volta();
		r.invites.create = criar;
		await m.motor.apagarConvites(client);
		igual([situacaoDe(x.id, p), recebeu(p), convites.at(-1)!.apagado], ['revogou', [0], true], 'quem revoga no instante em que o convite nasce não recebe, e o convite é apagado');
		limpar();

		const q = await autorizada('Parou');
		const y = iniciar();
		r.invites.create = async (...a: any[]) => {
			const k = await criar(...a);
			pausar(client, y.id, adm.id);
			return k;
		};
		await volta();
		r.invites.create = criar;
		igual([agora(y.id).situacao, situacaoDe(y.id, q), recebeu(q)], ['pausada', 'pendente', [0]], 'pausar nesse instante segura a mensagem');
		const total = convites.length;
		retomar(client, y.id, adm.id);
		await volta();
		igual([situacaoDe(y.id, q), recebeu(q), convites.length], ['notificada', [1], total], 'e, ao retomar, o mesmo convite é aproveitado');
		limpar();
	}

	// ---------- Pausar, retomar, encerrar e cancelar ----------
	{
		const fila = [];
		for (let k = 0; k < 6; k++) fila.push(await autorizada(`Fila ${k}`));
		const x = iniciar();
		await passar(11);
		igual(recebeu(...fila), [1, 1, 0, 0, 0, 0], 'duas receberam');
		igual([pausar(client, x.id, adm.id), pausar(client, x.id, adm.id)], [true, false], 'pausar duas vezes não faz nada de novo');
		await passar(120, 5);
		igual([recebeu(...fila), agora(x.id).situacao], [[1, 1, 0, 0, 0, 0], 'pausada'], 'pausada, ninguém recebe');
		ok(await usarConvite(fila[0], convitesDe(fila[0])[0]) && situacaoDe(x.id, fila[0]) === 'entrou', 'mas quem já tinha o convite entra, e eu registro');
		igual([retomar(client, x.id, adm.id), retomar(client, x.id, adm.id)], [true, false], 'retomar uma vez');
		await passar(11);
		igual(recebeu(...fila), [1, 1, 1, 1, 0, 0], 'continua de onde parou, sem repetir');
		// Encerrar: quem tem o convite ainda entra
		igual([encerrar(client, x.id, adm.id), encerrar(client, x.id, adm.id), cancelar(client, x.id, adm.id)], [true, false, false], 'encerrar uma vez, e depois não dá para cancelar');
		await passar(60, 5);
		igual(recebeu(...fila), [1, 1, 1, 1, 0, 0], 'encerrada, ninguém mais recebe');
		ok(await usarConvite(fila[1], convitesDe(fila[1])[0]) && situacaoDe(x.id, fila[1]) === 'entrou', 'os convites que saíram continuam valendo, e a entrada é registrada');
		// Uma nova, cancelada no meio
		const y = iniciar('de novo');
		await passar(25);
		igual([situacaoDe(y.id, fila[0]), situacaoDe(y.id, fila[1])], ['ja_estava', 'ja_estava'], 'quem já migrou não é avisado de novo');
		const naMao = fila.filter((p) => situacaoDe(y.id, p) === 'notificada');
		igual(naMao.length, 3, 'três com o convite na mão');
		igual([cancelar(client, y.id, dona.id), cancelar(client, y.id, dona.id)], [true, false], 'cancelar uma vez');
		await m.motor.apagarConvites(client);
		igual(await Promise.all(naMao.map((p) => usarConvite(p, convitesDe(p).at(-1)))), [false, false, false], 'cancelada, os convites que ninguém usou deixam de valer');
		igual([r.members.cache.has(fila[0].id), r.members.cache.has(fila[1].id)], [true, true], 'e quem já entrou continua lá');
		const total = recebeu(...fila);
		await passar(60, 5);
		igual(recebeu(...fila), total, 'e ninguém recebe mais nada');
		igual([retomar(client, y.id, adm.id), repetirAsFalhas(client, y.id, adm.id)], [false, 0], 'uma migração cancelada não volta');
		limpar();
	}

	// ---------- O convite venceu, e pedir outro ----------
	{
		const p = await autorizada('Demorou'), q = await autorizada('Outra');
		let t = await cliqueNaDm(p, `autdm:preciso:${g.id}`);
		ok(/está funcionando normalmente/.test(t.t) && !convitesDe(p).length && t.adiado.flags, 'sem migração, "Preciso do convite" diz que está tudo bem', t.t);
		const x = iniciar();
		await passar(11);
		const [velho] = convitesDe(p);
		andar(MINUTO);
		t = await cliqueNaDm(p, `autdm:novo:${x.id}`);
		const novo = /discord\.gg\/(\w+)/.exec(JSON.stringify(t.ultimo.components))?.[1];
		ok(/O seu convite/.test(t.t) && novo && novo !== velho, 'a pessoa pede outro convite, e ele sai na hora', t.t);
		await m.motor.apagarConvites(client);
		igual([conviteDe(velho)!.apagado, conviteDe(novo!)!.o.targetUsersFile, await usarConvite(p, velho)], [true, [p.id], false], 'o anterior deixa de valer');
		ok(/Espere um minuto/.test((await cliqueNaDm(p, `autdm:novo:${x.id}`)).t), 'pedir sem parar, não');
		igual((await cliqueNaDm(q, `autdm:novo:${x.id}`)).ultimo && convites.at(-1)!.o.targetUsersFile, [q.id], 'cada um só recebe o próprio');
		andar(8 * DIA);
		igual(await usarConvite(p, novo), false, 'o convite venceu');
		await volta();
		igual(agora(x.id).situacao, 'concluida', 'e a migração terminou');
		t = await cliqueNaDm(p, `autdm:novo:${x.id}`);
		const ultimo = /discord\.gg\/(\w+)/.exec(JSON.stringify(t.ultimo.components))?.[1];
		ok(ultimo && (await usarConvite(p, ultimo)), 'quem demorou ainda consegue um convite que funciona');
		igual([situacaoDe(x.id, p), (await m.motor.conviteParaQuemPediu(client, g.id, p.id)).recusa], ['entrou', 'espere'], 'e a entrada é registrada');
		andar(2 * MINUTO);
		ok(/Você já está no servidor reserva/.test((await cliqueNaDm(p, `autdm:novo:${x.id}`)).t), 'quem já está lá não ganha outro');
		// Botões que não são dela
		const ninguem = verificada('Ninguém');
		ok(/Não encontrei a sua autorização/.test((await cliqueNaDm(ninguem, `autdm:novo:${x.id}`)).t) && /Não encontrei/.test((await cliqueNaDm(ninguem, `autdm:preciso:${g.id}`)).t), 'quem nunca autorizou não consegue convite com um botão copiado');
		ok(/Não encontrei/.test((await cliqueNaDm(p, 'autdm:novo:999999')).t) && /Não consigo ver/.test((await cliqueNaDm(p, 'autdm:novo:abc')).t), 'nem com um botão inventado');
		await responder(q, false);
		ok(/Você revogou esta autorização/.test((await cliqueNaDm(q, `autdm:preciso:${g.id}`)).t), 'nem depois de revogar');
		limpar();

		// Um convite antigo na ficha não é reaproveitado perto de vencer
		const z = await autorizada('Perto De Vencer');
		const y = iniciar();
		m.dados.passarPessoa(y.id, z.id, ['pendente'], { convite: 'Conv0001', convite_ate: Date.now() + DIA });
		await volta();
		ok(!convitesDe(z).includes('Conv0001') && convitesDe(z).length === 1, 'um convite com pouco tempo é trocado antes de sair');
		igual(m.dados.convitesSoltos(5).map((c: any) => c.codigo), ['Conv0001'], 'e o antigo vai para a lista dos que devo apagar');
		// Pausada e cancelada
		pausar(client, y.id, adm.id);
		andar(2 * MINUTO);
		ok(/A equipe pausou/.test((await cliqueNaDm(z, `autdm:novo:${y.id}`)).t), 'com a migração pausada, o pedido espera');
		cancelar(client, y.id, adm.id);
		ok(/funcionando normalmente/.test((await cliqueNaDm(z, `autdm:novo:${y.id}`)).t), 'e, cancelada, não sai convite');
		limpar();
	}

	// ---------- O Discord falha ----------
	{
		const [a, b, c, d] = [await autorizada('Falha A'), await autorizada('Falha B'), await autorizada('Falha C'), await autorizada('Falha D')];
		// Uma vez só: ela volta para a fila, e as outras não esperam
		discord.falharConvite = falharVezes(1, () => erroDoDiscord(0, 503));
		const x = iniciar();
		await volta();
		igual([situacaoDe(x.id, a), m.dados.pessoaDa(x.id, a.id).tentativas, recebeu(a)], ['pendente', 1, [0]], 'o Discord falhou ao criar o convite: ela espera');
		await passar(3);
		igual(recebeu(a, b), [0, 1], 'e a próxima não fica esperando por ela');
		await passar(120, 5);
		igual([situacaoDe(x.id, a), recebeu(a, b, c, d)], ['notificada', [1, 1, 1, 1]], 'depois ela recebe, uma vez só');
		limpar();

		// O Discord inteiro: três seguidas e eu espero
		for (const p of [a, b, c, d]) await responder(p);
		for (const p of [a, b, c, d]) caixa(p).length = 0;
		const y = iniciar();
		discord.falharConvite = () => erroDoDiscord(0, 503);
		await volta();
		await passar(1);
		igual([agora(y.id).seguidas, agora(y.id).espera], [2, null], 'duas falhas ainda podem ser só com aquelas pessoas');
		await passar(1);
		igual([agora(y.id).espera, agora(y.id).situacao, agora(y.id).proxima > Date.now()], ['o Discord não está respondendo', 'andando', true], 'três pessoas seguidas sem resposta é o Discord: espero');
		const tentativas = m.dados.pessoaDa(y.id, d.id).tentativas;
		await passar(20);
		igual(m.dados.pessoaDa(y.id, d.id).tentativas, tentativas, 'sem gastar as tentativas de ninguém');
		await passar(900, 5);
		igual(avisosDe(y.id, 'esperando').length, 1, 'e o registro sai uma vez, não a cada tentativa');
		discord.falharConvite = undefined;
		await passar(900, 5);
		igual([recebeu(a, b, c, d), agora(y.id).espera], [[1, 1, 1, 1], null], 'quando ele volta, todos recebem, uma vez cada');
		limpar();

		// Uma pessoa que nunca dá certo
		const nunca = await autorizada('Nunca'), sempre = await autorizada('Sempre');
		discord.falharDm = (id) => (id === nunca.id ? erroDoDiscord(0, 500) : undefined);
		const z = iniciar();
		await passar(3 * 3600, 20);
		igual([situacaoDe(z.id, nunca), m.dados.pessoaDa(z.id, nunca.id).tentativas, situacaoDe(z.id, sempre), tiposDe(nunca.id).includes('convite_falhou')], ['falhou', 6, 'notificada', true], 'depois de seis falhas com a mesma pessoa eu desisto dela, e registro');
		ok(m.dados.pessoaDa(z.id, nunca.id).convite === null, 'e solto o convite dela');
		repetirAsFalhas(client, z.id, adm.id);
		await volta();
		igual([situacaoDe(z.id, nunca), m.dados.pessoaDa(z.id, nunca.id).tentativas], ['pendente', 1], 'tentar de novo dá a ela as seis tentativas outra vez');
		limpar();

		// A DM pode ter saído mesmo com o erro: o Discord recebe o mesmo código e não repete
		const nonces: any[] = [];
		const dupla = await autorizada('Dupla');
		discord.falharDm = (_id, p) => (nonces.push([p.nonce, p.enforceNonce]), nonces.length === 1 ? erroDoDiscord(0, 502) : undefined);
		iniciar();
		await passar(120, 5);
		igual([nonces.length, nonces[0][0] === nonces[1]?.[0], nonces[0][1], recebeu(dupla)], [2, true, true, [1]], 'a segunda tentativa leva o mesmo código da primeira: o Discord não entrega em dobro');
		limpar();
	}

	// ---------- O Discord pede calma, ou só a equipe resolve ----------
	{
		const a = await autorizada('Calma A'), b = await autorizada('Calma B');
		discord.falharDm = falharVezes(1, () => erroDoDiscord(40003, 429));
		const x = iniciar();
		await volta();
		igual([situacaoDe(x.id, a), m.dados.pessoaDa(x.id, a.id).tentativas, /pediu uma pausa/.test(agora(x.id).espera)], ['pendente', 0, true], 'o Discord pediu uma pausa: ninguém perde a vez');
		await passar(29 * 60, 30);
		igual(recebeu(a, b), [0, 0], 'por meia hora, nenhuma mensagem');
		await passar(120, 5);
		igual(recebeu(a, b), [1, 1], 'e depois eu continuo sozinho');
		limpar();

		for (const p of [a, b]) await responder(p), (caixa(p).length = 0);
		discord.falharDm = falharVezes(1, () => erroDoDiscord(40003, 429));
		const k = iniciar();
		await volta();
		pausar(client, k.id, adm.id), retomar(client, k.id, adm.id);
		igual([agora(k.id).espera, agora(k.id).proxima, agora(k.id).seguidas], [null, 0, 0], 'se a equipe retoma, não espero o que faltava');
		await volta();
		igual(recebeu(a, b), [0, 1], 'e a fila anda na hora, a começar por quem ainda não tentei');
		limpar();

		await responder(a);
		caixa(a).length = 0;
		discord.falharConvite = falharVezes(1, () => erroDoDiscord(30016, 400));
		const limite = iniciar();
		await volta();
		ok(/limite de 1000 convites/.test(agora(limite.id).espera), 'com o limite de convites do Discord, espero os primeiros serem usados');
		limpar();

		await responder(a);
		for (const p of [a, dona, adm]) caixa(p).length = 0;
		m.dados.mudarReserva(g.id, (c: any) => (c.responsaveis = [adm.id]));
		discord.falharConvite = () => erroDoDiscord(50013, 403);
		const y = iniciar();
		await volta();
		igual([agora(y.id).situacao, /Criar convite/.test(agora(y.id).espera), recebeu(dona, adm)], ['pausada', true, [1, 1]], 'sem permissão para convidar, paro e aviso quem comanda');
		ok(/A migração parou/.test(ultimaDm(dona)) && idsDe(caixa(dona)[0].p).includes(`mig:abrir:${g.id}`), 'com o botão que abre o painel');
		discord.falharConvite = undefined;
		retomar(client, y.id, adm.id);
		await passar(2);
		igual(recebeu(a), [1], 'resolvido e retomado, continua');
		limpar();

		// O reserva caiu, ou me tiraram dele
		await responder(a);
		for (const p of [a, dona, adm]) caixa(p).length = 0;
		const z = iniciar();
		derrubar(r, 'fora');
		await volta();
		igual([agora(z.id).situacao, /fora do ar/.test(agora(z.id).espera)], ['andando', true], 'com o reserva instável, espero');
		derrubar(r, 'removido');
		await passar(120, 5);
		igual([agora(z.id).situacao, /não estou mais no servidor reserva/.test(agora(z.id).espera), recebeu(a)], ['pausada', true, [0]], 'fora do reserva, paro: ninguém recebe um convite para lugar nenhum');
		levantar(r);
		m.dados.mudarReserva(g.id, (c: any) => (c.responsaveis = []));
		limpar();

		// Sem canal em que eu possa convidar
		await responder(a);
		caixa(a).length = 0;
		const guardados = [...r.channels.cache.entries()];
		r.channels.cache.clear();
		const w = iniciar();
		await volta();
		igual([agora(w.id).situacao, /não há canal/.test(agora(w.id).espera)], ['pausada', true], 'sem nenhum canal para o convite, paro e digo');
		for (const [k, v] of guardados) r.channels.cache.set(k, v);
		limpar();

		// O Discord recusa o convite que só uma conta usa
		await responder(a);
		caixa(a).length = 0;
		discord.semConviteRestrito = true;
		iniciar();
		await volta();
		const [comum] = convitesDe(a);
		igual([conviteDe(comum)!.o.targetUsersFile, conviteDe(comum)!.o.maxUses], [undefined, 1], 'sem o convite restrito, vai o comum, que serve para uma entrada só');
		limpar();

		// O texto da equipe foi recusado pelo Discord
		await responder(a);
		caixa(a).length = 0;
		m.dados.mudarReserva(g.id, (c: any) => (c.aviso.titulo = 'TÍTULO RECUSADO'));
		discord.falharDm = (_id, p) => (comoJson(p).includes('TÍTULO RECUSADO') ? erroDoDiscord(50035, 400) : undefined);
		iniciar();
		await volta();
		ok(convitesDe(a).length === 1 && /estamos em outro endereço/.test(ultimaDm(a)), 'se o Discord recusa a mensagem personalizada, vai a padrão: o convite tem que chegar', ultimaDm(a));
		m.dados.mudarReserva(g.id, (c: any) => (c.aviso = m.dados.avisoPadrao()));
		limpar();
	}

	// ---------- A mensagem sempre sai ----------
	{
		// Um texto cheio de variáveis passa na conferência com nomes comuns, e o motivo pode vir cheio de símbolos (cada um conta em dobro)
		const { mensagemDoConvite, problemaDoAviso } = m.mensagens;
		const pior = '*'.repeat(100);
		let aceitos = 0;
		const ruins: string[] = [];
		for (let n = 1; n <= 150; n++)
			for (const v of ['{motivo}', '{servidor}', '{pessoa}', '{reserva}', '{servidor} é o {reserva}: {motivo}\n']) {
				const aviso = { titulo: v.slice(0, 100), texto: v.repeat(n).slice(0, 1200), atendimento: v };
				if (problemaDoAviso(aviso)) continue;
				aceitos++;
				const dados = { migracao: 1, servidor: pior, reserva: pior, pessoa: pior, motivo: '*'.repeat(300), fora: false, convite: { codigo: 'x', ate: Date.now() }, autorizouEm: Date.now(), principalId: '1', aviso };
				try {
					const { completa, simples } = mensagemDoConvite(dados);
					for (const p of [completa, simples()]) if (textos(p).length > 4000) ruins.push(`${v} × ${n}: ${textos(p).length}`);
				} catch (e) {
					ruins.push(`${v} × ${n}: ${String(e).slice(0, 60)}`);
				}
			}
		ok(aceitos > 20, 'há textos assim que o painel aceita', aceitos);
		igual(ruins, [], 'todo texto que o painel aceita vira uma mensagem que o Discord aceita');

		// O nome de quem recebe é escrito por ela: não pode virar um link nem formatação
		const dados = { migracao: 1, servidor: 'Loja', reserva: 'Loja 2', pessoa: '**Ana** [clique](https://golpe.example)', motivo: 'caiu', fora: false, convite: { codigo: 'x', ate: Date.now() }, autorizouEm: Date.now(), principalId: '1', aviso: m.dados.avisoPadrao() };
		const { completa, simples } = mensagemDoConvite(dados);
		for (const [nome, p] of [['completa', completa], ['simples', simples()]] as const) ok(textos(p).includes('Olá, \\*\\*Ana\\*\\* \\[clique]'), `na mensagem ${nome}, o nome aparece como foi escrito`, textos(p));
		igual([/<a?:\w+:\d+>/.test(comoJson(completa)), /<a?:\w+:\d+>/.test(comoJson(simples())), botoesDe(simples()).some((b) => b.emoji)], [true, false, false], 'a versão simples não depende de nenhum ícone: é ela que vai se o Discord recusar um');
		igual(botoesDe(simples()).map((b) => b.url ?? b.custom_id), botoesDe(completa).map((b) => b.url ?? b.custom_id), 'e tem os mesmos botões');

		// O comprovante só fala da página se ela existir
		const comprovante = (pagina: string | null) => textos(m.mensagens.comprovante({ principalId: g.id, servidor: 'Loja', em: Date.now(), pagina }));
		ok(comprovante('https://loja.example/auth/contingencia').includes('Se eu não responder, abra https://loja.example/auth/contingencia'), 'o comprovante diz onde ir se eu não responder');
		ok(!/Se eu não responder/.test(comprovante(null)) && !/null|undefined/.test(comprovante(null)), 'e não fala da página se ela estiver desligada');
	}

	// ---------- Um erro meu com uma pessoa ----------
	{
		const estragada = await autorizada('Estragada'), depois = await autorizada('Depois Dela');
		const x = iniciar();
		// Um defeito que só acontece ao montar a mensagem dela
		let naVez = false;
		const nome = g.name;
		Object.defineProperty(g, 'name', {
			configurable: true,
			get() {
				if (naVez) throw ((naVez = false), new TypeError('defeito de teste'));
				return nome;
			},
		});
		const rodarPor = async (segundos: number) => {
			for (let k = 0; k < segundos; k++) {
				andar(1000);
				naVez = m.dados.proximaPessoa(x.id)?.pessoa === estragada.id;
				await volta();
			}
		};
		await rodarPor(30);
		igual([recebeu(depois), situacaoDe(x.id, estragada)], [[1], 'pendente'], 'um erro meu com uma pessoa não segura as outras');
		await rodarPor(600);
		Object.defineProperty(g, 'name', { configurable: true, writable: true, enumerable: true, value: nome });
		igual([situacaoDe(x.id, estragada), recebeu(estragada, depois), m.dados.motivosDasFalhas(x.id)[0]?.motivo], ['falhou', [0, 1], 'tive um erro interno ao preparar este convite'], 'depois de três tentativas ela aparece no relatório, com o motivo');
		igual(m.dados.pessoaDa(x.id, estragada.id).tentativas, 3, 'três, nem mais nem menos');
		igual(convitesDe(estragada).length + convites.filter((c) => c.o.targetUsersFile?.[0] === estragada.id && !c.apagado && !m.dados.convitesSoltos(20).some((s: any) => s.codigo === c.codigo)).length, 0, 'e nenhum convite dela fica solto');
		limpar();
	}

	// ---------- O bot reinicia no meio ----------
	{
		const fila: any[] = [];
		for (let k = 0; k < 5; k++) fila.push(await autorizada(`Reinício ${k}`));
		const reiniciar = () => {
			bancoDoAuth.fecharBanco();
			ok(bancoDoAuth.abrirBanco(), 'o banco abre de novo', bancoDoAuth.problemaDoBanco());
			m.motor._esquecerPedidosDeConvite();
		};
		const x = iniciar();
		await passar(11);
		reiniciar();
		igual([agora(x.id).situacao, fila.map((p) => situacaoDe(x.id, p))], ['andando', ['notificada', 'notificada', 'pendente', 'pendente', 'pendente']], 'reiniciado, sei exatamente onde parei');
		await passar(10);
		igual(recebeu(...fila), [1, 1, 1, 0, 0], 'e sigo pela próxima');
		// Caiu depois de a DM sair e antes de eu anotar
		const antes = m.dados.pessoaDa(x.id, fila[2].id);
		m.dados.passarPessoa(x.id, fila[2].id, ['notificada'], { situacao: 'enviando', em: caixa(fila[2])[0].createdTimestamp - 300, notificada_em: null });
		reiniciar();
		const total = convites.length;
		await passar(12);
		igual([situacaoDe(x.id, fila[2]), recebeu(fila[2]), m.dados.pessoaDa(x.id, fila[2].id).convite === antes.convite], ['notificada', [1], true], 'a mensagem que já tinha saído não sai de novo');
		// Caiu antes de a DM sair
		caixa(fila[3]).length = 0;
		const outros = convites.length;
		m.dados.passarPessoa(x.id, fila[3].id, ['pendente', 'notificada'], { situacao: 'enviando', em: Date.now() - 2000, convite: 'Conv0002', convite_ate: Date.now() + 7 * DIA, notificada_em: null });
		reiniciar();
		await passar(12);
		igual([situacaoDe(x.id, fila[3]), recebeu(fila[3]), convitesDe(fila[3])], ['notificada', [1], ['Conv0002']], 'e a que não tinha saído sai agora, com o mesmo convite');
		ok(convites.length - outros <= 1 && total <= outros, 'sem criar convite à toa');
		// Entrou enquanto o bot estava desligado, no meio do envio
		await passar(20);
		await entrarEm(r, fila[4], { aviso: false });
		m.dados.passarPessoa(x.id, fila[4].id, ['notificada'], { situacao: 'enviando', em: Date.now() - 2000 });
		reiniciar();
		await passar(2);
		igual([situacaoDe(x.id, fila[4]), recebeu(fila[4])], ['entrou', [1]], 'quem entrou com o bot desligado é reconhecido');
		// Pausada continua pausada
		pausar(client, x.id, adm.id);
		reiniciar();
		await passar(30);
		igual(agora(x.id).situacao, 'pausada', 'uma migração pausada continua pausada depois de reiniciar');
		limpar();
	}

	// ---------- Dois servidores ao mesmo tempo ----------
	{
		m.dados.mudarReserva(outro.id, (c: any) => Object.assign(c, { servidorId: r.id, pedir: true, ritmo: 5 }));
		const daqui = await autorizada('Daqui'), dela = await autorizada('De Lá', outro);
		const nosDois = await autorizada('Nos Dois');
		const la = await entrarEm(outro, nosDois);
		contas.registrarConta(outro.id, { id: la.id, nome: 'nosdois', apelido: 'Nos Dois' }, null);
		const x = iniciar();
		await passar(30);
		igual([recebeu(daqui, dela, nosDois), m.dados.migracaoAberta(outro.id)], [[1, 0, 1], null], 'a migração de um servidor não avisa os clientes do outro');
		const y = iniciar('outro motivo', outro.id);
		await passar(30);
		igual([recebeu(dela, nosDois), situacaoDe(y.id, nosDois)], [[1, 1], undefined], 'quem autorizou só em um servidor só é avisado por ele');
		ok(/outro motivo/.test(ultimaDm(dela)) && /Outro Servidor/.test(ultimaDm(dela)), 'e cada mensagem fala do servidor certo');
		cancelar(client, y.id, dona.id);
		await m.motor.apagarConvites(client);
		igual([agora(x.id).situacao, conviteDe(convitesDe(daqui)[0])!.apagado, conviteDe(convitesDe(dela)[0])!.apagado], ['andando', false, true], 'cancelar uma não mexe na outra');
		ok(await usarConvite(nosDois, convitesDe(nosDois)[0]), 'quem é dos dois entra');
		igual([situacaoDe(x.id, nosDois), contas.contaDe(r.id, nosDois.id)?.situacao], ['entrou', 'ativa'], 'e conta uma vez só');
		m.dados.mudarReserva(outro.id, (c: any) => Object.assign(c, { servidorId: null, pedir: false }));
		limpar();
	}

	// ---------- A mensagem que talvez tenha saído ----------
	{
		// O Discord entregou a DM, e a resposta dele se perdeu
		const a = await autorizada('Resposta Perdida');
		const x = iniciar();
		const u = usuarios.get(a.id);
		const enviar = u.send;
		let vezes = 0;
		u.send = async (p: any) => {
			vezes++;
			await enviar(p);
			throw erroDoDiscord(0, 502);
		};
		await volta();
		igual([situacaoDe(x.id, a), vezes, recebeu(a)], ['pendente', 1, [1]], 'o Discord entregou, mas eu não soube');
		// Antes de eu conseguir procurar, outra falha; e a equipe ainda pausa e retoma
		const buscar = r.members.fetch;
		r.members.fetch = async () => {
			throw erroDoDiscord(0, 503);
		};
		await passar(120, 5);
		igual(m.dados.pessoaDa(x.id, a.id).tentativas, 2, 'da segunda vez, nem consegui ver se ela já tinha entrado');
		r.members.fetch = buscar;
		pausar(client, x.id, adm.id), retomar(client, x.id, adm.id);
		await passar(3600, 20);
		igual([situacaoDe(x.id, a), vezes, recebeu(a)], ['notificada', 1, [1]], 'antes de mandar outra eu procuro na DM: ela não recebe duas vezes');
		u.send = enviar;
		// O convite foi trocado: a mensagem antiga leva a um que não vale mais, e não conta como entregue
		m.dados.passarPessoa(x.id, a.id, ['notificada'], { situacao: 'pendente', convite_ate: Date.now() + DIA, tentar_em: 0 });
		await passar(12);
		igual([situacaoDe(x.id, a), recebeu(a), new Set(convitesDe(a)).size], ['notificada', [2], 2], 'com o convite trocado, a mensagem nova sai');
		m.dados.passarPessoa(x.id, a.id, ['notificada'], { situacao: 'pendente', convite_ate: Date.now() + DIA, tentar_em: 0 });
		discord.falharDm = falharVezes(1, () => erroDoDiscord(0, 502));
		await passar(3600, 20);
		igual([situacaoDe(x.id, a), recebeu(a), new Set(convitesDe(a)).size], ['notificada', [3], 3], 'mesmo depois de uma falha: a que eu procuro é a que leva ao convite de agora');
		limpar();

		// Entrou pelo convite que eu não sabia se tinha chegado
		const b = await autorizada('Entrou Sem Eu Ver');
		const y = iniciar();
		const v = usuarios.get(b.id);
		const mandar = v.send;
		v.send = async (p: any) => {
			await mandar(p);
			throw erroDoDiscord(0, 502);
		};
		await volta();
		conviteDe(convitesDe(b)[0])!.usos++;
		await entrarEm(r, b, { aviso: false });
		await passar(120, 5);
		v.send = mandar;
		igual([situacaoDe(y.id, b), tiposDe(b.id).at(-1), contas.contaDe(r.id, b.id)?.situacao], ['entrou', 'entrou', 'ativa'], 'quem entrou por ele conta como entrada, e não como quem já estava lá');
		limpar();
	}

	// ---------- Dois convites ao mesmo tempo, não ----------
	{
		const p = await autorizada('Pediu Na Hora');
		const x = iniciar();
		const u = usuarios.get(p.id);
		const enviar = u.send;
		let noMeio: any;
		u.send = async (k: any) => {
			noMeio = await m.motor.conviteParaQuemPediu(client, g.id, p.id);
			return enviar(k);
		};
		await volta();
		u.send = enviar;
		const dela = convites.filter((c) => c.o.targetUsersFile?.[0] === p.id).length;
		igual([noMeio, recebeu(p), dela, await usarConvite(p, convitesDe(p)[0])], [{ recusa: 'enviando' }, [1], 1, true], 'quem pede no segundo em que a DM está saindo não ganha outro, e o da DM funciona');
		igual(situacaoDe(x.id, p), 'entrou', 'e entra por ele');
		limpar();

		// Ao contrário: a fila chega na pessoa enquanto o Discord cria o convite que ela pediu
		const q = await autorizada('A Fila Chegou');
		const y = iniciar();
		const v = usuarios.get(q.id);
		const mandar = v.send;
		const criar = r.invites.create;
		let soltar = () => {};
		const segura = new Promise<void>((k) => (soltar = k));
		v.send = async (k: any) => (await segura, mandar(k));
		r.invites.create = async (...a: any[]) => {
			r.invites.create = criar;
			const k = await criar(...a);
			void volta();
			await ate(() => situacaoDe(y.id, q) === 'enviando', 2000);
			return k;
		};
		const pedido = await m.motor.conviteParaQuemPediu(client, g.id, q.id);
		soltar();
		await volta();
		v.send = mandar;
		await m.motor.apagarConvites(client);
		igual([pedido, situacaoDe(y.id, q), recebeu(q)], [{ recusa: 'enviando' }, 'notificada', [1]], 'se a fila chega nela ao mesmo tempo, vale o convite da DM');
		igual([convites.filter((c) => c.o.targetUsersFile?.[0] === q.id && !c.apagado).length, await usarConvite(q, convitesDe(q)[0])], [1, true], 'sobra um convite só, e é o que ela recebeu');
		limpar();

		// O bot parou no meio desta pessoa, e a equipe encerrou a migração antes de eu voltar a ela
		const s = await autorizada('Ficou No Meio');
		const z = iniciar();
		m.dados.passarPessoa(z.id, s.id, ['pendente'], { situacao: 'enviando', convite: 'Conv0001', convite_ate: Date.now() + 7 * DIA });
		encerrar(client, z.id, adm.id);
		igual((await m.motor.conviteParaQuemPediu(client, g.id, s.id)).recusa, 'enviando', 'no primeiro minuto, a mensagem ainda pode estar saindo');
		andar(2 * MINUTO);
		ok('convite' in (await m.motor.conviteParaQuemPediu(client, g.id, s.id)), 'depois disso, ela pede e recebe');
		limpar();
	}

	// ---------- O que protege mesmo quando algo se perde no caminho ----------
	{
		const base = await autorizada('Base'), solta = await autorizada('Solta');
		const { elegiveis } = m.dados.contarAutorizacoes(g.id);
		// O bot parou entre desvincular a conta e anotar a revogação
		contas.desvincularConta(g.id, solta.id, solta.id);
		igual([auto(solta).resposta, m.dados.estaAutorizada(g.id, solta.id), m.dados.autorizadas(g.id), m.dados.contarAutorizacoes(g.id).elegiveis], ['aceita', false, [base.id], elegiveis - 1], 'sem a conta vinculada a autorização não vale, mesmo que a revogação não tenha sido anotada');

		// A autorização é conferida de novo na hora de cada pessoa
		const semValer = (id: string) => bancoDoAuth.rodar("UPDATE autorizacoes SET resposta = 'revogada' WHERE pessoa = ?", id);
		let x = iniciar();
		semValer(base.id);
		const total = convites.length;
		await volta();
		igual([situacaoDe(x.id, base), recebeu(base), convites.length], ['revogou', [0], total], 'sem a autorização, nem o convite é criado');
		limpar();
		await responder(base);
		caixa(base).length = 0;
		x = iniciar();
		const criar = r.invites.create;
		r.invites.create = async (...a: any[]) => {
			const k = await criar(...a);
			semValer(base.id);
			return k;
		};
		await volta();
		r.invites.create = criar;
		igual([situacaoDe(x.id, base), recebeu(base), m.dados.convitesSoltos(9).length], ['revogou', [0], 1], 'e é conferida outra vez antes de a mensagem sair');
		limpar();

		// Cancelada enquanto o Discord criava o convite
		await responder(base);
		caixa(base).length = 0;
		x = iniciar();
		r.invites.create = async (...a: any[]) => {
			const k = await criar(...a);
			cancelar(client, x.id, adm.id);
			return k;
		};
		await volta();
		r.invites.create = criar;
		await m.motor.apagarConvites(client);
		igual([agora(x.id).situacao, recebeu(base), convites.at(-1)!.apagado], ['cancelada', [0], true], 'cancelada nesse instante, ninguém recebe, e o convite que nasceu é apagado');
		limpar();

		// O convite de uma migração anterior ainda vale
		const p = await autorizada('Duas Vezes');
		const um = iniciar();
		await volta();
		encerrar(client, um.id, adm.id);
		const dois = iniciar('de novo');
		await volta();
		igual([convitesDe(p).length, convitesDe(p).every((c) => !conviteDe(c)!.apagado)], [2, true], 'encerrar uma migração e começar outra deixa a pessoa com dois convites');
		await responder(p, false);
		await m.motor.apagarConvites(client);
		igual(convitesDe(p).map((c) => conviteDe(c)!.apagado), [true, true], 'revogar derruba os dois, não só o último');
		await entrarEm(r, p);
		igual([situacaoDe(um.id, p), situacaoDe(dois.id, p), contas.contaDe(r.id, p.id)], ['entrou', 'revogou', null], 'quem revogou e entra por conta própria não leva a verificação');
		limpar();

		// Quem entra sem migração nenhuma
		const cedo = await autorizada('Chegou Cedo'), semAutorizar = verificada('Sem Autorizar');
		await entrarEm(r, cedo), await entrarEm(r, semAutorizar);
		igual([contas.contaDe(r.id, cedo.id)?.situacao, contas.contaDe(r.id, semAutorizar.id)], ['ativa', null], 'antes de qualquer emergência, só quem autorizou chega ao reserva já verificado');
		await responder(semAutorizar);
		const w = iniciar();
		await passar(3);
		igual([situacaoDe(w.id, semAutorizar), contas.contaDe(r.id, semAutorizar.id)?.situacao], ['ja_estava', 'ativa'], 'quem já estava lá e autorizou depois também fica verificado');
		limpar();

		// Depois de cancelada
		const q = await autorizada('Depois De Cancelada');
		const z = iniciar();
		await volta();
		cancelar(client, z.id, adm.id);
		await entrarEm(r, q);
		igual([situacaoDe(z.id, q), tiposDe(q.id).includes('entrou'), contas.contaDe(r.id, q.id)?.situacao], ['notificada', false, 'ativa'], 'quem entra depois de cancelada não conta como migrado, mas chega verificado');
		limpar();
	}

	// ---------- Até quando ela fica aberta ----------
	{
		// Ninguém recebeu: ainda podem pedir pelo comprovante e pela página
		const f = await autorizada('Só Fechada');
		discord.dmFechada.add(f.id);
		const x = iniciar();
		await passar(30);
		andar(6 * DIA);
		await volta();
		igual([situacaoDe(x.id, f), agora(x.id).situacao], ['dm_fechada', 'andando'], 'com todas as DMs fechadas, ela fica aberta por uma semana');
		andar(DIA);
		await volta();
		igual(agora(x.id).situacao, 'concluida', 'e então termina');
		discord.dmFechada.delete(f.id);
		limpar();

		// Nem convite eu consegui criar
		await responder(f);
		discord.falharConvite = () => erroDoDiscord(50035, 400);
		const k = iniciar();
		await passar(1200, 10);
		igual([situacaoDe(k.id, f), m.dados.pessoaDa(k.id, f.id).convite_ate, agora(k.id).situacao], ['falhou', null, 'andando'], 'mesmo sem nenhum convite criado, ela fica aberta: a equipe ainda pode tentar de novo');
		discord.falharConvite = undefined;
		limpar();

		const a = await autorizada('Convite Cedo'), b = await autorizada('Convite Tarde');
		const y = iniciar();
		await volta();
		pausar(client, y.id, adm.id);
		andar(4 * DIA);
		retomar(client, y.id, adm.id);
		await volta();
		andar(4 * DIA);
		await volta();
		igual([situacaoDe(y.id, a), situacaoDe(y.id, b), agora(y.id).situacao], ['notificada', 'notificada', 'andando'], 'com um convite vencido e outro valendo, ela continua');
		let apagados = 0;
		discord.falharApagarConvite = () => void apagados++;
		cancelar(client, y.id, adm.id);
		igual(m.dados.convitesSoltos(9).map((c: any) => c.codigo), convitesDe(b), 'cancelar só derruba o que ainda valia');
		await m.motor.apagarConvites(client);
		igual([apagados, /1 convite deixou de valer/.test(avisosDe(y.id, 'cancelada')[0])], [1, true], 'e o registro diz quantos eram');
		discord.falharApagarConvite = undefined;
		limpar();

		// Uma simulação não tem convite para apagar
		const s = comecar(client, g.id, { motivo: 'teste', por: dona.id, cenario: 'falhas' });
		await volta();
		igual(m.dados.pessoaDa(s.id, 'teste-01').convite, 'SIMULACAO', 'numa simulação o convite é de mentira');
		discord.falharApagarConvite = () => void apagados++;
		cancelar(client, s.id, dona.id);
		igual(m.dados.convitesSoltos(9), [], 'cancelada, ela não deixa nada para apagar');
		await m.motor.apagarConvites(client);
		igual(apagados, 1, 'nem faz pergunta nenhuma ao Discord');
		discord.falharApagarConvite = undefined;
		limpar();
	}

	// ---------- O que fica guardado, e por quanto tempo ----------
	{
		const p = await autorizada('Guardada');
		const x = iniciar();
		await volta();
		const [codigo] = convitesDe(p);
		contas.apagarDadosDaPessoa(g.id, p.id);
		igual([m.dados.pessoaDa(x.id, p.id), auto(p), m.dados.convitesSoltos(9).map((c: any) => c.codigo)], [null, null, [codigo]], 'apagar os dados tira a pessoa da migração, e o convite dela vai para a lista dos que devo apagar');
		discord.falharApagarConvite = falharVezes(1, () => erroDoDiscord(0, 503));
		await m.motor.apagarConvites(client);
		igual(m.dados.convitesSoltos(9).length, 1, 'se o Discord falha, continuo tentando');
		await m.motor.apagarConvites(client);
		igual([m.dados.convitesSoltos(9).length, conviteDe(codigo)!.apagado], [0, true], 'até conseguir');
		encerrar(client, x.id, adm.id);
		andar(200 * DIA);
		m.dados.limparMigracoes();
		ok(!!agora(x.id), 'a migração fica no histórico');
		andar(200 * DIA);
		m.dados.limparMigracoes();
		igual(agora(x.id), null, 'por um ano');
		const s = comecar(client, g.id, { motivo: 'teste', por: dona.id, cenario: 'certo' });
		cancelar(client, s.id, dona.id);
		andar(29 * DIA);
		m.dados.limparMigracoes();
		ok(!!agora(s.id), 'uma simulação fica por um mês');
		andar(2 * DIA);
		m.dados.limparMigracoes();
		igual(agora(s.id), null, 'e sai');
		const orfa = await autorizada('Órfã'), fica = await autorizada('Fica');
		bancoDoAuth.rodar('DELETE FROM contas WHERE pessoa = ?', orfa.id);
		m.dados.limparMigracoes();
		igual([auto(orfa), auto(fica).resposta], [null, 'aceita'], 'a autorização de uma conta que não existe mais também sai');
		limpar();
	}

	// ---------- Nada de segredo, e nenhum erro escondido ----------
	{
		const tudo = canais.logs.mensagens.map((k: any) => comoJson(k.p)).join('\n') + errosNoConsole.join('\n');
		igual(convites.filter((c) => tudo.includes(c.codigo)).length, 0, 'nenhum código de convite nos registros nem no console');
		ok(!/access_token|refresh_token|client_secret/.test(noDisco()), 'nenhum token no disco');
		ok(!botaoDe(mod('auth/paineis').mensagemDoPainel(g), 'mig:inicio'), 'e nada da equipe no painel dos clientes');
	}
	void [HORA, dados];
}, { errosEsperados: /erro com uma pessoa da migração/ });
