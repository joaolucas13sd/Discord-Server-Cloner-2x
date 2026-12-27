/* Os canais da fila de Nitro: a categoria, as quedas no meio do caminho, o que alguém apaga e o cliente que entra, sai ou troca de conta. */
import { ChannelType, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { canal, client, comoJson, conferir, erroDoDiscord, esperar, foraDoAr, igual, novoId, ok, textos } from './apoio/discord';
import { NITRO, apagar, apagarMensagens, calma, canaisDosPedidos, canalDe, cartoes, comprar, entra, escreve, loja, mod, mudarNoSite, pode, reiniciar, relogio, sai, ver, volta } from './apoio/nitro';
import { MINUTO, andar, cl, cliente as conta, site } from './apoio/site';

const { historicoDe } = mod('filas/pedidos');
const { filaDoCanal, guardarCanais, lerConfig, mudarConfig } = mod('filas/dados');

conferir('canais da fila de Nitro', async () => {
	mod('emojis').marcarTemaEscolhido();
	mod('util/discord')._mudarEsperas([1, 1, 1]);
	const { g, cargos, pessoas, registros } = await loja('810000000000000002');
	const { cliente, outroCliente, entregador, gerente } = pessoas;
	const categorias = () => [...g.channels.cache.values()].filter((c: any) => c.type === ChannelType.GuildCategory).map((c: any) => c.name);
	const cria = g.channels.create;
	const historico = (id: string) => historicoDe(ver(g, id), 0).itens.map((h: any) => h.texto).join('\n');

	// ---------- A categoria ----------
	canal(g, novoId(), 'fila-de-espera', ChannelType.GuildText);
	const minha = canal(g, novoId(), '🎁┃Fila de Espera', ChannelType.GuildCategory);
	const a = comprar(cliente.id);
	await volta();
	igual([canalDe(g, a).parentId, categorias()], [minha.id, ['🎁┃Fila de Espera']], 'reusa a categoria que já existe, mesmo com outro enfeite no nome');
	igual(lerConfig(NITRO, g.id).categoriaId, minha.id, 'e guarda qual é');
	await minha.setName('Entregas de hoje');
	const b = comprar(outroCliente.id);
	await volta();
	igual([canalDe(g, b).parentId, categorias().length], [minha.id, 1], 'a equipe pode trocar o nome dela');
	// Dois pedidos juntos, sem categoria nenhuma
	const outra = canal(g, novoId(), 'Nitro', ChannelType.GuildCategory);
	ok(/próximos canais/.test(mod('filas/painel').definirCategoria(NITRO, g, 'categoriaId', outra.id)), 'a categoria também pode ser escolhida');
	const c = comprar(cliente.id);
	await volta();
	igual([canalDe(g, c).parentId, canalDe(g, a).parentId], [outra.id, minha.id], 'os próximos vão para a escolhida, e os de antes ficam');
	// Cheia: 50 canais
	while (outra.children.cache.size < 50) canal(g, novoId(), 'x', ChannelType.GuildText, { parentId: outra.id });
	const [d, e] = [comprar(cliente.id), comprar(outroCliente.id)];
	g.demorarCriacao = 10;
	await volta();
	g.demorarCriacao = 0;
	igual([canalDe(g, d).parent.name, canalDe(g, e).parent.name, categorias().filter((n) => n.startsWith('Nitro'))], ['Nitro 2', 'Nitro 2', ['Nitro', 'Nitro 2']], 'cheia (50 canais), abre a segunda, uma vez só');
	igual(lerConfig(NITRO, g.id).categoriaId, outra.id, 'a escolhida continua sendo a principal');
	for (const x of [...outra.children.cache.values()].filter((x: any) => x.name === 'x')) await x.delete();

	// ---------- Apagaram a categoria ----------
	const antes = [canalDe(g, d).id, canalDe(g, e).id];
	await canalDe(g, d).parent.delete();
	igual(canalDe(g, d).parentId, null, 'sem a categoria, os canais ficam soltos');
	await volta();
	igual([canalDe(g, d).parent?.name, canalDe(g, e).parent?.name, canalDe(g, d).id, canalDe(g, e).id], ['Nitro', 'Nitro', ...antes], 'os canais voltam para uma categoria da fila, e são os mesmos');

	// ---------- Falta uma permissão ao bot ----------
	const { botRole } = g.members.me.roles;
	const tem = botRole.permissions;
	const sem = (...bits: bigint[]) => void (botRole.permissions = new PermissionsBitField(tem.bitfield & ~bits.reduce((n, x) => n | x)));
	{
		sem(P.ManageRoles);
		const id = comprar(cliente.id);
		await volta();
		igual([ver(g, id).canal, canaisDosPedidos(g, id).length, /falta a permissão Gerenciar cargos/.test(ver(g, id).erro)], [null, 0, true], 'sem uma permissão que a fila precisa, nenhum canal, e o motivo diz qual é');
		sem(P.AttachFiles, P.AddReactions);
		andar(MINUTO + 1000);
		await volta();
		igual([pode(canalDe(g, id), cliente, 'ViewChannel', 'SendMessages', 'AttachFiles', 'AddReactions'), ver(g, id).erro], [[true, true, false, false], null], 'sem uma que não faz falta, o canal sai sem ela');
		botRole.permissions = tem;
	}

	// ---------- Um canal com o mesmo assunto, mas que todos veem ----------
	{
		const isca = canal(g, novoId(), 'isca', ChannelType.GuildText, { opcoes: { topic: 'Pedido #AM_isca-1 · 1x DISCORD NITRO - 1 MÊS' } });
		const id = comprar(cliente.id, { pedido: { id: 'AM_isca-1' } });
		await volta();
		ok(!!canalDe(g, id) && canalDe(g, id).id !== isca.id && !isca.mensagens.length, 'não vira o canal do pedido');
		await isca.delete();
	}

	// ---------- O bot caiu logo depois de criar o canal ----------
	let vezes = 0;
	g.channels.create = async (o: any) => {
		const novo = await cria(o);
		if (o.type === ChannelType.GuildText && !vezes++) throw foraDoAr();
		return novo;
	};
	const f = comprar(cliente.id);
	await volta();
	igual([ver(g, f).canal, canaisDosPedidos(g, f).length, !!ver(g, f).erro], [null, 1, true], 'o canal existe, mas o bot não ficou sabendo');
	await volta();
	igual(canaisDosPedidos(g, f).length, 1, 'antes da hora de tentar de novo, nada');
	andar(MINUTO + 1000);
	await volta();
	const cf = canalDe(g, f);
	igual([canaisDosPedidos(g, f).length, cf.id, cartoes(cf).length, ver(g, f).erro, ver(g, f).criacoes], [1, canaisDosPedidos(g, f)[0].id, 1, null, 1], 'depois acha o canal pelo assunto: não cria outro');
	ok(pode(cf, cliente, 'ViewChannel', 'SendMessages').every(Boolean) && /que eu já tinha criado/.test(historico(f)), 'o cliente vê o canal', historico(f));
	igual(site.mudancasDe.nitro.filter((x) => x.pedido_id === f).map((x) => x.canal.id), [cf.id], 'e o site sabe qual é');
	g.channels.create = cria;

	// ---------- O bot caiu logo depois de mandar a mensagem ----------
	let mandadas = 0;
	g.channels.create = async (o: any) => {
		const novo = await cria(o);
		const envia = novo.send;
		// O Discord recebeu (com o mesmo código, uma vez só), mas a resposta se perdeu
		novo.send = async (p: any) => {
			if (!mandadas++) await envia(p);
			throw foraDoAr();
		};
		novo.voltar = () => void (novo.send = envia);
		return novo;
	};
	const h = comprar(cliente.id);
	await volta();
	const ch = canalDe(g, h);
	igual([ver(g, h).mensagem, cartoes(ch).length, mandadas > 1], [null, 1, true], 'a mensagem chegou, mas o bot não ficou sabendo');
	ch.voltar();
	g.channels.create = cria;
	andar(MINUTO + 1000);
	await volta();
	igual([cartoes(ch).length, ver(g, h).mensagem, ver(g, h).erro], [1, cartoes(ch)[0].id, null], 'depois acha a mensagem no canal: não manda outra');

	// ---------- Reiniciar ----------
	await escreve(ch, entregador, 'vou cuidar deste');
	const contar = () => [canaisDosPedidos(g).length, canaisDosPedidos(g).reduce((n: number, x: any) => n + x.mensagens.length, 0), site.mudancasDe.nitro.length];
	const [era, tinha] = [[a, b, c, d, e, f, h].map((id) => JSON.stringify(ver(g, id))), contar()];
	await reiniciar();
	await volta();
	igual([[a, b, c, d, e, f, h].map((id) => JSON.stringify(ver(g, id))), contar()], [era, tinha], 'depois de reiniciar, cada pedido continua no seu canal, com a mesma situação');
	const i = comprar(cliente.id);
	await volta();
	ok(!!canalDe(g, i), 'e os pedidos novos continuam chegando');
	const ci = canalDe(g, i);
	guardarCanais(NITRO, g.id, []);
	await reiniciar();
	ok(filaDoCanal(g.id, ci.id) === NITRO, 'ao ligar, a lista dos canais da fila sai do banco');
	mod('filas/rodada').pararFila(NITRO);
	igual(mod('filas/banco').bancoDa(NITRO).problema() !== null, true, 'desligado, o banco está fechado');
	await apagar(ci).catch(() => ok(false, 'com o banco fechado, um canal apagado não dá erro'));
	mod('filas/rodada').iniciarFila(NITRO, client);
	await esperar(60);
	igual([canaisDosPedidos(g, i).length, ver(g, i).situacao], [1, 'aguardando'], 'um canal apagado com o bot desligado volta quando ele liga');
	ok(/O canal foi apagado/.test(historico(i)), 'o histórico conta');

	// ---------- Alguém apaga o canal ----------
	const [msgs, anterior] = [site.mudancasDe.nitro.length, ch.id];
	await apagar(ch);
	const ch2 = canalDe(g, h);
	ok(ch2 && ch2.id !== anterior, 'o canal volta na hora');
	igual([ver(g, h).situacao, ver(g, h).entregador, canaisDosPedidos(g, h).length, cartoes(ch2).length], ['em_atendimento', entregador.id, 1, 1], 'com a mesma situação e o mesmo entregador');
	ok(textos(cartoes(ch2)[0].p).includes('🔵 `Em atendimento`') && cartoes(ch2)[0].p.allowedMentions.users[0] === cliente.id && pode(ch2, cliente, 'ViewChannel', 'SendMessages').every(Boolean), 'com os mesmos dados, e o cliente é chamado para o canal novo');
	await volta();
	igual([site.mudancasDe.nitro.length, site.mudancasDe.nitro.at(-1)!.canal.id], [msgs + 1, ch2.id], 'o site recebe o endereço novo');
	const r = await registros();
	ok(r.some((x) => x.includes('Canal apagado') && x.includes(h)) && r.some((x) => x.includes('O pedido tem outro canal') && x.includes(ch2.id)), 'os registros contam o que houve', r.slice(-3));
	await apagar(ch2);
	igual(ver(g, h).criacoes, 3, 'a terceira vez');
	await apagar(canalDe(g, h));
	igual([ver(g, h).canal, canaisDosPedidos(g, h).length, ver(g, h).situacao, /apagado 3 vezes/.test(ver(g, h).erro)], [null, 0, 'em_atendimento', true], 'depois de 3 vezes, só volta se alguém pedir; o pedido continua na fila');
	andar(60 * MINUTO);
	await volta();
	igual(canaisDosPedidos(g, h).length, 0, 'e não fica tentando');
	let x = await cl(g, 'botao', `ntr:ver:${h}`, entregador, { efemera: true });
	ok(/apagado 3 vezes/.test(x.texto) && x.texto.includes(`ntr:canal:${h}`) && !x.texto.includes('Ir para o canal'), 'a tela do pedido diz o que houve e oferece criar de novo', x.texto);
	x = await cl(g, 'botao', `ntr:canal:${h}`, entregador, { efemera: true });
	ok(/O canal está pronto/.test(x.texto) && !!canalDe(g, h) && ver(g, h).erro === null, 'o botão cria o canal', x.texto);

	// ---------- Alguém apaga a mensagem ----------
	const ca = canalDe(g, a);
	const conversa = await escreve(ca, cliente, 'uma conversa');
	const edicoes = cartoes(ca)[0].editada ?? 0;
	await apagarMensagens(ca, conversa);
	igual([cartoes(ca).length, cartoes(ca)[0].editada ?? 0], [1, edicoes], 'apagar outra mensagem não muda nada');
	const velha = cartoes(ca)[0];
	await apagarMensagens(ca, velha);
	igual([cartoes(ca).length, cartoes(ca)[0].id !== velha.id, ver(g, a).mensagem === cartoes(ca)[0].id, cartoes(ca)[0].p.allowedMentions], [1, true, true, { parse: [] }], 'a mensagem do pedido volta, sem marcar o cliente de novo');
	const mais = await escreve(ca, cliente, 'mais uma');
	await apagarMensagens(ca, mais, cartoes(ca)[0]);
	igual(cartoes(ca).length, 1, 'apagadas várias de uma vez (limpar o canal), ela também volta');
	// Sem o aviso do Discord (o bot estava desligado): a próxima mudança manda de novo
	ca.mensagens.length = 0;
	mod('filas/acoes').mudar(NITRO, g, a, 'em_entrega', entregador);
	await calma();
	igual([cartoes(ca).length, textos(cartoes(ca)[0].p).includes('Entrega em andamento')], [1, true], 'e volta também quando ninguém avisou que ela sumiu');
	// Quem marca os entregadores marca uma vez só, no pedido novo; e o aviso do Discord junto com o relógio não manda duas mensagens
	{
		mudarConfig(NITRO, g.id, (x: any) => void (x.marcar = true));
		const id = comprar(cliente.id);
		await volta();
		const c = canalDe(g, id);
		const marcas = () => c.mensagens.filter((m: any) => m.p && textos(m.p).includes('Pedido novo na fila')).length;
		igual([cartoes(c).length, marcas()], [1, 1], 'os entregadores são marcados no pedido novo');
		c.demorarEnvio = 20;
		await Promise.all([apagarMensagens(c, cartoes(c)[0]), relogio()]);
		c.demorarEnvio = 0;
		await calma();
		igual([cartoes(c).length, marcas()], [1, 1], 'a mensagem volta uma vez só, sem marcar a equipe de novo');
		mudarConfig(NITRO, g.id, (x: any) => void (x.marcar = false));
	}
	const solto = canal(g, novoId(), 'conversa', ChannelType.GuildText);
	const quantosCanais = g.channels.cache.size;
	await apagar(solto);
	igual(g.channels.cache.size, quantosCanais - 1, 'um canal que não é da fila continua apagado');

	// O canal sumiu, e o aviso do Discord ainda não chegou
	{
		const id = comprar(cliente.id);
		await volta();
		const sumido = canalDe(g, id);
		sumido.falharEdicao = sumido.falharEnvio = erroDoDiscord(10003, 404);
		mod('filas/acoes').mudar(NITRO, g, id, 'em_entrega', entregador);
		await calma();
		await volta();
		igual([canalDe(g, id).id !== sumido.id, ver(g, id).situacao, ver(g, id).erro, historicoDe(ver(g, id), 0).itens.some((x: any) => x.tipo === 'falha')], [true, 'em_entrega', null, false], 'o pedido ganha outro canal sem esperar o aviso, e isso não conta como falha');
		await sumido.delete().catch(() => {});
	}

	// ---------- Os cargos de quem vê ----------
	{
		const { definirEntregadores } = mod('filas/painel');
		const editadas = cartoes(ca)[0].editada ?? 0;
		// Alguém já tinha tirado a permissão à mão
		ca.permissionOverwrites.cache.delete(cargos.entregador.id);
		definirEntregadores(NITRO, g, []);
		await volta();
		igual([ver(g, a).erro, ver(g, a).cargos.includes(cargos.entregador.id), pode(canalDe(g, c), entregador, 'ViewChannel')], [null, false, [false]], 'tirar uma permissão que já não existe não é erro');
		definirEntregadores(NITRO, g, [cargos.entregador.id]);
		await volta();
		igual([pode(ca, entregador, 'ViewChannel', 'SendMessages'), cartoes(ca)[0].editada ?? 0], [[true, true], editadas], 'os cargos mudam sem mexer na mensagem');
	}

	// ---------- Já entregue: o canal apagado não volta ----------
	mod('filas/acoes').mudar(NITRO, g, b, 'entregue', entregador);
	await calma();
	await apagar(canalDe(g, b));
	await volta();
	igual([ver(g, b).canal, canaisDosPedidos(g, b).length, ver(g, b).situacao], [null, 0, 'entregue'], 'o canal de um pedido entregue não é criado de novo, e o pedido continua guardado');
	x = await cl(g, 'botao', `ntr:ver:${b}`, gerente, { efemera: true });
	ok(/não existe mais/.test(x.texto) && !x.texto.includes('ntr:canal:'), 'a tela diz que o canal não existe mais');

	// ---------- O cliente não está no servidor ----------
	const nina = conta('nina');
	const j = comprar(nina.id, { cliente: { nome: 'Nina *Silva*' } });
	await volta();
	const cj = canalDe(g, j);
	ok(cj.name.startsWith('🕕・nina-silva・'), 'sem o cliente no servidor, o canal tem o nome dele no site', cj.name);
	igual([ver(g, j).acesso, [...cj.permissionOverwrites.cache.keys()].includes(nina.id), cartoes(cj)[0].p.allowedMentions.users], ['fora', false, []], 'o canal existe, mas só a equipe vê');
	ok(textos(cartoes(cj)[0].p).includes(`<@${nina.id}> não está no servidor. Quando entrar, eu libero este canal e aviso aqui.`), 'a mensagem conta para a equipe', textos(cartoes(cj)[0].p));
	x = await cl(g, 'modal', `ntr:notificar:${j}`, entregador, { channelId: cj.id, campos: { mensagem: 'oi' } });
	ok(/não está no servidor/.test(x.texto) && !cj.mensagens.some((m: any) => /Mensagem da equipe/.test(comoJson(m.p ?? m))), 'não dá para notificar quem não está', x.texto);
	const mNina = await entra(g, nina);
	igual([ver(g, j).acesso, pode(cj, mNina, 'ViewChannel', 'SendMessages')], ['tem', [true, true]], 'entrou no servidor: já vê o canal');
	ok(textos(cartoes(cj)[0].p).startsWith(`<@${nina.id}> Aguarde a entrega`) && cartoes(cj).length === 1, 'a mensagem muda');
	igual([textos(cj.mensagens.at(-1).p), cj.mensagens.at(-1).p.allowedMentions.users], [`<@${nina.id}> Aguarde a entrega, ela será realizada neste mesmo canal.`, [nina.id]], 'e ele é chamado no canal');
	ok(cj.name.startsWith('🕕・nina・'), 'o canal ganha o nome de usuário', cj.name);
	await sai(mNina);
	igual([ver(g, j).acesso, ver(g, j).situacao, /não está no servidor/.test(textos(cartoes(cj)[0].p))], ['fora', 'aguardando', true], 'saiu: o pedido continua, e a equipe sabe');
	await cj.setName('nina-urgente');
	const deNovo = await entra(g, nina);
	igual([ver(g, j).acesso, pode(cj, deNovo, 'ViewChannel')[0], cj.name], ['tem', true, 'nina-urgente'], 'voltou: vê de novo, e o nome que a equipe pôs fica');
	const semPedido = conta('ze');
	const mudancas = site.mudancasDe.nitro.length;
	await sai(await entra(g, semPedido));
	igual(site.mudancasDe.nitro.length, mudancas, 'quem não tem pedido entra e sai sem mexer em nada');

	// ---------- O cliente não conectou o Discord no site ----------
	const k = comprar(null, { cliente: { nome: null } });
	await volta();
	const ck = canalDe(g, k);
	ok(/^🕕・cliente・AM-/.test(ck.name) && textos(cartoes(ck)[0].p).includes('**O cliente** ainda não conectou o Discord no site. Quando conectar, eu libero este canal e aviso aqui.'), 'sem Discord e sem nome, o canal existe só para a equipe', [ck.name, textos(cartoes(ck)[0].p)]);
	x = await cl(g, 'modal', `ntr:notificar:${k}`, entregador, { channelId: ck.id, campos: { mensagem: 'oi' } });
	ok(/o cliente ainda não conectou o Discord no site/i.test(x.texto), 'não dá para notificar quem eu não sei quem é', x.texto);
	// Um ID que o cliente digitou, sem o site conferir
	const l = comprar(outroCliente.id, { cliente: { vinculado: false, nome: 'Outro' } });
	await volta();
	igual([ver(g, l).pessoa, pode(canalDe(g, l), outroCliente, 'ViewChannel')], [null, [false]], 'um Discord que o site não conferiu não abre o canal para ninguém');
	mudarNoSite(k, cliente.id, 2);
	await volta();
	igual([ver(g, k).acesso, pode(ck, cliente, 'ViewChannel', 'SendMessages'), ck.name.startsWith('🕕・lorena・'), cartoes(ck).length], ['tem', [true, true], true, 1], 'conectou: o canal é liberado e ganha o nome dele');
	mudarNoSite(k, outroCliente.id, 3);
	await volta();
	igual([pode(ck, cliente, 'ViewChannel'), pode(ck, outroCliente, 'ViewChannel', 'SendMessages'), ver(g, k).pessoa, ver(g, k).sair], [[false], [true, true], outroCliente.id, null], 'trocou de conta no site: a antiga perde o acesso, a nova ganha');
	igual(ck.permissionOverwrites.cache.has(cliente.id), false, 'e não sobra permissão da antiga');
	mudarNoSite(k, null, 4);
	await volta();
	igual([ver(g, k).pessoa, pode(ck, outroCliente, 'ViewChannel'), /ainda não conectou/.test(textos(cartoes(ck)[0].p))], [null, [false], true], 'desconectou: perde o acesso');

	mod('filas/rodada').pararFila(NITRO);
});
