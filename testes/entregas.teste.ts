/* O "Produto Entregue" dos pedidos do site: prévia, confirmação, publicação no tópico, a loja avisada só depois, e nada repetido. */
import fs from 'node:fs';
import { png } from './apoio/imagem';
import { ChannelType, HORA, MINUTO, andar } from './apoio/site';
import { ate, botaoDe, botoesDe, camposDoModal, canal, checarModal, comoJson, conferir, dms, erroDoDiscord, foraDoAr, idsDe, igual, novoId, ok, privado, textos } from './apoio/discord';
import { atualizado, calma, cl, contaDoRoblox, daLoja, loja, mod, pedido, roblox, servidor, site, tela } from './apoio/entregas';

const P = mod('pedidos/dados');
const passaPorDia = (t: string) => t.replace(/<t:\d+:\w>/g, 'DATA');

conferir('entregas dos pedidos do site', async () => {
	const s = await servidor('770000000000000081');
	const { g, chefe, comum, entregador, maria, rodar } = s;
	const canais: any = {};
	for (const c of ['robux', 'gamepass', 'roleta', 'raspadinha', 'entregas']) {
		canais[c] = privado(canal(g, novoId(), c, ChannelType.GuildText));
		P.salvarCanal(g.id, c, canais[c].id);
	}
	const chega = async (canalDe: string, ...es: any[]) => (daLoja.eventos.push(...es), await rodar(), canais[canalDe].mensagens.at(-1));
	const toque = (id: string, quem: any = chefe) => cl(g, 'botao', id, quem, { efemera: true });
	const numero = (e: any) => e.pedido.numero as string;
	const confirmar = (e: any, quem: any = chefe, modo = 'antes', campos: any = {}, op: any = {}) => cl(g, 'modal', `plp:m:entregar:${numero(e)}:${modo}`, quem, { efemera: true, campos: { comprovante: 'https://prova.exemplo/1', nota: '', ...campos }, ...op });
	const agoraEscrito = () => new Date(Date.now() - 3 * HORA).toISOString().replace(/^(\d+)-(\d+)-(\d+)T(\d+:\d+).*/, '$3/$2/$1 $4');
	/** Os bytes do anexo que a mensagem levou. */
	const arquivo = (m: any) => m.p.files?.[0];

	// ---------- Os cartões de cada produto ----------
	const conta = contaDoRoblox('maria_rbx');
	{
		const compra = pedido('roleta', { tipo: 'ROULETTE_PAYMENT_APPROVED', premio: null, status: 'pagamento_confirmado', status_texto: 'Participação confirmada', discord: maria.id, conta });
		const m = await chega('roleta', compra);
		tela('Roleta: participação', m.p);
		const t = textos(m.p);
		ok(/NOVA PARTICIPAÇÃO — ROLETA ROBUX/.test(t) && /Nova participação na Roleta!/.test(t), 'o título e o destaque da participação', t);
		for (const nome of ['Cliente', 'Usuário Roblox', 'User ID', 'Participação', 'Valor pago', 'Pedido', 'Data', 'Status']) ok(new RegExp(`${nome}:`).test(t), `a participação mostra ${nome}`, t);
		ok(t.includes('maria_rbx') && t.includes(conta.id) && /R\$\s5,99/.test(t) && /Participação confirmada/.test(t), 'com os dados do pedido', t);
		ok(arquivo(m)?.name === 'skin.jpg', 'e a skin do cliente vai no cartão', comoJson(m.p).slice(0, 400));
		igual(botaoDe(m.p, `plp:entregar:${numero(compra)}`)?.disabled, true, 'sem resultado, o Produto Entregue fica apagado');
		const x = await toque(`plp:entregar:${numero(compra)}`);
		ok(/a roleta ainda não girou/i.test(textos(x.ultimo)), 'e um clique antigo não passa: falta o resultado', textos(x.ultimo));

		// O mesmo cartão acompanha o pedido
		Object.assign(compra.pedido, { status: 'premio_pendente', status_texto: 'Prêmio pendente', sequencia: 2 });
		Object.assign(compra.roleta, { resultado_robux: 5000, resultado_em: new Date().toISOString() });
		const r = await chega('roleta', atualizado(compra, 'ROULETTE_RESULT_GENERATED'));
		tela('Roleta: resultado', r.p);
		ok(/RESULTADO — ROLETA ROBUX/.test(textos(r.p)) && /5\.000 Robux/.test(textos(r.p)), 'o resultado mostra o prêmio', textos(r.p));
		await rodar();
		ok(m.editada && /Aguardando entrega/.test(textos(m.p)) && botaoDe(m.p, `plp:entregar:${numero(compra)}`)?.disabled !== true, 'o cartão da participação passa a mostrar o status de agora, com o botão aceso', textos(m.p));
	}
	{
		const e = pedido('raspadinha', { tipo: 'SCRATCHCARD_PAYMENT_APPROVED', premio: null, status: 'pagamento_confirmado', status_texto: 'Compra confirmada', discord: maria.id });
		const m = await chega('raspadinha', e);
		tela('Raspadinha: compra', m.p);
		const t = textos(m.p);
		ok(/NOVA COMPRA — RASPADINHA PIX/.test(t) && /Raspadinha na mão!/.test(t) && /Código/.test(t) && t.includes('3333'), 'a compra da raspadinha: título, destaque e código', t);
		for (const nome of ['Cliente', 'Valor pago', 'Pedido', 'Data', 'Status']) ok(new RegExp(`${nome}:`).test(t), `a raspadinha mostra ${nome}`, t);
		const r = await chega('raspadinha', pedido('raspadinha', { premio: 2500 }));
		tela('Raspadinha: resultado', r.p);
		ok(/RESULTADO — RASPADINHA PIX/.test(textos(r.p)) && /R\$\s25,00/.test(textos(r.p)), 'a revelação do resultado continua, no padrão novo', textos(r.p));
		const nada = await chega('raspadinha', pedido('raspadinha', { premio: 0 }));
		tela('Raspadinha: sem prêmio', nada.p);
		igual(botoesDe(nada.p).find((b) => b.custom_id?.startsWith('plp:entregar'))?.disabled ?? true, true, 'sem prêmio, não há o que entregar');
	}
	tela('Compra de Robux', (await chega('robux', pedido('robux', { discord: maria.id }))).p);
	tela('Pedido de Gamepass', (await chega('gamepass', pedido('gamepass', { discord: maria.id }))).p);

	// ---------- Permissões ----------
	const e1 = pedido('robux', { discord: maria.id, robux: 1700, centavos: 6900, conta });
	for (const [nome, quem] of [['um cliente', comum], ['o dono do pedido', maria], ['quem só tem o cargo Entregador, antes de a Central saber', entregador]] as const) {
		for (const id of [`plp:entregar:${numero(e1)}`, `plp:confirmar:${numero(e1)}:antes`]) {
			const x = await toque(id, quem);
			ok(!x.modal && /não tem o cargo/i.test(x.texto), `${nome} não usa ${id.split(':')[1]}`, x.texto.slice(0, 200));
		}
		ok(/não tem o cargo/i.test((await confirmar(e1, quem)).texto) && !loja.marcadas.length, `nem manda o formulário: ${nome}`);
	}

	// ---------- Central desligada: só registra ----------
	{
		const e = pedido('robux', { discord: maria.id });
		let x = await toque(`plp:entregar:${numero(e)}`);
		tela('Prévia, com a Central desligada', x.ultimo);
		ok(/está desligada/.test(textos(x.ultimo)) && !!botaoDe(x.ultimo, `plp:confirmar:${numero(e)}:sem`), 'a Central desligada: a prévia avisa e deixa marcar', textos(x.ultimo));
		x = await confirmar(e, chefe, 'sem');
		ok(/Entrega confirmada!/.test(textos(x.ultimo)) && /Sem publicação/.test(textos(x.ultimo)), 'marca sem publicar', textos(x.ultimo));
		igual([s.entrega('robux', numero(e))?.publicacao, loja.marcadas.length], ['nao', 1], 'e fica no registro');
	}

	// ---------- Ligar com um clique ----------
	{
		const x = await s.centralLigada();
		tela('Central ligada', x.ultimo);
		const nomes = s.forum.posts.map((p: any) => p.name);
		igual(nomes, ['💰・entregas-robux', '🎮・entregas-gamepass', '💸・entregas-roleta-robux', '🎟️・entregas-raspadinha-pix', '💎・entregas-discord-nitro', '🎨・entregas-decoração', '🚀・impulsos-entregues'], 'cria um tópico por produto no fórum que já existia');
		igual([mod('entregues/dados').lerConfig(g.id).ativo, mod('entregues/dados').lerConfig(g.id).entregadores], [true, [s.cEntregador.id]], 'liga e acha o cargo Entregador');
		await s.centralLigada();
		igual(s.forum.posts.length, 7, 'de novo: não repete os tópicos');
	}

	// ---------- Robux: o fluxo inteiro ----------
	loja.marcadas.length = 0;
	{
		const n1 = numero(e1);
		let x = await toque(`plp:entregar:${n1}`, entregador);
		tela('Prévia do Robux', x.ultimo);
		ok(!loja.marcadas.length && !s.publicadas('robux').length, 'o clique em Produto Entregue não publica nada: pede a confirmação');
		ok(textos(x.ultimo).includes(`${s.topico('robux')}`) && /eu não envio Robux nem Pix/.test(textos(x.ultimo)), 'a prévia diz onde vai sair', textos(x.ultimo));
		igual(x.ultimo.files?.[0]?.name, 'skin.jpg', 'e já mostra a skin');
		x = await toque(`plp:confirmar:${n1}:antes`, entregador);
		checarModal('Confirmar a entrega', x.modal);
		igual(camposDoModal(x.modal), ['print', 'comprovante', 'nota'], 'o formulário aceita o print do envio ou o comprovante');
		ok(/sem o comprovante/i.test(textos((await confirmar(e1, entregador, 'antes', { comprovante: '  ' })).ultimo)) && !loja.marcadas.length, 'sem comprovante não confirma');
		const antesDeMarcar: number[] = [];
		loja.aoMarcar = () => void antesDeMarcar.push(s.publicadas('robux').length);
		x = await confirmar(e1, entregador);
		loja.aoMarcar = null;
		tela('Entrega confirmada', x.ultimo);
		igual(x.ultimo.attachments, [], 'a imagem da prévia sai da resposta');
		igual(antesDeMarcar, [1], 'a loja só é avisada depois de publicar');
		const [m, ...resto] = s.publicadas('robux');
		ok(m && !resto.length, 'uma publicação só');
		tela('Publicação do Robux', m.p);
		const t = passaPorDia(textos(m.p));
		for (const parte of ['Compra realizada — `@maria_rbx`', 'Compra aprovada', `realizada com êxito pelo cliente <@${maria.id}>!`, 'Compra realizada em DATA às DATA.', 'Informações da compra', '1.700 Robux', conta.id, 'Via Plus', 'R$ 69,00', `#${n1}`, `<@${entregador.id}>`, 'Entregue']) ok(t.replace(/\u00a0/g, ' ').includes(parte), `a publicação tem: ${parte}`, t);
		const galeria = m.p.components[0].toJSON().components.find((c: any) => c.type === 12)?.items;
		igual([m.p.files.map((f: any) => f.name), galeria?.map((x: any) => [x.media.url, x.description.replace(/\u00a0/g, ' ')])], [['skin.jpg', 'robux-enviados.png'], [['attachment://robux-enviados.png', '1.700 Robux enviados']]], 'a imagem dos Robux enviados vai junto, com a quantidade desta compra');
		const { robuxEnviados } = mod('entregues/mensagens');
		igual([['nitro', {}], ['decoracoes', {}], ['gamepass', {}], ['robux', { gamepass: { nome: 'x' } }], ['robux', {}]].map(([categoria, dados]) => robuxEnviados({ categoria, dados, quantidade: 2 })?.replace(/\u00a0/g, ' ') ?? null), [null, null, null, null, '2 Robux'], 'só as entregas de Robux levam essa imagem');
		const { registroDosRobux } = mod('entregues/imagens');
		const bytes = m.p.files[1].attachment;
		igual([Buffer.compare(bytes, (await registroDosRobux({ robux: '1.700 Robux', conta: '@maria_rbx' })).bytes), Buffer.compare(bytes, (await registroDosRobux({ robux: '100 Robux', conta: '@maria_rbx' })).bytes) !== 0], [0, true], 'e o desenho muda com a quantidade');
		ok(!/Maria da Silva|exemplo\.com|prova\.exemplo/.test(comoJson(m.p)), 'sem o nome civil, o e-mail nem o comprovante');
		igual(botoesDe(m.p).map((b) => [b.label, b.url, b.style]), [['Ver Perfil', `https://www.roblox.com/users/${conta.id}/profile`, 5], ['Adquirir também', 'https://www.reidosnitros.com.br/robux', 5]], 'os dois botões são links');
		igual(m.p.allowedMentions, { parse: [], users: [maria.id] }, 'só o cliente é avisado');
		const e = s.entrega('robux', n1);
		igual([e.situacao, e.publicacao, e.canal, e.mensagem, e.quem, e.origem, e.quantidade, e.valor, e.comprovante, e.usuario, e.site], ['entregue', 'publicada', s.topico('robux').id, m.id, entregador.id, 'site', 1700, 6900, 'https://prova.exemplo/1', 'maria', 'feito'], 'o registro tem tudo');
		igual(loja.marcadas.map((x: any) => [x.numero, x.status, x.atendente.id]), [[n1, 'entregue', entregador.id]], 'a loja sabe quem entregou');
		ok((await s.registrado()).includes(n1), 'e o canal de registros também');

		// De novo, por qualquer caminho
		for (const quem of [entregador, chefe]) ok(/já foi confirmada/.test(textos((await toque(`plp:entregar:${n1}`, quem)).ultimo)), 'o botão de novo: já foi confirmada');
		ok(/já foi confirmada/.test(textos((await confirmar(e1)).ultimo)), 'o formulário de novo também');
		await rodar();
		await rodar();
		igual([s.publicadas('robux').length, loja.marcadas.length], [1, 1], 'e nada se repete');
		// O aviso do site sobre esta entrega chega depois
		const cartao = await chega('entregas', atualizado(e1, 'ROBUX_DELIVERY_UPDATED'));
		tela('Atualização de entrega', cartao.p);
		const a = textos(cartao.p);
		ok(/ATUALIZAÇÃO DE ENTREGA/.test(a) && /Produto entregue com sucesso!/.test(a) && a.includes(`<@${entregador.id}>`) && a.includes('maria_rbx') && /Entregue/.test(a), 'a atualização de entrega: título, destaque, responsável e conta', a);
		await calma();
		igual(s.publicadas('robux').length, 1, 'e não publica outra vez');
		const pagina = textos((await toque(`plp:ver:${n1}`)).ultimo);
		ok(/Histórico/.test(pagina) && /entrega publicada/.test(pagina) && /marcado como entregue no site/.test(pagina), 'o histórico fica no pedido', pagina);
	}

	// ---------- Dois cliques juntos ----------
	{
		const e = pedido('robux', { discord: maria.id, robux: 100 });
		const antes = [s.publicadas('robux').length, loja.marcadas.length];
		await Promise.all([confirmar(e, chefe), confirmar(e, entregador)]);
		igual([s.publicadas('robux').length, loja.marcadas.length], antes.map((x) => x + 1), 'duas pessoas confirmando ao mesmo tempo: uma entrega');
		ok(/100 Robux/.test(textos(s.publicadas('robux').at(-1).p)), 'a quantidade é a do pedido');
	}

	// ---------- Roleta ----------
	{
		const e = pedido('roleta', { discord: maria.id, premio: 10000, conta });
		tela('Prévia da Roleta', (await toque(`plp:entregar:${numero(e)}`)).ultimo);
		await confirmar(e);
		const m = s.publicadas('roleta')[0];
		tela('Publicação da Roleta', m.p);
		const t = textos(m.p).replace(/\u00a0/g, ' ');
		for (const parte of ['10.000 Robux', '`@maria_rbx`', conta.id, 'R$ 5,99', `#${numero(e)}`, `#${e.pedido.id_loja}`, `<@${chefe.id}>`]) ok(t.includes(parte), `o prêmio da Roleta tem: ${parte}`, t);
		igual(botoesDe(m.p).map((b) => b.label), ['Ver Perfil', 'Adquirir também'], 'com os mesmos botões do Robux');
		igual(m.p.files.map((f: any) => f.name), ['skin.jpg', 'robux-enviados.png'], 'o prêmio da Roleta leva a imagem dos Robux');
		const r = s.entrega('roleta', numero(e));
		igual([r.origem, r.quantidade, loja.marcadas.at(-1)!.status], ['roleta', 10000, 'premio_entregue'], 'a origem é a Roleta, e a quantidade é a do prêmio');
		const sem = pedido('roleta', { premio: 0 });
		ok(/não teve prêmio/.test(textos((await toque(`plp:entregar:${numero(sem)}`)).ultimo)), 'sem prêmio não há entrega');
		ok(/não teve prêmio/.test(textos((await confirmar(sem)).ultimo)) && s.publicadas('roleta').length === 1, 'nem pelo formulário');
		const perdido = pedido('robux', { pagamento: 'nao_localizado', discord: maria.id });
		ok(/não localizou o pagamento/.test(textos((await toque(`plp:entregar:${numero(perdido)}`)).ultimo)) && /não localizou o pagamento/.test(textos((await confirmar(perdido)).ultimo)) && !s.entrega('robux', numero(perdido)), 'nem com um pagamento que o site não localizou');
	}

	// ---------- O que está escrito no registro do Pix ----------
	{
		const [sobre, recebeu, pagou] = mod('entregues/imagens').secoesDoPix({ valor: 'R$ 700,00', em: Date.UTC(2026, 11, 29, 0, 40), daTransacao: true, idDaTransacao: 'E123', cliente: 'maria' });
		igual(sobre, ['Sobre a transação', [['Data da transação', 'Segunda-feira, 28/12/2026'], ['Horário', '21h40'], ['ID da transação', 'E123', true]]], 'a data, o horário de Brasília e o ID');
		igual([recebeu, pagou], [['Quem recebeu', [['Nome', '@maria'], ['CPF/CNPJ', 'CENSURADO'], ['Instituição', 'CENSURADA'], ['Chave Pix', 'CENSURADA']]], ['Quem pagou', [['Nome', 'CENSURADO'], ['CPF/CNPJ', 'CENSURADO'], ['Instituição', 'CENSURADA']]]], 'os dados pessoais saem censurados');
		igual(mod('entregues/imagens').secoesDoPix({ valor: 'R$ 1,00', em: 0, daTransacao: false, idDaTransacao: null, cliente: null })[0][1].map((l: any) => l.slice(0, 2)).filter((l: any) => l[0] !== 'Horário'), [['Data da entrega', 'Quarta-feira, 31/12/1969'], ['ID da transação', 'Não informado']], 'sem a data do Pix, diz que é a da entrega; sem ID, não inventa');
	}

	// ---------- Raspadinha ----------
	{
		const e = pedido('raspadinha', { discord: maria.id, premio: 2500, chave: '529.982.247-25' });
		let x = await toque(`plp:entregar:${numero(e)}`);
		tela('Prévia da Raspadinha', x.ultimo);
		x = await toque(`plp:confirmar:${numero(e)}:antes`);
		checarModal('Confirmar o Pix', x.modal);
		igual(camposDoModal(x.modal), ['comprovante', 'quando', 'id', 'nota'], 'pede a data e o ID da transação');
		const erro = async (campos: any) => textos((await confirmar(e, chefe, 'antes', { quando: agoraEscrito(), ...campos })).ultimo);
		ok(/não entendi a data/i.test(await erro({ quando: 'ontem' })), 'data que não dá para ler');
		ok(/no futuro/i.test(await erro({ quando: '01/01/2090 10:00' })), 'data no futuro');
		ok(/antes da compra/.test(await erro({ quando: '01/01/2020 10:00' })), 'data de antes da compra');
		for (const id of ['529.982.247-25', '+55 11 91234-5678', 'maria@exemplo.com', '12345678000199', '123e4567-e89b-42d3-a456-426614174000']) ok(/dado pessoal/.test(await erro({ id })), `o ID não pode ser ${id}`);
		ok(!s.publicadas('raspadinha').length && loja.marcadas.every((y) => y.numero !== numero(e)), 'nada saiu com os dados errados');
		await confirmar(e, chefe, 'antes', { quando: agoraEscrito(), id: 'E00000000202601011200abcDEF12345' });
		const m = s.publicadas('raspadinha')[0];
		tela('Publicação da Raspadinha', m.p);
		const t = comoJson(m.p);
		ok(t.includes(`<@${maria.id}>`) && !/529\.?982|Maria da Silva|exemplo\.com|ma\*\*\*/.test(t), 'marca o cliente e não mostra nenhum dado pessoal', t);
		ok(arquivo(m)?.attachment.length > 10_000 && /\.(png|jpe?g)$/.test(arquivo(m).name), 'com a imagem do registro do Pix');
		igual(botoesDe(m.p).map((b) => [b.label, b.url]), [['Comprar também', 'https://www.reidosnitros.com.br/product/17869388132751565144210621030489']], 'e o botão da raspadinha');
		const r = s.entrega('raspadinha', numero(e));
		igual([r.valor, r.dados.pix.id, r.dados.pix.daEquipe], [2500, 'E00000000202601011200abcDEF12345', true], 'o valor é o do prêmio');
		ok(!/529\.?982/.test(JSON.stringify(r)), 'a chave Pix não vai para o registro');
		await confirmar(pedido('raspadinha', { premio: 500 }), chefe, 'antes', { quando: agoraEscrito() });
		tela('Raspadinha sem Discord nem ID', s.publicadas('raspadinha')[1].p);
	}

	// ---------- O print do envio ----------
	{
		const provas = mod('entregues/provas');
		const guardados = () => (fs.existsSync(mod('armazenamento').naPastaDeDados('entregues-provas')) ? fs.readdirSync(mod('armazenamento').naPastaDeDados('entregues-provas')) : []).filter((f: string) => /^(robux|roleta)-/.test(f));
		const prints: Record<string, Buffer> = { 'envio.png': png('print-1'), 'outro.png': png('print-2'), 'texto.png': Buffer.from('x'.repeat(500)) };
		const buscar = globalThis.fetch;
		globalThis.fetch = (async (u: any, init: any) => {
			const url = new URL(String(u));
			const bytes = url.hostname === 'cdn.discordapp.com' && prints[url.pathname.split('/').at(-1)!];
			return bytes ? new Response(new Uint8Array(bytes)) : buscar(u, init);
		}) as any;
		const anexo = (nome: string, size = 500) => ({ print: [{ id: novoId(), name: nome, url: `https://cdn.discordapp.com/ephemeral-attachments/${nome}`, size, contentType: 'image/png' }] });
		const e = pedido('robux', { discord: maria.id, robux: 800, conta });
		ok(/entra no lugar do cartão/.test(textos((await toque(`plp:entregar:${numero(e)}`)).ultimo)), 'a prévia explica o que o print faz');
		let antes = s.publicadas('robux').length;
		for (const [nome, campos, motivo] of [['um arquivo que não é imagem', anexo('texto.png'), /não é uma imagem/], ['uma imagem grande demais', anexo('envio.png', 9 * 1024 * 1024), /passa de 8 MB/], ['nada', { print: [] }, /anexe o print/]] as const) {
			const x = await confirmar(e, entregador, 'antes', { comprovante: '', ...campos });
			ok(motivo.test(textos(x.ultimo)), `${nome}: explica e não publica`, textos(x.ultimo));
		}
		igual([s.publicadas('robux').length - antes, guardados().length, s.entrega('robux', numero(e))], [0, 0, null], 'e nada fica guardado');
		const x = await confirmar(e, entregador, 'antes', { comprovante: '', ...anexo('envio.png') });
		ok(/Entrega confirmada!/.test(textos(x.ultimo)), 'só com o print já dá para confirmar', textos(x.ultimo));
		const m = s.publicadas('robux').at(-1);
		tela('Publicação com o print', m.p);
		const galeria = m.p.components[0].toJSON().components.find((c: any) => c.type === 12).items;
		igual([s.publicadas('robux').length - antes, m.p.files.map((f: any) => f.name), Buffer.compare(m.p.files[1].attachment, prints['envio.png']), galeria.map((y: any) => [y.media.url, y.description.replace(/\u00a0/g, ' ')])], [1, ['skin.jpg', 'print-do-envio.png'], 0, [['attachment://print-do-envio.png', 'Print do envio de 800 Robux']]], 'o print sai na publicação, no lugar do cartão');
		const r = s.entrega('robux', numero(e));
		igual([r.prova, provas.provaDo(g.id, 'robux', numero(e)).confirmada, r.comprovante, loja.marcadas.at(-1)!.comprovante], [guardados()[0], 1, null, 'Print do envio guardado no Discord'], 'fica guardado com a entrega, e o site sabe que há comprovante');
		const deNovo = await cl(g, 'botao', `ent:prova:${r.chave}`, chefe, { efemera: true });
		igual(Buffer.compare(deNovo.ultimo.files[0].attachment, prints['envio.png']), 0, 'a equipe vê o print depois');

		// O site recusou, ou o canal: o print não fica
		const recusado = pedido('robux', { discord: maria.id, conta });
		loja.recusar = 409;
		await confirmar(recusado, chefe, 'antes', anexo('outro.png'));
		loja.recusar = null;
		igual([s.entrega('robux', numero(recusado)).situacao, s.entrega('robux', numero(recusado)).prova, guardados().length], ['desfeita', null, 1], 'o site recusou: a publicação e o print saem');
		s.topico('robux').falharEnvio = erroDoDiscord(50013, 403);
		await confirmar(recusado, chefe, 'antes', anexo('outro.png'));
		s.topico('robux').falharEnvio = null;
		igual(guardados().length, 1, 'não publicou: o print também não fica');
		await confirmar(recusado, chefe, 'antes', anexo('outro.png'));
		igual([s.entrega('robux', numero(recusado)).situacao, guardados().length, s.publicadas('robux').at(-1).p.files.map((f: any) => f.name)], ['entregue', 2, ['skin.jpg', 'print-do-envio.png']], 'e dá para tentar de novo');

		// O bot caiu com a entrega no meio: vale o print de agora
		const meio = pedido('robux', { discord: maria.id, conta });
		mod('entregues/registro').registrarEntrega(mod('pedidos/central').novaEntregaDe(g.id, (await mod('pedidos/status').daLoja(P.conexaoDosPedidos(), numero(meio))), { quem: { id: chefe.id, nome: 'x' }, comprovante: 'x' }), { confirmando: true, publicar: true });
		await confirmar(meio, chefe, 'antes', anexo('envio.png'));
		igual([s.entrega('robux', numero(meio)).situacao, Buffer.compare(s.publicadas('robux').at(-1).p.files[1].attachment, prints['envio.png'])], ['entregue', 0], 'uma confirmação que tinha ficado no meio leva o print');

		antes = s.publicadas('roleta').length;
		const premio = pedido('roleta', { discord: maria.id, premio: 700, conta });
		await confirmar(premio, chefe, 'antes', anexo('outro.png'));
		igual([s.publicadas('roleta').length - antes, s.publicadas('roleta').at(-1).p.files[1].name], [1, 'print-do-envio.png'], 'a Roleta Robux também aceita o print');
		const gp = pedido('gamepass', { discord: maria.id, conta });
		igual(camposDoModal((await toque(`plp:confirmar:${numero(gp)}:antes`)).modal), ['comprovante', 'nota'], 'o Gamepass continua só com o comprovante');
		globalThis.fetch = buscar;
	}

	// ---------- Gamepass ----------
	{
		const e = pedido('gamepass', { discord: maria.id, conta });
		await confirmar(e);
		tela('Publicação do Gamepass', s.publicadas('gamepass')[0].p);
		igual(s.publicadas('gamepass')[0].p.files.map((f: any) => f.name), ['skin.jpg'], 'e não leva a imagem dos Robux');
		ok(/2x Dinheiro/.test(textos(s.publicadas('gamepass')[0].p)) && /Blox Fruits/.test(textos(s.publicadas('gamepass')[0].p)), 'o Gamepass mostra o jogo e o item');
	}

	// ---------- Cliente sem Discord, fora do servidor e nome com formatação ----------
	{
		const e = pedido('robux', { conta: contaDoRoblox('_joao_') });
		await confirmar(e);
		const m = s.publicadas('robux').at(-1);
		ok(/pelo cliente `@_joao_`/.test(textos(m.p)) && !/Maria/.test(comoJson(m.p)), 'sem Discord: a conta do Roblox no lugar do nome', textos(m.p));
		igual(m.p.allowedMentions.users, [], 'e ninguém é marcado');
	}

	// ---------- A skin não carrega ----------
	{
		roblox.fora = roblox.cdnFora = true;
		const e = pedido('robux', { discord: maria.id, robux: 5000 });
		await confirmar(e);
		const m = s.publicadas('robux').at(-1);
		tela('Publicação sem a skin', m.p);
		ok(/não pôde ser carregada agora/.test(textos(m.p)) && arquivo(m).name !== 'skin.jpg', 'sem a skin: avisa e usa a imagem da loja', textos(m.p));
		roblox.fora = roblox.cdnFora = false;
		andar(3 * MINUTO);
		await calma();
		ok(!/não pôde ser carregada/.test(textos(m.p)) && arquivo(m).name === 'skin.jpg', 'depois a skin entra na mesma mensagem', textos(m.p));
		igual(s.entrega('robux', numero(e)).imagem, true, 'e o registro sabe');
	}

	// ---------- A publicação falha ----------
	{
		const t = s.topico('robux');
		const antes = [s.publicadas('robux').length, loja.marcadas.length];
		const e = pedido('robux', { discord: maria.id });
		t.falharEnvio = erroDoDiscord(50013, 403);
		let x = await confirmar(e);
		tela('Não publicou', x.ultimo);
		ok(/não consegui publicar/i.test(textos(x.ultimo)) && /continua como estava/.test(textos(x.ultimo)), 'o Discord recusa: diz que não publicou', textos(x.ultimo));
		igual([s.publicadas('robux').length, loja.marcadas.length, s.entrega('robux', numero(e)).situacao], [...antes, 'desfeita'], 'e o pedido não fica entregue');
		ok(/não foi (publicada|concluída)/.test(await s.registrado()), 'o erro vai para os registros');
		t.falharEnvio = null;
		x = await confirmar(e);
		igual([s.publicadas('robux').length, loja.marcadas.length, s.entrega('robux', numero(e)).situacao], [antes[0] + 1, antes[1] + 1, 'entregue'], 'depois de resolver, a mesma entrega sai');
		// Sem o tópico
		const { mudarConfig, lerConfig } = mod('entregues/dados');
		const destino = lerConfig(g.id).destinos.robux;
		mudarConfig(g.id, (c: any) => void delete c.destinos.robux);
		const f = pedido('robux', { discord: maria.id });
		x = await toque(`plp:entregar:${numero(f)}`);
		tela('Prévia sem destino', x.ultimo);
		ok(/Não consigo publicar agora/.test(textos(x.ultimo)) && idsDe(x.ultimo).includes(`plp:confirmar:${numero(f)}:depois`), 'sem o tópico: avisa antes, e deixa marcar e publicar depois', textos(x.ultimo));
		await confirmar(f, chefe, 'depois');
		igual([s.entrega('robux', numero(f)).publicacao, loja.marcadas.at(-1)!.numero], ['falta', numero(f)], 'não conta como publicada');
		await calma();
		ok(/escolher o tópico de Robux/.test(await s.registrado()), 'a equipe fica sabendo');
		const quantos = (await s.registrado()).split('escolher o tópico de Robux').length;
		andar(2 * HORA);
		await calma();
		igual((await s.registrado()).split('escolher o tópico de Robux').length, quantos, 'uma vez por motivo');
		mudarConfig(g.id, (c: any) => void (c.destinos.robux = destino));
		andar(2 * HORA);
		await calma();
		igual(s.entrega('robux', numero(f)).publicacao, 'publicada', 'com o tópico de volta, sai sozinha');
		// O tópico foi arquivado
		t.archived = true;
		await confirmar(pedido('robux', { discord: maria.id }));
		igual(t.archived, false, 'um tópico arquivado é reaberto');
	}

	// ---------- A loja recusa, ou não responde ----------
	{
		const antes = s.publicadas('robux').length;
		loja.recusar = 409;
		const e = pedido('robux', { discord: maria.id });
		let x = await confirmar(e);
		ok(!/Entrega confirmada/.test(textos(x.ultimo)), 'a loja recusou: não confirma', textos(x.ultimo));
		igual([s.publicadas('robux').length, s.entrega('robux', numero(e)).situacao], [antes, 'desfeita'], 'e a publicação sai do canal');
		loja.recusar = 500;
		const f = pedido('robux', { discord: maria.id });
		x = await confirmar(f);
		ok(/Entrega confirmada/.test(textos(x.ultimo)) && /marco o pedido por lá assim que ele voltar/.test(textos(x.ultimo)), 'a loja fora do ar: a entrega vale, e eu aviso depois', textos(x.ultimo));
		igual([s.publicadas('robux').length, s.entrega('robux', numero(f)).site], [antes + 1, 'falta'], 'publicada uma vez');
		loja.recusar = null;
		andar(HORA);
		await rodar();
		igual([s.entrega('robux', numero(f)).site, loja.marcadas.at(-1)!.numero, loja.marcadas.at(-1)!.atendente.id, s.publicadas('robux').length], ['feito', numero(f), chefe.id, antes + 1], 'o relógio avisa a loja, em nome de quem confirmou, sem repetir a mensagem');
	}

	// ---------- O Discord engasga no meio ----------
	{
		const t = s.topico('robux');
		const e = pedido('robux', { discord: maria.id });
		const antes = s.publicadas('robux').length;
		const enviar = t.send;
		// A mensagem chega, mas a resposta se perde
		t.send = async (p: any) => (await enviar(p), (t.send = enviar), Promise.reject(foraDoAr()));
		await confirmar(e);
		igual([s.publicadas('robux').length, s.entrega('robux', numero(e)).publicacao], [antes + 1, 'publicada'], 'a resposta se perde: acha a mensagem, e não manda outra');
	}

	// ---------- Entregue por fora do botão ----------
	{
		const antes = s.publicadas('roleta').length;
		const e = pedido('roleta', { discord: maria.id, premio: 500 });
		Object.assign(e.pedido, { status: 'premio_entregue', status_texto: 'Prêmio entregue', entregue_em: new Date(Date.now()).toISOString() });
		e.atendimento.atendente_id = chefe.id;
		const aviso = atualizado(e, 'ROULETTE_PRIZE_DELIVERY_UPDATED');
		await chega('entregas', aviso);
		await calma();
		daLoja.eventos.push(aviso, atualizado(e, 'ROULETTE_PRIZE_DELIVERY_UPDATED'));
		await rodar();
		await calma();
		igual([s.publicadas('roleta').length, s.entrega('roleta', numero(e)).quem], [antes + 1, chefe.id], 'marcado no site: publica uma vez, mesmo com o aviso repetido');
	}

	// ---------- Consultar ----------
	{
		let x = await toque('ent:lista:todas:0');
		tela('Lista das entregas', x.ultimo);
		x = await cl(g, 'modal', 'ent:procurar', chefe, { efemera: true, campos: { busca: numero(e1) } });
		tela('Uma entrega', x.ultimo);
		ok(textos(x.ultimo).includes(numero(e1)) && /Histórico/.test(textos(x.ultimo)), 'acha pelo número do pedido');
		x = await toque('ent:minhas:0', entregador);
		tela('Minhas entregas', x.ultimo);
		const chave = s.entrega('roleta', loja.marcadas.find((m) => m.status === 'premio_entregue')!.numero).chave;
		x = await toque(`ent:entrega:${chave}`, entregador);
		ok(/não achei essa entrega/i.test(textos(x.ultimo)), 'o entregador não abre a entrega de outra pessoa', textos(x.ultimo));
		for (const id of ['ent:ligar', 'ent:lista:todas:0', `ent:publicar:${chave}`, `ent:desfazer:${chave}`, 'ent:pix']) ok(/só os administradores/i.test(textos((await toque(id, entregador)).ultimo)), `nem usa ${id}`);
		igual(mod('entregues/dados').lerConfig(g.id).ativo, true, 'e nada mudou');
		for (const quem of [comum, maria]) ok(!/Canal principal|Você já entregou/.test((await toque('ent:inicio', quem)).texto), 'um cliente não abre');
		// Os dados financeiros
		const r = pedido('raspadinha', { premio: 700 });
		tela('Pedido para o entregador', (await toque(`plp:ver:${numero(r)}`, entregador)).ultimo);
		ok(!idsDe((await toque(`plp:ver:${numero(r)}`, entregador)).ultimo).some((id) => /pix|corrigir/.test(id)), 'o entregador não vê nem corrige a chave Pix');
		x = await toque(`plp:corrigir:${numero(r)}`, entregador);
		ok(!x.modal, 'nem com um botão antigo');
		// Desfazer
		const de = s.entrega('robux', numero(e1));
		ok(!!(await toque(`ent:desfazer:${de.chave}`)).modal, 'desfazer pede o motivo');
		x = await cl(g, 'modal', `ent:desfazer:${de.chave}`, chefe, { efemera: true, campos: { motivo: 'pedido errado' } });
		tela('Entrega desfeita', x.ultimo);
		ok(!s.topico('robux').mensagens.some((m: any) => m.id === de.mensagem) && /pedido errado/.test(await s.registrado()), 'tira a publicação, e o motivo fica registrado');
	}
	igual(dms.length, 0, 'os pedidos do site não mandam DM: o site já avisa');
	ok(await ate(() => site.assinaturaRuim === 0), 'todas as chamadas assinadas');
	mod('entregues/motor').pararEntregues();
});
