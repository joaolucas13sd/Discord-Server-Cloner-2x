/** Os botões e menus de Proteção → Backup e do /backup. */
export const ID_BACKUP = {
	inicio: 'bkp:inicio',
	fazer: 'bkp:fazer',
	/** Fazer mesmo com o servidor bem menor que no último backup. */
	fazerSim: 'bkp:fazer-sim',
	configurar: 'bkp:configurar',
	auto: 'bkp:auto',
	recuperar: 'bkp:recuperar',
	/** Parar de recriar canais por um tempo. */
	pausar: 'bkp:pausar',
	sozinho: 'bkp:sozinho',
	restaurar: 'bkp:restaurar',
	escolher: 'bkp:escolher',
	/** + ":<servidor do backup>[:anterior|:<versão>]" */
	confirmar: 'bkp:confirmar',
	/** Voltar também o que mudou: primeiro mostra o que vai ser trocado. + a mesma coisa */
	tudo: 'bkp:tudo',
	tudoSim: 'bkp:tudo-sim',
	verificar: 'bkp:verificar',
	comparar: 'bkp:comparar',
	historico: 'bkp:historico',
	/** O histórico inteiro num arquivo. */
	baixar: 'bkp:baixar',
	/** A conversa de um ticket fechado. */
	arquivo: 'bkp:arquivo',
	/** Os botões dos avisos nos canais. + ":<ocorrência>" */
	recriar: 'bkp:recriar',
	desfazer: 'bkp:desfazer',
	desfazerSim: 'bkp:desfazer-sim',
} as const;
