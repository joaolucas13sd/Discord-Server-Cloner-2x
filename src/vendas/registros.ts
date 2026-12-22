import type { Client, Guild } from 'discord.js';
import { GLOBAL, lerModulo, mudarModulo } from '../armazenamento';
import { ouvirCompras, type OuvinteDasCompras } from '../compras/canal';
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
	/** Até onde já li os pedidos devolvidos (updated_at da Ereemby). */
	marca: string | null;
	/** Devoluções já registradas (o pedido pode mudar de novo depois). */
	devolvidos: string[];
}
const padrao = (): DadosDosRegistros => ({ desde: {}, marca: null, devolvidos: [] });
const ler = () => lerModulo(GLOBAL, MODULO, padrao);
const mudar = (f: (d: DadosDosRegistros) => void) => mudarModulo(GLOBAL, MODULO, padrao, f, { logo: false });
const MAX_DEVOLVIDOS = 500;

const EVENTOS = ['vendas.venda', 'vendas.reembolso'] as const;
const METODOS: Record<MetodoDePagamento, string> = { pix: 'Pix', card: 'Cartão', ltc: 'Litecoin', other: 'Outro' };

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let pararDeOuvir: (() => void) | undefined;
let lendo = false;
const OLHAR_A_CADA = 5 * 60_000;

/** Os servidores que registram esse evento, com o começo de cada um (guardado na primeira vez que ele é visto ligado). */
function servidoresCom(evento: (typeof EVENTOS)[number]): { guild: Guild; desde: number }[] {
	const guilds = [...(cliente?.guilds.cache.values() ?? [])];
	const d = ler();
	const ativos = guilds.filter((g) => EVENTOS.some((e) => registraEvento(g, e)));
	const novos = ativos.filter((g) => !d.desde[g.id]);
	const parados = Object.keys(d.desde).filter((id) => guilds.some((g) => g.id === id) && !ativos.some((g) => g.id === id));
	const desde = novos.length || parados.length
		? mudar((x) => {
				for (const g of novos) x.desde[g.id] = Date.now();
				for (const id of parados) delete x.desde[id];
			}).desde
		: d.desde;
	return ativos.filter((g) => registraEvento(g, evento)).map((guild) => ({ guild, desde: desde[guild.id] }));
}

export const ouvinteDosRegistros: OuvinteDasCompras = {
	nome: 'registros',
	servidores: () => servidoresCom('vendas.venda').map(({ guild, desde }) => ({ id: guild.id, desde })),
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
					['Cliente', c.cliente.discordId ? `<@${c.cliente.discordId}>` : (c.cliente.nome ?? 'sem Discord ligado à loja')],
					['Pago em', `<t:${Math.floor(c.pagoEm / 1000)}:f>`],
				],
			},
			{ codigo: codigoDe('registro-venda', guild.id, c.id) },
		);
		// Desligado enquanto eu lia: não há o que tentar de novo
		return foi || !registraEvento(guild, 'vendas.venda');
	},
};

/** Procura pagamentos devolvidos desde a última olhada. Devolve quantos registrou. */
export async function verificarDevolucoes(): Promise<number> {
	const servidores = servidoresCom('vendas.reembolso');
	if (lendo || !servidores.length || !lojaConfigurada()) return 0;
	lendo = true;
	let registrados = 0;
	try {
		// O começo é quando a primeira pessoa ligou: o que foi devolvido antes não aparece
		const inicio = ler().marca ?? new Date(Math.min(...servidores.map((s) => s.desde))).toISOString();
		let cursor: string | null = null;
		let marca = inicio;
		for (let n = 0; n < 5; n++) {
			const pagina = await pedidosAlterados(inicio, cursor);
			for (const p of pagina.itens) {
				const em = Date.parse(p.alteradoEm);
				if (p.status === 'refunded' && !ler().devolvidos.includes(p.id)) {
					for (const { guild, desde } of servidores) {
						if (em <= desde) continue;
						const foi = await registrarEvento(guild, 'vendas.reembolso', {
							cor: COR_DO_LOG.ruim,
							linhas: [['Pedido', `\`${p.id}\``], ['Valor', formatarPreco(p.total)], ['Cliente', p.discordId ? `<@${p.discordId}>` : 'sem Discord ligado à loja'], ['Pago em', p.pagoEm && `<t:${Math.floor(p.pagoEm / 1000)}:f>`]],
						});
						if (foi) registrados++;
					}
					mudar((d) => (d.devolvidos = [...d.devolvidos, p.id].slice(-MAX_DEVOLVIDOS)));
				}
				if (em > Date.parse(marca)) marca = p.alteradoEm;
			}
			// Cada página lida já conta: se a próxima falhar, continuo daqui
			mudar((d) => (d.marca = marca));
			cursor = pagina.proxima;
			if (!cursor) break;
		}
	} catch (e) {
		if (!(e instanceof ErroDaLoja)) console.warn(`Registros das vendas: ${explicarErro(e)}`);
	} finally {
		lendo = false;
	}
	return registrados;
}

/** Ao ligar o registro: conta daqui em diante. */
export const comecarRegistros = () => void servidoresCom('vendas.venda');

export function iniciarRegistrosDasVendas(c: Client<true>) {
	pararRegistrosDasVendas();
	cliente = c;
	comecarRegistros();
	pararDeOuvir = ouvirCompras(ouvinteDosRegistros);
	relogio = setInterval(() => void verificarDevolucoes(), OLHAR_A_CADA);
}

export function pararRegistrosDasVendas() {
	pararDeOuvir?.();
	clearInterval(relogio);
	pararDeOuvir = relogio = cliente = undefined;
}
