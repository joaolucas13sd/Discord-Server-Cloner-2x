import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	PermissionFlagsBits,
	type Guild,
	type GuildMember,
	type MessageActionRowComponentBuilder,
} from 'discord.js';
import { imagemExiste, LIMITE_MODELOS } from '../armazenamento';
import type { Modelo, Rascunho } from '../tipos';
import { corHex } from '../util/validacao';
import {
	botao,
	canalDeTexto,
	container,
	linha,
	lista,
	opcao,
	painel,
	secao,
	separador,
	texto,
	trecho,
	type ItemDoContainer,
} from '../util/ui';
import { CORES, FORMATOS, ID, MAX_BOTOES, temConteudo, temTexto } from './base';
import { LIMITE_TEXTO_V2, tamanhoTextoV2 } from './mensagem';

interface Contexto {
	guild: Guild;
	member: GuildMember;
	/** Mensagem curta mostrada no topo (ex.: "✅ Modelo salvo"). */
	aviso?: string;
}

const hostDe = (url: string) => {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return url;
	}
};

export function nomeDaCor(cor: number) {
	const preset = CORES.find((c) => c.valor === cor);
	return preset ? `${preset.emoji} ${preset.nome}` : `🎨 ${corHex(cor)}`;
}

/** O que ainda impede o envio, em frases curtas ("escolher o canal"). */
export function pendencias(r: Rascunho, guild: Guild, member: GuildMember): string[] {
	const falta: string[] = [];

	if (!temTexto(r)) falta.push('escrever um título ou uma descrição');
	else if (r.formato !== 'embed' && tamanhoTextoV2(r) > LIMITE_TEXTO_V2) {
		falta.push(`encurtar o texto (no formato ${FORMATOS[r.formato].nome} cabem até 4.000 caracteres)`);
	}
	if (r.imagem?.arquivo && !imagemExiste(r.imagem.arquivo)) falta.push('escolher a imagem de novo');

	const cargo = r.cargoId ? guild.roles.cache.get(r.cargoId) : undefined;
	if (r.mencao === 'cargo' && !cargo) {
		falta.push(r.cargoId ? 'escolher outro cargo (o escolhido foi apagado)' : 'escolher o cargo da menção');
	}

	const canal = canalDeTexto(guild, r.canalId);
	if (!r.canalId) falta.push('escolher o canal');
	else if (!canal) falta.push('escolher outro canal (o escolhido não existe mais)');
	else {
		const me = guild.members.me!;
		const permissoes = canal.permissionsFor(me);
		const semPermissao: string[] = [];
		if (!permissoes.has(PermissionFlagsBits.ViewChannel)) semPermissao.push('Ver canal');
		if (!permissoes.has(PermissionFlagsBits.SendMessages)) semPermissao.push('Enviar mensagens');
		if (r.formato === 'embed' && !permissoes.has(PermissionFlagsBits.EmbedLinks)) semPermissao.push('Inserir links');
		if (r.imagem?.arquivo && !permissoes.has(PermissionFlagsBits.AttachFiles)) semPermissao.push('Anexar arquivos');
		if (semPermissao.length) falta.push(`me dar permissão em ${canal}: ${semPermissao.join(', ')}`);

		// @everyone, @here e cargos não mencionáveis exigem a permissão "Mencionar todos"
		const mencionaTodos =
			r.mencao === 'everyone' || r.mencao === 'here' || (r.mencao === 'cargo' && cargo && !cargo.mentionable);
		if (mencionaTodos) {
			if (!canal.permissionsFor(member).has(PermissionFlagsBits.MentionEveryone)) {
				falta.push('ter permissão para mencionar todos (você não tem nesse canal)');
			} else if (!permissoes.has(PermissionFlagsBits.MentionEveryone)) {
				falta.push('me dar a permissão "Mencionar @everyone, @here e todos os cargos"');
			}
		}
	}
	return falta;
}

// ---------- Editor ----------

function resumoTexto(r: Rascunho) {
	const titulo = r.titulo ? `“${trecho(r.titulo)}”` : 'sem título';
	const descricao = r.descricao ? `${r.descricao.length.toLocaleString('pt-BR')} caracteres` : 'vazia';
	return `**Texto**\n-# Título · ${titulo}\n-# Descrição · ${descricao}`;
}

