/* O painel da migração de emergência: quem pode o quê, o servidor reserva, começar com confirmação, a simulação, as pessoas, o relatório, a mensagem e os ajustes, no servidor e na DM. */
import { ChannelType } from 'discord.js';
import { DONO, botaoDe, botoesDe, campoDoModal, camposDoModal, canal, client, conferir, criarServidor, efemera, idsDe, igual, membro, menusDe, ok, textos, usuario, usuarios } from './apoio/discord';
import { DIA, DONA, acoes, andar, bancoDoAuth, canais, cargos, cliente, contas, equipe, eventos, g, mod, outro, registros, tiposDe, tocar } from './apoio/auth-mundo';
import { ID_MIG, P, autorizada, caixa, cargo, clique, convites, convitesDe, derrubar, discord, entrarEm, levantar, ligarDm, m, montarMigracao, passar, r, responder, situacaoDe, ultimaDm, usarConvite, verificada, volta } from './apoio/auth-migracao';

const { adm, dona, dono, liberado, suporte } = equipe;
const cfg = () => m.dados.lerReserva(g.id);
const aberta = (simulacao = false) => m.dados.migracaoAberta(g.id, simulacao);
const estado = () => JSON.stringify([cfg(), bancoDoAuth.todos('SELECT * FROM migracoes'), bancoDoAuth.todos('SELECT * FROM migracao_pessoas'), convites.length]);
const lista = (quem: any, acao: string, values: string[], op: any = {}) => clique(quem, acao, { values, ...op }, 'lista');
const enviar = (quem: any, acao: string, campos: any, op: any = {}) => clique(quem, acao, { campos, ...op }, 'modal');
const negado = (t: string) => /Sem permissão/.test(t);
const limpar = () => {
	for (const s of [false, true]) if (aberta(s)) m.motor.cancelar(client, aberta(s).id, dona.id);
	for (const id of usuarios.keys()) caixa(id).length = 0;
	for (const id of [...r.members.cache.keys()]) if (id.startsWith('61')) r.members.cache.delete(id);
	m.motor._esquecerPedidosDeConvite();
};
/** De quem cada ação precisa: 1 acompanha, 2 comanda, 3 o dono. Escrito à mão, para uma mudança no código aparecer aqui. */
const NIVEL: Record<string, number> = {
	inicio: 1, abrir: 1, simular: 1, simularSim: 1, reserva: 1, conferir: 1, pessoas: 1, lista: 1, exportar: 1, relatorio: 1, historico: 1, ver: 1, mensagem: 1, ajustes: 1,
	comecar: 2, confirmar: 2, confirmarSalvar: 2, pausar: 2, retomar: 2, cancelar: 2, cancelarSim: 2, encerrar: 2, encerrarSim: 2, repetir: 2, banidas: 2, canal: 2, preparar: 2, prepararSim: 2, mensagemEditar: 2, mensagemSalvar: 2, mensagemPadrao: 2, pedir: 2, pagina: 2, ritmo: 2, nota: 2, notaSalvar: 2,
	escolher: 3, escolherSim: 3, deixar: 3, deixarSim: 3, sozinho: 3, responsaveis: 3,
};

