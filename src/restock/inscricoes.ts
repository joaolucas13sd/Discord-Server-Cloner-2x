import type { Client, Guild } from 'discord.js';
import { GLOBAL, mudarModulo, problemaAoSalvar, salvarPendencias, verModulo } from '../armazenamento';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ErroDosPedidos, type Atendente } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui, servidorDosPedidos } from '../pedidos/dados';
import { chamarRota, dataDe, escrita, idDoSite, objeto, objetos, pessoaDe, type Objeto } from '../pedidos/site';
import { canalPublico } from '../encomendas/canal';
import { problemaDoCanal } from '../util/canais';
import { cifrar, decifrar } from '../util/cofre';
import { codigoDe, comVersaoSimples, esperaDaTentativa, falhaPassageira, mandar, servidorPronto } from '../util/discord';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerRestock, type Inscricao } from './dados';
import { marcaDaInscricao, mensagemDaInscricao } from './inscricoes-mensagem';

/**
 * Quem entra na lista de espera do site ("AVISAR QUANDO VOLTAR"). O bot busca cada inscrição nova, guarda no disco,
 * confirma ao site e só então avisa no canal dos administradores, e em nenhum outro lugar. A lista de verdade é a do site:
 * aqui fica o registro do que chegou e do que já foi avisado.
 */

const MODULO = 'restock_inscricoes';
const usoDoEmail = (id: string) => `restock:inscricao:${id}`;

export interface InscricaoGuardada extends Omit<Inscricao, 'email'> {
	/** Cifrado. */
	email: string | null;
	/** falta → mandando → enviado. repetida e desligado não avisam. */
	aviso: 'falta' | 'mandando' | 'enviado' | 'repetida' | 'desligado';
	/** Quando comecei a mandar, se não sei no que deu: antes de repetir, procuro no canal. */
	tentando?: number;
	mensagemId?: string;
	canalId?: string;
	fimEm?: number;
}

const vazia = () => ({ inscricoes: {} as Record<string, InscricaoGuardada> });
const VAZIA = vazia();
type Memoria = ReturnType<typeof vazia>;
const verMemoria = (): Readonly<Memoria> => verModulo<Memoria>(GLOBAL, MODULO) ?? VAZIA;
const mudarMemoria = (f: (d: Memoria) => void) => void mudarModulo(GLOBAL, MODULO, vazia, f);
const listar = () => Object.values(verMemoria().inscricoes);
export const verInscricao = (id: string): Readonly<InscricaoGuardada> | undefined => {
	const { inscricoes } = verMemoria();
	return Object.hasOwn(inscricoes, id) ? inscricoes[id] : undefined;
};
const mudarInscricao = (id: string, f: (x: InscricaoGuardada) => void) =>
	mudarMemoria((d) => {
		if (Object.hasOwn(d.inscricoes, id)) f(d.inscricoes[id]);
	});
const guardar = (x: Inscricao, aviso: InscricaoGuardada['aviso']) => mudarMemoria((d) => void (d.inscricoes[x.id] = { ...x, email: x.email && cifrar(x.email, usoDoEmail(x.id)), aviso }));
const abrir = (g: Readonly<InscricaoGuardada>): Inscricao => ({ id: g.id, produto: g.produto, pessoa: g.pessoa, nome: g.nome, email: decifrar(g.email, usoDoEmail(g.id)), em: g.em, posicao: g.posicao, interessados: g.interessados, ativa: g.ativa });
const encerrar = (id: string) => mudarInscricao(id, (x) => void Object.assign(x, { ativa: false, fimEm: x.fimEm ?? Date.now() }));

const DIA = 86_400_000;
const MAXIMO = 5000;
/** Saem as encerradas há mais de 90 dias e, acima do máximo, as mais antigas que já foram avisadas. */
export function limparInscricoes(agora = Date.now()) {
	const todas = listar();
	const prontas = todas.filter((x) => x.aviso !== 'falta' && x.aviso !== 'mandando');
	const velhas = new Set(prontas.filter((x) => x.fimEm && agora - x.fimEm > 90 * DIA).map((x) => x.id));
	const sobra = todas.length - velhas.size - MAXIMO;
	if (sobra > 0) for (const x of prontas.filter((y) => !velhas.has(y.id)).sort((a, b) => a.em - b.em).slice(0, sobra)) velhas.add(x.id);
	if (velhas.size) mudarMemoria((d) => void velhas.forEach((id) => delete d.inscricoes[id]));
}

// ---------- O site ----------

