/* Níveis de clientes: os números vêm sempre do site, cada um fica com um cargo de nível só, a DM sai uma vez por nível, e o perfil é sempre o de quem pediu. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, DIA, HORA, MINUTO, andar, cl, cliente, est, iso, naDm, podeTudo, quantas, site } from './apoio/site';
import { DONO, SRC, botoesDe, canal, cargo, checarPainel, client, clicar, comoJson, conferir, criarServidor, efemera, esperar, igual, membro, novoId, ok, textos } from './apoio/discord';
import { png } from './apoio/imagem';

const mod = (x: string) => require(`${SRC}/${x}`);
const D = mod('niveis/dados'), B = mod('niveis/banco'), M = mod('niveis/motor'), C = mod('niveis/clientes'), S = mod('niveis/site');
const rodada = mod('clientes/cargo-rodada'), vendas = mod('vendas/vendas');
const { _filasVazias } = mod('logs/registrar');
const { lerPngReduzido } = mod('util/png');

const avatares = { pedidos: 0 };
const outroFetch = globalThis.fetch;
/** A API de clientes do site (docs/integracao-clientes.md), para quando a rota nova não existe. */
const api = { ligada: false, pedidos: new Map<string, any[]>() };
globalThis.fetch = (async (u: any, init: any) => {
	const url = new URL(String(u));
	if (url.hostname === 'cdn.discordapp.com') return avatares.pedidos++, new Response(new Uint8Array(png(String(u))));
	if (url.hostname !== 'site.exemplo.com') return outroFetch(u, init);
	const m = /customers\/(\d+)(\/orders)?$/.exec(url.pathname)!;
	const l = api.pedidos.get(m[1]);
	const r = !l ? null : m[2] ? { orders: l, next_cursor: null } : { customer: { discord_id: m[1], name: 'Da API', email: 'x@exemplo.com', connected_at: iso() } };
	return new Response(JSON.stringify(r ?? { error: 'not_found' }), { status: r ? 200 : 404, headers: { 'content-type': 'application/json' } });
}) as any;

const REAIS = 100;
let n = 0;
const vincular = (id: string, vinculado = true) => {
	const c = site.clientes.get(id) ?? { vinculado, sequencia: 0, compras: [] };
	Object.assign(c, { vinculado, sequencia: c.sequencia + 1 });
	site.clientes.set(id, c);
};
const avisar = (id: string | null, compra: any, tipo = 'COMPRA_APROVADA') => site.avisosDeCliente.push({ id: `cli_${++n}_0`, versao: 1, tipo: `CLIENTE_${tipo}`, categoria: 'cliente', criado_em: iso(), motivo: 'compra_aprovada', discord_id: id, compra: compra && { ...compra }, forcar: {} });
/** Uma compra aprovada no site, com o aviso para o bot. */
const comprar = (u: any, reais: number, mais: { semAviso?: boolean; em?: number; pagamento?: string } = {}) => {
	if (!site.clientes.has(u.id)) vincular(u.id);
	const c = { id: `ord_N${++n}`, pagamento: mais.pagamento ?? 'pago', valor_centavos: Math.round(reais * REAIS), criada_em: iso(mais.em), aprovada_em: iso(mais.em), reembolsada_em: null };
	site.clientes.get(u.id)!.compras.push(c);
	site.clientes.get(u.id)!.sequencia++;
	if (!mais.semAviso) avisar(u.id, c);
	return c;
};
const reembolsar = (u: any, c: any) => {
	c.pagamento = 'reembolsado';
	avisar(u.id, c, 'COMPRA_REEMBOLSADA');
};

