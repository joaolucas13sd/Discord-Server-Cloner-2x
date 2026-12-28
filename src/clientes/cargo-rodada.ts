import type { Client, Guild, GuildMember } from 'discord.js';
import { problemaAoSalvar, salvarPendencias, servidoresComModulo } from '../armazenamento';
import { ErroDosPedidos } from '../pedidos/api';
import { chamarRota, dataDe, escrita, faltaDoSite, idDoSite, lerTotais, objeto, objetos, pessoaDe, total } from '../pedidos/site';
import { esperaDaTentativa, servidorPronto } from '../util/discord';
import { explicarErro } from '../util/validacao';
import { lerVendas } from '../vendas/dados';
import { MODULO_VENDAS } from '../vendas/ids';
import { aplicarDecisao, conferirCargo, lerDecisao, siteDecide } from './cargo';
import { arrumarDadosAntigos, mudarCargo, verCargo, verPessoa } from './cargo-dados';
import { contarNovidade, temOuvinte, type NovidadeDoCliente } from './ouvintes';
import { repetir } from '../util/acompanhar';

/**
 * O que o cargo 👑 Cliente faz sozinho: busca os avisos do site a cada minuto, lê a lista inteira de clientes uma vez por
 * dia, confere quem entra no servidor e refaz o que ficou pendente. Um aviso só é confirmado quando o Discord aceitou.
 */

/** Os testes encurtam. */
export const ritmo = { rodada: 15_000, avisos: 60_000, semRota: 10 * 60_000, saude: 5 * 60_000, lista: 24 * 60 * 60_000 };
/** O máximo que o site manda por vez. */
const POR_VEZ = 10;
const MAX_VEZES = 10;
/** Consultas por volta: cerca de 24 pessoas por minuto. */
const POR_RODADA = 6;
const POR_PAGINA = 200;
const MAX_PAGINAS = 200;

interface Estado {
	/** O serviço de pedidos ainda não tem estas rotas. */
	semRota: boolean;
	/** O que deu errado na última conversa com o site. */
	motivo: string | null;
	/** Já consegui ler os avisos pelo menos uma vez. */
	lido: boolean;
	/** Avisos que o site mandou e não entendi: não confirmo, e mostro no painel. */
	tortos: number;
	saude: { elegiveis: number | null; pendentes: number | null; falhas: number | null } | null;
}
const estado: Estado = { semRota: false, motivo: null, lido: false, tortos: 0, saude: null };
const quando = { avisos: 0, saude: 0, lista: 0, falhas: 0 };

/** Uma frase para os painéis: o que falta, o que falhou ou os números do site. */
export function situacaoDoSite(guildId: string): { bom: boolean; texto: string } {
	const falta = faltaDoSite(guildId);
	if (verCargo(guildId).automatico === false) return { bom: true, texto: 'desligado: só dou o cargo quando a loja mostra a compra, e não tiro de ninguém' };
	if (falta.length) return { bom: false, texto: `falta ${falta.join(' e ')}` };
	if (estado.semRota) return { bom: false, texto: 'o serviço de pedidos do site ainda é o antigo e não tem esta parte. Por enquanto dou o cargo pelas compras que a loja mostra; confiro de novo a cada 10 minutos' };
	if (estado.motivo) return { bom: false, texto: estado.motivo };
	if (!estado.lido) return { bom: true, texto: 'ligado; ainda não li o site' };
	const { elegiveis, pendentes, falhas } = estado.saude ?? { elegiveis: null, pendentes: null, falhas: null };
	const numeros = [elegiveis !== null && `${elegiveis} com direito no site`, pendentes !== null && `${pendentes} avisos esperando`, falhas !== null && `${falhas} falhas`, estado.tortos > 0 && `${estado.tortos} avisos num formato que não entendi`].filter(Boolean);
	return { bom: true, texto: numeros.length ? numeros.join(' · ') : 'ligado e lendo o site' };
}

// ---------- Avisos ----------

/** O cargo de cliente está escolhido, e quem decide é o site. */
const daOCargo = (guildId: string) => !!lerVendas(guildId).cargoId && siteDecide(guildId);
/** Leio os avisos para o cargo de cliente e para quem mais quer saber das compras (os níveis). */
const querAvisos = (guildId: string) => daOCargo(guildId) || (!faltaDoSite(guildId).length && temOuvinte(guildId));

const APROVADAS = new Set(['pago', 'reembolso_parcial']);
function compraDoAviso(v: unknown): NovidadeDoCliente['compra'] {
	const c = objeto(v);
	const id = idDoSite(c.id);
	const valor = Number.isInteger(c.valor_centavos) ? (c.valor_centavos as number) : 0;
	return id ? { id, valor, aprovada: APROVADAS.has(String(c.pagamento)) ? (dataDe(c.aprovada_em) ?? Date.now()) : null } : null;
}

