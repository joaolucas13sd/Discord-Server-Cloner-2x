import { type Client, type DMChannel, type Guild, type Message, type NonThreadGuildBasedChannel } from 'discord.js';
import { atenderPedidoDeCodigo, conversaLigada, emailsNoTexto, falaDoCodigo, responderSemIa, servicosDaConversa } from '../emails/conversa';
import { responderPedidoDeCodigo } from '../emails/entrega';
import { icone } from '../emojis';
import { anonimizar } from '../ia/anonimizar';
import { aprender, valeAprender, type FalaParaAprender } from '../ia/aprendizado';
import { decidirNaDuvida, decidirNoTicket, pediuHumano, type DecisaoNaDuvida, type DecisaoNoTicket, type FalaDoTicket } from '../ia/atendente';
import { iaConfigurada, refazerSemImagens, traduzirErro, type FalaParaIa, type TipoDeErroDaIa } from '../ia/provedor';
import { contarPedido, dentroDoLimiteDiario, lerIa, respondeTodas, salvarIa, verIa, type ConfigIa } from '../ia/dados';
import { comONomeDaIa, contextoDaResposta, imagensDa, marcouOBot, semRodape, temTexto } from '../ia/mensagem';
import { cardapioDoTicket } from '../kiro/contexto';
import { atenderMensagem, atenderNoCanal } from '../kiro/conversa';
import { atendeQuemMarca, kiroLigado, nomeDoKiro, verKiro } from '../kiro/dados';
import type { RespostaDoKiro } from '../kiro/cerebro';
import { falaDoKiro } from '../kiro/mensagens';
import { registrarEvento } from '../logs/registrar';
import { analisaAqui, atenderSolicitacao, encaminharSemAnalise, esperaAnalise, receberPixNaConversa, situacaoParaAIa, type Atendido } from '../solicitacoes/caso';
import { explicarErro } from '../util/validacao';
import { aoApagarCanal, atualizarAbertura, chamarEquipe, ehDaEquipe, estaFechando, iaDisponivel, mudarTicket, porQueAIaEstaParada } from './atendimento';
import {
	acharOpcao,
	acharPainel,
	dentroDoHorario,
	descreverHorario,
	numeroDoTicket,
	verTickets,
	type DadosTickets,
	type MotivoDaIaParar,
	type OpcaoDeTicket,
	type Ticket,
} from './dados';
import { avisoNoTicket, ehFalaDaIa } from './mensagens';

/**
 * As mensagens nos tickets e nos canais de dúvidas:
 * - no ticket, a equipe escrevendo para a IA (e pode assumir o ticket sozinha); o cliente
 *   escrevendo faz a IA responder (depois de alguns segundos, para juntar mensagens seguidas);
 * - no canal de dúvidas, a IA responde toda mensagem (ou, com "Responder todas" desligado, só as
 *   perguntas, e a equipe só quando marca o bot), avisa para abrir um ticket quando não sabe e
 *   aprende com as respostas da equipe.
 */

/** Espera depois da última mensagem do cliente (ele costuma mandar várias seguidas). */
export const ESPERA_DA_IA = 4000;
/** Erros passageiros (muitos pedidos, a IA fora do ar): tenta de novo uma vez, depois disso. */
export const ESPERA_DEPOIS_DO_ERRO = 30_000;
/** As esperas em uso (os testes encurtam). */
const esperas = { daIa: ESPERA_DA_IA, depoisDoErro: ESPERA_DEPOIS_DO_ERRO };
/** Mensagens do ticket lidas para a IA responder. */
const MENSAGENS_LIDAS = 40;
const MAX_POR_MENSAGEM = 2000;

/** Uma mensagem nova num servidor: é de um ticket ou de um canal de dúvidas? */
export async function aoMensagemTickets(m: Message): Promise<void> {
	if (!m.inGuild() || m.author.bot || m.webhookId || m.system) return;
	const d = verTickets(m.guildId);
	const t = d?.abertos[m.channelId];
	if (d && t) return noTicket(m, d as DadosTickets, t as Ticket);
	const c = verModuloDeDuvidas(m.guildId);
	if (c) return naDuvida(m, c);
}

/** A configuração da IA, se esse canal for um canal de dúvidas com a IA ligada. */
function verModuloDeDuvidas(guildId: string): Readonly<ConfigIa> | null {
	const c = verIa(guildId);
	return c.ligada && c.duvidas.canais.length ? c : null;
}

// ---------- No ticket ----------

const ehClienteDoTicket = (m: Message<true>, t: Readonly<Ticket>, o: OpcaoDeTicket | undefined) =>
	m.author.id === t.donoId || (t.adicionados.includes(m.author.id) && !(m.member && ehDaEquipe(m.member, o)));

