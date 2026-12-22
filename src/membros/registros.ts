import { MessageFlags, SectionBuilder, ThumbnailBuilder, escapeMarkdown, type GuildMember, type PartialGuildMember } from 'discord.js';
import { obterConfig } from '../armazenamento';
import { icone } from '../emojis';
import { mandar } from '../util/discord';
import { canalDeTexto, container, separador, texto } from '../util/ui';

/** Registros de quem entra e sai do servidor (Configurações → Canais). */

const segundos = (ms: number) => Math.floor(ms / 1000);
const DIA = 86_400_000;
/** Quantos cargos aparecem no registro de saída. */
const MAX_CARGOS = 15;

/** 14 dias, 15 h e 25 min */
export function tempoNoServidor(ms: number): string {
	const minutos = Math.max(0, Math.floor(ms / 60_000));
	const d = Math.floor(minutos / 1440);
	const h = Math.floor((minutos % 1440) / 60);
	const m = minutos % 60;
	const partes = [d && `${d} ${d === 1 ? 'dia' : 'dias'}`, h && `${h} h`, m && `${m} min`].filter((p): p is string => !!p);
	if (!partes.length) return 'menos de 1 min';
	return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0];
}

type Membro = GuildMember | PartialGuildMember;

// Nomes de usuário só têm letras, números, ponto e sublinhado: cabem em `código` sem escapar
const usuario = (m: Membro) => `(\`${m.user.username}\`)${m.user.bot ? ' · bot' : ''}`;

const rodape = (m: Membro, agora: number) =>
	`-# ${escapeMarkdown(m.guild.members.me?.displayName ?? m.client.user.username)} • <t:${segundos(agora)}:f>`;

function cartao(m: Membro, cor: number, linhas: string[], agora: number) {
	const topo = new SectionBuilder()
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.setThumbnailAccessory(new ThumbnailBuilder().setURL(m.displayAvatarURL({ size: 256 })));
	return {
		components: [container([topo, separador(), texto(rodape(m, agora))], cor)],
		flags: MessageFlags.IsComponentsV2 as const,
		// Os registros mostram menções, mas não notificam ninguém
		allowedMentions: { parse: [] as [] },
	};
}

export function mensagemDeEntrada(m: GuildMember, agora = Date.now()) {
	const criada = m.user.createdTimestamp;
	const dias = Math.max(0, Math.floor((agora - criada) / DIA));
	return cartao(
		m,
		0x57f287,
		[
			`### ${icone('usuarios')} Membro entrou`,
			'-# Logs › Entradas',
			`${icone('seta')} **Membro:** ${m} ${usuario(m)}`,
			`${icone('seta')} **Conta criada:** <t:${segundos(criada)}:D> · \`${dias} ${dias === 1 ? 'dia' : 'dias'}\``,
			`${icone('seta')} **Membros agora:** ${icone('usuarios')} \`${m.guild.memberCount}\``,
		],
		agora,
	);
}

export function mensagemDeSaida(m: Membro, agora = Date.now()) {
	const linhas = [`### ${icone('usuarios')} Membro saiu`, '-# Logs › Saídas', `${icone('seta')} **Membro:** <@${m.id}> ${usuario(m)}`];
	linhas.push(
		m.joinedTimestamp
			? `${icone('seta')} **Entrou em:** <t:${segundos(m.joinedTimestamp)}:D> · ficou \`${tempoNoServidor(agora - m.joinedTimestamp)}\``
			: `${icone('seta')} **Entrou em:** não registrado`,
	);
	linhas.push(`${icone('seta')} **Membros agora:** ${icone('usuarios')} \`${m.guild.memberCount}\``);
	// Quem não estava na memória chega sem os cargos
	if (!m.partial) {
		const cargos = [...m.roles.cache.values()].filter((r) => r.id !== m.guild.id).sort((a, b) => b.position - a.position);
		if (cargos.length) {
			const resto = cargos.length - MAX_CARGOS;
			linhas.push(`-# ${icone('cargo')} Cargos: ${cargos.slice(0, MAX_CARGOS).join(' ')}${resto > 0 ? ` e mais ${resto}` : ''}`);
		}
	}
	return cartao(m, 0xed4245, linhas, agora);
}

const motivo = (e: unknown) => (e instanceof Error ? e.message : e);

export async function registrarEntrada(m: GuildMember) {
	const canal = canalDeTexto(m.guild, obterConfig(m.guild.id).canalEntradas ?? null);
	if (!canal) return;
	await mandar(canal, mensagemDeEntrada(m)).catch((e) => console.warn(`Não consegui registrar a entrada em "${m.guild.name}":`, motivo(e)));
}

export async function registrarSaida(m: Membro) {
	const canal = canalDeTexto(m.guild, obterConfig(m.guild.id).canalSaidas ?? null);
	if (!canal) return;
	await mandar(canal, mensagemDeSaida(m)).catch((e) => console.warn(`Não consegui registrar a saída em "${m.guild.name}":`, motivo(e)));
}
