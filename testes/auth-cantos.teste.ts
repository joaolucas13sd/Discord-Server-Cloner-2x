/* Auth: o que quase nunca acontece. Os cantos do login, dos cargos, das contas e do que o bot faz sozinho, um por um. */
import { botoesDe, clicar, client, conferir, errosNoConsole, esperar, igual, ok, textos } from './apoio/discord';
import { Navegador, lerPagina, oauth, portal, w } from './apoio/auth';
import { DIA, MINUTO, acoes, andar, bancoDoAuth as b, cargos, cargosDoAuth, cliente, contas, dados, equipe, eventos, g, mod, montar, outro, registros, rodar, sessoes, tiposDe, tocar, verificar } from './apoio/auth-mundo';

const tem = (m: any, c: any) => m.roles.cache.has(c.id);
const situacao = (m: any, servidor = g.id) => contas.contaDe(servidor, m.id)?.situacao ?? null;
const sessaoDe = (m: any) => b.um('SELECT * FROM sessoes WHERE pessoa = ? ORDER BY criada DESC', m.id);
const chamadasA = (rota: string) => oauth.chamadas.filter((c) => c.rota === rota).length;
const quantos = (tipo: string, pessoa?: any, servidor = g.id): number => eventos.listarEventos(servidor, { tipo, ...(pessoa ? { pessoa: pessoa.id } : {}) }).total;
const ultimo = (tipo: string, pessoa?: any) => eventos.listarEventos(g.id, { tipo, ...(pessoa ? { pessoa: pessoa.id } : {}), porPagina: 1 }).eventos[0];
const mudar = (f: (c: any) => unknown) => dados.mudarConfig(g.id, (c: any) => void f(c));
const paginaDe = async (nav: Navegador, url: string) => lerPagina((await nav.abrir(url)).html);
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
const semResposta = () => {
	throw new TypeError('fetch failed');
};

/** Enquanto `fazer` roda, uma rota responde outra coisa. */
async function trocando<T>(rota: RegExp, responder: (init: any) => unknown, fazer: () => Promise<T>): Promise<T> {
	const deVerdade = globalThis.fetch;
	globalThis.fetch = (async (u: any, i: any = {}) => (rota.test(String(u)) ? responder(i) : deVerdade(u, i))) as typeof fetch;
	try {
		return await fazer();
	} finally {
		globalThis.fetch = deVerdade;
	}
}
/** Sem os avisos do console que o próprio teste provoca. */
async function calado<T>(fazer: () => Promise<T>): Promise<T> {
	const avisos = console.warn;
	console.warn = () => {};
	try {
		return await fazer();
	} finally {
		console.warn = avisos;
	}
}
/** Segura o login no Discord até `soltar`. */
function segurar() {
	let soltar!: () => void;
	const preso = new Promise<void>((r) => (soltar = r));
	const p = {
		chamadas: 0,
		soltar: () => {
			oauth.antes = null;
			soltar();
		},
	};
	oauth.antes = async (rota) => {
		if (rota === '/oauth2/token') p.chamadas++;
		await preso;
	};
	return p;
}

