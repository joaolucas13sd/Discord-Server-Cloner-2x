import { randomBytes } from 'node:crypto';
import {
	DiscordAPIError,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	ThreadAutoArchiveDuration,
	type Client,
	type Guild,
	type GuildMember,
	type Message,
} from 'discord.js';
import { imagemExiste } from '../armazenamento';
import { icone } from '../emojis';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import {
	LIMITE_LEILOES,
	MAX_DURACAO,
	MAX_VALOR,
	brl,
	lerLeiloes,
	lider,
	proximoMinimo,
	salvarLeiloes,
	servidoresComLeiloes,
	verLeiloes,
	type Lance,
	type Leilao,
} from './dados';
import {
	anexosDoLeilao,
	avisoNoTopico,
	mensagemDoLeilao,
	mensagemDoResultado,
	mensagemParaOVencedor,
	mensagemParaOVendedor,
	mensagemSuperado,
	nomeDoTopico,
	textoDoDole,
	textoDoTopico,
} from './mensagem';

/**
 * O leiloeiro: envia os leilões, recebe os lances, faz a contagem do "dou-lhe" e encerra na hora
 * certa. Tudo fica salvo em data/dados.json: se o bot estiver desligado no fim, ele encerra quando voltar.
 */

/** Olha os leilões pelo menos a cada hora (e exatamente no próximo fim ou "dou-lhe"). */
const INTERVALO_MAXIMO = 60 * 60_000;
/** Espaço mínimo entre duas edições da mensagem do leilão (vários lances juntos viram uma edição). */
export const ESPERA_EDICAO = 1500;
/** Quem teve o lance coberto recebe no máximo uma DM por minuto de cada leilão. */
const ESPERA_AVISO = 60_000;

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
/** Leilões sendo enviados ou encerrados (um clique duplo não faz duas vezes). */
const ocupados = new Set<string>();
const edicoes = new Map<string, { timer?: NodeJS.Timeout; ultima: number }>();
const avisados = new Map<string, number>();

const segundos = (ms: number) => Math.floor(ms / 1000);
type Resultado<T = object> = ({ ok: true } & T) | { erro: string };

export function iniciarLeiloes(client: Client<true>) {
	cliente = client;
	// Uma contagem que estava no meio quando o bot desligou não termina sozinha: ninguém pôde dar lance nesse tempo
	for (const guildId of servidoresComLeiloes()) {
		const d = lerLeiloes(guildId);
		const parados = Object.values(d.leiloes).filter((l) => l.status === 'ativo' && l.dole);
		if (!parados.length) continue;
		for (const l of parados) l.dole = null;
		salvarLeiloes(guildId, d);
		const guild = client.guilds.cache.get(guildId);
		if (guild) for (const l of parados) atualizarMensagemEmBreve(guild, l.id);
	}
	verificar();
}

export function pararLeiloes() {
	clearTimeout(relogio);
	for (const e of edicoes.values()) clearTimeout(e.timer);
	edicoes.clear();
	cliente = undefined;
}

/** Recalcula quando olhar de novo. Chame depois de enviar, dar lance, prorrogar ou encerrar. */
export function reprogramarLeiloes() {
	if (!cliente) return;
	clearTimeout(relogio);
	const agora = Date.now();
	let proximo = agora + INTERVALO_MAXIMO;
	for (const guildId of servidoresComLeiloes()) {
		for (const l of Object.values(verLeiloes(guildId)?.leiloes ?? {})) {
			if (l.status !== 'ativo' || ocupados.has(l.id)) continue;
			if (l.terminaEm !== null) proximo = Math.min(proximo, l.terminaEm);
			if (l.dole) proximo = Math.min(proximo, l.dole.proxima);
		}
	}
	relogio = setTimeout(verificar, Math.max(proximo - agora + 50, 250));
}

function verificar() {
	const agora = Date.now();
	for (const guildId of servidoresComLeiloes()) {
		for (const l of Object.values(verLeiloes(guildId)?.leiloes ?? {})) {
			if (l.status !== 'ativo' || ocupados.has(l.id)) continue;
			if (l.terminaEm !== null && l.terminaEm <= agora) void encerrarLeilao(guildId, l.id);
			else if (l.dole && l.dole.proxima <= agora) void avancarDole(guildId, l.id);
		}
	}
	reprogramarLeiloes();
}

const servidor = (guildId: string) => cliente?.guilds.cache.get(guildId);

// ---------- Rascunho ----------

