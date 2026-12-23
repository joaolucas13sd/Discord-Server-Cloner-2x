import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { naPastaDeDados } from '../armazenamento';

/**
 * Kiro Points: o banco dos pontos. Fica num arquivo só dele (data/kiro-points.json), fora dos
 * backups do servidor (restaurar a estrutura do servidor nunca volta o saldo de ninguém no tempo).
 *
 * Cada mudança passa por transacao(): ela trabalha numa cópia, sem esperar nada (o Node faz uma
 * coisa de cada vez, então dois resgates ao mesmo tempo nunca leem o mesmo saldo), e só grava se
 * tudo deu certo. Qualquer erro no meio desfaz tudo. O extrato (movimentos) é a fonte da verdade:
 * ao carregar, o saldo de cada carteira é conferido com a soma do extrato.
 *
 * Cada gravação troca o arquivo inteiro de uma vez (arquivo temporário + rename) e guarda a versão
 * anterior em .bak; uma vez por dia sai uma cópia em data/backups-pontos/ (ficam as últimas 14).
 */

export const NOME_DOS_PONTOS = 'Kiro Points';
export const MAX_RECOMPENSAS = 25;
export const MAX_CODIGOS = 300;
export const MAX_PREMIOS = 10;
/** Resgates manuais esperando a equipe, no máximo, por pessoa. */
export const MAX_PENDENTES_POR_PESSOA = 3;
const COPIAS_DIARIAS = 14;
const MAX_AUDITORIA = 5000;
/** Chaves de confirmação de resgate (cliques) ficam guardadas por esse tempo. */
const VALIDADE_DAS_CHAVES_DE_CLIQUE = 7 * 86_400_000;

// ---------- Tipos ----------

export type ModoDeResgate = 'automatico' | 'manual';

export interface PremioDaRoleta {
	/** Chance relativa (os pesos somados viram 100%). */
	peso: number;
	/** Pontos de volta (quando o prêmio é pontos). */
	pontos: number | null;
	/** Outra recompensa entregue de graça (quando o prêmio é uma recompensa). */
	recompensaId: string | null;
	/** Como o prêmio aparece (o nome da recompensa ou "50 pontos"). */
	nome: string;
}

export type Entrega =
	| { tipo: 'nenhuma' }
	/** Dá um cargo; com horas, o cargo sai sozinho depois desse tempo. */
	| { tipo: 'cargo'; cargoId: string | null; horas: number | null }
	/** Entrega um código de uma lista (cupom, vale-presente, chave), um por resgate. */
	| { tipo: 'codigo'; codigos: string[] }
	/** Sorteia um prêmio da lista. */
	| { tipo: 'roleta'; premios: PremioDaRoleta[] };

export interface RegrasDaRecompensa {
	/** Quantas vezes a mesma pessoa pode resgatar (null = sem limite). */
	limitePorPessoa: number | null;
	/** Horas entre dois resgates da mesma pessoa (null = sem espera). */
	intervaloHoras: number | null;
	/** Só quem tem esse cargo resgata (null = todo mundo). */
	cargoExigido: string | null;
}

export interface Recompensa {
	id: string;
	nome: string;
	descricao: string;
	custo: number;
	ativo: boolean;
	/** Quantas ainda dá para resgatar (null = sem limite). */
	estoque: number | null;
	modo: ModoDeResgate;
	entrega: Entrega;
	regras: RegrasDaRecompensa;
	/** Resgates contados (os recusados e os que falharam saem da conta). */
	resgatados: number;
	criadaEm: number;
	atualizadaEm: number;
}

export interface TextosDaLoja {
	titulo: string;
	descricao: string;
	/** Aceita {loja} e {pontos}. */
	comoFunciona: string;
}

export const PADRAO_TEXTOS_DA_LOJA: Readonly<TextosDaLoja> = {
	titulo: 'LOJINHA DE KIRO POINTS',
	descricao: 'Troque seus Kiro Points por recompensas exclusivas!',
	comoFunciona: 'Acumule pontos realizando compras na {loja} e utilize seu saldo para resgatar recompensas diretamente nesta loja. Cada compra aprovada vale {pontos}.',
};

export interface MensagemDaLoja {
	canalId: string;
	mensagemId: string;
	/** Quando foi postada (ms). */
	em: number;
	/** O conteúdo da última versão: só edito quando ele muda. */
	assinatura: string | null;
}

