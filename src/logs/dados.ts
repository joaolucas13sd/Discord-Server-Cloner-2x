import type { Guild } from 'discord.js';
import { lerModulo, mudarModulo, verModulo } from '../armazenamento';
import { icone } from '../emojis';
import { moduloDeclarado, modulosDeclarados, soIds, type CanalDeclarado, type EventoDeclarado, type ModuloDeclarado } from '../registro/registro';
import { ENVIAR } from '../util/canais';

/**
 * Os registros (logs): o que cada módulo pode registrar vem do registro central; aqui fica só o que
 * a equipe escolheu. Para cada evento, vale o canal dele; sem isso, o do módulo; sem isso, o padrão.
 */

export const MODULO_LOGS = 'logs';

export interface ConfigLogs {
	/** Onde vai o que não tem um canal próprio. */
	canalId: string | null;
	/** Módulo → canal dos registros dele. */
	grupos: Record<string, string>;
	/** "<módulo>.<evento>" → o que mudou em relação ao padrão. */
	eventos: Record<string, { ligado?: boolean; canalId?: string }>;
}

const padraoLogs = (): ConfigLogs => ({ canalId: null, grupos: {}, eventos: {} });
export const lerLogs = (guildId: string) => lerModulo(guildId, MODULO_LOGS, padraoLogs);
const verLogs = (guildId: string): Readonly<ConfigLogs> => verModulo<ConfigLogs>(guildId, MODULO_LOGS) ?? padraoLogs();
const mudarLogs = (guildId: string, mudar: (c: ConfigLogs) => void) => mudarModulo(guildId, MODULO_LOGS, padraoLogs, mudar);

export const canalPadraoDosLogs = (guildId: string): string | null => verLogs(guildId).canalId;
export const canalDoGrupo = (guildId: string, m: ModuloDeclarado): string | null => (m.canalDosLogs ? m.canalDosLogs.ler(guildId) : (verLogs(guildId).grupos[m.id] ?? null));

/** O canal escolhido só para esse evento. */
export const canalSoDoEvento = (guildId: string, m: ModuloDeclarado, e: EventoDeclarado): string | null =>
	e.canal ? e.canal.ler(guildId) : (verLogs(guildId).eventos[`${m.id}.${e.id}`]?.canalId ?? null);

export interface SituacaoDoEvento {
	ligado: boolean;
	canalId: string | null;
	/** De onde vem o canal. */
	origem: 'evento' | 'modulo' | 'padrao' | null;
}

/** Esse evento está ligado? E para que canal ele vai? */
export function situacaoDoEvento(guildId: string, m: ModuloDeclarado, e: EventoDeclarado): SituacaoDoEvento {
	const escolha = verLogs(guildId).eventos[`${m.id}.${e.id}`];
	const proprio = canalSoDoEvento(guildId, m, e);
	const ligado = escolha?.ligado ?? (e.canal ? !!proprio : !e.desligado);
	if (proprio) return { ligado, canalId: proprio, origem: 'evento' };
	const doGrupo = canalDoGrupo(guildId, m);
	if (doGrupo) return { ligado, canalId: doGrupo, origem: 'modulo' };
	const padrao = canalPadraoDosLogs(guildId);
	return { ligado, canalId: padrao, origem: padrao ? 'padrao' : null };
}

/** Esse evento é mandado para algum canal agora? */
export function eventoAtivo(guildId: string, m: ModuloDeclarado, e: EventoDeclarado): boolean {
	const s = situacaoDoEvento(guildId, m, e);
	return s.ligado && !!s.canalId;
}

/** Acha "<módulo>.<evento>" no registro. */
export function acharEvento(id: string): { modulo: ModuloDeclarado; evento: EventoDeclarado } | null {
	const [moduloId, eventoId] = id.split('.');
	const modulo = moduloDeclarado(moduloId);
	const evento = modulo?.logs?.find((e) => e.id === eventoId);
	return modulo && evento ? { modulo, evento } : null;
}

// ---------- Mudar ----------

/** Faz a mudança e avisa os eventos que passaram a ser registrados com ela. */
function mudando(guild: Guild, mudar: () => void) {
	const preparam = () => modulosDeclarados().flatMap((m) => (m.logs ?? []).filter((e) => e.aoLigar && eventoAtivo(guild.id, m, e)));
	const antes = preparam();
	mudar();
	for (const e of preparam()) if (!antes.includes(e)) e.aoLigar!(guild);
}

