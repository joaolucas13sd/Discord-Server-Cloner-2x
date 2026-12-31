import { ButtonStyle, MessageFlags, type Client, type Guild, type Message, type TextChannel, type NewsChannel } from 'discord.js';
import { lerModulo, mudarModulo, servidoresComModulo } from '../armazenamento';
import { icone } from '../emojis';
import { mascararEmail } from '../identificacao/verificacao';
import { emailCadastrado, verAndamento } from '../identificacao/dados';
import { ESPERA_CHAMAR, chamarEquipe, mudarTicket } from '../tickets/atendimento';
import { acharOpcao, acharPainel, ticketDoCanal, verTickets, type DadosTickets, type Ticket } from '../tickets/dados';
import { textoDosComponentes } from '../tickets/transcript';
import { apagarMensagem, insistir, sumiu } from '../util/discord';
import { segundos } from '../util/texto';
import { botao, canalDeTexto, container, linha, separador, texto, trecho, type Interacao } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { acharConta, emailsEmUso, nomeDoServico, regraLigada, servicosDe, verEmails, vinculosDoCliente, type DadosDosEmails, type Vinculo } from './dados';
import { _esquecerConferencias, acharDireito, anotarConsulta, separarEmails, termosDo } from './direito';
import { botaoEquipe, buscarCodigo, donoDoTicket, escondeEm, esperaDoCodigo, pareceUmPedidoDeCodigo, type Busca } from './entrega';
import { linhaDoCodigo, semCodigo } from './esconder';
import { ID_COD } from './ids';
import { simples } from './leitor';
import type { CodigoEntregue } from './monitor';

/**
 * O código pela conversa do ticket: o cliente diz o e-mail da compra e o da conta e recebe o código no canal. Quem conduz
 * é a IA (a ação "buscar_codigo"); onde ela não atende, o bot reconhece o pedido sozinho (responderSemIa).
 *
 * Os dois e-mails bastam, e um só não: a loja precisa ter uma compra paga que ligue um ao outro (direito.ts).
 */

type Canal = TextChannel | NewsChannel;
const HORA = 3_600_000;

/** A conversa com códigos vale neste servidor agora? */
export const conversaLigada = (guildId: string) => emailsEmUso(guildId) && regraLigada(verEmails(guildId), 'conversa');

/** Os serviços que dá para procurar (com conta numa caixa ligada). */
export function servicosDaConversa(guildId: string): { id: string; nome: string }[] {
	const d = verEmails(guildId);
	const comConta = new Set(d?.caixas.filter((c) => c.ativa).flatMap((c) => c.contas.map((k) => k.servicoId)));
	return servicosDe(d).flatMap((s) => (comConta.has(s.id) ? [{ id: s.id, nome: s.nome }] : []));
}

/** Os e-mails escritos num texto, na ordem. */
export const emailsNoTexto = (t: string): string[] => [...new Set((t.toLowerCase().match(/[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/g) ?? []).map((e) => e.replace(/^[._]+/, '')))];

/** O serviço que o texto cita (null = nenhum, ou mais de um). */
function servicoNoTexto(guildId: string, t: string): string | null {
	const normal = simples(t);
	const citados = servicosDe(verEmails(guildId)).filter((s) => termosDo(s).some((x) => tem(normal, x)));
	return citados.length === 1 ? citados[0].id : null;
}
const tem = (normal: string, termo: string) => new RegExp(`(^|[^a-z0-9])${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(normal);
// ---------- O que já aconteceu neste ticket ----------

interface Situacao {
	/** O que o bot perguntou e está esperando (só onde a IA não atende). */
	espera: 'email' | 'novo' | null;
	/** Os que o cliente já escreveu, do mais velho para o mais novo. */
	emails: string[];
	servicoId: string | null;
	/** Vezes que pedi o outro e-mail, que não deu para confirmar e buscas seguidas sem código novo. */
	faltou: number;
	semDireito: number;
	vazias: number;
	/** O último código mandado. */
	mandadoEm: number;
	em: number;
}
const situacoes = new Map<string, Situacao>();
function situacaoDo(canalId: string): Situacao {
	const agora = Date.now();
	for (const [id, s] of situacoes) if (agora - s.em > 24 * HORA) situacoes.delete(id);
	let s = situacoes.get(canalId);
	if (!s) situacoes.set(canalId, (s = { espera: null, emails: [], servicoId: null, faltou: 0, semDireito: 0, vazias: 0, mandadoEm: 0, em: agora }));
	s.em = agora;
	return s;
}

// ---------- As mensagens no ticket ----------

/** Uma fala simples do bot. A IA vê como se fosse dela. */
async function dizer(canal: Canal, donoId: string, conteudo: string): Promise<string | null> {
	const m = await insistir(() => canal.send({ content: conteudo, allowedMentions: { parse: [], users: [donoId] } }), 1).catch((e) => {
		console.warn('E-mails: não consegui escrever no ticket:', explicarErro(e));
		return null;
	});
	return m?.id ?? null;
}

const emContainer = (itens: Parameters<typeof container>[0]) => ({ components: [container(itens)], flags: MessageFlags.IsComponentsV2 as const });

const cartaoProcurando = (nome: string, email: string) =>
	emContainer([
		texto(
			[
				`## ${icone('ampulheta')} Procurando o seu código`,
				`**${nome}** · ${mascararEmail(email)}`,
				`Se ainda não pediu, peça o código agora na tela do ${nome} (ou toque em reenviar lá). Assim que a mensagem chegar, eu mando aqui.`,
				`-# Fico olhando por cerca de ${Math.round(esperaDoCodigo.max / 1000)} segundos.`,
			].join('\n'),
		),
	]);