export interface InfoDoLeilao {
	titulo: string;
	descricao: string;
	inicial: number;
	incremento: number;
	duracao: number;
}

function novoId(leiloes: Record<string, Leilao>): string {
	let id: string;
	do id = randomBytes(4).toString('hex');
	while (leiloes[id]);
	return id;
}

export function criarRascunho(guild: Guild, autorId: string, info: InfoDoLeilao): Resultado<{ l: Leilao }> {
	const d = lerLeiloes(guild.id);
	const abertos = Object.values(d.leiloes).filter((l) => l.status === 'rascunho' || l.status === 'ativo').length;
	if (abertos >= LIMITE_LEILOES) return { erro: `já tem ${LIMITE_LEILOES} leilões configurando ou acontecendo (encerre ou apague algum)` };
	const id = novoId(d.leiloes);
	const l: Leilao = {
		id,
		autorId,
		vendedorId: autorId,
		...info,
		imagem: null,
		canalId: canalDeTexto(guild, d.config.canalId) ? d.config.canalId : null,
		cargos: [],
		status: 'rascunho',
		criadoEm: Date.now(),
		iniciadoEm: null,
		terminaEm: null,
		encerradoEm: null,
		mensagemId: null,
		topicoId: null,
		lances: [],
		totalDeLances: 0,
		dole: null,
		prorrogacoes: 0,
		vencedor: null,
	};
	d.leiloes[id] = l;
	salvarLeiloes(guild.id, d);
	return { ok: true, l };
}

/** Muda um leilão e salva. Devolve o leilão atualizado, ou null se ele não existe mais. */
export function mudarLeilao(guildId: string, id: string, mudar: (l: Leilao) => void): Leilao | null {
	const d = lerLeiloes(guildId);
	const l = d.leiloes[id];
	if (!l) return null;
	mudar(l);
	salvarLeiloes(guildId, d);
	return l;
}

export function apagarLeilao(guildId: string, id: string): Resultado {
	const d = lerLeiloes(guildId);
	const l = d.leiloes[id];
	if (!l) return { erro: 'esse leilão não existe mais' };
	if (l.status === 'ativo' || ocupados.has(id)) return { erro: 'cancele ou encerre o leilão antes de apagar' };
	delete d.leiloes[id];
	salvarLeiloes(guildId, d);
	return { ok: true };
}

// ---------- Enviar ----------

/** O que falta para enviar o leilão (vazio = pronto). */
export function pendenciasDoLeilao(l: Leilao, guild: Guild): string[] {
	const falta: string[] = [];
	const canal = canalDeTexto(guild, l.canalId);
	if (!l.canalId) falta.push('escolher o canal');
	else if (!canal) falta.push('escolher outro canal (o escolhido não existe mais)');
	else {
		const p = canal.permissionsFor(guild.members.me!);
		const sem = [
			!p.has(PermissionFlagsBits.ViewChannel) && 'Ver canal',
			!p.has(PermissionFlagsBits.SendMessages) && 'Enviar mensagens',
			l.imagem && 'arquivo' in l.imagem && !p.has(PermissionFlagsBits.AttachFiles) && 'Anexar arquivos',
		].filter(Boolean);
		if (sem.length) falta.push(`me dar permissão em ${canal}: ${sem.join(', ')}`);
	}
	if (l.imagem && 'arquivo' in l.imagem && !imagemExiste(l.imagem.arquivo)) falta.push('escolher a imagem de novo (o arquivo sumiu)');
	return falta;
}

/** Sem a permissão de criar tópicos o leilão sai igual, só sem a "Discussão". */
export function podeAbrirTopico(guild: Guild, canalId: string | null): boolean {
	const canal = canalDeTexto(guild, canalId);
	if (!canal) return false;
	const p = canal.permissionsFor(guild.members.me!);
	return p.has(PermissionFlagsBits.CreatePublicThreads) && p.has(PermissionFlagsBits.SendMessagesInThreads);
}

async function abrirTopico(guild: Guild, msg: Message, l: Leilao) {
	if (!podeAbrirTopico(guild, msg.channelId)) return;
	try {
		const topico = await msg.startThread({ name: nomeDoTopico(l), autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek, reason: 'Discussão do leilão' });
		mudarLeilao(guild.id, l.id, (x) => {
			x.topicoId = topico.id;
		});
		await topico.send(avisoNoTopico(textoDoTopico(l))).catch(() => {});
	} catch (e) {
		console.warn(`Não consegui abrir o tópico do leilão ${l.id}:`, explicarErro(e));
	}
}

