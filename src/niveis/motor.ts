import type { Client, Guild, GuildMember } from 'discord.js';
import { todosOsElegiveis } from '../clientes/cargo-rodada';
import { ouvirClientes } from '../clientes/ouvintes';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { faltaDoSite } from '../pedidos/site';
import { repetir } from '../util/acompanhar';
import { codigoDe, esperaDaTentativa, servidorPronto } from '../util/discord';
import { mandarDm } from '../util/dm';
import { explicarErro } from '../util/validacao';
import { abrir, copiarDoDia, fechar, problema, rodar, todos, transacao } from './banco';
import { avisosNaHora, guardarNovidade, marcar, quemE, somaAvisada, verCliente, type Aviso, type Cliente } from './clientes';
import { alturaDo, cargosDosNiveis, lerConfig, mudarConfig, nivelPorId, servidoresComNiveis } from './dados';
import { dmDoNivel, marcaDoNivel } from './mensagem';
import { conferirCliente } from './numeros';
import { esquecerQueNaoTinhaRota, faltaParaConsultar } from './site';

/**
 * O relógio dos níveis: confere quem comprou, manda as DMs e, uma vez por dia, lê a lista inteira de clientes do site para
 * achar quem ficou para trás e quem está com o cargo errado. Tudo está no banco: um reinício continua de onde parou.
 */

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
const A_CADA = 15_000;
/** Clientes conferidos por volta: cerca de 24 por minuto, para não pesar no site. */
const POR_VEZ = 6;
const MAX_DMS = 8;
/** A DM espera o cargo sair por até este tempo. */
const ESPERA_DO_CARGO = 7 * DIA;
/** Sem nenhum aviso, pergunto de novo os números de cada cliente a cada semana. */
const VELHO = 7 * DIA;