function resumoImagem(r: Rascunho) {
	if (!r.imagem) return '**Imagem**\n-# Nenhuma imagem';
	const posicao = r.imagem.posicao === 'grande' ? 'Imagem grande' : 'Miniatura';
	const origem = r.imagem.arquivo
		? `arquivo ${trecho(r.imagem.nome ?? 'enviado', 40)}`
		: `link de ${trecho(hostDe(r.imagem.url ?? ''), 40)}`;
	return `**Imagem**\n-# ${posicao} · ${origem}`;
}

function resumoAparencia(r: Rascunho) {
	let cor = r.cor === null ? 'sem cor' : nomeDaCor(r.cor);
	if (r.cor !== null && r.formato === 'texto') cor += ' (não aparece no Texto simples)';
	const linhas = [`-# Cor · ${cor}`];
	if (r.rodape) linhas.push(`-# Rodapé · “${trecho(r.rodape, 50)}”`);
	if (r.mostrarData) linhas.push('-# Mostra a data e a hora do envio');
	return `**Aparência**\n${linhas.join('\n')}`;
}

function resumoBotoes(r: Rascunho) {
	const cabecalho = `**Botões de link** · ${r.botoes.length}/${MAX_BOTOES}`;
	if (!r.botoes.length) return `${cabecalho}\n-# Nenhum botão. Eles ficam embaixo do anúncio e podem ter emoji.`;
	const itens = r.botoes.map(
		(b, i) => `-# ${i + 1}. ${b.emoji ? `${b.emoji} ` : ''}${trecho(b.texto, 40)} → ${trecho(hostDe(b.url), 40)}`,
	);
	return `${cabecalho}\n${itens.join('\n')}\n-# Toque em um botão abaixo para editar ou remover.`;
}

function resumoEnvio(r: Rascunho, guild: Guild) {
	const canal = canalDeTexto(guild, r.canalId);
	const linhaCanal = !r.canalId
		? 'nenhum — escolha antes de enviar'
		: canal
			? `${canal}`
			: 'o canal escolhido não existe mais';
	const mencoes = {
		ninguem: 'ninguém',
		everyone: '@everyone',
		here: '@here',
		cargo: r.cargoId && guild.roles.cache.has(r.cargoId) ? `<@&${r.cargoId}>` : 'um cargo — escolha qual',
	};
	const linhas = [`-# Canal · ${linhaCanal}`, `-# Menção · ${mencoes[r.mencao]}`];
	if (r.publicar && canal?.type === ChannelType.GuildAnnouncement) {
		linhas.push('-# Também publica para os servidores que seguem o canal');
	}
	return `**Envio**\n${linhas.join('\n')}`;
}

export function painelEditor(r: Rascunho, ctx: Contexto) {
	const falta = pendencias(r, ctx.guild, ctx.member);
	const semTexto = !temTexto(r);

	const itens: ItemDoContainer[] = [
		texto('## 📋 Novo anúncio\n-# cada mudança fica salva no rascunho · **Pré-visualizar** mostra como vai ficar'),
	];
	if (ctx.aviso) itens.push(texto(ctx.aviso));
	itens.push(
		linha(
			lista(
				ID.formato,
				...Object.entries(FORMATOS).map(([valor, f]) =>
					opcao(valor, f.nome, { emoji: f.emoji, descricao: f.descricao, padrao: valor === r.formato }),
				),
			),
		),
		separador(),
		texto(resumoTexto(r)),
		linha(botao(ID.texto, 'Editar texto', { estilo: ButtonStyle.Primary, emoji: '✏️' })),
		secao(resumoImagem(r), botao(ID.imagem, 'Imagem', { emoji: '🖼️' })),
		secao(resumoAparencia(r), botao(ID.aparencia, 'Aparência', { emoji: '🖌️' })),
		separador(),
		secao(
			resumoBotoes(r),
			botao(ID.botaoNovo, 'Adicionar', { emoji: '➕', desativado: r.botoes.length >= MAX_BOTOES }),
		),
	);
	if (r.botoes.length) {
		// Sem o emoji do usuário aqui: um emoji inválido derrubaria o painel inteiro
		itens.push(
			linha(
				...r.botoes.map((b, i) =>
					botao(`${ID.botaoEditar}:${i}`, `${i + 1}. ${b.texto}`.slice(0, 80), { emoji: '✏️' }),
				),
			),
		);
	}
	itens.push(
		separador(),
		texto(resumoEnvio(r, ctx.guild)),
		linha(botao(ID.envio, '# Canal e menção')),
		separador(),
		linha(
			botao(ID.previa, 'Pré-visualizar', { emoji: '👁️', desativado: semTexto }),
			botao(ID.salvarModelo, 'Salvar modelo', { emoji: '🔖', desativado: semTexto }),
		),
		texto(
			falta.length
				? `-# Para enviar falta: ${falta.join(' · ')}`
				: '-# ✅ Tudo pronto. Confira na pré-visualização e envie.',
		),
		linha(botao(ID.enviar, 'Enviar', { estilo: ButtonStyle.Success, emoji: '✅', desativado: falta.length > 0 })),
	);

	return painel(container(itens, r.cor), linha(botao(ID.voltar, 'Voltar', { emoji: '◀️' })));
}

