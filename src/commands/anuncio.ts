import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	ChannelType,
	ChatInputCommandInteraction,
	EmbedBuilder,
	InteractionContextType,
	MessageFlags,
	ModalBuilder,
	ModalSubmitInteraction,
	NewsChannel,
	PermissionFlagsBits,
	Role,
	SlashCommandBuilder,
	TextChannel,
	TextInputBuilder,
	TextInputStyle,
	User,
} from 'discord.js';

/** Prefixo de todos os customIds (modal e botões), usado pelo index.ts para rotear. */
export const PREFIX = 'anuncio:';

const CORES: Record<string, number> = {
	azul: 0x5865f2,
	verde: 0x57f287,
	amarelo: 0xfee75c,
	vermelho: 0xed4245,
	roxo: 0x9b59b6,
	laranja: 0xe67e22,
	branco: 0xffffff,
};

const LIMITE_IMAGEM = 25 * 1024 * 1024; // 25 MB
const EXPIRA_EM = 15 * 60 * 1000; // 15 min sem mexer no anúncio e ele é descartado

interface AnuncioPendente {
	autor: User;
	canal: TextChannel | NewsChannel;
	mencao: Role | null;
	cor: number;
	publicar: boolean;
	/** Anexo do comando; é baixado na primeira prévia. */
	imagem: { url: string; nome: string; dados?: Buffer } | null;
	titulo: string;
	mensagem: string;
	timer?: NodeJS.Timeout;
}

/** Anúncios em andamento (entre o comando e o envio), por id. */
const pendentes = new Map<string, AnuncioPendente>();

/** Renova o prazo de expiração do anúncio a cada ação do usuário. */
function renovar(id: string, anuncio: AnuncioPendente) {
	if (anuncio.timer) clearTimeout(anuncio.timer);
	anuncio.timer = setTimeout(() => pendentes.delete(id), EXPIRA_EM).unref();
}

function descartar(id: string) {
	const anuncio = pendentes.get(id);
	if (anuncio?.timer) clearTimeout(anuncio.timer);
	pendentes.delete(id);
}

export const data = new SlashCommandBuilder()
	.setName('anúncio')
	.setDescription('Envia um anúncio em um canal do servidor')
	.setContexts(InteractionContextType.Guild)
	.setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
	.addChannelOption((o) =>
		o
			.setName('canal')
			.setDescription('Canal onde o anúncio será enviado')
			.addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
			.setRequired(true),
	)
	.addRoleOption((o) =>
		o.setName('mencionar').setDescription('Cargo a ser mencionado (pode ser @everyone)'),
	)
	.addStringOption((o) =>
		o
			.setName('cor')
			.setDescription('Cor da borda do anúncio (padrão: azul)')
			.addChoices(
				...Object.keys(CORES).map((c) => ({ name: c[0].toUpperCase() + c.slice(1), value: c })),
			),
	)
	.addAttachmentOption((o) =>
		o.setName('imagem').setDescription('Imagem exibida no anúncio'),
	)
	.addBooleanOption((o) =>
		o
			.setName('publicar')
			.setDescription('Em canais de anúncios, publicar para os servidores que seguem o canal'),
	);

// ---------- Montagem de componentes ----------

function montarModal(id: string, anuncio: AnuncioPendente) {
	const titulo = new TextInputBuilder()
		.setCustomId('titulo')
		.setLabel('Título')
		.setStyle(TextInputStyle.Short)
		.setMaxLength(256)
		.setRequired(false);
	const mensagem = new TextInputBuilder()
		.setCustomId('mensagem')
		.setLabel('Mensagem')
		.setStyle(TextInputStyle.Paragraph)
		.setMaxLength(4000)
		.setRequired(true);
	// Ao editar, a janela já vem preenchida com o texto atual
	if (anuncio.titulo) titulo.setValue(anuncio.titulo);
	if (anuncio.mensagem) mensagem.setValue(anuncio.mensagem);

	return new ModalBuilder()
		.setCustomId(`${PREFIX}modal:${id}`)
		.setTitle(anuncio.mensagem ? 'Editar anúncio' : 'Novo anúncio')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(titulo),
			new ActionRowBuilder<TextInputBuilder>().addComponents(mensagem),
		);
}

