import { ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { abrirTicket } from '../tickets/atendimento';
import { verTickets } from '../tickets/dados';
import { sumiu } from '../util/discord';
import { comTrava } from '../util/trava';
import { botao, campo, canalDeTexto, container, linha, lista, maiuscula, mostrar, opcao, painel, rotulo, separador, texto, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ErroDosPedidos, api } from './api';
import { botoesDeStatus, camposDoPedido, corDoPedido } from './canal';
import { conexaoDosPedidos, lerGuardado, ligarTicket, mudarTicketDoPedido, recebeAqui, verPedidos } from './dados';
import { ehFinal, type Pedido } from './evento';
import { ID_PLT } from './ids';

/**
 * O ticket de Gamepass: o cliente escolhe o pedido (ou confirma com o número e o e-mail da compra), o bot
 * abre o ticket, avisa a loja e deixa o cartão do pedido para a equipe. Abrir o ticket nunca entrega nada.
 * O e-mail só vai para a loja conferir: não é guardado, mostrado nem registrado.
 */

const bom = (t: string) => `${icone('sucesso')} ${t}`;
const ruim = (t: string) => `${icone('aviso')} ${maiuscula(t)}${/[.!?]$/.test(t) ? '' : '.'}`;

export function textoDoErro(e: unknown): string {
	if (e instanceof ErroDosPedidos) return e.message;
	console.error('Pedidos da loja: erro inesperado:', e instanceof Error ? e.message : String(e));
	return 'tive um erro inesperado; tente de novo';
}

// ---------- O cartão no ticket ----------

export const cartaoDoPedido = (p: Pedido) => {
	const botoes = botoesDeStatus(p, 't');
	return {
		...painel(
			container(
				[
					texto(`## ${icone('jogo')} Pedido de Gamepass #${p.numero}`),
					separador(),
					texto(camposDoPedido(p, p.pagoEm ?? p.criadoEm ?? undefined)),
					...(botoes.length ? [linha(...botoes), texto(`-# ${icone('info')} Os botões são da equipe. O pedido só fica entregue quando alguém confirma com o comprovante.`)] : []),
				],
				corDoPedido(p),
			),
		),
		allowedMentions: { parse: [] as [] },
	};
};

const ticketAberto = (guild: Guild, canalId: string) => verTickets(guild.id)?.abertos[canalId];

/** Põe o cartão em dia com esta versão do pedido. Um por vez: o clique e o relógio juntos não mandam dois cartões. */
export const atualizarCartao = (guild: Guild, p: Pedido): Promise<void> => comTrava(`cartao:${p.numero}`, () => atualizar(guild, p));

async function atualizar(guild: Guild, p: Pedido) {
	const t = lerGuardado(p.numero)?.ticket;
	const canal = t && canalDeTexto(guild, t.canalId);
	if (!t || !canal) return;
	let mensagemId = t.mensagemId;
	const cartao = { ...cartaoDoPedido(p), flags: MessageFlags.IsComponentsV2 as const };
	if (mensagemId) {
		try {
			await canal.messages.edit(mensagemId, cartao);
		} catch (e) {
			// Apagaram o cartão: mando outro
			if (!sumiu(e)) throw e;
			mensagemId = null;
		}
	}
	mensagemId ??= (await canal.send(cartao)).id;
	const em = mensagemId;
	mudarTicketDoPedido(p.numero, (x) => ({ ...x, mensagemId: em, velho: false }));
}

async function cuidarDeUm(guild: Guild, numero: string) {
	const c = conexaoDosPedidos();
	const t = lerGuardado(numero)?.ticket;
	if (!c || !t) return;
	if (!ticketAberto(guild, t.canalId)) return void mudarTicketDoPedido(numero, () => null);
	let p: Pedido | null = null;
	if (!t.ligado) {
		try {
			p = await api.ticket(c, numero, t.canalId, t.donoId);
		} catch (e) {
			// Sem resposta: tento de novo na próxima volta. Recusou: a equipe precisa saber, e insistir não muda nada
			if (!(e instanceof ErroDosPedidos) || e.codigo === 'rede') throw e;
			void registrarEvento(guild, 'pedidos.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', 'a loja não ligou o ticket ao pedido'], ['Pedido', `#${numero}`], ['Ticket', `<#${t.canalId}>`], ['Motivo', escrito(e.message, 300)]] });
		}
		mudarTicketDoPedido(numero, (x) => ({ ...x, ligado: true }));
	} else if (!t.velho) return;
	p ??= (await api.pedido(c, numero)).find((x) => x.numero === numero) ?? null;
	if (!p) throw new ErroDosPedidos('a loja não encontrou o pedido', 'resposta');
	await atualizarCartao(guild, p);
}

let fila: Promise<void> = Promise.resolve();
/** Avisa a loja dos tickets novos e atualiza os cartões. Um problema num pedido não segura os outros. */
export function cuidarDosTickets(guild: Guild): Promise<void> {
	fila = fila.then(async () => {
		for (const [numero, x] of Object.entries(verPedidos().pedidos)) {
			if (!x.ticket) continue;
			try {
				await cuidarDeUm(guild, numero);
			} catch (e) {
				console.warn(`Pedidos da loja: o ticket do pedido ${numero} fica para a próxima volta: ${e instanceof ErroDosPedidos ? e.message : explicarErro(e)}`);
			}
		}
	});
	return fila;
}

