/* Olho de Deus: vigia o bot, junta os problemas em ocorrências sem repetir, audita de hora em hora, religa o que é seguro e recebe os avisos do site. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ChannelType, HORA, MINUTO, andar, cl, iso, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, botoesDe, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, errosNoConsole, esperar, fetchDeVerdade, igual, membro, novoId, ok } from './apoio/discord';

const D = require(`${SRC}/olho/dados`), C = require(`${SRC}/olho/canal`), M = require(`${SRC}/olho/motor`), S = require(`${SRC}/olho/sinais`), V = require(`${SRC}/olho/verificacoes`), I = require(`${SRC}/olho/inventario`), L = require(`${SRC}/olho/site`), X = require(`${SRC}/olho/mensagens`), Dg = require(`${SRC}/olho/diagnostico`);
const A = require(`${SRC}/util/acompanhar`);
const { estado } = require(`${SRC}/estado`);
const servicos = require(`${SRC}/servicos`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);
const { Collection, PermissionFlagsBits: P, PermissionsBitField } = require('discord.js');

/** Inventada, e em pedaços: a conferência de segredos do repositório não a confunde com uma de verdade. */
const CHAVE_FALSA = ['sk', 'live', 'abcdef1234567890abcd'].join('_');
let n = 0;
/** Um aviso como o site manda (docs/olho-de-deus-site.md). */
const aviso = (tipo: string, corpo: any) => ({ id: `olh_${String(++n).padStart(32, 'a')}`, versao: 1, tipo, criado_em: iso(), sistema: 'OLHO DE DEUS', problema: null, auditoria: null, ...corpo });
const oProblema = (id: string, mais: any = {}) => ({ id, gravidade: 'alto', area: 'Pagamentos', alvo: 'Checkout', pagina: 'https://www.reidosnitros.com.br/cart?email=x', tipo: 'pagamento_pix', titulo: `O Pix não está disponível (${id})`, descricao: 'O botão some da tela.', codigo_erro: 'HTTP 503', evidencias: [{ nome: 'Endereço', valor: '/cart' }], causa: 'A função de pagamento respondeu erro', sugestao: 'Ver o log do Worker', aberto_em: iso(), visto_em: iso(), vezes: 1, reaberturas: 0, resolvido_em: null, duracao_s: null, ...mais });
const problema = (id: string, mais: any = {}) => aviso('OLHO_PROBLEMA', { problema: oProblema(id, mais) });
const piorou = (id: string, mais: any = {}) => aviso('OLHO_ATUALIZADO', { problema: oProblema(id, { gravidade: 'critico', gravidade_anterior: 'alto', vezes: 4, ...mais }) });
const resolvido = (id: string, mais: any = {}) => aviso('OLHO_RESOLVIDO', { problema: oProblema(id, { resolvido_em: iso(), duracao_s: 720, ...mais }) });
const auditoria = (mais: any = {}) => aviso('OLHO_AUDITORIA', { auditoria: { id: `aud_${n}`, inicio_em: iso(Date.now() - 60_000), fim_em: iso(), completa: true, passos_pulados: 0, situacao: 'ok', paginas_verificadas: 61, funcionalidades_verificadas: 141, verificacoes_certas: 200, problemas: { critico: 0, alto: 0, medio: 0, baixo: 0, total: 0 }, novos: 0, resolvidos: 0, monitor_bloqueado: false, ...mais } });
const COM_DOIS = { situacao: 'atencao', problemas: { critico: 0, alto: 0, medio: 1, baixo: 1, total: 2 } };

