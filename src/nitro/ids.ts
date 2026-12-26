/**
 * customIds da fila de entregas do Nitro. "nitro:" é o painel (função "nitro"); "ntr:" são os botões do canal do pedido e
 * a fila, que os entregadores usam: cada clique confere quem é (src/nitro/equipe.ts).
 */

export const ID_NITRO = {
	inicio: 'nitro:inicio',
	atualizar: 'nitro:atualizar',
	ligar: 'nitro:ligar',
	/** O menu com os cargos dos entregadores. */
	cargos: 'nitro:cargos',
	/** O menu do que acontece com o canal no fim. */
	depois: 'nitro:depois',
	ajustes: 'nitro:ajustes',
	textos: 'nitro:textos',
	/** Volta os textos e a cor ao que eram. */
	padrao: 'nitro:padrao',
	testar: 'nitro:testar',
} as const;

/** Todos levam o ID do pedido no fim: "ntr:entregue:<pedido>". */
export const ID_NTR = {
	entregue: 'ntr:entregue',
	entregueSim: 'ntr:entregue-sim',
	notificar: 'ntr:notificar',
	/** Os botões do canal respondem numa mensagem só de quem clicou. */
	status: 'ntr:status',
	/** O mesmo pedido, dentro do painel que já está aberto. */
	ver: 'ntr:ver',
	/** O menu "Mudar para". */
	mudar: 'ntr:mudar',
	/** Cancelar ou dizer qual é o problema pede o motivo: + ":<situação>" */
	motivo: 'ntr:motivo',
	canal: 'ntr:canal',
	/** + ":<pedido>:<página>" */
	historico: 'ntr:hist',
	/** A fila: + ":<filtro>:<página>" */
	fila: 'ntr:fila',
	filtro: 'ntr:filtro',
	/** O menu que abre um pedido da lista. */
	abrir: 'ntr:abrir',
	/** Some com um pedido de teste. */
	apagar: 'ntr:apagar',
} as const;