const botoesDoCartao = (vinculoId: string) => linha(botao(`${ID_COD.outro}:${vinculoId}`, 'Preciso de outro código', { estilo: ButtonStyle.Primary, emoji: icone('repetir') }), botaoEquipe());

const cartaoDoCodigo = (donoId: string, nome: string, email: string, c: CodigoEntregue, v: Vinculo, some: number, reenvio: boolean) => ({
	...emContainer([
		texto(`## ${icone('sucesso')} ${reenvio ? 'Chegou um código novo' : 'Achei o seu código'}\n<@${donoId}>, este é o código mais recente do **${nome}** para ${mascararEmail(email)}:`),
		separador(),
		texto(linhaDoCodigo(c.codigo)),
		texto(
			[
				'Use agora, antes que ele expire.',
				`-# Recebido <t:${segundos(c.recebidoEm)}:R> · some daqui <t:${segundos(some)}:R>`,
				'-# Deu erro ou expirou? Escreva aqui no ticket que eu procuro o mais novo.',
			].join('\n'),
		),
		botoesDoCartao(v.id),
	]),
	allowedMentions: { parse: [] as [], users: [donoId] },
});

const cartaoEscondido = (vinculoId: string) =>
	emContainer([texto(`## ${icone('cadeado')} Código entregue\nEscondi o código por segurança. Se precisar de outro, peça um novo na tela do serviço e me avise aqui.`), botoesDoCartao(vinculoId)]);

/** Na conversa que a IA lê: o que estes cartões dizem, sem o código. null = a mensagem não é um deles. */
export function falaDoCodigo(m: Pick<Message, 'components'>): string | null {
	if (!m.components.length || !JSON.stringify(m.components).includes(`"${ID_COD.outro}:`)) return null;
	const { textos } = textoDosComponentes(m.components);
	return `(Resultado da sua busca de código) ${semCodigo(textos.join('\n')).replace(/<a?:\w+:\d+> ?/g, '').replace(/^(#+|-#) /gm, '')}`;
}

// ---------- Esconder o código ----------

/** As mensagens com um código à vista nos tickets. Fica guardado (sem o código) para esconder mesmo se o bot reiniciar. */
const MODULO_NA_TELA = 'emails_na_tela';
type NaTela = Record<string, { canalId: string; vinculoId: string; some: number }>;
const relogios = new Map<string, NodeJS.Timeout>();

function marcarParaEsconder(guild: Guild, mensagemId: string, x: NaTela[string]) {
	mudarModulo<NaTela>(guild.id, MODULO_NA_TELA, () => ({}), (d) => {
		d[mensagemId] = x;
	});
	agendarEsconder(guild, mensagemId, x);
}

function agendarEsconder(guild: Guild, mensagemId: string, x: NaTela[string]) {
	clearTimeout(relogios.get(mensagemId));
	const vez = setTimeout(() => void esconder(guild, mensagemId, x), Math.max(0, x.some - Date.now()));
	vez.unref();
	relogios.set(mensagemId, vez);
}

