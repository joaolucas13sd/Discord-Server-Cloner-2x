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
import { ID_AG } from '../agendamentos/ids';
import { descreverHorario, nomeDoFuso } from '../agendamentos/tempo';
import { LIMITE_AGENDAMENTOS, LIMITE_MODELOS, imagemExiste, obterAgendamento, videoExiste } from '../armazenamento';
import { emojiDoBotao, emojisDoAplicativo, galeria, icone, iconesProntos } from '../emojis';
import { ID_PAINEL, botaoPainel } from '../painel/ids';
import type { Agendamento, Modelo, Rascunho } from '../tipos';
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
import { CORES, FORMATOS, ID, MAX_BOTOES, nomeDoVideo, soVideo, temConteudo, temDivisoria, temOEssencial, temTexto } from './base';
import { LIMITE_TEXTO_V2, blocosDeTexto, tamanhoTextoV2 } from './mensagem';
import { formatarTamanho } from './video';

interface Contexto {
	guild: Guild;
	member: GuildMember;
	/** Mensagem curta mostrada no topo (ex.: "Modelo salvo"). */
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
	return preset ? `${icone(preset.icone)} ${preset.nome}` : `${icone('aparencia')} ${corHex(cor)}`;
}

/** A mensagem automática que este rascunho está editando, se ela ainda existir. */
export function agendamentoEmEdicao(r: Rascunho, guild: Guild): Agendamento | undefined {
	return r.agendamentoId ? obterAgendamento(r.agendamentoId, guild.id) : undefined;
}

/** O nome da mensagem automática: o título, a primeira linha do texto ou, no Só vídeo e botões, o vídeo. */
const nomeCruDoAgendamento = (a: Agendamento) =>
	soVideo(a.mensagem)
		? `Vídeo ${nomeDoVideo(a.mensagem)}`
		: a.mensagem.titulo || a.mensagem.descricao.split('\n').find((l) => l.trim()) || 'Mensagem sem título';

/** Para textos do painel (com Markdown escapado). */
export const nomeDoAgendamento = (a: Agendamento) => trecho(nomeCruDoAgendamento(a), 50);

/** Para menus de seleção, que não usam Markdown: sem as barras do escape (ex.: Video_1.mp4). */
export function nomeDoAgendamentoNoMenu(a: Agendamento): string {
	const nome = nomeCruDoAgendamento(a).replace(/\s+/g, ' ').trim() || 'Mensagem sem título';
	return nome.length > 50 ? `${nome.slice(0, 49)}…` : nome;
}

/** O que ainda impede o envio, em frases curtas ("escolher o canal"). */
export function pendencias(r: Rascunho, guild: Guild, member: GuildMember): string[] {
	const falta: string[] = [];
	// No Só vídeo e botões o texto e a imagem não vão na mensagem: o que precisa é o vídeo
	const soOVideo = soVideo(r);

	if (soOVideo) {
		if (!r.video) falta.push('escolher o vídeo');
	} else if (!temTexto(r)) falta.push('escrever um título ou uma descrição');
	else if (r.formato !== 'embed' && tamanhoTextoV2(r, guild) > LIMITE_TEXTO_V2) {
		falta.push(`encurtar o texto (no formato ${FORMATOS[r.formato].nome} cabem até 4.000 caracteres)`);
	}
	if (!soOVideo && r.imagem?.arquivo && !imagemExiste(r.imagem.arquivo)) falta.push('escolher a imagem de novo');
	if (r.video?.arquivo && !videoExiste(r.video.arquivo)) falta.push('escolher o vídeo de novo');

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
		if (((!soOVideo && r.imagem?.arquivo) || r.video?.arquivo) && !permissoes.has(PermissionFlagsBits.AttachFiles)) {
			semPermissao.push('Anexar arquivos');
		}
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
	const linhas = [`-# Título · ${titulo}`, `-# Descrição · ${descricao}`];
	if (r.formato !== 'embed') {
		const divisorias = blocosDeTexto(r.descricao).length - 1;
		if (divisorias > 0) linhas.push(`-# ${divisorias === 1 ? '1 linha divisória' : `${divisorias} linhas divisórias`} no texto`);
	}
	return `**Texto**\n${linhas.join('\n')}`;
}

