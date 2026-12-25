import { randomBytes } from 'node:crypto';
import { mudarModulo, verModulo } from '../armazenamento';
import { anonimizar } from '../ia/anonimizar';
import type { FalaParaIa } from '../ia/provedor';
import { cifrar, decifrar } from '../util/cofre';
import type { Lugar, Valores } from './tipos';

/**
 * O que o Kiro lembra de cada pessoa: as últimas falas com ela, a tarefa que ficou pela metade e as preferências que ela
 * mandou guardar. Fica separado por pessoa e cifrado, sem e-mail, telefone, chave nem código, e nunca entra na conversa de
 * outra. O que só ela podia ver não volta num canal com mais gente.
 */

export const MODULO_MEMORIA_DO_KIRO = 'kiro_memoria';
const MAX_FALAS = 12;
const MAX_FALA = 500;
const FALA_VALE = 24 * 60 * 60_000;
const TAREFA_VALE = 60 * 60_000;
export const MAX_PREFERENCIAS = 8;
export const MAX_PREFERENCIA = 120;
/** Sem conversar por este tempo, esqueço a pessoa. */
const ESQUECER_EM = 90 * 24 * 60 * 60_000;
const MAX_PESSOAS = 500;

interface Fala {
	de: 'pessoa' | 'kiro';
	t: string;
	em: number;
	/** Só ela podia ver. */
	so?: true;
}
export interface Preferencia {
	id: string;
	texto: string;
	em: number;
}
export interface Tarefa {
	ferramenta: string;
	valores: Valores;
	/** O parâmetro que faltou. */
	falta: string;
	em: number;
}
export interface Memoria {
	falas: Fala[];
	preferencias: Preferencia[];
	tarefa: Tarefa | null;
}
type Guardadas = Record<string, { d: string; em: number }>;

const vazia = (): Memoria => ({ falas: [], preferencias: [], tarefa: null });
const uso = (guildId: string, pessoaId: string) => `kiro:memoria:${guildId}:${pessoaId}`;

/** Uma cópia, já sem o que venceu. */
export function lerMemoriaDe(guildId: string, pessoaId: string): Memoria {
	const guardadas = verModulo<Guardadas>(guildId, MODULO_MEMORIA_DO_KIRO);
	const g = guardadas && Object.hasOwn(guardadas, pessoaId) ? guardadas[pessoaId] : undefined;
	const aberta = g && decifrar(g.d, uso(guildId, pessoaId));
	if (!aberta) return vazia();
	const m = { ...vazia(), ...(JSON.parse(aberta) as Partial<Memoria>) };
	const agora = Date.now();
	m.falas = m.falas.filter((f) => agora - f.em < FALA_VALE);
	if (m.tarefa && agora - m.tarefa.em > TAREFA_VALE) m.tarefa = null;
	return m;
}

function mudar(guildId: string, pessoaId: string, como: (m: Memoria) => void) {
	const m = lerMemoriaDe(guildId, pessoaId);
	como(m);
	mudarModulo<Guardadas>(
		guildId,
		MODULO_MEMORIA_DO_KIRO,
		() => ({}),
		(d) => {
			const agora = Date.now();
			d[pessoaId] = { d: cifrar(JSON.stringify(m), uso(guildId, pessoaId)), em: agora };
			const ids = Object.keys(d);
			for (const id of ids) if (agora - d[id].em > ESQUECER_EM) delete d[id];
			if (ids.length > MAX_PESSOAS) for (const id of ids.sort((a, b) => (d[a]?.em ?? 0) - (d[b]?.em ?? 0)).slice(0, ids.length - MAX_PESSOAS)) delete d[id];
		},
		{ logo: false },
	);
}

const limpa = (t: string) => {
	const x = anonimizar(t).trim();
	return x.length > MAX_FALA ? `${x.slice(0, MAX_FALA - 1)}…` : x;
};

/** Anota a pergunta e a resposta. `so`: a resposta só apareceu para a pessoa. */
export function anotarConversa(guildId: string, pessoaId: string, disse: string, respondi: string, so: boolean) {
	mudar(guildId, pessoaId, (m) => {
		const em = Date.now();
		const extra = so ? { so: true as const } : {};
		m.falas = [...m.falas, { de: 'pessoa' as const, t: limpa(disse) || '(sem texto)', em, ...extra }, { de: 'kiro' as const, t: limpa(respondi) || '(sem texto)', em, ...extra }].slice(-MAX_FALAS);
	});
}

/** O que a pessoa e o Kiro já disseram, para a IA continuar de onde parou. Num canal com mais gente, sem o que era só dela. */
export function conversaCom(guildId: string, pessoaId: string, lugar: Lugar): FalaParaIa[] {
	const aSos = lugar.audiencia === 0;
	return lerMemoriaDe(guildId, pessoaId)
		.falas.filter((f) => aSos || !f.so)
		.map((f) => ({ papel: f.de === 'pessoa' ? 'user' : 'assistant', texto: f.t }));
}

export const guardarTarefa = (guildId: string, pessoaId: string, t: Omit<Tarefa, 'em'> | null) => {
	if (!t && !lerMemoriaDe(guildId, pessoaId).tarefa) return;
	mudar(guildId, pessoaId, (m) => void (m.tarefa = t && { ...t, valores: Object.fromEntries(Object.entries(t.valores).map(([k, v]) => [k, anonimizar(v) === v ? v : ''])), em: Date.now() }));
};

/** Dados pessoais e segredos nunca viram preferência, nem com a pessoa pedindo. */
const SENSIVEL = /\b(senha|cpf|rg|cart[aã]o|pix|token|c[oó]digo|chave|e-?mail|telefone|whats\w*|celular|endere[cç]o|cep|banco|sal[aá]rio|doen[cç]a|rem[eé]dio|religi\w*|pol[ií]tic\w*|partido|sexual\w*|gr[aá]vid\w*)\b/i;
export function preferenciaServe(bruta: string): string | null {
	const t = bruta.replace(/\s+/g, ' ').trim();
	return t.length < 4 || t.length > MAX_PREFERENCIA || SENSIVEL.test(t) || anonimizar(t) !== t ? null : t;
}

/** Só chame depois de a pessoa tocar em "Guardar". */
export function guardarPreferencia(guildId: string, pessoaId: string, bruta: string): 'guardada' | 'cheia' | 'nao_serve' {
	const texto = preferenciaServe(bruta);
	if (!texto) return 'nao_serve';
	const { preferencias } = lerMemoriaDe(guildId, pessoaId);
	if (preferencias.some((p) => p.texto.toLowerCase() === texto.toLowerCase())) return 'guardada';
	if (preferencias.length >= MAX_PREFERENCIAS) return 'cheia';
	mudar(guildId, pessoaId, (m) => m.preferencias.push({ id: randomBytes(3).toString('hex'), texto, em: Date.now() }));
	return 'guardada';
}
export const apagarPreferencia = (guildId: string, pessoaId: string, id: string) =>
	mudar(guildId, pessoaId, (m) => void (m.preferencias = m.preferencias.filter((p) => p.id !== id)));

export const esquecerPessoa = (guildId: string, pessoaId: string) =>
	mudarModulo<Guardadas>(guildId, MODULO_MEMORIA_DO_KIRO, () => ({}), (d) => void delete d[pessoaId]);

/** De quantas pessoas o Kiro lembra neste servidor. */
export const quantasPessoas = (guildId: string) => Object.keys(verModulo<Guardadas>(guildId, MODULO_MEMORIA_DO_KIRO) ?? {}).length;
