import {
	ButtonStyle,
	ChannelType,
	MessageFlags,
	ModalBuilder,
	OverwriteType,
	PermissionFlagsBits,
	ThreadAutoArchiveDuration,
	type ButtonInteraction,
	type Client,
	type Guild,
	type GuildMember,
	type ModalSubmitInteraction,
	type OverwriteResolvable,
	type Role,
	type TextChannel,
	type ThreadChannel,
} from 'discord.js';
import { icone } from '../emojis';
import { estado as estadoDoBot } from '../estado';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { cargosDeAdmin, cargosDeSuporte, ehAdminDoBot, ehSuporte, podeUsar } from '../permissoes';
import { buscarCanal, codigoDe, esperaDaTentativa, falhaPassageira, insistir, mandar, umaVezSo, servidorPronto } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { botao, campo, canalDeTexto, container, linha, rotulo, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import {
	MAX_PENDENTES_POR_PESSOA,
	ErroDosPontos,
	formatarPontos,
	idDoResgate,
	lojaDe,
	lojaNaTransacao,
	pontos,
	transacao,
	type Recompensa,
	type Resgate,
	type StatusDoResgate,
	type Transacao,
} from './banco';
import { KPR } from './ids';
import { disponivel, estoqueDe, premiosQueValem, problemaDaRecompensa, recompensaNaTransacao, sortear } from './recompensas';

/**
 * Kiro Points: os resgates.
 *
 * Automático: confere o saldo e as regras, desconta, entrega (código, cargo ou roleta) e avisa
 * por DM; se a entrega falhar, os pontos voltam sozinhos. Manual: confere, desconta (os pontos
 * ficam reservados no resgate) e abre um tópico privado com o cliente e a equipe (os Cargos de
 * Administrador do bot; os de Suporte também, se ligado). A equipe aprova, recusa (os pontos
 * voltam) ou marca como entregue, e cada passo guarda quem fez.
 */

/** Resgates que ainda podem mudar. */
export const ABERTOS: readonly StatusDoResgate[] = ['processando', 'pendente', 'aprovado'];
/** Quantas pessoas da equipe entram no tópico, no máximo (as outras veem pela menção do cargo). */
const MAX_EQUIPE_NO_TOPICO = 10;
const RECARREGAR_MEMBROS_A_CADA = 10 * 60_000;

export const NOMES_DOS_STATUS: Record<StatusDoResgate, string> = {
	processando: 'entregando',
	pendente: 'pendente (aguardando a equipe)',
	aprovado: 'aprovado (aguardando a entrega)',
	entregue: 'entregue',
	recusado: 'recusado (pontos devolvidos)',
	falhou: 'não entregue (pontos devolvidos)',
};

export const ICONES_DOS_STATUS: Record<StatusDoResgate, Parameters<typeof icone>[0]> = {
	processando: 'ampulheta',
	pendente: 'relogio',
	aprovado: 'check',
	entregue: 'sucesso',
	recusado: 'fechar',
	falhou: 'aviso',
};

export const statusEmTexto = (s: StatusDoResgate) => `${icone(ICONES_DOS_STATUS[s])} ${NOMES_DOS_STATUS[s]}`;

// ---------- Regras (dentro da transação) ----------

export interface QuemResgata {
	userId: string;
	/** Os cargos da pessoa no servidor. */
	cargos: ReadonlySet<string>;
}

const contaNoLimite = (x: Resgate) => x.origem === 'loja' && x.status !== 'recusado' && x.status !== 'falhou';

/** Confere tudo antes de descontar (erro explica o que impede). */
export function conferirResgate(t: Transacao, guildId: string, quem: QuemResgata, r: Recompensa, todas: readonly Recompensa[]): void {
	if (!t.e.config.ativo) throw new ErroDosPontos('os Kiro Points estão pausados agora; tente mais tarde', 'desligado');
	if (!r.ativo) throw new ErroDosPontos('essa recompensa não está disponível agora', 'inativa');
	if (problemaDaRecompensa(r, todas)) throw new ErroDosPontos('essa recompensa ainda não está pronta para resgate (a equipe precisa terminar de configurar)', 'entrega');
	const estoque = estoqueDe(r);
	if (estoque !== null && estoque <= 0) throw new ErroDosPontos('acabou o estoque dessa recompensa', 'estoque');
	if (r.regras.cargoExigido && !quem.cargos.has(r.regras.cargoExigido)) {
		throw new ErroDosPontos(`só quem tem o cargo <@&${r.regras.cargoExigido}> pode resgatar essa recompensa`, 'cargo');
	}
	if (r.entrega.tipo === 'cargo' && r.entrega.cargoId && r.entrega.horas === null && quem.cargos.has(r.entrega.cargoId)) {
		throw new ErroDosPontos('você já tem esse cargo', 'repetido');
	}
	const meus = Object.values(t.e.resgates).filter((x) => x.userId === quem.userId && x.guildId === guildId);
	const dessa = meus.filter((x) => x.recompensaId === r.id && contaNoLimite(x));
	if (r.regras.limitePorPessoa !== null && dessa.length >= r.regras.limitePorPessoa) {
		throw new ErroDosPontos(`você já resgatou essa recompensa ${r.regras.limitePorPessoa === 1 ? '1 vez' : `${r.regras.limitePorPessoa} vezes`} (o limite por pessoa)`, 'limite');
	}
	if (r.regras.intervaloHoras !== null && dessa.length) {
		const ultimo = Math.max(...dessa.map((x) => x.criadoEm));
		const libera = ultimo + r.regras.intervaloHoras * 3_600_000;
		if (t.agora < libera) throw new ErroDosPontos(`você pode resgatar essa recompensa de novo <t:${Math.ceil(libera / 1000)}:R>`, 'intervalo');
	}
	if (r.modo === 'manual') {
		const pendentes = meus.filter((x) => x.status === 'pendente' || x.status === 'aprovado').length;
		if (pendentes >= MAX_PENDENTES_POR_PESSOA) {
			throw new ErroDosPontos(`você já tem ${pendentes} resgates esperando a equipe; espere a equipe responder antes de pedir outro`, 'pendentes');
		}
	}
	const saldo = t.carteira(quem.userId).saldo;
	if (saldo < r.custo) throw new ErroDosPontos(`faltam ${formatarPontos(r.custo - saldo)} para essa recompensa (você tem ${formatarPontos(saldo)})`, 'saldo');
}

function passo(x: Resgate, t: Transacao, por: string | null, acao: string, nota?: string) {
	x.historico.push({ em: t.agora, por, acao, ...(nota ? { nota: nota.slice(0, 300) } : {}) });
	x.atualizadoEm = t.agora;
}

/** Tira uma unidade do estoque (e reserva um código, se a entrega é por código). */
function tirarDoEstoque(r: Recompensa, x: Resgate, t: Transacao) {
	if (r.estoque !== null) r.estoque = Math.max(0, r.estoque - 1);
	if (r.entrega.tipo === 'codigo') {
		const codigo = r.entrega.codigos.shift();
		if (!codigo) throw new ErroDosPontos('acabaram os códigos dessa recompensa', 'estoque');
		x.entrega = { ...x.entrega, codigo };
	}
	r.resgatados++;
	r.atualizadaEm = t.agora;
}

function novoResgate(t: Transacao, guildId: string, userId: string, r: Recompensa, custo: number, origem: Resgate['origem'], pai?: string): Resgate {
	const numero = ++t.e.contadores.resgate;
	const x: Resgate = {
		id: idDoResgate(numero),
		numero,
		guildId,
		userId,
		recompensaId: r.id,
		nome: r.nome,
		custo,
		modo: r.modo,
		status: r.modo === 'manual' ? 'pendente' : 'processando',
		criadoEm: t.agora,
		atualizadoEm: t.agora,
		canalId: null,
		mensagemId: null,
		privado: null,
		entrega: null,
		historico: [],
		origem,
		...(pai ? { pai } : {}),
	};
	t.e.resgates[x.id] = x;
	return x;
}

/**
 * A entrega que dá para fazer na hora (sem esperar o Discord): código, roleta e "nada a entregar".
 * Devolve os resgates que ainda precisam de algo fora da transação (dar um cargo, abrir o tópico
 * de um prêmio manual).
 */
export function entregarNaTransacao(t: Transacao, x: Resgate, r: Recompensa, quem: QuemResgata, por: string | null): Resgate[] {
	const e = r.entrega;
	switch (e.tipo) {
		case 'codigo': {
			if (!x.entrega?.codigo) {
				const codigo = e.codigos.shift();
				if (!codigo) throw new ErroDosPontos('acabaram os códigos dessa recompensa', 'estoque');
				x.entrega = { ...x.entrega, codigo };
			}
			x.status = 'entregue';
			passo(x, t, por, 'entregou o código');
			return [];
		}
		case 'cargo': {
			if (!e.cargoId) throw new ErroDosPontos('falta escolher o cargo dessa recompensa', 'entrega');
			x.entrega = { ...x.entrega, cargoId: e.cargoId };
			x.status = 'processando';
			passo(x, t, por, 'dando o cargo');
			return [x];
		}
		case 'roleta': {
			const todas = lojaNaTransacao(t, x.guildId).recompensas;
			const premio = sortear(premiosQueValem(e.premios, todas));
			if (!premio) throw new ErroDosPontos('nenhum prêmio da roleta está disponível agora', 'entrega');
			if (premio.pontos !== null) {
				t.creditar(x.userId, premio.pontos, 'roleta', { ref: x.id, nota: `Prêmio da roleta: ${premio.nome}` });
				x.entrega = { ...x.entrega, premio: premio.nome, pontos: premio.pontos };
				x.status = 'entregue';
				passo(x, t, por, 'girou a roleta', `Prêmio: ${premio.nome}`);
				return [];
			}
			const alvo = recompensaNaTransacao(t, x.guildId, premio.recompensaId!);
			const filho = novoResgate(t, x.guildId, x.userId, alvo, 0, 'roleta', x.id);
			tirarDoEstoque(alvo, filho, t);
			passo(filho, t, null, 'ganhou na roleta', `Giro ${x.id}`);
			x.entrega = { ...x.entrega, premio: alvo.nome };
			x.status = 'entregue';
			passo(x, t, por, 'girou a roleta', `Prêmio: ${alvo.nome} (${filho.id})`);
			if (alvo.modo === 'manual') return [filho];
			return entregarNaTransacao(t, filho, alvo, quem, null);
		}
		case 'nenhuma': {
			x.status = 'aprovado';
			passo(x, t, por, 'aprovou');
			return [];
		}
	}
}

/**
 * Passo 1 de um resgate na loja: confere, desconta e registra, tudo ou nada. `nonce` vem do botão
 * de confirmar: o mesmo clique nunca resgata duas vezes.
 */
export function reservarResgate(t: Transacao, guildId: string, quem: QuemResgata, recompensaId: string, nonce: string): { principal: Resgate; seguir: Resgate[] } {
	if (!t.usar(`clique:${nonce}`)) throw new ErroDosPontos('esse resgate já foi feito (o botão foi clicado duas vezes)', 'repetido');
	const loja = lojaNaTransacao(t, guildId);
	const r = recompensaNaTransacao(t, guildId, recompensaId);
	conferirResgate(t, guildId, quem, r, loja.recompensas);
	const x = novoResgate(t, guildId, quem.userId, r, r.custo, 'loja');
	passo(x, t, quem.userId, 'pediu');
	t.debitar(quem.userId, r.custo, 'resgate', { ref: x.id, nota: r.nome });
	tirarDoEstoque(r, x, t);
	if (r.modo === 'manual') return { principal: x, seguir: [x] };
	return { principal: x, seguir: entregarNaTransacao(t, x, r, quem, null) };
}

/**
 * Desfaz um resgate: os pontos voltam, a unidade volta ao estoque (e o código reservado, se não foi
 * entregue). Um prêmio da roleta que não deu certo devolve o giro.
 */
export function devolver(t: Transacao, id: string, status: 'recusado' | 'falhou', por: string | null, nota: string | null): Resgate {
	const x = t.e.resgates[id];
	if (!x) throw new ErroDosPontos('esse resgate não existe', 'invalido');
	if (!ABERTOS.includes(x.status)) throw new ErroDosPontos(`esse resgate já está ${NOMES_DOS_STATUS[x.status]}`, 'status');
	if (x.custo > 0 && t.usar(`devolucao:${x.id}`)) {
		t.creditar(x.userId, x.custo, 'devolucao', { ref: x.id, por, nota: status === 'recusado' ? 'Resgate recusado pela equipe' : 'Resgate não entregue' });
	}
	const r = lojaNaTransacao(t, x.guildId).recompensas.find((y) => y.id === x.recompensaId);
	if (r) {
		if (r.estoque !== null) r.estoque++;
		const codigo = x.entrega?.codigo;
		if (codigo && r.entrega.tipo === 'codigo' && !r.entrega.codigos.includes(codigo)) r.entrega.codigos.unshift(codigo);
		r.resgatados = Math.max(0, r.resgatados - 1);
		r.atualizadaEm = t.agora;
	}
	if (x.entrega?.codigo) x.entrega = { ...x.entrega, codigo: undefined };
	x.status = status;
	passo(x, t, por, status === 'recusado' ? 'recusou' : 'falhou', nota ?? undefined);
	// Prêmio da roleta que falhou: o giro volta (os pontos dele)
	const pai = x.pai ? t.e.resgates[x.pai] : undefined;
	if (pai && pai.custo > 0 && t.usar(`devolucao:${pai.id}`)) {
		t.creditar(pai.userId, pai.custo, 'devolucao', { ref: pai.id, por, nota: `O prêmio da roleta (${x.id}) não foi entregue` });
		pai.status = 'falhou';
		passo(pai, t, por, 'falhou', `O prêmio ${x.id} não foi entregue: o giro voltou`);
	}
	return x;
}

// ---------- Passo 2: o que precisa do Discord ----------

const motivoDe = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

/** Se o Discord ficar sem responder por esse tempo, desisto da entrega e os pontos voltam. */
const DESISTIR_DA_ENTREGA = 86_400_000;
/** Resgates que esperam o Discord voltar (ao ligar o bot, `recuperarResgates` olha todos de novo). */
const esperando = new Map<string, { ate: number; vezes: number }>();

/** O Discord falhou agora: marca a próxima tentativa. */
function tentarMaisTarde(id: string) {
	const vezes = (esperando.get(id)?.vezes ?? 0) + 1;
	esperando.set(id, { vezes, ate: Date.now() + esperaDaTentativa(vezes) });
}

/**
 * Dá o cargo de um resgate (e agenda a saída, se for temporário). Se não der, os pontos voltam. Se o
 * Discord só não respondeu agora, o resgate continua "em entrega" e tento de novo sozinho.
 */
export async function darCargo(guild: Guild, id: string): Promise<void> {
	const x = pontos().resgates[id];
	if (!x || x.status !== 'processando' || !x.entrega?.cargoId) return;
	const cargoId = x.entrega.cargoId;
	const r = lojaDe(guild.id).recompensas.find((y) => y.id === x.recompensaId);
	const horas = r?.entrega.tipo === 'cargo' ? r.entrega.horas : null;
	try {
		const cargo = guild.roles.cache.get(cargoId);
		const problema = problemaDoCargoDeMembro(guild, cargo);
		if (problema) throw new Error(problema.tipo === 'perigoso' ? 'o cargo tem permissões de moderação' : explicarProblemaDoCargo(problema, cargo ? `@${cargo.name}` : 'o cargo'));
		const membro = await buscarMembro(guild, x.userId);
		if (!membro) throw new Error('a pessoa não está mais no servidor');
		if (!membro.roles.cache.has(cargoId)) await membro.roles.add(cargoId, `Kiro Points: resgate ${id}`);
		esperando.delete(id);
		transacao((t) => {
			const y = t.e.resgates[id];
			if (!y || y.status !== 'processando') return t.descartar();
			let expiraEm: number | undefined;
			if (horas) {
				const atual = t.e.cargosTemporarios.find((c) => c.guildId === guild.id && c.userId === y.userId && c.cargoId === cargoId);
				expiraEm = Math.max(atual?.expiraEm ?? 0, t.agora) + horas * 3_600_000;
				if (atual) {
					atual.expiraEm = expiraEm;
					atual.resgateId = id;
				} else t.e.cargosTemporarios.push({ guildId: guild.id, userId: y.userId, cargoId, expiraEm, resgateId: id });
			}
			y.entrega = { ...y.entrega, cargoId, ...(expiraEm ? { expiraEm } : {}) };
			y.status = 'entregue';
			passo(y, t, null, 'deu o cargo');
		});
	} catch (e) {
		const motivo = motivoDe(e);
		if (falhaPassageira(e) && Date.now() - x.criadoEm < DESISTIR_DA_ENTREGA) {
			tentarMaisTarde(id);
			console.warn(`⚠️ Kiro Points: o Discord não respondeu na entrega do resgate ${id} (${motivo}); tento de novo.`);
			return;
		}
		esperando.delete(id);
		console.warn(`⚠️ Kiro Points: não consegui entregar o resgate ${id} (${motivo}); os pontos voltaram.`);
		try {
			transacao((t) => {
				devolver(t, id, 'falhou', null, `Não consegui dar o cargo: ${motivo}`);
			});
		} catch {
			/* já mudou */
		}
	}
}

/** Membros da equipe (com os cargos do bot) para entrar no tópico. */
let membrosCarregadosEm = new Map<string, number>();
async function equipeDoServidor(guild: Guild, cargos: string[]): Promise<string[]> {
	if (estadoDoBot.intentMembros && Date.now() - (membrosCarregadosEm.get(guild.id) ?? 0) > RECARREGAR_MEMBROS_A_CADA) {
		membrosCarregadosEm.set(guild.id, Date.now());
		await guild.members.fetch({ time: 10_000 }).catch(() => null);
	}
	const ids = new Set<string>();
	for (const id of cargos) {
		for (const m of guild.roles.cache.get(id)?.members.values() ?? []) {
			if (!m.user.bot) ids.add(m.id);
			if (ids.size >= MAX_EQUIPE_NO_TOPICO) break;
		}
	}
	return [...ids].slice(0, MAX_EQUIPE_NO_TOPICO);
}

/** Os cargos da equipe que atendem os resgates. */
export function cargosDaEquipe(guildId: string): string[] {
	const loja = lojaDe(guildId);
	return [...new Set([...cargosDeAdmin(guildId), ...(loja.incluirSuporte ? cargosDeSuporte(guildId) : [])])];
}

/** Quem pode aprovar, recusar e entregar resgates. */
export function ehEquipe(m: GuildMember): boolean {
	return ehAdminDoBot(m) || podeUsar(m, 'pontos') || (lojaDe(m.guild.id).incluirSuporte && ehSuporte(m));
}

const PERMISSOES_DO_TOPICO = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.CreatePrivateThreads,
	PermissionFlagsBits.SendMessagesInThreads,
] as const;

