import type { Guild } from 'discord.js';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { canaisDosLogs } from '../logs/dados';
import { ENVIAR, nomesFaltando, problemaDaMencao } from '../util/canais';
import { explicarErro } from '../util/validacao';
import { modulosDeclarados, type CanalDeclarado, type CargoDeclarado, type ModuloDeclarado } from './registro';

/** Confere os cargos e os canais declarados: existem, estão escolhidos e o bot tem as permissões. */

export type TipoDeDependencia = 'cargos' | 'canais';

/** O que está errado com um cargo declarado (null = nada). */
export function problemaDoCargoDeclarado(guild: Guild, d: CargoDeclarado): string | null {
	const { ids } = d;
	if (!ids.length) return d.obrigatorio ? 'falta escolher o cargo' : (d.problema ?? null);
	const apagados = ids.filter((id) => !guild.roles.cache.has(id)).length;
	if (apagados) return ids.length === 1 ? 'o cargo foi apagado do servidor: escolha outro' : `${apagados === 1 ? 'um dos cargos foi apagado' : `${apagados} dos cargos foram apagados`} do servidor: escolha de novo`;
	for (const id of ids) {
		if (d.dar) {
			const cargo = guild.roles.cache.get(id)!;
			const problema = problemaDoCargoDeMembro(guild, cargo);
			if (problema) return explicarProblemaDoCargo(problema, cargo.toString(), d.dar);
		}
		const mencao = d.mencionarEm && problemaDaMencao(guild, id, d.mencionarEm.canalId);
		if (mencao) return mencao;
	}
	return d.problema ?? null;
}

/** O que está errado com um canal declarado (null = nada). */
export function problemaDoCanalDeclarado(guild: Guild, d: CanalDeclarado): string | null {
	const { ids } = d;
	if (!ids.length) return d.obrigatorio ? 'falta escolher o canal' : (d.problema ?? null);
	for (const id of ids) {
		const canal = guild.channels.cache.get(id);
		if (!canal) return ids.length === 1 ? 'o canal foi apagado: escolha outro' : 'um dos canais foi apagado: escolha de novo';
		const sem = nomesFaltando(guild, canal, d.precisa ?? ENVIAR);
		if (sem.length) return `me dê permissão em ${canal}: ${sem.join(', ')}`;
	}
	return d.problema ?? null;
}

/** Os cargos (ou canais) de um módulo. Um módulo com erro não derruba a tela: conta o motivo. */
export function dependenciasDe(guild: Guild, m: ModuloDeclarado, tipo: TipoDeDependencia): { itens: (CargoDeclarado | CanalDeclarado)[]; erro: string | null } {
	try {
		return { itens: tipo === 'cargos' ? (m.cargos?.(guild) ?? []) : [...(m.canais?.(guild) ?? []), ...canaisDosLogs(guild, m)], erro: null };
	} catch (e) {
		console.error(`Registro: "${m.id}" não conseguiu listar os ${tipo}:`, e);
		return { itens: [], erro: explicarErro(e) };
	}
}

export const problemaDaDependencia = (guild: Guild, tipo: TipoDeDependencia, d: CargoDeclarado | CanalDeclarado): string | null =>
	tipo === 'cargos' ? problemaDoCargoDeclarado(guild, d as CargoDeclarado) : problemaDoCanalDeclarado(guild, d as CanalDeclarado);

export interface DiagnosticoDoModulo {
	modulo: ModuloDeclarado;
	/** Quantos cargos e canais estão escolhidos e funcionando. */
	certos: number;
	problemas: { onde: string | null; motivo: string }[];
}

/** Confere tudo o que os módulos declararam (só os que `ver` deixar). */
export function diagnosticar(guild: Guild, ver: (m: ModuloDeclarado) => boolean = () => true): DiagnosticoDoModulo[] {
	return modulosDeclarados()
		.filter(ver)
		.map((modulo) => {
			const problemas: DiagnosticoDoModulo['problemas'] = [];
			let certos = 0;
			for (const tipo of ['cargos', 'canais'] as const) {
				const { itens, erro } = dependenciasDe(guild, modulo, tipo);
				if (erro) problemas.push({ onde: null, motivo: `não consegui ler os ${tipo}: ${erro}` });
				for (const d of itens) {
					const motivo = problemaDaDependencia(guild, tipo, d);
					if (motivo) problemas.push({ onde: d.nome, motivo });
					else if (d.ids.length) certos++;
				}
			}
			try {
				for (const motivo of modulo.problemas?.(guild) ?? []) problemas.push({ onde: null, motivo });
			} catch (e) {
				problemas.push({ onde: null, motivo: `não consegui conferir: ${explicarErro(e)}` });
			}
			return { modulo, certos, problemas };
		});
}
