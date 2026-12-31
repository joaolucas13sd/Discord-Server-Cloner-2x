import { ButtonStyle, MessageFlags, type Guild, type Message } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { buscarPedidoParaPontos, lojaConfigurada } from '../loja/ereemby';
import { ESPERA_CHAMAR, chamarEquipe, ehDaEquipe, estaFechando, mudarTicket } from '../tickets/atendimento';
import { acharOpcao, acharPainel, numeroDoTicket, ticketDoCanal, verTickets, type DadosTickets, type Ticket } from '../tickets/dados';
import { segundos } from '../util/texto';
import { COR_ATENCAO, FLAGS_PAINEL, botao, container, linha, lista, opcao, painel, responder, separador, texto, trecho, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { acharCaixa, acharConta, emailsEmUso, nomeDoServico, regraLigada, verEmails, vinculosDaConta, vinculosDoCliente, type Vinculo } from './dados';
import { linhaDoCodigo } from './esconder';
import { ID_COD } from './ids';
import { simples } from './leitor';
import { lerParaQuemEspera, pegarCodigo, precisaDaEquipe, temCodigo, type CodigoEntregue } from './monitor';

/**
 * O lado do cliente: no ticket dele, o botão "Pegar código" procura o código de verificação da conta
 * ligada ao pedido dele e mostra só para ele.
 *
 * Antes de mostrar, confere tudo de novo: é o dono do ticket, o pedido está ligado a essa conta e
 * dentro do prazo, continua pago e é deste cliente. Se a loja não responder, não envia.
 */

const MINUTO = 60_000;
/** Quanto o bot espera a mensagem chegar antes de pedir para tentar de novo (os testes encurtam). */
export const esperaDoCodigo = { max: 75_000, passo: 4000 };
/** Conta de um cliente só: vale o código que chegou pouco antes do pedido. */
export const ANTES_DO_PEDIDO = 10 * MINUTO;
/** Conta com mais de um cliente: só o que chegou depois do pedido (com folga para os relógios). */
const ANTES_SE_DIVIDIDA = MINUTO;
/** O código some da tela depois disso (ou quando vencer). */
const MOSTRAR_POR = 10 * MINUTO;
const BUSCAS_POR_HORA = 12;

const codigoCurto = (pedidoId: string) => pedidoId.replace(/^ord_/, '').slice(-8).toUpperCase();
export const nomeDoPedido = (pedidoId: string) => `#${codigoCurto(pedidoId)}`;

const tela = (itens: ItemDoContainer[], cor?: number) => painel(container(itens, cor));
export const recado = (conteudo: string, ...botoes: Parameters<typeof linha>) => tela(botoes.length ? [texto(conteudo), linha(...botoes)] : [texto(conteudo)], COR_ATENCAO);
export const botaoEquipe = () => botao(ID_COD.equipe, 'Falar com a equipe', { emoji: icone('suporte') });
const botaoOutraConta = () => botao(ID_COD.emails, 'Outra conta', { emoji: icone('chave') });
const botaoDeNovo = (v: Pick<Vinculo, 'id'>, rotulo = 'Verificar de novo') => botao(`${ID_COD.de}:${v.id}`, rotulo, { estilo: ButtonStyle.Primary, emoji: icone('repetir') });

// ---------- O pedido na loja ----------

const conferidos = new Map<string, { em: number; motivo: string | null }>();

/** Por que este pedido não dá direito ao código agora (null = está tudo certo). */
export async function recusaDoPedido(v: Pick<Vinculo, 'pedidoId' | 'clienteId' | 'confirmadoPelaEquipe' | 'porEmails'>): Promise<string | null> {
	if (!lojaConfigurada()) return 'não consigo conferir o seu pedido agora';
	const chave = `${v.pedidoId}:${v.clienteId}:${v.confirmadoPelaEquipe}:${!!v.porEmails}`;
	const antes = conferidos.get(chave);
	if (antes && Date.now() - antes.em < 30_000) return antes.motivo;
	let motivo: string | null;
	try {
		const p = await buscarPedidoParaPontos(v.pedidoId);
		if (!p) motivo = 'não achei o seu pedido na loja';
		else if (p.status !== 'paid') motivo = 'o seu pedido não está mais como pago na loja';
		else if (p.banido) motivo = 'o seu pedido precisa ser conferido pela equipe';
		else if (!v.porEmails && (p.discordId ? p.discordId !== v.clienteId : !v.confirmadoPelaEquipe)) motivo = 'este pedido não está ligado à sua conta do Discord';
		else motivo = null;
	} catch {
		// Sem a resposta da loja, não envio: e não guardo, para a próxima tentativa conferir de novo
		return 'a loja não respondeu e não consegui conferir o seu pedido';
	}
	if (conferidos.size > 300) conferidos.clear();
	conferidos.set(chave, { em: Date.now(), motivo });
	return motivo;
}

// ---------- Limites ----------

const buscas = new Map<string, number[]>();
/** Quem está procurando agora: por pessoa e por conta (na dividida, um de cada vez). */
const procurando = new Set<string>();

function passouDasBuscas(chave: string, agora = Date.now()): boolean {
	const recentes = (buscas.get(chave) ?? []).filter((em) => agora - em < 60 * MINUTO);
	if (buscas.size > 1000) buscas.clear();
	if (recentes.length < BUSCAS_POR_HORA) recentes.push(agora);
	else return true;
	buscas.set(chave, recentes);
	return false;
}

const entreguesNaHora = (guildId: string, clienteId: string, agora = Date.now()) =>
	(verEmails(guildId)?.historico ?? []).filter((r) => r.entrega?.clienteId === clienteId && agora - r.entrega.em < 60 * MINUTO).length;

// ---------- As telas ----------

export function telaDeEscolha(guildId: string, vinculos: Vinculo[]): Painel {
	const d = verEmails(guildId);
	const opcoes = vinculos.slice(0, 25).map((v) => {
		const achada = acharConta(d, v.contaId)!;
		return opcao(v.id, nomeDoServico(d, achada.conta.servicoId), { emoji: icone('chave'), descricao: `Pedido ${nomeDoPedido(v.pedidoId)}` });
	});
	return tela([texto(`## ${icone('chave')} Código de verificação\nDe qual conta você precisa do código?`), linha(lista(ID_COD.qual, ...opcoes).setPlaceholder('Escolha a conta')), linha(botaoOutraConta())]);
}

const telaProcurando = (servico: string, v: Vinculo) =>
	tela([
		texto(
			[
				`## ${icone('ampulheta')} Estamos verificando sua solicitação`,
				`**${trecho(servico, 40)}** · Pedido ${nomeDoPedido(v.pedidoId)}`,
				`Peça o código na tela do ${trecho(servico, 40)}, se ainda não pediu. Assim que a mensagem chegar, ele aparece aqui.`,
				`-# Fico olhando por cerca de ${Math.round(esperaDoCodigo.max / 1000)} segundos. Só você vê esta mensagem.`,
			].join('\n'),
		),
	]);

const telaAchou = () => tela([texto(`## ${icone('sucesso')} Identificamos uma nova mensagem de verificação\nAguarde enquanto validamos o pedido.`)]);

const telaDoCodigo = (servico: string, c: CodigoEntregue, v: Vinculo, some: number) =>
	tela([
		texto(`## ${icone('sucesso')} Código de verificação\n**Serviço:** ${trecho(servico, 40)}\n**Pedido:** ${nomeDoPedido(v.pedidoId)}`),
		separador(),
		texto(linhaDoCodigo(c.codigo)),
		texto(
			[
				`Utilize o código antes que ele expire.`,
				`-# Recebido <t:${segundos(c.recebidoEm)}:R>${c.repetido ? ' · é o mesmo que eu já tinha mostrado: ainda não chegou outro' : ''} · esta mensagem se esconde <t:${segundos(some)}:R>`,
				`-# ${icone('cadeado')} Só você vê este código. Não passe para ninguém: a nossa equipe nunca pede.`,
			].join('\n'),
		),
		linha(botaoDeNovo(v, 'Preciso de outro código'), botaoOutraConta(), botaoEquipe()),
	]);

const telaEscondido = (v: Vinculo) => recado(`${icone('cadeado')} O código foi escondido por segurança. Precisa de outro? Peça um novo na tela do serviço e verifique aqui.`, botaoDeNovo(v), botaoEquipe());

const telaNaoChegou = (servico: string, v: Vinculo) =>
	recado(
		[
			`## ${icone('relogio')} O código ainda não chegou`,
			`Não recebi nenhum código novo do ${trecho(servico, 40)}. Confira se você pediu o código na tela do serviço (ou toque em reenviar lá) e verifique de novo.`,
			'-# Às vezes a mensagem demora alguns minutos.',
		].join('\n'),
		botaoDeNovo(v),
		botaoOutraConta(),
		botaoEquipe(),
	);

// ---------- Procurar e entregar ----------

export type Quem = { guild: Guild; ticket: Readonly<Ticket>; clienteId: string };

const recusou = (q: Quem, v: Vinculo, motivo: string) =>
	void registrarEvento(q.guild, 'emails.recusado', {
		cor: COR_DO_LOG.atencao,
		linhas: [
			['Cliente', `<@${q.clienteId}>`],
			['Pedido', `\`${v.pedidoId}\``],
			['Ticket', `#${numeroDoTicket(q.ticket.numero)}`],
			['Motivo', motivo],
		],
	});

const dormir = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms).unref());

