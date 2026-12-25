/* Logs de presentes: GIFT_CREATED e GIFT_REDEEMED viram uma mensagem cada um no canal privado, sem repetir e sem inventar. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, HORA, MINUTO, andar, cl, iso, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, botoesDe, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, igual, membro, novoId, ok } from './apoio/discord';

const D = require(`${SRC}/presentes/dados`), C = require(`${SRC}/presentes/canal`), S = require(`${SRC}/presentes/site`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');

let n = 0;
const LINK = 'https://loja.exemplo/presente/abc_DEF-123?t=s3gr3d0';
const criado = (presente: any = {}, mais: any = {}) => ({ id: `gft_${++n}`, versao: 1, tipo: 'GIFT_CREATED', criado_em: iso(), presente: { id: `gift_${n}`, produto: 'Nitro Gaming 1 mês', link: LINK, valor_centavos: 1990, criado_por: 'João *Adm*', criado_em: '2026-12-25T02:30:00.000Z', resgatado_em: null, ...presente }, cliente: null, ...mais });
const resgatado = (id: string, cliente: any = {}, presente: any = {}) => ({ id: `gft_${++n}`, versao: 1, tipo: 'GIFT_REDEEMED', criado_em: iso(), presente: { id, produto: 'Nitro Gaming 1 mês', link: LINK, valor_centavos: 1990, criado_por: null, criado_em: iso(), resgatado_em: '2026-12-26T01:05:00.000Z', ...presente }, cliente: { nome: 'Maria Souza', email: 'maria@exemplo.com', discord_id: '712345678901234567', ...cliente } });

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
	igual(temTudo(textos()[0], ['🎁 NOVO PRESENTE CRIADO', '📦 **Produto:** Nitro Gaming 1 mês', '🆔 **ID do presente:**', c1.presente.id, '🔗 **Link para resgate:**', LINK, '💰 **Valor:** R$ 19,90', '📅 **Data de criação:** 24/12/2026, 23:30', 'horário de Brasília', '👤 **Criado por:**', 'Presente criado com sucesso!']), [], 'a criação tem tudo o que o documento pede, em Brasília');
	ok(!/RESGATADO/.test(textos()[0]) && !textos()[0].includes('João *Adm*'), 'só a primeira log, e o nome não vira formatação');
	igual(botoesDe(m).map((b: any) => [b.label, b.url, b.style]), [['ABRIR PRESENTE', LINK, 5]], 'o botão abre o link original');
	checarPainel('Criado', m, { emojiDoUsuario: true });

	// ---------- Resgate ----------
	fila().push(resgatado(c1.presente.id));
	await rodar();
	igual(textos().length, 2, 'o resgate gera uma mensagem só');
	igual(temTudo(textos()[1], ['PRESENTE RESGATADO', 'Nitro Gaming 1 mês', c1.presente.id, '👤 **Cliente:** Maria Souza', '📧 **E-mail:**', 'maria@exemplo.com', '🪪 **Discord:** <@712345678901234567>', '📅 **Data do resgate:** 25/12/2026, 22:05', '🔗 **Link do presente:**', LINK, '🟢 **Presente resgatado com sucesso!**']), [], 'o resgate tem tudo o que o documento pede');
	ok(!/NOVO PRESENTE/.test(textos()[1]) && botoesDe(adm.mensagens[1].p ?? adm.mensagens[1]).length === 0, 'só a segunda log');
	igual((adm.mensagens[1].p ?? adm.mensagens[1]).allowedMentions, { parse: [] }, 'não chama o cliente para o canal');

	// ---------- Sem repetir ----------
	fila().push(c1, criado({ id: c1.presente.id }), resgatado(c1.presente.id));
	await rodar();
	igual([textos().length, fila().length], [2, 0], 'o mesmo aviso, e outro do mesmo presente: confirma e não repete');
	fila().push(resgatado('so_resgate'));
	await rodar();
	ok(textos().length === 3 && /so_resgate/.test(textos()[2]), 'resgate de um presente que não vi nascer: sai só ele');

	// ---------- Sem inventar ----------
	fila().push(criado({ valor_centavos: null, criado_por: null }), resgatado('sem_dados', { nome: null, email: null, discord_id: null }, { link: null }), resgatado('sem_cliente', {}, {}));
	fila().at(-1)!.cliente = null;
	await rodar();
	const [semOpcionais, semDados, semCliente] = textos().slice(3);
	ok(!/Valor|Criado por/.test(semOpcionais) && !/undefined|null/.test(semOpcionais), 'sem valor nem criador: as linhas não aparecem');
	ok([semDados, semCliente].every((t) => /Cliente:\*\* o site não informou/.test(t) && /E-mail:\*\* o site não informou/.test(t) && !/Discord:/.test(t)) && /Link do presente:\*\* o site não informou/.test(semDados), 'sem os dados do cliente: diz que o site não informou');
	fila().push(criado({ valor_centavos: 0 }));
	await rodar();
	ok(/R\$ 0,00/.test(textos().at(-1)!), 'valor zero é um valor');

	// ---------- Recusas ----------
	const antes = textos().length;
	const ruins: [string, any][] = [
		['formato', { id: 'r1', tipo: 'GIFT_CREATED' }], ['formato', criado({}, { cliente: 'Maria' })],
		['tipo_invalido', criado({}, { tipo: 'GIFT_EXPIRED' })], ['tipo_invalido', criado({}, { tipo: 'toString' })],
		['presente_invalido', criado({ id: 'a b' })], ['presente_invalido', criado({ produto: ' ' })],
		['link_invalido', criado({ link: null })], ['link_invalido', criado({ link: 'javascript:alert(1)' })], ['link_invalido', criado({ link: 'http://loja.exemplo/x' })], ['link_invalido', resgatado('r', {}, { link: 'x' })],
		['data_invalida', criado({ criado_em: null })], ['data_invalida', resgatado('r', {}, { resgatado_em: 'ontem' })], ['data_invalida', criado({ criado_em: new Date(Date.now() + 3 * DIA).toISOString() })],
		['valor_invalido', criado({ valor_centavos: '19,90' })], ['valor_invalido', criado({ valor_centavos: -1 })],
		['discord_invalido', resgatado('r', { discord_id: '@maria' })],
	];
	fila().push(...ruins.map((r) => r[1]), criado());
	await rodar();
	igual(site.recusadosDe.presentes.map((r) => r.motivo), ruins.map((r) => r[0]), 'recusa com o motivo do contrato');
	igual([textos().length - antes, fila().length], [1, 0], 'os recusados não seguram os certos');

	// ---------- Segredos ----------
	const geral = await registrado();
	ok(/Avisos do site recusados/.test(geral) && !/s3gr3d0|maria@|Maria/.test(geral), 'o registro geral sabe das recusas, sem link nem cliente');

	// ---------- Canal com problema ----------
	const total = textos().length;
	const daVista = adm.permissionsFor;
	adm.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
	const espera = resgatado('espera_1');
	fila().push(espera);
	await rodar();
	igual([textos().length, D.filaDe(G.id).length, fila().length], [total, 1, 0], 'canal aberto a todos: não posta, e guarda');
	ok(!/s3gr3d0|maria@exemplo/.test(JSON.stringify(banco.lerModulo(G.id, 'presentes_dados', () => ({})))), 'o que espera fica cifrado no disco');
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