export interface LojaDoServidor {
	canalId: string | null;
	mensagem: MensagemDaLoja | null;
	/** Onde abrem os tópicos dos resgates manuais (null = o canal da loja). */
	canalResgatesId: string | null;
	/** Os Cargos de Suporte também entram nos resgates manuais (além dos Cargos de Administrador). */
	incluirSuporte: boolean;
	textos: TextosDaLoja;
	/** Cor da faixa (null = a cor do tema da loja). */
	cor: number | null;
	recompensas: Recompensa[];
	proximaRecompensa: number;
}

export interface Carteira {
	saldo: number;
	/** Pontos de compras reembolsadas que já tinham sido gastos: os próximos pontos pagam isso primeiro. */
	devendo: number;
	/** Pontos que entraram (compras, ajustes e prêmios), menos os estornados. */
	ganhos: number;
	/** Pontos que saíram em resgates, menos os devolvidos. */
	gastos: number;
	criadaEm: number;
	atualizadaEm: number;
	/** O id do cliente na Ereemby (cus_...), quando conhecido. */
	clienteId: string | null;
}

export type MotivoDoMovimento = 'compra' | 'estorno' | 'resgate' | 'devolucao' | 'ajuste' | 'roleta' | 'divida';

export interface Movimento {
	id: number;
	em: number;
	userId: string;
	/** Positivo entra, negativo sai. */
	valor: number;
	/** O saldo depois deste movimento. */
	saldo: number;
	motivo: MotivoDoMovimento;
	/** O pedido (ord_...) ou o resgate (KP-0001) ligado ao movimento. */
	ref: string | null;
	/** Quem da equipe fez (ajustes, devoluções). */
	por: string | null;
	nota: string | null;
	/** Mudança na dívida: + quando um estorno não coube no saldo, - quando um crédito pagou a dívida. */
	divida?: number;
}

export type StatusDoPedido = 'creditado' | 'aguardando' | 'ignorado' | 'estornado' | 'cancelado' | 'expirado';

export interface PedidoProcessado {
	id: string;
	status: StatusDoPedido;
	pontos: number;
	userId: string | null;
	/** Hash do e-mail da compra (nunca o e-mail): liga a compra a um vínculo que chegar depois. */
	emailHash: string | null;
	pagoEm: number | null;
	/** Total pago, em centavos. */
	total: number;
	processadoEm: number;
	atualizadoEm: number;
	motivo: string | null;
	/** Como o Discord da compra foi achado: o vínculo da conta na Ereemby, o do site ou o botão do cliente. */
	origem: 'ereemby' | 'site' | 'cliente' | null;
}

export type StatusDoResgate = 'processando' | 'pendente' | 'aprovado' | 'entregue' | 'recusado' | 'falhou';

export interface PassoDoResgate {
	em: number;
	/** Quem fez (null = o bot). */
	por: string | null;
	acao: string;
	nota?: string;
}

export interface Resgate {
	id: string;
	numero: number;
	guildId: string;
	userId: string;
	recompensaId: string;
	nome: string;
	custo: number;
	modo: ModoDeResgate;
	status: StatusDoResgate;
	criadoEm: number;
	atualizadoEm: number;
	/** O tópico (ou canal) privado do resgate manual. */
	canalId: string | null;
	mensagemId: string | null;
	privado: 'topico' | 'canal' | null;
	entrega: { codigo?: string; cargoId?: string; expiraEm?: number; premio?: string; pontos?: number } | null;
	historico: PassoDoResgate[];
	/** loja: resgatado na loja; roleta: prêmio da roleta (custo 0). */
	origem: 'loja' | 'roleta';
	/** O giro da roleta que deu este prêmio (se o prêmio falhar ou for recusado, o giro volta). */
	pai?: string;
}

export interface AcaoDeAuditoria {
	em: number;
	guildId: string | null;
	/** Quem fez (null = o bot). */
	por: string | null;
	acao: string;
	detalhes: string;
}

export interface CargoTemporario {
	guildId: string;
	userId: string;
	cargoId: string;
	expiraEm: number;
	resgateId: string;
}

export interface ClienteDaLoja {
	/** cus_... */
	clienteId: string | null;
	/** O Discord ligado à conta do cliente na Ereemby. */
	discordId: string | null;
	atualizadoEm: number;
}

