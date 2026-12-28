/**
 * customIds dos pedidos do site. "plj:" é a configuração (função "pedidos"); "plp:" são os pedidos (canal,
 * ticket e lista), que conferem sozinhos o cargo; "plt:" é o cliente abrindo o ticket de Gamepass.
 */
export const ID_PLJ = {
	inicio: 'plj:inicio',
	/** Menu dos canais (o valor é o canal) */
	canais: 'plj:canais',
	/** Escolher o canal: + ":<qual>" */
	canal: 'plj:canal',
	/** + ":<qual>" */
	ligar: 'plj:ligar',
	testar: 'plj:testar',
	conexao: 'plj:conexao',
	conectar: 'plj:conectar',
	conferir: 'plj:conferir',
	aqui: 'plj:aqui',
	reenviar: 'plj:reenviar',
	desconectar: 'plj:desconectar',
	desconectarSim: 'plj:desconectarsim',
	/** Formulário: + ":conectar" */
	modal: 'plj:m',
} as const;

export const ID_PLP = {
	/** + ":<categoria ou todas>" */
	lista: 'plp:lista',
	/** Menu das categorias */
	filtro: 'plp:filtro',
	/** Menu dos pedidos (o valor é o número) */
	escolher: 'plp:escolher',
	buscar: 'plp:buscar',
	/** Abre só para quem clicou, no aviso do canal: + ":<número do pedido ou da compra, ou ID da loja>" */
	abrir: 'plp:abrir',
	/** Lê de novo, no lugar: + o mesmo que `abrir` */
	ver: 'plp:ver',
	/** + ":<número>:<status>:<p (painel) | t (ticket)>" */
	mudar: 'plp:mudar',
	/** + ":<número>" */
	pix: 'plp:pix',
	corrigir: 'plp:corrigir',
	/** Formulários: + ":<nome>:<número>[:<status>:<onde>]" */
	modal: 'plp:m',
} as const;

export const ID_PLT = {
	/** Menu com os pedidos do cliente: + ":<painel>:<opção>" */
	pedido: 'plt:pedido',
	/** + ":<painel>:<opção>" */
	informar: 'plt:informar',
	semPedido: 'plt:sem',
	/** Formulário: + ":<painel>:<opção>" */
	modal: 'plt:m',
} as const;
