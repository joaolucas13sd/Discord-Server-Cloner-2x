/** customIds das Notificações de restock (função "restock"). */
export const ID_RST = {
	inicio: 'rst:inicio',
	ligar: 'rst:ligar',
	atualizar: 'rst:atualizar',
	/** As reposições; o menu abre uma */
	eventos: 'rst:eventos',
	abrirEvento: 'rst:abrirev',
	/** + ":<evento>" */
	evento: 'rst:ev',
	denovo: 'rst:denovo',
	/** A Lista de espera; o menu abre um produto */
	espera: 'rst:espera',
	abrirItem: 'rst:abriritem',
	/** + ":<item>:<página>" */
	item: 'rst:item',
	navegador: 'rst:navegador',
	mensagem: 'rst:mensagem',
	editar: 'rst:editar',
	imagem: 'rst:imagem',
	padrao: 'rst:padrao',
	testar: 'rst:testar',
	envio: 'rst:envio',
	/** Formulários: + ":<mensagem|envio>" */
	modal: 'rst:m',
} as const;
