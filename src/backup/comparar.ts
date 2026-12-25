import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { isDeepStrictEqual } from 'node:util';
import { DADOS_DAS_BOAS_VINDAS, DADOS_DO_SERVIDOR, type DadosDoServidor } from '../armazenamento';
import { diferencas } from '../logs/alteracoes';
import { modulosDeclarados } from '../registro/registro';
import { semAcentos } from '../util/busca';
import { trecho } from '../util/ui';
import type { BackupDoServidor, CanalSalvo, CargoSalvo, Estrutura } from './dados';

/** O que mudou entre dois retratos do servidor. Os dois já com os IDs de hoje (`trocarIds` com `idsTrocados`). */
export interface Mudanca {
	o: 'categoria' | 'canal' | 'cargo' | 'servidor' | 'log' | 'config';
	tipo: 'sumiu' | 'novo' | 'mudou';
	/** O canal ou cargo (vazio no resto). */
	id: string;
	nome: string;
	/** O que mudou nele, já escrito: "nome (era “vendas”)". */
	campos: string[];
	/** Era um canal escondido de quem não é da equipe, e agora todos veem. */
	exposto?: true;
}

const ehCategoria = (c: CanalSalvo) => c.tipo === ChannelType.GuildCategory;
const oQue = (c: CanalSalvo) => (ehCategoria(c) ? 'categoria' : 'canal');
const ehVoz = (c: CanalSalvo) => c.tipo === ChannelType.GuildVoice || c.tipo === ChannelType.GuildStageVoice;

/** Os irmãos: o Discord ordena juntos os da mesma categoria, com os de voz depois dos de texto. */
export const grupoDe = (c: CanalSalvo): string => (ehCategoria(c) ? 'categorias' : `${c.paiId ?? '-'}:${ehVoz(c) ? 'voz' : 'texto'}`);
export const emOrdem = (a: { posicao: number; id: string }, b: { posicao: number; id: string }) => a.posicao - b.posicao || (BigInt(a.id) < BigInt(b.id) ? -1 : 1);

const permissoesDe = (c: CanalSalvo) => new Map(c.permissoes.filter((p) => p.permitir !== '0' || p.negar !== '0').map((p) => [p.id, `${p.permitir}/${p.negar}`]));
export function mesmasPermissoes(a: CanalSalvo, b: CanalSalvo): boolean {
	const [x, y] = [permissoesDe(a), permissoesDe(b)];
	return x.size === y.size && [...x].every(([id, v]) => y.get(id) === v);
}

/** @everyone está proibido de ver este canal? */
const escondido = (c: CanalSalvo, guildId: string) => {
	const p = c.permissoes.find((x) => x.id === guildId);
	return !!p && (BigInt(p.negar) & PermissionFlagsBits.ViewChannel) !== 0n;
};

const CAMPOS_DO_CANAL = {
	topico: 'descrição',
	nsfw: 'idade restrita',
	lento: 'modo lento',
	bitrate: 'qualidade do áudio',
	limite: 'limite de pessoas',
	regiao: 'região da voz',
	etiquetas: 'etiquetas',
	reacao: 'reação padrão',
	ordem: 'ordem dos posts',
	layout: 'aparência dos posts',
	arquivar: 'tempo para arquivar tópicos',
	lentoNosTopicos: 'modo lento dos tópicos',
} as const satisfies Partial<Record<keyof CanalSalvo, string>>;
export const OPCOES_DO_CANAL = Object.keys(CAMPOS_DO_CANAL) as (keyof typeof CAMPOS_DO_CANAL)[];
const vazio = (v: unknown) => (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) ? null : v);
export const mesmaOpcao = (a: unknown, b: unknown) => isDeepStrictEqual(vazio(a), vazio(b));

function camposDoCanal(a: CanalSalvo, b: CanalSalvo, nomeDoPai: (id: string | null) => string): string[] {
	const r: string[] = [];
	if (a.nome !== b.nome) r.push(`nome (era “${trecho(a.nome, 40)}”)`);
	if (a.tipo !== b.tipo) r.push('tipo');
	if (a.paiId !== b.paiId) r.push(`categoria (de ${nomeDoPai(a.paiId)} para ${nomeDoPai(b.paiId)})`);
	if (!mesmasPermissoes(a, b)) r.push('permissões');
	for (const k of OPCOES_DO_CANAL) if (!mesmaOpcao(a[k], b[k])) r.push(CAMPOS_DO_CANAL[k]);
	return r;
}

