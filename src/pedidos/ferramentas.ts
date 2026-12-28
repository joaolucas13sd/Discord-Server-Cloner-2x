import type { Guild, GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { paraAIa } from '../entregues/ferramentas';
import { entregaSalva } from '../entregues/registro';
import { podeAtender } from '../encomendas/canal';
import { verEncomendas } from '../encomendas/dados';
import { podeConsultar } from '../identificacao/dados';
import { carregarCompra, daEreemby, nomeDoPagamento, preco } from '../identificacao/pedido';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber, SemPermissao, type Resultado } from '../kiro/tipos';
import { escrito } from '../logs/registrar';
import { lojaConfigurada } from '../loja/ereemby';
import { semAConta } from '../robux/campos';
import { escreverData } from '../util/tempo';
import { listaCurta, plural, segundos } from '../util/texto';
import { botao, emCodigo, trecho } from '../util/ui';
import { api, type ConexaoDaLoja } from './api';
import { ICONE_DO_CANAL, NOME_DO_CANAL, camposDoPedido, formaDePagamento } from './canal';
import { conexaoDosPedidos, lerGuardado, premiosCuidam, recebeAqui } from './dados';
import { CATEGORIAS, NOME_DO_STATUS, categoriaDoNumero, ehConclusao, ehPremio, numeroValido, proximosStatus, type Pedido } from './evento';
import { ID_PLP } from './ids';
import { linhaDaCompra, nomeDaCompra, podeVer, podeVerAlgum, procurarNaLoja } from './pedido';
import { SEM_O_CARGO, aplicarStatus, podeMexer } from './status';

/** O que o Kiro faz com os pedidos do site: as mesmas conferências de cargo do painel. A chave Pix nunca passa por aqui. */

