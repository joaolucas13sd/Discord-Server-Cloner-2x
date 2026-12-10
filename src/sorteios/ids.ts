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
	cancelar: 'srt:cancelar',
	/** + ":<id>" */
	confirmarCancelar: 'srt:cancelar-sim',
	/** + ":<id>" */
	sortearOutro: 'srt:outro',
	/** + ":<id>" */
	reentregar: 'srt:reentregar',
	/** + ":<id>" */
	apagar: 'srt:apagar',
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
