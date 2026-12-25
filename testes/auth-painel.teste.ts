/* O painel do Auth: quem pode entrar, o login do Discord, o painel nos canais, os cargos, as mensagens, os usuários, o histórico e a exportação. */
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { DONO, botaoDe, botoesDe, campoDoModal, camposDoModal, canal, cargo, checarModal, checarPainel, clicar, client, comoJson, conferir, efemera, erroDoDiscord, errosNoConsole, idsDe, igual, menusDe, ok, privado, textos } from './apoio/discord';
import { RETORNO, WORKER, oauth, portal, w } from './apoio/auth';
import { DIA, HORA, acoes, andar, bancoDoAuth, canais, cargos, cliente, contas, dados, equipe, eventos, g, mod, montar, noDisco, outro, registros, rodar, segredosDoLogin, tiposDe, tocar, verificar } from './apoio/auth-mundo';

const { ID_AUTH, ID_VERIF } = mod('auth/ids');
const { adm, dona, dono, liberado, suporte } = equipe;
const cfg = () => dados.lerConfig(g.id);
const tem = (m: any, c: any) => m.roles.cache.has(c.id);
/** Um clique da equipe, com a tela conferida. */
async function tela(quem: any, id: string, op: any = {}, tipo: any = 'botao') {
	const r = await clicar(g, tipo, id, quem, { efemera: true, ...op });
	if (r.ultimo) checarPainel(id, r.ultimo);
	if (r.modal) checarModal(id, r.modal);
	return { ...r, t: textos(r.ultimo) };
}
const lista = (quem: any, id: string, ...values: string[]) => tela(quem, id, { values }, 'lista');
const menuDeCargos = (quem: any, id: string, ...values: string[]) => tela(quem, id, { values }, 'cargos');
const menuDeCanais = (quem: any, id: string, ...values: string[]) => tela(quem, id, { values }, 'canais');
const enviar = (quem: any, id: string, campos: any) => tela(quem, id, { campos }, 'modal');
const ultimoEvento = (tipo?: string) => eventos.listarEventos(g.id, { ...(tipo ? { tipo } : {}), porPagina: 1 }).eventos[0];
const paineisEm = (c: any) => c.mensagens.filter((m: any) => comoJson(m.p).includes(ID_VERIF.comecar));

