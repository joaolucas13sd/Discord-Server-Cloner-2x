/** customIds das Notificações de restock (função "restock"). */
export const ID_RST = {
	inicio: 'rst:inicio',
	ligar: 'rst:ligar',
	atualizar: 'rst:atualizar',
	mensagem: 'rst:mensagem',
	editar: 'rst:editar',
	imagem: 'rst:imagem',
	padrao: 'rst:padrao',
	testar: 'rst:testar',
	envio: 'rst:envio',
	inscricoes: 'rst:inscricoes',
	ligarInscricoes: 'rst:insligar',
	canalInscricoes: 'rst:inscanal',
	testarInscricao: 'rst:instestar',
	/** Formulários: + ":<mensagem|envio>" */
	modal: 'rst:m',
} as const;

/** Os botões do aviso de inscrição (só administradores): + ":<inscrição>". */
export const ID_LDE = {
	/** + ":<página>" */
	lista: 'lde:lista',
	/** O menu da lista abre um cliente */
	abrir: 'lde:abrir',
	cliente: 'lde:cliente',
	remover: 'lde:remover',
	tirar: 'lde:tirar',
	/** + ":<chamada>" (o produto voltou, e a equipe chama no WhatsApp) */
	avisei: 'lde:avisei',
	semWhatsapp: 'lde:semwpp',
} as const;
