import { MessageFlags, ModalBuilder, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { ehSuporte, podeUsar } from '../permissoes';
import { podePagar } from '../premios/pagamentos';
import { emRobux } from '../robux/campos';
import { assumirTicket, ehDaEquipe } from '../tickets/atendimento';
import { acharOpcao, acharPainel, verTickets, type DadosTickets } from '../tickets/dados';
import { bom, plural, ruim, segundos } from '../util/texto';
import { botao, campo, container, emCodigo, encurtar, linha, lista, maiuscula, mostrar, opcao, painel, rotulo, separador, texto, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ErroDosPedidos, api, type ConexaoDaLoja } from './api';
import { ICONE_DO_CANAL, NOME_DO_CANAL, botoesDeStatus, camposDoPedido, corDoPedido } from './canal';
import { conexaoDosPedidos, guardarPedido, lerGuardado, pedidoDoTicket, premiosCuidam, recebeAqui } from './dados';
import { CATEGORIAS, NOME_DO_STATUS, categoriaDoNumero, ehCategoria, ehConclusao, ehPremio, numeroDaCompra, numeroValido, proximosStatus, type Categoria, type Pedido } from './evento';
import { ID_PLJ, ID_PLP } from './ids';
import { atualizarCartao, textoDoErro } from './ticket';

/**
 * Um pedido nas mãos da equipe: ver, mudar o status e consultar a chave Pix. A loja confia em quem o bot
 * diz que é o atendente, então o cargo é conferido aqui antes de cada chamada. Nada se conclui sozinho.
 */

export const SEM_O_CARGO = 'você não tem o cargo para mexer nesse pedido';
const SEM_CARGO = () => `${icone('cadeado')} ${maiuscula(SEM_O_CARGO)}.`;

/** Robux e Gamepass são da equipe; prêmio em dinheiro ou Robux, só de quem cuida dos pagamentos. */
export function podeMexer(member: GuildMember, categoria: Categoria, canalId: string | null): boolean {
	if (ehPremio(categoria)) return podePagar(member);
	if (podeUsar(member, 'pedidos') || ehSuporte(member)) return true;
	if (categoria !== 'gamepass' || !canalId || !pedidoDoTicket(canalId)) return false;
	const d = verTickets(member.guild.id) as DadosTickets | undefined;
	const t = d?.abertos[canalId];
	return !!t && ehDaEquipe(member, acharOpcao(acharPainel(d!, t.painelId), t.opcaoId));
}
export const podeVer = (member: GuildMember, categoria: Categoria) => podeUsar(member, 'pedidos') || podeMexer(member, categoria, null);
export const podeVerAlgum = (member: GuildMember) => CATEGORIAS.some((c) => podeVer(member, c));

/** O pedido como está agora na loja, pelo número ou pelo ID dela. */
const daLoja = async (c: ConexaoDaLoja, numero: string): Promise<Pedido | null> => (await api.pedido(c, numero)).find((p) => p.numero === numero || p.idLoja === numero) ?? null;

/** A resposta da loja, vazia quando ela diz que não achou. */
async function seAchar(c: ConexaoDaLoja, numero: string): Promise<Pedido[]> {
	try {
		return await api.pedido(c, numero);
	} catch (e) {
		if (e instanceof ErroDosPedidos && e.status === 404) return [];
		throw e;
	}
}
const MAX_CONTAS = 10;
/** O que dá para procurar na loja: um número ou um ID dela. Vai no customId dos botões. */
const ALVO = /^[\w-]{4,80}$/;
/**
 * O pedido com esse número; ou todos os de uma compra, pelo ID da loja ou pelo número dela: ROBLOX-0012 com duas contas são os pedidos
 * ROBLOX-0012-1 e ROBLOX-0012-2. A loja pode conhecer só o número de cada conta: aí pergunto por elas, uma a uma.
 */
export async function procurarNaLoja(c: ConexaoDaLoja, alvo: string): Promise<Pedido[]> {
	const achados = await seAchar(c, alvo);
	const exato = achados.find((p) => p.numero === alvo);
	if (exato) return [exato];
	const dela = new Map<string, Pedido>();
	const juntar = (lista: Pedido[], idLoja: string | null = null) => {
		for (const p of lista) if (p.idLoja === (idLoja ?? alvo) || numeroDaCompra(p.numero) === alvo) dela.set(p.numero, p);
	};
	juntar(achados);
	if (!dela.size && categoriaDoNumero(alvo) === 'robux' && numeroDaCompra(alvo) === alvo) juntar(await seAchar(c, `${alvo}-1`));
	const [uma] = dela.values();
	if (!uma) return [];
	const contas = Math.min(uma.robux?.contas ?? 1, MAX_CONTAS);
	if (dela.size < contas && uma.idLoja && uma.idLoja !== alvo) juntar(await seAchar(c, uma.idLoja), uma.idLoja);
	if (dela.size < contas) {
		const faltam = Array.from({ length: contas }, (_, k) => `${numeroDaCompra(uma.numero)}-${k + 1}`).filter((n) => !dela.has(n));
		for (const lista of await Promise.all(faltam.map((n) => seAchar(c, n)))) for (const p of lista) if (faltam.includes(p.numero)) dela.set(p.numero, p);
	}
	return [...dela.values()].sort((a, b) => a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true }));
}
/** Como chamo a compra: pelo número em comum, ou pelo ID na loja. */
export function nomeDaCompra(pedidos: readonly Pedido[]): string {
	const [numero, ...outros] = new Set(pedidos.map((p) => numeroDaCompra(p.numero)));
	return outros.length ? (pedidos[0].idLoja ?? numero) : numero;
}
/** Um pedido da compra em duas linhas: de quem é, quanto, e como está. */
export function linhaDaCompra(p: Pedido): string {
	const conta = p.roblox.usuario ? emCodigo(`@${p.roblox.usuario}`, 45) : p.categoria === 'robux' ? 'falta a conta' : null;
	const oQue = p.robux?.quantidade ? emRobux(p.robux.quantidade) : (p.gamepass?.nome ?? p.produto.nome ?? NOME_DO_CANAL[p.categoria]);
	return [
		[`${icone(ICONE_DO_CANAL[p.categoria])} **#${p.numero}**`, conta, p.roblox.exibicao && p.roblox.exibicao !== p.roblox.usuario && escrito(p.roblox.exibicao, 40)].filter(Boolean).join(' · '),
		`-# ${[escrito(oQue, 80), p.valor && escrito(p.valor, 30), escrito(p.statusTexto, 60)].filter(Boolean).join(' · ')}`,
	].join('\n');
}

