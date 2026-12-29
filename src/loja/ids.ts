/** customIds do painel de Produtos ("prod:"); os de Produtos, Jogos e Contas levam ":<tipo>" no fim (outros, jogos ou contas). */
export const ID_PROD = {
	inicio: 'prod:inicio',
	/** Abre o painel de Produtos, de Jogos ou de Contas. */
	tipo: 'prod:tipo',
	ligar: 'prod:ligar',
	canal: 'prod:canal',
	cargo: 'prod:cargo',
	cor: 'prod:cor',
	/** Aparência dos posts de Jogos (ou de Produtos): textos, botão e cor. */
	aparencia: 'prod:aparencia',
	/** Formulário dos textos do post de jogo (ou de produto). */
	textos: 'prod:textos',
	/** Volta os textos, o botão e a cor dos posts de jogo (ou de produto) ao padrão. */
	padrao: 'prod:padrao',
	/** Depois do "tem certeza?". */
	padraoSim: 'prod:padraosim',
	/** + ":<tipo>:<página>": a lista de produtos da loja. */
	produtos: 'prod:produtos',
	/** + ":<tipo>:<página>": o menu da página. */
	escolher: 'prod:escolher',
	sugerir: 'prod:sugerir',
	previa: 'prod:previa',
	/** Menu "Postar agora". */
	postar: 'prod:postar',
	/** Posts de Produtos: o menu das categorias que ficam de fora. */
	fora: 'prod:fora',
	/** Desconecta a loja (depois do "tem certeza?"). */
	desconectar: 'prod:desconectar',
	/** + ":contas": tira a chave do Brawl Stars (depois do "tem certeza?"). */
	brawlTirar: 'prod:brawltirar',
	/** Conectar a loja (ou trocar a chave): só o dono do bot. */
	conectar: 'prod:conectar',
	/** + ":contas": a chave da API do Brawl Stars (os botões Brawlers e Classes das contas): só o dono do bot. */
	brawl: 'prod:brawl',
} as const;

export const MODAL_PROD = {
	cor: 'prod:m:cor',
	chave: 'prod:m:chave',
	textos: 'prod:m:textos',
	brawl: 'prod:m:brawl',
} as const;

/** Botões dos posts ("loja:"): qualquer pessoa usa. */
export const ID_LOJA = {
	/** + ":<item>" */
	comprar: 'loja:comprar',
	/** + ":<item>" (sempre desativado: mostra o preço) */
	preco: 'loja:preco',
	/** + ":<item>:<aba>" */
	aba: 'loja:aba',
	/** ◀ ▶ das abas com mais de uma página: + ":<item>:<página>:<aba>" */
	pagina: 'loja:pagina',
	/** Ver Capa (contas de Minecraft): + ":<item>" */
	capa: 'loja:capa',
} as const;

/** Módulo das Atualizações do site (em data/, por servidor). */
export const MODULO_ATUALIZACOES = 'atualizacoes';

/** customIds do painel de Atualizações do site ("atu:"): mesma permissão dos Produtos. */
export const ID_ATU = {
	abrir: 'atu:abrir',
	/** Volta para o painel de Produtos. */
	voltar: 'atu:voltar',
	ligar: 'atu:ligar',
	canal: 'atu:canal',
	cargo: 'atu:cargo',
	cor: 'atu:cor',
	banner: 'atu:banner',
	/** Liga ou desliga a animação (o GIF da demonstração como banner). */
	animacao: 'atu:animacao',
	/** Os textos da Nota de Atualização. */
	textos: 'atu:textos',
	/** Os textos voltam ao padrão. */
	padrao: 'atu:padrao',
	/** Depois do "tem certeza?". */
	padraoSim: 'atu:padraosim',
	previa: 'atu:previa',
	/** Menu "Postar agora". */
	postar: 'atu:postar',
	/** Conectar o tema (ou trocar o token): só o dono do bot. */
	tema: 'atu:tema',
	/** Desconecta o tema (depois do "tem certeza?"). */
	temaTirar: 'atu:tematirar',
} as const;

export const MODAL_ATU = {
	cor: 'atu:m:cor',
	textos: 'atu:m:textos',
	banner: 'atu:m:banner',
	tema: 'atu:m:tema',
} as const;

/** Módulo da Divulgação (em data/, por servidor). */
export const MODULO_DIVULGACAO = 'divulgacao';

/** customIds da Divulgação ("div:"): mesma permissão dos Produtos. */
export const ID_DIV = {
	abrir: 'div:abrir',
	/** Volta para o painel de Produtos. */
	voltar: 'div:voltar',
	ligar: 'div:ligar',
	canal: 'div:canal',
	intervalo: 'div:intervalo',
	cargo: 'div:cargo',
	cor: 'div:cor',
	textos: 'div:textos',
	esgotados: 'div:esgotados',
	/** + ":<página>": a lista dos produtos da mensagem. */
	produtos: 'div:produtos',
	/** + ":<página>": o menu da página. */
	escolher: 'div:escolher',
	previa: 'div:previa',
	postar: 'div:postar',
} as const;

export const MODAL_DIV = {
	cor: 'div:m:cor',
	textos: 'div:m:textos',
} as const;

/** customIds da postagem automática de jogos ("jgt:"): mesma permissão dos Produtos. */
export const ID_JGT = {
	abrir: 'jgt:abrir',
	ligar: 'jgt:ligar',
	intervalo: 'jgt:intervalo',
	quantidade: 'jgt:quantidade',
	postar: 'jgt:postar',
} as const;

export const MODAL_JGT = { intervalo: 'jgt:m:intervalo' } as const;
