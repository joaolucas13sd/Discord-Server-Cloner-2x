/** customIds dos Registros ("log:"): mesma permissão das Configurações. */
export const ID_LOG = {
	abrir: 'log:abrir',
	/** Menu do canal padrão. */
	canal: 'log:canal',
	/** Menu que abre um módulo. */
	modulo: 'log:mod',
	/** + ":<módulo>" */
	ver: 'log:ver',
	/** + ":<módulo>": o canal dos registros do módulo. */
	canalDoModulo: 'log:mcanal',
	/** + ":<módulo>": o menu com os eventos ligados. */
	ligados: 'log:ligados',
	/** + ":<módulo>": o menu que abre um evento. */
	evento: 'log:ev',
	/** + ":<módulo>:<evento>" */
	alternar: 'log:alternar',
	/** + ":<módulo>:<evento>": o canal só desse evento. */
	canalDoEvento: 'log:ecanal',
	/** + ":<módulo>:<evento>": manda um registro de teste. */
	testar: 'log:testar',
} as const;
