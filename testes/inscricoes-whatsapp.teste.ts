/* Lista de espera pelo WhatsApp: o aviso no canal, "produto voltou", os botões da equipe e o número que não pode vazar. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, HORA, andar, cl, inscrever, inscreverNoWhatsapp, linkDaConversa, podeTudo, quantas, saiuDaLista, site, voltouNoWhatsapp } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, dms, erroDoDiscord, esperar, foraDoAr, idsDe, igual, membro, novoId, ok } from './apoio/discord';

let ins = require(`${SRC}/restock/inscricoes`), reg = require(`${SRC}/restock/inscricoes-dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { formatarNumero, lerWhatsapp, linkDaConversa: conferirLink, mascararNumero } = require(`${SRC}/restock/whatsapp`);
ins.ritmo.pausa = 0;
const rodar = () => ins.rodadaDasInscricoes(client);
const ANA = '+5511912345678', BIA = '+5521998765432', CAIO = '+5531987651234', DUDA = '+5541976543210', EVA = '+5551965432109', LIA = '+5561954321098';
const TODOS = [ANA, BIA, CAIO, DUDA, EVA, LIA];
/** O número de qualquer jeito que ele possa aparecer. */
const temNumero = (t: string, n: string) => [n.slice(1), n.slice(3), formatarNumero(n), formatarNumero(n).slice(9)].some((x) => t.includes(x));

// Tudo o que o bot escreve no console
let noConsole = '';
for (const k of ['log', 'warn', 'error', 'info'] as const) {
	const antes = console[k];
	console[k] = (...a: any[]) => {
		noConsole += `${a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(' ')}\n`;
		antes(...a);
	};
}

