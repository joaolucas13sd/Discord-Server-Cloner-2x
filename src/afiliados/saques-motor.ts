import type { Client, Guild } from 'discord.js';
import { servidoresComModulo } from '../armazenamento';
import { COR_DO_LOG } from '../logs/registrar';
import { codigoDe, esperaDaTentativa, servidorPronto } from '../util/discord';
import { mandarDm } from '../util/dm';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { MODULO_AFILIADOS, lerConfig } from './dados';
import { dmDoSaque, marcaDoSaque } from './mensagem';
import { SITUACOES, comeceiDm, dmsNaHora, fecharDm, passosDo, registrarSaque, verDm, verSaque } from './saques';
import { rodadaDoCanal } from './saques-canal';
import { lerSaques } from './saques-leitor';
import { contarDecisoes } from './saques-site';

/** O relógio dos saques: lê os pedidos, conta as decisões ao site, atualiza o canal e manda as DMs. Tudo está no banco: um reinício continua de onde parou. */

const POR_VEZ = 25;
const MAX_DMS = 8;

async function mandarUma(client: Client<true>, guild: Guild, n: number): Promise<void> {
	const a = verDm(n);
	const s = a && verSaque(guild.id, a.saque);
	if (a?.estado !== 'esperando' || !s) return;
	if (!s.pessoa) return fecharDm(n, 'sem_aviso', 'o afiliado não conectou o Discord no site', a.vezes);
	const motivo = passosDo(s).filter((p) => p.tipo === 'situacao' && p.situacao === a.situacao).at(-1)?.texto ?? null;
	// Gravo antes de mandar: se eu cair no meio, procuro na DM em vez de repetir
	comeceiDm(n);
	const r = await mandarDm(client, guild, s.pessoa, dmDoSaque(s, a.situacao, motivo), { codigo: codigoDe('saque-dm', guild.id, s.id, a.situacao), marca: marcaDoSaque(s.id, a.situacao), desde: a.comecou ?? undefined });
	if (r.ok) return fecharDm(n, 'enviado', null, a.vezes);
	const vezes = a.vezes + 1;
	if (r.tipo === 'passageira' && vezes < MAX_DMS) return fecharDm(n, 'esperando', r.motivo, vezes, Date.now() + esperaDaTentativa(vezes));
	fecharDm(n, 'falhou', r.motivo, vezes);
	registrarSaque(guild, 'saque_falha', s, { titulo: 'O afiliado não recebeu a DM', cor: COR_DO_LOG.atencao, linhas: [['Aviso', SITUACOES[a.situacao].nome], ['Motivo', r.motivo]] });
}

async function mandarDms(client: Client<true>, guild: Guild): Promise<void> {
	for (const { n } of dmsNaHora(guild.id, POR_VEZ)) await mandarUma(client, guild, n);
}

let andando: Promise<void> | null = null;
/** Duas rodadas nunca andam juntas, e uma parte com erro não para as outras. */
export const rodadaDosSaques = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		if (problema()) return;
		for (const id of servidoresComModulo(MODULO_AFILIADOS)) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			const { saquesAtivo } = lerConfig(id);
			// Desligado, não busco nada novo. O que a equipe já decidiu continua até o fim
			for (const parte of [() => saquesAtivo && lerSaques(guild), () => contarDecisoes(guild), () => rodadaDoCanal(guild), () => mandarDms(client, guild)]) {
				try {
					await parte();
				} catch (e) {
					console.error(`💸 Saques dos afiliados: ${explicarErro(e)}`);
				}
			}
		}
	})().finally(() => void (andando = null)));
