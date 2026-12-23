/** customIds do Sistema de Entregas e do Sistema de Feedback (função "posvenda"). */
export const ID_EDM = {
	inicio: 'pve:inicio',
	ligar: 'pve:ligar',
	conferir: 'pve:conferir',
	/** + ":<filtro>:<página>" */
	lista: 'pve:lista',
	/** O menu da lista abre um pedido */
	abrir: 'pve:abrir',
	/** + ":<pedido>" */
	pedido: 'pve:pedido',
	reenviar: 'pve:reenviar',
	reenviarSim: 'pve:reenviarsim',
	formato: 'pve:formato',
	mensagem: 'pve:mensagem',
	editar: 'pve:editar',
	instrucoes: 'pve:instrucoes',
	padrao: 'pve:padrao',
	testar: 'pve:testar',
	botoes: 'pve:botoes',
	/** + ":<avaliar|ticket|pedido>" */
	alternarBotao: 'pve:alternar',
	nomesDosBotoes: 'pve:nomes',
	opcaoDoTicket: 'pve:opcao',
	/** Formulários: + ":<mensagem|botoes|instrucoes>[:<formato>]" */
	modal: 'pve:m',
} as const;

export const ID_FBK = {
	inicio: 'pvf:inicio',
	ligar: 'pvf:ligar',
	lembretes: 'pvf:lembretes',
	primeira: 'pvf:primeira',
	destino: 'pvf:destino',
	parar: 'pvf:parar',
	mensagem: 'pvf:mensagem',
	testar: 'pvf:testar',
	/** + ":<filtro>:<página>" */
	lista: 'pvf:lista',
	/** Formulários: + ":<lembretes|mensagem>" */
	modal: 'pvf:m',
} as const;

/** Os botões das DMs do cliente: + ":<pedido>". Conferem se quem clicou é o dono do pedido. */
export const ID_PVDM = {
	ticket: 'pvdm:ticket',
	pedido: 'pvdm:pedido',
	parar: 'pvdm:parar',
} as const;