export interface VinculoDoSite {
	discordId: string;
	clienteId: string | null;
	/** Como o site confirmou o Discord: discord_oauth (o bot conferiu o token) ou site. */
	verificacao: string;
	em: number;
}

export interface LeituraDaLoja {
	em: number;
	ok: boolean;
	motivo: string | null;
	/** Pedidos lidos nessa rodada. */
	lidos: number;
}

export interface ConfigDosPontos {
	ativo: boolean;
	pontosPorCompra: number;
	/** Compra mínima que ganha pontos, em centavos (1 = toda compra paga; pedidos de graça ficam de fora). */
	valorMinimo: number;
	/** De quantos em quantos minutos o bot lê os pedidos. */
	intervaloMin: number;
	/** Só as compras pagas depois disso ganham pontos (ms; null = ainda não ligou). */
	inicio: number | null;
	dmAoGanhar: boolean;
	/** Por quantos dias uma compra sem Discord ligado espera o vínculo. */
	diasAguardando: number;
	/** Marcas da leitura (o updated_at do último pedido e cliente lidos). */
	marcas: { pedidos: string | null; clientes: string | null };
	ultimaLeitura: LeituraDaLoja | null;
	/** A chave da loja não tem customers:read: o Discord ligado na conta da Ereemby não é lido. */
	semClientes: boolean;
	/** A API de vínculos do site (o Worker). O segredo nunca aparece no painel. */
	site: { url: string | null; segredo: string | null; seq: number; ultimaLeitura: LeituraDaLoja | null };
	/** Chave dos hashes de e-mail (gerada uma vez; nunca sai daqui). */
	pimenta: string;
	/**
	 * O servidor onde os pontos foram ligados: só nele (ou pelo dono do bot) dá para mudar a
	 * configuração geral e os saldos (as carteiras valem para todos os servidores do bot).
	 */
	servidorPrincipal: string | null;
}

export interface EstadoDosPontos {
	versao: 1;
	config: ConfigDosPontos;
	carteiras: Record<string, Carteira>;
	/** Chaves de coisas que só podem acontecer uma vez (crédito de um pedido, débito de um resgate...). */
	chaves: Record<string, number>;
	pedidos: Record<string, PedidoProcessado>;
	/** Clientes da Ereemby, pelo hash do e-mail. */
	clientes: Record<string, ClienteDaLoja>;
	/** Vínculos enviados pelo site, pelo hash do e-mail. */
	vinculos: Record<string, VinculoDoSite>;
	resgates: Record<string, Resgate>;
	lojas: Record<string, LojaDoServidor>;
	cargosTemporarios: CargoTemporario[];
	contadores: { movimento: number; resgate: number };
}

interface Arquivo extends EstadoDosPontos {
	movimentos: Movimento[];
	auditoria: AcaoDeAuditoria[];
}

export class ErroDosPontos extends Error {
	constructor(
		mensagem: string,
		readonly codigo:
			| 'saldo'
			| 'estoque'
			| 'limite'
			| 'intervalo'
			| 'cargo'
			| 'inativa'
			| 'repetido'
			| 'pendentes'
			| 'desligado'
			| 'entrega'
			| 'status'
			| 'invalido',
	) {
		super(mensagem);
	}
}

// ---------- Padrões ----------

export const padraoDaLoja = (): LojaDoServidor => ({
	canalId: null,
	mensagem: null,
	canalResgatesId: null,
	incluirSuporte: false,
	textos: { ...PADRAO_TEXTOS_DA_LOJA },
	cor: null,
	recompensas: [],
	proximaRecompensa: 1,
});

const padraoDaConfig = (): ConfigDosPontos => ({
	ativo: false,
	pontosPorCompra: 100,
	valorMinimo: 1,
	intervaloMin: 2,
	inicio: null,
	dmAoGanhar: true,
	diasAguardando: 90,
	marcas: { pedidos: null, clientes: null },
	ultimaLeitura: null,
	semClientes: false,
	site: { url: null, segredo: null, seq: 0, ultimaLeitura: null },
	pimenta: randomBytes(32).toString('hex'),
	servidorPrincipal: null,
});

