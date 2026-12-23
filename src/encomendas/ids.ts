/** customIds das encomendas. "enc:" é o painel (função "encomendas"); "ens:" são os botões do aviso no canal, que conferem sozinhos quem é. */
export const ID_ENC = {
	inicio: 'enc:inicio',
	canal: 'enc:canal',
	ligar: 'enc:ligar',
	testar: 'enc:testar',
	/** + ":<filtro>:<página>" */
	lista: 'enc:lista',
	filtro: 'enc:filtro',
	/** Menu da lista: + ":<filtro>:<página>" (o valor é o número) */
	abrir: 'enc:abrir',
	/** + ":<número>:<situação>" */
	mudar: 'enc:mudar',
	/** + ":<número>" */
	reenviar: 'enc:reenviar',
	prazo: 'enc:prazo',
	conexao: 'enc:conexao',
	conectar: 'enc:conectar',
	conferir: 'enc:conferir',
	aqui: 'enc:aqui',
	desconectar: 'enc:desconectar',
	desconectarSim: 'enc:desconectarsim',
	/** Formulários: + ":<nome>" */
	modal: 'enc:m',
} as const;

/** No aviso do canal: + ":<número>:<situação>" */
export const ID_AVISO = 'ens:mudar';
