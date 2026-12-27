/* Logs de presentes: GIFT_CREATED e GIFT_REDEEMED viram uma mensagem cada um no canal privado, sem repetir e sem inventar. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, HORA, MINUTO, andar, cl, iso, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, botoesDe, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, igual, membro, novoId, ok } from './apoio/discord';

const D = require(`${SRC}/presentes/dados`), C = require(`${SRC}/presentes/canal`), S = require(`${SRC}/presentes/site`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');

let n = 0;
const LINK = 'https://loja.exemplo/presente?g=abc_DEF-123&s=s3gr3d0';
const LONGO = `https://loja.exemplo/presente?g=${'aZ_9-'.repeat(430)}&s=s3gr3d0`;
const doPresente = (mais: any = {}) => ({ id: `prs_${n}`, codigo: 'RDN-Z85J4DUL', produto: 'Hades', produto_id: 'prod_1', opcao_id: null, valor_centavos: 2099, moeda: 'BRL', link: LINK, criado_em: '2026-12-25T02:30:00.000Z', de: 'João', para: 'Pedro', ...mais });
const criado = (presente: any = {}, mais: any = {}) => ({ id: `gft_${++n}`, versao: 1, tipo: 'GIFT_CREATED', criado_em: iso(), presente: doPresente(presente), criador: { nome: 'João *da* Silva', discord_id: '123456789012345678' }, pedido: { id: 'ord_K3x9' }, resgate: null, ...mais });
const resgatado = (id: string, resgate: any = {}, presente: any = {}) => ({ ...criado({ id, ...presente }), tipo: 'GIFT_REDEEMED', resgate: { em: '2026-12-26T01:05:00.000Z', identificado: true, nome: 'Pedro Souza', email: 'pedro@exemplo.com', discord_id: '223456789012345678', ...resgate } });

conferir('logs de presentes', async () => {
	const G = criarServidor('770000000000000042', 'Rei dos Nitros', DONO);
	const cAdm = cargo(G, novoId(), 'Administração', 4, 0n), cLog = cargo(G, novoId(), 'Vê presentes', 3, 0n);
	const chefe = membro(G, novoId(), [cAdm]), sup = membro(G, novoId(), []);
	const permissoes = require(`${SRC}/permissoes`);
	permissoes.salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	permissoes.salvarCargosDaFuncao(G.id, 'presentes', [cLog.id]);
	const registro = require(`${SRC}/registro/registro`);
	registro.carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n'));
	const rodar = async (ms = MINUTO + 1000) => (andar(ms), await C.rodadaDosPresentes(client));
	const fila = () => site.avisosDe.presentes;
	const noCanal: any[] = [];

	// ---------- Desligado, permissão e ligar ----------
	const c1 = criado();
	fila().push(c1);
	await rodar();
	igual([quantas('presentes/eventos/pegar'), fila().length], [0, 1], 'vem desligado: não busca, e o aviso espera no site');
	ok(!/LOGS DE PRESENTES/.test((await cl(G, 'botao', 'prs:inicio', sup)).texto), 'só quem cuida dos presentes abre o painel');
	checarPainel('Presentes', (await cl(G, 'botao', 'prs:inicio', chefe)).ultimo, { emojiDoUsuario: true });
	const criar = G.channels.create;
	G.channels.create = async (o: any) => (noCanal.push(o), podeTudo(await criar(o)));
	let x = await cl(G, 'botao', 'prs:ligar', chefe);
	checarPainel('Ligado', x.ultimo, { emojiDoUsuario: true });
	const novo = noCanal.find((o) => o.name === '🎁・logs-presentes');
	const regra = (id: string) => novo.permissionOverwrites.find((o: any) => o.id === id);
	ok(novo && regra(G.roles.everyone.id).deny.includes(P.ViewChannel) && regra(cAdm.id).allow.includes(P.ViewChannel), 'cria 🎁・logs-presentes, fechado para todos e aberto para os administradores');
	ok(regra(cLog.id).allow.includes(P.ViewChannel) && !regra(cLog.id).allow.includes(P.SendMessages), 'o cargo liberado para os presentes vê, só para ler');
	const adm = G.channels.cache.get(D.lerConfig(G.id).canalId);
	const textos = (): string[] => adm.mensagens.map((m: any) => comoJson(m.p ?? m));

	// ---------- Criação ----------
	igual([textos().length, fila().length], [1, 0], 'a criação gera uma mensagem só, e o aviso é confirmado');
	const m = adm.mensagens[0].p ?? adm.mensagens[0];
	const temTudo = (t: string, partes: string[]) => partes.filter((p) => !t.includes(p));
	igual(temTudo(textos()[0], ['🎁 NOVO PRESENTE CRIADO', '📦 **Produto:** Hades', '🆔 **ID do presente:**', c1.presente.id, 'RDN-Z85J4DUL', 'de João para Pedro', 'ord_K3x9', '<@123456789012345678>', '🔗 **Link para resgate:**', LINK, '💰 **Valor:** R$ 20,99', '📅 **Data de criação:** 24/12/2026, 23:30', 'horário de Brasília', '👤 **Criado por:**', 'Presente criado com sucesso!']), [], 'a criação tem tudo o que o documento pede, em Brasília');
	ok(!/RESGATADO/.test(textos()[0]) && !textos()[0].includes('João *da* Silva'), 'só a primeira log, e o nome não vira formatação');
	igual(botoesDe(m).map((b: any) => [b.label, b.url, b.style]), [['ABRIR PRESENTE', `${LINK}&equipe=1`, 5]], 'o botão abre o presente sem marcar como aberto');
	checarPainel('Criado', m, { emojiDoUsuario: true });

	// ---------- Resgate ----------
	fila().push(resgatado(c1.presente.id));
	await rodar();
	igual(textos().length, 2, 'o resgate gera uma mensagem só');
	igual(temTudo(textos()[1], ['PRESENTE RESGATADO', 'Hades', c1.presente.id, '👤 **Cliente:** Pedro Souza', '📧 **E-mail:**', 'pedro@exemplo.com', '🪪 **Discord:** <@223456789012345678>', '📅 **Data do resgate:** 25/12/2026, 22:05', '🔗 **Link do presente:**', LINK, '🟢 **Presente resgatado com sucesso!**']), [], 'o resgate tem tudo o que o documento pede');
	ok(!/NOVO PRESENTE/.test(textos()[1]) && botoesDe(adm.mensagens[1].p ?? adm.mensagens[1]).length === 0, 'só a segunda log');
	igual((adm.mensagens[1].p ?? adm.mensagens[1]).allowedMentions, { parse: [] }, 'não chama o cliente para o canal');

	// ---------- Sem repetir ----------
	fila().push(c1, criado({ id: c1.presente.id }), resgatado(c1.presente.id));
	await rodar();
	igual([textos().length, fila().length], [2, 0], 'o mesmo aviso, e outro do mesmo presente: confirma e não repete');
	fila().push({ ...resgatado('so_resgate'), fila: 'outra', novidade: 1 });
	await rodar();
	ok(textos().length === 3 && /so_resgate/.test(textos()[2]), 'resgate de um presente que não vi nascer: sai só ele, e um campo a mais no aviso não muda nada');

	// ---------- Sem inventar ----------
	const nada = { nome: null, email: null, discord_id: null };
	fila().push(
		criado({ valor_centavos: null, codigo: null, de: null, para: null, link: null }, { criador: { nome: null, discord_id: null }, pedido: null }),
		resgatado('so_cartao', { identificado: false, nome: 'Pedro', email: 'nao@confirmado.com', discord_id: '333456789012345678' }),
		resgatado('sem_dados', nada, { link: null }),
		{ ...resgatado('sem_nome', { ...nada, identificado: false }), criador: null },
	);
	await rodar();
	const [semOpcionais, soCartao, semDados, semNome] = textos().slice(3);
	ok(!/Valor|Criado por|Cartão|Pedido|Código|ABRIR/.test(semOpcionais) && /Link para resgate:\*\*\\?n?\s*o site não informou/.test(semOpcionais) && !/undefined|null/.test(semOpcionais), 'sem os opcionais: as linhas e o botão não aparecem', semOpcionais);
	ok(/Pedro \(nome do cartão, não confirmado\)/.test(soCartao) && /abriu sem entrar na conta do site/.test(soCartao) && !/nao@confirmado|333456789012345678/.test(soCartao), 'sem conta conectada: o nome é só o do cartão, e nada mais');
	igual(S.lerAviso(resgatado('x', { identificado: false, nome: 'Pedro' })).cliente, { identificado: false, nome: 'Pedro', email: null, discord: null }, 'e o que não é confirmado nem é guardado');
	ok(/Cliente:\*\* o site não informou/.test(semDados) && /E-mail:\*\* o site não informou/.test(semDados) && !/Discord:/.test(semDados), 'conectada, mas sem dados: diz que o site não informou');
	ok(/Cliente:\*\* o site não informou/.test(semNome), 'sem nem o nome do cartão');

	// ---------- Link comprido ----------
	const longo = criado({ link: LONGO, produto: 'Jogo https://outro.exemplo/x' });
	fila().push(longo);
	await rodar();
	const msgLonga = adm.mensagens.at(-1);
	ok(textos().at(-1)!.includes(LONGO), 'o link comprido sai inteiro');
	checarPainel('Link comprido', msgLonga.p ?? msgLonga, { emojiDoUsuario: true });
	const bLongo = botoesDe(msgLonga.p ?? msgLonga)[0];
	igual([bLongo.label, bLongo.url, bLongo.custom_id], ['ABRIR PRESENTE', undefined, 'prs:abrir'], 'comprido demais para um botão de link');
	x = await cl(G, 'botao', 'prs:abrir', chefe, { mensagem: msgLonga });
	ok(x.texto.includes(`${LONGO}&equipe=1`) && !x.texto.includes('outro.exemplo') && (Number(x.respostas[0].flags) & 64) !== 0, 'o botão mostra o link da equipe só para quem clicou');
	ok(!(await cl(G, 'botao', 'prs:abrir', sup, { mensagem: msgLonga })).texto.includes('s3gr3d0'), 'quem não cuida dos presentes não recebe o link');
	igual([C.linkDaEquipe('https://a.b/x'), C.linkDaEquipe('https://a.b/x?g=1#z')], ['https://a.b/x?equipe=1', 'https://a.b/x?g=1&equipe=1#z'], 'o resto do link não muda');
	const cheio = 'W*'.repeat(100);
	checarPainel('Tudo no limite', C.mensagemDoPresente({ ...S.lerAviso(resgatado('p'.repeat(60), { nome: cheio.slice(0, 100), email: `${'e'.repeat(110)}@x.com` }, { link: `https://a.b/?g=${'a'.repeat(2280)}`, produto: cheio, codigo: 'c'.repeat(40), de: cheio, para: cheio })), pedido: 'o'.repeat(60) }).completa, { emojiDoUsuario: true });
	fila().push(criado({ valor_centavos: 0 }));
	await rodar();
	ok(/R\$ 0,00/.test(textos().at(-1)!), 'valor zero é um valor');

	// ---------- Recusas ----------
	const antes = textos().length;
	const ruins: [string, any][] = [
		['formato', { id: 'r1', tipo: 'GIFT_CREATED' }], ['formato', criado({}, { criador: 'João' })], ['formato', { ...resgatado('r'), resgate: null }],
		['tipo_invalido', criado({}, { tipo: 'GIFT_EXPIRED' })], ['tipo_invalido', criado({}, { tipo: 'toString' })],
		['presente_invalido', criado({ id: 'a b' })], ['presente_invalido', criado({ produto: ' ' })],
		['link_invalido', criado({ link: 'javascript:alert(1)' })], ['link_invalido', criado({ link: 'http://loja.exemplo/x' })], ['link_invalido', criado({ link: `https://a.b/${'x'.repeat(2300)}` })], ['link_invalido', resgatado('r', {}, { link: 'x' })],
		['data_invalida', criado({ criado_em: null })], ['data_invalida', resgatado('r', { em: 'ontem' })], ['data_invalida', criado({ criado_em: new Date(Date.now() + 3 * DIA).toISOString() })],
		['valor_invalido', criado({ valor_centavos: '19,90' })], ['valor_invalido', criado({ valor_centavos: -1 })], ['valor_invalido', criado({ moeda: 'reais' })],
		['discord_invalido', resgatado('r', { discord_id: '@pedro' })], ['discord_invalido', criado({}, { criador: { nome: 'x', discord_id: '12' } })],
	];
	fila().push(...ruins.map((r) => r[1]), criado());
	await rodar();
	igual(site.recusadosDe.presentes.map((r) => r.motivo), ruins.map((r) => r[0]), 'recusa com o motivo do contrato');
	igual([textos().length - antes, fila().length], [1, 0], 'os recusados não seguram os certos');

	// ---------- Segredos ----------
	const geral = await registrado();
	ok(/Avisos do site recusados/.test(geral) && !/s3gr3d0|pedro@|Pedro/.test(geral), 'o registro geral sabe das recusas, sem link nem cliente');

	// ---------- Canal com problema ----------
	const total = textos().length;
	const daVista = adm.permissionsFor;
	adm.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
	const espera = resgatado('espera_1');
	fila().push(espera);
	await rodar();
	igual([textos().length, D.filaDe(G.id).length, fila().length], [total, 1, 0], 'canal aberto a todos: não posta, e guarda');
	ok(!/s3gr3d0|pedro@exemplo/.test(JSON.stringify(banco.lerModulo(G.id, 'presentes_dados', () => ({})))), 'o que espera fica cifrado no disco');
	ok(/todo mundo do servidor vê esse canal/.test((await cl(G, 'botao', 'prs:inicio', chefe)).texto), 'o painel explica');
	ok(/Canal dos presentes/.test(JSON.stringify(registro.moduloDeclarado('presentes').problemas(G))) && /todo mundo do servidor/.test(await registrado()), 'e o Diagnóstico e o registro também');
	adm.permissionsFor = daVista;
	const mandar = adm.send;
	adm.send = async () => { throw erroDoDiscord(50001, 403); };
	await rodar(HORA);
	igual([textos().length, D.filaDe(G.id).length], [total, 1], 'o Discord recusou: continua na fila');
	// A mensagem sai, mas a resposta do Discord se perde
	adm.send = async (p: any) => { await mandar.call(adm, p); throw new TypeError('fetch failed'); };
	await rodar(HORA);
	igual([textos().length, D.filaDe(G.id).length], [total + 1, 1], 'a resposta se perdeu: não sei se chegou');
	adm.send = mandar;
	// Reinício no meio
	C.pararPresentes();
	andar(HORA);
	C.iniciarPresentes(client);
	await esperar(30);
	C.pararPresentes();
	igual([textos().length, D.filaDe(G.id).length, D.lerConfig(G.id).erroDoCanal], [total + 1, 0, null], 'depois do reinício acha a que já tinha saído e não repete');

	// ---------- Disco e site ----------
	const escrever = fs.writeFileSync;
	fila().push(criado({ id: 'disco_1' }));
	(fs as any).writeFileSync = (arq: any, ...r: any[]) => {
		if (path.basename(String(arq)).startsWith('dados')) throw Object.assign(new Error('x'), { code: 'ENOSPC' });
		return (escrever as any)(arq, ...r);
	};
	await rodar();
	igual([fila().length, textos().length], [1, total + 1], 'disco cheio: não confirma nem posta');
	(fs as any).writeFileSync = escrever;
	banco.salvarModulo(G.id, 'teste', { ok: 1 });
	await rodar(HORA);
	igual([fila().length, textos().filter((t) => t.includes('disco_1')).length], [0, 1], 'com espaço de novo, sai uma vez só');
	site.fora = true;
	await rodar();
	ok(/Presentes do site/.test(JSON.stringify(registro.moduloDeclarado('presentes').problemas(G))) && /não respondeu/.test(await registrado()), 'site fora: registra a falha de comunicação');
	site.fora = false;
	await rodar(HORA);
	ok(/O site voltou a responder/.test(await registrado()), 'e a volta');
	site.segredoErrado = true;
	await rodar();
	ok(/recusou o segredo/.test((await cl(G, 'botao', 'prs:inicio', chefe)).texto), 'assinatura recusada aparece no painel');
	site.segredoErrado = false;
	site.semFila = 'presentes';
	await rodar(HORA);
	ok(/o site ainda não manda os presentes/.test((await cl(G, 'botao', 'prs:inicio', chefe)).texto), 'site antigo: diz isso em vez de erro');
	site.semFila = '';
	await rodar(11 * MINUTO);
	ok(!S.estadoDoSite().semRota, 'volta sozinho quando o site ganha as rotas');

	// ---------- Muitos, teste e desligar ----------
	const ja = textos().length;
	for (let k = 0; k < 23; k++) fila().push(criado());
	await rodar();
	igual([textos().length - ja, fila().length], [23, 0], 'mais de 10 avisos: lê em partes, na ordem');
	await cl(G, 'botao', 'prs:testar', chefe);
	const exemplos = textos().slice(-2);
	ok(exemplos.every((t) => /só um teste do painel/.test(t)) && /NOVO PRESENTE/.test(exemplos[0]) && /RESGATADO/.test(exemplos[1]) && D.quantosRegistrados(G.id) > 0, 'o teste manda as duas, marcadas como teste');
	x = await cl(G, 'canais', 'prs:canal', chefe, { values: [] });
	ok(/Tirei o canal/.test(x.texto) && D.lerConfig(G.id).canalId === null, 'tirar o canal');
	fila().push(criado({ id: 'sem_canal' }));
	await rodar();
	await cl(G, 'botao', 'prs:criarcanal', chefe);
	igual(D.lerConfig(G.id).canalId, adm.id, 'criar o canal usa o que já existe com esse nome');
	await rodar();
	ok(/sem_canal/.test(textos().at(-1)!), 'o que esperava sai no canal');
	await cl(G, 'botao', 'prs:ligar', chefe);
	const buscas = quantas('presentes/eventos/pegar');
	await rodar(HORA);
	igual(quantas('presentes/eventos/pegar'), buscas, 'desligado: não busca');

	// ---------- As Configurações, com tudo ----------
	checarPainel('Configurações', require(`${SRC}/painel/configuracoes`).painelConfiguracoes(chefe, chefe.permissions), { emojiDoUsuario: true });
}, { errosEsperados: /Não consegui gravar os dados/ });
