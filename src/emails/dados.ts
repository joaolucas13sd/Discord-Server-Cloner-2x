import { randomBytes } from 'node:crypto';
import { GLOBAL, lerModulo, mudarModulo, servidoresComModulo, verModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';
import type { Aplicativo, ProvedorId } from './provedores/comum';
import { SERVICOS_PRONTOS, type Servico } from './servicos';

/**
 * O que o módulo guarda. Os códigos nunca entram aqui: ficam só na memória, cifrados, até vencer
 * (veja monitor.ts). A autorização das caixas fica cifrada e fora do backup do servidor.
 */

export const MODULO_EMAILS = 'emails';
const MODULO_APPS = 'emails_app';
const MODULO_TOKENS = 'emails_tokens';

export const MAX_CAIXAS = 50;
export const MAX_CONTAS = 25;
export const MAX_VINCULOS = 1000;
const MAX_HISTORICO = 400;
const MAX_AUDITORIA = 150;

/** Uma conta de um serviço (Disney+, Netflix...) cujos códigos chegam nesta caixa. */
export interface Conta {
	id: string;
	servicoId: string;
	/** O e-mail cadastrado no serviço: a mensagem precisa ter ido para ele. */
	endereco: string;
}

export interface Conexao {
	estado: 'ok' | 'reconectar' | 'falha';
	motivo: string | null;
	/** Desde quando está assim. */
	em: number;
}

export interface Caixa {
	id: string;
	provedor: ProvedorId;
	endereco: string;
	/** O nome no painel. */
	nome: string;
	ativa: boolean;
	contas: Conta[];
	/** Quem conectou, declarando que é o dono da caixa ou que tem a autorização dele. */
	autorizadaPor: string;
	autorizadaEm: number;
	conexao: Conexao;
}

/** O pedido de um cliente ligado a uma conta: só ele recebe os códigos dela, até o prazo. */
export interface Vinculo {
	id: string;
	caixaId: string;
	contaId: string;
	clienteId: string;
	pedidoId: string;
	/** A loja não diz de qual Discord é o pedido: a equipe confirmou, ou o cliente disse o e-mail da compra. */
	confirmadoPelaEquipe: boolean;
	/** A equipe escreveu o e-mail da compra e o da conta: vale mesmo com a compra noutro Discord. */
	porEmails?: true;
	/** Quem da equipe ligou, ou o próprio bot (a loja entregou essa conta neste pedido). */
	criadoPor: string;
	criadoEm: number;
	/** A conta é do cliente desde a entrega ou a compra. Sem isto, vale desde que foi ligado. */
	desde?: number;
	/** null = sem prazo. */
	venceEm: number | null;
}

export type StatusDaMensagem = 'codigo' | 'sem_codigo' | 'duvida' | 'bloqueada' | 'nao_autentica' | 'sem_conta';

export interface Registro {
	/** Um resumo (hash) do ID da mensagem: serve para não tratar a mesma duas vezes. */
	id: string;
	caixaId: string;
	servicoId: string;
	contaId: string | null;
	recebidaEm: number;
	status: StatusDaMensagem;
	/** Quem recebeu o código (o código em si não é guardado). */
	entrega: { em: number; clienteId: string; pedidoId: string } | null;
}

export interface Auditoria {
	em: number;
	por: string;
	oQue: string;
}

/** Uma busca feita pela conversa do ticket. O código nunca entra aqui, e o e-mail só mascarado. */
export interface Consulta {
	em: number;
	ticket: number;
	clienteId: string;
	email: string | null;
	servicoId: string | null;
	achou: boolean;
	/** O cliente já tinha recebido um código desta conta neste ticket. */
	reenvio: boolean;
	resultado: string;
}

export interface DadosDosEmails {
	/** O monitoramento inteiro ligado ou desligado. */
	ativo: boolean;
	caixas: Caixa[];
	vinculos: Vinculo[];
	/** Serviços criados ou mudados aqui (os prontos valem enquanto não forem mudados). */
	servicos: Servico[];
	regras: {
		/** Quantos códigos cada cliente recebe por hora. */
		porHora: number;
		/** Por quantos dias um pedido novo dá direito aos códigos (0 = sem prazo). */
		dias: number;
		/** Achar e mandar o código pela conversa do ticket (sem isto: ligado). */
		conversa?: boolean;
		/** Ligar o pedido sozinho, pelo e-mail da compra e o da conta ou pela entrega da loja (sem isto: ligado). */
		sozinho?: boolean;
		/** Mandar também os códigos de recuperação de senha, de contas com um cliente só (sem isto: desligado). */
		recuperacao?: boolean;
	};
	historico: Registro[];
	auditoria: Auditoria[];
	consultas?: Consulta[];
	/** "pedido:conta" que a equipe desligou: o bot não liga de novo sozinho. */
	desligados?: string[];
}

const PADRAO_DAS_REGRAS = { conversa: true, sozinho: true, recuperacao: false };
export const regraLigada = (d: Readonly<DadosDosEmails> | undefined, regra: keyof typeof PADRAO_DAS_REGRAS): boolean => d?.regras[regra] ?? PADRAO_DAS_REGRAS[regra];

export const padraoEmails = (): DadosDosEmails => ({ ativo: true, caixas: [], vinculos: [], servicos: [], regras: { porHora: 5, dias: 30 }, historico: [], auditoria: [] });

export const lerEmails = (guildId: string) => lerModulo(guildId, MODULO_EMAILS, padraoEmails);
export const verEmails = (guildId: string) => verModulo<DadosDosEmails>(guildId, MODULO_EMAILS);
export const mudarEmails = (guildId: string, mudar: (d: DadosDosEmails) => void, opcoes: { logo?: boolean } = {}) => mudarModulo(guildId, MODULO_EMAILS, padraoEmails, mudar, opcoes);
export const servidoresComEmails = () => servidoresComModulo(MODULO_EMAILS);

export const novoId = () => randomBytes(4).toString('hex');

export const acharCaixa = (d: Readonly<DadosDosEmails> | undefined, id: string) => d?.caixas.find((c) => c.id === id);

export function acharConta(d: Readonly<DadosDosEmails> | undefined, contaId: string): { caixa: Caixa; conta: Conta } | undefined {
	for (const caixa of d?.caixas ?? []) {
		const conta = caixa.contas.find((c) => c.id === contaId);
		if (conta) return { caixa, conta };
	}
	return undefined;
}

/** O mesmo endereço no mesmo serviço em duas contas dividiria os códigos sem querer. */
export function erroDaConta(d: Readonly<DadosDosEmails>, servicoId: string, endereco: string, menos?: string): string | null {
	if (!servicosDe(d).some((s) => s.id === servicoId)) return 'escolha um serviço';
	if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,24}$/.test(endereco)) return 'esse e-mail não parece certo';
	return d.caixas.some((c) => c.contas.some((k) => k.servicoId === servicoId && k.endereco === endereco && k.id !== menos)) ? 'essa conta já está cadastrada' : null;
}