// ---------- Início ----------

export function painelInicio(ctx: { rascunho?: Rascunho; modelos: Modelo[]; aviso?: string }) {
	const itens: ItemDoContainer[] = [
		texto('## 📢 Anúncios\n-# crie, pré-visualize e envie anúncios sem sair do Discord'),
	];
	if (ctx.aviso) itens.push(texto(ctx.aviso));
	itens.push(separador());

	const r = ctx.rascunho && temConteudo(ctx.rascunho) ? ctx.rascunho : undefined;
	if (r) {
		const titulo = r.titulo ? `“${trecho(r.titulo, 50)}”` : 'sem título';
		itens.push(
			secao(
				`**Rascunho salvo**\n-# ${titulo} · editado <t:${Math.floor(r.atualizadoEm / 1000)}:R>`,
				botao(ID.continuar, 'Continuar', { estilo: ButtonStyle.Primary, emoji: '✏️' }),
			),
			linha(botao(ID.descartar, 'Descartar e começar do zero', { estilo: ButtonStyle.Danger, emoji: '🗑️' })),
		);
	} else {
		itens.push(
			secao(
				'**Novo anúncio**\n-# Comece do zero e veja como vai ficar antes de enviar.',
				botao(ID.novo, 'Criar', { estilo: ButtonStyle.Primary, emoji: '➕' }),
			),
		);
	}

	itens.push(separador());
	const n = ctx.modelos.length;
	const explicacao = n
		? `Escolha um modelo para começar um anúncio a partir dele.${r ? ' Isso substitui o rascunho salvo.' : ''}`
		: 'Nenhum modelo ainda. No editor, use **Salvar modelo** para guardar um anúncio e usar de novo depois.';
	itens.push(texto(`**Modelos do servidor** · ${n}/${LIMITE_MODELOS}\n-# ${explicacao}`));
	if (n) {
		itens.push(
			linha(
				lista(
					ID.usarModelo,
					...ctx.modelos.map((m) =>
						opcao(m.nome, m.nome, {
							emoji: FORMATOS[m.anuncio.formato].emoji,
							descricao: m.anuncio.titulo || 'sem título',
						}),
					),
				).setPlaceholder('Usar um modelo…'),
			),
			linha(botao(ID.apagarModelo, 'Apagar um modelo', { emoji: '🗑️' })),
		);
	}
	return painel(container(itens));
}

// ---------- Depois do envio ----------

export function painelEnviado(info: { url: string; canalId: string; publicado: boolean | null }) {
	const linhas = ['## ✅ Anúncio enviado', `-# em <#${info.canalId}> · <t:${Math.floor(Date.now() / 1000)}:R>`];
	if (info.publicado === true) linhas.push('-# 📢 Também foi publicado para os servidores que seguem o canal.');
	if (info.publicado === false) linhas.push('-# ⚠️ Não consegui publicar para os servidores que seguem o canal.');

	const acoes = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
		new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(info.url).setLabel('Ver mensagem').setEmoji('🔗'),
		botao(ID.reaproveitar, 'Reaproveitar', { emoji: '♻️' }),
		botao(ID.novo, 'Novo anúncio', { estilo: ButtonStyle.Primary, emoji: '➕' }),
	);
	return painel(container([texto(linhas.join('\n')), acoes], 0x57f287), linha(botao(ID.voltar, 'Voltar', { emoji: '◀️' })));
}
