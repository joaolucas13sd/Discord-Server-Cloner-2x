import {
	ActionRowBuilder,
	AttachmentBuilder,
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
} from 'discord.js';

/** Prefixo do customId do modal, usado pelo index.ts para rotear o envio. */
export const MODAL_PREFIX = 'anuncio:';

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
const EXPIRA_EM = 15 * 60 * 1000; // o usuário tem 15 min para preencher o modal

interface AnuncioPendente {
	canal: TextChannel | NewsChannel;
	mencao: Role | null;
	cor: number;
	imagem: { url: string; nome: string } | null;
	publicar: boolean;
}

/** Opções do comando guardadas enquanto o usuário preenche o modal. */
const pendentes = new Map<string, AnuncioPendente>();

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
	pendentes.set(id, {
		canal,
		mencao,
		cor,
		imagem: anexo ? { url: anexo.url, nome: anexo.name } : null,
		publicar: publicar && canal.type === ChannelType.GuildAnnouncement,
	});
	setTimeout(() => pendentes.delete(id), EXPIRA_EM).unref();

	const modal = new ModalBuilder()
		.setCustomId(MODAL_PREFIX + id)
		.setTitle('Novo anúncio')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId('titulo')
					.setLabel('Título')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(256)
					.setRequired(false),
			),
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId('mensagem')
					.setLabel('Mensagem')
					.setStyle(TextInputStyle.Paragraph)
					.setMaxLength(4000)
					.setRequired(true),
			),
		);

	await interaction.showModal(modal);
}

export async function handleModal(interaction: ModalSubmitInteraction<'cached'>) {
	const id = interaction.customId.slice(MODAL_PREFIX.length);
	const anuncio = pendentes.get(id);
	pendentes.delete(id);

	if (!anuncio) {
		return interaction.reply({
			content: '❌ Esse anúncio expirou. Use /anúncio novamente.',
			flags: MessageFlags.Ephemeral,
		});
	}

	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	const titulo = interaction.fields.getTextInputValue('titulo').trim();
	const mensagem = interaction.fields.getTextInputValue('mensagem');

	const embed = new EmbedBuilder()
		.setColor(anuncio.cor)
		.setDescription(mensagem)
		.setFooter({
			text: `Anúncio por ${interaction.user.displayName}`,
			iconURL: interaction.user.displayAvatarURL(),
		})
		.setTimestamp();
	if (titulo) embed.setTitle(titulo);

	const files: AttachmentBuilder[] = [];
	try {
		if (anuncio.imagem) {
			// Reenvia o arquivo: o link do anexo do comando expira depois de um tempo
			const res = await fetch(anuncio.imagem.url);
			if (!res.ok) throw new Error(`Falha ao baixar a imagem (HTTP ${res.status})`);
			const nome = anuncio.imagem.nome.replace(/[^\w.-]/g, '_');
			files.push(new AttachmentBuilder(Buffer.from(await res.arrayBuffer()), { name: nome }));
			embed.setImage(`attachment://${nome}`);
		}

		const mencao = anuncio.mencao;
		const ehEveryone = mencao?.id === interaction.guildId;
		const msg = await anuncio.canal.send({
			content: mencao ? (ehEveryone ? '@everyone' : `${mencao}`) : undefined,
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

		await interaction.editReply(`✅ Anúncio enviado em ${anuncio.canal}${extra}: ${msg.url}`);
	} catch (e) {
		console.error('Erro ao enviar anúncio:', e);
		await interaction.editReply(
			`❌ Não consegui enviar o anúncio: ${e instanceof Error ? e.message : String(e)}`,
		);
	}
}
