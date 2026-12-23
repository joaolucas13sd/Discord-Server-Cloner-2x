import {
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	FileUploadBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	type Guild,
} from 'discord.js';
import { icone } from '../emojis';
import type { Modelo, Rascunho } from '../tipos';
import { LIMITE_IMAGEM_MB } from '../util/links';
import { corHex } from '../util/validacao';
import { TIPOS_DE_CANAL, campo, canalDeTexto, lista, opcao, rotulo, texto, trecho } from '../util/ui';
import { CORES, MODAL, temDivisoria } from './base';
import { formatarTamanho } from './video';

/** O que a pessoa digitou num formulário que deu erro, para não precisar digitar de novo. */
export type Tentativa = Record<string, string>;

export function modalTexto(r: Rascunho) {
	return new ModalBuilder()
		.setCustomId(MODAL.texto)
		.setTitle('Texto do anúncio')
		.addTextDisplayComponents(
			texto(
				[
					'Aceita **negrito**, *itálico*, listas, links e emojis. Uma linha começando com `-#` vira texto pequeno.',
					'Uma linha só com `---` vira uma **linha divisória** (nos formatos Container e Texto simples).',
					'Escreva `:loja:`, `:presente:`... para usar os ícones do bot (veja todos no botão **Ícones**).',
				].join('\n'),
			),
		)
		.addLabelComponents(
			rotulo('Título', 'Opcional. Aparece em destaque no topo.').setTextInputComponent(
				campo('titulo', { dica: 'Ex: Promoção de fim de semana', max: 256, valor: r.titulo }),
			),
			rotulo('Descrição', 'Até 4.000 caracteres.').setTextInputComponent(
				campo('descricao', { longo: true, dica: 'Escreva o anúncio aqui...', max: 4000, valor: r.descricao }),
			),
		);
}

export function modalImagem(r: Rascunho, tentativa?: Tentativa) {
	const explicacao = [
		'Cole o link direto da imagem (.png, .jpg, .gif ou .webp) ou envie um arquivo do seu aparelho.',
		r.imagem?.arquivo
			? `-# Imagem atual: arquivo ${trecho(r.imagem.nome ?? 'enviado', 40)}. Deixe os campos vazios para mantê-la.`
			: '-# Deixe o link vazio para tirar a imagem.',
	].join('\n');
	const posicao = r.imagem?.posicao ?? 'grande';

	return new ModalBuilder()
		.setCustomId(MODAL.imagem)
		.setTitle('Imagem do anúncio')
		.addTextDisplayComponents(texto(explicacao))
		.addLabelComponents(
			rotulo('Link da imagem').setTextInputComponent(
				campo('link', { dica: 'https://.../banner.png', max: 2000, valor: tentativa?.link ?? r.imagem?.url }),
			),
			rotulo('Ou envie do seu aparelho', `Opcional. Até ${LIMITE_IMAGEM_MB} MB. Se enviar um arquivo, o link é ignorado.`)
				.setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1)),
			rotulo('Posição').setStringSelectMenuComponent(
				lista(
					'posicao',
					opcao('grande', 'Imagem grande', { emoji: icone('imagem'), descricao: 'Ocupa a largura do anúncio', padrao: posicao === 'grande' }),
					opcao('miniatura', 'Miniatura', { emoji: icone('miniatura'), descricao: 'Pequena, no canto direito do texto', padrao: posicao === 'miniatura' }),
					opcao('sem', 'Sem imagem', { emoji: icone('proibido'), descricao: 'Tira a imagem do anúncio' }),
				).setRequired(true),
			),
		);
}

