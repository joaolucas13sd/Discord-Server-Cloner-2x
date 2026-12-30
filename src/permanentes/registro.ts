import type { Guild, Message } from 'discord.js';
import { dadosDoServidor } from '../armazenamento';
import { canaisDosTickets, type CanalSalvo } from '../backup/dados';
import { salvarCanal, salvarLogs } from '../backup/fazer';
import { lerHistorico } from '../historico/arquivo';
import { modulosDeclarados, type MensagemPermanente, type MensagensPermanentes, type ModuloDeclarado } from '../registro/registro';
import { tarefa } from '../util/acompanhar';
import { servidorPronto, sumiu } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { acharLinha, apagarLinha, arquivosEmUso, criarLinha, limparAntigas, linhaDaMensagem, linhaPorId, linhasDe, marcar, marcadaEm, mudarLinha, mudarSituacao, problema, temMarca, type Linha, type Situacao, type TipoDaMensagem } from './banco';
import { guardarArquivos, interativos, lerConteudo, limparArquivos } from './copia';

/**
 * O registro central: que mensagens permanentes existem agora e uma cópia de cada uma. Os módulos dizem quais são as
 * deles (`permanentes` em src/<pasta>/dependencias.ts); um anúncio, que nenhum módulo mantém, entra quando é enviado.
 */

/** Um painel que muda toda hora (a vitrine, um leilão) não precisa de uma cópia nova a cada mudança: ele volta com os dados de agora. */
const ENTRE_COPIAS = { painel: 10 * 60_000, anuncio: 30_000 };
/** Quantas mensagens que valem por si guardo por servidor: passou disso, a mais antiga dá lugar. */
export const MAX_LIVRES = 300;
const CONFERIR_A_CADA = 24 * 60 * 60_000;

let ESPERA = 10_000;
let PAUSA = 1000;
/** Para os testes: quanto espero juntando as mudanças, e entre uma leitura e outra. */
export const _mudarEsperas = (juntar: number, pausa = 0) => void ([ESPERA, PAUSA] = [juntar, pausa]);
const respirar = () => new Promise((r) => setTimeout(r, PAUSA));

export interface Declarada extends MensagemPermanente {
	modulo: ModuloDeclarado & { permanentes: MensagensPermanentes };
}
/** O que os módulos mantêm nos canais agora. Um módulo com erro não atrapalha os outros: o que era dele fica como estava. */
export function declaradas(guild: Guild): { itens: Declarada[]; comErro: Set<string> } {
	const itens: Declarada[] = [];
	const comErro = new Set<string>();
	for (const m of modulosDeclarados()) {
		if (!m.permanentes) continue;
		const modulo = m as Declarada['modulo'];
		try {
			itens.push(...m.permanentes.listar(guild).map((x) => ({ ...x, modulo })));
		} catch (e) {
			comErro.add(m.id);
			console.error(`Mensagens permanentes: "${m.id}" não conseguiu listar as dele:`, e);
		}
	}
	return { itens, comErro };
}

export const temQuemRefaca = (l: Pick<Linha, 'modulo'>): boolean => !!modulosDeclarados().find((m) => m.id === l.modulo)?.permanentes?.refazer;

/** Foi apagada antes de eu ter uma cópia, e nenhum módulo sabe refazer: não há o que oferecer nem o que tentar. */
export const semVolta = (l: Linha): boolean => l.situacao === 'apagada' && !l.conteudo && (!!l.livre || !temQuemRefaca(l));

/** O canal como está agora, com a categoria dele: se um dia ele faltar em todos os backups, volta daqui. */
function doCanal(guild: Guild, canalId: string): Pick<Linha, 'canalNome' | 'categoria' | 'canalSalvo'> | null {
	const canal = guild.channels.cache.get(canalId);
	if (!canal || canal.isThread()) return null;
	const salvos = [canal.parent, canal].flatMap((c) => (c && salvarCanal(c)) ?? []);
	return { canalNome: canal.name, categoria: canal.parentId, canalSalvo: JSON.stringify(salvos) };
}
export const canaisSalvos = (l: Linha): CanalSalvo[] => (l.canalSalvo ? (JSON.parse(l.canalSalvo) as CanalSalvo[]) : []);

