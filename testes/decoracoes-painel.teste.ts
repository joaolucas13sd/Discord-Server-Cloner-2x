/* A fila das Decorações de Perfil para a equipe: o painel, os entregadores que vêm do Nitro, o /decoracoes e a tela que mostra as duas filas. */
import { OUTRO, SRC, banco, botaoDe, campoDoModal, camposDoModal, cargo, checarModal, checarPainel, comoJson, conferir, efemera, idsDe, igual, membro, menusDe, novoId, ok, textos } from './apoio/discord';
import * as D from './apoio/decoracoes';
import { calma, lojaCom, mod, pode } from './apoio/filas';
import * as N from './apoio/nitro';
import { HORA, cl, iso, site } from './apoio/site';

const { DECORACOES } = D, { NITRO } = N;
/** O número curto, como aparece nas listas de cada fila. */
const curto = (id: string) => mod('filas/pedidos').idCurto({ fila: id.startsWith('ord_') ? DECORACOES : NITRO, id });
const { mudar } = mod('filas/acoes');
const { lerConfig, mudarConfig } = mod('filas/dados');
const { bancoDa } = mod('filas/banco');
const EMOJI = { emojiDoUsuario: true };
/** O nome da loja, e o aviso de que os entregadores vieram da outra fila: só eles podem falar em Nitro. */
const semANitro = (t: string) => !/nitro/i.test(t.replaceAll('Rei Dos Nitros', '').replace(/Comecei com os entregadores do Nitro/, ''));

