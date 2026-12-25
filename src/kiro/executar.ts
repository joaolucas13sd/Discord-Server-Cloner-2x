import { DiscordAPIError, RESTJSONErrorCodes, type Client, type Guild, type GuildMember } from 'discord.js';
import { ErroDoSite } from '../clientes/api';
import { comoAutor } from '../logs/autor';
import { ErroDaLoja } from '../loja/ereemby';
import { ErroDosPedidos } from '../pedidos/api';
import { emArea, tarefa } from '../util/acompanhar';
import { buscarMembro, naoExiste } from '../util/membros';
import { explicarErro, formatarDuracao } from '../util/validacao';
import { auditar, type Desfecho } from './auditoria';
import { VALE_POR, acharPedido, gastarPedido, guardarPedido, palavraCerta, venceuSemResposta, type Pedido } from './confirmar';
import { MODULO_KIRO } from './dados';
import { autorizar, comoOsModulosVeem, nivelDe } from './niveis';
import { acharFerramenta, type FerramentaDeclarada } from './registro';
import { ErroDaFerramenta, FaltaSaber, SemPermissao, type Lugar, type Nivel, type Parametro, type Resultado, type Valores } from './tipos';

/**
 * O único caminho até uma ferramenta. Cada execução confere de novo, no Discord, quem é a pessoa e o que ela pode; valida
 * os parâmetros; pede a confirmação do que muda algo; executa com um tempo máximo; e registra. Nunca lança: o que deu
 * errado volta como motivo, para o Kiro contar em vez de fingir que fez.
 */

export interface Chamada {
	client: Client<true>;
	guild: Guild;
	pessoaId: string;
	lugar: Lugar;
	andamento?(texto: string): void;
}

export type Saida =
	| { tipo: 'feito'; ferramenta: FerramentaDeclarada; resultado: Resultado }
	| { tipo: 'negado'; motivo: string }
	| { tipo: 'falta'; ferramenta: FerramentaDeclarada; parametro: Parametro; motivo: string; valores: Valores }
	/** `mudou`: o que ia mudar já não é mais igual, e a pessoa precisa ver de novo. */
	| { tipo: 'confirmar'; ferramenta: FerramentaDeclarada; pedido: Pedido; mudou: boolean }
	| { tipo: 'palavra_errada' }
	| { tipo: 'falha'; motivo: string; ferramenta?: FerramentaDeclarada };

const PRAZO = 25;
const MAX_VALOR = 200;

// ---------- Ritmo ----------

const JANELA = 60_000;
const MAX_NA_JANELA = 15;
const usos = new Map<string, number[]>();

function rapidoDemais(pessoaId: string): boolean {
	const agora = Date.now();
	if (usos.size > 500) for (const [id, l] of usos) if (agora - (l.at(-1) ?? 0) > JANELA) usos.delete(id);
	const recentes = (usos.get(pessoaId) ?? []).filter((em) => agora - em < JANELA);
	if (recentes.length >= MAX_NA_JANELA) return true;
	usos.set(pessoaId, [...recentes, agora]);
	return false;
}

// ---------- Tempo máximo ----------

class PassouDoPrazo extends Error {}
async function noPrazo<T>(fazer: Promise<T> | T, segundos: number): Promise<T> {
	let relogio: NodeJS.Timeout | undefined;
	try {
		return await Promise.race([
			fazer,
			new Promise<never>((_, nao) => {
				relogio = setTimeout(() => nao(new PassouDoPrazo(`não terminou em ${formatarDuracao(segundos)}`)), segundos * 1000);
			}),
		]);
	} finally {
		clearTimeout(relogio);
	}
}

/** O bot sem acesso ao canal: isso a pessoa pode saber, e a equipe consegue arrumar. */
const SEM_ACESSO = new Set<number | string>([RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.UnknownChannel]);

const veioDaLoja = (e: unknown): e is Error => e instanceof ErroDaLoja || e instanceof ErroDoSite || e instanceof ErroDosPedidos;

