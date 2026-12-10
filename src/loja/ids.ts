/** customIds do painel de Produtos ("prod:"); os de Jogos e Contas levam ":<tipo>" no fim. */
export const ID_PROD = {
	inicio: 'prod:inicio',
	/** Abre o painel de Jogos ou de Contas. */
	tipo: 'prod:tipo',
	ligar: 'prod:ligar',
	canal: 'prod:canal',
	cargo: 'prod:cargo',
	cor: 'prod:cor',
	/** + ":<tipo>:<página>": a lista de produtos da loja. */
	produtos: 'prod:produtos',
	/** + ":<tipo>:<página>": o menu da página. */
	escolher: 'prod:escolher',
	sugerir: 'prod:sugerir',
	previa: 'prod:previa',
	/** Menu "Postar agora". */
	postar: 'prod:postar',
	/** Conectar a loja (ou trocar a chave): só o dono do bot. */
	conectar: 'prod:conectar',
} as const;

export const MODAL_PROD = {
	cor: 'prod:m:cor',
	chave: 'prod:m:chave',
} as const;

/** Botões dos posts ("loja:"): qualquer pessoa usa. */
export const ID_LOJA = {
	/** + ":<item>" */
	comprar: 'loja:comprar',
	/** + ":<item>" (sempre desativado: mostra o preço) */
	preco: 'loja:preco',
	/** + ":<item>:<aba>" */
	aba: 'loja:aba',
} as const;