export async function enviarLeilao(guild: Guild, id: string): Promise<Resultado<{ l: Leilao }>> {
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'rascunho') return { erro: 'esse leilão já foi enviado' };
	if (ocupados.has(id)) return { erro: 'já estou enviando esse leilão' };
	const falta = pendenciasDoLeilao(l, guild);
	if (falta.length) return { erro: `falta ${falta.join(' e ')}` };
	const canal = canalDeTexto(guild, l.canalId)!;

	ocupados.add(id);
	try {
		const agora = Date.now();
		const pronto: Leilao = { ...l, status: 'ativo', iniciadoEm: agora, terminaEm: agora + l.duracao };
		let msg: Message;
		try {
			msg = await canal.send({ ...mensagemDoLeilao(pronto, guild, d.config), files: anexosDoLeilao(pronto) });
		} catch (e) {
			return { erro: explicarErro(e) };
		}
		const enviado = mudarLeilao(guild.id, id, (x) => {
			x.status = 'ativo';
			x.iniciadoEm = agora;
			x.terminaEm = agora + x.duracao;
			x.mensagemId = msg.id;
			x.canalId = canal.id;
		});
		if (!enviado) {
			await msg.delete().catch(() => {});
			return { erro: 'o rascunho foi apagado enquanto eu enviava' };
		}
		console.log(`Leilão "${enviado.titulo}" começou em "${guild.name}" (#${canal.name}).`);
		if (d.config.topico) await abrirTopico(guild, msg, enviado);
		return { ok: true, l: lerLeiloes(guild.id).leiloes[id] ?? enviado };
	} finally {
		ocupados.delete(id);
		reprogramarLeiloes();
	}
}

/** Manda a mensagem do leilão de novo (se a antiga foi apagada, ou para subir no canal). */
export async function reenviarLeilao(guild: Guild, id: string): Promise<Resultado<{ l: Leilao }>> {
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo') return { erro: 'esse leilão não está acontecendo' };
	const canal = canalDeTexto(guild, l.canalId);
	if (!canal) return { erro: 'o canal do leilão não existe mais' };
	let msg: Message;
	try {
		msg = await canal.send({ ...mensagemDoLeilao(l, guild, d.config), files: anexosDoLeilao(l) });
	} catch (e) {
		return { erro: explicarErro(e) };
	}
	const antiga = l.mensagemId;
	const atual = mudarLeilao(guild.id, id, (x) => {
		x.mensagemId = msg.id;
	});
	if (antiga) await canal.messages.delete(antiga).catch(() => {});
	return atual ? { ok: true, l: atual } : { erro: 'o leilão foi apagado' };
}

// ---------- Mensagem no canal ----------

/** Edita a mensagem do leilão com o que está salvo agora. Devolve se conseguiu. */
export async function atualizarMensagem(guild: Guild, id: string): Promise<boolean> {
	const e = edicoes.get(id);
	if (e) {
		clearTimeout(e.timer);
		e.timer = undefined;
		e.ultima = Date.now();
	} else edicoes.set(id, { ultima: Date.now() });
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	const canal = l && canalDeTexto(guild, l.canalId);
	if (!l?.mensagemId || !canal) return false;
	try {
		await canal.messages.edit(l.mensagemId, mensagemDoLeilao(l, guild, d.config));
		return true;
	} catch (erro) {
		// A imagem enviada é um anexo da mensagem: se o Discord não achar, vai de novo junto
		const anexos = anexosDoLeilao(l);
		if (anexos.length && erro instanceof DiscordAPIError && erro.code === RESTJSONErrorCodes.InvalidFormBodyOrContentType) {
			return canal.messages.edit(l.mensagemId, { ...mensagemDoLeilao(l, guild, d.config), files: anexos, attachments: [] }).then(
				() => true,
				(e2) => {
					console.warn(`Não consegui atualizar o leilão ${id}:`, explicarErro(e2));
					return false;
				},
			);
		}
		console.warn(`Não consegui atualizar o leilão ${id}:`, explicarErro(erro));
		return false;
	}
}

/** Atualiza a mensagem logo (vários lances em sequência viram uma edição só). */
export function atualizarMensagemEmBreve(guild: Guild, id: string) {
	const e = edicoes.get(id) ?? { ultima: 0 };
	edicoes.set(id, e);
	if (e.timer) return;
	e.timer = setTimeout(
		() => {
			e.timer = undefined;
			void atualizarMensagem(guild, id);
		},
		Math.max(0, e.ultima + ESPERA_EDICAO - Date.now()),
	);
}

