import { ButtonStyle, MessageFlags, type Client, type Guild, type Message, type TextChannel, type NewsChannel } from 'discord.js';
import { lerModulo, mudarModulo, servidoresComModulo } from '../armazenamento';
import { corDoTema, icone } from '../emojis';
import { daEreemby } from '../identificacao/pedido';
import { mascararEmail } from '../identificacao/verificacao';
import { emailCadastrado, verAndamento } from '../identificacao/dados';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { buscarComprasDoCliente, buscarComprasPorEmail, lojaConfigurada, servicosEntregues } from '../loja/ereemby';
import { ESPERA_CHAMAR, chamarEquipe, mudarTicket } from '../tickets/atendimento';
import { acharOpcao, acharPainel, numeroDoTicket, ticketDoCanal, verTickets, type DadosTickets, type Ticket } from '../tickets/dados';
import { textoDosComponentes } from '../tickets/transcript';
import { apagarMensagem, insistir, sumiu } from '../util/discord';
import { segundos } from '../util/texto';
import { botao, canalDeTexto, container, linha, separador, texto, trecho, type Interacao } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { acharConta, emailsEmUso, nomeDoServico, regraLigada, registrarConsulta, servicosDe, verEmails, vinculosDoCliente, type Conta, type DadosDosEmails, type Vinculo } from './dados';
import { botaoEquipe, buscarCodigo, donoDoTicket, escondeEm, esperaDoCodigo, pareceUmPedidoDeCodigo, type Busca } from './entrega';
import { linhaDoCodigo, semCodigo } from './esconder';
import { ID_COD } from './ids';
import { simples } from './leitor';
import { chaveDoLigamento, ligarPedido, prazoDoPedido } from './ligar';
import type { CodigoEntregue } from './monitor';
import { ehPronto, type Servico } from './servicos';

/**
 * O código pela conversa do ticket: o cliente pede, diz o e-mail da conta e recebe o código no canal. Quem conduz é a
 * IA (a ação "buscar_codigo"); onde ela não atende, o bot reconhece o pedido sozinho (responderSemIa).
 *
 * Saber o e-mail não dá direito ao código. Ele só sai se um pedido pago deste cliente está ligado a essa conta: pela
 * equipe, ou porque a loja registrou que entregou justamente essa conta a ele. Sem isso, o caso vai para a equipe.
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
/** Como o serviço pode aparecer: "disney+", "disneyplus", "disney". */
function termosDo(s: Servico): string[] {
	const nome = simples(s.nome).trim();
	return [...new Set([nome, nome.replace(/\+/g, 'plus').replace(/\s+/g, ''), nome.replace(/\+/g, ' plus'), ...(ehPronto(s.id) ? [nome.split(/[\s+]/)[0]] : [])])].filter((x) => x.length >= 3);
}

// ---------- O que já aconteceu neste ticket ----------

interface Situacao {
	/** O que o bot perguntou e está esperando (só onde a IA não atende). */
	espera: 'email' | 'novo' | null;
	email: string | null;
	servicoId: string | null;
	/** E-mails que não deu para confirmar e buscas seguidas sem código novo. */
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
	if (!s) situacoes.set(canalId, (s = { espera: null, email: null, servicoId: null, semDireito: 0, vazias: 0, mandadoEm: 0, em: agora }));
	s.em = agora;
	return s;
}

/** Conferências na loja por hora de cada pessoa: ninguém testa e-mails até acertar. */
const conferencias = new Map<string, number[]>();
const CONFERENCIAS_POR_HORA = 6;
function passouDasConferencias(chave: string, agora = Date.now()): boolean {
	const recentes = (conferencias.get(chave) ?? []).filter((em) => agora - em < HORA);
	if (conferencias.size > 1000) conferencias.clear();
	if (recentes.length >= CONFERENCIAS_POR_HORA) return true;
	conferencias.set(chave, [...recentes, agora]);
	return false;
}

// ---------- De quem é o e-mail ----------

const DIA = 24 * HORA;
/** Compras olhadas para achar a entrega da conta. */
const MAX_COMPRAS = 12;

