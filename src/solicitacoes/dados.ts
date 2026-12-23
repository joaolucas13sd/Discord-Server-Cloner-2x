import type { Guild, GuildMember } from 'discord.js';
import { lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import type { CompraNaLista } from '../identificacao/dados';
import { MAX_DOS_TERMOS, lerTermosDoSite, secoesDosTermos, type Secao } from '../loja/termos';
import { temaConectado } from '../loja/tema';
import { ehAdminDoBot, podeUsar } from '../permissoes';
import { cifrar, decifrar } from '../util/cofre';

/**
 * O que os reembolsos e as garantias guardam: a configuração, os termos que a IA consulta e cada solicitação.
 * A chave Pix fica cifrada e é apagada quando a solicitação termina; daí em diante só sobra ela mascarada.
 */

export const MODULO_SOLICITACOES = 'solicitacoes';
/** As solicitações têm dados de clientes daqui: não vão para outro servidor no backup. */
export const MODULO_CASOS = 'solicitacoes_casos';
const MODULO_TERMOS = 'solicitacoes_termos';

export type TipoDeSolicitacao = 'reembolso' | 'garantia';
export const NOME_DO_TIPO: Record<TipoDeSolicitacao, string> = { reembolso: 'Reembolso', garantia: 'Garantia' };

export interface ConfigDasSolicitacoes {
	/** A análise automática pela IA. */
	ativo: boolean;
	/** Pedir a chave Pix sozinho num reembolso válido. */
	pedirPix: boolean;
	cargosReembolso: string[];
	cargosGarantia: string[];
	/** Onde ficam os cartões das solicitações e os registros (null = o canal padrão dos registros, sem os botões). */
	canalId: string | null;
	/** Regras escritas pela equipe, que se somam aos termos do site (ex.: a Política de Reembolso). */
	termosDaEquipe: string;
}
const padrao = (): ConfigDasSolicitacoes => ({ ativo: true, pedirPix: true, cargosReembolso: [], cargosGarantia: [], canalId: null, termosDaEquipe: '' });
export const lerConfig = (guildId: string): Readonly<ConfigDasSolicitacoes> => lerModulo(guildId, MODULO_SOLICITACOES, padrao);
export const mudarConfig = (guildId: string, mudar: (c: ConfigDasSolicitacoes) => void) => mudarModulo(guildId, MODULO_SOLICITACOES, padrao, mudar);

/** Os cargos escolhidos para esse tipo que ainda existem. */
export const cargosDoCaso = (guild: Guild, tipo: TipoDeSolicitacao): string[] => {
	const c = lerConfig(guild.id);
	return (tipo === 'reembolso' ? c.cargosReembolso : c.cargosGarantia).filter((id) => guild.roles.cache.has(id));
};
/** Quem vê a chave Pix, assume, conclui e recusa: os cargos do tipo e quem administra este módulo. */
export const podeCuidar = (member: GuildMember, tipo: TipoDeSolicitacao): boolean =>
	ehAdminDoBot(member) || podeUsar(member, 'solicitacoes') || cargosDoCaso(member.guild, tipo).some((id) => member.roles.cache.has(id));

// ---------- Os termos ----------

interface TermosDoSite {
	texto: string;
	paginas: string[];
	lidoEm: number;
	/** Quando o texto mudou pela última vez. */
	mudouEm: number;
}
interface TermosGuardados {
	site: TermosDoSite | null;
	falha: { em: number; motivo: string } | null;
}
const semTermos = (): TermosGuardados => ({ site: null, falha: null });
export const termosGuardados = (guildId: string): Readonly<TermosGuardados> => verModulo<TermosGuardados>(guildId, MODULO_TERMOS) ?? semTermos();

export interface Termos {
	texto: string;
	secoes: Secao[];
}
/** O que vale agora: os termos do site e, depois deles, o que a equipe escreveu. null = não há nenhum. */
export function termosEmUso(guildId: string): Termos | null {
	const site = termosGuardados(guildId).site?.texto ?? '';
	const equipe = lerConfig(guildId).termosDaEquipe.trim();
	const texto = [site, equipe && `## Regras escritas pela equipe da loja\n${equipe}`].filter(Boolean).join('\n\n');
	return texto ? { texto, secoes: secoesDosTermos(texto) } : null;
}
export const MAX_DA_EQUIPE = MAX_DOS_TERMOS;

/** Lê os termos no site de novo. Com o site fora do ar, valem os últimos lidos. Devolve se o texto mudou. */
export async function atualizarTermos(guildId: string): Promise<{ mudou: boolean; motivo: string | null }> {
	const falhar = (motivo: string) => {
		mudarModulo(guildId, MODULO_TERMOS, semTermos, (t) => void (t.falha = { em: Date.now(), motivo }));
		return { mudou: false, motivo };
	};
	if (!temaConectado()) return falhar('o tema do site não está conectado (Produtos → Atualizações do site → Conectar tema)');
	try {
		const lidos = await lerTermosDoSite();
		if (!lidos) return falhar('não achei uma página de termos ou regras no tema do site');
		const agora = Date.now();
		let mudou = false;
		mudarModulo(guildId, MODULO_TERMOS, semTermos, (t) => {
			mudou = t.site?.texto !== lidos.texto;
			t.site = { ...lidos, lidoEm: agora, mudouEm: mudou || !t.site ? agora : t.site.mudouEm };
			t.falha = null;
		});
		return { mudou, motivo: null };
	} catch (e) {
		return falhar(e instanceof Error ? e.message : String(e));
	}
}

// ---------- As solicitações ----------

/**
 * compra: o cliente ainda vai escolher a compra; analisar: a IA vai analisar; dados: ela perguntou algo ao cliente;
 * pagamento: aprovada, falta dizer como receber; equipe: com a equipe; negada: fora dos termos (o cliente ainda pode
 * pedir a análise de uma pessoa); concluida, recusada e cancelada: terminou.
 */
export type Etapa = 'compra' | 'analisar' | 'dados' | 'pagamento' | 'equipe' | 'negada' | 'concluida' | 'recusada' | 'cancelada';
export type Resultado = 'valido' | 'invalido' | 'humano';
export const NOME_DO_RESULTADO: Record<Resultado, string> = { valido: 'Atende aos termos', invalido: 'Não atende aos termos', humano: 'Precisa de análise humana' };
const TERMINADAS: ReadonlySet<Etapa> = new Set(['concluida', 'recusada', 'cancelada']);

export interface Caso {
	numero: number;
	canalId: string;
	ticket: number;
	clienteId: string;
	tipo: TipoDeSolicitacao;
	etapa: Etapa;
	criadoEm: number;
	mudouEm: number;
	/** A compra em análise e as opções do menu, enquanto ela não foi escolhida. */
	compra: CompraNaLista | null;
	opcoes: CompraNaLista[];
	entregueEm: number | null;
	resultado: Resultado | null;
	/** O que o cliente contou, resumido, sem dados pessoais. */
	motivo: string;
	/** A regra usada, copiada dos termos, e a seção dela. */
	regra: string;
	secao: string;
	/** Por que precisa de uma pessoa, ou por que a equipe recusou. */
	observacao: string;
	analises: number;
	perguntas: number;
	pagamento: 'pix' | 'saldo' | null;
	/** Cifrada, só enquanto a solicitação está aberta. */
	pix: string | null;
	/** "•••.456.•••-•• (CPF)", para os cartões e os registros. */
	pixMascarada: string | null;
	responsavelId: string | null;
	/** O cartão da equipe. */
	cartao: { canalId: string; mensagemId: string } | null;
	/** A equipe já foi marcada no ticket. */
	avisada: boolean;
}

interface DadosDosCasos {
	proximo: number;
	casos: Caso[];
}
const vazio = (): DadosDosCasos => ({ proximo: 1, casos: [] });
/** As mais antigas que já terminaram (ou foram negadas) saem quando passa disso. */
const MAX_CASOS = 1000;

export const verCasos = (guildId: string): readonly Readonly<Caso>[] => verModulo<DadosDosCasos>(guildId, MODULO_CASOS)?.casos ?? [];
export const acharCaso = (guildId: string, numero: number): Readonly<Caso> | undefined => verCasos(guildId).find((c) => c.numero === numero);
export const terminou = (c: Pick<Caso, 'etapa'>) => TERMINADAS.has(c.etapa);
/** A solicitação que está valendo neste ticket. */
export const casoDoTicket = (guildId: string, canalId: string): Readonly<Caso> | undefined => verCasos(guildId).filter((c) => c.canalId === canalId && !terminou(c)).at(-1);
export const servidoresComCasos = () => [...new Set([...servidoresComModulo(MODULO_CASOS), ...servidoresComModulo(MODULO_SOLICITACOES), ...servidoresComModulo('tickets')])];

export function criarCaso(guildId: string, c: Pick<Caso, 'canalId' | 'ticket' | 'clienteId' | 'tipo'>): Readonly<Caso> {
	let novo: Caso | undefined;
	mudarModulo(guildId, MODULO_CASOS, vazio, (d) => {
		const agora = Date.now();
		novo = { ...c, numero: d.proximo++, etapa: 'compra', criadoEm: agora, mudouEm: agora, compra: null, opcoes: [], entregueEm: null, resultado: null, motivo: '', regra: '', secao: '', observacao: '', analises: 0, perguntas: 0, pagamento: null, pix: null, pixMascarada: null, responsavelId: null, cartao: null, avisada: false };
		d.casos.push(novo);
		while (d.casos.length > MAX_CASOS) {
			const i = d.casos.findIndex((x) => terminou(x) || x.etapa === 'negada');
			if (i < 0) break;
			d.casos.splice(i, 1);
		}
	});
	return novo!;
}
/** Muda a solicitação e devolve como ela ficou (undefined = não existe mais). Terminada, ela perde a chave Pix. */
export function mudarCaso(guildId: string, numero: number, mudar: (c: Caso) => void): Readonly<Caso> | undefined {
	if (!acharCaso(guildId, numero)) return;
	return mudarModulo(guildId, MODULO_CASOS, vazio, (d) => {
		const c = d.casos.find((x) => x.numero === numero);
		if (!c) return;
		mudar(c);
		c.mudouEm = Date.now();
		if (!terminou(c)) return;
		c.pix = null;
		c.opcoes = [];
	}).casos.find((x) => x.numero === numero);
}

const usoDoPix = (guildId: string, c: Pick<Caso, 'numero' | 'clienteId'>) => `solicitacoes:pix:${guildId}:${c.numero}:${c.clienteId}`;
export const cifrarPix = (guildId: string, c: Pick<Caso, 'numero' | 'clienteId'>, chave: string) => cifrar(chave, usoDoPix(guildId, c));
export const abrirPix = (guildId: string, c: Readonly<Caso>): string | null => decifrar(c.pix, usoDoPix(guildId, c));
