import type { Client } from 'discord.js';
import { GLOBAL, lerModulo, mudarModulo } from '../armazenamento';
import { nomeCurto, ouvirCompras, type OuvinteDasCompras } from '../compras/canal';
import { COR_DO_LOG, registraEvento, registrarEvento } from '../logs/registrar';
import { ErroDaLoja, formatarPreco, lojaConfigurada, pedidosAlterados, type MetodoDePagamento } from '../loja/ereemby';
import { codigoDe } from '../util/discord';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';

/**
 * Os registros das vendas da loja: cada compra paga e cada pagamento devolvido. Só leitura, e nunca
 * com o e-mail de quem comprou.
 */

const MODULO = 'vendas-registros';
interface DadosDosRegistros {
	/** Servidor → desde quando as vendas são registradas (as de antes não aparecem). */
	desde: Record<string, number>;
	/** Até onde já li os pedidos alterados (updated_at da Ereemby). null = ninguém registra devoluções. */
	marca: string | null;
	/** "<servidor>:<pedido>" já registrados (o pedido pode mudar de novo depois). */
	devolvidos: string[];
}
const padrao = (): DadosDosRegistros => ({ desde: {}, marca: null, devolvidos: [] });
const ler = () => lerModulo(GLOBAL, MODULO, padrao);
const mudar = (f: (d: DadosDosRegistros) => void) => mudarModulo(GLOBAL, MODULO, padrao, f, { logo: false });
const MAX_DEVOLVIDOS = 500;

const METODOS: Record<MetodoDePagamento, string> = { pix: 'Pix', card: 'Cartão', ltc: 'Litecoin', other: 'Outro' };

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let pararDeOuvir: (() => void) | undefined;
let lendo = false;
const OLHAR_A_CADA = 5 * 60_000;

const servidoresCom = (evento: 'vendas.venda' | 'vendas.reembolso') => [...(cliente?.guilds.cache.values() ?? [])].filter((g) => registraEvento(g, evento));

/** Guarda desde quando cada servidor registra as vendas e de onde ler as devoluções: o que veio antes de ligar não aparece. */
function marcarOComeco() {
	if (!cliente) return;
	const d = ler();
	const vendas = servidoresCom('vendas.venda').map((g) => g.id);
	const novos = vendas.filter((id) => !d.desde[id]);
	const parados = Object.keys(d.desde).filter((id) => cliente!.guilds.cache.has(id) && !vendas.includes(id));
	const lerDevolucoes = servidoresCom('vendas.reembolso').length > 0;
	if (!novos.length && !parados.length && lerDevolucoes === (d.marca !== null)) return;
	mudar((x) => {
		for (const id of novos) x.desde[id] = Date.now();
		for (const id of parados) delete x.desde[id];
		x.marca = lerDevolucoes ? (x.marca ?? new Date().toISOString()) : null;
	});
}

export const ouvinteDosRegistros: OuvinteDasCompras = {
	nome: 'registros',
	servidores() {
		marcarOComeco();
		return Object.entries(ler().desde).map(([id, desde]) => ({ id, desde }));
	},
	async aoComprar(guild, c) {
		const itens = c.itens.slice(0, 10).map((x) => `${x.quantidade}× ${trecho(x.nome, 80)}`);
		if (c.itens.length > 10) itens.push(`e mais ${c.itens.length - 10}`);
		const foi = await registrarEvento(
			guild,
			'vendas.venda',
			{
				cor: COR_DO_LOG.bom,
				linhas: [
					['Pedido', `\`${c.id}\``],
					['Itens', itens.join(' · ')],
					['Total', formatarPreco(c.total, c.moeda)],
					['Pagamento', c.metodo && METODOS[c.metodo]],
					['Cliente', c.cliente.discordId ? `<@${c.cliente.discordId}>` : (nomeCurto(c.cliente.nome) ?? 'sem Discord ligado à loja')],
					['Pago em', `<t:${Math.floor(c.pagoEm / 1000)}:f>`],
				],
			},
			{ codigo: codigoDe('registro-venda', guild.id, c.id) },
		);
		// Desligado enquanto eu lia: não há o que tentar de novo
		return foi || !registraEvento(guild, 'vendas.venda');
	},
};

/** As datas da Ereemby têm resolução de 1 segundo: cada leitura repete o último. */
const MARGEM = 1000;
const MAX_PAGINAS = 5;
/** Por quanto tempo tento de novo uma devolução que não chegou ao canal. */
const INSISTIR_POR = 24 * 60 * 60_000;

/** Procura pagamentos devolvidos desde a última olhada. Devolve quantos registrou. */
export async function verificarDevolucoes(): Promise<number> {
	marcarOComeco();
	const inicio = ler().marca;
	if (lendo || !inicio || !lojaConfigurada()) return 0;
	lendo = true;
	let registradas = 0;
	try {
		const depois = new Date(Date.parse(inicio) - MARGEM).toISOString();
		let cursor: string | null = null;
		let marca = inicio;
		let segura = false;
		for (let n = 0; n < MAX_PAGINAS; n++) {
			const pagina = await pedidosAlterados(depois, cursor);
			for (const p of pagina.itens) {
				const em = Date.parse(p.alteradoEm);
				for (const guild of p.status === 'refunded' ? servidoresCom('vendas.reembolso') : []) {
					const chave = `${guild.id}:${p.id}`;
					if (ler().devolvidos.includes(chave)) continue;
					const foi = await registrarEvento(guild, 'vendas.reembolso', {
						cor: COR_DO_LOG.ruim,
						linhas: [
							['Pedido', `\`${p.id}\``],
							['Valor', formatarPreco(p.total)],
							['Cliente', p.discordId ? `<@${p.discordId}>` : 'sem Discord ligado à loja'],
							['Pago em', p.pagoEm && `<t:${Math.floor(p.pagoEm / 1000)}:f>`],
						],
					});
					if (foi) {
						registradas++;
						mudar((d) => (d.devolvidos = [...d.devolvidos, chave].slice(-MAX_DEVOLVIDOS)));
					} else if (Date.now() - em < INSISTIR_POR) segura = true;
				}
				// Uma que não chegou segura a marca: na próxima olhada, leio dela em diante
				if (!segura && em > Date.parse(marca)) marca = p.alteradoEm;
			}
			// Cada página lida já conta: se a próxima falhar, continuo daqui
			if (marca !== inicio) mudar((d) => (d.marca = d.marca && marca));
			cursor = pagina.proxima;
			if (!cursor) break;
		}
	} catch (e) {
		if (!(e instanceof ErroDaLoja)) console.warn(`Registros das vendas: ${explicarErro(e)}`);
	} finally {
		lendo = false;
	}
	return registradas;
}

/** Ao ligar um dos registros: conta daqui em diante. */
export const comecarRegistros = () => marcarOComeco();

export function iniciarRegistrosDasVendas(c: Client<true>) {
	pararRegistrosDasVendas();
	cliente = c;
	marcarOComeco();
	pararDeOuvir = ouvirCompras(ouvinteDosRegistros);
	relogio = setInterval(() => void verificarDevolucoes(), OLHAR_A_CADA);
}

export function pararRegistrosDasVendas() {
	pararDeOuvir?.();
	clearInterval(relogio);
	pararDeOuvir = relogio = cliente = undefined;
}
