/** customIds da conversa com o Kiro: qualquer pessoa usa, e cada botão confere de quem é. */
export const ID_KIB = {
	/** kib:ver:<resposta>: a resposta particular, no canal. */
	ver: 'kib:ver',
	/** kib:sim:<pedido> e kib:palavra:<pedido> (o formulário das ações críticas). */
	sim: 'kib:sim',
	palavra: 'kib:palavra',
	nao: 'kib:nao',
	/** kib:lembrar:<resposta> */
	lembrar: 'kib:lembrar',
	continuar: 'kib:continuar',
	pergunta: 'kib:pergunta',
	/** kib:pref:<id>: apaga uma preferência. */
	preferencia: 'kib:pref',
	esquecer: 'kib:esquecer',
	/** Os campos dos formulários. */
	texto: 'texto',
} as const;

/** customIds do painel do Kiro (função "kiro"). */
export const ID_KIA = {
	inicio: 'kia:inicio',
	ligar: 'kia:ligar',
	marcado: 'kia:marcado',
	/** kia:ferramentas:<página> */
	ferramentas: 'kia:ferramentas',
	/** kia:trocar:<página>: liga e desliga as escolhidas no menu. */
	trocar: 'kia:trocar',
	niveis: 'kia:niveis',
	cargosDoDono: 'kia:cargosdono',
	/** kia:atividade:<página> */
	atividade: 'kia:atividade',
	criarCanal: 'kia:criarcanal',
	cupons: 'kia:cupons',
	/** O formulário dos cupons. */
	salvarCupons: 'kia:salvarcupons',
} as const;