/** Onde abro os atendimentos dos resgates manuais: o canal escolhido, ou o canal da loja. */
export function canalDosResgates(guild: Guild): TextChannel | null {
	const loja = lojaDe(guild.id);
	for (const id of [loja.canalResgatesId, loja.canalId]) {
		const c = canalDeTexto(guild, id);
		if (c?.type === ChannelType.GuildText) return c;
	}
	return null;
}

/** O que impede tópicos privados no canal (null = dá). */
export function problemaDoTopico(guild: Guild): string | null {
	const canal = canalDosResgates(guild);
	if (!canal) return 'escolha um canal de texto para a loja ou para os resgates (canais de anúncios não têm tópicos privados)';
	const eu = guild.members.me;
	const faltam = eu ? PERMISSOES_DO_TOPICO.filter((p) => !canal.permissionsFor(eu).has(p)) : PERMISSOES_DO_TOPICO;
	if (faltam.length) return `me falta a permissão de criar tópicos privados em ${canal}`;
	return null;
}

async function criarTopico(canal: TextChannel, x: Resgate, equipe: string[]): Promise<ThreadChannel> {
	const topico = await canal.threads.create({
		name: `${x.id} · ${x.nome}`.slice(0, 100),
		type: ChannelType.PrivateThread,
		invitable: false,
		autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
		reason: `Kiro Points: resgate ${x.id}`,
	});
	await topico.members.add(x.userId).catch(() => {});
	for (const id of equipe) await topico.members.add(id).catch(() => {});
	return topico;
}