async function esconder(guild: Guild, mensagemId: string, x: NaTela[string]) {
	relogios.delete(mensagemId);
	try {
		const canal = canalDeTexto(guild, x.canalId);
		if (canal) await insistir(() => canal.messages.edit(mensagemId, cartaoEscondido(x.vinculoId)));
	} catch (e) {
		// Continua guardado: tento de novo quando o bot ligar
		if (!sumiu(e)) return console.warn('E-mails: não consegui esconder um código no ticket:', explicarErro(e));
	}
	mudarModulo<NaTela>(guild.id, MODULO_NA_TELA, () => ({}), (d) => {
		delete d[mensagemId];
	});
}

/** O bot ligou: volta a contar o tempo dos códigos que ficaram à vista. */
export function retomarCodigosNaTela(client: Client<true>) {
	for (const guildId of servidoresComModulo(MODULO_NA_TELA)) {
		const guild = client.guilds.cache.get(guildId);
		if (guild) for (const [id, x] of Object.entries(lerModulo<NaTela>(guildId, MODULO_NA_TELA, () => ({})))) agendarEsconder(guild, id, x);
	}
}
export function pararCodigosNaTela() {
	for (const vez of relogios.values()) clearTimeout(vez);
	relogios.clear();
}

// ---------- A busca ----------

/** Passa o caso para a equipe (sem marcar de novo quem acabou de ser chamado). */
async function passarParaAEquipe(guild: Guild, canal: Canal, t: Readonly<Ticket>, frase: string): Promise<string | null> {
	if (Date.now() < t.chamouEm + ESPERA_CHAMAR) return dizer(canal, t.donoId, `<@${t.donoId}>, a equipe já foi chamada e responde aqui no ticket.`);
	mudarTicket(guild.id, t.canalId, (x) => {
		x.chamouEm = Date.now();
	});
	const o = acharOpcao(acharPainel(verTickets(guild.id) as DadosTickets, t.painelId), t.opcaoId);
	await chamarEquipe(guild, t.canalId, 'precisa-equipe', frase, { marcar: o?.marcarEquipe ?? true });
	return null;
}

const lista = (guildId: string, ids: string[]) => {
	const nomes = ids.map((id) => `**${trecho(nomeDoServico(verEmails(guildId), id), 40)}**`);
	return nomes.length < 2 ? (nomes[0] ?? '') : `${nomes.slice(0, -1).join(', ')} ou ${nomes.at(-1)}`;
};

/** O que o cliente escreveu, sem repetir: o mais novo fica por último. */
const juntar = (antes: readonly string[], novos: readonly string[]) => [...antes.filter((e) => !novos.includes(e)), ...new Set(novos)].slice(-5);

/** A conta deste cliente, quando só uma serve (null = nenhuma, ou mais de uma). */
function unicaConta(guildId: string, clienteId: string, servicoId: string | null): Vinculo | null {
	const d = verEmails(guildId);
	const servem = vinculosDoCliente(d, clienteId).filter((v) => !servicoId || acharConta(d, v.contaId)!.conta.servicoId === servicoId);
	return new Set(servem.map((v) => v.contaId)).size === 1 ? servem.sort((a, b) => b.criadoEm - a.criadoEm)[0] : null;
}

/** Quando chegou o último código desta conta que este cliente já recebeu, e se foi neste ticket. */
function ultimoRecebido(d: Readonly<DadosDosEmails> | undefined, v: Vinculo, t: Readonly<Ticket>) {
	const meus = (d?.historico ?? []).filter((r) => r.contaId === v.contaId && r.entrega?.clienteId === t.donoId);
	return { chegouEm: Math.max(0, ...meus.map((r) => r.recebidaEm)), reenvio: meus.some((r) => r.entrega!.em >= t.abertoEm) };
}

export interface PedidoDeCodigo {
	/** Os e-mails que o cliente escreveu: o da conta e o da compra, em qualquer ordem (o último vale mais). */
	emails: readonly string[];
	servicoId: string | null;
}

/**
 * Atende o pedido de código no canal do ticket, dos e-mails ao resultado. Devolve o ID da última mensagem que mandou
 * (null = a equipe foi chamada, ou não deu para escrever).
 */