/** Os pedidos pagos que são com certeza deste cliente, do mais novo para o mais antigo (true = confirmado pelo e-mail da compra). */
async function pedidosDele(guildId: string, t: Readonly<Ticket>, desde: number): Promise<[string, boolean][]> {
	const achados = new Map<string, { em: number; confirmado: boolean }>();
	for (const c of await buscarComprasDoCliente(t.donoId, 25)) achados.set(c.id, { em: c.pagoEm, confirmado: false });
	const confirmadas = (verAndamento(guildId, t.canalId)?.compras ?? []).filter((c) => daEreemby(c.pedido)).map((c) => ({ id: c.pedido, em: c.em }));
	const cadastrado = confirmadas.length ? null : emailCadastrado(guildId, t.donoId);
	if (cadastrado) confirmadas.push(...(await buscarComprasPorEmail(cadastrado, 1)).map((c) => ({ id: c.id, em: c.criadaEm })));
	for (const c of confirmadas) if (!achados.has(c.id)) achados.set(c.id, { em: c.em, confirmado: true });
	return [...achados]
		.filter(([, c]) => c.em >= desde)
		.sort((a, b) => b[1].em - a[1].em)
		.slice(0, MAX_COMPRAS)
		.map(([id, c]) => [id, c.confirmado]);
}

/** Liga a conta sozinho quando a loja entregou ela a este cliente. Lança se a loja não responder. */
async function ligarPelaEntrega(guild: Guild, t: Readonly<Ticket>, email: string, contas: readonly Conta[]): Promise<Vinculo[]> {
	const d = verEmails(guild.id);
	if (!d || !contas.length || !lojaConfigurada() || !regraLigada(d, 'sozinho')) return [];
	const agora = Date.now();
	const termos = Object.fromEntries(servicosDe(d).filter((s) => contas.some((c) => c.servicoId === s.id)).map((s) => [s.id, termosDo(s)]));
	const ligados: Vinculo[] = [];
	for (const [pedidoId, confirmado] of await pedidosDele(guild.id, t, d.regras.dias ? agora - d.regras.dias * DIA : 0)) {
		const entregou = await servicosEntregues(pedidoId, email, termos);
		if (!entregou) continue;
		const prazo = prazoDoPedido(d, entregou.em);
		if (prazo !== null && prazo <= agora) continue;
		for (const conta of contas) {
			// A equipe desligou este pedido: só ela liga de novo
			if (!entregou.servicos.includes(conta.servicoId) || ligados.some((v) => v.contaId === conta.id) || d.desligados?.includes(chaveDoLigamento(pedidoId, conta.id))) continue;
			const r = await ligarPedido(guild, guild.client.user.id, { contaId: conta.id, clienteId: t.donoId, pedidoId, confirmado, entregueEm: entregou.em });
			if ('vinculo' in r) ligados.push(r.vinculo);
		}
		if (ligados.length === contas.length) break;
	}
	return ligados;
}

type Direito = { vinculo: Vinculo } | { escolher: string[] } | { outroServico: string[] } | { semDireito: string } | { lojaFora: true };