async function criarCanalPrivado(guild: Guild, x: Resgate, cargos: string[]): Promise<TextChannel> {
	const eu = guild.members.me;
	if (!eu?.permissions.has(PermissionFlagsBits.ManageChannels)) throw new Error('me falta a permissão Gerenciar canais');
	const ver = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles];
	// O tipo vai explícito: sem ele o discord.js só aceita quem está no cache (e depois de reiniciar o cliente pode não estar)
	const permissoes: OverwriteResolvable[] = [
		{ id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
		{ id: eu.id, type: OverwriteType.Member, allow: [...ver, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.EmbedLinks] },
		{ id: x.userId, type: OverwriteType.Member, allow: ver },
		...cargos.filter((id) => guild.roles.cache.has(id)).map((id) => ({ id, type: OverwriteType.Role, allow: ver })),
	];
	const base = canalDosResgates(guild) ?? canalDeTexto(guild, lojaDe(guild.id).canalId);
	return guild.channels.create({
		name: `resgate-${x.id.toLowerCase()}`,
		type: ChannelType.GuildText,
		parent: base?.parentId ?? null,
		permissionOverwrites: permissoes,
		reason: `Kiro Points: resgate ${x.id}`,
	});
}

/** A mensagem da equipe no atendimento do resgate (com os botões). */
export function mensagemDaEquipe(guild: Guild, x: Resgate, cargos: string[], cor: number | null) {
	const s = (ms: number) => Math.floor(ms / 1000);
	const linhas = [
		`## ${icone('presente')} Resgate manual · ${x.id}`,
		`${icone('usuario')} **Cliente:** <@${x.userId}> · \`${x.userId}\``,
		`${icone('presente')} **Recompensa:** ${trecho(x.nome, 80)}`,
		`${icone('moedas')} **Custo:** ${x.custo ? `${formatarPontos(x.custo)} (já descontados do saldo)` : 'prêmio da roleta'}`,
		`${icone('calendario')} **Pedido em:** <t:${s(x.criadoEm)}:f>`,
		`${icone('tag')} **ID do pedido:** \`${x.id}\``,
		`${icone(ICONES_DOS_STATUS[x.status])} **Status:** ${NOMES_DOS_STATUS[x.status].charAt(0).toUpperCase()}${NOMES_DOS_STATUS[x.status].slice(1)}`,
	];
	const itens: ItemDoContainer[] = [];
	if (cargos.length && ABERTOS.includes(x.status)) itens.push(texto(cargos.map((id) => `<@&${id}>`).join(' ')));
	itens.push(texto(linhas.join('\n')));
	const passos = x.historico.filter((p) => p.por && p.acao !== 'pediu');
	if (passos.length) {
		itens.push(
			texto(
				passos
					.slice(-6)
					.map((p) => `-# <t:${s(p.em)}:t> <@${p.por}> ${p.acao}${p.nota ? `: ${trecho(p.nota, 120)}` : ''}`)
					.join('\n'),
			),
		);
	}
	if (x.status === 'entregue') {
		const entregue: string[] = [];
		if (x.entrega?.codigo) entregue.push(`${icone('chave')} **Código:** ||${x.entrega.codigo}||`);
		if (x.entrega?.cargoId) entregue.push(`${icone('cargo')} **Cargo:** <@&${x.entrega.cargoId}>${x.entrega.expiraEm ? ` até <t:${s(x.entrega.expiraEm)}:f>` : ''}`);
		if (x.entrega?.premio) entregue.push(`${icone('dado')} **Prêmio:** ${trecho(x.entrega.premio, 80)}`);
		if (entregue.length) itens.push(texto(entregue.join('\n')));
	}
	const aberto = x.status === 'pendente' || x.status === 'aprovado';
	itens.push(
		separador(),
		linha(
			botao(`${KPR}:aprovar:${x.id}`, 'Aprovar resgate', { estilo: ButtonStyle.Success, emoji: icone('sucesso'), desativado: x.status !== 'pendente' }),
			botao(`${KPR}:recusar:${x.id}`, 'Recusar resgate', { estilo: ButtonStyle.Danger, emoji: icone('fechar'), desativado: !aberto }),
			botao(`${KPR}:entregue:${x.id}`, 'Marcar como entregue', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: !aberto }),
		),
		texto(`-# ${icone('info')} Recusar devolve os pontos ao cliente na hora. ${guild.name ? `Servidor: ${trecho(guild.name, 40)}.` : ''}`),
	);
	return {
		components: [container(itens, cor)],
		flags: MessageFlags.IsComponentsV2 as const,
		// Só o cliente e os cargos da equipe são mencionados (nada de @everyone ou outros cargos)
		allowedMentions: { parse: [] as never[], users: [x.userId], roles: cargos },
	};
}