export async function atenderPedidoDeCodigo(guild: Guild, canalId: string, p: PedidoDeCodigo): Promise<string | null> {
	const t = ticketDoCanal(guild.id, canalId) as Ticket | undefined;
	const canal = canalDeTexto(guild, canalId);
	if (!t || !canal || !conversaLigada(guild.id)) return null;
	const s = situacaoDo(canalId);
	const falar = (conteudo: string) => dizer(canal, t.donoId, conteudo);
	const servicoId = servicosDe(verEmails(guild.id)).some((x) => x.id === p.servicoId) ? p.servicoId : null;
	s.servicoId = servicoId ?? s.servicoId;
	s.emails = juntar(s.emails, p.emails);
	s.espera = null;
	// Já tem uma conta ligada, e só uma serve: não precisa de e-mail nenhum
	const pronto = s.emails.length ? null : unicaConta(guild.id, t.donoId, servicoId);
	if (!s.emails.length && !pronto) {
		s.espera = 'email';
		return falar(
			emailCadastrado(guild.id, t.donoId)
				? `<@${t.donoId}>, claro! Me manda aqui o **e-mail da conta** em que o código chega (o que você recebeu na compra) que eu procuro para você.`
				: `<@${t.donoId}>, claro! Me manda aqui **dois e-mails** que eu procuro para você:\n• o **e-mail da compra** (o que você usou no site)\n• o **e-mail da conta** em que o código chega (o que você recebeu)`,
		);
	}
	const falado = separarEmails(verEmails(guild.id), s.emails).conta ?? s.emails.at(-1) ?? '';
	const direito = pronto ? { vinculo: pronto } : await acharDireito(guild, t, s.emails, servicoId);
	const registrar = (resultado: string) => anotarConsulta(guild, t, falado, resultado, { servicoId });
	if ('lojaFora' in direito) {
		registrar('a loja não respondeu para conferir a compra');
		return falar(`<@${t.donoId}>, não consegui conferir a sua compra agora porque a loja não respondeu. Me chama de novo aqui daqui a um minuto.`);
	}
	if ('escolher' in direito) {
		s.espera = 'email';
		return falar(`<@${t.donoId}>, esse e-mail tem mais de uma conta sua. O código é do ${lista(guild.id, direito.escolher)}?`);
	}
	if ('outroServico' in direito) {
		s.espera = 'email';
		registrar('o cliente pediu um serviço que não é o da conta dele');
		return falar(`<@${t.donoId}>, com esse e-mail, a sua conta é do ${lista(guild.id, direito.outroServico)}. É desse código que você precisa?`);
	}
	if ('faltaACompra' in direito && ++s.faltou < 3) {
		s.espera = 'email';
		return falar(`<@${t.donoId}>, falta só um. Preciso do **e-mail da compra** (o que você usou no site) e do **e-mail da conta** (o que você recebeu): me manda o outro?`);
	}
	if (!('vinculo' in direito)) {
		registrar(`não confirmei que a conta é do cliente: ${'semDireito' in direito ? direito.semDireito : 'só disse um dos e-mails'}`);
		// A mesma resposta com o e-mail cadastrado ou não: ela não conta para ninguém quais contas a loja tem
		if ('semDireito' in direito && ++s.semDireito < 2) {
			s.espera = 'email';
			return falar(`<@${t.donoId}>, não achei uma compra sua com esses e-mails. Confere os dois e me manda de novo: o **e-mail da compra** (o que você usou no site) e o **e-mail da conta** (o que você recebeu).`);
		}
		return passarParaAEquipe(guild, canal, t, `<@${t.donoId}> precisa de um código, mas não consegui confirmar que a conta é dessa pessoa. Se estiver tudo certo, use **Painel Staff → Conta e códigos → Ligar pelos e-mails**.`);
	}

	const v = direito.vinculo;
	const conta = acharConta(verEmails(guild.id), v.contaId)?.conta;
	if (!conta) return null;
	s.semDireito = 0;
	s.faltou = 0;
	s.servicoId = conta.servicoId;
	s.emails = juntar(s.emails, [conta.endereco]);
	const nome = trecho(nomeDoServico(verEmails(guild.id), conta.servicoId), 40);
	const { chegouEm, reenvio } = ultimoRecebido(verEmails(guild.id), v, t);
	let cartao: string | null = null;
	let r: Busca;
	try {
		r = await buscarCodigo({ guild, ticket: t, clienteId: t.donoId }, v, {
			comecou: async () => {
				cartao = (await canal.send(cartaoProcurando(nome, conta.endereco)).catch(() => null))?.id ?? null;
			},
			depoisDe: chegouEm ? chegouEm + 1 : 0,
			repetir: false,
		});
	} finally {
		if (cartao) await insistir(() => apagarMensagem(guild.client, canalId, cartao!), 1).catch(() => {});
	}
	const log = (resultado: string, achou = false) => anotarConsulta(guild, t, conta.endereco, resultado, { achou, reenvio, servicoId: conta.servicoId });
	switch (r.tipo) {
		case 'codigo': {
			const { codigo } = r;
			const some = escondeEm(codigo);
			const enviada = await insistir(() => canal.send(cartaoDoCodigo(t.donoId, nome, conta.endereco, codigo, v, some, reenvio)), 2).catch((e) => {
				console.warn('E-mails: não consegui mandar um código no ticket:', explicarErro(e));
				return null;
			});
			if (!enviada) {
				log('achei o código, mas não consegui escrever no ticket', true);
				return null;
			}
			Object.assign(s, { vazias: 0, mandadoEm: Date.now() });
			marcarParaEsconder(guild, enviada.id, { canalId, vinculoId: v.id, some });
			log(reenvio ? 'mandei o código mais novo' : 'código entregue no ticket', true);
			return enviada.id;
		}
		case 'nao_chegou':
			log(reenvio ? 'nenhum código mais novo que o último enviado' : 'nenhum código chegou');
			if (++s.vazias >= 3) return passarParaAEquipe(guild, canal, t, `<@${t.donoId}> pediu o código do ${nome} ${s.vazias} vezes e nenhum chegou na caixa. Alguém da equipe continua por aqui.`);
			s.espera = 'novo';
			return falar(
				`<@${t.donoId}>, procurei agora e ${reenvio ? 'ainda não chegou um código mais novo que o último que te mandei' : 'nenhum código chegou nesse e-mail ainda'}. Peça ${reenvio ? 'outro' : 'o código'} na tela do **${nome}** (ou toque em reenviar lá) e me avise aqui quando pedir, que eu procuro de novo. Às vezes a mensagem demora alguns minutos.`,
			);
		case 'ja_procurando':
			return falar(`<@${t.donoId}>, já estou procurando um código para você. Assim que essa busca terminar, eu aviso aqui.`);
		case 'conta_ocupada':
			s.espera = 'novo';
			return falar(`<@${t.donoId}>, estou terminando outro atendimento dessa mesma conta. Espere um minuto, peça o código na tela do **${nome}** e me avise aqui.`);
		case 'limite':
			log('passou do limite de códigos por hora');
			return falar(`<@${t.donoId}>, você chegou ao limite de códigos por hora. Tente mais tarde ou peça para falar com a equipe.`);
		case 'recusado':
			log(`não enviei: ${r.motivo}`);
			return passarParaAEquipe(guild, canal, t, `<@${t.donoId}>, não posso enviar o código: ${r.motivo}. Alguém da equipe continua por aqui.`);
		case 'equipe':
			log('chegou uma mensagem que só a equipe pode conferir');
			return passarParaAEquipe(guild, canal, t, `chegou uma mensagem do ${nome} para <@${t.donoId}> que só a equipe pode conferir (troca de senha ou mais de um número).`);
		case 'sem_acesso':
			log('sem acesso à caixa desta conta');
			return passarParaAEquipe(guild, canal, t, `<@${t.donoId}> precisa do código do ${nome}, mas estou sem acesso à caixa dessa conta: ela precisa ser conectada de novo.`);
		default:
			log(r.tipo === 'pausada' ? 'a busca de códigos está pausada' : 'a conta foi removida');
			return passarParaAEquipe(guild, canal, t, `<@${t.donoId}> precisa do código do ${nome}, mas a busca dessa conta está parada.`);
	}
}

