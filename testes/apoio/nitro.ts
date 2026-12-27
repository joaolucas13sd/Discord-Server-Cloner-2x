/* A fila de Nitro nos testes. */
import { NITRO } from '../../src/filas/nitro';
import { daFila } from './filas';

export { NITRO };
export { apagar, apagarMensagens, calma, entra, escreve, mod, pode, sai } from './filas';
export const { aviso, canaisDosPedidos, canalDe, cartoes, comprar, conferirDocumento, loja, mudarNoSite, reiniciar, relogio, ver, volta } = daFila(NITRO, {
	aviso: 'nte',
	pedido: (codigo) => `AM_${codigo}-0000-4000-8000-000000000001`,
	item: { produto_id: 'prod_nitro', produto: 'DISCORD NITRO', opcao: '1 MÊS' },
});
