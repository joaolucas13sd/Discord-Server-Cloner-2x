import { ButtonStyle, MessageFlags, type Client, type Guild } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { POR_QUE_PUBLICO, canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { formatarPreco } from '../loja/ereemby';
import { problemaDoCanal } from '../util/canais';
import { codigoDe, mandar, sumiu, servidorPronto, comVersaoSimples } from '../util/discord';
import { botao, canalDeTexto, container, emCodigo, linha, separador, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { SEM_MUDANCA, canaisDosPremios, ganhadorDo, premios, transacao, type CanalDosPremios, type Premio, type StatusDoPremio } from './banco';
import { ICONE_DO_PRODUTO, NOME_DO_PRODUTO, contatoEscondido, formatarValor, numeroDaChave, numeroDoPremio, type TipoDePremio } from './formatos';
import { ID_PRP } from './ids';
import { NOME_DO_STATUS, type Acontecimento } from './regras';

/** Os canais dos prêmios: o aviso de cada compra (que muda com o status) e os registros. */

export const segundos = (ms: number) => Math.floor(ms / 1000);
export const NOME_DO_CANAL: Record<CanalDosPremios, string> = {
	robux: 'Logs de Roleta Robux',
	pix: 'Logs de Raspadinha Pix',
	pagamentos: 'Logs de pagamentos de prêmios',
	estoque: 'Logs de alterações no estoque',
};
export const CANAIS_DOS_PREMIOS: readonly CanalDosPremios[] = ['robux', 'pix', 'pagamentos', 'estoque'];
export const ICONE_DO_STATUS = { aguardando: 'ampulheta', processando: 'repetir', pago: 'sucesso', cancelado: 'fechar', analise: 'aviso' } as const;

/** O servidor que cuida dos prêmios, se eu ainda estou nele. */
export const servidorDosPremios = (client: Client<true>): Guild | null => servidorPronto(client, premios().guildId) ?? null;

/** O que impede de mandar num canal dos prêmios (null = nada). Canal que cliente vê não serve: tem dinheiro e dados de clientes. */
export function problemaDoCanalDePremios(guild: Guild, qual: CanalDosPremios): string | null {
	const id = canaisDosPremios(guild.id)[qual];
	const canal = canalDeTexto(guild, id);
	return problemaDoCanal(guild, id, { escolher: `escolher o canal ${NOME_DO_CANAL[qual]}` }) ?? (canal && canalPublico(guild, canal) ? POR_QUE_PUBLICO.replace('o nome e o WhatsApp do cliente', 'dados de clientes e de pagamento') : null);
}

/** Registra o que aconteceu, cada coisa no canal dela. Um canal aberto a clientes não recebe nada. */
export function registrar(guild: Guild | null, lista: readonly Acontecimento[]) {
	if (!guild) return;
	for (const a of lista) {
		const canal = canalDeTexto(guild, canaisDosPremios(guild.id)[a.canal]);
		if (canal && canalPublico(guild, canal)) continue;
		void registrarEvento(guild, `premios.${a.canal}`, { titulo: a.titulo, cor: COR_DO_LOG[a.tom], ...(a.por === undefined ? {} : { por: a.por }), linhas: a.linhas.map(([r, v]) => [r, v && escrito(v, 400)]) });
	}
}

/** Um problema da integração vai para o canal do produto (sem saber qual, para os dois). */
export const registrarFalha = (guild: Guild | null, motivo: string, tipo?: TipoDePremio, extras: [string, string | null][] = []) =>
	registrar(guild, (tipo ? [tipo] : (['pix', 'robux'] as const)).map((canal) => ({ canal, titulo: 'Erro de integração', tom: 'ruim' as const, linhas: [['Motivo', motivo] as [string, string], ...extras] })));

// ---------- O aviso da compra ----------

/** Os dados do prêmio, com a chave Pix sempre escondida. */
export function camposDoPremio(p: Readonly<Premio>): string {
	const g = ganhadorDo(p);
	const linhas: [string, string][] = [
		['ID do pedido', p.pedidoId ? `\`${p.pedidoId}\`` : 'nenhuma compra encontrada'],
		['Cliente', g.nome ? escrito(g.nome, 80) : 'Não informado'],
		p.tipo === 'pix' ? ['Chave Pix informada', escrito(contatoEscondido(p.tipo, g.contato), 80)] : ['Usuário do Roblox', g.contato ? emCodigo(g.contato, 40) : escrito(contatoEscondido(p.tipo, g.contato), 80)],
		...(p.tipo === 'pix' || p.final ? ([['Chave premiada', p.chave === null ? (p.final ? `não cadastrada (final ${p.final})` : 'não identificada') : `${numeroDaChave(p.chave)} (final ${p.final})`]] as [string, string][]) : []),
		[p.tipo === 'pix' ? 'Valor do prêmio' : 'Prêmio', formatarValor(p.tipo, p.valor)],
		['Valor pago', p.pago === null ? 'não informado' : formatarPreco(p.pago)],
		['Data', `<t:${segundos(p.compradoEm)}:f>`],
		...(p.resgatadoEm ? ([['Resgatado na página', `<t:${segundos(p.resgatadoEm)}:f>`]] as [string, string][]) : []),
		[p.tipo === 'pix' ? 'Pagamento do prêmio' : 'Entrega', statusDo(p)],
	];
	return linhas.map(([r, v]) => `**${r}:** ${v}`).join('\n');
}

export function statusDo(p: Readonly<Premio>): string {
	const ultimo = [...p.historico].reverse().find((h) => h.para === p.status && h.de !== h.para);
	return `${icone(ICONE_DO_STATUS[p.status])} ${NOME_DO_STATUS[p.tipo][p.status]}${ultimo?.por ? ` · <@${ultimo.por}> <t:${segundos(ultimo.em)}:R>` : ''}`;
}

export const avisosDo = (p: Readonly<Premio>): string[] => [
	...(p.motivo ? [`${icone('aviso')} **Em análise:** ${escrito(p.motivo, 400)}`] : []),
	...(p.reembolsado ? [`${icone('aviso')} **A compra foi reembolsada na loja.**`] : []),
	...(p.tipo === 'pix' && ganhadorDo(p).outro ? [`${icone('aviso')} O cliente informou duas chaves Pix diferentes: confirme com ele qual vale.`] : []),
];

function mensagemDoPremio(p: Readonly<Premio>) {
	const avisos = avisosDo(p);
	return {
		components: [
			container(
				[
					texto(`## ${icone(ICONE_DO_PRODUTO[p.tipo])} ${NOME_DO_PRODUTO[p.tipo]} · ${numeroDoPremio(p.numero)}`),
					separador(),
					texto(camposDoPremio(p)),
					...(avisos.length ? [separador(), texto(avisos.join('\n'))] : []),
					linha(botao(`${ID_PRP.ver}:${p.numero}`, p.tipo === 'pix' ? 'Abrir pagamento' : 'Abrir entrega', { estilo: ButtonStyle.Primary, emoji: icone('olho') })),
				],
				corDoTema(),
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

/** O Discord recusou a mensagem completa: o prêmio aparece mesmo assim, e os dados ficam a um clique. */
const versaoSimples = (p: Readonly<Premio>): ReturnType<typeof mensagemDoPremio> => ({
	components: [
		container(
			[
				texto(`## ${NOME_DO_PRODUTO[p.tipo]} · ${numeroDoPremio(p.numero)}\n**${p.tipo === 'pix' ? 'Pagamento do prêmio' : 'Entrega'}:** ${NOME_DO_STATUS[p.tipo][p.status]}\n-# O Discord não aceitou a mensagem completa. Abra para ver os dados.`),
				linha(botao(`${ID_PRP.ver}:${p.numero}`, p.tipo === 'pix' ? 'Abrir pagamento' : 'Abrir entrega', { estilo: ButtonStyle.Primary })),
			],
			corDoTema(),
		),
	],
	flags: MessageFlags.IsComponentsV2,
	allowedMentions: { parse: [] },
});

const espera = { vezes: 0, proxima: 0 };
/** A espera depois da primeira falha (os testes encurtam). */
export const esperaDosPremios = { base: 15_000, maior: 10 * 60_000 };
let postando: Promise<void> | null = null;
let erroDosAvisos: { em: number; motivo: string } | null = null;
export const ultimoErroDosAvisos = () => erroDosAvisos;
export const porAvisar = () => premios().premios.filter((p) => p.aviso === 'novo' && p.avisarEm <= Date.now()).length;

/** Posta os avisos novos e atualiza os que mudaram, na ordem. Um aviso que falha espera e não segura o outro produto. */
export function postarPremios(guild: Guild): Promise<void> {
	postando ??= (async () => {
		if (Date.now() < espera.proxima) return;
		let motivo: string | null = null;
		const parados = new Set<TipoDePremio>();
		for (const { numero } of premios().premios.filter((p) => p.aviso !== 'ok' && p.avisarEm <= Date.now())) {
			const p = premios().premios.find((x) => x.numero === numero)!;
			if (parados.has(p.tipo)) continue;
			const falha = await postarUm(guild, p);
			if (!falha) continue;
			parados.add(p.tipo);
			motivo = falha;
		}
		espera.vezes = motivo ? espera.vezes + 1 : 0;
		espera.proxima = motivo ? Date.now() + Math.min(esperaDosPremios.maior, esperaDosPremios.base * 2 ** Math.min(espera.vezes - 1, 6)) : 0;
		if (motivo && motivo !== erroDosAvisos?.motivo) console.warn(`Prêmios: não consegui avisar no canal: ${motivo}`);
		erroDosAvisos = motivo ? { em: Date.now(), motivo } : null;
	})().finally(() => void (postando = null));
	return postando;
}

async function postarUm(guild: Guild, p: Readonly<Premio>): Promise<string | null> {
	const como = JSON.stringify([p.status, p.motivo, p.dados, p.historico.length, p.chave, p.pedidoId, p.reembolsado]);
	const feito = (mudanca: Partial<Premio>) =>
		transacao((e) => {
			const x = e.premios.find((y) => y.numero === p.numero);
			if (!x) return SEM_MUDANCA;
			// Mudou enquanto a mensagem saía: atualizo na próxima
			const agora = JSON.stringify([x.status, x.motivo, x.dados, x.historico.length, x.chave, x.pedidoId, x.reembolsado]);
			Object.assign(x, mudanca, { aviso: agora === como ? 'ok' : 'mudou' });
		});
	try {
		if (p.aviso === 'mudou' && p.mensagemId) {
			const canal = canalDeTexto(guild, p.canalId);
			if (canal) {
				if (canalPublico(guild, canal)) return problemaDoCanalDePremios(guild, p.tipo) ?? 'o canal do aviso ficou aberto para os clientes';
				try {
					const { mensagemId } = p;
					await comVersaoSimples(mensagemDoPremio(p), () => versaoSimples(p), (m) => canal.messages.edit(mensagemId, m));
				} catch (e) {
					// Apagaram o aviso: o prêmio continua no painel
					if (!sumiu(e)) throw e;
				}
			}
			feito({});
			return null;
		}
		const problema = problemaDoCanalDePremios(guild, p.tipo);
		if (problema) return problema;
		const canal = canalDeTexto(guild, canaisDosPremios(guild.id)[p.tipo])!;
		const m = await comVersaoSimples(mensagemDoPremio(p), () => versaoSimples(p), (x) => mandar(canal, x, { codigo: codigoDe('premio', p.numero, p.compradoEm, canal.id) }));
		feito({ mensagemId: m.id, canalId: canal.id });
		return null;
	} catch (e) {
		return explicarErro(e);
	}
}

/** Mudou o canal ou alguém pediu: tenta já. */
export function avisarJa(guild: Guild | null) {
	espera.proxima = 0;
	if (guild && premios().guildId === guild.id) void postarPremios(guild).catch((e) => console.error('Prêmios: erro ao avisar:', e instanceof Error ? e.message : String(e)));
}
export function _esquecerAvisos() {
	Object.assign(espera, { vezes: 0, proxima: 0 });
	erroDosAvisos = null;
}

export const temStatus = (t: string | undefined): t is StatusDoPremio => !!t && Object.hasOwn(NOME_DO_STATUS.pix, t);