// ---------- Onde a IA não atende ----------

const PRECISA = /\b(precis\w*|quero|queria|manda\w*|envia\w*|passa\w*|cade|ped\w+|receb\w*|cheg\w*|veio|aparec\w*|peg\w+|ver|consig\w*|solicit\w*|e-?mail|qual)\b/;
const DE_ACESSO = /\bcodigo (de |do |da |para )*(verificacao|acesso|login|entrar|seguranca|confirmacao|recuperacao|ativacao|uso unico)\b/;
const FALHOU = /\b(nao (deu|funcion\w*|foi|entr\w*|aceit\w*|pegou|serviu|vai)|(deu|da|dando|com) erro|errado|invalid\w*|incorret\w*|expir\w*|venc\w+|outro codigo|codigo novo)\b/;
const CONFIRMOU = /^\W*(ja|sim|ok|pronto|pedi|feito|foi|agora|reenvi\w*|solicitei|mandei|tentei|cliquei|enviou|pode|isso)\b/;

/** A mensagem pede um código que chega por e-mail? */
export function pedeCodigoPorEmail(conteudo: string): boolean {
	const t = simples(conteudo);
	if (t.length >= 400) return false;
	return DE_ACESSO.test(t) || (pareceUmPedidoDeCodigo(conteudo) && PRECISA.test(t));
}

