import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { gravar, pastaDoBackup } from './dados';

/** O que o acompanhamento do servidor encontrou. Fica salvo: os botões das mensagens continuam valendo depois de um reinício. */
export interface Ocorrencia {
	id: string;
	em: number;
	tipo: 'sumiu' | 'mudou';
	/** A versão do backup de antes disso. */
	versao: number;
	/** Os canais e cargos, com os IDs daquela hora. */
	ids: string[];
	linhas: string[];
	/** Quem fez, se deu para saber. */
	quem: string[];
	/** Quando deixou de ser um problema (recriado, desfeito, ou só um aviso). */
	resolvida: number | null;
}
const MAX = 200;

const arquivo = (guildId: string) => path.join(pastaDoBackup(guildId), 'ocorrencias.json');
export function lerOcorrencias(guildId: string): Ocorrencia[] {
	try {
		return JSON.parse(fs.readFileSync(arquivo(guildId), 'utf8'));
	} catch {
		return [];
	}
}
export function anotarOcorrencia(guildId: string, o: Omit<Ocorrencia, 'id' | 'em'>): Ocorrencia {
	const nova: Ocorrencia = { id: randomBytes(6).toString('hex'), em: Date.now(), ...o };
	gravar(arquivo(guildId), JSON.stringify([nova, ...lerOcorrencias(guildId)].slice(0, MAX)));
	return nova;
}
export function resolverOcorrencia(guildId: string, id: string) {
	const lista = lerOcorrencias(guildId);
	const o = lista.find((x) => x.id === id);
	if (!o || o.resolvida) return;
	o.resolvida = Date.now();
	gravar(arquivo(guildId), JSON.stringify(lista));
}
