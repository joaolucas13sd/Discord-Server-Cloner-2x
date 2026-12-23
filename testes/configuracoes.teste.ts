/* /painel → Configurações: o que cada pessoa vê, as Entregas, os Registros com todos os módulos e os textos que cabem. */
import { ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { DONO, SRC, ate, banco, botaoDe, canal, cargo, checarPainel, clicar, conferir, criarServidor, idsDe, igual, membro, menusDe, novoId, ok, textos } from './apoio/discord';

const { FUNCOES, salvarCargosDaFuncao } = require(`${SRC}/permissoes`);
const { carregarRegistro, modulosDeclarados } = require(`${SRC}/registro/registro`);
const { registrarEvento } = require(`${SRC}/logs/registrar`);
const { caber, emPartes, listaCurta, plural, ruim } = require(`${SRC}/util/texto`);
const { transacao } = require(`${SRC}/premios/banco`);
const { nomeDoMetodo } = require(`${SRC}/loja/ereemby`);

conferir('configurações', async () => {
	carregarRegistro();
	const g = criarServidor(novoId(), 'Loja', DONO);
	const dono = membro(g, DONO, []);
	const admin = membro(g, novoId(), [cargo(g, novoId(), 'Gerente', 20, P.ManageGuild)]);
	/** Alguém com só essas funções, por um cargo da função. */
	const com = (...funcoes: string[]) => {
		const r = cargo(g, novoId(), `So ${funcoes.join(' ')}`, 5, 0n);
		for (const f of funcoes) salvarCargosDaFuncao(g.id, f, [...(banco.obterConfig(g.id).cargosPorFuncao?.[f] ?? []), r.id]);
		return membro(g, novoId(), [r]);
	};
	const abrir = (quem: any) => clicar(g, 'botao', 'painel:ir:configuracoes', quem);

	// ---------- A entrada ----------
	let r = await abrir(dono);
	checarPainel('Configurações (dono)', r.ultimo, { emojiDoUsuario: true });
	for (const t of ['Geral', 'Atendimento', 'Compras e entregas', 'Sistemas automatizados']) ok(r.texto.includes(`### ${t}`), `assunto: ${t}`);
	const todos = ['cfg:cargos', 'cfg:canais', 'log:abrir', 'tema:abrir', 'cfg:fuso', 'painel:ir:tickets', 'idc:inicio', 'slc:inicio', 'eml:inicio', 'plj:inicio', 'enc:inicio', 'prm:inicio', 'rst:inicio', 'pve:inicio', 'pvf:inicio', 'cfg:entregas', 'painel:ir:automacoes', 'painel:ir:protecao', 'cfg:diag'];
	igual(todos.filter((id) => !idsDe(r.ultimo).includes(id)), [], 'todos os botões');
	igual(todos.filter((id) => botaoDe(r.ultimo, id)?.disabled), [], 'o dono usa todos');
	for (const id of todos) {
		const x = await clicar(g, 'botao', id, dono);
		ok(!x.erro && !!x.ultimo && x.texto !== r.texto, `${id}: abre`, x.erro);
		checarPainel(id, x.ultimo, { emojiDoUsuario: true });
	}
	r = await abrir(admin);
	checarPainel('Configurações (Gerenciar servidor)', r.ultimo, { emojiDoUsuario: true });
	igual(todos.filter((id) => botaoDe(r.ultimo, id)?.disabled), ['eml:inicio', 'painel:ir:protecao'], 'Gerenciar servidor: e-mails e proteção ficam trancados');

	// ---------- Quem só cuida de alguns módulos ----------
	r = await abrir(com('encomendas'));
	ok(/Encomendas/.test(r.texto) && !/O que precisa configurar/.test(r.texto), 'uma função: entra direto', r.texto.slice(0, 200));
	r = await abrir(com('encomendas', 'solicitacoes'));
	checarPainel('duas funções', r.ultimo, { emojiDoUsuario: true });
	ok(/O que precisa configurar/.test(r.texto), 'duas funções: escolhe qual');
	igual(idsDe(r.ultimo).sort(), ['enc:inicio', 'painel:inicio', 'slc:inicio'], 'duas funções: só os botões dele');
	ok(!/Diagnóstico|Pedidos do site|Registros/.test(r.texto), 'e nada dos outros módulos');
	r = await abrir(com('premios_pagamentos', 'emails'));
	igual(idsDe(r.ultimo).sort(), ['eml:inicio', 'painel:inicio', 'prp:lista:pix:todos:0'], 'quem só paga prêmios vai para os pagamentos');
	const pagador = com('premios_pagamentos', 'pedidos');
	ok(/ainda não foram ligados/.test(JSON.stringify((await clicar(g, 'botao', 'prp:lista:pix:todos:0', pagador)).respostas)), 'prêmios desligados: diz como ligar');
	transacao((e: any) => void (e.guildId = g.id));
	const lista = await clicar(g, 'botao', 'prp:lista:pix:todos:0', pagador);
	ok(!lista.erro && /Pagamentos/.test(lista.texto + JSON.stringify(lista.respostas)), 'e o botão abre para ele', lista.respostas);
	ok(/não tem permissão/.test(JSON.stringify((await clicar(g, 'botao', 'cfg:cargos', pagador)).respostas)), 'os cargos continuam trancados para ele');

	// ---------- Entregas ----------
	r = await clicar(g, 'botao', 'cfg:entregas', admin);
	checarPainel('Entregas (admin)', r.ultimo, { emojiDoUsuario: true });
	ok(menusDe(r.ultimo)[0].disabled === true, 'só o dono do bot escolhe quem entrega');
	await clicar(g, 'lista', 'cfg:quem-entrega', admin, { values: ['suporte'] });
	ok((banco.verModulo(g.id, 'entregas')?.quem ?? 'dono') === 'dono', 'outra pessoa não muda');
	r = await clicar(g, 'lista', 'cfg:quem-entrega', dono, { values: ['suporte'] });
	ok(/Salvo/.test(r.texto) && banco.verModulo(g.id, 'entregas').quem === 'suporte', 'o dono do bot muda', r.texto);
	await clicar(g, 'lista', 'cfg:quem-entrega', dono, { values: ['constructor'] });
	igual(banco.verModulo(g.id, 'entregas').quem, 'suporte', 'um valor que não existe é ignorado');
	ok(/administradores e suporte/.test((await abrir(dono)).texto), 'e aparece na entrada');

	// ---------- Registros ----------
	const comRegistros = modulosDeclarados().filter((m: any) => m.logs?.length);
	ok(comRegistros.length > 25, 'há mais de 25 módulos com registros', comRegistros.length);
	r = await clicar(g, 'botao', 'log:abrir', dono);
	checarPainel('Registros', r.ultimo, { emojiDoUsuario: true });
	const oferecidos = menusDe(r.ultimo).filter((m: any) => (m.custom_id ?? '').startsWith('log:mod')).flatMap((m: any) => m.options.map((o: any) => o.value));
	igual([...oferecidos].sort(), comRegistros.map((m: any) => m.id).sort(), 'todos os módulos estão nos menus, uma vez cada');
	const ultimo = oferecidos.at(-1);
	r = await clicar(g, 'lista', 'log:mod:1', dono, { values: [ultimo] });
	ok(r.texto.includes(`Registros de ${comRegistros.find((m: any) => m.id === ultimo).nome}`), 'o segundo menu abre o módulo', r.texto.slice(0, 200));
	ok(comRegistros.some((m: any) => m.id === 'atualizacoes'), 'Atualizações do site também tem registros');
	const logs = canal(g, novoId(), 'logs', ChannelType.GuildText);
	banco.salvarModulo(g.id, 'logs', { canalId: logs.id, grupos: {}, eventos: {} });
	void registrarEvento(g, 'atualizacoes.erro', { linhas: [['Motivo', 'sem canal']] });
	ok(await ate(() => logs.mensagens.length, 1000), 'e o erro chega no canal');
	ok(/sem canal/.test(textos(logs.mensagens[0]).toString()), 'com o motivo');

	// ---------- Textos ----------
	igual(emPartes([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]], 'emPartes');
	igual(emPartes([], 25), [], 'emPartes: vazia');
	igual(caber(['aaaa', 'bbbb', 'cccc'], 10), ['aaaa', 'bbbb'], 'caber: só linhas inteiras');
	igual(caber(['x'.repeat(20)], 10), [], 'caber: a primeira não cabe');
	igual([listaCurta(['a', 'b', 'c'], 2), listaCurta(['a'], 2)], ['a, b e mais 1', 'a'], 'listaCurta');
	igual([plural(1, 'pedido', 'pedidos'), plural(1500, 'pedido', 'pedidos')], ['1 pedido', '1.500 pedidos'], 'plural');
	ok(ruim('faltou algo').endsWith('Faltou algo.') && ruim('Pronto?').endsWith('Pronto?'), 'ruim: maiúscula e ponto');
	igual([nomeDoMetodo('PIX'), nomeDoMetodo('balance'), nomeDoMetodo('novo'), nomeDoMetodo('constructor')], ['Pix', 'saldo', 'novo', 'constructor'], 'formas de pagamento');
	ok(Object.keys(FUNCOES).length > 15, 'funções');
});
