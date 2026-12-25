import { randomBytes } from 'node:crypto';
import { ButtonStyle, ModalBuilder, type Message, type ModalSubmitInteraction, type RepliableInteraction } from 'discord.js';
import { icone } from '../emojis';
import type { FalaParaIa } from '../ia/provedor';
import { dataISO, hojeNoFuso } from '../util/tempo';
import { bom, emPartes, ruim } from '../util/texto';
import { comTrava } from '../util/trava';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, campo, container, linha, painel, rotulo, texto, trecho, valorDoCampo, type Interacao } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { pensar, type PedidoAoKiro, type RespostaDoKiro } from './cerebro';
import { acharPedido, type Pedido } from './confirmar';
import { kiroLigado, nomeDoKiro } from './dados';
import { cancelarPedido, confirmarPedido, type Saida } from './executar';
import { ID_KIB } from './ids';
import { anotarConversa, apagarPreferencia, esquecerPessoa, guardarPreferencia } from './memoria';
import { painelDaConfirmacao, painelDaResposta, painelDoAndamento, partesDaMemoria, type Mensagem } from './mensagens';
import { lugarDoCanal, nivelDe } from './niveis';
import { acharFerramenta } from './registro';
import type { Lugar } from './tipos';

/** A conversa no Discord: o /kiro, a menção num canal, os botões da resposta, as confirmações e o andamento. */

// ---------- Quanto cada pessoa pode perguntar ----------

/** Perguntas por dia de quem não é da equipe: uma pessoa só não gasta o limite de todos. */
const POR_DIA = 40;
const perguntas = new Map<string, number>();
let diaDasPerguntas = '';
function passouDoDia(guildId: string, pessoaId: string): boolean {
	const hoje = dataISO(hojeNoFuso());
	if (hoje !== diaDasPerguntas) {
		diaDasPerguntas = hoje;
		perguntas.clear();
	}
	const chave = `${guildId}:${pessoaId}`;
	const n = (perguntas.get(chave) ?? 0) + 1;
	perguntas.set(chave, n);
	return n > POR_DIA;
}

/** Uma pergunta por vez de cada pessoa. */
const perguntar = (p: PedidoAoKiro): Promise<RespostaDoKiro> =>
	comTrava(`kiro:${p.guild.id}:${p.member.id}`, async () => {
		if ((await nivelDe(p.client, p.member)) >= 4 && passouDoDia(p.guild.id, p.member.id))
			return { acao: 'respondeu', texto: 'Você já usou as suas perguntas de hoje. Amanhã a gente continua, e a equipe segue atendendo nos tickets.', resultado: null, confirmar: null, privada: false, lembrar: null };
		return pensar(p);
	});

// ---------- O que só uma pessoa pode abrir ----------

interface Guardada {
	guildId: string;
	pessoaId: string;
	r: RespostaDoKiro;
	pergunta: string;
	em: number;
}
const GUARDADA_VALE = 15 * 60_000;
const guardadas = new Map<string, Guardada>();
function guardar(guildId: string, pessoaId: string, r: RespostaDoKiro, pergunta: string): string {
	for (const [id, g] of guardadas) if (Date.now() - g.em > GUARDADA_VALE) guardadas.delete(id);
	const id = randomBytes(6).toString('hex');
	guardadas.set(id, { guildId, pessoaId, r, pergunta, em: Date.now() });
	return id;
}

/** A resposta inteira, para quem pediu. */
function particular(guildId: string, pessoaId: string, r: RespostaDoKiro, pergunta: string, continuar = true): Mensagem {
	if (r.confirmar) return painelDaConfirmacao(r.confirmar.pedido, r.confirmar.ferramenta, r.texto || undefined);
	return painelDaResposta(guildId, r, { pergunta, continuar, lembrar: r.lembrar ? guardar(guildId, pessoaId, r, pergunta) : undefined });
}

// ---------- O andamento ----------

const ENTRE_AVISOS = 2500;
/** Mostra em que pé está, sem encher o Discord de edições: o último aviso antes da resposta pode não aparecer. */
function mostrador(mostrar: (m: Mensagem) => Promise<unknown>) {
	let ultimo = 0;
	let fila: Promise<unknown> = Promise.resolve();
	return {
		dizer(t: string) {
			if (Date.now() - ultimo < ENTRE_AVISOS) return;
			ultimo = Date.now();
			fila = fila.then(() => mostrar(painelDoAndamento(t))).catch((e) => console.warn('Kiro: não consegui mostrar o andamento:', explicarErro(e)));
		},
		acabou: () => fila,
	};
}

