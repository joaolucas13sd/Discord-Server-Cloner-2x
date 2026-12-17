import { createHash } from 'node:crypto';
import {
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	DiscordAPIError,
	MediaGalleryBuilder,
	MessageFlags,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	type Client,
	type Guild,
	type Message,
} from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { comTrava } from '../loja/produtos';
import { textoSeguro } from '../loja/regras-do-discord';
import { apagarMensagem } from '../util/discord';
import { botao, canalDeTexto, container, linha, lista, opcao, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { curto, dadosDaLoja, linkValido, type DadosDaLoja } from '../vendas/catalogo';
import { PADRAO_TEXTOS_DA_LOJA, configDosPontos, formatarPontos, lojaDe, lojaNaTransacao, pontos, transacao, type ConfigDosPontos, type LojaDoServidor, type Recompensa } from './banco';
import { KP } from './ids';
import { disponivel, estoqueDe } from './recompensas';

/** Kiro Points: a mensagem pública da loja (publicar, editar a mesma mensagem e manter atualizada). */

export const ID_KP = {
	/** Menu das recompensas na mensagem pública (abre o cartão numa resposta só sua). */
	menu: `${KP}:menu`,
	/** O mesmo menu dentro do /loja (troca a mensagem). */
	menuAqui: `${KP}:menu-aqui`,
	loja: `${KP}:loja`,
	saldo: `${KP}:saldo`,
	extrato: `${KP}:extrato`,
	ranking: `${KP}:ranking`,
	meus: `${KP}:meus`,
	atualizar: `${KP}:atualizar`,
	sim: `${KP}:sim`,
	nao: `${KP}:nao`,
} as const;

/** Recompensas listadas com estoque baixo ("últimas 3"). */
const ESTOQUE_BAIXO = 10;
/** Tamanho da descrição de cada recompensa na mensagem pública. */
const DESCRICAO_NA_LOJA = 110;
/** O Discord aceita 4.000 caracteres de texto por mensagem (guardo uma folga). */
export const LIMITE_DE_TEXTO = 3900;

export type NomeDoIcone = Parameters<typeof icone>[0];

export const iconeDaEntrega = (r: Pick<Recompensa, 'entrega'>): NomeDoIcone =>
	r.entrega.tipo === 'cargo' ? 'cargo' : r.entrega.tipo === 'codigo' ? 'chave' : r.entrega.tipo === 'roleta' ? 'dado' : 'presente';

/** "entrega na hora" ou "a equipe entrega". */
export const modoEmTexto = (r: Pick<Recompensa, 'modo'>) => (r.modo === 'automatico' ? 'entrega na hora' : 'a equipe entrega');

/** Preenche {loja} e {pontos} e passa pelas regras do Discord. */
export function preencher(modelo: string, padrao: string, loja: string, pontosPorCompra: number): string {
	const t = (modelo.trim() || padrao).replace(/\{loja\}/gi, loja).replace(/\{pontos\}/gi, formatarPontos(pontosPorCompra));
	return textoSeguro(t).texto;
}

/** As recompensas que aparecem na loja: ativas, configuradas e com estoque (até 25, o limite do menu). */
export const recompensasNaLoja = (loja: Pick<LojaDoServidor, 'recompensas'>): Recompensa[] => loja.recompensas.filter((r) => disponivel(r, loja.recompensas)).slice(0, 25);

/** O link da mensagem da loja publicada (para as DMs). */
export function linkDaLoja(guildId?: string): string | null {
	const lojas = Object.entries(pontos().lojas).filter(([id, l]) => l.mensagem && (!guildId || id === guildId));
	const [id, l] = lojas[0] ?? [];
	return id && l?.mensagem ? `https://discord.com/channels/${id}/${l.mensagem.canalId}/${l.mensagem.mensagemId}` : null;
}

function linhaDaRecompensa(r: Recompensa, tamanhoDaDescricao = DESCRICAO_NA_LOJA): string {
	const estoque = estoqueDe(r);
	const baixo = estoque !== null && estoque <= ESTOQUE_BAIXO ? ` · ${estoque === 1 ? 'última unidade' : `últimas ${estoque}`}` : '';
	const descricao = r.descricao && tamanhoDaDescricao > 0 ? `\n-# ${trecho(textoSeguro(r.descricao).texto, tamanhoDaDescricao)}` : '';
	return `${icone(iconeDaEntrega(r))} **${trecho(textoSeguro(r.nome).texto || 'Recompensa', 80)}** — ${formatarPontos(r.custo)}${baixo}${descricao}`;
}

/**
 * A lista das recompensas dentro do orçamento de caracteres (o Discord aceita 4.000 no total da
 * mensagem): primeiro encurta as descrições, depois tira; se ainda não couber, mostra as primeiras
 * e avisa que o menu tem todas.
 */
export function listaDeRecompensas(rs: Recompensa[], orcamento: number): string {
	const cabecalho = `### ${icone('presente')} Recompensas`;
	for (const tamanho of [DESCRICAO_NA_LOJA, 50, 0]) {
		const t = [cabecalho, ...rs.map((r) => linhaDaRecompensa(r, tamanho))].join('\n');
		if (t.length <= orcamento) return t;
	}
	const linhas = [cabecalho];
	let usado = cabecalho.length;
	for (const [n, r] of rs.entries()) {
		const l = linhaDaRecompensa(r, 0);
		const faltam = rs.length - n;
		const aviso = `-# … e mais ${faltam} ${faltam === 1 ? 'recompensa' : 'recompensas'} no menu abaixo.`;
		// Guarda espaço para o aviso, a não ser que esta seja a última e caiba
		const cabe = usado + 1 + l.length <= orcamento && (faltam === 1 || usado + 1 + l.length + 1 + aviso.length <= orcamento);
		if (!cabe) {
			linhas.push(aviso);
			break;
		}
		linhas.push(l);
		usado += 1 + l.length;
	}
	return linhas.join('\n');
}

/** As opções do menu de recompensas. */
export function opcoesDasRecompensas(rs: Recompensa[]) {
	return rs.map((r) =>
		opcao(r.id, curto(textoSeguro(r.nome).texto || 'Recompensa', 100), {
			emoji: icone(iconeDaEntrega(r)),
			descricao: `${formatarPontos(r.custo)} · ${modoEmTexto(r)}`,
		}),
	);
}

/** A mensagem pública da loja. */
export function mensagemDaLoja(loja: LojaDoServidor, d: DadosDaLoja, cfg: Pick<ConfigDosPontos, 'ativo' | 'pontosPorCompra'>, tema: number) {
	const titulo = trecho(preencher(loja.textos.titulo, PADRAO_TEXTOS_DA_LOJA.titulo, d.loja, cfg.pontosPorCompra), 150);
	const descricao = preencher(loja.textos.descricao, PADRAO_TEXTOS_DA_LOJA.descricao, d.loja, cfg.pontosPorCompra).slice(0, 500);
	const comoFunciona = preencher(loja.textos.comoFunciona, PADRAO_TEXTOS_DA_LOJA.comoFunciona, d.loja, cfg.pontosPorCompra).slice(0, 800);
	const rs = recompensasNaLoja(loja);
	const topo = `## ${icone('moedas')} ${titulo}${descricao ? `\n${descricao}` : ''}`;
	const como = `### ${icone('info')} Como funciona?\n${comoFunciona}`;
	const pausado = cfg.ativo ? null : `-# ${icone('pausar')} Os Kiro Points estão pausados: os resgates voltam logo.`;
	const rodape = `-# ${icone('relogio')} Os pontos entram sozinhos a cada compra aprovada no site, com a sua conta do Discord ligada.`;
	const orcamento = LIMITE_DE_TEXTO - [topo, como, pausado ?? '', rodape].reduce((n, t) => n + t.length, 0);
	const itens: ItemDoContainer[] = [];
	if (d.banner) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(d.banner!).setDescription(trecho(d.loja, 100))));
	itens.push(texto(topo), separador());
	if (rs.length) itens.push(texto(listaDeRecompensas(rs, orcamento)));
	else itens.push(texto(`${icone('info')} Nenhuma recompensa disponível agora. Volte mais tarde!`));
	itens.push(separador(), texto(como));
	if (pausado) itens.push(texto(pausado));
	itens.push(separador());
	if (rs.length) {
		itens.push(
			linha(
				lista(ID_KP.menu, ...opcoesDasRecompensas(rs))
					.setPlaceholder('Escolha uma recompensa para resgatar')
					.setDisabled(!cfg.ativo),
			),
		);
	}
	const botoes: ButtonBuilder[] = [
		botao(ID_KP.saldo, 'Meu saldo', { estilo: ButtonStyle.Success, emoji: icone('moedas') }),
		botao(`${ID_KP.extrato}:0`, 'Extrato', { emoji: icone('historico') }),
		botao(ID_KP.ranking, 'Ranking', { emoji: icone('trofeu') }),
		botao(`${ID_KP.meus}:0`, 'Meus resgates', { emoji: icone('pacote') }),
	];
	if (linkValido(d.site)) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(d.site).setLabel('Ver loja').setEmoji(icone('loja')));
	itens.push(linha(...botoes), texto(rodape));
	return { components: [container(itens, loja.cor ?? tema)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as never[] } };
}

