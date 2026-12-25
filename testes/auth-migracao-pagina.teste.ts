/* A página de contingência, do começo ao fim: o Worker de verdade, o login do Discord e o convite, para quem perdeu a DM e o servidor. */
import { client, conferir, erroDoDiscord, igual, ok, textos } from './apoio/discord';
import { Navegador, WORKER, lerPagina, linhasDoAuth, oauth, portal, w } from './apoio/auth';
import { HORA, MINUTO, andar, bancoDoAuth, cliente, contas, dados, equipe, eventos, g, mod, noDisco, outro, registros, rodar, segredosDoLogin, sessoes } from './apoio/auth-mundo';
import { ID_MIG, autorizada, banir, caixa, clique, cliqueNaDm, conviteDe, convites, derrubar, discord, entrarEm, levantar, m, montarMigracao, passar, r, responder, situacaoDe, usarConvite, verificada } from './apoio/auth-migracao';

const { dona } = equipe;
const FECHADA = 'Nenhuma mudança de servidor agora';
const auto = (p: any, servidor = g) => m.dados.autorizacaoDe(servidor.id, p.id);
const comecar = (servidor = g) => {
	const x = m.motor.comecar(client, servidor.id, { motivo: 'o servidor foi apagado', por: dona.id });
	ok(!x.erro, 'a migração começa', x.erro);
	return x;
};
const parar = (servidor = g) => {
	const x = m.dados.migracaoAberta(servidor.id);
	if (x) m.motor.cancelar(client, x.id, dona.id);
};
const sincronizar = () => m.pagina.sincronizarPagina(client);
let visitas = 0;
/** Alguém abre a página pela primeira vez. */
const abrirPagina = async () => lerPagina((await new Navegador({ id: String(++visitas), username: 'visita' }).abrir(`${WORKER}/auth/contingencia`)).html);
const avisosAoSite = () => w.chamadas.filter((c) => c.rota === '/v1/bot/auth/pagina').length;

/** O caminho inteiro: o botão da página, a autorização no Discord, o bot conferindo e o resultado. `antes`: depois do Discord e antes do bot. */
async function entrarPela(p: any, op: { cancelar?: boolean; antes?: () => unknown } = {}) {
	const nav: Navegador = p.nav;
	const ida = (await nav.abrir(`${WORKER}/auth/entrar`)).headers.get('Location');
	if (!ida) return { fechada: true } as any;
	const volta = nav.autorizar(ida, op);
	const primeira = lerPagina((await nav.abrir(volta)).html);
	await op.antes?.();
	await rodar();
	const { html } = await nav.abrir(volta);
	const codigo = new URL(volta).searchParams.get('code');
	if (codigo) ok(!html.includes(codigo), 'o código do login não aparece na página');
	return { primeira, volta, ...lerPagina(html) };
}
const codigoDa = (x: any): string | undefined => /^https:\/\/discord\.gg\/(\w+)$/.exec(x.botao?.href ?? '')?.[1];

