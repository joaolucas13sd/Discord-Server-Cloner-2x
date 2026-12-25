import { ButtonStyle, MessageFlags, type ButtonBuilder, type MessageCreateOptions } from 'discord.js';
import { escrito } from '../logs/registrar';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { botao, container, linha, separador, texto } from '../util/ui';
import { formatarDuracao } from '../util/validacao';
import { GRAVIDADES, ritmoDe, type Auditoria, type AuditoriaDoSite, type Gravidade, type Ocorrencia } from './dados';
import { ID_ODD } from './ids';
import { auditoriaRecente } from './site';

/** As mensagens da central. Tudo o que aparece aqui veio de uma conferência: o que não sei, digo que não sei. */

export const NOME_DA_GRAVIDADE: Record<Gravidade, string> = { critico: 'CRÍTICO', alto: 'ALTO', medio: 'MÉDIO', baixo: 'BAIXO' };
export const COR_DA_GRAVIDADE: Record<Gravidade, number> = { critico: 0xed4245, alto: 0xe67e22, medio: 0xfee75c, baixo: 0x5865f2 };
export const BOLA: Record<Gravidade, string> = { critico: '🔴', alto: '🟠', medio: '🟡', baixo: '🔵' };
export const VERDE = 0x57f287;
/** Uma linha em branco com risco, como no modelo. */
const RISCO = '━━━━━━━━━━━━━━━━━━━━';

/** 25/12/2026 às 18:05 (horário de Brasília). */
export const dataEHora = (em: number) => `${escreverData(em, 'data', FUSO_BRASILIA)} às ${escreverData(em, 'hora', FUSO_BRASILIA)}`;
export const duracao = (ms: number) => (ms < 60_000 ? 'menos de 1 minuto' : formatarDuracao(Math.round(ms / 60_000) * 60));