const conexao = (guild: Guild) => (recebeAqui(guild.id) ? conexaoDosPedidos() : null);
const semConexao = (guild: Guild) => (conexao(guild) ? null : 'os pedidos do site não estão conectados a este servidor');
const quando = (p: Pedido) => p.pagoEm ?? p.criadoEm;
const produtoDe = (p: Pedido) => p.gamepass?.nome ?? (p.produto.nome ? semAConta(p.produto.nome) : (p.premio?.texto ?? NOME_DO_CANAL[p.categoria]));
/** De quem são os Robux, para a IA. null = não é um pedido de Robux. */
const contaDe = ({ categoria, roblox, robux }: Pedido) => (categoria !== 'robux' ? null : `${roblox.usuario ? `conta @${roblox.usuario}` : 'falta a conta do Roblox'}${robux && robux.contas > 1 ? ` (${robux.conta} de ${robux.contas})` : ''}`);
/** "#roblox-1" → "ROBLOX-1"; o ID da loja (ord_...) fica como está. */
const lerNumero = (t: string) => {
	const n = t.trim().replace(/^#/, '');
	return n.includes('_') ? n : n.toUpperCase().replace(/\s+/g, '-');
};
const categoriaDe = (numero: string) => (numeroValido(numero) ? (lerGuardado(numero)?.categoria ?? categoriaDoNumero(numero)) : undefined);
const NAO_ENTENDI = 'Não entendi o número. Ele é como ROBLOX-0001, ou o ID da loja, que começa com ord_. Qual é o pedido?';
const ondeEsta = (texto: string) => `“${escrito(texto, 80)}”`;

/** O pedido com esse número, ou todos os da compra: uma de Robux tem um por conta. */
async function osPedidos(c: ConexaoDaLoja, member: GuildMember, escritoAssim: string): Promise<Pedido[]> {
	const numero = lerNumero(escritoAssim);
	// "aquele de ontem" vira AQUELE-DE-ONTEM, que tem o formato de um número
	if (!(numeroValido(numero) && /\d/.test(numero)) && !daEreemby(numero)) throw new FaltaSaber('numero', NAO_ENTENDI);
	const achados = await procurarNaLoja(c, numero);
	if (!achados.length) throw new ErroDaFerramenta(`não achei o pedido **${trecho(numero, 60)}** no site`);
	// A categoria vem da loja: o número sozinho não basta para dizer quem pode ver
	const dela = achados.filter((p) => podeVer(member, p.categoria));
	if (!dela.length) throw new SemPermissao(SEM_O_CARGO);
	return dela;
}
/** Para mexer, é um só: de uma compra com vários, pergunto qual. */
async function oPedido(c: ConexaoDaLoja, member: GuildMember, escritoAssim: string): Promise<Pedido> {
	const [p, ...outros] = await osPedidos(c, member, escritoAssim);
	if (outros.length) throw new FaltaSaber('numero', `Essa compra tem ${outros.length + 1} pedidos: ${[p, ...outros].map((x) => `#${x.numero}${x.roblox.usuario ? ` (${emCodigo(`@${x.roblox.usuario}`, 45)})` : ''}`).join(', ')}. Qual deles?`);
	return p;
}

/** A compra com vários pedidos. */
function daCompraToda(pedidos: Pedido[]): Resultado {
	const nome = nomeDaCompra(pedidos);
	const resposta = `A compra ${numeroValido(nome) ? `**#${nome}**` : emCodigo(nome, 80)} tem ${pedidos.length} pedidos, cada um com a entrega dele.`;
	return {
		resposta,
		dados: [resposta, ...pedidos.map((p) => `#${p.numero}: ${[contaDe(p), produtoDe(p), p.statusTexto].filter(Boolean).join(', ')}`)].join('\n'),
		blocos: [pedidos.map(linhaDaCompra).join('\n')],
		botoes: [botao(`${ID_PLP.abrir}:${nome}`, 'Abrir a compra', { emoji: icone('sacola') })],
		registro: `compra ${nome} consultada`,
	};
}

/** Uma compra da loja que não é Robux, Gamepass nem prêmio: quem cuida da entrega é a própria loja. */
async function daCompra(guild: Guild, id: string): Promise<Resultado> {
	const s = await carregarCompra(guild.id, id);
	if (!s) throw new ErroDaFerramenta(`não achei o pedido **${trecho(id, 70)}** na loja`);
	const { compra } = s;
	const itens = compra.itens.map((i) => `${i.quantidade > 1 ? `${i.quantidade}x ` : ''}${i.nome}: ${i.entregas ? 'entregue' : 'sem entrega registrada'}`);
	return {
		resposta: `Pedido \`${compra.id}\`: ${nomeDoPagamento(compra.pagamento).toLowerCase()}. ${s.detalhe}`,
		dados: `Pagamento: ${nomeDoPagamento(compra.pagamento)}\nComprado em: ${escreverData(compra.criadaEm, 'dataEHora')}\nTotal: ${preco(compra.total)}\nEntrega: ${s.detalhe}\nItens: ${itens.join('; ')}`,
		blocos: [
			[
				...(compra.discordId ? [`${icone('usuario')} **Cliente:** <@${compra.discordId}>`] : []),
				`${icone('dinheiro')} **Total:** ${preco(compra.total)} · ${nomeDoPagamento(compra.pagamento)}`,
				`${icone('calendario')} **Data:** <t:${segundos(compra.criadaEm)}:f>`,
				...compra.itens.slice(0, 15).map((i) => `${icone(i.entregas ? 'sucesso' : 'ampulheta')} ${i.quantidade > 1 ? `${i.quantidade}x ` : ''}${trecho(i.nome, 100)}${i.entregueEm ? ` · entregue <t:${segundos(i.entregueEm)}:R>` : ''}`),
			].join('\n'),
		],
		registro: `pedido ${compra.id} consultado`,
	};
}

const DESTINOS: Record<string, string> = { 'em atendimento': 'em_atendimento', 'aguardando entrega': 'aguardando_entrega', 'em entrega': 'em_entrega', entregue: 'entregue' };
const destino = (p: Pedido, status: string) => (status === 'entregue' && ehPremio(p.categoria) ? 'premio_entregue' : DESTINOS[status]);
const nomeDoStatus = (s: string) => NOME_DO_STATUS[s] ?? s;

declararFerramentas(
	'Pedidos',
	{
		id: 'pedidos_pendentes',
		nome: 'Pedidos pendentes',
		paraQue: 'para a equipe: os pedidos do site que esperam a equipe (Robux, Gamepass, Roleta, Raspadinha e encomendas), quantos são e quais esperam há mais tempo',
		emoji: 'pedido',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		parametros: [{ nome: 'categoria', oQue: 'só se a pessoa pedir uma', opcoes: CATEGORIAS }],
		pistas: /\bpedidos? (?:esta[o]? )?(?:pendentes?|em aberto|abertos?|esperando)\b/,
		parada: semConexao,
		recusa: ({ member }) => (podeVerAlgum(member) ? null : 'você não tem um cargo que cuida dos pedidos do site'),
		andamento: 'Lendo os pedidos no site',
		async executar({ guild, member, lugar }, { categoria }) {
			const visiveis = CATEGORIAS.filter((x) => podeVer(member, x) && (!categoria || x === categoria));
			const lista = (await api.pedidos(conexao(guild)!, { ...(categoria ? { categoria } : {}), abertos: 1 }))
				.filter((p) => visiveis.includes(p.categoria) && p.status !== 'aguardando_pagamento')
				.sort((a, b) => (quando(a) ?? 0) - (quando(b) ?? 0));
			const porTipo = visiveis.map((x) => ({ nome: NOME_DO_CANAL[x], qtd: lista.filter((p) => p.categoria === x).length })).filter((x) => x.qtd);
			const encomendas = !categoria && podeAtender(member) ? (verEncomendas(guild.id)?.lista ?? []).filter((e) => e.situacao === 'aguardando').length : 0;
			const total = lista.length + encomendas;
			const partes = [...porTipo.map((x) => `${x.qtd} de ${x.nome}`), ...(encomendas ? [plural(encomendas, 'encomenda', 'encomendas')] : [])];
			const resposta = total ? `${plural(total, 'pedido espera', 'pedidos esperam')} a equipe: ${partes.join(', ')}.` : 'Nenhum pedido espera a equipe agora.';
			const aqui = lista.slice(0, 15);
			return {
				resposta,
				dados: [resposta, ...aqui.map((p) => `#${p.numero}: ${produtoDe(p)}, ${p.statusTexto}${quando(p) ? `, desde ${escreverData(quando(p)!, 'dataEHora')}` : ''}`)].join('\n'),
				blocos: aqui.length ? [[...aqui.map((p) => `${icone(ICONE_DO_CANAL[p.categoria])} **#${p.numero}** · ${escrito(produtoDe(p), 50)} · ${escrito(p.statusTexto, 50)}${quando(p) ? ` · <t:${segundos(quando(p)!)}:R>` : ''}`), ...(lista.length > aqui.length ? [`-# e mais ${lista.length - aqui.length}`] : [])].join('\n')] : [],
				// A lista troca a própria mensagem: só serve onde ela é de uma pessoa só
				botoes: aqui.length ? (lugar.audiencia === 0 ? [botao(`${ID_PLP.lista}:todas`, 'Abrir a lista', { emoji: icone('pedido') })] : [botao(`${ID_PLP.abrir}:${aqui[0].numero}`, `Abrir #${aqui[0].numero}`, { emoji: icone('pedido') })]) : [],
				registro: resposta,
			};
		},
	},
	{
		id: 'consultar_pedido',
		nome: 'Consultar um pedido',
		paraQue: 'para a equipe: a situação de um pedido ou de uma compra, pelo número (ROBLOX-0001) ou pelo ID da loja (ord_...)',
		emoji: 'pedido',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		parametros: [{ nome: 'numero', oQue: 'o número ou o ID do pedido', obrigatorio: true, pergunta: 'Qual é o número do pedido?', max: 80 }],
		recusa({ member }, { numero }) {
			const categoria = categoriaDe(lerNumero(numero));
			if (categoria) return podeVer(member, categoria) ? null : SEM_O_CARGO;
			return podeVerAlgum(member) || podeConsultar(member, undefined) ? null : 'você não tem um cargo que consulta pedidos';
		},
		async executar({ guild, member }, { numero: escritoAssim }) {
			const numero = lerNumero(escritoAssim);
			const c = conexao(guild);
			if (daEreemby(numero) && !(c && (await procurarNaLoja(c, numero).catch(() => [])).length)) {
				if (!podeConsultar(member, undefined)) throw new SemPermissao('você não tem um cargo que consulta as compras da loja');
				if (!lojaConfigurada()) throw new ErroDaFerramenta('a loja não está conectada ao bot agora');
				return daCompra(guild, numero);
			}
			if (!c) throw new ErroDaFerramenta(semConexao(guild)!);
			const achados = await osPedidos(c, member, numero);
			if (achados.length > 1) return daCompraToda(achados);
			const [p] = achados;
			const ticket = lerGuardado(p.numero)?.ticket;
			const conta = contaDe(p);
			const entrega = entregaSalva(guild.id, p.categoria, p.numero);
			const resposta = `O pedido **#${p.numero}** (${trecho(produtoDe(p), 80)}) está em ${ondeEsta(p.statusTexto)}.`;
			return {
				resposta,
				dados: [`Pedido #${p.numero}, ${NOME_DO_CANAL[p.categoria]}: ${produtoDe(p)}`, ...(conta ? [conta] : []), `Status: ${p.statusTexto}`, ...(entrega ? [`Na Central de entregas: ${paraAIa(entrega)}`] : []), `Valor: ${p.valor ?? 'não informado'}`, `Pagamento: ${[p.pagamento ?? 'não informado', formaDePagamento(p)].filter(Boolean).join(', ')}`, ...(quando(p) ? [`Data: ${escreverData(quando(p)!, 'dataEHora')}`] : []), `Ticket: ${ticket ? 'aberto' : 'não tem'}`, `Próximos passos possíveis: ${proximosStatus(p).map(nomeDoStatus).join(', ') || 'nenhum'}`].join('\n'),
				blocos: [`${camposDoPedido(p, quando(p) ?? undefined)}${ticket ? `\n${icone('ticket')} **Ticket:** <#${ticket.canalId}>` : ''}`],
				botoes: [botao(`${ID_PLP.abrir}:${p.numero}`, 'Abrir o pedido', { emoji: icone('pedido') })],
				registro: `pedido #${p.numero} consultado`,
			};
		},
	},
	{
		id: 'mudar_status_do_pedido',
		nome: 'Mudar o status de um pedido',
		paraQue: 'para a equipe: avança um pedido do site (em atendimento, em entrega, entregue). Não cancela, não reembolsa e não faz a entrega',
		emoji: 'entrega',
		categoria: 'alteracao',
		nivel: 3,
		reservada: true,
		parametros: [
			{ nome: 'numero', oQue: 'o número do pedido', obrigatorio: true, pergunta: 'Qual é o número do pedido?', max: 80 },
			{ nome: 'status', oQue: 'o status novo', obrigatorio: true, pergunta: 'Para qual status?', opcoes: Object.keys(DESTINOS) },
			{ nome: 'comprovante', oQue: 'link ou número que prova a entrega, só para "entregue"', max: 300 },
			{ nome: 'observacao', oQue: 'uma nota para o histórico', max: 200 },
		],
		parada: semConexao,
		recusa({ member, lugar }, { numero }) {
			const categoria = categoriaDe(lerNumero(numero));
			return (categoria ? podeMexer(member, categoria, lugar.canalId) : podeVerAlgum(member)) ? null : SEM_O_CARGO;
		},
		async mudanca({ guild, member, lugar }, { numero, status, comprovante, observacao }) {
			const p = await oPedido(conexao(guild)!, member, numero);
			const nome = `**#${p.numero}** (${trecho(produtoDe(p), 80)})`;
			const para = destino(p, status);
			if (!podeMexer(member, p.categoria, lugar.canalId)) throw new SemPermissao(SEM_O_CARGO);
			if (premiosCuidam(p.categoria)) throw new ErroDaFerramenta('o módulo Prêmios está ligado e cuida deste prêmio: mude o status por lá');
			const possiveis = proximosStatus(p);
			if (p.status === para) throw new ErroDaFerramenta(`o pedido ${nome} já está em ${ondeEsta(p.statusTexto)}`);
			if (!possiveis.includes(para)) throw new ErroDaFerramenta(`o pedido ${nome} está em ${ondeEsta(p.statusTexto)} e não vai para “${nomeDoStatus(para)}”. ${possiveis.length ? `Dá para mudar para: ${possiveis.map(nomeDoStatus).join(', ')}` : 'Daqui para a frente, só a loja muda'}`);
			if (ehConclusao(para) && !comprovante) throw new FaltaSaber('comprovante', 'Qual é o comprovante da entrega (um link ou um número)? Sem ele não dá para concluir.');
			return {
				titulo: 'Mudar o status de um pedido',
				linhas: [
					`**Pedido:** ${nome}`,
					`**Agora:** ${escrito(p.statusTexto, 80)}`,
					`**Depois:** ${nomeDoStatus(para)}`,
					...(comprovante ? [`**Comprovante:** ${escrito(comprovante, 300)}`] : []),
					...(observacao ? [`**Observação:** ${escrito(observacao, 200)}`] : []),
					...(ehConclusao(para) ? [`${icone('aviso')} Eu não entrego nem pago: só confirme se isso já foi feito.`] : []),
				],
				botao: ehConclusao(para) ? 'Confirmar a entrega' : 'Mudar o status',
			};
		},
		async executar({ guild, member, lugar }, { numero, status, comprovante, observacao }) {
			const c = conexao(guild)!;
			const p = await oPedido(c, member, numero);
			const para = destino(p, status);
			const r = await aplicarStatus(member, c, p.numero, para, lugar.canalId, { comprovante, nota: observacao });
			if ('motivo' in r) throw new ErroDaFerramenta(r.motivo);
			if (!r.mudou) throw new ErroDaFerramenta(`o pedido mudou nesse meio: agora está em ${ondeEsta(r.pedido.statusTexto)}`);
			return { resposta: `O pedido **#${p.numero}** agora está em ${ondeEsta(r.pedido.statusTexto)}.`, botoes: [botao(`${ID_PLP.abrir}:${p.numero}`, 'Abrir o pedido', { emoji: icone('pedido') })], registro: `pedido #${p.numero}: ${listaCurta([p.statusTexto, r.pedido.statusTexto].map((x) => escrito(x, 60)), 2).replace(', ', ' → ')}` };
		},
	},
);
