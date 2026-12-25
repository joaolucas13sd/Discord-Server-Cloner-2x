import { ButtonStyle } from 'discord.js';
import { icone, type NomeIcone } from '../../emojis';
import { escrito } from '../../logs/registrar';
import { caber, plural, quantoTempo, segundos, voltarPara } from '../../util/texto';
import { botao, container, emCodigo, linha, lista, maiuscula, opcao, painel, separador, texto, type Painel } from '../../util/ui';
import { dataDaCelula, planilha, respostaComPlanilha, type Planilha } from '../planilha';
import { ir, nomeDoPrincipal, nomeDoReserva, registrar, type Clique, type Quem } from './comum';
import { nomeDeTeste } from './correio';
import {
	NAO_CHEGOU,
	contarAutorizacoes,
	contarBanidas,
	contarPessoas,
	listarAutorizacoes,
	listarIncidentes,
	listarMigracoes,
	listarPessoas,
	migracaoAberta,
	migracaoDe,
	ultimaMigracao,
	type ComoFoiBanida,
	type FiltroDeAutorizacao,
	type Migracao,
	type PessoaNaLista,
	type SituacaoDaPessoa,
} from './dados';
import { ID_MIG } from './ids';
import { NOMES_DA_SITUACAO, linhasDoRelatorio, numerosDe, planilhaDaMigracao, situacaoDa, tituloDa } from './relatorio';

/** As telas que só mostram: quem autorizou, quem já migrou, o relatório de cada migração e o histórico. */

const POR_PAGINA = 10;
const quando = (em: number, como = 'R') => `<t:${segundos(em)}:${como}>`;

// ---------- As pessoas ----------

type Lista = 'autorizou' | 'recusou' | 'revogou' | 'sem_resposta' | 'banida' | 'chegou' | 'convidado' | 'fila' | 'sem_entrega' | 'saiu';
type UmaLista = { nome: string; emoji: NomeIcone; vazio: string } & ({ filtro: FiltroDeAutorizacao } | { situacoes: readonly SituacaoDaPessoa[] });
/** As primeiras são das autorizações; as outras, de uma migração. */
const LISTAS: Record<Lista, UmaLista> = {
	autorizou: { nome: 'Autorizaram', emoji: 'sucesso', filtro: 'aceita', vazio: 'Ninguém autorizou ainda.' },
	recusou: { nome: 'Não autorizaram', emoji: 'proibido', filtro: 'recusada', vazio: 'Ninguém respondeu que não.' },
	revogou: { nome: 'Revogaram a autorização', emoji: 'sem_link', filtro: 'revogada', vazio: 'Ninguém mudou de ideia.' },
	sem_resposta: { nome: 'Ainda não responderam', emoji: 'info', filtro: 'semResposta', vazio: 'Todas as contas verificadas já responderam.' },
	banida: { nome: 'Banidas do principal', emoji: 'martelo', filtro: 'banida', vazio: 'Ninguém que autorizou foi banido do servidor principal.' },
	chegou: { nome: 'Já migraram', emoji: 'entrada', situacoes: ['entrou', 'ja_estava'], vazio: 'Ninguém entrou no servidor reserva ainda.' },
	convidado: { nome: 'Com o convite na mão', emoji: 'email', situacoes: ['notificada'], vazio: 'Ninguém está com um convite que ainda não usou.' },
	fila: { nome: 'Na fila', emoji: 'ampulheta', situacoes: ['pendente', 'enviando'], vazio: 'A fila está vazia.' },
	sem_entrega: { nome: 'Sem entrega', emoji: 'aviso', situacoes: NAO_CHEGOU, vazio: 'Nenhuma falha de entrega.' },
	saiu: { nome: 'Saíram da migração', emoji: 'sem_link', situacoes: ['revogou', 'banida'], vazio: 'Ninguém revogou nem foi banido durante esta migração.' },
};
const COMO_FOI_BANIDA: Record<ComoFoiBanida, string> = {
	banida: 'fica sem o convite',
	mantida: 'fica sem o convite: a equipe decidiu',
	em_massa: 'junto com muita gente: recebe o convite até a equipe decidir',
	liberada: 'recebe o convite: a equipe liberou',
};
export const lerLista = (v: string | undefined): Lista => (v && Object.hasOwn(LISTAS, v) ? (v as Lista) : 'autorizou');

/** Uma migração deste servidor (null = não é dele, ou não existe). */
export const migracaoDaqui = (o: Quem, id: string): Migracao | null => {
	const m = /^\d{1,15}$/.test(id) ? migracaoDe(Number(id)) : null;
	return m?.guild === o.principal ? m : null;
};
const deAgora = (o: Quem) => migracaoAberta(o.principal) ?? ultimaMigracao(o.principal);

