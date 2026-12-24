import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar, salvarPendencias } from '../armazenamento';
import { canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ErroDosPedidos, type Atendente } from '../pedidos/api';
import { conexaoDosPedidos, recebeAqui, servidorDosPedidos } from '../pedidos/dados';
import { chamarRota, dataDe, escrita, idDoSite, objeto, objetos, pessoaDe, type Objeto } from '../pedidos/site';
import { problemaDoCanal } from '../util/canais';
import { codigoDe, comVersaoSimples, esperaDaTentativa, falhaPassageira, mandar, servidorPronto, sumiu } from '../util/discord';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { lerRestock, type Inscricao } from './dados';
import { abrirInscricao, atualizarWhatsapp, encerrarInscricao, fecharChamada, guardarChamada, guardarInscricao, limparInscricoes, linkDaChamada, listarChamadas, listarInscricoes, mudarChamada, mudarInscricao, verChamada, verInscricao, type Chamada, type InscricaoGuardada } from './inscricoes-dados';
import { marcaDaChamada, marcaDaInscricao, mensagemDaChamada, mensagemDaInscricao } from './inscricoes-mensagem';
import { lerWhatsapp } from './whatsapp';

/**
 * Quem entra na lista de espera do site ("AVISAR QUANDO VOLTAR"). O bot busca cada inscrição nova, guarda no disco,
 * confirma ao site e só então avisa no canal dos administradores, e em nenhum outro lugar. Quem se inscreveu pelo WhatsApp
 * é chamado pela equipe: quando o produto volta, o bot posta no mesmo canal com o link da conversa.
 */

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
		whatsapp: x.canal === 'whatsapp' ? lerWhatsapp(x.whatsapp) : null,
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
	return doSite ?? (g ? abrirInscricao(g) : null);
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
	const fim = `**❌ Removida da lista** por <@${atendente.id}>`;
	try {
		await chamarRota('POST', `${ROTA}remover`, { id, atendente });
	} catch (e) {
		if (!(e instanceof ErroDosPedidos && e.status === 404)) throw e;
		// 404 também é a rota que o site ainda não tem: só digo que saiu se ele responde pelas outras
		if (estado.semRota) throw e;
		return encerrarInscricao(id, verInscricao(id)?.ativa ? fim : undefined), false;
	}
	return encerrarInscricao(id, fim), true;
}

/** A equipe chamou (ou não conseguiu chamar) a pessoa no WhatsApp. Quem decide se ainda vale é o site. */
export async function responderChamada(id: string, ok: boolean, atendente: Atendente): Promise<'ok' | 'esgotado' | 'encerrada' | 'nao_encontrada'> {
	const c = verChamada(id);
	if (!c) return 'nao_encontrada';
	try {
		await chamarRota('POST', 'restock/whatsapp/resultado', { id: c.inscricao, ok, ...(ok ? {} : { motivo: 'sem_whatsapp' }), atendente });
	} catch (e) {
		if (!(e instanceof ErroDosPedidos)) throw e;
		if (e.status === 404) return 'nao_encontrada';
		if (e.status !== 409) throw e;
		if (e.codigo === 'esgotado') return fecharChamada(id, '**⏳ Esgotou de novo.** A pessoa voltou a esperar.'), 'esgotado';
		if (e.codigo === 'encerrada') return encerrarInscricao(c.inscricao), 'encerrada';
		throw e;
	}
	encerrarInscricao(c.inscricao, ok ? `**✅ Cliente avisado** por <@${atendente.id}>` : `**📵 Número sem WhatsApp**, conferido por <@${atendente.id}>`);
	return 'ok';
}

// ---------- Buscar ----------

const estado = {
	/** O site ainda não tem as rotas das inscrições. */
	semRota: false,
	proximaLeitura: 0,
	falhaDoSite: null as { vezes: number; em: number; motivo: string } | null,
	falhaDoAviso: null as { vezes: number; em: number; motivo: string; proxima: number } | null,
	falhaDaEdicao: null as { vezes: number; proxima: number } | null,
};
export const estadoDasInscricoes = (): Readonly<typeof estado> => estado;
/** Os testes encurtam. */
export const ritmo = { rodada: 10_000, semRota: 10 * 60_000, pausa: 1500 };

const problema = (guild: Guild, titulo: string, cor: number, motivo?: string, fazer?: string) =>
	void registrarEvento(guild, 'restock.integracao', { titulo, cor, linhas: [['Motivo', motivo ? escrito(motivo, 300) : null], ['O que acontece', fazer ?? null]] });

