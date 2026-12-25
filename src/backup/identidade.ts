import fs from 'node:fs';
import path from 'node:path';
import { gravar, lerEstrutura, pastaDoBackup, versoesDe } from './dados';

/**
 * O identificador interno de cada canal e cargo. O Discord dá um ID novo a um canal recriado; aqui ele continua o
 * mesmo: "canal-<o primeiro ID que ele teve>". Por ele sei que o canal de um backup antigo é o que já foi recriado,
 * e não crio outro.
 */
export type Tipo = 'canal' | 'cargo';

interface Identidades {
	/** Identificador → os IDs que ele já teve no Discord, em ordem (o último é o de agora). Só os que já mudaram. */
	ids: Record<string, string[]>;
	/** Quando cada um foi recriado pela última vez. */
	recriados: Record<string, number>;
	/** Saíram de propósito: não recrio sozinho. */
	tirados: Record<string, { em: number; por: string | null; motivo: 'bot' | 'equipe' }>;
	/** Os servidores de onde este veio (restaurado num servidor novo): o histórico deles também é daqui. */
	origens: string[];
}

const arquivo = (guildId: string) => path.join(pastaDoBackup(guildId), 'identidades.json');
const memoria = new Map<string, Identidades>();

function ler(guildId: string): Identidades {
	const pronta = memoria.get(guildId);
	if (pronta) return pronta;
	let x: Identidades;
	try {
		x = { ids: {}, recriados: {}, tirados: {}, origens: [], ...JSON.parse(fs.readFileSync(arquivo(guildId), 'utf8')) };
	} catch {
		x = refazer(guildId);
	}
	memoria.set(guildId, x);
	return x;
}

/** O arquivo sumiu ou estragou: cada versão guardada diz que ID cada um tinha. */
function refazer(guildId: string): Identidades {
	const x: Identidades = { ids: {}, recriados: {}, tirados: {}, origens: [] };
	for (const v of versoesDe(guildId).reverse()) {
		const e = lerEstrutura(guildId, v);
		for (const c of [...(e?.canais ?? []), ...(e?.cargos ?? [])]) {
			if (!c.uid || c.uid.endsWith(`-${c.id}`)) continue;
			const ids = (x.ids[c.uid] ??= [c.uid.split('-')[1]]);
			if (ids.at(-1) !== c.id) x.ids[c.uid] = [...ids.filter((id) => id !== c.id), c.id];
		}
	}
	return x;
}

function mudar(guildId: string, fazer: (x: Identidades) => void) {
	const x = ler(guildId);
	fazer(x);
	gravar(arquivo(guildId), JSON.stringify(x));
}

export const uidPadrao = (tipo: Tipo, id: string) => `${tipo}-${id}`;
/** Quem é este canal (ou cargo), pelo ID de agora ou por um antigo. */
export const uidDe = (guildId: string, tipo: Tipo, id: string): string =>
	Object.entries(ler(guildId).ids).find(([uid, ids]) => uid.startsWith(`${tipo}-`) && ids.includes(id))?.[0] ?? uidPadrao(tipo, id);
/** Todos os IDs que ele já teve; o último é o de agora. */
export const idsDe = (guildId: string, uid: string): string[] => ler(guildId).ids[uid] ?? [uid.split('-')[1]];

/** Este canal (ou cargo) agora tem outro ID. Grava na hora: se o bot cair, não crio de novo. */
export const trocouDeId = (guildId: string, uid: string, novo: string) =>
	mudar(guildId, (x) => {
		// O novo podia já ter sido visto como um canal à parte
		for (const [outro, ids] of Object.entries(x.ids)) if (outro !== uid && ids.includes(novo)) delete x.ids[outro];
		x.ids[uid] = [...(x.ids[uid] ?? [uid.split('-')[1]]).filter((id) => id !== novo), novo];
		x.recriados[uid] = Date.now();
		delete x.tirados[uid];
	});
/** Quando ele foi recriado pela última vez (0 = nunca). */
export const recriadoEm = (guildId: string, uid: string): number => ler(guildId).recriados[uid] ?? 0;

/** ID antigo → ID de agora, de tudo o que já foi recriado. */
export function idsTrocados(guildId: string): Map<string, string> {
	const mapa = new Map<string, string>();
	for (const ids of Object.values(ler(guildId).ids)) for (const id of ids.slice(0, -1)) mapa.set(id, ids.at(-1)!);
	return mapa;
}

export const tirarDeProposito = (guildId: string, uids: readonly string[], motivo: 'bot' | 'equipe', por: string | null) =>
	uids.length && mudar(guildId, (x) => uids.forEach((uid) => (x.tirados[uid] = { em: Date.now(), por, motivo })));
export const saiuDeProposito = (guildId: string, uid: string) => ler(guildId).tirados[uid]?.motivo ?? null;

/** Este servidor e os de onde ele veio. */
export const servidoresDoHistorico = (guildId: string): string[] => [guildId, ...ler(guildId).origens];
export const veioDe = (guildId: string, origem: string) => mudar(guildId, (x) => (x.origens = [...new Set([...x.origens, ...servidoresDoHistorico(origem)])].filter((id) => id !== guildId)));

/** Para os testes: como se o bot tivesse reiniciado. */
export const _esquecerIdentidades = () => memoria.clear();
