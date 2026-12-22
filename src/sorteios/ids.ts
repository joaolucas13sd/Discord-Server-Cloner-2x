/** customIds do painel de sorteios ("srt:"). Os que levam ":<id>" no fim estão marcados. */
export const ID_SRT = {
	inicio: 'srt:inicio',
	criar: 'srt:criar',
	gerenciar: 'srt:gerenciar',
	/** Menu com a lista de sorteios. */
	escolher: 'srt:escolher',
	/** + ":<id>" */
	ver: 'srt:ver',
	/** + ":<id>" (abre o painel de configuração de um rascunho) */
	configurar: 'srt:config',
	/** + ":<id>" (menu de canal) */
	canal: 'srt:canal',
	/** + ":<id>" (menu de cargos que podem participar) */
	cargos: 'srt:cargos',
	/** + ":<id>" (menu de cargos com 2 entradas) */
	duplos: 'srt:duplos',
	/** + ":<id>" */
	premio: 'srt:premio',
	/** + ":<id>" */
	editar: 'srt:editar',
	/** + ":<id>" */
	enviar: 'srt:enviar',
	/** + ":<id>" */
	encerrar: 'srt:encerrar',
	/** + ":<id>" */
	confirmarEncerrar: 'srt:encerrar-sim',
	/** + ":<id>" */
	cancelar: 'srt:cancelar',
	/** + ":<id>" */
	confirmarCancelar: 'srt:cancelar-sim',
	/** + ":<id>" */
	sortearOutro: 'srt:outro',
	/** + ":<id>" */
	reentregar: 'srt:reentregar',
	/** + ":<id>" */
	apagar: 'srt:apagar',
	/** + ":<id>" */
	confirmarApagar: 'srt:apagar-sim',
} as const;

export const MODAL_SRT = {
	criar: 'srt:m:criar',
	/** + ":<id>" */
	editar: 'srt:m:editar',
	/** + ":<id>" */
	premio: 'srt:m:premio',
} as const;

/** Botões da mensagem do sorteio no canal ("sorteio:"): qualquer membro pode usar. */
export const ID_PUBLICO = {
	/** + ":<id>" */
	participar: 'sorteio:participar',
	/** + ":<id>" */
	sair: 'sorteio:sair',
} as const;

/** customIds do sorteio diário ("srtd:"). Os que levam algo no fim estão marcados. */
export const ID_SRTD = {
	inicio: 'srtd:inicio',
	ligar: 'srtd:ligar',
	retomar: 'srtd:retomar',
	/** Menu de canal. */
	canal: 'srtd:canal',
	/** Menu de cargos que podem participar. */
	cargos: 'srtd:cargos',
	horario: 'srtd:horario',
	textos: 'srtd:textos',
	perguntar: 'srtd:perguntar',
	agora: 'srtd:agora',
	/** + ":<página>" */
	produtos: 'srtd:produtos',
	/** + ":<página>" (menu com os produtos da página) */
	escolherProdutos: 'srtd:psel',
	sugerir: 'srtd:sugerir',
	/** Menu com os produtos escolhidos, para abrir os campos de um deles. */
	abrirCampos: 'srtd:campos',
	/** + ":<produto>:<página>" */
	campos: 'srtd:cpag',
	/** + ":<produto>:<página>" (menu com os campos da página) */
	escolherCampos: 'srtd:csel',
	/** + ":<produto>:<página>" */
	todosOsCampos: 'srtd:ctodos',
} as const;

export const MODAL_SRTD = {
	horario: 'srtd:m:horario',
	textos: 'srtd:m:textos',
} as const;

/** Botões da DM de quem cuida do sorteio diário ("srtdm:"), fora do servidor. Todos levam ":<servidor>". */
export const ID_SRTDM = {
	continuar: 'srtdm:continuar',
	novos: 'srtdm:novos',
	silenciar: 'srtdm:silenciar',
	/** + ":<servidor>:<página>" */
	produtos: 'srtdm:produtos',
	/** + ":<servidor>:<página>" (menu com os produtos da página) */
	escolherProdutos: 'srtdm:psel',
	sugerir: 'srtdm:sugerir',
	salvar: 'srtdm:salvar',
} as const;
