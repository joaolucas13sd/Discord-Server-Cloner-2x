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
	/** Tira a chave pública (depois do "tem certeza?"). */
	chaveTirar: 'avs:chavetirar',
	previa: 'avs:previa',
	/** O painel "Personalizar": formato, cor e textos da mensagem. */
	personalizar: 'avs:pers',
	formato: 'avs:pers:formato',
	/** Liga e desliga a arte de feedback. */
	arte: 'avs:pers:arte',
	banner: 'avs:pers:banner',
	resposta: 'avs:pers:resposta',
	divisores: 'avs:pers:divisores',
	cor: 'avs:pers:cor',
	textos: 'avs:pers:textos',
	/** O texto do botão que leva para o produto. */
	botao: 'avs:pers:botao',
	/** Passa as já postadas para o visual de agora. */
	atualizar: 'avs:pers:atualizar',
	restaurar: 'avs:pers:restaurar',
	/** Depois do "tem certeza?". */
	restaurarSim: 'avs:pers:restaurarsim',
	/** Menu "Postar as últimas" (o valor é quantas). */
	ultimas: 'avs:ultimas',
} as const;

export const MODAL_AVS = { chave: 'avs:m:chave', cor: 'avs:m:cor', textos: 'avs:m:textos', botao: 'avs:m:botao' } as const;
