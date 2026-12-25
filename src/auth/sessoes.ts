import { createHash } from 'node:crypto';
import type { Client, Guild } from 'discord.js';
import { escrito } from '../logs/registrar';
import { cifrar, decifrar } from '../util/cofre';
import { servidorPronto } from '../util/discord';
import { segundos } from '../util/texto';
import type { Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problemaDoBanco, rodar, todos, transacao, um } from './banco';
import { acertarCargos, type Acerto } from './cargos';
import { registrarConta } from './contas';
import { CERTO_PADRAO, ERRO_PADRAO, credenciais, lerAplicativo, lerConfig, mudarAplicativo, mudarConfig, preencher } from './dados';
import { anotar } from './eventos';
import { ErroDoLogin, enderecoDoLogin, identificar, sortearVerificador, type Credenciais, type Identidade } from './oauth';
import { buscarRetornos, enderecoDeRetorno, novoEstado, problemaFixoDoWorker, responderPagina, type RespostaDaPagina, type Retorno } from './site';

/**
 * Uma sessão é um login começado: nasce no clique, só vale para quem clicou, por 10 minutos e uma vez. Fica no banco (sem
 * o endereço dela, só uma impressão digital), então um login começado antes de o bot reiniciar termina normalmente.
 */

export const VALE_A_SESSAO = 10 * 60_000;
/** Sessões que a mesma pessoa pode abrir no tempo de uma. */
const MAX_POR_PESSOA = 5;
const AO_MESMO_TEMPO = 3;
const USO_DO_VERIFICADOR = 'auth:pkce';
/** Os testes encurtam. `folga`: quem autorizou no último segundo ainda termina. */
export const ritmoDosRetornos = { rapido: 2000, lento: 5000, recente: 3 * 60_000, folga: 60_000, maior: 15_000 };

const ABERTAS = "situacao IN ('aberta', 'conferindo')";
interface Sessao {
	id: string;
	guild: string;
	pessoa: string;
	canal: string | null;
	situacao: 'aberta' | 'conferindo' | 'concluida' | 'falhou' | 'cancelada' | 'expirada';
	verificador: string | null;
	criada: number;
	ate: number;
}
const impressao = (id: string) => createHash('sha256').update(id).digest('base64url');
const fechar = (id: string, situacao: Sessao['situacao']) => rodar(`UPDATE sessoes SET situacao = ?, fim = ?, verificador = NULL WHERE id = ? AND ${ABERTAS}`, situacao, Date.now(), id) > 0;

// ---------- Abrir ----------

/** A resposta que só a pessoa vê, para trocar pelo resultado (o Discord deixa por 15 minutos). */
interface Resposta {
	editar(p: Painel): Promise<unknown>;
	ate: number;
}
const respostas = new Map<string, Resposta>();
/** Os logins que estou conferindo agora, pelo id que o site usa. */
const andando = new Map<string, Promise<void>>();
/** As sessões deles: até terminar, a pessoa não abre outra. */
const conferindo = new Set<string>();

export type Abertura = { id: string; link: string; ate: number } | { recusa: 'fora' | 'conferindo' } | { recusa: 'muitas'; ate: number };

/** Começa um login. O que a pessoa tinha aberto neste servidor deixa de valer. */
export function abrirSessao(guild: Guild, pessoa: string, canalId: string | null, agora = Date.now()): Abertura {
	const c = credenciais(guild.client.user.id);
	const retorno = enderecoDeRetorno();
	const ate = agora + VALE_A_SESSAO;
	const novo = novoEstado(ate);
	if (problemaDoBanco() || !c || !retorno || !novo || lerAplicativo().conferido?.problema || problemaFixoDoWorker()) return { recusa: 'fora' };
	const r = transacao((): Abertura | null => {
		const abertas = todos<Sessao>(`SELECT * FROM sessoes WHERE guild = ? AND pessoa = ? AND ${ABERTAS}`, guild.id, pessoa);
		if (abertas.some((s) => conferindo.has(s.id))) return { recusa: 'conferindo' };
		const recentes = todos<{ criada: number }>('SELECT criada FROM sessoes WHERE pessoa = ? AND criada > ? ORDER BY criada', pessoa, agora - VALE_A_SESSAO);
		if (recentes.length >= MAX_POR_PESSOA) return { recusa: 'muitas', ate: recentes[recentes.length - MAX_POR_PESSOA].criada + VALE_A_SESSAO };
		for (const s of abertas) {
			fechar(s.id, 'cancelada');
			respostas.delete(s.id);
		}
		return null;
	});
	if (r) return r;
	const verificador = sortearVerificador();
	const id = impressao(novo.id);
	rodar("INSERT INTO sessoes (id, guild, pessoa, canal, situacao, verificador, criada, ate) VALUES (?, ?, ?, ?, 'aberta', ?, ?, ?)", id, guild.id, pessoa, canalId, cifrar(verificador, USO_DO_VERIFICADOR), agora, ate);
	anotar(guild, 'iniciada', { pessoa, linhas: [['Canal', canalId && `<#${canalId}>`], ['O link vale até', `<t:${segundos(ate)}:T>`]] });
	return { id, link: enderecoDoLogin({ clientId: c.clientId, retorno, estado: novo.estado, verificador }), ate };
}
export const aoTerminar = (id: string, editar: Resposta['editar']) => void respostas.set(id, { editar, ate: Date.now() + 14 * 60_000 });