/** O motivo. O que é erro do código vai para o console (e para o Olho de Deus), sem detalhes na conversa. */
function porQueFalhou(e: unknown, f: FerramentaDeclarada | undefined): string {
	if (e instanceof ErroDaFerramenta || veioDaLoja(e)) return e.message;
	if (e instanceof PassouDoPrazo) return f?.categoria === 'consulta' ? `a consulta ${e.message}` : `a ação ${e.message}. Ela pode ter sido feita: confira antes de pedir de novo`;
	console.error(`Kiro: a ferramenta "${f?.id ?? 'desconhecida'}" falhou:`, e);
	return e instanceof DiscordAPIError && SEM_ACESSO.has(e.code) ? `o Discord não deixou: ${explicarErro(e)}` : 'houve um erro por dentro do bot, e a equipe técnica foi avisada no registro';
}

// ---------- Parâmetros ----------

const simples = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

async function acharPessoa(guild: Guild, escrito: string): Promise<{ id: string } | { motivo: string }> {
	const id = /^(?:<@!?)?(\d{17,20})>?$/.exec(escrito)?.[1];
	if (id) return { id };
	const nome = escrito.replace(/^@/, '').slice(0, 32);
	const achados = [...(await guild.members.search({ query: nome, limit: 10 })).values()].filter((m) => !m.user.bot);
	const iguais = achados.filter((m) => [m.user.username, m.user.globalName, m.displayName].some((n) => n && simples(n) === simples(nome)));
	const [um, outro] = iguais.length ? iguais : achados;
	if (!um) return { motivo: 'não achei essa pessoa no servidor. Marque ela com @ ou mande o Discord ID' };
	return outro ? { motivo: 'há mais de uma pessoa com esse nome. Marque ela com @ ou mande o Discord ID' } : { id: um.id };
}

