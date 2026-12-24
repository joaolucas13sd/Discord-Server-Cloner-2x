/** Módulos das vendas (em data/, por servidor). */
export const MODULO_VENDAS = 'vendas';
export const MODULO_AVISOS_DE_ESTOQUE = 'vendas_avisos';

/** customIds do painel das vendas ("vnd:"): mesma permissão dos Produtos. */
export const ID_VND = {
	/** O site decide quem tem o cargo de cliente (liga/desliga) */
	cargoPeloSite: 'vnd:cargosite',
	abrir: 'vnd:abrir',
	/** Volta para o painel de Produtos. */
	voltar: 'vnd:voltar',
	/** Canal da vitrine. */
	canal: 'vnd:canal',
	/** Posta a vitrine (ou atualiza a que já está no canal); + ":novo" posta de novo, no fim do canal. */
	postar: 'vnd:postar',
	/** Pergunta antes de apagar a vitrine do canal. */
	apagar: 'vnd:apagar',
	apagarSim: 'vnd:apagarsim',
	pausar: 'vnd:pausar',
	esgotados: 'vnd:esgotados',
	/** + ":<página>": a lista dos produtos à venda. */
	produtos: 'vnd:produtos',
	/** + ":<página>": o menu da página. */
	escolher: 'vnd:escolher',
	/** Posts de um produto só: + ":<página>" a lista para escolher o produto. */
	posts: 'vnd:posts',
	/** + ":<página>": o menu do produto a postar. */
	postProduto: 'vnd:postprod',
	/** + ":<produto>": o menu do canal do post. */
	postCanal: 'vnd:postcanal',
	/** Menu dos posts para apagar (pergunta antes). */
	apagarPost: 'vnd:apagarpost',
	/** + ":<mensagem>". */
	apagarPostSim: 'vnd:apagarpostsim',
	/** Avisos de estoque ligados ou não. */
	avisos: 'vnd:avisos',
	/** Depois da compra: a DM e o cargo de cliente. */
	compra: 'vnd:compra',
	dm: 'vnd:dm',
	cargo: 'vnd:cargo',
	/** Cargo de quem já gastou bastante, e quanto é bastante. */
	vip: 'vnd:vip',
	vipMinimo: 'vnd:vipmin',
	estatisticas: 'vnd:estat',
	aparencia: 'vnd:aparencia',
	previa: 'vnd:previa',
} as const;

export const MODAL_VND = {
	aparencia: 'vnd:m:aparencia',
	vipMinimo: 'vnd:m:vipmin',
} as const;

/** Botões e menus da vitrine e dos posts ("vndc:"): qualquer pessoa usa. */
export const ID_VNDC = {
	/** Menu da vitrine: uma categoria (ou "p:<produto>" quando a loja tem poucos produtos). */
	categoria: 'vndc:cat',
	/** + ":<página>": todas as categorias (quando passam de 25). */
	categorias: 'vndc:cats',
	/** + ":<categoria>:<página>": os produtos de uma categoria. */
	pagina: 'vndc:pg',
	/** Menu dos produtos; no botão Comprar dos posts: + ":<produto>". */
	produto: 'vndc:prod',
	/** + ":<produto>": o menu das opções (variações). */
	variante: 'vndc:var',
	/** + ":<produto>:<opção ou ->": testar um cupom. */
	cupom: 'vndc:cupom',
	/** + ":<produto>:<opção ou ->": avisar quando voltar ao estoque (ou cancelar o aviso). */
	avisar: 'vndc:avisar',
	/** Os avisos de estoque de quem tocou. */
	avisos: 'vndc:avisos',
	/** Menu para cancelar avisos. */
	cancelar: 'vndc:cancelar',
	/** As compras de quem tocou (a conta do Discord ligada à loja). */
	compras: 'vndc:compras',
	/** + ":<categoria>": volta para a lista da categoria. */
	voltar: 'vndc:voltar',
} as const;

export const MODAL_VNDC = {
	/** + ":<produto>:<opção ou ->" */
	cupom: 'vndc:m:cupom',
} as const;
