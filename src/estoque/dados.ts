import { randomBytes } from 'node:crypto';
import { mesclar, salvarModulo, verModulo } from '../armazenamento';
import { MODELO_ATUAL, visualDeAntes, visualPadrao } from './visual';
import type { ConfigEstoque, FormularioDoPedido, PainelDePedidos, PedidoEstoque, TextosDoPedido } from '../tipos';

const MODULO = 'estoque';
const MODULO_PEDIDOS = 'estoque_pedidos';
/** Pedidos guardados por servidor (quando passa disso, os mais antigos saem). */
export const LIMITE_PEDIDOS = 500;
/** Maior espera entre pedidos que dá para escolher, em minutos (24 horas). */
export const MAX_COOLDOWN = 24 * 60;
/** Painéis de pedir estoque por servidor. */
export const MAX_PAINEIS = 8;
/** O primeiro painel (o de antes de existir mais de um): as mensagens antigas, sem id, são dele. */
export const PRIMEIRO_PAINEL = 'principal';

export const PADRAO_TEXTOS_PEDIDO: Readonly<TextosDoPedido> = {
	titulo: 'Solicitar Produtos para Estoque',
	descricao: 'Peça um novo produto para que a equipe avalie e adicione à loja.',
	comoTitulo: 'Como funciona?',
	comoTexto:
		'Clique no botão abaixo e preencha o formulário com os detalhes do produto que gostaria de ver disponível. Sua solicitação será encaminhada para a equipe administrativa.',
	incluirTitulo: 'O que incluir',
	incluirLista: 'Nome claro do produto\nDescrição com características relevantes\nLink de referência (opcional, mas acelera a análise)',
	atencaoTitulo: 'Atenção',
	atencaoTexto: 'Há um cooldown de **{espera}** entre solicitações.\nDetalhes claros aumentam a chance da equipe aprovar o pedido.',
	prontoTitulo: 'Pronto para solicitar?',
	prontoTexto: 'Clique no botão abaixo para abrir o formulário.',
	botao: 'Solicitar Produto',
	rodape: '{bot} / {servidor} • {data}',
};

export const PADRAO_FORMULARIO: Readonly<FormularioDoPedido> = {
	titulo: 'Solicitar Produto para Estoque',
	produto: { rotulo: 'Nome do Produto', dica: 'Digite o nome do produto' },
	descricao: { rotulo: 'Descrição do Produto (opcional)', dica: 'Descreva o produto, suas características e detalhes', modo: 'opcional' },
	link: { rotulo: 'Link de Referência (opcional)', dica: 'URL de exemplo ou referência do produto', modo: 'opcional' },
};

export const PADRAO_COOLDOWN = 3;
/** Sem a barra de cor do lado. */
export const PADRAO_COR: number | null = null;
const COR_DE_ANTES = 0xffffff;
const PRONTO_DE_ANTES = 'Clique no botão ao lado para abrir o formulário.';

export const painelPadrao = (id: string, canalLogs: string | null = null): PainelDePedidos => ({
	id,
	canalLogs,
	mensagem: null,
	textos: { ...PADRAO_TEXTOS_PEDIDO },
	visual: visualPadrao(),
	formulario: structuredClone(PADRAO_FORMULARIO) as FormularioDoPedido,
	cooldown: PADRAO_COOLDOWN,
	cor: PADRAO_COR,
	total: 0,
	avisados: 0,
	criadoEm: Date.now(),
});

/** Antes dos painéis, a configuração era um painel só, com os campos soltos. */
interface ConfigAntiga {
	canalLogs?: string | null;
	mensagem?: PainelDePedidos['mensagem'];
	titulo?: string;
	descricao?: string;
	botao?: string;
	cooldown?: number;
	cor?: number | null;
	total?: number;
	avisados?: number;
}

function migrar(antiga: ConfigAntiga): PainelDePedidos {
	const p = painelPadrao(PRIMEIRO_PAINEL, antiga.canalLogs ?? null);
	p.visual = { ...visualDeAntes(), modelo: undefined };
	p.cor = COR_DE_ANTES;
	p.textos.prontoTexto = PRONTO_DE_ANTES;
	p.mensagem = antiga.mensagem ?? null;
	if (typeof antiga.titulo === 'string') p.textos.titulo = antiga.titulo;
	if (typeof antiga.descricao === 'string') p.textos.descricao = antiga.descricao;
	if (typeof antiga.botao === 'string') p.textos.botao = antiga.botao;
	if (typeof antiga.cooldown === 'number') p.cooldown = antiga.cooldown;
	if (antiga.cor !== undefined) p.cor = antiga.cor;
	p.total = antiga.total ?? 0;
	p.avisados = antiga.avisados ?? 0;
	p.criadoEm = antiga.mensagem?.enviadaEm ?? Date.now();
	return p;
}

/**
 * Um painel de antes do modelo novo: quem nunca mexeu na posição da imagem e do botão, na cor do botão
 * ou na barra passa para a aparência nova. Quem mexeu continua com a dele.
 */