function resumoMidia(r: Rascunho) {
	const linhas: string[] = [];
	if (!r.imagem) linhas.push('-# Imagem · nenhuma');
	else {
		const posicao = r.imagem.posicao === 'grande' ? 'grande' : 'miniatura';
		const origem = r.imagem.arquivo
			? `arquivo ${trecho(r.imagem.nome ?? 'enviado', 40)}`
			: `link de ${trecho(hostDe(r.imagem.url ?? ''), 40)}`;
		linhas.push(`-# Imagem · ${posicao} · ${origem}`);
	}

	const video = r.video;
	if (!video) linhas.push('-# Vídeo · nenhum');
	else if (video.youtube) {
		const nome = video.youtube.titulo ? `“${trecho(video.youtube.titulo, 50)}”` : video.youtube.id;
		linhas.push(`-# Vídeo · YouTube · ${nome}`);
		linhas.push(
			r.formato === 'embed'
				? '-# No Embed clássico o link vai na mensagem e o Discord mostra o player'
				: '-# Aparece a capa do vídeo com um botão para assistir',
		);
	} else {
		const tamanho = video.tamanho ? ` · ${formatarTamanho(video.tamanho)}` : '';
		linhas.push(`-# Vídeo · arquivo ${trecho(video.nome ?? 'enviado', 40)}${tamanho}`);
		if (r.formato === 'embed') linhas.push('-# No Embed clássico o vídeo fica fora da caixa');
	}
	// Quem quer mandar só o vídeo costuma deixar o texto vazio (ou com um caractere só)
	if (video && !r.titulo && r.descricao.trim().length <= 3) {
		linhas.push(`-# ${icone('info')} Para mandar só o vídeo e os botões, sem texto, escolha **${FORMATOS.video.nome}** no menu do topo.`);
	}
	return `**Imagem e vídeo**\n${linhas.join('\n')}`;
}

/** No formato Só vídeo e botões: o vídeo e o que fica guardado sem aparecer. */
function resumoSoVideo(r: Rascunho) {
	const v = r.video;
	const linhas: string[] = [];
	if (!v) linhas.push('-# Vídeo · nenhum ainda. Toque em **Vídeo** para enviar do aparelho ou colar um link.');
	else if (v.youtube) {
		linhas.push(`-# Vídeo · YouTube · ${v.youtube.titulo ? `“${trecho(v.youtube.titulo, 50)}”` : v.youtube.id}`);
		linhas.push('-# Aparece a capa do vídeo com um botão para assistir');
	} else {
		const tamanho = v.tamanho ? ` · ${formatarTamanho(v.tamanho)}` : '';
		linhas.push(`-# Vídeo · arquivo ${trecho(v.nome ?? 'enviado', 40)}${tamanho}`);
	}
	linhas.push('-# A mensagem leva só o vídeo e os botões, sem texto e sem caixa em volta.');
	if (r.titulo || r.descricao || r.imagem || r.rodape || r.mostrarData || r.cor !== null) {
		linhas.push('-# O texto, a imagem e a aparência continuam guardados no rascunho, mas não aparecem neste formato.');
	}
	return `**Vídeo**\n${linhas.join('\n')}`;
}

function resumoLinha(r: Rascunho) {
	const quando = r.botoes.length ? '' : ' Aparece quando o anúncio tiver botões.';
	return `**Linha antes dos botões** · ${temDivisoria(r) ? 'sim' : 'não'}\n-# Um risco separando o vídeo dos botões.${quando}`;
}

function resumoAparencia(r: Rascunho) {
	let cor = r.cor === null ? 'sem cor' : nomeDaCor(r.cor);
	if (r.cor !== null && r.formato === 'texto') cor += ' (não aparece no Texto simples)';
	const linhas = [`-# Cor · ${cor}`];
	if (r.formato !== 'embed') linhas.push(`-# Linha antes dos botões · ${temDivisoria(r) ? 'sim' : 'não'}`);
	if (r.rodape) linhas.push(`-# Rodapé · “${trecho(r.rodape, 50)}”`);
	if (r.mostrarData) linhas.push('-# Mostra a data e a hora do envio');
	return `**Aparência**\n${linhas.join('\n')}`;
}