/**
 * O cliente escreveu num ticket em que a IA não atende: se for sobre um código, o bot conduz sozinho, com as mesmas
 * regras. Devolve true se respondeu.
 */
export async function responderSemIa(m: Message<true>, t: Readonly<Ticket>): Promise<boolean> {
	if (m.author.id !== t.donoId || !conversaLigada(m.guildId)) return false;
	const s = situacoes.get(t.canalId);
	const normal = simples(m.content);
	const emails = emailsNoTexto(m.content);
	const semEmail = m.content.replace(/\S+@\S+/g, ' ');
	const pede = pedeCodigoPorEmail(semEmail);
	const servicoId = servicoNoTexto(m.guildId, semEmail);
	// O próprio bot mandou um código para confirmar a compra: é dele que a pessoa está falando
	if (!s && !servicoId && verAndamento(m.guildId, t.canalId)?.etapa === 'codigo') return false;
	const atender = async (p: PedidoDeCodigo) => {
		await atenderPedidoDeCodigo(m.guild, t.canalId, p);
		return true;
	};
	if (emails.length && (pede || s?.espera === 'email')) return atender({ emails, servicoId: servicoId ?? s?.servicoId ?? null });
	// "É do Netflix": respondendo de qual serviço é o código
	if (s?.espera === 'email' && s.emails.length && servicoId) return atender({ emails: [], servicoId });
	if (s?.mandadoEm && Date.now() - s.mandadoEm < HORA && normal.length < 400 && FALHOU.test(normal)) {
		s.espera = 'novo';
		const canal = canalDeTexto(m.guild, t.canalId);
		if (canal) await dizer(canal, t.donoId, `<@${t.donoId}>, sem problema. Peça **um código novo** na tela do serviço (o anterior deixa de valer), tente de novo e me avise aqui assim que pedir: eu procuro o mais recente.`);
		return true;
	}
	if (s?.espera === 'novo' && (pede || CONFIRMOU.test(normal))) return atender({ emails: [], servicoId: servicoId ?? s.servicoId });
	if (pede) {
		// Os e-mails que não deram certo não valem para um pedido novo
		if (s && !s.mandadoEm) s.emails = [];
		return atender({ emails: [], servicoId });
	}
	return false;
}

/** O botão "Preciso de outro código" do cartão. */
export async function tratarConversaDoCodigo(i: Interacao): Promise<boolean> {
	if (!i.isButton() || !i.customId.startsWith(`${ID_COD.outro}:`)) return false;
	const q = await donoDoTicket(i);
	if (!q) return true;
	const d = verEmails(i.guildId);
	const v = vinculosDoCliente(d, q.clienteId).find((x) => x.id === i.customId.split(':')[2]);
	const conta = v && acharConta(d, v.contaId)?.conta;
	if (!conta || !conversaLigada(i.guildId)) {
		await i.reply({ content: `${icone('aviso')} Não consigo mais procurar códigos desta conta. Fale com a equipe aqui no ticket.`, flags: 'Ephemeral' });
		return true;
	}
	await i.deferUpdate();
	await atenderPedidoDeCodigo(q.guild, q.ticket.canalId, { emails: [conta.endereco], servicoId: conta.servicoId });
	return true;
}

/** Para os testes. */
export function _esquecerConversas() {
	situacoes.clear();
	_esquecerConferencias();
	pararCodigosNaTela();
}
