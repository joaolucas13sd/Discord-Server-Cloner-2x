import type { Client, Guild } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { repetir } from '../util/acompanhar';
import { codigoDe, esperaDaTentativa, servidorPronto } from '../util/discord';
import { mandarDm } from '../util/dm';
import { buscarUsuario } from '../util/membros';
import { emCodigo } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, copiarDoDia, fechar, problema, rodar, todos } from './banco';
import { servidoresComAfiliados } from './dados';
import { dmDaConquista, dmDaVenda, marcaDaConquista, marcaDaVenda, type Conquista } from './mensagem';
import { guardarNumeros } from './numeros';
import { consultarPerfil, lerDoSite } from './site';
import { rodadaDosSaques } from './saques-motor';
import { avisosNaHora, quemE, verAviso, verPerfil, verVenda, type Aviso, type Perfil } from './vendas';

/** O relógio dos afiliados: lê as vendas, pede os números novos ao site e manda as DMs. Tudo está no banco: um reinício continua de onde parou. */

const MINUTO = 60_000;
const A_CADA = 15_000;
const POR_VEZ = 25;
const MAX_DMS = 8;

/** Pede ao site os números de quem teve uma venda (ou um estorno). */
async function atualizarNumeros(guild: Guild): Promise<void> {
	for (const { afiliado, conferir, vezes } of todos<Perfil>('SELECT * FROM perfis WHERE guild = ? AND conferir <= ? ORDER BY conferir LIMIT ?', guild.id, Date.now(), POR_VEZ)) {
		try {
			const r = await consultarPerfil({ afiliado });
			if (r.perfil) await guardarNumeros(guild, { ...r, perfil: r.perfil });
			// Uma venda que chegou enquanto o site respondia marca de novo: aí ainda falta
			rodar('UPDATE perfis SET conferir = NULL, vezes = 0 WHERE guild = ? AND afiliado = ? AND conferir = ?', guild.id, afiliado, conferir);
		} catch (e) {
			rodar('UPDATE perfis SET conferir = ?, vezes = vezes + 1 WHERE guild = ? AND afiliado = ? AND conferir = ?', Date.now() + esperaDaTentativa(vezes + 1), guild.id, afiliado, conferir);
			if (!vezes) console.warn(`🤝 Afiliados: não consegui os números de um afiliado: ${explicarErro(e)}`);
		}
	}
}

/** O nome do site, ou o do Discord. */
const nomeDe = async (guild: Guild, p: Perfil) => p.nome ?? (await buscarUsuario(guild.client, p.pessoa!).catch(() => null))?.displayName ?? 'afiliado';

async function mandarAviso(client: Client<true>, guild: Guild, n: number): Promise<void> {
	const a = verAviso(n);
	const p = a && verPerfil(guild.id, a.afiliado);
	if (a?.estado !== 'esperando' || !p) return;
	const fechar = (estado: Aviso['estado'], erro: string | null, mais: { vezes?: number; proxima?: number } = {}) =>
		rodar('UPDATE avisos SET estado = ?, erro = ?, vezes = ?, proxima = ?, enviado = ? WHERE n = ?', estado, erro, mais.vezes ?? a.vezes, mais.proxima ?? 0, estado === 'enviado' ? Date.now() : null, n);
	if (!p.pessoa) return void fechar('sem_aviso', 'o afiliado não conectou o Discord no site');
	const nome = await nomeDe(guild, p);
	const venda = a.venda ? verVenda(guild.id, a.venda) : null;
	if (a.tipo === 'venda' && !venda) return void fechar('sem_aviso', 'a venda não está mais guardada');
	const [m, marca] = venda ? [dmDaVenda(guild.id, nome, venda), marcaDaVenda(venda.id)] : [dmDaConquista(guild.id, nome, n, JSON.parse(a.dados!) as Conquista), marcaDaConquista(n)];
	// Gravo antes de mandar: se eu cair no meio, procuro na DM em vez de repetir
	rodar('UPDATE avisos SET comecou = COALESCE(comecou, ?) WHERE n = ?', Date.now(), n);
	const r = await mandarDm(client, guild, p.pessoa, m, { codigo: codigoDe('afiliado', guild.id, a.chave), marca, desde: a.comecou ?? undefined });
	if (r.ok) return void fechar('enviado', null);
	const vezes = a.vezes + 1;
	if (r.tipo === 'passageira' && vezes < MAX_DMS) return void fechar('esperando', r.motivo, { vezes, proxima: Date.now() + esperaDaTentativa(vezes) });
	fechar('falhou', r.motivo, { vezes });
	void registrarEvento(guild, 'afiliados.falha_dm', { cor: COR_DO_LOG.atencao, linhas: [['Afiliado', quemE(p)], ['Aviso', a.tipo === 'venda' ? `nova venda ${emCodigo(a.venda!, 60)}` : 'nova conquista'], ['Motivo', r.motivo]] });
}

async function mandarAvisos(client: Client<true>, guild: Guild): Promise<void> {
	for (const { n } of avisosNaHora(guild.id, POR_VEZ)) await mandarAviso(client, guild, n);
}

let andando: Promise<void> | null = null;
/** Duas rodadas nunca andam juntas, e uma parte com erro não para as outras. */
export const rodadaDosAfiliados = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		if (problema()) return;
		for (const id of servidoresComAfiliados()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			for (const parte of [() => lerDoSite(guild), () => atualizarNumeros(guild), () => mandarAvisos(client, guild)]) {
				try {
					await parte();
				} catch (e) {
					console.error(`🤝 Afiliados: ${explicarErro(e)}`);
				}
			}
		}
	})().finally(() => void (andando = null)));

let relogios: NodeJS.Timeout[] = [];
export function iniciarAfiliados(client: Client<true>) {
	pararAfiliados();
	if (!abrir()) console.error(`❌ Afiliados: não consegui abrir o banco (${problema()}). As vendas esperam no site; o resto do bot funciona.`);
	relogios = [repetir('Afiliados', () => rodadaDosAfiliados(client), A_CADA), repetir('Saques dos afiliados', () => rodadaDosSaques(client), A_CADA), repetir('Afiliados: banco', () => ((problema() && !abrir()) || copiarDoDia()), 60 * MINUTO)];
	void rodadaDosAfiliados(client);
	void rodadaDosSaques(client);
}
export function pararAfiliados() {
	for (const r of relogios) clearInterval(r);
	relogios = [];
	fechar();
}
