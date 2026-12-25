import type { GuildMember } from 'discord.js';
import { ErroDoSite, buscarFicha } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, type Lugar, type Resultado } from '../kiro/tipos';
import { escrito } from '../logs/registrar';
import { api } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import { ehConclusao, ehFinal, type Pedido } from '../pedidos/evento';
import { abrirCompra, comprasDoCliente } from '../solicitacoes/caso';
import { procurarNaLista } from '../util/busca';
import { escreverData } from '../util/tempo';
import { listaCurta, plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { ICONE_DO_STATUS } from './cartao';
import { STATUS_PADRAO, emailCadastrado, type CompraNaLista, type StatusDaEntrega } from './dados';
import { preco } from './pedido';
import { mascararEmail } from './verificacao';

/** As compras da própria pessoa: só as que a loja diz que são dela, pelo Discord ligado à conta ou pelo e-mail que ela confirmou. */

/** O ticket só ajuda a achar as compras se ele for da própria pessoa. */
export const ticketMeu = (lugar: Lugar, id: string) => (lugar.tipo === 'ticket' && lugar.donoDoTicket === id ? lugar.canalId : null);

/** As compras da pessoa, da mais nova para a mais antiga. Lança com o motivo quando não dá para saber. */
export async function minhasCompras(member: GuildMember, lugar: Lugar): Promise<CompraNaLista[]> {
	const r = await comprasDoCliente(member.guild, ticketMeu(lugar, member.id), member.id);
	if ('compras' in r) return [...r.compras].sort((a, b) => b.em - a.em);
	if ('confirmar' in r || r.nenhuma) throw new ErroDaFerramenta('não achei nenhuma compra ligada ao seu Discord. Entre no site com este Discord, ou abra um ticket e informe o e-mail da compra');
	throw new ErroDaFerramenta(r.falha);
}

interface Vista {
	nome: string;
	numero: string;
	valor: string;
	em: number;
	status: StatusDaEntrega;
	detalhe: string;
}
/** Quantas são abertas para ler a entrega de agora (cada uma é uma consulta à loja). */
const ABRE = 4;
const MAX = 10;
const DO_SITE = { entregue: 'entregue', pendente: 'aguardando', cancelado: 'cancelado' } as const;

/** Os pedidos de Robux, Gamepass e prêmio, que a equipe entrega: o site sabe em que passo estão. */
async function noSite(member: GuildMember): Promise<Pedido[]> {
	const c = recebeAqui(member.guild.id) ? conexaoDosPedidos() : null;
	if (!c) return [];
	// Confiro o dono de cada um: a lista vem de fora
	return (await api.pedidos(c, { discord_id: member.id }).catch(() => [])).filter((p) => p.cliente.discordId === member.id && p.status !== 'aguardando_pagamento');
}

async function ver(member: GuildMember, c: CompraNaLista, passos: readonly Pedido[], abrir: boolean): Promise<Vista> {
	const base = { nome: c.nome, numero: c.numero ? `#${c.numero}` : c.pedido, valor: preco(c.valor), em: c.em };
	const p = passos.filter((x) => x.idLoja === c.pedido);
	const passo = p.find((x) => !ehFinal(x.status)) ?? p[0];
	if (passo) return { ...base, numero: `#${passo.numero}`, status: ehConclusao(passo.status) ? 'entregue' : ehFinal(passo.status) ? 'cancelado' : 'aguardando', detalhe: `${passo.statusTexto}.` };
	const s = abrir ? await abrirCompra(member.guild, c, member.id).catch(() => null) : null;
	if (s) return { ...base, status: s.status, detalhe: s.detalhe };
	const status = c.situacao ? DO_SITE[c.situacao] : 'aguardando';
	return { ...base, status, detalhe: c.situacao ? `${STATUS_PADRAO[status]}.` : 'Não consegui ler a entrega agora.' };
}

const bloco = (v: Vista) => `${icone(ICONE_DO_STATUS[v.status])} **${trecho(v.nome, 90)}**\n-# ${trecho(v.numero, 40)} · ${escreverData(v.em)} · ${v.valor} · ${trecho(v.detalhe, 160)}`;

declararFerramentas(
	'Compras',
	{
		id: 'meus_pedidos',
		nome: 'Meus pedidos',
		paraQue: 'as compras da própria pessoa: status do pagamento e da entrega, valor e data. Use para "cadê meu pedido?" e "o que eu já comprei?"',
		emoji: 'pacote',
		categoria: 'consulta',
		nivel: 4,
		noTicket: 'sempre',
		pessoal: true,
		parametros: [{ nome: 'busca', oQue: 'o produto ou o número, se a pessoa falar de um só', max: 80 }],
		pistas: /\b(?:meus? pedidos?|minhas? (?:compras?|entregas?)|(?:o que )?(?:eu )?(?:ja )?comprei)\b/,
		andamento: 'Lendo as suas compras na loja',
		async executar({ member, lugar }, { busca }): Promise<Resultado> {
			const [todas, passos] = await Promise.all([minhasCompras(member, lugar), noSite(member)]);
			const achadas = busca ? procurarNaLista(todas, busca, (c) => [c.nome, [c.numero, c.pedido, ...passos.filter((p) => p.idLoja === c.pedido).map((p) => p.numero)].filter(Boolean).join(' ')]) : todas;
			if (!achadas.length) return { resposta: `Não achei uma compra sua com "${trecho(busca, 60)}". As suas mais novas: ${listaCurta(todas.map((c) => trecho(c.nome, 50)), 3)}.`, registro: 'nenhuma compra com a busca' };
			const vistas = await Promise.all(achadas.slice(0, MAX).map((c, n) => ver(member, c, passos, n < ABRE)));
			const esperando = vistas.filter((v) => v.status === 'aguardando' || v.status === 'pendencia').length;
			const [primeira] = vistas;
			const resposta = achadas.length === 1 ? `**${trecho(primeira.nome, 90)}**: ${primeira.detalhe}` : `Você tem ${plural(achadas.length, 'compra', 'compras')}${busca ? ' que combinam' : ''}. ${esperando ? `${plural(esperando, 'ainda espera', 'ainda esperam')} a entrega.` : 'Nenhuma das mais novas espera entrega.'}`;
			return {
				resposta,
				dados: [resposta, ...vistas.map((v) => `- ${v.nome} (${v.numero}), ${escreverData(v.em)}, ${v.valor}: ${v.detalhe}`)].join('\n'),
				blocos: [[...vistas.map(bloco), ...(achadas.length > vistas.length ? [`-# e mais ${achadas.length - vistas.length} mais antigas`] : [])].join('\n')],
				registro: `${plural(achadas.length, 'compra mostrada', 'compras mostradas')} à própria pessoa`,
			};
		},
	},
	{
		id: 'meu_cadastro',
		nome: 'Meu cadastro',
		paraQue: 'o que a loja sabe da própria pessoa: conta do site ligada a este Discord e e-mail (escondido)',
		emoji: 'usuario',
		categoria: 'consulta',
		nivel: 5,
		pessoal: true,
		pistas: /\bmeu cadastro\b|\bminha conta\b/,
		async executar({ guild, member }) {
			const email = emailCadastrado(guild.id, member.id);
			const ficha = integracaoAqui(guild.id) ? await buscarFicha(guild, member.id).catch((e) => (e instanceof ErroDoSite ? e.message : 'o site não respondeu')) : null;
			const conta = ficha && typeof ficha === 'object' ? ficha.cliente : null;
			const linhas = [
				...(typeof ficha === 'string' ? [`${icone('aviso')} Não consegui ler a sua conta no site: ${escrito(ficha, 150)}`] : []),
				...(conta ? [`${icone('link')} A sua conta do site está ligada a este Discord${conta.conectadoEm ? ` desde <t:${segundos(conta.conectadoEm)}:d>` : ''}.`] : ficha ? [`${icone('sem_link')} Este Discord não está ligado a nenhuma conta do site.`] : []),
				...(conta?.email ? [`${icone('email')} **E-mail da conta:** ${mascararEmail(conta.email)}`] : []),
				...(email ? [`${icone('email')} **E-mail confirmado aqui:** ${mascararEmail(email)}`] : []),
				...(conta ? [`${icone('pedido')} **Pedidos na conta:** ${(ficha as { pedidos: unknown[] }).pedidos.length}`] : []),
			];
			return { resposta: linhas.length ? 'Isto é o que a loja sabe de você:' : 'Ainda não há nenhum cadastro seu na loja.', blocos: linhas.length ? [linhas.join('\n')] : [], dados: `${conta ? 'A conta do site está ligada a este Discord.' : typeof ficha === 'string' ? 'Não consegui ler a conta do site agora.' : ficha ? 'Não há conta do site ligada a este Discord.' : 'A consulta às contas do site está desligada: não sei se há uma.'}${email ? ' Há um e-mail de compra confirmado aqui.' : ''}`, registro: 'cadastro mostrado à própria pessoa' };
		},
	},
);