/** As mensagens com um código na tela, e o relógio que vai esconder cada um. */
const naTela = new Map<string, NodeJS.Timeout>();
function saiuDaTela(mensagemId: string) {
	clearTimeout(naTela.get(mensagemId));
	naTela.delete(mensagemId);
}

/** Mostra uma tela só para quem clicou: na mensagem que já é dele, ou numa nova. */
async function mostrarSo(i: Interacao, p: Painel) {
	// Se havia um código nesta mensagem, ele sai da tela agora: o relógio dele não pode esconder o que vier depois
	if (i.message) saiuDaTela(i.message.id);
	await responder(i, p);
}

/** Mostra o código (a tela "Estamos verificando" já está lá) e marca a hora de esconder. */
async function mostrarCodigo(i: Interacao, p: Painel, v: Vinculo, some: number) {
	const { id } = await i.editReply({ ...p, flags: FLAGS_PAINEL });
	saiuDaTela(id);
	const relogio = setTimeout(() => {
		naTela.delete(id);
		void i.editReply({ ...telaEscondido(v), flags: FLAGS_PAINEL }).catch(() => {});
	}, Math.max(1000, some - Date.now()));
	relogio.unref();
	naTela.set(id, relogio);
}

/** O que a busca de um código deu. */
export type Busca =
	| { tipo: 'codigo'; codigo: CodigoEntregue }
	| { tipo: 'sem_conta' | 'pausada' | 'ja_procurando' | 'conta_ocupada' | 'limite' | 'equipe' | 'sem_acesso' | 'nao_chegou' }
	| { tipo: 'recusado'; motivo: string };