/** A situação que vale agora: um canal que sumiu com o bot desligado ainda não foi anotado. */
export const situacaoAgora = (guild: Guild, l: Linha): Situacao => (guild.available !== false && !guild.channels.cache.has(l.canal) ? 'perdida' : l.situacao);

/** O que há nesses canais são pedidos, registros e conversas: publicar de novo confundiria a equipe, e a cópia guardaria dados de clientes. */
export function porQueNaoGuardar(guild: Guild, canalId: string): string | null {
	if (canaisDosTickets(dadosDoServidor(guild.id)).has(canalId)) return 'esse canal é de um atendimento: o que há nele não é uma mensagem permanente';
	if (salvarLogs(guild.id).some((l) => l.canalId === canalId)) return 'esse canal é de registros (logs): republicar um registro o deixaria em dobro';
	const privado = modulosDeclarados().some((m) => m.canais?.(guild).some((c) => c.ids.includes(canalId) && c.automatico && c.automatico.quemVe !== 'todos'));
	return privado ? 'esse canal é da equipe e tem dados de pedidos: o que há nele não pode ser copiado' : null;
}

// ---------- O que existe ----------

/** Põe no registro o que os módulos declaram, e tira o que eles não mantêm mais. Só lê a memória e o banco: o Discord fica para a cópia. */
export function sincronizar(guild: Guild): void {
	if (problema() || guild.available === false) return;
	const { itens, comErro } = declaradas(guild);
	const vistas = new Set<number>();
	for (const x of itens) {
		if (!x.canalId) continue;
		const l = acharLinha(guild.id, x.modulo.id, x.chave, x.mensagemId) ?? criarLinha({ guild: guild.id, modulo: x.modulo.id, chave: x.chave, nome: x.nome, tipo: x.tipo, livre: x.livre ? 1 : 0, mensagem: x.mensagemId, canal: x.canalId, criada: Date.now(), ...doCanal(guild, x.canalId) });
		if (!l) continue;
		vistas.add(l.id);
		if (l.chave !== x.chave && !acharLinha(guild.id, x.modulo.id, x.chave, null)) mudarLinha(l.id, { chave: x.chave });
		if (l.mensagem !== x.mensagemId) {
			// O módulo publicou outra no lugar: a cópia é da nova
			mudarLinha(l.id, { nome: x.nome, mensagem: x.mensagemId, original: x.mensagemId, canal: x.canalId, criada: Date.now(), mudou: 1, situacao: 'no_ar', desde: Date.now(), erro: null, ...doCanal(guild, x.canalId) });
		} else if (l.nome !== x.nome || l.canal !== x.canalId) mudarLinha(l.id, { nome: x.nome, canal: x.canalId, ...doCanal(guild, x.canalId) });
	}
	const linhas = linhasDe(guild.id);
	for (const l of linhas) {
		// Uma apagada à mão continua aqui mesmo que o módulo já tenha percebido e esquecido dela: dá para trazer de volta
		if (!l.livre && !vistas.has(l.id) && l.situacao === 'no_ar' && !comErro.has(l.modulo)) apagarLinha(l.id);
	}
	const livres = linhas.filter((l) => l.livre);
	for (const l of livres.slice(0, Math.max(0, livres.length - MAX_LIVRES))) apagarLinha(l.id);
}

/** A mensagem ainda é de um módulo? O próprio bot tira a dele do registro do módulo quando apaga de propósito. */
const continuaDeclarada = (guild: Guild, l: Linha) => declaradas(guild).itens.some((x) => x.modulo.id === l.modulo && x.mensagemId === l.mensagem);

/** Uma mensagem do registro não está mais no canal: foi embora com ele, alguém apagou, ou foi o bot que tirou. */
function anotarSumico(guild: Guild, l: Linha): void {
	if (!guild.channels.cache.has(l.canal)) mudarSituacao(l, 'perdida');
	else if (l.livre || continuaDeclarada(guild, l)) mudarSituacao(l, 'apagada');
}

// ---------- A cópia ----------