conferir('lista de espera pelo WhatsApp', async () => {
	// ---------- O número e o link ----------
	igual([formatarNumero(ANA), mascararNumero(ANA)], ['+55 (11) 91234-5678', '+55 (11) 9••••-5678'], 'o número do Brasil');
	igual([formatarNumero('+14155550123'), mascararNumero('+14155550123')], ['+14155550123', '+••••0123'], 'o de fora');
	igual(conferirLink(linkDaConversa(ANA), ANA), linkDaConversa(ANA), 'o link do site com a mensagem pronta');
	for (const ruim of [null, 'x', 'https://golpe.com/5511912345678', 'http://wa.me/5511912345678', linkDaConversa(BIA), 'https://wa.me.golpe.com/5511912345678', 'https://a@wa.me/5511912345678', `https://wa.me/5511912345678?text=${'a'.repeat(600)}`])
		igual(conferirLink(ruim, ANA), 'https://wa.me/5511912345678', `não serve: ${String(ruim).slice(0, 40)}`);
	igual(lerWhatsapp({ numero: '11 91234', autorizado: 'true', situacao: 'x', link_conversa: linkDaConversa(ANA) }), { numero: null, mascarado: null, autorizado: false, situacao: null, link: null }, 'o que veio torto não vale');

	const G = criarServidor('770000000000000013', 'Rei dos Nitros', DONO);
	const cAdm = cargo(G, novoId(), 'Administração', 4, 0n), cConf = cargo(G, novoId(), 'Restock', 3, 0n);
	const chefe = membro(G, novoId(), [cAdm]), conf = membro(G, novoId(), [cConf]);
	const permissoes = require(`${SRC}/permissoes`);
	permissoes.salvarCargosDaFuncao(G.id, 'restock', [cConf.id]);
	permissoes.salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText)), adms = podeTudo(canal(G, novoId(), 'lista-de-espera', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m)).join('\n'));
	const chegou = () => adms.mensagens.length;
	const tela = (k = -1) => comoJson(adms.mensagens.at(k).p);
	const comMarca = (marca: string) => adms.mensagens.filter((m: any) => comoJson(m.p).includes(marca));
	const clicar = async (id: string, quem: any = chefe, op: any = {}) => cl(G, 'botao', id, quem, { channelId: adms.id, ...op });
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);

	// ---------- Só diz que sabe tratar o WhatsApp com o canal pronto ----------
	const ana = inscreverNoWhatsapp(ANA, { criada_em: new Date(Date.now() - 5 * HORA).toISOString() });
	await rodar();
	igual([site.pedidas.at(-1)!.dados.whatsapp, site.eventosDeInscricao.length, reg.verInscricao(ana)], [undefined, 1, undefined], 'sem canal, não oferece: o site segura');
	let x = await cl(G, 'botao', 'rst:inscricoes', conf);
	ok(/Sem o canal, o site não oferece a inscrição pelo WhatsApp/.test(x.texto), 'e o painel diz', x.texto);
	await cl(G, 'canais', 'rst:inscanal', conf, { values: [adms.id] });
	await rodar();
	igual(site.pedidas.find((p) => p.dados.whatsapp === true)?.dados, { limite: 50, whatsapp: true }, 'com o canal, diz que sabe');

	// ---------- O aviso ----------
	igual([chegou(), dms.length, site.eventosDeInscricao.length], [1, 0, 0], 'um aviso, só no canal, e confirmado');
	let t = tela();
	for (const s of ['NOVA INSCRIÇÃO NA LISTA DE ESPERA', '📱 WHATSAPP', '+55 (11) 91234-5678', '**Autorização:** Confirmada', 'Inscrição pelo WhatsApp']) ok(t.includes(s), `traz: ${s}`, t);
	ok(!/Sem conta do Discord|E-mail/.test(t), 'sem o alerta do Discord nem linha vazia de e-mail', t);
	const abrir = (p: any) => comoJson(p).includes('Abrir WhatsApp') && idsDe(p).find((u: string) => u.startsWith('https://wa.me/'));
	igual([abrir(adms.mensagens.at(-1).p), idsDe(adms.mensagens.at(-1).p).length], ['https://wa.me/5511912345678', 5], 'com o botão Abrir WhatsApp');
	checarPainel('Aviso pelo WhatsApp', adms.mensagens.at(-1).p, { emojiDoUsuario: true });
	const doDiscord = inscrever(novoId());
	await rodar();
	ok(!/WHATSAPP|Autorização/.test(tela()) && /E-mail/.test(tela()), 'a inscrição do Discord continua igual');
	const semAutorizar = inscreverNoWhatsapp(EVA, { whatsapp: { autorizado: false } });
	await rodar();
	ok(/não confirmada: não chame/.test(tela()), 'sem autorização: diz para não chamar');
	igual([abrir(adms.mensagens.at(-1).p), abrir((await clicar(`lde:cliente:${semAutorizar}`)).ultimo)], [false, false], 'e não tem o botão');
	x = await clicar(`lde:cliente:${ana}`);
	igual(abrir(x.ultimo), 'https://wa.me/5511912345678', 'Ver cliente também tem o botão');
	checarPainel('Cliente do WhatsApp', x.ultimo, { emojiDoUsuario: true });
	ok(x.texto.includes('+55 (11) 91234-5678') && /Confirmada/.test(x.texto) && /esperando o produto/.test(x.texto) && !/Sem conta/.test(x.texto), 'Ver cliente', x.texto);
	x = await clicar(`lde:lista:${ana}:0`);
	checarPainel('Lista com WhatsApp', x.ultimo, { emojiDoUsuario: true });
	ok(x.texto.includes('📱 +55 (11) 91234-5678') && /3 pessoas esperando/.test(x.texto), 'Ver lista de espera', x.texto);
	const repetida = inscreverNoWhatsapp(ANA);
	const n0 = chegou();
	await rodar();
	igual([chegou(), reg.verInscricao(repetida).aviso], [n0, 'repetida'], 'o mesmo número no mesmo produto não avisa de novo');
	saiuDaLista(repetida);

	// ---------- O produto voltou ----------
	const ev1 = voltouNoWhatsapp(ana);
	await rodar();
	await rodar();
	igual([comMarca(ev1).length, chegou()], [1, n0 + 1], 'uma mensagem por evento');
	t = tela();
	for (const s of ['PRODUTO VOLTOU: AVISAR NO WHATSAPP', 'Nitro Gaming', '+55 (11) 91234-5678', ':R>', 'Abrir conversa', 'Já avisei', 'Número sem WhatsApp']) ok(t.includes(s), `traz: ${s}`, t);
	ok(t.includes(linkDaConversa(ANA)), 'o botão abre a conversa com a mensagem pronta');
	igual(adms.mensagens.at(-1).p.allowedMentions, { parse: [] }, 'sem marcar ninguém');
	checarPainel('Produto voltou', adms.mensagens.at(-1).p, { emojiDoUsuario: true });
	x = await cl(G, 'botao', 'rst:inscricoes', conf);
	ok(/Para chamar no WhatsApp\*\* · 1/.test(x.texto), 'o painel conta quem falta chamar', x.texto);
	const ev2 = voltouNoWhatsapp(ana);
	await rodar();
	igual(comMarca(ev2).length, 1, 'outro evento da mesma inscrição posta de novo');
	await rodar();
	ok(/voltou de novo/.test(comoJson(comMarca(ev1)[0].p)) && !idsDe(comMarca(ev1)[0].p).length && !temNumero(comoJson(comMarca(ev1)[0].p), ANA), 'e o anterior fecha, para ninguém chamar duas vezes');
	voltouNoWhatsapp(semAutorizar);
	const n1 = chegou();
	await rodar();
	igual([chegou(), site.eventosDeInscricao.length], [n1, 0], 'sem autorização, nunca pede para chamar');
	ok(/não confirmou a autorização/.test(await registrado()), 'e registra o motivo');

	// ---------- Os botões ----------
	for (const id of [`lde:avisei:${ev2}`, `lde:semwpp:${ev2}`]) ok(/só dos administradores/.test((await clicar(id, conf)).texto), `${id.split(':')[1]}: só administradores`);
	igual(quantas('restock/whatsapp/resultado'), 0, 'e nada foi ao site');
	site.fora = true;
	ok(/não deu certo/i.test((await clicar(`lde:avisei:${ev2}`)).texto) && idsDe(comMarca(ev2)[0].p).length === 3, 'site fora: diz, e os botões ficam');
	site.fora = false;
	x = await clicar(`lde:avisei:${ev2}`);
	ok(/Marquei como avisado/.test(x.texto), 'Já avisei', x.texto);
	igual(site.pedidas.at(-1)!.dados, { id: ana, ok: true, atendente: { id: chefe.id, nome: chefe.user.username } }, 'o site sabe quem avisou');
	t = comoJson(comMarca(ev2)[0].p);
	ok(t.includes(`Cliente avisado** por <@${chefe.id}>`) && !idsDe(comMarca(ev2)[0].p).length && !t.includes('wa.me'), 'a mensagem fica como avisada, sem botões', t);
	checarPainel('Avisado', comMarca(ev2)[0].p, { emojiDoUsuario: true });
	ok(comMarca(ana).every((m: any) => !temNumero(comoJson(m.p), ANA) && comoJson(m.p).includes('+55 (11) 9••••-5678')), 'o aviso da inscrição esconde o número');
	ok(!abrir(comMarca(ana)[0].p), 'e perde o botão');
	igual([reg.verInscricao(ana).whatsapp.numero, reg.verChamada(ev2).link], [null, null], 'e ele some do disco');
	ok(/Esta inscrição já foi encerrada/.test((await clicar(`lde:avisei:${ev2}`)).texto), 'de novo: já foi encerrada');
	await rodar();
	ok(comoJson(comMarca(ev2)[0].p).includes('Cliente avisado'), 'o ENCERRADA do site não troca quem avisou');
	ok(!temNumero((await clicar(`lde:cliente:${ana}`)).texto, ANA), 'Ver cliente também não mostra mais o número');

	const bia = inscreverNoWhatsapp(BIA), ev3 = voltouNoWhatsapp(bia);
	await rodar();
	igual([comMarca(ev3).length, comMarca(bia).length], [1, 1], 'inscrição e volta juntas');
	site.esgotado = true;
	ok(/Esgotou de novo\. A pessoa voltou a esperar/.test((await clicar(`lde:avisei:${ev3}`)).texto) && /Esgotou de novo/.test(comoJson(comMarca(ev3)[0].p)), '409 esgotado');
	ok(reg.verInscricao(bia).ativa && temNumero(comoJson(comMarca(bia)[0].p), BIA), 'e a inscrição continua valendo');
	site.esgotado = false;
	const ev4 = voltouNoWhatsapp(bia);
	await rodar();
	x = await clicar(`lde:semwpp:${ev4}`);
	igual([site.pedidas.at(-1)!.dados.ok, site.pedidas.at(-1)!.dados.motivo], [false, 'sem_whatsapp'], 'Número sem WhatsApp');
	ok(/Número sem WhatsApp\*\*, conferido por/.test(comoJson(comMarca(ev4)[0].p)), 'e a mensagem mostra');
	const inscricao = site.inscricoes.get(bia)!;
	site.inscricoes.delete(bia);
	ok(/Inscrição não encontrada/.test((await clicar(`lde:avisei:${ev4}`)).texto) && /Inscrição não encontrada/.test((await clicar('lde:avisei:iev_nada')).texto), '404');
	site.inscricoes.set(bia, inscricao);
	await rodar();

	// ---------- Saiu da lista ----------
	const caio = inscreverNoWhatsapp(CAIO), ev5 = voltouNoWhatsapp(caio);
	await rodar();
	saiuDaLista(caio);
	adms.falharEdicao = foraDoAr();
	await rodar();
	igual(reg.verInscricao(caio).whatsapp.numero, null, 'encerrada: o número some do disco na hora');
	ok(temNumero(comoJson(comMarca(caio)[0].p), CAIO), 'o Discord falhou: a mensagem ainda está com o número');
	adms.falharEdicao = undefined;
	andar(HORA);
	await rodar();
	ok([caio, ev5].every((m) => !temNumero(comoJson(comMarca(m)[0].p), CAIO) && /Inscrição encerrada/.test(comoJson(comMarca(m)[0].p))), 'tenta de novo e esconde nas duas');
	const duda = inscreverNoWhatsapp(DUDA), ev6 = voltouNoWhatsapp(duda);
	await rodar();
	x = await clicar(`lde:remover:${duda}`);
	ok(/WhatsApp \+55 \(41\)/.test(x.texto), 'remover mostra quem é', x.texto);
	await clicar(`lde:tirar:${duda}`);
	ok(!site.inscricoes.get(duda)!.ativa && [duda, ev6].every((m) => /Removida da lista/.test(comoJson(comMarca(m)[0].p)) && !temNumero(comoJson(comMarca(m)[0].p), DUDA)), 'Remover da lista vale para o WhatsApp');
	const n2 = chegou(), ligeira = inscreverNoWhatsapp(DUDA), ev7 = voltouNoWhatsapp(ligeira);
	saiuDaLista(ligeira);
	await rodar();
	igual([comMarca(ev7).length, chegou() - n2, temNumero(tela(), DUDA)], [0, 1, false], 'saiu antes do aviso: não pede para chamar, e o número nem aparece');

	const lia = inscreverNoWhatsapp(LIA);
	await rodar();
	const evA = voltouNoWhatsapp(lia);
	site.quebradas.add('restock/inscricoes/confirmar');
	await rodar();
	site.quebradas.clear();
	await rodar();
	igual([comMarca(evA).length, site.eventosDeInscricao.length], [1, 0], 'o site mandou o mesmo evento duas vezes: uma mensagem só');
	saiuDaLista(lia);
	ok(/já foi encerrada/.test((await clicar(`lde:avisei:${evA}`)).texto) && /Inscrição encerrada/.test(comoJson(comMarca(evA)[0].p)) && !temNumero(comoJson(comMarca(lia)[0].p), LIA), '409 encerrada: as mensagens fecham sem esperar o evento');
	await rodar();
	const nilo = inscreverNoWhatsapp(LIA);
	await rodar();
	const evB = voltouNoWhatsapp(nilo);
	await clicar(`lde:tirar:${nilo}`);
	await rodar();
	igual([comMarca(evB).length, reg.verChamada(evB), site.eventosDeInscricao.length], [0, undefined, 0], 'removida por aqui: o evento atrasado não pede para chamar');

	// ---------- Desligar não segura quem precisa ser chamado ----------
	await cl(G, 'botao', 'rst:insligar', conf);
	const quieta = inscreverNoWhatsapp(DUDA);
	await rodar();
	const ev8 = voltouNoWhatsapp(quieta);
	await rodar();
	igual([comMarca(quieta).length, comMarca(ev8).length], [0, 1], 'desligado: sem o aviso da inscrição, mas pede para chamar');
	await cl(G, 'botao', 'rst:insligar', conf);

	// ---------- Os números do site ----------
	site.saudeDoWhatsapp = { esperando: 41, para_avisar: 7, avisados: 95 };
	x = await cl(G, 'botao', 'rst:atualizar', conf);
	ok(/Esperando\*\* · 12\b/.test(x.texto) && /41 esperando · 7 para avisar · 95 avisados/.test(x.texto), 'os do WhatsApp não se misturam com os do Discord', x.texto);

	// ---------- Reiniciar no meio ----------
	const eva = inscreverNoWhatsapp(BIA);
	await rodar();
	const ev9 = voltouNoWhatsapp(eva);
	const mandar = adms.send;
	adms.send = async (p: any) => {
		adms.send = mandar;
		await mandar(p);
		throw foraDoAr();
	};
	await rodar();
	igual([reg.verChamada(ev9).aviso, comMarca(ev9).length], ['mandando', 1], 'chegou, mas a resposta se perdeu');
	const ev10 = voltouNoWhatsapp(quieta);
	site.quebradas.add('restock/inscricoes/confirmar');
	await rodar();
	banco.salvarPendencias();
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8');
	ok(disco.includes(eva) && TODOS.every((n) => !temNumero(disco, n)), 'no disco, o número e o link ficam cifrados');
	ins.pararInscricoes();
	for (const k of Object.keys(require.cache)) if (k.startsWith(path.resolve(SRC))) delete require.cache[k];
	ins = require(`${SRC}/restock/inscricoes`);
	reg = require(`${SRC}/restock/inscricoes-dados`);
	ins.ritmo.pausa = 0;
	site.quebradas.clear();
	await rodar();
	await rodar();
	igual([comMarca(ev9).length, comMarca(ev10).length, reg.verChamada(ev9).aviso, reg.verChamada(ev10).aviso, site.eventosDeInscricao.length], [1, 1, 'enviado', 'enviado', 0], 'o bot novo não repete nem perde');
	adms.falharEnvio = erroDoDiscord(50013, 403);
	inscreverNoWhatsapp(CAIO);
	await rodar();
	adms.falharEnvio = undefined;

	// ---------- O número não vaza ----------
	const tudo = `${noConsole}\n${await registrado()}`;
	ok(TODOS.every((n) => !temNumero(tudo, n)) && !tudo.includes('wa.me'), 'nenhum número no console nem no canal de registros');
	igual(dms.length, 0, 'nem em DM');
	andar(91 * 24 * HORA);
	reg.limparInscricoes();
	ok(!reg.verInscricao(ana) && !reg.verChamada(ev2) && reg.verChamada(ev9) && reg.verInscricao(doDiscord), 'as encerradas saem depois de 90 dias; as abertas ficam');
}, { errosEsperados: /Unknown|fetch failed|Lista de espera:|Inscrições|Missing/ });
