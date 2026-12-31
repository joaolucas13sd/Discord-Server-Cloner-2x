/**
 * customIds dos prêmios. "prm:" é a gestão (função "premios"); "prp:" são os pagamentos e entregas,
 * que conferem sozinhos se a pessoa tem a função "premios" ou "premios_pagamentos".
 */
export const ID_PRM = {
	inicio: 'prm:inicio',
	aqui: 'prm:aqui',
	ligar: 'prm:ligar',
	canais: 'prm:canais',
	/** Menu de canal: + ":<qual>" */
	canal: 'prm:canal',
	/** + ":<tipo>" */
	estoque: 'prm:estoque',
	/** + ":<tipo>:<status>:<página>" */
	chaves: 'prm:chaves',
	/** Menu dos status: + ":<tipo>" */
	filtro: 'prm:filtro',
	/** Menu da lista (o valor é o número) */
	abrir: 'prm:abrir',
	/** + ":<número>" */
	valor: 'prm:valor',
	/** + ":<número>:<1|0>" */
	ativar: 'prm:ativar',
	/** + ":<número>" */
	remover: 'prm:remover',
	removerSim: 'prm:removersim',
	/** Todas as que ainda não saíram: + ":<tipo>" */
	limpar: 'prm:limpar',
	/** + ":<tipo>:<número da mais nova que a pessoa viu>" */
	limparSim: 'prm:limparsim',
	codigo: 'prm:codigo',
	/** Manda ao site o que falta e o que ele recusou: + ":<tipo>" */
	enviar: 'prm:enviar',
	/** O site tem o código com outro prêmio: + ":<número>" */
	trocar: 'prm:trocar',
	/** + ":<tipo>" */
	reabastecer: 'prm:reabastecer',
	/** + ":<código do lote>" */
	confirmar: 'prm:confirmar',
	/** + ":<tipo>" */
	produtos: 'prm:produtos',
	/** Menu: + ":<tipo>" */
	escolher: 'prm:escolher',
	/** + ":<tipo>" */
	buscar: 'prm:buscar',
	/** + ":<tipo>:<página>" */
	historico: 'prm:historico',
	/** + ":<página>" */
	falhas: 'prm:falhas',
	/** Menu das falhas */
	falha: 'prm:falha',
	/** + ":<id>" */
	reprocessar: 'prm:reprocessar',
	dispensar: 'prm:dispensar',
	pedido: 'prm:pedido',
	ler: 'prm:ler',
	/** Formulários: + ":<nome>:<dado>" */
	modal: 'prm:m',
} as const;

export const ID_PRP = {
	/** + ":<tipo>:<status>:<página>" */
	lista: 'prp:lista',
	/** Menu dos status: + ":<tipo>" */
	filtro: 'prp:filtro',
	/** Menu da lista (o valor é o número) */
	abrir: 'prp:abrir',
	/** Abre por um botão: + ":<número>" */
	painel: 'prp:painel',
	/** + ":<número>:<status>" */
	mudar: 'prp:mudar',
	/** + ":<número>" */
	contato: 'prp:contato',
	informar: 'prp:informar',
	conferir: 'prp:conferir',
	/** No aviso do canal: abre o prêmio só para quem clicou. + ":<número>" */
	ver: 'prp:ver',
	/** Formulários: + ":<nome>:<número>[:<status>]" */
	modal: 'prp:m',
} as const;