interface OpcoesDaBusca {
	/** Vou começar a olhar a caixa (daqui para a frente pode demorar). */
	comecou: () => Promise<unknown>;
	achou?: () => Promise<unknown>;
	/** Só o que chegou depois disto. */
	depoisDe?: number;
	/** Sem código novo, serve o que este cliente já recebeu e ainda vale. */
	repetir: boolean;
}

/**
 * Procura o código da conta deste vínculo e entrega o mais novo a este cliente. Confere o pedido antes e depois da
 * espera. Quem chama mostra o resultado.
 */
export async function buscarCodigo(q: Quem, v: Vinculo, o: OpcoesDaBusca): Promise<Busca> {
	const guildId = q.guild.id;
	const d = verEmails(guildId);
	const achada = acharConta(d, v.contaId);
	if (!d || !achada) return { tipo: 'sem_conta' };
	const { caixa } = achada;
	if (!d.ativo || !caixa.ativa) return { tipo: 'pausada' };
	const daPessoa = `p:${guildId}:${q.clienteId}`;
	const daConta = `c:${v.contaId}`;
	if (procurando.has(daPessoa)) return { tipo: 'ja_procurando' };
	if (procurando.has(daConta)) return { tipo: 'conta_ocupada' };
	if (entreguesNaHora(guildId, q.clienteId) >= d.regras.porHora || passouDasBuscas(daPessoa)) return { tipo: 'limite' };

	procurando.add(daPessoa);
	procurando.add(daConta);
	try {
		const pedidoEm = Date.now();
		const dividida = vinculosDaConta(d, v.contaId).some((x) => x.clienteId !== q.clienteId);
		// Nunca o que chegou antes de a conta ser deste cliente: pode ser de quem usou a conta antes
		const desde = Math.max(v.desde ?? v.criadoEm, o.depoisDe ?? 0, pedidoEm - (dividida ? ANTES_SE_DIVIDIDA : ANTES_DO_PEDIDO));
		await o.comecou();
		const antes = await recusaDoPedido(v);
		if (antes) return { tipo: 'recusado', motivo: antes };

		for (;;) {
			// Olho a caixa mesmo já tendo um código na memória: pode ter chegado um mais novo
			await lerParaQuemEspera(guildId, caixa.id);
			if (temCodigo(guildId, v.contaId, desde)) break;
			if (precisaDaEquipe(guildId, v.contaId, desde)) return { tipo: 'equipe' };
			if (acharCaixa(verEmails(guildId), caixa.id)?.conexao.estado === 'reconectar') return { tipo: 'sem_acesso' };
			if (Date.now() - pedidoEm + esperaDoCodigo.passo > esperaDoCodigo.max) break;
			await dormir(esperaDoCodigo.passo);
		}

		if (temCodigo(guildId, v.contaId, desde)) {
			await o.achou?.();
			// Muita coisa pode ter mudado na espera: o ligamento, o prazo, o ticket e o pedido na loja
			const agora = await recusaDoPedido(v);
			if (agora) return { tipo: 'recusado', motivo: agora };
		}
		const valeAinda = vinculosDoCliente(verEmails(guildId), q.clienteId).some((x) => x.id === v.id && x.contaId === v.contaId) && ticketDoCanal(guildId, q.ticket.canalId)?.donoId === q.clienteId;
		if (!valeAinda) return { tipo: 'recusado', motivo: 'o seu acesso a esta conta terminou' };
		const codigo = pegarCodigo(guildId, v.contaId, { id: q.clienteId, pedidoId: v.pedidoId }, desde, { repetir: o.repetir });
		return codigo ? { tipo: 'codigo', codigo } : { tipo: 'nao_chegou' };
	} finally {
		procurando.delete(daPessoa);
		procurando.delete(daConta);
	}
}