/** Embed e arquivo do anúncio, iguais na prévia e no envio final. */
function montarAnuncio(anuncio: AnuncioPendente) {
	const embed = new EmbedBuilder()
		.setColor(anuncio.cor)
		.setDescription(anuncio.mensagem)
		.setFooter({
			text: `Anúncio por ${anuncio.autor.displayName}`,
			iconURL: anuncio.autor.displayAvatarURL(),
		})
		.setTimestamp();
	if (anuncio.titulo) embed.setTitle(anuncio.titulo);

	const files: AttachmentBuilder[] = [];
	if (anuncio.imagem?.dados) {
		const nome = anuncio.imagem.nome.replace(/[^\w.-]/g, '_');
		files.push(new AttachmentBuilder(anuncio.imagem.dados, { name: nome }));
		embed.setImage(`attachment://${nome}`);
	}
	return { embed, files };
}

function textoMencao(anuncio: AnuncioPendente, guildId: string) {
	if (!anuncio.mencao) return undefined;
	return anuncio.mencao.id === guildId ? '@everyone' : `${anuncio.mencao}`;
}

function montarPrevia(id: string, anuncio: AnuncioPendente, guildId: string) {
	const { embed, files } = montarAnuncio(anuncio);
	const mencao = textoMencao(anuncio, guildId);

	const detalhes = [`📍 Canal: ${anuncio.canal}`];
	if (mencao) detalhes.push(`🔔 Vai mencionar: ${mencao}`);
	if (anuncio.publicar) detalhes.push('📢 Será publicado para os servidores seguidores');

	const botoes = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(`${PREFIX}enviar:${id}`)
			.setLabel('Enviar')
			.setEmoji('✅')
			.setStyle(ButtonStyle.Success),
		new ButtonBuilder()
			.setCustomId(`${PREFIX}editar:${id}`)
			.setLabel('Editar')
			.setEmoji('✏️')
			.setStyle(ButtonStyle.Secondary),
		new ButtonBuilder()
			.setCustomId(`${PREFIX}cancelar:${id}`)
			.setLabel('Cancelar')
			.setEmoji('🗑️')
			.setStyle(ButtonStyle.Danger),
	);

	return {
		content: `**👀 Prévia do anúncio**: só você está vendo isto.\n${detalhes.join('\n')}`,
		embeds: [embed],
		files,
		attachments: [], // descarta a imagem da prévia anterior
		components: [botoes],
		allowedMentions: { parse: [] },
	};
}

/** Remove a prévia e deixa só uma mensagem de texto. */
function mensagemFinal(content: string) {
	return { content, embeds: [], files: [], attachments: [], components: [] };
}

const EXPIRADO = '❌ Esse anúncio expirou. Use /anúncio novamente.';

// ---------- Handlers ----------

export async function execute(interaction: ChatInputCommandInteraction<'cached'>) {
	const canal = interaction.options.getChannel('canal', true, [
		ChannelType.GuildText,
		ChannelType.GuildAnnouncement,
	]);
	const mencao = interaction.options.getRole('mencionar');
	const cor = CORES[interaction.options.getString('cor') ?? 'azul'];
	const anexo = interaction.options.getAttachment('imagem');
	const publicar = interaction.options.getBoolean('publicar') ?? false;

	const erro = (content: string) =>
		interaction.reply({ content: `❌ ${content}`, flags: MessageFlags.Ephemeral });

	// Permissões do bot no canal escolhido
	const me = interaction.guild.members.me!;
	const precisa = [
		PermissionFlagsBits.ViewChannel,
		PermissionFlagsBits.SendMessages,
		PermissionFlagsBits.EmbedLinks,
		PermissionFlagsBits.AttachFiles,
	];
	if (!canal.permissionsFor(me).has(precisa)) {
		return erro(
			`Não tenho permissão para enviar mensagens em ${canal}. Preciso de: Ver canal, Enviar mensagens, Inserir links e Anexar arquivos.`,
		);
	}

	// Menções: só deixa mencionar @everyone / cargos não mencionáveis quem tem permissão para isso
	if (mencao && (mencao.id === interaction.guildId || !mencao.mentionable)) {
		if (!canal.permissionsFor(interaction.member).has(PermissionFlagsBits.MentionEveryone)) {
			return erro(`Você não tem permissão para mencionar ${mencao} nesse canal.`);
		}
		if (!canal.permissionsFor(me).has(PermissionFlagsBits.MentionEveryone)) {
			return erro(
				`Preciso da permissão "Mencionar @everyone, @here e todos os cargos" para mencionar ${mencao}.`,
			);
		}
	}

	if (anexo) {
		if (!anexo.contentType?.startsWith('image/')) return erro('O arquivo enviado não é uma imagem.');
		if (anexo.size > LIMITE_IMAGEM) return erro('A imagem é muito grande (máximo de 25 MB).');
	}

	const id = interaction.id;
	const anuncio: AnuncioPendente = {
		autor: interaction.user,
		canal,
		mencao,
		cor,
		publicar: publicar && canal.type === ChannelType.GuildAnnouncement,
		imagem: anexo ? { url: anexo.url, nome: anexo.name } : null,
		titulo: '',
		mensagem: '',
	};
	pendentes.set(id, anuncio);
	renovar(id, anuncio);

	await interaction.showModal(montarModal(id, anuncio));
}