/** O que não aparece na tela e poderia esconder algo de quem confirma. */
const INVISIVEIS = /[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g;
const FORA_AS_QUEBRAS = /[\u0000-\u0009\u000b-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g;

type Lidos = { valores: Valores } | { parametro: Parametro; motivo: string };
/** Só o que a ferramenta declarou, no formato dela. O resto do que a IA escreveu é ignorado. */
async function lerValores(guild: Guild, f: FerramentaDeclarada, brutos: Readonly<Record<string, unknown>>): Promise<Lidos> {
	const valores: Record<string, string> = {};
	for (const p of f.parametros ?? []) {
		const bruto = Object.hasOwn(brutos, p.nome) ? brutos[p.nome] : '';
		let v = (typeof bruto === 'string' || typeof bruto === 'number' ? String(bruto) : '').replace(p.linhas ? FORA_AS_QUEBRAS : INVISIVEIS, ' ').trim().slice(0, p.max ?? MAX_VALOR);
		if (v && p.tipo === 'numero') v = v.replace(/^[#nº\s]+/i, '').replace(/[.\s]/g, '');
		if (!v) {
			if (p.obrigatorio) return { parametro: p, motivo: p.pergunta ?? `Preciso saber: ${p.oQue}.` };
			continue;
		}
		if (p.tipo === 'numero' && !/^\d{1,15}$/.test(v)) return { parametro: p, motivo: `Isso não parece um número. ${p.pergunta ?? `Qual é: ${p.oQue}?`}` };
		if (p.opcoes) {
			const certa = p.opcoes.find((o) => simples(o) === simples(v));
			if (!certa) return { parametro: p, motivo: `${p.pergunta ?? `Qual é: ${p.oQue}?`} Dá para escolher: ${p.opcoes.join(', ')}.` };
			v = certa;
		}
		if (p.tipo === 'pessoa') {
			const r = await acharPessoa(guild, v);
			if ('motivo' in r) return { parametro: p, motivo: `${r.motivo[0].toUpperCase()}${r.motivo.slice(1)}.` };
			v = r.id;
		}
		valores[p.nome] = v;
	}
	return { valores };
}

// ---------- A execução ----------

interface Confirmado {
	pedido: Pedido;
	como: string;
}

async function executarAgora(c: Chamada, id: string, brutos: Readonly<Record<string, unknown>>, confirmado?: Confirmado): Promise<Saida> {
	const inicio = Date.now();
	const f = acharFerramenta(id);
	let member: GuildMember | null = null;
	let nivel: Nivel | null = null;
	let autorizada = false;
	let valores: Valores = Object.fromEntries(Object.entries(brutos).filter((x): x is [string, string] => typeof x[1] === 'string').map(([k, v]) => [k.slice(0, 40), v.slice(0, MAX_VALOR)]));
	const registrar = (desfecho: Desfecho, resultado: string) =>
		auditar({ guild: c.guild, pessoaId: c.pessoaId, member, nivel, ferramenta: f ?? null, pedida: id, valores, lugar: c.lugar, desfecho, autorizada, resultado, confirmacao: confirmado?.como ?? (f && f.categoria !== 'consulta' ? 'ainda não' : null), durou: Date.now() - inicio });
	const negar = (motivo: string): Saida => {
		registrar('negado', motivo);
		return { tipo: 'negado', motivo };
	};
	const falhar = (motivo: string, paraAPessoa = motivo): Saida => {
		registrar('falha', motivo);
		return { tipo: 'falha', motivo: paraAPessoa, ferramenta: f };
	};
	try {
		// Buscada de novo no Discord, e não na memória: um cargo tirado agora já não vale
		member = await c.guild.members.fetch({ user: c.pessoaId, force: true });
	} catch (e) {
		if (naoExiste(e)) return negar('você não está mais neste servidor');
		return falhar('não consegui conferir as suas permissões no Discord agora. Tente de novo daqui a pouco');
	}
	try {
		nivel = await nivelDe(c.client, member);
		if (!f) return falhar('não tenho uma ferramenta para isso');
		const decisao = await autorizar(f, { guild: c.guild, member, nivel });
		nivel = decisao.nivel;
		if (!decisao.pode) return negar(decisao.motivo);
		autorizada = true;
		if (!confirmado && rapidoDemais(c.pessoaId)) return negar('foram muitos pedidos em um minuto. Espere um pouco e tente de novo');
		const parada = f.parada?.(c.guild);
		if (parada) return falhar(parada);
		const lidos = await lerValores(c.guild, f, brutos);
		if ('motivo' in lidos) return { tipo: 'falta', ferramenta: f, ...lidos, valores };
		valores = lidos.valores;
		const quem = { client: c.client, guild: c.guild, member: comoOsModulosVeem(member, nivel), nivel, lugar: c.lugar, andamento: c.andamento ?? (() => undefined) };
		const recusa = await f.recusa?.(quem, valores);
		if (recusa) return negar(recusa);
		if (f.mudanca) {
			const mudanca = await noPrazo(f.mudanca(quem, valores), PRAZO);
			// Sem a palavra não haveria como confirmar: é um erro de quem escreveu a ferramenta
			if (f.categoria === 'critica' && !mudanca.palavra) throw new Error('uma ação crítica precisa da palavra de confirmação');
			if (!confirmado || JSON.stringify(mudanca) !== JSON.stringify(confirmado.pedido.mudanca)) {
				const pedido = guardarPedido({ guildId: c.guild.id, pessoaId: c.pessoaId, ferramenta: f.id, valores, mudanca, lugar: c.lugar });
				setTimeout(tarefa('Kiro: confirmações sem resposta', () => fecharVencido(c, pedido)), VALE_POR + 1000).unref();
				return { tipo: 'confirmar', ferramenta: f, pedido, mudou: !!confirmado };
			}
		}
		if (f.andamento) c.andamento?.(f.andamento);
		const resultado = await noPrazo(f.executar(quem, valores), f.prazo ?? PRAZO);
		registrar('feito', resultado.registro ?? resultado.resposta);
		return { tipo: 'feito', ferramenta: f, resultado };
	} catch (e) {
		if (e instanceof SemPermissao) return negar(e.message);
		const parametro = e instanceof FaltaSaber && f?.parametros?.find((p) => p.nome === e.parametro);
		if (f && parametro) return { tipo: 'falta', ferramenta: f, parametro, motivo: (e as Error).message, valores };
		// O motivo técnico ("a chave não tem a permissão tal") ajuda a equipe e fica no registro. Um cliente não precisa dele
		return falhar(porQueFalhou(e, f), veioDaLoja(e) && nivel !== null && nivel > 3 ? 'a loja não respondeu agora. Tente de novo daqui a pouco' : undefined);
	}
}

/** O que a ferramenta mudar aparece nos registros como feito por quem pediu, e um erro dela conta para o Kiro no Olho de Deus. */
const rodar = (c: Chamada, id: string, brutos: Readonly<Record<string, unknown>>, confirmado?: Confirmado): Promise<Saida> =>
	emArea({ tipo: 'interacao', area: `Kiro: ${acharFerramenta(id)?.nome ?? 'ferramenta'}`, modulo: MODULO_KIRO }, () => comoAutor(c.pessoaId, () => executarAgora(c, id, brutos, confirmado)));

/** A IA (ou um botão) pede uma ferramenta. O que muda algo volta como `confirmar`, sem ter feito nada. */
export const usarFerramenta = (c: Chamada, id: string, brutos: Readonly<Record<string, unknown>>): Promise<Saida> => rodar(c, id, brutos);

/** Acabou sem a confirmação: nada mudou, e isso também fica registrado. */
async function semConfirmar(c: Chamada, p: Pedido, resultado: string) {
	const member = await buscarMembro(c.guild, c.pessoaId).catch(() => null);
	auditar({ guild: c.guild, pessoaId: c.pessoaId, member, nivel: member && (await nivelDe(c.client, member)), ferramenta: acharFerramenta(p.ferramenta) ?? null, pedida: p.ferramenta, valores: p.valores, lugar: p.lugar, desfecho: 'cancelado', autorizada: true, resultado, confirmacao: 'não' });
}

/** Ninguém respondeu a tempo: some da espera e fica registrado. */
export async function fecharVencido(c: Chamada, p: Pedido) {
	if (venceuSemResposta(p) && gastarPedido(p)) await semConfirmar(c, p, 'ninguém confirmou a tempo: nada mudou');
}

/** A pessoa confirmou. Nas ações críticas, `palavra` é o que ela digitou. */
export async function confirmarPedido(c: Chamada, p: Pedido, palavra?: string): Promise<Saida> {
	const naoVale: Saida = { tipo: 'falha', motivo: 'essa confirmação já foi usada ou venceu. Peça de novo' };
	const critica = acharFerramenta(p.ferramenta)?.categoria === 'critica';
	// Antes de contar um erro: a palavra errada de outra pessoa não gasta as tentativas de quem pediu
	if (typeof acharPedido(p.id, c.guild.id, c.pessoaId) === 'string') return naoVale;
	if (critica && !palavraCerta(p, palavra ?? '')) {
		if (typeof acharPedido(p.id, c.guild.id, c.pessoaId) === 'string') await semConfirmar(c, p, 'errou a palavra vezes demais: nada mudou');
		return { tipo: 'palavra_errada' };
	}
	if (!gastarPedido(p)) return naoVale;
	return rodar(c, p.ferramenta, p.valores, { pedido: p, como: critica ? 'sim, com a palavra digitada' : 'sim, no botão' });
}

/** A pessoa desistiu. */
export async function cancelarPedido(c: Chamada, p: Pedido) {
	if (gastarPedido(p)) await semConfirmar(c, p, 'a pessoa cancelou: nada mudou');
}

export function _esquecerUsos() {
	usos.clear();
}
