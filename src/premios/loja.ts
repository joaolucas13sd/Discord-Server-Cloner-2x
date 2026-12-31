import type { Client } from 'discord.js';
import { ErroDaLoja, buscarPedidoDePremio, lojaConfigurada, pedidosDePremios, type ItemDePremio, type PedidoDePremio } from '../loja/ereemby';
import { premios, resumir, transacao } from './banco';
import { postarPremios, registrar, registrarFalha, servidorDosPremios } from './canal';
import { RITMO_DO_ENVIO, esquecerEnvio, voltaDoEnvio } from './envio';
import { TIPOS, codigosNoTexto, palpiteDoCodigo, type TipoDePremio } from './formatos';
import { reconhecerCompra, reembolsarPedido, type Acontecimento } from './regras';
import { repetir } from '../util/acompanhar';

/**
 * O reconhecimento das compras: a cada 30 segundos leio na Ereemby os pedidos pagos e reembolsados
 * que mudaram (com a chave da API da loja, então ninguém de fora consegue inventar uma compra) e olho
 * só os itens dos produtos escolhidos como Roleta Robux ou Raspadinha Pix.
 */

/** O ritmo (os testes encurtam). */
export const ritmoDosPremios = { ler: 30_000, avisar: 5000 };
const MAX_PAGINAS = 5;
/** A loja guarda as datas por segundo: cada leitura repete o último. */
const MARGEM = 1000;
/** A loja pode demorar a entregar o código: depois disso, a equipe é avisada. */
export const ESPERA_DA_ENTREGA = 30 * 60_000;
const DESISTIR_DA_ENTREGA = 30 * 86_400_000;

/** produto → tipo */
export const produtosDosPremios = (): Map<string, TipoDePremio> => new Map(TIPOS.flatMap((t) => premios().config.produtos[t].map((p) => [p.id, t] as const)));

const CAMPO: Record<TipoDePremio, RegExp> = { pix: /\bpix\b/i, robux: /roblox|usu[aá]rio|user\s*name|\bnick/i };
const contatoDoItem = (tipo: TipoDePremio, item: ItemDePremio) => item.campos.find((c) => c.valor && CAMPO[tipo].test(c.nome))?.valor ?? null;

/** Trata um pedido lido da loja. Ler o mesmo pedido de novo não muda nada. Devolve quantos prêmios ele tem. */
export function tratarPedido(p: PedidoDePremio, produtos = produtosDosPremios(), forcar = false): { premios: number; acontecimentos: Acontecimento[] } {
	if (p.status === 'refunded') return { premios: 0, acontecimentos: reembolsarPedido(p.id) };
	const { desde } = premios().config;
	if (!forcar && (desde === null || p.pagoEm === null || p.pagoEm < desde)) return { premios: 0, acontecimentos: [] };
	const acontecimentos: Acontecimento[] = [];
	let total = 0;
	let falta: TipoDePremio | null = null;
	const agora = Date.now();
	const esperandoDesde = premios().esperando[p.id]?.desde ?? agora;

	for (const item of p.itens) {
		const tipo = produtos.get(item.produtoId);
		if (!tipo) continue;
		const base = { origem: 'loja' as const, tipo, pedidoId: p.id, nome: p.nome, contato: contatoDoItem(tipo, item), pago: item.pago, compradoEm: p.pagoEm ?? agora, banido: p.banido };
		for (const d of item.entregas) {
			const prefixo = `${p.id}:${d.id}`;
			const e = premios();
			const candidatos = codigosNoTexto(d.conteudo).map((codigo) => ({ codigo, resumo: resumir(e, tipo, codigo) }));
			const cadastrados = candidatos.filter((c) => e.chaves.some((k) => k.tipo === tipo && k.resumo === c.resumo));
			const palpite = palpiteDoCodigo(d.conteudo);
			const codigos = cadastrados.length ? cadastrados : palpite ? [{ codigo: palpite, resumo: resumir(e, tipo, palpite) }] : [];
			// A loja trocou o código desta entrega depois que eu já tinha visto outro
			const trocado = e.premios.some((x) => x.ids.some((id) => id.startsWith(`${prefixo}:`)) && x.resumo && !candidatos.some((c) => c.resumo === x.resumo));
			if (!codigos.length) codigos.push({ codigo: '', resumo: 'nenhum' });
			for (const c of codigos) {
				total++;
				const r = reconhecerCompra({ ...base, id: `${prefixo}:${c.resumo}`, codigo: c.codigo || null, conferir: trocado ? 'a loja trocou o código entregue nesta compra: veja o outro prêmio do mesmo pedido' : null });
				if (r) acontecimentos.push(...r.acontecimentos);
			}
		}
		const faltam = item.quantidade - item.entregas.length;
		if (faltam <= 0) continue;
		falta = tipo;
		total += faltam;
		if (agora - esperandoDesde < ESPERA_DA_ENTREGA) continue;
		for (let n = item.entregas.length; n < item.quantidade; n++) {
			const r = reconhecerCompra({ ...base, id: `${p.id}:${item.id}:falta${n}`, codigo: null });
			if (r) acontecimentos.push(...r.acontecimentos);
		}
	}

	if (falta || premios().esperando[p.id]) {
		transacao((e) => {
			if (falta && agora - esperandoDesde < DESISTIR_DA_ENTREGA) e.esperando[p.id] = { tipo: falta, desde: esperandoDesde, vistoEm: agora };
			else delete e.esperando[p.id];
		});
	}
	return { premios: total, acontecimentos };
}

