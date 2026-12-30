/** customIds dos Alertas de estoque esgotado (função "esgotados"). */
export const ID_ESG = {
	inicio: 'esg:inicio',
	ligar: 'esg:ligar',
	criarCanal: 'esg:criarcanal',
	canal: 'esg:canal',
	cargo: 'esg:cargo',
	todos: 'esg:todos',
	testar: 'esg:testar',
	atualizar: 'esg:atualizar',
	/** esg:lista:<página> */
	lista: 'esg:lista',
	abrirDaLista: 'esg:abrir',
	produtos: 'esg:produtos',
	/** esg:fora:<qual menu> */
	fora: 'esg:fora',
	/** No alerta: esg:editar:<id do item>. O id basta para achar o item, por mais antiga que seja a mensagem. */
	editar: 'esg:editar',
	/** esg:mudar:<id do item> e esg:somar:<id do item>: abrem o formulário da quantidade e o das unidades */
	mudar: 'esg:mudar',
	somar: 'esg:somar',
	/** esg:sim:<código da mudança>[:todas] */
	sim: 'esg:sim',
} as const;
export const MODAL_ESG = { quantidade: 'esg:m:qtd', unidades: 'esg:m:uni' } as const;
