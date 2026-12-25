/* Auth, do botão ao cargo: o login do Discord inteiro, com o Worker de verdade no meio, e tudo o que pode dar errado nele. */
import { ButtonStyle } from 'discord.js';
import { botoesDe, campos, clicar, client, comoJson, conferir, efemera, erroDoDiscord, errosNoConsole, foraDoAr, igual, membro, ok, textos } from './apoio/discord';
import { Navegador, RETORNO, WORKER, lerPagina, linhasDoAuth, oauth, pedirAoWorker, portal, w } from './apoio/auth';
import { DIA, MINUTO, acoes, andar, bancoDoAuth, canais, cargos, cargosDoAuth, cliente, contas, dados, equipe, eventos, g, linkDoLogin, mod, montar, noDisco, outro, registros, rodar, segredosDoLogin, sessoes, tiposDe, tocar, verificar } from './apoio/auth-mundo';

void campos;
const tem = (m: any, c: any) => m.roles.cache.has(c.id);
const situacao = (m: any, servidor = g.id) => contas.contaDe(servidor, m.id)?.situacao ?? null;
const chamadasA = (rota: string) => oauth.chamadas.filter((c) => c.rota === rota).length;

conferir(
	'o login do Auth',
	async () => {
		await montar();

		// ---------- O caminho certo ----------
		const ana = cliente('Ana', g, [cargos.naoVerificado, cargos.vip]);
		{
			const t = await tocar(ana);
			ok(efemera(t.r.respostas[0]) || t.r.adiado, 'o link só aparece para quem tocou');
			const q = new URL(t.link!).searchParams;
			igual([q.get('scope'), q.get('response_type'), q.get('client_id'), q.get('redirect_uri'), q.get('code_challenge_method')], ['identify', 'code', portal.clientId, RETORNO, 'S256'], 'o link pede só o nome e o ID, com PKCE e o endereço certo');
			ok(!t.link!.includes(portal.clientSecret) && !/secret|token/i.test(t.link!), 'o link não leva segredo');
			ok(botoesDe(t.r.ultimo).length === 1 && /só seu/.test(textos(t.r.ultimo)), 'a tela explica o que fazer');
			igual([situacao(ana), sessoes.sessoesAbertas(g.id)], [null, 1], 'tocar no botão ainda não verifica ninguém');

			const volta = ana.nav.autorizar(t.link!);
			const p1 = lerPagina((await ana.nav.abrir(volta)).html);
			igual(p1.tipo, 'esperando', 'a página espera o bot conferir');
			igual(situacao(ana), null, 'voltar do Discord também não: quem confere é o bot');
			await rodar();
			const fim = t.r.edicoes.at(-1);
			ok(/Conta verificada/.test(textos(fim)) && /Ana/.test(textos(fim)) && /Rei Dos Nitros/.test(textos(fim)), 'a mensagem no Discord muda sozinha', textos(fim));
			ok(!linkDoLogin(fim), 'o link sai da tela');
			const p2 = lerPagina((await ana.nav.abrir(volta)).html);
			igual([p2.tipo, p2.titulo], ['certo', 'Conta verificada'], 'a página conta que deu certo');
			ok(!/[*<`]/.test(p2.texto) && p2.texto.includes('Rei Dos Nitros'), 'a página recebe o texto sem a formatação do Discord', p2.texto);
			igual(p2.botao?.href, `https://discord.com/channels/${g.id}/${canais.verificar.id}`, 'e um botão de volta para o canal');
			igual([tem(ana, cargos.verificado), tem(ana, cargos.naoVerificado), tem(ana, cargos.vip)], [true, false, true], 'ganha o cargo, perde a restrição e os outros cargos ficam');
			const c = contas.contaDe(g.id, ana.id);
			igual([c.situacao, c.nome, c.apelido, c.vezes, c.vale_ate, c.pendente], ['ativa', 'ana', 'Ana', 1, null, null], 'a conta fica registrada');
			igual(tiposDe(ana.id), ['iniciada', 'concluida', 'vinculada', 'cargo'], 'o histórico conta cada passo');
			ok([...oauth.tokens.values()].every((x) => x.revogado) && oauth.tokens.size === 1, 'o token foi cancelado assim que serviu');
			igual(linhasDoAuth()[0].dados, null, 'o site também apaga o código');
			const logs = await registros();
			for (const titulo of ['Nova autenticação', 'Autenticação concluída', 'Conta vinculada', 'Cargo entregue']) ok(logs.some((l) => l.includes(titulo) && l.includes(ana.id) && l.includes('Rei Dos Nitros') && /<t:\d+/.test(l)), `registro "${titulo}": com a pessoa, o servidor e a hora`, logs);

			// O mesmo endereço de novo
			await ana.nav.abrir(volta);
			await new Navegador({ id: '1', username: 'x' }).abrir(volta);
			await rodar();
			igual([contas.contaDe(g.id, ana.id).vezes, chamadasA('/oauth2/token')], [1, 1], 'abrir o mesmo endereço de novo não refaz o login');
		}

		// ---------- Quem já está verificado ----------
		{
			const antes = chamadasA('/oauth2/token');
			const t = await tocar(ana);
			ok(!t.link && /Você já está verificado/.test(textos(t.r.ultimo)), 'quem já está verificado não faz o login de novo', textos(t.r.ultimo));
			igual([sessoes.sessoesAbertas(g.id), chamadasA('/oauth2/token')], [0, antes], 'e nenhuma sessão é aberta');
			await ana.roles.remove(cargos.verificado);
			const t2 = await tocar(ana);
			ok(tem(ana, cargos.verificado) && /liberado/.test(textos(t2.r.ultimo)), 'se o cargo tinha sumido, volta', textos(t2.r.ultimo));
		}

		// ---------- Não autorizou ----------
		{
			const bia = cliente('Bia');
			const v = await verificar(bia, { cancelar: true });
			igual([v.primeira!.tipo, v.primeira!.titulo], ['aviso', 'Você não autorizou'], 'a página já sabe, sem esperar o bot');
			ok(/não autorizou/.test(v.tela) && botoesDe(v.final).some((b) => b.custom_id === 'verif:renovar'), 'no Discord também, com o botão de tentar de novo', v.tela);
			igual([situacao(bia), tiposDe(bia.id)], [null, ['iniciada', 'falhou']], 'nada fica registrado além da tentativa');
			const t = await tocar(bia, 'verif:renovar', { efemera: true });
			ok(t.r.atualizacoes.length === 1 && t.link, 'tentar de novo troca a mesma mensagem por outro link');
			await bia.nav.entrar(t.link!);
			await rodar();
			igual(situacao(bia), 'ativa', 'e desta vez dá certo');
		}

		// ---------- Outra conta ----------
		{
			const caio = cliente('Caio'), golpista = cliente('Golpista');
			const v = await verificar(caio, { nav: golpista.nav });
			igual([situacao(caio), situacao(golpista), tem(caio, cargos.verificado), tem(golpista, cargos.verificado)], [null, null, false, false], 'o link de um não serve para a conta de outro: ninguém é verificado');
			igual(v.pagina.titulo, 'Essa conta não é a mesma', 'a página diz por quê');
			ok(![caio.id, golpista.id, 'Caio', 'Golpista', 'golpista'].some((x) => (v.pagina.texto + v.tela).includes(x)), 'sem dizer a um quem é o outro', v.pagina.texto + v.tela);
			igual(tiposDe(golpista.id), [], 'e o histórico de quem tentou não ganha nada');
		}

		// ---------- Links velhos, repetidos e vencidos ----------
		{
			const davi = cliente('Davi');
			const t1 = await tocar(davi), t2 = await tocar(davi);
			ok(t1.link !== t2.link && sessoes.sessoesAbertas(g.id) === 1, 'pedir outro link cancela o anterior');
			const volta = davi.nav.autorizar(t1.link!);
			await davi.nav.abrir(volta);
			await rodar();
			igual([situacao(davi), lerPagina((await davi.nav.abrir(volta)).html).titulo], [null, 'Esse link não vale mais'], 'o link cancelado não serve');
			await tocar(davi), await tocar(davi), await tocar(davi);
			const t6 = await tocar(davi);
			ok(!t6.link && /muitos links seguidos/.test(textos(t6.r.ultimo)), 'cinco links em dez minutos é o limite', textos(t6.r.ultimo));

			andar(12 * MINUTO);
			const t = await tocar(davi);
			ok(!!t.link, 'passados os dez minutos, pode de novo');
			const tarde = davi.nav.autorizar(t.link!);
			andar(12 * MINUTO);
			sessoes.expirarSessoes(client);
			ok(/O tempo acabou/.test(textos(t.r.edicoes.at(-1))) && tiposDe(davi.id).at(-1) === 'expirada', 'o link que venceu avisa na mesma mensagem', textos(t.r.edicoes.at(-1)));
			igual([(await davi.nav.abrir(tarde)).status, situacao(davi)], [410, null], 'quem volta depois disso não entra');
			await registros().then((l) => ok(l.some((x) => x.includes('Sessão expirada') && x.includes(davi.id)), 'a sessão expirada vai para os registros'));

			// Autorizou no último segundo: o site ainda recebeu, e o bot tem uma folga para terminar
			const eva = cliente('Eva');
			const te = await tocar(eva);
			await eva.nav.abrir(eva.nav.autorizar(te.link!));
			andar(10 * MINUTO + 20_000);
			await rodar();
			igual(situacao(eva), 'ativa', 'quem autorizou no fim do prazo ainda termina');
			// E sem folga nenhuma, não
			const ivo = cliente('Ivo');
			const ti = await tocar(ivo);
			await ivo.nav.abrir(ivo.nav.autorizar(ti.link!));
			andar(12 * MINUTO);
			await rodar();
			igual([situacao(ivo), tiposDe(ivo.id).at(-1)], [null, 'expirada'], 'tarde demais: a sessão venceu');
		}

		// ---------- O Discord falhando ----------
		{
			const fabi = cliente('Fabi');
			oauth.falhas = 2;
			const v = await verificar(fabi);
			ok(situacao(fabi) === 'ativa' && /Conta verificada/.test(v.tela), 'duas falhas de rede seguidas: tenta de novo e termina');

			const gil = cliente('Gil');
			oauth.fora = true;
			const v2 = await verificar(gil);
			oauth.fora = false;
			ok(situacao(gil) === null && /O Discord não respondeu agora/i.test(v2.tela) && v2.pagina.tipo === 'erro', 'fora do ar de vez: explica e deixa tentar de novo', v2.tela);
			igual(tiposDe(gil.id), ['iniciada', 'falhou'], 'a falha fica no histórico da pessoa');
			ok(tiposDe(null).includes('api') && /Login do Discord/.test(dados.lerConfig(g.id).ultimoErro.motivo), 'e a equipe vê o erro da API');
			for (const [status, nome] of [[500, 'erro 500'], [429, 'pediu para esperar']] as const) {
				oauth.status = status;
				const x = cliente(`Hugo${status}`);
				await verificar(x);
				oauth.status = 0;
				ok(situacao(x) === null && new RegExp(nome).test(eventos.listarEventos(g.id, { tipo: 'falhou', porPagina: 1 }).eventos[0].detalhe), `resposta ${status}: "${nome}"`, eventos.listarEventos(g.id, { tipo: 'falhou', porPagina: 1 }).eventos[0].detalhe);
			}
			await verificar(cliente('Iris'));
			igual(dados.lerConfig(g.id).ultimoErro, null, 'o próximo login certo apaga o aviso');
		}

		// ---------- O Discord respondendo o que não devia ----------
		{
			const joca = cliente('Joca');
			oauth.aplicativo = '111111111111111111';
			await verificar(joca);
			oauth.aplicativo = null;
			igual(situacao(joca), null, 'um token de outro aplicativo não vale');
			await verificar(joca, { escopo: 'email' });
			igual(situacao(joca), null, 'sem a permissão de ver quem é, não vale');
			oauth.quem = { id: 'não é um id', username: 'x' };
			await verificar(joca);
			oauth.quem = null;
			igual(situacao(joca), null, 'uma identidade sem ID não vale');
			ok([...oauth.tokens.values()].every((x) => x.revogado), 'e nos três casos o token foi cancelado do mesmo jeito');
		}

		// ---------- Client Secret recusado ----------
		{
			const certo = portal.clientSecret;
			portal.clientSecret = 'trocaram-no-portal-0123456789';
			const kaua = cliente('Kauã');
			const v = await verificar(kaua);
			ok(/fora do ar/.test(v.tela) && !/Client|Secret/i.test(v.tela + v.pagina.texto), 'para a pessoa, só "fora do ar"', v.tela);
			ok(!botoesDe(v.final).some((b) => b.custom_id === 'verif:renovar'), 'e sem o botão de tentar de novo: não adiantaria');
			const t = await tocar(cliente('Lia'));
			ok(!t.link && /fora do ar/.test(textos(t.r.ultimo)) && !/Client Secret/.test(textos(t.r.ultimo)), 'os próximos nem começam');
			const ta = await tocar(equipe.adm);
			ok(/Client Secret/.test(textos(ta.r.ultimo)), 'e a equipe vê o que falta', textos(ta.r.ultimo));
			ok(mod('registro/registro').moduloDeclarado('auth').problemas(g).some((p: string) => /Client Secret/.test(p)), 'o Diagnóstico também');
			portal.clientSecret = certo;
			igual(await acoes.conferirSegredo(client.user.id), null, 'com o segredo certo de volta, a conferência passa');
			igual((await verificar(kaua)).pagina.tipo, 'certo', 'e a verificação volta sozinha');
		}

		// ---------- Muita gente ao mesmo tempo ----------
		{
			const muitos = Array.from({ length: 20 }, (_, k) => cliente(`Pessoa ${k}`, g, [cargos.naoVerificado]));
			let agora = 0, maximo = 0;
			oauth.antes = async (rota) => {
				if (rota !== '/oauth2/token') return;
				maximo = Math.max(maximo, ++agora);
				await new Promise((r) => setTimeout(r, 4));
				agora--;
			};
			const telas = await Promise.all(muitos.map((m) => tocar(m)));
			igual(new Set(telas.map((t) => t.link)).size, 20, 'cada um recebe o seu link');
			await Promise.all(muitos.map((m, k) => m.nav.entrar(telas[k].link!)));
			for (let k = 0; k < 40 && muitos.some((m) => situacao(m) !== 'ativa'); k++) await rodar();
			oauth.antes = null;
			ok(muitos.every((m) => situacao(m) === 'ativa' && tem(m, cargos.verificado) && !tem(m, cargos.naoVerificado)), 'vinte ao mesmo tempo: todos verificados, cada um com o seu cargo');
			ok(maximo <= 3 && maximo > 1, 'no máximo três logins por vez no Discord', maximo);
			ok(telas.every((t, k) => textos(t.r.edicoes.at(-1)).includes(`Pessoa ${k}`)), 'e cada um vê a própria resposta');
			igual(contas.contagem(g.id).ativa, new Set(contas.listarContas(g.id, { filtro: 'ativa', porPagina: 500 }).contas.map((c: any) => c.pessoa)).size, 'nenhuma conta repetida');

			// A mesma pessoa tocando várias vezes de uma vez
			const nina = cliente('Nina');
			const cliques = await Promise.all([tocar(nina), tocar(nina), tocar(nina)]);
			igual([cliques.filter((c) => c.link).length, sessoes.sessoesAbertas(g.id)], [3, 1], 'três toques seguidos: só o último link vale');
			const voltas = cliques.map((c) => nina.nav.autorizar(c.link!));
			await Promise.all(voltas.map((x) => nina.nav.abrir(x)));
			for (let k = 0; k < 5; k++) await rodar();
			igual([situacao(nina), contas.contaDe(g.id, nina.id).vezes, tiposDe(nina.id).filter((x) => x === 'concluida').length], ['ativa', 1, 1], 'e a verificação acontece uma vez');

			// Tocar de novo enquanto o bot confere
			const otto = cliente('Otto');
			const t = await tocar(otto);
			await otto.nav.entrar(t.link!);
			let soltar!: () => void;
			oauth.antes = () => new Promise((r) => (soltar = r));
			const rodada = sessoes.rodadaDosRetornos(client);
			await new Promise((r) => setTimeout(r, 15));
			await rodada;
			const t2 = await tocar(otto);
			ok(!t2.link && /Já estou conferindo/.test(textos(t2.r.ultimo)), 'enquanto o bot confere, não abre outro login', textos(t2.r.ultimo));
			oauth.antes = null;
			soltar();
			await sessoes._loginsEmAndamento();
			igual(situacao(otto), 'ativa', 'e o que estava andando termina');
		}

		// ---------- O bot reiniciando no meio ----------
		{
			const paula = cliente('Paula'), rui = cliente('Rui');
			const tp = await tocar(paula), tr = await tocar(rui);
			await rui.nav.entrar(tr.link!);
			mod('auth/iniciar').pararAuth();
			ok(bancoDoAuth.problemaDoBanco() !== null, 'o bot desligou');
			ok(bancoDoAuth.abrirBanco(), 'e ligou de novo');
			await rodar();
			igual([situacao(rui), tem(rui, cargos.verificado)], ['ativa', true], 'quem já tinha voltado do Discord termina depois de reiniciar');
			const volta = await paula.nav.entrar(tp.link!);
			await rodar();
			igual([situacao(paula), lerPagina(volta.html).tipo, lerPagina((await paula.nav.abrir(volta.url)).html).tipo], ['ativa', 'esperando', 'certo'], 'e quem só tinha o link também, com a página contando o resultado');
			igual(situacao(ana), 'ativa', 'quem já estava verificado continua');
			ok(dados.lerConfig(g.id).ativo && dados.credenciais(client.user.id), 'as configurações também');
		}

		// ---------- O site falhando ----------
		{
			const saulo = cliente('Saulo');
			const t = await tocar(saulo);
			await saulo.nav.entrar(t.link!);
			const errosAntes = tiposDe(null).filter((x) => x === 'api').length;
			w.fora = true;
			for (let k = 0; k < 5; k++) await rodar();
			ok(sessoes.falhaDoSite() && /Worker/.test(sessoes.falhaDoSite()), 'o site fora do ar aparece', sessoes.falhaDoSite());
			igual(tiposDe(null).filter((x) => x === 'api').length, errosAntes + 1, 'com um aviso só, e não um por tentativa');
			w.fora = false;
			await rodar();
			igual([situacao(saulo), sessoes.falhaDoSite()], ['ativa', null], 'quando volta, o login termina sozinho');

			// A resposta se perde: o bot confere uma vez e entrega depois
			const tina = cliente('Tina');
			const tt = await tocar(tina);
			const volta = await tina.nav.entrar(tt.link!);
			const antes = chamadasA('/oauth2/token');
			const deVerdade = globalThis.fetch;
			let perdidas = 0;
			globalThis.fetch = (async (u: any, i: any) => {
				if (String(u).endsWith('/v1/bot/auth/resultado') && perdidas++ < 2) throw new TypeError('fetch failed');
				return deVerdade(u, i);
			}) as typeof fetch;
			const avisos = console.warn;
			console.warn = () => {};
			await rodar(), await rodar(), await rodar();
			console.warn = avisos;
			globalThis.fetch = deVerdade;
			igual([situacao(tina), chamadasA('/oauth2/token') - antes, contas.contaDe(g.id, tina.id).vezes, lerPagina((await tina.nav.abrir(volta.url)).html).tipo], ['ativa', 1, 1, 'certo'], 'a resposta perdida é mandada de novo, sem refazer o login');

			// O bot reinicia antes de a página receber a resposta: ele confere uma vez ao ligar
			const uma = cliente('Uma');
			const tu = await tocar(uma);
			const voltaDela = await uma.nav.entrar(tu.link!);
			globalThis.fetch = (async (u: any, i: any) => {
				if (String(u).endsWith('/v1/bot/auth/resultado')) throw new TypeError('fetch failed');
				return deVerdade(u, i);
			}) as typeof fetch;
			console.warn = () => {};
			await rodar();
			mod('auth/iniciar').pararAuth();
			console.warn = avisos;
			globalThis.fetch = deVerdade;
			bancoDoAuth.abrirBanco();
			igual([situacao(uma), lerPagina((await uma.nav.abrir(voltaDela.url)).html).tipo], ['ativa', 'esperando'], 'o bot desligou antes de contar à página');
			await rodar();
			igual([contas.contaDe(g.id, uma.id).vezes, lerPagina((await uma.nav.abrir(voltaDela.url)).html).tipo], [1, 'certo'], 'ao ligar, ele conta, sem refazer o login');

			// Ninguém no meio de um login: o bot não fica perguntando
			const pedidos = w.chamadas.length;
			for (let k = 0; k < 5; k++) await rodar();
			igual(w.chamadas.length, pedidos, 'sem ninguém verificando, nenhum pedido ao site');
		}

		// ---------- Fora do servidor e regras ----------
		{
			const ugo = cliente('Ugo');
			const t = await tocar(ugo);
			g.members.cache.delete(ugo.id);
			await ugo.nav.entrar(t.link!);
			await rodar();
			ok(situacao(ugo) === 'ativa' && /Falta uma coisa/.test(textos(t.r.edicoes.at(-1))), 'quem saiu no meio fica verificado e sabe o que falta', textos(t.r.edicoes.at(-1)));
			const deVolta = membro(g, ugo.id, []);
			await mod('membros/eventos').aoEntrar(deVolta);
			ok(tem(deVolta, cargos.verificado), 'ao voltar, ganha o cargo sem verificar de novo');

			const vera = cliente('Vera');
			(vera as any).pending = true;
			const v = await verificar(vera);
			ok(/aceite as regras/.test(v.tela) && !tem(vera, cargos.verificado), 'quem não aceitou as regras espera', v.tela);
			(vera as any).pending = false;
			await mod('membros/eventos').aoAtualizar({ pending: true }, vera);
			ok(tem(vera, cargos.verificado), 'e ganha o cargo quando aceita');
		}

		// ---------- Cargos que não dão certo ----------
		{
			const xande = cliente('Xande', g, [cargos.naoVerificado]);
			xande.roles.add = async () => {
				throw erroDoDiscord(50013, 403);
			};
			const v = await verificar(xande);
			ok(situacao(xande) === 'ativa' && /não consegui liberar o seu acesso/.test(v.tela), 'a verificação vale, e a pessoa sabe que o acesso falta', v.tela);
			const c = contas.contaDe(g.id, xande.id);
			ok(/não consegui dar o cargo @Verificado/.test(c.pendente) && /cargos/.test(dados.lerConfig(g.id).ultimoErro.motivo), 'a conta fica marcada, e a equipe vê por quê', c.pendente);
			const falhasDele = () => tiposDe(xande.id).filter((x) => x === 'cargo_falhou').length;
			igual([falhasDele(), (await registros()).filter((l) => l.includes('Falha ao entregar cargo')).length], [1, 1], 'a falha vai para o histórico e para os registros');
			await cargosDoAuth.acertarPendentes(() => g);
			await cargosDoAuth.acertarPendentes(() => g);
			igual(falhasDele(), 1, 'tentar de novo não repete o mesmo aviso');
			delete xande.roles.add;
			xande.roles.add = async (r: any) => void xande.roles.cache.set(r.id, r);
			igual(await cargosDoAuth.acertarPendentes(() => g), 1, 'quando dá, a conta se acerta sozinha');
			igual([tem(xande, cargos.verificado), contas.contaDe(g.id, xande.id).pendente, dados.lerConfig(g.id).ultimoErro], [true, null, null], 'e o aviso some');

			for (const [nome, id, esperado] of [['acima do meu', cargos.acima.id, /abaixo|acima|arraste/i], ['apagado', '899999999999999999', /apagado/i], ['com poderes demais', cargos.perigoso.id, /permiss/i]] as const) {
				dados.mudarConfig(g.id, (x: any) => (x.dar = [id, cargos.verificado.id]));
				const y = cliente(`Yuri ${nome}`);
				await verificar(y);
				ok(esperado.test(contas.contaDe(g.id, y.id).pendente ?? '') && !y.roles.cache.has(id) && tem(y, cargos.verificado), `cargo ${nome}: não dou esse, explico, e os outros saem`, contas.contaDe(g.id, y.id).pendente);
			}
			dados.mudarConfig(g.id, (x: any) => (x.dar = [cargos.verificado.id]));
			await cargosDoAuth.acertarPendentes(() => g);
			igual(contas.quantasPendentes(g.id), 0, 'com a configuração corrigida, ninguém fica pendente');
		}

		// ---------- Quem entra sem se verificar ----------
		{
			dados.mudarConfig(g.id, (x: any) => (x.naEntrada = true));
			const zeca = cliente('Zeca');
			await mod('membros/eventos').aoEntrar(zeca);
			ok(tem(zeca, cargos.naoVerificado) && !tem(zeca, cargos.verificado), 'quem entra recebe o cargo de não verificado');
			await verificar(zeca);
			ok(!tem(zeca, cargos.naoVerificado) && tem(zeca, cargos.verificado), 'que sai na verificação');
			const bot = cliente('Robô');
			bot.user.bot = true;
			await mod('membros/eventos').aoEntrar(bot);
			ok(!tem(bot, cargos.naoVerificado), 'um bot não recebe nada');
		}

		// ---------- A própria conta ----------
		{
			const alma = cliente('Alma');
			const nada = await clicar(g, 'comando', '', alma, { commandName: 'verificar' });
			ok(/ainda não verificada/.test(textos(nada.ultimo)) && nada.adiado?.flags, '/verificar mostra que ainda falta, só para ela');
			await verificar(alma);
			const conta = await clicar(g, 'comando', '', alma, { commandName: 'verificar' });
			ok(/\*\*Situação\*\* · verificada/.test(textos(conta.ultimo)) && textos(conta.ultimo).includes(cargos.verificado.id), 'depois, mostra a situação e os cargos');
			igual(botoesDe(conta.ultimo).map((b) => b.label), ['Desvincular'], 'com o botão de desvincular');
			const pergunta = await tocar(alma, 'verif:sair', { efemera: true });
			ok(/perde os cargos/.test(textos(pergunta.r.ultimo)) && situacao(alma) === 'ativa', 'desvincular pergunta antes');
			const saiu = await tocar(alma, 'verif:sairsim', { efemera: true });
			ok(/Conta desvinculada/.test(textos(saiu.r.ultimo)), 'e confirma', textos(saiu.r.ultimo));
			igual([situacao(alma), tem(alma, cargos.verificado), tem(alma, cargos.naoVerificado)], ['desvinculada', false, true], 'perde o cargo e volta para a restrição');
			igual([contas.contaDe(g.id, alma.id).saiu_por, contas.contaDe(g.id, alma.id).saiu_em > 0], [alma.id, true], 'fica guardado quando saiu, e por quem');
			ok(tiposDe(alma.id).includes('desvinculada') && (await registros()).some((l) => l.includes('Conta desvinculada') && l.includes(alma.id)), 'tudo registrado');
			const de_novo = await tocar(alma, 'verif:sairsim', { efemera: true });
			ok(/não estava vinculada/.test(textos(de_novo.r.ultimo)), 'desvincular de novo não faz nada');
			await verificar(alma);
			igual([situacao(alma), contas.contaDe(g.id, alma.id).vezes], ['ativa', 2], 'e ela pode voltar quando quiser');
			igual([contas.contaDe(g.id, alma.id).saiu_por, contas.contaDe(g.id, alma.id).saiu_em], [null, null], 'sem ficar com a saída antiga anotada');
			// A conta de quem saiu fica 90 dias, para a equipe poder consultar
			const breve = cliente('Breve');
			await verificar(breve), await acoes.desvincular(g, breve.id, breve.id);
			const { saiu_em } = contas.contaDe(g.id, breve.id);
			igual([contas.limparDesvinculadas(saiu_em + 90 * DIA), situacao(breve)], [0, 'desvinculada'], 'com 90 dias, ainda está lá');
			igual([contas.limparDesvinculadas(saiu_em + 90 * DIA + 1), contas.contaDe(g.id, breve.id), situacao(alma)], [1, null, 'ativa'], 'depois disso, some sozinha, sem mexer em quem está verificado');
			const porque = await tocar(alma, 'verif:porque');
			ok(/login oficial do Discord/.test(textos(porque.r.ultimo)), '"Por que verificar?" explica');
			dados.mudarConfig(g.id, (x: any) => (x.naEntrada = false));
		}

		// ---------- Validade ----------
		{
			dados.mudarConfig(g.id, (x: any) => (x.validade = 30));
			const beto = cliente('Beto', g, [cargos.naoVerificado]), cida = cliente('Cida');
			await verificar(beto), await verificar(cida);
			ok(contas.contaDe(g.id, beto.id).vale_ate - Date.now() > 29.9 * DIA, 'com validade, a conta ganha um prazo');
			const cedo = await clicar(g, 'comando', '', beto, { commandName: 'verificar' });
			ok(/Vale até/.test(textos(cedo.ultimo)) && !botoesDe(cedo.ultimo).some((b) => b.custom_id === 'verif:renovar'), 'a tela mostra até quando, sem oferecer renovar cedo demais');
			andar(25 * DIA);
			const perto = await clicar(g, 'comando', '', beto, { commandName: 'verificar' });
			ok(botoesDe(perto.ultimo).some((b) => b.custom_id === 'verif:renovar'), 'perto de vencer, oferece');
			await verificar(beto, { id: 'verif:renovar' });
			igual([contas.contaDe(g.id, beto.id).vezes, Math.round((contas.contaDe(g.id, beto.id).vale_ate - Date.now()) / DIA)], [2, 30], 'renovar conta mais 30 dias');
			igual(tiposDe(beto.id).filter((x) => x === 'vinculada').length, 1, 'e não é uma conta nova');
			andar(6 * DIA);
			igual(await acoes.vencer(client), 1, 'só vence quem passou do prazo');
			igual([situacao(cida), tem(cida, cargos.verificado), situacao(beto)], ['expirada', false, 'ativa'], 'quem venceu perde o cargo');
			ok(tiposDe(cida.id).includes('venceu') && (await registros()).some((l) => l.includes('Verificação vencida') && l.includes(cida.id)), 'com registro');
			const t = await clicar(g, 'comando', '', cida, { commandName: 'verificar' });
			ok(/venceu/.test(textos(t.ultimo)) && botoesDe(t.ultimo)[0].label === 'Verificar de novo', 'e vê como voltar');
			await verificar(cida);
			ok(situacao(cida) === 'ativa' && tem(cida, cargos.verificado), 'verificando de novo, volta');
			dados.mudarConfig(g.id, (x: any) => (x.tirarAoVencer = false));
			andar(31 * DIA);
			igual(await acoes.vencer(client), 2, 'os dois vencem');
			ok(tem(cida, cargos.verificado) && situacao(cida) === 'expirada', 'se o servidor preferir, o cargo fica');
			dados.mudarConfig(g.id, (x: any) => Object.assign(x, { validade: null, tirarAoVencer: true }));

			// A validade mudou depois: conta da última verificação de cada um, e vence no instante marcado (num servidor só para isto)
			const so = '900000000000000050', dito = { id: '610000000000000900', nome: 'dito', apelido: null };
			contas.registrarConta(so, dito, null);
			andar(20 * DIA);
			contas.registrarConta(so, dito, null);
			igual(contas.aplicarValidade(so, 30), 1, 'a validade nova vale para quem já se verificou');
			const { ultima, primeira, vale_ate } = contas.contaDe(so, dito.id);
			igual([ultima - primeira >= 20 * DIA, vale_ate - ultima], [true, 30 * DIA], 'contando da última verificação, e não da primeira');
			igual([contas.vencerContas(vale_ate - 1), contas.vencerContas(vale_ate).map((c: any) => c.pessoa)], [[], [dito.id]], 'vence na hora marcada, nem antes nem depois');
			contas.registrarConta(so, dito, 30);
			contas.aplicarValidade(so, null);
			igual([contas.contaDe(so, dito.id).situacao, contas.contaDe(so, dito.id).vale_ate], ['ativa', null], 'e tirar a validade tira o prazo');
			contas.apagarDadosDaPessoa(so, dito.id);
		}

		// ---------- Dois servidores ----------
		{
			ana.nav.pessoa = { ...ana.nav.pessoa };
			const anaLa = Object.assign(membro(outro, ana.id, []), { nav: ana.nav });
			const desligada = await tocar(anaLa);
			ok(/desligada/.test(textos(desligada.r.ultimo)), 'cada servidor tem o seu: no outro, está desligada');
			dados.mudarConfig(outro.id, (x: any) => Object.assign(x, { ativo: true }));
			await verificar(anaLa);
			igual([situacao(ana), situacao(ana, outro.id), contas.servidoresDaConta(ana.id).sort()], ['ativa', 'ativa', [g.id, outro.id]], 'a mesma pessoa, uma conta em cada servidor');
			await acoes.desvincular(outro, ana.id, ana.id);
			igual([situacao(ana), situacao(ana, outro.id)], ['ativa', 'desvinculada'], 'sair de um não mexe no outro');
			// O servidor some enquanto a pessoa está no Discord
			const t = await tocar(anaLa);
			client.guilds.cache.delete(outro.id);
			const volta = await ana.nav.entrar(t.link!);
			await rodar();
			client.guilds.cache.set(outro.id, outro);
			igual([lerPagina((await ana.nav.abrir(volta.url)).html).tipo, situacao(ana, outro.id)], ['erro', 'desvinculada'], 'sem o servidor, a página avisa e nada é registrado');
		}

		// ---------- Desligado, sem site, sem banco ----------
		{
			const duda = cliente('Duda');
			dados.mudarConfig(g.id, (x: any) => (x.ativo = false));
			ok(/desligada/.test(textos((await tocar(duda)).r.ultimo)), 'desligada: o botão avisa');
			igual(/não usa a verificação/.test(textos((await clicar(g, 'comando', '', duda, { commandName: 'verificar' })).ultimo)), true, 'e o /verificar também');
			dados.mudarConfig(g.id, (x: any) => (x.ativo = true));
			const { salvarConexaoDoSite } = mod('site/fila');
			salvarConexaoDoSite(null, g.id);
			ok(/fora do ar/.test(textos((await tocar(duda)).r.ultimo)), 'sem o site conectado: fora do ar');
			salvarConexaoDoSite({ url: WORKER, segredo: 'segredo-do-bot-com-mais-de-32-caracteres' }, g.id);
			// O Worker publicado ainda é o antigo
			const deVerdade = globalThis.fetch;
			globalThis.fetch = (async (u: any, i: any) => (String(u).endsWith('/v1/saude') ? new Response(JSON.stringify({ ok: true, servico: 'pedidos', versao: 3, pronto: true })) : deVerdade(u, i))) as typeof fetch;
			const { problemaDoWorker, problemaFixoDoWorker } = mod('auth/site');
			ok(/antigo/.test(await problemaDoWorker()) && problemaFixoDoWorker(), 'com o Worker antigo, sei o que falta');
			ok(!(await tocar(duda)).link, 'e ninguém é mandado para uma página que não existe');
			globalThis.fetch = deVerdade;
			igual([await problemaDoWorker(), problemaFixoDoWorker()], [null, null], 'publicado o novo, volta');
			bancoDoAuth.fecharBanco();
			ok(/fora do ar/.test(textos((await tocar(duda)).r.ultimo)), 'sem o banco: fora do ar, e o bot continua');
			await mod('membros/eventos').aoEntrar(duda);
			ok(bancoDoAuth.abrirBanco(), 'o banco abre de novo');
			igual((await verificar(duda)).pagina.tipo, 'certo', 'e tudo volta');
		}

		// ---------- Nada de segredo em lugar nenhum ----------
		{
			const disco = noDisco();
			const logs = (await registros()).join('\n') + canais.logs.mensagens.map((m: any) => comoJson(m.p)).join('\n');
			const segredos = segredosDoLogin();
			ok(segredos.length > 60, 'há segredos de sobra para procurar', segredos.length);
			igual(segredos.filter((s) => disco.includes(s)).length, 0, 'no disco do bot: nenhum token, código ou segredo aberto');
			igual(segredos.filter((s) => logs.includes(s)).length, 0, 'nos registros também não');
			igual(segredos.filter((s) => errosNoConsole.join('\n').includes(s)).length, 0, 'nem no console');
			ok(![...oauth.codigos.keys()].some((c) => JSON.stringify(linhasDoAuth()).includes(c)), 'e o site não guarda os códigos já usados');
			ok(!/refresh_token|renovar-/.test(disco + logs), 'o token de renovação nunca é guardado');
			igual((await pedirAoWorker(`${WORKER}/v1/bot/auth`)).status, 401, 'e quem não é o bot não lê os logins');
		}
		void ButtonStyle, void foraDoAr;
	},
	{ errosEsperados: /Client Secret|recusou/ },
);
