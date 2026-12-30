/**
 * customIds das filas de entrega. O painel ("nitro:", "decoracoes:", "impulsos:") é de quem tem a função da fila; os botões do canal do
 * pedido e as telas da equipe ("ntr:", "dcr:", "ipl:") são dos entregadores: cada clique confere quem é (src/filas/equipe.ts).
 */

export const idsDoPainel = (p: string) => ({
	prefixo: `${p}:`,
	inicio: `${p}:inicio`,
	atualizar: `${p}:atualizar`,
	ligar: `${p}:ligar`,
	/** O menu com os cargos dos entregadores. */
	cargos: `${p}:cargos`,
	/** O menu do canal com uma mensagem para cada pedido. */
	quadro: `${p}:quadro`,
	/** O menu do que acontece com o canal no fim. */
	depois: `${p}:depois`,
	ajustes: `${p}:ajustes`,
	textos: `${p}:textos`,
	perguntas: `${p}:perguntas`,
	/** Volta os textos, as perguntas e a cor ao que eram. */
	padrao: `${p}:padrao`,
	testar: `${p}:testar`,
	testarPresente: `${p}:testar-presente`,
});

/** Todos levam o ID do pedido no fim: "ntr:entregue:<pedido>". */
export const idsDaEquipe = (p: string) => ({
	prefixo: `${p}:`,
	/** Começar (ou retomar) a entrega. */
	iniciar: `${p}:iniciar`,
	/** Abre o formulário do motivo. */
	problema: `${p}:problema`,
	entregue: `${p}:entregue`,
	entregueSim: `${p}:entregue-sim`,
	/** A captura de tela que comprova a entrega: abre o formulário, e ele volta com este mesmo ID. */
	prova: `${p}:prova`,
	/** + ":<pedido>:<captura>" */
	provaSim: `${p}:prova-sim`,
	/** O presenteador (ou quem cuida da fila) diz quem recebeu: o botão e o menu de pessoas. */
	presente: `${p}:presente`,
	presenteado: `${p}:presenteado`,
	notificar: `${p}:notificar`,
	/** Os botões do canal respondem numa mensagem só de quem clicou. */
	status: `${p}:status`,
	/** O mesmo pedido, dentro do painel que já está aberto. */
	ver: `${p}:ver`,
	/** O menu "Mudar para". */
	mudar: `${p}:mudar`,
	/** Cancelar ou dizer qual é o problema pede o motivo: + ":<situação>" */
	motivo: `${p}:motivo`,
	canal: `${p}:canal`,
	/** + ":<pedido>:<página>" */
	historico: `${p}:hist`,
	/** A fila: + ":<filtro>:<página>" */
	fila: `${p}:fila`,
	filtro: `${p}:filtro`,
	/** O menu que abre um pedido da lista. */
	abrir: `${p}:abrir`,
	/** Some com um pedido de teste. */
	apagar: `${p}:apagar`,
});

/** A tela que mostra todas as filas, uma ao lado da outra (src/filas/acompanhar.ts). */
export const ID_FILAS = {
	inicio: 'filas:inicio',
	/** O menu que abre os pedidos de uma fila: o valor é "<fila>:<filtro>". */
	abrir: 'filas:abrir',
} as const;
