/** Tipos dos dados que o bot guarda em data/dados.json. */

export type Formato = 'embed' | 'container' | 'texto';
export type PosicaoImagem = 'grande' | 'miniatura';
export type TipoMencao = 'ninguem' | 'everyone' | 'here' | 'cargo';

export interface ImagemAnuncio {
	posicao: PosicaoImagem;
	/** Link direto para a imagem. */
	url?: string;
	/** Arquivo guardado em data/imagens (imagens enviadas pelo Discord). */
	arquivo?: string;
	/** Nome original do arquivo, só para mostrar no painel. */
	nome?: string;
}

export interface BotaoLink {
	texto: string;
	url: string;
	/** Emoji Unicode (🛒) ou do servidor (<:nome:id>). */
	emoji?: string;
}

/** O conteúdo do anúncio: é isso que vira um modelo. */
export interface Anuncio {
	formato: Formato;
	titulo: string;
	descricao: string;
	imagem: ImagemAnuncio | null;
	cor: number | null;
	rodape: string;
	mostrarData: boolean;
	botoes: BotaoLink[];
}

/** O anúncio que alguém está montando, com as opções de envio. */
export interface Rascunho extends Anuncio {
	canalId: string | null;
	mencao: TipoMencao;
	cargoId: string | null;
	publicar: boolean;
	/** Nome do modelo de onde o rascunho veio, para sugerir ao salvar. */
	modelo?: string;
	atualizadoEm: number;
}

export interface Modelo {
	nome: string;
	anuncio: Anuncio;
	autorId: string;
	atualizadoEm: number;
}

export interface ConfigBoasVindas {
	ativo: boolean;
	canalId: string | null;
	mensagem: string;
	/** Segundos até apagar a mensagem; 0 = nunca. */
	apagarApos: number;
}

export interface ExclusaoAgendada {
	canalId: string;
	mensagemId: string;
	apagarEm: number;
}
