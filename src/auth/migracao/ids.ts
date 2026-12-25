/** customIds do painel da migração. O ID do servidor principal vem logo depois da ação, e o resto depois dele. */
export const ID_MIG = {
	/** Troca a mensagem pelo painel; `abrir` responde com um painel novo (o aviso que chegou na DM continua lá). */
	inicio: 'mig:inicio',
	abrir: 'mig:abrir',
	/** Conferir a estrutura, ver os números e confirmar. */
	comecar: 'mig:comecar',
	confirmar: 'mig:confirmar',
	confirmarSalvar: 'mig:confirmarsalvar',
	/** Todos com :<principal>:<migração>, que pode ser uma simulação: o botão de uma tela antiga não mexe na migração de agora. */
	pausar: 'mig:pausar',
	retomar: 'mig:retomar',
	cancelar: 'mig:cancelar',
	cancelarSim: 'mig:cancelarsim',
	encerrar: 'mig:encerrar',
	encerrarSim: 'mig:encerrarsim',
	repetir: 'mig:repetir',
	simular: 'mig:simular',
	/** mig:simularsim:<principal>:<cenário> */
	simularSim: 'mig:simularsim',
	/** O servidor reserva. mig:escolhersim:<principal>:<servidor> e mig:prepararsim:<principal>:<completar ou igualar> */
	reserva: 'mig:reserva',
	escolher: 'mig:escolher',
	escolherSim: 'mig:escolhersim',
	canal: 'mig:canal',
	conferir: 'mig:conferir',
	preparar: 'mig:preparar',
	prepararSim: 'mig:prepararsim',
	deixar: 'mig:deixar',
	deixarSim: 'mig:deixarsim',
	/** mig:pessoas:<principal>:<lista>:<página>:<migração>, e o menu que troca de lista: mig:lista:<principal>:<migração> (0 = a de agora) */
	pessoas: 'mig:pessoas',
	lista: 'mig:lista',
	/** Quem autorizou e foi banido do principal: mig:banidas:<principal>:<liberar, liberarsim ou manter> */
	banidas: 'mig:banidas',
	/** mig:exportar:<principal>:<lista>:<migração> */
	exportar: 'mig:exportar',
	/** mig:relatorio:<principal>:<migração> (nada = a última) */
	relatorio: 'mig:relatorio',
	/** mig:historico:<principal>:<página> */
	historico: 'mig:historico',
	ver: 'mig:ver',
	/** O texto do aviso. */
	mensagem: 'mig:mensagem',
	mensagemEditar: 'mig:mensagemeditar',
	mensagemSalvar: 'mig:mensagemsalvar',
	mensagemPadrao: 'mig:mensagempadrao',
	/** Quem comanda, o ritmo, a recuperação automática e a página. */
	ajustes: 'mig:ajustes',
	pedir: 'mig:pedir',
	pagina: 'mig:pagina',
	ritmo: 'mig:ritmo',
	sozinho: 'mig:sozinho',
	responsaveis: 'mig:responsaveis',
	nota: 'mig:nota',
	notaSalvar: 'mig:notasalvar',
} as const;
export type AcaoDaMigracao = (typeof ID_MIG)[keyof typeof ID_MIG];
