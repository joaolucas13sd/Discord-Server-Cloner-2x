/** customIds da Administração de streamings (função "streamings"). */
export const ID_STM = {
	inicio: 'stm:inicio',
	ligar: 'stm:ligar',
	criarCanal: 'stm:criarcanal',
	canal: 'stm:canal',
	ajustes: 'stm:ajustes',
	modal: 'stm:m',
	assunto: 'stm:assunto',
	testar: 'stm:testar',
	atualizar: 'stm:atualizar',
	/** + ":<filtro>:<página>" */
	lista: 'stm:lista',
	/** O menu da lista abre uma assinatura */
	abrir: 'stm:abrir',
	/** O botão do cartão no canal: abre numa mensagem só da pessoa. + ":<número>" */
	cartao: 'stm:cartao',
	/** + ":<número>" */
	ver: 'stm:ver',
	historico: 'stm:hist',
	renovar: 'stm:renovar',
	cancelar: 'stm:cancelar',
	cancelarSim: 'stm:cancelarsim',
	reativar: 'stm:reativar',
	pessoa: 'stm:pessoa',
	/** + ":<número>:<pedido>": a compra não era renovação, e sim outra assinatura */
	separar: 'stm:separar',
} as const;

/** O botão da DM do cliente: + ":<servidor>:<número>". Confere se quem clicou é o dono da assinatura. */
export const ID_STDM = 'stdm:renovar';
