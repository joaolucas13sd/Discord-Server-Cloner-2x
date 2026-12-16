import { lerModulo, salvarModulo } from '../armazenamento';

/** Feedbacks do site: a configuração de cada servidor e o que já li das avaliações da loja. */

export const MODULO_AVALIACOES = 'avaliacoes_site';
/** O que já li das avaliações (um só para o bot: a loja é a mesma em todos os servidores). */
export const MODULO_LEITURA_DAS_AVALIACOES = 'avaliacoes_site_leitura';
/** As últimas avaliações postadas em cada servidor, para não postar a mesma duas vezes. */
export const MAX_IDS_GUARDADOS = 300;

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
}

export const padraoLeituraDasAvaliacoes = (): LeituraDasAvaliacoes => ({ marca: null, ate: null, vistas: {} });
