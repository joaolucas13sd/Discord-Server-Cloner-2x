/** customIds dos Feedbacks do site ("avs:"): mesma permissão dos Produtos. */
export const ID_AVS = {
	abrir: 'avs:abrir',
	/** Volta para o painel de Produtos. */
	voltar: 'avs:voltar',
	ligar: 'avs:ligar',
	canal: 'avs:canal',
	/** Menu da nota mínima. */
	nota: 'avs:nota',
	/** Só as avaliações com comentário (liga e desliga). */
	comentario: 'avs:comentario',
	/** Mostrar ou esconder as fotos do cliente. */
	fotos: 'avs:fotos',
	/** Mostrar ou esconder quem avaliou. */
	cliente: 'avs:cliente',
	/** A chave pública da loja (só o dono do bot). */
	chave: 'avs:chave',
	previa: 'avs:previa',
	/** Menu "Postar as últimas" (o valor é quantas). */
	ultimas: 'avs:ultimas',
} as const;

export const MODAL_AVS = { chave: 'avs:m:chave' } as const;
