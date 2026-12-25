import type { Guild } from 'discord.js';
import { criarLeitorDeAvisos } from '../pedidos/avisos-do-site';
import { dataDe, idDoSite, objeto, objetos, type Objeto } from '../pedidos/site';
import { encurtar } from '../util/ui';
import { GRAVIDADES, anotarProblema, lerConfig, mudarDados, mudarOcorrencia, resolver, verDados, type AuditoriaDoSite, type Gravidade, type Ocorrencia, type ProblemaDoSite, type Publicacao } from './dados';

/**
 * Os avisos do Olho de Deus do site, pela conexão assinada dos Pedidos do site. O contrato está em docs/olho-de-deus-site.md.
 * O site decide o que é problema, a gravidade e quando avisar. Aqui eu só leio, guardo e ponho na fila de publicação.
 */

const TIPOS: Record<string, Publicacao['tipo']> = { OLHO_PROBLEMA: 'problema', OLHO_ATUALIZADO: 'atualizado', OLHO_RESOLVIDO: 'resolvido', OLHO_AUDITORIA: 'auditoria' };
const SITUACOES: readonly AuditoriaDoSite['situacao'][] = ['ok', 'atencao', 'alerta', 'critico'];

export interface AvisoDoSite {
	id: string;
	tipo: Publicacao['tipo'];
	problema: ProblemaDoSite | null;
	auditoria: AuditoriaDoSite | null;
}

/** O site já tira os dados de clientes e os segredos. Isto é só uma segunda barreira, para o que não deixa dúvida. */
const semSegredos = (t: string) =>
	t
		.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]')
		.replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[cpf]')
		.replace(/\b(senha|password|token|secret|segredo|authorization)(\s*[:=]\s*)(?:Bearer\s+)?\S+/gi, '$1$2[oculto]')
		.replace(/\b(?:sk|pk|rk|gsk|whsec)_[\w-]{8,}/g, '[chave]');
const frase = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? encurtar(semSegredos(v), max) : null);
const numero = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null);
const gravidadeDe = (v: unknown): Gravidade | null => GRAVIDADES.find((g) => g === v) ?? null;
/** Só o endereço da página, sem o que vem depois do "?". */
const paginaDe = (v: unknown): string | null => {
	if (typeof v !== 'string' || !URL.canParse(v)) return null;
	const u = new URL(v);
	const limpo = semSegredos(`${u.origin}${u.pathname}`);
	return u.protocol === 'https:' && limpo.length <= 300 ? limpo : null;
};

/** Só recuso o que não dá para publicar. O que falta ou é novo não impede. */
export function lerAviso(e: Objeto): AvisoDoSite | 'formato' {
	const id = idDoSite(e.id)!;
	const tipo = typeof e.tipo === 'string' && Object.hasOwn(TIPOS, e.tipo) ? TIPOS[e.tipo] : null;
	const criado = dataDe(e.criado_em) ?? Date.now();
	if (!tipo) return 'formato';
	if (tipo === 'auditoria') {
		const a = objeto(e.auditoria);
		const situacao = SITUACOES.find((s) => s === a.situacao);
		if (!situacao) return 'formato';
		const p = objeto(a.problemas);
		const problemas = Object.fromEntries([...GRAVIDADES, 'total'].map((k) => [k, numero(p[k])])) as AuditoriaDoSite['problemas'];
		return { id, tipo, problema: null, auditoria: { em: dataDe(a.fim_em) ?? criado, completa: a.completa !== false, pulados: numero(a.passos_pulados), situacao, paginas: numero(a.paginas_verificadas), funcionalidades: numero(a.funcionalidades_verificadas), problemas, bloqueado: a.monitor_bloqueado === true } };
	}
	const p = objeto(e.problema);
	const [pid, titulo, gravidade] = [idDoSite(p.id), frase(p.titulo, 200), gravidadeDe(p.gravidade)];
	if (!pid || !titulo || !gravidade) return 'formato';
	const abertoEm = dataDe(p.aberto_em) ?? criado;
	const resolvidoEm = tipo === 'resolvido' ? (dataDe(p.resolvido_em) ?? criado) : null;
	const durou = numero(p.duracao_s);
	return {
		id,
		tipo,
		auditoria: null,
		problema: {
			id: pid,
			gravidade,
			anterior: tipo === 'atualizado' ? gravidadeDe(p.gravidade_anterior) : null,
			area: frase(p.area, 100) ?? 'Site',
			alvo: frase(p.alvo, 100),
			pagina: paginaDe(p.pagina),
			tipo: frase(p.tipo, 60) ?? 'desconhecido',
			titulo,
			descricao: frase(p.descricao, 700),
			codigo: frase(p.codigo_erro, 60),
			evidencias: objetos(p.evidencias)
				.map((x) => ({ nome: frase(x.nome, 60) ?? '', valor: frase(x.valor, 160) ?? '' }))
				.filter((x) => x.nome && x.valor)
				.slice(0, 6),
			causa: frase(p.causa, 400),
			sugestao: frase(p.sugestao, 400),
			abertoEm,
			vistoEm: dataDe(p.visto_em) ?? abertoEm,
			vezes: numero(p.vezes) || 1,
			reaberturas: numero(p.reaberturas) ?? 0,
			resolvidoEm,
			duracao: durou !== null ? durou * 1000 : resolvidoEm ? Math.max(0, resolvidoEm - abertoEm) : null,
		},
	};
}