const vazio = (): Arquivo => ({
	versao: 1,
	config: padraoDaConfig(),
	carteiras: {},
	chaves: {},
	pedidos: {},
	clientes: {},
	vinculos: {},
	resgates: {},
	lojas: {},
	cargosTemporarios: [],
	contadores: { movimento: 0, resgate: 0 },
	movimentos: [],
	auditoria: [],
});

// ---------- Arquivo ----------

const arquivo = () => naPastaDeDados('kiro-points.json');
const pastaDasCopias = () => naPastaDeDados('backups-pontos');

let estado: EstadoDosPontos | undefined;
let movimentos: Movimento[] = [];
let acoes: AcaoDeAuditoria[] = [];
let ultimaCopia = '';

function lerArquivo(caminho: string): Arquivo | null {
	try {
		const bruto = JSON.parse(fs.readFileSync(caminho, 'utf8')) as Partial<Arquivo>;
		if (!bruto || typeof bruto !== 'object' || bruto.versao !== 1 || !Array.isArray(bruto.movimentos)) return null;
		const base = vazio();
		return {
			...base,
			...bruto,
			config: { ...base.config, ...bruto.config, marcas: { ...base.config.marcas, ...bruto.config?.marcas }, site: { ...base.config.site, ...bruto.config?.site } },
			contadores: { ...base.contadores, ...bruto.contadores },
			lojas: Object.fromEntries(
				Object.entries(bruto.lojas ?? {}).map(([id, l]) => [id, { ...padraoDaLoja(), ...l, textos: { ...PADRAO_TEXTOS_DA_LOJA, ...l.textos } }]),
			),
			auditoria: Array.isArray(bruto.auditoria) ? bruto.auditoria : [],
			cargosTemporarios: Array.isArray(bruto.cargosTemporarios) ? bruto.cargosTemporarios : [],
		} as Arquivo;
	} catch {
		return null;
	}
}

/** O arquivo mais novo que dá para ler: o principal, o temporário, o .bak ou a cópia diária mais recente. */
function acharArquivoBom(): { dados: Arquivo; de: string } | null {
	const principal = arquivo();
	const candidatos = [principal, `${principal}.tmp`, `${principal}.bak`];
	try {
		const copias = fs
			.readdirSync(pastaDasCopias())
			.filter((n) => /^kiro-points-\d{4}-\d{2}-\d{2}\.json$/.test(n))
			.sort()
			.reverse();
		candidatos.push(...copias.map((n) => path.join(pastaDasCopias(), n)));
	} catch {
		/* sem cópias ainda */
	}
	for (const c of candidatos) {
		if (!fs.existsSync(c)) continue;
		const dados = lerArquivo(c);
		if (dados) return { dados, de: c };
	}
	return null;
}

function carregar(): EstadoDosPontos {
	if (estado) return estado;
	const achado = acharArquivoBom();
	let dados: Arquivo;
	if (achado) {
		dados = achado.dados;
		if (achado.de !== arquivo()) {
			if (fs.existsSync(arquivo())) {
				const copia = `${arquivo()}.corrompido-${Date.now()}`;
				try {
					fs.renameSync(arquivo(), copia);
				} catch {
					/* ignora */
				}
				console.warn(`⚠️ Kiro Points: não consegui ler ${arquivo()} (guardei em ${copia}). Recuperei de ${achado.de}.`);
			} else {
				console.warn(`⚠️ Kiro Points: recuperei os pontos de ${achado.de}.`);
			}
		}
	} else {
		if (fs.existsSync(arquivo())) {
			const copia = `${arquivo()}.corrompido-${Date.now()}`;
			try {
				fs.renameSync(arquivo(), copia);
			} catch {
				/* ignora */
			}
			console.warn(`⚠️ Kiro Points: não consegui ler os pontos nem as cópias. Guardei o arquivo em ${copia} e comecei do zero.`);
		}
		dados = vazio();
	}
	const { movimentos: m, auditoria: a, ...resto } = dados;
	estado = resto;
	movimentos = m;
	acoes = a;
	conferirSaldos();
	if (!achado || achado.de !== arquivo()) gravar();
	return estado;
}

