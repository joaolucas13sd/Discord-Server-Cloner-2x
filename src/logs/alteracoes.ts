import { isDeepStrictEqual } from 'node:util';
import type { Client, Guild } from 'discord.js';
import { observarMudancas } from '../armazenamento';
import { modulosDeclarados, type DadosAcompanhados } from '../registro/registro';
import { trecho } from '../util/ui';
import { quemFez } from './autor';
import { registraEvento, registrarEvento } from './registrar';

/**
 * O registro automático das configurações: enquanto alguém usa um painel, cada dado salvo é
 * comparado com o de antes. Só aparecem os campos que o módulo declarou (`alteracoes`), então
 * chaves, contadores e dados de clientes nunca vão para o canal.
 */

/** Espero a pessoa parar de mexer para mandar um registro só. */
const JUNTAR_POR = 15_000;
const NO_MAXIMO = 60_000;
const MAX_LINHAS = 15;

interface Grupo {
	guildId: string;
	porId: string;
	modulo: string;
	desde: number;
	espera: NodeJS.Timeout;
	campos: Map<string, { nome: string; antes: unknown; depois: unknown; item: boolean }>;
}
const grupos = new Map<string, Grupo>();
let cliente: Client<true> | null = null;

const pegar = (o: unknown, caminho: string): unknown => caminho.split('.').reduce<unknown>((x, k) => (x as Record<string, unknown> | null | undefined)?.[k], o);
/** Vazio é vazio: sem o campo, null, lista ou texto sem nada. */
const semNada = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const igual = (a: unknown, b: unknown) => (semNada(a) && semNada(b)) || isDeepStrictEqual(a, b);

type Item = Record<string, unknown> & { id: string };
const itensDe = (o: unknown, caminho: string): Item[] => {
	const v = pegar(o, caminho);
	return Array.isArray(v) ? v.filter((x): x is Item => typeof x?.id === 'string') : [];
};

/** O que mudou nos campos declarados de um módulo. */
export function* diferencas(a: DadosAcompanhados, antes: unknown, depois: unknown): Generator<[chave: string, nome: string, antes: unknown, depois: unknown, item: boolean]> {
	for (const [caminho, nome] of Object.entries(a.campos)) {
		const [x, y] = [pegar(antes, caminho), pegar(depois, caminho)];
		if (!igual(x, y)) yield [caminho, nome, x, y, false];
	}
	for (const l of a.listas ?? []) {
		const limpo = (i: Item | undefined) => i && Object.fromEntries(Object.entries(i).filter(([k]) => !l.ignorar?.includes(k)));
		const [x, y] = [itensDe(antes, l.caminho), itensDe(depois, l.caminho)];
		for (const id of new Set([...x, ...y].map((i) => i.id))) {
			const [de, para] = [x.find((i) => i.id === id), y.find((i) => i.id === id)];
			if (isDeepStrictEqual(limpo(de), limpo(para))) continue;
			const titulo = l.titulo ? pegar(para ?? de, l.titulo) : null;
			yield [`${l.caminho}.${id}`, l.nome + (typeof titulo === 'string' && titulo ? ` ${/^\d{17,20}$/.test(titulo) ? `<#${titulo}>` : `"${trecho(titulo, 60)}"`}` : ''), limpo(de), limpo(para), true];
		}
	}
}

function aoMudar(guildId: string, dados: string, antes: unknown, depois: unknown) {
	const porId = quemFez();
	const guild = cliente?.guilds.cache.get(guildId);
	if (!porId || !guild || !registraEvento(guild, 'alteracoes.configuracao')) return;
	for (const m of modulosDeclarados()) {
		for (const a of m.alteracoes ?? []) {
			if (a.dados !== dados) continue;
			for (const [caminho, nome, de, para, item] of diferencas(a, antes, depois)) juntar(guildId, porId, m.id, `${dados}:${caminho}`, nome, de, para, item);
		}
	}
}

function juntar(guildId: string, porId: string, modulo: string, campo: string, nome: string, antes: unknown, depois: unknown, item: boolean) {
	const chave = `${guildId}:${porId}:${modulo}`;
	const g = grupos.get(chave) ?? { guildId, porId, modulo, desde: Date.now(), espera: setTimeout(() => {}, 0), campos: new Map() };
	grupos.set(chave, g);
	// O "antes" é o do começo: ir e voltar no mesmo minuto não é uma alteração
	g.campos.set(campo, { nome, antes: structuredClone(g.campos.has(campo) ? g.campos.get(campo)!.antes : antes), depois: structuredClone(depois), item });
	clearTimeout(g.espera);
	g.espera = setTimeout(() => void mandarGrupo(chave), Math.max(0, Math.min(JUNTAR_POR, g.desde + NO_MAXIMO - Date.now())));
	g.espera.unref();
}

/** Só o que dá para mostrar sem risco: sim ou não, números, e cargos, canais e pessoas deste servidor. */
function mostrarValor(guild: Guild, v: unknown): string | null {
	if (semNada(v)) return 'nada';
	if (typeof v === 'boolean') return v ? 'ligado' : 'desligado';
	if (typeof v === 'number') return `\`${v}\``;
	if (typeof v === 'string') {
		if (guild.channels.cache.has(v)) return `<#${v}>`;
		if (guild.roles.cache.has(v)) return `<@&${v}>`;
		if (guild.members.cache.has(v)) return `<@${v}>`;
		return null;
	}
	if (Array.isArray(v)) {
		const itens = v.map((x) => (typeof x === 'string' ? mostrarValor(guild, x) : null));
		return itens.every((x) => x !== null) ? `${itens.slice(0, 10).join(' ')}${itens.length > 10 ? ` e mais ${itens.length - 10}` : ''}` : null;
	}
	return null;
}

function descrever(guild: Guild, antes: unknown, depois: unknown, item: boolean): string {
	if (item) return antes === undefined ? 'foi criado' : depois === undefined ? 'foi excluído' : 'foi editado';
	const [a, b] = [mostrarValor(guild, antes), mostrarValor(guild, depois)];
	if (a !== null && b !== null) return `${a} → ${b}`;
	return semNada(depois) ? 'foi apagado' : 'mudou';
}

async function mandarGrupo(chave: string) {
	const g = grupos.get(chave);
	if (!g) return;
	grupos.delete(chave);
	clearTimeout(g.espera);
	const guild = cliente?.guilds.cache.get(g.guildId);
	const modulo = modulosDeclarados().find((m) => m.id === g.modulo);
	if (!guild || !modulo) return;
	const mudou = [...g.campos.values()].filter((c) => !igual(c.antes, c.depois));
	if (!mudou.length) return;
	const resto = mudou.length - MAX_LINHAS;
	await registrarEvento(guild, 'alteracoes.configuracao', {
		titulo: `${modulo.nome}: configuração mudada`,
		por: g.porId,
		linhas: [...mudou.slice(0, MAX_LINHAS).map((c): [string, string] => [c.nome, descrever(guild, c.antes, c.depois, c.item)]), ...(resto > 0 ? [['Mais', `${resto} campos`] as [string, string]] : [])],
	});
}

export function iniciarAlteracoes(c: Client<true>) {
	cliente = c;
	observarMudancas({ interessa: () => quemFez() !== null, avisar: aoMudar });
}

/** Manda o que ainda esperava ser juntado (ao desligar). */
export const mandarAlteracoes = () => Promise.all([...grupos.keys()].map(mandarGrupo));

export function pararAlteracoes() {
	observarMudancas(null);
	for (const g of grupos.values()) clearTimeout(g.espera);
	grupos.clear();
	cliente = null;
}
