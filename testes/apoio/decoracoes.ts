/* A fila de Decorações de Perfil nos testes. O cliente compra uma faixa de preço, e diz no canal qual decoração quer. */
import { DECORACOES } from '../../src/filas/decoracoes';
import { daFila } from './filas';

export { DECORACOES };
export { apagar, apagarMensagens, calma, entra, escreve, mod, pode, sai } from './filas';
export const FAIXA = 'Decorações de R$15,99';
export const { aviso, canaisDosPedidos, canalDe, cartoes, comprar, conferirDocumento, loja, mudarNoSite, reiniciar, relogio, ver, volta } = daFila(DECORACOES, {
	aviso: 'pde',
	pedido: (codigo) => `ord_${codigo}0000400080000000000000a1`,
	cliente: { discord_usuario: 'lorena' },
	item: { produto_id: 'prod_decoracoes', produto: 'Decorações de Perfil', opcao: FAIXA, decoracao: null, descricao: 'Uma decoração de avatar da faixa de R$ 15,99 da loja do Discord, à sua escolha.' },
});
