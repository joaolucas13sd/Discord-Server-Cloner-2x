/**
 * customIds dos reembolsos e garantias. "slc:" é a configuração (função "solicitacoes"); "slt:" são os botões do
 * ticket e do cartão da equipe, que conferem sozinhos quem clicou. Todos os "slt:" terminam com o número da solicitação.
 */
export const ID_SLC = {
	inicio: 'slc:inicio',
	ligar: 'slc:ligar',
	pix: 'slc:pix',
	cargos: 'slc:cargos',
	cargosReembolso: 'slc:cargosr',
	cargosGarantia: 'slc:cargosg',
	canal: 'slc:canal',
	escolherCanal: 'slc:canaldef',
	tirarCanal: 'slc:canaltirar',
	termos: 'slc:termos',
	atualizarTermos: 'slc:termosler',
	verTermos: 'slc:termosver',
	escreverTermos: 'slc:termosesc',
	/** Formulário dos termos escritos pela equipe */
	modalTermos: 'slc:m:termos',
	lista: 'slc:lista',
	/** Menu das solicitações (o valor é o número) */
	abrir: 'slc:abrir',
} as const;

export const ID_SLT = {
	/** Menu das compras do cliente (o valor é a posição na lista) */
	compra: 'slt:compra',
	pix: 'slt:pix',
	saldo: 'slt:saldo',
	humano: 'slt:humano',
	/** Só da equipe */
	verPix: 'slt:verpix',
	assumir: 'slt:assumir',
	concluir: 'slt:concluir',
	recusar: 'slt:recusar',
	/** Formulários: + ":<pix|recusar>:<número>" */
	modal: 'slt:m',
} as const;