export const sessoesAbertas = (guildId: string): number => um<{ n: number }>(`SELECT COUNT(*) AS n FROM sessoes WHERE guild = ? AND ${ABERTAS}`, guildId)!.n;
/** Encerra os logins abertos deste servidor: quem estava no meio toca no botão de novo. */
export function encerrarSessoes(guildId: string): number {
	const abertas = todos<Sessao>(`SELECT * FROM sessoes WHERE guild = ? AND situacao = 'aberta'`, guildId);
	for (const s of abertas) {
		fechar(s.id, 'cancelada');
		responder(s.id, AVISOS.encerrada);
	}
	return abertas.length;
}

// ---------- Terminar ----------

/** O que a pessoa vê no fim, no navegador e no Discord. */
export interface Desfecho {
	certo: boolean;
	titulo: string;
	/** Aceita a formatação do Discord; na página vai o texto puro. */
	texto: string;
	/** Dá para tentar de novo agora. */
	deNovo?: boolean;
	link?: string;
	rotulo?: string;
}
const DE_NOVO = 'Volte ao Discord e toque no botão de novo.';
const AVISOS = {
	naoVale: { certo: false, titulo: 'Esse link não vale mais', texto: `Você já usou esse link, pediu outro, ou o tempo acabou. ${DE_NOVO}`, deNovo: true },
	venceu: { certo: false, titulo: 'O tempo acabou', texto: 'Cada link vale por 10 minutos. Peça outro para continuar.', deNovo: true },
	encerrada: { certo: false, titulo: 'Comece de novo', texto: 'A equipe reiniciou a verificação. Peça outro link para continuar.', deNovo: true },
	jaFoi: { certo: true, titulo: 'Conta verificada', texto: 'Pode voltar ao Discord.' },
	fora: { certo: false, titulo: 'A verificação está fora do ar', texto: 'Não é nada com a sua conta. Tente mais tarde.' },
} as const satisfies Record<string, Desfecho>;

let montar: (d: Desfecho, guild: Guild | undefined) => Painel;
/** Quem desenha o resultado no Discord (publico.ts). */
export const desenharCom = (f: typeof montar) => void (montar = f);

function responder(id: string, d: Desfecho, guild?: Guild) {
	const r = respostas.get(id);
	respostas.delete(id);
	if (r && r.ate > Date.now()) void r.editar(montar(d, guild)).catch(() => {});
}