export const definirCanalPadrao = (guild: Guild, id: string | null) => mudando(guild, () => mudarLogs(guild.id, (c) => (c.canalId = id)));

export const definirCanalDoGrupo = (guild: Guild, m: ModuloDeclarado, id: string | null) =>
	mudando(guild, () => {
		if (m.canalDosLogs) return m.canalDosLogs.salvar(guild, id);
		mudarLogs(guild.id, (c) => {
			if (id) c.grupos[m.id] = id;
			else delete c.grupos[m.id];
		});
	});

export const definirCanalDoEvento = (guild: Guild, m: ModuloDeclarado, e: EventoDeclarado, id: string | null) =>
	mudando(guild, () => {
		const chave = `${m.id}.${e.id}`;
		if (e.canal) {
			e.canal.salvar(guild, id);
			// Escolher o canal liga e tirar desliga: o que foi escolhido antes à mão não vale mais
			if (verLogs(guild.id).eventos[chave]) mudarLogs(guild.id, (c) => delete c.eventos[chave]);
			return;
		}
		mudarLogs(guild.id, (c) => {
			const { canalId: _, ...resto } = c.eventos[chave] ?? {};
			c.eventos[chave] = id ? { ...resto, canalId: id } : resto;
		});
	});

/** Liga ou desliga eventos de um módulo de uma vez (só guarda o que mudou). */
export function definirLigados(guild: Guild, m: ModuloDeclarado, ligados: readonly string[]) {
	const mudaram = (m.logs ?? []).filter((e) => situacaoDoEvento(guild.id, m, e).ligado !== ligados.includes(e.id));
	if (!mudaram.length) return;
	mudando(guild, () =>
		mudarLogs(guild.id, (c) => {
			for (const e of mudaram) c.eventos[`${m.id}.${e.id}`] = { ...c.eventos[`${m.id}.${e.id}`], ligado: ligados.includes(e.id) };
		}),
	);
}

// ---------- Nas telas de Canais ----------

/** Os canais de registro de um módulo, para aparecerem em Configurações → Canais sem cada módulo repetir isso. */
export function canaisDosLogs(guild: Guild, m: ModuloDeclarado): CanalDeclarado[] {
	if (!m.logs?.length) return [];
	const padrao = guild.channels.cache.get(canalPadraoDosLogs(guild.id) ?? '');
	const proprios = m.logs.flatMap((e): CanalDeclarado[] =>
		e.canal
			? [
					{
						id: `log.${e.id}`,
						nome: e.canal.nome,
						descricao: e.descricao,
						emoji: e.emoji,
						vazio: 'nenhum: não registro',
						curto: e.canal.curto,
						principal: e.canal.principal,
						automatico: e.canal.automatico,
						ids: soIds(e.canal.ler(guild.id)),
						salvar: ([id]) => {
							definirCanalDoEvento(guild, m, e, id ?? null);
							return id ? `${icone('sucesso')} ${e.canal!.nome}: <#${id}>.` : `${icone('cor_vermelho')} ${e.canal!.nome}: nenhum. Não registro mais.`;
						},
					},
				]
			: [],
	);
	// Todos os eventos já têm o canal deles: o do módulo não serviria para nada
	if (proprios.length === m.logs.length) return proprios;
	return [
		...proprios,
		{
			id: 'logs',
			...m.logsNaLista,
			nome: `Canal de logs de ${m.nome}`,
			descricao: `${m.logs.filter((e) => !e.canal).map((e) => e.nome).join(', ')}. O que é registrado se escolhe em Configurações → Registros.`,
			emoji: 'logs',
			precisa: m.logs.some((e) => e.anexo) ? [...ENVIAR, 'AttachFiles'] : ENVIAR,
			vazio: padrao ? `o canal de logs gerais (#${padrao.name})` : 'nenhum: não registro',
			enquantoIsso: padrao?.id,
			ids: soIds(canalDoGrupo(guild.id, m)),
			salvar: ([id]) => {
				definirCanalDoGrupo(guild, m, id ?? null);
				if (id) return `${icone('sucesso')} Os registros de ${m.nome} vão para <#${id}>.`;
				return `${icone('info')} ${padrao ? `Os registros de ${m.nome} vão para o canal padrão, ${padrao}.` : `Sem canal, não registro ${m.nome}.`}`;
			},
		},
	];
}