/** Já tenho uma inscrição ativa desta pessoa neste produto? */
function igualA(nova: Inscricao) {
	const { pessoa, email, whatsapp } = nova;
	if (!pessoa && !email && !whatsapp?.numero) return undefined;
	return listarInscricoes().find((g) => {
		// A mesma pessoa pode esperar pelo Discord e pelo WhatsApp: são duas inscrições
		if (!g.ativa || !!g.whatsapp !== !!whatsapp || g.id === nova.id || g.produto.id !== nova.produto.id || g.produto.opcaoId !== nova.produto.opcaoId) return false;
		if (whatsapp) return !!whatsapp.numero && abrirInscricao(g).whatsapp?.numero === whatsapp.numero;
		if (pessoa && g.pessoa) return pessoa === g.pessoa;
		return !!email && abrirInscricao(g).email?.toLowerCase() === email.toLowerCase();
	});
}

async function chegou(guild: Guild, x: Inscricao) {
	if (verInscricao(x.id)) return;
	const antiga = igualA(x);
	if (antiga) {
		// Só é repetida se a primeira ainda vale: quem já foi avisado do restock pode se inscrever de novo
		if ((await buscarNoSite(antiga.id))?.ativa) return guardarInscricao(x, 'repetida');
		encerrarInscricao(antiga.id);
	}
	guardarInscricao(x, lerRestock(guild.id).inscricoes ? 'falta' : 'desligado');
}

/** O produto voltou e falta chamar a pessoa. A mesma inscrição pode ter mais de um evento. */
function chamar(guild: Guild, evento: string, x: Inscricao) {
	const g = verInscricao(x.id);
	// Já saiu da lista (removida por aqui, por exemplo): não há quem chamar
	if (verChamada(evento) || (g && !g.ativa)) return;
	if (!x.whatsapp?.autorizado) return problema(guild, 'Não pedi para chamar um cliente no WhatsApp', COR_DO_LOG.atencao, 'o site não confirmou a autorização dessa pessoa');
	if (g) atualizarWhatsapp(x);
	else guardarInscricao(x, 'desligado');
	guardarChamada(evento, x);
}