/** O texto do painel sem a formatação do Discord, para a página. */
export const textoPuro = (t: string, guild: Guild | undefined): string =>
	t
		.replace(/<a?:\w+:\d+>\s?/g, '')
		.replace(/<@&(\d+)>/g, (_, id: string) => `@${guild?.roles.cache.get(id)?.name ?? 'cargo'}`)
		.replace(/<#(\d+)>/g, (_, id: string) => `#${guild?.channels.cache.get(id)?.name ?? 'canal'}`)
		.replace(/<@!?\d+>/g, 'você')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/^(?:#{1,3}|-#|>)\s+/gm, '')
		.replace(/\\([^\w\s])|\*+|__|~~|\|\||`/g, '$1');

/** Um motivo curto (para o histórico) e o que a pessoa lê. */
class NaoDeu extends Error {
	constructor(
		readonly motivo: string,
		readonly paraAPessoa: string,
		readonly titulo = 'Não deu certo',
		readonly deNovo = true,
	) {
		super(motivo);
	}
}

/** Traduz o que o login respondeu. O que é culpa da configuração vira aviso para a equipe. */
export function explicarLogin(e: ErroDoLogin): NaoDeu {
	switch (e.tipo) {
		case 'segredo':
			return new NaoDeu('o Discord recusou o Client Secret', 'a verificação está fora do ar agora, e a equipe já foi avisada', 'A verificação está fora do ar', false);
		case 'codigo':
			return new NaoDeu(e.message, 'o link venceu ou já foi usado');
		case 'escopo':
			return new NaoDeu(e.message, 'faltou autorizar o acesso ao seu nome e ao seu ID');
		case 'fora':
		case 'limite':
			return new NaoDeu(e.message, 'o Discord não respondeu agora. Espere um minuto');
		default:
			return new NaoDeu(e.message, 'o Discord não confirmou o login');
	}
}
/** Um problema que só a equipe resolve: aparece no painel, no Diagnóstico e no Olho de Deus. */
export function avisarFalhaDoLogin(guild: Guild, e: ErroDoLogin) {
	if (e.tipo === 'codigo' || e.tipo === 'escopo') return;
	if (e.tipo === 'segredo') mudarAplicativo((d) => (d.conferido = { em: Date.now(), problema: e.message }));
	mudarConfig(guild.id, (c) => (c.ultimoErro = { em: Date.now(), motivo: `Login do Discord: ${e.message}` }));
	anotar(guild, 'api', { certo: false, detalhe: `login do Discord: ${e.message}` });
}

/** Do código até quem é a pessoa. */
export async function conferirIdentidade(c: Credenciais, codigo: string, verificador: string | null): Promise<Identidade> {
	const retorno = enderecoDeRetorno();
	if (!retorno || !verificador) throw new ErroDoLogin('codigo', 'o link venceu ou já foi usado');
	return identificar(c, { codigo, verificador, retorno });
}

const quantoDurou = (ms: number) => (ms < 90_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

/** A identidade confere: guarda, dá os cargos e monta a resposta. */
async function concluir(guild: Guild, s: Sessao, p: Identidade): Promise<Desfecho> {
	const c = lerConfig(guild.id);
	const antes = transacao(() => (fechar(s.id, 'concluida') ? { conta: registrarConta(guild.id, p, c.validade) } : null));
	if (!antes) return AVISOS.naoVale;
	const { conta } = antes;
	if (/^(?:Login do Discord|Site): /.test(c.ultimoErro?.motivo ?? '')) mudarConfig(guild.id, (x) => (x.ultimoErro = null));
	const nova = !conta || conta.situacao === 'desvinculada';
	anotar(guild, 'concluida', { pessoa: p.id, detalhe: nova ? null : 'renovou a verificação', linhas: [['Nome no Discord', `\`${p.nome}\``], ['Levou', quantoDurou(Date.now() - s.criada)], ['Vale até', c.validade && `<t:${segundos(Date.now() + c.validade * 86_400_000)}:D>`]] });
	if (nova) anotar(guild, 'vinculada', { pessoa: p.id, linhas: [['Nome no Discord', `\`${p.nome}\``]] });
	return { ...mensagemDeCerto(guild, p, await acertarCargos(guild, p.id)), ...(s.canal ? { link: `https://discord.com/channels/${guild.id}/${s.canal}` } : {}) };
}

export function mensagemDeCerto(guild: Guild, p: Pick<Identidade, 'id' | 'nome' | 'apelido'>, a: Acerto): Desfecho {
	const c = lerConfig(guild.id);
	const cargos = c.dar.filter((id) => guild.roles.cache.has(id)).map((id) => `<@&${id}>`).join(' ');
	const texto = preencher(c.certo || CERTO_PADRAO, { servidor: escrito(guild.name, 80), pessoa: escrito(p.apelido ?? p.nome, 40), cargos: cargos || 'nenhum' });
	const resto = a.falhas.length ? '\n\nMas não consegui liberar o seu acesso agora. A equipe já foi avisada, e eu tento de novo sozinho.' : a.esperando ? `\n\nFalta uma coisa: ${a.esperando.startsWith('a pessoa ainda') ? 'aceite as regras do servidor, e eu libero o acesso na hora' : 'entre no servidor, e eu libero o acesso na hora'}.` : '';
	return { certo: true, titulo: 'Conta verificada', texto: texto + resto };
}

