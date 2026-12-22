import { lerModulo, salvarModulo } from '../armazenamento';

/** Feedbacks do site: a configuração de cada servidor e o que já li das avaliações da loja. */

export const MODULO_AVALIACOES = 'avaliacoes_site';
/** O que já li das avaliações (um só para o bot: a loja é a mesma em todos os servidores). */
export const MODULO_LEITURA_DAS_AVALIACOES = 'avaliacoes_site_leitura';
/** As últimas avaliações postadas em cada servidor, para não postar a mesma duas vezes. */
export const MAX_IDS_GUARDADOS = 300;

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
	cabecalho: '## {coracoes}\n{cliente} avaliou **{loja}**',
	comentario: '{comentario}',
	resposta: '**{icone_loja} Resposta da loja**',
	rodape: '{icone_data} {data} | {icone_produto} Produto: {produto}',
	extra: '',
};

/** Como a mensagem aparece. */
export interface VisualDosFeedbacks {
	/** "caixa" = dentro da embed, com a barra de cor; "simples" = solta no canal, sem a embed. */
	formato: 'caixa' | 'simples';
	/** A cor da barra: a principal do banner do produto (null) ou uma fixa. */
	cor: number | null;
	mostrarBanner: boolean;
	mostrarResposta: boolean;
	/** As linhas que separam as partes. */
	divisores: boolean;
	textos: TextosDosFeedbacks;
}

export const padraoVisual = (): VisualDosFeedbacks => ({
	formato: 'caixa',
	cor: null,
	mostrarBanner: true,
	mostrarResposta: true,
	divisores: true,
	textos: { ...PADRAO_TEXTOS_FEEDBACKS },
});

/** O visual salvo, completo (o que faltar vem do padrão). */
export const visualDe = (cfg: { visual?: Partial<VisualDosFeedbacks> }): VisualDosFeedbacks => ({
	...padraoVisual(),
	...cfg.visual,
	textos: { ...PADRAO_TEXTOS_FEEDBACKS, ...cfg.visual?.textos },
});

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
	/** Formato, cor e textos da mensagem (Personalizar). */
	visual?: Partial<VisualDosFeedbacks>;
	/** Desde quando (ms) está ligado. */
	desde: number | null;
	/** Quantas avaliações já postei aqui. */
	postadas: number;
	/** As últimas avaliações postadas aqui. */
	ids: string[];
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
	deFora: 0,
	ultima: null,
	ultimoErro: null,
});

export const lerAvaliacoesDoServidor = (guildId: string) => lerModulo(guildId, MODULO_AVALIACOES, padraoAvaliacoes);
export const salvarAvaliacoesDoServidor = (guildId: string, c: ConfigAvaliacoes) => salvarModulo(guildId, MODULO_AVALIACOES, c);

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
}

export const padraoLeituraDasAvaliacoes = (): LeituraDasAvaliacoes => ({ marca: null, ate: null, vistas: {}, seqWebhook: null, apiWebhook: null });