function camposDoCargo(a: CargoSalvo, b: CargoSalvo): string[] {
	return [
		a.nome !== b.nome && `nome (era “${trecho(a.nome, 40)}”)`,
		a.permissoes !== b.permissoes && 'permissões',
		!isDeepStrictEqual(a.cores, b.cores) && 'cor',
		a.separado !== b.separado && 'aparecer separado',
		a.mencionavel !== b.mencionavel && 'poder ser marcado',
	].filter((x): x is string => !!x);
}

/** Os canais e cargos. Os canais dos tickets abrem e fecham o tempo todo: não contam. */
export function compararEstruturas(antes: Estrutura, depois: Estrutura): Mudanca[] {
	const r: Mudanca[] = [];
	const guildId = depois.guildId;
	const [canaisA, canaisB] = [antes.canais.filter((c) => !c.ticket), depois.canais.filter((c) => !c.ticket)];
	const [a, b] = [new Map(canaisA.map((c) => [c.id, c])), new Map(canaisB.map((c) => [c.id, c]))];
	const nomeDoPai = (id: string | null) => (id ? `“${trecho((b.get(id) ?? a.get(id))?.nome ?? '?', 40)}”` : 'nenhuma');
	for (const c of canaisA) if (!b.has(c.id)) r.push({ o: oQue(c), tipo: 'sumiu', id: c.id, nome: c.nome, campos: [] });
	for (const c of canaisB) {
		const era = a.get(c.id);
		if (!era) {
			r.push({ o: oQue(c), tipo: 'novo', id: c.id, nome: c.nome, campos: [] });
			continue;
		}
		const campos = camposDoCanal(era, c, nomeDoPai);
		if (campos.length) r.push({ o: oQue(c), tipo: 'mudou', id: c.id, nome: c.nome, campos, ...(escondido(era, guildId) && !escondido(c, guildId) ? { exposto: true } : {}) });
	}
	// A ordem: só entre os que estão nos dois retratos, no mesmo lugar (um a mais ou a menos muda o número de todos)
	const ficaram = canaisB.filter((c) => a.has(c.id) && grupoDe(a.get(c.id)!) === grupoDe(c));
	for (const grupo of new Set(ficaram.map(grupoDe))) {
		const agora = ficaram.filter((c) => grupoDe(c) === grupo).sort(emOrdem);
		const era = agora.map((c) => a.get(c.id)!).sort(emOrdem);
		const k = agora.findIndex((c, i) => c.id !== era[i].id);
		if (k < 0) continue;
		const pai = agora[k].paiId;
		r.push(grupo === 'categorias' ? { o: 'servidor', tipo: 'mudou', id: '', nome: 'Ordem das categorias', campos: [] } : { o: 'categoria', tipo: 'mudou', id: pai ?? '', nome: pai ? (b.get(pai)?.nome ?? '?') : 'Fora das categorias', campos: ['ordem dos canais'] });
	}
	const [ca, cb] = [new Map(antes.cargos.map((c) => [c.id, c])), new Map(depois.cargos.map((c) => [c.id, c]))];
	for (const c of antes.cargos) if (!cb.has(c.id)) r.push({ o: 'cargo', tipo: 'sumiu', id: c.id, nome: c.nome, campos: [] });
	for (const c of depois.cargos) {
		const era = ca.get(c.id);
		const campos = era ? camposDoCargo(era, c) : [];
		if (!era || campos.length) r.push({ o: 'cargo', tipo: era ? 'mudou' : 'novo', id: c.id, nome: c.nome, campos });
	}
	if (antes.everyone !== depois.everyone) r.push({ o: 'cargo', tipo: 'mudou', id: guildId, nome: '@everyone', campos: ['permissões'] });
	if (antes.servidor.nome !== depois.servidor.nome) r.push({ o: 'servidor', tipo: 'mudou', id: '', nome: 'Nome do servidor', campos: [`era “${trecho(antes.servidor.nome, 60)}”`] });
	if (antes.logs && depois.logs) {
		const era = new Map(antes.logs.map((l) => [l.evento, l]));
		for (const l of depois.logs) {
			const x = era.get(l.evento);
			if (x && (x.ligado !== l.ligado || x.canalId !== l.canalId)) r.push({ o: 'log', tipo: 'mudou', id: l.canalId ?? '', nome: l.nome, campos: [x.ligado !== l.ligado ? (l.ligado ? 'foi ligado' : 'foi desligado') : 'vai para outro canal'] });
		}
	}
	return r;
}

