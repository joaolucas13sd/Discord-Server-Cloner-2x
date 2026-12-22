import { escapeMarkdown, type Client, type GuildMember, type Message } from 'discord.js';
import { adicionarExclusao, listarExclusoes, obterBoasVindas, removerExclusao } from '../armazenamento';
import { trocarAtalhos } from '../emojis';
import type { ConfigBoasVindas, ExclusaoAgendada } from '../tipos';
import { apagarMensagem, insistir, umaVezSo } from '../util/discord';
import { canalDeTexto } from '../util/ui';
import { ErroDeUsuario } from '../util/validacao';

/** Troca {membro}, {nome}, {servidor}, {contagem} e os ícones (:nome:) pelos valores de quem entrou. */
export function preencherMensagem(modelo: string, member: GuildMember): string {
	const valores: Record<string, string> = {
		membro: member.toString(),
		nome: escapeMarkdown(member.displayName),
		usuario: escapeMarkdown(member.user.username),
		servidor: escapeMarkdown(member.guild.name),
		contagem: member.guild.memberCount.toLocaleString('pt-BR'),
	};
	// Os ícones primeiro: assim um nome de pessoa como ":loja:" não vira emoji
	const comIcones = trocarAtalhos(modelo, member.guild);
	const preenchida = comIcones.replace(/\{(\w+)\}/g, (original, chave: string) => valores[chave.toLowerCase()] ?? original);
	if (preenchida.length <= 2000) return preenchida;
	// Se os emojis fizerem passar do limite de 2.000 caracteres, manda sem trocar os ícones
	return modelo.replace(/\{(\w+)\}/g, (original, chave: string) => valores[chave.toLowerCase()] ?? original).slice(0, 2000);
}

export async function enviarBoasVindas(member: GuildMember, config: ConfigBoasVindas, umaVez = umaVezSo()): Promise<Message> {
	const canal = canalDeTexto(member.guild, config.canalId);
	if (!canal) throw new ErroDeUsuario('o canal de boas-vindas não existe mais');
	const msg = await canal.send({
		content: preencherMensagem(config.mensagem, member),
		// Só quem entrou é notificado, mesmo que a mensagem tenha outras menções
		allowedMentions: { users: [member.id] },
		...umaVez,
	});
	if (config.apagarApos > 0) {
		agendarExclusao(member.client, {
			canalId: msg.channelId,
			mensagemId: msg.id,
			apagarEm: Date.now() + config.apagarApos * 1000,
		});
	}
	return msg;
}

export async function aoEntrarMembro(member: GuildMember) {
	if (member.user.bot) return;
	const config = obterBoasVindas(member.guild.id);
	if (!config?.ativo || !config.canalId || !config.mensagem) return;
	try {
		const umaVez = umaVezSo();
		await insistir(() => enviarBoasVindas(member, config, umaVez));
	} catch (e) {
		console.error(`Erro ao enviar boas-vindas em "${member.guild.name}":`, e);
	}
}

// ---------- Apagar depois de um tempo ----------
// As exclusões ficam salvas: se o bot reiniciar, ele apaga o que ficou pendente quando voltar.

function agendarExclusao(client: Client, exclusao: ExclusaoAgendada) {
	adicionarExclusao(exclusao);
	programar(client, exclusao);
}

function programar(client: Client, exclusao: ExclusaoAgendada) {
	setTimeout(() => void apagar(client, exclusao), Math.max(0, exclusao.apagarEm - Date.now()));
}

async function apagar(client: Client, { canalId, mensagemId }: ExclusaoAgendada) {
	try {
		await insistir(() => apagarMensagem(client, canalId, mensagemId));
	} catch (e) {
		console.warn('Não consegui apagar a mensagem de boas-vindas:', e instanceof Error ? e.message : e);
	} finally {
		removerExclusao(mensagemId);
	}
}

/** Chamado quando o bot liga: reagenda as exclusões que ficaram pendentes. */
export function retomarExclusoes(client: Client) {
	for (const exclusao of listarExclusoes()) programar(client, exclusao);
}
