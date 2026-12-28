/* A fila de Decorações de Perfil nos testes. O cliente compra uma faixa de preço, e diz no canal qual decoração quer. */
import { DECORACOES } from '../../src/filas/decoracoes';
import { novoId } from './discord';
import { daFila, mod } from './filas';
import { png } from './imagem';
import { cl } from './site';

export { DECORACOES };
export { apagar, apagarMensagens, calma, entra, escreve, mod, pode, sai } from './filas';
export const FAIXA = 'Decorações de R$15,99';
export const { aviso, canaisDosPedidos, canalDe, cartoes, comprar, conferirDocumento, loja, mudarNoSite, reiniciar, relogio, ver, volta } = daFila(DECORACOES, {
	aviso: 'pde',
	pedido: (codigo) => `ord_${codigo}0000400080000000000000a1`,
	cliente: { discord_usuario: 'lorena' },
	item: { produto_id: 'prod_decoracoes', produto: 'Decorações de Perfil', opcao: FAIXA, decoracao: null, descricao: 'Uma decoração de avatar da faixa de R$ 15,99 da loja do Discord, à sua escolha.' },
});

/** As capturas de tela que a equipe manda, no servidor de arquivos do Discord. */
export const capturas: Record<string, Buffer> = { 'certa.png': png('captura-1'), 'outra.png': png('captura-2') };
const buscar = globalThis.fetch;
globalThis.fetch = (async (u: any, init: any) => {
	const url = new URL(String(u));
	const bytes = url.hostname === 'cdn.discordapp.com' && capturas[url.pathname.split('/').at(-1)!];
	return bytes ? new Response(new Uint8Array(bytes)) : buscar(u, init);
}) as any;
/** Uma captura como o formulário a recebe. */
export const anexo = (nome: string, size = capturas[nome]?.length ?? 100) => ({ arquivo: [{ id: novoId(), name: nome, url: `https://cdn.discordapp.com/ephemeral-attachments/${nome}`, size, contentType: 'image/png' }] });
/** Manda a captura pelo formulário. */
export const mandarCaptura = (g: any, id: string, quem: any, nome = 'certa.png', size?: number) => cl(g, 'modal', `dcr:prova:${id}`, quem, { efemera: true, campos: anexo(nome, size) });
/** O botão de confirmar da prévia da captura que vale agora. */
export const botaoDaCaptura = (g: any, id: string): string => `dcr:prova-sim:${id}:${mod('entregues/provas').provaDo(g.id, 'decoracoes', id)?.arquivo.split('-').at(-1).split('.')[0]}`;
/** A entrega inteira: a captura e a confirmação. */
export async function entregar(g: any, id: string, quem: any, op: any = {}) {
	await mandarCaptura(g, id, quem);
	return cl(g, 'botao', botaoDaCaptura(g, id), quem, { ...op, efemera: true });
}
/** Só a comprovação, para a equipe mudar a situação por outro caminho. */
export async function comprovar(g: any, id: string, quem: any) {
	const P = mod('entregues/provas');
	P.confirmarProva(g.id, 'decoracoes', id, (await P.receberProva(g.id, 'decoracoes', id, anexo('certa.png').arquivo[0], quem.id)).arquivo);
}