/** O site avisa que o nível de um cliente mudou. Não fala de compra nenhuma: pode vir sem a `elegibilidade`. */
const MUDOU_DE_NIVEL = 'CLIENTE_CARGO_ALTERADO';

async function lerAvisos(guild: Guild) {
	estado.tortos = 0;
	for (let n = 0; n < MAX_VEZES; n++) {
		const eventos = objetos(objeto(await chamarRota('POST', 'clientes/eventos/pegar', { limite: POR_VEZ })).eventos);
		const tratados: string[] = [];
		let falhas = 0;
		for (const e of eventos) {
			if (falhas >= 3 || !querAvisos(guild.id)) break;
			const id = idDoSite(e.id);
			const quem = objeto(e.cliente).discord_id ?? e.discord_id;
			const pessoa = pessoaDe(quem);
			// O tipo do aviso não decide nada: um reembolso com outra compra aprovada continua dando direito
			const decisao = lerDecisao(e.elegibilidade, e.compra, true, e.motivo);
			if (!id || (quem && !pessoa) || (pessoa && !decisao && e.tipo !== MUDOU_DE_NIVEL)) {
				estado.tortos++;
				continue;
			}
			if (pessoa) contarNovidade(guild, { pessoa, compra: compraDoAviso(e.compra), pressa: objeto(e.cargo).motivo !== 'primeira_carga' });
			// Sem Discord não há a quem dar
			if (pessoa && decisao && daOCargo(guild.id) && (await aplicarDecisao(guild, pessoa, decisao)).incerto) falhas++;
			else tratados.push(id);
		}
		if (tratados.length) {
			salvarPendencias();
			if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo os avisos');
			await chamarRota('POST', 'clientes/eventos/confirmar', { ids: tratados });
		}
		if (eventos.length < POR_VEZ || tratados.length < eventos.length) return;
	}
}

async function lerSaude() {
	const t = lerTotais(await chamarRota('GET', 'clientes/saude', {}));
	estado.saude = { elegiveis: total(t, 'elegiveis', 'clientes_elegiveis'), pendentes: total(t, 'avisos_pendentes', 'eventos_pendentes', 'pendentes'), falhas: total(t, 'falhas', 'com_falha') };
}

// ---------- A lista inteira ----------

/** Pessoas para conferir aos poucos: quem entrou e quem a lista mostrou que está errado. Só na memória. */
const filas = new Map<string, Set<string>>();
export const naFilaDoCargo = (guildId: string) => filas.get(guildId)?.size ?? 0;
const filaDe = (guildId: string): Set<string> => {
	let f = filas.get(guildId);
	if (!f) filas.set(guildId, (f = new Set()));
	return f;
};
const MAX_NA_FILA = 20_000;

/** Todos os que têm direito, segundo o site. Lança se alguma página falhar: uma lista pela metade não serve para nada. */
export async function todosOsElegiveis(): Promise<Set<string>> {
	const ids = new Set<string>();
	let depois: string | null = null;
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const r = objeto(await chamarRota('GET', 'clientes/elegiveis', { limite: POR_PAGINA, depois }));
		const lista = Object.values(r).find(Array.isArray) as unknown[] | undefined;
		if (!lista || !('proximo' in r)) break;
		for (const x of lista) {
			const id = pessoaDe(x) ?? pessoaDe(objeto(x).discord_id) ?? pessoaDe(objeto(objeto(x).cliente).discord_id);
			if (id) ids.add(id);
		}
		const proximo = escrita(300, r.proximo);
		if (!proximo) return ids;
		if (proximo === depois) break;
		depois = proximo;
	}
	throw new ErroDosPedidos('o site mandou uma lista de clientes que não entendi', 'resposta');
}

/** Põe na fila quem tem direito e está aqui sem o cargo, e quem o bot deu e saiu da lista. Cada um é conferido antes de mudar. */
async function varrer(guild: Guild) {
	const { cargoId } = lerVendas(guild.id);
	const elegiveis = await todosOsElegiveis();
	const fila = filaDe(guild.id);
	const ids = [...elegiveis];
	for (let n = 0; n < ids.length; n += 100)
		for (const m of (await guild.members.fetch({ user: ids.slice(n, n + 100) })).values()) if (!m.user.bot && !m.pending && !m.roles.cache.has(cargoId!)) fila.add(m.id);
	for (const [id, p] of Object.entries(verCargo(guild.id).pessoas)) if (p.cargoDado && !elegiveis.has(id)) fila.add(id);
	mudarCargo(guild.id, (d) => void (d.varridoEm = Date.now()));
}

/** Lê a lista de novo na próxima volta (ao ligar, ou a pedido). */
export function varrerLogo(guildId: string) {
	mudarCargo(guildId, (d) => void (d.varridoEm = null));
	Object.assign(quando, { avisos: 0, saude: 0, lista: 0 });
}
export function ligarCargoPeloSite(guildId: string, ligado: boolean) {
	mudarCargo(guildId, (d) => void (d.automatico = ligado));
	if (ligado) varrerLogo(guildId);
	else filas.delete(guildId);
}

