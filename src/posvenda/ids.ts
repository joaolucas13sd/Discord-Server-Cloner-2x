/** customIds do Sistema de Entregas e do Sistema de Feedback (função "posvenda"). */
export const ID_EDM = {
	inicio: 'pve:inicio',
	ligar: 'pve:ligar',
	/** + ":<filtro>" */
	lista: 'pve:lista',
	procurar: 'pve:procurar',
	/** O menu da lista abre uma entrega */
	abrir: 'pve:abrir',
	/** + ":<entrega>" */
	pedido: 'pve:pedido',
	reenviar: 'pve:reenviar',
	liberar: 'pve:liberar',
	cancelar: 'pve:cancelar',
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
	/** Formulários: + ":<qual>[:<formato|entrega>]" */
	modal: 'pve:m',
} as const;

export const ID_FBK = {
	inicio: 'pvf:inicio',
	ligar: 'pvf:ligar',
	lembretes: 'pvf:lembretes',
	primeira: 'pvf:primeira',
	parar: 'pvf:parar',
	mensagem: 'pvf:mensagem',
	testar: 'pvf:testar',
	/** + ":<filtro>:<página>" */
	lista: 'pvf:lista',
	/** Formulários: + ":<lembretes|mensagem>" */
	modal: 'pvf:m',
} as const;

/** Os botões das DMs do cliente: + ":<entrega>" (ou o pedido de avaliação). Conferem se quem clicou é o dono. */
export const ID_PVDM = {
	ticket: 'pvdm:ticket',
	pedido: 'pvdm:pedido',
	parar: 'pvdm:parar',
} as const;