const chaveDoSite = (id: string) => `site:problema:${id}`;

/** Põe o problema na lista da central, com a gravidade e a contagem do site. Devolve o ID da ocorrência. */
function anotarDoSite(guildId: string, p: ProblemaDoSite): string | null {
	const id = anotarProblema(
		guildId,
		{
			chave: chaveDoSite(p.id),
			origem: 'site',
			area: p.alvo ? `${p.area} · ${p.alvo}` : p.area,
			problema: p.titulo,
			gravidade: p.gravidade,
			evidencias: [...(p.descricao ? [p.descricao] : []), ...(p.codigo ? [`Código: ${p.codigo}`] : []), ...p.evidencias.map((x) => `${x.nome}: ${x.valor}`)],
			causas: [p.causa ?? 'O site não informou uma causa.'],
			solucoes: [p.sugestao ?? 'O site não informou uma sugestão.'],
			tipo: 'evento',
			conferidoPor: 'site',
		},
		{ em: p.abertoEm, semLimite: true },
	);
	if (id) mudarOcorrencia(guildId, id, (o) => void Object.assign(o, { gravidade: p.gravidade, vezes: p.vezes, voltou: p.reaberturas, abertaEm: p.abertoEm, ultimaEm: p.vistoEm, piorando: false, mudou: false, doSite: p }));
	return id;
}

const MAX_NA_FILA = 300;
const naFila = (guildId: string, p: Pick<Publicacao, 'id' | 'tipo' | 'ocorrencia' | 'problema' | 'auditoria' | 'por'>) =>
	mudarDados(guildId, (d) => {
		// Depois de horas parado, só o último relatório interessa
		const antes = p.tipo === 'auditoria' ? d.publicar.filter((x) => x.tipo !== 'auditoria') : d.publicar;
		d.publicar = [...antes, { ...p, comecados: [], feitos: [] }].slice(-MAX_NA_FILA);
	});

/** Guarda os avisos novos, na ordem. Um que já li (o mesmo `id`) nunca sai duas vezes. */
export function guardar(guildId: string, avisos: AvisoDoSite[]) {
	for (const { id, tipo, problema: p, auditoria } of avisos) {
		if (verDados(guildId).vistos.includes(id)) continue;
		mudarDados(guildId, (d) => {
			d.vistos = [...d.vistos, id].slice(-1000);
			if (auditoria && auditoria.em >= (d.site?.em ?? 0)) d.site = auditoria;
		});
		if (auditoria) {
			if (lerConfig(guildId).relatorios) naFila(guildId, { id, tipo, ocorrencia: null, problema: null, auditoria });
		} else if (p && tipo === 'resolvido') {
			const mesmas = verDados(guildId).ocorrencias.filter((o) => o.chave === chaveDoSite(p.id));
			const aberta = mesmas.find((o) => !o.resolvida);
			// A equipe já tinha encerrado, e a recuperação já saiu
			if (!aberta && mesmas.length) continue;
			if (aberta) {
				resolver(guildId, aberta.id, 'o site conferiu e o problema acabou', { em: p.resolvidoEm! });
				mudarOcorrencia(guildId, aberta.id, (o) => void (o.resolvida!.parado = p.duracao));
			}
			naFila(guildId, { id, tipo, ocorrencia: aberta?.id ?? null, problema: p, auditoria: null });
		} else if (p) naFila(guildId, { id, tipo, ocorrencia: anotarDoSite(guildId, p), problema: p, auditoria: null });
	}
}

/** A equipe encerrou um problema do site por aqui. */
export function encerrarDoSite(guildId: string, o: Readonly<Ocorrencia>, por: string) {
	resolver(guildId, o.id, `marcada como resolvida por ${por}`, { medir: false });
	const agora = Date.now();
	const problema: ProblemaDoSite = { ...o.doSite!, resolvidoEm: agora, duracao: null };
	naFila(guildId, { id: `equipe_${o.id}_${agora}`, tipo: 'resolvido', ocorrencia: o.id, problema, auditoria: null, por });
}

const leitor = criarLeitorDeAvisos<AvisoDoSite>({ rota: 'olho', evento: 'olho.integracao', nome: '🛡️ Olho de Deus', ler: lerAviso, guardar: (guild: Guild, lista) => guardar(guild.id, lista) });
export const { buscar: lerDoSite, estado: estadoDoSite, buscarJa } = leitor;
export const situacaoDoSite = (guildId: string) => leitor.situacao(guildId, 'o site ainda não manda os avisos do Olho de Deus. Confiro de novo a cada 10 minutos');

/** Quando o site terminou a última auditoria, pelo relatório que chegou ou pelo que ele responde na saúde. */
export const ultimaDoSite = (a: AuditoriaDoSite | null): number => Math.max(a?.em ?? 0, dataDe(estadoDoSite().saude?.resposta.ultima_auditoria_em) ?? 0);

/** A última auditoria do site ainda vale? */
export const auditoriaRecente = (a: AuditoriaDoSite | null): boolean => !!a && Date.now() - a.em <= 90 * 60_000;
