import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mudarModulo, naPastaDeDados, verModulo } from '../armazenamento';
import { cifrar, decifrar } from '../util/cofre';
import type { TipoDePremio } from './formatos';

/**
 * O banco dos prêmios (Roleta Robux e Raspadinha Pix). Fica num arquivo só dele (data/premios.json),
 * fora dos backups do servidor: restaurar a estrutura nunca volta uma chave já usada para o estoque.
 *
 * Toda mudança passa por `transacao()`: trabalha numa cópia, sem esperar nada (duas compras ao mesmo
 * tempo nunca pegam a mesma chave), e só vale depois de gravada no disco. Um erro no meio desfaz tudo.
 * Prêmios nunca são apagados. Códigos, chaves Pix e nomes ficam cifrados.
 */

const COPIAS_DIARIAS = 14;
const MAX_MOVIMENTOS = 10_000;
const MAX_FALHAS = 300;
const MAX_EVENTOS = 3000;
export const MAX_CHAVES = 10_000;

export type StatusDaChave = 'disponivel' | 'reservada' | 'utilizada' | 'desativada';
export type StatusDoPremio = 'aguardando' | 'processando' | 'pago' | 'cancelado' | 'analise';

export interface Chave {
	numero: number;
	tipo: TipoDePremio;
	/** Resumo do código (com o sal deste banco): acha e compara sem abrir. */
	resumo: string;
	/** O código, cifrado. */
	codigo: string;
	/** Os 4 últimos caracteres. */
	final: string;
	valor: number;
	status: StatusDaChave;
	/** O prêmio que está com ela. */
	premio: number | null;
	criadaEm: number;
	criadaPor: string;
	mudouEm: number;
	motivo: string | null;
	/** O que o site disse dela. Sem isto, falta mandar (envio.ts). */
	site?: { em: number; estado: 'aceita' | 'recusada'; motivo: string | null } | null;
}

/** Uma chave que tem de sair do site. Fica aqui mesmo depois de removida do estoque, até o site responder. */
export interface Saida {
	tipo: TipoDePremio;
	numero: number;
	resumo: string;
	/** O código, cifrado. */
	codigo: string;
	final: string;
	/** O valor que o site tinha. */
	valor: number;
	porque: 'removida' | 'desativada' | 'valor' | 'cancelada';
	em: number;
}

export interface PassoDoPremio {
	em: number;
	/** null = o próprio bot. */
	por: string | null;
	de: StatusDoPremio | null;
	para: StatusDoPremio;
	nota: string | null;
}

/** loja = pedido lido na Ereemby · site = evento assinado · pagina = o cliente resgatou na página, sem compra ainda. */
export type OrigemDoPremio = 'loja' | 'site' | 'pagina';

export interface Premio {
	numero: number;
	tipo: TipoDePremio;
	/** A chave premiada do estoque (null = ainda não identificada). */
	chave: number | null;
	resumo: string | null;
	codigo: string | null;
	final: string | null;
	/** O valor cadastrado na chave na hora da reserva: editar a chave depois não muda o que já foi vendido. */
	valor: number | null;
	origem: OrigemDoPremio;
	/** As entregas e eventos que são este prêmio: a mesma entrega nunca vira dois. */
	ids: string[];
	pedidoId: string | null;
	/** Quanto o cliente pagou, em centavos. */
	pago: number | null;
	compradoEm: number;
	/** Quando o cliente resgatou na página. */
	resgatadoEm: number | null;
	/** O nome e o contato, cifrados. */
	dados: string;
	status: StatusDoPremio;
	/** Por que está em análise. */
	motivo: string | null;
	reembolsado: boolean;
	historico: PassoDoPremio[];
	/** O aviso no canal: 'novo' falta postar, 'mudou' falta atualizar. */
	aviso: 'novo' | 'mudou' | 'ok';
	/** Não posto antes disso (um resgate espera a compra aparecer). */
	avisarEm: number;
	canalId: string | null;
	mensagemId: string | null;
}

export interface DadosDoGanhador {
	nome: string | null;
	contato: string | null;
	/** Um contato diferente, informado depois. */
	outro: string | null;
}