// ---------- O cliente abrindo ----------

const botaoInformar = (alvo: string, nome = 'Informar o pedido') => botao(`${ID_PLT.informar}:${alvo}`, nome, { estilo: ButtonStyle.Primary, emoji: icone('pedido') });
const botaoSem = (alvo: string) => botao(`${ID_PLT.semPedido}:${alvo}`, 'Abrir sem o pedido', { emoji: icone('ticket') });
const simples = (t: string, ...botoes: ReturnType<typeof botao>[]) => painel(container([texto(t)]), ...(botoes.length ? [linha(...botoes)] : []));

/** Pode virar ticket: pago e ainda não terminado. */
const serve = (p: Pedido) => p.categoria === 'gamepass' && !ehFinal(p.status) && p.status !== 'aguardando_pagamento';
const pedidosDoCliente = async (userId: string) => {
	const c = conexaoDosPedidos();
	if (!c) throw new ErroDosPedidos('a loja não está conectada', 'rede');
	return (await api.pedidos(c, { discord_id: userId, categoria: 'gamepass', abertos: 1 })).filter((p) => p.categoria === 'gamepass' && !ehFinal(p.status));
};

/** O primeiro passo: os pedidos de Gamepass de quem clicou. */
export async function telaDosPedidos(member: GuildMember, painelId: string, opcaoId: string): Promise<Painel> {
	const alvo = `${painelId}:${opcaoId}`;
	let todos: Pedido[];
	try {
		todos = await pedidosDoCliente(member.id);
	} catch (e) {
		return simples(`${ruim(`não consegui ver seus pedidos agora: ${textoDoErro(e)}`)}\n-# Você pode tentar de novo daqui a pouco ou abrir o ticket sem o pedido: a equipe confere por lá.`, botaoInformar(alvo), botaoSem(alvo));
	}
	const prontos = todos.filter(serve).slice(0, 25);
	if (!prontos.length)
		return simples(
			`### ${icone('jogo')} Qual é o seu pedido?\n${todos.length ? 'O pagamento do seu pedido ainda não foi confirmado. Se você tem outro, informe o número.' : 'Não achei um pedido de Gamepass ligado à sua conta do Discord. Informe o número do pedido e o e-mail da compra.'}\n-# O e-mail serve só para conferir: não aparece no ticket.`,
			botaoInformar(alvo),
		);
	return painel(
		container([texto(`### ${icone('jogo')} Qual é o seu pedido?\nEscolha o pedido de Gamepass que você quer receber.`)]),
		linha(lista(`${ID_PLT.pedido}:${alvo}`, ...prontos.map((p) => opcao(p.numero, p.gamepass?.nome ?? p.produto.nome ?? 'Gamepass', { emoji: icone('jogo'), descricao: [`#${p.numero}`, p.valor, p.statusTexto].filter(Boolean).join(' · ') }))).setPlaceholder('Escolha o pedido')),
		linha(botaoInformar(alvo, 'Meu pedido não está aqui')),
	);
}

const modalInformar = (alvo: string) =>
	new ModalBuilder()
		.setCustomId(`${ID_PLT.modal}:${alvo}`)
		.setTitle('Qual é o seu pedido?')
		.addLabelComponents(
			rotulo('Número do pedido', 'Está no site, na página do pedido, e no e-mail da compra.').setTextInputComponent(campo('numero', { obrigatorio: true, max: 80, dica: 'Ex: GAMEPASS-0001' })),
			rotulo('E-mail da compra', 'Só para conferir que o pedido é seu. Não aparece no ticket e não fica guardado.').setTextInputComponent(campo('email', { obrigatorio: true, max: 120, dica: 'voce@exemplo.com' })),
		);

