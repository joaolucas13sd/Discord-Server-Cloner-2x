/** customIds do Auth. O painel da equipe (função "auth"). */
export const ID_AUTH = {
	inicio: 'auth:inicio',
	ligar: 'auth:ligar',
	reiniciar: 'auth:reiniciar',
	reiniciarSim: 'auth:reiniciarsim',
	/** O login do Discord: Client ID, Client Secret e o endereço de retorno (só o dono do bot muda). */
	app: 'auth:app',
	appEditar: 'auth:appeditar',
	appSalvar: 'auth:appsalvar',
	appTestar: 'auth:apptestar',
	appRetorno: 'auth:appretorno',
	appRetornoSalvar: 'auth:appretornosalvar',
	appEsquecer: 'auth:appesquecer',
	appEsquecerSim: 'auth:appesquecersim',
	/** O painel que fica nos canais. */
	aparencia: 'auth:aparencia',
	textos: 'auth:textos',
	textosSalvar: 'auth:textossalvar',
	imagem: 'auth:imagem',
	imagemSalvar: 'auth:imagemsalvar',
	semImagem: 'auth:semimagem',
	previa: 'auth:previa',
	publicar: 'auth:publicar',
	atualizar: 'auth:atualizar',
	padrao: 'auth:padrao',
	padraoSim: 'auth:padraosim',
	/** Os cargos e a validade. */
	cargos: 'auth:cargos',
	dar: 'auth:dar',
	tirar: 'auth:tirar',
	naEntrada: 'auth:naentrada',
	validade: 'auth:validade',
	aoVencer: 'auth:aovencer',
	aplicarATodos: 'auth:aplicaratodos',
	criarCargo: 'auth:criarcargo',
	/** As mensagens de quem se verifica. */
	mensagens: 'auth:mensagens',
	mensagensEditar: 'auth:mensagenseditar',
	mensagensSalvar: 'auth:mensagenssalvar',
	/** auth:usuarios[:<filtro>:<página>] (a busca fica na memória; sem filtro, começa do zero) */
	usuarios: 'auth:usuarios',
	filtro: 'auth:filtro',
	buscar: 'auth:buscar',
	buscarSalvar: 'auth:buscarsalvar',
	limparBusca: 'auth:limparbusca',
	escolher: 'auth:escolher',
	exportar: 'auth:exportar',
	/** Uma pessoa: o ID vem depois. */
	pessoa: 'auth:pessoa',
	pessoaCargos: 'auth:pessoacargos',
	pessoaSair: 'auth:pessoasair',
	pessoaSairSim: 'auth:pessoasairsim',
	pessoaApagar: 'auth:pessoaapagar',
	pessoaApagarSim: 'auth:pessoaapagarsim',
	estatisticas: 'auth:estatisticas',
	/** auth:historico:<tipo|todos|erros>:<página>[:<pessoa>] */
	historico: 'auth:historico',
	tipo: 'auth:tipo',
} as const;

/** O que qualquer pessoa usa, no canal e na mensagem que só ela vê. Quem clica só mexe na própria conta. */
export const ID_VERIF = {
	comecar: 'verif:comecar',
	porque: 'verif:porque',
	conta: 'verif:conta',
	renovar: 'verif:renovar',
	sair: 'verif:sair',
	sairSim: 'verif:sairsim',
	/** A autorização para receber o convite do servidor reserva. */
	reserva: 'verif:reserva',
	reservaSim: 'verif:reservasim',
	reservaNao: 'verif:reservanao',
} as const;

/** Na DM de quem autorizou: o número da migração, ou o ID do servidor principal, vem depois. */
export const ID_AUTDM = {
	/** autdm:novo:<migração> */
	novo: 'autdm:novo',
	/** autdm:preciso:<principal> */
	preciso: 'autdm:preciso',
	revogar: 'autdm:revogar',
	revogarSim: 'autdm:revogarsim',
} as const;
