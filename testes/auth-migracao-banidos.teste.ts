/* Quem foi banido do servidor principal não recebe o convite do reserva por nenhum caminho; e quem invade um servidor e bane todo mundo não acaba com a migração. */
import { botoesDe, client, comoJson, conferir, erroDoDiscord, igual, membro, ok, textos } from './apoio/discord';
import { DIA, HORA, MINUTO, andar, bancoDoAuth, cliente, contas, eventos, g, equipe, mod, outro, registros } from './apoio/auth-mundo';
import { ID_MIG, autorizada, banidosDe, banir, caixa, clique, cliqueNaDm, conviteDe, convitesDe, derrubar, desbanir, discord, entrarEm, levantar, m, minuto, montarMigracao, passar, r, situacaoDe, ultimaDm, usarConvite, verificada, volta } from './apoio/auth-migracao';

const { dona, adm, liberado, suporte } = equipe;
const { estaAutorizada, autorizadas, contarAutorizacoes, estaBanida, lerReserva, mudarReserva } = m.dados;
const comecar = (motivo = 'o servidor foi invadido') => m.motor.comecar(client, g.id, { motivo, por: dona.id });
const parar = () => {
	const x = m.dados.migracaoAberta(g.id);
	if (x) m.motor.cancelar(client, x.id, dona.id);
};
const comoEsta = (p: any) => bancoDoAuth.um('SELECT como, em FROM banidos WHERE guild = ? AND pessoa = ?', g.id, p.id);
/** O que a conferência do servidor reserva diz dos banidos. */
const naConferencia = async (aFundo = true) => (await m.estrutura.conferirReserva(client, g.id, { aFundo })).itens.find((x: any) => x.titulo === 'Banidos do principal');
/** Começa uma parte sem ninguém banido, sem migração e sem nada na caixa de quem comanda. */
async function doZero() {
	parar();
	banidosDe(g).clear();
	bancoDoAuth.rodar('DELETE FROM banidos');
	bancoDoAuth.rodar('DELETE FROM autorizacoes');
	bancoDoAuth.rodar('DELETE FROM convites_soltos');
	mudarReserva(g.id, (c: any) => (c.banidosEm = Date.now()));
	caixa(dona).length = 0;
	m.motor._esquecerPedidosDeConvite();
	andar(HORA);
}
const varias = async (n: number, nome: string) => {
	const l = [];
	for (let k = 0; k < n; k++) l.push(await autorizada(`${nome} ${k + 1}`));
	return l;
};

