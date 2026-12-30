import { randomBytes } from 'node:crypto';
import type { Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { MAX_CAIXAS, MAX_CONTAS, acharCaixa, aplicativoDe, auditar, erroDaConta, lerAutorizacao, lerEmails, mudarEmails, novoId, nomeDoServico, salvarAutorizacao, servicosDe, servidoresComEmails, verEmails } from './dados';
import { PROVEDORES, comecarCaixa, esquecerCaixa } from './monitor';
import { ErroDoEmail, type ProvedorId, type Tokens } from './provedores/comum';
import { VOLTA_DO_GOOGLE, enderecoDoGmail, linkDoGoogle, novoVerificador, trocarCodigoDoGoogle } from './provedores/google';
import { conferirLoginDaMicrosoft, pedirCodigoDaMicrosoft, type CodigoDeLogin } from './provedores/microsoft';
import { lerLinkDoSite, olharSite, site, type ItemDaLista } from './provedores/site';
import { servicoDoRemetente } from './servicos';

/**
 * Conectar uma caixa: o dono dela autoriza na página do Google ou da Microsoft (OAuth 2.0, só
 * leitura). O bot nunca vê nem pede a senha. A conexão começada vale 15 minutos e só para quem
 * começou.
 *
 * A caixa que o fornecedor mostra por um link (veja provedores/site.ts) não passa por isso: o link basta.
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

/** `esperar`: o site pediu para eu parar um pouco. */
type ErroDoLink = { erro: string; esperar?: boolean };
export type ResultadoDoSite = { caixaId: string; aviso: string | null; /** A caixa não existia. */ nova: boolean } | ErroDoLink;

/** Confere o link lendo a caixa. O erro sai pronto para mostrar, sem o link. */
async function conferirLink(colado: string): Promise<{ link: string; mensagens: Awaited<ReturnType<typeof olharSite>> } | ErroDoLink> {
	const lido = lerLinkDoSite(colado);
	if ('erro' in lido) return lido;
	try {
		return { link: lido.link, mensagens: await olharSite(lido.link) };
	} catch (e) {
		if (!(e instanceof ErroDoEmail)) throw e;
		return { erro: e.message, esperar: e.tipo === 'limite' };
	}
}

/** Um formulário só: conecta a caixa do link (ou usa a que já existe) e cadastra a conta nela. `calado`: quem chamou registra. */
export async function conectarPeloLink(guild: Guild, userId: string, o: { link: string; servicoId: string; endereco: string }, { calado = false } = {}): Promise<ResultadoDoSite> {
	const { servicoId, endereco } = o;
	const conferir = () => {
		const erro = erroDaConta(lerEmails(guild.id), servicoId, endereco);
		return erro ? { erro } : null;
	};
	const antes = conferir();
	if (antes) return antes;
	const lido = await conferirLink(o.link);
	if ('erro' in lido) return lido;
	const { link, mensagens } = lido;
	// O e-mail digitado é mesmo o desta caixa? Uma mensagem do serviço responde
	const servicos = servicosDe(verEmails(guild.id));
	const doServico = mensagens.filter((m) => servicoDoRemetente(servicos, m.de)?.id === servicoId).slice(0, 2);
	let aviso: string | null = doServico.length ? 'não consegui conferir o e-mail da conta. Peça um código no serviço para testar' : 'ainda não há mensagem deste serviço entre as mais novas da caixa. Peça um código no serviço para testar';
	try {
		const destinos: string[] = [];
		for (const m of doServico) destinos.push(...((await site.ler(link, m.id))?.para ?? []));
		if (destinos.includes(endereco)) aviso = null;
		else if (destinos.length) aviso = 'as últimas mensagens deste serviço foram para outro e-mail. Confira o e-mail da conta: se estiver errado, os códigos não chegam';
	} catch (e) {
		if (!(e instanceof ErroDoEmail)) throw e;
	}
	// Tudo pode ter mudado enquanto o site respondia. Daqui em diante, sem nada no meio
	const mudou = conferir();
	if (mudou) return mudou;
	const d = lerEmails(guild.id);
	const mesma = d.caixas.find((c) => c.provedor === 'site' && lerAutorizacao(c.id) === link);
	if (mesma && mesma.contas.length >= MAX_CONTAS) return { erro: `são até ${MAX_CONTAS} contas por caixa` };
	if (!mesma && d.caixas.length >= MAX_CAIXAS) return { erro: `são até ${MAX_CAIXAS} caixas por servidor` };
	const id = mesma?.id ?? novoId();
	const agora = Date.now();
	if (!mesma) salvarAutorizacao(id, link);
	mudarEmails(guild.id, (x) => {
		if (!mesma) {
			x.caixas.push({ id, provedor: 'site', endereco, nome: endereco, ativa: true, contas: [], autorizadaPor: userId, autorizadaEm: agora, conexao: { estado: 'ok', motivo: null, em: agora } });
			auditar(x, userId, `Conectou a caixa ${endereco} (${site.nome}), declarando ter a autorização do dono`);
		}
		acharCaixa(x, id)!.contas.push({ id: novoId(), servicoId, endereco });
		auditar(x, userId, `Adicionou a conta ${nomeDoServico(x, servicoId)} (${endereco}) na caixa ${acharCaixa(x, id)!.endereco}`);
	});
	comecarCaixa(id, null);
	if (calado) return { caixaId: id, aviso, nova: !mesma };
	if (!mesma) void registrarEvento(guild, 'emails.caixa', { cor: COR_DO_LOG.bom, por: userId, linhas: [['O que mudou', 'caixa conectada'], ['Caixa', escrito(endereco, 80)], ['Provedor', site.nome]] });
	void registrarEvento(guild, 'emails.config', { por: userId, linhas: [['O que mudou', 'conta adicionada'], ['Conta', escrito(nomeDoServico(d, servicoId), 40)], ['Caixa', escrito(mesma?.nome ?? endereco, 60)]] });
	return { caixaId: id, aviso, nova: !mesma };
}

export const MAX_LINKS_POR_VEZ = 25;
const AO_MESMO_TEMPO = 3;

/** O que aconteceu com cada e-mail da lista. */
export interface ItemConectado {
	endereco: string;
	situacao: 'pronto' | 'aviso' | 'ja' | 'erro';
	motivo: string | null;
}

/** Vários e-mails do mesmo serviço, cada um com o seu link. Um que falha não segura os outros. */
export async function conectarVarios(guild: Guild, userId: string, servicoId: string, lista: readonly ItemDaLista[]): Promise<ItemConectado[]> {
	const feitos: ItemConectado[] = [];
	const unicos = lista.filter((x, n) => lista.findIndex((y) => y.endereco === x.endereco) === n);
	let caixasNovas = 0;
	let parar = false;
	const um = async ({ endereco, link }: ItemDaLista): Promise<ItemConectado> => {
		if (!link) return { endereco, situacao: 'erro', motivo: 'não achei o link deste e-mail na lista' };
		if (verEmails(guild.id)?.caixas.some((c) => c.contas.some((k) => k.servicoId === servicoId && k.endereco === endereco))) return { endereco, situacao: 'ja', motivo: null };
		if (parar) return { endereco, situacao: 'erro', motivo: 'o site da caixa pediu para esperar: mande de novo daqui a alguns minutos' };
		const r = await conectarPeloLink(guild, userId, { link, servicoId, endereco }, { calado: true });
		if ('erro' in r) {
			if (r.esperar) parar = true;
			return { endereco, situacao: 'erro', motivo: r.erro };
		}
		if (r.nova) caixasNovas++;
		return { endereco, situacao: r.aviso ? 'aviso' : 'pronto', motivo: r.aviso };
	};
	let proximo = 0;
	const trabalhar = async () => {
		while (proximo < unicos.length) {
			const n = proximo++;
			feitos[n] = await um(unicos[n]);
		}
	};
	await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhar));
	const novos = feitos.filter((x) => x.situacao === 'pronto' || x.situacao === 'aviso');
	if (novos.length) {
		const quais = novos.slice(0, 10).map((x) => escrito(x.endereco, 60)).join(', ') + (novos.length > 10 ? ` e mais ${novos.length - 10}` : '');
		void registrarEvento(guild, caixasNovas ? 'emails.caixa' : 'emails.config', {
			cor: COR_DO_LOG.bom,
			por: userId,
			linhas: [['O que mudou', `${novos.length} ${novos.length === 1 ? 'conta adicionada' : 'contas adicionadas'} por lista`], ['Serviço', escrito(nomeDoServico(verEmails(guild.id), servicoId), 40)], ['Contas', quais], ['Caixas novas', String(caixasNovas)]],
		});
	}
	return feitos;
}

