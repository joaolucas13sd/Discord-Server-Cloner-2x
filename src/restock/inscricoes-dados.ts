import { GLOBAL, mudarModulo, verModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';
import type { Inscricao } from './dados';
import type { Whatsapp } from './whatsapp';

/**
 * O registro do que chegou da lista de espera e do que já foi avisado. A lista de verdade é a do site. O e-mail, o número
 * e o link da conversa ficam cifrados; o número e o link somem quando a inscrição termina.
 */

const MODULO = 'restock_inscricoes';
const usoDoEmail = (id: string) => `restock:inscricao:${id}`;
const usoDoNumero = (id: string) => `restock:whatsapp:${id}`;
const usoDoLink = (id: string) => `restock:conversa:${id}`;

/** Uma mensagem no canal: falta → mandando → enviado. */
interface NoCanal {
	/** Quando comecei a mandar, se não sei no que deu: antes de repetir, procuro no canal. */
	tentando?: number;
	mensagemId?: string;
	canalId?: string;
	/** O que a mensagem passa a dizer quando termina. */
	fim?: string;
	fimEm?: number;
	/** A mensagem do canal está velha. Sobe a cada mudança, para uma edição lenta não esconder a seguinte. */
	editar?: number;
}
export interface InscricaoGuardada extends Omit<Inscricao, 'email' | 'whatsapp'>, NoCanal {
	/** Cifrado. */
	email: string | null;
	/** O número fica cifrado. Sem isto, é uma inscrição pelo Discord. */
	whatsapp?: Omit<Whatsapp, 'link'> | null;
	/** repetida e desligado não avisam. */
	aviso: 'falta' | 'mandando' | 'enviado' | 'repetida' | 'desligado';
}
/** Um "produto voltou, chame no WhatsApp": um por evento do site. */
export interface Chamada extends NoCanal {
	id: string;
	inscricao: string;
	/** Cifrado. */
	link: string | null;
	em: number;
	/** descartada = terminou antes de sair no canal. */
	aviso: 'falta' | 'mandando' | 'enviado' | 'descartada';
}

const vazia = () => ({ inscricoes: {} as Record<string, InscricaoGuardada>, chamadas: {} as Record<string, Chamada> });
const VAZIA = vazia();
type Memoria = ReturnType<typeof vazia>;
const verMemoria = (): Readonly<Memoria> => verModulo<Memoria>(GLOBAL, MODULO) ?? VAZIA;
const mudarMemoria = (f: (d: Memoria) => void) =>
	void mudarModulo(GLOBAL, MODULO, vazia, (d) => {
		// O que foi gravado antes do WhatsApp não tem chamadas
		d.chamadas ??= {};
		f(d);
	});

export const listarInscricoes = () => Object.values(verMemoria().inscricoes);
export const listarChamadas = () => Object.values(verMemoria().chamadas ?? {});
const achar = <T>(em: Readonly<Record<string, T>>, id: string): T | undefined => (Object.hasOwn(em, id) ? em[id] : undefined);
export const verInscricao = (id: string): Readonly<InscricaoGuardada> | undefined => achar(verMemoria().inscricoes, id);
export const verChamada = (id: string): Readonly<Chamada> | undefined => achar(verMemoria().chamadas ?? {}, id);

export const mudarInscricao = (id: string, f: (x: InscricaoGuardada) => void) =>
	mudarMemoria((d) => {
		const x = achar(d.inscricoes, id);
		if (x) f(x);
	});
export const mudarChamada = (id: string, f: (c: Chamada) => void) =>
	mudarMemoria((d) => {
		const c = achar(d.chamadas, id);
		if (c) f(c);
	});

const fecharWhatsapp = (id: string, w: Whatsapp | null) => w && { numero: w.numero && cifrar(w.numero, usoDoNumero(id)), mascarado: w.mascarado, autorizado: w.autorizado, situacao: w.situacao };
export function guardarInscricao({ email, whatsapp, ...x }: Inscricao, aviso: InscricaoGuardada['aviso']) {
	mudarMemoria((d) => void (d.inscricoes[x.id] = { ...x, email: email && cifrar(email, usoDoEmail(x.id)), whatsapp: fecharWhatsapp(x.id, whatsapp), aviso }));
}
export const atualizarWhatsapp = (x: Inscricao) => mudarInscricao(x.id, (g) => void (g.whatsapp = fecharWhatsapp(x.id, x.whatsapp)));
export const abrirInscricao = (g: Readonly<InscricaoGuardada>): Inscricao => ({
	id: g.id,
	produto: g.produto,
	pessoa: g.pessoa,
	nome: g.nome,
	email: decifrar(g.email, usoDoEmail(g.id)),
	whatsapp: g.whatsapp ? { ...g.whatsapp, numero: decifrar(g.whatsapp.numero, usoDoNumero(g.id)), link: null } : null,
	em: g.em,
	posicao: g.posicao,
	interessados: g.interessados,
	ativa: g.ativa,
});

/** O aviso anterior da mesma pessoa fecha: dois abertos fariam a equipe chamar duas vezes. */
export function guardarChamada(id: string, x: Inscricao) {
	mudarMemoria((d) => {
		for (const c of Object.values(d.chamadas)) if (c.inscricao === x.id) terminarChamada(c, '**🔁 O produto voltou de novo.** Use o aviso mais novo.');
		d.chamadas[id] = { id, inscricao: x.id, link: x.whatsapp?.link ? cifrar(x.whatsapp.link, usoDoLink(id)) : null, em: Date.now(), aviso: 'falta' };
	});
}
export const linkDaChamada = (c: Readonly<Chamada>) => decifrar(c.link, usoDoLink(c.id));

function terminarChamada(c: Chamada, fim: string) {
	if (c.fim) return;
	Object.assign(c, { fim, fimEm: Date.now(), link: null, editar: (c.editar ?? 0) + 1 });
	if (c.aviso === 'falta') c.aviso = 'descartada';
}
export const fecharChamada = (id: string, fim: string) => mudarChamada(id, (c) => terminarChamada(c, fim));

/** A inscrição terminou: o número some do disco, e as mensagens do canal passam a dizer. `fim`: o que dizer. */
export function encerrarInscricao(id: string, fim?: string) {
	mudarMemoria((d) => {
		const x = achar(d.inscricoes, id);
		if (!x || (!x.ativa && !fim)) return;
		Object.assign(x, { ativa: false, fimEm: x.fimEm ?? Date.now() });
		// As do Discord só mudam no canal quando alguém remove por aqui
		if (fim || x.whatsapp) Object.assign(x, { fim: fim ?? '**Inscrição encerrada**', editar: (x.editar ?? 0) + 1 });
		if (x.whatsapp) x.whatsapp.numero = null;
		for (const c of Object.values(d.chamadas)) if (c.inscricao === id) terminarChamada(c, fim ?? '**Inscrição encerrada**');
	});
}

const DIA = 86_400_000;
const MAXIMO = 5000;
/** Saem as encerradas há mais de 90 dias e, acima do máximo, as mais antigas que já foram avisadas. */
export function limparInscricoes(agora = Date.now()) {
	const todas = listarInscricoes();
	const prontas = todas.filter((x) => x.aviso !== 'falta' && x.aviso !== 'mandando');
	const venceu = (x: NoCanal) => !!x.fimEm && agora - x.fimEm > 90 * DIA;
	const velhas = new Set(prontas.filter(venceu).map((x) => x.id));
	const sobra = todas.length - velhas.size - MAXIMO;
	if (sobra > 0) for (const x of prontas.filter((y) => !velhas.has(y.id)).sort((a, b) => a.em - b.em).slice(0, sobra)) velhas.add(x.id);
	const chamadas = listarChamadas().filter((c) => venceu(c) || velhas.has(c.inscricao));
	if (!velhas.size && !chamadas.length) return;
	mudarMemoria((d) => {
		for (const id of velhas) delete d.inscricoes[id];
		for (const c of chamadas) delete d.chamadas[c.id];
	});
}

export const contarInscricoes = () => {
	const todas = listarInscricoes();
	const chamadas = listarChamadas();
	const naFila = (x: { aviso: string }) => x.aviso === 'falta' || x.aviso === 'mandando';
	return {
		ativas: todas.filter((x) => x.ativa).length,
		avisadas: todas.filter((x) => x.aviso === 'enviado').length,
		faltam: todas.filter(naFila).length + chamadas.filter(naFila).length,
		paraChamar: chamadas.filter((c) => !c.fim).length,
	};
};