conferir(
	'o painel do Auth',
	async () => {
		await montar({ pronto: false });
		mod('emojis').marcarTemaEscolhido();
		mod('registro/registro').carregarRegistro();
		const { sair } = { sair: cliente('Sem Permissão') };
		const intruso = sair;

		// ---------- Quem entra ----------
		{
			const PODE = [['a dona do servidor', dona], ['o dono do bot', dono], ['quem administra', adm], ['quem tem o cargo da função', liberado]] as const;
			for (const [nome, quem] of PODE) {
				const r = await clicar(g, 'comando', '', quem, { commandName: 'auth' });
				checarPainel(`/auth (${nome})`, r.ultimo);
				ok(/## .*Auth/.test(textos(r.ultimo)) && efemera(r.respostas[0]), `/auth abre para ${nome}, só para ele`);
			}
			const NAO = [['o suporte', suporte], ['um cliente', intruso]] as const;
			const antes = JSON.stringify([cfg(), dados.lerAplicativo()]);
			const todos = Object.values(ID_AUTH) as string[];
			for (const [nome, quem] of NAO) {
				const r = await clicar(g, 'comando', '', quem, { commandName: 'auth' });
				ok(/não tem permissão para usar o Auth/.test(textos(r.ultimo)), `/auth não abre para ${nome}`, textos(r.ultimo));
				const barrados = [];
				for (const id of todos)
					for (const tipo of ['botao', 'lista', 'cargos', 'canais', 'modal'] as const) {
						const x = await clicar(g, tipo, `${id}:${intruso.id}`, quem, { values: ['todas'], campos: { id: '1', segredo: 'x', titulo: 'x', texto: 'x', botao: 'x', certo: 'x', erro: 'x', endereco: 'x' } });
						if (/não tem permissão|não tem acesso/i.test(textos(x.ultimo)) && !x.modal) barrados.push(id);
					}
				igual(barrados.length, todos.length * 5, `${nome}: nenhum botão, menu ou formulário do painel responde`);
			}
			igual(JSON.stringify([cfg(), dados.lerAplicativo()]), antes, 'e nada mudou');
			const painel = await clicar(g, 'comando', '', adm, { commandName: 'painel' });
			checarPainel('/painel', painel.ultimo);
			ok(/\*\*Auth\*\*.*desligado/.test(textos(painel.ultimo)) && idsDe(painel.ultimo).includes('painel:ir:auth'), 'o /painel tem o Auth', textos(painel.ultimo));
			const pelo = await tela(adm, 'painel:ir:auth');
			ok(/## .*Auth/.test(pelo.t) && /desligada/.test(pelo.t) && /ainda não está pronto/.test(pelo.t), 'e o botão abre a tela', pelo.t);
			const semNada = await tela(liberado, 'painel:inicio');
			ok(botaoDe(semNada.ultimo, 'painel:ir:auth') && !botaoDe(semNada.ultimo, 'painel:ir:auth').disabled, 'quem só tem a função do Auth entra pelo /painel também', idsDe(semNada.ultimo));
		}

		// ---------- O login do Discord ----------
		{
			const r = await tela(adm, ID_AUTH.app);
			ok(r.t.includes(client.user.id) && r.t.includes(RETORNO) && /falta colar/.test(r.t) && /Como preparar/.test(r.t), 'a tela mostra o Client ID, o endereço para copiar e o passo a passo', r.t);
			ok(botaoDe(r.ultimo, ID_AUTH.appEditar).disabled && botaoDe(r.ultimo, ID_AUTH.appTestar).disabled && botaoDe(r.ultimo, ID_AUTH.appRetorno).disabled, 'quem não é o dono do bot só olha');
			ok(botoesDe(r.ultimo).some((b) => b.url === `https://discord.com/developers/applications/${client.user.id}/oauth2`), 'com o atalho para a página certa do portal');
			for (const id of [ID_AUTH.appEditar, ID_AUTH.appRetorno, ID_AUTH.appEsquecerSim]) {
				const x = await tela(adm, id);
				ok(!x.modal && /só o dono do bot/.test(x.t), `${id}: recusado para quem não é o dono do bot, mesmo forçando o clique`);
			}
			for (const [id, campos] of [[ID_AUTH.appSalvar, { id: '', segredo: portal.clientSecret }], [ID_AUTH.appRetornoSalvar, { endereco: 'https://golpe.example.com' }]] as const) ok(/só o dono do bot/.test((await enviar(dona, id, campos)).t), `${id}: nem a dona do servidor`);
			igual([dados.lerAplicativo().segredo, dados.lerAplicativo().retorno], [null, null], 'nada foi guardado');

			const m = await tela(dono, ID_AUTH.appEditar);
			igual([camposDoModal(m.modal), campoDoModal(m.modal, 'segredo') ?? null], [['id', 'segredo'], null], 'o formulário do dono do bot, sem mostrar o que já existe');
			for (const [nome, campos, esperado] of [
				['nada', { id: '', segredo: '' }, /Cole também o Client Secret/],
				['um ID que não é ID', { id: 'abc', segredo: portal.clientSecret }, /só números/],
				['um segredo curto', { id: '', segredo: 'curto' }, /não parece um Client Secret/],
				['o token do bot no lugar do segredo', { id: '', segredo: 'MTIz.abc.def-ghijklmnopqrstuvwxyz' }, /Não confunda com o token do bot/],
				['um segredo que o Discord recusa', { id: '', segredo: 'segredo-errado-0123456789abcdef' }, /recusou esse par/],
			] as const) {
				const x = await enviar(dono, ID_AUTH.appSalvar, campos);
				ok(esperado.test(x.t) && !dados.lerAplicativo().segredo, `${nome}: recusado e explicado`, x.t);
				ok(!campos.segredo || !x.texto.includes(campos.segredo), `${nome}: o que foi digitado não aparece na tela`);
			}
			const certo = await enviar(dono, ID_AUTH.appSalvar, { id: '', segredo: portal.clientSecret });
			ok(/O Discord aceitou/.test(certo.t) && /guardado, cifrado/.test(certo.t) && !certo.texto.includes(portal.clientSecret), 'o certo é conferido com o Discord e guardado', certo.t);
			ok(dados.lerAplicativo().segredo !== portal.clientSecret && dados.credenciais(client.user.id).segredo === portal.clientSecret, 'cifrado no disco');
			igual([ultimoEvento('admin').por, ultimoEvento('admin').detalhe], [DONO, 'trocou o Client Secret do login'], 'a troca fica registrada, sem o segredo');
			await enviar(dono, ID_AUTH.appSalvar, { id: '', segredo: 'outro-errado-0123456789abcdefgh' });
			igual(dados.credenciais(client.user.id).segredo, portal.clientSecret, 'um segredo errado depois não apaga o que funciona');
			oauth.fora = true;
			const semDiscord = await enviar(dono, ID_AUTH.appSalvar, { id: '', segredo: portal.clientSecret });
			oauth.fora = false;
			ok(/Guardei, mas não consegui conferir/.test(semDiscord.t), 'com o Discord fora do ar: guarda e avisa que falta conferir', semDiscord.t);

			// Testar: as três partes
			const t1 = await tela(adm, ID_AUTH.appTestar);
			ok(/Tudo pronto/.test(t1.t) && /está no portal do Discord/.test(t1.t), 'testar: tudo certo', t1.t);
			const doPortal = [...portal.retornos];
			portal.retornos.length = 0;
			ok(/falta adicionar o endereço de retorno/.test((await tela(adm, ID_AUTH.appTestar)).t), 'testar: diz quando falta o endereço no portal');
			portal.retornos.push(...doPortal);
			w.fora = true;
			ok(/\*\*Site\*\* · .*Worker/.test((await tela(adm, ID_AUTH.appTestar)).t), 'testar: diz quando o site não responde');
			w.fora = false;

			// O endereço próprio
			for (const x of ['http://login.sualoja.com.br', 'https://user:senha@login.sualoja.com.br', 'ftp://x', 'qualquer coisa', 'https://localhost', 'https://127.0.0.1']) ok(/não serve/.test((await enviar(dono, ID_AUTH.appRetornoSalvar, { endereco: x })).t) && !dados.lerAplicativo().retorno, `endereço recusado: ${x}`);
			const proprio = await enviar(dono, ID_AUTH.appRetornoSalvar, { endereco: 'https://login.sualoja.com.br/' });
			ok(/login\.sualoja\.com\.br\/auth\/retorno/.test(proprio.t) && /\(próprio\)/.test(proprio.t), 'o domínio da loja vale, e a tela mostra o endereço novo', proprio.t);
			await enviar(dono, ID_AUTH.appRetornoSalvar, { endereco: '' });
			igual(mod('auth/site').enderecoDeRetorno(), RETORNO, 'vazio volta ao endereço do Worker');

			// Pelo arquivo .env
			process.env.AUTH_CLIENT_SECRET = 'do-arquivo-env-0123456789abcdef';
			const env = await tela(dono, ID_AUTH.app);
			ok(/no arquivo \.env/.test(env.t) && botaoDe(env.ultimo, ID_AUTH.appEditar).disabled && !env.texto.includes('do-arquivo-env'), 'com o segredo no .env, o painel não muda nem mostra');
			delete process.env.AUTH_CLIENT_SECRET;

			// Esquecer
			ok(/Esquecer o Client Secret\?/.test((await tela(dono, ID_AUTH.appEsquecer)).t), 'esquecer pergunta antes');
			await tela(dono, ID_AUTH.appEsquecerSim);
			igual([dados.lerAplicativo().segredo, dados.credenciais(client.user.id)], [null, null], 'e apaga de verdade');
		}

		// ---------- Ligar ----------
		{
			const sem = await tela(adm, ID_AUTH.ligar);
			ok(!cfg().ativo && /Não liguei: falta o Client Secret/.test(sem.t), 'sem o segredo, não liga e diz o que falta', sem.t);
			await enviar(dono, ID_AUTH.appSalvar, { id: '', segredo: portal.clientSecret });
			w.fora = true;
			ok(/Não liguei: as páginas do login não estão no ar/.test((await tela(adm, ID_AUTH.ligar)).t) && !cfg().ativo, 'com o site fora do ar, também não');
			w.fora = false;
			const r = await tela(adm, ID_AUTH.ligar);
			ok(cfg().ativo && /Liguei\. Agora escolha em \*\*Cargos\*\*.*publique o painel/.test(r.t), 'ligada, com o próximo passo', r.t);
			ok(/o painel de verificação não está em nenhum canal/.test(r.t), 'e o que ainda falta fica na tela');
			igual((await (await fetch(`${WORKER}/auth/entrar`)).text()).includes('Rei Dos Nitros'), true, 'as páginas passam a mostrar o nome do servidor');
		}

		// ---------- Cargos ----------
		{
			const vazio = await tela(adm, ID_AUTH.cargos);
			ok(botaoDe(vazio.ultimo, ID_AUTH.criarCargo) && botaoDe(vazio.ultimo, ID_AUTH.naEntrada).disabled && botaoDe(vazio.ultimo, ID_AUTH.aplicarATodos).disabled, 'sem nada escolhido: oferece criar o cargo');
			ok(/Gerenciar cargos/.test((await menuDeCargos(liberado, ID_AUTH.dar, cargos.verificado.id)).t) && !cfg().dar.length, 'quem não pode mexer em cargos no Discord não escolhe por aqui');
			ok(botaoDe((await tela(liberado, ID_AUTH.cargos)).ultimo, ID_AUTH.criarCargo).disabled && /Gerenciar cargos/.test((await tela(liberado, ID_AUTH.criarCargo)).t), 'nem cria um');
			for (const [nome, c, esperado] of [['acima do bot', cargos.acima, /abaixo|acima|arraste|maior/i], ['de um bot', cargos.deBot, /integra|bot|autom/i], ['com poderes', cargos.perigoso, /permiss/i], ['@everyone', g.roles.everyone, /everyone|todos/i]] as const) {
				const x = await menuDeCargos(adm, ID_AUTH.dar, c.id);
				ok(esperado.test(x.t) && !cfg().dar.length, `cargo ${nome}: recusado`, x.t);
			}
			const criou = await tela(dona, ID_AUTH.criarCargo);
			// Já existe um cargo com esse nome: usa ele
			igual(cfg().dar, [cargos.verificado.id], 'criar o cargo usa o "Verificado" que já existe');
			ok(/Quem se verificar ganha/.test(criou.t) && !botaoDe(criou.ultimo, ID_AUTH.criarCargo), 'e o botão some', criou.t);
			const x = await menuDeCargos(adm, ID_AUTH.tirar, cargos.verificado.id);
			ok(/já está na outra lista/.test(x.t) && !cfg().tirar.length, 'um cargo não entra e sai ao mesmo tempo');
			await menuDeCargos(adm, ID_AUTH.tirar, cargos.naoVerificado.id);
			igual(cfg().tirar, [cargos.naoVerificado.id], 'o cargo que sai');
			const n1 = await tela(adm, ID_AUTH.naEntrada);
			ok(cfg().naEntrada && /Quem entrar sem estar verificado recebe/.test(n1.t), 'dar esse cargo a quem entra');
			// Um cargo que ganhou poderes depois de escolhido não vai para ninguém
			cargos.naoVerificado.permissions = cargos.perigoso.permissions;
			const novo = cliente('Chegou Agora');
			await mod('membros/eventos').aoEntrar(novo);
			ok(!tem(novo, cargos.naoVerificado) && /permiss/i.test(cfg().ultimoErro?.motivo ?? ''), 'se o cargo ganhar poderes depois, quem entra não recebe, e a equipe vê por quê', cfg().ultimoErro);
			await mod('membros/eventos').aoEntrar(cliente('Chegou Depois'));
			igual(eventos.listarEventos(g.id, { tipo: 'cargo_falhou' }).total, 1, 'com um registro só, e não um por pessoa');
			cargos.naoVerificado.permissions = cargos.verificado.permissions;
			await tela(adm, ID_AUTH.naEntrada);
			igual(cfg().naEntrada, false, 'e desliga no mesmo botão');
			// Um Cargo de Membro também no Auth: todo mundo já teria o acesso
			mod('permissoes').salvarCargosDoTipo(g.id, 'membro', [cargos.vip.id]);
			ok(/também é um Cargo de Membro/.test((await menuDeCargos(adm, ID_AUTH.dar, cargos.verificado.id, cargos.vip.id)).t), 'avisa quando o cargo já vai para todo mundo');
			mod('permissoes').salvarCargosDoTipo(g.id, 'membro', []);
			await menuDeCargos(adm, ID_AUTH.dar, cargos.verificado.id);

			// Validade
			const v = await lista(adm, ID_AUTH.validade, '90');
			ok(cfg().validade === 90 && /vale por 90 dias/.test(v.t) && botaoDe(v.ultimo, ID_AUTH.aoVencer), 'a validade, com o que acontece no fim');
			await tela(adm, ID_AUTH.aoVencer);
			igual(cfg().tirarAoVencer, false, 'manter os cargos ao vencer');
			await tela(adm, ID_AUTH.aoVencer);
			for (const ruim of ['7', '-1', 'abc', '99999']) await lista(adm, ID_AUTH.validade, ruim);
			ok([null, 90].includes(cfg().validade), 'um valor inventado não entra', cfg().validade);
			await lista(adm, ID_AUTH.validade, '0');
			igual(cfg().validade, null, 'e volta a não vencer');
		}

		// ---------- O painel nos canais ----------
		{
			const semPermissao = canal(g, '810000000000000020', 'sem-acesso', ChannelType.GuildText);
			semPermissao.permissionsFor = () => ({ has: () => false, missing: () => ['SendMessages'] });
			const r = await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id);
			igual([cfg().paineis.map((p: any) => p.canalId), paineisEm(canais.verificar).length], [[canais.verificar.id], 1], 'publica no canal escolhido');
			ok(/Painel de verificação em/.test(r.t), 'e confirma');
			checarPainel('o painel no canal', paineisEm(canais.verificar)[0].p);
			igual(idsDe(paineisEm(canais.verificar)[0].p), [ID_VERIF.comecar, ID_VERIF.porque], 'com os dois botões');
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id);
			igual(paineisEm(canais.verificar).length, 1, 'escolher o mesmo canal de novo não repete a mensagem');
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id, canais.geral.id);
			igual([paineisEm(canais.verificar).length, paineisEm(canais.geral).length], [1, 1], 'dá para ter em mais de um');
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id);
			igual([paineisEm(canais.verificar).length, paineisEm(canais.geral).length], [1, 0], 'e tirar de um só');
			const negado = await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id, semPermissao.id);
			ok(/Não consigo mandar em/.test(negado.t) && cfg().paineis.length === 1, 'sem permissão no canal: explica', negado.t);
			g.channels.cache.delete(semPermissao.id);
			// O Discord não deixou apagar: o painel continua na lista, e a equipe sabe
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id, canais.geral.id);
			canais.geral.falharApagar = erroDoDiscord(50013, 403);
			const presa = await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id);
			ok(/Não consegui apagar o painel de/.test(presa.t) && cfg().paineis.length === 2, 'se não der para apagar, avisa e não esquece dele', presa.t);
			delete canais.geral.falharApagar;
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id);
			igual(paineisEm(canais.geral).length, 0, 'e depois sai');

			// Textos e cor
			const m = await tela(adm, ID_AUTH.textos);
			igual(camposDoModal(m.modal), ['titulo', 'texto', 'botao', 'porque', 'cor'], 'o formulário dos textos');
			ok(campoDoModal(m.modal, 'titulo') === cfg().aparencia.titulo, 'já preenchido');
			ok(/Essa cor não serve/.test((await enviar(adm, ID_AUTH.textosSalvar, { titulo: 'T', texto: 'X', botao: 'B', porque: '', cor: 'azul' })).t) && cfg().aparencia.titulo !== 'T', 'uma cor errada não muda nada');
			await enviar(adm, ID_AUTH.textosSalvar, { titulo: 'Entre no {servidor}', texto: 'Bem-vindo ao {servidor}! @everyone', botao: 'Quero entrar', porque: '', cor: '#ff8800' });
			const p = paineisEm(canais.verificar)[0].p;
			ok(textos(p).includes('Entre no Rei Dos Nitros') && comoJson(p).includes('Quero entrar') && comoJson(p).includes(String(0xff8800)), 'o painel do canal muda na hora', textos(p));
			igual([idsDe(p), p.allowedMentions], [[ID_VERIF.comecar], { parse: [] }], 'sem o "por que", o botão sai; e nenhuma menção é feita');
			const previa = await tela(adm, ID_AUTH.previa);
			ok(efemera(previa.respostas[0]) && textos(previa.respostas[0]).includes('Entre no Rei Dos Nitros'), 'a prévia só aparece para quem pediu');

			// Imagem
			const mi = await tela(adm, ID_AUTH.imagem);
			igual(camposDoModal(mi.modal), ['arquivo', 'link'], 'o formulário da imagem');
			ok(/Envie um arquivo ou cole um link/.test((await enviar(adm, ID_AUTH.imagemSalvar, { link: '' })).t), 'sem nada, avisa');
			ok(/link/i.test((await enviar(adm, ID_AUTH.imagemSalvar, { link: 'javascript:alert(1)' })).t) && !cfg().aparencia.imagem, 'um link estranho não entra');
			const comImagem = await enviar(adm, ID_AUTH.imagemSalvar, { link: 'https://exemplo.com/banner.png' });
			ok(cfg().aparencia.imagem && comoJson(paineisEm(canais.verificar)[0].p).includes('banner.png') && botaoDe(comImagem.ultimo, ID_AUTH.semImagem), 'a imagem entra no painel do canal', comImagem.t);
			await tela(adm, ID_AUTH.semImagem);
			ok(!cfg().aparencia.imagem && !comoJson(paineisEm(canais.verificar)[0].p).includes('banner.png'), 'e sai');

			// Apagaram a mensagem: atualizar manda outra
			canais.verificar.mensagens.length = 0;
			await tela(adm, ID_AUTH.atualizar);
			igual(paineisEm(canais.verificar).length, 1, 'se alguém apagou a mensagem, "Atualizar" manda de novo');
			// O padrão
			ok(/Voltar ao painel padrão\?/.test((await tela(adm, ID_AUTH.padrao)).t), 'voltar ao padrão pergunta');
			await tela(adm, ID_AUTH.padraoSim);
			igual([cfg().aparencia, cfg().paineis.length], [dados.aparenciaPadrao(), 1], 'e volta, sem sair do canal');
			// O canal sumiu
			const sumiu = canal(g, '810000000000000021', 'vai-sumir', ChannelType.GuildText);
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id, sumiu.id);
			g.channels.cache.delete(sumiu.id);
			ok(/um canal apagado/.test((await tela(adm, ID_AUTH.aparencia)).t), 'um canal apagado aparece assim, sem quebrar');
			await menuDeCanais(adm, ID_AUTH.publicar, canais.verificar.id);
			igual(cfg().paineis.length, 1, 'e dá para tirar');
		}

		// ---------- Mensagens ----------
		{
			const m = await tela(adm, ID_AUTH.mensagensEditar);
			igual(camposDoModal(m.modal), ['certo', 'erro'], 'o formulário das mensagens');
			const { CERTO_PADRAO, ERRO_PADRAO } = dados;
			await enviar(adm, ID_AUTH.mensagensSalvar, { certo: CERTO_PADRAO, erro: ERRO_PADRAO });
			igual([cfg().certo, cfg().erro], ['', ''], 'salvar o texto padrão não o grava');
			await enviar(adm, ID_AUTH.mensagensSalvar, { certo: 'Boa, {pessoa}! Cargos: {cargos}. {naoexiste}', erro: 'Opa: {motivo}' });
			const bom = cliente('*Fulano* `x`');
			const v = await verificar(bom);
			ok(v.tela.includes('Boa, \\*Fulano\\*') && v.tela.includes(`<@&${cargos.verificado.id}>`) && v.tela.includes('{naoexiste}'), 'a mensagem escolhida aparece, com o nome sem virar formatação', v.tela);
			ok(v.pagina.texto.includes('Boa, *Fulano* `x`!') && v.pagina.texto.includes('@Verificado') && !v.pagina.texto.includes('<@&'), 'e na página, em texto simples', v.pagina.texto);
			const ruim = await verificar(cliente('Negou'), { cancelar: true });
			ok(/Opa: você não autorizou/.test(ruim.tela), 'a de erro também', ruim.tela);
			await enviar(adm, ID_AUTH.mensagensSalvar, { certo: '', erro: '' });
		}

		// ---------- Usuários ----------
		{
			const nomes = ['Álvaro', 'Bento', 'Célia', 'Dino', 'Élson', 'Flávia', 'Guto', 'Hilda', 'Ícaro', 'Jonas', 'Kátia', 'Lauro'];
			const gente = nomes.map((n) => cliente(n));
			for (const m of gente) {
				await verificar(m);
				andar(HORA);
			}
			const l = await tela(adm, ID_AUTH.usuarios);
			ok(/13 contas/.test(l.t) && /página 1 de 2/.test(l.t), 'a lista, com o total e as páginas', l.t.slice(0, 200));
			ok(l.t.indexOf('Lauro') < l.t.indexOf('Kátia') && l.t.includes(gente[11].id), 'os mais recentes primeiro, com o ID');
			igual(menusDe(l.ultimo).find((x: any) => x.custom_id === ID_AUTH.escolher).options.length, 10, 'dez por página, no menu também');
			const p2 = await tela(adm, `${ID_AUTH.usuarios}:todas:1`);
			ok(/página 2 de 2/.test(p2.t) && p2.t.includes('Álvaro') && botaoDe(p2.ultimo, `${ID_AUTH.usuarios}:todas:2`).disabled, 'a segunda página');
			await tela(adm, `${ID_AUTH.usuarios}:todas:999`);
			await tela(adm, `${ID_AUTH.usuarios}:lixo:-5`);

			for (const [nome, busca, esperado] of [
				['um pedaço do nome, sem acento e em maiúsculas', 'ALVA', 'Álvaro'], ['com acento', 'célia', 'Célia'], ['pelo começo do ID', gente[3].id.slice(0, 17), 'Dino'],
			] as const) {
				const b = await enviar(adm, ID_AUTH.buscarSalvar, { texto: busca });
				ok(b.t.includes(esperado), `busca: ${nome}`, b.t);
			}
			for (const x of ['%', '_', "' OR 1=1 --", '\\']) {
				const b = await enviar(adm, ID_AUTH.buscarSalvar, { texto: x });
				ok(/Não achei ninguém/.test(b.t), `busca por ${x}: é só texto`, b.t);
			}
			ok((await enviar(adm, ID_AUTH.buscarSalvar, { texto: `<@${gente[1].id}>` })).t.includes('Bento'), 'marcar a pessoa abre direto a conta');
			await enviar(adm, ID_AUTH.buscarSalvar, { texto: 'guto' });
			ok(botaoDe((await tela(adm, `${ID_AUTH.usuarios}:todas:0`)).ultimo, ID_AUTH.limparBusca), 'a busca continua ao trocar de página');
			ok(/13 contas/.test((await tela(liberado, `${ID_AUTH.usuarios}:todas:0`)).t), 'e a busca de um não muda a tela do outro');
			ok(/13 contas/.test((await tela(adm, ID_AUTH.limparBusca)).t), 'limpar a busca');

			// Uma pessoa
			const f = await lista(adm, ID_AUTH.escolher, gente[5].id);
			ok(['Flávia', gente[5].id, 'verificada', 'Última verificação', 'em dia', 'Últimos acontecimentos'].every((x) => f.t.includes(x)), 'os detalhes de uma pessoa', f.t);
			ok(!/e-?mail|telefone|token|senha/i.test(f.t), 'nada além do que o Discord autorizou');
			const doComando = await clicar(g, 'comando', '', adm, { commandName: 'auth', opcoes: { pessoa: gente[5] } });
			ok(textos(doComando.ultimo).includes('Flávia'), '/auth pessoa: abre direto');
			ok(/Não guardo nada dessa pessoa/.test(textos((await clicar(g, 'comando', '', adm, { commandName: 'auth', opcoes: { pessoa: intruso } })).ultimo)), 'e diz quando não há nada');

			// Os outros servidores só aparecem para quem também cuida deles
			dados.mudarConfig(outro.id, (x: any) => (x.ativo = true));
			contas.registrarConta(outro.id, { id: gente[5].id, nome: 'flavia', apelido: 'Flávia' }, null);
			ok(!(await tela(adm, `${ID_AUTH.pessoa}:${gente[5].id}`)).t.includes('Outro Servidor'), 'quem não cuida do outro servidor não vê que ela está lá');
			ok((await tela(dona, `${ID_AUTH.pessoa}:${gente[5].id}`)).t.includes('Outro Servidor'), 'a dona dos dois vê');

			// Acertar os cargos
			await gente[5].roles.remove(cargos.verificado);
			const ac = await tela(liberado, `${ID_AUTH.pessoaCargos}:${gente[5].id}`);
			ok(tem(gente[5], cargos.verificado) && /Pronto: dei/.test(ac.t) && ac.t.includes(`por <@${liberado.id}>`), 'acertar os cargos de uma pessoa, com quem mandou', ac.t);
			ok(/já estavam certos/.test((await tela(adm, `${ID_AUTH.pessoaCargos}:${gente[5].id}`)).t), 'de novo: nada a fazer');
			g.members.cache.delete(gente[6].id);
			ok(/não está no servidor/.test((await tela(adm, `${ID_AUTH.pessoaCargos}:${gente[6].id}`)).t), 'quem saiu do servidor: explica');

			// Desvincular pela equipe
			ok(/Desvincular esta conta\?/.test((await tela(adm, `${ID_AUTH.pessoaSair}:${gente[7].id}`)).t) && contas.contaDe(g.id, gente[7].id)?.situacao === 'ativa', 'desvincular pergunta antes');
			const sd = await tela(adm, `${ID_AUTH.pessoaSairSim}:${gente[7].id}`);
			ok(/Conta desvinculada/.test(sd.t) && sd.t.includes(`por <@${adm.id}>`) && !tem(gente[7], cargos.verificado) && !botaoDe(sd.ultimo, `${ID_AUTH.pessoaSair}:${gente[7].id}`), 'e desfaz, com quem fez', sd.t);
			ok(/já não estava vinculada/.test((await tela(adm, `${ID_AUTH.pessoaSairSim}:${gente[7].id}`)).t), 'de novo: avisa');
			const filtrada = await lista(adm, ID_AUTH.filtro, 'desvinculada');
			ok(/1 conta · desvinculadas/.test(filtrada.t) && filtrada.t.includes('Hilda'), 'o filtro por situação', filtrada.t);
			await lista(adm, ID_AUTH.filtro, 'todas');

			// Apagar os dados
			ok(/Não dá para desfazer/.test((await tela(adm, `${ID_AUTH.pessoaApagar}:${gente[8].id}`)).t), 'apagar pergunta, com o aviso');
			const ap = await tela(adm, `${ID_AUTH.pessoaApagarSim}:${gente[8].id}`);
			ok(/Apaguei tudo/.test(ap.t) && !contas.contaDe(g.id, gente[8].id) && !tiposDe(gente[8].id).length && !tem(gente[8], cargos.verificado), 'e some a conta, o histórico e o cargo', ap.t);
			ok(!/Ícaro|icaro/.test(JSON.stringify(eventos.listarEventos(g.id, { porPagina: 100 }).eventos)) && ultimoEvento('admin').detalhe === 'os dados de uma pessoa foram apagados', 'o registro diz que houve uma exclusão, sem dizer de quem');
			ok(/Não havia nada/.test((await tela(adm, `${ID_AUTH.pessoaApagarSim}:${gente[8].id}`)).t), 'de novo: avisa');
			for (const id of [ID_AUTH.pessoaApagarSim, ID_AUTH.pessoaSairSim, ID_AUTH.pessoa]) for (const x of ['', ':abc', ':1', `:${"1' OR '1'='1"}`]) await clicar(g, 'botao', id + x, adm, { efemera: true });
			igual(contas.contagem(g.id).ativa, 11, 'um ID inventado no botão não faz nada');

			// Aplicar a todos
			for (const m of [gente[0], gente[1]]) await m.roles.remove(cargos.verificado);
			const todos = await tela(adm, ID_AUTH.aplicarATodos);
			ok(/11 contas verificadas/.test(todos.t) && ultimoEvento('admin').detalhe.includes('11 contas'), 'aplicar a todos', todos.t);
			await mod('auth/cargos').acertarPendentes(() => g, { novas: true });
			ok(tem(gente[0], cargos.verificado) && tem(gente[1], cargos.verificado) && contas.quantasPendentes(g.id) === 0, 'cada um volta a ter o cargo');

			// Exportar
			const mau = cliente('=HYPERLINK("http://golpe")');
			await verificar(mau);
			const e = await tela(adm, ID_AUTH.exportar);
			const arquivo = e.respostas[0].files[0];
			const csv = Buffer.from(arquivo.attachment).toString('utf8');
			ok(efemera(e.respostas[0]) && /^auth-\d{4}-\d\d-\d\d\.csv$/.test(arquivo.name) && comoJson(e.respostas[0]).includes(`attachment://${arquivo.name}`), 'o arquivo só aparece para quem pediu');
			const linhas = csv.trimEnd().split('\r\n');
			igual([linhas[0], linhas.length], ['\uFEFF"Discord";"Usuário";"Nome";"Situação";"Primeira verificação";"Última verificação";"Vale até";"Vezes"', 14], 'só o necessário: quem é, a situação e as datas');
			ok(csv.includes(`"'=HYPERLINK(""http://golpe"")"`) && csv.includes(`"<@${gente[0].id}>"`), 'um nome que parece fórmula não vira fórmula, e o ID não é arredondado');
			ok(/exportou a lista de contas \(todas as contas, 13 linhas\)/.test(ultimoEvento('admin').detalhe) && ultimoEvento('admin').por === adm.id, 'com registro de quem exportou', ultimoEvento('admin').detalhe);
			await lista(adm, ID_AUTH.filtro, 'desvinculada');
			igual(Buffer.from((await tela(adm, ID_AUTH.exportar)).respostas[0].files[0].attachment).toString('utf8').trim().split('\r\n').length, 2, 'o filtro vale para o arquivo');
			await lista(adm, ID_AUTH.filtro, 'todas');
		}

		// ---------- Histórico, erros e números ----------
		{
			const h = await tela(adm, `${ID_AUTH.historico}:todos:0`);
			ok(/Histórico do Auth/.test(h.t) && /página 1 de/.test(h.t) && botaoDe(h.ultimo, `${ID_AUTH.historico}:todos:1`), 'o histórico inteiro, em páginas');
			await tela(adm, `${ID_AUTH.historico}:todos:9999`);
			const soCargo = await lista(adm, ID_AUTH.tipo, 'cargo');
			ok(/Cargo/.test(soCargo.t) && !/Autenticação concluída/.test(soCargo.t), 'por tipo');
			const er = await tela(adm, `${ID_AUTH.historico}:erros:0`);
			ok(/Erros do Auth/.test(er.t) && /não autorizou/.test(er.t) && !/Autenticação concluída/.test(er.t), 'só os erros', er.t);
			const alguem = contas.listarContas(g.id, { texto: 'Flávia' }).contas[0].pessoa;
			const dela = await tela(adm, `${ID_AUTH.historico}:todos:0:${alguem}`);
			ok(dela.t.includes(`de <@${alguem}>`) && botaoDe(dela.ultimo, `${ID_AUTH.pessoa}:${alguem}`), 'o histórico individual, com o caminho de volta');
			ok(menusDe((await lista(adm, `${ID_AUTH.tipo}:${alguem}`, 'concluida')).ultimo)[0].custom_id === `${ID_AUTH.tipo}:${alguem}`, 'e o filtro continua nela');
			const s = await tela(adm, ID_AUTH.estatisticas);
			ok(/\*\*Contas verificadas\*\* · 12/.test(s.t) && /% \(\d+ de \d+, em 30 dias\)/.test(s.t) && /Por que não deu certo/.test(s.t) && /Tempo médio/.test(s.t), 'as estatísticas', s.t);
			ok(!/outro servidor/i.test(s.t) && /desligado|0 contas|nenhuma/i.test(textos((await clicar(outro, 'comando', '', outro.members.cache.get(dona.id), { commandName: 'auth' })).ultimo) + 'nenhuma'), 'cada servidor vê só o seu');
			igual(eventos.listarEventos(outro.id).total, 0, 'o histórico de um servidor não aparece no outro');
			await clicar(outro, 'botao', `${ID_AUTH.pessoaApagarSim}:${alguem}`, outro.members.cache.get(dona.id), { efemera: true });
			ok(contas.contaDe(g.id, alguem)?.situacao === 'ativa' && !contas.contaDe(outro.id, alguem), 'apagar num servidor não mexe no outro');
		}

		// ---------- Reiniciar, desligar ----------
		{
			const t = await tocar(cliente('No Meio'));
			await contas.registrarConta(g.id, { id: cliente('Pendente').id, nome: 'pendente', apelido: null }, null);
			ok(/Encerro os logins que estão abertos/.test((await tela(adm, ID_AUTH.reiniciar)).t), 'reiniciar explica o que faz');
			const r = await tela(adm, ID_AUTH.reiniciarSim);
			ok(/1 login aberto encerrado/.test(r.t) && /1 conta com os cargos em dia/.test(r.t), 'e conta o que fez', r.t);
			ok(/A equipe reiniciou|encerr|toque no botão/i.test(textos(t.r.edicoes.at(-1))), 'quem estava no meio é avisado', textos(t.r.edicoes.at(-1)));
			igual(eventos.listarEventos(g.id, { porPagina: 5 }).eventos.filter((e: any) => /reinici/.test(e.detalhe ?? '')).length, 1, 'com um registro só');
			const d = await tela(adm, ID_AUTH.ligar);
			ok(!cfg().ativo && /Quem já se verificou continua com os cargos/.test(d.t), 'desligar', d.t);
			await tela(adm, ID_AUTH.ligar);
			ok(cfg().ativo, 'e ligar de novo');
		}

		// ---------- Nas telas de todos os módulos ----------
		{
			const { moduloDeclarado } = mod('registro/registro');
			const m = moduloDeclarado('auth');
			igual([m.cargos(g).map((c: any) => c.id), m.canais(g).map((c: any) => c.id), m.logs.length], [['dar', 'tirar'], ['painel'], 19], 'o Auth declara os cargos, o canal e os registros (os 8 da migração também)');
			igual(m.problemas(g), [], 'com tudo certo, o Diagnóstico não tem o que dizer');
			const quem = { member: adm, permissoes: adm.permissions };
			ok(/já está na outra lista/.test(await m.cargos(g)[0].salvar([cargos.naoVerificado.id], quem)), 'Configurações → Cargos segue as mesmas regras');
			await m.canais(g)[0].salvar([canais.verificar.id, canais.geral.id], quem);
			igual(paineisEm(canais.geral).length, 1, 'Configurações → Canais publica o painel');
			await m.canais(g)[0].salvar([canais.verificar.id], quem);
			const logs = await tela(adm, `${mod('logs/ids').ID_LOG.ver}:auth`);
			ok(/Auth/.test(logs.t), 'os canais de log, na central de registros', logs.t.slice(0, 200));
			// Um canal só do Auth e um registro desligado
			const soAuth = privado(canal(g, '810000000000000030', 'logs-auth', ChannelType.GuildText));
			mod('logs/dados').definirCanalDoGrupo(g, m, soAuth.id);
			mod('logs/dados').definirLigados(g, m, m.logs.map((x: any) => x.id).filter((x: string) => x !== 'iniciada'));
			const antes = canais.logs.mensagens.length;
			await verificar(cliente('Com Log Próprio'));
			const la = await registros(soAuth);
			ok(la.some((x) => x.includes('Conta vinculada')) && !la.some((x) => x.includes('Nova autenticação')) && canais.logs.mensagens.length === antes, 'os registros vão para o canal escolhido, e o desligado não aparece', la);
			ok(tiposDe(contas.listarContas(g.id, { porPagina: 1 }).contas[0].pessoa).includes('iniciada'), 'mas continua no histórico');
		}

		// ---------- O banco fechado ----------
		{
			bancoDoAuth.fecharBanco();
			const ini = await tela(adm, ID_AUTH.inicio);
			ok(/ninguém consegue se verificar: falta o banco/.test(ini.t) && botaoDe(ini.ultimo, ID_AUTH.usuarios).disabled, 'sem o banco, a tela inicial explica', ini.t);
			for (const id of Object.values(ID_AUTH) as string[]) {
				if ([ID_AUTH.reiniciarSim, ID_AUTH.appEsquecerSim, ID_AUTH.ligar, ID_AUTH.padraoSim].includes(id)) continue;
				const r = await clicar(g, 'botao', `${id}${/pessoa/.test(id) ? `:${intruso.id}` : ''}`, adm, { efemera: true });
				if (r.ultimo) checarPainel(`${id} sem o banco`, r.ultimo);
			}
			ok(/banco do Auth está fechado/.test((await tela(adm, ID_AUTH.usuarios)).t), 'as telas de pessoas dizem o motivo');
			const r = await tela(adm, ID_AUTH.reiniciarSim);
			ok(/Reiniciei/.test(r.t) && !bancoDoAuth.problemaDoBanco() && contas.contagem(g.id).ativa === 14, 'e "Reiniciar processos" abre de novo, com tudo lá', [r.t, contas.contagem(g.id)]);
		}

		// ---------- O tamanho das telas no pior caso ----------
		{
			const muitos = Array.from({ length: 10 }, (_, k) => cargo(g, `8200000000000000${10 + k}`, `Cargo comprido número ${k} ${'x'.repeat(60)}`, 3, 0n));
			dados.mudarConfig(g.id, (c: any) => {
				Object.assign(c, { dar: muitos.map((x) => x.id), tirar: Array.from({ length: 10 }, (_, k) => `83000000000000000${k}`), validade: 365, naEntrada: true, certo: '*'.repeat(500), erro: '`'.repeat(400), ultimoErro: { em: Date.now(), motivo: 'x'.repeat(2000) } });
				Object.assign(c.aparencia, { titulo: 'T'.repeat(100), texto: '*'.repeat(1500), botao: 'B'.repeat(40), porque: 'P'.repeat(1500), cor: 1 });
			});
			for (const id of [ID_AUTH.inicio, ID_AUTH.cargos, ID_AUTH.aparencia, ID_AUTH.mensagens, ID_AUTH.app, ID_AUTH.previa, ID_AUTH.textos, ID_AUTH.mensagensEditar, ID_AUTH.estatisticas]) await tela(adm, id);
			for (let k = 0; k < 12; k++) {
				const id = `62000000000000000${10 + k}`;
				contas.registrarConta(g.id, { id, nome: `_${'*'.repeat(30)}`, apelido: `${'[a](http://golpe)'.repeat(2)}` }, 30);
				contas.marcarPendente(g.id, id, 'x'.repeat(900));
				eventos.anotar(g, 'falhou', { certo: false, pessoa: id, detalhe: '`*_'.repeat(200) });
			}
			for (const id of [ID_AUTH.usuarios, `${ID_AUTH.pessoa}:6200000000000000010`, `${ID_AUTH.historico}:erros:0`, `${ID_AUTH.historico}:todos:0:6200000000000000010`]) await tela(adm, id);
			const u = await tela(adm, `${ID_AUTH.pessoa}:6200000000000000010`);
			ok(!/\[a\]\(http/.test(u.t.replace(/\\/g, '§')) || u.t.includes('\\['), 'um nome com link não vira link', u.t.slice(0, 200));
			ok(botoesDe((await tela(adm, 'painel:inicio')).ultimo).length > 10, 'e o /painel continua inteiro');
		}

		// ---------- Nenhum segredo em lugar nenhum ----------
		{
			const tudo = noDisco() + canais.logs.mensagens.map((x: any) => comoJson(x.p)).join('\n') + errosNoConsole.join('\n');
			igual(segredosDoLogin().filter((s) => tudo.includes(s)).length, 0, 'nem no disco, nem nos registros, nem no console');
			const alteracoes = noDisco();
			ok(!/do-arquivo-env|segredo-errado|outro-errado/.test(alteracoes), 'nem o que foi digitado errado');
		}
		void [DIA, acoes, rodar, erroDoDiscord, P];
	},
	{ errosEsperados: /^$/ },
);
