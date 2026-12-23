import { lerModulo, salvarModulo } from '../armazenamento';

/** Feedbacks do site: a configuração de cada servidor e o que já li das avaliações da loja. */

export const MODULO_AVALIACOES = 'avaliacoes_site';
/** O que já li das avaliações (um só para o bot: a loja é a mesma em todos os servidores). */
export const MODULO_LEITURA_DAS_AVALIACOES = 'avaliacoes_site_leitura';
/** As últimas avaliações postadas em cada servidor, para não postar a mesma duas vezes. */
export const MAX_IDS_GUARDADOS = 300;
/** De quantas avaliações postadas guardo a mensagem (para mudar o visual delas depois). */
export const MAX_MENSAGENS_GUARDADAS = 50;

/** Os textos da mensagem que dá para editar (com variáveis como {cliente} e {produto}). */
export interface TextosDosFeedbacks {
	cabecalho: string;
	comentario: string;
	resposta: string;
	rodape: string;
	/** Um texto a mais no fim da mensagem (vazio = sem). */
	extra: string;
}

export const PADRAO_TEXTOS_FEEDBACKS: Readonly<TextosDosFeedbacks> = {
	cabecalho: '## {estrelas}\n{cliente} avaliou **{nome_produto}**\n-# {avaliacao} · {data}',
	comentario: '{comentario}',
	resposta: '**{icone_loja} Resposta da loja**',
	rodape: '',
	extra: '',
};
export const PADRAO_BOTAO_DOS_FEEDBACKS = 'VER PRODUTO';
/** O botão quando o produto não está mais no site: leva para a loja, e o texto diz isso. */
export const BOTAO_DA_LOJA = 'VER A LOJA';

/** Muda quando os textos de fábrica mudam: quem nunca editou passa para os novos. */
export const VERSAO_DO_VISUAL = 3;
/** Os textos de fábrica de antes, que ficaram guardados quando alguém salvou o Personalizar sem mudar os textos. */
const TEXTOS_DE_ANTES: Partial<Record<keyof TextosDosFeedbacks, readonly string[]>> = {
	cabecalho: ['## {coracoes}\n{cliente} avaliou **{loja}**', '## {coracoes}\n### {avaliacao}\n{cliente} comprou na **{loja}** e deixou sua avaliação.'],
	comentario: ['{icone_comentario} **O que achou da compra**\n{comentario}'],
	rodape: ['{icone_data} {data} | {icone_produto} Produto: {produto}'],
};
const BOTAO_DE_ANTES = 'Comprar Agora';

/** O que vai em cima da avaliação. */
export const TOPOS = ['feedback', 'parado', 'arte', 'produto', 'nenhum'] as const;
export type TopoDosFeedbacks = (typeof TOPOS)[number];

/** Como a mensagem aparece. */
export interface VisualDosFeedbacks {
	/** "caixa" = dentro da embed, com a barra de cor; "simples" = solta no canal, sem a embed. */
	formato: 'caixa' | 'simples';
	/**
	 * O banner "Mais um FEEDBACK" (com o brilho, ou parado), a arte com a avaliação escrita (no lugar do
	 * cabeçalho e do comentário), o banner do produto ou nada.
	 */
	topo: TopoDosFeedbacks;
	mostrarResposta: boolean;
	/** As linhas que separam as partes. */
	divisores: boolean;
	textos: TextosDosFeedbacks;
	/** O texto do botão que leva para o mesmo produto (vazio = sem o botão). */
	botao: string;
	/** Com que textos de fábrica ele foi guardado (VERSAO_DO_VISUAL). */
	versao: number;
}

export const padraoVisual = (): VisualDosFeedbacks => ({
	formato: 'caixa',
	topo: 'feedback',
	mostrarResposta: true,
	divisores: true,
	textos: { ...PADRAO_TEXTOS_FEEDBACKS },
	botao: PADRAO_BOTAO_DOS_FEEDBACKS,
	versao: VERSAO_DO_VISUAL,
});

/**
 * O visual salvo, completo (o que faltar vem do padrão). O de antes da versão 3 passa para o banner de
 * feedback, e o que era de fábrica nele vira o de agora; o que alguém editou continua.
 */