function resumoBotoes(r: Rascunho, guild: Guild) {
	const cabecalho = `**Botões de link** · ${r.botoes.length}/${MAX_BOTOES}`;
	if (!r.botoes.length) return `${cabecalho}\n-# Nenhum botão. Eles ficam embaixo do anúncio e podem ter emoji.`;
	const itens = r.botoes.map((b, i) => {
		const emoji = emojiDoBotao(b.emoji, guild);
		return `-# ${i + 1}. ${emoji ? `${emoji} ` : ''}${trecho(b.texto, 40)} → ${trecho(hostDe(b.url), 40)}`;
	});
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
	// Sem o essencial (texto, ou o vídeo no Só vídeo e botões) não há o que pré-visualizar nem salvar
	const semEssencial = !temOEssencial(r);
	const agendamento = agendamentoEmEdicao(r, ctx.guild);

	const cabecalho = agendamento
		? [
				`## ${icone('agendar')} Editando mensagem automática`,
				`-# “${nomeDoAgendamento(agendamento)}” · ${descreverHorario(agendamento)}`,
				'-# as mudanças só valem quando você tocar em **Salvar**',
			]
		: [
				`## ${icone('anuncio')} Novo anúncio`,
				'-# cada mudança fica salva no rascunho · **Pré-visualizar** mostra como vai ficar',
			];
	if (ctx.aviso) cabecalho.push(ctx.aviso);

	const itens: ItemDoContainer[] = [
		texto(cabecalho.join('\n')),
		linha(
			lista(
				ID.formato,
				...Object.entries(FORMATOS).map(([valor, f]) =>
					opcao(valor, f.nome, { emoji: icone(f.icone), descricao: f.descricao, padrao: valor === r.formato }),
				),
			),
		),
		separador(),
		...(soVideo(r)
			? [
					texto(resumoSoVideo(r)),
					linha(botao(ID.video, 'Vídeo', { estilo: r.video ? ButtonStyle.Secondary : ButtonStyle.Primary, emoji: icone('video') })),
					secao(
						resumoLinha(r),
						botao(ID.linha, temDivisoria(r) ? 'Tirar a linha' : 'Pôr a linha', { emoji: icone(temDivisoria(r) ? 'proibido' : 'mais') }),
					),
				]
			: [
					texto(resumoTexto(r)),
					linha(
						botao(ID.texto, 'Editar texto', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
						botao(ID.icones, 'Ícones', { emoji: icone('brilho') }),
					),
					texto(resumoMidia(r)),
					linha(
						botao(ID.imagem, 'Imagem', { emoji: icone('imagem') }),
						botao(ID.video, 'Vídeo', { emoji: icone('video') }),
					),
					secao(resumoAparencia(r), botao(ID.aparencia, 'Aparência', { emoji: icone('aparencia') })),
				]),
		separador(),
		secao(
			resumoBotoes(r, ctx.guild),
			botao(ID.botaoNovo, 'Adicionar', { emoji: icone('mais'), desativado: r.botoes.length >= MAX_BOTOES }),
		),
	];
	if (r.botoes.length) {
		// Sem o emoji do usuário aqui: um emoji inválido derrubaria o painel inteiro
		itens.push(
			linha(
				...r.botoes.map((b, i) =>
					botao(`${ID.botaoEditar}:${i}`, `${i + 1}. ${b.texto}`.slice(0, 80), { emoji: icone('editar') }),
				),
			),
		);
	}

	const acao = agendamento ? 'salvar' : 'enviar';
	itens.push(
		separador(),
		texto(resumoEnvio(r, ctx.guild)),
		linha(botao(ID.envio, 'Canal e menção', { emoji: icone('canal') })),
		separador(),
		linha(
			botao(ID.previa, 'Pré-visualizar', { emoji: icone('olho'), desativado: semEssencial }),
			botao(ID.salvarModelo, 'Salvar modelo', { emoji: icone('modelo'), desativado: semEssencial }),
		),
		texto(
			falta.length
				? `-# Para ${acao} falta: ${falta.join(' · ')}`
				: agendamento
					? `-# ${icone('check')} Tudo pronto. Toque em **Salvar** para escolher o horário e guardar as mudanças.`
					: `-# ${icone('check')} Tudo pronto. Envie agora ou agende para um horário.`,
		),
		agendamento
			? linha(
					botao(ID.agendar, 'Salvar', { estilo: ButtonStyle.Success, emoji: icone('check'), desativado: falta.length > 0 }),
					botao(ID.cancelarEdicao, 'Cancelar edição', { emoji: icone('fechar') }),
				)
			: linha(
					botao(ID.enviar, 'Enviar', { estilo: ButtonStyle.Success, emoji: icone('enviar'), desativado: falta.length > 0 }),
					botao(ID.agendar, 'Agendar', { estilo: ButtonStyle.Primary, emoji: icone('agendar'), desativado: falta.length > 0 }),
				),
	);

	return painel(container(itens, r.cor), linha(botao(ID.voltar, 'Voltar', { emoji: icone('voltar') })));
}

// ---------- Galeria de ícones ----------

/** Galeria de ícones. Aberta pelo /painel, ganha o botão de voltar para ele. */
export function painelIcones(opcoes: { voltar?: boolean } = {}) {
	const textos = [
		[
			`## ${icone('brilho')} Ícones`,
			'-# escreva `:nome:` no texto do anúncio, no rodapé ou no emoji de um botão · ex.: `:loja:`',
			'-# emojis do seu servidor também funcionam assim, pelo nome',
		].join('\n'),
	];
	if (!iconesProntos()) {
		textos.push(`-# ${icone('relogio')} Os ícones ainda estão sendo preparados; por enquanto aparecem emojis comuns.`);
	}
	for (const grupo of galeria()) {
		textos.push(`**${grupo.titulo}**\n${grupo.itens.map((i) => `${i.emoji} ${i.nome}`).join(' · ')}`);
	}

	// Emojis que você enviou ao aplicativo no Developer Portal: mostra os que couberem no limite de texto
	const extras = emojisDoAplicativo();
	if (extras.length) {
		const cabecalho = `**Emojis do seu aplicativo** · ${extras.length}`;
		const rodape = (resto: number) => `\n-# … e mais ${resto}. Todos funcionam pelo nome, como \`:${extras[0].nome}:\`.`;
		let espaco = 3900 - textos.join('').length - cabecalho.length - rodape(extras.length).length;
		const cabem: string[] = [];
		for (const e of extras) {
			const item = `${e.emoji} ${e.nome}`;
			if (item.length + 3 > espaco) break;
			cabem.push(item);
			espaco -= item.length + 3;
		}
		const resto = extras.length - cabem.length;
		textos.push(`${cabecalho}\n${cabem.join(' · ')}${resto ? rodape(resto) : ''}`);
	}

	const itens: ItemDoContainer[] = [];
	textos.forEach((t, i) => {
		// Separador entre os grupos (o aviso de "preparando" fica colado no cabeçalho)
		if (i > 0 && !t.startsWith('-#')) itens.push(separador());
		itens.push(texto(t));
	});
	if (opcoes.voltar) return painel(container(itens), linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })));
	return painel(container(itens));
}