/** A marca do conteúdo: só edito a mensagem quando ela muda. */
export const assinaturaDe = (m: { components: { toJSON(): unknown }[] }) =>
	createHash('sha1')
		.update(JSON.stringify(m.components.map((c) => c.toJSON())))
		.digest('hex');

const sumiu = (e: unknown) => e instanceof DiscordAPIError && (e.code === RESTJSONErrorCodes.UnknownMessage || e.code === RESTJSONErrorCodes.UnknownChannel);
const travar = <T>(guildId: string, fazer: () => Promise<T>) => comTrava(`kp:${guildId}`, fazer);

/** O que falta para publicar a loja (vazio = dá). */
export function pendenciasDaLoja(guild: Guild): string[] {
	const loja = lojaDe(guild.id);
	const canal = canalDeTexto(guild, loja.canalId);
	if (!canal) return ['escolher o canal da loja'];
	const eu = guild.members.me;
	const faltam: string[] = [];
	if (eu) {
		const p = canal.permissionsFor(eu);
		if (!p.has(PermissionFlagsBits.ViewChannel)) faltam.push(`me deixar ver ${canal}`);
		else if (!p.has(PermissionFlagsBits.SendMessages)) faltam.push(`me deixar mandar mensagens em ${canal}`);
	}
	return faltam;
}

