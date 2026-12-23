import { ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits, escapeMarkdown, type Client, type Guild, type GuildBasedChannel, type GuildMember, type MessageCreateOptions } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { cargosDeMembro, ehSuporte, podeUsar } from '../permissoes';
import { receberDaFila } from '../site/fila';
import { problemaDoCanal } from '../util/canais';
import { codigoDe, mandar, mensagemExiste, sumiu } from '../util/discord';
import { botao, canalDeTexto, container, linha, separador, texto, type Interacao, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { apagarDadosVencidos, clienteDa, codigoDaEncomenda, ehSituacao, guardarEncomenda, lerDoSite, lerEncomendas, mudarEncomendas, servidoresComEncomendas, verEncomendas, type DadosDoCliente, type Encomenda, type Situacao } from './dados';
import { ID_AVISO } from './ids';

/** O aviso de cada encomenda no canal da equipe: posta, atualiza a situação e tenta de novo quando falha. */

const segundos = (ms: number) => Math.floor(ms / 1000);
export const NOME_DA_SITUACAO: Record<Situacao, string> = { aguardando: 'Aguardando atendimento', atendendo: 'Em atendimento', concluida: 'Concluída', cancelada: 'Cancelada' };
export const ICONE_DA_SITUACAO = { aguardando: 'ampulheta', atendendo: 'suporte', concluida: 'sucesso', cancelada: 'fechar' } as const;

export const telefone = (n: string) => `+55 (${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}`;

/** Quem não é da equipe vê o canal? Os dados dos clientes não podem ficar ali. */
export function canalPublico(guild: Guild, canal: GuildBasedChannel): boolean {
	const cargos = [guild.roles.everyone, ...cargosDeMembro(guild.id).map((id) => guild.roles.cache.get(id))];
	return cargos.some((c) => !!c && !!canal.permissionsFor(c)?.has(PermissionFlagsBits.ViewChannel));
}
export const POR_QUE_PUBLICO = 'todo mundo do servidor vê esse canal, e o aviso tem o nome e o WhatsApp do cliente: tire a permissão Ver canal de @everyone e dos cargos de membro, ou escolha outro';

/** O que impede de avisar no canal agora (null = nada). */
export function problemaParaAvisar(guild: Guild, canalId: string | null): string | null {
	const canal = canalDeTexto(guild, canalId);
	return problemaDoCanal(guild, canalId, { escolher: 'escolher o canal das encomendas' }) ?? (canal && canalPublico(guild, canal) ? POR_QUE_PUBLICO : null);
}

// ---------- A mensagem ----------

/** Um texto de várias linhas do cliente, com as quebras dele e sem nada virar formatação. */
const emLinhas = (t: string, max: number) => {
	const seguro = escapeMarkdown(t, { heading: true, bulletedList: true, numberedList: true, maskedLink: true }).replace(/^(\s*)(>|-#)/gm, '$1\\$2');
	return seguro.length > max ? `${seguro.slice(0, max - 1).replace(/\\+$/, '')}…` : seguro;
};

/** Os campos do pedido, com o que o cliente escreveu sem virar formatação nem link. */
export function camposDoPedido(c: DadosDoCliente): string {
	return [
		['JOGO / PLATAFORMA', escrito(c.jogo, 80)],
		['O QUE O CLIENTE PROCURA?', emLinhas(c.descricao, 2200)],
		['ORÇAMENTO', escrito(c.orcamento, 80)],
		['CLIENTE', c.nome ? escrito(c.nome, 80) : 'Não informado'],
		['WHATSAPP', telefone(c.whatsapp)],
	]
		.map(([rotulo, valor]) => `**${rotulo}**\n${valor}`)
		.join('\n\n');
}

type Acao = [para: Situacao, rotulo: string, estilo: ButtonStyle, icone: 'suporte' | 'check' | 'fechar' | 'repetir'];
const CANCELAR: Acao = ['cancelada', 'Cancelar', ButtonStyle.Secondary, 'fechar'];
const REABRIR: Acao = ['aguardando', 'Reabrir', ButtonStyle.Secondary, 'repetir'];
const ACOES: Record<Situacao, Acao[]> = {
	aguardando: [['atendendo', 'Atender', ButtonStyle.Success, 'suporte'], CANCELAR],
	atendendo: [['concluida', 'Concluir', ButtonStyle.Success, 'check'], CANCELAR],
	concluida: [REABRIR],
	cancelada: [REABRIR],
};

export function botoesDaEncomenda(e: Readonly<Encomenda>, c: DadosDoCliente | null, prefixo: string): ButtonBuilder[] {
	return [
		...ACOES[e.situacao].map(([para, rotulo, estilo, i]) => botao(`${prefixo}:${e.numero}:${para}`, rotulo, { estilo, emoji: icone(i) })),
		...(c ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Abrir WhatsApp').setURL(`https://wa.me/55${c.whatsapp}`)] : []),
	];
}

export const situacaoDa = (e: Readonly<Encomenda>) =>
	`${icone(ICONE_DA_SITUACAO[e.situacao])} ${NOME_DA_SITUACAO[e.situacao]}${e.por ? ` · <@${e.por}>${e.mudouEm ? ` <t:${segundos(e.mudouEm)}:R>` : ''}` : ''}`;

function mensagemDaEncomenda(guild: Guild, e: Readonly<Encomenda>) {
	const c = clienteDa(e);
	const itens: ItemDoContainer[] = [
		texto(`## ${icone('pedido')} NOVA SOLICITAÇÃO SOB ENCOMENDA`),
		separador(),
		texto(c ? camposDoPedido(c) : '-# Os dados do cliente foram apagados: passou do prazo de guarda.'),
		separador(),
		texto([`**Data:** <t:${segundos(e.recebidaEm)}:f>`, `**Pedido:** ${codigoDaEncomenda(e.numero)}`, `**Status:** ${situacaoDa(e)}`].join('\n')),
		linha(...botoesDaEncomenda(e, c, ID_AVISO)),
		texto(`-# ${escrito(guild.name, 60).toUpperCase()} — SISTEMA DE ENCOMENDAS`),
	];
	return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

const mensagemDeTeste = (guild: Guild, por: string): MessageCreateOptions => ({
	components: [
		container(
			[
				texto(`## ${icone('teste')} Teste das encomendas\nOs pedidos do formulário **Sob encomenda** do site vão aparecer aqui.\n-# Isto é só um teste, pedido por <@${por}>: nenhum cliente enviou nada.`),
				texto(`-# ${escrito(guild.name, 60).toUpperCase()} — SISTEMA DE ENCOMENDAS`),
			],
			corDoTema(),
		),
	],
	flags: MessageFlags.IsComponentsV2,
	allowedMentions: { parse: [] },
});

/** Manda o teste no canal escolhido (null = chegou). */
export async function mandarTeste(guild: Guild, por: string): Promise<string | null> {
	const { canalId } = lerEncomendas(guild.id);
	const problema = problemaParaAvisar(guild, canalId);
	if (problema) return problema;
	try {
		await mandar(canalDeTexto(guild, canalId)!, mensagemDeTeste(guild, por));
		return null;
	} catch (e) {
		return explicarErro(e);
	}
}

// ---------- Postar ----------

const falhasDo = new Map<string, { vezes: number; proxima: number }>();
const postando = new Set<string>();
/** A espera depois da primeira falha (os testes encurtam). */
export const esperaDoAviso = { base: 15_000, maior: 10 * 60_000 };

const porPostar = (guildId: string) => (verEncomendas(guildId)?.lista ?? []).filter((e) => !e.mensagemId && !e.avisada && e.dados && e.situacao === 'aguardando');
export const semAviso = (guildId: string) => porPostar(guildId).length;

/** Posta o que ainda não saiu, na ordem. Um problema para tudo e espera: nenhum pedido se perde nem sai duas vezes. */
export async function postarEncomendas(guild: Guild) {
	const config = lerEncomendas(guild.id);
	const espera = falhasDo.get(guild.id);
	if (!config.ativo || postando.has(guild.id) || (espera && Date.now() < espera.proxima)) return;
	const lista = porPostar(guild.id);
	if (!lista.length) return;
	postando.add(guild.id);
	try {
		for (const { numero } of lista) {
			// O canal e a encomenda podem ter mudado enquanto a anterior saía
			const agora = lerEncomendas(guild.id);
			const e = agora.lista.find((x) => x.numero === numero);
			if (!agora.ativo || !e || e.mensagemId || !e.dados || e.situacao !== 'aguardando') continue;
			const motivo = await postarUma(guild, e, agora.canalId);
			if (motivo) return falhou(guild, motivo);
		}
		falhasDo.delete(guild.id);
		if (verEncomendas(guild.id)?.ultimoErro) mudarEncomendas(guild.id, (d) => void (d.ultimoErro = null));
	} finally {
		postando.delete(guild.id);
	}
}

async function postarUma(guild: Guild, e: Readonly<Encomenda>, canalId: string | null): Promise<string | null> {
	const problema = problemaParaAvisar(guild, canalId);
	if (problema) return problema;
	try {
		// O código é o mesmo para a mesma encomenda: se eu cair entre mandar e gravar, o Discord não repete
		const m = await mandar(canalDeTexto(guild, canalId)!, mensagemDaEncomenda(guild, e), { codigo: codigoDe('encomenda', guild.id, e.id, canalId, e.mensagemId) });
		mudarEncomendas(guild.id, (d) => {
			const x = d.lista.find((k) => k.id === e.id);
			if (x) Object.assign(x, { mensagemId: m.id, canalId });
		});
		return null;
	} catch (erro) {
		return explicarErro(erro);
	}
}

/** Alguém pediu no painel para postar de novo (a mensagem foi apagada, ou o aviso saiu só pela webhook). null = postei. */
export async function repostar(guild: Guild, numero: number): Promise<string | null> {
	const e = verEncomendas(guild.id)?.lista.find((x) => x.numero === numero);
	if (!e) return 'essa encomenda não está mais na lista';
	if (postando.has(guild.id)) return 'estou postando agora mesmo: espere uns segundos';
	postando.add(guild.id);
	try {
		const canal = canalDeTexto(guild, e.canalId);
		if (e.mensagemId && canal && (await mensagemExiste(canal, e.mensagemId))) return `ela já está em ${canal}: https://discord.com/channels/${guild.id}/${canal.id}/${e.mensagemId}`;
		return await postarUma(guild, e, lerEncomendas(guild.id).canalId);
	} catch (erro) {
		return explicarErro(erro);
	} finally {
		postando.delete(guild.id);
	}
}

function falhou(guild: Guild, motivo: string) {
	const vezes = (falhasDo.get(guild.id)?.vezes ?? 0) + 1;
	falhasDo.set(guild.id, { vezes, proxima: Date.now() + Math.min(esperaDoAviso.maior, esperaDoAviso.base * 2 ** Math.min(vezes - 1, 6)) });
	const antes = verEncomendas(guild.id)?.ultimoErro?.motivo;
	if (antes === motivo) return;
	mudarEncomendas(guild.id, (d) => void (d.ultimoErro = { em: Date.now(), motivo }));
	void registrarEvento(guild, 'encomendas.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', 'o aviso no canal das encomendas'], ['Motivo', escrito(motivo, 300)], ['Esperando', String(semAviso(guild.id))]] });
}

/** Mudou o canal ou ligou: tenta já, sem esperar a pausa da falha anterior. */
export function tentarDeNovo(guild: Guild) {
	falhasDo.delete(guild.id);
	void postarEncomendas(guild).catch((e) => console.error('Encomendas: erro ao postar:', e instanceof Error ? e.message : String(e)));
}

/** Atualiza o aviso no canal com a situação de agora. Sumiu do canal: tudo bem, a encomenda continua no painel. */
export async function atualizarAviso(guild: Guild, e: Readonly<Encomenda>): Promise<string | null> {
	const canal = canalDeTexto(guild, e.canalId);
	if (!e.mensagemId || !canal) return null;
	try {
		await canal.messages.edit(e.mensagemId, mensagemDaEncomenda(guild, e));
		return null;
	} catch (erro) {
		return sumiu(erro) ? null : explicarErro(erro);
	}
}

// ---------- Situação ----------

export const podeAtender = (member: GuildMember) => podeUsar(member, 'encomendas') || ehSuporte(member);

export async function mudarSituacao(guild: Guild, por: string, numero: number, para: Situacao): Promise<{ encomenda: Encomenda; falha: string | null } | 'sumiu' | 'igual'> {
	const antes = verEncomendas(guild.id)?.lista.find((e) => e.numero === numero);
	if (!antes) return 'sumiu';
	if (antes.situacao === para) return 'igual';
	const de = antes.situacao;
	const nova = mudarEncomendas(guild.id, (d) => {
		const e = d.lista.find((x) => x.numero === numero)!;
		Object.assign(e, { situacao: para, por, mudouEm: Date.now() });
	}).lista.find((e) => e.numero === numero)!;
	void registrarEvento(guild, 'encomendas.situacao', { por, linhas: [['Pedido', codigoDaEncomenda(numero)], ['Antes', NOME_DA_SITUACAO[de]], ['Agora', NOME_DA_SITUACAO[para]]] });
	return { encomenda: nova, falha: await atualizarAviso(guild, nova) };
}

/** Os botões do aviso, no canal da equipe. */
export async function tratarAviso(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('ens:')) return false;
	if (!i.isButton()) return true;
	const [, , numero, para] = i.customId.split(':');
	const responder = (t: string) => i.reply({ content: t, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
	if (!podeAtender(i.member)) {
		await responder(`${icone('cadeado')} Só a equipe atende as encomendas.`);
		return true;
	}
	if (!ehSituacao(para ?? '')) return true;
	await i.deferUpdate();
	const r = await mudarSituacao(i.guild, i.user.id, Number(numero), para as Situacao);
	const avisar = (t: string) => i.followUp({ content: t, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
	if (r === 'sumiu') await avisar(`${icone('aviso')} Essa encomenda não está mais na lista.`);
	else if (r === 'igual') await avisar(`${icone('info')} Ela já está assim.`);
	else if (r.falha) await avisar(`${icone('aviso')} Mudei a situação, mas não consegui atualizar esta mensagem: ${r.falha}.`);
	return true;
}

// ---------- A fila do site ----------

receberDaFila('encomenda', {
	ligado: (guildId) => verEncomendas(guildId)?.ativo ?? false,
	guardar(guild, item) {
		const c = lerDoSite(item.dados);
		if (!c) {
			console.warn('Encomendas: chegou um pedido com dados que não valem; deixei de lado.');
			void registrarEvento(guild, 'encomendas.falha', { cor: COR_DO_LOG.ruim, linhas: [['O que falhou', 'um pedido do site veio com dados que não valem'], ['Enviado', `<t:${segundos(item.em)}:f>`]] });
			return;
		}
		const nova = guardarEncomenda(guild.id, item, c);
		if (nova) void registrarEvento(guild, 'encomendas.recebida', { cor: COR_DO_LOG.bom, linhas: [['Pedido', codigoDaEncomenda(nova.numero)], ['Jogo', escrito(c.jogo, 80)], ['Orçamento', escrito(c.orcamento, 80)]] });
	},
	depois: postarEncomendas,
	aoMudar(guild, motivo) {
		void registrarEvento(guild, 'encomendas.falha', { cor: motivo ? COR_DO_LOG.ruim : COR_DO_LOG.bom, linhas: [['O que mudou', motivo ? 'não consigo ler os pedidos do site' : 'voltei a ler os pedidos do site'], ['Motivo', motivo && escrito(motivo, 300)]] });
	},
});

/** Passou do prazo: apaga os dados daqui e do aviso no canal. */
export async function limparEncomendas(guild: Guild) {
	for (const { numero } of apagarDadosVencidos(guild.id)) {
		const e = verEncomendas(guild.id)?.lista.find((x) => x.numero === numero);
		if (e) await atualizarAviso(guild, e);
	}
}

const HORA = 3_600_000;
/** O ritmo do relógio (os testes encurtam). */
export const ritmoDasEncomendas = { ms: 15_000 };
let relogio: NodeJS.Timeout | null = null;
let limpezaEm = 0;

/** O que não depende do site: avisos que faltaram e dados vencidos (mesmo com os avisos desligados). */
async function rodada(client: Client<true>) {
	const limpar = Date.now() - limpezaEm >= HORA;
	if (limpar) limpezaEm = Date.now();
	for (const id of servidoresComEncomendas()) {
		const guild = client.guilds.cache.get(id);
		if (!guild) continue;
		await postarEncomendas(guild);
		if (limpar) await limparEncomendas(guild);
	}
}

export function iniciarEncomendas(client: Client<true>) {
	pararEncomendas();
	const rodar = () => void rodada(client).catch((e) => console.error('Encomendas:', e instanceof Error ? e.message : String(e)));
	relogio = setInterval(rodar, ritmoDasEncomendas.ms);
	relogio.unref();
	rodar();
}
export function pararEncomendas() {
	if (relogio) clearInterval(relogio);
	relogio = null;
	limpezaEm = 0;
	falhasDo.clear();
	postando.clear();
}