conferir('o painel da migração', async () => {
	await montarMigracao({ reserva: false });
	mod('emojis').marcarTemaEscolhido();
	mod('registro/registro').carregarRegistro();
	const resp = cliente('Responsável'), intruso = cliente('Intruso');
	for (const p of [resp, intruso]) ligarDm(p.id);

	// ---------- Do painel do Auth ----------
	{
		const t = mod('auth/painel').painelAuth(adm);
		const b = botaoDe(t, `mig:inicio:${g.id}`);
		ok(b && !b.disabled && /Migração de emergência\*\* · servidor reserva ainda não escolhido/.test(textos(t)), 'o painel do Auth mostra a migração', textos(t));
		const x = await clique(adm, ID_MIG.inicio);
		ok(/Migração de emergência/.test(x.t) && /ainda não escolhido/.test(x.t) && /Próximo passo:\*\* crie um servidor/.test(x.t), 'e abre a tela dela, com o próximo passo', x.t);
		ok(botaoDe(x.ultimo, `mig:comecar:${g.id}`).disabled && idsDe(x.ultimo).at(-1) === 'auth:inicio', 'sem reserva, não há o que iniciar; e dá para voltar');
	}

	// ---------- Escolher o servidor reserva ----------
	{
		const cheio = criarServidor('900000000000000005', 'Tem O Próprio Reserva', DONA);
		m.dados.mudarReserva(cheio.id, (c: any) => (c.servidorId = outro.id));
		criarServidor('900000000000000006', 'De Outra Pessoa', '600000000000000040');
		// Num, ela é só um membro; no outro, administra sem ser a dona
		const soMembro = criarServidor('900000000000000007', 'Só Membro', '600000000000000040'), administra = criarServidor('900000000000000008', 'Administra', '600000000000000040');
		membro(soMembro, DONA, [cargo(soMembro, '840000000000000092', 'Quase tudo', 9, P.ManageGuild | P.ManageRoles)]);
		membro(administra, DONA, [cargo(administra, '840000000000000093', 'Adm', 9, P.Administrator)]);
		await clique(dona, ID_MIG.comecar);
		igual(cfg().conferido, null, 'sem reserva, não há conferência para guardar');
		let t = await clique(dona, ID_MIG.reserva);
		const link = botoesDe(t.ultimo).find((b) => b.url)?.url;
		igual(link, `https://discord.com/oauth2/authorize?client_id=${client.user.id}&scope=bot+applications.commands&permissions=8`, 'o link para me adicionar no servidor novo é o oficial');
		igual(menusDe(t.ultimo)[0].options.map((x: any) => x.value).sort(), [outro.id, r.id, administra.id].sort(), 'só aparecem os servidores que a pessoa administra e em que eu estou: nem o próprio, nem o de outra, nem um que já tem o seu reserva');
		igual(menusDe((await clique(adm, ID_MIG.reserva)).ultimo).length, 0, 'para quem não é dono de nenhum, nenhum');
		t = await lista(dona, ID_MIG.escolher, [r.id]);
		ok(/Usar Reserva da Loja como reserva\?/.test(t.t) && /Nada é enviado aos clientes agora/.test(t.t) && !cfg().servidorId, 'escolher pede confirmação e explica o que muda', t.t);
		// O que chega por um botão alterado
		const antes = estado();
		for (const [id, por] of [['900000000000000006', 'de outra pessoa'], [soMembro.id, 'em que é só um membro'], [cheio.id, 'que já tem o seu'], [g.id, 'o próprio principal'], ['900000000000000099', 'em que não estou'], ['', 'nenhum']]) {
			const x = await clique(dona, ID_MIG.escolherSim, { resto: [id] });
			ok(estado() === antes && !/reserva escolhido/i.test(x.t), `não dá para escolher um servidor ${por}`, x.t);
		}
		m.dados.mudarReserva(outro.id, (c: any) => (c.servidorId = g.id));
		ok(!menusDe((await clique(dona, ID_MIG.reserva)).ultimo).length && /este servidor é o reserva de outro/i.test((await clique(dona, ID_MIG.escolherSim, { resto: [r.id] })).t) && !cfg().servidorId, 'e quem é o reserva de outro não escolhe um para si: um servidor não pode ser as duas coisas');
		m.dados.mudarReserva(outro.id, (c: any) => (c.servidorId = null));
		for (const s of [soMembro, administra]) client.guilds.cache.delete(s.id);
		discord.dmFechada.add(dona.id);
		t = await clique(dona, ID_MIG.escolherSim, { resto: [r.id] });
		ok(/Servidor reserva escolhido/.test(t.t) && /não consegui mandar DM para <@600000000000000020>/i.test(t.t), 'escolhido, e avisa que a DM de quem comanda está fechada', t.t);
		discord.dmFechada.delete(dona.id);
		igual([cfg().servidorId, cfg().pedir, cfg().visto], [r.id, true, { nome: g.name, donoId: DONA, desde: 0, antes: null }], 'fica guardado, com o nome e o dono do principal');
		igual(eventos.listarEventos(g.id, { tipo: 'config', porPagina: 1 }).eventos[0]?.por, dona.id, 'e o histórico diz quem escolheu');
		ok(/já há um servidor reserva/i.test((await clique(dona, ID_MIG.escolherSim, { resto: [outro.id] })).t) && cfg().servidorId === r.id, 'não dá para trocar por cima');
		ok(/servidor reserva Reserva da Loja: ainda não conferi/.test(textos(mod('auth/painel').painelAuth(adm))), 'o painel do Auth mostra qual é');
		// No próprio reserva, o botão leva à migração do principal
		ok(idsDe(mod('auth/painel').painelAuth(r.members.cache.get(DONA))).includes(`mig:inicio:${g.id}`), 'dentro do reserva, o Auth abre a migração do principal');
	}

	// ---------- Quem pode o quê ----------
	{
		igual(Object.keys(NIVEL).sort(), Object.keys(ID_MIG).sort(), 'toda ação do painel está nesta conferência');
		m.dados.mudarReserva(g.id, (c: any) => ((c.responsaveis = [resp.id]), (c.conferido = { em: Date.now(), graves: 0, avisos: 0, restrito: true })));
		const p = await autorizada('Alguém');
		const x = m.motor.comecar(client, g.id, { motivo: 'teste', por: dona.id });
		// Administradores de verdade, só que de outro servidor
		const [admDaqui, admDeLa] = [cargo(r, '840000000000000090', 'Adm do reserva', 30, P.Administrator), cargo(outro, '840000000000000091', 'Adm do outro', 30, P.Administrator)];
		const doReserva = membro(r, usuario('600000000000000030', 'Adm Do Reserva').id, [admDaqui]);
		ligarDm(doReserva.id);
		const admDoOutro = membro(outro, adm.id, [admDeLa]);
		const PESSOAS: [nome: string, quem: any, nivel: number, op: any][] = [
			['um cliente', intruso, 0, {}],
			['o suporte', suporte, 0, {}],
			['um cliente, na DM', intruso, 0, { em: null }],
			['quem administra outro servidor', admDoOutro, 0, { em: outro }],
			['quem administra só o reserva', doReserva, 0, { em: r }],
			['quem administra o principal, na DM', adm, 0, { em: null }],
			['quem administra o principal, de outro servidor', membro(r, adm.id, [admDaqui]), 0, { em: r }],
			['quem administra', adm, 1, {}],
			['quem tem o cargo da função', liberado, 1, {}],
			['quem o dono escolheu', resp, 2, {}],
			['quem o dono escolheu, na DM', resp, 2, { em: null }],
			['quem o dono escolheu, no reserva', membro(r, resp.id, []), 2, { em: r }],
		];
		const { podeUsar } = mod('permissoes');
		igual([doReserva, admDoOutro].map((q) => podeUsar(q, 'auth')), [true, true], 'os dois mandam mesmo no servidor deles');
		const antes = estado();
		for (const [nome, quem, nivel, op] of PESSOAS) {
			const passaram: string[] = [];
			for (const [acao, precisa] of Object.entries(NIVEL)) {
				if (precisa <= nivel) continue;
				for (const tipo of ['botao', 'lista', 'usuarios', 'modal'] as const) {
					const k = await clique(quem, ID_MIG[acao], { ...op, resto: [x.id], values: [r.id], usuarios: [intruso], campos: { motivo: 'x', palavra: 'MIGRAR', titulo: 'x', texto: 'x', atendimento: 'x', nota: 'x' } }, tipo);
					if (!negado(k.t) || k.modal || !efemera(k.respostas[0])) passaram.push(`${acao} (${tipo})`);
				}
			}
			igual(passaram, [], `${nome} (nível ${nivel}): nada acima do nível responde`);
		}
		igual(estado(), antes, 'e nada mudou');
		for (const [s, c] of [[r, admDaqui], [outro, admDeLa]]) s.roles.cache.delete(c.id);
		for (const [nome, quem, nivel, op] of [...PESSOAS, ['a dona', dona, 3, {}], ['a dona, na DM', dona, 3, { em: null }], ['o dono do bot, na DM', dono, 3, { em: null }]] as typeof PESSOAS) if (nivel) ok(/## .*Migração de emergência/.test((await clique(quem, ID_MIG.inicio, op)).t), `${nome} abre o painel`);
		// O que aparece para cada um
		const [t1, t2] = [await clique(adm, ID_MIG.inicio), await clique(resp, ID_MIG.inicio)];
		ok(botaoDe(t1.ultimo, `mig:pausar:${g.id}:${x.id}`).disabled && /Você acompanha e faz simulações/.test(t1.t), 'para quem só acompanha, os botões que não pode usar vêm apagados, com o motivo', t1.t);
		ok(!botaoDe(t2.ultimo, `mig:pausar:${g.id}:${x.id}`).disabled && !/Você acompanha/.test(t2.t), 'e acesos para quem comanda');
		ok(!idsDe(t2.ultimo).includes('auth:inicio') && idsDe(t1.ultimo).includes('auth:inicio'), 'só quem usa o Auth vê o caminho de volta para ele');
		await registros();
		ok((await registros()).some((l) => /migração de emergência/.test(l) && l.includes(intruso.id)), 'a tentativa de quem não pode vai para os registros');
		// Botões estragados
		for (const id of ['mig', 'mig:inicio', 'mig:inicio:abc', `mig:toString:${g.id}`, `mig:nada:${g.id}`, `mig:__proto__:${g.id}`]) {
			const k = await clique(dona, id, { principal: '' });
			ok(/painel antigo/.test(k.t), `"${id}" responde que é de um painel antigo`, k.t);
		}
		// O dono novo ainda não manda
		g.ownerId = intruso.id;
		ok(negado((await clique(intruso, ID_MIG.deixar)).t) && !negado((await clique(dona, ID_MIG.deixar)).t), 'quem acabou de virar dono do servidor não troca o reserva: por três dias, quem manda é o dono anterior');
		ok(/mudou de dono há pouco/.test((await clique(dona, ID_MIG.inicio)).t), 'e o painel avisa');
		g.ownerId = DONA;
		void p;
		limpar();
	}

	// ---------- Começar ----------
	{
		bancoDoAuth.rodar('DELETE FROM autorizacoes');
		m.dados.mudarReserva(g.id, (c: any) => (c.conferido = null));
		let t = await clique(resp, ID_MIG.comecar);
		ok(/Ainda não dá para começar/.test(t.t) && /ninguém autorizou receber o convite ainda/i.test(t.t) && !idsDe(t.ultimo).includes(`mig:confirmar:${g.id}`), 'sem estrutura e sem autorizados, não aparece o botão de iniciar', t.t);
		const p = await autorizada('Primeira'), q = await autorizada('Segunda');
		t = await clique(resp, ID_MIG.comecar);
		ok(cfg().conferido?.graves > 0 && !idsDe(t.ultimo).includes(`mig:confirmar:${g.id}`), 'com a estrutura incompleta, também não', t.t);
		const ordem = ['**Cargos**', '**Atendimento**', '**Convites**'].map((x) => t.t.indexOf(x));
		ok(ordem[0] > 0 && ordem[0] < ordem[1] && ordem[1] < ordem[2], 'primeiro o que impede, depois os avisos, e no fim o que está certo', t.t);
		t = await enviar(resp, ID_MIG.confirmarSalvar, { motivo: 'caiu', palavra: 'MIGRAR' });
		ok(/Não comecei: o servidor reserva não está pronto/.test(t.t) && !aberta(), 'nem mandando o formulário direto: a estrutura é conferida de novo na hora', t.t);

		// Completa o que falta (a cópia de verdade está em outra conferência)
		for (const c of g.roles.cache.values()) if (c.id !== g.id && !c.managed && ![...r.roles.cache.values()].some((x: any) => x.name === c.name)) cargo(r, `84${c.id.slice(2)}`, c.name, c.position, c.permissions.bitfield);
		for (const c of g.channels.cache.values()) if (![...r.channels.cache.values()].some((x: any) => x.name === c.name)) canal(r, `83${c.id.slice(2)}`, c.name, c.type);
		for (const x of [p, q]) await responder(x, false);
		t = await clique(resp, ID_MIG.comecar);
		igual([cfg().conferido.graves, /Ainda não dá para começar/.test(t.t), /ninguém autorizou receber o convite ainda/i.test(t.t), idsDe(t.ultimo).includes(`mig:confirmar:${g.id}`)], [0, true, true, false], 'com tudo pronto lá, mas ninguém autorizado, também não dá');
		ok(/Não comecei: ninguém autorizou receber o convite ainda/.test((await enviar(resp, ID_MIG.confirmarSalvar, { motivo: 'caiu', palavra: 'MIGRAR' })).t) && !aberta(), 'nem mandando o formulário direto');
		for (const x of [p, q]) await responder(x), (caixa(x).length = 0);
		t = await clique(resp, ID_MIG.comecar);
		ok(/Confira antes de confirmar/.test(t.t) && /2 pessoas que autorizaram\*\* recebem o convite na DM, uma por vez \(a cada 10 segundos/.test(t.t) && /servidor principal está no ar/.test(t.t), 'pronto, mostra o que vai acontecer e avisa que o principal está no ar', t.t);
		igual(cfg().conferido.graves, 0, 'e a conferência fica guardada');
		const modal = await clique(resp, ID_MIG.confirmar);
		igual(camposDoModal(modal.modal), ['motivo', 'palavra'], 'o botão abre um formulário');
		ok(campoDoModal(modal.modal, 'palavra') === undefined, 'a palavra não vem preenchida');
		for (const [campos, porque] of [
			[{ motivo: 'caiu', palavra: 'sim' }, /era para digitar \*\*MIGRAR/],
			[{ motivo: 'caiu', palavra: '' }, /era para digitar \*\*MIGRAR/],
			[{ motivo: 'veja https://golpe.example', palavra: 'MIGRAR' }, /tire o link do motivo/],
			[{ motivo: 'entre em discord.gg/abc', palavra: 'MIGRAR' }, /tire o link do motivo/],
			[{ motivo: '   ', palavra: 'MIGRAR' }, /escreva o motivo/],
		] as const) {
			t = await enviar(resp, ID_MIG.confirmarSalvar, campos);
			ok(porque.test(t.t) && !aberta(), `não começa com ${JSON.stringify(campos)}`, t.t);
		}
		await volta();
		igual([caixa(p).length, caixa(q).length], [0, 0], 'e ninguém recebeu nada até aqui');
		t = await enviar(resp, ID_MIG.confirmarSalvar, { motivo: 'o servidor   foi\ninvadido', palavra: ' migrar ' });
		const x = aberta();
		igual([x?.motivo, x?.por, x?.reserva], ['o servidor foi invadido', resp.id, r.id], 'com o motivo e a palavra, começa');
		ok(/Comecei/.test(t.t) && /Migração \d+ · em andamento/.test(t.t) && /\*\*2\*\* na fila/.test(t.t) && /0%/.test(t.t), 'e a tela já mostra o andamento', t.t);
		ok(/A fila termina em menos de 1 minuto\./.test(t.t), 'com o tempo que falta para a fila acabar', t.t);
		// Quando o Discord pede calma
		m.dados.passarMigracao(x.id, ['andando'], { espera: 'o Discord pediu para ir mais devagar', proxima: Date.now() + 60_000 });
		t = await clique(resp, ID_MIG.inicio);
		ok(/Esperando até <t:\d+:t>: o Discord pediu para ir mais devagar/.test(t.t) && !/A fila termina/.test(t.t), 'se estou esperando, digo até quando e por quê, sem prometer um tempo', t.t);
		ok(/\*\*Esperando\*\* · o Discord pediu/.test((await clique(resp, ID_MIG.relatorio, { resto: [x.id] })).t), 'no relatório também');
		m.dados.passarMigracao(x.id, ['andando'], { situacao: 'pausada', espera: 'não posso criar convites' });
		t = await clique(resp, ID_MIG.inicio);
		ok(/Parei sozinho: não posso criar convites/.test(t.t), 'e se parei sozinho, digo o que falta', t.t);
		m.dados.passarMigracao(x.id, ['pausada'], { situacao: 'andando', espera: null, proxima: 0 });
		m.dados.mudarReserva(g.id, (c: any) => (c.ritmo = 60));
		ok(/A fila termina em cerca de 2 minutos\./.test((await clique(resp, ID_MIG.inicio)).t), 'o tempo acompanha o ritmo');
		m.dados.mudarReserva(g.id, (c: any) => (c.ritmo = 10));
		ok(/Não comecei: já há uma migração andando/.test((await enviar(dona, ID_MIG.confirmarSalvar, { motivo: 'x', palavra: 'MIGRAR' })).t), 'uma segunda não começa por cima');
		await volta();
		ok(/o servidor foi invadido/.test(ultimaDm(p)), 'o motivo chega ao cliente');
		ok(/em andamento agora/.test(textos(mod('auth/painel').painelAuth(adm))), 'o painel do Auth mostra que há uma migração');

		// Os controles
		t = await clique(resp, ID_MIG.pausar, { resto: [x.id] });
		ok(/Pausei/.test(t.t) && aberta().situacao === 'pausada' && idsDe(t.ultimo).includes(`mig:retomar:${g.id}:${x.id}`), 'pausar pelo painel', t.t);
		ok(/Não deu: ela já tinha mudado/.test((await clique(dona, ID_MIG.pausar, { resto: [x.id] })).t), 'duas pessoas da equipe tocando juntas: a segunda fica sabendo');
		t = await clique(resp, ID_MIG.retomar, { resto: [x.id] });
		ok(/Continuo de onde parei/.test(t.t) && aberta().situacao === 'andando', 'retomar');
		t = await clique(resp, ID_MIG.cancelar, { resto: [x.id] });
		ok(/Cancelar a migração\?/.test(t.t) && /Não dá para desfazer/.test(t.t) && aberta(), 'cancelar pede confirmação', t.t);
		t = await clique(resp, ID_MIG.encerrar, { resto: [x.id] });
		ok(/Encerrar a migração\?/.test(t.t) && /continuam valendo/.test(t.t) && aberta(), 'encerrar também', t.t);
		t = await clique(resp, ID_MIG.cancelarSim, { resto: [x.id] });
		ok(/Cancelei/.test(t.t) && !aberta() && /Última migração\*\* · cancelada/.test(t.t), 'confirmado, cancela', t.t);

		// O botão de uma tela antiga não mexe na migração de agora
		const y = m.motor.comecar(client, g.id, { motivo: 'outra', por: dona.id });
		for (const acao of ['pausar', 'cancelarSim', 'encerrarSim', 'cancelar', 'encerrar', 'repetir']) await clique(dona, ID_MIG[acao], { resto: [x.id] });
		igual(aberta().situacao, 'andando', 'um botão da migração anterior não para a nova');
		for (const acao of ['cancelar', 'encerrar']) ok(/ela já tinha mudado de situação/.test((await clique(dona, ID_MIG[acao], { resto: [x.id] })).t), `${acao} uma que já acabou: digo que ela já mudou, sem perguntar nada`);
		m.dados.mudarReserva(outro.id, (c: any) => (c.servidorId = r.id));
		await clique(dona, ID_MIG.cancelarSim, { principal: outro.id, resto: [y.id] });
		igual(aberta().situacao, 'andando', 'nem o de outro servidor');
		m.dados.mudarReserva(outro.id, (c: any) => (c.servidorId = null));
		t = await clique(resp, ID_MIG.encerrarSim, { resto: [y.id] });
		ok(/Encerrada/.test(t.t) && !aberta(), 'encerrar', t.t);
		limpar();
	}

	// ---------- A simulação ----------
	{
		const p = await autorizada('De Verdade');
		const antes = [convites.length, JSON.stringify(contas.contaDe(r.id, p.id))];
		const chamadas: string[] = [];
		const { get, post, patch } = client.rest;
		const vigiar = (nome: string, f: any) => async (...a: any[]) => (chamadas.push(nome), f(...a));
		Object.assign(client.rest, { get: vigiar('get', get), post: vigiar('post', post), patch: vigiar('patch', patch) });
		let t = await clique(adm, ID_MIG.simular);
		ok(/nenhum convite é criado, e nenhuma mensagem sai/.test(t.t), 'a simulação diz que nada sai', t.t);
		t = await clique(adm, ID_MIG.simularSim, { resto: ['certo'] });
		const s = aberta(true);
		ok(s?.cenario === 'certo' && !aberta() && /SIMULAÇÃO/.test(t.t) && /Nenhum convite foi criado/.test(t.t), 'quem só acompanha pode simular', t.t);
		ok(/já há uma simulação andando/i.test((await clique(adm, ID_MIG.simularSim, { resto: ['falhas'] })).t), 'uma por vez');
		await passar(40);
		igual(m.dados.migracaoDe(s.id).situacao, 'concluida', 'termina sozinha, em menos de um minuto');
		const n = m.relatorio.numerosDe(m.dados.migracaoDe(s.id));
		igual([n.taxa, n.semEntrega, n.autorizados], [100, 0, m.dados.autorizadas(g.id).length], 'em "tudo certo", a fila é a de quem autorizou, e todos entram');

		t = await clique(adm, ID_MIG.simularSim, { resto: ['falhas'] });
		const f = aberta(true);
		// Os controles de uma simulação são de quem a acompanha
		ok(/Pausei/.test((await clique(adm, ID_MIG.pausar, { resto: [f.id] })).t) && aberta(true).situacao === 'pausada', 'a simulação também pausa');
		await passar(10);
		t = await clique(adm, ID_MIG.retomar, { resto: [f.id] });
		ok(/Continuo de onde parei/.test(t.t), 'e continua');
		ok(!botaoDe(t.ultimo, `mig:pausar:${g.id}:${f.id}`).disabled && !botaoDe(t.ultimo, `mig:cancelar:${g.id}:${f.id}`).disabled, 'com os botões acesos para quem só acompanha');
		ok(negado((await clique(intruso, ID_MIG.pausar, { resto: [f.id] })).t), 'mas não para qualquer pessoa');
		await passar(60);
		const nf = m.relatorio.numerosDe(m.dados.migracaoDe(f.id));
		igual([m.dados.migracaoDe(f.id).situacao, nf.autorizados, nf.jaEstavam, nf.revogadas, nf.semEntrega, nf.comConvite], ['concluida', 20, 1, 1, 4, 2], 'em "com falhas" aparece um pouco de cada problema');
		igual(m.dados.motivosDasFalhas(f.id).length, 3, 'com os motivos');
		Object.assign(client.rest, { get, post, patch });
		igual([convites.length, JSON.stringify(contas.contaDe(r.id, p.id)), caixa(p).length, caixa(dona).length, chamadas], [...antes, 0, 0, []], 'nenhum convite, nenhuma DM, nenhuma conta levada, nenhuma pergunta ao Discord');
		igual(tiposDe(p.id).filter((x) => ['convite', 'entrou', 'convite_falhou'].includes(x)), [], 'e nada no histórico das pessoas de verdade');
		t = await clique(adm, ID_MIG.relatorio, { resto: [f.id] });
		ok(/## .*SIMULAÇÃO/.test(t.t) && /servidor reserva \(simulação\)/.test(t.t) && /Por que não chegou/.test(t.t), 'o relatório nunca parece o de uma migração de verdade', t.t);
		t = await clique(adm, ID_MIG.pessoas, { resto: ['sem_entrega', 0, f.id] });
		ok(/Pessoa de teste/.test(t.t) && !t.t.includes(p.id), 'as pessoas de teste aparecem como teste', t.t);
		ok(!menusDe(t.ultimo)[0].options.some((o: any) => o.value === 'autorizou'), 'sem misturar com as autorizações de verdade');
		t = await clique(adm, ID_MIG.pessoas, { resto: ['autorizou', 0, f.id] });
		ok(/Já migraram: /.test(t.t) && !t.t.includes(p.id), 'nem pedindo essa lista por um botão alterado', t.t);
		const semNinguem = m.motor.comecar(client, outro.id, { motivo: 'x', por: dona.id, cenario: 'certo' });
		igual(m.dados.listarPessoas(semNinguem.id, m.relatorio.TODAS).total, 20, 'sem ninguém autorizado, a simulação usa pessoas de teste');
		m.motor.cancelar(client, semNinguem.id, dona.id);
		igual(m.dados.ultimaMigracao(g.id).cenario, null, 'a simulação não conta como a última migração');
		limpar();
	}

	// ---------- As pessoas e a planilha ----------
	{
		bancoDoAuth.rodar('DELETE FROM autorizacoes');
		const muitas = [];
		for (let k = 0; k < 23; k++) muitas.push(await autorizada(`Cliente ${String(k).padStart(2, '0')}`));
		const perigosa = verificada('=HYPERLINK("http://x")');
		await responder(perigosa, false);
		const revogou = await autorizada('[clique](http://golpe.example)');
		await responder(revogou, false);
		let t = await clique(adm, ID_MIG.pessoas, { resto: ['autorizou', 0, 0] });
		ok(/Autorizaram: 23 · página 1 de 3/.test(t.t) && (t.t.match(/<@61/g) ?? []).length === 10, 'quem autorizou, em páginas', t.t.slice(0, 300));
		ok(botaoDe(t.ultimo, `mig:pessoas:${g.id}:autorizou:-1:0`).disabled, 'sem página antes da primeira');
		t = await clique(adm, ID_MIG.pessoas, { resto: ['autorizou', 99, 0] });
		ok(/página 3 de 3/.test(t.t), 'uma página que não existe mostra a última');
		t = await lista(adm, ID_MIG.lista, ['recusou'], { resto: [0] });
		ok(/Não autorizaram: 1/.test(t.t) && t.t.includes(perigosa.id), 'quem recusou', t.t);
		t = await lista(adm, ID_MIG.lista, ['revogou'], { resto: [0] });
		ok(t.t.includes(revogou.id) && t.t.includes('\\[clique') && !/(?<!\\)\[clique/.test(t.t), 'quem revogou, e um nome com link não vira link', t.t);
		igual((await clique(adm, ID_MIG.pessoas, { resto: ['inventada', 0, 0] })).t.includes('Autorizaram: 23'), true, 'uma lista que não existe mostra a primeira');
		// Exportar
		t = await clique(adm, ID_MIG.exportar, { resto: ['autorizou', 0] });
		const arquivo = t.respostas[0].files[0];
		const csv = arquivo.attachment.toString('utf8');
		ok(efemera(t.respostas[0]) && /^autorizacoes-\d{4}-\d\d-\d\d\.csv$/.test(arquivo.name) && csv.trimEnd().split('\r\n').length === 24, 'a planilha das autorizações', [arquivo.name, csv.slice(0, 200)]);
		const recusadas = (await clique(adm, ID_MIG.exportar, { resto: ['recusou', 0] })).respostas[0].files[0].attachment.toString('utf8');
		ok(!/(^|[;,\n"])=HYPER/.test(recusadas), 'um nome que começa com = não vira fórmula', recusadas);
		igual(eventos.listarEventos(g.id, { tipo: 'admin', porPagina: 1 }).eventos[0]?.por, adm.id, 'exportar fica no histórico');
		const x = m.motor.comecar(client, g.id, { motivo: 'lista', por: dona.id });
		await passar(11);
		await clique(adm, ID_MIG.pessoas, { resto: ['chegou', 0, 0] });
		t = await clique(adm, ID_MIG.pessoas, { resto: ['fila', 0, 0] });
		ok(/Na fila: 21/.test(t.t) && /esperando a vez/i.test(t.t), 'a fila', t.t.slice(0, 200));
		t = await clique(adm, ID_MIG.pessoas, { resto: ['convidado', 0, x.id] });
		ok(/Com o convite na mão: 2/.test(t.t) && /Recebeu <t:/.test(t.t) && /vale até <t:/.test(t.t), 'quem está com o convite', t.t.slice(0, 300));
		const linhasDe = async (qual: string) => (await clique(adm, ID_MIG.exportar, { resto: [qual, x.id] })).respostas[0].files[0].attachment.toString('utf8').trimEnd().split('\r\n');
		const naMao = await linhasDe('convidado');
		ok(naMao.length === 3 && naMao.slice(1).every((l: string) => l.includes('Com o convite na mão')), 'a planilha de uma lista tem só quem está nela', naMao);
		const opcoes = async (id: any) => menusDe((await clique(adm, ID_MIG.pessoas, { resto: ['chegou', 0, id] })).ultimo)[0].options.map((o: any) => o.value);
		igual([(await opcoes(0)).includes('saiu'), (await opcoes(x.id)).includes('saiu'), (await opcoes(0)).includes('revogou')], [false, true, true], 'quem saiu de uma migração aparece na lista dela; fora dela, já há a de quem revogou');
		const todos = (await clique(adm, ID_MIG.exportar, { resto: ['tudo', x.id] })).respostas[0].files[0];
		ok(todos.name.startsWith(`migracao-${x.id}-`) && todos.attachment.toString('utf8').trimEnd().split('\r\n').length === 24, 'a planilha da migração inteira');
		ok(!convites.some((c) => todos.attachment.toString('utf8').includes(c.codigo)), 'sem os códigos dos convites');
		// Tentar de novo quem não recebeu
		discord.dmFechada.add(muitas[2].id);
		await passar(10);
		t = await clique(resp, ID_MIG.relatorio, { resto: [x.id] });
		ok(/DM fechada/.test(t.t) && idsDe(t.ultimo).includes(`mig:repetir:${g.id}:${x.id}`), 'o relatório oferece tentar de novo', t.t);
		const semEntrega = await linhasDe('sem_entrega');
		const { motivo } = m.dados.pessoaDa(x.id, muitas[2].id);
		ok(motivo && semEntrega.length === 2 && semEntrega[1].includes(muitas[2].id) && semEntrega[1].split(';').at(-1) === `"${motivo}"`, 'e a planilha diz por que não chegou', semEntrega);
		ok((await clique(adm, ID_MIG.relatorio)).t.includes(`Migração ${x.id}`), 'o botão Relatório do painel abre o da última migração');
		ok(String((await clique(adm, ID_MIG.exportar, { resto: ['sem_entrega', '0'] })).respostas[0].files[0].name).startsWith(`migracao-${x.id}`), 'e exportar a lista do painel também usa a última');
		discord.dmFechada.clear();
		t = await clique(resp, ID_MIG.repetir, { resto: [x.id] });
		ok(/1 pessoa voltou para a fila/.test(t.t) && situacaoDe(x.id, muitas[2]) === 'pendente', 'e ela volta para a fila', t.t);
		ok(/Não havia ninguém para tentar de novo/.test((await clique(resp, ID_MIG.repetir, { resto: [x.id] })).t), 'uma vez só');
		// Depois que ela acaba, não há mais o que comandar
		discord.dmFechada.add(muitas[2].id);
		await passar(300, 5);
		discord.dmFechada.clear();
		igual(situacaoDe(x.id, muitas[2]), 'dm_fechada', '(uma pessoa ficou sem receber)');
		andar(8 * DIA);
		t = await clique(adm, ID_MIG.pessoas, { resto: ['convidado', 0, x.id] });
		ok(/o convite venceu/.test(t.t) && !/vale até/.test(t.t), 'um convite vencido aparece como vencido', t.t.slice(0, 300));
		m.motor.encerrar(client, x.id, dona.id);
		t = await clique(dona, ID_MIG.relatorio, { resto: [x.id] });
		igual([/1 sem entrega/.test(t.t), idsDe(t.ultimo).filter((k) => /^mig:(pausar|retomar|encerrar|cancelar|repetir):/.test(k))], [true, []], 'o relatório de uma que acabou não tem botões de comandar');
		limpar();
	}

	// ---------- Os números do relatório ----------
	{
		bancoDoAuth.rodar('DELETE FROM autorizacoes');
		const [a, b, , d] = [await autorizada('Entra Um'), await autorizada('Entra Dois'), await autorizada('Não Entra'), await autorizada('Revoga')];
		const x = m.motor.comecar(client, g.id, { motivo: 'um *motivo* com [link](golpe)', por: resp.id });
		await passar(60, 5);
		for (const p of [a, b]) ok(await usarConvite(p, convitesDe(p)[0]), '(a pessoa entra pelo convite)');
		await responder(d, false);
		const n = m.relatorio.numerosDe(m.dados.migracaoDe(x.id));
		igual([n.autorizados, n.notificacoes, n.entradas, n.comConvite, n.pendencias, n.revogadas, n.taxa], [4, 4, 2, 1, 1, 1, 66], 'dois de três: 66%. Quem revogou não conta contra, e 66,7% não vira 67%');
		igual(m.relatorio.numerosDe({ id: x.id, elegiveis: 1 }).elegiveis, 4, 'quem se verificou e autorizou depois do começo também conta entre os elegíveis');
		const t = await clique(resp, ID_MIG.relatorio, { resto: [x.id] });
		ok(t.t.includes(`por <@${resp.id}>`) && !/pela recuperação automática/.test(t.t), 'o relatório diz quem começou', t.t);
		ok(t.t.includes('um \\*motivo\\* com \\[link') && !t.t.includes('*motivo* com [link]('), 'e o motivo aparece como foi escrito, sem virar formatação nem link', t.t);
		const y = m.dados.criarMigracao({ guild: outro.id, reserva: r.id, cenario: null, motivo: 'x', por: null, elegiveis: 0 }, [a.id]);
		ok(m.relatorio.linhasDoRelatorio(y, { principal: 'a', reserva: 'b' }).join('\n').includes('pela recuperação automática'), 'ou que foi a recuperação automática');
		m.motor.cancelar(client, y.id, dona.id);
		limpar();
	}

	// ---------- O histórico ----------
	{
		let t = await clique(adm, ID_MIG.historico, { resto: [0] });
		ok(/Histórico de migrações/.test(t.t) && /SIMULAÇÃO/.test(t.t) && /cancelada/.test(t.t), 'as migrações e as simulações, com a situação de cada uma', t.t.slice(0, 600));
		const primeira = menusDe(t.ultimo)[0].options[0].value;
		t = await lista(adm, ID_MIG.ver, [primeira]);
		ok(new RegExp(`${primeira}`).test(t.t) && /Elegíveis/.test(t.t) && /Conclusão/.test(t.t), 'e o relatório de cada uma', t.t);
		for (const parte of ['Elegíveis', 'Autorizados', 'Notificações entregues', 'Entradas confirmadas', 'Pendências', 'Autorizações revogadas', 'Conclusão']) ok(t.t.includes(`**${parte}**`), `o relatório tem ${parte}`);
		// A de outro servidor não abre
		const alheia = m.motor.comecar(client, outro.id, { motivo: 'segredo do outro', por: dona.id, cenario: 'falhas' });
		ok(!/segredo do outro/.test((await clique(adm, ID_MIG.relatorio, { resto: [alheia.id] })).t), 'o relatório de outro servidor não abre aqui');
		m.motor.cancelar(client, alheia.id, dona.id);
		for (let k = 0; k < 12; k++) m.motor.cancelar(client, m.motor.comecar(client, g.id, { motivo: `v${k}`, por: dona.id, cenario: 'falhas' }).id, dona.id);
		const queda = m.dados.abrirIncidente(g.id, 'fora', Date.now() - 3 * 3_600_000);
		m.dados.mudarIncidente(queda.id, { fim: Date.now() });
		const [p1, p2] = [(await clique(adm, ID_MIG.historico, { resto: [0] })).t, (await clique(adm, ID_MIG.historico, { resto: [1] })).t];
		ok(/página 2 de/.test(p2), 'com páginas');
		ok(/Quedas do servidor principal/.test(p1) && /voltou depois de 3 horas/.test(p1) && !/Quedas do servidor principal/.test(p2), 'as quedas aparecem na primeira', p1.slice(-500));
	}

	// ---------- A mensagem ----------
	{
		let t = await clique(resp, ID_MIG.mensagem);
		ok(/estamos em outro endereço/.test(t.t) && /Olá, Maria!/.test(t.t) && /Reserva da Loja/.test(t.t), 'a prévia é a mensagem que o cliente recebe', t.t);
		ok(botoesDe(t.ultimo).filter((b) => /^autdm|discord\.gg/.test(b.custom_id ?? b.url)).every((b) => b.disabled), 'com os botões do cliente desligados');
		ok(botaoDe(t.ultimo, `mig:mensagempadrao:${g.id}`).disabled, 'no texto padrão, não há o que desfazer');
		const f = await clique(resp, ID_MIG.mensagemEditar);
		igual(camposDoModal(f.modal), ['titulo', 'texto', 'atendimento'], 'três partes para editar');
		igual(campoDoModal(f.modal, 'titulo'), cfg().aviso.titulo, 'já preenchidas com o texto de agora');
		const guardado = JSON.stringify(cfg().aviso);
		for (const [campos, porque] of [
			[{ titulo: '', texto: 'x', atendimento: 'x' }, /preencha os três campos/],
			[{ titulo: 'x', texto: 'entre em https://golpe.example', atendimento: 'x' }, /tire o link/],
			[{ titulo: 'x', texto: '[aqui](evil)', atendimento: 'x' }, /tire o link/],
			[{ titulo: 'x', texto: '{motivo}'.repeat(140), atendimento: 'x' }, /ficou grande demais/],
		] as const) {
			t = await enviar(resp, ID_MIG.mensagemSalvar, campos);
			ok(porque.test(t.t) && JSON.stringify(cfg().aviso) === guardado, `não salva ${JSON.stringify(campos).slice(0, 60)}`, t.t.slice(0, 300));
		}
		t = await enviar(resp, ID_MIG.mensagemSalvar, { titulo: 'Mudamos para {reserva}', texto: 'Oi {pessoa}: {motivo}. Era o {servidor}.', atendimento: 'fale no #ajuda.' });
		ok(/Mudamos para Reserva da Loja/.test(t.t) && /Oi Maria/.test(t.t) && /Atendimento\*\* · fale no #ajuda\.(?!\.)/.test(t.t), 'salva, e a prévia mostra', t.t);
		const p = await autorizada('Lê A Mensagem');
		bancoDoAuth.rodar('DELETE FROM autorizacoes WHERE pessoa != ?', p.id);
		m.motor.comecar(client, g.id, { motivo: 'uma *invasão*', por: dona.id });
		await volta();
		ok(/Mudamos para Reserva da Loja/.test(ultimaDm(p)) && /Oi Lê A Mensagem: uma \\\*invasão\\\*\. Era o Rei Dos Nitros\./.test(ultimaDm(p)) && /Motivo\*\* · uma/.test(ultimaDm(p)), 'é o que chega, com o motivo e os servidores sempre presentes', ultimaDm(p));
		limpar();
		t = await clique(resp, ID_MIG.mensagemPadrao);
		igual(cfg().aviso, m.dados.avisoPadrao(), 'e dá para voltar ao padrão');
	}

	// ---------- Os ajustes ----------
	{
		let t = await clique(resp, ID_MIG.ajustes);
		ok(/Pedir a autorização\*\* · ligado/.test(t.t) && /uma DM a cada 10 segundos/.test(t.t) && /Recuperação automática\*\* · desligada/.test(t.t) && /Quem comanda\*\* · <@600000000000000020> \(dono\) <@61/.test(t.t), 'os ajustes de agora', t.t);
		igual(menusDe(t.ultimo).map((x) => !!x.disabled), [false, true, true], 'quem comanda muda o ritmo; a recuperação automática e as pessoas são do dono');
		igual(menusDe((await clique(dona, ID_MIG.ajustes)).ultimo).map((x) => !!x.disabled), [false, false, false], 'o dono muda tudo');
		igual(menusDe((await clique(dona, ID_MIG.ajustes, { em: null })).ultimo).length, 2, 'na DM não dá para escolher pessoas: o Discord só mostra as da conversa');
		const semResposta = cliente('Sem Resposta');
		contas.registrarConta(g.id, { id: semResposta.id, nome: 'sem.resposta', apelido: 'Sem Resposta' }, null);
		const vejoOBotao = async () => idsDe((await tocar(semResposta, 'verif:conta')).ultimo).includes('verif:reserva');
		igual(await vejoOBotao(), true, 'enquanto a loja pede, quem não respondeu vê o botão na conta dele');
		t = await clique(resp, ID_MIG.pedir);
		igual([cfg().pedir, await vejoOBotao(), /Parei de pedir/.test(t.t)], [false, false, true], 'parar de pedir tira o botão');
		t = await clique(resp, ID_MIG.pedir);
		igual([cfg().pedir, await vejoOBotao(), /para quem acabar de se verificar e no botão do painel de verificação/.test(t.t)], [true, true, true], 'e voltar a pedir devolve');
		contas.apagarDadosDaPessoa(g.id, semResposta.id);
		await clique(resp, ID_MIG.pagina);
		igual(cfg().pagina, false, 'a página de contingência desliga');
		await clique(resp, ID_MIG.pagina);
		await lista(resp, ID_MIG.ritmo, ['30']);
		igual(cfg().ritmo, 30, 'o ritmo muda');
		await lista(resp, ID_MIG.ritmo, ['1']);
		igual(cfg().ritmo, 30, 'mas não para um valor que não está na lista');
		t = await lista(dona, ID_MIG.sozinho, ['6']);
		ok(cfg().sozinho === 6 && /por 6 horas/.test(t.t), 'a recuperação automática', t.t);
		await lista(dona, ID_MIG.sozinho, ['5']);
		igual(cfg().sozinho, 6, 'um tempo que não está na lista não muda nada');
		await lista(dona, ID_MIG.sozinho, ['nunca']);
		igual(cfg().sozinho, null, 'e desliga');
		// O texto do pedido
		const nota = await clique(resp, ID_MIG.nota);
		igual(camposDoModal(nota.modal), ['nota'], 'o texto do pedido');
		await enviar(resp, ID_MIG.notaSalvar, { nota: 'Só numa emergência.' });
		igual(cfg().nota, 'Só numa emergência.', 'salva');
		ok(/tire o link/i.test((await enviar(resp, ID_MIG.notaSalvar, { nota: 'www.golpe.example' })).t) && cfg().nota === 'Só numa emergência.', 'sem links');
		// Quem comanda
		const novo = cliente('Novo Comando'), robo = usuario('600000000000000050', 'Robô', { bot: true });
		ligarDm(novo.id);
		for (const p of [novo, dona, resp]) caixa(p).length = 0;
		t = await clique(dono, ID_MIG.responsaveis, { usuarios: [resp, novo, robo] }, 'usuarios');
		igual(cfg().responsaveis, [resp.id, novo.id], 'as pessoas escolhidas, sem os bots');
		ok(/Bots não comandam/.test(t.t), 'e digo que o bot ficou de fora', t.t);
		igual([caixa(novo).length, caixa(resp).length, caixa(dona).length], [1, 0, 1], 'a pessoa nova recebe o botão na DM, e o dono fica sabendo que o dono do bot mudou a lista');
		igual(idsDe(caixa(novo)[0].p), [`mig:abrir:${g.id}`], 'o botão abre a migração');
		igual(caixa(novo)[0].p.allowedMentions, { parse: [] }, 'e a mensagem não marca ninguém');
		ok(/Migração de emergência/.test((await clique(novo, ID_MIG.abrir, { em: null })).t), 'e funciona na DM');
		await clique(dona, ID_MIG.responsaveis, { usuarios: [] }, 'usuarios');
		igual(cfg().responsaveis, [], 'e dá para tirar todos');
		ok(negado((await clique(novo, ID_MIG.inicio, { em: null })).t), 'quem saiu da lista perde o acesso na hora, até pelo botão antigo');
		await clique(dona, ID_MIG.responsaveis, { usuarios: [resp] }, 'usuarios');
		// Cada mudança com o nome de quem fez
		igual(eventos.listarEventos(g.id, { tipo: 'config', porPagina: 100 }).eventos.filter((e: any) => !e.por).length, 0, 'todas as mudanças têm autor');
		await lista(resp, ID_MIG.ritmo, ['10']);
	}

	// ---------- O canal do convite ----------
	{
		let t = await clique(resp, ID_MIG.reserva);
		const menu = menusDe(t.ultimo)[0];
		ok(menu.options[0].value === 'nenhum' && menu.options.length > 2, 'dá para escolher o canal que abre com o convite', menu.options.map((x: any) => x.label));
		t = await lista(resp, ID_MIG.canal, ['830000000000000002']);
		igual(cfg().canalId, '830000000000000002', 'fica guardado');
		const call = canal(r, '830000000000000090', 'Call do reserva', ChannelType.GuildVoice);
		for (const [id, porque] of [[canais.geral.id, 'de outro servidor'], [call.id, 'de voz'], ['830000000000000099', 'que não existe']]) {
			t = await lista(resp, ID_MIG.canal, [id]);
			ok(/Não consigo criar convites nesse canal agora/.test(t.t) && cfg().canalId === '830000000000000002', `um canal ${porque} não serve`, t.t);
		}
		await lista(resp, ID_MIG.canal, ['nenhum']);
		igual(cfg().canalId, null, 'ou eu escolho');
		// Com mais canais do que cabem no menu
		const muitos = Array.from({ length: 30 }, (_, k) => canal(r, `8300000000000001${String(k).padStart(2, '0')}`, `canal-${k}`, ChannelType.GuildText));
		await lista(resp, ID_MIG.canal, [muitos[29].id]);
		const cheio = menusDe((await clique(resp, ID_MIG.reserva)).ultimo)[0];
		igual([cheio.options.length, cheio.options.filter((x: any) => x.default).map((x: any) => x.value)], [25, [muitos[29].id]], 'o escolhido aparece sempre, mesmo que nem todos caibam');
		await lista(resp, ID_MIG.canal, ['nenhum']);
		for (const x of [...muitos, call]) r.channels.cache.delete(x.id);
	}

	// ---------- Sem o servidor principal ----------
	{
		const p = await autorizada('Sem Principal');
		await m.estrutura.conferirReserva(client, g.id);
		await mod('backup/fazer').fazerBackup(g, dona.id);
		const noReserva = r.channels.cache.get('830000000000000002');
		mod('logs/dados').definirCanalPadrao(r, noReserva.id);
		noReserva.mensagens.length = 0;
		derrubar(g, 'removido');
		let t = await clique(resp, ID_MIG.abrir, { em: null });
		ok(/Rei Dos Nitros/.test(t.t) && /não consigo ver agora/.test(t.t), 'sem o servidor principal, o painel abre na DM e ainda sabe o nome dele', t.t);
		for (const acao of ['ajustes', 'mensagem', 'reserva', 'historico', 'relatorio', 'pessoas']) ok(textos((await clique(resp, ID_MIG[acao], { em: null, resto: acao === 'historico' ? [0] : [] })).ultimo).length > 50, `na DM: ${acao}`);
		t = await clique(resp, ID_MIG.comecar, { em: null });
		ok(/Comparei com o último backup do servidor principal/.test(t.t) && !/servidor principal está no ar/.test(t.t) && idsDe(t.ultimo).includes(`mig:confirmar:${g.id}`), 'a estrutura é comparada com o backup', t.t);
		t = await enviar(resp, ID_MIG.confirmarSalvar, { motivo: 'o servidor foi apagado', palavra: 'MIGRAR' }, { em: null });
		ok(/Comecei/.test(t.t) && aberta()?.situacao === 'andando', 'e a migração começa pela DM', t.t);
		await entrarEm(outro, p, { aviso: false });
		await passar(15);
		igual(convitesDe(p).length, 1, 'quem ainda tem um servidor em comum comigo recebe');
		await clique(resp, ID_MIG.cancelarSim, { em: null, resto: [aberta().id] });
		const la = await registros(noReserva);
		ok(la.some((x) => /Migração/.test(x) && x.includes('Rei Dos Nitros') && x.includes('cancelada')), 'sem o principal, os registros vão para o canal de log do reserva', la);
		mod('logs/dados').definirCanalPadrao(r, null);
		// Deixar de usar, quando o principal se foi, é assumir como principal
		t = await clique(dona, ID_MIG.deixar, { em: null });
		ok(/virou o servidor principal\?/.test(t.t) && /Backup → Restaurar/.test(t.t), 'com o principal perdido, explico como o reserva assume', t.t);
		levantar(g);
		outro.members.cache.delete(p.id);
		limpar();
	}

	// ---------- Deixar de usar ----------
	{
		const p = await autorizada('Fica');
		m.motor.comecar(client, g.id, { motivo: 'x', por: dona.id });
		ok(/há uma migração aberta/i.test((await clique(dona, ID_MIG.deixarSim)).t) && cfg().servidorId === r.id, 'com uma migração aberta, não dá para trocar o servidor');
		limpar();
		let t = await clique(dona, ID_MIG.deixar);
		ok(/Deixar de usar este servidor\?/.test(t.t) && /não apago nada/.test(t.t), 'deixar de usar pede confirmação', t.t);
		m.dados.mudarReserva(g.id, (c: any) => Object.assign(c, { canalId: '830000000000000002', banidosEm: Date.now(), conferido: { em: Date.now(), graves: 0, avisos: 0, restrito: true } }));
		t = await clique(dona, ID_MIG.deixarSim);
		igual([cfg().servidorId, cfg().canalId, cfg().conferido, cfg().banidosEm, cfg().pedir], [null, null, null, null, false], 'e limpa a escolha');
		ok(/escolha primeiro o servidor reserva/i.test((await clique(dona, ID_MIG.pedir)).t) && !cfg().pedir, 'sem ele, não dá para pedir autorização: a pessoa precisa saber o que está autorizando');
		ok(/não é mais o reserva/.test(t.t) && !cfg().pedir, 'sem o reserva, eu paro de pedir a autorização', t.t);
		ok(m.dados.estaAutorizada(g.id, p.id), 'quem já tinha autorizado continua autorizado');
		igual(r.channels.cache.size > 2, true, 'e o servidor continua como estava');
	}

	// ---------- O banco fechado ----------
	{
		bancoDoAuth.fecharBanco();
		const quebraram = [];
		for (const [nome, acao] of Object.entries(ID_MIG) as [string, string][])
			for (const quem of [dona, intruso]) {
				const x = await clique(quem, acao, { resto: ['1'] });
				if (!/banco do Auth está fechado/.test(x.t) || !/Reiniciar processos/.test(x.t) || !efemera(x.respostas[0])) quebraram.push(`${nome}: ${x.t.slice(0, 80)}`);
			}
		igual(quebraram, [], 'com o banco fechado, todo botão explica o que houve, em vez de falhar');
		ok(botaoDe(mod('auth/painel').painelAuth(adm), `mig:inicio:${g.id}`).disabled, 'e o painel do Auth apaga o botão');
		ok(bancoDoAuth.abrirBanco() && /Migração de emergência/.test((await clique(dona, ID_MIG.inicio)).t), 'aberto de novo, tudo volta');
	}

	// ---------- Tudo no tamanho máximo ----------
	{
		const nome = 'W'.repeat(100);
		const [gn, rn] = [g.name, r.name];
		g.name = r.name = nome;
		for (let k = 0; k < 30; k++) criarServidor(`9100000000000000${String(k).padStart(2, '0')}`, `${nome.slice(0, 95)}${k}`, DONA);
		await clique(dona, ID_MIG.reserva);
		const pessoas: any[] = [];
		for (let k = 0; k < 10; k++) pessoas.push(cliente(`Comando ${k}`));
		m.dados.mudarReserva(g.id, (c: any) => {
			Object.assign(c, { servidorId: r.id, pedir: true, nota: '*'.repeat(400), responsaveis: pessoas.map((x: any) => x.id), sozinho: 48, conferido: { em: Date.now(), graves: 3, avisos: 9, restrito: false }, visto: { nome, donoId: '600000000000000021', desde: Date.now(), antes: DONA }, aviso: { titulo: '{motivo}', texto: '`'.repeat(1200), atendimento: '*'.repeat(300) } });
		});
		igual(m.mensagens.problemaDoAviso({ titulo: 'x'.repeat(100), texto: 'x'.repeat(1200), atendimento: 'x'.repeat(300) }), null, 'os textos no tamanho máximo dos campos cabem na mensagem');
		for (let k = 0; k < 60; k++) contas.registrarConta(g.id, { id: `6200000000000000${String(k).padStart(3, '0')}`, nome: '_'.repeat(32), apelido: '*'.repeat(32) }, null), m.dados.guardarResposta(g.id, `6200000000000000${String(k).padStart(3, '0')}`, true);
		const x = m.dados.criarMigracao({ guild: g.id, reserva: r.id, cenario: null, motivo: '*'.repeat(300), por: dona.id, elegiveis: 60 }, m.dados.autorizadas(g.id));
		for (const [k, p] of m.dados.autorizadas(g.id).entries()) m.dados.passarPessoa(x.id, p, ['pendente'], { situacao: 'falhou', motivo: `${'_*`'.repeat(60)}${k}` });
		m.dados.passarMigracao(x.id, ['andando'], { situacao: 'pausada', espera: '*'.repeat(300) });
		for (const quem of [dona, resp, adm]) {
			await clique(quem, ID_MIG.inicio);
			for (const acao of ['reserva', 'conferir', 'pessoas', 'relatorio', 'historico', 'mensagem', 'ajustes', 'comecar', 'deixar', 'simular']) await clique(quem, ID_MIG[acao]);
			for (const l of ['autorizou', 'sem_entrega', 'fila', 'sem_resposta']) await clique(quem, ID_MIG.pessoas, { resto: [l, 1, x.id] });
		}
		m.dados.passarMigracao(x.id, ['pausada'], { situacao: 'andando' });
		await clique(dona, ID_MIG.inicio);
		await clique(dona, ID_MIG.cancelar, { resto: [x.id] });
		await clique(dona, ID_MIG.encerrar, { resto: [x.id] });
		mod('auth/painel').painelAuth(adm);
		[g.name, r.name] = [gn, rn];
	}
	void [DIA, DONO, acoes, andar, cargos];
});
