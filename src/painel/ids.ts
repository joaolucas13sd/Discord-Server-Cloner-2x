import { icone } from '../emojis';
import { botao } from '../util/ui';

/** customIds do /painel ("painel:") e das Configurações ("cfg:"). */
export const ID_PAINEL = {
	inicio: 'painel:inicio',
	/** + ":<destino>" */
	ir: 'painel:ir',
} as const;

export const ID_CFG = {
	inicio: 'cfg:inicio',
	cargos: 'cfg:cargos',
	canais: 'cfg:canais',
	diagnostico: 'cfg:diag',
	fuso: 'cfg:fuso',
	/** O menu com os fusos */
	escolherFuso: 'cfg:fuso-sel',
	/** Quem usa o /entregar, e o menu para trocar (só o dono do bot). */
	entregas: 'cfg:entregas',
	quemEntrega: 'cfg:quem-entrega',
	/** Uma página da lista: + ":<cargos|canais>:<página>" */
	lista: 'cfg:lista',
	/** O menu "redefinir algum canal": + ":<cargos|canais>:<página>" (o valor é "<módulo>:<dependência>") */
	redefinir: 'cfg:red',
	/** O menu de um cargo ou canal: + ":<cargos|canais>:<módulo>:<página>:<dependência>" */
	escolher: 'cfg:dep',
	/** Igual ao de cima, no botão que deixa vazio */
	tirar: 'cfg:tirar',
	resetar: 'cfg:resetar',
	resetarSim: 'cfg:resetar-sim',
	automatico: 'cfg:auto',
	/** O menu do que fazer na Criação automática */
	automaticoItens: 'cfg:auto-itens',
	automaticoSim: 'cfg:auto-sim',
} as const;

/** Botão que volta para o /painel (fica nos painéis de cada função). */
export const botaoPainel = () => botao(ID_PAINEL.inicio, 'Painel', { emoji: icone('painel') });