// ---------- Início ----------

export function painelInicio(ctx: { rascunho?: Rascunho; modelos: Modelo[]; agendamentos: number; aviso?: string }) {
	const cabecalho = [`## ${icone('anuncio')} Anúncios`, '-# crie, pré-visualize, envie e agende anúncios sem sair do Discord'];
	if (ctx.aviso) cabecalho.push(ctx.aviso);
	const itens: ItemDoContainer[] = [texto(cabecalho.join('\n')), separador()];

	const r = ctx.rascunho && temConteudo(ctx.rascunho) ? ctx.rascunho : undefined;
	if (r) {
		const titulo = soVideo(r) ? `só vídeo · ${trecho(nomeDoVideo(r), 40)}` : r.titulo ? `“${trecho(r.titulo, 50)}”` : 'sem título';
		const tipo = r.agendamentoId ? 'Edição de mensagem automática' : 'Rascunho salvo';
		itens.push(
			secao(
				`**${tipo}**\n-# ${titulo} · editado <t:${Math.floor(r.atualizadoEm / 1000)}:R>`,
				botao(ID.continuar, 'Continuar', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			),
			linha(botao(ID.descartar, 'Descartar e começar do zero', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') })),
		);
	} else {
		itens.push(
			secao(
				'**Novo anúncio**\n-# Comece do zero e veja como vai ficar antes de enviar.',
				botao(ID.novo, 'Criar', { estilo: ButtonStyle.Primary, emoji: icone('mais') }),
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
							emoji: icone(FORMATOS[m.anuncio.formato].icone),
							descricao: soVideo(m.anuncio) ? `Só vídeo · ${nomeDoVideo(m.anuncio)}` : m.anuncio.titulo || 'sem título',
						}),
					),
				).setPlaceholder('Usar um modelo…'),
			),
			linha(botao(ID.apagarModelo, 'Apagar um modelo', { emoji: icone('lixeira') })),
		);
	}

	itens.push(
		separador(),
		secao(
			`**Mensagens automáticas** · ${ctx.agendamentos}/${LIMITE_AGENDAMENTOS}\n-# Anúncios que eu envio sozinho no dia e horário que você escolher.`,
			botao(ID_AG.lista, 'Gerenciar', { emoji: icone('agendar') }),
		),
	);
	return painel(container(itens), linha(botaoPainel()));
}

