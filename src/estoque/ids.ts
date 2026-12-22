/**
 * customIds do Pedir estoque. Painel da equipe ("est:"): os de um painel de pedidos levam o id
 * dele no fim (":<painel>"). Mensagem de pedidos ("estoque:"): qualquer pessoa usa; também levam
 * ":<painel>" (as mensagens de antes dos painéis não têm e são do primeiro painel).
 */
export const ID_EST = {
	inicio: 'est:inicio',
	/** Cria mais um painel de pedir estoque. */
	criar: 'est:criar',
	abrir: 'est:abrir',
	logs: 'est:logs',
	enviar: 'est:enviar',
	/** Textos da mensagem e do formulário. */
	personalizar: 'est:personalizar',
	/** + ":<painel>:<parte>": abre o formulário de uma parte dos textos. */
	editar: 'est:editar',
	/** O visual: mensagem livre, ícones, imagens, botões e estilo. */
	visual: 'est:visual',
	livre: 'est:livre',
	/** + ":<painel>:<imagem|miniatura>" */
	imagem: 'est:img',
	links: 'est:links',
	/** Menus: qual ícone trocar, a cor do botão e o que fica ligado. */
	icone: 'est:icone',
	corDoBotao: 'est:corbotao',
	estilo: 'est:estilo',
	previa: 'est:previa',
	/** Abre o formulário do cliente só para ver (nada é enviado). */
	testar: 'est:testar',
	padrao: 'est:padrao',
	/** Depois do "tem certeza?". */
	padraoSim: 'est:padraosim',
	apagar: 'est:apagar',
	confirmarApagar: 'est:apagar_sim',
} as const;

export const MODAL_EST = {
	logs: 'est:m:logs',
	enviar: 'est:m:enviar',
	/** + ":<painel>:<parte>" */
	parte: 'est:m:parte',
	teste: 'est:m:teste',
	livre: 'est:m:livre',
	imagem: 'est:m:img',
	links: 'est:m:links',
	/** + ":<painel>:<ícone>" */
	icone: 'est:m:icone',
} as const;

export const ID_PUBLICO_ESTOQUE = {
	solicitar: 'estoque:solicitar',
	corrigir: 'estoque:corrigir',
	formulario: 'estoque:m:pedido',
} as const;

/** Botão e formulário do aviso de reestoque, no canal de logs ("estlog:"): + ":<pedido>". */
export const ID_LOG_ESTOQUE = {
	avisar: 'estlog:avisar',
	formulario: 'estlog:m:avisar',
} as const;
