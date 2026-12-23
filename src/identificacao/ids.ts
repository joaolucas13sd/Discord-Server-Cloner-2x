/**
 * customIds do Sistema de Compras. "idc:" é a configuração (função "identificacao"); "idt:" é o cartão dentro
 * do ticket, que confere sozinho quem clicou (o cliente do ticket ou a equipe).
 */
export const ID_IDC = {
	inicio: 'idc:inicio',
	ligar: 'idc:ligar',
	testar: 'idc:testar',
	email: 'idc:email',
	/** Escolher o serviço que envia: o valor é "brevo" ou "resend" */
	servico: 'idc:servico',
	testarEmail: 'idc:testaremail',
	desconectar: 'idc:desconectar',
	desconectarSim: 'idc:desconectarsim',
	discord: 'idc:discord',
	textos: 'idc:textos',
	status: 'idc:status',
	canal: 'idc:canal',
	cargos: 'idc:cargos',
	escolherCargos: 'idc:cargosdef',
	/** Formulários: + ":<nome>[:<serviço>]" */
	modal: 'idc:m',
} as const;

export const ID_IDT = {
	email: 'idt:email',
	codigo: 'idt:codigo',
	/** Mostrar as compras do e-mail que a pessoa já confirmou antes */
	cadastrado: 'idt:cadastrado',
	reenviar: 'idt:reenviar',
	/** Menu das compras (o valor é a posição na lista) */
	escolher: 'idt:escolher',
	/** + ":<página>" */
	pagina: 'idt:pag',
	fora: 'idt:fora',
	trocar: 'idt:trocar',
	atualizar: 'idt:atualizar',
	/** Só administradores: o que a loja entregou ao cliente */
	entregue: 'idt:entregue',
	/** Só da equipe: procurar um pedido pelo ID */
	consultar: 'idt:consultar',
	/** + ":<pedido>:<posição do item>" */
	ligar: 'idt:ligar',
	/** Formulários: + ":<email|codigo|consultar>" */
	modal: 'idt:m',
} as const;

/** O campo do e-mail no formulário de abertura do ticket. */
export const CAMPO_DO_EMAIL = 'compra_email';