/** Todos os pedidos de uma compra. */
function painelDaCompra(pedidos: Pedido[]): Painel {
	const nome = nomeDaCompra(pedidos);
	const total = pedidos[0].robux?.total;
	return painel(
		container([
			texto(`## ${icone('sacola')} Compra ${numeroValido(nome) ? `#${nome}` : emCodigo(nome, 80)}\n-# ${plural(pedidos.length, 'pedido', 'pedidos')}${total ? ` · ${emRobux(total)} ao todo` : ''}. Cada um é entregue em separado.`),
			separador(),
			texto(pedidos.map(linhaDaCompra).join('\n')),
		]),
		linha(lista(ID_PLP.escolher, ...pedidos.map((p) => opcao(p.numero, `#${p.numero}`, { descricao: encurtar([p.roblox.usuario && `@${p.roblox.usuario}`, p.statusTexto].filter(Boolean).join(' · '), 100), emoji: icone(ICONE_DO_CANAL[p.categoria]) }))).setPlaceholder('Abrir um pedido')),
		linha(botao(`${ID_PLP.ver}:${nome}`, 'Atualizar', { emoji: icone('repetir') }), botao(`${ID_PLP.lista}:todas`, 'Todos os pedidos', { emoji: icone('pedido') })),
	);
}
/** O que achei, para esta pessoa: um pedido, ou a compra com todos. null = nada que ela possa ver. */
function painelDosAchados(member: GuildMember, achados: Pedido[]): Painel | null {
	const dela = achados.filter((p) => podeVer(member, p.categoria));
	return !dela.length ? null : dela.length === 1 ? painelDoPedido(member, dela[0]) : painelDaCompra(dela);
}

function painelDoPedido(member: GuildMember, p: Pedido, aviso?: string): Painel {
	const mexe = podeMexer(member, p.categoria, null);
	const outro = premiosCuidam(p.categoria);
	const botoes = mexe && !outro ? botoesDeStatus(p, 'p') : [];
	const ticket = lerGuardado(p.numero)?.ticket;
	/** Por onde achar as outras contas da mesma compra. */
	const compra = p.robux && p.robux.contas > 1 ? [numeroDaCompra(p.numero), p.idLoja].find((x) => x && x !== p.numero && ALVO.test(x)) : null;
	return painel(
		container(
			[
				texto([`## ${icone(ICONE_DO_CANAL[p.categoria])} ${NOME_DO_CANAL[p.categoria]} · #${p.numero}`, ...(aviso ? [aviso] : [])].join('\n')),
				separador(),
				texto(camposDoPedido(p, p.pagoEm ?? p.criadoEm ?? undefined)),
				...(ticket ? [texto(`${icone('ticket')} **Ticket:** <#${ticket.canalId}>`)] : []),
				...(outro ? [texto(`-# ${icone('info')} O módulo Prêmios está ligado e cuida deste prêmio: mude o status por lá, para ninguém pagar duas vezes.`)] : []),
				...(p.categoria === 'gamepass' && p.status === 'aguardando_ticket' ? [texto(`-# ${icone('info')} Esperando o cliente abrir o ticket de Gamepass.`)] : []),
			],
			corDoPedido(p),
		),
		...(botoes.length ? [linha(...botoes)] : []),
		linha(
			...(p.categoria === 'raspadinha' && mexe ? [botao(`${ID_PLP.pix}:${p.numero}`, 'Ver chave Pix', { emoji: icone('chave') }), botao(`${ID_PLP.corrigir}:${p.numero}`, 'Corrigir chave', { emoji: icone('editar') })] : []),
			...(compra ? [botao(`${ID_PLP.ver}:${compra}`, `Ver as ${p.robux!.contas} contas`, { emoji: icone('usuarios') })] : []),
			botao(`${ID_PLP.ver}:${p.numero}`, 'Atualizar', { emoji: icone('repetir') }),
			botao(`${ID_PLP.lista}:todas`, 'Todos os pedidos', { emoji: icone('pedido') }),
		),
	);
}

async function painelLista(member: GuildMember, filtro: Categoria | 'todas', aviso?: string): Promise<Painel> {
	const visiveis = CATEGORIAS.filter((c) => podeVer(member, c));
	const c = conexaoDosPedidos();
	let pedidos: Pedido[] = [];
	let falha: string | null = c ? null : 'a loja não está conectada';
	if (c) {
		try {
			pedidos = (await api.pedidos(c, { ...(filtro === 'todas' ? {} : { categoria: filtro }), abertos: 1 })).filter((p) => visiveis.includes(p.categoria) && p.status !== 'aguardando_pagamento');
		} catch (e) {
			falha = textoDoErro(e);
		}
	}
	pedidos.sort((a, b) => (a.pagoEm ?? a.criadoEm ?? 0) - (b.pagoEm ?? b.criadoEm ?? 0));
	const aqui = pedidos.slice(0, 25);
	const nome = (p: Pedido) => p.gamepass?.nome ?? p.produto.nome ?? NOME_DO_CANAL[p.categoria];
	const quando = (p: Pedido) => p.pagoEm ?? p.criadoEm;
	return painel(
		container([
			texto([`## ${icone('pedido')} Pedidos em aberto`, `-# ${filtro === 'todas' ? 'Todos' : NOME_DO_CANAL[filtro]}: ${pedidos.length}. Os que esperam há mais tempo primeiro.${pedidos.length > 25 ? ' Mostro os 25 primeiros.' : ''}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(falha ? ruim(`não consegui ler os pedidos: ${falha}`) : aqui.length ? aqui.map((p) => `${icone(ICONE_DO_CANAL[p.categoria])} **#${p.numero}** · ${escrito(p.statusTexto, 60)}${quando(p) ? ` · <t:${segundos(quando(p)!)}:R>` : ''}`).join('\n') : `${icone('info')} Nenhum pedido em aberto.`),
		]),
		...(aqui.length ? [linha(lista(ID_PLP.escolher, ...aqui.map((p) => opcao(p.numero, `#${p.numero}`, { descricao: `${nome(p)} · ${p.statusTexto}`, emoji: icone(ICONE_DO_CANAL[p.categoria]) }))).setPlaceholder('Abrir um pedido'))] : []),
		linha(lista(ID_PLP.filtro, opcao('todas', 'Todas as categorias', { emoji: icone('pedido'), padrao: filtro === 'todas' }), ...visiveis.map((x) => opcao(x, NOME_DO_CANAL[x], { emoji: icone(ICONE_DO_CANAL[x]), padrao: filtro === x })))),
		linha(
			botao(ID_PLP.buscar, 'Buscar pelo número', { emoji: icone('olho') }),
			...(podeUsar(member, 'pedidos') ? [botao(ID_PLJ.inicio, 'Voltar', { emoji: icone('voltar') })] : []),
		),
	);
}

const modalBuscar = () => new ModalBuilder().setCustomId(`${ID_PLP.modal}:buscar`).setTitle('Buscar pedido').addLabelComponents(rotulo('Número do pedido', 'O número do pedido ou da compra (ROBLOX-0001), ou o ID da loja (ord_...).').setTextInputComponent(campo('numero', { obrigatorio: true, max: 80 })));
const modalConcluir = (numero: string, status: string, onde: string) =>
	new ModalBuilder()
		.setCustomId(`${ID_PLP.modal}:concluir:${numero}:${status}:${onde}`)
		.setTitle(status === 'entregue' ? 'Confirmar a entrega' : 'Confirmar o prêmio')
		.addLabelComponents(
			rotulo('Comprovante', 'Link ou número. Eu não entrego nem pago: só confirme depois de fazer.').setTextInputComponent(campo('comprovante', { obrigatorio: true, max: 300, dica: 'Ex: link do print, ID da transação' })),
			rotulo('Observação', 'Opcional. Fica no histórico do pedido.').setTextInputComponent(campo('nota', { max: 200 })),
		);
const modalCorrigir = (numero: string) =>
	new ModalBuilder()
		.setCustomId(`${ID_PLP.modal}:corrigir:${numero}`)
		.setTitle('Corrigir a chave Pix')
		.addLabelComponents(rotulo('Chave Pix certa', 'Confirme com o cliente. A troca fica no histórico do pedido.').setTextInputComponent(campo('chave', { obrigatorio: true, max: 100 })));

const sussurro = (i: Interacao, t: string) => {
	const m = { content: t, flags: MessageFlags.Ephemeral as const, allowedMentions: { parse: [] as [] } };
	return i.deferred || i.replied ? i.followUp(m) : i.reply(m);
};

/** Dois cliques juntos no mesmo pedido: só o primeiro vale. */
const mudando = new Set<string>();

/**
 * Muda o status na loja, com o cargo conferido aqui (o Kiro também usa). Devolve o pedido como ficou, com `mudou` falso se
 * ele já tinha saído desse passo; ou o motivo de não mudar. Lança se a loja não respondeu.
 */
export async function aplicarStatus(member: GuildMember, c: ConexaoDaLoja, numero: string, para: string, canalId: string | null, o: { comprovante?: string; nota?: string } = {}): Promise<{ pedido: Pedido; mudou: boolean } | { motivo: string }> {
	if (mudando.has(numero)) return { motivo: 'alguém está mudando esse pedido agora mesmo' };
	mudando.add(numero);
	const { guild } = member;
	try {
		// A categoria e o status vêm da loja, na hora: o botão pode ser velho
		const antes = await daLoja(c, numero);
		if (!antes) return { motivo: 'a loja não encontrou esse pedido' };
		if (!podeMexer(member, antes.categoria, canalId)) return { motivo: SEM_O_CARGO };
		if (premiosCuidam(antes.categoria)) return { motivo: 'o módulo Prêmios está ligado e cuida deste prêmio: mude o status por lá' };
		const guardar = async (p: Pedido) => {
			guardarPedido(p);
			// O pedido já mudou na loja: se só o cartão ficou para trás, ele continua marcado como velho e o relógio tenta de novo
			await atualizarCartao(guild, p).catch((e) => console.warn(`Pedidos da loja: o cartão do pedido ${numero} fica para a próxima volta: ${explicarErro(e)}`));
			return p;
		};
		if (!proximosStatus(antes).includes(para)) return { pedido: await guardar(antes), mudou: false };
		const depois = (await api.status(c, numero, para, { id: member.id, nome: member.displayName.slice(0, 80) }, o)) ?? (await daLoja(c, numero)) ?? antes;
		void registrarEvento(guild, 'pedidos.status', { por: member.id, linhas: [['Pedido', `#${numero}`], ['Antes', escrito(antes.statusTexto, 100)], ['Agora', escrito(depois.statusTexto, 100)], ['Comprovante', o.comprovante ? escrito(o.comprovante, 300) : null]] });
		if (para === 'em_atendimento') {
			const ticket = lerGuardado(numero)?.ticket?.canalId;
			if (ticket) await assumirTicket(guild, ticket, member.id).catch((e) => console.warn(`Pedidos da loja: não assumi o ticket do pedido ${numero}: ${explicarErro(e)}`));
		}
		return { pedido: await guardar(depois), mudou: true };
	} finally {
		mudando.delete(numero);
	}
}

/** O clique num status. A interação já foi adiada. `noTicket`: ele veio do cartão do ticket. */
async function mudarStatus(i: Interacao, c: ConexaoDaLoja, numero: string, para: string, noTicket: boolean, o: { comprovante?: string; nota?: string } = {}) {
	try {
		const r = await aplicarStatus(i.member, c, numero, para, i.channelId, o);
		if ('motivo' in r) return await sussurro(i, r.motivo === SEM_O_CARGO ? SEM_CARGO() : ruim(r.motivo));
		const aviso = r.mudou ? bom(`${NOME_DO_STATUS[para]}.`) : `${icone('info')} O pedido já mudou: agora está em “${escrito(r.pedido.statusTexto, 80)}”.`;
		return await (noTicket ? sussurro(i, aviso) : mostrar(i, painelDoPedido(i.member, r.pedido, aviso)));
	} catch (e) {
		return await sussurro(i, ruim(`não terminei: ${textoDoErro(e)}`));
	}
}

/** Mostra a chave completa só para quem pediu. Ela não passa por registro, log nem banco. */
async function verPix(i: Interacao, c: ConexaoDaLoja, numero: string, corrigir?: string) {
	const p = await daLoja(c, numero);
	if (!p || p.categoria !== 'raspadinha') return i.editReply({ content: ruim('não achei essa Raspadinha na loja') });
	const { chave, tipo } = await api.pix(c, numero, i.user.id, corrigir);
	void registrarEvento(i.guild, 'pedidos.pix', { por: i.user.id, titulo: corrigir ? 'Chave Pix corrigida' : 'Chave Pix consultada', linhas: [['Pedido', `#${numero}`], ['Prêmio', p.premio?.texto && escrito(p.premio.texto, 30)]] });
	const mostrada = chave ?? corrigir ?? null;
	return i.editReply({
		content: mostrada
			? `${icone('chave')} **Chave Pix do pedido #${numero}**${tipo ? ` (${escrito(tipo, 20)})` : ''}\n\`\`\`\n${mostrada.replace(/`/g, '')}\n\`\`\`${p.premio?.texto ? `**Prêmio:** ${escrito(p.premio.texto, 30)}\n` : ''}-# Só você vê esta mensagem. A consulta ficou no histórico do pedido. Eu não faço Pix: confira o nome antes de transferir.`
			: ruim('o cliente ainda não informou a chave Pix: peça a ele no ticket'),
		allowedMentions: { parse: [] },
	});
}

async function tratarBotao(i: Componente) {
	const { member } = i;
	const [, acao, a, para, onde] = i.customId.split(':');
	const c = recebeAqui(i.guildId) ? conexaoDosPedidos() : null;
	if (!c) return sussurro(i, ruim('a loja não está conectada neste servidor'));

	const abrir = async (numero: string) => {
		try {
			const achados = await procurarNaLoja(c, numero);
			if (!achados.length) return await i.editReply(painelTexto(ruim('a loja não encontrou esse pedido')));
			const tela = painelDosAchados(member, achados);
			return await i.editReply(tela ? { ...tela, flags: MessageFlags.IsComponentsV2 } : painelTexto(SEM_CARGO()));
		} catch (e) {
			return i.editReply(painelTexto(ruim(`não consegui abrir: ${textoDoErro(e)}`)));
		}
	};
	const categoria = numeroValido(a) ? (lerGuardado(a)?.categoria ?? categoriaDoNumero(a)) : null;

	switch (acao) {
		case 'lista':
		case 'filtro': {
			if (!podeVerAlgum(member)) return sussurro(i, SEM_CARGO());
			await i.deferUpdate();
			const filtro = i.isStringSelectMenu() ? i.values[0] : a;
			return mostrar(i, await painelLista(member, ehCategoria(filtro) ? filtro : 'todas'));
		}
		case 'buscar':
			return podeVerAlgum(member) ? i.showModal(modalBuscar()) : sussurro(i, SEM_CARGO());
		case 'abrir':
			// O ID da loja não diz a categoria: aí a tela mostra só o que a pessoa pode ver
			if (!(categoria ? podeVer(member, categoria) : podeVerAlgum(member))) return sussurro(i, SEM_CARGO());
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			return abrir(a);
		case 'ver':
		case 'escolher':
			if (!podeVerAlgum(member)) return sussurro(i, SEM_CARGO());
			await i.deferUpdate();
			return abrir(i.isStringSelectMenu() ? i.values[0] : a);
		case 'mudar':
			if (!categoria || !podeMexer(member, categoria, i.channelId)) return sussurro(i, SEM_CARGO());
			if (ehConclusao(para)) return i.showModal(modalConcluir(a, para, onde));
			await i.deferUpdate();
			return mudarStatus(i, c, a, para, onde === 't');
		case 'pix':
		case 'corrigir':
			if (!categoria || !podePagar(member)) return sussurro(i, SEM_CARGO());
			if (acao === 'corrigir') return i.showModal(modalCorrigir(a));
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			return comErro(i, () => verPix(i, c, a));
	}
}
const painelTexto = (t: string) => ({ ...painel(container([texto(t)])), flags: MessageFlags.IsComponentsV2 as const });
async function comErro(i: Interacao, f: () => Promise<unknown>) {
	try {
		await f();
	} catch (e) {
		await i.editReply({ content: ruim(`não consegui: ${textoDoErro(e)}`), allowedMentions: { parse: [] } });
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const [, , qual, numero, status, onde] = i.customId.split(':');
	const c = recebeAqui(i.guildId) ? conexaoDosPedidos() : null;
	if (!c) return sussurro(i, ruim('a loja não está conectada neste servidor'));
	switch (qual) {
		case 'buscar': {
			if (!podeVerAlgum(i.member)) return sussurro(i, SEM_CARGO());
			const digitado = i.fields.getTextInputValue('numero').trim().replace(/^#/, '');
			const alvo = digitado.includes('_') ? digitado : digitado.toUpperCase();
			await i.deferUpdate();
			try {
				const tela = ALVO.test(alvo) ? painelDosAchados(i.member, await procurarNaLoja(c, alvo)) : null;
				return mostrar(i, tela ?? (await painelLista(i.member, 'todas', ruim('não achei esse pedido'))));
			} catch (e) {
				return mostrar(i, await painelLista(i.member, 'todas', ruim(textoDoErro(e))));
			}
		}
		case 'concluir': {
			const comprovante = i.fields.getTextInputValue('comprovante').trim();
			if (!comprovante) return sussurro(i, ruim('sem o comprovante não dá para concluir'));
			await i.deferUpdate();
			return mudarStatus(i, c, numero, status, onde === 't', { comprovante, nota: i.fields.getTextInputValue('nota').trim() || undefined });
		}
		case 'corrigir': {
			if (!podePagar(i.member)) return sussurro(i, SEM_CARGO());
			const chave = i.fields.getTextInputValue('chave').trim();
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			return comErro(i, () => verPix(i, c, numero, chave));
		}
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('plp:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarBotao(i));
	return true;
}
