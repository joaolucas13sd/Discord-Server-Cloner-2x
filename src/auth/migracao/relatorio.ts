import { icone } from '../../emojis';
import { escrito } from '../../logs/registrar';
import { plural, quantoTempo, segundos } from '../../util/texto';
import { dataDaCelula, planilha } from '../planilha';
import { nomeDeTeste } from './correio';
import { contarNotificadas, contarPessoas, listarPessoas, motivosDasFalhas, type Migracao, type SituacaoDaPessoa } from './dados';

/** Os números e as listas de uma migração (ou simulação). */

export interface Numeros {
	/** Contas verificadas quando a migração começou. */
	elegiveis: number;
	/** Quem autorizou: todos os que entraram na fila. */
	autorizados: number;
	notificacoes: number;
	/** No servidor reserva, contando quem já estava lá. */
	entradas: number;
	jaEstavam: number;
	naFila: number;
	comConvite: number;
	semEntrega: number;
	pendencias: number;
	revogadas: number;
	banidas: number;
	/** De quem ainda podia entrar, quantos por cento chegaram (null = não sobrou ninguém). */
	taxa: number | null;
}
export function numerosDe(m: Pick<Migracao, 'id' | 'elegiveis'>): Numeros {
	const n = contarPessoas(m.id);
	const autorizados = Object.values(n).reduce((a, b) => a + b, 0);
	const entradas = n.entrou + n.ja_estava;
	const [naFila, comConvite, semEntrega] = [n.pendente + n.enviando, n.notificada, n.dm_fechada + n.sem_servidor + n.falhou];
	const contam = autorizados - n.revogou - n.banida;
	return { elegiveis: Math.max(m.elegiveis, autorizados), autorizados, notificacoes: contarNotificadas(m.id), entradas, jaEstavam: n.ja_estava, naFila, comConvite, semEntrega, pendencias: naFila + comConvite + semEntrega, revogadas: n.revogou, banidas: n.banida, taxa: contam ? Math.floor((entradas / contam) * 100) : null };
}

const BARRA = 16;
export const barra = (porcento: number): string => `\`${'█'.repeat(Math.round((porcento / 100) * BARRA)).padEnd(BARRA, '░')}\` ${porcento}%`;

const COMO: Record<Migracao['situacao'], string> = { andando: 'em andamento', pausada: 'pausada', concluida: 'concluída', cancelada: 'cancelada' };
export const situacaoDa = (m: Migracao): string => COMO[m.situacao];
/** Nunca deixa uma simulação parecer uma migração de verdade. */
export const tituloDa = (m: Migracao): string => (m.cenario ? `SIMULAÇÃO ${m.id}` : `Migração ${m.id}`);

export function linhasDoRelatorio(m: Migracao, nomes: { principal: string; reserva: string }): string[] {
	const n = numerosDe(m);
	const motivos = motivosDasFalhas(m.id);
	return [
		`${icone('calendario')} **Começou** · <t:${segundos(m.inicio)}:f>, ${m.por ? `por <@${m.por}>` : 'pela recuperação automática'}${m.fim ? ` · ${COMO[m.situacao]} depois de ${quantoTempo(m.fim - m.inicio)}` : ` · ${COMO[m.situacao]}`}`,
		`${icone('info')} **Motivo** · ${escrito(m.motivo, 300)}`,
		`${icone('setas')} **De** ${escrito(nomes.principal, 80)} **para** ${escrito(nomes.reserva, 80)}`,
		'',
		`${icone('usuarios')} **Elegíveis** · ${plural(n.elegiveis, 'conta verificada', 'contas verificadas')} quando começou`,
		`${icone('sucesso')} **Autorizados** · ${n.autorizados}`,
		`${icone('enviar')} **Notificações entregues** · ${n.notificacoes}`,
		`${icone('entrada')} **Entradas confirmadas** · ${n.entradas}${n.jaEstavam ? ` (${n.jaEstavam} já ${n.jaEstavam === 1 ? 'estava' : 'estavam'} lá)` : ''}`,
		`${icone('ampulheta')} **Pendências** · ${n.pendencias}${n.pendencias ? ` (${[n.naFila && `${n.naFila} na fila`, n.comConvite && `${n.comConvite} com o convite na mão`, n.semEntrega && `${n.semEntrega} sem entrega`].filter(Boolean).join(' · ')})` : ''}`,
		`${icone('sem_link')} **Autorizações revogadas** · ${n.revogadas}`,
		...(n.banidas ? [`${icone('martelo')} **Banidas do servidor principal** · ${n.banidas}: não recebem o convite`] : []),
		`${icone('grafico')} **Conclusão** · ${n.taxa === null ? 'ninguém para contar' : barra(n.taxa)}`,
		...(motivos.length ? ['', '### Por que não chegou', ...motivos.map((x) => `• ${escrito(x.motivo, 160)}: ${x.n}`)] : []),
	];
}

export const NOMES_DA_SITUACAO: Record<SituacaoDaPessoa, string> = {
	pendente: 'Na fila',
	enviando: 'Enviando agora',
	notificada: 'Com o convite na mão',
	dm_fechada: 'DM fechada',
	sem_servidor: 'Sem servidor em comum',
	falhou: 'Não entregue',
	entrou: 'Entrou',
	ja_estava: 'Já estava lá',
	revogou: 'Revogou a autorização',
	banida: 'Banida do servidor principal',
};
export const TODAS = Object.keys(NOMES_DA_SITUACAO) as SituacaoDaPessoa[];

export function planilhaDaMigracao(m: Migracao, situacoes: readonly SituacaoDaPessoa[] = TODAS) {
	const pessoas = listarPessoas(m.id, situacoes, 0, 100_000).itens;
	return planilha(
		['Discord', 'Usuário', 'Nome', 'Situação', 'Convite entregue em', 'Entrou em', 'Tentativas', 'Observação'],
		pessoas.map((p) => [nomeDeTeste(p.pessoa) ?? `<@${p.pessoa}>`, p.nome ?? '', p.apelido ?? '', NOMES_DA_SITUACAO[p.situacao], dataDaCelula(p.notificada_em), dataDaCelula(p.entrou_em), String(p.tentativas), p.motivo ?? '']),
	);
}