// ---------- Numa mensagem do canal ----------

export interface NaMensagem {
	texto: string;
	imagens?: string[];
	historico?: FalaParaIa[];
	podeIgnorar?: boolean;
	/** O que escrever quando a IA não sabe ou não respondeu (muda de canal para canal). */
	semResposta(r: RespostaDoKiro): string;
}

/** As respostas do Kiro de que ainda me lembro: responder uma delas é continuar a conversa. */
const minhas = new Set<string>();
export const ehRespostaDoKiro = (mensagemId: string) => minhas.has(mensagemId);
function lembrarMensagem(id: string) {
	minhas.add(id);
	if (minhas.size > 500) minhas.delete(minhas.values().next().value!);
}

/** Pensa e responde a mensagem. O que é particular fica atrás de um botão que só quem pediu abre. */
export async function atenderMensagem(m: Message<true>, o: NaMensagem): Promise<RespostaDoKiro | null> {
	if (!m.member) return null;
	const { guildId } = m;
	const mencoes = { parse: [] as never[], repliedUser: true };
	void m.channel.sendTyping().catch(() => undefined);
	let aviso: Message | null = null;
	const andamento = mostrador(async (p) => {
		if (aviso) await aviso.edit({ ...p, allowedMentions: mencoes });
		else aviso = await m.reply({ ...p, flags: FLAGS_PAINEL, allowedMentions: mencoes });
	});
	const r = await perguntar({ client: m.client, guild: m.guild, member: m.member, lugar: lugarDoCanal(m.channel), texto: o.texto, imagens: o.imagens, historico: o.historico, podeIgnorar: o.podeIgnorar, andamento: andamento.dizer });
	await andamento.acabou();
	if (r.acao === 'ignorou') return r;
	const escrito = r.acao === 'nao_sei' || r.acao === 'limite' || r.acao === 'falhou' ? o.semResposta(r) : r.texto;
	let corpo: Mensagem | null = null;
	if (r.privada) {
		const oQue = r.confirmar ? `${icone('cadeado')} Isso precisa da sua confirmação. Só você consegue abrir.` : `${icone('cadeado')} Preparei a sua resposta. Só você consegue abrir.`;
		corpo = painel(container([texto(oQue), linha(botao(`${ID_KIB.ver}:${guardar(guildId, m.author.id, r, o.texto)}`, r.confirmar ? 'Revisar e confirmar' : 'Ver resposta', { estilo: ButtonStyle.Primary, emoji: icone('olho') }))]));
	} else if (r.confirmar || r.resultado?.blocos?.length || r.resultado?.botoes?.length || r.resultado?.arquivo || r.lembrar) corpo = particular(guildId, m.author.id, { ...r, texto: escrito }, '', false);
	else if (aviso) corpo = painel(texto(escrito));
	try {
		const enviada: Message = aviso
			? await (aviso as Message).edit({ ...corpo!, allowedMentions: mencoes })
			: corpo
				? await m.reply({ ...corpo, flags: FLAGS_PAINEL, allowedMentions: mencoes })
				: await m.reply({ content: escrito, allowedMentions: mencoes });
		lembrarMensagem(enviada.id);
	} catch (e) {
		console.warn('Kiro: não consegui responder a mensagem:', explicarErro(e));
	}
	return r;
}

// ---------- Numa conversa que só a pessoa vê ----------

type ComResposta = RepliableInteraction<'cached'>;

const SEM_IA = 'Estou com um problema para pensar agora. Tente de novo daqui a pouco ou abra um ticket para falar com a equipe.';
const NO_LIMITE = 'Cheguei ao limite de respostas de hoje. Se for urgente, abra um ticket para falar com a equipe.';

