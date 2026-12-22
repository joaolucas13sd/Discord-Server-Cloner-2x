import { MessageFlags, PermissionFlagsBits, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type Guild, type GuildMember, type User } from 'discord.js';
import { icone } from '../emojis';
import { ehAdminDoBot } from '../permissoes';
import type { Punicao, TipoPunicao } from '../tipos';
import { insistir, mandar } from '../util/discord';
import { canalDeTexto, container, separador, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';

/** Punições e registros (logs) usados pela Moderação e pelo Anti-Raid. */

/** O castigo (timeout) do Discord dura no máximo 28 dias. */
export const MAX_MINUTOS_CASTIGO = 28 * 24 * 60;

export const NOMES_PUNICAO: Record<TipoPunicao, { nome: string; descricao: string }> = {
	apagar: { nome: 'Só apagar a mensagem', descricao: 'Apago e registro, sem punir a pessoa' },
	castigo: { nome: 'Castigo (timeout)', descricao: 'A pessoa fica sem falar pelo tempo escolhido' },
	expulsar: { nome: 'Expulsar', descricao: 'Tiro a pessoa do servidor (ela pode voltar)' },
	banir: { nome: 'Banir', descricao: 'Tiro a pessoa do servidor e ela não pode voltar' },
};

/** "60 min", "2 h", "1 dia e 2 h" */
export function formatarMinutos(minutos: number): string {
	const d = Math.floor(minutos / 1440);
	const h = Math.floor((minutos % 1440) / 60);
	const m = minutos % 60;
	const partes = [d && `${d} ${d === 1 ? 'dia' : 'dias'}`, h && `${h} h`, m && `${m} min`].filter(Boolean);
	return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : String(partes[0] ?? '0 min');
}

export function descreverPunicao(p: Punicao): string {
	switch (p.tipo) {
		case 'apagar':
			return 'só apagar a mensagem';
		case 'castigo':
			return `castigo de ${formatarMinutos(p.minutos)}`;
		case 'expulsar':
			return 'expulsar';
		case 'banir':
			return 'banir';
	}
}

/** Quem nunca é punido pela Moderação: dono, administradores (do Discord ou do bot) e quem gerencia mensagens. */
export function ehStaff(m: GuildMember): boolean {
	return ehAdminDoBot(m) || m.permissions.has(PermissionFlagsBits.ManageMessages);
}

/** Aplica a punição e devolve o que aconteceu, numa frase curta. */
export async function punir(m: GuildMember, p: Punicao, motivo: string): Promise<string> {
	try {
		switch (p.tipo) {
			case 'apagar':
				return 'mensagem apagada';
			case 'castigo':
				if (!m.moderatable) return 'não consegui dar castigo (o cargo da pessoa está acima do meu, ou ela é administradora)';
				await insistir(() => m.timeout(p.minutos * 60_000, motivo));
				return `castigo de ${formatarMinutos(p.minutos)}`;
			case 'expulsar':
				if (!m.kickable) return 'não consegui expulsar (o cargo da pessoa está acima do meu)';
				await insistir(() => m.kick(motivo));
				return 'expulso(a) do servidor';
			case 'banir':
				if (!m.bannable) return 'não consegui banir (o cargo da pessoa está acima do meu)';
				// Apaga também o que a pessoa mandou na última hora (golpes costumam ir para vários canais)
				await insistir(() => m.ban({ reason: motivo, deleteMessageSeconds: 3600 }));
				return 'banido(a) do servidor';
		}
	} catch (e) {
		return `não consegui punir: ${explicarErro(e)}`;
	}
}

/** Registro no canal de logs: uma caixa com a foto da pessoa, o que aconteceu e quando. */
export async function registrar(guild: Guild, canalId: string | null, info: { titulo: string; cor: number; usuario?: User; linhas: string[] }) {
	const canal = canalDeTexto(guild, canalId);
	if (!canal) return;
	const corpo = [`### ${info.titulo}`, ...info.linhas].join('\n');
	const topo = info.usuario
		? new SectionBuilder().addTextDisplayComponents(texto(corpo)).setThumbnailAccessory(new ThumbnailBuilder().setURL(info.usuario.displayAvatarURL({ size: 256 })))
		: texto(corpo);
	const nomeDoBot = escapeMarkdown(guild.members.me?.displayName ?? guild.client.user.username);
	const mensagem = {
		components: [container([topo, separador(), texto(`-# ${nomeDoBot} • <t:${Math.floor(Date.now() / 1000)}:f>`)], info.cor)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] },
	};
	await mandar(canal, mensagem).catch((e) => console.warn(`Não consegui registrar no canal de logs de "${guild.name}":`, explicarErro(e)));
}

export const quem = (u: User) => `${u} (\`${u.username}\`)`;
export const linhaDoLog = (rotulo: string, valor: string) => `${icone('seta')} **${rotulo}:** ${valor}`;