async function postarNoTopico(guild: Guild, l: Leilao, conteudo: string) {
	if (!l.topicoId) return;
	const topico = await guild.channels.fetch(l.topicoId).catch(() => null);
	if (!topico?.isThread()) return;
	await topico.send(avisoNoTopico(conteudo)).catch(() => {});
}

// ---------- Lances ----------

/** O que impede essa pessoa de dar lance agora (sem olhar o valor), ou null. */
export function problemaParaDarLance(l: Leilao | undefined, member: GuildMember, agora = Date.now()): string | null {
	if (!l || l.status === 'rascunho') return 'esse leilão não existe mais';
	if (l.status === 'cancelado') return 'esse leilão foi cancelado';
	if (l.status !== 'ativo' || ocupados.has(l.id) || (l.terminaEm !== null && l.terminaEm <= agora)) return 'esse leilão já terminou';
	if (member.id === l.vendedorId) return 'você é quem está vendendo esse item: não dá para dar lance nele';
	if (l.cargos.length && !l.cargos.some((c) => member.roles.cache.has(c))) {
		return `só quem tem ${l.cargos.map((c) => `<@&${c}>`).join(' ou ')} pode dar lance`;
	}
	const frente = lider(l);
	if (frente?.userId === member.id) return `você já está na frente com ${brl(frente.valor)}: espere alguém cobrir`;
	return null;
}

export type LanceAceito = { ok: true; l: Leilao; anterior: Lance | null; prorrogou: boolean; doleParado: boolean };

/** Confere e guarda o lance (tudo de uma vez, sem esperar nada no meio: dois lances juntos não passam juntos). */
export function registrarLance(member: GuildMember, id: string, valor: number, agora = Date.now()): LanceAceito | { erro: string } {
	const d = lerLeiloes(member.guild.id);
	const l = d.leiloes[id];
	const problema = problemaParaDarLance(l, member, agora);
	if (problema) return { erro: problema };
	const minimo = proximoMinimo(l);
	if (valor < minimo) return { erro: `o lance mínimo agora é ${brl(minimo)}` };
	if (valor > MAX_VALOR) return { erro: `o lance máximo é ${brl(MAX_VALOR)}` };

	const anterior = lider(l);
	l.lances.push({ userId: member.id, valor, em: agora });
	l.totalDeLances++;
	d.config.estatisticas.lances++;
	const doleParado = l.dole !== null;
	l.dole = null;
	let prorrogou = false;
	const janela = d.config.prorrogar * 60_000;
	if (janela && l.terminaEm !== null && l.terminaEm - agora < janela) {
		l.terminaEm = agora + janela;
		l.prorrogacoes++;
		prorrogou = true;
	}
	salvarLeiloes(member.guild.id, d);
	return { ok: true, l, anterior, prorrogou, doleParado };
}

/** Depois de um lance: atualiza a mensagem, avisa quem foi coberto e conta no tópico o que mudou. */
export async function depoisDoLance(guild: Guild, r: LanceAceito, quem: string) {
	reprogramarLeiloes();
	atualizarMensagemEmBreve(guild, r.l.id);
	const c = lerLeiloes(guild.id).config;
	const valor = brl(lider(r.l)?.valor ?? 0);
	const tarefas: Promise<unknown>[] = [];
	if (r.doleParado) tarefas.push(postarNoTopico(guild, r.l, `${icone('lance')} <@${quem}> cobriu com **${valor}**: a contagem parou.`));
	if (r.prorrogou && r.l.terminaEm) {
		tarefas.push(
			postarNoTopico(guild, r.l, `${icone('cronometro')} Lance no fim: o leilão foi até <t:${segundos(r.l.terminaEm)}:T> (<t:${segundos(r.l.terminaEm)}:R>).`),
		);
	}
	if (c.avisarSuperado && r.anterior && r.anterior.userId !== quem) tarefas.push(avisarSuperado(guild, r.l, r.anterior));
	await Promise.allSettled(tarefas);
}

async function avisarSuperado(guild: Guild, l: Leilao, anterior: Lance) {
	const chave = `${l.id}:${anterior.userId}`;
	const agora = Date.now();
	if (agora - (avisados.get(chave) ?? 0) < ESPERA_AVISO) return;
	avisados.set(chave, agora);
	if (avisados.size > 2000) for (const [k, em] of avisados) if (agora - em > ESPERA_AVISO) avisados.delete(k);
	const usuario = await guild.client.users.fetch(anterior.userId).catch(() => null);
	await usuario?.send(mensagemSuperado(l, guild, anterior)).catch(() => {});
}