/** /kiro e "Continuar a conversa". A interação já foi adiada (deferReply). */
export async function atenderInteracao(i: ComResposta, pergunta: string, imagens: string[] = []): Promise<void> {
	const andamento = mostrador((p) => i.editReply({ ...p, flags: FLAGS_PAINEL }));
	const lugar: Lugar = { tipo: 'comando', canalId: i.channelId ?? i.guildId, audiencia: 0 };
	const r = await perguntar({ client: i.client, guild: i.guild, member: i.member, lugar, texto: pergunta, imagens, andamento: andamento.dizer });
	await andamento.acabou();
	const daEquipe = (await nivelDe(i.client, i.member)) <= 3;
	if (r.acao === 'limite' || r.acao === 'falhou') r.texto = `${icone('aviso')} ${r.acao === 'limite' ? NO_LIMITE : SEM_IA}${daEquipe && r.texto ? `\n-# Para a equipe: ${r.texto}.` : ''}`;
	else if (r.acao === 'nao_sei' && !r.texto) r.texto = 'Não tenho essa informação. Se for sobre uma compra ou algo que só a equipe resolve, abra um ticket.';
	await i.editReply({ ...particular(i.guildId, i.user.id, r, pergunta), flags: FLAGS_PAINEL });
}

export const formularioDaPergunta = (nome: string) =>
	new ModalBuilder()
		.setCustomId(ID_KIB.pergunta)
		.setTitle(`Falar com ${nome}`.slice(0, 45))
		.addLabelComponents(rotulo('O que você precisa?').setTextInputComponent(campo(ID_KIB.texto, { longo: true, max: 1000, obrigatorio: true, dica: 'Escreva do seu jeito, sem comando' })));

// ---------- Os botões ----------

const dizer = (t: string) => ({ ...painel(container([texto(t)])), flags: FLAGS_PAINEL_NOVO as typeof FLAGS_PAINEL_NOVO });

/** O que aconteceu depois da confirmação, dito como foi. */
function depoisDeConfirmar(i: Interacao, s: Saida): Mensagem {
	const falar = (t: string, r?: Partial<RespostaDoKiro>) => painelDaResposta(i.guildId, { acao: 'respondeu', texto: t, resultado: null, confirmar: null, privada: false, lembrar: null, ...r }, { pergunta: '', continuar: !!i.message?.flags.has('Ephemeral') });
	switch (s.tipo) {
		case 'feito':
			return falar(s.resultado.resposta, { resultado: s.resultado });
		case 'confirmar':
			return painelDaConfirmacao(s.pedido, s.ferramenta, ruim('algo mudou desde que você pediu. Confira de novo'));
		case 'negado':
			return falar(ruim(`isso eu não posso fazer para você: ${s.motivo}`));
		case 'falta':
			return falar(ruim(s.motivo));
		case 'palavra_errada':
			return falar(ruim('a palavra não era essa, e nada mudou'));
		case 'falha':
			return falar(ruim(`não consegui: ${s.motivo}`));
	}
}

async function confirmar(i: Interacao, p: Pedido, palavra?: string) {
	const { titulo } = p.mudanca;
	await i.deferUpdate();
	const andamento = mostrador((m) => i.editReply({ ...m, flags: FLAGS_PAINEL }));
	andamento.dizer(`${trecho(titulo, 100)}…`);
	const s = await confirmarPedido({ client: i.client, guild: i.guild, pessoaId: i.user.id, lugar: p.lugar, andamento: andamento.dizer }, p, palavra);
	await andamento.acabou();
	// Errou a palavra: a confirmação continua valendo por mais algumas tentativas
	const ainda = s.tipo === 'palavra_errada' ? acharPedido(p.id, i.guildId, i.user.id) : null;
	const f = acharFerramenta(p.ferramenta);
	const tela = ainda && typeof ainda !== 'string' && f ? painelDaConfirmacao(ainda, f, ruim('a palavra não era essa. Nada mudou')) : depoisDeConfirmar(i, s);
	if (s.tipo !== 'palavra_errada' && s.tipo !== 'confirmar') anotarConversa(i.guildId, i.user.id, `(confirmei: ${titulo})`, s.tipo === 'feito' ? s.resultado.resposta : `não deu certo: ${s.motivo}`, p.lugar.audiencia !== 0);
	await i.editReply({ ...tela, flags: FLAGS_PAINEL });
}

/** O que o Kiro lembra da pessoa, com os botões para apagar. */
export function painelDaMemoria(guildId: string, pessoaId: string, aviso?: string): Mensagem {
	const { linhas, preferencias, vazia } = partesDaMemoria(guildId, pessoaId);
	return painel(
		container([texto([`## ${icone('cerebro')} O que eu lembro de você`, ...(aviso ? [aviso] : []), ...linhas].join('\n')), ...emPartes(preferencias, 5).map((p) => linha(...p))]),
		linha(botao(ID_KIB.esquecer, 'Esquecer tudo', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: vazia }), botao(ID_KIB.continuar, 'Continuar a conversa', { emoji: icone('chat') })),
	);
}

