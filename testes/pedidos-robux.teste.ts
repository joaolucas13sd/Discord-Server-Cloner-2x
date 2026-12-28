/* A Loja de Robux nos Pedidos do site: a conta no cartão do pedido, com o rosto e a forma de pagamento, a busca pela compra inteira, e o pedido que a equipe corrige no site. */
import { ChannelType, HORA, MINUTO, andar, cl, iso, quantas, site } from './apoio/site';
import { botaoDe, botoesDe, camposDoModal, canal, checarPainel, comoJson, conferir, erroDoDiscord, idsDe, igual, menusDe, novoId, ok, privado, textos } from './apoio/discord';
import { chegam, compra, conta, daLoja, deAntes, evento, lojaDeRobux, mod, naCdn, roblox, semConta, semPermissao, skinDe } from './apoio/robux';

const P = mod('pedidos/dados'), F = mod('pedidos/festas'), { lerEvento, numeroDaCompra } = mod('pedidos/evento');

/** Um cartão do canal: o que se lê, a imagem e os botões. */
const cartao = (m: any) => {
	const [caixa] = JSON.parse(comoJson(m.p));
	const comFoto = caixa.components.filter((c: any) => c.type === 9);
	return { texto: textos(m.p), foto: comFoto[0]?.accessory.media.url ?? null, legenda: comFoto[0]?.accessory.description ?? null, arquivo: (m.p.files?.[0]?.attachment as Buffer) ?? null, nome: m.p.files?.[0]?.name ?? null };
};