type LugarDoAtendimento = { canal: ThreadChannel | TextChannel; tipo: 'topico' | 'canal' };

/** O atendimento que já abri para esse resgate e ficou sem a mensagem (o Discord falhou no meio). Lança quando o Discord não respondeu. */
async function atendimentoAberto(guild: Guild, x: Resgate): Promise<LugarDoAtendimento | null> {
	if (!x.canalId) return null;
	const canal = await buscarCanal(guild, x.canalId);
	return canal && (canal.isThread() || canal.type === ChannelType.GuildText) ? { canal, tipo: x.privado ?? (canal.isThread() ? 'topico' : 'canal') } : null;
}

/** Falta abrir (ou terminar de abrir) o atendimento desse resgate? */
export const semAtendimento = (x: Resgate) => x.status === 'pendente' && !(x.canalId && x.mensagemId);

/**
 * Abre o atendimento privado de um resgate manual (tópico privado; se não der, um canal privado). O
 * lugar fica salvo assim que é criado: se a mensagem falhar, a próxima tentativa usa o mesmo.
 */
export async function abrirAtendimento(guild: Guild, id: string, cor: number | null): Promise<{ ok: boolean; motivo: string | null }> {
	const x = pontos().resgates[id];
	if (!x || !semAtendimento(x)) return { ok: !!x?.canalId, motivo: null };
	const cargos = cargosDaEquipe(guild.id).filter((c) => guild.roles.cache.has(c));
	const equipe = await equipeDoServidor(guild, cargos);
	let lugar: LugarDoAtendimento | null;
	try {
		lugar = await atendimentoAberto(guild, x);
	} catch (e) {
		// Não sei se ele ainda existe: abrir outro agora deixaria dois
		tentarMaisTarde(id);
		return { ok: false, motivo: motivoDe(e) };
	}
	const motivos: string[] = [];
	let passageira = false;
	if (!lugar) {
		const problema = problemaDoTopico(guild);
		if (problema) motivos.push(problema);
		else {
			try {
				lugar = { canal: await criarTopico(canalDosResgates(guild)!, x, equipe), tipo: 'topico' };
			} catch (e) {
				motivos.push(`tópico privado: ${motivoDe(e)}`);
				passageira = falhaPassageira(e);
			}
		}
	}
	if (!lugar) {
		try {
			lugar = { canal: await criarCanalPrivado(guild, x, cargos), tipo: 'canal' };
		} catch (e) {
			motivos.push(`canal privado: ${motivoDe(e)}`);
			passageira ||= falhaPassageira(e);
		}
	}
	if (lugar) {
		const { canal, tipo } = lugar;
		if (x.canalId !== canal.id) {
			transacao((t) => {
				const y = t.e.resgates[id];
				if (!y) return t.descartar();
				y.canalId = canal.id;
				y.mensagemId = null;
				y.privado = tipo;
				passo(y, t, null, tipo === 'topico' ? 'abriu o tópico privado' : 'abriu o canal privado');
			});
		}
		try {
			const msg = await mandar(canal, mensagemDaEquipe(guild, x, cargos, cor), { codigo: codigoDe('resgate', id, canal.id), vezes: 1 });
			transacao((t) => {
				const y = t.e.resgates[id];
				if (!y) return t.descartar();
				y.mensagemId = msg.id;
			});
			esperando.delete(id);
			return { ok: true, motivo: null };
		} catch (e) {
			motivos.push(`mensagem: ${motivoDe(e)}`);
			passageira = falhaPassageira(e);
		}
	}
	const motivo = motivos.join('; ');
	if (passageira) tentarMaisTarde(id);
	else esperando.delete(id);
	transacao((t) => {
		const y = t.e.resgates[id];
		if (!y || (y.historico.at(-1)?.acao === 'sem atendimento privado' && y.historico.at(-1)?.nota === motivo)) return t.descartar();
		passo(y, t, null, 'sem atendimento privado', motivo);
	});
	return { ok: false, motivo };
}