async function noTicket(m: Message<true>, d: Readonly<DadosTickets>, t: Readonly<Ticket>) {
	if (estaFechando(t.canalId)) return;
	const o = acharOpcao(acharPainel(d as DadosTickets, t.painelId), t.opcaoId);
	const agora = Date.now();
	if (!ehClienteDoTicket(m, t, o)) {
		// Só o cliente, quem foi adicionado e a equipe veem o ticket: quem sobra é da equipe
		if (m.member && !ehDaEquipe(m.member, o)) return;
		// Quem marca o bot fala com o Kiro, e não com o cliente: o atendimento segue como estava
		if (marcouOBot(m) && atendeQuemMarca(m.guildId)) return falarNoTicket(m, 'equipe');
		cancelarRespostaDaIa(t.canalId);
		const assumir = d.config.assumirAoResponder && !t.assumidoPor;
		const iaEstava = t.ia.ligada;
		mudarTicket(
			m.guildId,
			t.canalId,
			(x) => {
				x.ultimaDaEquipe = agora;
				x.lembrouEm = 0;
				x.avisadoInativo = false;
				if (assumir) x.assumidoPor = m.author.id;
				// A equipe entrou: a IA para de vez neste ticket
				if (x.ia.ligada) {
					x.ia.ligada = false;
					x.ia.parou = { tipo: 'equipe', em: agora };
				}
			},
			{ logo: assumir || iaEstava },
		);
		if (assumir) void registrarEvento(m.guild, 'tickets.assumido', { por: m.author.id, linhas: [['Ticket', `#${t.numero} · <#${t.canalId}>`], ['Cliente', `<@${t.donoId}>`]] });
		if (assumir) await m.channel.send(avisoNoTicket(`-# ${icone('suporte')} <@${m.author.id}> assumiu o atendimento.`)).catch(() => {});
		if (assumir || iaEstava) await atualizarAbertura(m.guild, t.canalId);
		return;
	}
	mudarTicket(
		m.guildId,
		t.canalId,
		(x) => {
			x.ultimaDoCliente = agora;
			x.avisadoInativo = false;
		},
		{ logo: false },
	);
	// A chave PIX de um reembolso aprovado: guardo cifrada e tiro do ticket
	if (await receberPixNaConversa(m)) return cancelarRespostaDaIa(t.canalId);
	const iaAtende = t.ia.ligada && !!o?.ia && iaDisponivel(m.guildId);
	if (conversaLigada(m.guildId)) {
		// A IA tem a ferramenta de códigos; onde ela não atende, o bot reconhece o pedido sozinho
		if (!iaAtende && (await responderSemIa(m, t))) return;
	} else if (await responderPedidoDeCodigo(m, t)) return cancelarRespostaDaIa(t.canalId);
	if (iaAtende) return agendarRespostaDaIa(m.guild, t.canalId);
	// A equipe atende este ticket, mas o cliente chamou o Kiro
	if (marcouOBot(m) && atendeQuemMarca(m.guildId)) return falarNoTicket(m, 'cliente');
}

/** Alguém marca o bot dentro do ticket. O que é só da equipe, só quem é dela abre: o cliente está no canal. */
async function falarNoTicket(m: Message<true>, quem: 'equipe' | 'cliente') {
	await atenderMensagem(m, {
		texto: comONomeDaIa(m, nomeDoKiro(m.guildId)).slice(0, MAX_POR_MENSAGEM),
		imagens: imagensDa(m),
		semResposta: (r) => {
			if (r.semSaida) return r.texto;
			if (r.acao === 'nao_sei') return r.texto || (quem === 'cliente' ? 'Isso eu não sei. A equipe te responde por aqui.' : 'Não tenho essa informação.');
			return quem === 'cliente' ? `${icone('aviso')} Não consegui responder agora. A equipe te responde por aqui.` : `${icone('aviso')} Não consegui pensar agora (${r.texto || 'a IA não respondeu'}). Tente de novo daqui a pouco.`;
		},
	});
}

const esperando = new Map<string, NodeJS.Timeout>();
const ocupados = new Set<string>();
const deNovo = new Set<string>();
const tentouDeNovo = new Set<string>();
/** A última resposta da IA em cada ticket: até onde ela tinha lido e a mensagem que mandou. */
const ultimaResposta = new Map<string, { lidoAte: bigint; resposta: bigint }>();

/** A IA responde daqui a pouco (se o cliente escrever de novo antes, ela espera mais). */
export function agendarRespostaDaIa(guild: Guild, canalId: string, espera = esperas.daIa) {
	const antes = esperando.get(canalId);
	if (antes) clearTimeout(antes);
	const vez = setTimeout(() => {
		esperando.delete(canalId);
		void responderNoTicket(guild, canalId).catch((e) => console.warn('Erro na resposta da IA no ticket:', explicarErro(e)));
	}, espera);
	vez.unref();
	esperando.set(canalId, vez);
}

/** A equipe entrou (ou o ticket fechou): a resposta que estava para sair não sai mais. */
export function cancelarRespostaDaIa(canalId: string) {
	const vez = esperando.get(canalId);
	if (vez) clearTimeout(vez);
	esperando.delete(canalId);
	deNovo.delete(canalId);
	tentouDeNovo.delete(canalId);
	ultimaResposta.delete(canalId);
}

/** Uma resposta por vez em cada ticket; o que o cliente escrever enquanto isso entra na próxima. */
async function responderNoTicket(guild: Guild, canalId: string) {
	if (ocupados.has(canalId)) {
		deNovo.add(canalId);
		return;
	}
	ocupados.add(canalId);
	try {
		await umaResposta(guild, canalId);
	} finally {
		ocupados.delete(canalId);
		if (deNovo.delete(canalId)) agendarRespostaDaIa(guild, canalId, Math.min(esperas.daIa, 1500));
	}
}

/**
 * O que chegou enquanto a IA pensava aparece antes da resposta dela no canal, mas ela ainda não tinha lido:
 * na conversa, isso vem depois da resposta (e é respondido em seguida).
 */