/** Guarda o que o site mandou e só depois confirma. */
async function lerNovas(guild: Guild): Promise<void> {
	for (let n = 0; n < MAX_PAGINAS; n++) {
		// "whatsapp" faz o site oferecer essa opção: só digo que sei tratar quando a equipe tem onde ver quem chamar
		const eventos = objetos(objeto(await chamarRota('POST', `${ROTA}pegar`, { limite: POR_VEZ, ...(problemaDoCanalDasInscricoes(guild) ? {} : { whatsapp: true }) })).eventos);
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
			} else if (e.tipo === 'WHATSAPP_AVISAR') {
				const quem = lerInscricao(x);
				if (quem?.whatsapp) chamar(guild, evento, quem);
				else estranhos++;
			} else if (e.tipo === 'INSCRICAO_ENCERRADA' && idDoSite(x.id)) encerrarInscricao(idDoSite(x.id)!);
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

type Qual = { tipo: 'chamada' | 'inscricao'; id: string };
const ver = ({ tipo, id }: Qual) => (tipo === 'chamada' ? verChamada(id) : verInscricao(id));
const mudar = ({ tipo, id }: Qual, f: (x: Chamada | InscricaoGuardada) => void) => (tipo === 'chamada' ? mudarChamada(id, f) : mudarInscricao(id, f));
const marcaDe = ({ tipo, id }: Qual) => (tipo === 'chamada' ? marcaDaChamada(id) : marcaDaInscricao(id));

/** Como a mensagem está agora: aberta, ou com o fim e sem o número. */
async function montar(guild: Guild, { tipo, id }: Qual) {
	if (tipo === 'inscricao') {
		const g = verInscricao(id)!;
		return mensagemDaInscricao(guild.client, abrirInscricao(g), { fim: g.fim });
	}
	const c = verChamada(id)!;
	const g = verInscricao(c.inscricao);
	return g ? mensagemDaChamada(id, abrirInscricao(g), { link: linkDaChamada(c), fim: c.fim }) : null;
}

/** Procura no canal uma mensagem que comecei a mandar e não sei se chegou. */
async function procurar(guild: Guild, canal: NonNullable<ReturnType<typeof canalDeTexto>>, marca: string): Promise<string | null> {
	const ultimas = await canal.messages.fetch({ limit: 100, cache: false });
	return ultimas.find((m) => m.author.id === guild.client.user.id && JSON.stringify(m.components.map((c) => c.toJSON())).includes(marca))?.id ?? null;
}

/** As mensagens de quem saiu da lista: o número some, e elas passam a dizer o que aconteceu. */
export async function atualizarNoCanal(guild: Guild): Promise<void> {
	if (Date.now() < (estado.falhaDaEdicao?.proxima ?? 0)) return;
	const velhas: Qual[] = [...listarChamadas().filter((c) => c.editar).map((c) => ({ tipo: 'chamada' as const, id: c.id })), ...listarInscricoes().filter((x) => x.editar).map((x) => ({ tipo: 'inscricao' as const, id: x.id }))];
	for (const q of velhas) {
		const { editar, mensagemId, canalId, aviso } = ver(q) ?? {};
		// Ainda não sei se ela chegou: o envio procura primeiro
		if (!editar || aviso === 'mandando') continue;
		const canal = canalDeTexto(guild, canalId ?? null);
		try {
			const m = mensagemId && canal ? await montar(guild, q) : null;
			if (m) await comVersaoSimples(m.completa, m.simples, (x) => canal!.messages.edit(mensagemId!, x));
		} catch (e) {
			if (!sumiu(e)) {
				const vezes = (estado.falhaDaEdicao?.vezes ?? 0) + 1;
				estado.falhaDaEdicao = { vezes, proxima: Date.now() + esperaDaTentativa(vezes) };
				if (vezes === 1) console.warn('📥 Lista de espera: não atualizei um aviso no canal, tento de novo:', explicarErro(e));
				return;
			}
		}
		estado.falhaDaEdicao = null;
		mudar(q, (x) => {
			if (x.editar === editar) delete x.editar;
		});
	}
}

async function avisar(guild: Guild, pode: () => boolean): Promise<void> {
	if (Date.now() < (estado.falhaDoAviso?.proxima ?? 0)) return;
	const falhou = (motivo: string, passageira: boolean) => {
		const vezes = (estado.falhaDoAviso?.vezes ?? 0) + 1;
		estado.falhaDoAviso = { vezes, em: Date.now(), motivo, proxima: Date.now() + esperaDaTentativa(vezes) };
		// Sem o cliente nem o produto: o canal de registros não recebe inscrições
		if (vezes === (passageira ? 3 : 1)) problema(guild, 'Não consegui avisar de uma inscrição na lista de espera', COR_DO_LOG.ruim, motivo, 'A inscrição está guardada e o aviso sai quando o canal funcionar.');
	};
	const naFila = <T extends { aviso: string; em: number }>(l: T[]) => l.filter((x) => x.aviso === 'falta' || x.aviso === 'mandando').sort((a, b) => a.em - b.em);
	// Primeiro quem está esperando ser chamado
	const fila: Qual[] = [...naFila(listarChamadas()).map((c) => ({ tipo: 'chamada' as const, id: c.id })), ...naFila(listarInscricoes()).map((x) => ({ tipo: 'inscricao' as const, id: x.id }))];
	for (const q of fila) {
		const { inscricoes, canalInscricoes } = lerRestock(guild.id);
		// Sem canal escolhido não é uma falha: ficam guardadas até alguém escolher
		if (!pode() || !canalInscricoes || (q.tipo === 'inscricao' && !inscricoes)) return;
		const g = ver(q);
		if (g?.aviso !== 'falta' && g?.aviso !== 'mandando') continue;
		const impede = problemaDoCanalDasInscricoes(guild);
		if (impede) return falhou(impede, false);
		// Anoto antes de mandar: se o bot cair agora, a próxima vez procura a mensagem no canal antes de repetir
		const desde = g.canalId === canalInscricoes ? g.tentando : undefined;
		mudar(q, (x) => void Object.assign(x, { aviso: 'mandando', canalId: canalInscricoes, tentando: desde ?? Date.now() }));
		if (problemaAoSalvar()) return falhou('não consigo gravar no disco: não mando nenhum aviso assim, para não repetir depois', true);
		try {
			const canal = canalDeTexto(guild, canalInscricoes)!;
			let mensagemId = desde ? await procurar(guild, canal, marcaDe(q)) : null;
			const m = mensagemId || (q.tipo === 'chamada' && ver(q)?.fim) ? null : await montar(guild, q);
			// Uma tentativa só: se falhar, a próxima rodada procura no canal antes de repetir
			if (m) mensagemId = (await comVersaoSimples(m.completa, m.simples, (x) => mandar(canal, x, { codigo: codigoDe(q.tipo, q.id), vezes: 0 }))).id;
			mudar(q, (x) => {
				// Uma chamada que terminou antes de sair não vai para o canal
				Object.assign(x, mensagemId ? { aviso: 'enviado', mensagemId } : { aviso: 'descartada' });
				// Terminou enquanto eu mandava: a mensagem pode ter saído com o número
				if (x.fim) x.editar = (x.editar ?? 0) + 1;
				delete x.tentando;
			});
		} catch (e) {
			const passageira = falhaPassageira(e);
			// O Discord recusou: tenho certeza de que não chegou
			if (!passageira) mudar(q, (x) => void delete x.tentando);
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
		if (pode()) await atualizarNoCanal(guild);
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
	estado.falhaDaEdicao = null;
}
export function iniciarInscricoes(c: Client<true>) {
	pararInscricoes();
	cliente = c;
	Object.assign(estado, { semRota: false, proximaLeitura: 0, falhaDoSite: null, falhaDoAviso: null, falhaDaEdicao: null });
	relogio = setInterval(() => void rodadaDasInscricoes(), ritmo.rodada);
	relogio.unref();
}
export function pararInscricoes() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
