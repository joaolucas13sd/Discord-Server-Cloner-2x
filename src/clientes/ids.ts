/**
 * customIds da Integração com a Rei dos Nitros. "rdn:" é a configuração (função "identificacao"); "cli:" é a
 * consulta de um cliente, que confere sozinha quem clicou.
 */
export const ID_RDN = {
	inicio: 'rdn:inicio',
	ligar: 'rdn:ligar',
	conexao: 'rdn:conexao',
	desconectar: 'rdn:desconectar',
	desconectarSim: 'rdn:desconectarsim',
	ajustes: 'rdn:ajustes',
	/** O que fazer quando a API não responde (menu) */
	semApi: 'rdn:semapi',
	testar: 'rdn:testar',
	limpar: 'rdn:limpar',
	/** Formulários: + ":<conexao|ajustes>" */
	modal: 'rdn:m',
} as const;

/** O cargo de cliente (/cargo_cliente): só administradores. */
export const ID_CGC = {
	/** + ":<página>" */
	geral: 'cgc:geral',
	/** + ":<Discord ID>" */
	sincronizar: 'cgc:sinc',
	todos: 'cgc:todos',
	todosSim: 'cgc:todossim',
} as const;

export const ID_CLI = {
	/** + ":<Discord ID>:<página>" */
	pagina: 'cli:pag',
	/** + ":<Discord ID>" */
	atualizar: 'cli:atualizar',
} as const;