type Leitura = 'copiada' | 'igual' | 'sumiu' | 'vazia';
/** Lê a mensagem no canal e guarda como ela está. Lança quando o Discord não responde. */
async function copiar(guild: Guild, l: Linha): Promise<Leitura> {
	const canal = canalDeTexto(guild, l.canal);
	if (!canal) return anotarSumico(guild, l), 'sumiu';
	let m: Message;
	try {
		m = await canal.messages.fetch({ message: l.mensagem, cache: false, force: true });
	} catch (e) {
		if (!sumiu(e)) throw e;
		// O módulo pode ter publicado outra enquanto eu perguntava
		const agora = linhaPorId(guild.id, l.id);
		if (agora?.mensagem === l.mensagem) anotarSumico(guild, agora);
		return 'sumiu';
	}
	mudarSituacao(l, 'no_ar');
	if (l.conteudo && l.copiada && !l.mudou && (m.editedTimestamp ?? 0) < l.copiada) return mudarLinha(l.id, { ...doCanal(guild, l.canal) }), 'igual';
	const lida = lerConteudo(m);
	if (!lida) return mudarLinha(l.id, { mudou: 0, copiada: Date.now(), erro: 'não há nada nessa mensagem que eu saiba copiar' }), 'vazia';
	// Um painel volta com os dados e as imagens do próprio módulo: não gasto disco com os arquivos dele
	const arquivos = temQuemRefaca(l) ? [] : await guardarArquivos(lida.arquivos);
	const perdidos = arquivos.filter((a) => !a.guardado).map((a) => a.nome);
	mudarLinha(l.id, {
		conteudo: JSON.stringify(lida.conteudo),
		arquivos: JSON.stringify(arquivos),
		componentes: interativos(lida.conteudo.components).length,
		criada: m.createdTimestamp ?? l.criada,
		copiada: Date.now(),
		mudou: 0,
		erro: perdidos.length ? `não consegui guardar ${perdidos.join(', ')} (grande demais, ou sem espaço)` : null,
		...doCanal(guild, l.canal),
	});
	return 'copiada';
}

/** Copia o que ainda falta (ou mudou). Com `tudo`, confere também cada uma das que já tenho. */
async function copiarAsQueFaltam(guild: Guild, tudo: boolean): Promise<void> {
	const falta = (l: Linha) => l.situacao === 'no_ar' && (!l.copiada || (!!l.mudou && Date.now() - l.copiada > ENTRE_COPIAS[l.tipo]));
	for (const { id } of linhasDe(guild.id).filter((l) => tudo || falta(l))) {
		// Copiar demora: ela pode ter mudado ou saído enquanto eu lia as outras
		const l = linhaPorId(guild.id, id);
		if (!l) continue;
		try {
			await copiar(guild, l);
		} catch (e) {
			console.warn(`Mensagens permanentes: não consegui copiar "${l.nome}" agora: ${explicarErro(e)}.`);
		}
		await respirar();
	}
}

const LINK = /https:\/\/discord\.com\/channels\/(\d{15,25})\/(\d{15,25})\/(\d{15,25})/;
/** Uma vez só: os anúncios enviados antes deste registro existir. O histórico guardou o link de cada um. */
function acharAnunciosAntigos(guild: Guild): void {
	if (temMarca(guild.id, 'anuncios_antigos')) return;
	for (const r of lerHistorico([guild.id], { evento: 'anuncios.enviado', limite: MAX_LIVRES })) {
		const [, servidor, canalId, mensagemId] = LINK.exec(r.texto) ?? [];
		if (servidor === guild.id && canalDeTexto(guild, canalId) && !porQueNaoGuardar(guild, canalId) && !linhaDaMensagem(mensagemId, guild.id)) criarLinha({ guild: guild.id, modulo: 'anuncios', chave: mensagemId, nome: nomeDoAnuncio(guild, canalId), tipo: 'anuncio', livre: 1, mensagem: mensagemId, canal: canalId, criada: r.em, ...doCanal(guild, canalId) });
	}
	marcar(guild.id, 'anuncios_antigos');
}
const nomeDoAnuncio = (guild: Guild, canalId: string) => `Anúncio em #${guild.channels.cache.get(canalId)?.name ?? 'canal'}`;

