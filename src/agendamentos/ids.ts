/** Todos os customIds das mensagens automáticas começam com "ag:". Os que levam ":<id>" no fim estão marcados. */
export const ID_AG = {
	lista: 'ag:lista',
	escolher: 'ag:escolher',
	nova: 'ag:nova',
	/** + ":<id>" */
	ver: 'ag:ver',
	/** + ":<id>" */
	editar: 'ag:editar',
	/** + ":<id>": edita mesmo com outro rascunho aberto (depois do "tem certeza?") */
	editarSim: 'ag:editar-sim',
	/** + ":<id>" */
	horario: 'ag:horario',
	/** + ":<id>" */
	previa: 'ag:previa',
	/** + ":<id>" */
	pausar: 'ag:pausar',
	/** + ":<id>" */
	retomar: 'ag:retomar',
	/** + ":<id>" */
	enviar: 'ag:enviar',
	/** + ":<id>" */
	apagar: 'ag:apagar',
	/** + ":<id>" */
	confirmarApagar: 'ag:apagar-sim',
} as const;

export const MODAL_AG = {
	/** + ":<id>" */
	horario: 'ag:m:horario',
} as const;
