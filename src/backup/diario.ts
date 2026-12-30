import fs from 'node:fs';
import path from 'node:path';
import { escrito } from '../logs/registrar';
import type { FalhaDaMensagem } from '../permanentes/restaurar';
import { ARQUIVO_DO_DIARIO, gravar, pastaDoBackup, servidoresComPasta } from './dados';

/** O que fazer na restauração. */
export interface OpcoesDaRestauracao {
	/** Reenviar os feedbacks por webhook (com o nome e a foto de cada cliente). */
	feedbacks: boolean;
	/** Pôr as minhas configurações de lá aqui (com os canais e cargos novos). */
	config: boolean;
	/** O nome, o ícone e as configurações gerais do servidor. */
	servidor: boolean;
	/** Num servidor novo: apagar os canais que o Discord cria sozinho ("geral", "Geral"). */
	limparPadrao: boolean;
	/** Canal que não pode ser apagado (de onde pediram a restauração). */
	manter?: string | null;
	/** No mesmo servidor: só estes canais e cargos (os IDs de hoje, ou os que eles tinham). */
	so?: string[];
	/** Os anúncios que alguém apagou à mão também voltam (os painéis voltam sempre que alguém pede a restauração). */
	anunciosApagados?: boolean;
	/** No mesmo servidor: o que existe e mudou também volta a ser como no backup. */
	alterados?: boolean;
	/** O bot recuperou sozinho: não mexe em nada além do que sumiu. */
	sozinho?: boolean;
	/**
	 * Num servidor que já está montado (o reserva da migração; `restaurarBackup` liga sozinho): o que tem o mesmo nome é
	 * o mesmo, e só o que falta é criado. Sem `config`, vai só o essencial para atender quem chegar, e só onde ele ainda
	 * não tem nada.
	 */
	completar?: boolean;
}

export interface RelatorioDaRestauracao {
	cargos: number;
	/** Os canais criados, com as categorias. */
	canais: number;
	categorias: number;
	feedbacks: number;
	/** Anúncios, comunicados e posts publicados de novo (src/permanentes). */
	mensagens: number;
	/** Painéis refeitos, com os botões e os menus que respondem a quem toca. */
	paineis: number;
	componentes: number;
	/** As mensagens que não voltaram, ou voltaram faltando algo. */
	falhas: FalhaDaMensagem[];
	mensagensDePedidos: number;
	/** Painéis de ticket enviados de novo (e tickets abertos refeitos). */
	paineisDeTicket: number;
	/** Painéis de verificação (0 nos relatórios de antes do Auth). */
	paineisDoAuth: number;
	/** A Loja de Pontos veio do servidor antigo (ou teve os canais e cargos trocados pelos novos). */
	lojaDePontos: boolean;
	config: boolean;
	/** Canais que já tinham sido criados de novo (à mão, ou antes de uma queda): usei esses, sem duplicar. */
	adotados: number;
	/** Canais que voltaram para a categoria ou para a posição de antes. */
	reposicionados: number;
	/** Canais, cargos e configurações que existiam e voltaram a ser como no backup. */
	alterados: number;
	/** Tipos de registro (log) que voltaram a ter canal. */
	logs: number;
	/** Webhooks criados de novo: o endereço deles é outro. */
	webhooks: string[];
	/** Os nomes do que foi criado. */
	criados: string[];
	/** A conferência do fim: o que continua diferente do backup. null = ainda não conferi. */
	problemas: string[] | null;
	/** O que não deu certo (já explicado). */
	avisos: string[];
}
export const relatorioVazio = (): RelatorioDaRestauracao => ({
	cargos: 0, canais: 0, categorias: 0, feedbacks: 0, mensagens: 0, paineis: 0, componentes: 0, falhas: [], mensagensDePedidos: 0, paineisDeTicket: 0, paineisDoAuth: 0, lojaDePontos: false, config: false,
	adotados: 0, reposicionados: 0, alterados: 0, logs: 0, webhooks: [], criados: [], problemas: null, avisos: [],
});

/** Tudo o que não deu certo. */
export const contarFalhas = (r: RelatorioDaRestauracao): number => r.falhas.length + r.avisos.length + (r.problemas?.length ?? 0);
/** Uma linha por mensagem: o canal, qual é e o motivo. Os nomes já vêm sem formatação. */
export const falhasEmTexto = (falhas: readonly FalhaDaMensagem[], max: number): string | null =>
	falhas.length ? [...falhas.slice(0, max).map((f) => `#${escrito(f.canal)} · ${escrito(f.mensagem)}: ${f.motivo}`), ...(falhas.length > max ? [`e mais ${falhas.length - max}`] : [])].join('\n') : null;

/**
 * O diário de uma restauração que está acontecendo: cada canal criado é anotado na hora. Se o bot cair no meio, ele
 * continua daqui, sem criar nada duas vezes. Quando termina, sobra o relatório.
 */
export interface Diario {
	em: number;
	por: string | null;
	/** O servidor do backup, e a versão dele. */
	origem: string;
	versao: number | null;
	backupDe: number;
	nome: string;
	opcoes: OpcoesDaRestauracao;
	tentativas: number;
	/** As etapas que já terminaram. */
	feitas: string[];
	/** ID no backup → ID aqui. */
	mapa: [string, string][];
	/** Os IDs que já tinham sido trocados antes de começar. */
	trocados: [string, string][];
	/** Feedback do backup → a mensagem reenviada. */
	feedbacks: [string, string][];
	relatorio: RelatorioDaRestauracao;
}

const arquivo = (guildId: string) => path.join(pastaDoBackup(guildId), ARQUIVO_DO_DIARIO);
export const salvarDiario = (guildId: string, d: Diario) => gravar(arquivo(guildId), JSON.stringify(d));
export const apagarDiario = (guildId: string) => fs.rmSync(arquivo(guildId), { force: true });
export function lerDiario(guildId: string): Diario | null {
	try {
		const d = JSON.parse(fs.readFileSync(arquivo(guildId), 'utf8')) as Diario;
		return { ...d, relatorio: { ...relatorioVazio(), ...d.relatorio } };
	} catch {
		return null;
	}
}
export const servidoresComDiario = (): string[] => servidoresComPasta().filter((id) => fs.existsSync(arquivo(id)));

/** O relatório de uma restauração que terminou (ou que parou de vez). */
export interface RelatorioGuardado extends RelatorioDaRestauracao {
	em: number;
	ate: number;
	por: string | null;
	sozinho: boolean;
	/** O servidor do backup. */
	nome: string;
	versao: number | null;
	tentativas: number;
	terminou: boolean;
}
const MAX_RELATORIOS = 100;
const arquivoDosRelatorios = (guildId: string) => path.join(pastaDoBackup(guildId), 'relatorios.json');
/** Do mais novo para o mais antigo. */
export function lerRelatorios(guildId: string): RelatorioGuardado[] {
	try {
		// Os de antes não falavam das mensagens
		return (JSON.parse(fs.readFileSync(arquivoDosRelatorios(guildId), 'utf8')) as RelatorioGuardado[]).map((r) => ({ ...relatorioVazio(), ...r }));
	} catch {
		return [];
	}
}
export const guardarRelatorio = (guildId: string, r: RelatorioGuardado) => gravar(arquivoDosRelatorios(guildId), JSON.stringify([r, ...lerRelatorios(guildId)].slice(0, MAX_RELATORIOS)));
