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
	/** O menu que abre um módulo: + ":<cargos|canais>" */
	modulo: 'cfg:mod',
	/** A tela de um módulo: + ":<cargos|canais>:<módulo>:<página>" */
	ver: 'cfg:ver',
	/** O menu de um cargo ou canal: + ":<cargos|canais>:<módulo>:<página>:<dependência>" */
	escolher: 'cfg:dep',
} as const;

/** Botão que volta para o /painel (fica nos painéis de cada função). */
export const botaoPainel = () => botao(ID_PAINEL.inicio, 'Painel', { emoji: icone('painel') });
