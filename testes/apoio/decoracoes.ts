/* A fila de Decorações de Perfil nos testes. */
import { DECORACOES } from '../../src/filas/decoracoes';
import { daFila } from './filas';

export { DECORACOES };
export { apagar, apagarMensagens, calma, entra, escreve, mod, pode, sai } from './filas';
export const { aviso, canaisDosPedidos, canalDe, cartoes, comprar, conferirDocumento, loja, mudarNoSite, reiniciar, relogio, ver, volta } = daFila(DECORACOES, { produto_id: 'prod_decoracao', produto: 'AURORA', opcao: null });
