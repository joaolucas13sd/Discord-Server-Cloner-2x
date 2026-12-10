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
	escolherCargo: 'cfg:escolher-cargo',
	escolherCanal: 'cfg:escolher-canal',
} as const;

export const MODAL_CFG = {
	/** + ":admin" ou ":membro" */
	cargo: 'cfg:m:cargo',
	/** + ":boas_vindas", ":entradas" ou ":saidas" */
	canal: 'cfg:m:canal',
} as const;

/** Botão que volta para o /painel (fica nos painéis de cada função). */
export const botaoPainel = () => botao(ID_PAINEL.inicio, 'Painel', { emoji: icone('painel') });
