/** customIds dos Níveis de clientes (função "niveis"). */
export const ID_NIV = {
	inicio: 'niv:inicio',
	ligar: 'niv:ligar',
	criarCanal: 'niv:criarcanal',
	testar: 'niv:testar',
	/** O desenho do perfil com tudo em zero. */
	previa: 'niv:previa',
	atualizar: 'niv:atualizar',
	/** Confere de novo todos os clientes. */
	todos: 'niv:todos',
	niveis: 'niv:niveis',
	/** O menu abre um nível: o valor é o ID dele. */
	nivel: 'niv:nivel',
	/** Cria no Discord os cargos que faltam. */
	criarCargos: 'niv:criarcargos',
	/** Seguidos de ":<ID do nível>". */
	editar: 'niv:editar',
	cargo: 'niv:cargo',
	/** Seguidos de ":<página>". */
	clientes: 'niv:clientes',
	historico: 'niv:historico',
	/** O menu de pessoas abre um cliente. */
	escolher: 'niv:escolher',
	/** Seguidos de ":<Discord ID>". */
	cliente: 'niv:cliente',
	reprocessar: 'niv:reprocessar',
	imagem: 'niv:imagem',
} as const;

/** O botão VER MEU PERFIL da DM: + ":<servidor>". Mostra sempre os dados de quem clicou. */
export const ID_NVDM = 'nvdm:perfil';