/** Num servidor sem Comunidade, um canal de anúncios vira um de texto, e assim por diante: para casar, são o mesmo. */
const FAMILIAS: Partial<Record<number, string>> = {
	[ChannelType.GuildText]: 'texto',
	[ChannelType.GuildAnnouncement]: 'texto',
	[ChannelType.GuildForum]: 'texto',
	[ChannelType.GuildMedia]: 'texto',
	[ChannelType.GuildVoice]: 'voz',
	[ChannelType.GuildStageVoice]: 'voz',
};
export const familiaDe = (c: CanalSalvo): string => FAMILIAS[c.tipo] ?? `tipo ${c.tipo}`;

/** O que é o mesmo em dois servidores. As chaves são os IDs do primeiro. */
export interface Pares {
	canais: Map<string, CanalSalvo>;
	cargos: Map<string, CargoSalvo>;
	/** Os IDs dos canais, dos cargos, do cargo do bot e do próprio servidor. */
	ids: Map<string, string>;
}
/** Em servidores diferentes os IDs não dizem nada: vale o nome, o tipo e, se der, a categoria. Os canais dos tickets não contam. */
export function casarEstruturas(de: Estrutura, para: Estrutura): Pares {
	const canais = new Map<string, CanalSalvo>();
	const cargos = new Map<string, CargoSalvo>();
	const limpo = (nome: string) => semAcentos(nome.trim());
	const chave = (c: CanalSalvo) => `${familiaDe(c)}|${limpo(c.nome)}`;
	const juntar = <T>(lista: T[], de: (x: T) => string) => {
		const r = new Map<string, T[]>();
		for (const x of lista) r.set(de(x), [...(r.get(de(x)) ?? []), x]);
		return r;
	};
	const [canaisDeLa, cargosDeLa] = [juntar(para.canais.filter((c) => !c.ticket), chave), juntar(para.cargos, (c) => limpo(c.nome))];
	/** Cada um só vale uma vez: dois canais “geral” são dois canais. */
	const pegar = <T>(de: T[] | undefined, serve: (x: T) => boolean = () => true): T | undefined => {
		const k = de?.findIndex(serve) ?? -1;
		return k < 0 ? undefined : de!.splice(k, 1)[0];
	};
	const par = <T extends { id: string }>(onde: Map<string, T>, id: string, achado: T | undefined) => achado && onde.set(id, achado);
	for (const c of de.cargos) par(cargos, c.id, pegar(cargosDeLa.get(limpo(c.nome))));
	const daqui = de.canais.filter((c) => !c.ticket);
	for (const c of daqui.filter(ehCategoria)) par(canais, c.id, pegar(canaisDeLa.get(chave(c))));
	const outros = daqui.filter((c) => !ehCategoria(c));
	// Primeiro na mesma categoria; depois em qualquer uma: alguém pode ter arrumado de outro jeito
	for (const c of outros) par(canais, c.id, pegar(canaisDeLa.get(chave(c)), (x) => x.paiId === (c.paiId ? (canais.get(c.paiId)?.id ?? '') : null)));
	for (const c of outros) if (!canais.has(c.id)) par(canais, c.id, pegar(canaisDeLa.get(chave(c))));
	const ids = new Map([[de.guildId, para.guildId]]);
	if (de.cargoDoBot && para.cargoDoBot) ids.set(de.cargoDoBot, para.cargoDoBot);
	for (const [id, x] of [...canais, ...cargos]) ids.set(id, x.id);
	return { canais, cargos, ids };
}

/** Uma parte do que o bot guarda, pelo nome que os módulos usam em `alteracoes`. */
export const dadosPeloNome = (d: DadosDoServidor, nome: string): unknown => (nome === DADOS_DO_SERVIDOR ? d.servidor : nome === DADOS_DAS_BOAS_VINDAS ? d.boasVindas : d.modulos[nome]);

