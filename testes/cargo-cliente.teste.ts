/* O cargo 👑 Cliente: o site decide (/v1/bot/clientes/...), o bot dá, tira só de quem ele deu, e confirma cada aviso depois que o Discord aceitou. */
import fs from 'node:fs';
import { ChannelType, DIA, HORA, MINUTO, andar, cl, iso, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, banco, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, erroDoDiscord, esperar, foraDoAr, idsDe, igual, membro, novoId, ok, usuario } from './apoio/discord';

const dados = require(`${SRC}/clientes/cargo-dados`), rodada = require(`${SRC}/clientes/cargo-rodada`);
const vendas = require(`${SRC}/vendas/vendas`), eventos = require(`${SRC}/membros/eventos`);
const { lerVendas } = require(`${SRC}/vendas/dados`);
const { _filasVazias } = require(`${SRC}/logs/registrar`);

let n = 0;
/** A pessoa vincula o Discord no site (ou volta a vincular). */
const vincular = (id: string, vinculado = true) => {
	const c = site.clientes.get(id) ?? { vinculado, sequencia: 0, compras: [] };
	Object.assign(c, { vinculado, sequencia: c.sequencia + 1 });
	site.clientes.set(id, c);
};
const comprar = (id: string, pagamento = 'pago', valor = 1500) => {
	if (!site.clientes.has(id)) vincular(id);
	const c = { id: `ord_K${++n}`, pagamento, valor_centavos: valor, criada_em: iso(), aprovada_em: pagamento === 'pago' ? iso() : null, reembolsada_em: null };
	site.clientes.get(id)!.compras.push(c);
	site.clientes.get(id)!.sequencia++;
	return c;
};
const mudar = (id: string, c: any, pagamento: string) => {
	c.pagamento = pagamento;
	site.clientes.get(id)!.sequencia++;
};
const avisar = (id: any, tipo: string, compra: any = null, motivo = 'compra_aprovada', forcar: any = {}) => {
	const e = { id: `cli_${++n}_0`, versao: 1, tipo: `CLIENTE_${tipo}`, categoria: 'cliente', criado_em: iso(), motivo, discord_id: id, compra: compra && { ...compra }, forcar };
	site.avisosDeCliente.push(e);
	return e;
};
/** Uma compra paga como a loja mostra ao bot. */
const daLoja = (dono: string, total = 1500, id = `ord_L${++n}`) => ({ id, pagoEm: Date.now(), total, moeda: 'BRL', metodo: 'pix', itens: [], cliente: { discordId: dono, nome: null } });