function gravar() {
	const destino = arquivo();
	fs.mkdirSync(path.dirname(destino), { recursive: true });
	const tudo: Arquivo = { ...estado!, movimentos, auditoria: acoes };
	const conteudo = JSON.stringify(tudo);
	const tmp = `${destino}.tmp`;
	const fd = fs.openSync(tmp, 'w');
	try {
		// Num arquivo grande, writeSync pode gravar só um pedaço; writeFileSync vai até o fim
		fs.writeFileSync(fd, conteudo);
		fs.fsyncSync(fd);
	} finally {
		fs.closeSync(fd);
	}
	if (fs.existsSync(destino)) fs.renameSync(destino, `${destino}.bak`);
	fs.renameSync(tmp, destino);
	copiaDoDia();
}

/** Uma cópia por dia em data/backups-pontos/ (ficam as últimas 14). */
function copiaDoDia(agora = new Date()) {
	const dia = agora.toISOString().slice(0, 10);
	if (dia === ultimaCopia) return;
	try {
		const pasta = pastaDasCopias();
		fs.mkdirSync(pasta, { recursive: true });
		const nome = path.join(pasta, `kiro-points-${dia}.json`);
		if (!fs.existsSync(nome)) fs.copyFileSync(arquivo(), nome);
		ultimaCopia = dia;
		const antigas = fs
			.readdirSync(pasta)
			.filter((n) => /^kiro-points-\d{4}-\d{2}-\d{2}\.json$/.test(n))
			.sort()
			.reverse()
			.slice(COPIAS_DIARIAS);
		for (const n of antigas) fs.rmSync(path.join(pasta, n), { force: true });
	} catch (e) {
		console.warn('⚠️ Kiro Points: não consegui fazer a cópia do dia:', e instanceof Error ? e.message : e);
	}
}

/**
 * Confere cada carteira com o extrato. Se algo não bate (arquivo editado à mão, por exemplo), o
 * extrato vence e a correção fica registrada na auditoria.
 */
function conferirSaldos() {
	const e = estado!;
	const somas = new Map<string, { saldo: number; divida: number }>();
	for (const m of movimentos) {
		const s = somas.get(m.userId) ?? { saldo: 0, divida: 0 };
		s.saldo += m.valor;
		s.divida += m.divida ?? 0;
		somas.set(m.userId, s);
	}
	const corrigidas: string[] = [];
	for (const [userId, s] of somas) {
		const c = (e.carteiras[userId] ??= novaCarteira(Date.now()));
		const saldo = Math.max(0, s.saldo);
		const devendo = Math.max(0, s.divida);
		if (c.saldo !== saldo || c.devendo !== devendo) {
			corrigidas.push(`${userId}: saldo ${c.saldo} → ${saldo}, devendo ${c.devendo} → ${devendo}`);
			c.saldo = saldo;
			c.devendo = devendo;
		}
	}
	for (const [userId, c] of Object.entries(e.carteiras)) {
		if (somas.has(userId) || (c.saldo === 0 && c.devendo === 0)) continue;
		corrigidas.push(`${userId}: saldo ${c.saldo} → 0, devendo ${c.devendo} → 0 (sem extrato)`);
		c.saldo = 0;
		c.devendo = 0;
	}
	if (corrigidas.length) {
		console.warn(`⚠️ Kiro Points: ${corrigidas.length} carteira(s) não batiam com o extrato e foram corrigidas pelo extrato.`);
		acoes.push({ em: Date.now(), guildId: null, por: null, acao: 'correcao_automatica', detalhes: corrigidas.slice(0, 20).join('; ').slice(0, 1500) });
	}
}

const novaCarteira = (agora: number): Carteira => ({ saldo: 0, devendo: 0, ganhos: 0, gastos: 0, criadaEm: agora, atualizadaEm: agora, clienteId: null });

// ---------- Leitura ----------

/** O estado de agora (só para ler: mudanças passam por transacao()). */
export const pontos = (): Readonly<EstadoDosPontos> => carregar();

export const configDosPontos = (): Readonly<ConfigDosPontos> => carregar().config;

/** A loja de um servidor (a padrão, se ainda não foi configurada). */
export const lojaDe = (guildId: string): Readonly<LojaDoServidor> => carregar().lojas[guildId] ?? padraoDaLoja();

export const carteiraDe = (userId: string): Readonly<Carteira> => carregar().carteiras[userId] ?? novaCarteira(0);

/** O extrato de alguém, do mais novo para o mais antigo. */
export function extratoDe(userId: string, { pagina = 0, porPagina = 10 } = {}): { itens: Movimento[]; total: number } {
	carregar();
	const meus = movimentos.filter((m) => m.userId === userId);
	const inicio = Math.max(0, meus.length - (pagina + 1) * porPagina);
	const fim = Math.max(0, meus.length - pagina * porPagina);
	return { itens: meus.slice(inicio, fim).reverse(), total: meus.length };
}

