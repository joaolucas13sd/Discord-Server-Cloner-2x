import { buscarCatalogo, lojaConfigurada, variacoesDoProduto, type Catalogo, type Produto } from '../loja/ereemby';
import { itensDoProduto } from '../loja/itens';
import { semONomeDoProduto } from '../vendas/catalogo';
import { emPartes } from '../util/texto';
import { mandarEstoque, type ItemDoEstoque } from './site';

/**
 * O estoque da loja, contado para o site: é a comparação entre uma contagem e a outra que mostra o que voltou. Só o que
 * mudou vai a cada rodada; a loja inteira vai quando o bot liga (e o que não veio saiu da loja) e a cada 12 horas. O bot
 * só lê a loja: não muda estoque.
 */

const TUDO_A_CADA = 12 * 60 * 60_000;
const POR_VEZ = 200;
/** Produtos com o estoque exato conferido por rodada (um pedido à loja para cada). */
const MAX_EXATOS = 25;

/** item -> o que o site já sabe dele. */
const mandados = new Map<string, { chave: string; item: ItemDoEstoque }>();
const quantidades = new Map<string, number | null>();
let vigiar: string[] = [];
const conferidos = new Map<string, number>();
let tudoEm = 0;

export function esquecerEstoque() {
	mandados.clear();
	quantidades.clear();
	vigiar = [];
	conferidos.clear();
	tudoEm = 0;
}
/** Quantos itens da loja estou acompanhando. */
export const itensAcompanhados = () => mandados.size;
/** O estoque na última contagem (undefined = não sei; null = a loja não conta). O id é o do site: sem "prod_" e sem traços. */
export const estoqueDe = (item: string) => quantidades.get(item);

/** O mesmo jeito de escrever o ID que o site usa (idDoItem, em tools/worker-pedidos/comum.js). */
const idDoSite = (id: string) => id.trim().toLowerCase().replace(/^[a-z]+_/, '').replace(/-/g, '');

function itensDe(cat: Catalogo, p: Produto, exato: boolean): ItemDoEstoque[] {
	const categoria = (p.category_id && cat.categorias.get(p.category_id)) || null;
	return itensDoProduto(cat, p).map((x) => {
		const opcao = x.variante ? semONomeDoProduto(p.name, x.nome) : '';
		return { id: x.id, produto: p.id, nome: opcao && opcao !== p.name.trim() ? `${p.name.trim()} · ${opcao}` : p.name.trim(), imagem: x.imagem, link: x.url, categoria, estoque: x.qtd, ativo: true, exato };
	});
}

/** Conta e manda. Lança quando a loja ou o site não responde: a próxima rodada tenta de novo. */
export async function contarEstoque(): Promise<void> {
	const agora = Date.now();
	if (!lojaConfigurada()) return;
	const cat = await buscarCatalogo();
	// Uma loja vazia é quase sempre uma resposta errada: não digo ao site que tudo acabou
	if (!cat.produtos.length) return;
	const inteira = agora - tudoEm >= TUDO_A_CADA;
	// Acabei de ligar: antes de tudo, pergunto de quais produtos preciso do estoque exato
	if (!tudoEm) vigiar = await mandarEstoque([]);
	const vigiados = new Set(vigiar);
	const daVez = new Set([...vigiar].sort((a, b) => (conferidos.get(a) ?? 0) - (conferidos.get(b) ?? 0)).slice(0, MAX_EXATOS));
	const itens: ItemDoEstoque[] = [];
	const presentes = new Set<string>();
	const manter: string[] = [];
	for (const p of cat.produtos) {
		let usar = cat;
		let exato = !p.has_variants;
		if (p.has_variants && daVez.has(p.id)) {
			conferidos.set(p.id, agora);
			try {
				usar = { ...cat, porProduto: new Map([[p.id, await variacoesDoProduto(p.id)]]) };
				exato = true;
			} catch (e) {
				console.warn(`📦 Restock: não consegui conferir o estoque de um produto: ${e instanceof Error ? e.message : String(e)}`);
			}
		}
		for (const x of itensDe(usar, p, exato)) {
			presentes.add(x.id);
			// Com alguém esperando, a cópia do catálogo (que pode estar atrasada) não basta para dizer que voltou
			if (!exato && vigiados.has(p.id)) manter.push(x.id);
			else itens.push(x);
		}
	}
	const chave = (x: ItemDoEstoque) => JSON.stringify([x.nome, x.imagem, x.link, x.categoria, x.estoque, x.ativo]);
	for (const [id, { item }] of mandados) if (!presentes.has(id)) itens.push({ ...item, ativo: false });
	const novos = itens.filter((x) => inteira || mandados.get(x.id)?.chave !== chave(x) || (x.exato && vigiados.has(x.produto)));
	const partes = emPartes(novos, POR_VEZ);
	if (!partes.length) partes.push([]);
	for (const [n, parte] of partes.entries()) {
		const fim = !tudoEm && n === partes.length - 1;
		vigiar = await mandarEstoque(parte, inteira ? agora : 0, fim, fim ? manter : []);
		for (const x of parte) {
			if (x.ativo) mandados.set(x.id, { chave: chave(x), item: x });
			else mandados.delete(x.id);
			quantidades.set(idDoSite(x.id), x.ativo ? x.estoque : 0);
		}
	}
	if (inteira) tudoEm = agora;
}