/** As configurações: só o que os módulos declararam. Pedidos, tickets, pontos e o resto do histórico nunca entram. */
export function compararConfig(antes: DadosDoServidor, depois: DadosDoServidor): Mudanca[] {
	const r: Mudanca[] = [];
	for (const m of modulosDeclarados()) {
		const campos = (m.alteracoes ?? []).flatMap((a) => [...diferencas(a, dadosPeloNome(antes, a.dados), dadosPeloNome(depois, a.dados))].map(([, nome]) => nome));
		if (campos.length) r.push({ o: 'config', tipo: 'mudou', id: '', nome: m.nome, campos: [...new Set(campos)] });
	}
	return r;
}

/** Os canais, os cargos e as configurações de dois backups. */
export const compararVersoes = (a: BackupDoServidor, b: BackupDoServidor): Mudanca[] => [...compararEstruturas(a, b), ...compararConfig(a.config, b.config)];

const NOMES = { categoria: 'Categoria', canal: 'Canal', cargo: 'Cargo', servidor: '', log: 'Registro', config: 'Configuração' } as const;
const COMO = { sumiu: 'saiu', novo: 'entrou', mudou: 'mudou' } as const;
/** "Canal “vendas”: mudou permissões, nome (era “loja”)" */
export function descreverMudanca(m: Mudanca): string {
	const nome = `${NOMES[m.o]} ${m.o === 'servidor' ? trecho(m.nome, 60) : `“${trecho(m.nome, 60)}”`}`.trim();
	return `${nome}: ${m.tipo === 'mudou' && m.campos.length ? m.campos.slice(0, 6).join(', ') : COMO[m.tipo]}${m.exposto ? ' (era escondido e agora todos veem)' : ''}`;
}

/** Põe em `dados` as configurações declaradas que são diferentes em `de`. Itens criados depois ficam. */
export function voltarConfig(dados: DadosDoServidor, de: DadosDoServidor): string[] {
	const voltaram: string[] = [];
	for (const m of modulosDeclarados()) {
		for (const a of m.alteracoes ?? []) {
			const [agora, antes] = [dadosPeloNome(dados, a.dados), dadosPeloNome(de, a.dados)];
			if (!agora || !antes) continue;
			for (const [caminho, nome, era, , item] of [...diferencas(a, antes, agora)]) {
				if (item && !era) continue;
				const l = item && a.listas?.find((x) => caminho.startsWith(`${x.caminho}.`));
				if (l) voltarItem(agora, antes, l, caminho.slice(l.caminho.length + 1));
				else porNoCaminho(agora, caminho, structuredClone(era));
				voltaram.push(`${m.nome}: ${nome}`);
			}
		}
	}
	return voltaram;
}
function porNoCaminho(o: unknown, caminho: string, valor: unknown) {
	const partes = caminho.split('.');
	const ultimo = partes.pop()!;
	const alvo = partes.reduce<Record<string, unknown>>((x, k) => (x[k] ??= {}) as Record<string, unknown>, o as Record<string, unknown>);
	if (valor === undefined) delete alvo[ultimo];
	else alvo[ultimo] = valor;
}
/** Um item de uma lista (um painel de ticket) volta ao que era; o que o bot anota nele sozinho (a mensagem postada) continua o de agora. */
function voltarItem(agora: unknown, antes: unknown, l: { caminho: string; ignorar?: readonly string[] }, id: string) {
	const lista = (o: unknown) => l.caminho.split('.').reduce<unknown>((x, k) => (x as Record<string, unknown> | undefined)?.[k], o) as Record<string, unknown>[] | undefined;
	const era = structuredClone(lista(antes)!.find((x) => x.id === id)!);
	const itens = lista(agora);
	if (!itens) return porNoCaminho(agora, l.caminho, [era]);
	const k = itens.findIndex((x) => x.id === id);
	if (k < 0) return void itens.push(era);
	for (const campo of l.ignorar ?? []) {
		if (campo in itens[k]) era[campo] = itens[k][campo];
		else delete era[campo];
	}
	itens[k] = era;
}