/** Até quando o código fica na tela. */
export const escondeEm = (c: CodigoEntregue) => Math.min(c.venceEm, Date.now() + MOSTRAR_POR);

/** Pelo botão: tudo só na tela de quem clicou. */
export async function procurar(i: Interacao, q: Quem, v: Vinculo) {
	const d = verEmails(q.guild.id);
	const servico = nomeDoServico(d, acharConta(d, v.contaId)?.conta.servicoId ?? '');
	const nome = trecho(servico, 40);
	const r = await buscarCodigo(q, v, { comecou: () => mostrarSo(i, telaProcurando(servico, v)), achou: () => mostrarSo(i, telaAchou()), repetir: true });
	switch (r.tipo) {
		case 'sem_conta':
			return mostrarSo(i, recado(`${icone('aviso')} Essa conta não está mais disponível. A equipe pode ajudar você.`, botaoEquipe()));
		case 'pausada':
			return mostrarSo(i, recado(`${icone('pausar')} A busca de códigos do ${nome} está pausada agora. A equipe pode ajudar você.`, botaoEquipe()));
		case 'ja_procurando':
			return mostrarSo(i, recado(`${icone('ampulheta')} Já estou procurando um código para você. Aguarde essa busca terminar.`));
		case 'conta_ocupada':
			return mostrarSo(i, recado(`${icone('relogio')} Outro pedido desta conta está sendo atendido agora. Tente de novo em um minuto, antes de pedir o código no serviço.`, botaoDeNovo(v)));
		case 'limite':
			recusou(q, v, 'passou do limite de códigos por hora');
			return mostrarSo(i, recado(`${icone('limite')} Você chegou ao limite de códigos por hora. Tente mais tarde ou fale com a equipe.`, botaoEquipe()));
		case 'recusado':
			recusou(q, v, r.motivo);
			return mostrarSo(i, recado(`${icone('aviso')} Não posso enviar o código: ${r.motivo}.`, botaoDeNovo(v), botaoEquipe()));
		case 'equipe':
			return mostrarSo(i, recado(`${icone('aviso')} Chegou uma mensagem do ${nome} que só a equipe pode conferir. Chame a equipe para continuar.`, botaoDeNovo(v), botaoEquipe()));
		case 'sem_acesso':
			return mostrarSo(i, recado(`${icone('sem_link')} Estou sem acesso à caixa desta conta agora. A equipe já foi avisada e pode ajudar você.`, botaoEquipe()));
		case 'nao_chegou':
			return mostrarSo(i, telaNaoChegou(servico, v));
		case 'codigo': {
			const some = escondeEm(r.codigo);
			await mostrarCodigo(i, telaDoCodigo(servico, r.codigo, v, some), v, some);
			if (r.codigo.repetido) return;
			void registrarEvento(q.guild, 'emails.entregue', {
				cor: COR_DO_LOG.bom,
				pessoa: i.user,
				linhas: [
					['Serviço', nome],
					['Pedido', `\`${v.pedidoId}\``],
					['Ticket', `#${numeroDoTicket(q.ticket.numero)} · <#${q.ticket.canalId}>`],
				],
			});
		}
	}
}

