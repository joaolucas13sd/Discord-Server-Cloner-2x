import type { Guild } from 'discord.js';
import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { dataDe, idDoSite, objeto, type Objeto } from '../pedidos/site';
import { abertas, anotarProblema, mudarDados, resolver, verDados, type AuditoriaDoSite, type Gravidade } from './dados';
import { limpar } from './sinais';

/** Os avisos do Olho de Deus do site, pela conexão assinada dos Pedidos do site. O contrato está em docs/olho-de-deus-site.md. */

const GRAVIDADE: Record<string, Gravidade> = { CRITICO: 'critico', ALTO: 'alto', MEDIO: 'medio', BAIXO: 'baixo' };
const DIA = 86_400_000;
const HORA = 3_600_000;

export type AvisoDoSite = { id: string } & (
	| { tipo: 'problema'; problema: { id: string; area: string; descricao: string; gravidade: Gravidade; em: number; origem: string | null; causas: string[]; solucoes: string[] } }
	| { tipo: 'resolvido'; problemaId: string; em: number; como: string | null }
	| { tipo: 'auditoria'; auditoria: AuditoriaDoSite }
);
type Recusa = 'formato' | 'tipo_invalido' | 'problema_invalido' | 'gravidade_invalida' | 'data_invalida' | 'numero_invalido';

const frase = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? limpar(v, max) : null);
const frases = (v: unknown): string[] => (Array.isArray(v) ? v.slice(0, 5).flatMap((x) => frase(x, 200) ?? []) : []);
const numero = (v: unknown): number | null | undefined => (v === null || v === undefined ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000 ? (v as number) : undefined);
/** Uma data que já passou (com folga para o relógio do site) e não é velha demais. */
const quando = (v: unknown): number | null => {
	const em = dataDe(v);
	return em && em < Date.now() + 10 * 60_000 && em > Date.now() - 30 * DIA ? Math.min(em, Date.now()) : null;
};

export function lerAviso(e: Objeto): AvisoDoSite | Recusa {
	const id = idDoSite(e.id)!;
	if (e.tipo === 'PROBLEMA') {
		const p = objeto(e.problema);
		const pid = idDoSite(p.id);
		const area = frase(p.area, 100);
		const descricao = frase(p.descricao, 500);
		if (!pid || !area || !descricao) return 'problema_invalido';
		if (typeof p.gravidade !== 'string' || !Object.hasOwn(GRAVIDADE, p.gravidade)) return 'gravidade_invalida';
		const em = quando(p.detectado_em);
		if (!em) return 'data_invalida';
		return { id, tipo: 'problema', problema: { id: pid, area, descricao, gravidade: GRAVIDADE[p.gravidade], em, origem: frase(p.origem, 200), causas: frases(p.causas), solucoes: frases(p.solucoes) } };
	}
	if (e.tipo === 'RESOLVIDO') {
		const p = objeto(e.problema);
		const problemaId = idDoSite(p.id);
		if (!problemaId) return 'problema_invalido';
		const em = quando(p.resolvido_em);
		return em ? { id, tipo: 'resolvido', problemaId, em, como: frase(p.como, 200) } : 'data_invalida';
	}
	if (e.tipo === 'AUDITORIA') {
		const a = objeto(e.auditoria);
		if (!Object.keys(a).length) return 'formato';
		const em = quando(a.em);
		const proxima = a.proxima_em === null || a.proxima_em === undefined ? null : dataDe(a.proxima_em);
		if (!em || (a.proxima_em && !proxima)) return 'data_invalida';
		const [paginas, funcionalidades, problemas] = [a.paginas, a.funcionalidades, a.problemas].map(numero);
		if (paginas === undefined || funcionalidades === undefined || problemas === undefined) return 'numero_invalido';
		return { id, tipo: 'auditoria', auditoria: { em, proxima, paginas, funcionalidades, problemas } };
	}
	return 'tipo_invalido';
}

const chaveDoSite = (id: string) => `site:problema:${id}`;

/** Guarda os avisos novos. Um que já li (o mesmo `id`) não conta de novo. */
export function guardar(guildId: string, avisos: AvisoDoSite[]) {
	for (const a of avisos) {
		if (verDados(guildId).vistos.includes(a.id)) continue;
		if (a.tipo === 'problema') {
			const p = a.problema;
			anotarProblema(
				guildId,
				{
					chave: chaveDoSite(p.id),
					origem: 'site',
					area: p.area,
					problema: p.descricao,
					gravidade: p.gravidade,
					evidencias: p.origem ? [`Origem: ${p.origem}`] : [],
					causas: p.causas.length ? p.causas : ['O site não informou uma causa.'],
					solucoes: p.solucoes.length ? p.solucoes : ['O site não informou uma solução.'],
					tipo: 'evento',
					conferidoPor: 'site',
				},
				{ em: p.em },
			);
		} else if (a.tipo === 'resolvido') {
			const o = abertas(guildId).find((x) => x.chave === chaveDoSite(a.problemaId));
			// Um "resolvido" mais velho que o último problema chegou fora de ordem: ele já voltou a acontecer
			if (o && a.em >= o.ultimaEm) resolver(guildId, o.id, a.como ?? 'o site avisou que foi resolvido', { em: a.em });
		}
		mudarDados(guildId, (d) => {
			if (a.tipo === 'auditoria' && a.auditoria.em > (d.site?.em ?? 0)) d.site = a.auditoria;
			d.vistos = [...d.vistos, a.id].slice(-500);
		});
	}
}

const leitor = criarLeitorDeAvisos<AvisoDoSite>({ rota: 'olho-de-deus', evento: 'olho.integracao', nome: '🛡️ Olho de Deus', ler: lerAviso, guardar: (guild: Guild, lista) => guardar(guild.id, lista) });
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda os avisos do Olho de Deus. Confiro de novo a cada 10 minutos');

/** A última auditoria do site ainda vale? */
export const auditoriaRecente = (a: AuditoriaDoSite | null): boolean => !!a && Date.now() - a.em < 2 * HORA + 10 * 60_000;