/** Atualiza a mensagem da equipe com o status de agora. */
export async function atualizarMensagemDaEquipe(guild: Guild, id: string, cor: number | null): Promise<void> {
	const x = pontos().resgates[id];
	if (!x?.canalId || !x.mensagemId) return;
	const canal = guild.channels.cache.get(x.canalId) ?? (await guild.channels.fetch(x.canalId).catch(() => null));
	if (!canal?.isTextBased()) return;
	const msg = await canal.messages.fetch(x.mensagemId).catch(() => null);
	const cargos = cargosDaEquipe(guild.id).filter((c) => guild.roles.cache.has(c));
	const nova = mensagemDaEquipe(guild, x, cargos, cor);
	await msg?.edit({ components: nova.components, allowedMentions: { parse: [] } }).catch(() => {});
}

/** Faz o que ficou para depois da transação: dar cargos e abrir os atendimentos. */
export async function seguirResgates(guild: Guild, lista: readonly Resgate[], cor: number | null): Promise<void> {
	for (const x of lista) {
		const agora = pontos().resgates[x.id];
		if (!agora) continue;
		if (agora.status === 'processando') await darCargo(guild, x.id);
		else if (agora.status === 'pendente' && agora.modo === 'manual') await abrirAtendimento(guild, x.id, cor);
	}
}

