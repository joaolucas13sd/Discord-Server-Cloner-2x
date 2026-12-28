/* O canal depois do fim: arquivar, tirar o cliente, deixar como está ou apagar com a conversa guardada, os prazos e o pedido de teste. */
import { ChannelType } from 'discord.js';
import { canal, comoJson, conferir, efemera, erroDoDiscord, igual, novoId, ok, textos } from './apoio/discord';
import { NITRO, calma, canaisDosPedidos, canalDe, cartoes, comprar, escreve, loja, mod, mudarNoSite, pode, relogio, sai, ver, volta } from './apoio/nitro';
import { DIA, HORA, MINUTO, andar, cl, site } from './apoio/site';

const { historicoDe, contar, pedidoDoCanal } = mod('filas/pedidos');
const { mudar } = mod('filas/acoes');
const { mudarConfig, filaDoCanal } = mod('filas/dados');

conferir('fila de Nitro: depois da entrega', async () => {
	mod('emojis').marcarTemaEscolhido();
	mod('util/discord')._mudarEsperas([1, 1, 1]);
	const { g, pessoas, logs, registros } = await loja('810000000000000004');
	const { cliente, outroCliente, entregador, gerente, admin } = pessoas;
	const ajustar = (c: any) => mudarConfig(NITRO, g.id, (x: any) => Object.assign(x, c));
	const historico = (id: string) => historicoDe(ver(g, id), 0).itens.map((h: any) => h.texto).join('\n');
	const novo = async (quem = cliente) => {
		const id = comprar(quem.id);
		await volta();
		return { id, c: canalDe(g, id) };
	};
	const entregar = async (id: string, quem = entregador) => {
		igual(mudar(NITRO, g, id, 'entregue', quem), null, 'entregou');
		await calma();
	};

	// ---------- Esperar antes de arquivar ----------
	ajustar({ espera: 30 });
	{
		const { id, c } = await novo();
		await entregar(id);
		igual([c.parent.name, c.name.startsWith('🕕・'), pode(c, cliente, 'SendMessages')[0]], ['📂 FILA DE ESPERA', true, true], 'com 30 minutos de espera, o canal fica aberto por enquanto');
		ok(/🟢 `Entregue`/.test(textos(cartoes(c)[0].p)), 'mas a mensagem já diz que foi entregue');
		andar(29 * MINUTO);
		await volta();
		igual(c.parent.name, '📂 FILA DE ESPERA', 'antes da hora, nada');
		andar(2 * MINUTO);
		await volta();
		igual([c.parent.name, c.name.startsWith('✅・'), pode(c, cliente, 'ViewChannel', 'SendMessages')], ['📁 PEDIDOS FINALIZADOS', true, [true, false]], 'na hora certa, arquiva');
		// Reaberto antes da hora
		const outro = await novo();
		await entregar(outro.id);
		igual(mudar(NITRO, g, outro.id, 'problema', gerente, 'não funcionou'), null, 'quem cuida da fila reabre');
		andar(HORA);
		await volta();
		igual([outro.c.parent.name, ver(g, outro.id).situacao, pode(outro.c, cliente, 'SendMessages')[0]], ['📂 FILA DE ESPERA', 'problema', true], 'reaberto antes da hora: não arquiva mais');
	}

	// ---------- Arquivar e tirar o cliente ----------
	ajustar({ espera: 0, depois: 'esconder' });
	{
		const { id, c } = await novo();
		await entregar(id);
		igual([c.parent.name, pode(c, cliente, 'ViewChannel')[0], pode(c, entregador, 'ViewChannel', 'SendMessages')], ['📁 PEDIDOS FINALIZADOS', false, [true, true]], 'arquiva, e só a equipe continua vendo');
		igual([ver(g, id).acesso, c.permissionOverwrites.cache.has(cliente.id)], ['falta', false], 'sem sobrar a permissão do cliente');
		const tela = await cl(g, 'botao', `ntr:ver:${id}`, entregador, { efemera: true });
		const notificar = JSON.parse(tela.texto).flatMap((x: any) => x.components ?? []).find((b: any) => b.custom_id === `ntr:notificar:${id}`);
		igual(notificar.disabled, true, 'o botão de notificar fica apagado: o cliente não veria');
		const x = await cl(g, 'modal', `ntr:notificar:${id}`, entregador, { channelId: c.id, campos: { mensagem: 'oi' } });
		ok(/não vê este canal agora/.test(x.texto), 'e pelo botão do canal, a resposta explica', x.texto);
		mudar(NITRO, g, id, 'aguardando', gerente);
		await calma();
		igual([c.parent.name, pode(c, cliente, 'ViewChannel', 'SendMessages')], ['📂 FILA DE ESPERA', [true, true]], 'reaberto: o cliente volta a ver');
	}

	// ---------- O cliente saiu do servidor depois da entrega ----------
	ajustar({ espera: 10, depois: 'arquivar' });
	{
		const { id, c } = await novo(outroCliente);
		await entregar(id);
		const tinha = c.mensagens.length;
		await sai(outroCliente);
		igual([ver(g, id).acesso, c.mensagens.length], ['tem', tinha], 'sair depois da entrega não muda o pedido');
		andar(11 * MINUTO);
		await volta();
		igual([c.parent.name, c.permissionOverwrites.cache.has(outroCliente.id)], ['📁 PEDIDOS FINALIZADOS', false], 'quem saiu perde o acesso, e o canal é arquivado do mesmo jeito');
	}

	// ---------- Deixar como está ----------
	ajustar({ espera: 0, depois: 'manter' });
	{
		const { id, c } = await novo();
		await entregar(id);
		andar(DIA);
		await volta();
		igual([c.parent.name, pode(c, cliente, 'SendMessages')[0], c.name.startsWith('🕕'), ver(g, id).guardar], ['📂 FILA DE ESPERA', true, true, null], '"deixar como está" não mexe no canal');
	}

	// Mudaram a escolha enquanto o canal esperava a hora
	ajustar({ espera: 30, depois: 'apagar' });
	{
		const { id, c } = await novo();
		await entregar(id);
		ajustar({ depois: 'manter' });
		andar(31 * MINUTO);
		await volta();
		igual([c.parent?.name, ver(g, id).guardar, ver(g, id).canal], ['📂 FILA DE ESPERA', null, c.id], 'vale a escolha da hora: o canal fica');
	}

	// ---------- Apagar, com a conversa guardada ----------
	ajustar({ depois: 'apagar', espera: 0 });
	{
		const { id, c } = await novo();
		// O Discord avisa que o canal sumiu antes de responder a quem apagou
		const apagaDeVerdade = c.delete;
		c.delete = async () => {
			await apagaDeVerdade();
			void mod('filas/canais').aoApagarCanal(g, c.id);
		};
		await escreve(c, cliente, 'oi <script>alert(1)</script>');
		await escreve(c, entregador, 'Aqui está: https://discord.gift/AbCdEf123456 senha: hunter2');
		await entregar(id);
		igual([!!canalDe(g, id), ver(g, id).guardar > Date.now()], [true, true], 'nunca apaga na hora: o cliente ainda precisa ver');
		andar(9 * MINUTO);
		await volta();
		ok(!!canalDe(g, id), 'antes de 10 minutos, não');
		andar(2 * MINUTO);
		await volta();
		igual([g.channels.cache.has(c.id), ver(g, id).canal, ver(g, id).situacao, filaDoCanal(g.id, c.id) === NITRO], [false, null, 'entregue', false], 'depois o canal some, e o pedido continua guardado');
		await registros();
		const comArquivo = logs.mensagens.filter((m: any) => m.p?.files?.length);
		igual(comArquivo.length, 1, 'a conversa vai num arquivo para os registros');
		const arquivo = comArquivo[0].p.files[0];
		const html = Buffer.from(arquivo.attachment).toString('utf8');
		ok(/^nitro-AM-[0-9a-f]{8}\.html$/.test(arquivo.name) && html.includes(id) && html.includes('1x DISCORD NITRO - 1 MÊS') && html.includes('edu') && html.includes('Entregue'), 'com o pedido, o produto, quem entregou e a situação', arquivo.name);
		ok(html.includes('oi &lt;script&gt;') && !html.includes('<script>alert'), 'o que as pessoas escreveram não vira código');
		ok(html.includes('discord.gift/••••••') && !/AbCdEf123456|hunter2/.test(html), 'o link do presente e a senha não ficam guardados');
		const h = historico(id);
		ok(/Canal apagado, com a conversa guardada/.test(h) && !/O canal foi apagado/.test(h), 'o histórico sabe que foi de propósito', h);
		const mudancas = site.mudancasDe.nitro.length;
		await volta();
		igual([canaisDosPedidos(g, id).length, site.mudancasDe.nitro.length], [0, mudancas], 'e ele não é criado de novo');
		const noHistorico = mod('historico/arquivo').lerHistorico([g.id], { evento: 'nitro.canal', comArquivo: true });
		ok(noHistorico.length === 1 && /nitro-AM/.test(noHistorico[0].arquivo), 'a conversa também fica no histórico do bot, fora do Discord', noHistorico);
	}
	// O canal dos registros não aceita o arquivo (grande demais)
	{
		const { id, c } = await novo();
		await entregar(id);
		await registros();
		logs.falharEnvio = (p: any) => (p.files ? erroDoDiscord(40005, 413) : undefined);
		andar(11 * MINUTO);
		await volta();
		const daqui = (await registros()).filter((x) => x.includes(id) && x.includes('Conversa guardada'));
		logs.falharEnvio = undefined;
		igual([daqui.length, g.channels.cache.has(c.id)], [1, false], 'o registro vai sem o arquivo');
		const guardados = mod('historico/arquivo').lerHistorico([g.id], { evento: 'nitro.canal' }).filter((h: any) => h.texto.includes(id) && h.texto.includes('Conversa guardada'));
		igual(guardados.map((h: any) => !!h.arquivo), [true], 'e a conversa fica no histórico do bot, uma vez só');
	}
	// Não deu para ler a conversa: o canal fica
	{
		const { id, c } = await novo();
		await entregar(id);
		andar(11 * MINUTO);
		c.falharLeitura = erroDoDiscord(50001, 403);
		await volta();
		igual([g.channels.cache.has(c.id), /não consigo acessar/.test(ver(g, id).erro)], [true, true], 'sem conseguir guardar a conversa, não apago o canal');
		c.falharLeitura = undefined;
		andar(HORA);
		await volta();
		igual(g.channels.cache.has(c.id), false, 'depois dá certo');
	}
	{
		const { id, c } = await novo();
		await entregar(id);
		andar(11 * MINUTO);
		c.falharApagar = erroDoDiscord(50013, 403);
		await volta();
		igual([g.channels.cache.has(c.id), !!ver(g, id).erro, ver(g, id).canal], [true, true, c.id], 'sem permissão para apagar, o canal continua sendo do pedido');
		const arquivos = async () => ((await registros()), logs.mensagens.filter((m: any) => m.p?.files?.length && comoJson(m.p).includes(id)).length);
		igual(await arquivos(), 1, 'a conversa já foi guardada');
		andar(HORA);
		await volta();
		igual([await arquivos(), g.channels.cache.has(c.id)], [1, true], 'tentar de novo não manda a mesma conversa outra vez');
		await escreve(c, entregador, 'ainda por aqui?');
		c.falharApagar = undefined;
		andar(HORA);
		await volta();
		igual([g.channels.cache.has(c.id), await arquivos()], [false, 2], 'com mensagem nova, a conversa é guardada de novo antes de apagar');
	}

	// ---------- Os arquivados que somem depois de alguns dias ----------
	ajustar({ depois: 'arquivar', espera: 0, apagarDepois: 5 });
	{
		const { id, c } = await novo();
		await entregar(id);
		igual([c.parent.name, Math.round((ver(g, id).apagar - Date.now()) / DIA)], ['📁 PEDIDOS FINALIZADOS', 5], 'arquivado, com data para sumir');
		andar(4 * DIA);
		await volta();
		ok(g.channels.cache.has(c.id), 'antes do prazo, fica');
		andar(DIA + MINUTO);
		await volta();
		ok(!g.channels.cache.has(c.id) && /Canal apagado, com a conversa guardada/.test(historico(id)), 'no prazo, some, com a conversa guardada');
	}
	// O prazo muda para os que já estão arquivados
	ajustar({ apagarDepois: 0 });
	{
		const [velho, recente] = [await novo(), await novo()];
		await entregar(velho.id);
		igual(ver(g, velho.id).apagar, null, '0 dias = nunca some');
		andar(20 * DIA);
		await entregar(recente.id);
		const salvar = (apagar: string, mais = {}) => cl(g, 'modal', 'nitro:ajustes', admin, { efemera: true, campos: { espera: '0', apagar, marcar: false, assumir: true, ...mais } });
		let x = await salvar('10');
		const passados = [...canaisDosPedidos(g)].filter((y: any) => { const p = pedidoDoCanal(NITRO, g.id, y.id); return p?.arquivado && Date.now() - p.encerrado > 9 * DIA; }).length;
		ok(passados >= 1 && x.texto.includes(`${passados === 1 ? '1 canal arquivado já passou' : `${passados} canais arquivados já passaram`} desse prazo: apago daqui a 24 horas`), 'o painel avisa quantos já passaram do prazo novo', [passados, x.texto]);
		igual([Math.round((ver(g, velho.id).apagar - Date.now()) / HORA), Math.round((ver(g, recente.id).apagar - Date.now()) / DIA)], [24, 10], 'quem já passou ganha mais um dia; os outros, o prazo inteiro');
		await volta();
		ok(g.channels.cache.has(velho.c.id), 'nada some na hora');
		x = await salvar('0');
		igual([ver(g, velho.id).apagar, ver(g, recente.id).apagar, /já pass/.test(x.texto)], [null, null, false], 'voltar atrás dentro desse dia salva os canais');
		await salvar('10');
		andar(DIA + MINUTO);
		await volta();
		igual([g.channels.cache.has(velho.c.id), g.channels.cache.has(recente.c.id)], [false, true], 'passado o dia, só os vencidos somem');
		await salvar('0');
	}

	// ---------- A categoria dos finalizados ----------
	{
		const minha = canal(g, novoId(), 'Já entregues', ChannelType.GuildCategory);
		mod('filas/painel').definirCategoria(NITRO, g, 'arquivoId', minha.id);
		const { id, c } = await novo();
		await entregar(id);
		igual(c.parent.name, 'Já entregues', 'dá para escolher a categoria dos finalizados');
		await minha.delete();
		await volta();
		igual([c.parent?.name, ver(g, id).arquivado], ['📁 PEDIDOS FINALIZADOS', true], 'apagaram a categoria: os arquivados voltam para uma, sem reabrir o pedido');
		// Uma troca de cargos chega também nos arquivados
		const antigo = mod('filas/dados').lerConfig(NITRO, g.id).entregadores;
		mod('filas/painel').definirEntregadores(NITRO, g, []);
		await volta();
		igual([pode(c, entregador, 'ViewChannel')[0], pode(c, gerente, 'ViewChannel')[0]], [false, true], 'quem deixa de ser entregador para de ver também os arquivados');
		mod('filas/painel').definirEntregadores(NITRO, g, antigo);
		await volta();
		igual([pode(c, entregador, 'ViewChannel')[0], c.name.startsWith('✅'), c.mensagens.filter((m: any) => m.p).length], [true, true, 2], 'e volta a ver, sem mensagem nova no canal');
	}

	// ---------- Dois pedidos terminam juntos, e só resta uma vaga ----------
	{
		const [um, dois] = [await novo(), await novo()];
		const finalizados = [...g.channels.cache.values()].find((x: any) => x.name === '📁 PEDIDOS FINALIZADOS');
		const cheios = Array.from({ length: 49 - finalizados.children.cache.size }, () => canal(g, novoId(), 'x', ChannelType.GuildText, { parentId: finalizados.id }));
		await Promise.all([entregar(um.id), entregar(dois.id)]);
		// Com a máquina ocupada, criar a segunda categoria demora mais que a pausa
		for (let k = 0; k < 60 && !(ver(g, um.id).arquivado && ver(g, dois.id).arquivado); k++) await calma();
		igual([um.c.parent.name, dois.c.parent.name].sort(), ['📁 PEDIDOS FINALIZADOS', '📁 PEDIDOS FINALIZADOS 2'], 'um fica com ela, e o outro abre a segunda categoria');
		igual([ver(g, um.id).erro, ver(g, dois.id).erro], [null, null], 'sem o Discord recusar nada');
		for (const x of cheios) await x.delete();
	}

	// ---------- O cliente trocou de conta depois da entrega ----------
	{
		const { id, c } = await novo();
		await entregar(id);
		mudarNoSite(id, admin.id, 2);
		await volta();
		igual([ver(g, id).pessoa, c.permissionOverwrites.cache.has(cliente.id), c.permissionOverwrites.cache.has(admin.id), c.parent.name], [admin.id, false, false, '📁 PEDIDOS FINALIZADOS'], 'a conta antiga para de ver, e um canal arquivado não se abre para a nova');
	}

	// ---------- Renomear tem limite no Discord ----------
	{
		const { id, c } = await novo();
		c.travarNome = true;
		// A equipe já trocou este nome vezes demais: a troca fica presa na fila do discord.js, e as edições de depois também
		void c.setName('nome da equipe');
		mudar(NITRO, g, id, 'cancelado', entregador, 'teste');
		await calma();
		igual([ver(g, id).situacao, c.name.startsWith('🕕'), c.parent.name], ['cancelado', true, '📁 PEDIDOS FINALIZADOS'], 'com o Discord segurando a troca do nome, o canal muda de categoria mesmo assim');
		ok(!!(await novo()).c, 'e os outros pedidos não esperam por ele');
		c.travarNome = false;
		await calma();
		ok(c.name.startsWith('❌・') && ver(g, id).arquivado, 'quando o Discord libera, o nome muda');
	}

	// ---------- Pedido de teste ----------
	{
		const [numeros, mudancas] = [JSON.stringify({ ...contar(NITRO, g.id), media: 0 }), site.mudancasDe.nitro.length];
		let x = await cl(g, 'botao', 'nitro:testar', gerente, { efemera: true });
		const id = /teste-[0-9a-f]{8}/.exec(x.texto)?.[0] ?? '';
		const c = canalDe(g, id);
		ok(!!c && /Criei um pedido de teste/.test(x.texto) && x.texto.includes(`<#${c.id}>`), 'o painel cria um pedido de teste', x.texto);
		igual([c.name, c.parent.name, pode(c, gerente, 'ViewChannel')[0], pode(c, cliente, 'ViewChannel')[0]], [`🕕・gil・${id}`, '📂 FILA DE ESPERA', true, false], 'um canal igual ao de verdade, com quem testou no lugar do cliente');
		ok(/Pedido de teste/.test(textos(cartoes(c)[0].p)), 'a mensagem diz que é um teste');
		await cl(g, 'modal', `ntr:notificar:${id}`, entregador, { channelId: c.id, campos: { mensagem: 'teste de aviso' } });
		await cl(g, 'botao', `ntr:entregue-sim:${id}`, entregador, { channelId: c.id, efemera: true });
		await calma();
		await volta();
		igual([ver(g, id).situacao, JSON.stringify({ ...contar(NITRO, g.id), media: 0 }), site.mudancasDe.nitro.length], ['entregue', numeros, mudancas], 'dá para testar tudo sem contar nos números nem falar com o site');
		x = await cl(g, 'botao', `ntr:apagar:${id}`, entregador, { efemera: true });
		ok(!!ver(g, id) && /só quem cuida da fila/i.test(x.texto), 'o entregador não apaga o teste');
		x = await cl(g, 'botao', 'nitro:testar', gerente, { efemera: true });
		igual([ver(g, id), g.channels.cache.has(c.id)], [null, false], 'um teste novo apaga o de antes');
		const segundo = /teste-[0-9a-f]{8}/.exec(x.texto)![0];
		const c2 = canalDe(g, segundo);
		x = await cl(g, 'botao', `ntr:apagar:${segundo}`, gerente, { channelId: c2.id });
		ok(efemera(x.respostas[0]) && /Apagando/.test(x.texto) && !g.channels.cache.has(c2.id) && ver(g, segundo) === null, 'o botão dentro do canal também apaga', x.texto);
		igual(historicoDe({ fila: NITRO, guild: g.id, id: segundo }, 0).total, 0, 'sem deixar nada para trás');
		const deVerdade = await novo();
		x = await cl(g, 'botao', `ntr:apagar:${deVerdade.id}`, admin, { efemera: true });
		await mod('filas/canais').apagarTeste(NITRO, g, deVerdade.id);
		mod('filas/pedidos').esquecerTeste(ver(g, deVerdade.id));
		ok(!!ver(g, deVerdade.id) && g.channels.cache.has(deVerdade.c.id) && /só um pedido de teste|só um de teste|só um pedido/i.test(x.texto), 'um pedido de verdade não se apaga por aí', x.texto);
	}
	await relogio();
}, { errosEsperados: /Fila de Nitro/ });
