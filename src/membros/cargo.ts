import { PermissionFlagsBits, type Guild, type GuildMember, type Role } from 'discord.js';
import { cargosDeMembro, permissoesPerigosas } from '../permissoes';
import { insistir } from '../util/discord';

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
		console.warn(`Não consegui dar o Cargo de Membro a ${member.user.tag} em "${member.guild.name}":`, e instanceof Error ? e.message : e);
	}
}
