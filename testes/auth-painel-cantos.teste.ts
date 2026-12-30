/* O painel do Auth: o que quase nunca acontece. Os avisos, o login do Discord, os cargos, os canais, os números e as pessoas, um por um. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { botaoDe, botoesDe, campoDoModal, canal, checarModal, checarPainel, clicar, client, comoJson, conferir, erroDoDiscord, idsDe, igual, membro, menusDe, ok, textos } from './apoio/discord';
import { WORKER, oauth, portal } from './apoio/auth';
import { ADM, HORA, andar, bancoDoAuth as b, canais, cargos, cliente, contas, dados, equipe, eventos, g, mod, montar, outro } from './apoio/auth-mundo';

const { ID_AUTH, ID_VERIF } = mod('auth/ids');
const { adm, dona, dono, liberado } = equipe;
const paineis = mod('auth/paineis');
const eu = client.user.id;
const cfg = () => dados.lerConfig(g.id);
const mudar = (f: (c: any) => unknown) => dados.mudarConfig(g.id, (c: any) => void f(c));
async function tela(quem: any, id: string, op: any = {}, tipo: any = 'botao') {
	const r = await clicar(g, tipo, id, quem, { efemera: true, ...op });
	if (r.ultimo) checarPainel(id, r.ultimo);
	if (r.modal) checarModal(id, r.modal);
	return { ...r, t: textos(r.ultimo) };
}
const lista = (quem: any, id: string, ...values: string[]) => tela(quem, id, { values }, 'lista');
const menuDeCargos = (quem: any, id: string, ...values: string[]) => tela(quem, id, { values }, 'cargos');
const enviar = (quem: any, id: string, campos: any) => tela(quem, id, { campos }, 'modal');
const ultimoEvento = (tipo: string) => eventos.listarEventos(g.id, { tipo, porPagina: 1 }).eventos[0];
const paineisEm = (c: any) => c.mensagens.filter((m: any) => comoJson(m.p).includes(ID_VERIF.comecar));
const verificada = (nome: string, servidor = g, id = cliente(nome).id) => {
	contas.registrarConta(servidor.id, { id, nome: nome.toLowerCase(), apelido: nome }, null);
	return id;
};
/** Enquanto `fazer` roda, `objeto[nome]` é outra coisa. */
async function trocado<T>(objeto: any, nome: string, valor: unknown, fazer: () => Promise<T>): Promise<T> {
	const antes = Object.getOwnPropertyDescriptor(objeto, nome)!;
	Object.defineProperty(objeto, nome, { value: valor, configurable: true, writable: true, enumerable: antes.enumerable });
	try {
		return await fazer();
	} finally {
		Object.defineProperty(objeto, nome, antes);
	}
}

