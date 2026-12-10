import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	DiscordAPIError,
	MessageFlags,
	ModalBuilder,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	type ButtonInteraction,
	type Guild,
	type ModalSubmitInteraction,
} from 'discord.js';
import { icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import type { ConfigEstoque, PedidoEstoque } from '../tipos';
import {
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	mostrar,
	painel,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { corHex, explicarErro, lerCorHex, lerLink } from '../util/validacao';
import { MAX_COOLDOWN, aguardando, guardarPedido, lerConfig, liberadoEm, marcarAvisado, novoIdDePedido, obterPedido, salvarConfig } from './dados';
import { ID_EST, ID_LOG_ESTOQUE, ID_PUBLICO_ESTOQUE, MODAL_EST } from './ids';
import { avisoDeReestoque, cartaoDoPedido, containerDePedidos, formatarCooldown, mensagemDePedidos, textoDoCliente } from './mensagens';

/**
 * Pedir estoque: os clientes pedem produtos por um formulário, cada pedido chega no canal de logs
 * e a equipe avisa o cliente na DM quando o produto chega.
 */

const segundos = (ms: number) => Math.floor(ms / 1000);
const VERMELHO = 0xed4245;
const AMARELO = 0xfee75c;
const VERDE = 0x57f287;

// ---------- Painel (equipe) ----------

/** Aviso quando eu não consigo enviar no canal. */
function faltaNoCanal(guild: Guild, id: string | null): string | null {
	const canal = canalDeTexto(guild, id);
	const eu = guild.members.me;
	if (!canal || !eu) return null;
	const p = canal.permissionsFor(eu);
	const falta = [!p.has(PermissionFlagsBits.ViewChannel) && 'Ver canal', !p.has(PermissionFlagsBits.SendMessages) && 'Enviar mensagens'].filter(Boolean);
	return falta.length ? `${icone('aviso')} Não consigo enviar em ${canal}: falta a permissão ${falta.join(' e ')}.` : null;
}

export function painelEstoque(guild: Guild, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const logs = canalDeTexto(guild, c.canalLogs);
	const canalDaMensagem = c.mensagem ? canalDeTexto(guild, c.mensagem.canalId) : undefined;
	const topo = [
		`## ${icone('estoque')} Pedir estoque`,
		'-# Os clientes pedem produtos por um formulário. Cada pedido chega no canal de logs com um botão para avisar o cliente na DM quando o produto chegar.',
	];
	if (aviso) topo.push(aviso);

	const valorLogs = logs ? logs.toString() : c.canalLogs ? 'o canal foi apagado: escolha outro' : 'Não definido: escolha antes de enviar a mensagem';
	const valorMensagem =
		canalDaMensagem && c.mensagem
			? `Enviada em ${canalDaMensagem} <t:${segundos(c.mensagem.enviadaEm)}:R> · [ver mensagem](https://discord.com/channels/${guild.id}/${canalDaMensagem.id}/${c.mensagem.mensagemId})`
			: 'Ainda não enviada';
	const espera = c.cooldown ? `espera de ${formatarCooldown(c.cooldown)} entre pedidos` : 'sem espera entre pedidos';
	const pendentes = aguardando(guild.id);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(`**Canal de logs**\n-# ${valorLogs}`, botao(ID_EST.logs, 'Canal de logs', { emoji: icone('logs') })),
		secao(`**Mensagem de pedidos**\n-# ${valorMensagem}`, botao(ID_EST.enviar, 'Enviar mensagem', { estilo: ButtonStyle.Success, emoji: icone('enviar') })),
		secao(`**Aparência**\n-# “${trecho(c.titulo, 40)}” · botão “${trecho(c.botao, 25)}” · ${espera}`, botao(ID_EST.personalizar, 'Personalizar', { emoji: icone('customizar') })),
		separador(),
		texto(
			`${icone('grafico')} **Pedidos:** ${c.total} ${c.total === 1 ? 'recebido' : 'recebidos'} · ${pendentes} aguardando reestoque · ${c.avisados} ${c.avisados === 1 ? 'cliente avisado' : 'clientes avisados'}`,
		),
	];
	const alertas = [faltaNoCanal(guild, c.canalLogs)].filter((a): a is string => !!a);
	if (canalDaMensagem && !logs) alertas.push(`${icone('aviso')} A mensagem está no canal, mas sem canal de logs os clientes não conseguem pedir.`);
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(botao(ID_EST.previa, 'Prévia', { emoji: icone('olho') }), botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function painelPrevia(guild: Guild): Painel {
	const c = lerConfig(guild.id);
	return painel(
		texto(`${icone('olho')} **Prévia** · é assim que a mensagem aparece no canal (aqui o botão fica desativado).`),
		containerDePedidos(guild, c, { previa: true }),
		linha(
			botao(ID_EST.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_EST.enviar, 'Enviar mensagem', { estilo: ButtonStyle.Success, emoji: icone('enviar') }),
		),
	);
}

function menuDeCanal(guild: Guild, atual: string | null | undefined, dica: string) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder(dica).setRequired(true);
	if (canalDeTexto(guild, atual ?? null)) menu.setDefaultChannels(atual!);
	return menu;
}

const modalLogs = (guild: Guild, c: ConfigEstoque) =>
	new ModalBuilder()
		.setCustomId(MODAL_EST.logs)
		.setTitle('Canal de logs')
		.addTextDisplayComponents(
			texto('Cada pedido chega nesse canal com o cliente, o produto e um botão para avisar o cliente na DM quando o produto voltar ao estoque.\n-# Deixe esse canal visível só para a equipe.'),
		)
		.addLabelComponents(rotulo('Canal').setChannelSelectMenuComponent(menuDeCanal(guild, c.canalLogs, 'Escolha o canal de logs')));

const modalEnviar = (guild: Guild, c: ConfigEstoque) =>
	new ModalBuilder()
		.setCustomId(MODAL_EST.enviar)
		.setTitle('Enviar mensagem de pedidos')
		.addTextDisplayComponents(texto(`Envio nesse canal a mensagem com o botão **${trecho(c.botao, 40)}**. Quem vê o canal consegue pedir.`))
		.addLabelComponents(rotulo('Canal').setChannelSelectMenuComponent(menuDeCanal(guild, c.mensagem?.canalId, 'Escolha onde a mensagem vai ficar')));

interface ValoresAparencia {
	titulo: string;
	descricao: string;
	botao: string;
	cooldown: string;
	cor: string;
}

function modalPersonalizar(c: ConfigEstoque, t?: ValoresAparencia) {
	return new ModalBuilder()
		.setCustomId(MODAL_EST.personalizar)
		.setTitle('Personalizar mensagem')
		.addLabelComponents(
			rotulo('Título').setTextInputComponent(campo('titulo', { max: 80, obrigatorio: true, valor: t?.titulo ?? c.titulo })),
			rotulo('Descrição', 'Aparece logo abaixo do título.').setTextInputComponent(
				campo('descricao', { longo: true, max: 500, obrigatorio: true, valor: t?.descricao ?? c.descricao }),
			),
			rotulo('Texto do botão').setTextInputComponent(campo('botao', { max: 40, obrigatorio: true, valor: t?.botao ?? c.botao })),
			rotulo('Espera entre pedidos (minutos)', `Tempo para a mesma pessoa pedir de novo. 0 = sem espera; no máximo ${MAX_COOLDOWN}.`).setTextInputComponent(
				campo('cooldown', { max: 5, obrigatorio: true, valor: t?.cooldown ?? String(c.cooldown) }),
			),
			rotulo('Cor da barra (opcional)', 'Em hexadecimal, como #FFFFFF. Vazio = sem cor.').setTextInputComponent(
				campo('cor', { max: 7, valor: t?.cor ?? (c.cor === null ? '' : corHex(c.cor)) }),
			),
		);
}

/** O que alguém da equipe escreveu num formulário com erro (para preencher de novo). */
const tentativasAparencia = new Map<string, ValoresAparencia>();

/** Atualiza a mensagem que já está no canal. Devolve null (não há mensagem), "ok", "apagada" ou o erro. */
async function atualizarMensagemNoCanal(guild: Guild, c: ConfigEstoque): Promise<string | null> {
	if (!c.mensagem) return null;
	const esquecer = () => {
		const atual = lerConfig(guild.id);
		atual.mensagem = null;
		salvarConfig(guild.id, atual);
		return 'apagada';
	};
	const canal = canalDeTexto(guild, c.mensagem.canalId);
	if (!canal) return esquecer();
	try {
		await canal.messages.edit(c.mensagem.mensagemId, mensagemDePedidos(guild, c, c.mensagem.enviadaEm));
		return 'ok';
	} catch (e) {
		if (e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage) return esquecer();
		return explicarErro(e);
	}
}

async function tratarPainel(i: Componente) {
	const c = lerConfig(i.guildId);
	switch (i.customId) {
		case ID_EST.inicio:
			return mostrar(i, painelEstoque(i.guild));
		case ID_EST.previa:
			return mostrar(i, painelPrevia(i.guild));
		case ID_EST.logs:
			if (!i.isButton()) return;
			return i.showModal(modalLogs(i.guild, c));
		case ID_EST.enviar:
			if (!i.isButton()) return;
			if (!canalDeTexto(i.guild, c.canalLogs)) {
				return mostrar(i, painelEstoque(i.guild, `${icone('aviso')} Escolha o **canal de logs** antes: é para lá que os pedidos vão.`));
			}
			return i.showModal(modalEnviar(i.guild, c));
		case ID_EST.personalizar: {
			if (!i.isButton()) return;
			const chave = `${i.guildId}:${i.user.id}`;
			const t = tentativasAparencia.get(chave);
			tentativasAparencia.delete(chave);
			return i.showModal(modalPersonalizar(c, t));
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = lerConfig(i.guildId);

	if (i.customId === MODAL_EST.logs) {
		const canal = canalDeTexto(i.guild, i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null);
		if (!canal) return mostrar(i, painelEstoque(i.guild, `${icone('info')} Nada mudou.`));
		c.canalLogs = canal.id;
		salvarConfig(i.guildId, c);
		console.log(`Canal de logs do estoque de "${i.guild.name}" agora é #${canal.name} (por ${i.user.tag}).`);
		return mostrar(i, painelEstoque(i.guild, faltaNoCanal(i.guild, canal.id) ?? `${icone('sucesso')} Os pedidos vão chegar em ${canal}.`));
	}

	if (i.customId === MODAL_EST.enviar) {
		const canal = canalDeTexto(i.guild, i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null);
		if (!canal) return mostrar(i, painelEstoque(i.guild, `${icone('info')} Nada foi enviado.`));
		if (!canalDeTexto(i.guild, c.canalLogs)) return mostrar(i, painelEstoque(i.guild, `${icone('aviso')} Escolha o **canal de logs** antes: é para lá que os pedidos vão.`));
		const falta = faltaNoCanal(i.guild, canal.id);
		if (falta) return mostrar(i, painelEstoque(i.guild, falta));
		await i.deferUpdate();
		try {
			const enviadaEm = Date.now();
			const msg = await canal.send(mensagemDePedidos(i.guild, c, enviadaEm));
			const atual = lerConfig(i.guildId);
			atual.mensagem = { canalId: canal.id, mensagemId: msg.id, enviadaEm };
			salvarConfig(i.guildId, atual);
			console.log(`Mensagem de pedidos de estoque enviada em #${canal.name} ("${i.guild.name}") por ${i.user.tag}.`);
			return mostrar(i, painelEstoque(i.guild, `${icone('sucesso')} Mensagem enviada em ${canal}.`));
		} catch (e) {
			return mostrar(i, painelEstoque(i.guild, `${icone('aviso')} Não consegui enviar: ${explicarErro(e)}.`));
		}
	}

	if (i.customId === MODAL_EST.personalizar) {
		const valores: ValoresAparencia = {
			titulo: i.fields.getTextInputValue('titulo').replace(/\s+/g, ' ').trim(),
			descricao: i.fields.getTextInputValue('descricao').trim(),
			botao: i.fields.getTextInputValue('botao').replace(/\s+/g, ' ').trim(),
			cooldown: i.fields.getTextInputValue('cooldown').trim(),
			cor: i.fields.getTextInputValue('cor').trim(),
		};
		const cooldown = lerInteiro(valores.cooldown, 0, MAX_COOLDOWN);
		const cor = valores.cor ? lerCorHex(valores.cor) : null;
		const problema = !valores.titulo
			? 'escreva o título'
			: !valores.descricao
				? 'escreva a descrição'
				: !valores.botao
					? 'escreva o texto do botão'
					: cooldown === null
						? `a espera precisa ser um número de 0 a ${MAX_COOLDOWN} minutos`
						: valores.cor && cor === null
							? 'a cor precisa ser um código como #FFFFFF'
							: null;
		if (problema || cooldown === null) {
			tentativasAparencia.set(`${i.guildId}:${i.user.id}`, valores);
			return mostrar(i, painelEstoque(i.guild, `${icone('aviso')} Nada mudou: ${problema}. Toque em **Personalizar** de novo: o que você escreveu foi guardado.`));
		}
		Object.assign(c, { titulo: valores.titulo, descricao: valores.descricao, botao: valores.botao, cooldown, cor });
		salvarConfig(i.guildId, c);
		await i.deferUpdate();
		const r = await atualizarMensagemNoCanal(i.guild, c);
		const extra =
			r === null
				? ''
				: r === 'ok'
					? ' A mensagem no canal também foi atualizada.'
					: r === 'apagada'
						? ' A mensagem que estava no canal foi apagada: envie de novo.'
						: ` Não consegui atualizar a mensagem no canal: ${r}.`;
		return mostrar(i, painelEstoque(i.guild, `${icone('sucesso')} Aparência salva.${extra}`));
	}
}

// ---------- Mensagem de pedidos (qualquer pessoa) ----------

interface ValoresPedido {
	produto: string;
	descricao: string;
	link: string;
}

/** O que o cliente escreveu quando o pedido não foi (para preencher de novo). */
const tentativasPedido = new Map<string, ValoresPedido>();
/** Pedidos sendo enviados agora (evita pedido duplicado com dois cliques rápidos). */
const enviando = new Set<string>();

function guardarTentativa(chave: string, valores: ValoresPedido) {
	if (tentativasPedido.size > 1000) tentativasPedido.clear();
	tentativasPedido.set(chave, valores);
}

function modalPedido(t?: ValoresPedido) {
	return new ModalBuilder()
		.setCustomId(ID_PUBLICO_ESTOQUE.formulario)
		.setTitle('Solicitar Produto para Estoque')
		.addLabelComponents(
			rotulo('Nome do Produto').setTextInputComponent(campo('produto', { dica: 'Digite o nome do produto', max: 100, obrigatorio: true, valor: t?.produto })),
			rotulo('Descrição do Produto (opcional)').setTextInputComponent(
				campo('descricao', { longo: true, dica: 'Descreva o produto, suas características e detalhes', max: 1000, valor: t?.descricao }),
			),
			rotulo('Link de Referência (opcional)').setTextInputComponent(campo('link', { dica: 'URL de exemplo ou referência do produto', max: 500, valor: t?.link })),
		);
}

/** Aceita "site.com/produto" (vira https://) e só endereços com domínio de verdade. */
export function lerLinkDoCliente(valor: string): string | null {
	const t = valor.trim();
	if (!t || /\s/.test(t)) return null;
	const url = lerLink(/^[a-z][a-z\d+.-]*:\/\//i.test(t) ? t : `https://${t}`);
	if (!url || !url.hostname.includes('.') || url.hostname.endsWith('.')) return null;
	// Os botões de link do Discord aceitam até 512 caracteres
	return url.href.length <= 512 ? url.href : null;
}

const fechado = () =>
	painel(container([texto(`${icone('aviso')} **Os pedidos de estoque não estão funcionando agora.**\n-# Avise a equipe do servidor.`)], VERMELHO));

/** Por que a pessoa não pode pedir agora (pedidos sem canal de logs ou a espera entre pedidos). */
function bloqueioDoPedido(guild: Guild, c: ConfigEstoque, userId: string): Painel | null {
	if (!canalDeTexto(guild, c.canalLogs) || faltaNoCanal(guild, c.canalLogs)) return fechado();
	const fim = liberadoEm(guild.id, userId, c.cooldown);
	if (fim) {
		return painel(container([texto(`${icone('ampulheta')} **Você fez um pedido há pouco.**\nVocê pode pedir de novo <t:${segundos(fim)}:R>.`)], AMARELO));
	}
	return null;
}

const painelCorrigir = (erro: string) =>
	painel(
		container(
			[
				texto(`${icone('aviso')} **Seu pedido não foi enviado.**\n${erro}\n-# O que você escreveu foi guardado: toque em **Corrigir pedido**.`),
				linha(botao(ID_PUBLICO_ESTOQUE.corrigir, 'Corrigir pedido', { estilo: ButtonStyle.Primary, emoji: icone('editar') })),
			],
			VERMELHO,
		),
	);

function painelEnviado(p: PedidoEstoque, c: ConfigEstoque): Painel {
	const proximo = c.cooldown ? ` Você pode fazer outro pedido <t:${segundos(p.criadoEm + c.cooldown * 60_000)}:R>.` : '';
	return painel(
		container(
			[
				texto(
					[
						`### ${icone('sucesso')} Pedido enviado!`,
						`A equipe vai avaliar **${textoDoCliente(p.produto)}**. Quando ele chegar ao estoque, você recebe um aviso na sua DM.`,
						`-# Deixe sua DM aberta para receber o aviso.${proximo}`,
					].join('\n'),
				),
			],
			VERDE,
		),
	);
}

/**
 * Responde só para quem clicou. Se o clique veio de uma resposta que só a pessoa vê (o "Corrigir
 * pedido"), troca essa resposta em vez de mandar outra.
 */
async function responderCliente(i: ButtonInteraction<'cached'> | ModalSubmitInteraction<'cached'>, p: Painel) {
	if (i.deferred || i.replied) return i.editReply({ ...p, flags: FLAGS_PAINEL });
	if (i.isButton() && i.message.flags.has(MessageFlags.Ephemeral)) return i.update({ ...p, flags: FLAGS_PAINEL });
	if (i.isModalSubmit() && i.isFromMessage() && i.message.flags.has(MessageFlags.Ephemeral)) return i.update({ ...p, flags: FLAGS_PAINEL });
	return i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
}

async function tratarPublico(i: Interacao) {
	if (i.isModalSubmit()) {
		if (i.customId === ID_PUBLICO_ESTOQUE.formulario) await receberPedido(i);
		return;
	}
	if (!i.isButton() || (i.customId !== ID_PUBLICO_ESTOQUE.solicitar && i.customId !== ID_PUBLICO_ESTOQUE.corrigir)) return;
	const bloqueio = bloqueioDoPedido(i.guild, lerConfig(i.guildId), i.user.id);
	if (bloqueio) return responderCliente(i, bloqueio);
	return i.showModal(modalPedido(tentativasPedido.get(`${i.guildId}:${i.user.id}`)));
}

async function receberPedido(i: ModalSubmitInteraction<'cached'>) {
	const chave = `${i.guildId}:${i.user.id}`;
	const valores: ValoresPedido = {
		produto: i.fields.getTextInputValue('produto').replace(/\s+/g, ' ').trim(),
		descricao: i.fields.getTextInputValue('descricao').trim(),
		link: i.fields.getTextInputValue('link').trim(),
	};
	const c = lerConfig(i.guildId);
	const bloqueio = bloqueioDoPedido(i.guild, c, i.user.id);
	if (bloqueio) {
		guardarTentativa(chave, valores);
		return responderCliente(i, bloqueio);
	}
	const link = valores.link ? lerLinkDoCliente(valores.link) : null;
	const erro = !valores.produto
		? 'Escreva o nome do produto.'
		: valores.link && !link
			? 'O link de referência não parece um endereço válido. Use algo como https://site.com/produto ou deixe o campo vazio.'
			: null;
	if (erro) {
		guardarTentativa(chave, valores);
		return responderCliente(i, painelCorrigir(erro));
	}
	if (enviando.has(chave)) return responderCliente(i, painel(container([texto(`${icone('ampulheta')} Seu pedido ainda está sendo enviado.`)])));

	enviando.add(chave);
	try {
		await responderCliente(i, painel(container([texto(`${icone('ampulheta')} Enviando seu pedido para a equipe...`)])));
		const canal = canalDeTexto(i.guild, c.canalLogs)!;
		const p: PedidoEstoque = {
			id: novoIdDePedido(i.guildId),
			userId: i.user.id,
			usuario: i.user.username,
			produto: valores.produto,
			descricao: valores.descricao,
			link,
			criadoEm: Date.now(),
			logCanalId: canal.id,
			logMensagemId: null,
			avisadoEm: null,
			avisadoPor: null,
		};
		try {
			p.logMensagemId = (await canal.send(cartaoDoPedido(p, i.user))).id;
		} catch (e) {
			console.warn(`Não consegui registrar um pedido de estoque em "${i.guild.name}": ${explicarErro(e)}`);
			guardarTentativa(chave, valores);
			return i.editReply({
				...painel(
					container(
						[
							texto(`${icone('aviso')} **Não consegui enviar seu pedido para a equipe agora.**\n-# Tente de novo daqui a pouco. O que você escreveu foi guardado.`),
							linha(botao(ID_PUBLICO_ESTOQUE.corrigir, 'Tentar de novo', { estilo: ButtonStyle.Primary, emoji: icone('repetir') })),
						],
						VERMELHO,
					),
				),
				flags: FLAGS_PAINEL,
			});
		}
		guardarPedido(i.guildId, p);
		tentativasPedido.delete(chave);
		console.log(`Pedido de estoque de ${i.user.tag} em "${i.guild.name}": ${p.produto}`);
		return i.editReply({ ...painelEnviado(p, c), flags: FLAGS_PAINEL });
	} finally {
		enviando.delete(chave);
	}
}

// ---------- Pedido no canal de logs (equipe) ----------

interface ValoresAviso {
	recado: string;
	link: string;
}

const tentativasAviso = new Map<string, ValoresAviso>();
/** Pedidos com aviso sendo enviado agora (evita avisar o cliente duas vezes). */
const avisando = new Set<string>();

function modalAviso(p: PedidoEstoque, t?: ValoresAviso) {
	return new ModalBuilder()
		.setCustomId(`${ID_LOG_ESTOQUE.formulario}:${p.id}`)
		.setTitle('Avisar reestoque')
		.addTextDisplayComponents(
			texto(`Vou avisar **${textoDoCliente(p.usuario)}** na DM que **${textoDoCliente(p.produto)}** chegou ao estoque.\n-# Os dois campos são opcionais: dá para enviar direto.`),
		)
		.addLabelComponents(
			rotulo('Recado para o cliente (opcional)').setTextInputComponent(
				campo('recado', { longo: true, dica: 'Ex.: Já está à venda no canal da loja. Corre que é por tempo limitado!', max: 1000, valor: t?.recado }),
			),
			rotulo('Link do produto (opcional)', 'Vira um botão "Ver produto" no aviso.').setTextInputComponent(campo('link', { dica: 'https://...', max: 500, valor: t?.link })),
		);
}

const respostaDaEquipe = (conteudo: string, cor: number | null = null) => ({ ...painel(container([texto(conteudo)], cor)), flags: FLAGS_PAINEL_NOVO });

const naoSalvo = () =>
	respostaDaEquipe(`${icone('aviso')} Esse pedido não está mais salvo: ele é antigo demais (guardo os últimos 500 pedidos de cada servidor).`);
const jaAvisado = (p: PedidoEstoque) =>
	respostaDaEquipe(`${icone('check')} Esse cliente já foi avisado por <@${p.avisadoPor}> <t:${segundos(p.avisadoEm ?? Date.now())}:R>.`, VERDE);

async function tratarLog(i: Interacao) {
	// "estlog:avisar:<pedido>" (botão) e "estlog:m:avisar:<pedido>" (formulário)
	const id = i.customId.split(':').at(-1) ?? '';
	if (i.isButton() && i.customId.startsWith(`${ID_LOG_ESTOQUE.avisar}:`)) {
		const p = obterPedido(i.guildId, id);
		if (!p) return i.reply(naoSalvo());
		if (p.avisadoEm) return i.reply(jaAvisado(p));
		const chave = `${i.guildId}:${i.user.id}:${p.id}`;
		const t = tentativasAviso.get(chave);
		tentativasAviso.delete(chave);
		return i.showModal(modalAviso(p, t));
	}
	if (i.isModalSubmit() && i.customId.startsWith(`${ID_LOG_ESTOQUE.formulario}:`)) return avisarCliente(i, id);
}

async function avisarCliente(i: ModalSubmitInteraction<'cached'>, id: string) {
	const p = obterPedido(i.guildId, id);
	if (!p) return i.reply(naoSalvo());
	if (p.avisadoEm) return i.reply(jaAvisado(p));
	const valores: ValoresAviso = { recado: i.fields.getTextInputValue('recado').trim(), link: i.fields.getTextInputValue('link').trim() };
	const chave = `${i.guildId}:${i.user.id}:${p.id}`;
	const link = valores.link ? lerLinkDoCliente(valores.link) : null;
	if (valores.link && !link) {
		tentativasAviso.set(chave, valores);
		return i.reply(
			respostaDaEquipe(
				`${icone('aviso')} O link do produto não parece um endereço válido (use algo como https://site.com/produto). Toque em **Notificar reestoque** de novo: o que você escreveu foi guardado.`,
				VERMELHO,
			),
		);
	}
	if (avisando.has(p.id)) return i.reply(respostaDaEquipe(`${icone('ampulheta')} Alguém da equipe está avisando esse cliente agora.`));

	avisando.add(p.id);
	try {
		// O formulário veio do botão no log: confirma agora e edita essa mesma mensagem no fim
		if (i.isFromMessage()) await i.deferUpdate();
		else await i.deferReply({ flags: MessageFlags.Ephemeral });
		const cliente = await i.client.users.fetch(p.userId).catch(() => null);
		if (!cliente) return i.followUp(respostaDaEquipe(`${icone('aviso')} Não achei a conta desse cliente: ela pode ter sido apagada.`, VERMELHO));
		try {
			await cliente.send(avisoDeReestoque(p, i.guild, valores.recado, link));
		} catch (e) {
			tentativasAviso.set(chave, valores);
			return i.followUp(respostaDaEquipe(`${icone('aviso')} Não consegui avisar ${cliente}: ${explicarErro(e)}. Toque em **Notificar reestoque** para tentar de novo.`, VERMELHO));
		}
		const atualizado = marcarAvisado(i.guildId, p.id, i.user.id) ?? { ...p, avisadoEm: Date.now(), avisadoPor: i.user.id };
		console.log(`Reestoque avisado para ${cliente.tag} em "${i.guild.name}" (${p.produto}) por ${i.user.tag}.`);
		if (i.isFromMessage()) await i.editReply(cartaoDoPedido(atualizado, cliente)).catch(() => {});
		return i.followUp(respostaDaEquipe(`${icone('reestoque')} Avisei ${cliente} na DM que **${textoDoCliente(p.produto)}** chegou ao estoque.`, VERDE));
	} finally {
		avisando.delete(p.id);
	}
}

// ---------- Roteamento ----------

/** Painel ("est:"), mensagem de pedidos ("estoque:") e pedidos no canal de logs ("estlog:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	const prefixo = i.customId.split(':')[0];
	if (prefixo === 'estoque') await tratarPublico(i);
	else if (prefixo === 'estlog') await tratarLog(i);
	else if (prefixo === 'est') {
		if (i.isModalSubmit()) await tratarModal(i);
		else await tratarPainel(i);
	} else return false;
	return true;
}

/** Resumo para o painel principal. */
export function resumoEstoque(guild: Guild): string {
	const c = lerConfig(guild.id);
	if (!canalDeTexto(guild, c.canalLogs)) return 'não configurado';
	const n = aguardando(guild.id);
	return n ? `${n} ${n === 1 ? 'pedido aguardando' : 'pedidos aguardando'} reestoque` : 'nenhum pedido aguardando';
}
