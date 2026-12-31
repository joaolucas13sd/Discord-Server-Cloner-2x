/**
 * Os customIds do módulo.
 * - `cod:` são os botões do cliente, dentro do ticket: qualquer um clica e o bot confere quem é.
 * - `eml:` são as telas da equipe (/painel → Configurações → E-mails e o "Conta e códigos" do ticket).
 */
export const ID_COD = {
	pedir: 'cod:pedir',
	/** Menu com os pedidos do cliente. */
	qual: 'cod:qual',
	/** cod:de:<vínculo> */
	de: 'cod:de',
	equipe: 'cod:equipe',
	/** Abre o formulário com o e-mail da compra e o da conta. */
	emails: 'cod:emails',
	modal: 'cod:m',
	/** No código mandado pela conversa do ticket: cod:outro:<vínculo> */
	outro: 'cod:outro',
} as const;

export const ID_EML = {
	/** eml:inicio[:<página do menu de caixas>] */
	inicio: 'eml:inicio',
	ligar: 'eml:ligar',
	/** Menu com as caixas. */
	caixas: 'eml:caixas',
	/** eml:caixa:<caixa> */
	caixa: 'eml:caixa',
	ativar: 'eml:ativar',
	testar: 'eml:testar',
	renomear: 'eml:renomear',
	reconectar: 'eml:reconectar',
	remover: 'eml:remover',
	removerSim: 'eml:removersim',

	conectar: 'eml:conectar',
	/** eml:com:<google|microsoft|site> */
	com: 'eml:com',
	/** Vários links de uma vez: eml:varios[:<serviço>] */
	varios: 'eml:varios',
	colar: 'eml:colar',
	jaAutorizei: 'eml:pronto',
	cancelar: 'eml:cancelar',

	contaNova: 'eml:contanova',
	/** Menu com as contas da caixa: eml:contas:<caixa> */
	contas: 'eml:contas',
	/** eml:conta:<conta> */
	conta: 'eml:conta',
	contaEditar: 'eml:contaed',
	contaRemover: 'eml:contarem',
	contaRemoverSim: 'eml:contaremsim',

	/** eml:pedidos:<página> */
	pedidos: 'eml:pedidos',
	/** Menu com os pedidos ligados da página. */
	pedido: 'eml:pedido',
	/** eml:ligarpedido:<conta> */
	ligarPedido: 'eml:ligarped',
	desligarPedido: 'eml:desligar',

	/** eml:hist:<filtro>:<página> */
	historico: 'eml:hist',
	filtro: 'eml:filtro',
	/** eml:consultas:<página> */
	consultas: 'eml:consultas',
	/** eml:aud:<página> */
	auditoria: 'eml:aud',

	servicos: 'eml:servicos',
	servico: 'eml:servico',
	servicoNovo: 'eml:serviconovo',
	/** eml:served:<serviço> */
	servicoEditar: 'eml:served',
	servicoVoltar: 'eml:servorig',
	regras: 'eml:regras',
	apps: 'eml:apps',
	/** eml:app:<google|microsoft> */
	app: 'eml:app',
	appTirar: 'eml:apptirar',

	/** Dentro do ticket (equipe). */
	ticket: 'eml:tk',
	/** Menu com as compras do cliente. */
	ticketPedido: 'eml:tkped',
	/** Menu com as contas: eml:tkconta:<pedido>:<n> */
	ticketConta: 'eml:tkconta',
	ticketOutro: 'eml:tkoutro',
	/** Formulários: eml:m:<nome>[:<id>] */
	modal: 'eml:m',
} as const;