/** Janela preenchida (primeira vez ou edição): mostra a prévia. */
export async function handleModal(interaction: ModalSubmitInteraction<'cached'>) {
	const id = interaction.customId.split(':')[2];
	const anuncio = pendentes.get(id);
	const veioDaPrevia = interaction.isFromMessage(); // edição a partir do botão "Editar"

	if (!anuncio) {
		return veioDaPrevia
			? interaction.update(mensagemFinal(EXPIRADO))
			: interaction.reply({ content: EXPIRADO, flags: MessageFlags.Ephemeral });
	}

	if (veioDaPrevia) await interaction.deferUpdate();
	else await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	anuncio.titulo = interaction.fields.getTextInputValue('titulo').trim();
	anuncio.mensagem = interaction.fields.getTextInputValue('mensagem');
	renovar(id, anuncio);

	// Baixa a imagem uma única vez: o link do anexo do comando expira depois de um tempo
	if (anuncio.imagem && !anuncio.imagem.dados) {
		try {
			const res = await fetch(anuncio.imagem.url);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			anuncio.imagem.dados = Buffer.from(await res.arrayBuffer());
		} catch (e) {
			console.error('Erro ao baixar imagem:', e);
			descartar(id);
			return interaction.editReply(
				mensagemFinal('❌ Não consegui baixar a imagem. Use /anúncio novamente.'),
			);
		}
	}

	await interaction.editReply(montarPrevia(id, anuncio, interaction.guildId));
}

/** Botões da prévia: Enviar, Editar e Cancelar. */
export async function handleButton(interaction: ButtonInteraction<'cached'>) {
	const [, acao, id] = interaction.customId.split(':');
	const anuncio = pendentes.get(id);
	if (!anuncio) return interaction.update(mensagemFinal(EXPIRADO));

	if (acao === 'editar') {
		renovar(id, anuncio);
		return interaction.showModal(montarModal(id, anuncio));
	}

	if (acao === 'cancelar') {
		descartar(id);
		return interaction.update(mensagemFinal('🗑️ Anúncio cancelado.'));
	}

	if (acao !== 'enviar') return;

	// Tira do mapa antes de enviar para um clique duplo não mandar o anúncio duas vezes
	descartar(id);
	await interaction.deferUpdate();

	try {
		const { embed, files } = montarAnuncio(anuncio);
		const mencao = anuncio.mencao;
		const ehEveryone = mencao?.id === interaction.guildId;
		const msg = await anuncio.canal.send({
			content: textoMencao(anuncio, interaction.guildId),
			embeds: [embed],
			files,
			allowedMentions: mencao
				? ehEveryone
					? { parse: ['everyone'] }
					: { roles: [mencao.id] }
				: { parse: [] },
		});

		let extra = '';
		if (anuncio.publicar) {
			try {
				await msg.crosspost();
				extra = ' e publicado para os servidores seguidores';
			} catch {
				extra = ', mas não consegui publicá-lo para os seguidores';
			}
		}

		await interaction.editReply(
			mensagemFinal(`✅ Anúncio enviado em ${anuncio.canal}${extra}: ${msg.url}`),
		);
	} catch (e) {
		console.error('Erro ao enviar anúncio:', e);
		// Devolve o anúncio para o usuário poder tentar de novo pela mesma prévia
		pendentes.set(id, anuncio);
		renovar(id, anuncio);
		const previa = montarPrevia(id, anuncio, interaction.guildId);
		await interaction.editReply({
			...previa,
			content: `❌ Não consegui enviar: ${e instanceof Error ? e.message : String(e)}\n\n${previa.content}`,
		});
	}
}