conferir('fila das Decorações de Perfil: painel', async () => {
	mod('emojis').marcarTemaEscolhido();
	const { g, cargos, pessoas, registros } = await lojaCom([NITRO, DECORACOES], '840000000000000001', { ligar: false });
	const { cliente, outroCliente, entregador, gerente, admin } = pessoas;
	const estranho = membro(g, OUTRO, [cargos.membro]);
	mudarConfig(NITRO, g.id, (c: any) => Object.assign(c, { entregadores: [cargos.entregador.id], ativo: true, desde: Date.now() }));
	mudarConfig(DECORACOES, g.id, (c: any) => void (c.entregadores = []));
	const toque = (id: string, quem: any, op: any = {}) => cl(g, 'botao', id, quem, { efemera: true, ...op });
	const vistas: string[] = [];
	/** Toda tela desta fila: dentro dos limites, sem falar da outra e só com os botões dela. */
	const tela = (nome: string, x: any) => {
		checarPainel(nome, x.ultimo, EMOJI);
		const t = textos(x.ultimo);
		vistas.push(t);
		ok(semANitro(comoJson(x.ultimo).replaceAll('painel:ir:nitro', '')), `${nome}: não fala da outra fila`, t);
		const fora = idsDe(x.ultimo).filter((id) => !/^(?:decoracoes:|dcr:|painel:inicio$|log:ver:decoracoes$|filas:inicio$|https:\/\/discord\.com\/channels\/)/.test(id));
		igual(fora, [], `${nome}: todos os botões são desta fila`);
		return t;
	};

	// ---------- O Painel de Controle ----------
	let x = await toque('painel:inicio', admin);
	checarPainel('Painel de Controle', x.ultimo, EMOJI);
	ok(x.texto.includes('**Fila de Nitro** · ninguém na fila') && x.texto.includes('**Fila de Decorações de Perfil** · desligada'), 'o /painel mostra as duas, cada uma com o estado dela');
	igual(['nitro', 'decoracoes', 'filas'].map((d) => [botaoDe(x.ultimo, `painel:ir:${d}`)?.label, !!botaoDe(x.ultimo, `painel:ir:${d}`)?.disabled]), [['Fila de Nitro', false], ['Decorações de Perfil', false], ['Filas de entrega', false]], 'com um botão para cada, e um para as duas');
	x = await toque('painel:ir:decoracoes', gerente);
	ok(/FILA DE ENTREGAS DAS DECORAÇÕES DE PERFIL/.test(x.texto), 'quem tem a função abre pelo /painel');
	for (const [nome, quem] of Object.entries({ entregador, cliente, estranho }))
		for (const id of ['inicio', 'ligar', 'ajustes', 'textos', 'perguntas', 'padrao', 'testar', 'atualizar']) {
			const y = await toque(`decoracoes:${id}`, quem);
			ok(!y.modal && /permissão/i.test(y.texto) && !/FILA DE ENTREGAS/.test(y.texto), `${nome} não usa decoracoes:${id}`, y.texto.slice(0, 200));
		}
	// Quem só cuida de uma fila não muda a outra
	{
		const soNitro = cargo(g, novoId(), 'Só Nitro', 25, 0n), soDeco = cargo(g, novoId(), 'Só decorações', 24, 0n);
		const { salvarCargosDaFuncao } = mod('permissoes');
		salvarCargosDaFuncao(g.id, 'nitro', [cargos.gerente.id, soNitro.id]);
		salvarCargosDaFuncao(g.id, 'decoracoes', [cargos.gerente.id, soDeco.id]);
		const [a, b] = [membro(g, novoId(), [soNitro]), membro(g, novoId(), [soDeco])];
		for (const [quem, dele, outra] of [[a, 'nitro', 'decoracoes'], [b, 'decoracoes', 'nitro']] as const) {
			x = await toque('painel:inicio', quem);
			igual([dele, outra, 'filas'].map((d) => !!botaoDe(x.ultimo, `painel:ir:${d}`)?.disabled), [false, true, false], `quem cuida de ${dele} só abre a fila dele e a tela das filas`);
			ok(/permissão/i.test((await toque(`${outra}:ligar`, quem)).texto) && /FILA DE ENTREGAS/.test((await toque(`${dele}:inicio`, quem)).texto), `e não muda a outra (${outra})`);
			x = await toque('painel:ir:filas', quem);
			ok(x.texto.includes(dele === 'nitro' ? 'Discord Nitro ·' : 'Decorações de Perfil ·') && !x.texto.includes(outra === 'nitro' ? 'Discord Nitro ·' : 'Decorações de Perfil ·'), 'nem vê os números dela', x.texto);
		}
		salvarCargosDaFuncao(g.id, 'nitro', [cargos.gerente.id]);
		salvarCargosDaFuncao(g.id, 'decoracoes', [cargos.gerente.id]);
	}

	// ---------- Desligada ----------
	x = await toque('decoracoes:inicio', admin);
	let t = tela('Decorações de Perfil (desligada)', x);
	ok(/desligada: os pedidos novos esperam no site/.test(t) && t.includes('**🎨 DECORAÇÕES DE PERFIL**, que eu crio sozinho') && t.includes('**📁 DECORAÇÕES FINALIZADAS**, que eu crio sozinho') && /nenhum cargo de entregador escolhido/i.test(t), 'diz como está e o que falta', t);

	// ---------- Ligar: começa com os entregadores do Nitro ----------
	const p0 = D.comprar(cliente.id, { pedido: { total_centavos: 1990 } });
	x = await toque('decoracoes:ligar', admin);
	t = tela('Decorações de Perfil (ligada)', x);
	ok(/Liguei/.test(t) && t.includes(`Comecei com os entregadores do Nitro: <@&${cargos.entregador.id}>. Troque no menu se aqui forem outros.`), 'liga, e conta de onde vieram os entregadores', t);
	igual([lerConfig(DECORACOES, g.id).entregadores, lerConfig(DECORACOES, g.id).ativo, !!D.canalDe(g, p0), pode(D.canalDe(g, p0), entregador, 'ViewChannel')], [[cargos.entregador.id], true, true, [true]], 'o pedido que esperava entra na hora, já com eles');
	ok((await registros()).some((r) => r.includes('**Tipo de produto:** DECORAÇÃO DE PERFIL') && r.includes('fila ligada, com os entregadores do Nitro') && r.includes(`<@${admin.id}>`)), 'e o registro diz quem ligou e com quem');
	igual([lerConfig(NITRO, g.id).entregadores, lerConfig(NITRO, g.id).ativo], [[cargos.entregador.id], true], 'a fila de Nitro não mudou');
	// Trocar aqui não muda lá, e desligar e ligar não troca de novo
	const decorador = cargo(g, novoId(), 'Decorador', 19, 0n);
	const deco = membro(g, novoId(), [decorador, cargos.membro]);
	x = await cl(g, 'cargos', 'decoracoes:cargos', gerente, { efemera: true, values: [decorador.id] });
	await D.relogio();
	igual([lerConfig(DECORACOES, g.id).entregadores, lerConfig(NITRO, g.id).entregadores, pode(D.canalDe(g, p0), deco, 'ViewChannel'), pode(D.canalDe(g, p0), entregador, 'ViewChannel')], [[decorador.id], [cargos.entregador.id], [true], [false]], 'trocar os entregadores aqui não muda os do Nitro');
	await toque('decoracoes:ligar', admin);
	await cl(g, 'cargos', 'decoracoes:cargos', gerente, { efemera: true, values: [] });
	x = await toque('decoracoes:ligar', admin);
	ok(lerConfig(DECORACOES, g.id).entregadores.length === 0 && /Escolha os cargos dos entregadores no menu/.test(x.texto) && !/Comecei com/.test(x.texto), 'só na primeira vez: quem deixou sem ninguém continua sem ninguém', x.texto.slice(0, 400));
	await cl(g, 'cargos', 'decoracoes:cargos', gerente, { efemera: true, values: [decorador.id, cargos.entregador.id] });
	// O contrário não acontece: o Nitro nunca começa com os das decorações
	{
		const { g: g2 } = await lojaCom([NITRO, DECORACOES], '840000000000000002', { ligar: false });
		const dono = g2.members.cache.get(g2.ownerId);
		for (const f of [NITRO, DECORACOES]) mudarConfig(f, g2.id, (c: any) => void (c.entregadores = []));
		const doOutro = [...g2.roles.cache.values()].find((r: any) => r.name === 'Entregador');
		mudarConfig(DECORACOES, g2.id, (c: any) => void (c.entregadores = [doOutro.id]));
		x = await cl(g2, 'botao', 'nitro:ligar', dono, { efemera: true });
		ok(!lerConfig(NITRO, g2.id).entregadores.length && /Escolha os cargos/.test(x.texto), 'a fila de Nitro liga como sempre ligou');
		x = await cl(g2, 'botao', 'decoracoes:ligar', dono, { efemera: true });
		igual([lerConfig(DECORACOES, g2.id).entregadores, /Comecei com/.test(x.texto)], [[doOutro.id], false], 'e quem já escolheu os entregadores das decorações fica com eles');
		mod('pedidos/dados').receberNesteServidor(g.id);
	}

	// ---------- Ajustes e textos ----------
	x = await toque('decoracoes:ajustes', gerente);
	checarModal('Ajustes', x.modal);
	igual(x.modal.toJSON().custom_id, 'decoracoes:ajustes', 'o formulário é desta fila');
	x = await cl(g, 'modal', 'decoracoes:ajustes', gerente, { efemera: true, campos: { espera: '5', apagar: '7', marcar: false, assumir: true } });
	t = tela('Ajustes salvos', x);
	igual([lerConfig(DECORACOES, g.id).espera, lerConfig(DECORACOES, g.id).apagarDepois, lerConfig(NITRO, g.id).espera, lerConfig(NITRO, g.id).apagarDepois], [5, 7, 0, 0], 'salva só aqui');
	await cl(g, 'modal', 'decoracoes:ajustes', gerente, { efemera: true, campos: { espera: '0', apagar: '0', marcar: false, assumir: true } });
	x = await toque('decoracoes:textos', gerente);
	checarModal('Textos e cor', x.modal);
	const dosTextos = comoJson(x.modal);
	igual([campoDoModal(x.modal, 'titulo'), campoDoModal(x.modal, 'entrega'), dosTextos.includes('Ex.: 🎨 PAGAMENTO CONFIRMADO'), semANitro(dosTextos)], ['🎨 PAGAMENTO CONFIRMADO', 'A equipe da Rei Dos Nitros finalizará a decoração neste mesmo canal.\nAguarde o atendimento de um entregador.', true, true], 'começa com os textos das decorações');
	x = await cl(g, 'modal', 'decoracoes:textos', gerente, { efemera: true, campos: { topo: DECORACOES.textos.topo, titulo: 'Decoração a caminho', entrega: DECORACOES.textos.entrega, fim: DECORACOES.textos.fim, cor: '' } });
	await D.relogio();
	igual([lerConfig(DECORACOES, g.id).textos, lerConfig(NITRO, g.id).textos, textos(D.cartoes(D.canalDe(g, p0))[0].p).includes('### Decoração a caminho')], [{ titulo: 'Decoração a caminho' }, {}, true], 'um texto novo só muda as decorações, e nos canais abertos também');
	x = await toque('decoracoes:padrao', gerente);
	await D.relogio();
	ok(textos(D.cartoes(D.canalDe(g, p0))[0].p).includes('### 🎨 PAGAMENTO CONFIRMADO'), 'e volta ao padrão dela');

	// ---------- As perguntas ao cliente ----------
	{
		const FABRICA = DECORACOES.perguntas!.textos;
		const SENHA = '-# Nunca pedimos a sua senha. A garantia é de 7 dias, contados da entrega.';
		const cartao = () => textos(D.cartoes(D.canalDe(g, p0))[0].p);
		const guardadas = () => lerConfig(DECORACOES, g.id).perguntas;
		const salvar = (campos: any, quem: any = gerente) => cl(g, 'modal', 'decoracoes:perguntas', quem, { efemera: true, campos: { ...FABRICA, ...campos } });
		const formulario = async () => {
			const { modal } = await toque('decoracoes:perguntas', gerente);
			return { modal, campos: Object.fromEntries(camposDoModal(modal).map((c: string) => [c, campoDoModal(modal, c)])) };
		};
		const doNitro = structuredClone(lerConfig(NITRO, g.id));

		x = await toque('decoracoes:inicio', gerente);
		t = tela('Perguntas de fábrica', x);
		igual([t.includes('**Perguntas ao cliente** · 2'), botaoDe(x.ultimo, 'decoracoes:perguntas')?.label, !!botaoDe(x.ultimo, 'decoracoes:padrao')], [true, 'Perguntas', false], 'o painel diz quantas são e tem o botão delas');
		let f = await formulario();
		checarModal('Perguntas ao cliente', f.modal);
		igual([f.campos, semANitro(comoJson(f.modal))], [FABRICA, true], 'o formulário abre com as de fábrica');
		x = await salvar({});
		igual([/Salvei/.test(x.texto), guardadas(), !!botaoDe(x.ultimo, 'decoracoes:padrao')], [true, {}, false], 'salvar sem mudar nada continua acompanhando as de fábrica');

		// As que a equipe escreve
		x = await salvar({ titulo: '### Conta pra gente', escolha: '1. Qual você quer?\n(a faixa é {faixa})', outras: '- É presente?\n\n  2) Qual é o seu   usuário?  \n• **Pode ser hoje?**\n**Nome** da conta?' });
		t = tela('Perguntas da equipe', x);
		igual(guardadas(), { titulo: 'Conta pra gente', escolha: 'Qual você quer? (a faixa é {faixa})', outras: 'É presente?\nQual é o seu usuário?\n**Pode ser hoje?**\n**Nome** da conta?' }, 'guarda uma por linha, sem os números, os traços e as linhas vazias');
		ok(/Salvei\. 1 canal aberto muda em instantes/.test(t) && t.includes('**Perguntas ao cliente** · 5') && !!botaoDe(x.ultimo, 'decoracoes:padrao'), 'diz que os canais abertos mudam, e aparece o botão de voltar', t);
		await D.relogio();
		ok(cartao().includes(['### Conta pra gente', `1. Qual você quer? (a faixa é \`${D.FAIXA}\`)`, '2. É presente?', '3. Qual é o seu usuário?', '4. **Pode ser hoje?**', '5. **Nome** da conta?', SENHA].join('\n')), 'o canal aberto mostra as novas, com os números e o aviso da senha', cartao());
		ok((await registros()).some((r) => r.includes('**O que mudou:** perguntas ao cliente') && r.includes(`<@${gerente.id}>`)), 'e o registro diz quem mudou');
		igual((await formulario()).campos, guardadas(), 'o formulário abre com as que estão valendo');
		x = await salvar({ ...guardadas(), escolha: FABRICA.escolha });
		igual(Object.keys(guardadas()), ['titulo', 'outras'], 'uma pergunta igual à de fábrica volta a acompanhar a de fábrica');

		// O que não pode
		const antes = guardadas();
		const onze = Array.from({ length: 11 }, (_, k) => `Pergunta ${k}?`);
		for (const [nome, campos, motivo] of [
			['a senha', { outras: 'É presente?\nQual é a sua SENHA?' }, /nunca pede senha nem código de acesso/],
			['a senha, no título', { titulo: 'Mande o e-mail e a senha' }, /nunca pede senha/],
			['um código de verificação', { escolha: 'Mande o código de verificação do Discord' }, /nunca pede senha/],
			['os códigos de backup', { outras: 'Quais são os codigos de backup?' }, /nunca pede senha/],
			['os códigos reserva', { outras: 'Quais são os códigos reserva?' }, /nunca pede senha/],
			['o código que chega no e-mail', { outras: 'Mande o código de 6 dígitos' }, /nunca pede senha/],
			['o 2FA', { outras: 'Me passa o 2fa' }, /nunca pede senha/],
			['o token', { outras: 'Cole o token aqui' }, /nunca pede senha/],
			['onze perguntas', { outras: onze.join('\n') }, /no máximo 10 perguntas/],
		] as const) {
			x = await salvar(campos);
			ok(/Não salvei/.test(x.texto) && motivo.test(x.texto), `recusa ${nome}`, x.texto.slice(0, 300));
			igual(guardadas(), antes, `e nada muda (${nome})`);
		}
		for (const campos of [{ outras: 'Qual é o código do presente?' }, { outras: 'Qual é o e-mail da conta?' }, { outras: onze.slice(1).join('\n') }]) {
			x = await salvar(campos);
			ok(/Salvei/.test(x.texto), `aceita "${campos.outras.split('\n')[0]}"`, x.texto.slice(0, 300));
		}

		// Vazio = não pergunta
		x = await salvar({ outras: '' });
		ok(/Salvei\. 1 canal aberto muda/.test(x.texto) && x.texto.includes('**Perguntas ao cliente** · 1'), 'só com a da decoração, conta uma', x.texto.slice(0, 300));
		x = await salvar({ titulo: 'Oi', escolha: '  ', outras: '\n \n- \n' });
		t = tela('Sem perguntas', x);
		ok(/Salvei\. Os canais não perguntam mais nada ao cliente\. 1 canal aberto muda/.test(t) && t.includes('**Perguntas ao cliente** · nenhuma'), 'sem nenhuma pergunta, o painel conta', t);
		await D.relogio();
		ok(!/### Oi|💬/.test(cartao()) && cartao().includes(`\n${SENHA}\n### 🎨 Entrega manual`), 'e o canal só mostra o aviso da senha e da garantia', cartao());
		f = await formulario();
		igual([f.campos.escolha, f.campos.outras, comoJson(f.modal).includes(`"placeholder":"${FABRICA.outras}"`)], [undefined, undefined, true], 'o formulário abre vazio, com a de fábrica como exemplo');

		// De volta
		x = await toque('decoracoes:padrao', gerente);
		await D.relogio();
		ok(/Os textos, as perguntas e a cor voltaram ao padrão/.test(x.texto) && x.texto.includes('**Perguntas ao cliente** · 2') && !botaoDe(x.ultimo, 'decoracoes:padrao') && cartao().includes('### 💬 Responda aqui no canal\n1. Mande a **print da decoração**'), '"Voltar ao padrão" traz as de fábrica', x.texto);
		ok((await registros()).some((r) => r.includes('textos, perguntas e cor de volta ao padrão')), 'e fica registrado');

		// Quem não cuida da fila, e a fila de Nitro, que não pergunta nada
		for (const [nome, quem] of Object.entries({ entregador, cliente, estranho })) {
			x = await salvar({ outras: 'Minha?' }, quem);
			ok(/permissão/i.test(x.texto) && !guardadas()?.outras, `${nome} não muda as perguntas`, x.texto.slice(0, 200));
		}
		for (const tipo of ['botao', 'modal']) {
			x = await cl(g, tipo, 'nitro:perguntas', gerente, { efemera: true, campos: { ...FABRICA, outras: 'Minha?' } });
			ok(!x.modal && /FILA DE ENTREGAS DO NITRO/.test(x.texto) && !/Salvei|Perguntas/.test(x.texto) && !botaoDe(x.ultimo, 'nitro:perguntas'), `a fila de Nitro não tem perguntas (${tipo})`, x.texto.slice(0, 300));
		}
		igual(lerConfig(NITRO, g.id), doNitro, 'e nada dela mudou');
	}

	// ---------- Pedido de teste ----------
	{
		const antes = site.mudancasDe.decoracoes.length;
		x = await toque('decoracoes:testar', admin);
		t = tela('Pedido de teste', x);
		const c = [...g.channels.cache.values()].find((y: any) => y.topic?.includes('EXEMPLO')) as any;
		ok(/Criei um pedido de teste/.test(t) && c.parent.name === '🎨 DECORAÇÕES DE PERFIL' && textos(c.mensagens[0].p).includes('`1x DECORAÇÃO DE PERFIL - EXEMPLO`') && textos(c.mensagens[0].p).includes('R$ 19,90'), 'cria um canal de exemplo na categoria das decorações', [t, c?.name]);
		await toque(botaoDe(x.ultimo, `dcr:apagar:${c.topic.split('#')[1].split(' ')[0]}`)!.custom_id, admin);
		await calma();
		igual([g.channels.cache.has(c.id), site.mudancasDe.decoracoes.length], [false, antes], 'que some quando a equipe apaga, sem o site saber');
	}

	// ---------- Configurações ----------
	await cl(g, 'cargos', 'cfg:dep:cargos:decoracoes:0:entregadores', admin, { efemera: true, values: [cargos.entregador.id] });
	igual([lerConfig(DECORACOES, g.id).entregadores, lerConfig(NITRO, g.id).entregadores], [[cargos.entregador.id], [cargos.entregador.id]], 'os entregadores também mudam por Configurações → Cargos');
	{
		const doNitro = N.comprar(cliente.id);
		await N.volta();
		const categoria = N.canalDe(g, doNitro).parentId;
		x = await cl(g, 'canais', 'cfg:dep:canais:decoracoes:0:pendentes', admin, { efemera: true, values: [categoria] });
		ok(lerConfig(DECORACOES, g.id).categoriaId !== categoria && /já é da \*\*Fila de Nitro\*\*/.test(x.texto), 'a categoria do Nitro é recusada também por Configurações → Canais', x.texto.slice(0, 500));
		mudar(NITRO, g, doNitro, 'cancelado', entregador, 'teste');
		await calma();
	}
	x = await toque('log:ver:decoracoes', admin);
	ok(/Registros de Fila de Decorações de Perfil/.test(x.texto) && ['Pedido novo na fila', 'Entrega confirmada', 'Cliente notificado'].every((n) => x.texto.includes(n)), 'os registros dela são um módulo só dela');
	const m = require(`${SRC}/registro/registro`).moduloDeclarado('decoracoes');
	igual([m.funcao, m.logs.length, m.problemas(g)], ['decoracoes', 9, []], 'com os mesmos eventos da fila de Nitro, e sem problemas no diagnóstico');

	// ---------- /decoracoes ----------
	const comando = (nome: string, quem: any, pedido?: string, channelId?: string) => cl(g, 'comando', '', quem, { commandName: nome, opcoes: { pedido }, channelId });
	x = await comando('decoracoes', cliente);
	ok(efemera(x.respostas[0]) && /[Ss]ó os entregadores das Decorações de Perfil/.test(x.texto) && !/FILA/.test(x.texto), 'o cliente não usa o /decoracoes', x.texto);
	const curioso = membro(g, novoId(), [cargos.membro]);
	await comando('decoracoes', curioso);
	ok((await registros()).some((r) => r.includes('Tentou usar') && r.includes('`/decoracoes`') && r.includes(`<@${curioso.id}>`)), 'e a tentativa fica nos registros');
	x = await comando('decoracoes', entregador);
	tela('/decoracoes', x);
	ok(efemera(x.respostas[0]) && x.texto.includes(`**${curto(p0)}**`), 'o entregador abre a fila, só para ele');
	x = await comando('decoracoes', entregador, curto(p0));
	t = tela('/decoracoes pedido', x);
	ok(t.includes(`Pedido ${curto(p0)}`) && t.includes(`1x DECORAÇÃO DE PERFIL - ${D.FAIXA}`) && t.includes('R$ 19,90'), 'e um pedido, com tudo dele', t);
	ok((await comando('decoracoes', entregador, undefined, D.canalDe(g, p0).id)).texto.includes(`Pedido ${curto(p0)}`), 'dentro do canal, abre o pedido dali');
	ok(/não achei nenhum pedido/i.test((await comando('nitro', entregador, curto(p0))).texto), 'o /nitro não acha um pedido das decorações');
	x = await toque(`dcr:hist:${p0}:0`, entregador);
	tela('Histórico', x);
	x = await toque(`dcr:entregue:${p0}`, entregador);
	checarModal('Comprovar a entrega', x.modal);
	x = await D.mandarCaptura(g, p0, entregador);
	tela('Confira a comprovação', x);

	// ---------- As duas filas lado a lado ----------
	const horas = (n: number) => ({ pedido: { aprovado_em: iso(Date.now() - n * HORA) } });
	const [n1, n2, n3] = [N.comprar(cliente.id, horas(5)), N.comprar(outroCliente.id, horas(2)), N.comprar(outroCliente.id)];
	const [d1, d2, d3, d4] = [D.comprar(cliente.id, horas(9)), D.comprar(outroCliente.id), D.comprar(outroCliente.id), D.comprar(cliente.id)];
	await Promise.all([N.volta(), D.volta()]);
	mudar(NITRO, g, n1, 'em_atendimento', entregador);
	mudar(NITRO, g, n2, 'entregue', entregador);
	mudar(DECORACOES, g, d1, 'problema', entregador, 'conta sem acesso');
	mudar(DECORACOES, g, d2, 'em_entrega', entregador);
	await D.comprovar(g, d3, entregador);
	mudar(DECORACOES, g, d3, 'entregue', entregador);
	await calma();
	const bloco = (texto: string, nome: string) => texto.split('### ').find((b) => b.includes(`${nome} ·`)) ?? '';
	x = await toque('painel:ir:filas', gerente);
	checarPainel('Filas de entrega', x.ultimo, EMOJI);
	t = textos(x.ultimo);
	const [bn, bd] = [bloco(t, 'Discord Nitro'), bloco(t, 'Decorações de Perfil')];
	ok(/2 pedidos na fila/.test(bn) && /Aguardando entrega: \*\*1\*\*/.test(bn) && /Em andamento: \*\*1\*\*/.test(bn) && /Com problema: \*\*0\*\*/.test(bn) && /Entregues: \*\*1\*\*/.test(bn) && /há 5 horas/.test(bn), 'os números do Nitro', bn);
	ok(/4 pedidos na fila/.test(bd) && /Aguardando entrega: \*\*2\*\*/.test(bd) && /Em andamento: \*\*1\*\*/.test(bd) && /Com problema: \*\*1\*\*/.test(bd) && /Entregues: \*\*1\*\*/.test(bd) && /há 9 horas/.test(bd), 'e os das decorações, separados', bd);
	const opcoes = menusDe(x.ultimo)[0].options;
	igual(
		opcoes.map((o: any) => [o.value, o.label]),
		[
			['nitro:fila', 'Discord Nitro: todos os pendentes (2)'], ['nitro:andamento', 'Discord Nitro: em andamento (1)'], ['nitro:problema', 'Discord Nitro: com problema (0)'], ['nitro:entregues', 'Discord Nitro: entregues (1)'], ['nitro:cancelados', 'Discord Nitro: cancelados (1)'],
			['decoracoes:fila', 'Decorações de Perfil: todos os pendentes (4)'], ['decoracoes:andamento', 'Decorações de Perfil: em andamento (1)'], ['decoracoes:problema', 'Decorações de Perfil: com problema (1)'], ['decoracoes:entregues', 'Decorações de Perfil: entregues (1)'], ['decoracoes:cancelados', 'Decorações de Perfil: cancelados (0)'],
		],
		'o menu abre os pendentes, os em andamento, os com problema e os entregues de cada uma',
	);
	const nomes = { nitro: [n1, n2, n3], decoracoes: [p0, d1, d2, d3, d4] };
	const abre = async (valor: string, quem: any = entregador) => (await cl(g, 'lista', 'filas:abrir', quem, { efemera: true, values: [valor] })).texto as string;
	const quais = (texto: string) => [...nomes.nitro, ...nomes.decoracoes].filter((id) => texto.includes(`**${curto(id)}**`));
	igual([quais(await abre('nitro:fila')), quais(await abre('nitro:andamento')), quais(await abre('nitro:entregues'))], [[n1, n3], [n1], [n2]], 'cada opção do Nitro abre a lista dela');
	igual([quais(await abre('decoracoes:fila')), quais(await abre('decoracoes:andamento')), quais(await abre('decoracoes:problema')), quais(await abre('decoracoes:entregues')), quais(await abre('decoracoes:cancelados'))], [[p0, d1, d2, d4], [d2], [d1], [d3], []], 'e cada opção das decorações, a dela');
	for (const estranha of ['xyz:fila', '__proto__:fila', ':', 'constructor']) ok(/FILAS DE ENTREGA/.test(await abre(estranha)), `uma opção que não existe (${estranha}) volta para a tela`);
	ok(/Todos os pendentes/.test(await abre('decoracoes:constructor')), 'e um filtro que não existe mostra os pendentes');
	// Os botões
	igual(idsDe(x.ultimo).filter((id) => id !== 'filas:abrir'), ['ntr:fila:fila:0', 'dcr:fila:fila:0', 'filas:inicio', 'painel:inicio'], 'um botão para cada fila, atualizar e voltar');
	igual(idsDe((await toque('filas:inicio', entregador)).ultimo).includes('painel:inicio'), false, 'quem só entrega não tem o botão do painel, que não abriria para ele');
	for (const [id, titulo] of [['ntr:fila:fila:0', 'FILA DE ENTREGAS DO NITRO'], ['dcr:fila:fila:0', 'FILA DE ENTREGAS DAS DECORAÇÕES DE PERFIL']] as const) {
		x = await toque(id, entregador);
		ok(x.texto.includes(titulo) && idsDe(x.ultimo).includes('filas:inicio'), `a lista de uma volta para as duas (${id})`);
	}
	checarPainel('Todas as filas, pelo botão', (await toque('filas:inicio', entregador)).ultimo, EMOJI);
	// Quem só entrega numa
	mudarConfig(DECORACOES, g.id, (c: any) => void (c.entregadores = [decorador.id]));
	x = await toque('filas:inicio', deco);
	ok(bloco(textos(x.ultimo), 'Decorações de Perfil') && !/Discord Nitro/.test(x.texto) && !idsDe(x.ultimo).some((id) => id.startsWith('ntr:')), 'quem só entrega decorações só vê essa fila', x.texto);
	igual(idsDe((await toque('dcr:fila:fila:0', deco)).ultimo).includes('filas:inicio'), false, 'e a lista dele não oferece a tela das duas');
	igual([/[Ss]ó os entregadores autorizados abrem/.test(await abre('nitro:fila', deco)), /FILA DE ENTREGAS DAS DECORAÇÕES/.test(await abre('decoracoes:fila', deco)), /[Ss]ó os entregadores autorizados abrem/.test(await abre('decoracoes:fila', entregador))], [true, true, true], 'nem abre a outra pelo menu');
	for (const [nome, quem] of Object.entries({ cliente, estranho })) {
		x = await toque('filas:inicio', quem);
		ok(/[Ss]ó os entregadores autorizados/.test(x.texto) && !/Aguardando entrega/.test(x.texto), `${nome} não abre a tela das filas`, x.texto);
		ok(/[Ss]ó os entregadores autorizados/.test(await abre('nitro:fila', quem)), `${nome} não abre uma lista`);
	}
	const outroCurioso = membro(g, novoId(), [cargos.membro]);
	await toque('filas:inicio', outroCurioso);
	ok((await registros()).some((r) => r.includes('as filas de entrega') && r.includes(`<@${outroCurioso.id}>`)), 'e a tentativa fica registrada');
	// Sem o banco de uma, e sem nenhum
	bancoDa(DECORACOES).fechar();
	x = await toque('filas:inicio', gerente);
	checarPainel('Filas de entrega (sem um banco)', x.ultimo, EMOJI);
	igual([/Decorações de Perfil · parada: o banco não abriu/.test(x.texto), menusDe(x.ultimo)[0].options.every((o: any) => o.value.startsWith('nitro:')), idsDe(x.ultimo).includes('dcr:fila:fila:0'), /Aguardando entrega/.test(bloco(textos(x.ultimo), 'Discord Nitro'))], [true, true, false, true], 'uma fila parada aparece como parada, e a outra continua inteira');
	ok(/FILAS DE ENTREGA/.test(await abre('decoracoes:fila', gerente)), 'e abrir a parada volta para a tela');
	x = await toque('painel:inicio', admin);
	ok(/\*\*Fila de Decorações de Perfil\*\* · parada: o banco não abriu/.test(x.texto) && !/\*\*Fila de Nitro\*\* · parada/.test(x.texto), 'o /painel diz qual parou');
	bancoDa(NITRO).fechar();
	x = await toque('filas:inicio', gerente);
	checarPainel('Filas de entrega (sem os bancos)', x.ultimo, EMOJI);
	igual([menusDe(x.ultimo).length, idsDe(x.ultimo)], [0, ['filas:inicio', 'painel:inicio']], 'com as duas paradas, a tela ainda abre');
	igual([bancoDa(NITRO).abrir(), bancoDa(DECORACOES).abrir()], [true, true], 'os bancos voltam');
	igual(vistas.length, 11, 'as telas desta fila foram conferidas');

	// ---------- O número curto ----------
	igual([curto('ord_b25b4a1b0000400080000000000000a1'), mod('filas/pedidos').idCurto({ fila: DECORACOES, id: 'AM_b25b4a1b-0000-4000-8000-000000000001' }), mod('filas/pedidos').idCurto({ fila: NITRO, id: 'ord_b25b4a1b0000400080000000000000a1' })], ['ord-b25b4a1b', 'AM-b25b4a1b', 'ord-b25b4a1b000040008000'], 'o número curto das decorações tem 8 letras, e o do Nitro continua como era');

	// ---------- A mesma compra na Entrega por DM ----------
	{
		const aviso = 'Cada compra de Decorações de Perfil também conta em **Precisam da equipe**';
		x = await toque('pve:inicio', admin);
		checarPainel('Sistema de Entregas', x.ultimo, EMOJI);
		ok(x.texto.includes(aviso), 'com a fila ligada, o Sistema de Entregas avisa que o atendimento é um só', x.texto);
		mudarConfig(DECORACOES, g.id, (c: any) => void (c.ativo = false));
		ok(!(await toque('pve:inicio', admin)).texto.includes(aviso), 'desligada, ele fica como era');
		mudarConfig(DECORACOES, g.id, (c: any) => void (c.ativo = true));
	}

	ok(!!banco.dadosDoServidor(g.id).modulos.decoracoes && !!banco.dadosDoServidor(g.id).modulos.nitro, 'cada fila guarda os ajustes no próprio módulo');
}, { errosEsperados: /Fila de (?:Nitro|Decorações de Perfil)/ });