export function depoisDaResposta(mensagens: Message[], vez: { lidoAte: bigint; resposta: bigint } | undefined): Message[] {
	if (!vez) return mensagens;
	const durante = (m: Message) => {
		const id = BigInt(m.id);
		return id > vez.lidoAte && id < vez.resposta;
	};
	const atrasadas = mensagens.filter(durante);
	if (!atrasadas.length) return mensagens;
	const resto = mensagens.filter((m) => !durante(m));
	const i = resto.findIndex((m) => BigInt(m.id) === vez.resposta);
	if (i < 0) return mensagens;
	return [...resto.slice(0, i + 1), ...atrasadas, ...resto.slice(i + 1)];
}

/** O ticket continua aberto com a IA atendendo? (a equipe pode ter entrado enquanto ela pensava) */
function aindaAtende(guildId: string, canalId: string): boolean {
	const t = verTickets(guildId)?.abertos[canalId];
	return !!t && t.ia.ligada && !estaFechando(canalId);
}

/** A conversa do ticket para a IA: o cliente de um lado; a IA e a equipe do outro. */
export function conversaDoTicket(guild: Guild, t: Readonly<Ticket>, o: OpcaoDeTicket | undefined, mensagens: Message[]): FalaDoTicket[] {
	const meuId = guild.client.user.id;
	const falas: FalaDoTicket[] = [];
	/** O que a equipe perguntou ao Kiro: nem a pergunta nem a resposta são do atendimento. */
	const daEquipeParaMim = new Set<string>();
	for (const m of mensagens) {
		if (m.system) continue;
		if (m.author.id === meuId) {
			if (daEquipeParaMim.has(m.reference?.messageId ?? '')) continue;
			const doKiro = falaDoKiro(m);
			if (doKiro) {
				falas.push({ papel: 'atendimento', texto: doKiro, em: m.createdTimestamp });
				continue;
			}
			const codigo = falaDoCodigo(m);
			if (codigo) falas.push({ papel: 'atendimento', texto: codigo.slice(0, MAX_POR_MENSAGEM), em: m.createdTimestamp });
			if (codigo || !ehFalaDaIa(m) || !m.content.trim()) continue;
			falas.push({ papel: 'atendimento', texto: semRodape(m.content).slice(0, MAX_POR_MENSAGEM), em: m.createdTimestamp });
			continue;
		}
		if (m.author.bot || m.webhookId) continue;
		const texto = m.content.trim().slice(0, MAX_POR_MENSAGEM);
		const imagens = imagensDa(m);
		if (!texto && !imagens.length) continue;
		const cliente = m.author.id === t.donoId || (t.adicionados.includes(m.author.id) && !(m.member && ehDaEquipe(m.member, o)));
		if (!cliente && m.inGuild() && marcouOBot(m)) {
			daEquipeParaMim.add(m.id);
			continue;
		}
		// O que a equipe escreveu passa sem dados sensíveis (logins, chaves, e-mails...)
		if (cliente) falas.push({ papel: 'cliente', texto, imagens: imagens.length ? imagens : undefined, em: m.createdTimestamp });
		else if (texto) falas.push({ papel: 'atendimento', texto: anonimizar(texto), em: m.createdTimestamp });
	}
	return falas;
}

/** Como a decisão da IA vira o motivo de ela parar. */
const MOTIVO_DA_IA: Record<Exclude<DecisaoNoTicket['motivo'], 'nenhum'>, MotivoDaIaParar['tipo']> = {
	pediu_humano: 'pediu-humano',
	nao_sabe: 'nao-sabe',
	precisa_da_equipe: 'precisa-equipe',
};

/** O que aparece para a equipe (marcada) quando a IA chama. */
const FRASE_AO_CHAMAR: Partial<Record<MotivoDaIaParar['tipo'], (dono: string) => string>> = {
	'pediu-humano': (dono) => `<@${dono}> pediu para falar com uma pessoa. Alguém da equipe continua o atendimento por aqui.`,
	'nao-sabe': () => 'o assistente virtual não soube responder. Alguém da equipe continua o atendimento por aqui.',
	'precisa-equipe': () => 'este caso precisa da equipe. Alguém vai continuar o atendimento por aqui.',
	limite: () => 'o assistente virtual chegou ao limite de respostas. Alguém da equipe continua o atendimento por aqui.',
	erro: () => 'o assistente virtual ficou fora do ar. Alguém da equipe continua o atendimento por aqui.',
};

/** Erros que passam sozinhos (vale tentar de novo daqui a pouco). */
const PASSAGEIROS: ReadonlySet<TipoDeErroDaIa> = new Set(['limite', 'ocupada', 'fora']);

/**
 * Pede à IA; se uma imagem não puder ser aberta (a Anthropic recusa o pedido), pede de novo sem as imagens.
 * Com o Groq, não: ele mesmo já tenta sem as imagens (com o modelo escolhido), e pedir de novo só gastaria o limite do plano grátis.
 */
async function semImagensSePrecisar<T>(pedir: (comImagens: boolean) => Promise<T>, temImagens: boolean): Promise<T> {
	try {
		return await pedir(true);
	} catch (e) {
		const erro = traduzirErro(e);
		if (erro.tipo === 'pedido' && temImagens && refazerSemImagens()) return pedir(false);
		throw erro;
	}
}