/** Algo que chegou e não deu para tratar. Fica até alguém reprocessar ou dispensar. */
export interface Falha {
	id: string;
	em: number;
	tipo: TipoDePremio;
	/** Veio do navegador de alguém (e não do servidor do site): é o que sai primeiro quando a lista enche. */
	daPagina: boolean;
	motivo: string;
	/** O evento inteiro, cifrado, para reprocessar. */
	evento: string;
}

export interface Movimento {
	em: number;
	por: string | null;
	oQue: string;
	chave: number | null;
}

export type CanalDosPremios = TipoDePremio | 'pagamentos' | 'estoque';

export interface EstadoDosPremios {
	versao: 1;
	sal: string;
	/** O servidor que cuida dos prêmios: os dados não aparecem em nenhum outro. */
	guildId: string | null;
	config: {
		ativo: boolean;
		/** Compras pagas antes disso ficam de fora. */
		desde: number | null;
		produtos: Record<TipoDePremio, { id: string; nome: string }[]>;
	};
	/** Até onde já li os pedidos da loja (updated_at). */
	marca: string | null;
	/** Pedidos pagos em que a loja ainda não entregou o código. */
	esperando: Record<string, { tipo: TipoDePremio; desde: number; vistoEm: number }>;
	proximaChave: number;
	proximoPremio: number;
	chaves: Chave[];
	saindo?: Saida[];
	premios: Premio[];
	falhas: Falha[];
	movimentos: Movimento[];
	/** Eventos do site já tratados (id → quando). */
	eventos: Record<string, number>;
}

const vazio = (): EstadoDosPremios => ({
	versao: 1,
	sal: randomBytes(32).toString('hex'),
	guildId: null,
	config: { ativo: false, desde: null, produtos: { pix: [], robux: [] } },
	marca: null,
	esperando: {},
	proximaChave: 1,
	proximoPremio: 1,
	chaves: [],
	premios: [],
	falhas: [],
	movimentos: [],
	eventos: {},
});

// ---------- Arquivo ----------

const arquivo = () => naPastaDeDados('premios.json');
const pastaDasCopias = () => naPastaDeDados('backups-premios');
let estado: EstadoDosPremios | null = null;
let ultimaCopia = '';

function lerArquivo(caminho: string): EstadoDosPremios | null {
	try {
		const d = JSON.parse(fs.readFileSync(caminho, 'utf8')) as EstadoDosPremios;
		return d?.versao === 1 && Array.isArray(d.chaves) && Array.isArray(d.premios) && typeof d.sal === 'string' ? d : null;
	} catch {
		return null;
	}
}