/** Todos os movimentos (só para ler). */
export const todosOsMovimentos = (): readonly Movimento[] => (carregar(), movimentos);

/** A auditoria, da mais nova para a mais antiga. */
export function auditoriaDosPontos({ pagina = 0, porPagina = 10, guildId }: { pagina?: number; porPagina?: number; guildId?: string } = {}) {
	carregar();
	const lista = guildId ? acoes.filter((a) => a.guildId === guildId || a.guildId === null) : acoes;
	const inicio = Math.max(0, lista.length - (pagina + 1) * porPagina);
	const fim = Math.max(0, lista.length - pagina * porPagina);
	return { itens: lista.slice(inicio, fim).reverse(), total: lista.length };
}

/** Hash do e-mail (HMAC com a chave do banco): liga compras e vínculos sem guardar o e-mail. */
export function hashDoEmail(email: string): string {
	return createHmac('sha256', carregar().config.pimenta).update(`email:${email.trim().toLowerCase()}`).digest('hex');
}

// ---------- Transações ----------

export interface Transacao {
	/** A cópia do estado: mude à vontade, só vale se a transação terminar sem erro. */
	readonly e: EstadoDosPontos;
	readonly agora: number;
	/** Marca uma chave: true na primeira vez, false se ela já existia (aí não faça de novo). */
	usar(chave: string): boolean;
	/** Já foi feito? */
	usada(chave: string): boolean;
	carteira(userId: string): Carteira;
	/** Pontos que entram (pagam primeiro a dívida de estornos). */
	creditar(userId: string, valor: number, motivo: MotivoDoMovimento, o?: { ref?: string | null; por?: string | null; nota?: string | null }): Movimento;
	/** Pontos que saem: erro se o saldo não dá. */
	debitar(userId: string, valor: number, motivo: MotivoDoMovimento, o?: { ref?: string | null; por?: string | null; nota?: string | null }): Movimento;
	/** Tira o que der do saldo; o que faltar vira dívida (o saldo nunca fica negativo). */
	estornar(userId: string, valor: number, o?: { ref?: string | null; nota?: string | null }): { tirado: number; divida: number };
	auditar(guildId: string | null, por: string | null, acao: string, detalhes: string): void;
	/** Nada mudou (ou desistiu): a transação termina sem gravar e sem trocar o estado. */
	descartar(): void;
}

/**
 * Faz uma mudança nos pontos de forma segura: tudo ou nada. `fazer` não pode esperar nada
 * (sem await): assim nenhum outro clique entra no meio.
 */
