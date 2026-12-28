import { ButtonStyle, MessageFlags, type AttachmentBuilder, type Guild, type MessageCreateOptions } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { POR_QUE_PUBLICO, canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { nomeDoMetodo } from '../loja/ereemby';
import { linkDe } from '../entregues/dados';
import { comoArquivo, imagemPadrao, skinDoCliente } from '../entregues/imagens';
import { PRODUTOS } from '../entregues/produtos';
import { guardarCartao } from '../entregues/registro';
import { emRobux, linkDoPerfil, semAConta, userIdDe } from '../robux/campos';
import { permissoesFaltando, problemaDoCanal } from '../util/canais';
import { montarCartao } from '../util/cartao';
import { codigoDe, comVersaoSimples, mandar } from '../util/discord';
import { segundos } from '../util/texto';
import { botao, botaoLink, canalDeTexto, container, emCodigo, linha, maiuscula, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { faltaNoPedido } from './central';
import { canalDe, estaLigado, eventoDoAviso, lerGuardado, mudarPedidos, premiosCuidam, servidorDosPedidos, usaFrasesVariadas, verPedidos, type Aviso } from './dados';
import { CAMINHO, NOME_DO_STATUS, ehConclusao, ehFinal, ehPremio, naoLocalizado, proximosStatus, type CanalDePedido, type Categoria, type Evento, type Pedido } from './evento';
import { destaqueDe, falaDaFesta, festaDaEntrega, festaDo, itemDe, nomeDoCliente, premioDe, temPremio, type Festa } from './festas';
import { ID_PLP } from './ids';

/** Os avisos nos canais: o que cada um diz, para onde vai e as novas tentativas. */

export const NOME_DO_CANAL: Record<CanalDePedido, string> = { robux: 'Robux', gamepass: 'Gamepass', roleta: 'Roleta Robux', raspadinha: 'Raspadinha Pix', entregas: 'Entregas' };
export const ICONE_DO_CANAL = { robux: 'moedas', gamepass: 'jogo', roleta: 'dado', raspadinha: 'ticket', entregas: 'pacote' } as const satisfies Record<CanalDePedido, NomeIcone>;

/** O que impede de avisar nesse canal agora (null = nada). Os avisos têm dados de clientes: canal aberto não serve. */
export function problemaDoCanalDePedido(guild: Guild, qual: CanalDePedido): string | null {
	const id = canalDe(guild.id, qual);
	const canal = canalDeTexto(guild, id);
	return problemaDoCanal(guild, id, { escolher: `escolher o canal ${NOME_DO_CANAL[qual]}` }) ?? (canal && canalPublico(guild, canal) ? POR_QUE_PUBLICO.replace('o nome e o WhatsApp do cliente', 'dados do cliente e do pedido') : null);
}

// ---------- As mensagens ----------

const COR = { amarelo: 0xfbd920, verde: 0x2fbf71, vermelho: 0xf05252 };
const TIPO_DA_PIX: Record<string, string> = { cpf: 'CPF', cnpj: 'CNPJ', celular: 'celular', email: 'e-mail', aleatoria: 'chave aleatória' };
const NADA = 'Não informado';

/** A Loja de Robux mandou o mesmo pedido de novo: a equipe trocou ou completou a conta, ou pediu o aviso outra vez. */
const ehDeNovo = (e: Evento) => e.tipo === 'ROBUX_PAYMENT_APPROVED' && e.substitui === e.pedido.numero;
const ehResultado = (e: Evento) => e.tipo.endsWith('_RESULT_GENERATED');
/** Os avisos do canal das entregas. */
const ehEntrega = (e: Evento) => e.tipo.endsWith('_UPDATED') || e.tipo === 'GAMEPASS_TICKET_OPENED';

export function corDoPedido(p: Pedido, resultado = false): number | null {
	if (p.status === 'cancelado' || p.status === 'reembolsado' || naoLocalizado(p)) return COR.vermelho;
	if (p.status.endsWith('entregue')) return COR.verde;
	return resultado ? COR.amarelo : null;
}

/** Só link do próprio Roblox vira link: qualquer outro pode ser golpe. */
function linkDaGamepass(link: string | null): string | null {
	if (!link) return null;
	return /^https:\/\/(www\.)?roblox\.com\/[^\s<>()]+$/i.test(link) ? `<${link}>` : `${escrito(link.replace(/^https?:\/\//i, ''), 150)} (link fora do Roblox: não abra)`;
}

/** De quem são os Robux. Na Loja de Robux, a compra pode ter sido paga sem a conta. */
function contaDoRoblox({ categoria, roblox }: Pedido): string {
	if (!roblox.usuario) return categoria === 'robux' ? `${icone('aviso')} Falta a conta: a equipe completa no painel do site` : NADA;
	const exibicao = roblox.exibicao && roblox.exibicao !== roblox.usuario ? ` · ${escrito(roblox.exibicao, 40)}` : '';
	return `${emCodigo(roblox.usuario, 40)}${exibicao}${roblox.id ? '' : ' (não conferido)'}`;
}
/** O produto da Loja de Robux: quantos são, se o nome não diz. A conta tem a linha dela. */
function produtoDeRobux({ produto, robux }: Pedido): string {
	const quantos = robux?.quantidade ? emRobux(robux.quantidade) : null;
	if (!quantos) return produto.nome ? `${escrito(produto.nome, 200)}${produto.quantidade > 1 ? ` (${produto.quantidade} unidades)` : ''}` : NADA;
	const nome = semAConta(produto.nome ?? '');
	return [nome && escrito(nome, 200), !nome.includes(quantos) && quantos].filter(Boolean).join(' · ');
}
/** "Saldo + Pix". Vem uma vez só, no aviso do pagamento: depois, vale o que ficou guardado. */
export function formaDePagamento(p: Pedido): string | null {
	const metodo = p.compra?.metodo ?? lerGuardado(p.numero)?.pagoCom;
	return metodo ? maiuscula(nomeDoMetodo(metodo)) : null;
}

type Dado = [icone: NomeIcone, nome: string, valor: string];
/** Os dados do pedido. A chave Pix só sai inteira se vier em `chavePix`, e nada do que o cliente escreveu vira formatação. */
function dadosDoPedido(p: Pedido, quando?: number, chavePix: string | null = null): Dado[] {
	const { cliente, roblox, gamepass: g, premio, pix } = p;
	const forma = formaDePagamento(p);
	const daPix = TIPO_DA_PIX[pix?.tipo ?? ''] ?? 'Pix';
	const dados: [NomeIcone, string, string | null | undefined][] = [
		['usuario', 'Cliente', [cliente.discordId && `<@${cliente.discordId}>`, cliente.nome && escrito(cliente.nome, 80), cliente.email && escrito(cliente.email, 80)].filter(Boolean).join(' · ') || NADA],
		...(p.categoria === 'raspadinha'
			? ([
					['ticket', 'Código da raspadinha', premio?.codigoId ? `final ${escrito(premio.codigoFinal ?? '?', 8)} · id ${escrito(premio.codigoId, 40)}` : 'Ainda não entregue'],
					['chave', 'Chave Pix', chavePix ? `${emCodigo(chavePix, 100)} (${daPix})` : pix?.mascarada ? `${escrito(pix.mascarada, 90)} (${daPix})` : 'Não informada: peça ao cliente no ticket'],
				] as Dado[])
			: ([
					['jogo', 'Usuário Roblox', contaDoRoblox(p)],
					['info', 'User ID', roblox.id ? emCodigo(roblox.id, 20) : roblox.usuario ? NADA : null],
				] as Dado[])),
		['usuarios', 'Conta', p.robux && p.robux.contas > 1 ? `${p.robux.conta} de ${p.robux.contas}${p.robux.total ? ` · ${emRobux(p.robux.total)} na compra toda` : ''}` : null],
		...(g
			? ([
					['jogo', 'Jogo', g.jogo ? escrito(g.jogo, 200) : NADA],
					['pacote', 'Gamepass', g.nome ? escrito(g.nome, 200) : NADA],
					['link', 'Link', linkDaGamepass(g.link)],
					['chat', 'Observações', g.observacoes && escrito(g.observacoes, 500)],
				] as Dado[])
			: []),
		['pacote', 'Produto', p.categoria === 'robux' ? produtoDeRobux(p) : null],
		['ticket', 'Participação', p.categoria === 'roleta' ? `#${p.numero}${premio?.codigoFinal ? ` (código final ${escrito(premio.codigoFinal, 8)})` : ''}` : null],
		['trofeu', 'Prêmio', p.categoria === 'roleta' ? (premio?.valor == null ? 'Aguardando o giro' : premio.valor ? emRobux(premio.valor) : 'Sem prêmio') : p.categoria === 'raspadinha' ? (premio?.valor === 0 ? 'Sem prêmio' : temPremio(p) ? `${premioDe(p)} no Pix` : 'Aguardando raspar') : null],
		['dinheiro', 'Valor pago', naoLocalizado(p) ? `${icone('aviso')} Pedido não localizado: confira o código antes de entregar` : p.valor ? `${escrito(p.valor, 30)}${forma ? ` · ${escrito(forma, 40)}` : ''}` : NADA],
		['pedido', 'Pedido', p.categoria === 'roleta' && p.idLoja ? emCodigo(p.idLoja, 80) : `#${p.numero}${p.idLoja ? ` · ${emCodigo(p.idLoja, 80)}` : ''}`],
		['calendario', 'Data', quando ? `<t:${segundos(quando)}:f>` : NADA],
		['suporte', 'Responsável', p.atendimento.atendenteId && `<@${p.atendimento.atendenteId}>`],
		['arquivo', 'Comprovante', p.atendimento.comprovante && escrito(p.atendimento.comprovante, 300)],
		['ampulheta', 'Status', `${icone(situacaoDe(p)[0])} ${situacaoDe(p)[1]}`],
	];
	return dados.filter((d): d is Dado => !!d[2]);
}
/** Para o painel, o ticket e o Kiro: a chave Pix sai escondida. */
export const camposDoPedido = (p: Pedido, quando?: number) => dadosDoPedido(p, quando).map(([i, nome, valor]) => `${icone(i)} **${nome}:** ${valor}`).join('\n');

// ---------- Em que pé está ----------

/** As etapas de cada pedido, da compra até a entrega. Cada uma é um estado separado. */
const ETAPAS: Record<Categoria, readonly string[]> = {
	robux: ['Compra confirmada', 'Aguardando entrega', 'Em entrega', 'Entregue'],
	gamepass: ['Compra confirmada', 'Ticket aberto', 'Em atendimento', 'Aguardando entrega', 'Entregue'],
	roleta: ['Participação confirmada', 'Resultado definido', 'Aguardando entrega', 'Em entrega', 'Entregue'],
	raspadinha: ['Compra confirmada', 'Resultado revelado', 'Aguardando entrega', 'Em entrega', 'Entregue'],
};
/** A etapa de agora. null = o pedido saiu do caminho (cancelado, reembolsado, não localizado). */
function etapaDe(p: Pedido): number | null {
	if (corDoPedido(p) === COR.vermelho || p.status === 'aguardando_pagamento') return null;
	const [passo, etapas] = [CAMINHO[p.categoria].indexOf(p.status), ETAPAS[p.categoria]];
	if (passo >= 0) return etapas.length - CAMINHO[p.categoria].length + passo;
	return ehPremio(p.categoria) && p.premio?.valor != null ? 1 : 0;
}
export function situacaoDe(p: Pedido): [NomeIcone, string] {
	const k = etapaDe(p);
	if (k === null) return [corDoPedido(p) === COR.vermelho ? 'cor_vermelho' : 'cor_amarelo', escrito(p.statusTexto, 120)];
	if (ehPremio(p.categoria) && p.premio?.valor === 0) return ['cor_cinza', `${ETAPAS[p.categoria][1]}: sem prêmio`];
	const nome = ETAPAS[p.categoria][k];
	return [nome === 'Entregue' || k === 0 ? 'cor_verde' : nome === 'Em entrega' || nome === 'Em atendimento' ? 'cor_azul' : 'cor_amarelo', nome];
}
/** As etapas numa linha: as feitas, a de agora em negrito e as que faltam. */
function caminhoDe(p: Pedido): string | null {
	const k = etapaDe(p);
	if (k === null || (ehPremio(p.categoria) && p.premio?.valor === 0)) return null;
	const etapas = ETAPAS[p.categoria];
	return etapas.map((nome, n) => (n < k || k === etapas.length - 1 ? `${icone('sucesso')} ${nome}` : n === k ? `${icone('ampulheta')} **${nome}**` : nome)).join(' → ');
}

// ---------- O cartão ----------

/** Qual das frases usar. null = o formato com o alerta: o pedido não foi localizado, ou foi pago e já está cancelado. */
export function festaDoEvento(e: Evento): Festa | null {
	const p = e.pedido;
	if (naoLocalizado(p)) return null;
	if (ehEntrega(e)) return festaDaEntrega(p);
	if (!/_(PAYMENT_APPROVED|RESULT_GENERATED)$/.test(e.tipo) || corDoPedido(p) === COR.vermelho) return null;
	if (ehDeNovo(e)) return 'atualizado';
	return festaDo(p, ehResultado(e));
}

const NOVO: Record<Categoria, [titulo: string, destaque: string]> = {
	robux: ['NOVO PEDIDO — ROBUX', 'Chegou pedido de Robux!'],
	gamepass: ['NOVO PEDIDO — GAMEPASS ROBLOX', 'Chegou pedido de Gamepass!'],
	roleta: ['NOVA PARTICIPAÇÃO — ROLETA ROBUX', 'Nova participação na Roleta!'],
	raspadinha: ['NOVA COMPRA — RASPADINHA PIX', 'Raspadinha na mão!'],
};
const DESCRICAO: Record<Categoria, (nome: string, item: string) => string[]> = {
	robux: (nome, item) => [`**${nome}** garantiu **${item}** na Rei dos Nitros!`, 'Agora é com a equipe: falta entregar.'],
	gamepass: (nome, item) => [`**${nome}** garantiu **${item}** na Rei dos Nitros!`, 'A entrega começa quando o cliente abre o ticket.'],
	roleta: (nome) => [`**${nome}** garantiu sua participação na Roleta Robux da Rei dos Nitros!`, 'Boa sorte e que venham os Robux!'],
	raspadinha: (nome) => [`**${nome}** garantiu sua raspadinha na Rei dos Nitros!`, 'Agora é hora de conferir o resultado!'],
};

interface Fala {
	icone: NomeIcone;
	titulo: string;
	/** O ícone já vem na frente. */
	destaque: string;
	frase: string[];
}
/** O que o cartão diz: os textos da Rei dos Nitros ou, com as frases variadas ligadas, um título e uma frase por vez. */
function falaDe(e: Evento, vez: number, variar: boolean): Fala {
	const p = e.pedido;
	const c = p.categoria;
	const festa = festaDoEvento(e);
	const fala = festa && falaDaFesta(p, festa, vez);
	const [nome, item] = [nomeDoCliente(p), itemDe(p, 80)];
	if (ehEntrega(e)) {
		const abriu = e.tipo === 'GAMEPASS_TICKET_OPENED';
		const entregue = ehConclusao(p.status);
		return {
			icone: abriu ? 'ticket' : 'pacote',
			titulo: abriu ? 'TICKET ABERTO — GAMEPASS' : 'ATUALIZAÇÃO DE ENTREGA',
			destaque: entregue && !variar ? `${icone('cor_verde')} Produto entregue com sucesso!` : fala && variar ? fala.titulo : `${icone(situacaoDe(p)[0])} ${situacaoDe(p)[1]}`,
			frase: [entregue && !variar ? `A entrega do pedido de **${nome}** foi concluída com sucesso pela equipe da Rei dos Nitros!` : (fala?.frase ?? `O pedido de **${nome}** precisa de atenção.`), caminhoDe(p) ?? ''],
		};
	}
	if (ehDeNovo(e)) return { icone: 'repetir', titulo: `PEDIDO ATUALIZADO — ${NOME_DO_CANAL[c].toUpperCase()}`, destaque: `${icone(ICONE_DO_CANAL[c])} ${item}`, frase: [fala?.frase ?? ''] };
	if (ehResultado(e)) {
		const premio = destaqueDe(p);
		return { icone: 'trofeu', titulo: `RESULTADO — ${NOME_DO_CANAL[c].toUpperCase()}`, destaque: variar && fala ? fala.titulo : (premio ?? (p.premio?.valor === 0 ? `${icone(ICONE_DO_CANAL[c])} ${c === 'roleta' ? 'A roleta parou!' : 'Raspadinha revelada!'}` : `${icone('aviso')} O site não disse o prêmio`)), frase: [fala?.frase ?? `Confira o resultado de **${nome}** no painel do site.`] };
	}
	const [titulo, destaque] = NOVO[c];
	// Pago e já cancelado, ou não localizado: os dados aparecem, sem comemorar
	if (!fala) return { icone: ICONE_DO_CANAL[c], titulo, destaque: `${icone('aviso')} ${naoLocalizado(p) ? 'Pedido não localizado' : escrito(p.statusTexto, 80)}`, frase: [`Confira antes de entregar qualquer coisa para **${nome}**.`] };
	return { icone: ICONE_DO_CANAL[c], titulo, destaque: variar ? fala.titulo : `${icone(ICONE_DO_CANAL[c])} ${destaque}`, frase: variar ? [fala.frase] : DESCRICAO[c](nome, item) };
}

/** O teste da loja não traz chave: mostro uma de mentira, para dar para ver como fica. */
const CHAVE_DE_TESTE = '000.000.000-00';

export interface ComoMostrar {
	/** Qual das frases usar. */
	vez?: number;
	/** Um título e uma frase diferentes por mensagem. */
	variar?: boolean;
	/** O endereço da skin (o anexo), e se ela é mesmo a do cliente. */
	skin?: { url: string; certa: boolean } | null;
}
export function mensagemDoEvento(e: Evento, { vez = 0, variar = false, skin = null }: ComoMostrar = {}) {
	const p = e.pedido;
	const entrega = ehEntrega(e);
	const fala = falaDe(e, vez, variar);
	const quando = entrega ? e.em : (p.pagoEm ?? p.criadoEm ?? e.em);
	// Inteira só no canal da Raspadinha, onde a equipe paga; no das entregas sai escondida
	const chave = !entrega && p.categoria === 'raspadinha' ? (e.chavePix ?? (e.teste ? CHAVE_DE_TESTE : null)) : null;
	const perfil = userIdDe(p.roblox.id);
	const entregar = e.teste ? null : botaoEntregue(p);
	const cartao = montarCartao({
		titulo: `${icone(e.teste ? 'teste' : fala.icone)} ${e.teste ? 'TESTE · ' : ''}${fala.titulo}`,
		destaque: `**${fala.destaque}**`,
		imagem: skin && { url: skin.url, legenda: skin.certa ? `Skin de @${p.roblox.usuario ?? p.roblox.id} no Roblox` : 'Rei dos Nitros' },
		citacao: fala.frase.filter(Boolean),
		blocos: [
			{
				titulo: 'Informações',
				linhas: dadosDoPedido(p, quando, chave).map(([i, nome, valor]) => [`${icone(i)} ${nome}`, valor] as const),
				extras: e.substitui && !ehDeNovo(e) ? [`${icone('info')} Substitui o pedido provisório #${e.substitui}.`] : [],
			},
		],
		botoes: [
			[...(entregar ? [entregar] : []), ...(e.teste ? [] : [botao(`${ID_PLP.abrir}:${p.numero}`, 'Abrir pedido', { estilo: ButtonStyle.Primary, emoji: icone('olho') })])],
			[...(perfil ? [botaoLink('Ver Perfil', linkDoPerfil(perfil), icone('usuario'))] : []), ...(ehConclusao(p.status) ? [botaoLink(PRODUTOS[p.categoria].comprar.rotulo, linkDe(servidorDosPedidos() ?? '', p.categoria), icone('carrinho'))] : [])],
		],
		rodape: [
			...(skin && !skin.certa ? ['A skin do cliente não pôde ser carregada agora.'] : []),
			...(entregar?.data.disabled ? [`${icone('info')} ${maiuscula(faltaNoPedido(p) ?? 'este pedido ainda não pode ser entregue')}.`] : []),
			...(e.teste ? ['Mensagem de teste: nenhum cliente comprou nada.'] : []),
		],
		cor: corDoPedido(p, ehResultado(e)) ?? COR.verde,
	});
	return { components: [cartao], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** O Discord recusou a mensagem completa: o pedido aparece mesmo assim, e os dados ficam a um clique. */
const versaoSimples = (e: Evento): ReturnType<typeof mensagemDoEvento> => ({
	components: [
		container(
			[
				texto(`## ${e.teste ? 'TESTE · ' : ''}${falaDe(e, 0, false).titulo}\n**PEDIDO**\n#${e.pedido.numero}\n-# O Discord não aceitou a mensagem completa.${e.teste ? '' : ' Abra o pedido para ver os dados.'}`),
				...(e.teste ? [] : [linha(botao(`${ID_PLP.abrir}:${e.pedido.numero}`, 'Abrir pedido', { estilo: ButtonStyle.Primary }))]),
			],
			corDoPedido(e.pedido, ehResultado(e)),
		),
	],
	flags: MessageFlags.IsComponentsV2,
	allowedMentions: { parse: [] },
});

/** O "Produto Entregue". Apagado enquanto não há o que entregar; null quando o pedido já terminou ou os Prêmios cuidam dele. */
export function botaoEntregue(p: Pedido) {
	if (ehFinal(p.status) || premiosCuidam(p.categoria) || (ehPremio(p.categoria) && p.premio?.valor === 0)) return null;
	const pronto = !faltaNoPedido(p) && proximosStatus(p).some(ehConclusao);
	return botao(`${ID_PLP.entregar}:${p.numero}`, 'Produto Entregue', { estilo: ButtonStyle.Success, emoji: icone('pacote'), desativado: !pronto });
}
/** Os próximos status e, por fim, o Produto Entregue. `onde`: p = painel só da pessoa, t = o cartão dentro do ticket. */
export function botoesDeStatus(p: Pedido, onde: 'p' | 't') {
	const entregar = botaoEntregue(p);
	return [
		...proximosStatus(p)
			.filter((s) => !ehConclusao(s))
			.map((s) => botao(`${ID_PLP.mudar}:${p.numero}:${s}:${onde}`, s === 'em_atendimento' ? 'Assumir' : NOME_DO_STATUS[s], { estilo: ButtonStyle.Primary, emoji: icone(s === 'em_atendimento' ? 'suporte' : s === 'em_entrega' ? 'entrega' : 'ampulheta') })),
		...(entregar ? [entregar] : []),
	];
}

// ---------- Postar ----------

const espera = { vezes: 0, proxima: 0 };
/** A espera depois da primeira falha (os testes encurtam). */
export const esperaDosAvisos = { base: 15_000, maior: 10 * 60_000 };
let postando: Promise<void> | null = null;
let erroDosAvisos: { em: number; motivo: string } | null = null;
export const ultimoErroDosAvisos = () => erroDosAvisos;
export const porAvisar = () => verPedidos().avisos.length;
/** Quando o último teste saiu em cada canal. */
export const testesPostados = new Map<CanalDePedido, number>();

/** Posta o que ainda não saiu, na ordem. Um canal com problema espera e não segura os outros. */
export function postarAvisos(guild: Guild): Promise<void> {
	postando ??= (async () => {
		if (Date.now() < espera.proxima) return;
		const falhas = new Map<CanalDePedido, string>();
		for (const a of verPedidos().avisos) {
			if (falhas.has(a.canal)) continue;
			const motivo = await postarUm(guild, a);
			if (motivo) falhas.set(a.canal, motivo);
			else mudarPedidos((d) => void (d.avisos = d.avisos.filter((x) => x.id !== a.id)));
		}
		const motivo = [...falhas].map(([c, m]) => `${NOME_DO_CANAL[c]}: ${m}`).join('; ') || null;
		espera.vezes = motivo ? espera.vezes + 1 : 0;
		espera.proxima = motivo ? Date.now() + Math.min(esperaDosAvisos.maior, esperaDosAvisos.base * 2 ** Math.min(espera.vezes - 1, 6)) : 0;
		if (motivo && motivo !== erroDosAvisos?.motivo) void registrarEvento(guild, 'pedidos.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', 'o aviso no canal'], ['Motivo', escrito(motivo, 400)], ['Esperando', String(porAvisar())]] });
		erroDosAvisos = motivo ? { em: Date.now(), motivo } : null;
	})().finally(() => void (postando = null));
	return postando;
}

const PRAZO_DA_SKIN = 8_000;
/** Com o Roblox parado, os cartões seguintes nem esperam por ele. */
let semSkinAte = 0;
/** A skin do cliente ao lado do título ou, se ela não carregou, a imagem da loja. */
export async function skinDoEvento(guild: Guild, canal: Parameters<typeof permissoesFaltando>[1], e: Evento): Promise<{ skin: ComoMostrar['skin']; files: AttachmentBuilder[] }> {
	const { categoria, roblox } = e.pedido;
	const id = userIdDe(roblox.id);
	const noSite = roblox.avatar ?? roblox.rosto;
	if (categoria === 'raspadinha' || !(id || noSite)) return { skin: null, files: [] };
	// Sem poder anexar, vai o endereço que o site mandou, já conferido: só do Roblox
	if (permissoesFaltando(guild, canal, ['AttachFiles']).length) return { skin: noSite ? { url: noSite, certa: true } : null, files: [] };
	let imagem = imagemPadrao();
	if (Date.now() >= semSkinAte) {
		const limite = AbortSignal.timeout(PRAZO_DA_SKIN);
		imagem = (await skinDoCliente({ ...roblox, id }, limite)) ?? imagem;
		if (!imagem.certa && limite.aborted) semSkinAte = Date.now() + 60_000;
	}
	return { skin: { url: `attachment://${imagem.nome}`, certa: imagem.certa }, files: [comoArquivo(imagem)] };
}

/** null = saiu (ou não precisa mais sair). */
async function postarUm(guild: Guild, a: Readonly<Aviso>): Promise<string | null> {
	const e = eventoDoAviso(a);
	if (!e || !estaLigado(guild.id, a.canal)) return null;
	const problema = problemaDoCanalDePedido(guild, a.canal);
	if (problema) return problema;
	const canal = canalDeTexto(guild, canalDe(guild.id, a.canal))!;
	const festa = festaDoEvento(e);
	const vez = (festa && verPedidos().falas?.[festa]) || 0;
	try {
		const { skin, files } = await skinDoEvento(guild, canal, e);
		const variar = usaFrasesVariadas(guild.id);
		// O código é o mesmo para o mesmo evento: se eu cair entre mandar e gravar, o Discord não repete
		const m = await comVersaoSimples<MessageCreateOptions, { id: string }>({ ...mensagemDoEvento(e, { vez, variar, skin }), files }, () => versaoSimples(e), (x) => mandar(canal, x, { codigo: codigoDe('pedido-da-loja', a.id, canal.id) }));
		// Os da compra e do resultado acompanham o pedido; os das entregas são um passo cada, e ficam como saíram
		if (!e.teste && a.canal !== 'entregas') guardarCartao({ guild: guild.id, canal: canal.id, mensagem: m.id, pedido: e.pedido.numero, tipo: e.tipo, dados: JSON.stringify({ em: e.em, substitui: e.substitui, vez, variar }) });
		if (festa) mudarPedidos((d) => void (d.falas[festa] = vez + 1));
		if (e.teste) testesPostados.set(a.canal, Date.now());
		return null;
	} catch (erro) {
		return explicarErro(erro);
	}
}

/** Mudou um canal: tenta já, sem esperar a pausa da falha anterior. */
export function avisarJa(guild: Guild): Promise<void> {
	espera.vezes = 0;
	espera.proxima = 0;
	return postarAvisos(guild);
}
export function _zerarAvisos() {
	espera.vezes = 0;
	espera.proxima = 0;
	erroDosAvisos = null;
	testesPostados.clear();
}