async function terminar(client: Client<true>, r: Retorno): Promise<{ desfecho: Desfecho; sessao: Sessao | null; guild?: Guild }> {
	const s = um<Sessao>('SELECT * FROM sessoes WHERE id = ?', impressao(r.id));
	if (!s || s.situacao === 'cancelada' || s.situacao === 'expirada' || s.situacao === 'falhou') return { desfecho: AVISOS.naoVale, sessao: null };
	// Já terminei este, mas a resposta não tinha chegado ao site
	if (s.situacao === 'concluida') return { desfecho: AVISOS.jaFoi, sessao: null };
	const guild = servidorPronto(client, s.guild);
	const cred = credenciais(client.user.id);
	if (!guild || !cred) {
		fechar(s.id, 'falhou');
		return { desfecho: AVISOS.fora, sessao: s };
	}
	conferindo.add(s.id);
	try {
		if (s.ate + ritmoDosRetornos.folga < Date.now()) {
			fechar(s.id, 'expirada');
			anotar(guild, 'expirada', { certo: false, pessoa: s.pessoa, detalhe: 'o link venceu antes de a pessoa terminar' });
			return { desfecho: AVISOS.venceu, sessao: s, guild };
		}
		if ('erro' in r.dados) throw r.dados.erro === 'negado' ? new NaoDeu('a pessoa não autorizou', 'você não autorizou no Discord', 'Você não autorizou') : new NaoDeu('o Discord cancelou o login', 'o Discord cancelou o login');
		rodar("UPDATE sessoes SET situacao = 'conferindo' WHERE id = ?", s.id);
		const p = await conferirIdentidade(cred, r.dados.codigo, decifrar(s.verificador, USO_DO_VERIFICADOR));
		// Quem lê a página pode ser a outra pessoa: não digo quem é ninguém
		if (p.id !== s.pessoa) throw new NaoDeu('outra conta do Discord fez o login', 'o login foi feito com uma conta do Discord diferente da que tocou no botão. Nada foi registrado', 'Essa conta não é a mesma');
		return { desfecho: await concluir(guild, s, p), sessao: s, guild };
	} catch (e) {
		if (e instanceof ErroDoLogin) avisarFalhaDoLogin(guild, e);
		else if (!(e instanceof NaoDeu)) console.error('Auth: erro ao terminar um login:', explicarErro(e));
		const x = e instanceof NaoDeu ? e : e instanceof ErroDoLogin ? explicarLogin(e) : new NaoDeu('erro inesperado', 'algo deu errado aqui. Espere um minuto');
		// Já não estava aberta: ou a conta ficou verificada antes do erro, ou os dados da pessoa foram apagados no meio
		if (!fechar(s.id, 'falhou')) return { desfecho: um<Sessao>('SELECT * FROM sessoes WHERE id = ?', s.id)?.situacao === 'concluida' ? AVISOS.jaFoi : AVISOS.naoVale, sessao: s, guild };
		anotar(guild, 'falhou', { certo: false, pessoa: s.pessoa, detalhe: x.motivo });
		const texto = preencher(lerConfig(guild.id).erro || ERRO_PADRAO, { servidor: escrito(guild.name, 80), motivo: x.paraAPessoa });
		return { desfecho: { certo: false, titulo: x.titulo, texto: `${texto}${x.deNovo ? `${/[.!?]$/.test(texto) ? '' : '.'} ${DE_NOVO}` : ''}`, deNovo: x.deNovo }, sessao: s, guild };
	} finally {
		conferindo.delete(s.id);
	}
}

/** Respostas prontas que o site ainda não recebeu. Depois de um tempo ninguém mais está olhando a página. */
const prontas = new Map<string, { pagina: RespostaDaPagina; ate: number }>();
const GUARDAR_A_RESPOSTA = 15 * 60_000;
let daPagina: ((client: Client<true>, r: Retorno) => Promise<Desfecho>) | null = null;
/** Quem trata os logins que começaram na página de contingência (a migração). */
export const tratarLoginDaPagina = (f: typeof daPagina) => void (daPagina = f);

async function tratar(client: Client<true>, r: Retorno) {
	let pagina = prontas.get(r.id)?.pagina;
	if (!pagina) {
		const { desfecho: d, sessao, guild }: Awaited<ReturnType<typeof terminar>> = r.daPagina ? { desfecho: (await daPagina?.(client, r)) ?? AVISOS.fora, sessao: null } : await terminar(client, r);
		if (sessao) responder(sessao.id, d, guild);
		pagina = { certo: d.certo, titulo: d.titulo, texto: textoPuro(d.texto, guild), link: d.link ?? null, ...(d.rotulo ? { rotulo: d.rotulo } : {}) };
		if (prontas.size >= 500) prontas.clear();
		prontas.set(r.id, { pagina, ate: Date.now() + GUARDAR_A_RESPOSTA });
	}
	await responderPagina(r.id, pagina);
	prontas.delete(r.id);
}