/** Qual conta com este e-mail é deste cliente. */
async function acharDireito(guild: Guild, t: Readonly<Ticket>, email: string, servicoId: string | null): Promise<Direito> {
	const d = verEmails(guild.id);
	const servicoDe = (v: Vinculo) => acharConta(d, v.contaId)!.conta.servicoId;
	const deles = vinculosDoCliente(d, t.donoId).filter((v) => acharConta(d, v.contaId)?.conta.endereco === email);
	const contas = (d?.caixas ?? []).flatMap((c) => c.contas).filter((c) => c.endereco === email);
	const escolher = (vinculos: Vinculo[]): Direito | null => {
		const servem = servicoId ? vinculos.filter((v) => servicoDe(v) === servicoId) : vinculos;
		const servicos = [...new Set(servem.map(servicoDe))];
		if (servicos.length > 1) return { escolher: servicos };
		return servem.length ? { vinculo: [...servem].sort((a, b) => b.criadoEm - a.criadoEm)[0] } : null;
	};
	const pronto = escolher(deles);
	if (pronto) return pronto;
	const faltam = contas.filter((c) => !servicoId || c.servicoId === servicoId);
	if (faltam.length) {
		if (passouDasConferencias(`${guild.id}:${t.donoId}`)) return { semDireito: 'muitos e-mails tentados em uma hora' };
		try {
			const r = escolher(await ligarPelaEntrega(guild, t, email, faltam));
			if (r) return r;
		} catch (e) {
			console.warn('E-mails: não consegui conferir as compras de um cliente:', explicarErro(e));
			return { lojaFora: true };
		}
	}
	if (deles.length) return { outroServico: [...new Set(deles.map(servicoDe))] };
	return { semDireito: contas.length ? 'a conta existe, mas nenhum pedido deste cliente prova que é dele' : 'nenhuma conta cadastrada com esse e-mail' };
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

const emContainer = (itens: Parameters<typeof container>[0]) => ({ components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const });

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

/** Quando chegou o último código desta conta que este cliente já recebeu, e se foi neste ticket. */
function ultimoRecebido(d: Readonly<DadosDosEmails> | undefined, v: Vinculo, t: Readonly<Ticket>) {
	const meus = (d?.historico ?? []).filter((r) => r.contaId === v.contaId && r.entrega?.clienteId === t.donoId);
	return { chegouEm: Math.max(0, ...meus.map((r) => r.recebidaEm)), reenvio: meus.some((r) => r.entrega!.em >= t.abertoEm) };
}

export interface PedidoDeCodigo {
	/** O e-mail que o cliente escreveu (null = ainda não escreveu). */
	email: string | null;
	servicoId: string | null;
}

/**
 * Atende o pedido de código no canal do ticket, do e-mail ao resultado. Devolve o ID da última mensagem que mandou
 * (null = a equipe foi chamada, ou não deu para escrever).
 */
export async function atenderPedidoDeCodigo(guild: Guild, canalId: string, p: PedidoDeCodigo): Promise<string | null> {
	const t = ticketDoCanal(guild.id, canalId) as Ticket | undefined;
	const canal = canalDeTexto(guild, canalId);
	if (!t || !canal || !conversaLigada(guild.id)) return null;
	const s = situacaoDo(canalId);
	const falar = (conteudo: string) => dizer(canal, t.donoId, conteudo);
	const { email } = p;
	const servicoId = servicosDe(verEmails(guild.id)).some((x) => x.id === p.servicoId) ? p.servicoId : null;
	s.servicoId = servicoId ?? s.servicoId;
	if (!email) {
		s.espera = 'email';
		return falar(`<@${t.donoId}>, claro! Me manda aqui o **e-mail da conta** em que o código chega (o que você recebeu na compra) que eu procuro para você.`);
	}
	s.email = email;
	s.espera = null;
	const registrar = (resultado: string, o: { achou?: boolean; reenvio?: boolean; servico?: string | null } = {}) => {
		const servico = o.servico ?? servicoId;
		const c = { em: Date.now(), ticket: t.numero, clienteId: t.donoId, email: mascararEmail(email), servicoId: servico, achou: !!o.achou, reenvio: !!o.reenvio, resultado };
		registrarConsulta(guild.id, c);
		void registrarEvento(guild, 'emails.consulta', {
			cor: o.achou ? COR_DO_LOG.bom : COR_DO_LOG.atencao,
			linhas: [
				['Ticket', `#${numeroDoTicket(t.numero)} · <#${canalId}> (\`${canalId}\`)`],
				['Cliente', `<@${t.donoId}>`],
				['E-mail informado', c.email],
				['Serviço', servico ? trecho(nomeDoServico(verEmails(guild.id), servico), 40) : 'não informado'],
				['Consulta', `<t:${segundos(c.em)}:F>`],
				['Código encontrado', o.achou ? 'sim' : 'não'],
				['Reenvio', o.reenvio ? 'sim' : 'não'],
				['Resultado', resultado],
			],
		});
	};

	const direito = await acharDireito(guild, t, email, servicoId);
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
	if ('semDireito' in direito) {
		registrar(`não confirmei que a conta é do cliente: ${direito.semDireito}`);
		// A mesma resposta com o e-mail cadastrado ou não: ela não conta para ninguém quais contas a loja tem
		if (++s.semDireito < 2) {
			s.espera = 'email';
			return falar(`<@${t.donoId}>, não achei uma compra sua com o e-mail \`${mascararEmail(email)}\`. Confere se é o **e-mail da conta que você recebeu** (e não o que você usou para comprar) e me manda de novo?`);
		}
		return passarParaAEquipe(guild, canal, t, `<@${t.donoId}> precisa de um código, mas não consegui confirmar que a conta é dessa pessoa. Se estiver tudo certo, ligue o pedido em **Painel Staff → Conta e códigos**.`);
	}

	const v = direito.vinculo;
	const conta = acharConta(verEmails(guild.id), v.contaId)?.conta;
	if (!conta) return null;
	s.semDireito = 0;
	s.servicoId = conta.servicoId;
	const nome = trecho(nomeDoServico(verEmails(guild.id), conta.servicoId), 40);
	const { chegouEm, reenvio } = ultimoRecebido(verEmails(guild.id), v, t);
	let cartao: string | null = null;
	let r: Busca;
	try {
		r = await buscarCodigo({ guild, ticket: t, clienteId: t.donoId }, v, {
			comecou: async () => {
				cartao = (await canal.send(cartaoProcurando(nome, email)).catch(() => null))?.id ?? null;
			},
			depoisDe: chegouEm ? chegouEm + 1 : 0,
			repetir: false,
		});
	} finally {
		if (cartao) await insistir(() => apagarMensagem(guild.client, canalId, cartao!), 1).catch(() => {});
	}
	const log = (resultado: string, achou = false) => registrar(resultado, { achou, reenvio, servico: conta.servicoId });
	switch (r.tipo) {
		case 'codigo': {
			const { codigo } = r;
			const some = escondeEm(codigo);
			const enviada = await insistir(() => canal.send(cartaoDoCodigo(t.donoId, nome, email, codigo, v, some, reenvio)), 2).catch((e) => {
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
	const [email = null] = emailsNoTexto(m.content);
	const semEmail = m.content.replace(/\S+@\S+/g, ' ');
	const pede = pedeCodigoPorEmail(semEmail);
	const servicoId = servicoNoTexto(m.guildId, semEmail);
	// O próprio bot mandou um código para confirmar a compra: é dele que a pessoa está falando
	if (!s && !servicoId && verAndamento(m.guildId, t.canalId)?.etapa === 'codigo') return false;
	const atender = async (p: PedidoDeCodigo) => {
		await atenderPedidoDeCodigo(m.guild, t.canalId, p);
		return true;
	};
	if (email && (pede || s?.espera === 'email')) return atender({ email, servicoId: servicoId ?? s?.servicoId ?? null });
	// "É do Netflix": respondendo de qual serviço é o código
	if (s?.espera === 'email' && s.email && servicoId) return atender({ email: s.email, servicoId });
	if (s?.mandadoEm && s.email && Date.now() - s.mandadoEm < HORA && normal.length < 400 && FALHOU.test(normal)) {
		s.espera = 'novo';
		const canal = canalDeTexto(m.guild, t.canalId);
		if (canal) await dizer(canal, t.donoId, `<@${t.donoId}>, sem problema. Peça **um código novo** na tela do serviço (o anterior deixa de valer), tente de novo e me avise aqui assim que pedir: eu procuro o mais recente.`);
		return true;
	}
	if (s?.espera === 'novo' && s.email && (pede || CONFIRMOU.test(normal))) return atender({ email: s.email, servicoId: servicoId ?? s.servicoId });
	if (pede) return atender({ email: s?.mandadoEm ? s.email : null, servicoId });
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
	await atenderPedidoDeCodigo(q.guild, q.ticket.canalId, { email: conta.endereco, servicoId: conta.servicoId });
	return true;
}

/** Para os testes. */
export function _esquecerConversas() {
	situacoes.clear();
	conferencias.clear();
	pararCodigosNaTela();
}