// ---------- Depois do envio ----------

export function painelEnviado(info: { url: string; canalId: string; publicado: boolean | null }) {
	const linhas = [
		`## ${icone('sucesso')} Anúncio enviado`,
		`-# em <#${info.canalId}> · <t:${Math.floor(Date.now() / 1000)}:R>`,
	];
	if (info.publicado === true) linhas.push(`-# ${icone('anuncio')} Também foi publicado para os servidores que seguem o canal.`);
	if (info.publicado === false) linhas.push(`-# ${icone('aviso')} Não consegui publicar para os servidores que seguem o canal.`);

	const acoes = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
		new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(info.url).setLabel('Ver mensagem').setEmoji(icone('link')),
		botao(ID.reaproveitar, 'Reaproveitar', { emoji: icone('copiar') }),
		botao(ID.novo, 'Novo anúncio', { estilo: ButtonStyle.Primary, emoji: icone('mais') }),
	);
	return painel(
		container([texto(linhas.join('\n')), acoes], 0x57f287),
		linha(botao(ID.voltar, 'Voltar', { emoji: icone('voltar') })),
	);
}

/** Depois de agendar (ou salvar a edição de) uma mensagem automática. */
export function painelAgendado(a: Agendamento, atualizado: boolean) {
	const linhas = [
		`## ${icone('agendar')} ${atualizado ? 'Mensagem automática atualizada' : 'Mensagem agendada'}`,
		`-# “${nomeDoAgendamento(a)}” em <#${a.mensagem.canalId}>`,
		`-# ${descreverHorario(a)} (${nomeDoFuso(a.fuso)})`,
	];
	if (a.proximoEnvio) {
		const s = Math.floor(a.proximoEnvio / 1000);
		linhas.push(`-# Próximo envio: <t:${s}:F> · <t:${s}:R>`);
	}
	return painel(
		container([
			texto(linhas.join('\n')),
			linha(
				botao(`${ID_AG.ver}:${a.id}`, 'Ver mensagem automática', { emoji: icone('agendar') }),
				botao(ID.novo, 'Novo anúncio', { estilo: ButtonStyle.Primary, emoji: icone('mais') }),
			),
		]),
		linha(botao(ID.voltar, 'Voltar', { emoji: icone('voltar') })),
	);
}
