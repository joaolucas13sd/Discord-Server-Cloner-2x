import { DiscordAPIError, RESTJSONErrorCodes, type Client, type Guild } from 'discord.js';
import { codigoDe, falhaPassageira, servidorPronto } from '../../util/discord';
import { mandarDm, type ResultadoDaDm } from '../../util/dm';
import { buscarMembro } from '../../util/membros';
import { explicarErro } from '../../util/validacao';
import { contaDe } from '../contas';
import { canalDoConvite, nomeDoPrincipal, nomeDoReserva, principalNoAr } from './comum';
import { autorizacaoDe, autorizadas, estaAutorizada, lerReserva, type Migracao, type PessoaDaMigracao, type SituacaoDaPessoa } from './dados';
import { linkDoConvite, mensagemDoConvite } from './mensagens';

/**
 * Tudo o que o motor da migração pede de fora: conferir a autorização, ver quem já chegou, criar o convite e mandar a DM.
 * O correio de verdade fala com o Discord. O de mentira responde como o Discord responderia, sem mandar nada a ninguém: a
 * simulação usa o mesmo motor, e testa o mesmo caminho.
 */

const HORA = 60 * 60_000;
/** O máximo que o Discord deixa um convite valer. */
export const VALE_O_CONVITE = 7 * 24 * HORA;

export interface Convite {
	codigo: string;
	ate: number;
}
export type Falha =
	/** O Discord falhou agora: tento de novo daqui a pouco. */
	| { tipo: 'passageira'; motivo: string }
	/** O Discord pediu uma pausa: ninguém recebe nada por um tempo. */
	| { tipo: 'esperar'; motivo: string }
	/** Só a equipe resolve. */
	| { tipo: 'parar'; motivo: string }
	/** Só com esta pessoa. */
	| { tipo: 'recusada'; motivo: string }
	/** Só com esta pessoa, e repetir não adianta. */
	| { tipo: 'final'; situacao: SituacaoDaPessoa & ('dm_fechada' | 'sem_servidor' | 'falhou'); motivo: string };

export interface Correio {
	/** O que me impede de convidar qualquer pessoa agora (null = nada). */
	problema(): Extract<Falha, { tipo: 'passageira' | 'parar' }> | null;
	/** A autorização dela continua valendo? */
	autorizada(pessoa: string): boolean;
	/** Ela já está no servidor reserva? */
	chegou(p: Ficha): Promise<boolean | Falha>;
	convidar(p: Ficha): Promise<Convite | Falha>;
	/** null = a mensagem chegou. `procurar`: ela pode já ter saído com este convite, e olho na DM antes de mandar outra. */
	mandar(p: Ficha, convite: Convite, procurar: boolean): Promise<Falha | null>;
}
export type Ficha = Pick<PessoaDaMigracao, 'pessoa' | 'situacao' | 'tentativas'>;

// ---------- De verdade ----------

const SEM_PERMISSAO = new Set<number | string>([RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.UnknownChannel]);

/** Um convite para uma pessoa só: serve uma vez, por 7 dias e, se o Discord deixar, só para a conta dela. */
export async function criarConvite(reserva: Guild, canalId: string, pessoa: string, { restrito, motivo }: { restrito: boolean; motivo: string }): Promise<Convite & { restrito: boolean }> {
	const opcoes = { maxAge: VALE_O_CONVITE / 1000, maxUses: 1, unique: true, reason: motivo };
	const pronto = (codigo: string, so: boolean) => ({ codigo, ate: Date.now() + VALE_O_CONVITE, restrito: so });
	if (restrito)
		try {
			return pronto((await reserva.invites.create(canalId, { ...opcoes, targetUsersFile: [pessoa] })).code, true);
		} catch (e) {
			if (falhaPassageira(e) || (e instanceof DiscordAPIError && (SEM_PERMISSAO.has(e.code) || e.code === RESTJSONErrorCodes.MaximumNumberOfInvitesReached))) throw e;
		}
	return pronto((await reserva.invites.create(canalId, opcoes)).code, false);
}

export function falhaDoConvite(e: unknown): Falha {
	if (e instanceof DiscordAPIError) {
		if (SEM_PERMISSAO.has(e.code)) return { tipo: 'parar', motivo: 'não consigo mais criar convites no servidor reserva: confira a permissão Criar convite' };
		if (e.code === RESTJSONErrorCodes.MaximumNumberOfInvitesReached) return { tipo: 'esperar', motivo: 'o servidor reserva chegou ao limite de 1000 convites do Discord: continuo quando os primeiros forem usados' };
	}
	return { tipo: falhaPassageira(e) ? 'passageira' : 'recusada', motivo: explicarErro(e) };
}
function falhaDaDm(r: Extract<ResultadoDaDm, { ok: false }>): Falha {
	if (r.codigo === RESTJSONErrorCodes.OpeningDirectMessagesTooFast) return { tipo: 'esperar', motivo: 'o Discord pediu uma pausa antes de eu abrir mais conversas' };
	switch (r.tipo) {
		case 'fechada':
			return { tipo: 'final', situacao: 'dm_fechada', motivo: r.motivo };
		case 'fora':
			return { tipo: 'final', situacao: 'sem_servidor', motivo: 'não tem nenhum servidor em comum comigo: o Discord não deixa eu mandar DM' };
		case 'sumiu':
			return { tipo: 'final', situacao: 'falhou', motivo: r.motivo };
		default:
			return { tipo: r.tipo, motivo: r.motivo };
	}
}