conferir(
	'os cantos do Auth',
	async () => {
		await montar();
		const { segundos } = mod('util/texto');
		const eu = client.user.id;

		// ---------- Os links ----------
		{
			const abel = cliente('Abel');
			for (let k = 0; k < 5; k++) {
				await tocar(abel);
				andar(MINUTO);
			}
			const { em } = b.um('SELECT MIN(criada) AS em FROM sessoes WHERE pessoa = ?', abel.id);
			const t = await tocar(abel);
			ok(!t.link && textos(t.r.ultimo).includes(`<t:${segundos(em + 10 * MINUTO)}:R>`), 'quem pediu links demais vê a hora em que pode de novo', textos(t.r.ultimo));

			const bela = cliente('Bela');
			const tb = await tocar(bela);
			const id = new URL(tb.link!).searchParams.get('state')!.split('.')[0];
			ok(id.length === 23 && !!sessaoDe(bela).verificador && !JSON.stringify(b.todos('SELECT * FROM sessoes')).includes(id), 'o endereço do login não fica no banco: só uma impressão dele');
			await bela.nav.entrar(tb.link!);
			await rodar();
			igual([situacao(bela), b.um("SELECT COUNT(*) AS n FROM sessoes WHERE situacao NOT IN ('aberta', 'conferindo') AND verificador IS NOT NULL").n], ['ativa', 0], 'e a prova do login sai do banco quando ele termina, seja como for');

			// O que cada pessoa tinha aberto quando a equipe reinicia
			const lala = cliente('Lala');
			const tl = await tocar(lala);
			ok(sessoes.encerrarSessoes(g.id) >= 1 && /Comece de novo/.test(textos(tl.r.edicoes.at(-1))) && botoesDe(tl.r.edicoes.at(-1)).some((x) => x.custom_id === 'verif:renovar'), 'quando a equipe reinicia, quem estava no meio fica sabendo e pode pedir outro link', textos(tl.r.edicoes.at(-1)));

			// O Discord deixa mudar aquela mensagem por 15 minutos
			const hana = cliente('Hana');
			const th = await tocar(hana);
			const edicoes = th.r.edicoes.length;
			andar(15 * MINUTO);
			sessoes.expirarSessoes(client);
			igual([th.r.edicoes.length - edicoes, tiposDe(hana.id).at(-1)], [0, 'expirada'], 'passado o tempo do Discord, eu nem tento mudar a mensagem antiga');

			await tocar(hana);
			sessoes.limparSessoes(Date.now() + 40 * DIA);
			igual(b.todos('SELECT pessoa, situacao FROM sessoes').map((x: any) => ({ ...x })), [{ pessoa: hana.id, situacao: 'aberta' }], 'a limpeza nunca apaga um login aberto');
		}

		// ---------- Quem volta tarde demais ----------
		{
			// O site recebeu, mas o bot só foi buscar depois de o link vencer
			const caue = cliente('Cauê');
			const t = await tocar(caue);
			await caue.nav.entrar(t.link!);
			andar(12 * MINUTO);
			sessoes.expirarSessoes(client);
			await tocar(cliente('Cora'));
			const antes = chamadasA('/oauth2/token');
			await rodar();
			const guardada = w.env.DB.tudo('SELECT resultado FROM auth').at(-1);
			igual([JSON.parse(guardada.resultado ?? '{}').titulo, tiposDe(caue.id), chamadasA('/oauth2/token') - antes, situacao(caue)], ['Esse link não vale mais', ['iniciada', 'expirada'], 0, null], 'um login que já venceu não é conferido, e vence uma vez só');

			// Não deu certo, a resposta não chegou à página e o bot reiniciou
			const dora = cliente('Dora'), estranha = cliente('Estranha');
			const td = await tocar(dora);
			const vd = await estranha.nav.entrar(td.link!);
			await calado(() => trocando(/\/auth\/resultado$/, semResposta, rodar));
			mod('auth/iniciar').pararAuth();
			b.abrirBanco();
			const chamadas = chamadasA('/oauth2/token');
			await rodar();
			igual([tiposDe(dora.id), chamadasA('/oauth2/token') - chamadas, (await paginaDe(estranha.nav, vd.url)).titulo], [['iniciada', 'falhou'], 0, 'Esse link não vale mais'], 'um login que falhou não é tentado de novo quando o bot volta');
		}

		// ---------- Enquanto o bot confere ----------
		{
			const enzo = cliente('Enzo');
			const t = await tocar(enzo);
			await enzo.nav.entrar(t.link!);
			const preso = segurar();
			for (let k = 0; k < 3; k++) {
				await sessoes.rodadaDosRetornos(client);
				await esperar(5);
			}
			igual(preso.chamadas, 1, 'perguntar ao site de novo não começa o mesmo login outra vez');
			andar(12 * MINUTO);
			sessoes.expirarSessoes(client);
			igual(sessaoDe(enzo).situacao, 'conferindo', 'o login que estou conferindo não vence no meio');
			preso.soltar();
			await sessoes._loginsEmAndamento();
			igual([situacao(enzo), tiposDe(enzo.id)], ['ativa', ['iniciada', 'concluida', 'vinculada', 'cargo']], 'e termina normalmente');

			// Os dados da pessoa são apagados no meio do login dela
			const fred = cliente('Fred');
			const tf = await tocar(fred);
			const vf = await fred.nav.entrar(tf.link!);
			oauth.antes = async (rota) => void (rota === '/oauth2/@me' && contas.apagarDadosDaPessoa(g.id, fred.id));
			const erros = errosNoConsole.length;
			await rodar();
			oauth.antes = null;
			igual([(await paginaDe(fred.nav, vf.url)).titulo, situacao(fred), errosNoConsole.length - erros], ['Esse link não vale mais', null, 0], 'quem teve os dados apagados no meio do login não fica verificado');

			// Um erro do bot depois de a conta já estar verificada
			const gabi = cliente('Gabi');
			const tg = await tocar(gabi);
			const vg = await gabi.nav.entrar(tg.link!);
			g.roles.cache.has = () => {
				throw new Error('de propósito');
			};
			await rodar();
			delete g.roles.cache.has;
			igual([situacao(gabi), sessaoDe(gabi).situacao, tiposDe(gabi.id).includes('falhou')], ['ativa', 'concluida', false], 'um erro depois da conta verificada não desfaz a verificação');
			igual([(await paginaDe(gabi.nav, vg.url)).titulo, /Conta verificada/.test(textos(tg.r.edicoes.at(-1)))], ['Conta verificada', true], 'nem diz à pessoa que não valeu');
			ok(errosNoConsole.some((e) => /erro ao terminar um login/.test(e) && /de propósito/.test(e)), 'e o erro aparece no console, de onde o Olho de Deus avisa', errosNoConsole);

			// O servidor some no meio
			dados.mudarConfig(outro.id, (c: any) => (c.ativo = true));
			const kiko = cliente('Kiko', outro);
			await kiko.nav.entrar((await tocar(kiko)).link!);
			client.guilds.cache.delete(outro.id);
			await rodar();
			client.guilds.cache.set(outro.id, outro);
			dados.mudarConfig(outro.id, (c: any) => (c.ativo = false));
			igual(sessaoDe(kiko).situacao, 'falhou', 'o login de um servidor que sumiu é encerrado');
		}

		// ---------- O site ----------
		{
			const mara = cliente('Mara');
			await mara.nav.entrar((await tocar(mara)).link!);
			const antes = quantos('api');
			const vistos: unknown[] = [];
			w.fora = true;
			for (let k = 0; k < 4; k++) {
				await rodar();
				vistos.push([quantos('api') - antes, !!sessoes.falhaDoSite()]);
			}
			w.fora = false;
			igual(vistos, [[0, false], [0, false], [1, true], [1, true]], 'só a terceira falha seguida do site vira aviso, e uma vez');
			await rodar();
			igual([situacao(mara), dados.lerConfig(g.id).ultimoErro], ['ativa', null], 'e o login termina quando ele volta');

			// Ninguém buscou a resposta: depois de um tempo não há mais quem esteja olhando a página
			const nara = cliente('Nara');
			await nara.nav.entrar((await tocar(nara)).link!);
			await calado(() => trocando(/\/auth\/resultado$/, semResposta, rodar));
			const pedidos = () => w.chamadas.length;
			let n = pedidos();
			sessoes.encerrarSessoes(g.id);
			await rodar();
			ok(pedidos() > n, 'enquanto a página espera, a resposta é mandada de novo');
			const olga = cliente('Olga');
			await olga.nav.entrar((await tocar(olga)).link!);
			await calado(() => trocando(/\/auth\/resultado$/, semResposta, rodar));
			andar(16 * MINUTO);
			n = pedidos();
			await rodar();
			igual([situacao(olga), pedidos() - n], ['ativa', 0], 'depois de 15 minutos, é esquecida, e o bot para de perguntar');

			const { lerRetorno, buscarRetornos, atualizarPagina, problemaDoWorker } = mod('auth/site');
			igual(['https://loja.example:8443', 'https://loja.example/?a=1', 'https://loja.example/#x', 'https://loja.example/outro', 'https://eu:senha@loja.example'].map(lerRetorno), [null, null, null, null, null], 'endereço próprio com porta, busca, outro caminho ou senha não serve');
			igual(['https://loja.example', 'loja.example', 'https://loja.example/auth/retorno'].map(lerRetorno), Array(3).fill('https://loja.example/auth/retorno'), 'e o certo serve, com ou sem o caminho');
			const id = `v${'a'.repeat(22)}`;
			const torto = [
				{ id: 'torto', dados: { codigo: 'c'.repeat(30) } },
				{ id: `x${'a'.repeat(22)}`, dados: { codigo: 'c'.repeat(30) } },
				{ id },
				null,
				{ id, dados: { codigo: 'curto' } },
				{ id, dados: { codigo: 'c'.repeat(30), verificador: 'curto' } },
				{ id, dados: { codigo: 'c'.repeat(30), verificador: 'v'.repeat(43) } },
			];
			igual(
				await trocando(/\/v1\/bot\/auth$/, () => json({ ok: true, itens: torto }), buscarRetornos),
				[
					{ id, daPagina: false, dados: { erro: 'outro' } },
					{ id, daPagina: false, dados: { codigo: 'c'.repeat(30) } },
					{ id, daPagina: false, dados: { codigo: 'c'.repeat(30), verificador: 'v'.repeat(43) } },
				],
				'o que o site manda torto é ignorado, ou vira um erro',
			);
			await atualizarPagina({ nome: 'N'.repeat(100), contingencia: null });
			igual(w.chamadas.at(-1)!.corpo.nome.length, 60, 'o nome da loja vai para a página com até 60 letras');

			for (const [saude, esperado] of [[{ versao: 3 }, /ainda é o antigo/], [{ versao: 4, auth: false }, /falta o banco D1 ou o SEGREDO_BOT/]] as const) {
				await trocando(/\/v1\/saude$/, () => json({ ok: true, servico: 'pedidos', pronto: true, ...saude }), problemaDoWorker);
				ok(acoes.faltaNoLogin(eu).some((f: string) => /^atualizar o Worker: /.test(f) && esperado.test(f)), `Worker ${JSON.stringify(saude)}: a equipe lê o que falta`, acoes.faltaNoLogin(eu));
			}
			igual([await problemaDoWorker(), acoes.faltaNoLogin(eu)], [null, []], 'com o certo, não falta nada');
		}

		// ---------- O login do Discord ----------
		{
			mudar((c) => (c.ultimoErro = null));
			const antes = quantos('api');
			const pia = cliente('Pia');
			const t = await tocar(pia);
			const volta = await pia.nav.entrar(t.link!);
			oauth.codigos.clear();
			let n = chamadasA('/oauth2/token');
			await rodar();
			igual([chamadasA('/oauth2/token') - n, (await paginaDe(pia.nav, volta.url)).texto.includes('o link venceu ou já foi usado')], [1, true], 'um código que não vale mais não é tentado de novo');
			ok(/faltou autorizar o acesso ao seu nome/.test((await verificar(pia, { escopo: 'email' })).tela), 'quem não autorizou o nome lê o que faltou');
			igual([dados.lerConfig(g.id).ultimoErro, quantos('api') - antes], [null, 0], 'e o que foi da pessoa não vira aviso para a equipe');

			const quem = { id: '610000000000000777', username: 'x' }, certo = { id: portal.clientId, name: 'Bot' };
			const casos: [string, unknown, number, string][] = [
				['sem dizer quem é', { application: certo, scopes: ['identify'] }, 200, 'faltou autorizar o acesso ao nome e ao ID'],
				['com erro, mesmo parecendo certo', { application: certo, scopes: ['identify'], user: quem }, 403, 'o Discord não confirmou o login'],
				['com um ID que não é um ID', { application: certo, scopes: ['identify'], user: { ...quem, id: 'eu' } }, 200, 'o Discord não confirmou o login'],
				['sem o nome', { application: certo, scopes: ['identify'], user: { id: quem.id } }, 200, 'o Discord não confirmou o login'],
			];
			for (const [nome, corpo, status, motivo] of casos) {
				const x = cliente(`Caso ${nome}`);
				await trocando(/\/oauth2\/@me$/, () => json(corpo, status), () => verificar(x));
				igual([situacao(x), ultimo('falhou', x).detalhe], [null, motivo], `resposta ${nome}: não vale`);
			}

			const pedidos: any[] = [];
			const deVerdade = globalThis.fetch;
			globalThis.fetch = ((u: any, i: any) => {
				if (String(u).startsWith('https://discord.com/')) pedidos.push(i);
				return deVerdade(u, i);
			}) as typeof fetch;
			await verificar(cliente('Quin'));
			globalThis.fetch = deVerdade;
			ok(pedidos.length === 3 && pedidos.every((i) => i.redirect === 'error' && i.signal instanceof AbortSignal), 'nenhum pedido segue para outro endereço nem fica esperando para sempre', pedidos.length);

			const rita = cliente('Rita');
			oauth.status = 429;
			n = chamadasA('/oauth2/token');
			await verificar(rita);
			oauth.status = 0;
			igual([chamadasA('/oauth2/token') - n, ultimo('falhou', rita).detalhe], [1, 'o Discord pediu para esperar um pouco'], 'se o Discord manda esperar demais, a pessoa fica sabendo na hora');

			const sara = cliente('Sara');
			await trocando(/\/oauth2\/token$/, () => json({ error: 'algo <estranho> com um-segredo' }, 400), () => verificar(sara));
			igual(ultimo('falhou', sara).detalhe, 'o Discord recusou o login', 'um erro com texto estranho não é repetido em lugar nenhum');
			await trocando(/\/oauth2\/token$/, () => json({ error: 'unsupported_grant_type' }, 400), () => verificar(sara));
			igual(ultimo('falhou', sara).detalhe, 'o Discord recusou o login (unsupported_grant_type)', 'e um código de erro de verdade aparece');

			const tato = cliente('Tato');
			oauth.quem = { id: tato.id, username: 'n'.repeat(60), global_name: 'A'.repeat(60) };
			await verificar(tato);
			oauth.quem = null;
			igual([contas.contaDe(g.id, tato.id).nome.length, contas.contaDe(g.id, tato.id).apelido.length], [40, 40], 'nome comprido é cortado');
		}

		// ---------- O Client Secret ----------
		{
			const certo = portal.clientSecret;
			dados.guardarSegredo(certo);
			igual(dados.lerAplicativo().conferido, null, 'um segredo novo ainda não foi conferido');
			oauth.fora = true;
			const p = await acoes.conferirSegredo(eu);
			oauth.fora = false;
			igual([p, dados.lerAplicativo().conferido], ['o Discord não respondeu', null], 'com o Discord fora do ar, não digo que está certo nem errado');
			portal.clientSecret = 'trocaram-no-portal-0123456789';
			const recusado = 'o Discord recusou o Client ID ou o Client Secret';
			igual([await acoes.conferirSegredo(eu), dados.lerAplicativo().conferido.problema], [recusado, recusado], 'recusado, fica marcado');
			oauth.fora = true;
			await acoes.conferirSegredo(eu);
			oauth.fora = false;
			igual(dados.lerAplicativo().conferido.problema, recusado, 'e uma queda do Discord depois disso não apaga a marca');
			dados.guardarSegredo(portal.clientSecret);
			igual(dados.lerAplicativo().conferido, null, 'trocar o segredo apaga a conferência do antigo');
			portal.clientSecret = certo;
			dados.guardarSegredo(certo);
			igual([await acoes.conferirSegredo(eu), dados.lerAplicativo().conferido.problema], [null, null], 'com o certo, passa');

			// O .env vale mais que o painel
			Object.assign(process.env, { AUTH_CLIENT_SECRET: 'segredo-do-env', AUTH_CLIENT_ID: '123456789012345678' });
			igual([dados.credenciais('1'), dados.clientIdEmUso('1'), dados.segredoNoEnv()], [{ clientId: '123456789012345678', segredo: 'segredo-do-env' }, '123456789012345678', true], 'o que está no .env vale mais que o painel');
			const { segredo } = dados.lerAplicativo();
			dados.mudarAplicativo((d: any) => (d.segredo = 'cifrado com outra chave'));
			ok(!dados.segredoIlegivel(), 'e com ele, o segredo guardado que não abre não faz falta');
			delete process.env.AUTH_CLIENT_SECRET, delete process.env.AUTH_CLIENT_ID;
			ok(dados.segredoIlegivel() && acoes.faltaNoLogin(eu).some((f: string) => /colar o Client Secret de novo/.test(f)), 'sem ele, a equipe lê que precisa colar de novo', acoes.faltaNoLogin(eu));
			dados.mudarAplicativo((d: any) => (d.segredo = segredo));
			igual([dados.segredoIlegivel(), acoes.faltaNoLogin(eu), dados.credenciais('1').clientId], [false, [], '1'], 'com o certo de volta, nada falta');
		}

		// ---------- O que a pessoa lê ----------
		{
			igual(sessoes.textoPuro(`<:x:1> <@&${cargos.vip.id}> <#810000000000000002> <@${eu}> [loja](https://loja.example) **oi** <@&1> <#1>`, g), '@VIP #geral você loja oi @cargo #canal', 'na página, cargos, canais, pessoas e links viram texto');

			const uli = cliente('[grátis](https://golpe.example)');
			const v = await verificar(uli);
			ok(situacao(uli) === 'ativa' && !/(^|[^\\])\[grátis\]\(/.test(v.tela), 'um nome com link não vira link na mensagem', v.tela);
			ok(!botoesDe(v.final).some((x) => x.custom_id === 'verif:renovar') && botoesDe(v.final).some((x) => x.custom_id === 'verif:conta'), 'quem conseguiu não vê "Gerar outro link"');

			mudar((c) => Object.assign(c, { certo: 'Cargos: {cargos}.', dar: [cargos.verificado.id, '899999999999999999'] }));
			ok((await verificar(cliente('Vito'))).tela.includes(`Cargos: <@&${cargos.verificado.id}>.`), 'um cargo que foi apagado não aparece na mensagem');
			mudar((c) => (c.dar = []));
			ok((await verificar(cliente('Vlad'))).tela.includes('Cargos: nenhum.'), 'e sem cargos, "nenhum"');
			mudar((c) => Object.assign(c, { certo: '', dar: [cargos.verificado.id] }));

			for (const [erro, esperado] of [['', 'não autorizou no Discord. Volte ao Discord'], ['Deu ruim: {motivo}!', 'não autorizou no Discord! Volte ao Discord'], ['Deu ruim ({motivo})', 'não autorizou no Discord). Volte ao Discord']] as const) {
				mudar((c) => (c.erro = erro));
				const { tela } = await verificar(cliente('Wil'), { cancelar: true });
				ok(tela.includes(esperado), `mensagem de erro "${erro || 'padrão'}": a frase termina certo`, tela);
			}
			mudar((c) => (c.erro = ''));

			const xica = cliente('Xica');
			const t = await tocar(xica);
			g.members.cache.delete(xica.id);
			await xica.nav.entrar(t.link!);
			await rodar();
			ok(/entre no servidor/.test(textos(t.r.edicoes.at(-1))) && !/regras/.test(textos(t.r.edicoes.at(-1))), 'quem saiu lê que precisa entrar', textos(t.r.edicoes.at(-1)));
			const yara = Object.assign(cliente('Yara'), { pending: true });
			const vy = await verificar(yara);
			ok(/aceite as regras/.test(vy.tela) && !/entre no servidor/.test(vy.tela), 'e quem não aceitou as regras lê que falta aceitar', vy.tela);

			mudar((c) => (c.aparencia.porque = 'Bem-vindo ao {servidor}.'));
			ok(textos((await tocar(yara, 'verif:porque')).r.ultimo).includes('Bem-vindo ao Rei Dos Nitros.'), '"Por que verificar?" usa o nome do servidor');

			// Com a verificação desligada, quem tem conta ainda vê (e desvincula) a dela
			const zoe = cliente('Zoé');
			await verificar(zoe);
			mudar((c) => (c.ativo = false));
			const conta = await clicar(g, 'comando', '', zoe, { commandName: 'verificar' });
			ok(/\*\*Situação\*\* · verificada/.test(textos(conta.ultimo)) && botoesDe(conta.ultimo).some((x) => x.custom_id === 'verif:sair'), 'desligada, quem já tem conta continua vendo a dela', textos(conta.ultimo));
			const saiu = await tocar(zoe, 'verif:sairsim', { efemera: true });
			igual(botoesDe(saiu.r.ultimo).filter((x) => x.custom_id === 'verif:comecar').map((x) => !!x.disabled), [true], 'e o botão de verificar fica apagado');
			mudar((c) => (c.ativo = true));
			ok(botoesDe((await clicar(g, 'comando', '', zoe, { commandName: 'verificar' })).ultimo).some((x) => x.custom_id === 'verif:comecar' && !x.disabled), 'ligada de novo, ele volta');
			await verificar(zoe);
			igual([quantos('vinculada', zoe), ultimo('desvinculada', zoe).detalhe], [2, 'a própria pessoa desvinculou'], 'quem se desvinculou e voltou é uma conta vinculada de novo');
			await acoes.desvincular(g, zoe.id, equipe.adm.id);
			igual(ultimo('desvinculada', zoe).detalhe, 'a equipe desvinculou', 'e o histórico diz quando foi a equipe');

			// A conta do site da loja
			const { contaNoSite, painelDaConta } = mod('auth/publico');
			const site = mod('clientes/dados');
			igual(await contaNoSite(g, zoe.id), null, 'sem a integração com o site, essa parte não aparece');
			Object.assign(mod('clientes/api').ritmo, { entreTentativas: 1, maiorEspera: 1, depoisDeCair: 0, repetida: 0 });
			mod('util/baixar')._paraTestar({ procurar: async () => [{ address: '203.0.113.9', family: 4 }] });
			site.salvarConexao({ url: 'https://site.exemplo.com', chave: 'credencial-de-mentira', pagina: 'https://site.exemplo.com/conta' }, g.id);
			site.mudarIntegracao((d: any) => (d.ativo = true));
			const API = /^https:\/\/site\.exemplo\.com\//;
			igual(await trocando(API, semResposta, () => contaNoSite(g, zoe.id)), { texto: 'não consegui ver agora', conectar: false }, 'com o site fora do ar, a tela diz que não conseguiu ver');
			mod('clientes/api').esquecerClientes();
			const semConta = await trocando(API, () => json({ error: 'not_found' }, 404), () => painelDaConta(g, zoe.user));
			ok(/ainda não conectada/.test(textos(semConta)) && botoesDe(semConta).some((x) => x.url === 'https://site.exemplo.com/conta'), 'sem conta no site, aparece o botão de conectar', textos(semConta));
			site.salvarConexao(null, g.id);
		}

		// ---------- Os cargos ----------
		{
			mudar((c) => Object.assign(c, { naEntrada: false, ultimoErro: null }));
			const { aoEntrar } = mod('membros/eventos');
			const novo = cliente('Novo');
			await aoEntrar(novo);
			ok(!tem(novo, cargos.naoVerificado), 'sem a opção ligada, quem entra não recebe o cargo de não verificado');
			await verificar(novo);
			await acoes.desvincular(g, novo.id, novo.id);
			igual([tem(novo, cargos.verificado), tem(novo, cargos.naoVerificado)], [false, false], 'nem quem se desvincula');
			ok((await registros()).some((l) => l.includes('Cargo retirado') && l.includes(novo.id)), 'e o registro diz que o cargo foi retirado');

			mudar((c) => (c.naEntrada = true));
			const pendente = Object.assign(cliente('Pendente'), { pending: true });
			await aoEntrar(pendente);
			ok(!tem(pendente, cargos.naoVerificado), 'quem ainda não aceitou as regras não recebe nada');
			(pendente as any).pending = false;
			await mod('membros/eventos').aoAtualizar({ pending: true }, pendente);
			ok(tem(pendente, cargos.naoVerificado), 'e recebe quando aceita');
			mudar((c) => (c.ativo = false));
			const desligado = cliente('Desligado');
			await aoEntrar(desligado);
			ok(!tem(desligado, cargos.naoVerificado), 'com o Auth desligado, ninguém recebe nada');
			mudar((c) => Object.assign(c, { ativo: true, naEntrada: false }));

			// Um cargo com poderes: dar, não; tirar, pode
			mudar((c) => (c.tirar = [cargos.perigoso.id]));
			const moderador = cliente('Ex-moderador', g, [cargos.perigoso]);
			await verificar(moderador);
			igual([situacao(moderador), tem(moderador, cargos.perigoso)], ['ativa', false], 'tirar um cargo com poderes não dá poder a ninguém');
			mudar((c) => (c.tirar = [cargos.naoVerificado.id]));

			// Dois acertos ao mesmo tempo
			const dupla = cliente('Dupla');
			await verificar(dupla);
			await dupla.roles.remove(cargos.verificado);
			const dar = dupla.roles.add;
			let vezes = 0;
			dupla.roles.add = async (r: any) => {
				vezes++;
				await esperar(5);
				return dar(r);
			};
			await Promise.all([cargosDoAuth.acertarCargos(g, dupla.id), cargosDoAuth.acertarCargos(g, dupla.id)]);
			dupla.roles.add = dar;
			igual([vezes, tem(dupla, cargos.verificado)], [1, true], 'dois acertos da mesma pessoa ao mesmo tempo: o cargo é dado uma vez');

			// O último erro: cada um apaga o seu
			const problema = (motivo: string) => mudar((c) => (c.ultimoErro = { em: Date.now(), motivo }));
			problema('Site: fora do ar');
			await dupla.roles.remove(cargos.verificado);
			await cargosDoAuth.acertarCargos(g, dupla.id);
			igual(dados.lerConfig(g.id).ultimoErro.motivo, 'Site: fora do ar', 'um cargo que deu certo não apaga um problema do site');
			problema('não consegui mexer nos cargos: sem permissão');
			await cargosDoAuth.acertarCargos(g, dupla.id);
			ok(dados.lerConfig(g.id).ultimoErro, 'e quem não precisava de nada não prova que os cargos voltaram');
			await dupla.roles.remove(cargos.verificado);
			await cargosDoAuth.acertarCargos(g, dupla.id);
			igual(dados.lerConfig(g.id).ultimoErro, null, 'um cargo dado, sim');

			// O mesmo problema com muita gente
			const tres = [cliente('Um'), cliente('Dois'), cliente('Três')];
			for (const p of tres) await verificar(p);
			const todasAsFalhas = () => tres.map((p) => quantos('cargo_falhou', p));
			mudar((c) => (c.dar = [cargos.acima.id]));
			contas.marcarTodas(g.id);
			const antes = quantos('cargo_falhou');
			await cargosDoAuth.acertarPendentes(() => g, { limite: 500 });
			igual(quantos('cargo_falhou') - antes, 1, 'o mesmo problema com todos de uma vez entra no histórico uma vez');
			mudar((c) => (c.dar = [cargos.deBot.id]));
			for (const p of tres) await cargosDoAuth.acertarCargos(g, p.id);
			const uma = todasAsFalhas();
			for (const p of tres) await cargosDoAuth.acertarCargos(g, p.id);
			ok(uma[1] >= 1 && uma[2] >= 1, 'uma pessoa de cada vez, cada uma tem o seu registro', uma);
			igual(todasAsFalhas(), uma, 'e tentar de novo com o mesmo resultado não repete');
			mudar((c) => Object.assign(c, { dar: [cargos.verificado.id], ultimoErro: null }));
			await cargosDoAuth.acertarPendentes(() => g, { limite: 500 });
			igual(contas.quantasPendentes(g.id), 0, 'com o cargo certo, ninguém fica pendente');
		}

		// ---------- As contas e os números (num servidor só para isto) ----------
		{
			const so = '900000000000000060';
			const p = (k: number) => ({ id: `6200000000000${String(k).padStart(5, '0')}`, nome: `gente${k}`, apelido: `Gente ${k}` });
			contas.registrarConta(so, p(1), 30);
			contas.marcarPendente(so, p(1).id, null);
			contas.registrarConta(so, p(1), 30);
			ok(contas.contaDe(so, p(1).id).pendente, 'quem se verifica de novo tem os cargos conferidos de novo');
			contas.desvincularConta(so, p(1).id, p(1).id);
			igual(contas.contaDe(so, p(1).id).vale_ate, null, 'quem se desvincula não tem mais validade');
			contas.aplicarValidade(so, 90);
			igual(contas.contaDe(so, p(1).id).vale_ate, null, 'nem quando a validade do servidor muda');
			igual([contas.servidoresDaConta(p(1).id), contas.contaDe(so, p(1).id)?.situacao], [[], 'desvinculada'], 'e não conta como verificado em lugar nenhum');

			for (let k = 2; k <= 40; k++) {
				contas.registrarConta(so, p(k), null);
				if (k > 5) contas.marcarPendente(so, p(k).id, 'já tentei e não deu');
			}
			const doServidor = (l: any[]) => l.filter((x) => x.guild === so).map((x) => x.pessoa);
			igual(doServidor(contas.contasPendentes(100, true)).sort(), [1, 2, 3, 4, 5].map((k) => p(k).id), 'as que ainda não tentei vêm separadas das que já falharam');
			const vistas = new Set<string>();
			for (let k = 0; k < 20; k++) for (const x of doServidor(contas.contasPendentes(8))) vistas.add(x);
			ok(vistas.size > 16, 'e as que falharam são sorteadas: nenhuma fica para trás', vistas.size);
			igual(contas.listarContas(so, { texto: '@gente7' }).contas.map((c: any) => c.nome), ['gente7'], 'a busca aceita o @ da pessoa');
			const fim = contas.listarContas(so, { pagina: 99, porPagina: 15 });
			igual([fim.pagina, fim.contas.length], [2, 10], 'uma página que não existe mais vira a última');

			b.rodar("INSERT INTO sessoes (id, guild, pessoa, situacao, criada, ate) VALUES ('a-apagar', ?, ?, 'concluida', 1, 2)", so, p(2).id);
			contas.apagarDadosDaPessoa(so, p(2).id);
			igual(b.um("SELECT COUNT(*) AS n FROM sessoes WHERE pessoa = ?", p(2).id).n, 0, 'apagar os dados de alguém apaga também os logins');

			// Os números das estatísticas
			const nota = (tipo: string, em: number, detalhe: string | null = null) => b.rodar('INSERT INTO eventos (guild, tipo, certo, pessoa, por, detalhe, em) VALUES (?, ?, ?, NULL, NULL, ?, ?)', so, tipo, tipo === 'falhou' ? 0 : 1, detalhe, em);
			const sessao = (id: string, situacao: string, criada: number, fim: number | null = null) => b.rodar('INSERT INTO sessoes (id, guild, pessoa, situacao, criada, ate, fim) VALUES (?, ?, ?, ?, ?, ?, ?)', id, so, id, situacao, criada, criada + 1, fim);
			const agora = Date.UTC(2031, 5, 10, 15);
			nota('concluida', Date.UTC(2031, 5, 10, 1));
			nota('concluida', Date.UTC(2031, 5, 10, 14));
			for (let k = 0; k < 3; k++) nota('falhou', agora - DIA, 'o mais comum');
			nota('falhou', agora - DIA, 'a mais rara');
			sessao('e1', 'concluida', agora - DIA, agora - DIA + 20_000);
			sessao('e2', 'falhou', agora - DIA);
			sessao('e3', 'cancelada', agora - DIA);
			sessao('e4', 'aberta', agora - 1000);
			sessao('e5', 'concluida', agora - 31 * DIA, agora - 31 * DIA + 1);
			const e = eventos.estatisticas(so, agora);
			igual([e.iniciadas, e.concluidas, e.tempoMedio], [2, 1, 20_000], 'só os logins que terminaram, dos últimos 30 dias');
			igual(e.porDia.slice(-2), [{ dia: '2031-06-09', n: 1 }, { dia: '2031-06-10', n: 1 }], 'o dia é o de Brasília: dez da noite do dia 9 é dia 9');
			igual(e.motivos, [{ motivo: 'o mais comum', n: 3 }, { motivo: 'a mais rara', n: 1 }], 'os motivos começam pelo que mais acontece');
			const pagina = eventos.listarEventos(so, { pagina: 99, porPagina: 4 });
			igual([pagina.pagina, pagina.eventos.length], [1, 2], 'no histórico, uma página que não existe mais vira a última');
			eventos.anotarEm({ id: so, nome: 'x' }, null, 'admin', { detalhe: 'd'.repeat(1000) });
			ok(eventos.listarEventos(so, { tipo: 'admin' }).eventos[0].detalhe.length <= 300, 'um detalhe comprido é cortado');
		}

		// ---------- O que o bot faz sozinho ----------
		{
			const { iniciarAuth, pararAuth } = mod('auth/iniciar');
			const marcar = globalThis.setInterval, desmarcar = globalThis.clearInterval;
			const paradas = new Set<unknown>();
			globalThis.clearInterval = ((t: any) => {
				paradas.add(t);
				desmarcar(t);
			}) as typeof clearInterval;
			/** Liga o Auth e devolve as tarefas dele, para rodar na hora certa. */
			const ligar = () => {
				const tarefas: { fazer: () => void; ms: number; t: unknown }[] = [];
				globalThis.setInterval = ((fazer: () => void, ms: number) => {
					const t = marcar(() => {}, 2 ** 30);
					tarefas.push({ fazer, ms, t });
					return t;
				}) as any;
				iniciarAuth(client);
				globalThis.setInterval = marcar;
				return tarefas;
			};
			const deCada = (t: ReturnType<typeof ligar>, ms: number) => t.filter((x) => x.ms === ms).forEach((x) => x.fazer());

			// Ninguém usa: nada de incomodar o site
			mudar((c) => (c.ativo = false));
			let n = w.chamadas.length;
			let tarefas = ligar();
			await esperar(10);
			igual([w.chamadas.length - n, tarefas.length > 8], [0, true], 'sem ninguém usando a verificação, o bot não pergunta nada ao site ao ligar');
			mudar((c) => (c.ativo = true));
			dados.mudarAplicativo((d: any) => (d.conferido = { em: Date.now(), problema: 'o Discord recusou o Client ID ou o Client Secret' }));
			n = w.chamadas.length;
			ligar();
			for (let k = 0; k < 50 && dados.lerAplicativo().conferido?.problema; k++) await esperar(5);
			igual([w.chamadas.length > n, dados.lerAplicativo().conferido?.problema], [true, null], 'com alguém usando, confere o site e o segredo que tinha sido recusado');
			igual(tarefas.every((x) => paradas.has(x.t)), true, 'ligar de novo para as tarefas de antes');

			// A cada minuto, só as contas novas; as que falharam esperam mais
			tarefas = ligar();
			const nova = cliente('Nova'), falhou = cliente('Falhou');
			for (const x of [nova, falhou]) contas.registrarConta(g.id, { id: x.id, nome: x.user.username, apelido: null }, null);
			contas.marcarPendente(g.id, falhou.id, 'já tentei e não deu');
			deCada(tarefas, MINUTO);
			for (let k = 0; k < 50 && !tem(nova, cargos.verificado); k++) await esperar(5);
			await esperar(20);
			igual([tem(nova, cargos.verificado), tem(falhou, cargos.verificado)], [true, false], 'a cada minuto, só as contas que ainda não tentei');
			deCada(tarefas, 10 * MINUTO);
			for (let k = 0; k < 50 && !tem(falhou, cargos.verificado); k++) await esperar(5);
			ok(tem(falhou, cargos.verificado), 'e a cada dez, todas');

			// Sem o banco, as tarefas esperam; a do banco tenta abrir de novo
			b.fecharBanco();
			const erros = errosNoConsole.length;
			for (const x of tarefas) if (x.ms < 60 * MINUTO) x.fazer();
			await esperar(20);
			igual([errosNoConsole.slice(erros), b.problemaDoBanco() !== null], [[], true], 'sem o banco, nenhuma tarefa dá erro');
			const comando = await clicar(g, 'comando', '', equipe.adm, { commandName: 'auth', opcoes: { pessoa: nova } });
			ok(!comando.erro && /banco/i.test(textos(comando.ultimo)), 'e o /auth de uma pessoa mostra o que falta', [comando.erro, textos(comando.ultimo)]);
			deCada(tarefas, 60 * MINUTO);
			igual(b.problemaDoBanco(), null, 'de hora em hora, o bot tenta abrir o banco de novo');
			pararAuth();
			igual(tarefas.every((x) => paradas.has(x.t)), true, 'desligar para todas as tarefas');
			globalThis.clearInterval = desmarcar;
			b.abrirBanco();
		}
	},
	{ errosEsperados: /erro ao terminar um login/ },
);