export type ResultadoDaPublicacao = { ok: true; url: string; editada: boolean } | { ok: false; erro: string };

/**
 * Publica a loja no canal escolhido. Se ela já está lá, só edito a mesma mensagem; em outro canal
 * (ou com `novaMensagem`), posto de novo e apago a anterior.
 */
export function publicarLoja(guild: Guild, { novaMensagem = false } = {}): Promise<ResultadoDaPublicacao> {
	return travar(guild.id, async () => {
		const falta = pendenciasDaLoja(guild);
		if (falta.length) return { ok: false, erro: `falta ${falta.join(' e ')}` };
		const loja = lojaDe(guild.id);
		const canal = canalDeTexto(guild, loja.canalId)!;
		const m = mensagemDaLoja(loja, await dadosDaLoja(), configDosPontos(), corDoTema());
		const anterior = loja.mensagem;
		let msg: Message | null = null;
		let editada = false;
		try {
			if (anterior && anterior.canalId === canal.id && !novaMensagem) {
				try {
					msg = await canal.messages.edit(anterior.mensagemId, m);
					editada = true;
				} catch (e) {
					if (!sumiu(e)) throw e;
				}
			}
			if (!msg) {
				msg = await canal.send(m);
				if (anterior) await apagarMensagem(guild.client, anterior.canalId, anterior.mensagemId).catch(() => {});
			}
		} catch (e) {
			return { ok: false, erro: explicarErro(e) };
		}
		const nova = { canalId: canal.id, mensagemId: msg.id, em: editada && anterior ? anterior.em : Date.now(), assinatura: assinaturaDe(m) };
		transacao((t) => {
			lojaNaTransacao(t, guild.id).mensagem = nova;
		});
		return { ok: true, url: msg.url, editada };
	});
}

