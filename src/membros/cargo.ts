import { PermissionFlagsBits, type Guild, type GuildMember, type Role } from 'discord.js';
import { obterConfig } from '../armazenamento';
import { permissoesPerigosas } from '../permissoes';

export type ProblemaDoCargo =
	| { tipo: 'apagado' }
	| { tipo: 'sem_permissao' }
	| { tipo: 'integracao' }
	| { tipo: 'abaixo' }
	| { tipo: 'perigoso'; permissoes: string[] };

/** O que me impede de dar o Cargo de Membro a quem entra (null = consigo dar). */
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

/** O problema em uma frase. `nome` é como o cargo aparece (a menção no Discord, @nome no console). */
export function explicarProblemaDoCargo(p: ProblemaDoCargo, nome: string): string {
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
			return `${nome} tem permissões de moderação (${p.permissoes.join(', ')}), então não vou dar esse cargo a quem entra`;
	}
}

/** Problemas já avisados no console, para não repetir a cada pessoa que entra. */
const avisados = new Set<string>();

/** Dá o Cargo de Membro a quem entrou, se ele estiver configurado e for possível. */
export async function darCargoDeMembro(member: GuildMember): Promise<void> {
	// Com a verificação de regras ligada, o cargo só vem depois que a pessoa aceita as regras
	if (member.user.bot || member.pending) return;
	const id = obterConfig(member.guild.id).cargoMembro;
	if (!id || member.roles.cache.has(id)) return;
	const cargo = member.guild.roles.cache.get(id);
	const problema = problemaDoCargoDeMembro(member.guild, cargo);
	if (problema || !cargo) {
		const chave = `${member.guild.id}:${problema?.tipo}`;
		if (problema && !avisados.has(chave)) {
			avisados.add(chave);
			const nome = cargo ? `@${cargo.name}` : 'o cargo';
			console.warn(`Não dei o Cargo de Membro em "${member.guild.name}": ${explicarProblemaDoCargo(problema, nome).replaceAll('**', '')}.`);
		}
		return;
	}
	try {
		await member.roles.add(cargo, 'Cargo de Membro automático');
	} catch (e) {
		console.warn(`Não consegui dar o Cargo de Membro a ${member.user.tag} em "${member.guild.name}":`, e instanceof Error ? e.message : e);
	}
}