export function transacao<T>(fazer: (t: Transacao) => T): T {
	const atual = carregar();
	const e = structuredClone(atual);
	const novos: Movimento[] = [];
	const novasAcoes: AcaoDeAuditoria[] = [];
	const agora = Date.now();
	const carteira = (userId: string) => {
		if (!/^\d{5,25}$/.test(userId)) throw new ErroDosPontos('id de usuário inválido', 'invalido');
		return (e.carteiras[userId] ??= novaCarteira(agora));
	};
	const movimento = (userId: string, valor: number, motivo: MotivoDoMovimento, o: { ref?: string | null; por?: string | null; nota?: string | null }, divida?: number): Movimento => {
		const c = carteira(userId);
		const m: Movimento = {
			id: ++e.contadores.movimento,
			em: agora,
			userId,
			valor,
			saldo: c.saldo,
			motivo,
			ref: o.ref ?? null,
			por: o.por ?? null,
			nota: o.nota ? o.nota.slice(0, 200) : null,
		};
		if (divida) m.divida = divida;
		novos.push(m);
		c.atualizadaEm = agora;
		return m;
	};
	const inteiroPositivo = (valor: number) => {
		if (!Number.isSafeInteger(valor) || valor <= 0) throw new ErroDosPontos('valor de pontos inválido', 'invalido');
	};
	const t: Transacao = {
		e,
		agora,
		usar(chave) {
			if (e.chaves[chave]) return false;
			e.chaves[chave] = agora;
			return true;
		},
		usada: (chave) => !!e.chaves[chave],
		carteira,
		creditar(userId, valor, motivo, o = {}) {
			inteiroPositivo(valor);
			const c = carteira(userId);
			c.saldo += valor;
			// Devolução de um resgate desfaz o gasto; o resto conta como pontos ganhos
			if (motivo === 'devolucao') c.gastos = Math.max(0, c.gastos - valor);
			else c.ganhos += valor;
			const m = movimento(userId, valor, motivo, o);
			if (c.devendo > 0) {
				const paga = Math.min(c.devendo, c.saldo);
				if (paga > 0) {
					c.saldo -= paga;
					c.devendo -= paga;
					movimento(userId, -paga, 'divida', { ref: o.ref, nota: 'Pagamento de pontos de uma compra reembolsada' }, -paga);
				}
			}
			return m;
		},
		debitar(userId, valor, motivo, o = {}) {
			inteiroPositivo(valor);
			const c = carteira(userId);
			if (c.saldo < valor) throw new ErroDosPontos(`saldo insuficiente (tem ${formatarPontos(c.saldo)}, precisa de ${formatarPontos(valor)})`, 'saldo');
			c.saldo -= valor;
			if (motivo === 'resgate') c.gastos += valor;
			return movimento(userId, -valor, motivo, o);
		},
		estornar(userId, valor, o = {}) {
			inteiroPositivo(valor);
			const c = carteira(userId);
			const tirado = Math.min(c.saldo, valor);
			const divida = valor - tirado;
			c.saldo -= tirado;
			c.devendo += divida;
			c.ganhos = Math.max(0, c.ganhos - valor);
			movimento(userId, -tirado, 'estorno', { ref: o.ref, nota: o.nota ?? (divida ? `Faltaram ${formatarPontos(divida)}: saem dos próximos pontos` : null) }, divida || undefined);
			return { tirado, divida };
		},
		auditar(guildId, por, acao, detalhes) {
			novasAcoes.push({ em: agora, guildId, por, acao, detalhes: detalhes.slice(0, 1500) });
		},
		descartar() {
			descartada = true;
		},
	};
	let descartada = false;
	const r = fazer(t);
	if (r && typeof (r as { then?: unknown }).then === 'function') throw new Error('transacao() não pode esperar nada (sem async)');
	if (descartada) return r;
	// Limpeza: chaves de clique antigas
	for (const [k, em] of Object.entries(e.chaves)) if (k.startsWith('clique:') && agora - em > VALIDADE_DAS_CHAVES_DE_CLIQUE) delete e.chaves[k];
	// Troca o estado e grava; se o disco falhar, a memória volta a ser o que era (nada aconteceu)
	const antes = estado;
	const acoesAntes = acoes;
	const nMovimentos = movimentos.length;
	const nAcoes = acoes.length;
	estado = e;
	movimentos.push(...novos);
	acoes.push(...novasAcoes);
	if (acoes.length > MAX_AUDITORIA) acoes = acoes.slice(-MAX_AUDITORIA);
	try {
		gravar();
	} catch (erro) {
		estado = antes;
		movimentos.length = nMovimentos;
		acoes = acoesAntes;
		acoes.length = nAcoes;
		throw erro;
	}
	if (novasAcoes.length) observador?.(novasAcoes);
	return r;
}

let observador: ((acoes: readonly AcaoDeAuditoria[]) => void) | null = null;
/** Chama `f` com as ações da equipe de cada transação, depois de gravadas (null para de chamar). */
export const observarAcoes = (f: typeof observador) => void (observador = f);

/** A loja do servidor dentro da transação (criada com o padrão se não existir). */
export const lojaNaTransacao = (t: Transacao, guildId: string): LojaDoServidor => (t.e.lojas[guildId] ??= padraoDaLoja());

// ---------- Textos ----------

/** "1.000 pontos" (ou "1 ponto"). */
export function formatarPontos(n: number): string {
	return `${n.toLocaleString('pt-BR')} ${Math.abs(n) === 1 ? 'ponto' : 'pontos'}`;
}

/** "KP-0001" */
export const idDoResgate = (numero: number) => `KP-${String(numero).padStart(4, '0')}`;

// ---------- Testes ----------

/** Esquece o que está na memória (os testes trocam a pasta de dados). */
export function _esquecerPontos() {
	estado = undefined;
	movimentos = [];
	acoes = [];
	ultimaCopia = '';
}
