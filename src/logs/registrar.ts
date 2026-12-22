import { MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type Guild, type MessageCreateOptions, type User } from 'discord.js';
import { icone } from '../emojis';
import { mandar } from '../util/discord';
import { canalDeTexto, container, encurtar, separador, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { acharEvento, eventoAtivo, situacaoDoEvento } from './dados';

/**
 * Manda os registros. Registrar nunca atrapalha o que está sendo registrado: não lança erro, não
 * segura quem chamou, e um canal com problema não para os outros (cada um tem a sua fila).
 */

export const COR_DO_LOG = { bom: 0x57f287, ruim: 0xed4245, atencao: 0xfee75c, neutro: 0x5865f2 } as const;

export interface Registro {
	/** Troca o título (sem isto, o nome do evento). */
	titulo?: string;
	/** Quem fez (o ID, ou `quemFez()`). null = o próprio bot. */
	por?: string | null;
	/** De quem é o registro: aparece com a foto. */
	pessoa?: User | null;
	/** O resto: [rótulo, valor]. O valor aceita menções e markdown; o que alguém escreveu passa por `escrito`. Linhas sem valor não aparecem. */
	linhas?: [rotulo: string, valor: string | number | null | undefined][];
	cor?: number;
}

/** Registros esperando num canal: passando disso, os novos são descartados (e contados). */
const MAX_NA_FILA = 50;
const filas = new Map<string, { esperando: number; descartados: number; ultimo: Promise<unknown> }>();
const falhas = new Map<string, { em: number; motivo: string; canalId: string }>();

/** O último registro que não chegou neste servidor (null = os últimos chegaram). */
export const falhaDosLogs = (guildId: string) => falhas.get(guildId) ?? null;

const quem = (guild: Guild, id: string) => {
	const usuario = guild.client.users?.cache?.get(id);
	return `<@${id}>${usuario ? ` (\`${usuario.username}\`)` : ''}`;
};

export const linhaDoLog = (rotulo: string, valor: string) => `${icone('seta')} **${rotulo}:** ${valor}`;

/** "ver a mensagem", com o link dela. */
export const verMensagem = (guildId: string, canalId: string, mensagemId: string) => `[ver a mensagem](https://discord.com/channels/${guildId}/${canalId}/${mensagemId})`;

/** Corta sem mexer no markdown nem nas quebras de linha. */
const cortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** Algo que uma pessoa escreveu (nome, título, comentário), numa linha e sem virar link nem formatação. */
export const escrito = (valor: string | null | undefined, max = 400): string => escapeMarkdown(encurtar(valor ?? '', max), { maskedLink: true });

function montar(guild: Guild, nomeDoModulo: string, titulo: string, r: Registro) {
	const linhas = [`### ${titulo}`, `-# Registros › ${nomeDoModulo}`];
	if (r.pessoa) linhas.push(linhaDoLog('Pessoa', `${r.pessoa} (\`${r.pessoa.username}\`)`));
	if (r.por !== undefined) linhas.push(linhaDoLog('Responsável', r.por ? quem(guild, r.por) : 'o próprio bot'));
	for (const [rotulo, valor] of r.linhas ?? []) if (valor !== null && valor !== undefined && valor !== '') linhas.push(linhaDoLog(rotulo, cortar(String(valor), 1000)));
	const corpo = texto(cortar(linhas.join('\n'), 3600));
	const topo = r.pessoa ? new SectionBuilder().addTextDisplayComponents(corpo).setThumbnailAccessory(new ThumbnailBuilder().setURL(r.pessoa.displayAvatarURL({ size: 256 }))) : corpo;
	const nomeDoBot = escapeMarkdown(guild.members.me?.displayName ?? guild.client.user.username);
	return {
		components: [container([topo, separador(), texto(`-# ${nomeDoBot} • <t:${Math.floor(Date.now() / 1000)}:f>`)], r.cor ?? COR_DO_LOG.neutro)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as never[] },
	};
}

/**
 * Manda uma mensagem já montada para o canal do evento (se ele estiver ligado). Devolve se chegou:
 * quase ninguém precisa esperar por isso.
 */
export async function mandarAoLog(guild: Guild, eventoId: string, mensagem: MessageCreateOptions, { teste = false, codigo }: { teste?: boolean; codigo?: string } = {}): Promise<boolean> {
	const achado = acharEvento(eventoId);
	if (!achado) {
		console.error(`Registros: o evento "${eventoId}" não foi declarado em nenhum dependencias.ts.`);
		return false;
	}
	const s = situacaoDoEvento(guild.id, achado.modulo, achado.evento);
	const canal = s.ligado || teste ? canalDeTexto(guild, s.canalId) : undefined;
	if (!canal) return false;
	const fila = filas.get(canal.id) ?? { esperando: 0, descartados: 0, ultimo: Promise.resolve() };
	filas.set(canal.id, fila);
	if (fila.esperando >= MAX_NA_FILA) {
		if (!fila.descartados++) console.warn(`Registros: fila cheia em #${canal.name} de "${guild.name}"; os novos não vão aparecer até ela andar.`);
		return false;
	}
	fila.esperando++;
	const envio = fila.ultimo.then(async () => {
		try {
			await mandar(canal, { ...mensagem, allowedMentions: { parse: [] } }, codigo ? { codigo } : {});
			falhas.delete(guild.id);
			return true;
		} catch (e) {
			const motivo = explicarErro(e);
			if (falhas.get(guild.id)?.motivo !== motivo) console.warn(`Registros: não consegui mandar em #${canal.name} de "${guild.name}": ${motivo}`);
			falhas.set(guild.id, { em: Date.now(), motivo, canalId: canal.id });
			return false;
		} finally {
			fila.esperando--;
			if (!fila.esperando) {
				if (fila.descartados) console.warn(`Registros: ${fila.descartados} não apareceram em #${canal.name} de "${guild.name}" (fila cheia).`);
				filas.delete(canal.id);
			}
		}
	});
	fila.ultimo = envio;
	return envio;
}

/** Esse evento seria mandado agora? (para não montar à toa um registro caro) */
export function registraEvento(guild: Guild, eventoId: string): boolean {
	const achado = acharEvento(eventoId);
	return !!achado && eventoAtivo(guild.id, achado.modulo, achado.evento);
}

/** Registra um evento declarado: `registrarEvento(guild, 'estoque.avisado', { por: i.user.id, linhas: [['Produto', nome]] })`. */
export async function registrarEvento(guild: Guild, eventoId: string, r: Registro = {}, opcoes: { teste?: boolean; codigo?: string } = {}): Promise<boolean> {
	try {
		const achado = acharEvento(eventoId);
		if (achado && !opcoes.teste && !registraEvento(guild, eventoId)) return false;
		const titulo = achado ? `${icone(achado.evento.emoji)} ${r.titulo ?? achado.evento.nome}` : '';
		return await mandarAoLog(guild, eventoId, montar(guild, achado?.modulo.nome ?? '', titulo, r), opcoes);
	} catch (e) {
		console.error(`Registros: não consegui registrar "${eventoId}":`, e);
		return false;
	}
}

/** Para os testes: espera as filas esvaziarem. */
export const _filasVazias = async () => {
	while (filas.size) await Promise.all([...filas.values()].map((f) => f.ultimo));
};
