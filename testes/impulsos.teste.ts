/* A fila dos Impulsos Discord: o pedido que chega do site, o canal dele, a mensagem no canal da equipe, os três botões e a volta para o site. O motor é o das outras filas: o resto dele está nos testes nitro* e decoracoes*. */
import { ChannelType } from 'discord.js';
import { OUTRO, camposDoModal, canal, checarModal, checarPainel, comoJson, conferir, igual, membro, novoId, ok, textos } from './apoio/discord';
import { tela } from './apoio/entregas';
import { CONVITE, IMPULSOS, apagar, apagarMensagens, calma, canaisDosPedidos, canalDe, cartoes, comprar, conferirDocumento, escreve, loja, mod, mudarNoSite, noQuadro, pode, quadroDe, reiniciar, relogio, ver, volta } from './apoio/impulsos';
import { HORA, MINUTO, andar, cl, iso, site } from './apoio/site';

const { historicoDe } = mod('filas/pedidos');
const { lerConfig, mudarConfig } = mod('filas/dados');
const EMOJI = { emojiDoUsuario: true };
const contadas = (id: string) => site.mudancasDe.impulsos.filter((m) => m.pedido_id === id).map((m) => m.situacao);

conferir('fila dos Impulsos Discord', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await loja('840000000000000001', { ligar: false });
	const { cliente, outroCliente, entregador, outroEntregador, gerente, admin } = pessoas;
	const estranho = membro(g, OUTRO, [cargos.membro]);
	const tocar = (acao: string, id: string, quem: any, op: any = {}) => cl(g, 'botao', `ipl:${acao}:${id}`, quem, { channelId: quadroDe(g)?.id, ...op });
	const problema = (id: string, quem: any, campos: any) => cl(g, 'modal', `ipl:motivo:problema:${id}`, quem, { channelId: quadroDe(g).id, campos });
	const doQuadro = (id: string) => textos(noQuadro(g, id)[0].p);
	const botoes = (id: string) => noQuadro(g, id)[0].p.components.slice(1).flatMap((l: any) => l.toJSON().components);
	const concluir = async (id: string, quem: any) => (await tocar('entregue', id, quem), cl(g, 'botao', `ipl:entregue-sim:${id}`, quem, { efemera: true }));

	// ---------- Desligada ----------
	const p1 = comprar(cliente.id, { pedido: { total_centavos: 3493 } });
	await volta();
	igual([site.avisosDe.impulsos.length, canaisDosPedidos(g).length, quadroDe(g)], [1, 0, undefined], 'vem desligada: o pedido espera no site');

	// ---------- Ligar cria o canal da equipe ----------
	let x = await cl(g, 'botao', 'impulsos:ligar', admin);
	await calma();
	const q = quadroDe(g);
	ok(q?.name === '🚀・entregas-impulsos' && x.texto.includes(`<#${q.id}>`), 'ligar cria o canal da equipe, e diz qual é', x.texto);
	tela('Impulsos painel', x.ultimo);
	checarPainel('Painel dos Impulsos', x.ultimo, EMOJI);
	await relogio();
	igual([estranho, cliente, g.roles.everyone, entregador, gerente, admin].map((m) => pode(q, m, 'ViewChannel')[0]), [false, false, false, true, true, true], 'só a equipe vê esse canal');

	// ---------- O pedido chega ----------
	const c1 = canalDe(g, p1);
	igual([site.avisosDe.impulsos.length, c1.parent.name, c1.name.startsWith('🚀・lorena・ord-')], [0, '🚀 IMPULSOS DISCORD', true], 'o pedido vira um canal, na categoria dos impulsos');
	igual([pode(c1, cliente, 'ViewChannel'), pode(c1, outroCliente, 'ViewChannel')], [[true], [false]], 'só o cliente dele e a equipe veem');
	const cartao = textos(cartoes(c1)[0].p);
	ok(['`1x IMPULSOS DISCORD - 14 Impulsos Discord (MENSAL)`', '14 impulsos', CONVITE, 'Lorena', 'R$ 34,93', `<@${cliente.id}>`, '<t:'].every((t) => cartao.replace(/\u00a0/g, ' ').includes(t)), 'o canal mostra o convite, a quantidade, a opção, o nome, o Discord, o valor e a data', cartao);
	ok(!/Responda aqui|lo\*\*\*|exemplo\.com/.test(cartao), 'sem pergunta, porque o convite chegou, e sem o e-mail', cartao);
	checarPainel('Canal do pedido', { ...cartoes(c1)[0].p, allowedMentions: { parse: [] } }, EMOJI);
	tela('Impulsos canal', cartoes(c1)[0].p);

	igual(noQuadro(g, p1).length, 1, 'uma mensagem no canal da equipe');
	const m1 = noQuadro(g, p1)[0].p;
	const t1 = doQuadro(p1);
	ok(['NOVO PEDIDO — IMPULSOS DISCORD', '👤 **Cliente:** Lorena', `🆔 **Pedido:** \`#${p1}\``, '📦 **Produto:** `1x IMPULSOS DISCORD - 14 Impulsos Discord (MENSAL)`', '🚀 **Quantidade:** 14 impulsos', '💰 **Valor pago:** R$ 34,93', `🔗 **Servidor para impulsionar:** ${CONVITE}`, '📅 **Data:** <t:', '🟡 **Status:** Aguardando entrega manual.', cliente.id].every((t) => t1.replace(/\u00a0/g, ' ').includes(t)), 'com tudo o que o modelo pede', t1);
	igual(botoes(p1).map((b: any) => b.label), ['INICIAR ENTREGA', 'PEDIDO ENTREGUE', 'INFORMAR PROBLEMA', 'Abrir pedido', 'Canal do cliente'], 'e os botões');
	igual(m1.allowedMentions, { parse: [] }, 'sem marcar ninguém');
	ok(!comoJson(m1).includes('lo***'), 'nem o e-mail escondido aparece');
	checarPainel('Canal da equipe', m1, EMOJI);
	tela('Impulsos quadro novo', m1);
	ok((await registros()).some((r) => r.includes(p1) && r.includes(CONVITE)), 'o registro do pedido tem o convite');

	// ---------- Eventos repetidos e reinício ----------
	const antes = q.mensagens.length;
	mudarNoSite(p1, cliente.id, 1, { tipo: 'DISCORD_BOOST_ORDER_PAID' });
	mudarNoSite(p1, cliente.id, 1, { tipo: 'DISCORD_BOOST_ORDER_PAID' });
	await volta();
	await reiniciar();
	await volta();
	igual([q.mensagens.length, canaisDosPedidos(g, p1).length, cartoes(c1).length, site.avisosDe.impulsos.length], [antes, 1, 1, 0], 'o mesmo pedido de novo, e o bot reiniciado: nada se repete');
	// O bot caiu depois de mandar a mensagem e antes de guardar qual era
	mod('filas/banco').bancoDa(IMPULSOS).rodar('UPDATE pedidos SET quadro = NULL, quadroFeito = NULL, quadroCanal = NULL, quadroCartao = NULL WHERE id = ?', p1);
	await relogio();
	igual([noQuadro(g, p1).length, ver(g, p1).quadro], [1, noQuadro(g, p1)[0].id], 'acha a mensagem que já estava lá, em vez de mandar outra');

	// ---------- Quem pode ----------
	for (const [nome, quem] of Object.entries({ comprador: cliente, outroCliente, estranho })) {
		for (const acao of ['iniciar', 'entregue', 'entregue-sim', 'problema', 'status']) {
			x = await tocar(acao, p1, quem);
			ok(/só os entregadores autorizados/i.test(x.texto) && !x.modal, `${nome} não usa ${acao}`, x.texto);
		}
		x = await problema(p1, quem, { onde: ['link'], motivo: 'x' });
		ok(/só os entregadores autorizados/i.test(x.texto), `${nome} não informa problema`, x.texto);
	}
	igual([ver(g, p1).situacao, contadas(p1)], ['aguardando', ['aguardando']], 'e nada mudou');

	// ---------- Iniciar: dois ao mesmo tempo ----------
	const [a, b] = await Promise.all([tocar('iniciar', p1, entregador), tocar('iniciar', p1, outroEntregador)]);
	await calma();
	ok(/Entrega iniciada/.test(a.texto) && new RegExp(`já está como \\*\\*.*<@${entregador.id}>`).test(b.texto), 'dois tocam juntos: só o primeiro inicia, e o outro sabe com quem está', [a.texto, b.texto]);
	igual([ver(g, p1).situacao, ver(g, p1).entregador, ver(g, p1).iniciador, typeof ver(g, p1).iniciado], ['em_entrega', entregador.id, entregador.id, 'number'], 'fica guardado quem iniciou, e quando');
	igual([contadas(p1), site.mudancasDe.impulsos.at(-1)!.fila], [['aguardando', 'em_entrega'], 'discord_boost'], 'o site soube uma vez só');
	ok(/🔵 \*\*Status:\*\* Em andamento/.test(doQuadro(p1)) && doQuadro(p1).includes(`**Iniciada por:** <@${entregador.id}>`) && noQuadro(g, p1).length === 1, 'a mesma mensagem mudou', doQuadro(p1));
	igual(botoes(p1).map((k: any) => !!k.disabled).slice(0, 3), [true, false, false], 'e o botão de iniciar apagou');
	tela('Impulsos quadro andamento', noQuadro(g, p1)[0].p);

	// ---------- Problema ----------
	x = await tocar('problema', p1, entregador);
	checarModal('Informar problema', x.modal);
	igual([camposDoModal(x.modal), x.modal.toJSON().components[0].component.options.map((o: any) => o.value)], [['onde', 'motivo'], ['link', 'entrega', 'outro']], 'o formulário pergunta onde está o problema e o que aconteceu');
	x = await problema(p1, entregador, { onde: ['link'], motivo: '   ' });
	igual([/escreva o motivo/.test(x.texto), ver(g, p1).situacao], [true, 'em_entrega'], 'sem motivo não muda');
	await problema(p1, entregador, { onde: ['link'], motivo: 'O convite venceu @everyone [x](https://golpe.exemplo)' });
	await calma();
	ok(ver(g, p1).situacao === 'problema' && ver(g, p1).motivo.startsWith('Link do servidor: O convite venceu'), 'o motivo fica guardado, com o tipo', ver(g, p1).motivo);
	ok(/🔴 \*\*Status:\*\* Problema na entrega/.test(doQuadro(p1)) && /Link do servidor: O convite venceu/.test(doQuadro(p1)) && !/(?<!\\)\[x\]\(/.test(doQuadro(p1)), 'e aparece no canal da equipe, sem virar link', doQuadro(p1));
	ok((await registros()).some((r) => r.includes(p1) && r.includes('O convite venceu')), 'a ocorrência vai para os registros da equipe');
	igual([site.mudancasDe.impulsos.at(-1)!.situacao, /O convite venceu/.test(site.mudancasDe.impulsos.at(-1)!.motivo), botoes(p1)[0].label], ['problema', true, 'RETOMAR ENTREGA'], 'o site sabe, e dá para retomar');
	x = await tocar('problema', p1, entregador);
	ok(!x.modal && /já está como/.test(x.texto), 'não informa o mesmo problema duas vezes', x.texto);
	tela('Impulsos quadro problema', noQuadro(g, p1)[0].p);
	x = await tocar('iniciar', p1, outroEntregador);
	await calma();
	igual([/retomada/.test(x.texto), ver(g, p1).situacao, ver(g, p1).motivo], [true, 'em_entrega', null], 'outro entregador retoma');

	// ---------- Entregue ----------
	x = await tocar('entregue', p1, outroEntregador);
	igual([ver(g, p1).situacao, comoJson(x.ultimo).includes(`ipl:entregue-sim:${p1}`)], ['em_entrega', true], 'primeiro pede a confirmação');
	await Promise.all([cl(g, 'botao', `ipl:entregue-sim:${p1}`, outroEntregador, { efemera: true }), cl(g, 'botao', `ipl:entregue-sim:${p1}`, entregador, { efemera: true })]);
	await calma();
	igual([ver(g, p1).situacao, ver(g, p1).entregador, ver(g, p1).encerrado > 0], ['entregue', outroEntregador.id, true], 'fica guardado quem concluiu, e quando');
	igual(contadas(p1), ['aguardando', 'em_entrega', 'problema', 'em_entrega', 'entregue'], 'o site recebe cada mudança uma vez, e a conclusão uma só');
	ok(/🟢 \*\*Status:\*\* Entregue/.test(doQuadro(p1)) && doQuadro(p1).includes(`**Concluída por:** <@${outroEntregador.id}>`), 'o canal da equipe mostra a entrega', doQuadro(p1));
	igual(botoes(p1).map((k: any) => k.label), ['Abrir pedido', 'Canal do cliente'], 'sem os botões de entregar');
	tela('Impulsos quadro entregue', noQuadro(g, p1)[0].p);
	for (const acao of ['iniciar', 'entregue', 'entregue-sim', 'problema']) {
		x = await tocar(acao, p1, admin);
		ok(/já está como \*\*Entregue/.test(x.texto) && !x.modal, `depois de entregue, ${acao} não faz nada, nem para o administrador`, x.texto);
	}
	igual([ver(g, p1).situacao, contadas(p1).length], ['entregue', 5], 'e o pedido continua entregue');
	const passos = [0, 1].flatMap((n) => historicoDe(ver(g, p1), n).itens);
	ok(['O convite venceu', CONVITE, entregador.id, outroEntregador.id].every((t) => JSON.stringify(passos).includes(t)), 'o histórico tem o pedido como chegou, o problema e quem mexeu', passos);

	// ---------- Quem já está com o pedido ----------
	const p2 = comprar(outroCliente.id);
	await volta();
	await escreve(canalDe(g, p2), entregador, 'oi, já vou');
	igual([ver(g, p2).situacao, ver(g, p2).iniciador], ['em_atendimento', entregador.id], 'quem responde no canal assume');
	x = await tocar('iniciar', p2, outroEntregador);
	igual([x.texto.includes(`<@${entregador.id}> já está com esse pedido`), ver(g, p2).entregador], [true, entregador.id], 'outro entregador não toma o pedido');
	x = await tocar('iniciar', p2, gerente);
	igual([ver(g, p2).situacao, ver(g, p2).entregador], ['em_entrega', gerente.id], 'quem cuida da fila pode');

	// ---------- Site fora do ar ou recusando ----------
	site.recusarMudanca = { status: 503, erro: 'fora' };
	await concluir(p2, gerente);
	await calma();
	igual([ver(g, p2).situacao, contadas(p2).includes('entregue')], ['entregue', false], 'site fora: a entrega vale aqui');
	site.recusarMudanca = null;
	andar(HORA);
	await volta();
	igual(contadas(p2).filter((s) => s === 'entregue').length, 1, 'e o site fica sabendo quando volta');

	// ---------- A equipe muda pelo painel do site ----------
	{
		const id = comprar(cliente.id);
		await volta();
		const no = (sequencia: number, situacao: string, mais: any = {}) => mudarNoSite(id, cliente.id, sequencia, { entrega: { situacao, texto: 'x' }, ...mais });
		const mandadas = () => contadas(id).length;
		const base = mandadas();
		andar(MINUTO);
		no(2, 'em_atendimento');
		await volta();
		igual([ver(g, id).situacao, ver(g, id).entregador, mandadas()], ['em_atendimento', null, base], 'mudou no painel do site: muda aqui, sem devolver para o site');
		ok(/🔵/.test(doQuadro(id)), 'e no canal da equipe', doQuadro(id));
		ok((await registros()).some((r) => r.includes(id) && r.includes('Mudou pelo painel do site')), 'com registro');
		andar(MINUTO);
		await tocar('iniciar', id, entregador);
		await calma();
		andar(MINUTO);
		no(3, 'em_atendimento');
		await volta();
		igual([ver(g, id).situacao, ver(g, id).entregador], ['em_entrega', entregador.id], 'em atendimento e em entrega são o mesmo para o site: não volta atrás');
		// Um aviso feito antes da mudança daqui chega depois
		const velho = iso();
		andar(MINUTO);
		await problema(id, entregador, { onde: ['entrega'], motivo: 'não entrou' });
		await calma();
		no(4, 'entregue', { criado_em: velho });
		await volta();
		igual([ver(g, id).situacao, ver(g, id).motivo], ['problema', 'Entrega: não entrou'], 'um aviso mais velho que a mudança daqui não vale');
		andar(MINUTO);
		no(5, 'problema', { impulsos: 20 });
		await volta();
		igual([ver(g, id).motivo, ver(g, id).impulsos, /20 impulsos/.test(doQuadro(id))], ['Entrega: não entrou', 20, true], 'outro dado mudou: a situação e o motivo ficam');
		andar(MINUTO);
		no(6, 'inventada');
		no(7, 'entregue');
		await volta();
		igual([ver(g, id).situacao, ver(g, id).entregador], ['entregue', null], 'concluído no painel do site');
		ok(/Concluída por:\*\* a equipe, no painel do site/.test(doQuadro(id)), 'sem inventar quem foi', doQuadro(id));
		igual(contadas(id).filter((s) => s === 'entregue').length, 0, 'e sem devolver ao site');
		tela('Impulsos pedido', (await tocar('status', id, gerente)).ultimo);
	}

	{
		// O site não soube que a entrega começou, e o aviso dele ainda traz a situação velha
		const id = comprar(cliente.id);
		await volta();
		site.recusarMudanca = { status: 503, erro: 'fora' };
		await tocar('iniciar', id, entregador);
		await calma();
		andar(MINUTO);
		mudarNoSite(id, cliente.id, 2, { impulsos: 20 });
		await volta();
		igual([ver(g, id).situacao, ver(g, id).impulsos], ['em_entrega', 20], 'a situação que o site já tinha não desfaz a que ele ainda não recebeu');
		site.recusarMudanca = null;
		andar(HORA);
		await volta();
		igual(contadas(id), ['aguardando', 'em_entrega'], 'e ele recebe depois');
		andar(MINUTO);
		mudarNoSite(id, cliente.id, 3);
		await volta();
		igual([ver(g, id).situacao, ver(g, id).entregador, ver(g, id).iniciador], ['aguardando', null, null], 'devolvido para a fila pelo painel do site: ninguém está com ele');
	}

	// ---------- Convite que falta, muda ou não serve ----------
	{
		const id = comprar(cliente.id, { servidor: null, impulsos: null });
		await volta();
		const c = canalDe(g, id);
		const t = () => textos(cartoes(c)[0].p);
		ok(/Responda aqui no canal/.test(t()) && /link de convite/.test(t()) && /convite não informado/.test(t()), 'sem convite: o canal pede ao cliente', t());
		ok(/convite não informado/.test(doQuadro(id)) && /confira na opção comprada/.test(doQuadro(id)), 'e a equipe sabe', doQuadro(id));
		tela('Impulsos sem convite', cartoes(c)[0].p);
		mudarNoSite(id, cliente.id, 2);
		await volta();
		ok(!/Responda aqui/.test(t()) && t().includes(CONVITE) && doQuadro(id).includes(CONVITE), 'o convite chega depois: os dois mostram, e a pergunta some', t());
		mudarNoSite(id, cliente.id, 3, { servidor: 'https://discord.gg/outro' });
		mudarNoSite(id, cliente.id, 4, { servidor: null });
		await volta();
		igual([ver(g, id).servidor, ver(g, id).servidorNaCompra], ['https://discord.gg/outro', CONVITE], 'o convite muda: vale o novo, e o da compra fica guardado');
		ok(doQuadro(id).includes(`O convite na compra era ${CONVITE}`), 'à vista da equipe', doQuadro(id));
		for (const ruim of ['https://golpe.exemplo/x', 'https://discord.gg/a b', 'https://discord.gg/x) [y](https://golpe.exemplo', 'javascript:1', 5, { a: 1 }, 'https://discord.gg/']) {
			const n = comprar(cliente.id, { servidor: ruim, impulsos: 'muitos' });
			await volta();
			igual([ver(g, n).servidor, ver(g, n).impulsos], [null, null], `${JSON.stringify(ruim)} não é um convite`);
		}
	}

	// ---------- Cancelamento, e cliente sem Discord ----------
	{
		const id = comprar(null, { cliente: { nome: '`@everyone` [x](https://golpe.exemplo)' } });
		await volta();
		ok(/não conectou no site/.test(doQuadro(id)) && !/(?<!\\)\[x\]\(/.test(doQuadro(id)), 'sem Discord, a equipe recebe do mesmo jeito, e o nome não vira link', doQuadro(id));
		mudarNoSite(id, null, 2, { tipo: 'DISCORD_BOOST_ORDER_CANCELLED', pedido: { pagamento: 'reembolsado' }, entrega: { situacao: 'cancelado' } });
		await volta();
		ok(/NÃO ENTREGAR/.test(doQuadro(id)) && botoes(id).every((k: any) => !/ENTREGA|PROBLEMA/.test(k.label)), 'pagamento devolvido: não entregar, e sem botões', doQuadro(id));
		tela('Impulsos quadro cancelado', noQuadro(g, id)[0].p);
		x = await tocar('iniciar', id, admin);
		igual([/já está como \*\*Cancelado/.test(x.texto), ver(g, id).situacao], [true, 'cancelado'], 'nem por um botão antigo');
		const nunca = comprar(cliente.id, { pedido: { pagamento: 'pendente' } });
		await volta();
		igual([canaisDosPedidos(g, nunca).length, noQuadro(g, nunca).length], [0, 0], 'pagamento não aprovado não vira pedido');
		const deOutro = comprar(cliente.id, { itens: [{ id: 'i', produto_id: 'p', produto: 'DISCORD NITRO', opcao: null, quantidade: 1, tipo: 'discord_nitro' }] });
		await volta();
		igual([ver(g, deOutro), site.recusadosDe.impulsos.at(-1)?.motivo], [null, 'nao_e_impulso'], 'um produto que não é impulso é recusado');
	}

	// ---------- O canal da equipe: mensagem apagada, canal trocado, aberto a todos ----------
	{
		const id = comprar(cliente.id);
		await volta();
		await apagarMensagens(q, noQuadro(g, id)[0]);
		igual(noQuadro(g, id).length, 1, 'apagaram a mensagem de um pedido que espera: volta');
		await apagarMensagens(q, noQuadro(g, p1)[0]);
		await relogio();
		igual(noQuadro(g, p1).length, 0, 'a de um entregue não');
		const publico = canal(g, novoId(), 'geral', ChannelType.GuildText);
		x = await cl(g, 'canais', 'impulsos:quadro', admin, { values: [publico.id] });
		await relogio();
		ok(/todo o servidor vê esse canal/.test(x.texto) && publico.mensagens.length === 0, 'um canal que todos veem não recebe nada', x.texto);
		const outro = await mod('painel/canais-automaticos').criarCanal({ nome: 'outro-canal', emoji: '🚀', quemVe: 'administradores' }, admin, admin.permissions);
		await cl(g, 'canais', 'impulsos:quadro', admin, { values: [outro.id] });
		await relogio();
		igual([noQuadro(g, id, q).length, noQuadro(g, id, outro).length, noQuadro(g, p1, outro).length], [0, 1, 0], 'canal trocado: quem espera muda para ele, sem cópia no antigo');
		igual(pode(outro, entregador, 'ViewChannel', 'SendMessages'), [true, true], 'e os entregadores passam a ver');
		mudarConfig(IMPULSOS, g.id, (c: any) => void (c.entregadores = []));
		await relogio();
		igual(pode(outro, entregador, 'ViewChannel'), [false], 'quem deixa de ser entregador deixa de ver');
		mudarConfig(IMPULSOS, g.id, (c: any) => void (c.entregadores = [cargos.entregador.id]));

		// O canal da equipe falha, e o do cliente segue
		const send = outro.send;
		outro.send = async () => { throw new Error('caiu'); };
		const novo = comprar(cliente.id);
		await volta();
		igual([cartoes(canalDe(g, novo)).length, noQuadro(g, novo, outro).length], [1, 0], 'uma falha no canal da equipe não segura o do cliente');
		outro.send = send;
		andar(HORA);
		await relogio();
		igual(noQuadro(g, novo, outro).length, 1, 'e a mensagem sai depois');
		await apagar(outro);
		await relogio();
		x = await cl(g, 'botao', 'painel:ir:impulsos', admin);
		ok(/canal da equipe foi apagado/.test(comoJson(x.ultimo)), 'canal apagado: o painel avisa', textos(x.ultimo));
	}

	// ---------- Pedido de teste ----------
	await cl(g, 'canais', 'impulsos:quadro', admin, { values: [q.id] });
	const total = site.mudancasDe.impulsos.length;
	x = await cl(g, 'botao', 'impulsos:testar', admin);
	await calma();
	const teste = q.mensagens.map((m: any) => m.p).find((p: any) => p && textos(p).includes('TESTE · '));
	const idTeste = /ipl:status:([^"]+)/.exec(comoJson(teste ?? {}))?.[1] ?? '';
	ok(teste && /14 impulsos/.test(textos(teste)), 'o pedido de teste aparece nos dois lugares', x.texto);
	await concluir(idTeste, admin);
	await calma();
	igual([ver(g, idTeste)?.situacao, site.mudancasDe.impulsos.length], ['entregue', total], 'dá para entregar, e o site não sabe de nada');
	await cl(g, 'botao', `ipl:apagar:${idTeste}`, admin, { efemera: true });
	await calma();
	igual([ver(g, idTeste), noQuadro(g, idTeste).length], [null, 0], 'apagar o teste leva a mensagem junto');

	igual(lerConfig(IMPULSOS, g.id).ativo, true, 'a fila continua ligada');
	conferirDocumento('fila-de-impulsos-site.md');
});