export function modalVideo(r: Rascunho, limite: number, tentativa?: Tentativa) {
	const atual = r.video;
	const tamanho = formatarTamanho(limite);
	const explicacao = [
		`Envie um vídeo do seu aparelho (MP4, MOV ou WEBM, até ${tamanho}) ou cole o link de um vídeo do YouTube ou de um arquivo de vídeo.`,
		'-# No Container, no Texto simples e no Só vídeo e botões o vídeo toca dentro do anúncio; no Embed clássico ele fica fora da caixa.',
		'-# Do YouTube aparece a capa com um botão para assistir (o Discord não toca o YouTube no formato novo).',
		atual?.arquivo ? `-# Vídeo atual: ${trecho(atual.nome ?? 'arquivo enviado', 40)}. Deixe os campos vazios para mantê-lo.` : '',
	]
		.filter(Boolean)
		.join('\n');

	const modal = new ModalBuilder()
		.setCustomId(MODAL.video)
		.setTitle('Vídeo do anúncio')
		.addTextDisplayComponents(texto(explicacao))
		.addLabelComponents(
			rotulo('Link do vídeo', 'Do YouTube ou um link direto para o arquivo (.mp4, .mov ou .webm).').setTextInputComponent(
				campo('link', { dica: 'https://youtu.be/... ou https://.../video.mp4', max: 2000, valor: tentativa?.link ?? atual?.youtube?.link }),
			),
			rotulo('Ou envie do seu aparelho', `Opcional. Até ${tamanho}. Se enviar um arquivo, o link é ignorado.`).setFileUploadComponent(
				new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1),
			),
		);
	if (atual) {
		modal.addLabelComponents(
			rotulo('Tirar o vídeo', 'Marque para o anúncio ficar sem vídeo.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('tirar').setDefault(false),
			),
		);
	}
	return modal;
}

export function modalAparencia(r: Rascunho) {
	const preset = CORES.find((c) => c.valor === r.cor);
	const atual = r.cor === null ? 'sem' : preset ? preset.id : 'personalizada';

	return new ModalBuilder()
		.setCustomId(MODAL.aparencia)
		.setTitle('Aparência do anúncio')
		.addLabelComponents(
			rotulo('Cor', 'A cor da borda. Não aparece no formato Texto simples.').setStringSelectMenuComponent(
				lista(
					'cor',
					opcao('sem', 'Sem cor', { emoji: icone('fechar'), descricao: 'Sem borda colorida (como nos exemplos novos)', padrao: atual === 'sem' }),
					...CORES.map((c) => opcao(c.id, c.nome, { emoji: icone(c.icone), descricao: corHex(c.valor), padrao: atual === c.id })),
					opcao('personalizada', 'Personalizada', { emoji: icone('aparencia'), descricao: 'Use o código do campo abaixo', padrao: atual === 'personalizada' }),
				).setRequired(true),
			),
			rotulo('Cor personalizada', 'Usada quando a cor for "Personalizada". Ex: #FF8800').setTextInputComponent(
				campo('hex', { dica: '#5865F2', max: 7, valor: atual === 'personalizada' ? corHex(r.cor!) : undefined }),
			),
			rotulo('Rodapé', 'Opcional. Texto pequeno no fim do anúncio.').setTextInputComponent(
				campo('rodape', { dica: 'Ex: Equipe da loja', max: 200, valor: r.rodape }),
			),
			rotulo('Linha antes dos botões', 'Um risco separando o texto dos botões. Não existe no Embed clássico.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('divisoria').setDefault(temDivisoria(r)),
			),
			rotulo('Mostrar data e hora do envio').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('data').setDefault(r.mostrarData),
			),
		);
}

/** Sem `indice` cria um botão novo; com `indice` edita (e permite remover) o botão. */
export function modalBotao(r: Rascunho, indice?: number, tentativa?: Tentativa) {
	const atual = indice === undefined ? undefined : r.botoes[indice];
	const valores = tentativa ?? (atual ? { texto: atual.texto, link: atual.url, emoji: atual.emoji ?? '' } : {});

	const modal = new ModalBuilder()
		.setCustomId(atual ? `${MODAL.botao}:${indice}` : MODAL.botao)
		.setTitle(atual ? 'Editar botão de link' : 'Novo botão de link')
		.addLabelComponents(
			rotulo('Texto do botão').setTextInputComponent(
				campo('texto', { dica: 'Ex: Acessar a loja', max: 80, obrigatorio: true, valor: valores.texto }),
			),
			rotulo('Link', 'Endereço completo, começando com https://').setTextInputComponent(
				campo('link', { dica: 'https://...', max: 512, obrigatorio: true, valor: valores.link }),
			),
			rotulo('Emoji', 'Opcional. Um ícone do bot (:loja:), um emoji do servidor pelo nome ou um emoji comum.').setTextInputComponent(
				campo('emoji', { dica: ':loja: ou :nome_do_emoji:', max: 100, valor: valores.emoji }),
			),
		);
	if (atual) {
		modal.addLabelComponents(
			rotulo('Remover este botão', 'Marque para tirar o botão do anúncio.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('remover'),
			),
		);
	}
	return modal;
}