function comModeloAtual(p: PainelDePedidos): PainelDePedidos {
	if (p.visual?.modelo) return p;
	const antes = mesclar(visualDeAntes(), p.visual);
	const cor = p.cor === undefined ? COR_DE_ANTES : p.cor;
	const deFabrica = antes.caixa && !antes.corDaImagem && !antes.imagemEmbaixo && !antes.botaoEmbaixo && antes.corDoBotao === 'azul' && cor === COR_DE_ANTES;
	if (!deFabrica) return { ...p, cor, visual: { ...antes, modelo: MODELO_ATUAL }, textos: { ...p.textos, prontoTexto: p.textos?.prontoTexto ?? PRONTO_DE_ANTES } };
	const { corDoBotao, imagemEmbaixo, botaoEmbaixo } = visualPadrao();
	const pronto = p.textos?.prontoTexto;
	return {
		...p,
		cor: PADRAO_COR,
		mensagem: p.mensagem ? { ...p.mensagem, refazer: true } : p.mensagem,
		visual: { ...antes, corDoBotao, imagemEmbaixo, botaoEmbaixo, modelo: MODELO_ATUAL },
		textos: { ...p.textos, prontoTexto: pronto === undefined || pronto === PRONTO_DE_ANTES ? PADRAO_TEXTOS_PEDIDO.prontoTexto : pronto },
	};
}

/** Uma cópia da configuração (para mudar, use salvarConfig). Servidor novo: já vem com um painel. */
export function lerConfig(guildId: string): ConfigEstoque {
	const salvo = verModulo<ConfigEstoque & ConfigAntiga>(guildId, MODULO);
	if (!salvo) return { paineis: [painelPadrao(PRIMEIRO_PAINEL)] };
	const copia = structuredClone(salvo) as ConfigEstoque & ConfigAntiga;
	const paineis = Array.isArray(copia.paineis) ? copia.paineis : [migrar(copia)];
	// Campos novos ganham o padrão (os textos e o formulário também)
	return { paineis: paineis.map((p) => mesclar(painelPadrao(p.id, null), comModeloAtual(p))) };
}

export const salvarConfig = (guildId: string, c: ConfigEstoque, opcoes?: { logo?: boolean }) => salvarModulo(guildId, MODULO, { paineis: c.paineis }, opcoes);

export const acharPainel = (c: ConfigEstoque, id: string) => c.paineis.find((p) => p.id === id);
/** O número do painel na lista (1, 2, 3...), para mostrar. */
export const numeroDoPainel = (c: ConfigEstoque, id: string) => c.paineis.findIndex((p) => p.id === id) + 1;

export function novoIdDePainel(c: ConfigEstoque): string {
	let id: string;
	do id = randomBytes(3).toString('hex');
	while (acharPainel(c, id) || id === PRIMEIRO_PAINEL);
	return id;
}

/** Os pedidos guardados, do mais antigo ao mais novo. Não mude a lista: use as funções abaixo. */
export const verPedidos = (guildId: string): readonly PedidoEstoque[] => verModulo<PedidoEstoque[]>(guildId, MODULO_PEDIDOS) ?? [];
/** O painel por onde o pedido veio. */
export const painelDoPedido = (p: Pick<PedidoEstoque, 'painelId'>) => p.painelId ?? PRIMEIRO_PAINEL;

export const obterPedido = (guildId: string, id: string): PedidoEstoque | undefined => {
	const p = verPedidos(guildId).find((x) => x.id === id);
	return p && { ...p };
};

export function novoIdDePedido(guildId: string): string {
	let id: string;
	do id = randomBytes(4).toString('hex');
	while (obterPedido(guildId, id));
	return id;
}

/** Lê, muda e salva um painel de uma vez (depois de um `await`, a cópia lida antes pode estar velha). undefined se ele foi apagado. */
export function mudarPainel(guildId: string, painelId: string, mudar: (p: PainelDePedidos) => void): PainelDePedidos | undefined {
	const c = lerConfig(guildId);
	const painel = acharPainel(c, painelId);
	if (!painel) return undefined;
	mudar(painel);
	salvarConfig(guildId, c);
	return painel;
}

/** Conta mais um no painel (se ele ainda existir). */
const contar = (guildId: string, painelId: string, campo: 'total' | 'avisados') => void mudarPainel(guildId, painelId, (p) => p[campo]++);

/** Guarda o pedido (depois que ele chegou no canal de logs) e conta mais um no painel. */
export function guardarPedido(guildId: string, p: PedidoEstoque) {
	salvarModulo(guildId, MODULO_PEDIDOS, [...verPedidos(guildId), p].slice(-LIMITE_PEDIDOS), { logo: false });
	contar(guildId, painelDoPedido(p), 'total');
}

/** Marca que o cliente foi avisado do reestoque e conta mais um aviso no painel. */
export function marcarAvisado(guildId: string, id: string, porId: string): PedidoEstoque | undefined {
	const pedidos = verPedidos(guildId).map((x) => ({ ...x }));
	const p = pedidos.find((x) => x.id === id);
	if (!p) return undefined;
	p.avisadoEm = Date.now();
	p.avisadoPor = porId;
	salvarModulo(guildId, MODULO_PEDIDOS, pedidos, { logo: false });
	contar(guildId, painelDoPedido(p), 'avisados');
	return { ...p };
}

/** Quando a pessoa pode pedir de novo nesse painel (0 = já pode). */
export function liberadoEm(guildId: string, userId: string, cooldown: number, painelId: string, agora = Date.now()): number {
	if (cooldown <= 0) return 0;
	const pedidos = verPedidos(guildId);
	for (let k = pedidos.length - 1; k >= 0; k--) {
		if (pedidos[k].userId !== userId || painelDoPedido(pedidos[k]) !== painelId) continue;
		const fim = pedidos[k].criadoEm + cooldown * 60_000;
		return fim > agora ? fim : 0;
	}
	return 0;
}

/** Pedidos que ainda esperam o aviso de reestoque (de um painel, ou de todos). */
export const aguardando = (guildId: string, painelId?: string) =>
	verPedidos(guildId).filter((p) => !p.avisadoEm && (painelId === undefined || painelDoPedido(p) === painelId)).length;