// ---------- Quem entra ----------

/** Entrou no servidor (ou aceitou as regras): se o site diz que é cliente, ganha o cargo. */
export async function aoEntrarCliente(membro: GuildMember): Promise<void> {
	const { guild, id } = membro;
	if (membro.user.bot || membro.pending || !lerVendas(guild.id).cargoId) return;
	const p = verPessoa(guild.id, id);
	if (!siteDecide(guild.id) || estado.semRota) {
		// Sem o site, só quem comprou e ficou esperando
		if (p?.situacao === 'fora') await aplicarDecisao(guild, id, { elegivel: true, certa: true, sequencia: null, compra: p.compra, motivo: null });
		return;
	}
	if (p) return void (await conferirCargo(guild, id));
	const fila = filaDe(guild.id);
	if (fila.size < MAX_NA_FILA) fila.add(id);
}

// ---------- O relógio ----------

async function falarComOSite(guild: Guild) {
	const agora = Date.now();
	if (agora < quando.avisos) return;
	quando.avisos = agora + ritmo.avisos;
	try {
		await lerAvisos(guild);
		if (agora >= quando.saude) {
			await lerSaude();
			quando.saude = agora + ritmo.saude;
		}
		if (daOCargo(guild.id) && agora >= quando.lista && agora - (verCargo(guild.id).varridoEm ?? 0) >= ritmo.lista) {
			// Se falhar, não repito a lista inteira a cada minuto
			quando.lista = agora + 30 * 60_000;
			await varrer(guild);
			quando.lista = 0;
		}
		if (!estado.lido || estado.motivo) console.log('👑 Cargo de cliente: lendo os avisos do site.');
		Object.assign(estado, { semRota: false, motivo: null, lido: true });
		quando.falhas = 0;
	} catch (e) {
		if (e instanceof ErroDosPedidos && (e.status === 404 || e.status === 405)) {
			if (!estado.semRota) console.log('👑 Cargo de cliente: o serviço de pedidos do site ainda não tem as rotas de clientes. Confiro de novo a cada 10 minutos.');
			Object.assign(estado, { semRota: true, motivo: null });
			quando.avisos = agora + ritmo.semRota;
			return;
		}
		const motivo = explicarErro(e);
		if (motivo !== estado.motivo) console.warn(`👑 Cargo de cliente: ${motivo}`);
		Object.assign(estado, { semRota: false, motivo });
		quando.falhas++;
		quando.avisos = agora + esperaDaTentativa(quando.falhas);
	}
}

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
let andando: Promise<void> | null = null;
let geracao = 0;

async function conferirPendentes(guild: Guild, continua: () => boolean) {
	const pendentes = Object.entries(verCargo(guild.id).pessoas).filter(([, p]) => p.proxima !== null && p.proxima <= Date.now()).sort(([, a], [, b]) => a.proxima! - b.proxima!);
	let livres = POR_RODADA;
	for (const [id] of pendentes.slice(0, POR_RODADA)) {
		if (!continua()) return;
		livres--;
		await conferirCargo(guild, id);
	}
	const fila = filaDe(guild.id);
	for (const id of fila) {
		if (livres-- <= 0 || !continua()) return;
		fila.delete(id);
		// O site não respondeu: a pessoa volta para o fim da fila, e paro por agora
		if ((await conferirCargo(guild, id)).incerto && !verPessoa(guild.id, id)) return void fila.add(id);
	}
}

export function rodadaDoCargo(c = cliente): Promise<void> {
	if (!c) return Promise.resolve();
	return (andando ??= (async () => {
		const vez = geracao;
		for (const guild of c.guilds.cache.values()) {
			const guildId = guild.id;
			if (!servidorPronto(c, guildId) || !querAvisos(guildId)) continue;
			await falarComOSite(guild);
			if (daOCargo(guildId) && !estado.semRota && !estado.motivo) await conferirPendentes(guild, () => vez === geracao && siteDecide(guildId));
		}
	})()
		.catch((e) => console.error('Cargo de cliente:', explicarErro(e)))
		.finally(() => void (andando = null)));
}

export function iniciarCargoDeCliente(c: Client<true>) {
	pararCargoDeCliente();
	cliente = c;
	for (const guildId of servidoresComModulo(MODULO_VENDAS)) arrumarDadosAntigos(guildId);
	Object.assign(estado, { semRota: false, motivo: null, lido: false, tortos: 0, saude: null });
	Object.assign(quando, { avisos: 0, saude: 0, lista: 0, falhas: 0 });
	relogio = repetir('Cargo de cliente', () => rodadaDoCargo(), ritmo.rodada);
	relogio.unref();
}
export function pararCargoDeCliente() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