conferir('a migração (banidos do principal)', async () => {
	await montarMigracao();

	// ---------- Sem migração ----------
	{
		const [ana, bia] = [await autorizada('Ana'), await autorizada('Bia')];
		const semResposta = verificada('Sem Resposta');
		const semConta = cliente('Sem Conta');
		igual([contarAutorizacoes(g.id).elegiveis, contarAutorizacoes(g.id).aceita], [3, 2], 'antes, as duas autorizaram');
		await banir(g, ana);
		ok(estaBanida(g.id, ana.id) && !estaAutorizada(g.id, ana.id), 'a autorização de quem foi banido não vale mais');
		igual(autorizadas(g.id), [bia.id], 'e ela não entra em nenhuma fila');
		igual([contarAutorizacoes(g.id).elegiveis, contarAutorizacoes(g.id).aceita, contarAutorizacoes(g.id).banida], [2, 1, 1], 'nem conta como elegível');
		igual(m.dados.autorizacaoDe(g.id, ana.id).resposta, 'aceita', 'a resposta dela continua guardada: quem baniu não falou por ela');
		igual(contas.contaDe(g.id, ana.id).situacao, 'ativa', 'e a verificação também');

		await banir(g, semResposta);
		igual(contarAutorizacoes(g.id).semResposta, 0, 'quem não respondeu e foi banido sai da lista de quem falta responder');
		await banir(g, semConta);
		igual(bancoDoAuth.todos('SELECT pessoa FROM banidos ORDER BY pessoa').length, 2, 'de quem nunca verificou a conta não guardo nada');
		igual(Object.keys(bancoDoAuth.um('SELECT * FROM banidos')).sort(), ['como', 'em', 'guild', 'pessoa'], 'e de quem verificou, só o ID');

		await banir(outro, bia);
		ok(estaAutorizada(g.id, bia.id), 'ser banido de um servidor que não é o principal não muda nada');
		await desbanir(g, ana);
		ok(!estaBanida(g.id, ana.id) && estaAutorizada(g.id, ana.id), 'desbanida, a autorização volta a valer sozinha');
		await desbanir(g, ana);
		await desbanir(g, 'naoexiste');
		igual([caixa(ana).length, caixa(dona).length], [0, 0], 'nada disso manda mensagem a ninguém');

		const ficha = mod('auth/painel-pessoas');
		await banir(g, ana);
		const t = textos(await ficha.telaPessoa?.(g, ana.id) ?? { components: [] });
		if (t) ok(/foi banida do servidor e fica sem o convite/.test(t), 'a ficha da pessoa avisa a equipe', t);
		ok(/autorizou em .*, mas foi banida do servidor e fica sem o convite/.test(mod('auth/migracao/autorizacao').autorizacaoParaAEquipe(g.id, ana.id)), 'a linha da ficha diz as duas coisas');

		ok(contas.apagarDadosDaPessoa(g.id, ana.id), 'apagar os dados da pessoa');
		igual(comoEsta(ana), null, 'apaga também o banimento');
		bancoDoAuth.rodar("INSERT INTO banidos VALUES (?, '123', 'banida', 1)", g.id);
		m.dados.limparMigracoes();
		igual(bancoDoAuth.todos('SELECT pessoa FROM banidos').map((x: any) => x.pessoa), [semResposta.id], 'a limpeza tira o de uma conta que não existe mais, e só ele');
	}

	// ---------- No meio de uma migração ----------
	{
		await doZero();
		const [noFim, comConvite, entrou, revogou] = await varias(4, 'Na fila');
		const resto = await autorizada('Resto');
		await cliqueNaDm(revogou, `autdm:revogarsim:${g.id}`);
		const x = comecar();
		ok(!x.erro, 'a migração começa', x.erro);
		await banir(g, noFim);
		igual(situacaoDe(x.id, noFim), 'banida', 'quem é banido sai da fila na hora');
		await passar(60);
		igual([caixa(noFim).length, situacaoDe(x.id, comConvite), situacaoDe(x.id, entrou), situacaoDe(x.id, resto)], [0, 'notificada', 'notificada', 'notificada'], 'e só ela fica sem a mensagem');

		const codigo = convitesDe(comConvite)[0];
		ok(await usarConvite(entrou, convitesDe(entrou)[0]), 'uma entra');
		igual(situacaoDe(x.id, entrou), 'entrou', 'e é contada');
		await banir(g, comConvite);
		igual(situacaoDe(x.id, comConvite), 'banida', 'banida com o convite na mão');
		await m.motor.apagarConvites(client);
		ok(conviteDe(codigo)!.apagado && !(await usarConvite(comConvite, codigo)), 'o convite que ela tinha é apagado no Discord');
		await banir(g, entrou);
		igual(situacaoDe(x.id, entrou), 'entrou', 'quem já tinha entrado no reserva continua contado: lá, a equipe decide');
		await banir(g, revogou);

		const dm = await cliqueNaDm(comConvite, `autdm:novo:${x.id}`);
		ok(/foi banida de \*\*Rei Dos Nitros\*\*, e por isso não recebe o convite/.test(dm.t) && /Se foi engano, fale com a loja pelo site/.test(dm.t), 'pedir outro convite pela DM explica por que não', dm.t);
		ok(!/discord\.gg/.test(comoJson(dm.ultimo)), 'sem nenhum link');
		const preciso = await cliqueNaDm(comConvite, `autdm:preciso:${g.id}`);
		ok(/foi banida de/.test(preciso.t), 'pelo comprovante, também não', preciso.t);
		igual((await m.motor.conviteParaQuemPediu(client, g.id, comConvite.id)).recusa, 'banida', 'por nenhum caminho');
		igual(convitesDe(comConvite).length, 1, 'e nenhum convite novo existe');

		await entrarEm(r, comConvite);
		igual([contas.contaDe(r.id, comConvite.id), situacaoDe(x.id, comConvite)], [null, 'banida'], 'se entrar por outro link, a verificação do principal não vai junto, nem conta como migrada');
		r.members.cache.delete(comConvite.id);
		contas.levarContas(g.id, r.id);
		igual([contas.contaDe(r.id, comConvite.id), contas.contaDe(r.id, resto.id)?.situacao], [null, 'ativa'], 'nem quando levo todas de uma vez');

		// Os números
		const migracao = m.dados.migracaoDe(x.id);
		const n = m.relatorio.numerosDe(migracao);
		igual([n.autorizados, n.entradas, n.banidas, n.revogadas, n.pendencias, n.taxa], [4, 1, 2, 0, 1, 50], 'o relatório separa quem foi banido, e não conta contra a conclusão');
		const linhas = m.relatorio.linhasDoRelatorio(migracao, { principal: 'A', reserva: 'B' }).join('\n');
		ok(/\*\*Banidas do servidor principal\*\* · 2: não recebem o convite/.test(linhas), 'com a linha dela', linhas);
		ok(/2 banidas do principal/.test(m.motor.numeros(migracao)), 'e no registro', m.motor.numeros(migracao));
		igual(m.relatorio.planilhaDaMigracao(migracao).csv.match(/"Banida do servidor principal"/g)?.length, 2, 'e no arquivo');
		const tela = await clique(dona, ID_MIG.pessoas, { resto: ['saiu', 0, x.id] });
		ok(/Saíram da migração: 2/.test(tela.t) && (tela.t.match(/Foi banida do servidor principal/g) ?? []).length === 2, 'e a lista de quem saiu diz por quê', tela.t);
		ok(/\*\*2\*\* banidas do principal/.test((await clique(dona, ID_MIG.inicio)).t), 'o começo do painel mostra quantas');

		// Desbanida no meio: volta para a fila e, de volta ao servidor, recebe um convite novo
		await desbanir(g, comConvite);
		membro(g, comConvite.id, []);
		igual(situacaoDe(x.id, comConvite), 'pendente', 'desbanida, volta para a fila');
		await passar(30);
		igual([situacaoDe(x.id, comConvite), convitesDe(comConvite).length], ['notificada', 2], 'e recebe outro convite');
		ok(await usarConvite(comConvite, convitesDe(comConvite)[1]), 'que funciona');
		igual(contas.contaDe(r.id, comConvite.id)?.situacao, 'ativa', 'e agora a verificação vai junto');
		await desbanir(g, revogou);
		igual(situacaoDe(x.id, revogou), undefined, 'quem tinha revogado não entra na fila por ter sido desbanido');
	}

	// ---------- Banida enquanto o bot trabalhava ----------
	{
		await doZero();
		const [durante, depois] = await varias(2, 'Corrida');
		const criar = r.invites.create;
		r.invites.create = async (...a: any[]) => {
			r.invites.create = criar;
			await banir(g, durante);
			// Desta, o banco sabe do banimento, mas a fila ainda não: o bot parou entre uma coisa e a outra
			m.dados.anotarBanida(g.id, depois.id, 'banida', Date.now());
			return criar(...a);
		};
		const x = comecar();
		await passar(3);
		igual([situacaoDe(x.id, durante), caixa(durante).length], ['banida', 0], 'banida enquanto o convite era criado: a mensagem não sai');
		await m.motor.apagarConvites(client);
		ok(conviteDe(`Conv${String((await import('./apoio/auth-migracao')).convites.length).padStart(4, '0')}`), 'o convite existiu');
		igual(bancoDoAuth.todos('SELECT * FROM convites_soltos').length, 0, 'e foi apagado no Discord');
		await passar(30);
		igual([situacaoDe(x.id, depois), m.dados.pessoaDa(x.id, depois.id).motivo, caixa(depois).length], ['banida', 'foi banida do servidor principal', 0], 'a fila confere de novo na vez de cada um');
		igual(m.dados.migracaoDe(x.id).situacao, 'concluida', 'sem mais ninguém para receber, a migração termina');
	}

	// ---------- Os que o bot não viu ----------
	{
		await doZero();
		mudarReserva(g.id, (c: any) => (c.banidosEm = null));
		const antigas = await varias(7, 'Antiga');
		ok(/ainda não li a lista do principal: toque em \*\*Conferir\*\*/.test((await naConferencia(false)).detalhe), 'antes da primeira leitura, a tela diz que falta ler');
		for (const p of antigas.slice(0, 6)) await banir(g, p, { aviso: false });
		for (let k = 0; k < 1500; k++) banidosDe(g).add(String(700000000000000000n + BigInt(k)));
		const x = comecar();
		discord.paginasDeBanidos = 0;
		const item = await naConferencia();
		igual(discord.paginasDeBanidos, 2, 'com mais de 1000 banidos, leio a segunda página');
		igual([item.nivel, item.detalhe], ['ok', '6 pessoas que autorizaram foram banidas do principal e ficam sem o convite'], 'a conferência lê a lista e diz quantas ficam de fora');
		igual(antigas.map((p) => situacaoDe(x.id, p)), [...Array(6).fill('banida'), 'pendente'], 'e elas saem da fila');
		igual(caixa(dona).length, 0, 'na primeira leitura não há ataque: são banimentos antigos');
		igual(bancoDoAuth.um('SELECT COUNT(*) AS n FROM banidos').n, 6, 'dos 1506, guardo só os que têm conta');
		igual(comoEsta(antigas[0]), { como: 'banida', em: null }, 'sem inventar quando foi');

		// Desligado: um foi desbanido e outro foi banido
		await desbanir(g, antigas[0], { aviso: false });
		await banir(g, antigas[6], { aviso: false });
		await naConferencia();
		igual([situacaoDe(x.id, antigas[0]), situacaoDe(x.id, antigas[6]), typeof comoEsta(antigas[6]).em], ['pendente', 'banida', 'number'], 'o que mudou enquanto eu estava desligado aparece na próxima leitura');
		igual(caixa(dona).length, 0, 'uma pessoa só não é um ataque');

		// Banido bem na hora em que eu lia a lista
		const [agora] = await varias(1, 'Agora');
		discord.falharBanidos = () => {
			discord.falharBanidos = undefined;
			const lista = new Set(banidosDe(g));
			void m.banidos.aoBanir(client, g.id, agora.id, Date.now() + 1);
			banidosDe(g).clear();
			for (const id of lista) banidosDe(g).add(id);
		};
		await naConferencia();
		ok(estaBanida(g.id, agora.id), 'quem é banido enquanto eu leio não é esquecido');
		banidosDe(g).add(agora.id);

		// O Discord recusa
		discord.falharBanidos = () => erroDoDiscord(50013, 403);
		let sem = await naConferencia();
		igual(sem.nivel, 'aviso', 'sem a permissão, é um aviso, e não impede a migração');
		ok(/não consegui ler a lista do principal: preciso da permissão Banir membros no servidor principal\. Uso a que li em <t:\d+:f>\. 7 pessoas/.test(sem.detalhe), 'e diz o que falta e o que estou usando', sem.detalhe);
		ok(estaBanida(g.id, antigas[1].id), 'o que eu já sabia continua valendo');
		discord.falharBanidos = (depois) => (depois === '0' ? undefined : erroDoDiscord(0, 503));
		igual((await naConferencia()).nivel, 'aviso', 'se só a segunda página falhar');
		ok(estaBanida(g.id, antigas[1].id) && estaBanida(g.id, antigas[6].id), 'não troco a lista por uma pela metade');
		mudarReserva(g.id, (c: any) => (c.banidosEm = null));
		sem = await naConferencia();
		ok(/Quem foi banido de lá antes pode receber o convite/.test(sem.detalhe), 'sem nunca ter lido, digo o risco', sem.detalhe);
		discord.falharBanidos = undefined;

		// O principal caiu
		await naConferencia();
		derrubar(g, 'removido');
		const fora = await naConferencia();
		igual([fora.nivel, /^7 pessoas que autorizaram foram banidas/.test(fora.detalhe)], ['ok', true], 'sem o principal, vale a última lista');
		mudarReserva(g.id, (c: any) => (c.banidosEm = null));
		ok(/nunca li a lista do principal/.test((await naConferencia()).detalhe), 'e, sem lista nenhuma, eu digo');
		levantar(g);
	}

	// ---------- Muita gente de uma vez ----------
	{
		await doZero();
		const todas = await varias(8, 'Vítima');
		const curioso = verificada('Curioso');
		const x = comecar();
		for (const p of todas.slice(0, 4)) await banir(g, p);
		igual([todas.slice(0, 4).map((p) => situacaoDe(x.id, p)), caixa(dona).length], [['banida', 'banida', 'banida', 'banida'], 0], 'quatro em poucos minutos ainda pode ser a equipe');
		await banir(g, curioso);
		igual(caixa(dona).length, 0, 'quem não autorizou não conta para o alarme');
		await banir(g, todas[4]);
		igual(todas.map((p) => situacaoDe(x.id, p)), Array(8).fill('pendente'), 'na quinta, todas voltam para a fila: um invasor não acaba com a migração');
		igual(caixa(dona).length, 1, 'e quem comanda recebe um aviso');
		const aviso = ultimaDm(dona);
		for (const parte of [/Muita gente banida de uma vez/, /5 pessoas que autorizaram o convite foram banidas/, /\*\*Rei Dos Nitros\*\*/, /É o que acontece quando alguém invade um servidor/, /continuam na migração/, /Pessoas → Banidas do principal/]) ok(parte.test(aviso), `o aviso diz ${parte}`, aviso);
		for (const p of todas.slice(5)) await banir(g, p);
		igual([caixa(dona).length, todas.map((p) => situacaoDe(x.id, p))], [1, Array(8).fill('pendente')], 'as próximas da mesma leva também ficam, sem outro aviso');
		await passar(120);
		igual(todas.map((p) => convitesDe(p).length), Array(8).fill(0), 'banidas do principal e sem outro servidor em comum, o Discord não entrega a DM');
		igual(new Set(todas.map((p) => situacaoDe(x.id, p))), new Set(['sem_servidor']), 'e o painel mostra isso');
		ok('convite' in (await m.motor.conviteParaQuemPediu(client, g.id, todas[0].id)), 'mas quem tocar no botão do comprovante, ou entrar pela página, recebe');
		const item = await naConferencia();
		igual(item.nivel, 'aviso', 'a conferência pede uma decisão');
		ok(/8 banidas continuam na migração: foi muita gente de uma vez\. Decida em \*\*Pessoas → Banidas do principal\*\*/.test(item.detalhe), 'e diz onde', item.detalhe);
		igual(eventos.listarEventos(g.id, { tipo: 'incidente', porPagina: 50 }).eventos.filter((e: any) => /foram banidas/.test(e.detalhe)).length, 1, 'fica uma vez no histórico');

		// A equipe decide
		const tela = await clique(dona, ID_MIG.pessoas, { resto: ['banida', 0, 0] });
		ok(/Banidas do principal: 8/.test(tela.t) && /Junto com muita gente: recebe o convite até a equipe decidir/.test(tela.t), 'a lista mostra quem é e o que vale', tela.t);
		const botoes = (t: any) => botoesDe(t.ultimo).filter((b: any) => b.custom_id?.startsWith(ID_MIG.banidas)).map((b: any) => [b.label, !!b.disabled]);
		igual(botoes(tela), [['Deixar sem convite', false]], 'com a decisão que cabe');
		igual(botoes(await clique(adm, ID_MIG.pessoas, { resto: ['banida', 0, 0] })), [['Deixar sem convite', true]], 'quem só acompanha vê, mas não decide');
		for (const quem of [adm, liberado, suporte])
			for (const acao of ['manter', 'liberar', 'liberarsim']) {
				const t = await clique(quem, ID_MIG.banidas, { resto: [acao] });
				ok(/Sem permissão/.test(t.t), `${acao}: quem não comanda não decide`, t.t);
			}
		igual(comoEsta(todas[0]).como, 'em_massa', 'e nada mudou');
		let d = await clique(dona, ID_MIG.banidas, { resto: ['manter'] });
		ok(/8 pessoas ficam sem o convite/.test(d.t) && /Fica sem o convite: a equipe decidiu/.test(d.t), 'deixar sem convite vale para todas', d.t);
		igual(new Set(todas.map((p) => situacaoDe(x.id, p))), new Set(['banida']), 'e elas saem da fila');
		igual((await m.motor.conviteParaQuemPediu(client, g.id, todas[1].id)).recusa, 'banida', 'nem pedindo');
		igual((await naConferencia()).nivel, 'ok', 'a conferência não pede mais nada');
		ok(!estaAutorizada(g.id, curioso.id) && estaBanida(g.id, curioso.id), 'inclusive quem não tinha autorizado');

		// Depois da decisão, a contagem começa de novo
		const novas = await varias(5, 'Nova');
		for (const p of novas.slice(0, 4)) await banir(g, p);
		igual([novas.slice(0, 4).map((p) => comoEsta(p).como), caixa(dona).length], [Array(4).fill('banida'), 1], 'a decisão da equipe fecha aquela leva');
		await banir(g, novas[4]);
		igual([novas.map((p) => comoEsta(p).como), todas.map((p) => comoEsta(p).como), caixa(dona).length], [Array(5).fill('em_massa'), Array(8).fill('mantida'), 2], 'outra leva é outro aviso, e não mexe no que a equipe decidiu');

		// Liberar pede confirmação
		d = await clique(dona, ID_MIG.banidas, { resto: ['liberar'] });
		ok(/Liberar o convite de quem foi banido\?/.test(d.t) && /8 pessoas banidas do servidor principal passam a receber/.test(d.t) && /entram agora na fila/.test(d.t), 'liberar pergunta antes, com o número', d.t);
		igual(comoEsta(todas[0]).como, 'mantida', 'e não muda nada até confirmar');
		d = await clique(dona, ID_MIG.banidas, { resto: ['liberarsim'] });
		ok(/8 pessoas voltam a receber o convite/.test(d.t) && /Recebe o convite: a equipe liberou/.test(d.t), 'confirmado, liberei', d.t);
		igual([todas.map((p) => situacaoDe(x.id, p)), estaAutorizada(g.id, todas[0].id)], [Array(8).fill('pendente'), true], 'e elas voltam para a fila');
		igual((await clique(dona, ID_MIG.banidas, { resto: ['liberarsim'] })).t.includes('Liberei'), false, 'dois cliques não fazem duas vezes');
		igual((await clique(dona, ID_MIG.banidas, { resto: ['qualquer'] })).t.includes('sem o convite'), false, 'um botão estranho só mostra a lista');
		// A equipe mudou de ideia
		igual(botoes(await clique(dona, ID_MIG.pessoas, { resto: ['banida', 0, 0] })), [['Deixar sem convite', false]], 'liberadas, dá para voltar atrás');
		await clique(dona, ID_MIG.banidas, { resto: ['manter'] });
		igual([todas.map((p) => situacaoDe(x.id, p)), estaAutorizada(g.id, todas[0].id)], [Array(8).fill('banida'), false], 'e elas ficam sem o convite de novo');
		await clique(dona, ID_MIG.banidas, { resto: ['liberarsim'] });
		const feitos = eventos.listarEventos(g.id, { tipo: 'admin', porPagina: 50 }).eventos.map((e: any) => `${e.por} ${e.detalhe}`);
		ok(feitos.includes(`${dona.id} deixou sem convite 8 pessoas banidas do servidor principal`) && feitos.includes(`${dona.id} liberou o convite de 8 pessoas banidas do servidor principal`), 'as duas decisões ficam no histórico, com quem decidiu', feitos.slice(0, 6));
		// A leitura seguinte não desfaz a decisão
		await naConferencia();
		igual(todas.map((p) => comoEsta(p).como), Array(8).fill('liberada'), 'a leitura da lista não desfaz a decisão');
		const arquivo = await clique(dona, ID_MIG.exportar, { resto: ['banida', '0'] });
		ok(!arquivo.erro, 'a lista também sai em arquivo', arquivo.erro);
	}

	// ---------- Devagar, ou com o bot desligado ----------
	{
		await doZero();
		const lentas = await varias(6, 'Lenta');
		for (const p of lentas) {
			await banir(g, p);
			andar(5 * MINUTO);
		}
		igual([lentas.map((p) => comoEsta(p).como), caixa(dona).length], [Array(6).fill('banida'), 0], 'seis em meia hora é a equipe trabalhando');

		await doZero();
		const dormindo = await varias(6, 'Dormindo');
		for (const p of dormindo) await banir(g, p, { aviso: false });
		andar(DIA);
		await minuto();
		igual([dormindo.map((p) => comoEsta(p)?.como), caixa(dona).filter((x: any) => /Muita gente banida/.test(textos(x.p))).length], [Array(6).fill('em_massa'), 1], 'um ataque com o bot desligado é reconhecido na conferência diária');
		ok(dormindo.every((p) => estaAutorizada(g.id, p.id)), 'e ninguém perde o convite');
		ok(/Muita gente banida de uma vez no servidor principal/.test((await registros()).join('\n')), 'e sai no canal de registros');
	}

	// ---------- Trocar de servidor reserva ----------
	{
		await doZero();
		const [p] = await varias(1, 'Troca');
		await banir(g, p);
		const x = await clique(dona, ID_MIG.deixarSim);
		ok(/não é mais o reserva/.test(x.t), 'deixar de usar o reserva', x.t);
		igual([bancoDoAuth.um('SELECT COUNT(*) AS n FROM banidos').n, lerReserva(g.id).banidosEm], [0, null], 'sem reserva, não guardo mais quem foi banido');
		const [q] = await varias(1, 'Sem reserva');
		await banir(g, q);
		igual(comoEsta(q), null, 'nem anoto os próximos');
		await clique(dona, ID_MIG.escolherSim, { resto: [r.id] });
		igual(lerReserva(g.id).servidorId, r.id, 'escolhido de novo');
		await naConferencia();
		igual([comoEsta(p), comoEsta(q)], [{ como: 'banida', em: null }, { como: 'banida', em: null }], 'a primeira conferência lê todos de novo');
	}

	// ---------- Sem o banco ----------
	{
		bancoDoAuth.fecharBanco();
		await banir(g, dona.id);
		await desbanir(g, dona.id);
		ok(true, 'sem o banco, um banimento não dá erro');
		bancoDoAuth.abrirBanco();
	}
	void volta;
});