const abrindo = new Set<string>();
async function abrirComPedido(member: GuildMember, painelId: string, opcaoId: string, p: Pedido): Promise<Painel> {
	const { guild } = member;
	const ja = lerGuardado(p.numero)?.ticket;
	if (ja && ticketAberto(guild, ja.canalId)) return simples(`${icone('info')} O pedido **#${p.numero}** já tem um ticket aberto${ja.donoId === member.id ? `: <#${ja.canalId}>` : '. Fale com a equipe'}.`);
	if (abrindo.has(p.numero)) return simples(`${icone('ampulheta')} O ticket desse pedido já está sendo aberto.`);
	abrindo.add(p.numero);
	try {
		const r = await abrirTicket(member, painelId, opcaoId, [{ pergunta: 'Pedido', resposta: `#${p.numero}` }]);
		if ('erro' in r) return simples(ruim(`não abri o ticket: ${r.erro}`));
		ligarTicket(p, r.canal.id, member.id);
		void registrarEvento(guild, 'pedidos.ticket', { pessoa: member.user, linhas: [['Pedido', `#${p.numero}`], ['Ticket', `<#${r.canal.id}>`]] });
		// Não segura a resposta: se a loja demorar, o cartão chega no ticket sozinho
		void cuidarDosTickets(guild);
		return aberto(guild.id, r.canal.id, `Seu ticket do pedido **#${p.numero}** foi aberto: ${r.canal}. A equipe responde por lá.`);
	} finally {
		abrindo.delete(p.numero);
	}
}
const aberto = (guildId: string, canalId: string, t: string) => painel(container([texto(bom(t))]), linha(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Ir para o ticket').setURL(`https://discord.com/channels/${guildId}/${canalId}`)));

/** Quem erra o número e o e-mail muitas vezes seguidas espera: ninguém descobre pedido dos outros no chute. */
const LIMITE = { vezes: 5, ms: 10 * 60_000 };
const tentativas = new Map<string, number[]>();
function passouDoLimite(userId: string): boolean {
	const agora = Date.now();
	const recentes = (tentativas.get(userId) ?? []).filter((t) => agora - t < LIMITE.ms);
	if (tentativas.size > 2000) tentativas.clear();
	if (recentes.length >= LIMITE.vezes) return true;
	tentativas.set(userId, [...recentes, agora]);
	return false;
}

async function tratarInformado(i: ModalSubmitInteraction<'cached'>, painelId: string, opcaoId: string): Promise<Painel> {
	const alvo = `${painelId}:${opcaoId}`;
	const outraVez = (t: string) => simples(ruim(t), botaoInformar(alvo, 'Tentar de novo'), botaoSem(alvo));
	const digitado = i.fields.getTextInputValue('numero').trim().replace(/^#/, '');
	const numero = digitado.includes('_') ? digitado : digitado.toUpperCase();
	const email = i.fields.getTextInputValue('email').trim().toLowerCase();
	if (!/^[\w-]{4,80}$/.test(numero)) return outraVez('esse número de pedido não parece certo. Ele é assim: GAMEPASS-0001');
	if (!/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email)) return outraVez('esse e-mail não parece certo');
	if (passouDoLimite(i.user.id)) return simples(ruim('foram muitas tentativas. Espere 10 minutos ou abra o ticket sem o pedido'), botaoSem(alvo));
	const c = conexaoDosPedidos();
	if (!c) return outraVez('a loja não está conectada agora');
	try {
		const p = (await api.vincular(c, numero, email, i.user.id)).filter((x) => x.categoria === 'gamepass' && (x.numero === numero || x.idLoja === numero));
		const bons = p.filter(serve);
		if (!bons.length) return outraVez(!p.length ? 'esse não é um pedido de Gamepass' : ehFinal(p[0].status) ? `esse pedido já está assim: ${escrito(p[0].statusTexto, 80)}` : 'o pagamento desse pedido ainda não foi confirmado');
		tentativas.delete(i.user.id);
		// A compra pode ter mais de um item de Gamepass: a pessoa escolhe
		return bons.length === 1 ? await abrirComPedido(i.member, painelId, opcaoId, bons[0]) : await telaDosPedidos(i.member, painelId, opcaoId);
	} catch (e) {
		return outraVez(textoDoErro(e));
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('plt:')) return false;
	const [, acao, painelId, opcaoId] = i.customId.split(':');
	if (i.isModalSubmit()) {
		await i.deferUpdate();
		await mostrar(i, await tratarInformado(i, painelId, opcaoId));
		return true;
	}
	await tratarClique(i, acao, painelId, opcaoId);
	return true;
}

async function tratarClique(i: Componente, acao: string, painelId: string, opcaoId: string) {
	if (acao === 'informar') return i.isButton() ? i.showModal(modalInformar(`${painelId}:${opcaoId}`)) : undefined;
	await i.deferUpdate();
	if (acao === 'sem') {
		const r = await abrirTicket(i.member, painelId, opcaoId, [{ pergunta: 'Pedido', resposta: 'Não informado: confira com o cliente antes de entregar.' }]);
		return mostrar(i, 'erro' in r ? simples(ruim(`não abri o ticket: ${r.erro}`)) : aberto(i.guildId, r.canal.id, `Seu ticket foi aberto: ${r.canal}. A equipe responde por lá.`));
	}
	if (acao !== 'pedido' || !i.isStringSelectMenu()) return;
	const numero = i.values[0];
	try {
		// O número veio do Discord: só abro se a loja confirmar que o pedido é de quem clicou
		const p = recebeAqui(i.guildId) ? (await pedidosDoCliente(i.user.id)).filter(serve).find((x) => x.numero === numero) : undefined;
		return mostrar(i, p ? await abrirComPedido(i.member, painelId, opcaoId, p) : simples(ruim('esse pedido não está mais em aberto na sua conta')));
	} catch (e) {
		return mostrar(i, simples(ruim(textoDoErro(e)), botaoInformar(`${painelId}:${opcaoId}`, 'Tentar de novo'), botaoSem(`${painelId}:${opcaoId}`)));
	}
}

export function _zerarTickets() {
	tentativas.clear();
	abrindo.clear();
}
