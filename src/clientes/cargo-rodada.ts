import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar, salvarPendencias, servidoresComModulo } from '../armazenamento';
import { ErroDaLoja, lojaConfigurada, pedidosAlterados } from '../loja/ereemby';
import { ErroDosPedidos } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui } from '../pedidos/dados';
import { chamarRota, chamarSite, idDoSite, objeto, objetos, pessoaDe } from '../pedidos/site';
import { esperaDaTentativa, servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { lerVendas } from '../vendas/dados';
import { MODULO_VENDAS } from '../vendas/ids';
import { conferirCargo, filaDoCargo, registrarCargo } from './cargo';
import { marcarParaConferir, mudarCargo, verCargo, verPessoa } from './cargo-dados';

/**
 * O que o cargo 👑 Cliente faz sozinho: ouve os avisos do site (compra aprovada, cancelada, conta ligada), descobre de quem
 * é uma compra sem Discord, lê os cancelamentos da loja e refaz o que ficou pendente. Um aviso só manda conferir: quem dá
 * ou tira o cargo é a conferência, com a resposta da loja e do site naquela hora.
 */

/** Os testes encurtam. */
export const ritmo = { rodada: 15_000, semRota: 10 * 60_000, cancelados: 5 * 60_000 };
const POR_VEZ = 50;
const MAX_PAGINAS = 5;
/** Conferências por volta: cada uma é uma ou duas perguntas ao site e à loja. */
const POR_RODADA = 6;
/** Tentativas de descobrir o dono de uma compra: 1, 2, 5, 10, 15 e 30 minutos depois. */
const TENTATIVAS_DO_DONO = 6;

const estado = { semRota: false, proximaLeitura: 0, falhas: 0, motivo: null as string | null, proximosCancelados: 0 };
export const estadoDoCargo = (): Readonly<typeof estado> => estado;

// ---------- Avisos do site ----------

const AVISOS = new Set(['COMPRA_APROVADA', 'COMPRA_CANCELADA', 'CONTA_VINCULADA']);

async function lerAvisosDoSite(guild: Guild) {
	if (!conexaoDosPedidos() || !recebeAqui(guild.id) || Date.now() < estado.proximaLeitura) return;
	try {
		for (let n = 0; n < MAX_PAGINAS; n++) {
			const eventos = objetos(objeto(await chamarRota('POST', 'cargo-cliente/pegar', { limite: POR_VEZ })).eventos);
			const vistos: string[] = [];
			for (const e of eventos) {
				const id = idDoSite(e.id);
				if (!id) continue;
				vistos.push(id);
				const pessoa = pessoaDe(e.discord_id);
				const compra = idDoSite(objeto(e.pedido).id);
				if (!pessoa || typeof e.tipo !== 'string' || !AVISOS.has(e.tipo)) continue;
				marcarParaConferir(guild.id, pessoa, compra ? { id: compra } : undefined);
			}
			if (vistos.length) {
				salvarPendencias();
				if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo os avisos');
				await chamarRota('POST', 'cargo-cliente/confirmar', { ids: vistos });
			}
			if (eventos.length < POR_VEZ || !vistos.length) break;
		}
		Object.assign(estado, { semRota: false, falhas: 0, motivo: null, proximaLeitura: 0 });
	} catch (e) {
		if (e instanceof ErroDosPedidos && (e.status === 404 || e.status === 405)) {
			if (!estado.semRota) console.log('👑 Cargo de cliente: o site ainda não manda os avisos de compra. Confiro de novo a cada 10 minutos; as compras continuam vindo da loja.');
			Object.assign(estado, { semRota: true, falhas: 0, motivo: null, proximaLeitura: Date.now() + ritmo.semRota });
			return;
		}
		estado.falhas++;
		Object.assign(estado, { semRota: false, motivo: explicarErro(e), proximaLeitura: Date.now() + (estado.falhas < 3 ? 0 : esperaDaTentativa(estado.falhas - 2)) });
		if (estado.falhas === 3) console.warn(`👑 Cargo de cliente: não consigo ler os avisos do site: ${estado.motivo}`);
	}
}

// ---------- Compras sem Discord ----------

/** Uma compra paga em que a loja não tem o Discord: quem ligou a conta foi pelo site, então pergunto a ele. */
export function compraSemDono(guild: Guild, c: { id: string; pagoEm: number }) {
	if (!lerVendas(guild.id).cargoId || !conexaoDosPedidos() || !recebeAqui(guild.id) || !idDoSite(c.id)) return;
	if (verCargo(guild.id).semDono[c.id]) return;
	mudarCargo(guild.id, (d) => void (d.semDono[c.id] = { pagoEm: c.pagoEm, vezes: 0, proxima: Date.now() }));
}

async function procurarDonos(guild: Guild) {
	if (!conexaoDosPedidos() || !recebeAqui(guild.id)) return;
	for (const [compra, x] of Object.entries(verCargo(guild.id).semDono).filter(([, y]) => y.proxima <= Date.now()).slice(0, POR_RODADA)) {
		let pessoa: string | null = null;
		let respondeu = true;
		try {
			const lista = objetos(objeto({ lista: await chamarSite((l) => l.entregas({ pedido: compra, limite: 10 })) }).lista);
			// Confiro o pedido em cada uma: se o site ignorar o filtro, ninguém ganha pela compra de outro
			pessoa = lista.filter((e) => objeto(e.pedido).id === compra).map((e) => pessoaDe(e.discord_id)).find(Boolean) ?? null;
		} catch {
			respondeu = false;
		}
		if (pessoa) {
			marcarParaConferir(guild.id, pessoa, { id: compra, pagoEm: x.pagoEm });
			mudarCargo(guild.id, (d) => void delete d.semDono[compra]);
			continue;
		}
		const vezes = x.vezes + 1;
		if (vezes > TENTATIVAS_DO_DONO) {
			mudarCargo(guild.id, (d) => void delete d.semDono[compra]);
			registrarCargo(guild, 'falha', { pessoa: null, d: { email: null, nome: null, compra: { id: compra, pagoEm: x.pagoEm } }, cargoId: null, por: null, motivo: respondeu ? 'o cliente não ligou o Discord à conta do site' : 'o site não respondeu de quem é a compra' });
		} else mudarCargo(guild.id, (d) => void Object.assign(d.semDono[compra], { vezes, proxima: Date.now() + esperaDaTentativa(vezes) }));
	}
}

// ---------- Cancelamentos e reembolsos ----------

/** As datas da loja têm resolução de 1 segundo: cada leitura repete o último. */
const MARGEM = 1000;
export async function lerCancelados(guild: Guild) {
	const inicio = verCargo(guild.id).marca;
	// Conta daqui em diante
	if (!inicio) return mudarCargo(guild.id, (d) => void (d.marca = new Date().toISOString()));
	if (!lojaConfigurada()) return;
	try {
		const depois = new Date(Date.parse(inicio) - MARGEM).toISOString();
		let cursor: string | null = null;
		for (let n = 0; n < MAX_PAGINAS; n++) {
			const pagina = await pedidosAlterados(depois, cursor, 'refunded,canceled_paid');
			let marca = verCargo(guild.id).marca ?? inicio;
			for (const p of pagina.itens) {
				if (p.status === 'paid') continue;
				const donos = Object.entries(verCargo(guild.id).pessoas).filter(([, x]) => Object.hasOwn(x.compras, p.id)).map(([id]) => id);
				const pessoas = new Set([...donos, ...(pessoaDe(p.discordId) ? [p.discordId!] : [])]);
				for (const id of pessoas) if (verPessoa(guild.id, id)?.compras[p.id]?.valida !== false) marcarParaConferir(guild.id, id, { id: p.id, pagoEm: p.pagoEm });
				if (verCargo(guild.id).semDono[p.id]) mudarCargo(guild.id, (d) => void delete d.semDono[p.id]);
				if (Date.parse(p.alteradoEm) > Date.parse(marca)) marca = p.alteradoEm;
			}
			mudarCargo(guild.id, (d) => void (d.marca = marca));
			cursor = pagina.proxima;
			if (!cursor) break;
		}
	} catch (e) {
		if (!(e instanceof ErroDaLoja)) console.warn(`Cargo de cliente: ${explicarErro(e)}`);
	}
}

// ---------- O relógio ----------

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
let andando: Promise<void> | null = null;
let geracao = 0;

export function rodadaDoCargo(c = cliente): Promise<void> {
	if (!c) return Promise.resolve();
	return (andando ??= (async () => {
		const vez = geracao;
		const lerDaLoja = Date.now() >= estado.proximosCancelados;
		if (lerDaLoja) estado.proximosCancelados = Date.now() + ritmo.cancelados;
		for (const guildId of servidoresComModulo(MODULO_VENDAS)) {
			const guild = servidorPronto(c, guildId);
			if (!guild || !lerVendas(guildId).cargoId) continue;
			await lerAvisosDoSite(guild);
			await procurarDonos(guild);
			if (lerDaLoja) await lerCancelados(guild);
			const pendentes = Object.entries(verCargo(guildId).pessoas).filter(([, p]) => p.proxima !== null && p.proxima <= Date.now()).sort(([, a], [, b]) => a.proxima! - b.proxima!);
			let livres = POR_RODADA;
			for (const [id] of pendentes.slice(0, livres)) {
				if (vez !== geracao) return;
				livres--;
				await conferirCargo(guild, id);
			}
			const fila = filaDoCargo(guildId);
			for (const id of fila) {
				if (livres-- <= 0 || vez !== geracao) break;
				fila.delete(id);
				// O site ou a loja não respondeu: a pessoa volta para o fim da fila, e paro por agora
				if ((await conferirCargo(guild, id)).incerto && !verPessoa(guildId, id)) {
					fila.add(id);
					break;
				}
			}
		}
	})()
		.catch((e) => console.error('Cargo de cliente:', explicarErro(e)))
		.finally(() => void (andando = null)));
}

export function iniciarCargoDeCliente(c: Client<true>) {
	pararCargoDeCliente();
	cliente = c;
	Object.assign(estado, { semRota: false, proximaLeitura: 0, falhas: 0, motivo: null, proximosCancelados: 0 });
	relogio = setInterval(() => void rodadaDoCargo(), ritmo.rodada);
	relogio.unref();
}
export function pararCargoDeCliente() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
