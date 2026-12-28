import type { Guild, GuildMember } from 'discord.js';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { buscarMembro } from '../util/membros';
import { explicarErro } from '../util/validacao';
import { lerConfig, mudarConfig, type Nivel } from './dados';

/** O cargo do Discord de cada nível: quem sobe ganha o novo e perde o anterior. Só mexo nos cargos escolhidos no painel. */

/** A equipe fica sabendo uma vez por motivo. */
function anotarErro(guild: Guild, motivo: string | null): void {
	if ((lerConfig(guild.id).erroDoCargo?.motivo ?? null) === motivo) return;
	mudarConfig(guild.id, (c) => void (c.erroDoCargo = motivo ? { em: Date.now(), motivo } : null));
	if (motivo) void registrarEvento(guild, 'afiliados.cargo', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
}

/** Deixa a pessoa só com o cargo do nível dela. Quem não está no servidor fica para a próxima vez. */
export async function acertarCargo(guild: Guild, pessoa: string, nivel: Nivel | null): Promise<void> {
	const doSistema = new Set(lerConfig(guild.id).niveis.flatMap((n) => (n.cargoId ? [n.cargoId] : [])));
	if (!doSistema.size) return;
	let membro: GuildMember | null;
	try {
		membro = await buscarMembro(guild, pessoa);
	} catch {
		return;
	}
	if (!membro || membro.pending || membro.user.bot) return;
	const quer = nivel?.cargoId ?? null;
	const tirar = [...doSistema].filter((id) => id !== quer && membro.roles.cache.has(id));
	const dar = quer && !membro.roles.cache.has(quer) ? quer : null;
	for (const id of [...(dar ? [dar] : []), ...tirar]) {
		const cargo = guild.roles.cache.get(id);
		// Um cargo com poderes de moderação eu não dou, mas tirar posso
		const problema = problemaDoCargoDeMembro(guild, cargo);
		if (problema && (id === dar || problema.tipo !== 'perigoso')) return anotarErro(guild, explicarProblemaDoCargo(problema, cargo ? `@${cargo.name}` : 'o cargo', 'a afiliados').replaceAll('**', ''));
	}
	try {
		if (dar) await membro.roles.add(dar, `Afiliado: ${nivel!.nome}`);
		for (const id of tirar) await membro.roles.remove(id, 'Afiliado: mudou de cargo');
		if (dar || tirar.length) anotarErro(guild, null);
	} catch (e) {
		anotarErro(guild, `o Discord não deixou mudar o cargo: ${explicarErro(e)}`);
	}
}