function carregar(): EstadoDosPremios {
	if (estado) return estado;
	const doArquivo = lerArquivo(arquivo());
	if (doArquivo) return (estado = doArquivo);
	const existe = fs.existsSync(arquivo());
	const copias = fs.existsSync(pastaDasCopias()) ? fs.readdirSync(pastaDasCopias()).filter((n) => /^premios-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse() : [];
	for (const caminho of [`${arquivo()}.bak`, ...copias.map((n) => path.join(pastaDasCopias(), n))]) {
		const d = lerArquivo(caminho);
		if (!d) continue;
		if (existe) fs.renameSync(arquivo(), `${arquivo()}.corrompido-${Date.now()}`);
		console.warn(`⚠️ Prêmios: recuperei os dados de ${path.basename(caminho)}. Confira os últimos prêmios no painel.`);
		// Uma cópia pode ser de antes das últimas vendas: ninguém paga nada sem conferir
		d.config.ativo = false;
		gravar(d);
		return (estado = d);
	}
	// Com o arquivo estragado e sem cópia, começar do zero faria chaves já usadas parecerem novas
	if (existe) throw new Error('não consegui ler data/premios.json nem as cópias em data/backups-premios');
	return (estado = vazio());
}

function gravar(e: EstadoDosPremios) {
	const destino = arquivo();
	fs.mkdirSync(path.dirname(destino), { recursive: true });
	const tmp = `${destino}.tmp`;
	const fd = fs.openSync(tmp, 'w', 0o600);
	try {
		// Num arquivo grande, writeSync pode gravar só um pedaço; writeFileSync vai até o fim
		fs.writeFileSync(fd, JSON.stringify(e));
		fs.fsyncSync(fd);
	} finally {
		fs.closeSync(fd);
	}
	if (fs.existsSync(destino)) fs.copyFileSync(destino, `${destino}.bak`);
	fs.renameSync(tmp, destino);
	copiaDoDia();
}

function copiaDoDia() {
	const dia = new Date().toISOString().slice(0, 10);
	if (dia === ultimaCopia) return;
	try {
		const pasta = pastaDasCopias();
		fs.mkdirSync(pasta, { recursive: true });
		const nome = path.join(pasta, `premios-${dia}.json`);
		if (!fs.existsSync(nome)) fs.copyFileSync(arquivo(), nome);
		ultimaCopia = dia;
		const antigas = fs.readdirSync(pasta).filter((n) => /^premios-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse().slice(COPIAS_DIARIAS);
		for (const n of antigas) fs.rmSync(path.join(pasta, n), { force: true });
	} catch (e) {
		console.warn('⚠️ Prêmios: não consegui fazer a cópia do dia:', e instanceof Error ? e.message : String(e));
	}
}

// ---------- Uso ----------

/** O estado de agora, só para ler. */
export const premios = (): Readonly<EstadoDosPremios> => carregar();
export const daqui = (guildId: string) => carregar().guildId === guildId;

/** Um motivo que pode aparecer no painel. */
export class ErroDoPremio extends Error {}

/** Tudo ou nada. `mudar` não pode esperar nada (sem await). Devolver `SEM_MUDANCA` não grava. */
export const SEM_MUDANCA = Symbol('sem mudança');
export function transacao<T>(mudar: (e: EstadoDosPremios, agora: number) => T | typeof SEM_MUDANCA): T | null {
	const e = structuredClone(carregar());
	const r = mudar(e, Date.now());
	if (r === SEM_MUDANCA) return null;
	if (e.movimentos.length > MAX_MOVIMENTOS) e.movimentos = e.movimentos.slice(-MAX_MOVIMENTOS);
	for (let sobra = e.falhas.length - MAX_FALHAS; sobra > 0; sobra--) e.falhas.splice(Math.max(0, e.falhas.findIndex((f) => f.daPagina)), 1);
	const ids = Object.keys(e.eventos);
	if (ids.length > MAX_EVENTOS) for (const id of ids.slice(0, ids.length - MAX_EVENTOS)) delete e.eventos[id];
	gravar(e);
	estado = e;
	return r;
}

/** O resumo de um código: a Roleta e a Raspadinha nunca se misturam. */
export const resumir = (e: Readonly<EstadoDosPremios>, tipo: TipoDePremio, codigo: string) => createHmac('sha256', e.sal).update(`${tipo}:${codigo}`).digest('hex').slice(0, 40);

export const guardarCodigo = (codigo: string, resumo: string) => cifrar(codigo, `premio:codigo:${resumo}`);
export const abrirCodigo = (x: Readonly<Pick<Chave, 'codigo' | 'resumo'> | Pick<Premio, 'codigo' | 'resumo'>>) => decifrar(x.codigo, `premio:codigo:${x.resumo}`);
export const guardarGanhador = (numero: number, d: DadosDoGanhador) => cifrar(JSON.stringify(d), `premio:ganhador:${numero}`);
export function ganhadorDo(p: Readonly<Pick<Premio, 'dados' | 'numero'>>): DadosDoGanhador {
	const aberto = decifrar(p.dados, `premio:ganhador:${p.numero}`);
	return aberto ? (JSON.parse(aberto) as DadosDoGanhador) : { nome: null, contato: null, outro: null };
}

// ---------- Os canais de cada servidor ----------

export const MODULO_PREMIOS = 'premios';
interface CanaisDosPremios {
	canais: Record<CanalDosPremios, string | null>;
}
const semCanais = (): CanaisDosPremios => ({ canais: { pix: null, robux: null, pagamentos: null, estoque: null } });
export const canaisDosPremios = (guildId: string): Readonly<Record<CanalDosPremios, string | null>> => (verModulo<CanaisDosPremios>(guildId, MODULO_PREMIOS) ?? semCanais()).canais;
export const definirCanal = (guildId: string, qual: CanalDosPremios, id: string | null) => mudarModulo(guildId, MODULO_PREMIOS, semCanais, (d) => void (d.canais[qual] = id));

/** Para os testes: lê o arquivo de novo, como se o bot tivesse reiniciado. */
export function _esquecerPremios() {
	estado = null;
	ultimaCopia = '';
}