/** O limite do Discord é 4.000: um texto comprido demais perde o meio, e nunca a última linha (é por ela que acho a mensagem). */
const caberNaMensagem = (itens: string[]): string => {
	const t = itens.join('\n');
	return t.length <= 3900 ? t : `${t.slice(0, 3700)}…\n${itens.at(-1)}`;
};
export const mensagem = (itens: string[], cor: number, botoes: ButtonBuilder[] = []): MessageCreateOptions => ({
	flags: MessageFlags.IsComponentsV2,
	allowedMentions: { parse: [] },
	components: [container([texto(caberNaMensagem(itens)), ...(botoes.length ? [separador(), linha(...botoes)] : [])], cor)],
});
const lista = (l: readonly string[], max = 3) => l.slice(0, max).map((x) => `• ${escritoComNegrito(x)}`).join('\n');
/** As causas e soluções do bot usam negrito e crase; o que veio de fora já passou por `limpar`. */
const escritoComNegrito = (t: string) => t.replace(/([_~|>#[\]])/g, '\\$1').slice(0, 220);

const nomeDoSistema = (o: Pick<Ocorrencia, 'origem'>) => (o.origem === 'site' ? 'Site' : 'Bot');
/** Um texto que só a mensagem desta ocorrência tem (a volta também conta: reaberta, ela ganha outra). */
export const marcaDo = (o: Pick<Ocorrencia, 'id' | 'voltou'>, tipo: 'alerta' | 'restaurado') => `${tipo === 'alerta' ? 'Alerta' : 'Restauração'} ${o.id}${o.voltou ? ` · volta ${o.voltou}` : ''}`;

export function mensagemDoProblema(o: Readonly<Ocorrencia>): MessageCreateOptions {
	const r = ritmoDe(o);
	const tentou = o.recuperacoes.at(-1);
	const fim = o.resolvida;
	return mensagem(
		[
			'## 🛡️ OLHO DE DEUS — PROBLEMA DETECTADO',
			RISCO,
			`**Sistema:** ${nomeDoSistema(o)}`,
			`**Área afetada:** ${escrito(o.area, 100)}`,
			`**Problema:** ${escrito(o.problema, 500)}`,
			`**Gravidade:** ${NOME_DA_GRAVIDADE[o.gravidade]}`,
			`**Identificador:** ${o.id}`,
			`**Detectado em:** ${dataEHora(o.abertaEm)}`,
			`**Possível causa:**\n${lista(o.causas)}`,
			`**Solução recomendada:**\n${lista(o.solucoes)}`,
			...(o.evidencias.length ? [`**Evidência:**\n${o.evidencias.slice(0, 3).map((x) => `• ${escrito(x, 300)}`).join('\n')}`] : []),
			...(o.vezes > 1 || o.voltou ? [`**Ocorrências:** ${o.vezes}${o.tipo === 'evento' ? ` (${r.agora} nesta hora, ${r.antes} na anterior)` : ''}, a última em ${dataEHora(o.ultimaEm)}${o.voltou ? ` · voltou ${o.voltou} ${o.voltou === 1 ? 'vez' : 'vezes'} depois de resolvida` : ''}`] : []),
			...(o.piorando && !fim ? ['📈 **Está piorando:** acontece mais do que na hora anterior.'] : []),
			...(tentou ? [`**Última tentativa de correção:** ${escrito(tentou.oQue, 150)}, em ${dataEHora(tentou.em)} (${tentou.certo ? 'feita; confirmo na próxima conferência' : 'não deu certo'})`] : []),
			RISCO,
			fim ? `**Status:** 🟢 RESOLVIDO em ${dataEHora(fim.em)}.` : '**Status:** 🔴 PROBLEMA IDENTIFICADO.',
			`-# ${marcaDo(o, 'alerta')} · horário de Brasília`,
		],
		fim ? VERDE : COR_DA_GRAVIDADE[o.gravidade],
		fim
			? []
			: [
					...(o.correcao ? [botao(`${ID_ODD.corrigir}:${o.id}`, { servico: 'Ligar o serviço de novo', comandos: 'Registrar os comandos', reiniciar: 'Reiniciar o bot' }[o.correcao.tipo], { estilo: ButtonStyle.Primary, emoji: '🛠️' })] : []),
					botao(`${ID_ODD.ver}:${o.id}`, 'Histórico', { emoji: '📜' }),
					botao(`${ID_ODD.resolver}:${o.id}`, 'Marcar como resolvida', { emoji: '✅' }),
				],
	);
}

export function mensagemDaVolta(o: Readonly<Ocorrencia>): MessageCreateOptions {
	const r = o.resolvida!;
	return mensagem(
		[
			'## ✅ OLHO DE DEUS — SISTEMA RESTAURADO',
			RISCO,
			`**Sistema:** ${nomeDoSistema(o)}`,
			`**Área:** ${escrito(o.area, 100)}`,
			`**Problema que passou:** ${escrito(o.problema, 500)}`,
			`**Identificador:** ${o.id}`,
			`**Detectado em:** ${dataEHora(o.abertaEm)}`,
			`**Resolvido em:** ${dataEHora(r.em)}`,
			`**Tempo de indisponibilidade:** ${r.parado === null ? 'não dá para medir neste caso' : duracao(r.parado)}`,
			`**Ocorrências registradas:** ${o.vezes}`,
			`**Como sei:** ${escrito(r.como, 300)}`,
			RISCO,
			'**Status:** 🟢 RESOLVIDO.',
			`-# ${marcaDo(o, 'restaurado')} · horário de Brasília`,
		],
		VERDE,
	);
}

/** A situação de um lado, pelo pior problema aberto. */
export function situacaoDe(problemas: readonly Pick<Ocorrencia, 'gravidade'>[]): { bola: string; texto: string } {
	const pior = GRAVIDADES.find((g) => problemas.some((o) => o.gravidade === g));
	if (!pior) return { bola: '🟢', texto: 'Operacional' };
	return { critico: { bola: '🔴', texto: 'Falha crítica' }, alto: { bola: '🟠', texto: 'Com falhas' }, medio: { bola: '🟡', texto: 'Operacional, com problemas' }, baixo: { bola: '🟡', texto: 'Operacional, com avisos' } }[pior];
}
export const situacaoGeral = (problemas: readonly Readonly<Ocorrencia>[], site: AuditoriaDoSite | null, silenciados = 0): string => {
	const s = situacaoDe(problemas);
	if (problemas.length) return `${s.bola} ${{ '🔴': 'FALHA CRÍTICA EM ANDAMENTO', '🟠': 'HÁ SISTEMAS COM FALHA', '🟡': 'OPERACIONAL, COM PONTOS DE ATENÇÃO' }[s.bola]}`;
	if (silenciados) return '🟡 OPERACIONAL, COM PROBLEMAS SILENCIADOS PELA EQUIPE';
	if (!auditoriaRecente(site)) return '🟢 BOT OPERACIONAL · ⚪ SITE SEM AUDITORIA RECENTE';
	// Uma auditoria pela metade, bloqueada ou com ressalvas não prova que está tudo certo
	return site!.situacao === 'ok' && site!.completa && !site!.bloqueado ? '🟢 TODOS OS SISTEMAS OPERACIONAIS' : '🟢 BOT OPERACIONAL · 🟡 AUDITORIA DO SITE COM RESSALVAS';
};

export const marcaDoRelatorio = (a: Auditoria) => `Auditoria ${new Date(a.em).toISOString()}`;
export interface Recursos {
	memoriaMB: number;
	limiteMB: number | null;
	ping: number | null;
	/** Resposta média da API do Discord (ms). */
	resposta: number | null;
}
const conta = (n: number | null, um: string) => (n === null ? 'o site não informou' : `${n}${um}`);

export function mensagemDoRelatorio(a: Auditoria, problemas: readonly Readonly<Ocorrencia>[], site: AuditoriaDoSite | null, situacaoDoSite: string, proxima: number | null, r: Recursos, silenciados: readonly Readonly<Ocorrencia>[] = []): MessageCreateOptions {
	const [doSite, doBot] = [problemas.filter((o) => o.origem === 'site'), problemas.filter((o) => o.origem === 'bot')];
	const s = situacaoDe(doSite);
	const b = situacaoDe(doBot);
	const comandos = a.comandos.faltando === null ? `${a.comandos.total} (não consegui confirmar no Discord desta vez)` : `${a.comandos.total - a.comandos.faltando.length} de ${a.comandos.total} registrados no Discord`;
	const recente = auditoriaRecente(site);
	const principais = problemas.slice(0, 8).map((o) => `• ${o.id} · ${NOME_DA_GRAVIDADE[o.gravidade]} · ${escrito(o.area, 60)}: ${escrito(o.problema, 90)}`);
	return mensagem(
		[
			'## 🛡️ OLHO DE DEUS — RELATÓRIO GERAL',
			RISCO,
			'🌐 **SITE**',
			...(site
				? [
						`**Status:** ${recente || doSite.length ? `${s.bola} ${s.texto}` : '⚪ Sem auditoria recente'}`,
						`**Páginas verificadas:** ${conta(site.paginas, '')}`,
						`**Funcionalidades verificadas:** ${conta(site.funcionalidades, '')}`,
						`**Problemas encontrados:** ${doSite.length || conta(site.problemas.total, '')}`,
						`-# Última auditoria do site: ${dataEHora(site.em)}${site.completa ? '' : ' (incompleta)'}${site.bloqueado ? ' · a loja está bloqueando o monitor' : ''}`,
					]
				: ['**Status:** ⚪ Nenhuma auditoria recebida', `-# ${situacaoDoSite}`]),
			'',
			'🤖 **BOT DISCORD**',
			`**Status:** ${b.bola} ${b.texto}`,
			`**Módulos verificados:** ${a.modulos} módulos e ${a.servicos} serviços`,
			`**Comandos verificados:** ${comandos}`,
			`**Comandos e botões usados nesta hora:** ${a.usos}${a.usosComErro ? `, ${a.usosComErro} com erro` : a.usos ? ', nenhum com erro' : ''}`,
			`**Integrações verificadas:** ${a.integracoes.usadas} usadas nesta hora${a.integracoes.comProblema ? `, ${a.integracoes.comProblema} com problema` : ''}`,
			`**Tarefas agendadas:** ${a.tarefas.total}${a.tarefas.comProblema ? `, ${a.tarefas.comProblema} com problema` : ', todas no horário'}`,
			`**Eventos do Discord:** ${a.eventos.total - a.eventos.semOuvinte} de ${a.eventos.total} sendo escutados`,
			`**Recursos:** ${r.memoriaMB} MB de memória${r.limiteMB ? ` de ${r.limiteMB} MB` : ''}${r.ping === null ? '' : ` · latência ${r.ping} ms`}${r.resposta === null ? '' : ` · API do Discord ${r.resposta} ms em média`}`,
			`**Problemas encontrados:** ${doBot.length}`,
			...(principais.length ? ['', '**Problemas abertos**', ...principais, ...(problemas.length > 8 ? [`-# …e mais ${problemas.length - 8}. Veja todos no painel.`] : [])] : []),
			...(silenciados.length ? ['', `🔕 **Marcados como resolvidos, mas continuam:** ${silenciados.slice(0, 8).map((o) => `${o.id} (${escrito(o.area, 60)})`).join(', ')}`] : []),
			...(a.novos.length ? ['', `🆕 **Entrou no monitoramento:** ${escrito(a.novos.join(', '), 300)}`] : []),
			...(a.sairam.length ? [`➖ **Saiu do bot:** ${escrito(a.sairam.join(', '), 300)}`] : []),
			...(a.semConferir.length ? [`⚠️ **Não consegui conferir:** ${escrito(a.semConferir.join(', '), 300)}`] : []),
			RISCO,
			`**Última auditoria:** ${dataEHora(a.em)}`,
			`**Próxima auditoria:** ${proxima ? dataEHora(proxima) : 'não marcada'}`,
			`**Status geral:** ${situacaoGeral(problemas, site, silenciados.length)}`,
			'-# Não executo comandos nem mando mensagens de teste: o uso real e os erros de verdade mostram se eles funcionam.',
			`-# ${marcaDoRelatorio(a)} · horário de Brasília`,
		],
		problemas.length ? COR_DA_GRAVIDADE[GRAVIDADES.find((g) => problemas.some((o) => o.gravidade === g))!] : VERDE,
		[botao(ID_ODD.abrir, 'Abrir o painel', { emoji: '🛡️' })],
	);
}
