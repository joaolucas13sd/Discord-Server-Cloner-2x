import { ButtonStyle, DiscordAPIError, MediaGalleryBuilder, MessageFlags, RESTJSONErrorCodes, type AttachmentPayload, type Guild, type MessageCreateOptions } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import type { MensagensPermanentes } from '../registro/registro';
import { prepararImagem } from '../tickets/mensagens';
import { ENVIAR, nomesFaltando } from '../util/canais';
import { apagarMensagem, assinaturaDe, mandar, mensagemExiste } from '../util/discord';
import { comTrava } from '../util/trava';
import { botao, canalDeTexto, container, encurtar, linha, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { MAX_PAINEIS, lerConfig, mudarConfig, preencher } from './dados';
import { ID_VERIF } from './ids';

/** O painel de verificação que fica nos canais: montar, publicar, atualizar e mandar de novo depois de um backup. */

export function mensagemDoPainel(guild: Guild): MessageCreateOptions & { files: AttachmentPayload[] } {
	const a = lerConfig(guild.id).aparencia;
	const valores = { servidor: escrito(guild.name, 80) };
	const imagem = prepararImagem(a.imagem, 'verificacao');
	const itens: ItemDoContainer[] = [
		...(imagem ? [new MediaGalleryBuilder().addItems((m) => m.setURL(imagem.url).setDescription(trecho(a.titulo, 200)))] : []),
		texto(`## ${preencher(a.titulo, valores)}\n${preencher(a.texto, valores)}`.slice(0, 3800)),
		texto(`-# ${icone('escudo')} Login oficial do Discord: só vejo o seu nome e o seu ID.`),
		separador(),
		linha(
			botao(ID_VERIF.comecar, encurtar(a.botao, 80), { estilo: ButtonStyle.Success, emoji: icone('verificado') }),
			...(a.porque ? [botao(ID_VERIF.porque, 'Por que verificar?', { emoji: icone('ajuda') })] : []),
		),
	];
	return { components: [container(itens, a.cor)], files: imagem?.arquivo ? [imagem.arquivo] : [], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

/** O que falta para eu publicar nesse canal (null = nada). */
export function faltaNoCanal(guild: Guild, canalId: string): string | null {
	const canal = canalDeTexto(guild, canalId);
	if (!canal) return 'esse canal não existe mais ou não é de texto';
	const { imagem } = lerConfig(guild.id).aparencia;
	const falta = nomesFaltando(guild, canal, imagem && 'arquivo' in imagem ? [...ENVIAR, 'AttachFiles'] : ENVIAR);
	return falta.length ? `não consigo mandar em ${canal}: falta a permissão ${falta.join(' e ')}` : null;
}

const travado = <T>(guild: Guild, fazer: () => Promise<T>) => comTrava(`auth-paineis:${guild.id}`, fazer);

/** Manda (ou atualiza, se já estiver lá) o painel num canal. null = deu certo. */
const porNoCanal = async (guild: Guild, canalId: string): Promise<string | null> => {
	const falta = faltaNoCanal(guild, canalId);
	const canal = canalDeTexto(guild, canalId);
	if (falta || !canal) return falta ?? 'esse canal não existe mais';
	const msg = mensagemDoPainel(guild);
	const antes = lerConfig(guild.id).paineis.find((p) => p.canalId === canalId);
	if (antes) {
		try {
			// attachments: [] tira a imagem antiga; a de agora vai de novo em files
			await canal.messages.edit(antes.mensagemId, { components: msg.components, files: msg.files, attachments: [], allowedMentions: { parse: [] } });
			return null;
		} catch (e) {
			if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) return `não consegui atualizar o painel em ${canal}: ${explicarErro(e)}`;
		}
	}
	try {
		const { id: mensagemId } = await mandar(canal, msg, { vezes: 1 });
		mudarConfig(guild.id, (c) => {
			const outros = c.paineis.filter((p) => p.canalId !== canalId);
			if (!outros.length) c.visual = assinaturaDe(msg);
			c.paineis = [...outros, { canalId, mensagemId }];
		});
		return null;
	} catch (e) {
		return `não consegui mandar o painel em ${canal}: ${explicarErro(e)}`;
	}
};

export const publicarPainel = (guild: Guild, canalId: string): Promise<string | null> =>
	travado(guild, async () => {
		const { paineis } = lerConfig(guild.id);
		if (paineis.length >= MAX_PAINEIS && !paineis.some((p) => p.canalId === canalId)) return `dá para ter até ${MAX_PAINEIS} painéis: tire um antes`;
		return porNoCanal(guild, canalId);
	});

/** Atualiza os painéis publicados. Devolve o que não deu certo. */
export const atualizarPaineis = (guild: Guild): Promise<string[]> =>
	travado(guild, async () => {
		const visual = assinaturaDe(mensagemDoPainel(guild));
		const erros: string[] = [];
		for (const p of lerConfig(guild.id).paineis) {
			if (canalDeTexto(guild, p.canalId)) {
				const erro = await porNoCanal(guild, p.canalId);
				if (erro) erros.push(erro);
			} else mudarConfig(guild.id, (c) => (c.paineis = c.paineis.filter((x) => x.canalId !== p.canalId)));
		}
		if (!erros.length) mudarConfig(guild.id, (c) => (c.visual = visual));
		return erros;
	});

/**
 * O painel mudou de jeito sem ninguém mexer nele (uma atualização do bot, os ícones de outra cor): refaz os que estão nos
 * canais. Um que a equipe apagou não volta. Devolve quantos; o que o Discord recusar fica para a próxima vez que eu ligar.
 */
export const refazerPaineis = (guild: Guild): Promise<number> =>
	travado(guild, async () => {
		const { paineis, visual: noCanal } = lerConfig(guild.id);
		const visual = assinaturaDe(mensagemDoPainel(guild));
		if (!paineis.length || visual === noCanal) return 0;
		let feitos = 0;
		const erros: string[] = [];
		for (const p of paineis) {
			const canal = canalDeTexto(guild, p.canalId);
			if (!canal || !(await mensagemExiste(canal, p.mensagemId))) continue;
			const erro = await porNoCanal(guild, canal.id);
			if (erro) erros.push(erro);
			else feitos++;
		}
		if (erros.length) console.warn(`Não consegui refazer o painel de verificação de "${guild.name}": ${erros.join('; ')}`);
		else mudarConfig(guild.id, (c) => (c.visual = visual));
		return feitos;
	});

/** Tira o painel de um canal. null = deu certo (ou não havia nenhum). */
export const tirarPainel = (guild: Guild, canalId: string): Promise<string | null> =>
	travado(guild, async () => {
		const p = lerConfig(guild.id).paineis.find((x) => x.canalId === canalId);
		if (!p) return null;
		try {
			await apagarMensagem(guild.client, p.canalId, p.mensagemId);
		} catch (e) {
			return `não consegui apagar o painel de <#${canalId}>: ${explicarErro(e)}`;
		}
		mudarConfig(guild.id, (c) => (c.paineis = c.paineis.filter((x) => x.canalId !== canalId)));
		return null;
	});

/** Os painéis publicados, para o backup das mensagens (src/permanentes): um que sumiu do canal é publicado de novo. */
export const paineisPublicados: MensagensPermanentes = {
	listar: (guild) => lerConfig(guild.id).paineis.map((p) => ({ chave: p.canalId, nome: 'Painel de verificação', tipo: 'painel', ...p })),
	async refazer(guild, _chave, canalId) {
		if (!canalId) return null;
		if (!canalDeTexto(guild, canalId)) {
			mudarConfig(guild.id, (c) => (c.paineis = c.paineis.filter((p) => p.canalId !== canalId)));
			return { erro: 'o canal do painel foi apagado: publique em outro no painel do Auth' };
		}
		const erro = await publicarPainel(guild, canalId);
		if (erro) return { erro };
		return lerConfig(guild.id).paineis.find((p) => p.canalId === canalId) ?? null;
	},
};

/** Quantos painéis publicados continuam no lugar (o canal existe). */
export const paineisNoAr = (guild: Guild): string[] => lerConfig(guild.id).paineis.filter((p) => canalDeTexto(guild, p.canalId)).map((p) => p.canalId);