// ---------- Leitura ----------

let lendo: Promise<string | null> | null = null;
let ultima: { em: number; motivo: string | null } | null = null;
let falhas = 0;
let proxima = 0;
export const leituraDosPremios = () => ultima;

/** Lê o que mudou na loja. Devolve o motivo se não deu (null = deu). Duas leituras nunca andam juntas. */
export function lerLoja(client: Client<true>): Promise<string | null> {
	lendo ??= (async () => {
		const guild = servidorDosPremios(client);
		const produtos = produtosDosPremios();
		if (!premios().config.ativo || !guild || !lojaConfigurada() || !produtos.size) return 'o reconhecimento está desligado';
		const ids = new Set(produtos.keys());
		let motivo: string | null = null;
		try {
			const marca = premios().marca ?? new Date(premios().config.desde ?? Date.now()).toISOString();
			const depois = new Date(Date.parse(marca) - MARGEM).toISOString();
			let ultimo = marca;
			let cursor: string | null = null;
			// O que passar das páginas de uma vez fica para a próxima leitura, a partir da marca
			for (let n = 0; n < MAX_PAGINAS; n++) {
				const pagina = await pedidosDePremios(depois, cursor, ids);
				for (const p of pagina.itens) {
					registrar(guild, tratarPedido(p, produtos).acontecimentos);
					if (Date.parse(p.alteradoEm) > Date.parse(ultimo)) ultimo = p.alteradoEm;
				}
				cursor = pagina.proxima;
				if (!cursor) break;
			}
			if (ultimo !== premios().marca) transacao((e) => void (e.marca = ultimo));
			await olharQuemEspera(client, ids);
		} catch (e) {
			motivo = e instanceof ErroDaLoja ? e.message : 'erro inesperado ao ler as compras';
			if (!(e instanceof ErroDaLoja)) console.error('Prêmios: erro ao ler as compras:', e instanceof Error ? e.message : String(e));
		}
		falhas = motivo ? falhas + 1 : 0;
		proxima = motivo ? Date.now() + Math.min(10 * 60_000, ritmoDosPremios.ler * 2 ** Math.min(falhas - 1, 5)) : 0;
		// Uma falha passageira não vira registro: só na terceira seguida
		if (falhas === 3) registrarFalha(guild, `não consigo ler as compras na loja: ${motivo}`);
		ultima = { em: Date.now(), motivo };
		return motivo;
	})().finally(() => void (lendo = null));
	return lendo;
}