// ---------- Ações da equipe ----------

export type AcaoDaEquipe = 'aprovar' | 'entregue' | 'recusar';

/**
 * Aprova, marca como entregue ou recusa um resgate manual. Tudo numa transação: se duas pessoas
 * clicarem ao mesmo tempo, só a primeira vale (a outra recebe o status de agora).
 */
export async function agirNoResgate(guild: Guild, id: string, acao: AcaoDaEquipe, por: string, nota: string | null, cor: number | null): Promise<Resgate> {
	const antes = pontos().resgates[id];
	if (!antes || antes.guildId !== guild.id) throw new ErroDosPontos('esse resgate não existe', 'invalido');
	let seguir: Resgate[] = [];
	if (acao === 'recusar') {
		transacao((t) => {
			devolver(t, id, 'recusado', por, nota);
			t.auditar(guild.id, por, 'resgate_recusado', `${id} · ${antes.nome}${nota ? ` · motivo: ${nota}` : ''}`);
		});
	} else {
		// Os cargos da pessoa contam para o prêmio da roleta: sem resposta do Discord, melhor tentar de novo
		const membro = await buscarMembro(guild, antes.userId).catch(() => {
			throw new ErroDosPontos('o Discord não respondeu agora; tente de novo daqui a pouco', 'entrega');
		});
		const quem: QuemResgata = { userId: antes.userId, cargos: new Set(membro?.roles.cache.keys() ?? []) };
		transacao((t) => {
			const x = t.e.resgates[id];
			if (!x) throw new ErroDosPontos('esse resgate não existe', 'invalido');
			if (acao === 'aprovar' && x.status !== 'pendente') throw new ErroDosPontos(`esse resgate já está ${NOMES_DOS_STATUS[x.status]}`, 'status');
			if (acao === 'entregue' && x.status !== 'pendente' && x.status !== 'aprovado') throw new ErroDosPontos(`esse resgate já está ${NOMES_DOS_STATUS[x.status]}`, 'status');
			if (x.status === 'pendente') {
				const r = lojaNaTransacao(t, guild.id).recompensas.find((y) => y.id === x.recompensaId);
				passo(x, t, por, 'aprovou', r ? undefined : 'a recompensa foi apagada: entregue à mão');
				// Sem entrega configurada (ou recompensa apagada), a equipe entrega e marca como entregue
				if (r && r.entrega.tipo !== 'nenhuma') seguir = entregarNaTransacao(t, x, r, quem, por);
				else x.status = 'aprovado';
			}
			if (acao === 'entregue' && x.status === 'aprovado') {
				x.status = 'entregue';
				passo(x, t, por, 'marcou como entregue', nota ?? undefined);
			}
			t.auditar(guild.id, por, acao === 'aprovar' ? 'resgate_aprovado' : 'resgate_entregue', `${id} · ${x.nome}`);
		});
	}
	await seguirResgates(guild, seguir, cor);
	await atualizarMensagemDaEquipe(guild, id, cor);
	const depois = pontos().resgates[id]!;
	await avisarDoResgate(guild.client, guild, depois, cor);
	return depois;
}