async function chamar(i: Componente, q: Quem) {
	const espera = q.ticket.chamouEm + ESPERA_CHAMAR;
	if (espera > Date.now()) return mostrarSo(i, recado(`${icone('relogio')} A equipe já foi chamada e responde aqui no ticket. Você pode chamar de novo <t:${segundos(espera)}:R>.`));
	mudarTicket(q.guild.id, q.ticket.canalId, (t) => {
		t.chamouEm = Date.now();
	});
	await mostrarSo(i, tela([texto(`${icone('sucesso')} Chamei a equipe. Alguém vai ajudar você aqui no ticket.`)]));
	await chamarEquipe(q.guild, q.ticket.canalId, 'pediu-humano', `<@${q.clienteId}> precisa de ajuda com um código de verificação.`);
}

/** Quem clicou é o dono deste ticket, e ele está aberto? Se não, explica (só para quem clicou) e devolve null. */
export async function donoDoTicket(i: Interacao): Promise<Quem | null> {
	const ticket = i.channelId ? ticketDoCanal(i.guildId, i.channelId) : undefined;
	if (!ticket) {
		await mostrarSo(i, recado(`${icone('ticket')} Este botão só funciona dentro do seu ticket de atendimento.`));
		return null;
	}
	if (i.user.id !== ticket.donoId) {
		const o = acharOpcao(acharPainel(verTickets(i.guildId) as DadosTickets, ticket.painelId), ticket.opcaoId);
		const daEquipe = ehDaEquipe(i.member, o);
		await mostrarSo(i, recado(daEquipe ? `${icone('cadeado')} Só o cliente deste ticket recebe o código. Para ligar o pedido dele a uma conta, use **Painel Staff → Conta e códigos**.` : `${icone('cadeado')} Só quem abriu este ticket pode pedir o código.`));
		return null;
	}
	if (estaFechando(ticket.canalId)) {
		await mostrarSo(i, recado(`${icone('cadeado')} Este ticket está sendo fechado. Abra outro para pedir o código.`));
		return null;
	}
	return { guild: i.guild, ticket, clienteId: i.user.id };
}

