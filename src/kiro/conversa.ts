import { randomBytes } from 'node:crypto';
import { ButtonStyle, ModalBuilder, type GuildMember, type GuildTextBasedChannel, type Message, type MessageCreateOptions, type ModalSubmitInteraction, type RepliableInteraction } from 'discord.js';
import { icone } from '../emojis';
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
import { comMarca, painelDaConfirmacao, painelDaResposta, painelDoAndamento, partesDaMemoria, type Mensagem } from './mensagens';
import { apareceAqui, lugarDoCanal, nivelDe, quemViu } from './niveis';
import { acharFerramenta } from './registro';
import type { Lugar, Resultado } from './tipos';

/** A conversa no Discord: o /kiro, a menção num canal, os botões da resposta, as confirmações e o andamento. */

// ---------- Quanto cada pessoa pode perguntar ----------

/** Perguntas por dia de quem não é da equipe: uma pessoa só não gasta o limite de todos. */
const POR_DIA = 30;
const perguntas = new Map<string, number>();
let diaDasPerguntas = '';
/** Conta mais uma pergunta da pessoa e devolve quantas ela já fez hoje. */
function contarPergunta(guildId: string, pessoaId: string): number {
	const hoje = dataISO(hojeNoFuso());
	if (hoje !== diaDasPerguntas) {
		diaDasPerguntas = hoje;
		perguntas.clear();
	}
	const chave = `${guildId}:${pessoaId}`;
	const n = (perguntas.get(chave) ?? 0) + 1;
	perguntas.set(chave, n);
	return n;
}

const naFila = new Map<string, number>();
const MAX_NA_FILA = 3;
const semNada = { resultado: null, confirmar: null, privada: false, lembrar: null, semSaida: false } as const;

/** Uma pergunta por vez de cada pessoa. `semLimite`: é o atendimento, que tem os limites dele (o ticket). */
async function perguntar(p: PedidoAoKiro, semLimite = false): Promise<RespostaDoKiro> {
	const chave = `kiro:${p.guild.id}:${p.member.id}`;
	const esperando = naFila.get(chave) ?? 0;
	// Muitas mensagens antes de eu responder a primeira: no canal, as que passam disso ficam sem resposta
	if (!semLimite && esperando >= MAX_NA_FILA && p.lugar.audiencia !== 0) return { ...semNada, acao: 'ignorou', texto: '', nivel: 5 };
	naFila.set(chave, esperando + 1);
	try {
		return await comTrava(chave, async () => {
			const nivel = await nivelDe(p.client, p.member);
			const n = semLimite || nivel <= 3 ? 0 : contarPergunta(p.guild.id, p.member.id);
			if (n <= POR_DIA) return pensar(p);
			// No canal, aviso uma vez só
			if (p.lugar.audiencia !== 0 && n > POR_DIA + 1) return { ...semNada, acao: 'ignorou', texto: '', nivel };
			return { ...semNada, acao: 'respondeu', texto: 'Você já usou as suas perguntas de hoje. Amanhã a gente continua, e a equipe segue atendendo nos tickets.', nivel };
		});
	} finally {
		const resta = (naFila.get(chave) ?? 1) - 1;
		if (resta > 0) naFila.set(chave, resta);
		else naFila.delete(chave);
	}
}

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

// ---------- Num canal ----------

export interface NoCanal {
	member: GuildMember;
	canal: GuildTextBasedChannel;
	/** Como mandar a resposta: respondendo a mensagem da pessoa, ou no canal. */
	enviar(m: MessageCreateOptions): Promise<Message>;
}
export interface Conversa extends Pick<PedidoAoKiro, 'texto' | 'imagens' | 'historico' | 'podeIgnorar' | 'decidido'> {
	/** É o atendimento de um ticket, que tem os limites dele. */
	semLimite?: boolean;
	/** O que escrever quando o pedido ficou sem solução (muda de canal para canal). null = quem chamou resolve, e nada aparece. */
	semResposta(r: RespostaDoKiro): string | null;
}

/** As respostas do Kiro de que ainda me lembro e para quem foram: responder a sua é continuar a conversa. */
const minhas = new Map<string, string>();
export const ehRespostaPara = (mensagemId: string, pessoaId: string) => minhas.get(mensagemId) === pessoaId;
function lembrarMensagem(id: string, pessoaId: string) {
	minhas.set(id, pessoaId);
	if (minhas.size > 500) minhas.delete(minhas.keys().next().value!);
}

const MENCOES = { parse: [] as never[], repliedUser: true };
/** O Discord mostra "digitando" por 10 segundos. */
const ENTRE_DIGITANDO = 8000;