conferir('olho de deus', async () => {
	const G = criarServidor('770000000000000077', 'Rei dos Nitros', DONO);
	const outroServidor = criarServidor('770000000000000078', 'Outro', DONO);
	const cAdm = cargo(G, novoId(), 'Administração', 4, 0n);
	const chefe = membro(G, novoId(), [cAdm]), sup = membro(G, novoId(), []);
	require(`${SRC}/permissoes`).salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	require(`${SRC}/entregues/banco`).abrir();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n'));

	// O bot de mentira conectado, com os comandos registrados
	let conectado = true, ping = 45;
	let noDiscord: string[] | Error = I.inventario.comandos();
	const ouvintes: Record<string, number> = { messageCreate: 1, interactionCreate: 1 };
	Object.assign(client, { isReady: () => true, listenerCount: (e: string) => ouvintes[e] ?? 0, ws: { get ping() { return ping; }, shards: { size: 1, every: (f: any) => f({ status: conectado ? 0 : 5 }) } } });
	client.application.commands = { fetch: async () => { if (noDiscord instanceof Error) throw noDiscord; return new Collection(noDiscord.map((name, k) => [String(k), { name }])); } };
	for (const e of Object.keys(ouvintes)) I.inventario.eventos.add(e);
	const volta = async (ms = MINUTO + 1) => (andar(ms), await C.rodadaDoOlho(client));
	const abertas = () => D.abertas(G.id);
	const daChave = (chave: string) => D.verDados(G.id).ocorrencias.filter((o: any) => o.chave === chave);
	const doCanal = (d: string): any[] => G.channels.cache.get(D.lerConfig(G.id).canais[d]).mensagens;
	const textos = (d: string): string[] => doCanal(d).map((m) => comoJson(m.p ?? m));
	const gerais = () => textos('central').filter((t) => t.includes('RELATÓRIO GERAL'));
	const doSite = () => textos('central').filter((t) => t.includes('Site Rei Dos Nitros'));
	const marcados = (d: string) => doCanal(d).filter((m) => (m.p ?? m).allowedMentions?.roles?.length).length;
	const faltam = (t: string, partes: string[]) => partes.filter((p) => !t.includes(p));

	// Tudo configurado, como num servidor de verdade
	const { dependenciasDe } = require(`${SRC}/registro/conferir`), { modulosDeclarados } = require(`${SRC}/registro/registro`);
	const equipe = podeTudo(canal(G, novoId(), 'equipe', ChannelType.GuildText));
	const canaisQueFaltam = [...modulosDeclarados()].flatMap((m: any) => dependenciasDe(G, m, 'canais').itens.filter((d: any) => m.id !== 'olho' && d.obrigatorio && !d.ids.length));
	for (const d of canaisQueFaltam) await d.salvar([equipe.id], { member: chefe, permissoes: chefe.permissions });

	const cargosQueFaltam = [...modulosDeclarados()].flatMap((m: any) => dependenciasDe(G, m, 'cargos').itens.filter((d: any) => d.obrigatorio && !d.ids.length));
	for (const d of cargosQueFaltam) await d.salvar([cAdm.id], { member: chefe, permissoes: chefe.permissions });

	// (os termos e a chave da IA não existem neste servidor de mentira)
	modulosDeclarados().find((m: any) => m.id === 'solicitacoes').problemas = () => [];

	// ---------- O que é percebido ----------
	const dizer = `cliente@exemplo.com pagou com 123.456.789-09 no servidor 770000000000000077, token ${CHAVE_FALSA}`;
	const limpo = S.limpar(dizer);
	ok(!/cliente@exemplo|123\.456|770000000000000077|abcdef1234567890/.test(limpo), 'nenhum e-mail, CPF, ID ou chave passa', limpo);
	const e404 = Object.assign(erroDoDiscord(50013, 403), { url: 'https://discord.com/api/v10/webhooks/123456789012345678/seGredo-do_token/messages/@original' });
	ok(!/seGredo|123456789012345678/.test(JSON.stringify(S.evidenciaDe(e404))), 'o endereço do pedido sai sem IDs e sem o token do webhook', S.evidenciaDe(e404));
	igual(Dg.diagnosticarErro(S.evidenciaDe(e404)).causas[0].slice(0, 28), 'Falta uma permissão do bot n', 'a causa vem do código do erro');
	ok(/Ainda não identifiquei/.test(Dg.diagnosticarErro(S.evidenciaDe(new Error('zzz'))).causas[0]), 'sem prova, não inventa a causa');
	const onde = (() => { try { require(`${SRC}/olho/site`).lerAviso(null); } catch (e) { return S.evidenciaDe(e); } })();
	ok(/^olho\/site\.ts:\d+$/.test(onde.onde) && /Defeito no código/.test(Dg.diagnosticarErro(onde).causas[0]), 'um defeito mostra o lugar no código', onde);
	const ligado = await new Promise<any>((r) => { const s = http.createServer((q, res) => { res.statusCode = q.url!.startsWith('/ruim') ? 503 : 200; res.end('x'); }).listen(0, '127.0.0.1', () => r(s)); });
	S.observarRede();
	const base = `http://127.0.0.1:${ligado.address().port}`;
	const local = () => S.enderecosUsados().find((e: any) => e.host === '127.0.0.1');
	await fetchDeVerdade(`${base}/ruim?chave=segredo`).then((r) => r.text());
	igual([local().seguidas, local().ultimaFalha.tipo, local().ultimaFalha.codigo], [1, 'servidor', '503'], 'observa as chamadas de fora, sem mexer nelas');
	ok(!JSON.stringify(local()).includes('segredo'), 'e só guarda o endereço, nunca o caminho');
	await fetchDeVerdade(`${base}/boa`).then((r) => r.text());
	igual(local().seguidas, 0, 'uma resposta boa zera as falhas');
	await new Promise((r) => (ligado.closeAllConnections(), ligado.close(r)));
	const fechada = await new Promise<number>((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as any; s.close(() => r(port)); }); });
	await fetchDeVerdade(`http://127.0.0.1:${fechada}`).catch(() => {});
	igual([local().ultimaFalha.tipo, local().ultimaFalha.codigo], ['rede', 'ECONNREFUSED'], 'um servidor fora do ar é falha de rede');

	// ---------- Desligado, permissão e ligar ----------
	site.avisosDe.olho.push(problema('p_cedo'));
	S.ouvirSinais((s: any) => M.receberSinal(s));
	S.notar('erro', ['Tickets: deu errado', new TypeError('x')]);
	await volta();
	igual([quantas('olho/eventos/pegar'), D.verDados(G.id).ocorrencias.length], [0, 0], 'vem desligado: não busca e não anota');
	ok(!/OLHO DE DEUS/.test((await cl(G, 'botao', 'odd:inicio', sup)).texto), 'só a administração abre o painel');
	checarPainel('Olho de Deus desligado', (await cl(G, 'botao', 'odd:inicio', chefe)).ultimo, { emojiDoUsuario: true });
	const criados: any[] = [];
	const criar = G.channels.create;
	G.channels.create = async (o: any) => { const c = await criar(o); criados.push(o); return o.type === ChannelType.GuildText ? podeTudo(c) : c; };
	const velho = canal(G, novoId(), 'logs-bot', ChannelType.GuildText);
	let q = 0;
	let x = await cl(G, 'botao', 'odd:ligar', chefe);
	igual(criados.filter((o) => o.type === ChannelType.GuildText).map((o) => o.name), ['🛡️・olho-de-deus', '🔴・alertas-criticos', '🌐・logs-site', '🤖・logs-bot', '✅・sistemas-restaurados'], 'cria os cinco canais do documento');
	ok(criados.filter((o) => o.type === ChannelType.GuildText).every((o) => o.permissionOverwrites.find((w: any) => w.id === G.id).deny.includes(P.ViewChannel) && o.permissionOverwrites.find((w: any) => w.id === cAdm.id).allow.includes(P.ViewChannel)), 'fechados para todos e abertos para a administração');
	ok(velho.mensagens.length === 0 && D.lerConfig(G.id).canais.bot !== velho.id, 'um "logs-bot" que já existia não é usado no lugar');
	ok(/primeira auditoria/.test(x.texto), 'ligar já faz a primeira auditoria', x.texto.slice(0, 500));
	checarPainel('Olho de Deus ligado', x.ultimo, { emojiDoUsuario: true });
	client.guilds.cache.set(outroServidor.id, outroServidor);
	ok(/já está ligada em outro servidor/.test((await cl(outroServidor, 'botao', 'odd:ligar', membro(outroServidor, DONO, []), { permissoes: new PermissionsBitField(P.Administrator) })).texto), 'a central fica em um servidor só');

	// ---------- O relatório ----------
	const relatorio = textos('central')[0];
	igual(textos('central').length, 1, 'um relatório por auditoria');
	igual(faltam(relatorio, ['🛡️ OLHO DE DEUS — RELATÓRIO GERAL', '🌐 **SITE**', '🤖 **BOT DISCORD**', '**Módulos verificados:**', '**Comandos verificados:**', '**Integrações verificadas:**', '**Problemas encontrados:**', '**Última auditoria:**', '**Próxima auditoria:**', '**Status geral:**', 'horário de Brasília']), [], 'o relatório segue o modelo');
	ok(/\*\*Última auditoria:\*\* \d\d\/\d\d\/\d{4} às \d\d:\d\d/.test(relatorio), 'data como dd/mm/aaaa às hh:mm');
	ok(!/TODOS OS SISTEMAS OPERACIONAIS/.test(relatorio) && /Nenhuma auditoria recebida/.test(relatorio), 'sem auditoria do site, não diz que está tudo operacional', relatorio.slice(0, 900));
	checarPainel('Relatório', doCanal('central')[0].p, { emojiDoUsuario: true });
	const total = I.inventario.comandos().length;
	ok(total > 8 && relatorio.includes(`${total} de ${total} registrados no Discord`), 'os comandos conferidos são os do Discord');

	// ---------- O aviso do site que esperava ----------
	const fila = () => site.avisosDe.olho;
	igual([fila().length, textos('site').length], [0, 1], 'o que esperava no site chega e é confirmado');
	igual(faltam(textos('site')[0], ['🟠 OLHO DE DEUS — PROBLEMA ALTO', '**O Pix não está disponível (p\\\\_cedo)**', '**Área:** Pagamentos · **Página ou função:** Checkout', '**Tipo:** `pagamento_pix` · **Código:** `HTTP 503`', '<https://www.reidosnitros.com.br/cart>', '**Descrição:** O botão some da tela.', '• Endereço: /cart', '**Possível causa:** A função', '**Sugestão de correção:** Ver o log', '**Data e hora:** <t:', ':F>', '**Status:** 🔴 Aberto']), [], 'o aviso segue o formato do site');
	checarPainel('Problema do site', doCanal('site')[0].p, { emojiDoUsuario: true });
	igual([textos('criticos').length, textos('bot').length], [0, 0], 'um problema do site que não é crítico fica só no canal dele');

	// ---------- 1. O mesmo ID ----------
	const cedo = problema('p_cedo2');
	fila().push(cedo, structuredClone(cedo));
	await volta();
	fila().push(structuredClone(cedo));
	await volta();
	M.esquecerMemoria();
	fila().push(structuredClone(cedo));
	await volta();
	igual(textos('site').length, 2, 'o mesmo ID várias vezes, e depois de reiniciar: uma mensagem só');
	ok(JSON.stringify(JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8'))).includes(cedo.id), 'os IDs já lidos ficam no disco');

	// ---------- 2. Problema, piora e recuperação ----------
	const cEquipe = cargo(G, novoId(), 'Plantão', 3, 0n);
	x = await cl(G, 'botao', 'odd:avisos', chefe);
	checarPainel('Avisos do Olho de Deus', x.ultimo, { emojiDoUsuario: true });
	await cl(G, 'cargos', 'odd:cargo', chefe, { values: [G.id] });
	igual(D.lerConfig(G.id).cargo, null, '@everyone não pode ser o cargo marcado');
	await cl(G, 'cargos', 'odd:cargo', chefe, { values: [cEquipe.id] });
	igual(D.lerConfig(G.id).cargo, cEquipe.id, 'escolhe o cargo');
	fila().push(problema('p_fora', { area: 'Navegação', alvo: 'Página inicial', titulo: 'O site não abre', causa: null, sugestao: null, codigo_erro: null, evidencias: [], pagina: null }));
	await volta();
	igual([textos('site').length, textos('criticos').length, marcados('site')], [3, 0, 0], 'alto: só no canal do site e, no padrão, sem marcar ninguém');
	ok(!/Possível causa|Sugestão|Código|Evidências|Endereço/.test(textos('site')[2]), 'o que o site não sabe não aparece');
	fila().push(piorou('p_fora', { titulo: 'O site não abre' }));
	await volta();
	igual([textos('site').length, textos('criticos').length, marcados('criticos'), marcados('site')], [4, 1, 1, 0], 'piorou para crítico: um aviso curto, o alerta crítico, e o cargo marcado uma vez só');
	ok(/🔴 OLHO DE DEUS — PROBLEMA CRÍTICO/.test(textos('site')[2]) && /FICOU MAIS GRAVE/.test(textos('site')[3]) && /de ALTO para CRÍTICO/.test(textos('site')[3]), 'e a mensagem original é editada');
	igual([daChave('site:problema:p_fora')[0].gravidade, daChave('site:problema:p_fora')[0].vezes], ['critico', 4], 'a gravidade e a contagem são as do site');
	fila().push(resolvido('p_fora', { titulo: 'O site não abre' }));
	await volta();
	ok(/✅ OLHO DE DEUS — PROBLEMA RESOLVIDO/.test(textos('site')[2]) && /🟢 Resolvido em/.test(textos('site')[2]) && /🟢 Resolvido em/.test(textos('criticos')[0]), 'a mensagem original termina como Resolvido, nos dois canais');
	igual([textos('restaurados').length, marcados('restaurados')], [1, 0], 'a recuperação sai em sistemas-restaurados, sem marcar ninguém');
	igual(faltam(textos('restaurados')[0], ['✅ OLHO DE DEUS — PROBLEMA RESOLVIDO', '**O site não abre** · durou 12 minutos']), [], 'com quanto durou, pelo site');
	checarPainel('Recuperação do site', doCanal('restaurados')[0].p, { emojiDoUsuario: true });
	igual([Object.keys(D.verDados(G.id).mensagensDoSite).includes('p_fora'), D.verDados(G.id).publicar.length], [false, 0], 'e nada fica para trás na fila');
	fila().push(problema('p_fora', { titulo: 'O site não abre', gravidade: 'critico', reaberturas: 1 }));
	await volta();
	igual([daChave('site:problema:p_fora').length, daChave('site:problema:p_fora')[0].voltou, textos('criticos').length, textos('site').length], [1, 1, 2, 5], 'voltou: uma mensagem nova, na mesma ocorrência');
	ok(/voltou \(1 vez\)/.test(textos('site')[4]) && /🟢 Resolvido em/.test(textos('site')[2]), 'e a antiga continua como Resolvido');
	await cl(G, 'botao', 'odd:mencionar', chefe);
	fila().push(problema('p_alto'));
	await volta();
	igual(marcados('site'), 1, 'com a opção ligada, o alto também marca');
	await cl(G, 'botao', 'odd:mencionar', chefe);
	fila().push(piorou('p_nunca_visto'), resolvido('p_nem_este'));
	await volta();
	ok(/PROBLEMA CRÍTICO/.test(textos('site').at(-1)!) && /p\\\\_nem\\\\_este/.test(textos('restaurados').at(-1)!), 'uma piora ou uma recuperação do que nunca vi também é publicada');

	// ---------- 4 e 6. Tipo desconhecido, menções e Markdown ----------
	fila().push(problema('p_novo', { tipo: 'coisa_do_futuro', titulo: 'Algo que o bot não conhece' }));
	await volta();
	ok(/Algo que o bot não conhece/.test(textos('site').at(-1)!) && /`coisa_do_futuro`/.test(textos('site').at(-1)!), 'um tipo desconhecido é publicado com o título');
	fila().push(problema('p_texto', { titulo: `@everyone <@&${cEquipe.id}> **negrito** [clique](https://golpe.com)`, area: '# grande', descricao: `maria@exemplo.com, 123.456.789-09, senha: abc123 e ${CHAVE_FALSA}`, tipo: '`fuga` @here', evidencias: [{ nome: 'x', valor: '||spoiler||' }] }));
	await volta();
	const sujo = textos('site').at(-1)!;
	const mencoes = doCanal('site').at(-1)!.p.allowedMentions;
	ok(!mencoes.roles?.length && mencoes.parse?.length === 0, 'texto com @everyone ou um cargo não menciona ninguém', mencoes);
	ok(!sujo.includes(' **negrito**') && sujo.includes('\\\\[clique](') && !sujo.includes('||spoiler||') && !sujo.includes('``fuga'), 'e o Markdown sai como texto', sujo.slice(0, 700));
	ok(!/maria@exemplo|123\.456|abc123|abcdef1234567890/.test(sujo), 'um dado de cliente ou uma chave que escapasse do site não aparece');
	const longo = 'á_*'.repeat(2000);
	fila().push(problema('p_longo', { titulo: longo, descricao: longo, area: longo, alvo: longo, causa: longo, sugestao: longo, tipo: longo, codigo_erro: longo, evidencias: Array.from({ length: 30 }, () => ({ nome: longo, valor: longo })) }));
	await volta();
	checarPainel('Problema enorme', doCanal('site').at(-1)!.p, { emojiDoUsuario: true });
	x = await cl(G, 'botao', `odd:ver:${daChave('site:problema:p_texto')[0].id}`, chefe);
	ok(!x.texto.includes(' **negrito**') && !x.texto.includes('||spoiler||'), 'no histórico também');

	// ---------- O que não dá para ler ----------
	const recusas = site.recusadosDe.olho;
	const antesDasRecusas = textos('site').length;
	fila().push(aviso('OUTRO', {}), problema('p x'), problema('p_g', { gravidade: 'grave' }), problema('p_t', { titulo: '' }), aviso('OLHO_AUDITORIA', {}), auditoria({ situacao: 'boa' }), aviso('OLHO_PROBLEMA', {}));
	await volta();
	igual([recusas.map((r) => r.motivo), textos('site').length, fila().length], [Array(7).fill('formato'), antesDasRecusas, 0], 'só o que não dá para ler é recusado, com o motivo do contrato');
	fila().push(problema('p_vazio', { aberto_em: null, visto_em: null, area: null, alvo: null, vezes: null, evidencias: null, pagina: 'javascript:alert(1)' }));
	await volta();
	ok(textos('site').length === antesDasRecusas + 1 && !/javascript|Endereço/.test(textos('site').at(-1)!), 'o que falta não impede de publicar');

	// ---------- O canal com problema ----------
	const canalDoSite = G.channels.cache.get(D.lerConfig(G.id).canais.site);
	canalDoSite.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
	const criticosAntes = textos('criticos').length, siteAntes = textos('site').length, voltasAntes = textos('restaurados').length;
	fila().push(problema('p_preso', { gravidade: 'critico', titulo: 'Preso' }), piorou('p_preso', { titulo: 'Preso de novo' }));
	await volta();
	igual([textos('site').length, textos('criticos').length], [siteAntes, criticosAntes + 1], 'canal que todo mundo vê: não escreve nele, e os outros continuam');
	fila().push(resolvido('p_preso', { titulo: 'Preso de novo' }));
	await volta();
	podeTudo(canalDoSite);
	await volta(31 * MINUTO); await volta();
	igual([textos('site').length, textos('criticos').length, textos('restaurados').length], [siteAntes + 2, criticosAntes + 1, voltasAntes + 1], 'arrumado: sai tudo o que esperava, na ordem e sem repetir');
	ok(/Preso/.test(textos('site')[siteAntes]) && /🟢 Resolvido em/.test(textos('site')[siteAntes]) && /MAIS GRAVE/.test(textos('site')[siteAntes + 1]), 'e a original já termina como Resolvido');
	canalDoSite.falharEnvio = (p: any) => { canalDoSite.falharEnvio = undefined; canalDoSite.send(p); return Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' }); };
	fila().push(problema('p_perdida', { titulo: 'A resposta se perde' }));
	await volta(); await volta(2 * MINUTO); await volta(5 * MINUTO);
	igual(textos('site').filter((t) => /A resposta se perde/.test(t)).length, 1, 'a resposta do Discord se perdeu depois de enviar: não manda duas vezes');
	canalDoSite.falharEdicao = Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' });
	fila().push(resolvido('p_perdida', { titulo: 'A resposta se perde' }));
	await volta();
	igual(D.verDados(G.id).publicar.length, 1, 'a edição falhou: continua na fila');
	canalDoSite.falharEdicao = undefined;
	await volta(2 * MINUTO); await volta(5 * MINUTO);
	igual([D.verDados(G.id).publicar.length, textos('restaurados').filter((t) => /A resposta se perde/.test(t)).length], [0, 1], 'e termina depois, com uma recuperação só');

	// ---------- 5. Horas desligado ----------
	const canalDosCriticos = G.channels.cache.get(D.lerConfig(G.id).canais.criticos);
	const enviar = canalDosCriticos.send;
	const enviados: any[] = [];
	canalDosCriticos.send = async (p: any) => (enviados.push(p), enviar.call(canalDosCriticos, p));
	const antes5 = { site: textos('site').length, central: doSite().length };
	for (let k = 1; k <= 3; k++) fila().push(problema(`p_h${k}`, { titulo: `Hora ${k}`, gravidade: ['baixo', 'critico', 'medio'][k - 1] }), auditoria({ ...COM_DOIS, paginas_verificadas: 50 + k }));
	fila().push(resolvido('p_h2', { titulo: 'Hora 2', gravidade: 'critico' }));
	await volta();
	igual(textos('site').slice(antes5.site).map((t) => /Hora (\d)/.exec(t)?.[1]), ['1', '2', '3'], 'ao voltar, publica os problemas na ordem em que aconteceram');
	igual([doSite().length - antes5.central, /verificadas:\*\* 53/.test(doSite().at(-1)!)], [1, true], 'e só o último relatório');
	canalDosCriticos.send = enviar;
	igual([enviados.length, enviados.filter((p) => p.allowedMentions.roles?.length).length], [1, 0], 'um crítico que já passou sai, mas não chama ninguém');

	// ---------- 3. O relatório do site ----------
	const rel = doSite().at(-1)!;
	igual(faltam(rel, ['🛡️ OLHO DE DEUS — AUDITORIA CONCLUÍDA', '**Sistema:** Site Rei Dos Nitros', '**Páginas verificadas:** 53 · **Funcionalidades verificadas:** 141', '**Problemas encontrados:** 2', '**Críticos:** 0 · **Altos:** 0 · **Médios:** 1 · **Baixos:** 1', '**Status geral:** 🟡 ATENÇÃO']), [], 'o relatório segue o formato do site');
	fila().push(auditoria({ completa: false, passos_pulados: 7, monitor_bloqueado: true, situacao: 'alerta' }));
	await volta();
	igual(faltam(doSite().at(-1)!, ['AUDITORIA INCOMPLETA', 'Auditoria incompleta: 7 verificações puladas', 'A loja está bloqueando o monitor', '🟠 PROBLEMA IMPORTANTE']), [], 'incompleta e bloqueada: diz as duas coisas');
	await cl(G, 'botao', 'odd:relatorios', chefe);
	q = doSite().length;
	fila().push(auditoria(COM_DOIS), problema('p_sem_rel', { titulo: 'Sem relatório' }));
	await volta();
	await cl(G, 'botao', 'odd:auditar', chefe);
	igual([doSite().length, /Sem relatório/.test(textos('site').at(-1)!), D.verDados(G.id).site.situacao, D.verDados(G.id).relatorio], [q, true, 'atencao', null], 'relatórios desligados: os avisos de problema continuam');
	await cl(G, 'botao', 'odd:relatorios', chefe);
	checarPainel('Relatório do site', doCanal('central').filter((m) => comoJson(m.p).includes('Site Rei Dos Nitros')).at(-1)!.p, { emojiDoUsuario: true });

	site.segredoErrado = true;
	await volta(); await volta(6 * MINUTO); await volta(10 * MINUTO);
	ok(daChave('site:comunicacao')[0] && !daChave('site:comunicacao')[0].resolvida, 'o site recusando o segredo vira ocorrência');
	site.segredoErrado = false;
	await volta(31 * MINUTO); await volta(); await volta();
	ok(daChave('site:comunicacao')[0].resolvida?.parado > 0, 'e se resolve quando ele volta');

	// ---------- A auditoria do site ----------
	for (const o of abertas()) await cl(G, 'botao', `odd:resolversim:${o.id}`, chefe);
	igual(abertas().length, 0, 'a equipe marca como resolvida');
	await volta();
	await volta();
	ok(/Marcado como resolvido por/.test(textos('restaurados').at(-1)!) && /marcou como resolvida/.test(await registrado()), 'e fica registrado quem marcou');
	q = textos('restaurados').length;
	fila().push(resolvido('p_texto'));
	await volta();
	igual([textos('restaurados').length, fila().length], [q, 0], 'o site confirma depois o que a equipe já encerrou: não anuncio de novo');
	fila().push(auditoria({ paginas_verificadas: 14, funcionalidades_verificadas: 32 }));
	const relatorios = gerais().length;
	q = doSite().length;
	await volta();
	fila().push(auditoria({ paginas_verificadas: 15 }));
	await volta();
	igual([doSite().length, /verificadas:\*\* 15/.test(doSite().at(-1)!)], [q + 1, true], 'dois relatórios seguidos sem nenhum problema: o segundo atualiza a mesma mensagem');
	fila().push(auditoria({ completa: false, passos_pulados: 1 }));
	await volta();
	await cl(G, 'botao', 'odd:auditar', chefe);
	ok(!/TODOS OS SISTEMAS/.test(gerais().at(-1)!) && /COM RESSALVAS/.test(gerais().at(-1)!), 'auditoria incompleta não prova que está tudo certo');
	fila().push(auditoria({ paginas_verificadas: 14, funcionalidades_verificadas: 32 }));
	await volta();
	igual(doSite().length, q + 3, 'depois de uma incompleta, a próxima é uma mensagem nova');
	await cl(G, 'botao', 'odd:auditar', chefe);
	const r2 = gerais().at(-1)!;
	igual(gerais().length > relatorios, true, 'Auditar agora manda um relatório');
	igual(faltam(r2, ['**Status:** 🟢 Operacional', '**Páginas verificadas:** 14', '**Funcionalidades verificadas:** 32', '🟢 TODOS OS SISTEMAS OPERACIONAIS']), [], 'com tudo certo dos dois lados: todos os sistemas operacionais');

	// ---------- De hora em hora ----------
	const proxima = D.verDados(G.id).proxima;
	igual(proxima - D.verDados(G.id).auditoria.em, HORA, 'a próxima fica marcada para 60 minutos depois');
	q = gerais().length;
	andar(proxima - Date.now() - 2 * MINUTO);
	await volta(MINUTO);
	igual(gerais().length, q, 'antes da hora, não audita');
	await volta(MINUTO + 30_000);
	igual([gerais().length, D.verDados(G.id).proxima], [q + 1, proxima + HORA], 'na hora, audita sozinho, e o minuto não escorrega');
	for (let k = 0; k < 125; k++) await volta(MINUTO);
	igual(gerais().length, q + 3, 'em mais 125 minutos, mais duas');
	const guardado = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8'));
	ok(JSON.stringify(guardado).includes(String(D.verDados(G.id).proxima)), 'a hora da próxima está no disco: reiniciar não a perde');
	andar(5 * HORA);
	M.esquecerMemoria();
	q = gerais().length;
	await volta();
	igual([gerais().length, D.verDados(G.id).proxima - Date.now() > 58 * MINUTO], [q + 1, true], 'ficou desligado e perdeu a hora: audita ao voltar, uma vez só');
	ok(daChave('site:silencio')[0] && /SEM AUDITORIA RECENTE|FALHA/.test(gerais().at(-1)!) && !/TODOS OS SISTEMAS/.test(gerais().at(-1)!), 'o site parou de mandar auditorias: avisa e não diz que está tudo certo');
	igual([L.auditoriaRecente({ em: Date.now() - 91 * MINUTO }), L.auditoriaRecente({ em: Date.now() - 89 * MINUTO })], [false, true], 'uma auditoria do site vale por 90 minutos');
	igual(textos('site').filter((t) => /Olho de Deus do site parou/.test(t)).length, 1, 'avisa uma vez só que o monitor do site parou');
	fila().push(auditoria());
	await volta(); await volta(); await volta();
	igual(abertas().map((o: any) => o.chave), [], 'e isso passa quando ela volta');
	igual(textos('restaurados').filter((t) => /Olho de Deus do site parou/.test(t)).length, 1, 'com um aviso só da volta');
	andar(80 * MINUTO);
	site.auditadoEm = iso();
	await volta(6 * MINUTO); await volta(6 * MINUTO); await volta();
	igual(daChave('site:silencio').filter((o: any) => !o.resolvida).length, 0, 'a saúde do site também diz quando foi a última auditoria');
	site.auditadoEm = null;
	fila().push(auditoria());
	await volta();

	// ---------- Comandos e botões ----------
	x = await cl(G, 'botao', 'painel:inicio', chefe, { recusa: new Error('estourou aqui'), comErro: true });
	const uso = daChave('erro:uso-painel:inicio')[0];
	ok(uso && /Painel: botão \\?"painel:inicio/.test(JSON.stringify(uso.area)) && uso.evidencias[0] === 'estourou aqui', 'um botão que dá erro vira ocorrência', uso);
	await cl(G, 'botao', 'painel:inicio', chefe, { recusa: new Error('estourou aqui'), comErro: true });
	igual(daChave('erro:uso-painel:inicio')[0].vezes, 2, 'de novo: soma na mesma');
	await C.mandarAosCanais(G);
	ok(/estourou aqui/.test(textos('bot').at(-1)!) && !textos('bot').at(-1)!.includes(chefe.id), 'e aparece em logs-bot, sem quem usou');
	for (let k = 0; k < 3; k++) await cl(G, 'botao', 'painel:inicio', chefe);
	await volta();
	ok(/deu certo nas 3 últimas vezes/.test(daChave('erro:uso-painel:inicio')[0].resolvida?.como), 'três vezes certo: resolvido');
	ok(/não dá para medir/.test(textos('restaurados').at(-1)!), 'sem inventar o tempo parado');
	await cl(G, 'comando', '', chefe, { commandName: 'painel', recusa: erroDoDiscord(10062, 404) });
	const lenta = daChave('erro:uso-/painel-demorou')[0];
	igual([lenta?.gravidade, lenta?.area], ['baixo', 'Comando /painel'], 'uma resposta que não chegou a tempo é percebida');

	// ---------- O console ----------
	S.capturarConsole();
	A.emArea({ tipo: 'servico', area: 'Tickets', modulo: 'tickets' }, () => console.error('Erro ao fechar o ticket 123 de "Ana":', new TypeError('x is undefined')));
	const doConsole = abertas().find((o: any) => o.area === 'Tickets');
	igual([doConsole?.gravidade, doConsole?.vezes], ['alto', 1], 'um erro no console vira ocorrência do serviço que estava rodando');
	A.emArea({ tipo: 'servico', area: 'Tickets', modulo: 'tickets' }, () => console.error('Erro ao fechar o ticket 456 de "Bia":', new TypeError('x is undefined')));
	igual(abertas().filter((o: any) => o.area === 'Tickets').map((o: any) => o.vezes), [2], 'com outro número e outro nome, é o mesmo problema');
	for (let k = 0; k < 2; k++) console.warn('Vendas: aviso qualquer');
	igual(abertas().some((o: any) => /aviso qualquer/.test(o.problema)), false, 'um aviso solto não vira ocorrência');
	console.warn('Vendas: aviso qualquer');
	igual(abertas().find((o: any) => /aviso qualquer/.test(o.problema))?.vezes, 3, 'três em uma hora, sim');
	S.notar('erro', ['Kiro:', Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' })]);
	igual(abertas().some((o: any) => /Kiro:/.test(o.problema)), false, 'uma falha de rede sozinha passa por conta própria');
	const antesDaPiora = doConsole.id;
	andar(HORA);
	for (let k = 0; k < 6; k++) A.emArea({ tipo: 'servico', area: 'Tickets', modulo: 'tickets' }, () => S.notar('erro', ['Erro ao fechar o ticket 1 de "Z":', new TypeError('x is undefined')]));
	await C.mandarAosCanais(G);
	const pior = D.ocorrenciaDe(G.id, antesDaPiora);
	igual([pior.vezes, pior.piorando], [8, true], 'percebe quando está piorando');
	igual(textos('bot').filter((t) => t.includes(antesDaPiora)).length, 1, 'e continua numa mensagem só');
	await volta(2 * HORA + MINUTO);
	ok(/não voltou a acontecer em 2 horas/.test(D.ocorrenciaDe(G.id, antesDaPiora).resolvida?.como), 'duas horas sem repetir: resolvido, dizendo como sei');

	S.notar('erro', ['Erro ao processar interação:', new Error('já contado no botão')]);
	ok(!abertas().some((o: any) => /já contado/.test(o.problema)), 'o erro de um botão não conta de novo pelo console');

	// ---------- APIs ----------
	const loja = (r: number | string, vezes = 1) => { for (let k = 0; k < vezes; k++) S.anotarChamada('api.ereemby.app', r, 100); };
	loja(503, 2);
	await volta();
	igual(daChave('api:api.ereemby.app').length, 0, 'duas falhas seguidas ainda não são queda');
	loja(503);
	await volta();
	const api = daChave('api:api.ereemby.app')[0];
	ok(api?.gravidade === 'alto' && /Afeta: .*Loja de Pontos/.test(api.evidencias.join()) && /erro interno/.test(api.problema), 'a loja fora do ar vira uma ocorrência só, com o que ela afeta', api);
	for (let k = 0; k < 3; k++) S.notar('erro', ['Vendas em "x":', Object.assign(new Error('a loja não respondeu'), { code: 'ECONNRESET' })]);
	ok(!abertas().some((o: any) => /Vendas em/.test(o.problema)), 'e os módulos que reclamam dela não abrem outras');
	await volta(); await volta(); await volta();
	igual(daChave('api:api.ereemby.app')[0].resolvida, null, 'sem uma resposta boa, não digo que voltou');
	loja(200);
	await volta(); await volta();
	ok(/voltou a responder/.test(daChave('api:api.ereemby.app')[0].resolvida?.como) && daChave('api:api.ereemby.app')[0].resolvida.parado > 0, 'voltou a responder: resolvida, com o tempo parado');
	loja(401, 3);
	await volta();
	ok(/recusando a chave/.test(daChave('api:api.ereemby.app')[0].problema) && /foi recusado/.test(daChave('api:api.ereemby.app')[0].causas[0]), 'uma chave recusada é falha de autenticação');
	loja(200); await volta(); await volta();
	S.anotarChamada('discord.com', 403); S.anotarChamada('discord.com', 403); S.anotarChamada('discord.com', 403);
	S.anotarChamada('site.qualquer.com', 500); S.anotarChamada('site.qualquer.com', 500); S.anotarChamada('site.qualquer.com', 500);
	await volta();
	igual([daChave('api:discord.com').length, daChave('api:site.qualquer.com').length], [0, 0], 'falta de permissão num canal ou um endereço que não é do bot não são queda de API');

	// ---------- Conexão, latência e recursos ----------
	conectado = false;
	await volta();
	igual(daChave('conexao').length, 0, 'uma queda de segundos não conta');
	const criticos = textos('criticos').length, restaurados = textos('restaurados').length;
	await volta();
	ok(daChave('conexao')[0]?.gravidade === 'critico', 'continuou sem conexão: crítico');
	igual(textos('criticos').length, criticos, 'sem conexão não há como avisar');
	await volta(5 * MINUTO);
	conectado = true;
	await volta(); await volta();
	igual([textos('criticos').length, textos('restaurados').length], [criticos, restaurados + 1], 'voltou antes de eu conseguir avisar: sai só a restauração');
	ok(/\*\*Tempo de indisponibilidade:\*\* \d+ minutos/.test(textos('restaurados').at(-1)!), 'com quanto tempo ficou fora');
	ping = 2500;
	await volta(); await volta();
	ok(daChave('latencia')[0], 'conexão lenta');
	ping = 45;
	const medida = { memoria: 97, limite: 100, cpu: 0.1, atraso: 0 };
	igual([1, 2, 3, 4, 5].map(() => V.conferirRecursos(medida).length), [0, 0, 0, 0, 1], 'memória no limite: só depois de cinco medidas');
	V._zerarRecursos();
	igual([1, 2, 3, 4, 5, 6].map(() => V.conferirRecursos({ ...medida, limite: null }).length).at(-1), 0, 'sem saber o limite, não inventa uma porcentagem');

	// A memória do jeito que a hospedagem conta: o RSS somava os arquivos em cache e dava 126 MB num plano de 100
	const arquivos = (a: Record<string, string>) => (c: string) => a[c.replace('/sys/fs/cgroup/', '')] ?? null;
	const { memoriaEmUso } = require(`${SRC}/olho/memoria`);
	const MB = 1024 * 1024;
	igual(memoriaEmUso(arquivos({ 'memory.max': `${100 * MB}\n`, 'memory.current': `${95 * MB}\n`, 'memory.stat': `anon ${60 * MB}\nfile ${30 * MB}\ninactive_file ${23 * MB}\n` })) / MB, 72, 'contêiner novo (cgroup v2): sem o cache parado');
	igual(memoriaEmUso(arquivos({ 'memory.max': `${5120 * MB}\n`, 'memory.current': `${95 * MB}\n`, 'memory.stat': `inactive_file ${20 * MB}\n` })) / MB, 75, 'um plano de 5 GB também é um limite de plano');
	const comLimite = (n: number) => {
		const antes = process.constrainedMemory;
		process.constrainedMemory = () => n;
		const lido = require(`${SRC}/olho/verificacoes`).limiteDeMemoria();
		process.constrainedMemory = antes;
		return lido;
	};
	igual(comLimite(5120 * MB), 5120 * MB, 'a vigia da memória reconhece o limite de 5 GB');
	igual(comLimite(64 * 1024 * MB), null, 'a memória da máquina inteira não é o limite do plano');
	igual(memoriaEmUso(arquivos({ 'memory/memory.limit_in_bytes': `${100 * MB}`, 'memory/memory.usage_in_bytes': `${90 * MB}`, 'memory/memory.stat': `inactive_file 5\ntotal_inactive_file ${20 * MB}\n` })) / MB, 70, 'contêiner antigo (cgroup v1)');
	igual(memoriaEmUso(arquivos({ 'memory.max': 'max\n', 'memory.current': `${900 * MB}`, '/proc/self/status': 'VmRSS:\t 130000 kB\nRssAnon:\t 61440 kB\nRssFile:\t 67536 kB\nRssShmem:\t 1024 kB\n' })) / MB, 61, 'sem limite no contêiner: só a memória do próprio bot, sem os arquivos do programa');
	igual(memoriaEmUso(arquivos({ 'memory/memory.limit_in_bytes': '9223372036854771712', 'memory/memory.usage_in_bytes': `${900 * MB}`, '/proc/self/status': 'RssAnon:\t 51200 kB\n' })) / MB, 50, 'um limite gigante é a máquina inteira, e não o plano');
	ok(memoriaEmUso(() => null) > 10 * MB, 'sem nenhum dos dois, usa o número do Node');

	// ---------- "Marcar como resolvida" vale mesmo que o problema continue ----------
	ping = 2500;
	await volta(); await volta();
	const aLenta = daChave('latencia').find((o: any) => !o.resolvida);
	ok(aLenta, 'a conexão está lenta de novo');
	const pergunta = await cl(G, 'botao', `odd:resolver:${aLenta.id}`, chefe);
	ok(/Não aviso de novo sobre ele por 24 horas/.test(comoJson(pergunta.ultimo)), 'a confirmação diz por quanto tempo fico quieto', comoJson(pergunta.ultimo).slice(0, 300));
	await cl(G, 'botao', `odd:resolversim:${aLenta.id}`, chefe);
	await volta(1);
	const quantos = () => [textos('bot').length, textos('restaurados').length];
	const quietos = quantos();
	for (let k = 0; k < 12; k++) await volta();
	igual([quantos(), daChave('latencia').filter((o: any) => !o.resolvida).length], [quietos, 0], 'o problema continua, mas ninguém recebe outra mensagem');
	igual(D.silenciadas(G.id).map((o: any) => o.id), [aLenta.id], 'eu continuo vendo');
	const comQuieto = await cl(G, 'botao', 'odd:inicio', chefe);
	ok(comoJson(comQuieto.ultimo).includes(`continuam** · ${aLenta.id}`), 'e o painel diz');
	checarPainel('Olho de Deus com um silenciado', comQuieto.ultimo, { emojiDoUsuario: true });
	await cl(G, 'botao', 'odd:auditar', chefe);
	ok(gerais().at(-1)!.includes('Marcados como resolvidos, mas continuam') && !/TODOS OS SISTEMAS/.test(gerais().at(-1)!), 'o relatório não finge que está tudo certo');
	igual([/SILENCIADOS/.test(X.situacaoGeral([], null, 1)), /SILENCIADOS/.test(X.situacaoGeral([], null, 0))], [true, false], 'nem o status geral');
	const doAchado = (gravidade: string) => ({ ...aLenta, gravidade });
	ok(D.silenciado(G.id, doAchado(aLenta.gravidade), 'sempre') && !D.silenciado(G.id, doAchado('critico'), 'sempre'), 'se piorar, aviso');
	for (let k = 0; k < 31; k++) await volta(50 * MINUTO);
	igual(daChave('latencia').filter((o: any) => !o.resolvida).length, 1, 'depois de 24 horas ainda acontecendo, aviso mais uma vez');
	const depoisDoDia = daChave('latencia').find((o: any) => !o.resolvida);
	await cl(G, 'botao', `odd:resolversim:${depoisDoDia.id}`, chefe);
	await volta(1);
	ping = 45;
	await volta(); await volta(61 * MINUTO);
	igual(D.silenciadas(G.id).length, 0, 'passou: já não aparece como silenciado');
	ping = 2500;
	await volta(); await volta();
	igual(daChave('latencia').filter((o: any) => !o.resolvida).length, 1, 'passou e voltou horas depois: é outra vez, e aviso');
	ping = 45;
	await volta(); await volta();
	ok(!D.podeSilenciar({ tipo: 'estado', correcao: { tipo: 'servico', nome: 'x' } }) && !D.podeSilenciar({ tipo: 'evento' }), 'o que ainda tento religar, ou um erro novo, não fica em silêncio');

	// ---------- Módulos ----------
	const doTicket = D.lerConfig(G.id).canais.central;
	const inexistente = novoId();
	require(`${SRC}/presentes/dados`).mudarConfig(G.id, (c: any) => Object.assign(c, { ativo: true, canalId: inexistente }));
	await volta(6 * MINUTO);
	const doModulo = abertas().find((o: any) => o.modulo === 'presentes');
	ok(doModulo && /foi apagado|não existe mais/.test(`${doModulo.problema}${doModulo.causas}`) && !doModulo.problema.includes(inexistente), 'o canal apagado de um módulo é percebido', doModulo);
	require(`${SRC}/presentes/dados`).mudarConfig(G.id, (c: any) => Object.assign(c, { ativo: false, canalId: null }));
	await volta(6 * MINUTO); await volta(6 * MINUTO);
	ok(D.ocorrenciaDe(G.id, doModulo.id).resolvida, 'e resolvido quando arrumam');
	ok(doTicket, 'a central continua com o canal');

	// ---------- Comandos fora do Discord, eventos e coisas novas ----------
	noDiscord = I.inventario.comandos().filter((c: string) => c !== 'painel');
	const ondeRegistra = I.inventario.registrarComandos;
	let registros = 0;
	I.declararInventario({ registrarComandos: async () => { registros++; noDiscord = I.inventario.comandos(); } });
	await cl(G, 'botao', 'odd:auditar', chefe);
	const semComando = daChave('comandos')[0];
	ok(/\/painel/.test(semComando?.problema), 'um comando que sumiu do Discord é percebido', semComando);
	noDiscord = erroDoDiscord(0, 500);
	await cl(G, 'botao', 'odd:auditar', chefe);
	ok(!daChave('comandos')[0].resolvida && /Não consegui conferir/.test(gerais().at(-1)!), 'sem resposta do Discord, diz que não conferiu e não dá como resolvido');
	noDiscord = I.inventario.comandos().filter((c: string) => c !== 'painel');
	igual(registros, 0, 'e não registra de novo sem autorização');
	x = await cl(G, 'botao', `odd:corrigir:${semComando.id}`, chefe);
	ok(/Autorizar a correção/.test(x.texto) && registros === 0, 'o botão do alerta pergunta antes');
	checarPainel('Autorizar', x.ultimo, { emojiDoUsuario: true });
	ok(!/Autorizar a correção/.test((await cl(G, 'botao', `odd:corrigir:${semComando.id}`, sup)).texto), 'e só a administração autoriza');
	await cl(G, 'botao', `odd:corrigirsim:${semComando.id}`, chefe);
	igual(registros, 1, 'autorizado: registra');
	ok(/Mando de novo ao Discord/.test(await registrado()), 'e fica nos registros');
	await cl(G, 'botao', 'odd:auditar', chefe);
	ok(daChave('comandos')[0].resolvida, 'a auditoria seguinte confirma');
	I.declararInventario({ registrarComandos: ondeRegistra });
	ouvintes.messageCreate = 0;
	const nomesDeAntes = I.inventario.comandos;
	I.declararInventario({ comandos: () => [...nomesDeAntes(), 'novidade'] });
	noDiscord = I.inventario.comandos();
	await cl(G, 'botao', 'odd:auditar', chefe);
	ok(/deixou de escutar: messageCreate/.test(daChave('eventos')[0]?.problema), 'um evento sem ninguém ouvindo');
	ok(/Entrou no monitoramento:\*\* Comando \/novidade/.test(gerais().at(-1)!), 'um comando novo entra sozinho no monitoramento');
	I.declararInventario({ comandos: nomesDeAntes });
	ouvintes.messageCreate = 1;
	await cl(G, 'botao', 'odd:auditar', chefe);

	// ---------- Serviços e tarefas ----------
	let quebrado = true, ligou = 0, parou = 0;
	const lista = [{ nome: 'De teste', modulo: 'tickets', iniciar: () => { ligou++; if (quebrado) throw new Error('faltou a chave'); }, parar: () => void parou++ }];
	servicos.ligarServicos(client, lista);
	errosNoConsole.length = 0;
	igual(estado.servicosParados.length, 1, 'o serviço não ligou');
	D.mudarConfig(G.id, (c: any) => void (c.recuperar = false));
	await volta();
	igual([daChave('servico:De teste')[0]?.gravidade, ligou], ['critico', 1], 'vira ocorrência, e com a recuperação desligada só aviso');
	D.mudarConfig(G.id, (c: any) => void (c.recuperar = true));
	await volta(); await volta(30_000);
	igual([ligou, estado.servicosParados.length], [2, 1], 'com ela ligada, tenta de novo, com espera entre as tentativas');
	for (let k = 0; k < 10; k++) await volta(31 * MINUTO);
	igual(ligou, 6, 'no máximo cinco vezes');
	quebrado = false;
	errosNoConsole.length = 0;
	await cl(G, 'botao', `odd:corrigirsim:${daChave('servico:De teste')[0].id}`, chefe);
	igual([ligou, estado.servicosParados.length], [7, 0], 'a equipe autoriza e ele liga');
	await volta(); await volta();
	ok(daChave('servico:De teste')[0].resolvida, 'e a conferência seguinte confirma');
	let voltas = 0;
	const comTarefa = [{ nome: 'Com tarefa', iniciar: () => { const t = A.repetir('Tarefa de teste', () => void voltas++, MINUTO); t.unref(); } }];
	servicos.ligarServicos(client, comTarefa);
	igual(V.conferirTarefas().length, 0, 'uma tarefa que acabou de ligar está certa');
	igual(V.conferirTarefas(Date.now() + 6 * MINUTO).map((a: any) => [a.chave, a.correcao]), [['tarefa:Tarefa de teste', { tipo: 'servico', nome: 'Com tarefa' }]], 'passou três vezes da hora: parou, e sei qual serviço ligar de novo');
	A.esquecerTarefas('Com tarefa');
	const presa = A.repetir('Presa', () => new Promise(() => {}), 5);
	await esperar(30);
	clearInterval(presa);
	igual(V.conferirTarefas(Date.now() + 20 * MINUTO).map((a: any) => a.correcao.tipo), ['reiniciar'], 'uma volta que nunca termina pede o reinício, e só a equipe autoriza');
	A.esquecerTarefas('Presa');
	const estourada = A.repetir('Estourada', async () => { throw new Error('dentro da tarefa'); }, 5);
	await esperar(30);
	clearInterval(estourada);
	A.esquecerTarefas('Estourada');
	ok(abertas().some((o: any) => o.area === 'Estourada' && /dentro da tarefa/.test(`${o.problema}${o.evidencias}`)), 'um erro numa tarefa aparece com o nome dela');
	errosNoConsole.length = 0;

	// ---------- Canais ----------
	const canalDoBot = G.channels.cache.get(D.lerConfig(G.id).canais.bot);
	const abrir = canalDoBot.permissionsFor;
	canalDoBot.permissionsFor = () => new PermissionsBitField(PermissionsBitField.All);
	q = canalDoBot.mensagens.length;
	S.notar('erro', ['Um erro com o canal aberto a todos']);
	await volta();
	igual(canalDoBot.mensagens.length, q, 'canal que todo mundo vê: não escreve');
	ok(/canal/i.test(D.lerConfig(G.id).erroDoCanal?.motivo) && /Falta tirar a permissão/.test((await cl(G, 'botao', 'odd:inicio', chefe)).texto), 'e o painel diz por quê');
	canalDoBot.permissionsFor = abrir;
	await volta(2 * MINUTO); await volta(31 * MINUTO);
	ok(textos('bot').some((t) => /canal aberto a todos/.test(t)) && !D.lerConfig(G.id).erroDoCanal, 'arrumado: o que esperava sai');
	canalDoBot.falharEnvio = (p: any) => { canalDoBot.falharEnvio = undefined; canalDoBot.send(p); return Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' }); };
	S.notar('erro', ['Outro erro, e a resposta do Discord se perde']);
	await volta(); await volta(2 * MINUTO); await volta(5 * MINUTO);
	igual(textos('bot').filter((t) => /a resposta do Discord se perde/.test(t)).length, 1, 'a resposta se perdeu depois de enviar: não manda duas vezes');
	checarPainel('Canais do Olho de Deus', (await cl(G, 'botao', 'odd:canais', chefe)).ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'canais', 'odd:canal:site', chefe, { values: [] });
	igual(D.lerConfig(G.id).canais.site, null, 'tira um canal');
	await cl(G, 'botao', 'odd:criarcanais', chefe);
	ok(G.channels.cache.get(D.lerConfig(G.id).canais.site).name === '🌐・logs-site' && criados.filter((o) => o.name === '🌐・logs-site').length === 1, 'criar os que faltam usa o que já existe');

	// ---------- O painel ----------
	checarPainel('Ocorrências abertas', (await cl(G, 'botao', 'odd:lista:abertas:0', chefe)).ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'botao', 'odd:lista:resolvidas:0', chefe);
	checarPainel('Ocorrências resolvidas', x.ultimo, { emojiDoUsuario: true });
	checarPainel('Ocorrências resolvidas 2', (await cl(G, 'botao', 'odd:lista:resolvidas:1', chefe)).ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'lista', 'odd:escolher', chefe, { values: [semComando.id] });
	ok(/Histórico/.test(x.texto) && /registrar os comandos de novo/.test(x.texto), 'os detalhes mostram o que foi feito', x.texto.slice(0, 800));
	checarPainel('Detalhes', x.ultimo, { emojiDoUsuario: true });
	checarPainel('Histórico no canal', (await cl(G, 'botao', `odd:ver:${antesDaPiora}`, chefe)).ultimo, { emojiDoUsuario: true });
	ok(/não achei/i.test((await cl(G, 'botao', 'odd:ver:OLHO-9999', chefe)).texto), 'uma ocorrência que saiu do histórico');
	for (const k of [0, 1, 2]) checarPainel(`Sistemas ${k}`, (await cl(G, 'botao', `odd:sistemas:${k}`, chefe)).ultimo, { emojiDoUsuario: true });
	x = await cl(G, 'botao', 'odd:recuperar', chefe);
	igual(D.lerConfig(G.id).recuperar, false, 'desliga a recuperação automática');
	await cl(G, 'botao', 'odd:recuperar', chefe);
	checarPainel('Configurações com o Olho de Deus', require(`${SRC}/painel/configuracoes`).painelConfiguracoes(chefe, chefe.permissions), { emojiDoUsuario: true });
	const grande = 'á_*'.repeat(400);
	checarPainel('Alerta enorme', X.mensagemDoProblema({ ...D.ocorrenciaDe(G.id, antesDaPiora), resolvida: null, problema: grande, evidencias: [grande, grande, grande], causas: [grande, grande, grande], solucoes: [grande, grande, grande] }), { emojiDoUsuario: true });

	// ---------- Muitos de uma vez ----------
	for (const o of abertas()) D.resolver(G.id, o.id, 'teste');
	await volta(); await volta(); await volta();
	q = textos('site').length;
	for (let k = 0; k < 23; k++) fila().push(problema(`p_muitos_${k}`, { gravidade: 'baixo' }));
	await volta();
	const naPrimeira = textos('site').length - q;
	await volta(); await volta();
	igual([naPrimeira, textos('site').length - q], [10, 23], 'muitos de uma vez saem aos poucos, sem faltar nenhum');
	const semCausa = { chave: 'causa', origem: 'bot', area: 'x', problema: 'x', gravidade: 'baixo', evidencias: ['1'], causas: ['não sei'], solucoes: [] };
	const daCausa = D.anotarProblema(G.id, semCausa);
	const editar = (a: object) => {
		D.mudarOcorrencia(G.id, daCausa, (o: any) => void (o.mudou = false));
		D.atualizarProblema(G.id, daCausa, a);
		return D.ocorrenciaDe(G.id, daCausa).mudou;
	};
	igual([editar({ ...semCausa, evidencias: ['2'] }), editar({ ...semCausa, causas: ['agora sei'] })], [false, true], 'a mensagem só é editada quando o problema ou a causa mudam');
	for (let k = 0; k < 130; k++) D.anotarProblema(G.id, { chave: `cheio:${k}`, origem: 'bot', area: 'x', problema: 'x', gravidade: 'baixo', evidencias: [], causas: [], solucoes: [], tipo: 'evento' });
	ok(abertas().length <= 100, 'há um limite de ocorrências abertas');
	for (const o of abertas()) D.resolver(G.id, o.id, 'teste');
	D.anotarProblema(G.id, { chave: 'mais-uma', origem: 'bot', area: 'x', problema: 'x', gravidade: 'baixo', evidencias: [], causas: [], solucoes: [], tipo: 'evento' });
	ok(D.resolvidas(G.id).length <= 100, 'e de resolvidas guardadas');

	// ---------- Desligar e voltar ----------
	const sinal = path.join(process.env.DATA_DIR!, 'olho-sinal.json');
	M.baterPonto({ desligando: true });
	andar(3 * MINUTO);
	igual(M.conferirAVolta(G.id), null, 'um reinício normal e rápido não é problema');
	M.baterPonto();
	andar(4 * MINUTO);
	const caiu = D.ocorrenciaDe(G.id, M.conferirAVolta(G.id));
	igual([caiu.gravidade, Math.round(caiu.resolvida.parado / MINUTO), JSON.parse(fs.readFileSync(sinal, 'utf8')).desligando], ['medio', 4, false], 'parou de repente: registra quanto tempo ficou fora');
	S.notar('erro', ['Erro inesperado, o bot vai reiniciar:', new Error('caiu tudo')]);
	igual(abertas()[0].gravidade, 'critico', 'o erro que derruba o bot é crítico');
	banco.salvarPendencias();
	ok(fs.readFileSync(path.join(process.env.DATA_DIR!, 'dados.json'), 'utf8').includes('caiu tudo'), 'e está no disco antes de ele reiniciar');
	C.iniciarOlho(client);
	C.pararOlho();
	igual(JSON.parse(fs.readFileSync(sinal, 'utf8')).desligando, true, 'desligar deixa anotado que foi de propósito');
	site.semFila = 'olho';
	await volta(HORA);
	ok(L.estadoDoSite().semRota && /o site ainda não manda os avisos/.test((await cl(G, 'botao', 'odd:inicio', chefe)).texto) && !daChave('site:comunicacao').some((o: any) => !o.resolvida), 'site sem estas rotas: diz isso, e não é uma falha');
	await cl(G, 'botao', 'odd:ligar', chefe);
	q = D.verDados(G.id).numero;
	S.ouvirSinais((s: any) => M.receberSinal(s));
	S.notar('erro', ['Depois de desligar']);
	await volta(2 * HORA);
	igual(D.verDados(G.id).numero, q, 'desligado: não anota nem audita');
}, { errosEsperados: /De teste|dentro da tarefa|Erro ao fechar o ticket/ });
