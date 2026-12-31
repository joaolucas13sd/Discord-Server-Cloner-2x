/* As chaves da Roleta e da Raspadinha no site: mandar, tirar, trocar o valor, as recusas, o site fora do ar, a resposta sem assinatura e a mudança no meio do envio. */
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, andar, cl, est, quantas, rotas, site } from './apoio/site';
import { DONO, SRC, botaoDe, botoesDe, canal, cargo, checarPainel, client, comoJson, conferir, criarServidor, esperar, igual, membro, novoId, ok, privado } from './apoio/discord';
import { tela } from './apoio/entregas';

const mod = (x: string) => require(`${SRC}/${x}`);
const B = mod('premios/banco'), RG = mod('premios/regras'), E = mod('premios/envio'), L = mod('premios/loja');
const { ID_PRM } = mod('premios/ids');
const { _filasVazias } = mod('logs/registrar');
const MIN = 60_000;

conferir('chaves dos prêmios no site', async () => {
	const g = criarServidor('770000000000000091', 'Rei dos Nitros', DONO);
	mod('emojis').marcarTemaEscolhido();
	mod('registro/registro').carregarRegistro();
	const cGestor = cargo(g, novoId(), 'Prêmios', 5, 0n);
	mod('permissoes').salvarCargosDaFuncao(g.id, 'premios', [cGestor.id]);
	const gestor = membro(g, novoId(), [cGestor]), comum = membro(g, novoId(), []);
	const logs = privado(canal(g, novoId(), 'logs-estoque', ChannelType.GuildText));
	for (const q of ['estoque', 'pix', 'robux', 'pagamentos']) B.definirCanal(g.id, q, logs.id);
	B.transacao((e: any) => void (e.guildId = g.id));
	const chaves = () => B.premios().chaves as any[];
	const chave = (final: string) => chaves().find((c) => c.final === final);
	const cadastrar = (tipo: string, texto: string) => RG.reabastecer(tipo, RG.lerLista(tipo, texto, null).novas, gestor.id);
	const enviar = () => E.enviarAoSite(client) as Promise<string | null>;
	const registrado = async () => {
		await esperar(20);
		await _filasVazias();
		return logs.mensagens.map((m: any) => comoJson(m.p ?? m)).join('\n').replace(/\u00a0/g, ' ') as string;
	};
	const problemas = () => mod('registro/registro').moduloDeclarado('premios').problemas(g).join('; ') as string;
	const estoque = async (tipo = 'robux') => {
		const x = await cl(g, 'botao', `${ID_PRM.estoque}:${tipo}`, gestor);
		checarPainel('estoque', x.ultimo, { emojiDoUsuario: true });
		return x;
	};

	// ---------- As que já estavam no bot ----------
	cadastrar('robux', 'RN-VEIO-0001 100\nRN-VEIO-0002 1.000');
	cadastrar('pix', 'PX-VEIO-0003 10,00');
	let x = await estoque();
	ok(/sem conexão/.test(x.texto) && botaoDe(x.ultimo, `${ID_PRM.enviar}:robux`).disabled, 'sem o site conectado aqui, o painel diz');
	ok(/não está conectado/.test((await enviar())!) && !site.chaves.size, 'e nada sai');
	mod('pedidos/dados').receberNesteServidor(g.id);
	igual(B.premios().config.ativo, false, 'o reconhecimento está desligado');
	L.iniciarPremios(client);
	for (let n = 0; n < 50 && E.faltaMandar(); n++) await esperar(10);
	L.pararPremios();
	igual([...site.chaves].map(([c, k]) => [c, k.tipo, k.valor]).sort(), [['PX-VEIO-0003', 'raspadinha', 1000], ['RN-VEIO-0001', 'roleta', 100], ['RN-VEIO-0002', 'roleta', 1000]], 'ao ligar o bot, as que já estavam vão sozinhas, com o tipo e o valor certos');
	igual([await enviar(), quantas('premios/chaves/enviar')], [null, 2], 'e não vão de novo');

	// ---------- Cadastrar pelo painel ----------
	x = await cl(g, 'modal', `${ID_PRM.modal}:reabastecer:robux`, gestor, { campos: { chaves: 'RN-NOVA-0004 500\nRN-NOVA-0005 200\nRN-LONGO-CODIGO-0006 100', valor: '' } });
	checarPainel('conferir', x.ultimo, { emojiDoUsuario: true });
	ok(/fora do formato RN-XXXX-XXXX/.test(x.texto) && /um valor que a página não tem/.test(x.texto) && !/curtos?:/.test(x.texto), 'avisa antes o que o site não aceita', x.texto);
	tela('chaves-conferir', x.ultimo);
	const sim = botoesDe(x.ultimo)[0].custom_id;
	igual(site.chaves.has('RN-NOVA-0004'), false, 'antes do "Adicionar", nada vai');
	x = await cl(g, 'botao', sim, gestor);
	checarPainel('adicionadas', x.ultimo, { emojiDoUsuario: true });
	igual(site.chaves.get('RN-NOVA-0004')?.valor, 500, 'a nova já está no site quando o painel responde');
	ok(/Adicionei 3 chaves/.test(x.texto) && /O site recusou 2 chaves/.test(x.texto) && /3 chaves valem · 2 recusadas/.test(x.texto) && /final 0005\): a página não tem esse prêmio/.test(x.texto) && /final 0006\): o site só aceita códigos/.test(x.texto), 'e as recusadas aparecem com o motivo', x.texto);
	tela('chaves-estoque', x.ultimo);
	ok(!/RN-(?:NOVA|LONGO)/.test(x.texto), 'sem o código inteiro');
	ok(/o site recusou 2 chaves/.test(problemas()), 'e no diagnóstico');
	const alerta = mod('olho/verificacoes').conferirModulos(g).find((q: any) => /recusou 2 chaves/.test(q.problema));
	ok(/formato e com os prêmios que a página tem/.test(alerta?.causas[0]) && /Enviar ao site/.test(alerta.solucoes.join(' ')), 'o Olho de Deus diz a causa e o que fazer', alerta);
	let r = await registrado();
	ok(/Chaves enviadas ao site/.test(r) && /O site recusou chaves/.test(r) && !/(?:RN|PX)-(?!XXXX)[A-Z0-9]{4}/.test(r), 'os registros contam, sem nenhum código');
	igual([await enviar(), quantas('premios/chaves/enviar')], [null, 3], 'as recusadas não ficam indo de novo');

	// ---------- Trocar o valor ----------
	x = await cl(g, 'modal', `${ID_PRM.modal}:valor:${chave('0005').numero}`, gestor, { campos: { valor: '50' } });
	checarPainel('valor', x.ultimo, { emojiDoUsuario: true });
	ok(site.chaves.get('RN-NOVA-0005')?.valor === 50 && /\*\*Na página do site:\*\* vale/.test(x.texto), 'corrigir o valor manda a chave de novo', x.texto);
	await cl(g, 'modal', `${ID_PRM.modal}:valor:${chave('0004').numero}`, gestor, { campos: { valor: '1.000' } });
	igual(site.chaves.get('RN-NOVA-0004'), { tipo: 'roleta', valor: 1000, usada: false }, 'uma que já valia sai e volta com o valor novo');
	site.chaves.get('RN-NOVA-0004')!.usada = true;
	x = await cl(g, 'modal', `${ID_PRM.modal}:valor:${chave('0004').numero}`, gestor, { campos: { valor: '5.000' } });
	ok(/já usou esse código no site, com o prêmio antigo/.test(x.texto) && site.chaves.get('RN-NOVA-0004')!.valor === 1000, 'se o cliente girou antes, o painel avisa', x.texto);
	r = await registrado();
	ok(/já tinha sido usada no site/.test(r) && /a página mostrou 1\.000 Robux/.test(r), 'e o registro diz o prêmio que ele viu');
	await cl(g, 'botao', `${ID_PRM.enviar}:robux`, gestor);
	igual(chave('0004').site.motivo, 'ja_usada', 'Enviar ao site não esquece isso');

	// ---------- O site já tinha o código com outro prêmio ----------
	site.chaves.set('RN-OUTR-0007', { tipo: 'roleta', valor: 10, usada: false });
	cadastrar('robux', 'RN-OUTR-0007 100\nRN-TEST-0008 100');
	igual(await enviar(), null, 'envia');
	igual([chave('0007').site.motivo, site.chaves.get('RN-OUTR-0007')!.valor, chave('0008').site.motivo], ['valor_diferente', 10, 'codigo_de_teste'], 'o prêmio que já existe não muda sozinho, e o código de teste é recusado');
	x = await cl(g, 'modal', `${ID_PRM.modal}:pedido`, comum, { campos: { id: 'ord_x' } });
	await cl(g, 'botao', `${ID_PRM.trocar}:${chave('0007').numero}`, comum);
	igual(site.chaves.get('RN-OUTR-0007')!.valor, 10, 'quem não cuida dos prêmios não troca');
	x = await cl(g, 'botao', `${ID_PRM.ativar}:${chave('0002').numero}:0`, gestor);
	ok(!site.chaves.has('RN-VEIO-0002') && /já recebeu/.test(x.texto), 'desativar tira do site', x.texto);
	x = await cl(g, 'botao', `${ID_PRM.trocar}:${chave('0007').numero}`, gestor);
	checarPainel('trocar', x.ultimo, { emojiDoUsuario: true });
	igual([site.chaves.get('RN-OUTR-0007')!.valor, chave('0007').site.estado], [100, 'aceita'], 'com o botão, vale o do cadastro');
	await cl(g, 'botao', `${ID_PRM.ativar}:${chave('0002').numero}:1`, gestor);
	igual(site.chaves.get('RN-VEIO-0002')?.valor, 1000, 'reativar devolve');

	// ---------- Vendida, paga e cancelada ----------
	const comprar = (id: string, codigo: string) => RG.reconhecerCompra({ id, origem: 'loja', tipo: 'robux', pedidoId: `ord_${id}`, nome: 'Lorena', contato: 'lorena_rbx', pago: 500, compradoEm: Date.now(), codigo }).premio.numero as number;
	cadastrar('robux', 'RN-VEND-0009 100\nRN-VEND-0010 100\nRN-VEND-0011 100');
	const [vendido, pago, cancelado] = [comprar('v1', 'RN-VEND-0009'), comprar('v2', 'RN-VEND-0010'), comprar('v3', 'RN-VEND-0011')];
	RG.mudarStatus(pago, 'pago', gestor.id, { valorConferido: 100 });
	igual([await enviar(), site.chaves.has('RN-VEND-0009'), site.chaves.has('RN-VEND-0010'), site.chaves.has('RN-VEND-0011')], [null, true, false, true], 'a vendida vai (quem comprou precisa usar); a que já foi paga, não');
	RG.mudarStatus(pago, 'analise', gestor.id, { nota: 'conferir' });
	await enviar();
	igual([chave('0010').status, site.chaves.has('RN-VEND-0010')], ['reservada', false], 'nem se o prêmio pago voltar para análise');
	RG.mudarStatus(cancelado, 'cancelado', gestor.id, { nota: 'desistiu' });
	await enviar();
	igual([site.chaves.has('RN-VEND-0011'), chave('0009').premio], [false, vendido], 'cancelar o prêmio tira a chave do site');

	// ---------- O site fora, ou sem assinatura ----------
	site.fora = true;
	cadastrar('robux', 'RN-FORA-0012 100');
	x = await cl(g, 'botao', `${ID_PRM.remover}sim:${chave('0001').numero}`, gestor);
	ok(!chave('0001') && /O site ainda não recebeu/.test(x.texto) && site.chaves.has('RN-VEIO-0001'), 'com o site fora, a remoção fica guardada', x.texto);
	x = await estoque();
	ok(/1 esperando o envio/.test(x.texto) && /O último envio falhou/.test(x.texto), 'e o painel mostra', x.texto);
	const antes = site.pedidas.length;
	site.fora = false;
	await E.voltaDoEnvio(client);
	igual(site.pedidas.length, antes, 'depois de uma falha, espera um pouco');
	andar(MIN + 1000);
	site.assinarResposta = 'errada';
	await E.voltaDoEnvio(client);
	igual([B.premios().saindo.length, chave('0012').site ?? null], [1, null], 'uma resposta com a assinatura errada não muda nada');
	site.assinarResposta = 'certa';
	andar(5 * MIN);
	B._esquecerPremios();
	await E.voltaDoEnvio(client);
	igual([site.chaves.has('RN-VEIO-0001'), site.chaves.has('RN-FORA-0012'), B.premios().saindo.length, E.falhaDoEnvio()], [false, true, 0, null], 'depois de reiniciar, a volta seguinte leva tudo');
	site.fora = true;
	cadastrar('robux', 'RN-FORA-0013 100');
	logs.mensagens.length = 0;
	for (let n = 0; n < 4; n++) await enviar();
	igual((await registrado()).match(/não consigo mandar as chaves ao site/g)?.length, 2, 'três falhas seguidas: um registro só (nos dois canais de produto)');
	site.fora = false;
	await enviar();

	// ---------- Mexer enquanto o site responde ----------
	const original = rotas['premios/chaves/enviar'];
	const durante = (fazer: () => void) => (rotas['premios/chaves/enviar'] = (d: any) => {
		rotas['premios/chaves/enviar'] = original;
		const resposta = original(d);
		fazer();
		return resposta;
	});
	cadastrar('robux', 'RN-MEIO-0014 100\nRN-MEIO-0015 100');
	durante(() => {
		RG.removerChave(chave('0014').numero, gestor.id);
		RG.editarValor(chave('0015').numero, 500, gestor.id);
	});
	igual(await enviar(), null, 'envia');
	igual([site.chaves.has('RN-MEIO-0014'), site.chaves.get('RN-MEIO-0015')?.valor, chave('0015').site.estado], [false, 500, 'aceita'], 'a removida no meio sai, e a mudada fica com o valor novo');
	cadastrar('robux', 'RN-MEIO-0016 100');
	rotas['premios/chaves/enviar'] = () => ({ ok: true, aceitas: [], ja_existiam: [], recusadas: [] });
	ok(/sem dizer nada sobre uma chave/.test((await enviar())!) && !chave('0016').site, 'uma resposta que não fala da chave não a dá como enviada');
	rotas['premios/chaves/enviar'] = original;
	for (const como of ['sem', 'errada', 'velha', 'outra'] as const) {
		site.assinarResposta = como;
		ok(/assinatura/.test((await enviar())!) && !chave('0016').site, `envio com a resposta assim: ${como}`);
	}
	site.assinarResposta = 'certa';
	await Promise.all([enviar(), enviar()]);
	igual(chave('0016').site.estado, 'aceita', 'com a assinatura certa, vale');
	RG.editarValor(chave('0016').numero, 500, gestor.id);
	igual([E.chavesNoSite('robux').esperando, E.chavesNoSite('robux').saindo], [1, 1], 'a que mudou de valor conta uma vez só como esperando');
	await enviar();

	// ---------- Muitas de uma vez ----------
	const pedidos = quantas('premios/chaves/enviar');
	cadastrar('robux', Array.from({ length: 230 }, (_, n) => `RN-LOTE-${1000 + n} 10`).join('\n'));
	await enviar();
	igual([quantas('premios/chaves/enviar') - pedidos, [...site.chaves.keys()].filter((c) => c.startsWith('RN-LOTE')).length], [3, 230], '230 chaves: três pedidos de até 100');
	x = await cl(g, 'botao', `${ID_PRM.limparSim}:robux:${Math.max(...chaves().map((c) => c.numero))}`, gestor);
	igual([...site.chaves].filter(([c, k]) => k.tipo === 'roleta' && !k.usada).map(([c]) => c), ['RN-VEND-0009'], 'Remover todas tira do site; a vendida e a Raspadinha ficam');
	ok(site.chaves.has('PX-VEIO-0003') && /já recebeu/.test(x.texto), 'a Raspadinha não muda', x.texto);
	const disco = fs.readFileSync(path.join(process.env.DATA_DIR!, 'premios.json'), 'utf8');
	ok(!/(?:RN|PX)-[A-Z0-9]{4}-/.test(disco), 'nenhum código aberto no disco');
	void est;
}, { errosEsperados: /./ });