/** Pensa e responde no canal. O que é particular fica atrás de um botão que só quem pediu abre. */
export async function atenderNoCanal({ member, canal, enviar }: NoCanal, o: Conversa): Promise<{ r: RespostaDoKiro; enviada: Message | null }> {
	const { guild } = member;
	const digitar = () => void canal.sendTyping().catch(() => undefined);
	digitar();
	const digitando = setInterval(digitar, ENTRE_DIGITANDO);
	let aviso: Message | null = null;
	const andamento = mostrador(async (p) => {
		if (aviso) await aviso.edit({ ...p, allowedMentions: MENCOES });
		else aviso = await enviar({ ...p, flags: FLAGS_PAINEL, allowedMentions: MENCOES });
	});
	let r: RespostaDoKiro;
	try {
		r = await perguntar({ client: guild.client, guild, member, lugar: lugarDoCanal(canal), texto: o.texto, imagens: o.imagens, historico: o.historico, podeIgnorar: o.podeIgnorar, decidido: o.decidido, andamento: andamento.dizer }, o.semLimite);
	} finally {
		clearInterval(digitando);
	}
	await andamento.acabou();
	const semSolucao = r.semSaida || r.acao === 'nao_sei' || r.acao === 'limite' || r.acao === 'falhou';
	const escrito = r.acao === 'ignorou' ? null : semSolucao ? o.semResposta(r) : r.texto;
	// O andamento é preenchido dentro da função acima, e o TypeScript não vê
	const mostrado = aviso as Message | null;
	if (escrito === null) {
		await mostrado?.delete().catch(() => undefined);
		return { r, enviada: null };
	}
	let corpo: Mensagem | null = null;
	if (r.privada) {
		const oQue = r.confirmar ? `${icone('cadeado')} Isso precisa da sua confirmação. Só você consegue abrir.` : `${icone('cadeado')} Preparei a sua resposta. Só você consegue abrir.`;
		corpo = painel(container([texto(oQue), linha(botao(`${ID_KIB.ver}:${guardar(guild.id, member.id, r, o.texto)}`, r.confirmar ? 'Revisar e confirmar' : 'Ver resposta', { estilo: ButtonStyle.Primary, emoji: icone('olho') }))]));
	} else if (r.confirmar || r.resultado?.blocos?.length || r.resultado?.botoes?.length || r.resultado?.arquivo || r.lembrar) corpo = particular(guild.id, member.id, { ...r, texto: escrito }, '', false);
	else if (mostrado) corpo = painel(texto(escrito));
	try {
		const enviada = mostrado
			? await mostrado.edit({ ...comMarca(corpo!), allowedMentions: MENCOES })
			: await enviar(corpo ? { ...comMarca(corpo), flags: FLAGS_PAINEL, allowedMentions: MENCOES } : { content: escrito, allowedMentions: MENCOES });
		lembrarMensagem(enviada.id, member.id);
		return { r, enviada };
	} catch (e) {
		console.warn('Kiro: não consegui responder no canal:', explicarErro(e));
		return { r, enviada: null };
	}
}

/** Pensa e responde a mensagem de alguém. */
export async function atenderMensagem(m: Message<true>, o: Conversa): Promise<RespostaDoKiro | null> {
	const member = m.member ?? (await m.guild.members.fetch(m.author.id).catch(() => null));
	return member && (await atenderNoCanal({ member, canal: m.channel, enviar: (p) => m.reply(p) }, o)).r;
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
	if (r.acao === 'limite' || r.acao === 'falhou') r.texto = `${icone('aviso')} ${r.acao === 'limite' ? NO_LIMITE : SEM_IA}${r.nivel <= 3 && r.texto ? `\n-# Para a equipe: ${r.texto}.` : ''}`;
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
	const falar = (t: string, resultado: Resultado | null = null) => painelDaResposta(i.guildId, { texto: t, resultado, lembrar: null }, { pergunta: '', continuar: !!i.message?.flags.has('Ephemeral') });
	switch (s.tipo) {
		case 'feito':
			return falar(s.resultado.resposta, s.resultado);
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
	if (s.tipo !== 'palavra_errada' && s.tipo !== 'confirmar') anotarConversa(i.guildId, i.user.id, `(confirmei: ${titulo})`, s.tipo === 'feito' ? s.resultado.resposta : `não deu certo: ${s.motivo}`, quemViu(p.lugar, !f || !apareceAqui(f, p.lugar, i.user.id)));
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
			await cancelarPedido({ client: i.client, guild: i.guild, pessoaId: i.user.id, lugar: p.lugar }, p);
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
	naFila.clear();
}
