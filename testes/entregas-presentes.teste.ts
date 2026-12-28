/* Presentes de terceiros: o aviso do site abre o canal com quem comprou, ele diz quem recebeu, e o atendimento passa inteiro para essa pessoa. */
import { ChannelType, HORA, MINUTO, andar, iso, site } from './apoio/site';
import { botaoDe, canal, client, comoJson, conferir, dms, foraDoAr, igual, membro, novoId, ok, textos, usuario } from './apoio/discord';
import { calma, entra, lojaCom, mod, pode, sai } from './apoio/filas';
import * as dec from './apoio/decoracoes';
import * as nit from './apoio/nitro';
import { cl, tela } from './apoio/entregas';

/** O catálogo da loja: só o Nitro Gaming é entregue sozinho. */
const loja = { fora: false };
const naLoja = (id: string, name: string, automatic: boolean, mais: any = {}) => ({ id, name, active: true, url: `https://loja.exemplo/${id}`, category_id: null, has_variants: false, unit_amount: 1000, compare_at_amount: null, images: [], currency: 'BRL', inventory_tracked: false, available_quantity: null, delivery: { type: automatic ? 'stock' : 'manual', automatic }, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...mais });
const buscar = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any) => {
	const url = new URL(String(u));
	if (url.hostname !== 'api.ereemby.app' || !/\/(products|variants)$/.test(url.pathname)) return buscar(u, init);
	if (loja.fora) throw foraDoAr();
	const items = url.pathname.endsWith('products') ? [naLoja('prod_nitro', 'DISCORD NITRO', false), naLoja('prod_auto', 'Nitro Gaming automático', true), naLoja('prod_dec', 'Decorações de Perfil', false)] : [];
	return new Response(JSON.stringify({ items, next_cursor: null }), { headers: { 'content-type': 'application/json' } });
}) as any;

const LINK = 'https://loja.exemplo/presente?g=segredo-do-presente&s=s3gr3d0';
let n = 0;
const criado = (produto: string, comprador: any, { pedido = `ord_presente_${n + 1}`, ...mais }: any = {}) => ({
	id: `gft_${++n}`, versao: 1, tipo: 'GIFT_CREATED', criado_em: iso(),
	presente: { id: `prs_${n}`, codigo: `RDN-COD${n}`, produto, produto_id: 'prod_nitro', opcao_id: null, valor_centavos: 2099, moeda: 'BRL', link: LINK, criado_em: iso(), de: 'Fulano de Tal', para: 'Beltrano', ...mais },
	criador: { nome: comprador ? 'lorena' : 'Fulano de Tal', discord_id: comprador?.id ?? null },
	pedido: { id: pedido }, resgate: null,
});

