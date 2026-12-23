import type { ModalSubmitInteraction } from 'discord.js';
import { guardarImagem } from '../armazenamento';
import { abrirLink, lerAte } from './baixar';
import { valorDoCampo } from './ui';
import { ErroDeUsuario } from './validacao';

/** Os links e as imagens que a equipe envia nos formulários. */

// 8 MB deixa folga para o bot caber em hospedagens com 100 MB de RAM
export const LIMITE_IMAGEM_MB = 8;
const LIMITE_IMAGEM = LIMITE_IMAGEM_MB * 1024 * 1024;
const TIPOS_IMAGEM: Record<string, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/gif': 'gif',
	'image/webp': 'webp',
};

/** Aceita só endereços http(s) completos. */
export function lerLink(texto: string): URL | null {
	try {
		const url = new URL(texto.trim());
		return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
	} catch {
		return null;
	}
}

export const ehLinkDeImagem = (url: URL) => /\.(png|jpe?g|gif|webp)$/i.test(url.pathname);

/** Links de anexos do Discord expiram, então essas imagens são baixadas e reenviadas como arquivo. */
export const ehAnexoDoDiscord = (url: URL) =>
	['cdn.discordapp.com', 'media.discordapp.net'].includes(url.hostname) &&
	/^\/(ephemeral-)?attachments\//.test(url.pathname);

/** O nome do arquivo no fim do link. */
export function nomeDoLink(url: URL, padrao: string): string {
	const nome = url.pathname.split('/').pop() || padrao;
	try {
		return decodeURIComponent(nome);
	} catch {
		// Um % solto no nome
		return nome;
	}
}

const erroDeTamanho = () => new ErroDeUsuario(`a imagem passa de ${LIMITE_IMAGEM_MB} MB`);

/** Baixa uma imagem de um link que alguém escreveu ou de um arquivo enviado. */
export async function baixarImagem(url: string): Promise<{ dados: Buffer; extensao: string }> {
	const r = await abrirLink(url, { signal: AbortSignal.timeout(20_000) });
	const recusar = async (motivo: string): Promise<never> => {
		await r.body?.cancel().catch(() => {});
		throw new ErroDeUsuario(motivo);
	};
	if (!r.ok) return recusar(`o endereço da imagem respondeu com erro ${r.status}`);
	const tipo = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	const extensao = Object.hasOwn(TIPOS_IMAGEM, tipo) ? TIPOS_IMAGEM[tipo] : null;
	if (!extensao) return recusar('o arquivo não é uma imagem PNG, JPG, GIF ou WEBP');
	const dados = await lerAte(r, LIMITE_IMAGEM);
	if (!dados) throw erroDeTamanho();
	return { dados, extensao };
}

/** Uma imagem escolhida pela equipe: guardada no bot (e o nome dela) ou só o link. */
export type ImagemEnviada = { arquivo: string; nome: string } | { url: string };

/**
 * A imagem que a pessoa pôs nos campos "arquivo" e "link" de um formulário (null = não pôs nenhuma; ErroDeUsuario = não
 * serve). Um arquivo, ou um anexo do Discord, que expira, fica guardado no bot; de um link direto fica só o link.
 * Salve logo em seguida, sem esperar nada no meio: um arquivo que nada usa é apagado como sobra.
 */
export async function imagemDoFormulario(i: ModalSubmitInteraction<'cached'>): Promise<ImagemEnviada | null> {
	const guardar = async (endereco: string, nome: string): Promise<ImagemEnviada> => {
		if (!i.deferred && !i.replied) await i.deferUpdate();
		const { dados, extensao } = await baixarImagem(endereco);
		return { arquivo: guardarImagem(dados, extensao), nome };
	};
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	if (arquivo) {
		if (arquivo.size > LIMITE_IMAGEM) throw erroDeTamanho();
		return guardar(arquivo.url, arquivo.name);
	}
	const link = valorDoCampo(i, 'link').trim();
	if (!link) return null;
	const url = lerLink(link);
	if (!url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
	if (ehAnexoDoDiscord(url)) return guardar(url.href, nomeDoLink(url, 'imagem'));
	if (!ehLinkDeImagem(url)) throw new ErroDeUsuario('use um link direto que termine em .png, .jpg, .gif ou .webp, ou envie o arquivo');
	return { url: url.href };
}