// ---------- Buscar no site ----------

let falhas = 0;
let ultimaBusca = 0;
let buscando: Promise<void> | null = null;
let paginaAberta = () => false;
/** A página de contingência está no ar? Aí alguém pode entrar sem ter tocado em nenhum botão. */
export const buscarTambemQuando = (f: () => boolean) => void (paginaAberta = f);
/** Por que não consigo buscar os logins no site (null = consigo, ou não precisei). */
let motivoDaFalha: string | null = null;
export const falhaDoSite = () => (falhas >= 3 ? motivoDaFalha : null);

function estaNaHora(agora: number, primeira: boolean): boolean {
	for (const [id, x] of prontas) if (x.ate < agora) prontas.delete(id);
	const nova = um<{ em: number | null }>(`SELECT MAX(criada) AS em FROM sessoes WHERE ${ABERTAS}`)?.em ?? null;
	// Ao ligar, confere uma vez: alguém pode ter ficado sem resposta quando o bot desligou
	if (nova === null && !paginaAberta() && !prontas.size && !primeira) return false;
	const { rapido, lento, recente, maior } = ritmoDosRetornos;
	const ritmo = nova !== null && agora - nova < recente ? rapido : lento;
	return agora - ultimaBusca >= (falhas ? Math.min(ritmo * 2 ** Math.min(falhas, 5), maior) : ritmo) * 0.9;
}

async function buscar(client: Client<true>) {
	ultimaBusca = Date.now();
	let itens: Retorno[];
	try {
		itens = await buscarRetornos();
	} catch (e) {
		motivoDaFalha = explicarErro(e);
		// Uma falha passageira não vira aviso: só na terceira seguida
		if (++falhas === 3)
			for (const { guild } of todos<{ guild: string }>(`SELECT DISTINCT guild FROM sessoes WHERE ${ABERTAS}`)) {
				const g = servidorPronto(client, guild);
				if (!g) continue;
				mudarConfig(guild, (c) => (c.ultimoErro = { em: Date.now(), motivo: `Site: ${motivoDaFalha}` }));
				anotar(g, 'api', { certo: false, detalhe: `não consigo buscar os logins no site: ${motivoDaFalha}` });
			}
		return;
	}
	falhas = 0;
	motivoDaFalha = null;
	for (const r of itens) {
		if (andando.size >= AO_MESMO_TEMPO) return;
		if (andando.has(r.id)) continue;
		const feito = tratar(client, r)
			.catch((e) => console.warn('Auth: não consegui responder a página do login:', explicarErro(e)))
			.finally(() => andando.delete(r.id));
		andando.set(r.id, feito);
	}
}

/** Uma volta: busca no site só quando há alguém no meio de um login, ou esperando a resposta. */
export function rodadaDosRetornos(client: Client<true>): Promise<void> {
	if (problemaDoBanco() || (!buscando && !estaNaHora(Date.now(), !ultimaBusca && !!credenciais(client.user.id)))) return Promise.resolve();
	buscando ??= buscar(client).finally(() => (buscando = null));
	return buscando;
}

/** Os links que venceram sem ninguém voltar. */
export function expirarSessoes(client: Client<true>, agora = Date.now()): number {
	const vencidas = todos<Sessao>(`SELECT * FROM sessoes WHERE ${ABERTAS} AND ate < ? LIMIT 100`, agora - ritmoDosRetornos.folga);
	for (const s of vencidas) {
		if (conferindo.has(s.id) || !fechar(s.id, 'expirada')) continue;
		const guild = client.guilds.cache.get(s.guild);
		if (guild) anotar(guild, 'expirada', { certo: false, pessoa: s.pessoa, detalhe: 'o link venceu antes de a pessoa terminar' });
		responder(s.id, AVISOS.venceu, guild);
	}
	for (const [id, r] of respostas) if (r.ate < agora) respostas.delete(id);
	return vencidas.length;
}
/** As sessões servem para as estatísticas dos últimos 30 dias. */
export const limparSessoes = (agora = Date.now()): number => rodar(`DELETE FROM sessoes WHERE criada < ? AND NOT (${ABERTAS})`, agora - 31 * 24 * 60 * 60_000);

export function pararSessoes() {
	respostas.clear();
	prontas.clear();
	falhas = 0;
	ultimaBusca = 0;
	motivoDaFalha = null;
}
/** Para os testes: espera terminar o que está em andamento. */
export const _loginsEmAndamento = () => Promise.all(andando.values());
