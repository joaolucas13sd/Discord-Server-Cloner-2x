/** customIds do Olho de Deus (função "olho"). */
export const ID_ODD = {
	inicio: 'odd:inicio',
	ligar: 'odd:ligar',
	auditar: 'odd:auditar',
	recuperar: 'odd:recuperar',
	/** odd:lista:<abertas|resolvidas>:<página> */
	lista: 'odd:lista',
	escolher: 'odd:escolher',
	/** odd:sistemas:<página> */
	sistemas: 'odd:sistemas',
	canais: 'odd:canais',
	canal: 'odd:canal',
	/** Quem é marcado e os relatórios. */
	avisos: 'odd:avisos',
	cargo: 'odd:cargo',
	mencionar: 'odd:mencionar',
	relatorios: 'odd:relatorios',
	criarCanais: 'odd:criarcanais',
	/** Nas mensagens dos canais: responde só para quem clicou. O ID da ocorrência vem depois. */
	abrir: 'odd:abrir',
	ver: 'odd:ver',
	corrigir: 'odd:corrigir',
	corrigirSim: 'odd:corrigirsim',
	resolver: 'odd:resolver',
	resolverSim: 'odd:resolversim',
	cancelar: 'odd:cancelar',
} as const;
