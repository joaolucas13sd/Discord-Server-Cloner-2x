/** customIds do painel de pedidos de estoque ("est:"). */
export const ID_EST = {
	inicio: 'est:inicio',
	logs: 'est:logs',
	enviar: 'est:enviar',
	personalizar: 'est:personalizar',
	previa: 'est:previa',
} as const;

export const MODAL_EST = {
	logs: 'est:m:logs',
	enviar: 'est:m:enviar',
	personalizar: 'est:m:personalizar',
} as const;

/** Mensagem de pedidos no canal ("estoque:"): qualquer pessoa usa. */
export const ID_PUBLICO_ESTOQUE = {
	solicitar: 'estoque:solicitar',
	/** Abre o formulário de novo, com o que a pessoa já tinha escrito. */
	corrigir: 'estoque:corrigir',
	formulario: 'estoque:m:pedido',
} as const;

/** Botão de cada pedido no canal de logs ("estlog:"): + ":<pedido>". Só a equipe usa. */
export const ID_LOG_ESTOQUE = {
	avisar: 'estlog:avisar',
	formulario: 'estlog:m:avisar',
} as const;
