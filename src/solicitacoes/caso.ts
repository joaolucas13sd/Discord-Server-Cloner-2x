import { MessageFlags, type Client, type Guild, type Message } from 'discord.js';
import { buscarFicha } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { icone } from '../emojis';
import { emailCadastrado, lerConfig as lerIdentificacao, naLista, naListaDoSite, verAndamento, type CompraNaLista } from '../identificacao/dados';
import { envioDeEmail } from '../identificacao/envio';
import { carregarCompra, type SituacaoDaCompra } from '../identificacao/pedido';
import type { FalaDoTicket } from '../ia/atendente';
import { iaConfigurada } from '../ia/provedor';
import { contarPedido, lerIa, salvarIa } from '../ia/dados';
import { acharEvento, situacaoDoEvento } from '../logs/dados';
import { COR_DO_LOG, escrito, registrarEvento, type Registro } from '../logs/registrar';
import { buscarCatalogo, buscarComprasDoCliente, buscarComprasPorEmail, formatarPreco, lojaConfigurada } from '../loja/ereemby';
import { temaConectado } from '../loja/tema';
import { esconderPix, lerChavePix } from '../premios/formatos';
import { chamarEquipe } from '../tickets/atendimento';
import { acharOpcao, acharPainel, numeroDoTicket, verTickets, type DadosTickets } from '../tickets/dados';
import { avisoNoTicket } from '../tickets/mensagens';
import { insistir, servidorPronto } from '../util/discord';
import { mandarNaDm } from '../util/membros';
import { comTrava } from '../util/trava';
import { canalDeTexto, trecho, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { analisar, type Fatos } from './analise';
import {
	NOME_DO_RESULTADO,
	NOME_DO_TIPO,
	acharCaso,
	atualizarTermos,
	cargosDoCaso,
	casoDoTicket,
	cifrarPix,
	criarCaso,
	lerConfig,
	mudarCaso,
	servidoresComCasos,
	termosEmUso,
	termosGuardados,
	terminou,
	verCasos,
	type Caso,
	type TipoDeSolicitacao,
} from './dados';
import { cartaoDaCompra, cartaoDaEquipe, cartaoDoPagamento, cartaoDoResultado, nomeDaCompra, nomeDaEtapa } from './mensagens';
import { repetir } from '../util/acompanhar';

/**
 * O caminho de um reembolso ou de uma garantia no ticket: achar a compra (só as que são comprovadamente do
 * cliente), analisar pelos termos, responder, pedir a chave Pix e passar para a equipe. Quem paga, troca e
 * conclui é sempre uma pessoa.
 */

/** Depois disto, o ticket vai para uma pessoa. */
const MAX_ANALISES = 5;
const MAX_PERGUNTAS = 3;
const TERMOS_A_CADA = 6 * 60 * 60_000;
/** Aprovado e sem resposta sobre como receber: a equipe é avisada mesmo assim. */
const ESPERA_DO_PAGAMENTO = 60 * 60_000;

/** A IA pode analisar reembolsos e garantias neste servidor? */
export const analisaAqui = (guildId: string): boolean => lerConfig(guildId).ativo && iaConfigurada() && lojaConfigurada();

/** O que falta para a análise funcionar (vazio = pronta). */
export function oQueFalta(guildId: string): string[] {
	return [
		...(iaConfigurada() ? [] : ['a chave da IA (Tickets → IA de atendimento)']),
		...(lojaConfigurada() ? [] : ['a loja conectada (Produtos → Conectar loja)']),
		...(termosEmUso(guildId) ? [] : [temaConectado() ? 'os termos: use **Ler do site agora** em Termos' : 'os termos: conecte o tema do site (Produtos → Atualizações do site) ou escreva eles em **Termos**']),
	];
}

/** O cliente fala em reembolso ou garantia? Só para quando a IA não pode entender a conversa. */
export function falaDeReembolsoOuGarantia(t: string): TipoDeSolicitacao | null {
	if (/\breembols|\bestorn|dinheiro (?:de volta|devolvido)|devolv\w* (?:o |meu )*(?:dinheiro|valor)|cancelar (?:a |minha |essa |o |meu )*(?:compra|pedido)/i.test(t)) return 'reembolso';
	return /\bgarantia\b/i.test(t) ? 'garantia' : null;
}

const ticketDe = (guildId: string, canalId: string) => verTickets(guildId)?.abertos[canalId];
const numero = (c: Pick<Caso, 'ticket'>) => numeroDoTicket(c.ticket);

/** Uma linha para a IA saber em que pé está a solicitação deste ticket (null = não há uma). */
export function situacaoParaAIa(guildId: string, canalId: string): string | null {
	const c = casoDoTicket(guildId, canalId);
	if (!c) return null;
	const oQue = { compra: ' O cliente precisa escolher ou confirmar a compra no cartão acima.', pagamento: ' Ele usa os botões do cartão acima para dizer como quer receber.', negada: ' Se ele discordar, há um botão para pedir a análise de uma pessoa.' }[c.etapa as string] ?? '';
	return `Solicitação de ${c.tipo} #${c.numero}: ${nomeDaEtapa(c)}.${oQue}`;
}

/** O caso já está pronto para a análise (a compra foi escolhida ou o cliente respondeu a pergunta)? */
export const esperaAnalise = (guildId: string, canalId: string): boolean => {
	const c = casoDoTicket(guildId, canalId);
	return !!c && (c.etapa === 'analisar' || c.etapa === 'dados');
};

// ---------- Mensagens e registros ----------

async function mandarNoTicket(guild: Guild, canalId: string, p: Painel | { content: string }): Promise<string | null> {
	const canal = canalDeTexto(guild, canalId);
	const corpo = 'content' in p ? p : { ...p, flags: MessageFlags.IsComponentsV2 as const };
	const m = await canal?.send({ ...corpo, allowedMentions: { parse: [] } }).catch((e) => {
		console.warn('Reembolsos e garantias: não consegui escrever no ticket:', explicarErro(e));
		return null;
	});
	return m?.id ?? null;
}

const linhasDoRegistro = (c: Readonly<Caso>): NonNullable<Registro['linhas']> => [
	['Solicitação', `#${c.numero} · ${NOME_DO_TIPO[c.tipo]}`],
	['Ticket', `#${numero(c)} · <#${c.canalId}> (\`${c.canalId}\`)`],
	['Cliente', `<@${c.clienteId}>`],
	['Produto', c.compra ? `${escrito(c.compra.nome, 120)} · \`${c.compra.pedido}\`` : 'não identificado'],
	['Resultado', c.resultado ? NOME_DO_RESULTADO[c.resultado] : 'sem análise'],
	['Regra dos termos', c.regra ? `${escrito(c.secao, 80)}: ${escrito(c.regra, 300)}` : 'nenhuma'],
	...(c.observacao ? ([['Observação', escrito(c.observacao, 300)]] as [string, string][]) : []),
	['Atendimento', c.responsavelId ? `<@${c.responsavelId}>` : 'ninguém ainda'],
	['Status', nomeDaEtapa(c)],
];
export function registrar(guild: Guild, evento: 'analise' | 'status' | 'pix', c: Readonly<Caso>, r: Pick<Registro, 'cor' | 'por'> & { titulo?: string } = {}) {
	const nome = `solicitacoes.${evento}`;
	const achado = evento === 'analise' ? acharEvento(nome) : null;
	// No canal das solicitações, o cartão já é o registro da análise
	const { canalId } = lerConfig(guild.id);
	if (achado && canalDeTexto(guild, canalId) && situacaoDoEvento(guild.id, achado.modulo, achado.evento).canalId === canalId) return;
	void registrarEvento(guild, nome, { ...r, linhas: linhasDoRegistro(c) });
}

/** Põe (ou atualiza) o cartão da equipe: no canal escolhido, ou no próprio ticket quando não há um. */
export function publicarCartao(guild: Guild, n: number): Promise<void> {
	return comTrava(`solicitacao:${guild.id}:${n}`, async () => {
		const c = acharCaso(guild.id, n);
		if (!c) return;
		const mensagem = { ...cartaoDaEquipe(c, numero(c)), flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
		try {
			if (c.cartao) {
				const { cartao } = c;
				const canal = canalDeTexto(guild, cartao.canalId);
				return void (await insistir(async () => canal?.messages.edit(cartao.mensagemId, mensagem)));
			}
			const escolhido = canalDeTexto(guild, lerConfig(guild.id).canalId);
			// Negada ou ainda em conversa, ela só vai para o canal da equipe
			const canal = escolhido ?? (c.etapa === 'equipe' ? canalDeTexto(guild, c.canalId) : undefined);
			if (!canal) return;
			const m = await insistir(() => canal.send(mensagem));
			mudarCaso(guild.id, n, (x) => void (x.cartao = { canalId: canal.id, mensagemId: m.id }));
		} catch (e) {
			console.warn(`Reembolsos e garantias: não consegui postar o cartão da solicitação #${n}:`, explicarErro(e));
		}
	});
}

/** Marca os responsáveis no ticket, dá acesso a eles e deixa o cartão com os dados. A IA para. */
export async function chamarResponsaveis(guild: Guild, n: number): Promise<void> {
	const c = mudarCaso(guild.id, n, (x) => {
		x.etapa = 'equipe';
		x.avisada = true;
	});
	if (!c) return;
	const cargos = cargosDoCaso(guild, c.tipo);
	const dados = verTickets(guild.id);
	const t = dados?.abertos[c.canalId];
	const o = dados && t ? acharOpcao(acharPainel(dados as DadosTickets, t.painelId), t.opcaoId) : undefined;
	const oQue = c.resultado === 'valido' ? (c.tipo === 'reembolso' ? 'reembolso **dentro dos termos**, para pagar' : 'garantia **considerada válida**, para trocar o produto') : `pedido de ${c.tipo} para uma pessoa analisar`;
	const linhas = [
		`${oQue} · solicitação #${c.numero}`,
		...(c.compra ? [`-# ${icone('carrinho')} ${nomeDaCompra(c)} · pedido \`${c.compra.pedido}\``] : []),
		...(c.motivo ? [`-# ${icone('chat')} Motivo: ${trecho(c.motivo, 250)}`] : []),
	];
	await publicarCartao(guild, n);
	await chamarEquipe(guild, c.canalId, 'precisa-equipe', linhas.join('\n'), { marcar: cargos.length > 0 || o?.marcarEquipe !== false, cargos });
	const ci = lerIa(guild.id);
	ci.estatisticas.chamouEquipe++;
	salvarIa(guild.id, ci, { logo: false });
}

/** Passa o caso para uma pessoa. `aviso`: o que o cliente lê antes. */
async function paraUmaPessoa(guild: Guild, c: Readonly<Caso>, observacao: string, aviso = 'Seu caso precisa ser conferido por uma pessoa da equipe, porque não consegui confirmar tudo só pelos termos e pelos dados da compra. Ela continua com você por aqui.'): Promise<string | null> {
	const novo = mudarCaso(guild.id, c.numero, (x) => {
		x.etapa = 'equipe';
		x.resultado = 'humano';
		x.observacao = observacao.slice(0, 500);
	});
	if (!novo) return null;
	const id = await mandarNoTicket(guild, c.canalId, { content: aviso });
	registrar(guild, 'analise', novo, { cor: COR_DO_LOG.atencao });
	await chamarResponsaveis(guild, c.numero);
	return id;
}

// ---------- A compra ----------

/** `nenhuma`: a loja respondeu, e não há compra. */
type Compras = { compras: CompraNaLista[] } | { confirmar: true } | { falha: string; nenhuma?: true };

/** As compras que são comprovadamente deste cliente: o e-mail confirmado ou o Discord ligado à conta na loja. `canalId`: o ticket dele (null = todas, fora de um ticket). */
export async function comprasDoCliente(guild: Guild, canalId: string | null, donoId: string): Promise<Compras> {
	const a = canalId ? verAndamento(guild.id, canalId) : undefined;
	if (a?.escolhida) return { compras: [a.escolhida] };
	if (a?.compras.length) return { compras: a.compras };
	if (integracaoAqui(guild.id)) {
		// A conta do site ligada a este Discord; sem ela (ou com a API fora), seguem as outras formas
		const doSite = await buscarFicha(guild, donoId).then((f) => naListaDoSite(f.pedidos), () => []);
		if (doSite.length) return { compras: doSite };
	}
	const email = emailCadastrado(guild.id, donoId);
	try {
		if (email) {
			const compras = naLista(await buscarComprasPorEmail(email));
			if (compras.length) return { compras };
		}
		// Sem a permissão customers:read, a loja não diz de quem é a compra: aí só o e-mail confirma
		const doDiscord = await buscarComprasDoCliente(donoId, 25).catch((e) => {
			if ((e as { tipo?: string }).tipo === 'permissao') return [];
			throw e;
		});
		// A lista não traz o número de cada item: ele vem do pedido, na hora de analisar
		const compras = doDiscord.flatMap((c) => c.itens.map((i, n): CompraNaLista => ({ pedido: c.id, item: `#${n}`, nome: i.nome.replace(/\s+/g, ' ').slice(0, 150), valor: c.itens.length === 1 ? c.total : i.preco * i.quantidade, em: c.pagoEm })));
		if (compras.length) return { compras };
	} catch (e) {
		return { falha: `a loja não respondeu (${e instanceof Error ? e.message : String(e)})` };
	}
	const c = lerIdentificacao(guild.id);
	return c.ativo && (envioDeEmail() || c.discordVale) ? { confirmar: true } : { falha: 'não achei uma compra ligada a este cliente', nenhuma: true };
}

const igual = (t: string) => t.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
/** A compra como está agora na loja, com o item certo. */
export async function abrirCompra(guild: Guild, p: CompraNaLista, donoId: string): Promise<SituacaoDaCompra | null> {
	const guildId = guild.id;
	if (!p.item.startsWith('#')) return carregarCompra(guildId, p.pedido, p.item, { guild, donoId, nome: p.nome });
	const primeira = await carregarCompra(guildId, p.pedido);
	const itens = primeira?.compra.itens ?? [];
	const item = itens.length === 1 ? itens[0] : itens.find((x) => igual(x.nome).slice(0, 150).trim() === igual(p.nome));
	return item ? carregarCompra(guildId, p.pedido, item.id) : null;
}

export async function fatosDaCompra(s: SituacaoDaCompra): Promise<Fatos> {
	// Sem o catálogo, a análise segue sabendo que o anúncio não foi encontrado
	const cat = await buscarCatalogo().catch(() => null);
	const doNome = cat?.produtos.filter((p) => igual(p.name) === igual(s.item.nome)) ?? [];
	const produto = cat?.produtos.find((p) => p.id === s.item.produtoId) ?? (doNome.length === 1 ? doNome[0] : undefined);
	const variantes = produto ? (cat?.porProduto.get(produto.id) ?? []) : [];
	return {
		produto: s.item.nome,
		categoria: (produto?.category_id && cat?.categorias.get(produto.category_id)) || null,
		anuncio: produto ? [produto.resumo?.regras, ...variantes.map((v) => v.resumo?.regras)].filter(Boolean).join('\n').slice(0, 2500) : null,
		descricao: (produto?.resumo?.texto ?? '').replace(/\s+/g, ' ').slice(0, 500),
		pedido: s.compra.id,
		valor: formatarPreco(s.valor),
		quantidade: s.item.quantidade,
		pagamento: s.compra.pagamento,
		compradoEm: s.compra.criadaEm,
		entrega: s.status,
		detalheDaEntrega: s.detalhe,
		entregas: s.item.entregas,
		entregueEm: s.entregueEm,
	};
}

/** Outra solicitação que já cuidou (ou está cuidando) desta mesma compra. */
const repetida = (guildId: string, c: Readonly<Caso>) => verCasos(guildId).find((x) => x.numero !== c.numero && x.compra?.pedido === c.compra?.pedido && x.compra?.nome === c.compra?.nome && (x.etapa === 'concluida' || x.etapa === 'equipe' || x.etapa === 'pagamento'));

// ---------- O pedido do cliente ----------

/** Quem começa a identificação da compra no ticket (cliques.ts liga: importar direto daqui faria um ciclo). */
export const ligacoes: { identificar: ((guild: Guild, canalId: string) => Promise<void>) | null } = { identificar: null };

export interface Atendido {
	/** false = não era sobre isto: a IA responde normalmente. */
	feito: boolean;
	/** A última mensagem mandada, para a IA saber até onde já respondeu. */
	mensagemId: string | null;
}
const feito = (mensagemId: string | null): Atendido => ({ feito: true, mensagemId });

/**
 * O cliente quer um reembolso ou usar a garantia (`tipo`), ou respondeu o que faltava num pedido aberto (`tipo` null).
 * Lança ErroDaIa quando a IA não responde: a solicitação fica guardada em "analisar".
 */
export async function atenderSolicitacao(guild: Guild, canalId: string, tipo: TipoDeSolicitacao | null, conversa: FalaDoTicket[]): Promise<Atendido> {
	const t = ticketDe(guild.id, canalId);
	if (!t) return feito(null);
	let c = casoDoTicket(guild.id, canalId);
	if (!c) {
		if (!tipo) return { feito: false, mensagemId: null };
		c = criarCaso(guild.id, { canalId, ticket: t.numero, clienteId: t.donoId, tipo });
	}
	// Já respondi "não" e ele continua pedindo: quem decide agora é uma pessoa
	if (c.etapa === 'negada') return feito(await paraUmaPessoa(guild, c, `o cliente discordou da análise. Antes: ${c.motivo || 'sem motivo'}`, 'Entendi. Vou pedir para uma pessoa da equipe analisar o seu caso. Ela continua com você por aqui.'));
	if (c.etapa === 'pagamento') return feito(await mandarNoTicket(guild, canalId, { content: 'Seu reembolso já atende aos termos. Só falta você dizer como prefere receber, nos botões da mensagem acima.' }));
	if (c.etapa === 'equipe') return feito(await mandarNoTicket(guild, canalId, { content: `O seu pedido de ${c.tipo} já está com a equipe responsável, que responde por aqui.` }));
	if (c.etapa === 'compra') {
		const r = await comprasDoCliente(guild, canalId, t.donoId);
		if ('falha' in r) return feito(await paraUmaPessoa(guild, c, r.falha, 'Não consegui confirmar a sua compra sozinho. Deixe aqui o número do pedido, se tiver, que uma pessoa da equipe confere e continua com você.'));
		if ('confirmar' in r) {
			if (!ligacoes.identificar) return feito(await paraUmaPessoa(guild, c, 'não achei uma compra ligada a este cliente'));
			await ligacoes.identificar(guild, canalId);
			return feito(await mandarNoTicket(guild, canalId, { content: `Para analisar o seu pedido de ${c.tipo}, preciso confirmar a compra. Informe o e-mail usado nela no cartão "Identificar a compra" aqui no ticket e escolha o pedido: assim que você escolher, eu analiso.` }));
		}
		if (r.compras.length > 1) {
			c = mudarCaso(guild.id, c.numero, (x) => void (x.opcoes = r.compras.slice(0, 25)))!;
			return feito(await mandarNoTicket(guild, canalId, cartaoDaCompra(c)));
		}
		c = mudarCaso(guild.id, c.numero, (x) => {
			x.compra = r.compras[0];
			x.etapa = 'analisar';
		})!;
	}
	return analisarCaso(guild, c, conversa);
}

async function analisarCaso(guild: Guild, c: Readonly<Caso>, conversa: FalaDoTicket[]): Promise<Atendido> {
	const { compra } = c;
	if (!compra) return feito(await paraUmaPessoa(guild, c, 'a compra não foi identificada'));
	if (c.analises >= MAX_ANALISES || c.perguntas > MAX_PERGUNTAS) return feito(await paraUmaPessoa(guild, c, 'várias perguntas depois, ainda faltam dados para decidir'));
	const outra = repetida(guild.id, c);
	if (outra) return feito(await paraUmaPessoa(guild, c, `esta compra já tem a solicitação #${outra.numero} (${nomeDaEtapa(outra)})`));
	if (!termosEmUso(guild.id)) await atualizarTermos(guild.id);
	const termos = termosEmUso(guild.id);
	if (!termos) return feito(await paraUmaPessoa(guild, c, 'os termos da loja não estão disponíveis para a consulta'));
	let s: SituacaoDaCompra | null;
	try {
		s = await abrirCompra(guild, compra, c.clienteId);
	} catch (e) {
		return feito(await paraUmaPessoa(guild, c, `não consegui abrir o pedido na loja (${e instanceof Error ? e.message : String(e)})`));
	}
	if (!s) return feito(await paraUmaPessoa(guild, c, 'o pedido não existe mais na loja'));
	const fatos = await fatosDaCompra(s);
	mudarCaso(guild.id, c.numero, (x) => {
		x.entregueEm = fatos.entregueEm;
		x.compra = { ...compra, item: s.item.id };
		x.etapa = 'analisar';
	});
	contarPedido(guild.id);
	const p = await analisar({ tipo: c.tipo, fatos, termos, conversa });
	// Enquanto a IA pensava, a equipe entrou ou o ticket fechou
	if (acharCaso(guild.id, c.numero)?.etapa !== 'analisar' || !ticketDe(guild.id, c.canalId)?.ia.ligada) return feito(null);
	if (p.resultado === 'outro_assunto') {
		mudarCaso(guild.id, c.numero, (x) => void (x.etapa = 'cancelada'));
		return { feito: false, mensagemId: null };
	}
	if (p.resultado === 'falta_dado') {
		mudarCaso(guild.id, c.numero, (x) => {
			x.etapa = 'dados';
			x.analises++;
			x.perguntas++;
			x.tipo = p.tipo;
			x.motivo = p.motivo || x.motivo;
		});
		return feito(await mandarNoTicket(guild, c.canalId, { content: p.pergunta }));
	}
	const { resultado } = p;
	const { pedirPix } = lerConfig(guild.id);
	const novo = mudarCaso(guild.id, c.numero, (x) => {
		x.analises++;
		Object.assign(x, { tipo: p.tipo, motivo: p.motivo, regra: p.regra, secao: p.secao, resultado, observacao: p.porque });
		x.etapa = resultado === 'invalido' ? 'negada' : resultado === 'valido' && p.tipo === 'reembolso' && pedirPix ? 'pagamento' : 'equipe';
	})!;
	if (resultado === 'humano') return feito(await paraUmaPessoa(guild, novo, p.porque));
	const id = await mandarNoTicket(guild, c.canalId, cartaoDoResultado(novo, { ...p, pedirPix }));
	registrar(guild, 'analise', novo, { cor: resultado === 'valido' ? COR_DO_LOG.bom : COR_DO_LOG.ruim });
	if (novo.etapa === 'equipe') await chamarResponsaveis(guild, novo.numero);
	else await publicarCartao(guild, novo.numero);
	return feito(id);
}

/** A IA não pôde analisar (limite ou fora do ar), ou o cliente quer uma pessoa: o pedido vai para os responsáveis. false = não era um reembolso nem uma garantia. */
export async function encaminharSemAnalise(guild: Guild, canalId: string, falas: string[], motivo: string): Promise<boolean> {
	if (!lerConfig(guild.id).ativo) return false;
	const t = ticketDe(guild.id, canalId);
	let c = casoDoTicket(guild.id, canalId);
	if (c && !['compra', 'analisar', 'dados', 'negada'].includes(c.etapa)) return false;
	const tipo = falas.map(falaDeReembolsoOuGarantia).filter(Boolean).at(-1) ?? null;
	if (!t || (!c && !tipo)) return false;
	c ??= criarCaso(guild.id, { canalId, ticket: t.numero, clienteId: t.donoId, tipo: tipo! });
	const escolhida = verAndamento(guild.id, canalId)?.escolhida;
	if (!c.compra && escolhida) c = mudarCaso(guild.id, c.numero, (x) => void (x.compra = escolhida))!;
	await paraUmaPessoa(guild, c, motivo, 'Recebi o seu pedido. Uma pessoa da equipe analisa e continua com você por aqui.');
	return true;
}

/** O cliente escolheu a compra pelo Sistema de Compras: há uma solicitação esperando por ela? */
export function compraEscolhida(guildId: string, canalId: string, compra: CompraNaLista): boolean {
	const c = casoDoTicket(guildId, canalId);
	if (c?.etapa !== 'compra') return false;
	mudarCaso(guildId, c.numero, (x) => {
		x.compra = compra;
		x.etapa = 'analisar';
	});
	return true;
}

// ---------- A chave Pix ----------

/** Guarda como o cliente quer receber e avisa os responsáveis (uma vez só). */
export async function escolherPagamento(guild: Guild, n: number, como: { pix: string } | 'saldo'): Promise<'ok' | 'invalida' | 'tarde'> {
	const lida = como === 'saldo' ? null : lerChavePix(como.pix);
	if (como !== 'saldo' && !lida) return 'invalida';
	const antes = acharCaso(guild.id, n);
	if (!antes || antes.tipo !== 'reembolso' || antes.resultado !== 'valido' || (antes.etapa !== 'pagamento' && antes.etapa !== 'equipe')) return 'tarde';
	const c = mudarCaso(guild.id, n, (x) => {
		x.pagamento = lida ? 'pix' : 'saldo';
		x.pix = lida && cifrarPix(guild.id, x, lida.chave);
		x.pixMascarada = lida && `${esconderPix(lida.chave)} (${lida.tipo})`;
	})!;
	await mandarNoTicket(guild, c.canalId, cartaoDoPagamento(c));
	if (c.avisada) await publicarCartao(guild, n);
	else await chamarResponsaveis(guild, n);
	registrar(guild, 'status', acharCaso(guild.id, n)!, { titulo: 'O cliente escolheu como receber' });
	return 'ok';
}

/** O cliente escreveu a chave Pix no ticket, em vez de usar o botão: guardo e apago a mensagem. true = era a chave. */
export async function receberPixNaConversa(m: Message<true>): Promise<boolean> {
	const c = casoDoTicket(m.guildId, m.channelId);
	if (!c || c.clienteId !== m.author.id || c.tipo !== 'reembolso' || c.resultado !== 'valido' || (c.etapa !== 'pagamento' && !(c.etapa === 'equipe' && !c.pagamento)) || !lerConfig(m.guildId).pedirPix) return false;
	const chave = m.content.trim().replace(/^(?:(?:a |o )?(?:minha |meu )?(?:chave|pix|cpf|cnpj|telefone|celular|e-?mail|aleat[oó]ria)\b[\s:=-]*(?:[ée]\s+|do\s+|da\s+)?)+/i, '').trim();
	if (!lerChavePix(chave)) return false;
	const apagou = await m.delete().then(
		() => true,
		() => false,
	);
	await escolherPagamento(m.guild, c.numero, { pix: chave });
	if (!apagou) await mandarNoTicket(m.guild, m.channelId, { content: 'Guardei a sua chave, mas não consegui apagar a mensagem em que ela está. Apague você, por segurança.' });
	return true;
}

// ---------- A equipe termina ----------

/** Encerra e avisa o cliente, no ticket ou na DM. Devolve o que dizer sobre o aviso; null = ela já tinha terminado. */
export async function concluir(guild: Guild, n: number, por: string, recusa: string | null): Promise<string | null> {
	const antes = acharCaso(guild.id, n);
	if (!antes || terminou(antes)) return null;
	const c = mudarCaso(guild.id, n, (x) => {
		x.etapa = recusa === null ? 'concluida' : 'recusada';
		x.responsavelId ??= por;
		if (recusa !== null) x.observacao = recusa;
	})!;
	registrar(guild, 'status', c, { por, cor: recusa === null ? COR_DO_LOG.bom : COR_DO_LOG.ruim });
	void publicarCartao(guild, n);
	const oQue = nomeDaCompra(c);
	const texto =
		recusa !== null
			? `${icone('info')} A equipe analisou o seu pedido de ${c.tipo} (**${oQue}**) e não aprovou.\n${trecho(recusa, 800)}`
			: c.tipo === 'reembolso'
				? `${icone('sucesso')} A equipe marcou o reembolso de **${oQue}** como feito${c.pagamento === 'pix' ? `, na chave PIX ${c.pixMascarada}` : c.pagamento === 'saldo' ? ', em saldo na loja' : ''}. Confira e, se algo não bater, avise por aqui.`
				: `${icone('sucesso')} A equipe marcou a garantia de **${oQue}** como atendida. Teste o produto e, se algo não bater, avise por aqui.`;
	const aviso = avisoNoTicket(texto, { users: [c.clienteId] });
	const noTicket = ticketDe(guild.id, c.canalId) && (await canalDeTexto(guild, c.canalId)?.send(aviso).then(() => true, () => false));
	const naDm = noTicket ? 'ok' : await mandarNaDm(guild.client, c.clienteId, aviso);
	return naDm === 'ok' ? 'Avisei o cliente.' : `Não consegui avisar o cliente: não há um ticket aberto dele, e ${naDm === 'fechada' ? 'a DM está fechada' : 'o Discord não entregou a DM'}.`;
}

// ---------- Relógio ----------

/** A cada 5 minutos: relê os termos quando passa da hora, avisa quem aprovou e ficou sem resposta e cancela o que ficou no meio de um ticket fechado. */
export async function cuidarDasSolicitacoes(client: Client): Promise<void> {
	const agora = Date.now();
	for (const guildId of servidoresComCasos()) {
		const guild = servidorPronto(client, guildId);
		if (!guild) continue;
		const { site, falha } = termosGuardados(guildId);
		const ultima = Math.max(site?.lidoEm ?? 0, falha?.em ?? 0);
		if (lerConfig(guildId).ativo && temaConectado() && agora - ultima > (falha ? TERMOS_A_CADA / 6 : TERMOS_A_CADA)) {
			const { mudou } = await atualizarTermos(guildId);
			if (mudou && site) void registrarEvento(guild, 'solicitacoes.termos', { linhas: [['O que mudou', 'os termos do site mudaram: a IA já usa o texto novo'], ['Tamanho', `${termosGuardados(guildId).site?.texto.length ?? 0} letras`]] });
		}
		for (const c of verCasos(guildId)) {
			if (terminou(c)) continue;
			const aberto = !!ticketDe(guildId, c.canalId);
			if (!aberto && (c.etapa === 'compra' || c.etapa === 'analisar' || c.etapa === 'dados')) {
				mudarCaso(guildId, c.numero, (x) => {
					x.observacao = 'o ticket fechou antes da análise';
					x.etapa = 'cancelada';
				});
			} else if (c.etapa === 'pagamento' && !c.avisada && agora - c.mudouEm > ESPERA_DO_PAGAMENTO) {
				mudarCaso(guildId, c.numero, (x) => void (x.observacao = 'o cliente ainda não disse como quer receber'));
				await chamarResponsaveis(guild, c.numero);
			}
		}
	}
}

let relogio: NodeJS.Timeout | undefined;
export function iniciarSolicitacoes(client: Client<true>) {
	pararSolicitacoes();
	const vez = () => cuidarDasSolicitacoes(client).catch((e) => console.warn('Reembolsos e garantias:', explicarErro(e)));
	relogio = repetir('Reembolsos e garantias', vez, 5 * 60_000);
	relogio.unref();
	setTimeout(vez, 20_000).unref();
}
export function pararSolicitacoes() {
	if (relogio) clearInterval(relogio);
	relogio = undefined;
}
