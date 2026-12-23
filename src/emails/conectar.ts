import { randomBytes } from 'node:crypto';
import type { Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { MAX_CAIXAS, acharCaixa, aplicativoDe, auditar, lerAutorizacao, mudarEmails, novoId, salvarAutorizacao, servidoresComEmails, verEmails } from './dados';
import { PROVEDORES, comecarCaixa, esquecerCaixa } from './monitor';
import { ErroDoEmail, type ProvedorId, type Tokens } from './provedores/comum';
import { VOLTA_DO_GOOGLE, enderecoDoGmail, linkDoGoogle, novoVerificador, trocarCodigoDoGoogle } from './provedores/google';
import { conferirLoginDaMicrosoft, pedirCodigoDaMicrosoft, type CodigoDeLogin } from './provedores/microsoft';

/**
 * Conectar uma caixa: o dono dela autoriza na página do Google ou da Microsoft (OAuth 2.0, só
 * leitura). O bot nunca vê nem pede a senha. A conexão começada vale 15 minutos e só para quem
 * começou.
 */

const VALE_POR = 15 * 60_000;

interface Comecada {
	guildId: string;
	provedor: ProvedorId;
	nome: string;
	/** Reconectar esta caixa (null = é uma nova). */
	caixaId: string | null;
	em: number;
	google?: { estado: string; verificador: string; link: string };
	microsoft?: CodigoDeLogin;
}

const comecadas = new Map<string, Comecada>();
const chaveDe = (guildId: string, userId: string) => `${guildId}:${userId}`;

export function conexaoComecada(guildId: string, userId: string): Comecada | null {
	const c = comecadas.get(chaveDe(guildId, userId));
	if (!c) return null;
	if (Date.now() - c.em < VALE_POR) return c;
	comecadas.delete(chaveDe(guildId, userId));
	return null;
}

export const cancelarConexao = (guildId: string, userId: string) => void comecadas.delete(chaveDe(guildId, userId));

/** Começa: gera o link do Google ou pede o código da Microsoft. */
export async function comecarConexao(guildId: string, userId: string, provedor: ProvedorId, o: { nome: string; caixaId?: string }): Promise<Comecada> {
	const app = aplicativoDe(provedor);
	if (!app) throw new ErroDoEmail(`o aplicativo do ${PROVEDORES[provedor].nome} ainda não foi configurado`, 'aplicativo');
	if (!o.caixaId && (verEmails(guildId)?.caixas.length ?? 0) >= MAX_CAIXAS) throw new ErroDoEmail(`são até ${MAX_CAIXAS} caixas por servidor`, 'outro');
	const c: Comecada = { guildId, provedor, nome: o.nome, caixaId: o.caixaId ?? null, em: Date.now() };
	if (provedor === 'google') {
		const estado = randomBytes(24).toString('base64url');
		const verificador = novoVerificador();
		c.google = { estado, verificador, link: linkDoGoogle(app, estado, verificador) };
	} else c.microsoft = await pedirCodigoDaMicrosoft(app);
	for (const [k, x] of comecadas) if (Date.now() - x.em > VALE_POR) comecadas.delete(k);
	comecadas.set(chaveDe(guildId, userId), c);
	return c;
}

/** O código que está no endereço colado, se ele é da conexão que esta pessoa começou. */
export function lerEnderecoColado(colado: string, estado: string): { codigo: string } | { erro: string } {
	let u: URL;
	try {
		u = new URL(colado.trim());
	} catch {
		return { erro: 'isso não parece um endereço: copie tudo o que está na barra do navegador, começando por http://127.0.0.1' };
	}
	if (u.origin !== new URL(VOLTA_DO_GOOGLE).origin) return { erro: 'o endereço certo começa com http://127.0.0.1:53682: ele aparece depois que você autoriza, numa página que não abre' };
	if (u.searchParams.get('state') !== estado) return { erro: 'esse endereço é de outra tentativa: abra o link de novo e copie o endereço novo' };
	if (u.searchParams.get('error')) return { erro: 'a autorização foi recusada na tela do Google' };
	const codigo = u.searchParams.get('code');
	return codigo ? { codigo } : { erro: 'o endereço veio sem o código: abra o link e autorize de novo' };
}

export type Resultado = { situacao: 'pronta'; caixaId: string; endereco: string } | { situacao: 'esperando' } | { situacao: 'erro'; motivo: string; /** Dá para tentar de novo sem recomeçar. */ continua: boolean };

const falhou = (e: unknown, continua: boolean): Resultado => {
	if (!(e instanceof ErroDoEmail)) throw e;
	return { situacao: 'erro', motivo: e.tipo === 'reconectar' ? 'o código da autorização venceu ou já foi usado: comece de novo' : e.message, continua: continua && (e.tipo === 'rede' || e.tipo === 'limite') };
};

export async function terminarComGoogle(guild: Guild, userId: string, colado: string): Promise<Resultado> {
	const c = conexaoComecada(guild.id, userId);
	const app = aplicativoDe('google');
	if (!c?.google || !app) return { situacao: 'erro', motivo: 'essa conexão venceu: comece de novo', continua: false };
	const lido = lerEnderecoColado(colado, c.google.estado);
	if ('erro' in lido) return { situacao: 'erro', motivo: lido.erro, continua: true };
	try {
		const tokens = await trocarCodigoDoGoogle(app, lido.codigo, c.google.verificador);
		return guardar(guild, userId, c, tokens, await enderecoDoGmail(tokens.acesso));
	} catch (e) {
		return falhou(e, false);
	}
}

export async function terminarComMicrosoft(guild: Guild, userId: string): Promise<Resultado> {
	const c = conexaoComecada(guild.id, userId);
	const app = aplicativoDe('microsoft');
	if (!c?.microsoft || !app || c.microsoft.venceEm < Date.now()) return { situacao: 'erro', motivo: 'o código venceu: comece de novo', continua: false };
	try {
		const r = await conferirLoginDaMicrosoft(app, c.microsoft.dispositivo);
		if (r.situacao === 'esperando') return { situacao: 'esperando' };
		if (r.situacao === 'pronto') return guardar(guild, userId, c, r.tokens, r.endereco);
		return { situacao: 'erro', motivo: r.situacao === 'recusado' ? 'a autorização foi recusada na tela da Microsoft' : 'o código venceu ou já foi usado: comece de novo', continua: false };
	} catch (e) {
		return falhou(e, true);
	}
}

/** Outra caixa conectada usa esta mesma conta? No Google, revogar derruba a autorização de todas. */
const emUsoEmOutra = (provedor: ProvedorId, endereco: string, menos: string | null) => servidoresComEmails().some((g) => verEmails(g)!.caixas.some((x) => x.id !== menos && x.provedor === provedor && x.endereco === endereco));

/** Sem nada no meio: ou a caixa e a autorização entram juntas, ou nenhuma. */
function guardar(guild: Guild, userId: string, c: Comecada, tokens: Tokens & { renovacao: string }, endereco: string): Resultado {
	const d = verEmails(guild.id);
	const jogarFora = (motivo: string): Resultado => {
		if (!emUsoEmOutra(c.provedor, endereco, null)) void PROVEDORES[c.provedor].revogar?.(tokens.renovacao).catch(() => {});
		return { situacao: 'erro', motivo, continua: false };
	};
	const antiga = c.caixaId ? acharCaixa(d, c.caixaId) : undefined;
	if (c.caixaId && !antiga) return jogarFora('essa caixa foi removida enquanto você autorizava');
	if (antiga && antiga.endereco !== endereco) return jogarFora(`você entrou com outra conta: para reconectar, entre com ${escrito(antiga.endereco, 80)}`);
	if (!antiga && d?.caixas.some((x) => x.endereco === endereco && x.provedor === c.provedor)) return jogarFora('essa caixa já está conectada');
	if (!antiga && (d?.caixas.length ?? 0) >= MAX_CAIXAS) return jogarFora(`são até ${MAX_CAIXAS} caixas por servidor`);
	const id = antiga?.id ?? novoId();
	const agora = Date.now();
	salvarAutorizacao(id, tokens.renovacao);
	mudarEmails(guild.id, (x) => {
		const conexao = { estado: 'ok' as const, motivo: null, em: agora };
		const atual = acharCaixa(x, id);
		if (atual) Object.assign(atual, { conexao, autorizadaPor: userId, autorizadaEm: agora });
		else x.caixas.push({ id, provedor: c.provedor, endereco, nome: c.nome || endereco, ativa: true, contas: [], autorizadaPor: userId, autorizadaEm: agora, conexao });
		auditar(x, userId, `${antiga ? 'Reconectou' : 'Conectou'} a caixa ${endereco} (${PROVEDORES[c.provedor].nome}), declarando ter a autorização do dono`);
	});
	comecarCaixa(id, tokens);
	cancelarConexao(guild.id, userId);
	void registrarEvento(guild, 'emails.caixa', { cor: COR_DO_LOG.bom, por: userId, linhas: [['O que mudou', antiga ? 'caixa reconectada' : 'caixa conectada'], ['Caixa', escrito(endereco, 80)], ['Provedor', PROVEDORES[c.provedor].nome]] });
	return { situacao: 'pronta', caixaId: id, endereco };
}

/** Tira a caixa, as contas, os pedidos ligados e a autorização (aqui e no provedor, quando ele deixa). */
export async function removerCaixa(guild: Guild, userId: string, caixaId: string): Promise<{ endereco: string; revogada: boolean } | null> {
	const caixa = acharCaixa(verEmails(guild.id), caixaId);
	if (!caixa) return null;
	const { endereco, provedor } = caixa;
	const renovacao = lerAutorizacao(caixaId);
	salvarAutorizacao(caixaId, null);
	mudarEmails(guild.id, (x) => {
		x.caixas = x.caixas.filter((k) => k.id !== caixaId);
		x.vinculos = x.vinculos.filter((v) => v.caixaId !== caixaId);
		auditar(x, userId, `Removeu a caixa ${endereco}`);
	});
	esquecerCaixa(caixaId);
	void registrarEvento(guild, 'emails.caixa', { cor: COR_DO_LOG.atencao, por: userId, linhas: [['O que mudou', 'caixa removida'], ['Caixa', escrito(endereco, 80)]] });
	const revogar = PROVEDORES[provedor].revogar;
	if (!revogar || !renovacao || emUsoEmOutra(provedor, endereco, caixaId)) return { endereco, revogada: false };
	return { endereco, revogada: await revogar(renovacao).then(() => true, () => false) };
}

/** Para os testes. */
export const _esquecerConexoes = () => comecadas.clear();