async function pergunta(i: ModalSubmitInteraction<'cached'>) {
	const t = valorDoCampo(i, ID_KIB.texto).trim();
	if (!t) return i.reply(dizer(ruim('escreva a sua pergunta')));
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	return atenderInteracao(i, t);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('kib:')) return false;
	const [, acao, id = ''] = i.customId.split(':');
	const chave = `kib:${acao}`;
	if (chave !== ID_KIB.preferencia && chave !== ID_KIB.esquecer && !kiroLigado(i.guildId)) return void (await i.reply(dizer(ruim(`${nomeDoKiro(i.guildId)} está desligado neste servidor agora`)))), true;
	if (chave === ID_KIB.continuar && i.isButton()) await i.showModal(formularioDaPergunta(nomeDoKiro(i.guildId)));
	else if (chave === ID_KIB.pergunta && i.isModalSubmit()) await pergunta(i);
	else if (chave === ID_KIB.ver || chave === ID_KIB.lembrar) {
		const g = guardadas.get(id);
		if (!g || g.guildId !== i.guildId || Date.now() - g.em > GUARDADA_VALE) await i.reply(dizer(ruim('esta resposta já venceu. Pergunte de novo')));
		else if (g.pessoaId !== i.user.id) await i.reply(dizer(`${icone('cadeado')} Só quem perguntou pode abrir isto.`));
		else if (chave === ID_KIB.ver) await i.reply({ ...particular(i.guildId, i.user.id, g.r, g.pergunta), flags: FLAGS_PAINEL_NOVO });
		else {
			const como = guardarPreferencia(i.guildId, i.user.id, g.r.lembrar ?? '');
			await i.reply(dizer(como === 'guardada' ? bom(`Guardei: "${trecho(g.r.lembrar ?? '', 120)}". Para ver ou apagar, pergunte o que eu lembro de você.`) : ruim(como === 'cheia' ? 'você já tem 8 preferências guardadas. Apague uma antes' : 'isso eu não guardo: pode ter um dado pessoal')));
		}
	} else if (chave === ID_KIB.sim || chave === ID_KIB.palavra || chave === ID_KIB.nao) {
		const p = acharPedido(id, i.guildId, i.user.id);
		if (p === 'de_outra_pessoa' || p === 'venceu') await i.reply(dizer(p === 'venceu' ? ruim('esta confirmação já foi usada ou venceu, e nada mudou. Peça de novo') : `${icone('cadeado')} Só quem pediu pode confirmar.`));
		else if (chave === ID_KIB.nao) {
			await cancelarPedido({ client: i.client, guild: i.guild, pessoaId: i.user.id, lugar: p.lugar }, p, i.member);
			if (i.isMessageComponent()) await i.update({ ...painel(container([texto(`${icone('fechar')} Cancelado. Nada mudou.`)])), flags: FLAGS_PAINEL });
		} else if (chave === ID_KIB.palavra && i.isModalSubmit()) await confirmar(i, p, valorDoCampo(i, ID_KIB.texto));
		else if (acharFerramenta(p.ferramenta)?.categoria === 'critica' && i.isButton())
			await i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_KIB.palavra}:${p.id}`)
					.setTitle('Confirmar ação crítica')
					.addLabelComponents(rotulo(`Digite ${p.mudanca.palavra}`.slice(0, 45), p.mudanca.titulo.slice(0, 100)).setTextInputComponent(campo(ID_KIB.texto, { max: 60, obrigatorio: true }))),
			);
		else await confirmar(i, p);
	} else if (chave === ID_KIB.preferencia || chave === ID_KIB.esquecer) {
		if (chave === ID_KIB.esquecer) esquecerPessoa(i.guildId, i.user.id);
		else apagarPreferencia(i.guildId, i.user.id, id);
		if (i.isMessageComponent()) await i.update({ ...painelDaMemoria(i.guildId, i.user.id, bom(chave === ID_KIB.esquecer ? 'Esqueci tudo o que sabia de você.' : 'Apaguei essa preferência.')), flags: FLAGS_PAINEL });
	} else return false;
	return true;
}

export function _esquecerConversas() {
	guardadas.clear();
	minhas.clear();
	perguntas.clear();
}