/** Pedidos pagos sem o código entregue: a cada leitura na primeira hora, depois de hora em hora. */
async function olharQuemEspera(client: Client<true>, ids: ReadonlySet<string>) {
	const agora = Date.now();
	// Primeiro escolho os que estão na hora e só depois corto: os antigos do começo da lista não tomam a vez dos novos
	const naHora = Object.entries(premios().esperando).filter(([, x]) => agora - x.desde <= 60 * 60_000 || agora - x.vistoEm >= 60 * 60_000);
	for (const [id] of naHora.slice(0, 50)) {
		const p = await buscarPedidoDePremio(id, ids);
		if (p) registrar(servidorDosPremios(client), tratarPedido(p, produtosDosPremios(), true).acontecimentos);
		else transacao((e) => void delete e.esperando[id]);
	}
}

/** Alguém da equipe pediu um pedido pelo número (uma compra antiga, ou de antes de escolher o produto). */
export async function reconhecerPedido(client: Client<true>, id: string): Promise<{ premios: number; motivo: string | null }> {
	const produtos = produtosDosPremios();
	try {
		const p = await buscarPedidoDePremio(id, new Set(produtos.keys()));
		if (!p) return { premios: 0, motivo: 'não achei um pedido pago com esse ID na loja' };
		if (p.status === 'refunded') return { premios: 0, motivo: 'esse pedido foi reembolsado' };
		if (!p.itens.length) return { premios: 0, motivo: 'esse pedido não tem nenhum dos produtos de prêmio escolhidos' };
		const r = tratarPedido(p, produtos, true);
		registrar(servidorDosPremios(client), r.acontecimentos);
		return { premios: r.premios, motivo: null };
	} catch (e) {
		if (e instanceof ErroDaLoja) return { premios: 0, motivo: e.message };
		throw e;
	}
}

// ---------- Relógio ----------

let relogioDaLoja: NodeJS.Timeout | null = null;
let relogioDosAvisos: NodeJS.Timeout | null = null;
let relogioDoEnvio: NodeJS.Timeout | null = null;
const calado = (p: Promise<unknown>) => p.catch((e) => console.error('Prêmios:', e instanceof Error ? e.message : String(e)));

export function iniciarPremios(client: Client<true>) {
	pararPremios();
	// Um arquivo de dados estragado para este serviço (e aparece no painel), sem derrubar o resto
	premios();
	const ler = () => {
		if (premios().config.ativo && Date.now() >= proxima) return calado(lerLoja(client));
	};
	relogioDaLoja = repetir('Prêmios: compras', ler, ritmoDosPremios.ler);
	relogioDosAvisos = repetir('Prêmios: avisos', () => {
		const guild = servidorDosPremios(client);
		if (guild?.available && premios().premios.some((p) => p.aviso !== 'ok')) return calado(postarPremios(guild));
	}, ritmoDosPremios.avisar);
	// Vale mesmo com o reconhecimento desligado: quem comprou precisa conseguir usar o código na página
	const enviar = () => calado(voltaDoEnvio(client));
	relogioDoEnvio = repetir('Prêmios: chaves no site', enviar, RITMO_DO_ENVIO);
	relogioDoEnvio.unref();
	relogioDaLoja.unref();
	relogioDosAvisos.unref();
	ler();
	void enviar();
}
export function pararPremios() {
	if (relogioDaLoja) clearInterval(relogioDaLoja);
	if (relogioDosAvisos) clearInterval(relogioDosAvisos);
	if (relogioDoEnvio) clearInterval(relogioDoEnvio);
	relogioDaLoja = relogioDosAvisos = relogioDoEnvio = null;
	esquecerEnvio();
	ultima = null;
	falhas = proxima = 0;
}
/** Mudou algo na conexão ou nos produtos: a próxima leitura não espera a pausa da falha. */
export const lerLojaJa = (client: Client<true>) => {
	proxima = 0;
	return lerLoja(client);
};