conferir(
	'os cantos do painel do Auth',
	async () => {
		await montar({ pronto: false });
		mod('emojis').marcarTemaEscolhido();
		mod('registro/registro').carregarRegistro();
		const avisosDe = (t: string) => t.split('\n').filter((l) => l.startsWith(`-# ${mod('emojis').icone('aviso')}`));
		const inicio = async (quem: any = adm) => (await tela(quem, ID_AUTH.inicio)).t;
		const noPainel = async () => textos((await clicar(g, 'comando', '', adm, { commandName: 'painel' })).ultimo);
		const { resumoDoAuth } = mod('auth/painel');
		const { problemasDoAuth } = mod('auth/ajustes');

		// ---------- A tela inicial ----------
		{
			const antes = await inicio();
			ok(avisosDe(antes).some((l) => /falta o Client Secret/.test(l)), 'antes de ligar, a tela já diz o que falta', antes);
			igual([resumoDoAuth(g), problemasDoAuth(g)], ['desligado', []], 'desligado: sem alarme no resumo nem no Diagnóstico');
			mudar((c) => (c.ativo = true));
			igual(resumoDoAuth(g), 'ligado, mas ninguém consegue se verificar', 'ligado sem o login pronto: o resumo avisa');
			ok(/ninguém consegue se verificar/.test(await noPainel()), 'e o /painel também');
			ok(problemasDoAuth(g).some((x: string) => /falta o Client Secret/.test(x)) && problemasDoAuth(g).some((x: string) => /nenhum canal/.test(x)), 'com os motivos no Diagnóstico', problemasDoAuth(g));

			dados.guardarSegredo(portal.clientSecret);
			mudar((c) => (c.ultimoErro = { em: Date.now(), motivo: 'o **Discord** não respondeu' }));
			const comErro = avisosDe(await inicio()).find((l) => l.includes('Discord'));
			ok(comErro?.includes('\\*\\*Discord\\*\\*') && /<t:\d+:R>/.test(comErro), 'o último erro aparece, com a hora e sem virar formatação', comErro);
			verificada('Uma Pendente');
			igual(resumoDoAuth(g), 'ligado · 1 conta verificada', 'com o login pronto, o resumo conta as contas');
			ok(problemasDoAuth(g).includes('1 conta espera os cargos') && /1 esperando cargo/.test(await inicio()), 'quem espera um cargo aparece', problemasDoAuth(g));
			verificada('Outra Pendente');
			ok(problemasDoAuth(g).includes('2 contas esperam os cargos'), 'no plural também');
			ok(/em nenhum canal ainda/.test(await inicio()), 'sem painel publicado, a tela diz');
			mudar((c) => Object.assign(c, { ultimoErro: null, ativo: false }));
		}

		// ---------- O login do Discord ----------
		{
			const m = await tela(dono, ID_AUTH.appEditar);
			ok(!campoDoModal(m.modal, 'segredo') && !comoJson(m.modal).includes(portal.clientSecret), 'com um segredo guardado, o formulário não mostra qual é');
			ok(/continuar com o que já está guardado/.test(comoJson(m.modal)), 'e diz que vazio não muda nada');
			await enviar(dono, ID_AUTH.appSalvar, { id: eu, segredo: '' });
			igual([dados.lerAplicativo().clientId, dados.credenciais(eu).segredo === portal.clientSecret], [null, true], 'o Client ID do próprio bot não fica gravado: se o bot mudar, ele muda junto');
			igual(ultimoEvento('admin').detalhe, 'trocou o Client ID do login', 'o registro diz o que foi trocado');
			ok(dados.lerAplicativo().conferido?.problema === null, 'e o par foi conferido');

			oauth.fora = true;
			const semResposta = await enviar(dono, ID_AUTH.appSalvar, { id: '', segredo: portal.clientSecret });
			oauth.fora = false;
			ok(dados.lerAplicativo().conferido === null && /nenhuma ainda/.test(semResposta.t), 'guardado com o Discord fora do ar: não fica como conferido', semResposta.t);

			// O segredo que não abre mais (a chave do cofre mudou)
			dados.mudarAplicativo((d: any) => (d.segredo = 'v1.lixo.que-nao-abre'));
			const ilegivel = await tela(adm, ID_AUTH.app);
			ok(/não consigo mais abrir: cole de novo/.test(ilegivel.t), 'um segredo que não abre mais: a tela diz para colar de novo', ilegivel.t);
			ok(botaoDe(ilegivel.ultimo, ID_AUTH.appEsquecer).disabled, 'e quem não é o dono do bot não apaga');
			ok(!botaoDe((await tela(dono, ID_AUTH.app)).ultimo, ID_AUTH.appEsquecer).disabled, 'o dono apaga');

			// Só o dono apaga, mesmo forçando o clique
			dados.guardarSegredo(portal.clientSecret);
			await tela(adm, ID_AUTH.appEsquecerSim);
			igual(dados.credenciais(eu)?.segredo, portal.clientSecret, 'forçar o clique de apagar não apaga nada');
			await tela(dono, ID_AUTH.appEsquecerSim);
			igual([dados.credenciais(eu), ultimoEvento('admin').detalhe], [null, 'apagou o Client Secret do login'], 'o dono apaga, com registro');
			dados.guardarSegredo(portal.clientSecret);

			await enviar(dono, ID_AUTH.appRetornoSalvar, { endereco: 'https://login.sualoja.com.br' });
			igual(ultimoEvento('admin').detalhe, 'trocou o endereço de retorno do login', 'trocar o endereço também fica registrado');
			await enviar(dono, ID_AUTH.appRetornoSalvar, { endereco: '' });

			// Testar
			const nome = g.name;
			g.name = 'Loja de Nome Novo';
			const certo = await tela(adm, ID_AUTH.appTestar);
			ok(/Tudo pronto/.test(certo.t) && /Loja de Nome Novo/.test(await (await fetch(`${WORKER}/auth/contingencia`)).text()), 'testar leva o nome de agora para as páginas');
			g.name = nome;
			await tela(adm, ID_AUTH.appTestar);
			const doPortal = portal.retornos.splice(0);
			ok(!/Tudo pronto/.test((await tela(adm, ID_AUTH.appTestar)).t), 'faltando uma parte, não diz que está tudo pronto');
			portal.retornos.push(...doPortal);
			// O aplicativo de outro bot: não dá para ver o portal dele
			const OUTRO_APP = '700000000000000077', deSempre = portal.clientId;
			portal.clientId = OUTRO_APP;
			await enviar(dono, ID_AUTH.appSalvar, { id: OUTRO_APP, segredo: '' });
			const deOutro = await tela(adm, ID_AUTH.appTestar);
			igual(dados.lerAplicativo().clientId, OUTRO_APP, 'dá para usar outro aplicativo');
			ok(/não consigo ver o portal deste aplicativo/.test(deOutro.t) && !/está no portal do Discord/.test(deOutro.t), 'e testar diz o que precisa ser conferido à mão', deOutro.t);
			ok(botoesDe(deOutro.ultimo).some((x) => x.url?.includes(OUTRO_APP)), 'com o atalho do portal dele');
			portal.clientId = deSempre;
			await enviar(dono, ID_AUTH.appSalvar, { id: '', segredo: '' });
			igual(dados.lerAplicativo().clientId, null, 'vazio volta ao aplicativo do bot');
		}

		// ---------- Ligar ----------
		{
			mudar((c) => (c.ultimoErro = { em: Date.now(), motivo: 'de antes' }));
			await tela(adm, ID_AUTH.ligar);
			igual([cfg().ativo, cfg().ultimoErro], [true, null], 'ligar limpa o erro antigo');
			igual([ultimoEvento('config').detalhe, ultimoEvento('config').por], ['verificação ligada', adm.id], 'e fica no histórico, com quem ligou');
		}

		// ---------- Cargos ----------
		{
			const quantos = () => g.roles.cache.size;
			cargos.verificado.name = 'Cliente Verificado';
			const havia = quantos();
			ok(/Gerenciar cargos/.test((await tela(liberado, ID_AUTH.criarCargo)).t) && quantos() === havia, 'quem não mexe em cargos no Discord não cria nenhum por aqui');
			cargos.deBot.name = 'Verificado';
			let pedido: any;
			const criar = g.roles.create;
			await trocado(g.roles, 'create', async (o: any) => criar((pedido = o)), () => tela(dona, ID_AUTH.criarCargo));
			const [novo] = cfg().dar;
			ok(novo !== cargos.deBot.id && g.roles.cache.get(novo)?.name === 'Verificado' && quantos() === havia + 1, 'o "Verificado" de uma integração não serve: cria outro', cfg().dar);
			igual(pedido.permissions, [], 'o cargo nasce sem nenhuma permissão, e não com as de @everyone');
			g.roles.cache.delete(novo);
			mudar((c) => (c.dar = []));
			const falhou = await trocado(g.roles, 'create', async () => { throw erroDoDiscord(50013, 403); }, () => tela(dona, ID_AUTH.criarCargo));
			ok(/Não consegui criar o cargo/.test(falhou.t) && !cfg().dar.length, 'se o Discord não deixar, explica', falhou.t);
			cargos.deBot.name = 'Integração';
			cargos.verificado.name = 'Verificado';

			// Um cargo escolhido antes que mudou depois não trava a escolha dos outros
			await menuDeCargos(adm, ID_AUTH.dar, cargos.verificado.id);
			igual(ultimoEvento('config').detalhe, 'cargos de quem se verifica', 'a escolha fica no histórico');
			const semPoder = cargos.verificado.permissions;
			cargos.verificado.permissions = cargos.perigoso.permissions;
			const r = await menuDeCargos(adm, ID_AUTH.dar, cargos.verificado.id, cargos.vip.id);
			igual(cfg().dar, [cargos.verificado.id, cargos.vip.id], 'o que já estava escolhido não impede de escolher outro');
			ok(/Salvei, mas .*permissões de moderação/.test(r.t), 'mas a tela avisa que ele não vai para ninguém', r.t);
			cargos.verificado.permissions = semPoder;
			await menuDeCargos(adm, ID_AUTH.dar, cargos.verificado.id);

			// A validade vale para quem já está verificado
			const id = verificada('Sem Prazo');
			const v = await lista(adm, ID_AUTH.validade, '30');
			const { vale_ate: ate, ultima } = contas.contaDe(g.id, id);
			ok(ate > ultima && /Já vale para quem está verificado/.test(v.t), 'a validade alcança as contas de antes', v.t);
			await lista(adm, ID_AUTH.validade, '0');
			igual(contas.contaDe(g.id, id).vale_ate, null, 'e tirar a validade também');
		}

		// ---------- O painel nos canais ----------
		{
			const cheios = Array.from({ length: 6 }, (_, k) => canal(g, `81000000000000006${k}`, `cheio-${k}`, ChannelType.GuildText));
			const ids = cheios.map((c) => c.id);
			// Dois pedidos ao mesmo tempo
			await paineis.publicarPainel(g, ids[0]);
			igual([await paineis.refazerPaineis(g), paineisEm(cheios[0])[0].editada ?? 0], [0, 0], 'um painel que acabou de ser publicado não precisa ser refeito');
			await paineis.tirarPainel(g, ids[0]);
			await Promise.all([paineis.publicarPainel(g, ids[0]), paineis.publicarPainel(g, ids[0])]);
			igual([paineisEm(cheios[0]).length, cfg().paineis.length], [1, 1], 'dois cliques ao mesmo tempo publicam um painel só');
			await paineis.publicarPainel(g, ids[1]);
			igual([paineisEm(cheios[1])[0].p.allowedMentions, paineis.mensagemDoPainel(g).allowedMentions], [{ parse: [] }, { parse: [] }], 'o painel não marca ninguém, nem no canal nem na prévia');
			const r = await mod('auth/ajustes').definirCanais(g, ids, adm.id);
			ok(/Dá para ter até 5 painéis/.test(r) && cfg().paineis.length === 5 && !paineisEm(cheios[5]).length, 'o sexto painel é recusado', r);
			await mod('auth/ajustes').definirCanais(g, ids.slice(0, 2), adm.id);
			igual(cfg().paineis.map((p: any) => p.canalId), ids.slice(0, 2), 'e tirar libera o lugar');

			// O Discord não deixou editar
			const [um, dois] = cheios;
			um.falharEdicao = erroDoDiscord(50013, 403);
			const naoDeu = await tela(adm, ID_AUTH.atualizar);
			ok(/Painéis atualizados, mas não consegui atualizar o painel em/.test(naoDeu.t), 'se um canal recusar a mudança, a tela diz qual', naoDeu.t);
			igual(paineisEm(um).length, 1, 'e eu não mando outra mensagem no lugar');
			delete um.falharEdicao;
			await tela(adm, ID_AUTH.atualizar);
			igual(paineisEm(um)[0].p.attachments, [], 'atualizar tira a imagem que estava lá antes');

			// Imagem em arquivo pede outra permissão
			const arquivo = '0f0f0f0f-1111-4222-8333-444444444444.png';
			fs.writeFileSync(path.join(process.env.DATA_DIR!, 'imagens', arquivo), 'png');
			dois.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All & ~(P.AttachFiles | P.Administrator));
			igual(paineis.faltaNoCanal(g, dois.id), null, 'sem imagem, dá para mandar sem poder anexar');
			mudar((c) => (c.aparencia.imagem = { arquivo, nome: 'banner.png' }));
			ok(/Anexar arquivos/.test(paineis.faltaNoCanal(g, dois.id)), 'com um arquivo, falta a permissão de anexar', paineis.faltaNoCanal(g, dois.id));
			igual(paineis.faltaNoCanal(g, um.id), null, 'e no canal em que posso, nada falta');
			await tela(adm, ID_AUTH.atualizar);
			igual(paineisEm(um)[0].p.files.map((f: any) => f.name), ['verificacao.png'], 'o arquivo vai junto');
			mudar((c) => (c.aparencia.imagem = null));

			// Só o que a equipe escolheu aparece no painel
			const painelLimpo = paineis.mensagemDoPainel(g);
			ok(textos(painelLimpo).startsWith(`## ${cfg().aparencia.titulo}\n`) && painelLimpo.components[0].toJSON().accent_color === undefined, 'o título vem sem ícone, e a mensagem sem linha do lado', textos(painelLimpo));
			igual(idsDe(painelLimpo), [ID_VERIF.comecar, ID_VERIF.porque], 'com os dois botões da verificação');

			// O bot foi atualizado: o painel que estava no canal ganha o jeito novo
			await tela(adm, ID_AUTH.atualizar);
			const edicoes = () => cheios.slice(0, 2).map((c) => paineisEm(c)[0]?.editada ?? 0);
			let [e1, e2] = edicoes();
			igual([await paineis.refazerPaineis(g), edicoes()], [0, [e1, e2]], 'se ele já está igual, eu não mexo');
			mudar((c) => (c.aparencia.titulo = 'Verifique a sua conta'));
			dois.falharEdicao = erroDoDiscord(50013, 403);
			await tela(adm, ID_AUTH.atualizar);
			delete dois.falharEdicao;
			[e1, e2] = edicoes();
			igual([await paineis.refazerPaineis(g), edicoes()], [2, [e1 + 1, e2 + 1]], 'o que um canal recusou pela tela é refeito quando eu ligar de novo');
			mudar((c) => (c.aparencia.titulo = 'Verifique-se'));
			await tela(adm, ID_AUTH.atualizar);
			[e1, e2] = edicoes();
			igual([await paineis.refazerPaineis(g), edicoes()], [0, [e1, e2]], 'e, se deu certo pela tela, não há nada a refazer');
			mudar((c) => (c.visual = null));
			igual([await paineis.refazerPaineis(g), edicoes()], [2, [e1 + 1, e2 + 1]], 'um painel de antes da atualização é refeito, em cada canal');
			igual([await paineis.refazerPaineis(g), edicoes()], [0, [e1 + 1, e2 + 1]], 'uma vez só');
			mudar((c) => (c.aparencia.titulo = 'Outro título'));
			dois.falharEdicao = erroDoDiscord(50013, 403);
			igual([await paineis.refazerPaineis(g), edicoes()], [1, [e1 + 2, e2 + 1]], 'se um canal recusar, o outro muda');
			delete dois.falharEdicao;
			igual([await paineis.refazerPaineis(g), edicoes()[1]], [2, e2 + 2], 'e na próxima vez eu tento de novo');
			mudar((c) => (c.aparencia.titulo = 'Os ícones mudaram de cor'));
			[e1, e2] = edicoes();
			igual([await mod('tema/mensagens').atualizarMensagensComNovosIcones(client), edicoes()], [2, [e1 + 1, e2 + 1]], 'trocar a cor dos ícones também refaz os painéis');
			const [guardada] = dois.mensagens.splice(0);
			mudar((c) => (c.visual = null));
			igual([await paineis.refazerPaineis(g), paineisEm(dois).length], [1, 0], 'um painel que a equipe apagou do canal não volta sozinho');
			dois.mensagens.push(guardada);
			await tela(adm, ID_AUTH.atualizar);

			// Depois de restaurar um backup
			const ficou = paineisEm(um)[0].id;
			const voltar = async () => (await mod('permanentes/restaurar').restaurarMensagens(g, { por: null })).paineis;
			igual(await voltar(), 0, 'os painéis que continuam lá não são mandados de novo');
			igual(paineisEm(um).map((m: any) => m.id), [ficou], 'a mensagem é a mesma');
			dois.mensagens.length = 0;
			igual([await voltar(), paineisEm(dois).length], [1, 1], 'só o que sumiu volta');

			// O canal foi apagado
			g.channels.cache.delete(dois.id);
			igual(paineis.paineisNoAr(g), [um.id], 'um painel sem canal não conta');
			igual([await paineis.atualizarPaineis(g), cfg().paineis.map((p: any) => p.canalId)], [[], [um.id]], 'e sai da lista ao atualizar');
			g.channels.cache.delete(um.id);
			ok(/em nenhum canal ainda/.test(await inicio()) && problemasDoAuth(g).some((x: string) => /nenhum canal/.test(x)), 'sem nenhum canal, a tela e o Diagnóstico dizem');
			await paineis.atualizarPaineis(g);
			for (const c of cheios) g.channels.cache.delete(c.id);

			// Pedir a autorização do servidor reserva não mexe no painel do canal: o botão fica nas respostas que só a pessoa vê
			await paineis.publicarPainel(g, canais.verificar.id);
			const { mudarReserva } = mod('auth/migracao/dados');
			mudarReserva(g.id, (x: any) => (x.pedir = true));
			await paineis.atualizarPaineis(g);
			igual(idsDe(paineisEm(canais.verificar)[0].p), [ID_VERIF.comecar, ID_VERIF.porque], 'mesmo pedindo a autorização, o painel do canal só tem os botões da verificação');
			mudarReserva(g.id, (x: any) => (x.pedir = false));
		}

		// ---------- Reiniciar os processos ----------
		{
			const deOutro = verificada('Do Outro', outro);
			const daqui = contas.quantasPendentes(g.id);
			canais.verificar.mensagens.length = 0;
			mudar((c) => (c.ultimoErro = { em: Date.now(), motivo: 'de antes' }));
			const r = await tela(adm, ID_AUTH.reiniciarSim);
			ok(daqui > 0 && contas.quantasPendentes(g.id) === 0, 'reiniciar acerta os cargos que faltavam', r.t);
			igual(contas.quantasPendentes(outro.id), 1, 'sem mexer no outro servidor');
			igual([paineisEm(canais.verificar).length, cfg().ultimoErro], [1, null], 'o painel que sumiu volta, e o erro antigo sai da tela');
			ok(contas.contaDe(outro.id, deOutro).pendente !== null, 'a conta do outro servidor continua esperando a vez dela');

			// O painel não atualizou, e o site está fora: tudo aparece
			canais.verificar.falharEdicao = erroDoDiscord(50013, 403);
			ok(/Não consegui atualizar o painel em/.test((await tela(adm, ID_AUTH.reiniciarSim)).t), 'o que não deu certo aparece junto');
			delete canais.verificar.falharEdicao;

			// O banco não abre
			b.fecharBanco();
			const semSqlite = await trocado(process, 'getBuiltinModule', () => undefined, () => tela(adm, ID_AUTH.reiniciarSim));
			ok(/O banco do Auth continua fechado/.test(semSqlite.t) && !/Reiniciei/.test(semSqlite.t), 'se o banco não abrir, diz o motivo e não que deu certo', semSqlite.t);
			igual(resumoDoAuth(g), 'ligado, mas ninguém consegue se verificar', 'e o resumo também avisa');
			ok(/Reiniciei/.test((await tela(adm, ID_AUTH.reiniciarSim)).t), 'depois ele abre pelo mesmo botão');
		}

		// ---------- Os números ----------
		{
			b.rodar('DELETE FROM sessoes');
			const agora = Date.now();
			['concluida', 'concluida', 'concluida', 'falhou'].forEach((situacao, k) => b.rodar('INSERT INTO sessoes (id, guild, pessoa, situacao, criada, ate, fim) VALUES (?, ?, ?, ?, ?, ?, ?)', `numero-${k}`, g.id, `p${k}`, situacao, agora - 60_000, agora, agora - 30_000));
			eventos.anotar(g, 'falhou', { certo: false, pessoa: adm.id, detalhe: 'um **motivo** com [link](https://golpe.example)' });
			const s = await tela(adm, ID_AUTH.estatisticas);
			ok(/75% \(3 de 4, em 30 dias\)/.test(s.t) && /30 segundos/.test(s.t), 'a conta de quem começou e terminou', s.t);
			ok(s.t.includes('um \\*\\*motivo\\*\\* com \\[link]('), 'um motivo com formatação aparece como texto', s.t);
			b.rodar('DELETE FROM sessoes');
			ok(/ninguém começou nos últimos 30 dias/.test((await tela(adm, ID_AUTH.estatisticas)).t), 'sem ninguém, não divide por zero');
		}

		// ---------- As pessoas ----------
		{
			// Quem cuida deste servidor, mas é só mais um no outro
			membro(outro, ADM, []);
			dados.mudarConfig(outro.id, (x: any) => void (x.ativo = true));
			const gina = verificada('Gina');
			verificada('Gina', outro, gina);
			ok(!/Também verificada em/.test((await tela(adm, `${ID_AUTH.pessoa}:${gina}`)).t), 'quem é só membro do outro servidor não fica sabendo que a pessoa está lá');
			const daDona = (await tela(dona, `${ID_AUTH.pessoa}:${gina}`)).t.split('\n').find((l: string) => l.includes('Também verificada em'));
			ok(daDona?.includes('Outro Servidor') && !daDona.includes(g.name), 'a dona dos dois vê o outro, e só ele', daDona);

			// Um ID inventado no botão
			for (const acao of [ID_AUTH.pessoa, ID_AUTH.pessoaCargos, ID_AUTH.pessoaSair, ID_AUTH.pessoaSairSim, ID_AUTH.pessoaApagar, ID_AUTH.pessoaApagarSim]) for (const x of ['abc', '1', '@everyone']) ok(!(await tela(adm, `${acao}:${x}`)).ultimo, `${acao}: um ID inventado (${x}) não abre nada`);

			// Buscar
			const porId = await enviar(adm, ID_AUTH.buscarSalvar, { texto: ` ${gina} ` });
			ok(/Última verificação/.test(porId.t) && !/busca:/.test(porId.t), 'buscar pelo ID abre direto a conta', porId.t);
			const naoExiste = await enviar(adm, ID_AUTH.buscarSalvar, { texto: '600000000000009999' });
			ok(/Não achei ninguém/.test(naoExiste.t), 'um ID que não se verificou cai na busca', naoExiste.t);
			await enviar(adm, ID_AUTH.buscarSalvar, { texto: 'gina' });
			ok(/1 conta/.test((await tela(adm, `${ID_AUTH.usuarios}:todas:0`)).t), 'a busca fica enquanto a pessoa mexe na lista');
			const doComeco = await tela(adm, ID_AUTH.usuarios);
			ok(!/busca:/.test(doComeco.t) && !botaoDe(doComeco.ultimo, ID_AUTH.limparBusca), 'e some quando ela entra de novo pelo painel', doComeco.t);

			// Voltar cai na página em que a pessoa estava
			for (let k = 0; k < 14; k++) {
				verificada(`Fulano ${k}`);
				andar(HORA);
			}
			const longe = await tela(adm, `${ID_AUTH.usuarios}:todas:999`);
			ok(/página 2 de 2/.test(longe.t), 'uma página que não existe mais mostra a última', longe.t);
			const ficha = await lista(adm, ID_AUTH.escolher, gina);
			ok(botaoDe(ficha.ultimo, `${ID_AUTH.usuarios}:todas:1`), 'e "Voltar" sabe qual é', idsDe(ficha.ultimo));

			// Um nome que tenta virar formatação
			const formatado = cliente('Formatado').id;
			contas.registrarConta(g.id, { id: formatado, nome: 'formatado', apelido: '**Dono** [aqui](https://golpe.example)' }, null);
			const l = await tela(adm, ID_AUTH.usuarios);
			ok(l.t.includes('\\*\\*Dono\\*\\*') && l.t.includes('\\[aqui]('), 'na lista, o nome é só texto', l.t);
		}

		// ---------- O histórico ----------
		{
			const total = eventos.listarEventos(g.id).total;
			for (const lixo of ['lixo', 'constructor', '__proto__']) ok((await tela(adm, `${ID_AUTH.historico}:${lixo}:0`)).t.includes(`${total} acontecimentos`), `um filtro inventado (${lixo}) mostra tudo`);
			const erros = await tela(adm, `${ID_AUTH.historico}:erros:0`);
			ok(erros.t.includes('\\*\\*motivo\\*\\*') && erros.t.includes('\\[link]('), 'o detalhe de um acontecimento é só texto', erros.t);
			igual(menusDe(erros.ultimo)[0].options.find((o: any) => o.default)?.value, 'erros', 'e o menu mostra o filtro escolhido');
		}

		// ---------- Quem perde o cargo com o painel aberto ----------
		{
			const alvo = verificada('Alvo da Equipe');
			ok(/Desvincular esta conta\?/.test((await tela(liberado, `${ID_AUTH.pessoaSair}:${alvo}`)).t), 'com o cargo do Auth, a pessoa chega até a confirmação');
			igual((await tela(liberado, ID_AUTH.textos)).modal !== undefined, true, 'e abre o formulário');
			await liberado.roles.remove(cargos.liberado);
			const antes = JSON.stringify([cfg(), eventos.listarEventos(g.id).total]);
			const cliques: [string, Promise<any>][] = [
				['a confirmação que já estava na tela', tela(liberado, `${ID_AUTH.pessoaSairSim}:${alvo}`)],
				['apagar os dados', tela(liberado, `${ID_AUTH.pessoaApagarSim}:${alvo}`)],
				['o formulário que já estava aberto', enviar(liberado, ID_AUTH.textosSalvar, { titulo: 'Trocado', texto: 'Trocado', botao: 'Trocado', porque: '' })],
				['uma lista', lista(liberado, ID_AUTH.validade, '30')],
				['a escolha de cargos', menuDeCargos(liberado, ID_AUTH.dar, cargos.vip)],
				['ligar e desligar', tela(liberado, ID_AUTH.ligar)],
				['exportar', tela(liberado, ID_AUTH.exportar)],
			];
			for (const [oQue, x] of cliques) ok(/Você não tem permissão para usar o Auth/.test((await x).t), `sem o cargo, nada feito: ${oQue}`, (await x).t);
			igual([JSON.stringify([cfg(), eventos.listarEventos(g.id).total]), contas.contaDe(g.id, alvo)?.situacao], [antes, 'ativa'], 'e nada mudou');
			await liberado.roles.add(cargos.liberado);
			await tela(liberado, `${ID_AUTH.pessoaSairSim}:${alvo}`);
			igual(contas.contaDe(g.id, alvo)?.situacao, 'desvinculada', 'com o cargo de volta, a mesma confirmação funciona');
		}

		// ---------- O banco que estragou, e a tela cheia de avisos ----------
		{
			await paineis.tirarPainel(g, canais.verificar.id);
			contas.marcarPendente(g.id, contas.listarContas(g.id).contas[0].pessoa, 'falta o cargo');
			dados.mudarAplicativo((d: any) => Object.assign(d, { segredo: 'v1.lixo.que-nao-abre', conferido: { em: Date.now(), problema: 'o Discord recusou' } }));
			mudar((c) => Object.assign(c, { ativo: true, ultimoErro: { em: Date.now(), motivo: 'o sexto aviso' } }));
			b.fecharBanco();
			fs.writeFileSync(path.join(process.env.DATA_DIR!, 'auth.db'), 'isto não é um banco');
			const avisar = console.warn;
			console.warn = () => {};
			b.abrirBanco();
			console.warn = avisar;
			const quem = contas.listarContas(g.id).contas[0]?.pessoa ?? verificada('Depois do Estrago');
			contas.marcarPendente(g.id, quem, 'falta o cargo');
			const t = await inicio();
			igual(avisosDe(t).length, 5, 'com muitos avisos, a tela mostra os cinco primeiros');
			ok(/ninguém consegue se verificar/.test(avisosDe(t)[0]), 'o mais importante primeiro', avisosDe(t));
			dados.guardarSegredo(portal.clientSecret);
			mudar((c) => (c.ultimoErro = null));
			const estragou = avisosDe(await inicio()).find((l) => /estragou/.test(l));
			ok(/voltei para a cópia de \d{4}-\d\d-\d\d/.test(estragou ?? ''), 'e o banco que estragou aparece, com a cópia usada', estragou);
		}
	},
	{ errosEsperados: /^$/ },
);