export function modalEnvio(r: Rascunho, guild: Guild) {
	const canais = new ChannelSelectMenuBuilder()
		.setCustomId('canal')
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal')
		.setRequired(true);
	// Só preenche o que ainda existe: um padrão inválido faz o Discord recusar o formulário
	if (canalDeTexto(guild, r.canalId)) canais.setDefaultChannels(r.canalId!);

	const cargos = new RoleSelectMenuBuilder()
		.setCustomId('cargo')
		.setPlaceholder('Só para a opção "Um cargo"')
		.setRequired(false);
	if (r.cargoId && guild.roles.cache.has(r.cargoId)) cargos.setDefaultRoles(r.cargoId);

	return new ModalBuilder()
		.setCustomId(MODAL.envio)
		.setTitle('Canal e menção')
		.addLabelComponents(
			rotulo('Canal', 'Onde o anúncio será publicado.').setChannelSelectMenuComponent(canais),
			rotulo('Menção', 'Só esta menção notifica; menções escritas no texto não avisam.').setStringSelectMenuComponent(
				lista(
					'mencao',
					opcao('ninguem', 'Ninguém', { emoji: icone('sem_sino'), padrao: r.mencao === 'ninguem' }),
					opcao('everyone', '@everyone', { emoji: icone('usuarios'), descricao: 'Todos do servidor', padrao: r.mencao === 'everyone' }),
					opcao('here', '@here', { emoji: icone('cor_verde'), descricao: 'Só quem está online', padrao: r.mencao === 'here' }),
					opcao('cargo', 'Um cargo', { emoji: icone('tag'), descricao: 'Escolha o cargo no campo abaixo', padrao: r.mencao === 'cargo' }),
				).setRequired(true),
			),
			rotulo('Cargo', 'Usado quando a menção for "Um cargo".').setRoleSelectMenuComponent(cargos),
			rotulo('Publicar para quem segue o canal', 'Só vale para canais de anúncios.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('publicar').setDefault(r.publicar),
			),
		);
}

export function modalSalvarModelo(r: Rascunho) {
	return new ModalBuilder()
		.setCustomId(MODAL.salvarModelo)
		.setTitle('Salvar modelo')
		.addTextDisplayComponents(
			texto('O modelo guarda o texto, a imagem, a aparência e os botões. Canal e menção você escolhe a cada envio.'),
		)
		.addLabelComponents(
			rotulo('Nome do modelo', 'Se já existir um modelo com esse nome, ele será substituído.').setTextInputComponent(
				campo('nome', { dica: 'Ex: Promoção semanal', max: 50, obrigatorio: true, valor: r.modelo ?? r.titulo }),
			),
		);
}

export function modalApagarModelo(modelos: Modelo[]) {
	return new ModalBuilder()
		.setCustomId(MODAL.apagarModelo)
		.setTitle('Apagar modelo')
		.addTextDisplayComponents(texto('O modelo some para todos do servidor. Isso não pode ser desfeito.'))
		.addLabelComponents(
			rotulo('Modelo').setStringSelectMenuComponent(
				lista('modelo', ...modelos.map((m) => opcao(m.nome, m.nome, { descricao: m.anuncio.titulo || 'sem título' })))
					.setPlaceholder('Escolha o modelo')
					.setRequired(true),
			),
		);
}