conferir('a página de contingência', async () => {
	await montarMigracao();
	// Liga a página ao login, como o bot faz ao iniciar
	mod('auth/iniciar');

	// ---------- Fechada até precisar ----------
	{
		await sincronizar();
		igual([(await abrirPagina()).titulo, (await abrirPagina()).botao, m.pagina.paginaAberta()], [FECHADA, null, false], 'sem migração, a página não tem botão');
		const antes = avisosAoSite();
		await sincronizar();
		await sincronizar();
		igual(avisosAoSite(), antes, 'e o bot só fala com o site quando algo muda');
		ok((await entrarPela(cliente('Cedo'))).fechada, 'e o endereço do login não leva a lugar nenhum');
	}

	// ---------- O caso para que ela existe: o servidor sumiu, e a pessoa não tem mais nada em comum com o bot ----------
	{
		const [ana, bia] = [await autorizada('Ana'), verificada('Bia')];
		derrubar(g, 'removido');
		const x = comecar();
		await sincronizar();
		const p = await abrirPagina();
		igual([p.tipo, p.titulo, p.botao], ['aviso', 'Rei Dos Nitros: estamos em outro endereço', { href: '/auth/entrar', rotulo: 'Autorizar e entrar com o Discord' }], 'com a migração, a página abre com o nome da loja');
		ok(/quem já tinha a conta verificada/.test(p.texto) && /só você decide entrar/.test(p.texto) && !/https?:|discord\.gg/.test(p.texto), 'e explica para quem é, sem nenhum convite solto', p.texto);
		ok(m.pagina.paginaAberta(), 'o bot sabe que alguém pode chegar por ela');
		await passar(3);
		igual([situacaoDe(x.id, ana), caixa(ana).length], ['sem_servidor', 0], 'sem servidor em comum, a DM não chega');

		const e = await entrarPela(ana);
		igual([e.primeira.tipo, e.primeira.titulo], ['esperando', 'Conferindo com o Discord…'], 'a página espera o bot');
		igual([e.tipo, e.titulo, e.botao?.rotulo], ['certo', 'O seu convite está pronto', 'Entrar no servidor'], 'e mostra o convite');
		ok(/só para você, serve para uma entrada e vale por 7 dias/.test(e.texto), 'com o que ele é', e.texto);
		const c = conviteDe(codigoDa(e)!)!;
		igual([c.servidor, c.o.maxUses, c.o.maxAge, c.o.targetUsersFile], [r.id, 1, 604800, [ana.id]], 'um convite do servidor reserva, para uma entrada, só desta conta');
		igual(situacaoDe(x.id, ana), 'notificada', 'e o painel mostra que ela recebeu');
		ok(!(await usarConvite(bia, c.codigo)), 'outra pessoa não consegue usar');
		ok(!r.members.cache.has(ana.id), 'ninguém entrou por ela: falta ela tocar no convite');
		ok(await usarConvite(ana, c.codigo), 'ela toca e entra');
		igual([situacaoDe(x.id, ana), contas.contaDe(r.id, ana.id)?.situacao], ['entrou', 'ativa'], 'a migração conta a entrada, e a verificação dela já vale lá');

		// Quem nunca respondeu: o botão da página é a autorização
		igual(auto(bia), null, 'a Bia nunca respondeu');
		const b = await entrarPela(bia);
		igual([b.tipo, !!codigoDa(b)], ['certo', true], 'pela página, ela autoriza e recebe na hora');
		igual([auto(bia).resposta, auto(bia).origem], ['aceita', 'pagina'], 'e fica registrado que foi pela página');
		igual(situacaoDe(x.id, bia), 'notificada', 'ela entra na migração');
		ok(eventos.listarEventos(g.id, { tipo: 'autorizou', porPagina: 50 }).eventos.some((v: any) => v.pessoa === bia.id && /na página de contingência/.test(v.detalhe)), 'com o registro');
		ok(/autorizou em .*, na página de contingência/.test(mod('auth/migracao/autorizacao').autorizacaoParaAEquipe(g.id, bia.id)), 'que a equipe vê');
		parar();
		levantar(g);
	}

	// ---------- Quem tinha dito não ----------
	{
		const [negou, voltou] = [verificada('Negou'), await autorizada('Voltou atrás')];
		await responder(negou, false);
		await cliqueNaDm(voltou, `autdm:revogarsim:${g.id}`);
		igual([auto(negou).resposta, auto(voltou).resposta], ['recusada', 'revogada'], 'uma recusou, e a outra revogou');
		const x = comecar();
		await sincronizar();
		await passar(5);
		igual([situacaoDe(x.id, negou), situacaoDe(x.id, voltou)], [undefined, undefined], 'a migração não mexe com elas');
		for (const p of [negou, voltou]) {
			const e = await entrarPela(p);
			igual([e.tipo, auto(p).resposta, auto(p).origem, situacaoDe(x.id, p)], ['certo', 'aceita', 'pagina', 'notificada'], `${p.displayName}: abrir a página e entrar é mudar de ideia`);
		}
		// E pode revogar de novo
		await cliqueNaDm(voltou, `autdm:revogarsim:${g.id}`);
		igual([auto(voltou).resposta, situacaoDe(x.id, voltou)], ['revogada', 'revogou'], 'e dá para revogar depois');
	}

	// ---------- Quem não pode ----------
	{
		const estranho = cliente('Estranho');
		const antes = convites.length;
		let e = await entrarPela(estranho);
		igual([e.tipo, e.titulo, e.botao], ['erro', 'Esta conta não estava verificada', null], 'quem nunca verificou a conta não recebe nada');
		ok(/fale com a loja pelo site/.test(e.texto) && e.texto.includes('estranho'), 'e sabe com qual conta entrou e o que fazer', e.texto);
		igual([auto(estranho), convites.length, contas.contaDe(g.id, estranho.id)], [null, antes, null], 'sem autorização, sem convite e sem conta nova');

		const desvinculada = await autorizada('Desvinculada');
		await mod('auth/acoes').desvincular(g, desvinculada.id, desvinculada.id);
		e = await entrarPela(desvinculada);
		igual([e.titulo, convites.length], ['Esta conta não estava verificada', antes], 'quem desvinculou a conta também não');

		const banida = await autorizada('Banida');
		await banir(g, banida);
		e = await entrarPela(banida);
		igual([e.tipo, e.titulo, e.botao, convites.length], ['erro', 'Esta conta não recebe o convite', null, antes], 'quem foi banido do principal também não');
		ok(/foi banida de Rei Dos Nitros/.test(e.texto) && /Se foi engano, fale com a loja pelo site/.test(e.texto) && !/[*<>]/.test(e.texto), 'com o motivo, em texto puro', e.texto);
		const banidaSemResposta = verificada('Banida sem resposta');
		await banir(g, banidaSemResposta);
		await entrarPela(banidaSemResposta);
		igual(auto(banidaSemResposta), null, 'e a página não registra uma autorização que não vale');
	}

	// ---------- O login que não termina ----------
	{
		const p = await autorizada('Login');
		const nada = async (e: any, titulo: string, o: string) => {
			igual([e.titulo, e.botao?.href?.includes('discord.gg') ?? false], [titulo, false], o);
			ok(e.tipo !== 'certo', `${o}: a página não diz que deu certo`, e.tipo);
		};
		const linhas = linhasDoAuth().length;
		const cancelou = await entrarPela(p, { cancelar: true });
		igual([cancelou.primeira.titulo, cancelou.primeira.botao], ['Você não autorizou', { href: '/auth/contingencia', rotulo: 'Tentar de novo' }], 'quem cancela no Discord vê que nada mudou, e pode tentar de novo');
		igual([cancelou.titulo, cancelou.botao?.href], ['Comece de novo por aqui', '/auth/contingencia'], 'recarregar a página leva ao começo');
		igual(linhasDoAuth().length, linhas, 'e o bot nem fica sabendo');
		await nada(await entrarPela(p, { antes: () => oauth.codigos.clear() }), 'Não deu certo', 'um código vencido ou já usado');
		oauth.fora = true;
		const fora = await entrarPela(p);
		await nada(fora, 'Não deu certo', 'o Discord fora do ar');
		ok(/o Discord não respondeu agora\. Espere um minuto\. Volte à página e tente de novo\./.test(fora.texto), 'com o que fazer', fora.texto);
		oauth.fora = false;
		oauth.aplicativo = '999999999999999999';
		await nada(await entrarPela(p), 'Não deu certo', 'um token de outro aplicativo');
		oauth.aplicativo = null;
		const segredo = portal.clientSecret;
		portal.clientSecret = 'trocaram-no-portal-0123456789abc';
		await nada(await entrarPela(p), 'A verificação está fora do ar', 'o Client Secret trocado no portal');
		portal.clientSecret = segredo;
		dados.mudarAplicativo((d: any) => (d.conferido = null));
		igual((await entrarPela(p)).tipo, 'certo', 'com tudo de volta, funciona');
	}

	// ---------- De novo ----------
	{
		const p = await autorizada('Insistente');
		const um = codigoDa(await entrarPela(p))!;
		const dois = await entrarPela(p);
		igual([dois.tipo, dois.titulo, dois.botao], ['erro', 'Ainda não deu', null], 'pedir de novo em seguida espera um minuto');
		ok(/Espere um minuto antes de pedir outro convite/.test(dois.texto), 'e diz isso', dois.texto);
		ok(!conviteDe(um)!.apagado, 'o primeiro continua valendo');
		andar(MINUTO + 1000);
		const tres = codigoDa(await entrarPela(p))!;
		await m.motor.apagarConvites(client);
		ok(tres !== um && conviteDe(um)!.apagado && !conviteDe(tres)!.apagado, 'depois, sai outro, e o anterior deixa de valer');
		await entrarEm(r, p);
		andar(MINUTO + 1000);
		const la = await entrarPela(p);
		igual([la.tipo, la.titulo, la.botao], ['certo', 'Você já está lá', null], 'quem já entrou não recebe outro');

		// O mesmo retorno duas vezes, e dois retornos juntos
		const q = await autorizada('Dois cliques');
		const n = convites.length;
		const nav: Navegador = q.nav;
		const voltas = [];
		for (let k = 0; k < 2; k++) voltas.push(nav.autorizar((await nav.abrir(`${WORKER}/auth/entrar`)).headers.get('Location')!));
		// O cookie é do último login começado: só ele termina
		const paginas = [];
		for (const v of voltas) paginas.push(lerPagina((await nav.abrir(v)).html).titulo);
		igual(paginas, ['Comece de novo por aqui', 'Conferindo com o Discord…'], 'com a página aberta duas vezes, vale a última');
		await Promise.all([rodar(), rodar()]);
		await rodar();
		igual(convites.length, n + 1, 'e sai um convite só');
	}

	// ---------- Os problemas do servidor reserva ----------
	{
		const p = await autorizada('Sem convite');
		discord.falharConvite = () => erroDoDiscord(0, 503);
		const e = await entrarPela(p);
		igual([e.titulo, e.botao], ['Ainda não deu', null], 'se o Discord não cria o convite, a página diz que não deu');
		ok(/já avisei a equipe/.test(e.texto), 'e que a equipe sabe', e.texto);
		ok(eventos.listarEventos(g.id, { tipo: 'convite_falhou', porPagina: 5 }).eventos.some((v: any) => v.pessoa === p.id && !v.certo), 'e sabe mesmo');
		discord.falharConvite = undefined;
	}

	// ---------- Pausa, fim e volta ----------
	{
		const p = await autorizada('Pausa');
		const x = m.dados.migracaoAberta(g.id);
		m.motor.pausar(client, x.id, dona.id);
		const naHora = await entrarPela(p);
		igual([naHora.titulo, naHora.botao], [FECHADA, null], 'pausada, quem já estava na página não recebe convite');
		ok(/fez uma pausa/.test(naHora.texto), 'e sabe que pode ser uma pausa', naHora.texto);
		await sincronizar();
		igual([(await abrirPagina()).titulo, m.pagina.paginaAberta()], [FECHADA, false], 'e a página fecha');
		m.motor.retomar(client, x.id, dona.id);
		await sincronizar();
		ok((await abrirPagina()).botao, 'retomada, ela abre de novo');
		await clique(dona, ID_MIG.pagina);
		await sincronizar();
		igual([m.dados.lerReserva(g.id).pagina, (await abrirPagina()).titulo], [false, FECHADA], 'desligada em Ajustes, fecha mesmo com a migração andando');
		await clique(dona, ID_MIG.pagina);
		await sincronizar();
		ok((await abrirPagina()).botao, 'e ligada, volta');
		m.motor.encerrar(client, x.id, dona.id);
		await sincronizar();
		igual((await abrirPagina()).titulo, FECHADA, 'terminada, com o principal no ar, a página fecha');
		derrubar(g, 'removido');
		await sincronizar();
		ok((await abrirPagina()).botao, 'mas continua aberta enquanto o principal não existir: quem demorou ainda encontra a loja');
		const tarde = codigoDa(await entrarPela(p));
		ok(tarde && (await usarConvite(p, tarde)), 'e o convite funciona mesmo depois do fim');
		igual(situacaoDe(x.id, p), 'entrou', 'e é contado');
		levantar(g);
		await sincronizar();
		igual((await abrirPagina()).titulo, FECHADA, 'com o principal de volta, fecha');
		const y = comecar();
		await sincronizar();
		m.motor.cancelar(client, y.id, dona.id);
		await sincronizar();
		igual((await abrirPagina()).titulo, FECHADA, 'cancelada, fecha');
	}

	// ---------- O bot reinicia ----------
	{
		const p = await autorizada('Reinício');
		comecar();
		await sincronizar();
		// A pessoa volta do Discord com o bot desligado
		const ida = (await p.nav.abrir(`${WORKER}/auth/entrar`)).headers.get('Location')!;
		const volta = p.nav.autorizar(ida);
		await p.nav.abrir(volta);
		sessoes.pararSessoes();
		m.pagina._esquecerPagina();
		igual(lerPagina((await p.nav.abrir(volta)).html).tipo, 'esperando', 'com o bot desligado, a página espera');
		await sincronizar();
		await rodar();
		const e = lerPagina((await p.nav.abrir(volta)).html);
		igual([e.tipo, !!codigoDa(e)], ['certo', true], 'ligado de novo, ele responde quem ficou esperando');
		ok(m.pagina.paginaAberta() && (await abrirPagina()).botao, 'e a página continua aberta');
		// A migração acabou, e o reserva foi trocado, com a página ainda aberta
		parar();
		m.dados.mudarReserva(g.id, (c: any) => (c.servidorId = null));
		m.pagina._esquecerPagina();
		await sincronizar();
		igual((await abrirPagina()).titulo, FECHADA, 'uma página esquecida aberta fecha quando o bot liga');
		m.dados.mudarReserva(g.id, (c: any) => (c.servidorId = r.id));
	}

	// ---------- O site ----------
	{
		comecar();
		w.fora = true;
		await sincronizar();
		await sincronizar();
		const tentou = avisosAoSite();
		andar(30_000);
		await sincronizar();
		igual(avisosAoSite(), tentou, 'espero um minuto antes de tentar abrir de novo');
		w.fora = false;
		andar(MINUTO);
		await sincronizar();
		ok((await abrirPagina()).botao, 'e abro assim que ele volta');

		// Um Worker antigo, sem esta parte
		parar();
		await sincronizar();
		const site = mod('auth/site');
		const novo = w.mod;
		w.mod = { default: { fetch: async (req: Request) => (new URL(req.url).pathname === '/v1/saude' ? Response.json({ versao: 3, pronto: true }) : Response.json({ erro: 'nada aqui' }, { status: 404 })) } };
		ok(/ainda é o antigo/.test(await site.problemaDoWorker()), 'um Worker antigo é reconhecido');
		comecar();
		const n = avisosAoSite();
		await sincronizar();
		igual(avisosAoSite(), n, 'e não insisto com ele');
		ok(/Ainda não funciona: .*cole o worker\.js novo/.test((await clique(dona, ID_MIG.ajustes)).t), 'o painel diz o que falta');
		w.mod = novo;
		igual(await site.problemaDoWorker(), null, 'com o novo publicado');
		andar(HORA);
		await sincronizar();
		ok((await abrirPagina()).botao, 'a página abre sozinha');

		// Desconectado
		const conexao = mod('site/fila').conexaoDoSite();
		mod('site/fila').salvarConexaoDoSite(null, g.id);
		parar();
		await sincronizar();
		ok(true, 'sem o site conectado, nada quebra');
		mod('site/fila').salvarConexaoDoSite(conexao, g.id);
		await sincronizar();
		igual((await abrirPagina()).titulo, FECHADA, 'e conectado de novo, a página acompanha');
	}

	// ---------- Dois servidores principais ----------
	{
		m.dados.mudarReserva(outro.id, (c: any) => Object.assign(c, { servidorId: r.id, pedir: true, conferido: { em: Date.now(), graves: 0, avisos: 0, restrito: true }, banidosEm: Date.now(), visto: { nome: outro.name, donoId: outro.ownerId, desde: 0, antes: null } }));
		const doOutro = verificada('Do outro', outro);
		const dosDois = verificada('Dos dois');
		contas.registrarConta(outro.id, { id: dosDois.id, nome: 'dosdois', apelido: 'Dos dois' }, null);
		await banir(g, dosDois);
		await autorizada('Alguém do outro', outro);
		const x = comecar(outro);
		await sincronizar();
		igual((await abrirPagina()).titulo, 'Outro Servidor: estamos em outro endereço', 'só o que está mudando aparece');
		const e = await entrarPela(doOutro);
		igual([!!codigoDa(e), auto(doOutro, outro).origem, situacaoDe(x.id, doOutro)], [true, 'pagina', 'notificada'], 'e atende quem é de lá');
		igual((await entrarPela(await autorizada('Só do primeiro'))).titulo, 'Esta conta não estava verificada', 'mas não quem é de um servidor que não está mudando');
		await autorizada('Mais um');
		const y = comecar();
		await sincronizar();
		const d = await entrarPela(dosDois);
		igual([!!codigoDa(d), auto(dosDois, outro)?.resposta, auto(dosDois)], [true, 'aceita', null], 'banida de um e verificada no outro: recebe pelo outro');
		parar();
		parar(outro);
		m.dados.mudarReserva(outro.id, (c: any) => (c.servidorId = null));
		igual(m.dados.migracaoDe(y.id).situacao, 'cancelada', 'as duas terminam');
	}

	// ---------- Sem o banco ----------
	{
		const p = await autorizada('Banco');
		comecar();
		await sincronizar();
		const e = await entrarPela(p, { antes: () => bancoDoAuth.fecharBanco() });
		igual([e.tipo, e.botao], ['esperando', null], 'com o banco do bot fechado, a página espera');
		bancoDoAuth.abrirBanco();
		await rodar();
		igual(linhasDoAuth().filter((l) => l.dados).length, 0, 'e, com ele aberto, ninguém fica sem resposta');
	}

	// ---------- Nada de segredo por aí ----------
	{
		const disco = noDisco();
		const texto = [(await registros()).join('\n'), textos(caixa(dona).at(-1)?.p)].join('\n');
		const segredos = segredosDoLogin();
		ok(segredos.length > 20, 'houve logins de verdade para procurar', segredos.length);
		igual(segredos.filter((s) => disco.includes(s) || texto.includes(s)), [], 'nenhum código, token ou segredo do login no disco nem nos registros');
		igual([...oauth.tokens.values()].filter((t) => !t.revogado).length, 0, 'todos os tokens foram revogados na hora');
		igual(linhasDoAuth().filter((l) => l.dados).length, 0, 'e nenhum código ficou guardado no site');
		const paginas = w.chamadas.filter((c) => c.rota === '/v1/bot/auth/resultado').map((c) => c.corpo.link).filter(Boolean);
		ok(paginas.length > 5 && paginas.every((l: string) => /^https:\/\/discord\.gg\/\w+$/.test(l)), 'o único link que a página mostra é um convite oficial', paginas);
	}
}, { errosEsperados: /Client Secret|não consegui (abrir|buscar)/ });