// ---------- Dou-lhe uma, dou-lhe duas, dou-lhe três ----------

export function iniciarDole(guild: Guild, id: string, por: string): Resultado<{ l: Leilao }> {
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo' || ocupados.has(id)) return { erro: 'esse leilão não está acontecendo' };
	if (!l.lances.length) return { erro: 'ninguém deu lance ainda: não tem para quem vender' };
	if (l.dole) return { erro: 'a contagem já começou' };
	l.dole = { etapa: 1, proxima: Date.now() + d.config.dole * 1000, por };
	salvarLeiloes(guild.id, d);
	reprogramarLeiloes();
	atualizarMensagemEmBreve(guild, id);
	void postarNoTopico(guild, l, textoDoDole(l, d.config));
	return { ok: true, l };
}

export function pararDole(guild: Guild, id: string): Resultado<{ l: Leilao }> {
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo') return { erro: 'esse leilão não está acontecendo' };
	if (!l.dole) return { erro: 'a contagem não está acontecendo' };
	l.dole = null;
	salvarLeiloes(guild.id, d);
	reprogramarLeiloes();
	atualizarMensagemEmBreve(guild, id);
	void postarNoTopico(guild, l, `-# ${icone('pausar')} A equipe parou a contagem.`);
	return { ok: true, l };
}

async function avancarDole(guildId: string, id: string) {
	const guild = servidor(guildId);
	if (!guild) return;
	const d = lerLeiloes(guildId);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo' || !l.dole || l.dole.proxima > Date.now()) return;
	if (l.dole.etapa === 3) {
		await encerrarLeilao(guildId, id);
		return;
	}
	l.dole = { ...l.dole, etapa: l.dole.etapa === 1 ? 2 : 3, proxima: Date.now() + d.config.dole * 1000 };
	salvarLeiloes(guildId, d);
	reprogramarLeiloes();
	atualizarMensagemEmBreve(guild, id);
	await postarNoTopico(guild, l, textoDoDole(l, d.config));
}

// ---------- Equipe ----------

export function prorrogarLeilao(guild: Guild, id: string, ms: number): Resultado<{ l: Leilao }> {
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo' || ocupados.has(id)) return { erro: 'esse leilão não está acontecendo' };
	const agora = Date.now();
	const fim = Math.max(l.terminaEm ?? agora, agora) + ms;
	if (fim - agora > MAX_DURACAO) return { erro: 'o leilão pode ir até 30 dias a partir de agora' };
	l.terminaEm = fim;
	salvarLeiloes(guild.id, d);
	reprogramarLeiloes();
	atualizarMensagemEmBreve(guild, id);
	void postarNoTopico(guild, l, `${icone('cronometro')} A equipe prorrogou o leilão: agora termina <t:${segundos(fim)}:f> (<t:${segundos(fim)}:R>).`);
	return { ok: true, l };
}

/** Tira o lance de quem está na frente (lance errado ou de brincadeira): o anterior volta a valer. */
export function removerUltimoLance(guild: Guild, id: string): Resultado<{ l: Leilao; removido: Lance }> {
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo' || ocupados.has(id)) return { erro: 'só dá para tirar lances de um leilão acontecendo' };
	const removido = l.lances.pop();
	if (!removido) return { erro: 'ninguém deu lance ainda' };
	l.totalDeLances = Math.max(0, l.totalDeLances - 1);
	l.dole = null;
	salvarLeiloes(guild.id, d);
	reprogramarLeiloes();
	atualizarMensagemEmBreve(guild, id);
	const frente = lider(l);
	void postarNoTopico(
		guild,
		l,
		`${icone('lixeira')} A equipe tirou o lance de <@${removido.userId}> (${brl(removido.valor)}). ${
			frente ? `Agora quem está na frente é <@${frente.userId}> com **${brl(frente.valor)}**.` : 'Ninguém está na frente agora.'
		}`,
	);
	return { ok: true, l, removido };
}