const nomeNaLista = (p: Pick<PessoaNaLista, 'pessoa' | 'nome' | 'apelido'>): string => {
	const teste = nomeDeTeste(p.pessoa);
	return teste ? `**${teste}**` : `**${escrito(p.apelido ?? p.nome ?? 'conta apagada', 40)}** ${p.nome ? `${emCodigo(`@${p.nome}`, 42)} · ` : ''}<@${p.pessoa}>`;
};

interface Pagina {
	linhas: string[];
	total: number;
	pagina: number;
	paginas: number;
}
function paginaDa(o: Quem, qual: Lista, pagina: number, m: Migracao | null): Pagina {
	const l = LISTAS[qual];
	if ('filtro' in l) {
		const r = listarAutorizacoes(o.principal, l.filtro, pagina, POR_PAGINA);
		return { ...r, linhas: r.itens.map((p) => `${icone(l.emoji)} ${nomeNaLista(p)}${p.em === null ? '' : ` · ${quando(p.em, 'f')}`}${p.como ? `\n-# ${maiuscula(COMO_FOI_BANIDA[p.como])}` : ''}`) };
	}
	if (!m) return { linhas: [], total: 0, pagina: 0, paginas: 1 };
	const r = listarPessoas(m.id, l.situacoes, pagina, POR_PAGINA);
	return {
		...r,
		linhas: r.itens.map((p) => {
			const como =
				p.situacao === 'entrou'
					? `entrou ${quando(p.entrou_em ?? p.em, 'f')}`
					: p.situacao === 'ja_estava'
						? 'já estava lá'
						: p.situacao === 'notificada'
							? `recebeu ${quando(p.notificada_em ?? p.em)}${p.convite_ate === null ? '' : p.convite_ate > Date.now() ? ` · vale até ${quando(p.convite_ate, 'D')}` : ' · o convite venceu'}`
							: p.situacao === 'pendente'
								? p.motivo
									? `${escrito(p.motivo, 120)} · tento de novo ${quando(Math.max(p.tentar_em, Date.now()))}`
									: 'esperando a vez'
								: p.situacao === 'enviando'
									? 'enviando agora'
									: escrito(p.motivo ?? NOMES_DA_SITUACAO[p.situacao].toLowerCase(), 160);
			return `${icone(l.emoji)} ${nomeNaLista(p)}\n-# ${maiuscula(como)}`;
		}),
	};
}

/** `id`: a migração de onde a pessoa veio ('0' = pelo painel: a de agora, ou a última). */
export function telaPessoas(o: Quem, qual: Lista, pagina: number, id: string, aviso?: string): Painel {
	const escolhida = migracaoDaqui(o, id);
	const m = escolhida ?? deAgora(o);
	const de = escolhida ? String(escolhida.id) : '0';
	// Numa simulação, as listas de autorização seriam de pessoas de verdade: não misturo
	const quais = (Object.keys(LISTAS) as Lista[]).filter((x) => ('filtro' in LISTAS[x] ? !escolhida?.cenario : !!m && (x !== 'saiu' || !!escolhida)));
	const atual = quais.includes(qual) ? qual : quais[0];
	const r = paginaDa(o, atual, pagina, m);
	const a = contarAutorizacoes(o.principal);
	const n = m ? contarPessoas(m.id) : null;
	const quantos = (x: Lista) => {
		const l = LISTAS[x];
		return 'filtro' in l ? a[l.filtro] : l.situacoes.reduce((s, k) => s + (n?.[k] ?? 0), 0);
	};
	const l = LISTAS[atual];
	const banidas = atual === 'banida' ? contarBanidas(o.principal) : { sem: 0, com: 0 };
	return painel(
		container([
			texto([`## ${icone('usuarios')} Pessoas${escolhida ? ` · ${tituloDa(escolhida)}` : ''}`, `-# ${l.nome}: ${r.total.toLocaleString('pt-BR')}${r.paginas > 1 ? ` · página ${r.pagina + 1} de ${r.paginas}` : ''}${'filtro' in l ? ` · ${plural(a.elegiveis, 'conta verificada', 'contas verificadas')} no total` : m && !escolhida ? ` · ${tituloDa(m)}` : ''}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(r.linhas.length ? caber(r.linhas, 3000).join('\n') : l.vazio),
			separador(),
			linha(lista(ir(ID_MIG.lista, o, de), ...quais.map((x) => opcao(x, `${LISTAS[x].nome} (${quantos(x).toLocaleString('pt-BR')})`, { emoji: icone(LISTAS[x].emoji), padrao: x === atual })))),
			linha(
				botao(ir(ID_MIG.pessoas, o, atual, r.pagina - 1, de), 'Anterior', { emoji: icone('voltar'), desativado: r.pagina <= 0 }),
				botao(ir(ID_MIG.pessoas, o, atual, r.pagina + 1, de), 'Próxima', { emoji: icone('seta_direita'), desativado: r.pagina >= r.paginas - 1 }),
				botao(ir(ID_MIG.exportar, o, atual, de), 'Exportar', { emoji: icone('arquivo'), desativado: !r.total }),
			),
			...(banidas.sem || banidas.com
				? [
						linha(
							...(banidas.sem ? [botao(ir(ID_MIG.banidas, o, 'liberar'), 'Liberar o convite', { emoji: icone('cadeado_aberto'), desativado: o.nivel < 2 })] : []),
							...(banidas.com ? [botao(ir(ID_MIG.banidas, o, 'manter'), 'Deixar sem convite', { estilo: ButtonStyle.Danger, emoji: icone('martelo'), desativado: o.nivel < 2 })] : []),
						),
						texto('-# Vale para todas desta lista. Para uma pessoa só, tire o banimento dela no servidor principal.'),
					]
				: []),
		]),
		linha(voltarPara(escolhida ? ir(ID_MIG.relatorio, o, escolhida.id) : ir(ID_MIG.inicio, o))),
	);
}

const RESPOSTAS: Record<FiltroDeAutorizacao, string> = { aceita: 'Autorizou', recusada: 'Não autorizou', revogada: 'Revogou', semResposta: 'Ainda não respondeu', banida: 'Autorizou, e foi banida do servidor principal' };
function planilhaDasAutorizacoes(guildId: string, filtro: FiltroDeAutorizacao): Planilha {
	const { itens } = listarAutorizacoes(guildId, filtro, 0, 100_000);
	return planilha(
		['Discord', 'Usuário', 'Nome', 'Resposta', 'Quando'],
		itens.map((p) => [`<@${p.pessoa}>`, p.nome ?? '', p.apelido ?? '', RESPOSTAS[filtro], dataDaCelula(p.em)]),
	);
}

/** O arquivo com uma das listas ou, pelo relatório, com todo mundo da migração. */
export async function exportar(i: Clique, o: Quem, qual: string, id: string): Promise<void> {
	const escolhida = migracaoDaqui(o, id);
	const m = escolhida ?? deAgora(o);
	const l = Object.hasOwn(LISTAS, qual) ? LISTAS[qual as Lista] : null;
	const p = l && 'filtro' in l ? planilhaDasAutorizacoes(o.principal, l.filtro) : m && planilhaDaMigracao(m, l && 'situacoes' in l ? l.situacoes : undefined);
	if (!p) return;
	const nome = l && 'filtro' in l ? l.nome : `${tituloDa(m!)}${l ? `: ${l.nome.toLowerCase()}` : ''}`;
	registrar(o.client, o.principal, 'admin', { por: o.pessoa, detalhe: `exportou uma lista da migração (${nome}, ${plural(p.linhas, 'linha', 'linhas')})` });
	await i.reply(respostaComPlanilha({ ...p, titulo: nome, linha: `${plural(p.linhas, 'pessoa', 'pessoas')}.`, arquivo: m && !(l && 'filtro' in l) ? `migracao-${m.id}` : 'autorizacoes' }));
}

// ---------- O relatório ----------

/** Pausar, continuar, encerrar e cancelar: iguais no começo do painel e no relatório, e também para uma simulação. */
export function controles(o: Quem, m: Migracao, atualizar: string) {
	const semPoder = !m.cenario && o.nivel < 2;
	const parada = m.situacao === 'pausada';
	return linha(
		botao(ir(parada ? ID_MIG.retomar : ID_MIG.pausar, o, m.id), parada ? 'Retomar' : 'Pausar', { estilo: parada ? ButtonStyle.Success : ButtonStyle.Primary, emoji: icone(parada ? 'play' : 'pausar'), desativado: semPoder }),
		botao(ir(ID_MIG.encerrar, o, m.id), 'Encerrar', { emoji: icone('check'), desativado: semPoder }),
		botao(ir(ID_MIG.cancelar, o, m.id), 'Cancelar', { estilo: ButtonStyle.Danger, emoji: icone('fechar'), desativado: semPoder }),
		botao(atualizar, 'Atualizar', { emoji: icone('repetir') }),
	);
}
const aberta = (m: Migracao) => m.situacao === 'andando' || m.situacao === 'pausada';

/** null = ainda não houve nenhuma. */
export function telaRelatorio(o: Quem, id: string, aviso?: string): Painel {
	const m = migracaoDaqui(o, id) ?? deAgora(o);
	const voltar = voltarPara(ir(ID_MIG.inicio, o));
	if (!m) return painel(container([texto([`## ${icone('grafico')} Relatório da migração`, ...(aviso ? [aviso] : []), 'Ainda não houve nenhuma migração. Faça uma **simulação** para ver como o relatório fica.'].join('\n'))]), linha(voltar));
	const n = numerosDe(m);
	return painel(
		container([
			texto([`## ${icone(m.cenario ? 'teste' : 'raid')} ${tituloDa(m)}`, ...(m.cenario ? ['-# Nenhum convite foi criado, e nenhuma mensagem saiu: é o mesmo motor, com respostas de mentira.'] : []), ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(caber(linhasDoRelatorio(m, { principal: nomeDoPrincipal(o.client, o.principal), reserva: m.cenario ? 'servidor reserva (simulação)' : nomeDoReserva(o.client, m.reserva) }), 3300).join('\n')),
			...(m.espera && aberta(m) ? [texto(`${icone(m.situacao === 'pausada' ? 'aviso' : 'ampulheta')} **${m.situacao === 'pausada' ? 'Parei sozinho' : 'Esperando'}** · ${escrito(m.espera, 300)}`)] : []),
			separador(),
			...(aberta(m) ? [controles(o, m, ir(ID_MIG.relatorio, o, m.id))] : []),
			linha(
				botao(ir(ID_MIG.pessoas, o, 'chegou', 0, m.id), 'Pessoas', { emoji: icone('usuarios') }),
				botao(ir(ID_MIG.exportar, o, 'tudo', m.id), 'Exportar', { emoji: icone('arquivo') }),
				...(n.semEntrega && aberta(m) ? [botao(ir(ID_MIG.repetir, o, m.id), 'Tentar de novo quem não recebeu', { estilo: ButtonStyle.Success, emoji: icone('repetir'), desativado: !m.cenario && o.nivel < 2 })] : []),
			),
		]),
		linha(voltar, botao(ir(ID_MIG.historico, o, 0), 'Histórico', { emoji: icone('historico') })),
	);
}

// ---------- O histórico ----------

export function telaHistorico(o: Quem, pagina: number): Painel {
	const r = listarMigracoes(o.principal, pagina);
	const quedas = r.pagina ? [] : listarIncidentes(o.principal);
	const linhas = r.itens.map((m) => {
		const n = numerosDe(m);
		return `${icone(m.cenario ? 'teste' : m.situacao === 'cancelada' ? 'fechar' : 'raid')} **${tituloDa(m)}** · ${situacaoDa(m)} · ${quando(m.inicio, 'f')}\n-# ${n.entradas} de ${plural(n.autorizados, 'pessoa entrou', 'pessoas entraram')}${n.taxa === null ? '' : ` (${n.taxa}%)`} · ${escrito(m.motivo, 120)}`;
	});
	return painel(
		container([
			texto(`## ${icone('historico')} Histórico de migrações\n-# ${plural(r.total, 'migração ou simulação', 'migrações e simulações')}${r.paginas > 1 ? ` · página ${r.pagina + 1} de ${r.paginas}` : ''} · guardo as migrações por 1 ano, e as simulações por 30 dias`),
			separador(),
			texto(linhas.length ? caber(linhas, 2600).join('\n') : 'Nenhuma migração até hoje.'),
			...(quedas.length
				? [
						texto(
							[
								'### Quedas do servidor principal',
								...quedas.map((q) => `${icone(q.fim === null ? 'aviso' : 'sucesso')} ${quando(q.inicio, 'f')} · ${q.tipo === 'removido' ? 'eu não estava mais nele' : 'indisponível no Discord'} · ${q.fim === null ? 'ainda não voltou' : `voltou depois de ${quantoTempo(q.fim - q.inicio)}`}${q.sozinho ? ' · comecei a migração sozinho' : ''}`),
							].join('\n'),
						),
					]
				: []),
			separador(),
			...(r.itens.length ? [linha(lista(ir(ID_MIG.ver, o), ...r.itens.map((m) => opcao(String(m.id), `${tituloDa(m)} · ${dataDaCelula(m.inicio)}`, { emoji: icone(m.cenario ? 'teste' : 'raid'), descricao: situacaoDa(m) }))).setPlaceholder('Abrir um relatório'))] : []),
			linha(
				botao(ir(ID_MIG.historico, o, r.pagina - 1), 'Anterior', { emoji: icone('voltar'), desativado: r.pagina <= 0 }),
				botao(ir(ID_MIG.historico, o, r.pagina + 1), 'Próxima', { emoji: icone('seta_direita'), desativado: r.pagina >= r.paginas - 1 }),
			),
		]),
		linha(voltarPara(ir(ID_MIG.inicio, o))),
	);
}