conferir('cargo de cliente', async () => {
	const G = criarServidor('770000000000000031', 'Rei dos Nitros', DONO);
	const cCliente = cargo(G, novoId(), '👑 Cliente', 3, 0n), cAdm = cargo(G, novoId(), 'Administração', 4, 0n);
	const chefe = membro(G, novoId(), [cAdm]);
	require(`${SRC}/permissoes`).salvarCargosDoTipo(G.id, 'admin', [cAdm.id]);
	require(`${SRC}/registro/registro`).carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await require(`${SRC}/logs/dados`).definirCanalPadrao(G, logs.id);
	require(`${SRC}/pedidos/dados`).receberNesteServidor(G.id);
	const buscar = G.members.fetch;
	G.members.fetch = async (o?: any) => (o?.user ? new Map(o.user.flatMap((id: string) => (G.members.cache.has(id) ? [[id, G.members.cache.get(id)]] : []))) : buscar(o));
	const registrado = async () => (await esperar(20), await _filasVazias(), logs.mensagens.map((m: any) => comoJson(m.p)));
	const tem = (m: any) => m.roles.cache.has(cCliente.id);
	const novo = (mais: any[] = []) => membro(G, novoId(), mais);
	const p = (m: any) => dados.verPessoa(G.id, m.id);
	const rodar = async (espera = MINUTO) => (andar(espera), await rodada.rodadaDoCargo(client));
	const lances = () => dados.historicoDe(G.id);
	const naFila = () => site.avisosDeCliente.length;
	const painelDaCompra = async () => cl(G, 'botao', 'vnd:compra', chefe, { efemera: true });

	// ---------- Sem cargo escolhido, e o que veio da primeira versão ----------
	const ana = novo();
	const a1 = comprar(ana.id);
	avisar(ana.id, 'COMPRA_APROVADA', a1);
	await rodar();
	igual([naFila(), quantas('clientes/eventos/pegar')], [1, 0], 'sem cargo escolhido, nem pergunto');
	const antiga = novo([cCliente]), daEquipe = novo([cCliente]);
	banco.salvarModulo(G.id, 'cargo_cliente', {
		pessoas: Object.fromEntries([antiga, daEquipe].map((m) => [m.id, { compras: { ord_v: { valida: true, pagoEm: 1 } }, situacao: 'com_cargo', motivo: null, vezes: 0, proxima: null, em: 1 }])),
		semDono: {}, marca: iso(), historico: [{ em: 1, acao: 'dado', pessoa: antiga.id, nome: 'x', email: 'a•••@e•••.com', compra: 'ord_v', pagoEm: 1, cargoId: cCliente.id, motivo: null, por: null }],
	});
	vendas.mudarPosCompra(G.id, (c: any) => (c.cargoId = cCliente.id));
	rodada.iniciarCargoDeCliente(client);
	igual([p(antiga).cargoDado, p(daEquipe).cargoDado, 'email' in lances()[0], dados.verCargo(G.id).automatico], [cCliente.id, null, false, true], 'dados antigos: sei quem eu dei, e o e-mail some');
	vincular(antiga.id);
	comprar(antiga.id);

	// ---------- Compra aprovada ----------
	await rodar();
	ok(tem(ana) && naFila() === 0, 'compra aprovada: dá o cargo e confirma');
	let l = await registrado();
	igual(l.length, 1, 'um registro');
	ok([ana.id, a1.id, cCliente.id, 'Pagamento aprovado em', 'compra aprovada'].every((t) => l[0].includes(t)) && !/@exemplo|E-mail/.test(l[0]), 'quem, compra, data, cargo e motivo, sem e-mail', l[0]);
	avisar(ana.id, 'COMPRA_APROVADA', a1);
	avisar(ana.id, 'COMPRA_APROVADA', a1);
	await rodar();
	igual([naFila(), (await registrado()).length, lerVendas(G.id).contagem.cargos], [0, 1, 1], 'o mesmo aviso de novo: confirma e não faz nada');
	const pegou = quantas('clientes/eventos/pegar');
	await rodar(15_000);
	igual(quantas('clientes/eventos/pegar'), pegou, 'pergunta uma vez por minuto');

	// ---------- Reembolso, cancelamento, ordem ----------
	const a2 = comprar(ana.id);
	mudar(ana.id, a1, 'reembolsado');
	avisar(ana.id, 'COMPRA_REEMBOLSADA', a1, 'reembolso');
	await rodar();
	ok(tem(ana) && naFila() === 0, 'reembolso com outra compra aprovada: fica');
	avisar(ana.id, 'COMPRA_REEMBOLSADA', a1, 'reembolso', { elegibilidade: { elegivel: false, motivo: 'sem_compra', sequencia: 1 } });
	await rodar();
	ok(tem(ana) && naFila() === 0, 'aviso com sequência velha: confirma e ignora');
	mudar(ana.id, a2, 'reembolsado');
	avisar(ana.id, 'COMPRA_REEMBOLSADA', a2, 'compra_reembolsada');
	await rodar();
	ok(!tem(ana) && p(ana).situacao === 'sem_direito' && lances()[0].acao === 'tirado' && lances()[0].motivo === 'compra reembolsada', 'reembolso da única que sobrou: tira');
	const antes = lances().length;
	avisar(ana.id, 'COMPRA_CANCELADA', a2);
	await rodar();
	igual([lances().length, naFila()], [antes, 0], 'tirar de quem não tem não é erro nem gera registro');
	const gratis = novo();
	avisar(gratis.id, 'COMPRA_APROVADA', comprar(gratis.id, 'pago', 0));
	const espera = novo();
	avisar(espera.id, 'COMPRA_APROVADA', comprar(espera.id, 'pendente'));
	await rodar();
	ok(!tem(gratis) && !tem(espera) && naFila() === 0, 'o tipo não decide: de graça e pendente não dão');

	// ---------- Vincular e desvincular ----------
	const beto = novo();
	vincular(beto.id, false);
	comprar(beto.id);
	await rodar();
	ok(!tem(beto), 'comprou sem vincular: ainda não');
	vincular(beto.id);
	avisar(beto.id, 'ELEGIBILIDADE_ALTERADA', null, 'vinculou');
	await rodar();
	ok(tem(beto), 'vincular com compra antiga: dá');
	vincular(beto.id, false);
	avisar(beto.id, 'ELEGIBILIDADE_ALTERADA', null, 'desvinculado');
	await rodar();
	ok(!tem(beto) && /desvinculado/.test(lances()[0].motivo), 'desvincular: tira');

	// ---------- Dado à mão ----------
	vincular(daEquipe.id);
	const e1 = comprar(daEquipe.id);
	avisar(daEquipe.id, 'COMPRA_APROVADA', e1);
	await rodar();
	mudar(daEquipe.id, e1, 'cancelado');
	avisar(daEquipe.id, 'COMPRA_CANCELADA', e1, 'cancelado');
	await rodar();
	ok(tem(daEquipe) && naFila() === 0, 'cargo dado à mão não é tirado');

	// ---------- Fora do servidor ----------
	const longe = novoId();
	usuario(longe, 'Longe');
	avisar(longe, 'COMPRA_APROVADA', comprar(longe));
	await rodar();
	igual([naFila(), p({ id: longe }).situacao, lances()[0].acao], [0, 'fora', 'pendente'], 'fora do servidor: confirma e guarda a pendência');
	const chegou: any = membro(G, longe, []);
	chegou.pending = true;
	await eventos.aoEntrar(chegou);
	ok(!tem(chegou), 'ainda não aceitou as regras: espera');
	chegou.pending = false;
	await eventos.aoAtualizar({ pending: true } as any, chegou);
	ok(tem(chegou), 'aceitou as regras: ganha');
	const calma: any = novo();
	calma.pending = true;
	avisar(calma.id, 'COMPRA_APROVADA', comprar(calma.id));
	await rodar();
	ok(!tem(calma) && naFila() === 0, 'aviso de quem não aceitou as regras: espera');
	const caio = novo(), curioso = novo();
	comprar(caio.id);
	await eventos.aoEntrar(caio);
	await eventos.aoEntrar(curioso);
	await eventos.aoEntrar(membro(G, novoId(), [], { bot: true }));
	igual(rodada.naFilaDoCargo(G.id), 2, 'quem entra vai para a fila; bots não');
	await rodar(15_000);
	ok(tem(caio) && !tem(curioso) && !p(curioso), 'entrou depois de comprar: ganha; quem não comprou não fica guardado');

	// ---------- O Discord fora do ar e sem permissão ----------
	const duda = novo();
	const dar = duda.roles.add;
	duda.roles.add = async () => Promise.reject(foraDoAr());
	avisar(duda.id, 'COMPRA_APROVADA', comprar(duda.id));
	const nCanal = (await registrado()).length;
	await rodar();
	igual([naFila(), tem(duda), (await registrado()).length], [1, false, nCanal], 'Discord fora do ar: não confirma, sem alarme');
	duda.roles.add = dar;
	await rodar();
	ok(tem(duda) && naFila() === 0, 'voltou: dá e confirma');
	const alto = cargo(G, novoId(), 'Alto', 99, 0n);
	vendas.mudarPosCompra(G.id, (c: any) => (c.cargoId = alto.id));
	const [eva, gil] = [novo(), novo()];
	avisar(eva.id, 'COMPRA_APROVADA', comprar(eva.id));
	avisar(gil.id, 'COMPRA_APROVADA', comprar(gil.id));
	const n2 = (await registrado()).length;
	await rodar();
	await rodar();
	igual([naFila(), (await registrado()).length - n2], [2, 1], 'cargo acima do bot: não confirma e avisa a equipe uma vez');
	ok(/acima de/.test(lerVendas(G.id).ultimoErro.motivo), 'aparece no painel de vendas');
	vendas.mudarPosCompra(G.id, (c: any) => (c.cargoId = cCliente.id));
	const add = eva.roles.add;
	eva.roles.add = async () => Promise.reject(erroDoDiscord(50013, 403));
	await rodar();
	ok(!tem(eva) && p(eva).cargoDado === null && tem(gil), 'sem permissão para uma: não conto como dado, e a outra ganha');
	eva.roles.add = add;
	await rodar();
	ok(tem(eva) && naFila() === 0 && !lerVendas(G.id).ultimoErro, 'arrumou: dá sozinho e o problema some');

	// ---------- Avisos tortos e disco cheio ----------
	avisar(curioso.id, 'COMPRA_APROVADA', null, 'x', { elegibilidade: { elegivel: 'sim' } });
	avisar(Number(curioso.id), 'COMPRA_APROVADA', null, 'x', { elegibilidade: { elegivel: true } });
	avisar(null, 'COMPRA_APROVADA', null, 'x', { cliente: { discord_id: null } });
	const hugo = novo();
	avisar(hugo.id, 'COMPRA_APROVADA', comprar(hugo.id));
	await rodar();
	ok(tem(hugo) && !tem(curioso) && naFila() === 2, 'aviso torto não dá cargo nem impede os outros');
	ok(/formato que não entendi/.test((await painelDaCompra()).texto), 'e aparece no painel');
	const cedo = quantas('clientes/eventos/pegar');
	await rodar();
	igual(quantas('clientes/eventos/pegar'), cedo + 1, 'e não atrasa a leitura');
	site.avisosDeCliente = [];
	const iris = novo();
	avisar(iris.id, 'COMPRA_APROVADA', comprar(iris.id));
	const renomear = fs.renameSync;
	(fs as any).renameSync = () => {
		throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
	};
	await rodar(2 * MINUTO);
	(fs as any).renameSync = renomear;
	banco.salvarPendencias();
	igual(naFila(), 1, 'não gravou no disco: não confirma');
	await rodar(2 * MINUTO);
	igual([naFila(), tem(iris), p(iris).cargoDado], [0, true, cCliente.id], 'gravou: confirma, e sabe que foi ele quem deu');
	const muitos = Array.from({ length: 23 }, () => novo());
	for (const m of muitos) avisar(m.id, 'COMPRA_APROVADA', comprar(m.id));
	await rodar();
	ok(muitos.every(tem) && naFila() === 0, 'mais de 10 avisos: pega em partes');

	// ---------- A lista inteira, uma vez por dia ----------
	const listas = quantas('clientes/elegiveis');
	await rodar(HORA);
	igual(quantas('clientes/elegiveis'), listas, 'não lê a lista toda hora');
	const lia = novo();
	comprar(lia.id);
	mudar(hugo.id, site.clientes.get(hugo.id)!.compras[0], 'reembolsado');
	Object.assign(site, { porPagina: 5, quebraNaPagina: 3 });
	await rodar(DIA);
	ok(!tem(lia) && tem(hugo) && rodada.naFilaDoCargo(G.id) === 0, 'a lista falhou no meio: não mexe em ninguém');
	site.quebraNaPagina = 0;
	await rodar(HORA);
	ok(tem(lia) && !tem(hugo) && tem(daEquipe) && tem(iris), 'lista inteira: dá a quem falta e tira de quem o bot deu e saiu dela');
	mudar(iris.id, site.clientes.get(iris.id)!.compras[0], 'reembolsado');
	site.emDia = false;
	await rodar(DIA);
	ok(tem(iris) && p(iris).proxima, 'o site não está em dia com a loja: não tira');
	site.emDia = true;
	await rodar(HORA);
	ok(!tem(iris), 'ficou em dia: tira');

	// ---------- A compra que a loja mostra ----------
	const nina = novo();
	ok(await vendas.depoisDaCompra(G, daLoja(nina.id)) && !tem(nina), 'o site diz que não vinculou: espera ele');
	const otto = novo();
	comprar(otto.id);
	const c1 = daLoja(otto.id);
	ok(await vendas.depoisDaCompra(G, c1) && tem(otto) && p(otto).cargoDado === cCliente.id, 'o site confirma: dá na hora, e conta como dado pelo bot');
	const n3 = lances().length;
	await vendas.depoisDaCompra(G, c1);
	igual(lances().length, n3, 'a mesma compra de novo: nada');
	site.fora = true;
	const pia = novo(), rui = novo();
	ok(await vendas.depoisDaCompra(G, daLoja(pia.id)) && tem(pia), 'site fora do ar: a compra que a loja mostra basta');
	await vendas.depoisDaCompra(G, daLoja(rui.id, 0));
	ok(!tem(rui), 'compra de graça não');
	site.fora = false;

	// ---------- Segredo errado e serviço antigo ----------
	site.segredoErrado = true;
	await rodar(HORA);
	let x = await painelDaCompra();
	checarPainel('depois da compra', x.ultimo, { emojiDoUsuario: true });
	ok(/recusou o segredo/.test(x.texto) && tem(caio), 'segredo errado aparece no painel e ninguém perde o cargo');
	site.segredoErrado = false;
	site.semClientes = true;
	await rodar(HORA);
	x = await painelDaCompra();
	ok(/ainda é o antigo/.test(x.texto), 'serviço antigo: diz isso em vez de erro');
	const sol = novo();
	await vendas.depoisDaCompra(G, daLoja(sol.id));
	ok(tem(sol), 'e as compras da loja continuam dando');
	const q = quantas('clientes/eventos/pegar');
	await rodar(5 * MINUTO);
	site.semClientes = false;
	igual(quantas('clientes/eventos/pegar'), q, 'só pergunta de novo depois de 10 minutos');
	await rodar(6 * MINUTO);
	x = await painelDaCompra();
	ok(/com direito no site/.test(x.texto) && /0 avisos esperando/.test(x.texto), 'atualizou: mostra a contagem', x.texto);

	// ---------- Ligar e desligar ----------
	x = await cl(G, 'botao', 'vnd:cargosite', chefe, { efemera: true });
	ok(/Desligado/.test(x.texto) && dados.verCargo(G.id).automatico === false, 'desliga');
	const teo = novo();
	avisar(teo.id, 'COMPRA_APROVADA', comprar(teo.id));
	await rodar(HORA);
	igual([naFila(), tem(teo)], [1, false], 'desligado: não busca nada');
	await eventos.aoEntrar(teo);
	igual(rodada.naFilaDoCargo(G.id), 0, 'nem confere quem entra');
	x = await cl(G, 'botao', 'vnd:cargosite', chefe, { efemera: true });
	ok(/Ligado/.test(x.texto) && tem(teo), 'ligou: lê tudo na hora');

	// ---------- /cargo_cliente ----------
	const cmd = (quem: any, opcoes: any = {}) => cl(G, 'comando', 'x', quem, { commandName: 'cargo_cliente', opcoes });
	const sincronizar = (id: string, quem: any = chefe) => cl(G, 'botao', `cgc:sinc:${id}`, quem, { efemera: true });
	ok(/só para os administradores/.test((await cmd(hugo, { pessoa: ana })).texto), 'cliente não usa');
	for (const id of ['cgc:geral:0', `cgc:sinc:${ana.id}`, 'cgc:todossim']) ok(/só para os administradores/.test((await cl(G, 'botao', id, hugo, { efemera: true })).texto), `nem clicando: ${id}`);
	x = await cmd(chefe, { pessoa: caio });
	checarPainel('situação', x.ultimo, { emojiDoUsuario: true });
	ok(x.adiado && /Tem direito/.test(x.texto) && /dado pelo bot/.test(x.texto) && /Compras aprovadas:\*\* 1/.test(x.texto) && x.texto.includes(site.clientes.get(caio.id)!.compras[0].id) && !x.texto.includes('@exemplo'), 'situação, compra e histórico, sem e-mail', x.texto);
	ok(/Não tem direito/.test((await cmd(chefe, { id: curioso.id })).texto) && /não parece certo/.test((await cmd(chefe, { id: 'abcdefghijklmnopqr' })).texto), 'sem compra e ID torto');
	await caio.roles.remove(cCliente.id);
	x = await sincronizar(caio.id);
	ok(tem(caio) && /Dei o cargo/.test(x.texto) && dados.historicoDe(G.id, caio.id)[0].por === chefe.id, 'sincronizar devolve o cargo e guarda quem pediu');
	ok(/Está certo/.test((await sincronizar(caio.id)).texto) && /dado pela equipe/.test((await sincronizar(daEquipe.id)).texto) && tem(daEquipe), 'sincronizar não mexe no que está certo nem no da equipe');
	await sincronizar(curioso.id);
	ok(!tem(curioso) && !p(curioso), 'sincronizar quem não comprou não dá o cargo');
	site.fora = true;
	ok(/Não consegui perguntar ao site/.test((await sincronizar(curioso.id)).texto), 'site fora: diz que não sabe');
	site.fora = false;
	x = await cmd(chefe);
	checarPainel('geral', x.ultimo, { emojiDoUsuario: true });
	ok(idsDe(x.ultimo).includes('cgc:todos'), 'visão geral');
	checarPainel('página 2', (await cl(G, 'botao', 'cgc:geral:1', chefe, { efemera: true })).ultimo, { emojiDoUsuario: true });
	const uma = novo();
	comprar(uma.id);
	checarPainel('conferir todos?', (await cl(G, 'botao', 'cgc:todos', chefe, { efemera: true })).ultimo, { emojiDoUsuario: true });
	ok(!tem(uma), 'só depois de confirmar');
	x = await cl(G, 'botao', 'cgc:todossim', chefe, { efemera: true });
	ok(tem(uma) && /Li a lista/.test(x.texto), 'conferir todos dá a quem falta');

	// ---------- Respostas que não são o que pedi ----------
	const pedir = globalThis.fetch;
	const responder = (rota: string, corpo: any) => (globalThis.fetch = (async (u: any, i: any) => (String(u).includes(rota) ? new Response(JSON.stringify(corpo), { status: 200 }) : pedir(u, i))) as any);
	responder('clientes/consultar', { cliente: { discord_id: caio.id }, elegibilidade: { elegivel: true, sequencia: 1 }, em_dia: true });
	await sincronizar(curioso.id);
	ok(!tem(curioso), 'a resposta de outra pessoa não dá o cargo');
	const varrido = dados.verCargo(G.id).varridoEm;
	for (const corpo of [{ proximo: null }, { elegiveis: [] }, { elegiveis: [], proximo: 'x' }]) {
		responder('clientes/elegiveis', corpo);
		await rodar(DIA);
		ok(dados.verCargo(G.id).varridoEm === varrido && tem(caio), 'lista que não entendi: não conta como lida', corpo);
	}
	globalThis.fetch = pedir;

	// ---------- Nada de dados abertos ----------
	ok(!/@exemplo|e•••/.test(JSON.stringify(dados.verCargo(G.id)) + (await registrado()).join('')), 'nenhum e-mail no disco nem no canal de registros');
	ok(require(`${SRC}/backup/restaurar`).SO_DE_LA.includes(dados.MODULO_CARGO), 'e não vai para um servidor novo no backup');
	rodada.pararCargoDeCliente();
}, { errosEsperados: /fetch failed|Cargo de cliente|ENOSPC|Depois da compra/ });