// ---------- Serviços ----------

/** Os serviços deste servidor: os prontos (com as mudanças daqui) e os criados. */
export function servicosDe(d: Readonly<DadosDosEmails> | undefined): Servico[] {
	const daqui = new Map((d?.servicos ?? []).map((s) => [s.id, s]));
	const prontos = SERVICOS_PRONTOS.map((s) => daqui.get(s.id) ?? s);
	return [...prontos, ...(d?.servicos ?? []).filter((s) => !SERVICOS_PRONTOS.some((p) => p.id === s.id))];
}

export const nomeDoServico = (d: Readonly<DadosDosEmails> | undefined, id: string) => servicosDe(d).find((s) => s.id === id)?.nome ?? 'Serviço removido';

// ---------- Vínculos ----------

export const vinculoVale = (v: Pick<Vinculo, 'venceEm'>, agora = Date.now()) => v.venceEm === null || v.venceEm > agora;

/** Os pedidos deste cliente que ainda dão direito a códigos (de contas que existem). */
export const vinculosDoCliente = (d: Readonly<DadosDosEmails> | undefined, clienteId: string, agora = Date.now()) =>
	(d?.vinculos ?? []).filter((v) => v.clienteId === clienteId && vinculoVale(v, agora) && acharConta(d, v.contaId));

export const vinculosDaConta = (d: Readonly<DadosDosEmails> | undefined, contaId: string, agora = Date.now()) => (d?.vinculos ?? []).filter((v) => v.contaId === contaId && vinculoVale(v, agora));

/** O módulo está em uso neste servidor (há contas cadastradas e está ligado). */
export const emailsEmUso = (guildId: string) => {
	const d = verEmails(guildId);
	return !!d?.ativo && d.caixas.some((c) => c.contas.length > 0);
};

// ---------- Histórico e auditoria ----------

export function registrarNoHistorico(d: DadosDosEmails, r: Registro) {
	d.historico.unshift(r);
	d.historico.sort((a, b) => b.recebidaEm - a.recebidaEm);
	if (d.historico.length > MAX_HISTORICO) d.historico.length = MAX_HISTORICO;
}

const MAX_CONSULTAS = 200;
export function registrarConsulta(guildId: string, c: Consulta) {
	mudarEmails(guildId, (d) => {
		d.consultas = [c, ...(d.consultas ?? [])].slice(0, MAX_CONSULTAS);
	});
}

export function auditar(d: DadosDosEmails, por: string, oQue: string) {
	d.auditoria.unshift({ em: Date.now(), por, oQue: oQue.slice(0, 200) });
	if (d.auditoria.length > MAX_AUDITORIA) d.auditoria.length = MAX_AUDITORIA;
}

// ---------- O que é secreto (vale para o bot inteiro e não entra no backup do servidor) ----------

type AppsGuardados = Partial<Record<ProvedorId, { clientId: string; segredo: string | null }>>;
const usoDoApp = (p: ProvedorId) => `emails-app:${p}`;
const usoDaCaixa = (id: string) => `emails-caixa:${id}`;

export function aplicativoDe(p: ProvedorId): Aplicativo | null {
	const a = verModulo<AppsGuardados>(GLOBAL, MODULO_APPS)?.[p];
	return a?.clientId ? { clientId: a.clientId, segredo: a.segredo ? decifrar(a.segredo, usoDoApp(p)) : null } : null;
}

export function salvarAplicativo(p: ProvedorId, app: Aplicativo | null) {
	mudarModulo<AppsGuardados>(GLOBAL, MODULO_APPS, () => ({}), (a) => {
		if (app) a[p] = { clientId: app.clientId, segredo: app.segredo ? cifrar(app.segredo, usoDoApp(p)) : null };
		else delete a[p];
	});
}

export const lerAutorizacao = (caixaId: string) => decifrar(verModulo<Record<string, string>>(GLOBAL, MODULO_TOKENS)?.[caixaId], usoDaCaixa(caixaId));

export function salvarAutorizacao(caixaId: string, renovacao: string | null) {
	mudarModulo<Record<string, string>>(GLOBAL, MODULO_TOKENS, () => ({}), (t) => {
		if (renovacao) t[caixaId] = cifrar(renovacao, usoDaCaixa(caixaId));
		else delete t[caixaId];
	});
}