conferir('a Loja de Robux nos pedidos do site', async () => {
	const s = await lojaDeRobux('770000000000000061', { ligar: false });
	const { g, chefe, cuida, comum, lorena, rodar } = s;
	const pedidos = privado(canal(g, novoId(), 'pedidos-robux', ChannelType.GuildText));
	const entregas = privado(canal(g, novoId(), 'entregas', ChannelType.GuildText));
	P.salvarCanal(g.id, 'robux', pedidos.id);
	P.salvarCanal(g.id, 'entregas', entregas.id);
	const ms = pedidos.mensagens as any[];
	const chega = async (e: any) => (daLoja.eventos.push(e), await rodar(), cartao(ms.at(-1)));
	const guardada = (numero: string) => P.lerGuardado(numero);

	// ---------- O cartão de cada conta ----------
	{
		const contas = [conta({ nome_exibicao: 'Maria ✨', robux: 1000, centavos: 4150 }), conta({ robux: 500, centavos: 2075 })];
		const c = compra(contas, { cliente: { nome: 'Lorena', discord_id: lorena.id }, compra: { payment_method: 'SALDO + PIX' } });
		chegam(c);
		await rodar();
		igual(ms.length, 2, 'uma compra de duas contas: um cartão por pedido');
		const [um, dois] = ms.map(cartao);
		checarPainel('Pedido de Robux', ms[0].p, { emojiDoUsuario: true });
		ok(/NOVO PEDIDO — ROBUX/.test(um.texto), 'com o título de sempre', um.texto);
		ok(um.texto.includes(`\`${contas[0].usuario}\` · Maria ✨\n`) && um.texto.includes(`User ID:** \`${contas[0].id}\``) && botoesDe(ms[0].p).some((b: any) => b.url === `https://www.roblox.com/users/${contas[0].id}/profile`), 'a conta, com o Display Name e o perfil', um.texto);
		ok(/1 de 2 · 1\.500 Robux na compra toda/.test(um.texto) && /2 de 2 · 1\.500 Robux na compra toda/.test(dois.texto), 'conta 1 de 2 e conta 2 de 2, com a soma', um.texto);
		ok(/1\.000 Robux/.test(um.texto) && !/conta 1 de 2\)/.test(um.texto) && /500 Robux/.test(dois.texto), 'quantos Robux cada uma recebe, sem repetir o "conta 1 de 2" do nome', dois.texto);
		ok(/R\$\s41,50 · Saldo \+ Pix/.test(um.texto) && /R\$\s20,75 · Saldo \+ Pix/.test(dois.texto), 'o valor de cada uma e a forma de pagamento', um.texto);
		igual([um.foto, um.legenda, um.nome], ['attachment://skin.jpg', `Skin de @${contas[0].usuario} no Roblox`, 'skin.jpg'], 'a skin vai anexado, ao lado do título');
		const certas = [await skinDe(contas[0].avatar_url), await skinDe(contas[1].avatar_url)];
		ok([um, dois].every((x, k) => x.arquivo?.equals(certas[k])), 'e é a skin de cada conta, como o site mandou');
		igual(botoesDe(ms[0].p).map((b: any) => b.custom_id ?? b.label), [`plp:entregar:${c.numero}-1`, `plp:abrir:${c.numero}-1`, 'Ver Perfil'], 'Produto Entregue e Abrir pedido são do pedido dela');
		igual(guardada(`${c.numero}-1`).pagoCom, 'SALDO + PIX', 'a forma de pagamento fica guardada: ela só vem neste aviso');
		// Na entrega, o aviso já não traz a compra
		daLoja.eventos.push(evento(c, 0, 'ROBUX_DELIVERY_UPDATED', { pedido: { sequencia: 2, status: 'entregue', status_texto: 'Entregue', entregue_em: iso() } }));
		await rodar();
		const e = cartao(entregas.mensagens.at(-1));
		ok(/R\$\s41,50 · Saldo \+ Pix/.test(e.texto) && /1\.000 Robux/.test(e.texto) && e.foto === 'attachment://skin.jpg', 'no canal das entregas também: a forma de pagamento continua, e a skin', e.texto);
	}
	{
		// Uma conta só: nada de "1 de 1"
		const x = await chega(compra([conta({ nome_exibicao: 'x' })]).eventos[0]);
		ok(!/ de 1/.test(x.texto) && !/\*\*CONTA\*\*/.test(x.texto) && !/na compra toda/.test(x.texto), 'uma conta só: sem numeração', x.texto);
		// O Display Name igual ao usuário não se repete
		const igualAoNome = conta();
		igualAoNome.nome_exibicao = igualAoNome.usuario;
		const y = await chega(compra([igualAoNome]).eventos[0]);
		igual(y.texto.split(igualAoNome.usuario).length - 1, 1, 'o Display Name igual ao usuário não se repete');
		// O que a pessoa escreveu no Display Name não vira formatação nem menção
		const z = await chega(compra([conta({ nome_exibicao: '**@everyone** [x](http://y)' })]).eventos[0]);
		ok(z.texto.includes('\\*\\*@everyone\\*\\* \\[x](http://y)'), 'o Display Name não vira formatação nem link', z.texto);
		for (const [metodo, nome] of [['PIX', 'Pix'], ['SALDO', 'Saldo'], ['cartao_novo', 'Cartao_novo']]) ok((await chega(compra([conta()], { compra: { payment_method: metodo } }).eventos[0])).texto.replace(/\\/g, '').includes(` · ${nome}`), `pago com ${metodo}: "${nome}"`);
	}

	// ---------- O rosto ----------
	{
		const semRosto = conta({ rosto_url: null });
		ok((await chega(compra([semRosto]).eventos[0])).arquivo?.equals(await skinDe(semRosto.avatar_url)), 'sem o rosto, vai o avatar que o site mandou');
		const venceu = conta();
		roblox.quebradas.add(venceu.rosto_url);
		roblox.quebradas.add(venceu.avatar_url);
		ok((await chega(compra([venceu]).eventos[0])).arquivo?.equals(await skinDe(naCdn(venceu.id, 'Avatar', 'api'))), 'os endereços do site venceram: pega a skin de hoje na API do Roblox');
		const deFora = conta({ rosto_url: 'https://roubo.exemplo/rosto.png', avatar_url: 'http://tr.rbxcdn.com/roubo.png' });
		ok((await chega(compra([deFora]).eventos[0])).arquivo?.equals(await skinDe(naCdn(deFora.id, 'Avatar', 'api'))) && !roblox.pedidas.some((u) => u.includes('roubo')), 'um endereço de fora do Roblox não é aberto');
		// Sem poder anexar
		const daVista = pedidos.permissionsFor;
		semPermissao(pedidos, 'AttachFiles');
		const x = conta();
		const m = await chega(compra([x]).eventos[0]);
		igual([m.foto, m.arquivo], [x.avatar_url, null], 'sem Anexar arquivos: vai o endereço do Roblox');
		pedidos.permissionsFor = daVista;
		// Nada carrega
		Object.assign(roblox, { fora: true, cdnFora: true });
		const n = await chega(compra().eventos[0]);
		igual([n.foto, /A skin do cliente não pôde ser carregada agora/.test(n.texto), /NOVO PEDIDO — ROBUX/.test(n.texto)], ['attachment://rei-dos-nitros.jpg', true, true], 'o Roblox fora do ar: o cartão sai com a imagem da loja, dizendo que não é a skin');
		Object.assign(roblox, { fora: false, cdnFora: false });
		// A imagem demora demais: este cartão espera pouco, e os seguintes nem esperam
		const deAntes = globalThis.fetch;
		const pediu: string[] = [];
		globalThis.fetch = (async (u: any, i: any) => {
			if (!String(u).includes('rbxcdn.com') && !String(u).includes('roblox.com')) return deAntes(u, i);
			pediu.push(String(u));
			return new Promise((_, falhar) => (i.signal.aborted ? falhar(i.signal.reason) : i.signal.addEventListener('abort', () => falhar(i.signal.reason))));
		}) as any;
		const quinze = AbortSignal.timeout;
		(AbortSignal as any).timeout = (ms: number) => quinze.call(AbortSignal, Math.min(ms, 60));
		const lento = await chega(compra().eventos[0]);
		const [pedidas, antes] = [pediu.length, ms.length];
		await chega(compra().eventos[0]);
		await chega(compra().eventos[0]);
		igual([lento.foto, pedidas > 0, pediu.length - pedidas, ms.length - antes], ['attachment://rei-dos-nitros.jpg', true, 0, 2], 'a imagem não chega: o cartão sai sem a skin, e os próximos saem na hora');
		(AbortSignal as any).timeout = quinze;
		globalThis.fetch = deAntes;
		andar(MINUTO);
		ok((await chega(compra().eventos[0])).arquivo, 'um minuto depois, tenta de novo');
		// O Discord recusa a mensagem completa
		pedidos.falharEnvio = (p: any) => (p.files?.length ? erroDoDiscord(50035, 400) : undefined);
		const c = compra();
		const simples = await chega(c.eventos[0]);
		pedidos.falharEnvio = undefined;
		ok(simples.foto === null && simples.texto.includes(`#${c.numero}`) && /não aceitou a mensagem completa/.test(simples.texto), 'o Discord recusa a completa: sai a simples, sem a imagem', simples.texto);
	}

	// ---------- A equipe troca ou completa a conta no site ----------
	{
		const c = compra([{ ...conta(), ...semConta }]);
		const falta = await chega(c.eventos[0]);
		ok(/Falta a conta: a equipe completa no painel do site/.test(falta.texto) && falta.foto === null && !/\[perfil\]/.test(falta.texto), 'paga sem a conta: o cartão diz o que falta e quem completa', falta.texto);
		const dele = conta();
		const antes = ms.length;
		const e = evento({ ...c, contas: [dele] }, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: c.numero, pedido: { sequencia: 2 } });
		const m = await chega(e);
		checarPainel('Pedido atualizado', ms.at(-1).p, { emojiDoUsuario: true });
		ok(ms.length === antes + 1 && /PEDIDO ATUALIZADO — ROBUX/.test(m.texto) && /Vale esta mensagem, e não a anterior/.test(m.texto) && m.texto.includes(dele.usuario) && m.arquivo?.equals(await skinDe(dele.avatar_url)), 'a equipe completa: outro cartão, dizendo que vale este', m.texto);
		ok(!/Substitui o pedido provisório/.test(m.texto), 'e não é um pedido provisório');
		igual([guardada(c.numero)?.sequencia, P.verPedidos().avisos.length], [2, 0], 'o pedido guardado é o novo');
		// A equipe manda o aviso de novo depois de já ter começado a entrega, e ele chega atrasado e sem o resumo da compra
		await chega(evento({ ...c, contas: [dele] }, 0, 'ROBUX_DELIVERY_UPDATED', { pedido: { sequencia: 4, status: 'em_entrega' } }));
		await chega(evento({ ...c, contas: [dele] }, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: c.numero, pedido: { sequencia: 3 }, compra: { order_id: 'ROBLOX-7777' } }));
		igual([guardada(c.numero)?.sequencia, guardada(c.numero)?.status, guardada(c.numero)?.pagoCom], [4, 'em_entrega', 'PIX'], 'um aviso repetido e atrasado não volta o status nem apaga a forma de pagamento');
		igual(['ROBLOX-0012-1', 'ROBLOX-0012', 'GAMEPASS-0012-1', 'ROLETA-0012'].map(numeroDaCompra), ['ROBLOX-0012', 'ROBLOX-0012', 'GAMEPASS-0012-1', 'ROLETA-0012'], 'só o número de um pedido de Robux tem a conta no fim');
		// O pedido provisório de uma gamepass continua como era
		const g2 = lerEvento({ ...compra().eventos[0], substitui: 'ROBLOX-7001' });
		ok(/Substitui o pedido provisório #ROBLOX-7001/.test(textos(mod('pedidos/canal').mensagemDoEvento(g2))), 'um que substitui OUTRO número continua dizendo qual');
	}

	// ---------- O que o site mandava antes, e um aviso que esperava da versão anterior ----------
	{
		const dele = conta();
		const m = await chega(deAntes(compra([dele]).eventos[0]));
		ok(m.texto.includes(`Usuário Roblox:** \`${dele.usuario}\``) && /1\.000 Robux/.test(m.texto) && /R\$\s41,50/.test(m.texto) && !/·\sPix|Conta:\*\*/.test(m.texto), 'um aviso sem os campos novos: o cartão de antes', m.texto);
		// Guardado pela versão anterior do bot, sem os campos que ela não conhecia
		const velho = lerEvento(deAntes(compra([conta()]).eventos[0]));
		delete velho.pedido.robux;
		delete velho.pedido.compra;
		velho.pedido.roblox = { usuario: velho.pedido.roblox.usuario, id: velho.pedido.roblox.id };
		P.guardarEventos([velho], () => 'robux');
		const antes = ms.length;
		await rodar();
		ok(ms.length === antes + 1 && cartao(ms.at(-1)).texto.includes(velho.pedido.roblox.usuario), 'um aviso que esperava da versão anterior sai normalmente');
	}

	// ---------- Procurar pelo número da compra ----------
	const toque = (id: string, quem: any = chefe, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const buscar = (numero: string, quem: any = chefe) => cl(g, 'modal', 'plp:m:buscar', quem, { efemera: true, campos: { numero } });
	const contas = [conta({ robux: 1000, centavos: 4150 }), conta({ robux: 500, centavos: 2075 }), conta({ robux: 200, centavos: 830 })];
	const tres = compra(contas, { numero: 'ROBLOX-0500', id: 'ord_tres' });
	const uma = compra([conta()], { numero: 'ROBLOX-0600', id: 'ord_uma' });
	daLoja.pedidos.push(...tres.eventos, ...uma.eventos);
	{
		const aberto = await toque('plp:buscar');
		ok(/ROBLOX-0001/.test(JSON.stringify(aberto.modal)) && /da compra/.test(JSON.stringify(aberto.modal)), 'a busca diz que aceita o número da compra', camposDoModal(aberto.modal));
		for (const [nome, preparar] of [
			['o site só conhece o número de cada conta', () => {}],
			['o site também conhece o número da compra', () => void (daLoja.sabeACompra = true)],
		] as const) {
			preparar();
			for (const busca of ['ROBLOX-0500', '#ROBLOX-0500', 'roblox-0500', ' ord_tres ']) {
				const x = await buscar(busca);
				const t = textos(x.ultimo);
				checarPainel('Compra com três contas', x.ultimo);
				ok(/Compra #ROBLOX-0500/.test(t) && /3 pedidos · 1\.700 Robux ao todo\. Cada um é entregue em separado/.test(t) && contas.every((c, k) => t.includes(`**#ROBLOX-0500-${k + 1}** · \`@${c.usuario}\``)), `${nome}: "${busca}" lista as três contas`, t);
				igual(menusDe(x.ultimo).find((m) => m.custom_id === 'plp:escolher')?.options.map((o: any) => o.value), [1, 2, 3].map((k) => `ROBLOX-0500-${k}`), `${nome}: "${busca}" deixa abrir cada uma`);
			}
		}
		daLoja.sabeACompra = false;
		let t = textos((await buscar('ROBLOX-0500-2')).ultimo);
		ok(/Robux · #ROBLOX-0500-2/.test(t) && t.includes(contas[1].usuario) && !/Compra #/.test(t), 'o número de uma conta abre só ela', t);
		t = textos((await buscar('ROBLOX-0600')).ultimo);
		ok(/Robux · #ROBLOX-0600/.test(t), 'a compra de uma conta abre direto');
		t = textos((await buscar('ord_uma')).ultimo);
		ok(/Robux · #ROBLOX-0600/.test(t), 'pelo ID da loja também');
		for (const busca of ['ROBLOX-0999', 'ord_naoexiste', 'x', '???', 'ROBLOX-0500-9']) ok(/não achei esse pedido/i.test(textos((await buscar(busca)).ultimo)), `"${busca}": não achei`);
		let perguntas = quantas('pedido');
		for (const busca of ['x', '???', 'a b c d']) await buscar(busca);
		igual(quantas('pedido'), perguntas, 'o que não pode ser um número nem um ID nem chega ao site');

		// Da compra para a conta, e de volta
		const compraToda = await toque('plp:abrir:ROBLOX-0500');
		ok(/Compra #ROBLOX-0500/.test(compraToda.texto), 'Abrir a compra (o botão do Kiro)', compraToda.texto.slice(0, 200));
		let x = await cl(g, 'lista', 'plp:escolher', chefe, { efemera: true, values: ['ROBLOX-0500-3'] });
		t = textos(x.ultimo);
		checarPainel('Pedido de uma das contas', x.ultimo);
		ok(/3 de 3 · 1\.700 Robux na compra toda/.test(t), 'escolher uma abre o pedido dela', t);
		const volta = botaoDe(x.ultimo, 'plp:ver:ROBLOX-0500');
		igual(volta?.label, 'Ver as 3 contas', 'com o botão que volta para a compra');
		x = await toque('plp:ver:ROBLOX-0500');
		ok(/Compra #ROBLOX-0500/.test(textos(x.ultimo)) && idsDe(x.ultimo).includes('plp:ver:ROBLOX-0500') && idsDe(x.ultimo).includes('plp:lista:todas'), 'e ela tem Atualizar e Todos os pedidos');
		igual(new Set(idsDe(x.ultimo)).size, idsDe(x.ultimo).length, 'sem botões repetidos');
		ok(!botaoDe((await buscar('ROBLOX-0600')).ultimo, 'plp:ver:ord_uma') && !/Ver as/.test(comoJson((await buscar('ROBLOX-0600')).ultimo)), 'numa compra de uma conta, não há o que ver');
		// A entrega é de cada conta
		x = await cl(g, 'modal', 'plp:m:entregar:ROBLOX-0500-2:antes', cuida, { efemera: true, campos: { comprovante: 'x', nota: '' } });
		ok(/não tem o cargo/i.test(x.texto + textos(x.ultimo ?? {})), 'só com o cargo dos pedidos se conclui', x.texto);

		// Quem não cuida dos pedidos
		perguntas = quantas('pedido');
		for (const quem of [comum, lorena, cuida]) for (const id of ['plp:abrir:ROBLOX-0500', 'plp:abrir:ord_tres', 'plp:ver:ROBLOX-0500', 'plp:ver:ord_tres', 'plp:buscar']) {
			const y = await toque(id, quem);
			ok(!y.modal && /não tem o cargo/i.test(y.texto) && !contas.some((c) => y.texto.includes(c.usuario)), `${quem.displayName} não abre ${id}`, y.texto.slice(0, 200));
		}
		ok(/não tem o cargo/i.test((await buscar('ROBLOX-0500', comum)).texto), 'nem pela busca');
		igual(quantas('pedido'), perguntas, 'e o site nem é perguntado');
	}
	{
		// O site responde só um dos pedidos pelo ID da loja, ou uma lista vazia no lugar do erro
		const rota = mod('pedidos/api').api.pedido;
		const { api } = mod('pedidos/api');
		api.pedido = async (c: any, n: string) => (n === 'ord_tres' ? (await rota(c, n)).slice(1, 2) : n.startsWith('ROBLOX-0500') && !/-\d$/.test(n.slice(8)) ? [] : rota(c, n));
		for (const busca of ['ord_tres', 'ROBLOX-0500']) {
			const t = textos((await buscar(busca)).ultimo);
			ok(contas.every((c) => t.includes(c.usuario)), `o site manda uma conta só: "${busca}" procura as outras pelo número`, t);
		}
		// Perguntado por uma conta, o site manda a compra inteira
		api.pedido = async (c: any, n: string) => rota(c, n.startsWith('ROBLOX-0500-') ? 'ord_tres' : n);
		const so = textos((await buscar('ROBLOX-0500-2')).ultimo);
		ok(/Robux · #ROBLOX-0500-2/.test(so) && !/Compra #/.test(so), 'pedi uma conta, e o site mandou a compra inteira: abre só a que pedi', so);
		api.pedido = rota;
		// O site fora do ar não vira "não achei"
		site.fora = true;
		const fora = textos((await buscar('ROBLOX-0500')).ultimo);
		ok(/não respondeu/i.test(fora) && !/não achei/i.test(fora), 'o site fora do ar: diz isso, e não que o pedido não existe', fora);
		site.fora = false;
		andar(HORA);
	}
	// Todas as frases do pedido atualizado
	for (let vez = 0; vez < 12; vez++) checarPainel('Pedido atualizado, cada frase', mod('pedidos/canal').mensagemDoEvento(lerEvento(evento(uma, 0, 'ROBUX_PAYMENT_APPROVED', { substitui: uma.numero })), { vez, variar: true }), { emojiDoUsuario: true });
	ok(Object.keys(F.FESTAS).includes('atualizado'), 'e elas existem');
	mod('robux/canal').pararRobux();
});
