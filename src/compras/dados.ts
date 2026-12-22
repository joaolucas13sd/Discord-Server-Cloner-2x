import { lerModulo, mudarModulo, salvarModulo } from '../armazenamento';

/** Canal de compras: a configuração de cada servidor e o que já li dos pedidos da loja. */

export const MODULO_COMPRAS = 'compras';
/** O que já li dos pedidos (um só para o bot: a loja é a mesma em todos os servidores). */
export const MODULO_LEITURA_DAS_COMPRAS = 'compras_leitura';

export interface ConfigCompras {
	ativo: boolean;
	canalId: string | null;
	/** Mostra quem comprou (a conta do Discord ligada à loja, ou o primeiro nome); senão, "Cliente da loja". */
	mostrarCliente: boolean;
	/** Desde quando (ms) as compras aparecem: as aprovadas antes de ligar não são postadas. */
	desde: number | null;
	/** Quantas compras já postei aqui. */
	postadas: number;
	/** A última compra postada. */
	ultima: { canalId: string; mensagemId: string; em: number } | null;
	ultimoErro: { em: number; motivo: string } | null;
}

export const padraoCompras = (): ConfigCompras => ({
	ativo: false,
	canalId: null,
	mostrarCliente: true,
	desde: null,
	postadas: 0,
	ultima: null,
	ultimoErro: null,
});

export const lerCompras = (guildId: string) => lerModulo(guildId, MODULO_COMPRAS, padraoCompras);
export const salvarCompras = (guildId: string, c: ConfigCompras) => salvarModulo(guildId, MODULO_COMPRAS, c);
/** Lê, muda e salva de uma vez. */
export const mudarCompras = (guildId: string, mudar: (c: ConfigCompras) => void) => mudarModulo(guildId, MODULO_COMPRAS, padraoCompras, mudar);

export interface LeituraDasCompras {
	/** Até quando (ms) já li as compras: a próxima consulta começa um pouco antes disso. */
	ate: number | null;
	/** Compras já tratadas (id → pagamento em ms), para não postar duas vezes a mesma. */
	vistas: Record<string, number>;
	/** Compras que não chegaram a todos os destinos (o Discord falhou, ou faltava permissão): tento de novo por até uma hora. */
	faltando: Record<string, CompraFaltando>;
}

export interface CompraFaltando {
	pagoEm: number;
	/** Para onde ela ainda precisa ir: "<quem>:<servidor>". */
	destinos: string[];
	vezes: number;
	/** Só tento de novo depois disso (ms). */
	ate: number;
}

export const padraoLeitura = (): LeituraDasCompras => ({ ate: null, vistas: {}, faltando: {} });