export function correioDeVerdade(client: Client<true>, m: Migracao): Correio {
	const FORA: Falha & { tipo: 'passageira' } = { tipo: 'passageira', motivo: 'o servidor reserva está fora do ar no Discord' };
	const reserva = () => servidorPronto(client, m.reserva);
	return {
		problema() {
			const g = reserva();
			if (!g) return client.guilds.cache.has(m.reserva) ? FORA : { tipo: 'parar', motivo: 'eu não estou mais no servidor reserva' };
			return canalDoConvite(g, lerReserva(m.guild).canalId) ? null : { tipo: 'parar', motivo: 'não há canal no servidor reserva em que eu possa criar convites' };
		},
		autorizada: (pessoa) => estaAutorizada(m.guild, pessoa),
		async chegou(p) {
			const g = reserva();
			if (!g) return FORA;
			try {
				return !!(await buscarMembro(g, p.pessoa));
			} catch (e) {
				return { tipo: falhaPassageira(e) ? 'passageira' : 'recusada', motivo: explicarErro(e) };
			}
		},
		async convidar(p) {
			const c = lerReserva(m.guild);
			const g = reserva();
			const canal = g && canalDoConvite(g, c.canalId);
			if (!canal) return this.problema() ?? FORA;
			try {
				return await criarConvite(canal.guild, canal.id, p.pessoa, { restrito: !!c.conferido?.restrito, motivo: `Migração de emergência ${m.id}` });
			} catch (e) {
				return falhaDoConvite(e);
			}
		},
		async mandar(p, convite, procurar) {
			const conta = contaDe(m.guild, p.pessoa);
			const mensagem = mensagemDoConvite({
				migracao: m.id,
				principalId: m.guild,
				servidor: nomeDoPrincipal(client, m.guild),
				reserva: nomeDoReserva(client, m.reserva),
				pessoa: conta?.apelido ?? conta?.nome ?? 'cliente',
				motivo: m.motivo,
				fora: !principalNoAr(client, m.guild),
				convite,
				autorizouEm: autorizacaoDe(m.guild, p.pessoa)?.aceita_em ?? null,
				aviso: lerReserva(m.guild).aviso,
			});
			// O servidor em que a pessoa deveria estar: é por ele que sei se a DM está fechada ou se ela saiu
			const onde = servidorPronto(client, m.guild) ?? reserva();
			if (!onde) return FORA;
			const r = await mandarDm(client, onde, p.pessoa, mensagem, { codigo: codigoDe('migracao', m.id, p.pessoa, convite.codigo), marca: linkDoConvite(convite.codigo), ...(procurar ? { desde: m.inicio } : {}) });
			return r.ok ? null : falhaDaDm(r);
		},
	};
}

// ---------- De mentira ----------

/** O que acontece com cada pessoa da simulação "com falhas": um pouco de tudo o que pode dar errado. */
const PAPEIS = ['entra', 'fechada', 'entra', 'ja_estava', 'expira', 'entra', 'api', 'revogou', 'entra', 'sem_servidor', 'entra', 'api_sempre', 'entra', 'fechada', 'expira', 'entra', 'api', 'entra', 'entra', 'entra'] as const;
const DE_TESTE = /^teste-(\d{2})$/;
export const pessoasDeTeste = (): string[] => PAPEIS.map((_, k) => `teste-${String(k + 1).padStart(2, '0')}`);
/** Como aparece nas listas (null = é uma pessoa de verdade). */
export const nomeDeTeste = (pessoa: string): string | null => (DE_TESTE.test(pessoa) ? `Pessoa de teste ${DE_TESTE.exec(pessoa)![1]}` : null);
/** Quem entra numa simulação: em "tudo certo", quem autorizou (ou pessoas de mentira, se ainda não há ninguém). */
export const pessoasDaSimulacao = (guildId: string, cenario: Migracao['cenario']): string[] => {
	const deVerdade = cenario === 'certo' ? autorizadas(guildId) : [];
	return deVerdade.length ? deVerdade : pessoasDeTeste();
};

export function correioDeMentira(m: Migracao): Correio {
	const papel = (pessoa: string) => (m.cenario === 'falhas' ? (PAPEIS[Number(DE_TESTE.exec(pessoa)?.[1] ?? 1) - 1] ?? 'entra') : 'entra');
	return {
		problema: () => null,
		autorizada: (pessoa) => papel(pessoa) !== 'revogou',
		chegou: async (p) => (p.situacao === 'notificada' ? ['entra', 'api'].includes(papel(p.pessoa)) : papel(p.pessoa) === 'ja_estava'),
		convidar: async (p) =>
			papel(p.pessoa) === 'api_sempre' || (papel(p.pessoa) === 'api' && !p.tentativas) ? { tipo: 'passageira', motivo: 'o Discord não respondeu' } : { codigo: 'SIMULACAO', ate: papel(p.pessoa) === 'expira' ? Date.now() : Date.now() + VALE_O_CONVITE },
		mandar: async (p) => (papel(p.pessoa) === 'fechada' ? falhaDaDm({ ok: false, tipo: 'fechada', motivo: 'DM fechada ou bot bloqueado' }) : papel(p.pessoa) === 'sem_servidor' ? falhaDaDm({ ok: false, tipo: 'fora', motivo: '' }) : null),
	};
}