// ---------- DMs ----------

/** A DM do cliente sobre o resgate (pedido, aprovado, entregue, recusado). */
export function dmDoResgate(guild: Guild, x: Resgate, saldo: number, cor: number | null) {
	const s = (ms: number) => Math.floor(ms / 1000);
	const titulo: Record<StatusDoResgate, string> = {
		processando: `${icone('ampulheta')} Entregando seu resgate`,
		pendente: `${icone('relogio')} Resgate enviado para a equipe`,
		aprovado: `${icone('check')} Resgate aprovado`,
		entregue: `${icone('sucesso')} Resgate entregue`,
		recusado: `${icone('fechar')} Resgate recusado`,
		falhou: `${icone('aviso')} Não consegui entregar seu resgate`,
	};
	const linhas = [`## ${titulo[x.status]} · ${x.id}`, `**${trecho(x.nome, 80)}**${x.custo ? ` por **${formatarPontos(x.custo)}**` : ' (prêmio da roleta)'} no servidor **${trecho(guild.name, 60)}**.`];
	if (x.status === 'pendente') {
		linhas.push(x.canalId ? `A equipe vai conferir em <#${x.canalId}>.` : 'A equipe vai conferir e falar com você.');
		if (x.custo) linhas.push(`-# Os pontos já saíram do saldo. Se o resgate for recusado, eles voltam sozinhos.`);
	}
	if (x.status === 'aprovado') linhas.push('A equipe aprovou e vai entregar em breve.');
	if (x.status === 'entregue') {
		if (x.entrega?.codigo) linhas.push(`${icone('chave')} **Seu código:** ||${x.entrega.codigo}||`);
		if (x.entrega?.cargoId) linhas.push(`${icone('cargo')} Você ganhou o cargo **${trecho(guild.roles.cache.get(x.entrega.cargoId)?.name ?? 'da recompensa', 60)}**${x.entrega.expiraEm ? ` até <t:${s(x.entrega.expiraEm)}:f>` : ''}.`);
		if (x.entrega?.premio) linhas.push(`${icone('dado')} A roleta deu: **${trecho(x.entrega.premio, 80)}**${x.entrega.pontos ? ' (já no seu saldo)' : ''}.`);
	}
	if (x.status === 'recusado' || x.status === 'falhou') {
		const nota = x.historico.at(-1)?.nota;
		if (nota) linhas.push(`**Motivo:** ${trecho(nota, 200)}`);
		if (x.custo) linhas.push(`${icone('restaurar')} Os **${formatarPontos(x.custo)}** voltaram para o seu saldo.`);
	}
	linhas.push(`${icone('moedas')} **Saldo:** ${formatarPontos(saldo)}`);
	return { components: [container([texto(linhas.join('\n'))], cor)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}

/** Avisa o cliente por DM (se a DM estiver fechada, segue sem avisar). */
export async function avisarDoResgate(client: Client, guild: Guild, x: Resgate, cor: number | null): Promise<boolean> {
	const saldo = pontos().carteiras[x.userId]?.saldo ?? 0;
	const dm = { ...dmDoResgate(guild, x, saldo, cor), ...umaVezSo() };
	return insistir(() => client.users.send(x.userId, dm), 1).then(
		() => true,
		() => false,
	);
}

// ---------- Botões da equipe (kpr:) ----------

export async function tratarBotaoDaEquipe(i: ButtonInteraction<'cached'> | ModalSubmitInteraction<'cached'>, cor: number | null): Promise<void> {
	const [, tipo, a, b] = i.customId.split(':');
	const acao = (tipo === 'm' ? a : tipo) as AcaoDaEquipe;
	const id = tipo === 'm' ? b : a;
	if (!ehEquipe(i.member)) {
		await i.reply({ content: `${icone('cadeado')} Só a equipe pode mexer nos resgates.`, flags: MessageFlags.Ephemeral });
		return;
	}
	if (i.isButton() && acao === 'recusar') {
		await i.showModal(
			new ModalBuilder()
				.setCustomId(`${KPR}:m:recusar:${id}`)
				.setTitle(`Recusar o resgate ${id}`.slice(0, 45))
				.addLabelComponents(rotulo('Motivo (o cliente recebe por DM)', 'Opcional. Os pontos voltam ao cliente na hora.').setTextInputComponent(campo('motivo', { longo: true, max: 300 }))),
		);
		return;
	}
	const nota = i.isModalSubmit() ? i.fields.getTextInputValue('motivo').trim() || null : null;
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	try {
		const x = await agirNoResgate(i.guild, id, acao, i.user.id, nota, cor);
		await i.editReply(`${icone(ICONES_DOS_STATUS[x.status])} Resgate **${x.id}**: ${NOMES_DOS_STATUS[x.status]}.`);
	} catch (e) {
		const msg = e instanceof ErroDosPontos ? e.message : 'não consegui mudar o resgate agora';
		await i.editReply(`${icone('aviso')} ${msg[0].toUpperCase()}${msg.slice(1)}.`);
	}
}

// ---------- Recuperação ----------

/** Termina a entrega (ou abre o atendimento) de um resgate parado, e conta para o cliente se ele andou. */
async function retomar(client: Client<true>, x: Resgate): Promise<void> {
	const guild = servidorPronto(client, x.guildId);
	if (!guild) return;
	const { cor } = lojaDe(guild.id);
	try {
		if (x.status === 'processando') {
			await darCargo(guild, x.id);
			const depois = pontos().resgates[x.id];
			if (depois && depois.status !== 'processando') await avisarDoResgate(client, guild, depois, cor);
		} else if (semAtendimento(x)) await abrirAtendimento(guild, x.id, cor);
	} catch (e) {
		console.warn(`⚠️ Kiro Points: não consegui recuperar o resgate ${x.id}:`, motivoDe(e));
	}
}

/** Ao ligar o bot: termina as entregas que pararam no meio e reabre atendimentos que não abriram. */
export async function recuperarResgates(client: Client<true>): Promise<void> {
	for (const x of Object.values(pontos().resgates)) {
		if (ABERTOS.includes(x.status) && !esperando.has(x.id)) await retomar(client, x);
	}
}

/** De minuto em minuto: tenta de novo o que parou porque o Discord não respondeu. */
export async function retomarResgates(client: Client<true>, agora = Date.now()): Promise<void> {
	for (const [id, { ate }] of [...esperando]) {
		if (ate > agora) continue;
		const x = pontos().resgates[id];
		if (!x || !ABERTOS.includes(x.status) || (x.status !== 'processando' && !semAtendimento(x))) esperando.delete(id);
		else await retomar(client, x);
	}
}

/** Fora do servidor, guardo a retirada do cargo por esse tempo (o bot pode voltar). */
const ESPERAR_O_SERVIDOR = 30 * 86_400_000;

/** Consigo mexer nesse cargo? Olho só o que já sei, sem pedir nada ao Discord. */
function alcancoOCargo(guild: Guild, cargo: Role): boolean {
	const eu = guild.members.me;
	return !!eu?.permissions.has(PermissionFlagsBits.ManageRoles) && !cargo.managed && eu.roles.highest.comparePositionTo(cargo) > 0;
}

/** Os cargos temporários vencidos que não consigo tirar (o painel avisa o que falta). */
export function cargosParados(guild: Guild, agora = Date.now()): { cargoId: string; pessoas: number }[] {
	const conta = new Map<string, number>();
	for (const c of pontos().cargosTemporarios) {
		const cargo = c.guildId === guild.id && c.expiraEm <= agora ? guild.roles.cache.get(c.cargoId) : undefined;
		if (cargo && !alcancoOCargo(guild, cargo)) conta.set(c.cargoId, (conta.get(c.cargoId) ?? 0) + 1);
	}
	return [...conta].map(([cargoId, pessoas]) => ({ cargoId, pessoas }));
}

/**
 * Cargos temporários vencidos saem (de minuto em minuto). Só esqueço o cargo quando ele saiu mesmo (ou
 * a pessoa saiu, ou o cargo foi apagado): sem permissão ou sem resposta do Discord, tento de novo.
 */
export async function tirarCargosVencidos(client: Client<true>): Promise<number> {
	const agora = Date.now();
	const vencidos = pontos().cargosTemporarios.filter((c) => c.expiraEm <= agora);
	let tirados = 0;
	for (const c of vencidos) {
		// Com o servidor fora do ar, o cargo pareceria apagado
		const guild = servidorPronto(client, c.guildId);
		if (!guild) {
			if (agora - c.expiraEm <= ESPERAR_O_SERVIDOR) continue;
		} else {
			const cargo = guild.roles.cache.get(c.cargoId);
			if (cargo) {
				if (!alcancoOCargo(guild, cargo)) continue;
				try {
					const membro = await buscarMembro(guild, c.userId);
					if (membro?.roles.cache.has(c.cargoId)) {
						await membro.roles.remove(c.cargoId, `Kiro Points: o cargo do resgate ${c.resgateId} venceu`);
						tirados++;
					}
				} catch {
					continue;
				}
			}
		}
		transacao((t) => {
			const antes = t.e.cargosTemporarios.length;
			t.e.cargosTemporarios = t.e.cargosTemporarios.filter((y) => !(y.guildId === c.guildId && y.userId === c.userId && y.cargoId === c.cargoId && y.expiraEm <= agora));
			if (t.e.cargosTemporarios.length === antes) t.descartar();
		});
	}
	return tirados;
}

/** Os resgates de alguém (mais novos primeiro). */
export function resgatesDe(userId: string, guildId?: string): Resgate[] {
	return Object.values(pontos().resgates)
		.filter((x) => x.userId === userId && (!guildId || x.guildId === guildId))
		.sort((a, b) => b.numero - a.numero);
}

export { disponivel };

// ---------- Testes ----------

export function _esquecerResgates() {
	membrosCarregadosEm = new Map();
	esperando.clear();
}
