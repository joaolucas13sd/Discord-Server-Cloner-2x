/** customIds das Compras de Robux (função "robux"). */
export const ID_RBX = {
	inicio: 'rbx:inicio',
	ligar: 'rbx:ligar',
	canal: 'rbx:canal',
	criarCanal: 'rbx:criarcanal',
	testar: 'rbx:testar',
	skin: 'rbx:skin',
	atualizar: 'rbx:atualizar',
	/** Seguido de ":<filtro>:<página>". */
	compras: 'rbx:compras',
	/** Os menus da lista: o valor é o filtro, ou o ID da compra. */
	filtro: 'rbx:filtro',
	abrir: 'rbx:abrir',
	procurar: 'rbx:procurar',
	/** Seguidos de ":<ID da compra>". */
	ver: 'rbx:ver',
	avisar: 'rbx:avisar',
	/** Manda de novo todos os avisos que falharam. */
	repetir: 'rbx:repetir',
	/** Seguido de ":<página>": o que o site mandou. */
	recebidos: 'rbx:recebidos',
} as const;