/** Troca o link de uma caixa que já existe: as contas e os pedidos ligados ficam. */
export async function trocarLink(guild: Guild, userId: string, caixaId: string, colado: string): Promise<ResultadoDoSite> {
	const lido = await conferirLink(colado);
	if ('erro' in lido) return lido;
	const d = verEmails(guild.id);
	const caixa = acharCaixa(d, caixaId);
	if (caixa?.provedor !== 'site') return { erro: 'essa caixa não existe mais' };
	if (d!.caixas.some((c) => c.id !== caixaId && c.provedor === 'site' && lerAutorizacao(c.id) === lido.link)) return { erro: 'esse link já é de outra caixa daqui' };
	const agora = Date.now();
	salvarAutorizacao(caixaId, lido.link);
	mudarEmails(guild.id, (x) => {
		Object.assign(acharCaixa(x, caixaId)!, { conexao: { estado: 'ok', motivo: null, em: agora }, autorizadaPor: userId, autorizadaEm: agora });
		auditar(x, userId, `Reconectou a caixa ${caixa.endereco} (${site.nome}), declarando ter a autorização do dono`);
	});
	comecarCaixa(caixaId, null);
	void registrarEvento(guild, 'emails.caixa', { cor: COR_DO_LOG.bom, por: userId, linhas: [['O que mudou', 'caixa reconectada'], ['Caixa', escrito(caixa.endereco, 80)], ['Provedor', site.nome]] });
	return { caixaId, aviso: null, nova: false };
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