export function visualDe(cfg: { visual?: Partial<VisualDosFeedbacks> }): VisualDosFeedbacks {
	const p = padraoVisual();
	const { formato = p.formato, topo = p.topo, mostrarResposta = p.mostrarResposta, divisores = p.divisores, botao = p.botao, versao = 1 } = cfg.visual ?? {};
	const v: VisualDosFeedbacks = { formato, topo: TOPOS.includes(topo) ? topo : p.topo, mostrarResposta, divisores, textos: { ...p.textos, ...cfg.visual?.textos }, botao, versao: VERSAO_DO_VISUAL };
	if (versao < VERSAO_DO_VISUAL) {
		for (const k of Object.keys(TEXTOS_DE_ANTES) as (keyof TextosDosFeedbacks)[]) if (TEXTOS_DE_ANTES[k]!.includes(v.textos[k])) v.textos[k] = PADRAO_TEXTOS_FEEDBACKS[k];
		if (botao === BOTAO_DE_ANTES) v.botao = p.botao;
	}
	return v;
}

export interface ConfigAvaliacoes {
	ativo: boolean;
	canalId: string | null;
	/** Só posto as avaliações com essa nota ou mais (1 = todas). */
	notaMinima: number;
	/** Só as que têm comentário escrito (as de só estrelas ficam de fora). */
	soComComentario: boolean;
	/** As fotos que o cliente mandou com a avaliação. */
	mostrarFotos: boolean;
	/** O nome e a foto públicos de quem avaliou (as anônimas nunca mostram). */
	mostrarCliente: boolean;
	/** Formato, topo e textos da mensagem (Personalizar). */
	visual?: Partial<VisualDosFeedbacks>;
	/** Desde quando (ms) está ligado. */
	desde: number | null;
	/** Quantas avaliações já postei aqui. */
	postadas: number;
	/** As últimas avaliações postadas aqui. */
	ids: string[];
	/** A mensagem de cada uma das últimas (id da avaliação → mensagem), para mudar o visual das já postadas. */
	mensagens: Record<string, { canalId: string; mensagemId: string }>;
	/** Com que versão do visual as mensagens postadas estão (diferente da de agora: atualizo uma vez). */
	postadasNaVersao: number | null;
	/** Quantas não postei por serem de produtos que as regras do Discord não deixam divulgar. */
	deFora: number;
	/** A última avaliação postada. */
	ultima: { canalId: string; mensagemId: string; em: number } | null;
	ultimoErro: { em: number; motivo: string } | null;
}

export const padraoAvaliacoes = (): ConfigAvaliacoes => ({
	ativo: false,
	canalId: null,
	notaMinima: 1,
	soComComentario: false,
	mostrarFotos: true,
	mostrarCliente: true,
	desde: null,
	postadas: 0,
	ids: [],
	mensagens: {},
	postadasNaVersao: null,
	deFora: 0,
	ultima: null,
	ultimoErro: null,
});

export const lerAvaliacoesDoServidor = (guildId: string) => lerModulo(guildId, MODULO_AVALIACOES, padraoAvaliacoes);
export const salvarAvaliacoesDoServidor = (guildId: string, c: ConfigAvaliacoes) => salvarModulo(guildId, MODULO_AVALIACOES, c);

/** Uma avaliação que não saiu em algum servidor: volta só nele, cada vez mais espaçada. */
export interface AvaliacaoPendente {
	id: string;
	/** A posição na fila do webhook (é por ela que busco a avaliação de novo). */
	seq?: number;
	servidores: string[];
	vezes: number;
	/** Quando tentar de novo (ms). */
	proxima: number;
}

export interface LeituraDasAvaliacoes {
	/** A marca da chave pública da última leitura: com outra chave (outra loja), começo do zero. */
	marca: string | null;
	/** Quando li a lista pela última vez (ms). */
	ate: number | null;
	/** Avaliações já vistas (id → quando foi criada, em ms), para não postar duas vezes a mesma. */
	vistas: Record<string, number>;
	/** Pelo webhook da Ereemby: até onde li a fila da API do Kiro (o seq da última avaliação tratada). */
	seqWebhook?: number | null;
	/** O endereço da API da última leitura da fila: com outra API, começo do fim da fila. */
	apiWebhook?: string | null;
	pendentes?: AvaliacaoPendente[];
}

export const padraoLeituraDasAvaliacoes = (): LeituraDasAvaliacoes => ({ marca: null, ate: null, vistas: {}, seqWebhook: null, apiWebhook: null, pendentes: [] });
