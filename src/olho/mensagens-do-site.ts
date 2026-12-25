import type { MessageCreateOptions } from 'discord.js';
import { escrito } from '../logs/registrar';
import { segundos } from '../util/texto';
import { botao, emCodigo } from '../util/ui';
import type { AuditoriaDoSite, ProblemaDoSite } from './dados';
import { ID_ODD } from './ids';
import { BOLA, COR_DA_GRAVIDADE, NOME_DA_GRAVIDADE, VERDE, duracao, mensagem } from './mensagens';

/** O que o site avisa, no formato que ele definiu (docs/olho-de-deus-site.md). Todo texto dele é dado: sai escapado e cortado. */

const quando = (em: number) => `<t:${segundos(em)}:F>`;
/** Só esta publicação tem este texto: é por ele que sei que ela já saiu. */
export const marcaDoAviso = (id: string) => `aviso ${id.slice(-16)}`;
const historico = (ocorrencia: string | null) => (ocorrencia ? [botao(`${ID_ODD.ver}:${ocorrencia}`, 'Histórico', { emoji: '📜' })] : []);
interface Contexto {
	marca: string;
	/** O ID da ocorrência na central. */
	ocorrencia: string | null;
}
const rodape = ({ marca, ocorrencia }: Contexto) => `-# ${ocorrencia ? `${ocorrencia} · ` : ''}Olho de Deus do site · ${marca}`;

export function problemaDoSite(p: Readonly<ProblemaDoSite>, c: Contexto): MessageCreateOptions {
	const fim = p.resolvidoEm;
	return mensagem(
		[
			fim ? '## ✅ OLHO DE DEUS — PROBLEMA RESOLVIDO' : `## ${BOLA[p.gravidade]} OLHO DE DEUS — PROBLEMA ${NOME_DA_GRAVIDADE[p.gravidade]}`,
			`**${escrito(p.titulo, 200)}**`,
			`**Área:** ${escrito(p.area, 100)}${p.alvo ? ` · **Página ou função:** ${escrito(p.alvo, 100)}` : ''}`,
			`**Tipo:** ${emCodigo(p.tipo, 60)}${p.codigo ? ` · **Código:** ${emCodigo(p.codigo, 60)}` : ''}`,
			...(p.pagina ? [`**Endereço:** <${p.pagina}>`] : []),
			...(p.descricao ? [`**Descrição:** ${escrito(p.descricao, 700)}`] : []),
			...(p.evidencias.length ? [`**Evidências:**\n${p.evidencias.map((x) => `• ${escrito(x.nome, 60)}: ${escrito(x.valor, 160)}`).join('\n')}`] : []),
			...(p.causa ? [`**Possível causa:** ${escrito(p.causa, 400)}`] : []),
			...(p.sugestao ? [`**Sugestão de correção:** ${escrito(p.sugestao, 400)}`] : []),
			`**Data e hora:** ${quando(p.abertoEm)}`,
			...(p.reaberturas ? [`🔁 Já tinha sido resolvido e voltou (${p.reaberturas} ${p.reaberturas === 1 ? 'vez' : 'vezes'}).`] : []),
			fim ? `**Status:** 🟢 Resolvido em ${quando(fim)}` : '**Status:** 🔴 Aberto',
			rodape(c),
		],
		fim ? VERDE : COR_DA_GRAVIDADE[p.gravidade],
		historico(c.ocorrencia),
	);
}

/** O mesmo problema ficou mais grave. A mensagem dele também é editada. */
export const pioraDoSite = (p: Readonly<ProblemaDoSite>, c: Contexto): MessageCreateOptions =>
	mensagem(
		[`${BOLA[p.gravidade]} **OLHO DE DEUS — O PROBLEMA FICOU MAIS GRAVE**`, `**${escrito(p.titulo, 200)}** · ${p.anterior ? `de ${NOME_DA_GRAVIDADE[p.anterior]} para ` : 'agora é '}${NOME_DA_GRAVIDADE[p.gravidade]}`, rodape(c)],
		COR_DA_GRAVIDADE[p.gravidade],
		historico(c.ocorrencia),
	);

export const voltaDoSite = (p: Readonly<ProblemaDoSite>, c: Contexto, por: string | null): MessageCreateOptions =>
	mensagem(
		[
			'## ✅ OLHO DE DEUS — PROBLEMA RESOLVIDO',
			`**${escrito(p.titulo, 200)}**${p.duracao === null ? '' : ` · durou ${duracao(p.duracao)}`}`,
			`**Área:** ${escrito(p.area, 100)}`,
			`**Resolvido em:** ${quando(p.resolvidoEm!)}`,
			...(por ? [`-# Marcado como resolvido por ${escrito(por, 40)}. O site ainda não confirmou.`] : []),
			rodape(c),
		],
		VERDE,
		historico(c.ocorrencia),
	);

export const SITUACAO_DO_SITE: Record<AuditoriaDoSite['situacao'], { texto: string; cor: number }> = {
	ok: { texto: '🟢 TUDO CERTO', cor: VERDE },
	atencao: { texto: '🟡 ATENÇÃO', cor: COR_DA_GRAVIDADE.medio },
	alerta: { texto: '🟠 PROBLEMA IMPORTANTE', cor: COR_DA_GRAVIDADE.alto },
	critico: { texto: '🔴 CRÍTICO', cor: COR_DA_GRAVIDADE.critico },
};
const n = (v: number | null) => v ?? 'o site não informou';

export function relatorioDoSite(a: Readonly<AuditoriaDoSite>, marca: string): MessageCreateOptions {
	const s = SITUACAO_DO_SITE[a.situacao];
	return mensagem(
		[
			`## 🛡️ OLHO DE DEUS — ${a.completa ? 'AUDITORIA CONCLUÍDA' : 'AUDITORIA INCOMPLETA'}`,
			'**Sistema:** Site Rei Dos Nitros',
			`**Páginas verificadas:** ${n(a.paginas)} · **Funcionalidades verificadas:** ${n(a.funcionalidades)}`,
			`**Problemas encontrados:** ${n(a.problemas.total)}`,
			`**Críticos:** ${n(a.problemas.critico)} · **Altos:** ${n(a.problemas.alto)} · **Médios:** ${n(a.problemas.medio)} · **Baixos:** ${n(a.problemas.baixo)}`,
			...(a.completa ? [] : [`⚠️ Auditoria incompleta${a.pulados ? `: ${a.pulados} ${a.pulados === 1 ? 'verificação pulada' : 'verificações puladas'}` : ''}`]),
			...(a.bloqueado ? ['⛔ A loja está bloqueando o monitor'] : []),
			`**Status geral:** ${s.texto}`,
			`**Terminou em:** ${quando(a.em)}`,
			`-# Olho de Deus do site · ${marca}`,
		],
		s.cor,
	);
}