/** Tira a mensagem da loja do canal. */
export function tirarLoja(guild: Guild): Promise<boolean> {
	return travar(guild.id, async () => {
		const m = lojaDe(guild.id).mensagem;
		if (!m) return false;
		await apagarMensagem(guild.client, m.canalId, m.mensagemId).catch(() => {});
		transacao((t) => {
			lojaNaTransacao(t, guild.id).mensagem = null;
		});
		return true;
	});
}

/** Edita a mensagem da loja se o conteúdo mudou (estoque, recompensas, textos, pausa). */
export function atualizarLoja(guild: Guild): Promise<'igual' | 'editada' | 'sumiu' | 'sem_mensagem' | 'erro'> {
	return travar(guild.id, async () => {
		const loja = lojaDe(guild.id);
		const atual = loja.mensagem;
		if (!atual) return 'sem_mensagem';
		const m = mensagemDaLoja(loja, await dadosDaLoja(), configDosPontos(), corDoTema());
		const assinatura = assinaturaDe(m);
		if (assinatura === atual.assinatura) return 'igual';
		const canal = guild.channels.cache.get(atual.canalId);
		if (!canal || (canal.type !== ChannelType.GuildText && canal.type !== ChannelType.GuildAnnouncement)) {
			transacao((t) => {
				const l = lojaNaTransacao(t, guild.id);
				if (l.mensagem?.mensagemId === atual.mensagemId) l.mensagem = null;
				else t.descartar();
			});
			return 'sumiu';
		}
		try {
			await canal.messages.edit(atual.mensagemId, m);
		} catch (e) {
			if (!sumiu(e)) return 'erro';
			transacao((t) => {
				const l = lojaNaTransacao(t, guild.id);
				if (l.mensagem?.mensagemId === atual.mensagemId) l.mensagem = null;
				else t.descartar();
			});
			return 'sumiu';
		}
		transacao((t) => {
			const l = lojaNaTransacao(t, guild.id);
			if (l.mensagem?.mensagemId !== atual.mensagemId) return t.descartar();
			l.mensagem.assinatura = assinatura;
		});
		return 'editada';
	});
}

/** Atualiza a mensagem daqui a pouco (várias mudanças seguidas viram uma edição só). */
const agendadas = new Map<string, NodeJS.Timeout>();
export function agendarAtualizacaoDaLoja(guild: Guild, em = 3000) {
	clearTimeout(agendadas.get(guild.id));
	const t = setTimeout(() => {
		agendadas.delete(guild.id);
		void atualizarLoja(guild).catch((e) => console.warn('⚠️ Kiro Points: não consegui atualizar a loja:', explicarErro(e)));
	}, em);
	t.unref?.();
	agendadas.set(guild.id, t);
}

/** Atualiza as lojas de todos os servidores (ao ligar o bot e quando a configuração geral muda). */
export function atualizarTodasAsLojas(client: Client) {
	for (const guildId of Object.keys(pontos().lojas)) {
		const guild = client.guilds.cache.get(guildId);
		if (guild && lojaDe(guildId).mensagem) agendarAtualizacaoDaLoja(guild, 1500);
	}
}

export function _esquecerLoja() {
	for (const t of agendadas.values()) clearTimeout(t);
	agendadas.clear();
}
