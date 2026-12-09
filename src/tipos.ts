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

export interface VideoDoYoutube {
	/** O código do vídeo (o "v=" do link). */
	id: string;
	/** Link para assistir, já no formato youtube.com/watch?v=... */
	link: string;
	/** Título do vídeo, quando deu para descobrir. */
	titulo?: string;
	/** Imagem de capa do vídeo. */
	capa: string;
}

export interface VideoAnuncio {
	/** Arquivo guardado em data/videos (enviado do aparelho ou baixado de um link direto). */
	arquivo?: string;
	/** Nome original do arquivo, só para mostrar no painel. */
	nome?: string;
	/** Tamanho do arquivo em bytes. */
	tamanho?: number;
	/** Vídeo do YouTube: aparece com a capa e um botão para assistir. */
	youtube?: VideoDoYoutube;
}

export interface BotaoLink {
	texto: string;
	url: string;
	/** Emoji Unicode (🛒), do servidor (<:nome:id>) ou ícone do bot (:loja:). */
	emoji?: string;
}

/** O conteúdo do anúncio: é isso que vira um modelo. */
export interface Anuncio {
	formato: Formato;
	titulo: string;
	descricao: string;
	imagem: ImagemAnuncio | null;
	/** Ausente = sem vídeo (anúncios salvos antes dos vídeos). */
	video?: VideoAnuncio | null;
	cor: number | null;
	rodape: string;
	mostrarData: boolean;
	botoes: BotaoLink[];
	/** Linha divisória antes dos botões (Container e Texto simples). Ausente = sim. */
	divisoria?: boolean;
}

/** Onde e como o anúncio é enviado. */
export interface OpcoesEnvio {
	canalId: string | null;
	mencao: TipoMencao;
	cargoId: string | null;
	publicar: boolean;
}

/** Tudo o que é preciso para montar a mensagem. */
export type AnuncioComEnvio = Anuncio & OpcoesEnvio;

/** O anúncio que alguém está montando, com as opções de envio. */
export interface Rascunho extends Anuncio, OpcoesEnvio {
	/** Nome do modelo de onde o rascunho veio, para sugerir ao salvar. */
	modelo?: string;
	/** Presente quando o rascunho é a edição de uma mensagem automática. */
	agendamentoId?: string;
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

export type Repeticao = 'uma_vez' | 'diario' | 'semanal';

/** Quando uma mensagem automática é enviada. */
export interface Horario {
	repetir: Repeticao;
	/** Minutos desde a meia-noite (18:30 → 1110). */
	horario: number;
	/** "AAAA-MM-DD", só quando repetir = "uma_vez". */
	data: string | null;
	/** Dias da semana (0 = domingo ... 6 = sábado), só quando repetir = "semanal". */
	dias: number[];
	/** Fuso dos horários, como "America/Sao_Paulo". */
	fuso: string;
}

export interface Agendamento extends Horario {
	id: string;
	guildId: string;
	mensagem: AnuncioComEnvio;
	ativo: boolean;
	/** Apaga a mensagem enviada antes quando envia de novo. */
	apagarAnterior: boolean;
	/** Quando será o próximo envio (ms); null se não houver mais. */
	proximoEnvio: number | null;
	ultimoEnvio: { em: number; canalId: string; mensagemId: string } | null;
	ultimoErro: { em: number; motivo: string } | null;
	autorId: string;
	criadoEm: number;
	atualizadoEm: number;
}