export async function cancelarLeilao(guild: Guild, id: string): Promise<Resultado<{ l: Leilao }>> {
	if (ocupados.has(id)) return { erro: 'esse leilão está sendo encerrado' };
	const d = lerLeiloes(guild.id);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo') return { erro: 'esse leilão não está acontecendo' };
	l.status = 'cancelado';
	l.encerradoEm = Date.now();
	l.dole = null;
	salvarLeiloes(guild.id, d);
	reprogramarLeiloes();
	await atualizarMensagem(guild, id);
	await postarNoTopico(guild, l, `${icone('proibido')} Leilão cancelado pela equipe.`);
	return { ok: true, l };
}

// ---------- Fim ----------

/** O maior lance de quem ainda está no servidor (quem saiu perde a vez para o próximo). */
async function escolherVencedor(guild: Guild, lances: Lance[]): Promise<{ userId: string; valor: number } | null> {
	const vistos = new Set<string>();
	for (const x of [...lances].reverse()) {
		if (vistos.has(x.userId)) continue;
		vistos.add(x.userId);
		const membro = await guild.members.fetch(x.userId).catch(() => null);
		if (membro) return { userId: x.userId, valor: x.valor };
	}
	return null;
}

const nomeDe = async (guild: Guild, userId: string) => {
	const u = await guild.client.users.fetch(userId).catch(() => null);
	return u ? `<@${userId}> (${u.username})` : `<@${userId}>`;
};

/** Encerra o leilão agora: fecha os lances, escolhe o vencedor, atualiza a mensagem, anuncia e avisa na DM. */
export async function encerrarLeilao(guildId: string, id: string, guildAqui?: Guild): Promise<Resultado<{ l: Leilao }>> {
	const guild = guildAqui ?? servidor(guildId);
	if (!guild) return { erro: 'não estou mais nesse servidor' };
	if (ocupados.has(id)) return { erro: 'esse leilão já está sendo encerrado' };
	const d = lerLeiloes(guildId);
	const l = d.leiloes[id];
	if (!l || l.status !== 'ativo') return { erro: 'esse leilão não está acontecendo' };

	ocupados.add(id);
	try {
		// Fecha os lances antes de esperar qualquer coisa
		l.status = 'encerrado';
		l.encerradoEm = Date.now();
		l.dole = null;
		salvarLeiloes(guildId, d);

		const vencedor = await escolherVencedor(guild, l.lances);
		const d2 = lerLeiloes(guildId);
		const fim = d2.leiloes[id];
		if (!fim) return { erro: 'o leilão foi apagado' };
		fim.vencedor = vencedor;
		d2.config.estatisticas.encerrados++;
		if (vencedor) {
			d2.config.estatisticas.vendidos++;
			d2.config.estatisticas.arrecadado += vencedor.valor;
		}
		salvarLeiloes(guildId, d2);
		console.log(`Leilão "${fim.titulo}" encerrado em "${guild.name}": ${vencedor ? `vendido por ${brl(vencedor.valor)}` : 'sem vencedor'}.`);

		await atualizarMensagem(guild, id);
		const canal = canalDeTexto(guild, fim.canalId);
		if (canal) {
			await canal
				.send({ ...mensagemDoResultado(fim, guildId), ...(fim.mensagemId ? { reply: { messageReference: fim.mensagemId, failIfNotExists: false } } : {}) })
				.catch((e) => console.warn('Não consegui anunciar o fim do leilão:', explicarErro(e)));
		}
		await postarNoTopico(
			guild,
			fim,
			vencedor
				? `### ${icone('trofeu')} Vendido!\n<@${vencedor.userId}> arrematou por **${brl(vencedor.valor)}**.`
				: `### ${icone('info')} Leilão encerrado sem vencedor`,
		);
		if (vencedor) {
			const usuario = await guild.client.users.fetch(vencedor.userId).catch(() => null);
			await usuario?.send(mensagemParaOVencedor(fim, guild, d2.config, await nomeDe(guild, fim.vendedorId))).catch(() => {});
		}
		const vendedor = await guild.client.users.fetch(fim.vendedorId).catch(() => null);
		if (vendedor && !vendedor.bot) {
			await vendedor.send(mensagemParaOVendedor(fim, guild, vencedor ? await nomeDe(guild, vencedor.userId) : null)).catch(() => {});
		}
		return { ok: true, l: fim };
	} finally {
		ocupados.delete(id);
		reprogramarLeiloes();
	}
}

/** Para o painel principal: quantos estão acontecendo e quando o próximo termina. */
export function leiloesAcontecendo(guildId: string): Leilao[] {
	return Object.values(verLeiloes(guildId)?.leiloes ?? {}).filter((l) => l.status === 'ativo');
}