async function umaResposta(guild: Guild, canalId: string) {
	const d = verTickets(guild.id);
	const t = d?.abertos[canalId];
	if (!d || !t || !aindaAtende(guild.id, canalId)) return;
	const o = acharOpcao(acharPainel(d as DadosTickets, t.painelId), t.opcaoId);
	const canal = guild.channels.cache.get(canalId);
	if (!o?.ia || !iaDisponivel(guild.id) || !canal?.isTextBased() || !('send' in canal)) return;
	const c = verIa(guild.id);
	const chamar = async (motivo: MotivoDaIaParar['tipo']) => {
		const frase = FRASE_AO_CHAMAR[motivo]?.(t.donoId) ?? 'alguém da equipe continua o atendimento por aqui.';
		await chamarEquipe(guild, canalId, motivo, frase, { marcar: o.marcarEquipe });
		const ci = lerIa(guild.id);
		ci.estatisticas.chamouEquipe++;
		salvarIa(guild.id, ci, { logo: false });
	};

	const lidas = await canal.messages.fetch({ limit: MENSAGENS_LIDAS }).catch((e) => {
		console.warn(`A IA não conseguiu ler o ticket #${t.numero} de ${guild.name}:`, explicarErro(e));
		return null;
	});
	if (!lidas) {
		// O cliente está esperando: tento mais uma vez
		if (tentouDeNovo.delete(canalId)) return;
		tentouDeNovo.add(canalId);
		return void agendarRespostaDaIa(guild, canalId, esperas.depoisDoErro);
	}
	if (!aindaAtende(guild.id, canalId)) return;
	const emOrdem = [...lidas.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
	const lidoAte = emOrdem.length ? BigInt(emOrdem[emOrdem.length - 1].id) : 0n;
	const conversa = conversaDoTicket(guild, t as Ticket, o, depoisDaResposta(emOrdem, ultimaResposta.get(canalId)));
	// Só responde se o cliente falou por último (ou, no começo, se ele respondeu o formulário).
	// Religada pela equipe, ela responde só o que o cliente escrever depois disso.
	const religada = t.ia.ligadaEm ?? 0;
	const ultima = conversa.at(-1);
	if (ultima ? ultima.papel !== 'cliente' || (ultima.em ?? 0) < religada : !t.respostas.length) return;
	let daUltimaResposta = conversa.length - 1;
	while (daUltimaResposta >= 0 && conversa[daUltimaResposta].papel === 'cliente') daUltimaResposta--;
	const novas = conversa.slice(daUltimaResposta + 1).filter((f) => (f.em ?? 0) >= religada);
	// Pediu uma pessoa: chama a equipe sem gastar um pedido à IA
	const paraOsResponsaveis = (motivo: string) => encaminharSemAnalise(guild, canalId, novas.map((f) => f.texto), motivo);
	if (novas.some((f) => pediuHumano(f.texto))) return (await paraOsResponsaveis('o cliente pediu uma pessoa')) ? undefined : chamar('pediu-humano');
	// Sem a IA (limite ou fora do ar), um pedido de código não precisa esperar a equipe
	const doDono = emOrdem.filter((m) => m.author.id === t.donoId);
	const semIa = async () => {
		const m = doDono.at(-1);
		return !!m?.inGuild() && responderSemIa(m, t as Ticket);
	};
	if (t.ia.respostas >= c.limites.porTicket || !dentroDoLimiteDiario(guild.id)) return (await semIa()) || (await paraOsResponsaveis('a IA chegou ao limite de respostas')) ? undefined : chamar('limite');

	const h = d.config.horario;
	const dono = guild.members.cache.get(t.donoId);
	const analisa = analisaAqui(guild.id);
	const dito = [t.respostas.map((r) => r.resposta).join(' '), ...conversa.filter((f) => f.papel === 'cliente').slice(-3).map((f) => f.texto)].join(' ');
	const contexto = {
		servidor: guild.name,
		numero: numeroDoTicket(t.numero),
		assunto: o.nome,
		cliente: dono?.displayName ?? 'cliente',
		respostas: t.respostas,
		foraDoHorario: h.ligado && !dentroDoHorario(h) ? descreverHorario(h) : null,
		codigos: conversaLigada(guild.id) ? servicosDaConversa(guild.id) : [],
		pedidos: analisa,
		ferramentas: kiroLigado(guild.id) ? cardapioDoTicket(guild, dito) : null,
		solicitacao: situacaoParaAIa(guild.id, canalId),
	};
	const temImagens = conversa.some((f) => f.imagens?.length);
	void canal.sendTyping().catch(() => {});
	let decisao: DecisaoNoTicket | null = null;
	let pedido: Atendido | null = null;
	try {
		// O cliente respondeu o que faltava (ou escolheu a compra): a análise continua daqui
		if (contexto.pedidos && esperaAnalise(guild.id, canalId)) pedido = await atenderSolicitacao(guild, canalId, null, conversa);
		if (!pedido?.feito) {
			contarPedido(guild.id);
			decisao = await semImagensSePrecisar((comImagens) => decidirNoTicket(guild.id, contexto, comImagens ? conversa : conversa.map((f) => ({ ...f, imagens: undefined }))), temImagens);
			if (decisao.acao === 'analisar_pedido' && aindaAtende(guild.id, canalId)) pedido = await atenderSolicitacao(guild, canalId, decisao.pedido ?? 'reembolso', conversa);
		}
	} catch (e) {
		const erro = traduzirErro(e);
		console.warn(`A IA não respondeu no ticket #${t.numero} de ${guild.name}:`, erro.message);
		if (!aindaAtende(guild.id, canalId)) return;
		if (PASSAGEIROS.has(erro.tipo) && !tentouDeNovo.has(canalId)) {
			tentouDeNovo.add(canalId);
			agendarRespostaDaIa(guild, canalId, esperas.depoisDoErro);
			return;
		}
		tentouDeNovo.delete(canalId);
		if ((await semIa()) || (await paraOsResponsaveis(`a IA não respondeu (${erro.message})`))) return;
		return chamar(erro.tipo === 'recusou' ? 'nao-sabe' : 'erro');
	}
	tentouDeNovo.delete(canalId);
	// A equipe entrou enquanto a IA pensava: a resposta não sai (a análise pode ter acabado de chamar ela)
	if (!pedido?.feito && !aindaAtende(guild.id, canalId)) return;
	const contarResposta = () => {
		const agora = Date.now();
		mudarTicket(
			guild.id,
			canalId,
			(x) => {
				x.ia.respostas++;
				// A resposta da IA conta como resposta do atendimento (o cliente sumir depois dela fecha o ticket)
				x.ultimaDaEquipe = agora;
				x.lembrouEm = 0;
			},
			{ logo: false },
		);
		const ci = lerIa(guild.id);
		ci.estatisticas.respostas++;
		salvarIa(guild.id, ci, { logo: false });
	};
	if (pedido?.feito) {
		if (pedido.mensagemId) ultimaResposta.set(canalId, { lidoAte, resposta: BigInt(pedido.mensagemId) });
		return contarResposta();
	}
	if (!decisao || !aindaAtende(guild.id, canalId)) return;
	// A análise viu que não era um reembolso nem uma garantia
	if (decisao.acao === 'analisar_pedido') return chamar('nao-sabe');
	if (decisao.acao === 'buscar_codigo' && decisao.codigo) {
		// Só valem os e-mails que o dono do ticket escreveu, na conversa ou no formulário de abertura; o que a IA escolheu vai por último
		const escritos = [...t.respostas.map((r) => r.resposta), ...doDono.map((m) => m.content)].flatMap(emailsNoTexto);
		const { email, servico } = decisao.codigo;
		const enviada = await atenderPedidoDeCodigo(guild, canalId, { emails: escritos.includes(email) ? [...escritos.filter((e) => e !== email), email] : escritos, servicoId: servico || null });
		if (enviada) ultimaResposta.set(canalId, { lidoAte, resposta: BigInt(enviada) });
		return contarResposta();
	}
	if (decisao.acao === 'usar_ferramenta' && decisao.ferramenta) {
		// Quem pede é quem escreveu por último: com mais gente no ticket, cada um só consulta o que é seu
		const pergunta = emOrdem.filter((m) => !m.author.bot && !m.system && m.inGuild() && ehClienteDoTicket(m, t, o)).at(-1);
		const member = await guild.members.fetch(pergunta?.author.id ?? t.donoId).catch(() => null);
		if (!member) return chamar('precisa-equipe');
		const { r, enviada } = await atenderNoCanal(
			{ member, canal, enviar: (p) => (pergunta ? pergunta.reply(p) : canal.send(p)) },
			{ texto: pergunta?.content.trim() || dito, decidido: decisao.ferramenta, semLimite: true, semResposta: () => null },
		);
		if (enviada) ultimaResposta.set(canalId, { lidoAte, resposta: BigInt(enviada.id) });
		// A loja não respondeu, ou não há o que mostrar: quem resolve é a equipe
		return r.semSaida ? chamar('precisa-equipe') : contarResposta();
	}
	if (decisao.mensagem) {
		const enviada = await canal.send({ content: decisao.mensagem, allowedMentions: { parse: [] } }).catch((e) => {
			console.warn(`Não consegui mandar a resposta da IA no ticket #${t.numero}:`, explicarErro(e));
			return null;
		});
		if (enviada) ultimaResposta.set(canalId, { lidoAte, resposta: BigInt(enviada.id) });
		if (enviada && decisao.acao === 'responder') contarResposta();
	}
	if (decisao.acao === 'chamar_equipe') return chamar(MOTIVO_DA_IA[decisao.motivo as keyof typeof MOTIVO_DA_IA] ?? 'nao-sabe');
}

// ---------- No canal de dúvidas ----------

/** Quando a IA respondeu cada pessoa por último (servidor:pessoa), para a espera entre respostas. */
const ultimaDuvida = new Map<string, number>();
/** Com "responder todas": o que a pessoa mandou durante a espera, respondido junto quando ela acaba (servidor:pessoa:canal). */
const juntando = new Map<string, { partes: ParteDaDuvida[]; vez: ReturnType<typeof setTimeout> }>();
/** Mensagens juntadas numa resposta só (ficam as mais novas). */
const MAX_JUNTADAS = 5;
/** Quando a equipe ouviu por último que a IA está parada, sem ter marcado o bot (servidor). */
const avisouParada = new Map<string, number>();
const AVISO_DE_PARADA_A_CADA = 10 * 60_000;

/** Uma mensagem do canal de dúvidas, pronta para a IA. */
interface ParteDaDuvida {
	m: Message<true>;
	texto: string;
	imagens: string[];
	marcou: boolean;
	daEquipe: boolean;
}

/** O canal onde se abre ticket: o escolhido para citar, ou o do primeiro painel enviado. */
export function canalDoAtendimento(guild: Guild, c: Readonly<ConfigIa>): string | null {
	if (c.duvidas.citarId && guild.channels.cache.has(c.duvidas.citarId)) return c.duvidas.citarId;
	const p = verTickets(guild.id)?.paineis.find((x) => x.canalId && x.mensagemId && guild.channels.cache.has(x.canalId));
	return p?.canalId ?? null;
}

/** O aviso quando a IA não sabe responder a dúvida. */
export function textoNaoSei(guild: Guild, c: Readonly<ConfigIa>): string {
	const canal = canalDoAtendimento(guild, c);
	return `${icone('info')} Não consigo responder essa pergunta. Abra um ticket de atendimento${canal ? ` em <#${canal}>` : ''} que a equipe te ajuda.`;
}

const abrirTicket = (guild: Guild, c: Readonly<ConfigIa>) => {
	const canal = canalDoAtendimento(guild, c);
	return `abra um ticket de atendimento${canal ? ` em <#${canal}>` : ''}`;
};
/** A IA não sabe, mas escreveu (do jeito dela) o que entendeu: o bot só põe onde abrir o ticket. */
const textoComTicket = (guild: Guild, c: Readonly<ConfigIa>, mensagem: string) => `${mensagem}\n\n${icone('ticket')} Para continuar com a equipe, ${abrirTicket(guild, c)}.`;
/** A IA não respondeu (fora do ar ou no limite): não é que ela não saiba, então o aviso não diz isso. */
const textoDeFalha = (guild: Guild, c: Readonly<ConfigIa>, limite: boolean) =>
	limite
		? `${icone('aviso')} Cheguei ao limite de respostas de hoje. Se for urgente, ${abrirTicket(guild, c)}.`
		: `${icone('aviso')} Tive um problema para responder agora. Pergunte de novo daqui a pouco ou ${abrirTicket(guild, c)}.`;

/** A IA achou que não era pergunta, mas não pode ficar calada (marcaram o bot ou ela responde todas): o bot responde isto. */
const SEM_PERGUNTA = 'Opa! Se tiver alguma dúvida sobre a loja, é só mandar que eu te ajudo.';

/** Sem "responder todas": menos de 3 letras (fora emojis) não é pergunta. */
const curtaDemais = (t: string) => t.replace(/<a?:\w+:\d+>|\p{Extended_Pictographic}|\s/gu, '').length < 3;

async function naDuvida(m: Message<true>, c: Readonly<ConfigIa>) {
	if (!c.duvidas.canais.includes(m.channelId) || !m.member) return;
	const todas = respondeTodas(c);
	// Marcar o bot chama a IA: ela responde até quem é da equipe (é assim que a equipe testa)
	const marcou = marcouOBot(m);
	const daEquipe = ehDaEquipe(m.member);
	const ref = m.reference?.messageId ? await m.fetchReference().catch(() => null) : null;
	const respondeAIa = ref?.author.id === m.client.user.id;
	if (daEquipe && !marcou) {
		// A equipe respondendo alguém (ou corrigindo a IA): a IA aprende com a resposta
		if (ref) await aprenderComAEquipe(m, ref);
		// Respondendo um membro, a resposta é da equipe: a IA fica de fora. Fora isso, a equipe só recebe resposta com "todas"
		if (!todas || (ref && !respondeAIa)) return;
	}
	// A equipe chamou a IA, mas ela está parada: o bot diz o que falta (sem marcar o bot, uma vez a cada 10 minutos)
	const parada = daEquipe ? porQueAIaEstaParada(m.guildId) : [];
	if (parada.length) {
		if (!marcou && Date.now() - (avisouParada.get(m.guildId) ?? 0) < AVISO_DE_PARADA_A_CADA) return;
		avisouParada.set(m.guildId, Date.now());
		await m
			.reply({ content: `${icone('aviso')} Não consigo responder agora: ${parada.join(' · ')}. Veja em **/painel → Tickets → IA de atendimento**.`, allowedMentions: { parse: [], repliedUser: true } })
			.catch((e) => console.warn('Não consegui avisar a equipe no canal de dúvidas:', explicarErro(e)));
		return;
	}
	if (!iaDisponivel(m.guildId)) return;
	const texto = comONomeDaIa(m, c.nome).slice(0, MAX_POR_MENSAGEM);
	const imagens = imagensDa(m);
	if (!marcou && !imagens.length && (todas ? !temTexto(texto) : curtaDemais(texto))) return;
	// Respondendo outra pessoa: só perguntas, é conversa entre membros (a não ser que marque o bot). Com "todas", a IA responde sabendo o que foi respondido
	if (ref && !respondeAIa && !todas && !marcou) return;
	const parte: ParteDaDuvida = { m, texto: `${ref ? contextoDaResposta(ref, respondeAIa ? 'ia' : ref.member && ehDaEquipe(ref.member) ? 'equipe' : 'outra') : ''}${texto}`, imagens, marcou, daEquipe };
	// A espera entre respostas é para os membros; a equipe testando não espera
	if (!daEquipe) {
		const chave = `${m.guildId}:${m.author.id}`;
		const doCanal = `${chave}:${m.channelId}`;
		const junto = juntando.get(doCanal);
		if (junto) {
			junto.partes.push(parte);
			if (junto.partes.length > MAX_JUNTADAS) junto.partes.shift();
			return;
		}
		const falta = (ultimaDuvida.get(chave) ?? 0) + c.duvidas.espera * 1000 - Date.now();
		if (falta > 0) {
			// Só perguntas: a mensagem na espera fica sem resposta. Com "todas", ela é respondida no fim da espera, junto com as outras
			if (todas) juntando.set(doCanal, { partes: [parte], vez: setTimeout(() => void responderJuntas(doCanal, chave), falta) });
			return;
		}
		ultimaDuvida.set(chave, Date.now());
		if (ultimaDuvida.size > 5000) ultimaDuvida.clear();
	}
	await responderDuvida([parte]);
}

/** O histórico da conversa no canal de dúvidas: quantas mensagens, de até quando e o tamanho de cada uma. */
const HISTORICO = { mensagens: 8, minutos: 120, tamanho: 500 };

/**
 * A conversa recente da pessoa com a IA: o que ela escreveu no canal e as respostas do bot a ela. Vem
 * das mensagens que ainda estão no canal (o bot não guarda cópia): apagar as mensagens apaga só isto.
 */
async function historicoDaDuvida(partes: ParteDaDuvida[]): Promise<FalaParaIa[]> {
	const m = partes[0].m;
	const lidas = await m.channel.messages.fetch({ limit: 50, before: m.id }).catch(() => null);
	if (!lidas) return [];
	const desde = m.createdTimestamp - HISTORICO.minutos * 60_000;
	const emOrdem = [...lidas.values()].filter((x) => x.createdTimestamp >= desde && !x.system).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
	const daPessoa = new Set(emOrdem.filter((x) => x.author.id === m.author.id).map((x) => x.id));
	// O que ela respondeu agora já vai junto da pergunta
	const jaVao = new Set(partes.map((p) => p.m.reference?.messageId));
	const falas: FalaParaIa[] = [];
	for (const x of emOrdem) {
		if (jaVao.has(x.id) || !x.content?.trim()) continue;
		const texto = semRodape(x.content).slice(0, HISTORICO.tamanho);
		if (daPessoa.has(x.id)) falas.push({ papel: 'user', texto });
		// Os avisos do bot ("não consigo responder", "tive um problema") ficam de fora: a IA não aprende a repetir
		else if (x.author.id === m.client.user.id && daPessoa.has(x.reference?.messageId ?? '') && !texto.startsWith(icone('info')) && !texto.startsWith(icone('aviso'))) falas.push({ papel: 'assistant', texto });
	}
	const recentes = falas.slice(-HISTORICO.mensagens);
	while (recentes[0]?.papel === 'assistant') recentes.shift();
	return recentes;
}

/** Quantas vezes tenta de novo quando a IA falha por algo que passa sozinho (limite por minuto, fora do ar). */
const TENTATIVAS_A_MAIS = 2;

/** A espera acabou: responde de uma vez o que a pessoa mandou nela. */
async function responderJuntas(doCanal: string, chave: string) {
	const junto = juntando.get(doCanal);
	juntando.delete(doCanal);
	const m = junto?.partes.at(-1)?.m;
	if (!m) return;
	const c = verModuloDeDuvidas(m.guildId);
	if (!c || !c.duvidas.canais.includes(m.channelId) || !iaDisponivel(m.guildId)) return;
	ultimaDuvida.set(chave, Date.now());
	await responderDuvida(junto.partes).catch((e) => console.warn('Não consegui responder as mensagens juntadas no canal de dúvidas:', explicarErro(e)));
}

const contarDuvida = (guildId: string, soube: boolean) => {
	const ci = lerIa(guildId);
	if (soube) ci.estatisticas.duvidas++;
	else ci.estatisticas.naoSoube++;
	salvarIa(guildId, ci, { logo: false });
};

/** Com o Kiro ligado, ele responde: conversa, consulta e age, com o que ele lembra da pessoa. */
async function duvidaParaOKiro(m: Message<true>, pergunta: string, imagens: string[], marcou: boolean) {
	const c = verIa(m.guildId);
	const r = await atenderMensagem(m, {
		texto: pergunta,
		imagens,
		podeIgnorar: !marcou && !respondeTodas(c),
		semResposta: (x) => semRespostaNoCanal(m.guild, x),
	});
	if (r && r.acao !== 'ignorou' && r.acao !== 'limite' && r.acao !== 'falhou') contarDuvida(m.guildId, r.acao !== 'nao_sei' && !r.semSaida);
}

/** O que o Kiro escreve num canal quando não resolveu: a quem é da equipe não adianta mandar abrir um ticket. */
export function semRespostaNoCanal(guild: Guild, r: RespostaDoKiro): string {
	const c = verIa(guild.id);
	if (r.semSaida) return r.texto;
	if (r.acao === 'nao_sei') return r.nivel <= 3 ? r.texto || 'Não tenho essa informação.' : r.texto ? textoComTicket(guild, c, r.texto) : textoNaoSei(guild, c);
	return textoDeFalha(guild, c, r.acao === 'limite');
}

/** Pede à IA e responde a última mensagem (com as anteriores juntas, se a pessoa mandou várias na espera). */
async function responderDuvida(partes: ParteDaDuvida[]) {
	const m = partes[partes.length - 1].m;
	const marcou = partes.some((p) => p.marcou);
	const daEquipe = partes.some((p) => p.daEquipe);
	const pergunta = partes
		.map((p) => p.texto)
		.join('\n')
		.slice(-2 * MAX_POR_MENSAGEM);
	const imagens = partes.flatMap((p) => p.imagens).slice(-3);
	if (kiroLigado(m.guildId)) return duvidaParaOKiro(m, pergunta, imagens, marcou);
	let decisao: DecisaoNaDuvida | null = null;
	const historico = dentroDoLimiteDiario(m.guildId) ? await historicoDaDuvida(partes) : [];
	for (let vez = 0; !decisao && vez <= TENTATIVAS_A_MAIS && dentroDoLimiteDiario(m.guildId); vez++) {
		contarPedido(m.guildId);
		void m.channel.sendTyping().catch(() => {});
		const quem = { autor: m.member?.displayName ?? m.author.displayName, marcou, daEquipe };
		try {
			decisao = await semImagensSePrecisar((comImagens) => decidirNaDuvida(m.guildId, m.guild.name, quem, pergunta, comImagens ? imagens : [], historico), imagens.length > 0);
		} catch (e) {
			const erro = traduzirErro(e);
			console.warn(`A IA não respondeu a dúvida em ${m.guild.name}:`, erro.message);
			if (erro.tipo === 'recusou') decisao = { acao: 'nao_sei', mensagem: '' };
			else if (!PASSAGEIROS.has(erro.tipo) || vez === TENTATIVAS_A_MAIS) break;
			else {
				await new Promise((r) => setTimeout(r, esperas.depoisDoErro));
				// Enquanto esperava, a equipe pode ter desligado a IA ou tirado o canal
				const agora = verModuloDeDuvidas(m.guildId);
				if (!agora?.duvidas.canais.includes(m.channelId) || !iaDisponivel(m.guildId)) return;
			}
		}
	}
	if (!decisao) {
		const texto = textoDeFalha(m.guild, verIa(m.guildId), !dentroDoLimiteDiario(m.guildId));
		await m.reply({ content: texto, allowedMentions: { parse: [], repliedUser: true } }).catch((e) => console.warn('Não consegui responder a dúvida:', explicarErro(e)));
		return;
	}
	// Marcaram o bot (ou ela responde todas) e a IA achou que não era pergunta: o bot responde em vez de ficar calado
	if (decisao.acao === 'ignorar' && (marcou || respondeTodas(verIa(m.guildId)))) decisao = { acao: 'responder', mensagem: SEM_PERGUNTA };
	if (decisao.acao === 'ignorar') return;
	const ci = verIa(m.guildId);
	const resposta = decisao.acao === 'responder' ? decisao.mensagem : decisao.mensagem ? textoComTicket(m.guild, ci, decisao.mensagem) : textoNaoSei(m.guild, ci);
	contarDuvida(m.guildId, decisao.acao === 'responder');
	await m.reply({ content: resposta, allowedMentions: { parse: [], repliedUser: true } }).catch((e) => console.warn('Não consegui responder a dúvida:', explicarErro(e)));
}

/** Alguém da equipe respondeu uma pergunta (ou corrigiu a IA) no canal de dúvidas: a IA estuda a resposta. */
async function aprenderComAEquipe(m: Message<true>, ref: Message) {
	if (m.content.trim().length < 20 || ref.webhookId) return;
	const falas: FalaParaAprender[] = [];
	if (ref.author.id === m.client.user.id) {
		// A equipe completou ou corrigiu a IA: a pergunta é a mensagem que a IA respondeu
		const pergunta = ref.reference?.messageId ? await ref.fetchReference().catch(() => null) : null;
		if (!pergunta || pergunta.author.bot) return;
		falas.push({ quem: 'cliente', texto: pergunta.content }, { quem: 'ia', texto: semRodape(ref.content) });
	} else {
		if (ref.author.bot || (ref.member && ehDaEquipe(ref.member))) return;
		falas.push({ quem: 'cliente', texto: ref.content });
	}
	falas.push({ quem: 'equipe', texto: m.content });
	if (!valeAprender(m.guildId, falas)) return;
	aprender(m.guildId, falas, 'duvida').catch((e) => console.warn('A IA não conseguiu estudar a resposta da equipe:', explicarErro(e)));
}

// ---------- Canais apagados ----------

/** Um canal foi apagado: se era um ticket (ou a call de um), sai da lista. */
export function aoApagarCanalDosTickets(canal: DMChannel | NonThreadGuildBasedChannel) {
	if (canal.isDMBased()) return;
	cancelarRespostaDaIa(canal.id);
	aoApagarCanal(canal.guild, canal.id);
}

/** Só para os testes: encurta as esperas. */
export function _mudarEsperas(daIa: number, depoisDoErro: number) {
	esperas.daIa = daIa;
	esperas.depoisDoErro = depoisDoErro;
}

/** Só para os testes: esquece as esperas e as dúvidas recentes. */
export function _esquecerEventos() {
	for (const vez of esperando.values()) clearTimeout(vez);
	esperando.clear();
	ocupados.clear();
	deNovo.clear();
	tentouDeNovo.clear();
	ultimaResposta.clear();
	ultimaDuvida.clear();
	for (const junto of juntando.values()) clearTimeout(junto.vez);
	juntando.clear();
	avisouParada.clear();
}

/** Algum servidor usa a IA agora? (para ler o site da loja de tempos em tempos só quando precisa) */
export function iaEmUso(client: Client<true>): boolean {
	if (!iaConfigurada()) return false;
	for (const g of client.guilds.cache.values()) {
		const c = verIa(g.id);
		if (!c.ligada) continue;
		if (verKiro(g.id).ativo || c.duvidas.canais.length || verTickets(g.id)?.paineis.some((p) => p.opcoes.some((o) => o.ia))) return true;
	}
	return false;
}