const estado = { erro: null as { em: number; motivo: string } | null };
export const erroDoSite = () => estado.erro;
function anotarSite(guild: Guild, motivo: string | null): void {
	if ((estado.erro?.motivo ?? null) === motivo) return;
	const voltou = estado.erro && !motivo;
	estado.erro = motivo ? { em: Date.now(), motivo } : null;
	void registrarEvento(guild, 'niveis.integracao', voltou ? { titulo: 'O site voltou a responder', cor: COR_DO_LOG.bom } : { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
}

// ---------- Quem conferir ----------

async function conferirMarcados(guild: Guild): Promise<void> {
	if (faltaParaConsultar(guild.id)) return;
	let caidas = 0;
	for (const { pessoa, conferir, vezes, pressa } of todos<Cliente>('SELECT * FROM clientes WHERE guild = ? AND conferir <= ? ORDER BY pressa DESC, conferir LIMIT ?', guild.id, Date.now(), POR_VEZ)) {
		// Uma compra que chegou enquanto o site respondia marca de novo: aí ainda falta
		const fechar = (quando: number | null, mais: number) => rodar('UPDATE clientes SET conferir = ?, vezes = ?, pressa = 0 WHERE guild = ? AND pessoa = ? AND conferir = ?', quando, mais, guild.id, pessoa, conferir);
		const depois = () => fechar(Date.now() + esperaDaTentativa(vezes + 1), vezes + 1);
		try {
			const { cargo, cliente } = await conferirCliente(guild, pessoa);
			anotarSite(guild, null);
			// Cargo que não saiu: tento de novo mais tarde. Quem está fora do servidor é conferido quando entrar
			if (cargo && !cargo.ok && !cargo.fora) depois();
			// O aviso chegou antes de a compra entrar na conta: pergunto mais uma vez
			else if (pressa && cliente && cliente.total < somaAvisada(guild.id, pessoa)) fechar(Date.now() + 2 * MINUTO, 0);
			else fechar(null, 0);
		} catch (e) {
			depois();
			anotarSite(guild, explicarErro(e));
			// O site caiu: os outros esperam a próxima volta
			if (++caidas >= 2) return;
		}
	}
}

const proximaLista = new Map<string, number>();
/** Lê a lista de clientes na próxima volta. */
export function lerListaJa(guildId: string): void {
	proximaLista.delete(guildId);
	esquecerQueNaoTinhaRota();
	mudarConfig(guildId, (c) => void (c.varridoEm = null));
}

/** Marca quem é novo, quem está com os números velhos e quem está com o cargo errado. */
async function lerLista(guild: Guild): Promise<void> {
	const agora = Date.now();
	if (faltaDoSite(guild.id).length || agora < (proximaLista.get(guild.id) ?? 0) || agora - (lerConfig(guild.id).varridoEm ?? 0) < DIA) return;
	// Se falhar, não repito a lista inteira a cada volta
	proximaLista.set(guild.id, agora + 30 * MINUTO);
	const doSite = await todosOsElegiveis();
	const conhecidos = new Map(todos<Cliente>('SELECT * FROM clientes WHERE guild = ? AND lido IS NOT NULL', guild.id).map((c) => [c.pessoa, c]));
	const dosNiveis = cargosDosNiveis(guild.id);
	const errados = new Set<string>();
	const ids = [...conhecidos.keys()];
	for (let n = 0; n < ids.length; n += 100) {
		for (const m of (await guild.members.fetch({ user: ids.slice(n, n + 100) })).values()) {
			const c = conhecidos.get(m.id)!;
			const certo = c.vinculado ? (nivelPorId(guild.id, c.nivel)?.cargoId ?? null) : null;
			const tem = dosNiveis.filter((id) => m.roles.cache.has(id));
			if (c.vinculado && (tem.length !== (certo ? 1 : 0) || (certo && tem[0] !== certo))) errados.add(m.id);
		}
	}
	transacao(() => {
		for (const id of doSite) {
			const c = conhecidos.get(id);
			if (!c || !c.vinculado || c.lido! < agora - VELHO || errados.has(id)) marcar(guild.id, id, false);
		}
		// Saiu da lista: reembolsou tudo ou desligou o Discord
		for (const c of conhecidos.values()) if (!doSite.has(c.pessoa) && c.vinculado && (c.total > 0 || errados.has(c.pessoa))) marcar(guild.id, c.pessoa, false);
	});
	mudarConfig(guild.id, (c) => void (c.varridoEm = agora));
}

/** Entrou no servidor (ou aceitou as regras): quem já é cliente ganha o cargo do nível. */
export function aoEntrarNoNivel({ guild, id, pending }: GuildMember): void {
	if (pending || problema() || !lerConfig(guild.id).ativo) return;
	if (verCliente(guild.id, id)) marcar(guild.id, id);
}

// ---------- As DMs ----------

async function mandarAviso(client: Client<true>, guild: Guild, a: Aviso): Promise<void> {
	const c = verCliente(guild.id, a.pessoa);
	const fechar = (estado: Aviso['estado'], erro: string | null, mais: { vezes?: number; proxima?: number } = {}) =>
		void rodar('UPDATE avisos SET estado = ?, erro = ?, vezes = ?, proxima = ?, enviado = ? WHERE n = ?', estado, erro, mais.vezes ?? a.vezes, mais.proxima ?? 0, estado === 'enviado' ? Date.now() : null, a.n);
	const nivel = nivelPorId(guild.id, a.nivel);
	if (!c || !nivel || c.nivel !== a.nivel) return fechar('sem_aviso', 'o nível mudou antes de a DM sair');
	// A DM diz que a pessoa ganhou o cargo: só sai depois que ele foi dado
	if (!nivel.cargoId || c.cargo !== nivel.cargoId) {
		if (Date.now() - a.criado > ESPERA_DO_CARGO) return fechar('sem_aviso', `o cargo não saiu a tempo${c.problema ? `: ${c.problema}` : ''}`);
		return fechar('esperando', nivel.cargoId ? (c.problema ?? 'esperando o cargo') : 'este nível ainda não tem um cargo do Discord', { proxima: Date.now() + MINUTO });
	}
	const marca = marcaDoNivel(a.n);
	const m = dmDoNivel(guild.id, { nivel: nivel.nome, altura: alturaDo(lerConfig(guild.id).niveis, nivel.id), total: c.total, moeda: c.moeda, marca });
	// Gravo antes de mandar: se eu cair no meio, procuro na DM em vez de repetir
	rodar('UPDATE avisos SET comecou = COALESCE(comecou, ?) WHERE n = ?', Date.now(), a.n);
	const r = await mandarDm(client, guild, a.pessoa, m, { codigo: codigoDe('nivel', guild.id, a.pessoa, a.nivel), marca, desde: a.comecou ?? undefined });
	if (r.ok) return fechar('enviado', null);
	const vezes = a.vezes + 1;
	if (r.tipo === 'passageira' && vezes < MAX_DMS) return fechar('esperando', r.motivo, { vezes, proxima: Date.now() + esperaDaTentativa(vezes) });
	fechar('falhou', r.motivo, { vezes });
	void registrarEvento(guild, 'niveis.falha_dm', { cor: COR_DO_LOG.atencao, linhas: [['Cliente', quemE(c)], ['Nível', nivel.nome], ['Motivo', r.motivo]] });
}
async function mandarAvisos(client: Client<true>, guild: Guild): Promise<void> {
	for (const a of avisosNaHora(guild.id, 25)) await mandarAviso(client, guild, a);
}

// ---------- O relógio ----------

let andando: Promise<void> | null = null;
/** Duas rodadas nunca andam juntas, e uma parte com erro não para as outras. */
export const rodadaDosNiveis = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		if (problema()) return;
		for (const id of servidoresComNiveis()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			for (const parte of [() => conferirMarcados(guild), () => lerLista(guild), () => mandarAvisos(client, guild)]) {
				try {
					await parte();
				} catch (e) {
					console.warn(`💎 Níveis de clientes: ${explicarErro(e)}`);
				}
			}
		}
	})().finally(() => void (andando = null)));

let relogios: NodeJS.Timeout[] = [];
let largar: (() => void) | null = null;
export function iniciarNiveis(client: Client<true>) {
	pararNiveis();
	if (!abrir()) console.error(`❌ Níveis de clientes: não consegui abrir o banco (${problema()}). O resto do bot funciona.`);
	largar = ouvirClientes({ ligado: (id) => !problema() && lerConfig(id).ativo, novidade: (guild, n) => guardarNovidade(guild.id, n) });
	relogios = [repetir('Níveis de clientes', () => rodadaDosNiveis(client), A_CADA), repetir('Níveis de clientes: banco', () => ((problema() && !abrir()) || copiarDoDia()), 60 * MINUTO)];
	void rodadaDosNiveis(client);
}
export function pararNiveis() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	largar?.();
	largar = null;
	proximaLista.clear();
	estado.erro = null;
	fechar();
}