const inteiro = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
const EMAIL = /^[^\s@<>`]{1,64}@[^\s@<>`]{1,190}\.[^\s@<>`]{2,}$/;

/** Confere o que veio do site. null = não dá para usar. */
export function lerInscricao(x: Objeto): Inscricao | null {
	const [produto, cliente] = [objeto(x.produto), objeto(x.cliente)];
	const [id, produtoId] = [idDoSite(x.id), idDoSite(produto.id)];
	const em = dataDe(x.criada_em);
	if (!id || !produtoId || !em) return null;
	const email = escrita(254, cliente.email);
	return {
		id,
		produto: { id: produtoId, nome: escrita(200, produto.nome) ?? 'Produto', opcaoId: idDoSite(produto.opcao_id), opcao: escrita(100, produto.opcao), link: escrita(512, produto.link) },
		pessoa: pessoaDe(x.discord_id),
		nome: escrita(100, cliente.nome),
		email: email && EMAIL.test(email) ? email : null,
		em: Math.min(em, Date.now()),
		posicao: inteiro(x.posicao) || null,
		interessados: inteiro(x.interessados),
		ativa: x.ativa !== false,
	};
}

const ROTA = 'restock/inscricoes/';
const POR_VEZ = 50;
const MAX_PAGINAS = 10;
export const POR_PAGINA = 10;

/** A inscrição como o site a vê agora; null se ele não tem mais. */
async function buscarNoSite(id: string): Promise<Inscricao | null> {
	try {
		return lerInscricao(objeto(objeto(await chamarRota('GET', `${ROTA}detalhe`, { id })).inscricao));
	} catch (e) {
		if (e instanceof ErroDosPedidos && e.status === 404) return null;
		throw e;
	}
}
/** A do site; sem resposta, a que eu guardei. */
export async function buscarInscricao(id: string): Promise<Inscricao | null> {
	const g = verInscricao(id);
	const doSite = await buscarNoSite(id).catch((e: unknown) => {
		if (g) return null;
		throw e;
	});
	return doSite ?? (g ? abrir(g) : null);
}
export interface PaginaDaLista {
	inscricoes: Inscricao[];
	total: number;
	pagina: number;
	paginas: number;
}
/** Quem espera por um produto (a partir de 0). */
export async function buscarLista(produtoId: string, opcaoId: string | null, pagina: number): Promise<PaginaDaLista> {
	const r = objeto(await chamarRota('GET', `${ROTA}lista`, { produto_id: produtoId, opcao_id: opcaoId, pagina: pagina + 1, limite: POR_PAGINA }));
	const inscricoes = objetos(r.inscricoes).flatMap((x) => lerInscricao(x) ?? []).slice(0, POR_PAGINA);
	const total = inteiro(r.total) ?? inscricoes.length;
	return { inscricoes, total, pagina, paginas: Math.max(1, inteiro(r.paginas) ?? Math.ceil(total / POR_PAGINA)) };
}
/** Tira uma inscrição da lista do site. false = ela já não estava lá. */
export async function removerInscricao(id: string, atendente: Atendente): Promise<boolean> {
	try {
		await chamarRota('POST', `${ROTA}remover`, { id, atendente });
	} catch (e) {
		if (!(e instanceof ErroDosPedidos && e.status === 404)) throw e;
		// 404 também é a rota que o site ainda não tem: só digo que saiu se ele responde pelas outras
		if (estado.semRota) throw e;
		return encerrar(id), false;
	}
	return encerrar(id), true;
}

// ---------- Buscar ----------

const estado = {
	/** O site ainda não tem as rotas das inscrições. */
	semRota: false,
	proximaLeitura: 0,
	falhaDoSite: null as { vezes: number; em: number; motivo: string } | null,
	falhaDoAviso: null as { vezes: number; em: number; motivo: string; proxima: number } | null,
};
export const estadoDasInscricoes = (): Readonly<typeof estado> => estado;
/** Os testes encurtam. */
export const ritmo = { rodada: 10_000, semRota: 10 * 60_000, pausa: 1500 };

const problema = (guild: Guild, titulo: string, cor: number, motivo?: string, fazer?: string) =>
	void registrarEvento(guild, 'restock.integracao', { titulo, cor, linhas: [['Motivo', motivo ? escrito(motivo, 300) : null], ['O que acontece', fazer ?? null]] });

/** Já tenho uma inscrição ativa desta pessoa neste produto? */
function igualA(nova: Inscricao) {
	if (!nova.pessoa && !nova.email) return undefined;
	return listar().find((g) => {
		if (!g.ativa || g.id === nova.id || g.produto.id !== nova.produto.id || g.produto.opcaoId !== nova.produto.opcaoId) return false;
		if (nova.pessoa && g.pessoa) return nova.pessoa === g.pessoa;
		return !!nova.email && abrir(g).email?.toLowerCase() === nova.email.toLowerCase();
	});
}

async function chegou(guild: Guild, x: Inscricao) {
	if (verInscricao(x.id)) return;
	const antiga = igualA(x);
	if (antiga) {
		// Só é repetida se a primeira ainda vale: quem já foi avisado do restock pode se inscrever de novo
		if ((await buscarNoSite(antiga.id))?.ativa) return guardar(x, 'repetida');
		encerrar(antiga.id);
	}
	guardar(x, lerRestock(guild.id).inscricoes ? 'falta' : 'desligado');
}

/** Guarda o que o site mandou e só depois confirma. */
async function lerNovas(guild: Guild): Promise<void> {
	for (let n = 0; n < MAX_PAGINAS; n++) {
		const eventos = objetos(objeto(await chamarRota('POST', `${ROTA}pegar`, { limite: POR_VEZ })).eventos);
		const vistos: string[] = [];
		let estranhos = 0;
		for (const e of eventos) {
			const evento = idDoSite(e.id);
			if (!evento) {
				estranhos++;
				continue;
			}
			const x = objeto(e.inscricao);
			if (e.tipo === 'INSCRICAO_CRIADA') {
				const nova = lerInscricao(x);
				if (nova) await chegou(guild, nova);
				else estranhos++;
			} else if (e.tipo === 'INSCRICAO_ENCERRADA' && idDoSite(x.id)) encerrar(idDoSite(x.id)!);
			else estranhos++;
			vistos.push(evento);
		}
		if (estranhos) problema(guild, 'O site mandou inscrições que não entendi', COR_DO_LOG.ruim, `${estranhos} de ${eventos.length} vieram num formato diferente do combinado`);
		if (!vistos.length) {
			if (eventos.length) throw new Error('o site mandou inscrições num formato que não entendi');
			return;
		}
		salvarPendencias();
		if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo as inscrições, para não perder nenhuma');
		await chamarRota('POST', `${ROTA}confirmar`, { ids: vistos });
		if (eventos.length < POR_VEZ) return;
	}
}

async function buscarNovas(guild: Guild): Promise<void> {
	if (Date.now() < estado.proximaLeitura) return;
	try {
		await lerNovas(guild);
		if ((estado.falhaDoSite?.vezes ?? 0) >= 3) problema(guild, 'As inscrições da lista de espera voltaram ao normal', COR_DO_LOG.bom);
		Object.assign(estado, { semRota: false, falhaDoSite: null, proximaLeitura: 0 });
	} catch (e) {
		if (e instanceof ErroDosPedidos && (e.status === 404 || e.status === 405)) {
			// O site ainda não publicou esta parte: não é uma falha, e não adianta perguntar a cada 10 segundos
			if (!estado.semRota) console.log('📥 Lista de espera: o site ainda não tem a rota das inscrições. Confiro de novo a cada 10 minutos.');
			Object.assign(estado, { semRota: true, falhaDoSite: null, proximaLeitura: Date.now() + ritmo.semRota });
			return;
		}
		const vezes = (estado.falhaDoSite?.vezes ?? 0) + 1;
		const motivo = explicarErro(e);
		Object.assign(estado, { semRota: false, falhaDoSite: { vezes, em: Date.now(), motivo }, proximaLeitura: vezes < 3 ? 0 : Date.now() + esperaDaTentativa(vezes - 2) });
		if (vezes === 3) console.warn(`📥 Lista de espera: não consigo ler as inscrições: ${motivo}`);
		if (vezes === 3) problema(guild, 'Não consigo ler as inscrições da lista de espera', COR_DO_LOG.ruim, motivo, 'Continuo tentando: elas ficam guardadas no site.');
	}
}

// ---------- Avisar no canal ----------

/** O que impede de avisar no canal agora (null = nada). Os avisos têm dados de clientes: canal aberto não serve. */
export function problemaDoCanalDasInscricoes(guild: Guild): string | null {
	const id = lerRestock(guild.id).canalInscricoes;
	const canal = canalDeTexto(guild, id);
	return (
		problemaDoCanal(guild, id, { escolher: 'escolher o canal dos administradores', precisa: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'] }) ??
		(canal && canalPublico(guild, canal) ? 'deixar o canal só para os administradores: hoje quem não é da equipe vê, e o aviso tem dados do cliente' : null)
	);
}

/** Posta o aviso e devolve o ID da mensagem. `desde`: comecei antes e não sei no que deu, então procuro primeiro. */
async function postar(guild: Guild, canalId: string, g: Readonly<InscricaoGuardada>, desde?: number): Promise<string> {
	const canal = canalDeTexto(guild, canalId)!;
	if (desde) {
		const ultimas = await canal.messages.fetch({ limit: 100, cache: false });
		const ja = ultimas.find((m) => m.author.id === guild.client.user.id && JSON.stringify(m.components.map((c) => c.toJSON())).includes(marcaDaInscricao(g.id)));
		if (ja) return ja.id;
	}
	const m = await mensagemDaInscricao(guild.client, abrir(g));
	// Uma tentativa só: se falhar, a próxima rodada procura no canal antes de repetir
	return (await comVersaoSimples(m.completa, m.simples, (x) => mandar(canal, x, { codigo: codigoDe('inscricao', g.id), vezes: 0 }))).id;
}

async function avisar(guild: Guild, pode: () => boolean): Promise<void> {
	if (Date.now() < (estado.falhaDoAviso?.proxima ?? 0)) return;
	const falhou = (motivo: string, passageira: boolean) => {
		const vezes = (estado.falhaDoAviso?.vezes ?? 0) + 1;
		estado.falhaDoAviso = { vezes, em: Date.now(), motivo, proxima: Date.now() + esperaDaTentativa(vezes) };
		// Sem o cliente nem o produto: o canal de registros não recebe inscrições
		if (vezes === (passageira ? 3 : 1)) problema(guild, 'Não consegui avisar de uma inscrição na lista de espera', COR_DO_LOG.ruim, motivo, 'A inscrição está guardada e o aviso sai quando o canal funcionar.');
	};
	for (const { id } of listar().filter((x) => x.aviso === 'falta' || x.aviso === 'mandando').sort((a, b) => a.em - b.em)) {
		const { inscricoes, canalInscricoes } = lerRestock(guild.id);
		// Sem canal escolhido não é uma falha: ficam guardadas até alguém escolher
		if (!pode() || !inscricoes || !canalInscricoes) return;
		const g = verInscricao(id)!;
		const impede = problemaDoCanalDasInscricoes(guild);
		if (impede) return falhou(impede, false);
		// Anoto antes de mandar: se o bot cair agora, a próxima vez procura a mensagem no canal antes de repetir
		const mesmoCanal = g.canalId === canalInscricoes;
		mudarInscricao(id, (x) => void Object.assign(x, { aviso: 'mandando', canalId: canalInscricoes, tentando: (mesmoCanal && g.tentando) || Date.now() }));
		if (problemaAoSalvar()) return falhou('não consigo gravar no disco: não mando nenhum aviso assim, para não repetir depois', true);
		try {
			const mensagemId = await postar(guild, canalInscricoes, g, mesmoCanal ? g.tentando : undefined);
			mudarInscricao(id, (x) => {
				Object.assign(x, { aviso: 'enviado', mensagemId });
				delete x.tentando;
			});
		} catch (e) {
			const passageira = falhaPassageira(e);
			// O Discord recusou: tenho certeza de que não chegou
			if (!passageira) mudarInscricao(id, (x) => void delete x.tentando);
			return falhou(explicarErro(e), passageira);
		}
		estado.falhaDoAviso = null;
		await new Promise((pronto) => setTimeout(pronto, ritmo.pausa));
	}
}

// ---------- O relógio ----------

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
let geracao = 0;
let andando: Promise<void> | null = null;

/** Duas rodadas nunca andam juntas: é o que impede dois avisos da mesma inscrição. */
export function rodadaDasInscricoes(c = cliente): Promise<void> {
	const guild = c && conexaoDosPedidos() ? servidorPronto(c, servidorDosPedidos()) : undefined;
	if (!guild) return Promise.resolve();
	return (andando ??= (async () => {
		const vez = geracao;
		const pode = () => vez === geracao && recebeAqui(guild.id);
		await buscarNovas(guild);
		if (pode()) await avisar(guild, pode);
		limparInscricoes();
	})()
		.catch((e) => console.error('Inscrições da lista de espera:', explicarErro(e)))
		.finally(() => void (andando = null)));
}
/** Pediram agora (ligaram ou tocaram em Atualizar): não espero a próxima tentativa. */
export function tentarJa() {
	Object.assign(estado, { proximaLeitura: 0 });
	if (estado.falhaDoAviso) estado.falhaDoAviso.proxima = 0;
}
export const contarInscricoes = () => {
	const todas = listar();
	return { ativas: todas.filter((x) => x.ativa).length, avisadas: todas.filter((x) => x.aviso === 'enviado').length, faltam: todas.filter((x) => x.aviso === 'falta' || x.aviso === 'mandando').length };
};

export function iniciarInscricoes(c: Client<true>) {
	pararInscricoes();
	cliente = c;
	Object.assign(estado, { semRota: false, proximaLeitura: 0, falhaDoSite: null, falhaDoAviso: null });
	relogio = setInterval(() => void rodadaDasInscricoes(), ritmo.rodada);
	relogio.unref();
}
export function pararInscricoes() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