/** Os botões do cliente ("cod:"). */
export async function tratarEntrega(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('cod:')) return false;
	if (i.isModalSubmit()) return true;
	const q = await donoDoTicket(i);
	if (!q) return true;
	if (i.customId === ID_COD.equipe) {
		await chamar(i, q);
		return true;
	}
	const vinculos = vinculosDoCliente(verEmails(i.guildId), i.user.id);
	const escolhido = i.isStringSelectMenu() ? i.values[0] : i.customId.startsWith(`${ID_COD.de}:`) ? i.customId.split(':')[2] : null;
	if (escolhido) {
		const v = vinculos.find((x) => x.id === escolhido);
		if (v) await procurar(i, q, v);
		else await mostrarSo(i, recado(`${icone('aviso')} O seu acesso a esta conta terminou. Se isso não está certo, fale com a equipe.`, botaoEquipe()));
	} else if (!vinculos.length) {
		await mostrarSo(i, recado(`## ${icone('info')} Nenhuma conta ligada ainda\nEscreva o **e-mail da compra** e o **e-mail da conta** que você recebeu, e eu procuro o código.`, botao(ID_COD.emails, 'Escrever os e-mails', { estilo: ButtonStyle.Primary, emoji: icone('email') }), botaoEquipe()));
	} else if (vinculos.length === 1) await procurar(i, q, vinculos[0]);
	else await mostrarSo(i, telaDeEscolha(i.guildId, vinculos));
	return true;
}

// ---------- O pedido escrito no ticket ----------

const PEDE_CODIGO = /\b(codigos?|code|token de acesso)\b/;
const OUTRO_CODIGO = /\b(cupom|cupons|desconto|gift|resgat\w*|promocional|indicacao|barras|pix|rastre\w*|hex|cor|produto|indique|ativacao|key|chave)\b/;
const convidados = new Map<string, number>();
const ESPERA_CONVITE = 10 * MINUTO;

/** A mensagem com o botão, para o ticket. */
export const mensagemDoCodigo = (clienteId: string, conteudo: string) => ({
	components: [container([texto(conteudo), linha(botao(ID_COD.pedir, 'Pegar código', { estilo: ButtonStyle.Primary, emoji: icone('chave') }))])],
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: { parse: [] as [], users: [clienteId] },
});

export const pareceUmPedidoDeCodigo = (conteudo: string) => {
	const t = simples(conteudo);
	return t.length < 400 && PEDE_CODIGO.test(t) && !OUTRO_CODIGO.test(t);
};

/** O cliente escreveu pedindo o código: mando o botão (e a IA não precisa responder). */
export async function responderPedidoDeCodigo(m: Message<true>, ticket: Readonly<Ticket>): Promise<boolean> {
	if (m.author.id !== ticket.donoId || !emailsEmUso(m.guildId) || !pareceUmPedidoDeCodigo(m.content)) return false;
	const d = verEmails(m.guildId);
	if (!regraLigada(d, 'sozinho') && !vinculosDoCliente(d, m.author.id).length) return false;
	const antes = convidados.get(ticket.canalId) ?? 0;
	if (Date.now() - antes < ESPERA_CONVITE) return false;
	if (convidados.size > 500) convidados.clear();
	convidados.set(ticket.canalId, Date.now());
	const enviada = await m.channel.send(mensagemDoCodigo(m.author.id, `${icone('chave')} <@${m.author.id}>, para receber o código de verificação, peça ele na tela do serviço e toque no botão. O código aparece só para você.`)).catch(() => null);
	return !!enviada;
}

/** Para os testes. */
export function _esquecerEntregas() {
	conferidos.clear();
	buscas.clear();
	procurando.clear();
	convidados.clear();
	for (const id of naTela.keys()) saiuDaTela(id);
}