conferir('presentes de terceiros', async () => {
	const s = await lojaCom([nit.NITRO, dec.DECORACOES], '770000000000000083');
	const { g, cargos, pessoas, registros } = s;
	const { admin, gerente, entregador, cliente, outroCliente } = pessoas;
	const maria = membro(g, novoId(), [cargos.membro]);
	maria.user.username = 'maria';
	const joao = membro(g, novoId(), [cargos.membro]);
	joao.user.username = 'joao';
	const P = require('discord.js').PermissionsBitField;
	const meu = g.members.me.roles.botRole;
	meu.permissions = new P(meu.permissions.bitfield | P.Flags.SendMessagesInThreads | P.Flags.CreatePublicThreads);
	const forum = canal(g, novoId(), '✅・pedidos-entregues', ChannelType.GuildForum);
	await cl(g, 'botao', 'ent:sozinho', admin);
	igual(forum.posts.length, 6, 'a Central está ligada');
	await cl(g, 'botao', 'prs:ligar', admin);
	ok(mod('presentes/dados').lerConfig(g.id).ativo, 'os avisos de presentes estão ligados');
	const F = { nitro: nit.NITRO, decoracoes: dec.DECORACOES } as const;
	const ver = (f: keyof typeof F, id: string) => mod('filas/pedidos').verPedido(F[f], g.id, id);
	const doCanal = (f: keyof typeof F, id: string) => g.channels.cache.get(ver(f, id)?.canal);
	const volta = async () => {
		andar(MINUTO + 1000);
		await mod('presentes/canal').rodadaDosPresentes(client);
		for (const f of Object.values(F)) await mod('filas/rodada').rodadaDaFila(f, client);
		await calma();
		await mod('entregues/motor').rodadaDasEntregas(client);
		await calma();
	};
	const chega = async (...x: any[]) => (site.avisosDe.presentes.push(...x), await volta());
	const cartao = (c: any) => c.mensagens.find((m: any) => comoJson(m.p).includes(':status:')).p;
	const botao = (id: string, quem: any, op: any = {}) => cl(g, 'botao', id, quem, op);
	const escolher = (id: string, quem: any, alvo: any, op: any = {}) => cl(g, 'usuarios', id, quem, { efemera: true, usuarios: alvo ? [alvo] : [], ...op });

	// ---------- O canal ----------
	const a = criado('Discord Nitro 1 mês', cliente);
	await chega(a);
	const id = a.pedido.id;
	const c = doCanal('nitro', id);
	{
		const p = ver('nitro', id);
		igual([c?.name, c?.parent?.name], ['🎁・presente-nitro-lorena', '📂 FILA DE ESPERA'], 'o presente de Nitro abre um canal na fila que já existia');
		igual([p.id, p.presente, p.presenteador, p.pessoa, p.presenteado, p.situacao], [id, a.presente.id, cliente.id, cliente.id, null, 'aguardando'], 'com a compra, o comprador e a situação guardados');
		igual([pode(c, cliente, 'ViewChannel', 'SendMessages'), pode(c, entregador, 'ViewChannel', 'SendMessages'), pode(c, admin, 'ViewChannel'), pode(c, maria, 'ViewChannel'), pode(c, outroCliente, 'ViewChannel')], [[true, true], [true, true], [true], [false], [false]], 'veem: quem comprou e a equipe');
		const x = cartao(c);
		tela('Presente sem dono', x);
		const t = textos(x);
		for (const parte of ['ENTREGA DE PRESENTE', '📦 **Produto:**', 'Discord Nitro 1 mês', '🆔 **Pedido:**', `#${id}`, `🎁 **Presenteador:** <@${cliente.id}>`, '👤 **Presenteado:** Ainda não identificado.', '📅 **Data da compra:**', 'Para continuar com a entrega, precisamos identificar quem recebeu este presente.']) ok(t.includes(parte), `o cartão tem: ${parte}`, t);
		ok(!!botaoDe(x, `ntr:presente:${id}`) && !/20,99/.test(t), 'com o botão, e sem o preço');
		const tudo = JSON.stringify([...g.channels.cache.values()].filter((y: any) => /presente-nitro/.test(y.name)).map((y: any) => y.mensagens.map((m: any) => comoJson(m.p)))) + JSON.stringify(mod('filas/banco').bancoDa(nit.NITRO).todos('SELECT * FROM pedidos'));
		ok(!tudo.includes('s3gr3d0') && !tudo.includes('Fulano de Tal') && !tudo.includes('RDN-COD'), 'o link, o código e o nome civil do presente não vão para o canal nem para o banco da fila');
	}

	// ---------- Repetir não abre outro ----------
	await chega(a, { ...a, id: 'gft_outro' });
	igual(nit.canaisDosPedidos(g).length, 1, 'o mesmo aviso de novo não abre outro canal');

	// ---------- Quem pode ----------
	{
		let x = await botao(`ntr:presente:${id}`, outroCliente);
		ok(/só quem comprou o presente/i.test(x.texto) && x.efemera !== false, 'um estranho não identifica');
		x = await escolher(`ntr:presenteado:${id}`, outroCliente, outroCliente);
		x = await escolher(`ntr:presenteado:${id}`, entregador, maria);
		ok(!ver('nitro', id).transferido, 'nem mandando o menu direto, nem um entregador comum');
		x = await botao(`ntr:presente:${id}`, cliente);
		tela('Escolher o presenteado', x.ultimo);
		const menu = JSON.parse(comoJson(x.ultimo)).flatMap?.((y: any) => y) ?? [];
		const j = comoJson(x.ultimo);
		ok(j.includes('"type":5') && j.includes(`ntr:presenteado:${id}`) && j.includes('"max_values":1') && /Selecione o usuário que deseja adicionar ao ticket:/.test(textos(x.ultimo)), 'o presenteador recebe o menu de pessoas do Discord, de uma pessoa só', menu);
		ok((x.ultimo.flags & 64) === 64, 'só ele vê');
		for (const [alvo, motivo, nome] of [[cliente, /você não pode escolher você mesmo/i, 'ele mesmo'], [usuario(novoId(), 'robozinho', { bot: true }), /bot não recebe presentes/i, 'um bot'], [usuario(novoId(), 'de-fora'), /não está neste servidor/i, 'quem não está no servidor'], [null, /Selecione o usuário/, 'ninguém']] as const) {
			x = await escolher(`ntr:presenteado:${id}`, cliente, alvo);
			ok(motivo.test(textos(x.ultimo)) && !ver('nitro', id).transferido, `não dá para escolher ${nome}`, textos(x.ultimo));
		}
		x = await cl(g, 'botao', `ntr:entregue-sim:${id}`, entregador, { efemera: true });
		ok(/falta identificar quem recebeu/i.test(textos(x.ultimo)) && ver('nitro', id).situacao !== 'entregue', 'um entregador não entrega antes de saber de quem é');
	}

	// ---------- A transferência ----------
	{
		// Dois cliques ao mesmo tempo, em pessoas diferentes
		const [x, y] = await Promise.all([escolher(`ntr:presenteado:${id}`, cliente, maria), escolher(`ntr:presenteado:${id}`, cliente, joao)]);
		await volta();
		const p = ver('nitro', id);
		igual([p.presenteador, p.presenteado, p.pessoa, p.cliente, p.transferidoPor], [cliente.id, maria.id, maria.id, 'maria', cliente.id], 'a presenteada vira a cliente do pedido');
		tela('Presenteado escolhido', x.ultimo);
		ok(/agora é o cliente deste pedido/.test(textos(x.ultimo)) && /já foi identificado/.test(textos(y.ultimo)), 'só a primeira escolha vale', textos(y.ultimo));
		igual([pode(c, maria, 'ViewChannel', 'SendMessages', 'AttachFiles', 'ReadMessageHistory'), pode(c, cliente, 'ViewChannel'), pode(c, joao, 'ViewChannel'), pode(c, entregador, 'ViewChannel'), pode(c, gerente, 'ViewChannel')], [[true, true, true, true], [false], [false], [true], [true]], 'ela ganha o canal, quem comprou perde, e a equipe continua');
		igual([c.name, nit.canaisDosPedidos(g).length], ['🎁・presente-nitro-maria', 1], 'o canal é o mesmo, com o nome dela');
		const depois = cartao(c);
		tela('Presente com dono', depois);
		const t = textos(depois);
		for (const parte of [`🎁 **Presenteador:** <@${cliente.id}>`, `👤 **Presenteado:** <@${maria.id}>`, '🪪 **Discord ID:**', maria.id, '🟢 **Presenteado identificado com sucesso!**']) ok(t.includes(parte), `o cartão agora tem: ${parte}`, t);
		ok(!botaoDe(depois, `ntr:presente:${id}`) && c.mensagens.filter((m: any) => comoJson(m.p).includes('ENTREGA DE PRESENTE')).length === 1, 'na mesma mensagem, sem o botão');
		ok(c.mensagens.some((m: any) => m.p.allowedMentions?.users?.includes(maria.id)), 'e ela é chamada no canal');
		const r = (await registros()).filter((z) => /TRANSFERÊNCIA DE PRESENTE REALIZADA/i.test(z));
		igual(r.length, 1, 'um registro da transferência');
		for (const parte of ['Discord Nitro 1 mês', id, `<@${cliente.id}>`, `<@${maria.id}>`, maria.id, 'Transferência concluída', 'Data']) ok(r[0].includes(parte), `o registro tem: ${parte}`, r[0]);
		tela('Registro da transferência', s.logs.mensagens.find((m: any) => /TRANSFERÊNCIA DE PRESENTE/i.test(comoJson(m.p))).p);
		// Mais ninguém muda
		let z = await botao(`ntr:presente:${id}`, cliente);
		ok(/já foi identificado/.test(z.texto), 'quem comprou não muda de novo');
		z = await escolher(`ntr:presenteado:${id}`, maria, joao);
		igual(ver('nitro', id).presenteado, maria.id, 'nem a presenteada passa adiante');
	}

	// ---------- Reiniciar e corrigir ----------
	await nit.reiniciar();
	{
		igual([ver('nitro', id).pessoa, doCanal('nitro', id)?.id, nit.canaisDosPedidos(g).length], [maria.id, c.id, 1], 'depois de reiniciar, tudo igual');
		let x = await cl(g, 'botao', `ntr:ver:${id}`, gerente, { efemera: true });
		tela('Pedido de presente, para a equipe', x.ultimo);
		ok(botaoDe(x.ultimo, `ntr:presente:${id}`)?.label === 'Corrigir presenteado', 'quem cuida da fila pode corrigir');
		ok(!botaoDe((await cl(g, 'botao', `ntr:ver:${id}`, entregador, { efemera: true })).ultimo, `ntr:presente:${id}`), 'um entregador, não');
		x = await escolher(`ntr:presenteado:${id}`, gerente, cliente);
		ok(/é quem comprou o presente/.test(textos(x.ultimo)), 'nem a equipe escolhe quem comprou');
		await escolher(`ntr:presenteado:${id}`, gerente, joao);
		await volta();
		igual([ver('nitro', id).pessoa, ver('nitro', id).transferidoPor, pode(c, joao, 'ViewChannel'), pode(c, maria, 'ViewChannel'), pode(c, cliente, 'ViewChannel')], [joao.id, gerente.id, [true], [false], [false]], 'corrigido: só o novo vê');
		ok((await registros()).some((z) => /presenteado corrigido/i.test(z) && z.includes(maria.id) && z.includes(joao.id)), 'com quem era antes, no registro');
		x = await cl(g, 'botao', `ntr:hist:${id}:0`, gerente, { efemera: true });
		tela('Histórico do presente', x.ultimo);
		const t = textos(x.ultimo);
		ok(/Atendimento transferido/.test(t) && /Presenteado corrigido/.test(t) && /presente comprado para outra pessoa/.test(t), 'o histórico guarda tudo', t);
	}

	// ---------- O site: a compra na fila e o resgate ----------
	{
		const avisos = site.mudancasDe.nitro.length;
		site.avisosDe.nitro.push(nit.aviso(cliente.id, { pedido: { id } }));
		await nit.volta();
		await calma();
		const p = ver('nitro', id);
		igual([p.pessoa, p.presenteador, p.sequencia, nit.canaisDosPedidos(g).length, pode(c, cliente, 'ViewChannel')], [joao.id, cliente.id, 1, 1, [false]], 'a compra que o site manda depois é o mesmo pedido, e não devolve o canal a quem comprou');
		await nit.volta();
		ok(site.mudancasDe.nitro.length > avisos, 'e o site fica sabendo como ele está');
		await chega({ ...a, id: 'gft_resgate', tipo: 'GIFT_REDEEMED', resgate: { em: iso(), identificado: true, nome: 'joao', email: 'joao@exemplo.com', discord_id: joao.id } });
		const t = textos((await cl(g, 'botao', `ntr:hist:${id}:0`, gerente, { efemera: true })).ultimo);
		ok(/O presente foi aberto no site/.test(t) && !/joao@exemplo/.test(t) && ver('nitro', id).situacao === 'aguardando', 'o resgate no site só vira uma nota');
	}

	// ---------- A entrega ----------
	{
		dms.length = 0;
		await cl(g, 'botao', `ntr:entregue-sim:${id}`, entregador, { efemera: true });
		await volta();
		const e = mod('entregues/registro').entregaSalva(g.id, 'nitro', id);
		igual([e.pessoa, e.quem, e.publicacao, e.dm, dms.map((d) => d.para)], [joao.id, entregador.id, 'publicada', 'enviada', [joao.id]], 'a entrega e a DM são de quem recebeu');
		const m = g.channels.cache.get(mod('entregues/dados').lerConfig(g.id).destinos.nitro).mensagens.at(-1);
		ok(textos(m.p).includes(`<@${joao.id}>`) && m.p.allowedMentions.users.includes(joao.id) && !m.p.allowedMentions.users.includes(cliente.id), 'publicada com ele marcado');
		tela('Presente publicado', m.p);
		const x = await escolher(`ntr:presenteado:${id}`, gerente, maria);
		ok(/já está como \*\*Entregue\*\*/.test(textos(x.ultimo)) && ver('nitro', id).pessoa === joao.id, 'depois de entregue não troca mais');
	}

	// ---------- Decoração, com a compra já na fila ----------
	{
		const compra = dec.comprar(cliente.id);
		await dec.volta();
		const antes = doCanal('decoracoes', compra);
		ok(!!antes && !/presente/.test(antes.name), 'a compra abriu o canal normal');
		await chega(criado('Decorações de Perfil', cliente, { pedido: compra, produto_id: 'prod_dec' }));
		igual([doCanal('decoracoes', compra).id, doCanal('decoracoes', compra).name, dec.canaisDosPedidos(g).length], [antes.id, '🎨・presente-decoracao-lorena', 1], 'o aviso do presente muda esse canal, sem abrir outro');
		ok(!!botaoDe(cartao(antes), `dcr:presente:${compra}`), 'e o cartão pede o presenteado');
		tela('Presente de decoração', cartao(antes));
		// Quem já vê o canal: só muda a propriedade
		await escolher(`dcr:presenteado:${compra}`, cliente, entregador);
		await volta();
		igual([ver('decoracoes', compra).pessoa, pode(antes, entregador, 'ViewChannel', 'SendMessages'), pode(antes, cliente, 'ViewChannel')], [entregador.id, [true, true], [false]], 'quem já estava no canal assume, e quem comprou sai');
	}

	// ---------- Mais de um presente na mesma compra ----------
	{
		const um = criado('Discord Nitro 1 mês', outroCliente), dois = criado('Discord Nitro 1 mês', outroCliente, { pedido: um.pedido.id });
		const antes = nit.canaisDosPedidos(g).length;
		await chega(um, dois);
		igual(nit.canaisDosPedidos(g).length, antes + 2, 'cada presente da mesma compra tem o próprio canal');
		ok(/cada presente tem o próprio canal/.test(textos(cartao(doCanal('nitro', dois.presente.id)))) && textos(cartao(doCanal('nitro', dois.presente.id))).includes(`#${um.pedido.id}`), 'com o número da compra nos dois');
		await escolher(`ntr:presenteado:${um.pedido.id}`, outroCliente, maria);
		await escolher(`ntr:presenteado:${dois.presente.id}`, outroCliente, joao);
		igual([ver('nitro', um.pedido.id).pessoa, ver('nitro', dois.presente.id).pessoa], [maria.id, joao.id], 'e o próprio presenteado');
	}

	// ---------- O que não abre canal ----------
	{
		const { filaDoPresente } = mod('filas/presentes');
		igual(['Discord Nitro 1 mês', 'NITRO', 'Decoração-de Perfil', 'Nitroglicerina', 'Desnitro', 'Hades'].map((x) => filaDoPresente(g.id, x)?.id ?? null), ['nitro', 'nitro', 'decoracoes', null, null, null], 'só vale a palavra inteira');
		igual(filaDoPresente('770000000000000099', 'Discord Nitro'), null, 'e só com a fila ligada');
		ok(/só quem comprou/.test(mod('filas/pedidos').transferir(nit.NITRO, g.id, id, { id: joao.id, nome: 'joao' }, { id: outroCliente.id, cuida: false }).erro), 'um estranho não transfere, nem por outro caminho');
		const antes = () => [nit.canaisDosPedidos(g).length, dec.canaisDosPedidos(g).length];
		const eram = antes();
		await chega(criado('Hades', cliente, { produto_id: 'prod_hades' }));
		igual(antes(), eram, 'um produto que não é das filas não abre canal');
		const auto = criado('Nitro Gaming automático', cliente, { produto_id: 'prod_auto' });
		await chega(auto);
		igual([antes(), ver('nitro', auto.pedido.id)], [eram, null], 'nem um que a loja entrega sozinha');
		ok((await registros()).some((x) => /Presente de entrega automática: não abri canal/i.test(x)), 'e isso fica no registro');
		loja.fora = true;
		andar(2 * MINUTO);
		const sem = criado('Discord Nitro 1 mês', cliente);
		await chega(sem);
		igual(antes(), eram, 'com a loja fora do ar, espera para conferir');
		for (let k = 0; k < 6; k++) (andar(HORA), await volta());
		igual(antes()[0], eram[0] + 1, 'e, se ela não volta, abre: as palavras da fila já dizem que é manual');
		loja.fora = false;
	}

	// ---------- Sem Discord e quem sai do servidor ----------
	{
		const sem = criado('Discord Nitro 1 mês', null);
		await chega(sem);
		const canalDele = doCanal('nitro', sem.pedido.id);
		ok(!!canalDele && !pode(canalDele, cliente, 'ViewChannel')[0] && !/<@null>/.test(textos(cartao(canalDele))), 'sem o Discord de quem comprou, o canal abre só com a equipe');
		tela('Presente sem Discord', cartao(canalDele));
		ok(/só quem comprou/i.test((await botao(`ntr:presente:${sem.pedido.id}`, cliente)).texto), 'e ninguém se passa por ele');
		// A equipe identifica à mão alguém que sai antes de o canal mudar
		await escolher(`ntr:presenteado:${sem.pedido.id}`, admin, maria);
		igual(pode(canalDele, maria, 'ViewChannel'), [true], 'um administrador identifica à mão');
		await sai(maria);
		await volta();
		igual(ver('nitro', sem.pedido.id).acesso, 'fora', 'quem recebeu saiu do servidor: a equipe fica sabendo');
		await entra(g, maria.user, cargos.membro);
		igual([ver('nitro', sem.pedido.id).acesso, ver('nitro', sem.pedido.id).pessoa], ['tem', maria.id], 'e ganha o canal quando volta');
	}

	// ---------- O Discord falha no meio da transferência ----------
	{
		const f = criado('Discord Nitro 1 mês', cliente);
		await chega(f);
		const canalDele = doCanal('nitro', f.pedido.id);
		const { create } = canalDele.permissionOverwrites, { delete: tirar, edit } = canalDele.permissionOverwrites;
		const cai = async () => { throw foraDoAr(); };
		Object.assign(canalDele.permissionOverwrites, { create: cai, delete: cai, edit: cai });
		const x = await escolher(`ntr:presenteado:${f.pedido.id}`, cliente, joao);
		ok(/Tento de novo sozinho/.test(textos(x.ultimo)) && ver('nitro', f.pedido.id).pessoa === joao.id, 'a transferência fica guardada, e diz que o canal ainda não mudou', textos(x.ultimo));
		Object.assign(canalDele.permissionOverwrites, { create, delete: tirar, edit });
		andar(HORA);
		await volta();
		igual([pode(canalDele, joao, 'ViewChannel'), pode(canalDele, cliente, 'ViewChannel')], [[true], [false]], 'e o relógio termina');
	}

	// ---------- O teste do painel ----------
	{
		const x = await botao('nitro:testar-presente', gerente);
		const teste = [...mod('filas/pedidos').osDeTeste(nit.NITRO, g.id)][0];
		tela('Presente de teste', x.ultimo);
		ok(!!teste?.presente && teste.presenteador === gerente.id && !!doCanal('nitro', teste.id), 'o painel cria um presente de teste', textos(x.ultimo));
		await escolher(`ntr:presenteado:${teste.id}`, gerente, joao);
		const antes = dms.length;
		await cl(g, 'botao', `ntr:entregue-sim:${teste.id}`, gerente, { efemera: true });
		await volta();
		igual([ver('nitro', teste.id).situacao, dms.length, mod('entregues/registro').entregaSalva(g.id, 'nitro', teste.id)], ['entregue', antes, null], 'que vai até o fim sem publicar nem mandar DM');
	}
	igual(site.assinaturaRuim, 0, 'tudo assinado');
	mod('entregues/motor').pararEntregues();
	mod('presentes/canal').pararPresentes();
	for (const f of Object.values(F)) mod('filas/rodada').pararFila(f);
}, { errosEsperados: /catálogo|loja/i });