/** Uma volta inteira: o que os módulos têm, o que falta copiar e, uma vez por dia (ou com `tudo`), se cada uma continua no canal. */
export const cuidarDasMensagens = (guild: Guild, { tudo = false } = {}): Promise<void> =>
	comTrava(`permanentes:${guild.id}`, async () => {
		if (problema() || guild.available === false) return;
		sincronizar(guild);
		acharAnunciosAntigos(guild);
		const deHoje = Date.now() - marcadaEm(guild.id, 'conferi') < CONFERIR_A_CADA;
		await copiarAsQueFaltam(guild, tudo || !deHoje);
		if (tudo || !deHoje) {
			marcar(guild.id, 'conferi');
			limparAntigas();
			limparArquivos(arquivosEmUso());
		}
	});

// ---------- Entrar no registro ----------

export interface NovaPermanente {
	canalId: string;
	mensagemId: string;
	/** Como aparece para a equipe. */
	nome?: string;
	tipo?: TipoDaMensagem;
	/** De que módulo ela é (sem isto, um anúncio). */
	modulo?: string;
}
/**
 * Uma mensagem que nenhum módulo mantém e que precisa voltar com o servidor: um anúncio, um regulamento, um comunicado.
 * Ela já foi enviada: um problema aqui nunca pode parecer que o envio falhou, senão alguém manda de novo.
 */
export function registrarPermanente(guild: Guild, { canalId, mensagemId, nome, tipo = 'anuncio', modulo = 'anuncios' }: NovaPermanente): Linha | null {
	try {
		const ja = linhaDaMensagem(mensagemId, guild.id);
		if (ja || porQueNaoGuardar(guild, canalId)) return ja;
		const l = criarLinha({ guild: guild.id, modulo, chave: mensagemId, nome: nome?.trim() || nomeDoAnuncio(guild, canalId), tipo, livre: 1, mensagem: mensagemId, canal: canalId, criada: Date.now(), ...doCanal(guild, canalId) });
		emBreve(guild);
		return l;
	} catch (e) {
		console.error('Mensagens permanentes: não consegui guardar uma mensagem que acabou de ser enviada:', e);
		return null;
	}
}

// ---------- O que o Discord avisa ----------

const esperando = new Map<string, NodeJS.Timeout>();
/** Uma volta daqui a pouco: várias mensagens seguidas viram uma só. */
function emBreve(guild: Guild): void {
	if (esperando.has(guild.id) || problema()) return;
	esperando.set(
		guild.id,
		setTimeout(
			tarefa('Copiar as mensagens permanentes', () => {
				esperando.delete(guild.id);
				const agora = servidorPronto(guild.client, guild.id);
				return agora && cuidarDasMensagens(agora);
			}),
			ESPERA,
		).unref(),
	);
}
export function esquecerEsperas(): void {
	for (const t of esperando.values()) clearTimeout(t);
	esperando.clear();
}

type MensagemMinha = { id: string; guild: Guild | null; client: Message['client']; author: { id: string } | null };
/** Mandei uma mensagem: pode ser um painel que um módulo acabou de publicar. */
export function aoMandarMensagem(m: MensagemMinha): void {
	if (m.guild && m.author?.id === m.client.user.id) emBreve(m.guild);
}
/** Uma mensagem do registro mudou no canal: a cópia fica velha. */
export function aoMudarMensagem(m: Pick<MensagemMinha, 'id' | 'guild'>): void {
	const l = m.guild && linhaDaMensagem(m.id, m.guild.id);
	if (!l || !m.guild) return;
	mudarLinha(l.id, { mudou: 1 });
	emBreve(m.guild);
}
/** Sumiram mensagens: as do registro ficam marcadas. Espero um instante, porque o próprio bot apaga antes de anotar que tirou. */
export function aoSumirMensagens(guild: Guild, ids: readonly string[]): void {
	if (!ids.some((id) => linhaDaMensagem(id, guild.id))) return;
	setTimeout(
		tarefa('Conferir uma mensagem apagada', () => {
			for (const id of ids) {
				const l = linhaDaMensagem(id, guild.id);
				if (l) anotarSumico(guild, l);
			}
			sincronizar(guild);
		}),
		Math.min(ESPERA, 5000),
	).unref();
}
/** Um canal foi apagado: as mensagens dele se perderam com ele. */
export function aoSumirCanal(guild: Guild, canalId: string): void {
	for (const l of linhasDe(guild.id)) if (l.canal === canalId) mudarSituacao(l, 'perdida');
}
