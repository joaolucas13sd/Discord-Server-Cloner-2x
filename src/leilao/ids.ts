/** customIds do painel de leilões ("lei:"): só a equipe usa. Os que levam ":<id>" no fim estão marcados. */
export const ID_LEI = {
	inicio: 'lei:inicio',
	criar: 'lei:criar',
	gerenciar: 'lei:gerenciar',
	/** Menu com a lista de leilões. */
	escolher: 'lei:escolher',
	/** As configurações dos leilões (valem para todos). */
	config: 'lei:config',
	/** Menu do canal padrão. */
	canalPadrao: 'lei:canalpadrao',
	regras: 'lei:regras',
	avisos: 'lei:avisos',
	topico: 'lei:topico',
	/** + ":<id>" */
	ver: 'lei:ver',
	/** + ":<id>" (menu de canal) */
	canal: 'lei:canal',
	/** + ":<id>" (menu de quem está vendendo) */
	vendedor: 'lei:vendedor',
	/** + ":<id>" (menu de cargos que podem dar lance) */
	cargos: 'lei:cargos',
	/** + ":<id>" */
	editar: 'lei:editar',
	/** + ":<id>" */
	imagem: 'lei:imagem',
	/** + ":<id>" */
	enviar: 'lei:enviar',
	/** + ":<id>" */
	encerrar: 'lei:encerrar',
	/** + ":<id>" */
	encerrarSim: 'lei:encerrar-sim',
	/** + ":<id>" */
	prorrogar: 'lei:prorrogar',
	/** + ":<id>" */
	parar: 'lei:parar',
	/** + ":<id>" */
	remover: 'lei:remover',
	/** + ":<id>" */
	removerSim: 'lei:remover-sim',
	/** + ":<id>" */
	cancelar: 'lei:cancelar',
	/** + ":<id>" */
	cancelarSim: 'lei:cancelar-sim',
	/** + ":<id>" */
	reenviar: 'lei:reenviar',
	/** + ":<id>" */
	apagar: 'lei:apagar',
	/** + ":<id>" */
	apagarSim: 'lei:apagar-sim',
} as const;

export const MODAL_LEI = {
	criar: 'lei:m:criar',
	/** + ":<id>" */
	editar: 'lei:m:editar',
	/** + ":<id>" */
	imagem: 'lei:m:imagem',
	/** + ":<id>" */
	prorrogar: 'lei:m:prorrogar',
	regras: 'lei:m:regras',
} as const;

/** Botões da mensagem do leilão no canal ("leilao:"): qualquer membro vê; o dole e as configurações são da equipe. */
export const ID_LEILAO = {
	/** + ":<id>" */
	lance: 'leilao:lance',
	/** + ":<id>" */
	dole: 'leilao:dole',
	/** + ":<id>" */
	historico: 'leilao:hist',
	/** + ":<id>" */
	config: 'leilao:cfg',
	/** + ":<id>:<centavos>" (confirma um lance bem acima do mínimo) */
	confirmar: 'leilao:ok',
	/** + ":<id>" */
	desistir: 'leilao:nao',
} as const;

export const MODAL_LEILAO = {
	/** + ":<id>" */
	lance: 'leilao:m:lance',
} as const;
