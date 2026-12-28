import type { Guild } from 'discord.js';
import { nomeNoDiscord, registrada } from '../entregues/motor';
import { PRODUTOS } from '../entregues/produtos';
import { anotarPasso, cartoesMudaram, entregaSalva, registrarEntrega, type Entrega, type NovaEntrega } from '../entregues/registro';
import { problema } from '../entregues/banco';
import { emRobux, robuxDoNome, semAConta, userIdDe, viaDe } from '../robux/campos';
import { lerGuardado } from './dados';
import { ehConclusao, naoLocalizado, type Evento, type Pedido } from './evento';

/** Os pedidos do site na Central de entregas: o que cada um leva para o registro, e as entregas feitas fora do botão. */

/** Quantos Robux são: os comprados ou, na Roleta, os do prêmio. */
const robuxDe = (p: Pedido) => (p.categoria === 'roleta' ? p.premio?.valor || null : p.categoria === 'robux' ? (p.robux?.quantidade ?? robuxDoNome(p.produto.nome, p.produto.quantidade)) : null);

function produtoDe(p: Pedido): string | null {
	const quantos = robuxDe(p);
	switch (p.categoria) {
		case 'robux':
			return quantos ? emRobux(quantos) : p.produto.nome && semAConta(p.produto.nome);
		case 'roleta':
			return quantos ? emRobux(quantos) : null;
		case 'gamepass':
			return p.gamepass?.nome ?? p.produto.nome;
		case 'raspadinha':
			return p.premio?.valor ? 'Raspadinha Pix' : null;
	}
}

/** O que falta no pedido para ele virar uma entrega (null = nada). Sem isso, nenhuma mensagem é montada. */
export function faltaNoPedido(p: Pedido): string | null {
	if (naoLocalizado(p)) return 'o site não localizou o pagamento deste pedido: confira o código antes de entregar';
	if (p.categoria === 'roleta' || p.categoria === 'raspadinha') {
		if (p.premio?.valor === 0) return 'esta participação não teve prêmio: não há o que entregar';
		if (!p.premio?.valor) return p.categoria === 'roleta' ? 'a roleta ainda não girou: o resultado precisa sair antes da entrega' : 'a raspadinha ainda não foi raspada: o resultado precisa sair antes da entrega';
	}
	if (p.categoria !== 'raspadinha' && !p.roblox.usuario && !p.roblox.id) return 'falta a conta do Roblox: a equipe completa no painel do site';
	return produtoDe(p) ? null : 'o site não disse qual é o produto deste pedido';
}

export function novaEntregaDe(guild: string, p: Pedido, o: Pick<NovaEntrega, 'quem' | 'em' | 'comprovante' | 'nota'> & { pix?: { em: number; id: string | null; daEquipe: boolean } | null } = {}): NovaEntrega {
	const { roblox, gamepass, produto } = p;
	const doRoblox = p.categoria !== 'raspadinha';
	const { pix, ...resto } = o;
	return {
		...resto,
		guild,
		categoria: p.categoria,
		pedido: p.numero,
		compra: p.idLoja,
		origem: PRODUTOS[p.categoria].origem,
		produto: produtoDe(p) ?? PRODUTOS[p.categoria].nome,
		quantidade: robuxDe(p),
		valor: p.categoria === 'raspadinha' ? (p.premio?.valor ?? null) : p.centavos,
		moeda: p.moeda,
		pessoa: p.cliente.discordId,
		dados: {
			compradoEm: p.pagoEm ?? p.criadoEm,
			metodo: p.compra?.metodo ?? lerGuardado(p.numero)?.pagoCom ?? null,
			...(doRoblox ? { roblox: { usuario: roblox.usuario, id: userIdDe(roblox.id), exibicao: roblox.exibicao, avatar: roblox.avatar, rosto: roblox.rosto }, via: viaDe(produto.metodo ?? (p.categoria === 'gamepass' ? null : 'plus')) } : {}),
			...(p.categoria === 'roleta' ? { participacao: p.numero } : {}),
			...(gamepass ? { gamepass: { jogo: gamepass.jogo, nome: gamepass.nome } } : {}),
			...(pix ? { pix } : {}),
		},
	};
}

/**
 * Um pedido ficou entregue sem passar pelo botão (o Kiro, o site, um cartão antigo): registro uma vez, e a Central publica.
 * null = já estava registrado, ou não dá para registrar.
 */
export async function registrarEntregue(guild: Guild, p: Pedido, o: Pick<NovaEntrega, 'quem' | 'em' | 'comprovante' | 'nota'>): Promise<Entrega | null> {
	const ja = entregaSalva(guild.id, p.categoria, p.numero);
	if (problema() || (ja && ja.situacao !== 'desfeita')) return null;
	const falta = faltaNoPedido(p);
	const nova = novaEntregaDe(guild.id, p, o);
	const { entrega, nova: agora } = registrarEntrega({ ...nova, usuario: await nomeNoDiscord(guild.client, p.cliente.discordId) }, falta ? { publicar: false, avisar: false } : {});
	if (!agora) return null;
	registrada(guild, entrega);
	return entrega;
}

const PASSO: [RegExp, (p: Pedido) => string][] = [
	[/_PURCHASE_CREATED$/, () => 'pedido criado no site'],
	[/_PAYMENT_APPROVED$/, (p) => (p.categoria === 'roleta' ? 'participação confirmada' : 'pagamento aprovado')],
	[/_RESULT_GENERATED$/, (p) => (p.premio?.valor === 0 ? 'resultado definido: sem prêmio' : 'resultado definido')],
	[/^GAMEPASS_TICKET_OPENED$/, () => 'ticket aberto'],
	[/./, (p) => `o site mudou para “${p.statusTexto}”`],
];

/** Os avisos novos do site: o histórico de cada pedido, os cartões dele e as entregas confirmadas por lá. */
export async function anotarEventos(guild: Guild, eventos: readonly Evento[]): Promise<void> {
	if (problema()) return;
	for (const e of eventos) {
		if (e.teste) continue;
		const p = e.pedido;
		const quem = p.atendimento.atendenteId;
		anotarPasso(guild.id, p.numero, PASSO.find(([r]) => r.test(e.tipo))![1](p), { em: e.em, por: e.tipo.endsWith('_UPDATED') ? quem : null, codigo: e.id });
		cartoesMudaram(guild.id, p.numero);
		if (ehConclusao(p.status)) await registrarEntregue(guild, p, { quem: quem ? { id: quem, nome: '' } : null, em: p.entregueEm ?? e.em, comprovante: p.atendimento.comprovante });
	}
}
