/** customIds dos Afiliados (função "afiliados"). */
export const ID_AFL = {
	inicio: 'afl:inicio',
	ligar: 'afl:ligar',
	criarCanal: 'afl:criarcanal',
	testar: 'afl:testar',
	/** O desenho do perfil com tudo em zero. */
	previa: 'afl:previa',
	atualizar: 'afl:atualizar',
	/** Manda de novo as DMs que falharam. */
	repetir: 'afl:repetir',
	/** Seguido de ":<página>". */
	vendas: 'afl:vendas',
	niveis: 'afl:niveis',
	/** O menu abre uma faixa: o valor é o ID dele. */
	nivel: 'afl:nivel',
	novo: 'afl:novo',
	/** Seguidos de ":<ID do cargo>". */
	editar: 'afl:editar',
	apagar: 'afl:apagar',
	apagarSim: 'afl:apagarsim',
	cargo: 'afl:cargo',
} as const;

/** customIds dos saques (função "saques"). Os três primeiros são os da mensagem do canal, seguidos de ":<ID do saque>". */
export const ID_SAQ = {
	aprovar: 'saq:aprovar',
	/** Abre a confirmação, e é também o formulário dela. */
	pagar: 'saq:pagar',
	rejeitar: 'saq:rejeitar',
	inicio: 'saq:inicio',
	ligar: 'saq:ligar',
	/** O menu do canal. */
	canal: 'saq:canal',
	criarCanal: 'saq:criarcanal',
	/** Seguido de ":<filtro>:<página>". */
	lista: 'saq:lista',
	/** O menu da lista abre um saque: o valor é o ID dele. */
	ver: 'saq:ver',
	repetir: 'saq:repetir',
	atualizar: 'saq:atualizar',
} as const;

/** O botão VER PERFIL da DM: + ":<servidor>". Mostra sempre os dados de quem clicou. */
export const ID_AFDM = 'afdm:perfil';
