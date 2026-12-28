import { PermissionFlagsBits, type Guild, type GuildMember, type Role } from 'discord.js';
import { cargosDeMembro, permissoesPerigosas } from '../permissoes';
import { insistir } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { explicarErro } from '../util/validacao';

export type ProblemaDoCargo =
	| { tipo: 'apagado' }
	| { tipo: 'sem_permissao' }
	| { tipo: 'integracao' }
	| { tipo: 'abaixo' }
	| { tipo: 'perigoso'; permissoes: string[] };

/** O que me impede de dar esse cargo (null = consigo dar). Vale para todo cargo que o bot dá sozinho. */
export function problemaDoCargoDeMembro(guild: Guild, cargo: Role | undefined): ProblemaDoCargo | null {
	if (!cargo) return { tipo: 'apagado' };
	const eu = guild.members.me;
	if (!eu?.permissions.has(PermissionFlagsBits.ManageRoles)) return { tipo: 'sem_permissao' };
	if (cargo.managed) return { tipo: 'integracao' };
	if (eu.roles.highest.comparePositionTo(cargo) <= 0) return { tipo: 'abaixo' };
	const perigosas = permissoesPerigosas(cargo);
	if (perigosas.length) return { tipo: 'perigoso', permissoes: perigosas };
	return null;
}

/** O problema em uma frase. `nome` é como o cargo aparece (a menção no Discord, @nome no console); `aQuem`, quem ganharia o cargo. */
export function explicarProblemaDoCargo(p: ProblemaDoCargo, nome: string, aQuem = 'a quem entra'): string {
	switch (p.tipo) {
		case 'apagado':
			return 'o cargo foi apagado do servidor; escolha outro';
		case 'sem_permissao':
			return 'preciso da permissão **Gerenciar cargos** para dar esse cargo';
		case 'integracao':
			return `${nome} é de um bot ou integração, e o Discord não deixa dar esse cargo a ninguém`;
		case 'abaixo':
			return `meu cargo precisa ficar acima de ${nome}: em Configurações do servidor → Cargos, arraste o meu cargo para cima dele`;
		case 'perigoso':
			return `${nome} tem permissões de moderação (${p.permissoes.join(', ')}), então não vou dar esse cargo ${aQuem}`;
	}
}

export type AcertoDoCargo = { ok: true; dado: string | null; tirados: string[] } | { ok: false; fora: boolean; motivo: string };
const FORA_DO_SERVIDOR: AcertoDoCargo = { ok: false, fora: true, motivo: 'não está no servidor' };

/**
 * Deixa a pessoa com um só dos cargos de uma escada (os de afiliado, os de cliente): dá o que ela tem de ter e só depois tira
 * os outros. Nunca mexo em um cargo que não esteja em `escada`. `quer` null = nenhum deles.
 */
export async function deixarUmCargo(guild: Guild, pessoa: string, o: { escada: Iterable<string>; quer: string | null; aQuem: string; aoDar: string; aoTirar: string }): Promise<AcertoDoCargo> {
	const falhou = (motivo: string): AcertoDoCargo => ({ ok: false, fora: false, motivo });
	let membro: GuildMember | null;
	try {
		membro = await buscarMembro(guild, pessoa);
	} catch (e) {
		return falhou(`o Discord não respondeu: ${explicarErro(e)}`);
	}
	if (!membro || membro.pending || membro.user.bot) return FORA_DO_SERVIDOR;
	const { quer } = o;
	const tirar = [...new Set(o.escada)].filter((id) => id !== quer && membro.roles.cache.has(id));
	const dar = quer && !membro.roles.cache.has(quer) ? quer : null;
	for (const id of [...(dar ? [dar] : []), ...tirar]) {
		const cargo = guild.roles.cache.get(id);
		// Um cargo com poderes de moderação eu não dou, mas tirar posso
		const problema = problemaDoCargoDeMembro(guild, cargo);
		if (problema && (id === dar || problema.tipo !== 'perigoso')) return falhou(explicarProblemaDoCargo(problema, cargo ? `@${cargo.name}` : 'o cargo', o.aQuem).replaceAll('**', ''));
	}
	try {
		if (dar) await membro.roles.add(dar, o.aoDar);
		for (const id of tirar) await membro.roles.remove(id, o.aoTirar);
		return { ok: true, dado: dar, tirados: tirar };
	} catch (e) {
		return falhou(`o Discord não deixou mudar o cargo: ${explicarErro(e)}`);
	}
}

/** Problemas já avisados no console, para não repetir a cada pessoa que entra. */
const avisados = new Set<string>();

/** Dá os Cargos de Membro a quem entrou, os que estiverem configurados e forem possíveis. */
export async function darCargoDeMembro(member: GuildMember): Promise<void> {
	// Com a verificação de regras ligada, os cargos só vêm depois que a pessoa aceita as regras
	if (member.user.bot || member.pending) return;
	const dar: Role[] = [];
	for (const id of cargosDeMembro(member.guild.id)) {
		if (member.roles.cache.has(id)) continue;
		const cargo = member.guild.roles.cache.get(id);
		const problema = problemaDoCargoDeMembro(member.guild, cargo);
		if (!problema && cargo) {
			dar.push(cargo);
			continue;
		}
		const chave = `${member.guild.id}:${id}:${problema?.tipo}`;
		if (problema && !avisados.has(chave)) {
			avisados.add(chave);
			const nome = cargo ? `@${cargo.name}` : 'o cargo';
			console.warn(`Não dei o Cargo de Membro em "${member.guild.name}": ${explicarProblemaDoCargo(problema, nome).replaceAll('**', '')}.`);
		}
	}
	if (!dar.length) return;
	try {
		await insistir(() => member.roles.add(dar, 'Cargo de Membro automático'));
	} catch (e) {
		console.warn(`Não consegui dar o Cargo de Membro a ${member.id} em "${member.guild.name}":`, e instanceof Error ? e.message : e);
	}
}