conferir('níveis de clientes', async () => {
	const G = criarServidor('770000000000000081', 'Rei dos Nitros', DONO, { permissoesReais: true });
	mod('registro/registro').carregarRegistro();
	const logs = podeTudo(canal(G, novoId(), 'registros', ChannelType.GuildText));
	await mod('logs/dados').definirCanalPadrao(G, logs.id);
	mod('pedidos/dados').receberNesteServidor(G.id);
	const buscar = G.members.fetch;
	G.members.fetch = async (o?: any) => (o?.user ? new Map(o.user.flatMap((id: string) => (G.members.cache.has(id) ? [[id, G.members.cache.get(id)]] : []))) : buscar(o));
	const registrado = async () => {
		await esperar(20);
		await _filasVazias();
		const t = logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n').replace(/\u00a0/g, ' ');
		logs.mensagens.length = 0;
		return t as string;
	};
	const IDS = ['bronze', 'platina', 'ouro', 'esmeralda', 'safira', 'rubi', 'diamante'];
	const cargos: Record<string, any> = Object.fromEntries(IDS.map((id, k) => [id, cargo(G, novoId(), `Cliente ${id}`, 2 + k, 0n)]));
	const vip = cargo(G, novoId(), 'Cliente VIP', 12, 0n), equipe = cargo(G, novoId(), 'Atendente', 13, 0n);
	const pessoa = (nome: string, mais: any[] = [], noServidor: any = G) => {
		const u = cliente(nome, noServidor);
		u.displayAvatarURL = ({ extension }: any) => `https://cdn.discordapp.com/avatars/${u.id}/${nome}.${extension}`;
		if (noServidor) for (const c of mais) G.members.cache.get(u.id).roles.cache.set(c.id, c);
		return u;
	};
	const de = (u: any) => G.members.cache.get(u.id);
	/** Os cargos de nível que a pessoa tem. */
	const tem = (u: any) => IDS.filter((id) => de(u)?.roles.cache.has(cargos[id].id));
	const ver = (u: any) => C.verCliente(G.id, u.id);
	const historico = (u: any) => C.historicoDe(G.id, u.id, 20).map((h: any) => `${h.de ?? '-'}>${h.para ?? '-'}:${h.motivo}`).reverse();
	const dms = (u: any): string[] => u.chegou.map((m: any) => textos(m.p).replace(/\u00a0/g, ' ')).reverse();
	const rodar = async (ms = MINUTO) => {
		andar(ms);
		await rodada.rodadaDoCargo(client);
		await M.rodadaDosNiveis(client);
		await M.rodadaDosNiveis(client);
	};
	const config = () => D.lerConfig(G.id);
	const comando = (nome: string, u: any, opcoes: any = {}) => (andar(11_000), cl(G, 'comando', nome, de(u) ?? u, { commandName: nome, opcoes }));
	const imagem = (r: any) => r.ultimo.files?.[0]?.attachment as Buffer | undefined;
	site.comPerfil = true;

	// ---------- Os níveis do documento ----------
	igual(config().niveis.map((x: any) => [x.nome, x.minimo / 100]), [['Cliente Bronze', 100], ['Cliente Platina', 250], ['Cliente Ouro', 500], ['Cliente Esmeralda', 750], ['Cliente Safira', 1000], ['Cliente Rubi', 1500], ['Cliente Diamante', 2000]], 'os sete, com os valores pedidos');
	const nivelCom = (reais: number) => D.nivelDe(config().niveis, Math.round(reais * REAIS))?.id ?? null;
	igual([0, 99.99, 100, 249.99, 250, 499.99, 500, 749.99, 750, 999.99, 1000, 1499.99, 1500, 1999.99, 2000, 99999].map(nivelCom), [null, null, 'bronze', 'bronze', 'platina', 'platina', 'ouro', 'ouro', 'esmeralda', 'esmeralda', 'safira', 'safira', 'rubi', 'rubi', 'diamante', 'diamante'], 'cada valor no seu nível, ao centavo');

	// ---------- Desligado ----------
	M.iniciarNiveis(client);
	const lorena = pessoa('lorena', [vip, equipe]);
	comprar(lorena, 60);
	await rodar();
	igual([quantas('clientes/eventos/pegar'), quantas('clientes/perfil'), site.avisosDeCliente.length], [0, 0, 1], 'vem desligado: não busca nada, e o aviso espera no site');
	D.mudarConfig(G.id, (c: any) => {
		c.ativo = true;
		for (const x of c.niveis) x.cargoId = cargos[x.id].id;
	});

	// ---------- Subir de nível ----------
	await rodar();
	igual([site.avisosDeCliente.length, ver(lorena)?.total, tem(lorena), dms(lorena).length], [0, 6000, [], 0], 'abaixo do primeiro nível: guarda os números, sem cargo e sem DM');
	await registrado();
	comprar(lorena, 40);
	await rodar();
	igual([tem(lorena), ver(lorena).nivel, ver(lorena).cargo, dms(lorena).length], [['bronze'], 'bronze', cargos.bronze.id, 1], 'chegou a R$ 100: ganha o Bronze e uma DM');
	const dm = lorena.chegou[0].p;
	checarPainel('DM do nível', dm, { emojiDoUsuario: true });
	igual(['🏆 PARABÉNS! VOCÊ SUBIU DE NÍVEL!', 'Você acaba de desbloquear um novo cargo na **Rei Dos Nitros**!', '💎 **Novo cargo:** Cliente Bronze', '💰 **Total gasto:** R$ 100,00', 'Continue aproveitando nossos produtos e desbloqueando novas conquistas!'].filter((x) => !dms(lorena)[0].includes(x)), [], 'com o texto do documento');
	igual([botoesDe(dm).map((b: any) => [b.label, b.custom_id]), dm.allowedMentions, dm.files?.length], [[['VER MEU PERFIL', `nvdm:perfil:${G.id}`]], { parse: [] }, 1], 'o emblema e o botão do perfil, sem mencionar ninguém');
	let reg = await registrado();
	igual(['Novo nível de cliente', `<@${lorena.id}>`, 'Cargo anterior', 'nenhum', `<@&${cargos.bronze.id}>`, 'R$ 100,00', '🟢 Cargo atualizado.'].filter((x) => !reg.includes(x)), [], 'o registro tem o que o documento pede');
	comprar(lorena, 420);
	await rodar();
	igual([tem(lorena), dms(lorena).length, /Cliente Ouro/.test(dms(lorena)[1])], [['ouro'], 2, true], 'dois níveis de uma vez: só o cargo mais alto, e uma DM só');
	reg = await registrado();
	ok(reg.includes(`<@&${cargos.bronze.id}> (removido)`) && reg.includes(`<@&${cargos.ouro.id}>`) && /R\$ 520,00/.test(reg), 'e o registro diz qual saiu', reg.slice(0, 900));
	ok(de(lorena).roles.cache.has(vip.id) && de(lorena).roles.cache.has(equipe.id), 'os cargos que não são de nível ficam');
	igual(historico(lorena), ['->bronze:subiu', 'bronze>ouro:subiu'], 'a progressão fica guardada');

	// ---------- Sem repetir ----------
	const ultima = site.clientes.get(lorena.id)!.compras.at(-1);
	avisar(lorena.id, ultima);
	avisar(lorena.id, ultima);
	await rodar();
	igual([dms(lorena).length, tem(lorena), (await registrado()).includes('Novo nível')], [2, ['ouro'], false], 'o mesmo aviso de novo não muda nada');
	igual(C.somaAvisada(G.id, lorena.id), 52_000, 'e a compra não conta duas vezes');

	// ---------- Estorno ----------
	reembolsar(lorena, ultima);
	await rodar();
	igual([tem(lorena), dms(lorena).length, ver(lorena).total], [['bronze'], 2, 10_000], 'um estorno desce o nível em silêncio');
	reg = await registrado();
	ok(/Alteração de nível/.test(reg) && /estorno/.test(reg), 'e fica nos registros');
	comprar(lorena, 450);
	await rodar();
	igual([tem(lorena), dms(lorena).length, historico(lorena).slice(2)], [['ouro'], 2, ['ouro>bronze:desceu', 'bronze>ouro:subiu']], 'voltando ao mesmo nível: o cargo volta, sem repetir os parabéns');
	comprar(lorena, 9000, { pagamento: 'pendente' });
	comprar(lorena, 9000, { pagamento: 'cancelado' });
	await rodar();
	igual([tem(lorena), ver(lorena).total], [['ouro'], 55_000], 'pendente e cancelada não contam');
	await registrado();

	// ---------- Clientes de antes ----------
	const breno = pessoa('breno'), caio = pessoa('caio'), fora = pessoa('duda', [], null);
	comprar(breno, 800, { semAviso: true, em: Date.now() - 90 * DIA });
	comprar(caio, 300, { semAviso: true, em: Date.now() - 90 * DIA });
	comprar(fora, 1600, { semAviso: true, em: Date.now() - 90 * DIA });
	M.lerListaJa(G.id);
	await rodar();
	await rodar();
	igual([tem(breno), tem(caio), ver(fora).nivel, dms(breno).length + dms(caio).length + dms(fora).length], [['esmeralda'], ['platina'], 'rubi', 0], 'a lista do site acha os antigos: o cargo sai sem DM');
	igual([historico(breno), ver(fora).problema, ver(fora).cargo], [['->esmeralda:primeira'], C.FORA, null], 'quem não está no servidor fica com o nível guardado');
	await mod('niveis/numeros').conferirCliente(G, lorena.id);
	igual(C.posicoesDe(ver(lorena)), { rank: 3, rankMes: 1 }, 'as posições são as do site');
	// Um cliente antigo que compra antes de eu ler os números dele: só anuncia o que esta compra abriu
	const eva = pessoa('eva'), fabio = pessoa('fabio');
	comprar(eva, 600, { semAviso: true, em: Date.now() - 90 * DIA });
	comprar(eva, 20);
	comprar(fabio, 600, { semAviso: true, em: Date.now() - 90 * DIA });
	comprar(fabio, 200);
	await rodar();
	igual([tem(eva), dms(eva).length, historico(eva)], [['ouro'], 0, ['->ouro:primeira']], 'a compra não abriu nível novo: sem DM');
	igual([tem(fabio), dms(fabio).length, historico(fabio)], [['esmeralda'], 1, ['ouro>esmeralda:subiu']], 'abriu: com DM, e só do novo');

	// ---------- Entrou depois ----------
	const entrou = membro(G, fora.id, []);
	Object.assign(entrou, { user: fora });
	await mod('membros/eventos').aoEntrar(entrou);
	await rodar();
	igual(tem(fora), ['rubi'], 'quem entra no servidor recebe o cargo do nível');

	// ---------- Cargo mexido à mão ----------
	await registrado();
	de(breno).roles.cache.delete(cargos.esmeralda.id);
	de(caio).roles.cache.set(cargos.diamante.id, cargos.diamante);
	andar(DIA);
	await rodar();
	await rodar();
	igual([tem(breno), tem(caio)], [['esmeralda'], ['platina']], 'a conferência diária devolve o que tiraram e tira o que não é dele');
	ok(/Cargo de nível acertado/.test(await registrado()), 'e registra');

	// ---------- Falhas do cargo ----------
	const gabi = pessoa('gabi'), heitor = pessoa('heitor');
	const { position } = cargos.bronze;
	cargos.bronze.position = 999;
	comprar(gabi, 120);
	comprar(heitor, 120);
	await rodar();
	igual([tem(gabi), dms(gabi).length, /acima|abaixo/.test(ver(gabi).problema), ver(gabi).nivel, C.contar(G.id).semCargo], [[], 0, true, 'bronze', 2], 'um cargo acima do bot: não dá, não manda a DM e guarda o motivo');
	reg = await registrado();
	igual([reg.split('Falha ao atribuir o cargo').length - 1, /🔴/.test(reg)], [1, true], 'a equipe é avisada uma vez, e não uma por cliente');
	cargos.bronze.position = position;
	await rodar(HORA);
	igual([tem(gabi), tem(heitor), dms(gabi).length, C.contar(G.id).semCargo], [['bronze'], ['bronze'], 1, 0], 'consertado o cargo, tenta de novo sozinho, e a DM sai');

	// ---------- A DM ----------
	est.fechada.add(gabi.id);
	comprar(gabi, 200);
	await rodar();
	igual([tem(gabi), C.avisoDe(G.id, gabi.id, 'platina').estado], [['platina'], 'falhou'], 'com a DM fechada, o cargo fica');
	ok(/Falha ao enviar a DM/.test(await registrado()), 'e a falha é registrada');
	est.fechada.delete(gabi.id);
	est.foraDepois.add(heitor.id);
	comprar(heitor, 200);
	await rodar();
	await rodar(10 * MINUTO);
	igual([dms(heitor).length, C.avisoDe(G.id, heitor.id, 'platina').estado], [2, 'enviado'], 'a DM que chegou sem o Discord responder não sai de novo');

	// ---------- Vínculo ----------
	const iara = pessoa('iara');
	avisar(iara.id, null, 'DESVINCULADO');
	await rodar();
	igual([ver(iara), tem(iara)], [undefined, []], 'quem não tem conta ligada: nada é guardado nem dado');
	comprar(iara, 1100, { semAviso: true });
	avisar(iara.id, null, 'VINCULADO');
	await rodar();
	igual([tem(iara), ver(iara).vinculado], [['safira'], 1], 'ligou o Discord depois: recebe o cargo certo');
	vincular(iara.id, false);
	avisar(iara.id, null, 'DESVINCULADO');
	await rodar();
	igual([tem(iara), ver(iara).vinculado, historico(iara).at(-1)], [[], 0, 'safira>-:desvinculou'], 'desligou: perde o cargo do nível, e o histórico fica');
	avisar(null, null);
	await rodar();
	igual(site.avisosDeCliente.length, 0, 'um aviso sem Discord é só confirmado');

	// ---------- A loja também avisa ----------
	const joao = pessoa('joao');
	comprar(joao, 130, { semAviso: true });
	await vendas.ouvinteDasVendas.aoComprar(G, { id: 'ord_loja', pagoEm: Date.now(), total: 13_000, moeda: 'BRL', metodo: 'pix', itens: [], cliente: { discordId: joao.id, nome: null } });
	igual(ver(joao).pressa, 1, 'uma compra que a loja mostrou pede a conferência');
	await rodar();
	igual([tem(joao), dms(joao).length], [['bronze'], 1], 'e quem decide continua sendo o site');

	// ---------- O site avisa que o nível mudou (CLIENTE_CARGO_ALTERADO) ----------
	const niveis = (u: any, motivo: string, mais: any = {}) =>
		site.avisosDeCliente.push({ id: `cli_${++n}_0`, versao: 1, tipo: 'CLIENTE_CARGO_ALTERADO', categoria: 'cliente', criado_em: iso(), discord_id: u.id, cargo: { anterior: null, novo: 'x', sentido: 'subiu', motivo }, forcar: { elegibilidade: undefined, ...mais } });
	const mel = pessoa('mel');
	comprar(mel, 260, { semAviso: true });
	niveis(mel, 'corrigido_pela_equipe');
	await rodar();
	igual([tem(mel), dms(mel).length, site.avisosDeCliente.length], [['platina'], 0, 0], 'o aviso de nível chega sem a elegibilidade: confiro com o site, confirmo e não travo a fila');
	comprar(mel, 300, { semAviso: true });
	niveis(mel, 'compras_vinculadas', { cliente: undefined });
	await rodar();
	igual([tem(mel), dms(mel).length], [['ouro'], 1], 'e quem sobe por ele recebe a DM');
	niveis(mel, 'compra_aprovada', { cargo: { anterior: null, novo: 'diamante', sentido: 'subiu', motivo: 'compra_aprovada' } });
	await rodar();
	igual([tem(mel), dms(mel).length], [['ouro'], 1], 'o nível que o aviso diz não vale: vale o total do perfil');
	D.mudarConfig(G.id, (c: any) => void (c.ativo = false));
	const nina = pessoa('nina');
	comprar(nina, 900, { semAviso: true });
	niveis(nina, 'primeira_carga');
	mod('vendas/dados').mudarVendas(G.id, (d: any) => void (d.cargoId = vip.id));
	await rodar();
	igual([site.avisosDeCliente.length, ver(nina) ?? null, de(nina).roles.cache.has(vip.id)], [0, null, false], 'com os níveis desligados, o aviso não trava o cargo de Cliente');
	mod('vendas/dados').mudarVendas(G.id, (d: any) => void (d.cargoId = null));
	D.mudarConfig(G.id, (c: any) => void (c.ativo = true));
	// O site conta todos de uma vez, e uma compra chega no meio
	const muitos = Array.from({ length: 14 }, (_, k) => pessoa(`carga${k}`));
	for (const u of muitos) comprar(u, 120, { semAviso: true }), niveis(u, 'primeira_carga');
	const olga = pessoa('olga');
	comprar(olga, 130);
	andar(MINUTO);
	await rodada.rodadaDoCargo(client);
	await M.rodadaDosNiveis(client);
	igual([tem(olga), muitos.filter((u) => tem(u).length).length], [['bronze'], 5], 'quem comprou agora passa na frente da primeira contagem');
	for (let k = 0; k < 3; k++) await rodar();
	igual([muitos.every((u) => tem(u)[0] === 'bronze'), muitos.some((u) => dms(u).length), dms(olga).length], [true, false, 1], 'e todos recebem o cargo, sem DM');
	await registrado();

	// ---------- O site fora, e respostas que não servem ----------
	await registrado();
	comprar(joao, 200);
	await rodada.rodadaDoCargo(client);
	andar(MINUTO);
	await rodada.rodadaDoCargo(client);
	site.quebradas.add('clientes/perfil');
	await rodar();
	igual([tem(joao), ver(joao).total, ver(joao).conferir !== null, !!M.erroDoSite()], [['bronze'], 13_000, true, true], 'o site caiu: nada muda, e fica para depois');
	site.quebradas.clear();
	await rodar(HORA);
	igual([tem(joao), M.erroDoSite()], [['platina'], null], 'voltou: acerta');
	ok(/O site voltou a responder/.test(await registrado()), 'e a equipe sabe');
	for (const [nome, mais] of Object.entries({ 'de outra pessoa': { discord_id: breno.id, total_gasto_centavos: 900_000 }, 'com valor negativo': { total_gasto_centavos: -1 }, 'com texto': { total_gasto_centavos: '900000' }, 'sem o total': { total_gasto_centavos: null }, 'com posição zero': { posicao_geral: 0, total_gasto_centavos: 900_000 } })) {
		site.forcarCliente = mais;
		const erro = await S.consultarNumeros(G, joao.id).catch((e: any) => e.message);
		ok(typeof erro === 'string', `números ${nome}: não uso`, erro);
	}
	site.forcarCliente = null;
	site.contando = true;
	ok(/ainda está lendo as compras antigas/.test(await S.consultarNumeros(G, joao.id).catch((e: any) => e.message)), 'o site ainda está contando: espero, em vez de achar que a rota não existe');
	site.contando = false;
	igual((await S.consultarNumeros(G, joao.id)).origem, 'site', 'e pergunto a ele de novo assim que der');
	for (const como of ['sem', 'errada', 'velha', 'outra'] as const) {
		site.assinarResposta = como;
		ok(typeof (await S.consultarNumeros(G, joao.id).catch((e: any) => e.message)) === 'string', `resposta com assinatura "${como}": não uso`);
	}
	site.assinarResposta = 'certa';

	// ---------- Mudar os valores do painel ----------
	const antesDeMudar = dms(joao).length;
	D.mudarConfig(G.id, (c: any) => void (c.niveis[2].minimo = 30_000));
	C.marcarTodos(G.id);
	for (let k = 0; k < 4; k++) await rodar();
	igual([tem(joao), dms(joao).length], [['ouro'], antesDeMudar], 'baixar o valor de um nível muda o cargo, sem DM');
	D.mudarConfig(G.id, (c: any) => void (c.niveis[2].minimo = 50_000));
	C.marcarTodos(G.id);
	for (let k = 0; k < 4; k++) await rodar();
	igual(tem(joao), ['platina'], 'e voltar, volta');

	// ---------- /perfil ----------
	let antes = quantas('clientes/perfil');
	let r = await comando('perfil', lorena);
	const img = imagem(r)!;
	igual([img?.subarray(1, 4).toString('latin1'), img?.readUInt32BE(16), img?.readUInt32BE(20), quantas('clientes/perfil') - antes, efemera(r.adiado), r.ultimo.content], ['PNG', 1600, 1096, 1, false, ''], '/perfil pergunta ao site e responde só com a imagem, para todos no canal');
	igual(site.pedidas.at(-1)!.dados, { discord_id: lorena.id }, 'com o Discord de quem pediu');
	igual([!r.ultimo.components?.length, r.ultimo.allowedMentions], [true, { parse: [] }], 'a imagem vai sozinha, como na referência');
	r = await comando('perfil', lorena, { so_eu: true });
	igual([efemera(r.adiado), Buffer.compare(imagem(r)!, img)], [true, 0], 'com "so_eu", só quem pediu vê, e a imagem guardada é usada');
	const guardadas = () => fs.readdirSync(path.join(process.env.DATA_DIR!, 'niveis-imagens'));
	const g1 = guardadas();
	comprar(lorena, 10, { semAviso: true });
	r = await comando('cliente', lorena, { sub: 'perfil' });
	ok(Buffer.compare(imagem(r)!, img) !== 0 && guardadas().length === g1.length && guardadas()[0] !== g1[0], '/cliente perfil é o mesmo, e um número novo troca a imagem guardada');
	r = await cl(G, 'comando', 'perfil', de(lorena), { commandName: 'perfil' });
	ok(/Espere alguns segundos/.test(r.texto) && !imagem(r), 'dois pedidos seguidos: espera');
	andar(11_000);
	r = await clicar(null as any, 'botao', `nvdm:perfil:${G.id}`, naDm(lorena), { dm: true });
	ok(!!imagem(r), 'o botão da DM mostra o mesmo perfil');
	r = await comando('perfil', iara);
	ok(!imagem(r) && /não está conectado a nenhuma conta/.test(textos(r.ultimo)), 'sem conta ligada, diz como ligar');
	site.fora = true;
	r = await comando('perfil', lorena);
	ok(!!imagem(r) && /O site não respondeu agora/.test(r.ultimo.content), 'com o site fora, mostra os últimos números e diz de quando são');
	r = await comando('perfil', pessoa('kaua'));
	ok(!imagem(r) && /o site não respondeu agora/i.test(textos(r.ultimo)), 'ou diz que o site não respondeu');
	site.fora = false;
	D.mudarConfig(G.id, (c: any) => void (c.ativo = false));
	const luiza = pessoa('luiza');
	comprar(luiza, 700, { semAviso: true });
	r = await comando('perfil', luiza);
	igual([!!imagem(r), tem(luiza), dms(luiza).length], [true, [], 0], 'desligado, /perfil funciona, sem dar cargo nem DM');
	D.mudarConfig(G.id, (c: any) => void (c.ativo = true));

	// ---------- Os comandos ----------
	const comandos = mod('comandos').comandosJSON();
	const doDiscord = (x: string) => comandos.find((c: any) => c.name === x);
	igual([doDiscord('perfil').options.map((o: any) => [o.name, o.type]), doDiscord('perfil_afiliado').options.map((o: any) => o.name), doDiscord('cliente').options.map((o: any) => o.name)], [[['so_eu', 5]], ['so_eu'], ['perfil', 'consultar']], '/perfil não aceita o ID de ninguém');
	r = await comando('cliente', lorena, { sub: 'consultar', id: breno.id });
	ok(/permissão/i.test(r.texto) && !r.texto.includes('Esmeralda'), '/cliente consultar é só da equipe');
	const chefe = membro(G, DONO, []);
	r = await cl(G, 'comando', 'cliente', chefe, { commandName: 'cliente', opcoes: { sub: 'consultar', id: breno.id } });
	checarPainel('/cliente consultar', r.ultimo, { emojiDoUsuario: true });
	ok(/Cliente Esmeralda/.test(textos(r.ultimo)) && /Progressão/.test(textos(r.ultimo)), 'e a administração vê o nível de qualquer um', textos(r.ultimo));

	// ---------- /perfil_afiliado ----------
	site.afiliados.set('afi_1', { discord_id: lorena.id, nome: 'Lorena', vendas: [] });
	r = await comando('perfil_afiliado', lorena);
	ok(/não está disponível agora/.test(textos(r.ultimo)), 'com os afiliados desligados, avisa');
	mod('afiliados/banco').abrir();
	mod('afiliados/dados').mudarConfig(G.id, (c: any) => void (c.ativo = true));
	r = await comando('perfil_afiliado', lorena);
	igual([imagem(r)?.subarray(1, 4).toString('latin1'), efemera(r.adiado), site.pedidas.at(-1)], ['PNG', false, { rota: 'afiliados/perfil', dados: { discord_id: lorena.id } }], '/perfil_afiliado mostra o de quem pediu, para todos no canal');
	r = await comando('perfil_afiliado', lorena, { so_eu: true });
	igual(efemera(r.adiado), true, 'e com "so_eu", só para quem pediu');
	r = await comando('perfil_afiliado', breno);
	ok(!imagem(r) && /não achei um afiliado/i.test(textos(r.ultimo)), 'e quem não é afiliado fica sabendo');
	mod('afiliados/motor').pararAfiliados();

	// ---------- Sem a rota nova: a soma das compras ----------
	site.comPerfil = false;
	S.esquecerQueNaoTinhaRota();
	ok(/API de clientes está desligada/.test(await S.consultarNumeros(G, lorena.id).catch((e: any) => e.message)), 'sem a rota e sem a API de clientes, diz o que falta');
	const antesDaApi = quantas('clientes/perfil');
	await S.consultarNumeros(G, lorena.id).catch(() => 0);
	igual(quantas('clientes/perfil') - antesDaApi, 0, 'e não pergunta à rota que não existe a cada vez');
	Object.assign(process.env, { RDN_API_URL: 'https://site.exemplo.com', RDN_API_KEY: 'credencial-de-mentira-0001' });
	mod('util/baixar')._paraTestar({ procurar: async () => [{ address: '203.0.113.9', family: 4 }] });
	mod('clientes/dados').mudarIntegracao((c: any) => Object.assign(c, { ativo: true, guildId: G.id }));
	const ped = (id: string, reais: number, mais: any = {}) => ({ id, number: id, created_at: iso(), payment_status: 'paid', delivery_status: 'delivered', total_cents: reais * 100, items: [], ...mais });
	api.pedidos.set(lorena.id, [ped('a', 300), ped('b', 150, { created_at: iso(Date.now() - 60 * DIA) }), ped('c', 900, { payment_status: 'refunded' }), ped('d', 900, { payment_status: 'pending' }), ped('e', 0)]);
	const somados = await S.consultarNumeros(G, lorena.id);
	igual([somados.total, somados.compras, somados.maior, somados.rank, somados.totalMes, somados.origem], [45_000, 2, 30_000, null, 30_000, 'pedidos'], 'soma só as pagas, e separa o mês');
	igual(await S.consultarNumeros(G, breno.id), null, 'quem não tem conta na API não tem números');
	api.pedidos.set(lorena.id, [ped('a', 300), { id: 'torto' }]);
	mod('clientes/api').esquecerClientes();
	ok(/pela metade|todos os pedidos/.test(await S.consultarNumeros(G, lorena.id).catch((e: any) => e.message)), 'uma lista pela metade não decide o nível de ninguém');
	api.pedidos.set(lorena.id, [ped('a', 300)]);
	mod('clientes/api').esquecerClientes();
	r = await comando('perfil', lorena);
	ok(!!imagem(r) && ver(lorena).origem === 'pedidos', 'e o /perfil sai do mesmo jeito', r.texto.slice(0, 400));

	// Voltou a rota do site, com um total maior que o da soma: a pessoa não comprou nada, e não recebe parabéns
	{
		const antes = dms(lorena).length;
		api.pedidos.set(lorena.id, [ped('a', 120)]);
		mod('clientes/api').esquecerClientes();
		await mod('niveis/numeros').conferirCliente(G, lorena.id);
		site.comPerfil = true;
		S.esquecerQueNaoTinhaRota();
		comprar(lorena, 3000, { semAviso: true, em: Date.now() - 90 * DIA });
		await mod('niveis/numeros').conferirCliente(G, lorena.id);
		await rodar();
		igual([ver(lorena).origem, tem(lorena), dms(lorena).length - antes], ['site', ['diamante'], 0], 'trocar de onde vem o total acerta o cargo sem DM');
		site.comPerfil = false;
		S.esquecerQueNaoTinhaRota();
	}

	// ---------- As posições contadas aqui ----------
	const semSite = { ...ver(lorena), origem: 'pedidos', rank: null, rankMes: null };
	D.mudarConfig(G.id, (c: any) => void (c.varridoEm = null));
	igual(C.posicoesDe(semSite), { rank: null, rankMes: null }, 'antes de ler todos os clientes, não invento uma posição');
	D.mudarConfig(G.id, (c: any) => void (c.varridoEm = Date.now()));
	B.rodar('DELETE FROM clientes WHERE lido IS NULL');
	const acima = B.todos('SELECT * FROM clientes WHERE vinculado = 1 AND total > ?', semSite.total).length;
	igual([C.posicoesDe(semSite).rank, C.posicoesDe({ ...semSite, total: 0, totalMes: 0 })], [acima + 1, { rank: null, rankMes: null }], 'depois, conta entre os clientes lidos');

	// ---------- O desenho ----------
	{
		const { desenharPerfil } = mod('niveis/arte');
		const base = { nome: 'Lorena', avatar: null, moeda: 'BRL', compras: 1, maior: 1, rank: 1, rankMes: 1, totalMes: 1, niveis: config().niveis };
		const desenho = async (reais: number, altura: number) => (await lerPngReduzido(await desenharPerfil({ ...base, total: reais * 100, altura }), 1600, 1096))!;
		/** Quanta cor (e não cinza) há no emblema `k`, da esquerda para a direita. */
		const cor = (d: any, k: number) => {
			let soma = 0;
			const x0 = Math.round(148 + 217 * k);
			for (let y = 740; y < 860; y += 2) for (let x = x0 - 45; x < x0 + 45; x += 2) soma += Math.max(...d.data.subarray((y * d.width + x) * 4, (y * d.width + x) * 4 + 3)) - Math.min(...d.data.subarray((y * d.width + x) * 4, (y * d.width + x) * 4 + 3));
			return Math.round(soma / 2700);
		};
		const TODOS = [0, 1, 2, 3, 4, 5, 6];
		const [vazio, tres, cheio] = [await desenho(0, -1), await desenho(684, 2), await desenho(5000, 6)];
		ok(TODOS.every((k) => cor(vazio, k) < 14), 'bloqueado, o emblema é só a silhueta', TODOS.map((k) => cor(vazio, k)));
		ok(TODOS.every((k) => cor(cheio, k) > 16), 'desbloqueados, os sete aparecem com a sua cor', TODOS.map((k) => cor(cheio, k)));
		ok(cor(tres, 2) > 60 && [3, 4, 5, 6].every((k) => cor(tres, k) < 14), 'com três abertos, os outros quatro continuam escondidos', TODOS.map((k) => cor(tres, k)));
	}

	// ---------- Um reinício ----------
	M.pararNiveis();
	igual(mod('clientes/ouvintes').temOuvinte(G.id), false, 'parado, ninguém escuta os avisos');
	B.abrir();
	igual([ver(breno).nivel, historico(lorena).length > 3], ['esmeralda', true], 'depois de reiniciar, está tudo lá');
	ok(!fs.readFileSync(path.join(process.env.DATA_DIR!, 'niveis.db')).includes('@exemplo'), 'e o banco não tem e-mail');
	M.pararNiveis();
});
