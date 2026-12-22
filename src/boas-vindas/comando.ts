import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	InteractionContextType,
	ModalBuilder,
	SlashCommandBuilder,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type Guild,
} from 'discord.js';
import { obterBoasVindas, salvarBoasVindas } from '../armazenamento';
import { icone, trocarAtalhos } from '../emojis';
import { estado } from '../estado';
import { botaoPainel } from '../painel/ids';
import type { Funcao } from '../permissoes';
import type { ConfigBoasVindas } from '../tipos';
import { problemaDoCanal } from '../util/canais';
import {
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	type Interacao,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
	opcao,
	painel,
	rotulo,
	secao,
	separador,
	texto,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { MAX_DURACAO, explicarErro, formatarDuracao, lerDuracao } from '../util/validacao';
import { enviarBoasVindas } from './evento';

export const data = new SlashCommandBuilder()
	.setName('boas_vindas')
	.setDescription('Configura a mensagem automática para quem entra no servidor')
	.setContexts(InteractionContextType.Guild);

/** Quem pode usar: Gerenciar servidor ou o Cargo de Administrador do bot (conferido ao usar). */
export const funcao: Funcao = 'boas_vindas';

/** Todos os customIds do /boas_vindas começam com "bv:". */
const ID = {
	ligar: 'bv:ligar',
	desligar: 'bv:desligar',
	mensagem: 'bv:mensagem',
	canal: 'bv:canal',
	tempo: 'bv:tempo',
	testar: 'bv:testar',
} as const;

const MODAL = {
	mensagem: 'bv:m:mensagem',
	canal: 'bv:m:canal',
	tempo: 'bv:m:tempo',
} as const;

const PADRAO: ConfigBoasVindas = {
	ativo: false,
	canalId: null,
	mensagem: ':boas_vindas: Olá {membro}, seja bem-vindo(a) ao **{servidor}**! Agora somos {contagem} membros.',
	apagarApos: 0,
};
/** A mensagem padrão das versões antigas (com o emoji comum): vira a nova, com o ícone. */
const PADRAO_ANTIGO = '👋 Olá {membro}, seja bem-vindo(a) ao **{servidor}**! Agora somos {contagem} membros.';

const TEMPOS: [segundos: number, nome: string][] = [
	[0, 'Nunca apagar'],
	[5, '5 segundos'],
	[10, '10 segundos'],
	[15, '15 segundos'],
	[30, '30 segundos'],
	[60, '1 minuto'],
	[300, '5 minutos'],
	[600, '10 minutos'],
	[3600, '1 hora'],
];

/** A configuração do servidor (ou a padrão), pronta para mudar e salvar. */
export function configAtual(guildId: string): ConfigBoasVindas {
	const config = { ...PADRAO, ...obterBoasVindas(guildId) };
	if (config.mensagem === PADRAO_ANTIGO) config.mensagem = PADRAO.mensagem;
	return config;
}

/** "45s", "2m", "1h": usado para preencher o campo de tempo personalizado. */
const duracaoCurta = (s: number) => (s % 3600 === 0 ? `${s / 3600}h` : s % 60 === 0 ? `${s / 60}m` : `${s}s`);

function pendencias(config: ConfigBoasVindas, guild: Guild): string[] {
	const falta: string[] = [];
	if (!config.mensagem.trim()) falta.push('escrever a mensagem');
	const canal = problemaDoCanal(guild, config.canalId);
	if (canal) falta.push(canal);
	return falta;
}

function citar(mensagem: string) {
	const corte = mensagem.length > 500 ? `${mensagem.slice(0, 499)}…` : mensagem;
	return corte
		.split('\n')
		.map((l) => `> ${l}`)
		.join('\n');
}

export function painelBoasVindas(config: ConfigBoasVindas, guild: Guild, aviso?: string): Painel {
	const falta = pendencias(config, guild);
	const canal = canalDeTexto(guild, config.canalId);
	const status = !config.ativo
		? `${icone('cor_vermelho')} Desligado`
		: falta.length
			? `${icone('cor_laranja')} Ligado, mas não está funcionando`
			: `${icone('cor_verde')} Ligado`;

	const cabecalho = [
		`## ${icone('boas_vindas')} Boas-vindas`,
		'-# quando alguém entra no servidor, eu envio esta mensagem automaticamente',
	];
	if (aviso) cabecalho.push(aviso);
	const itens: ItemDoContainer[] = [texto(cabecalho.join('\n'))];
	if (!estado.intentMembros) {
		itens.push(
			texto(
				`${icone('aviso')} Para eu perceber quando alguém entra, ative **Server Members Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie.`,
			),
		);
	}
	itens.push(
		secao(
			`**Status**\n-# ${status}`,
			config.ativo
				? botao(ID.desligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('pausar') })
				: botao(ID.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: falta.length > 0 }),
		),
		separador(),
		texto(`**Mensagem**\n${config.mensagem ? citar(trocarAtalhos(config.mensagem, guild)) : '-# vazia'}`),
		linha(botao(ID.mensagem, 'Editar mensagem', { estilo: ButtonStyle.Primary, emoji: icone('editar') })),
		secao(
			`**Canal**\n-# ${canal ? `${canal}` : config.canalId ? 'o canal escolhido não existe mais' : 'nenhum — escolha antes de ligar'}`,
			botao(ID.canal, 'Canal', { emoji: icone('canal') }),
		),
		secao(
			`**Apagar depois de**\n-# ${config.apagarApos ? formatarDuracao(config.apagarApos) : 'nunca — a mensagem fica no canal'}`,
			botao(ID.tempo, 'Tempo', { emoji: icone('cronometro') }),
		),
		separador(),
		linha(botao(ID.testar, 'Enviar teste', { emoji: icone('teste'), desativado: falta.length > 0 })),
	);

	let rodape: string;
	if (falta.length) rodape = `-# ${config.ativo ? `${icone('aviso')} Para funcionar falta` : 'Para ligar falta'}: ${falta.join(' · ')}`;
	else if (config.ativo) {
		const apagar = config.apagarApos ? ` e apago depois de ${formatarDuracao(config.apagarApos)}` : '';
		rodape = `-# Quando alguém entrar, envio a mensagem em ${canal}${apagar}.`;
	} else rodape = '-# Tudo pronto. Toque em **Ligar** para começar.';
	itens.push(texto(rodape));

	return painel(container(itens, config.ativo ? 0x57f287 : null), linha(botaoPainel()));
}

// ---------- Formulários ----------

export function modalMensagem(config: ConfigBoasVindas) {
	return new ModalBuilder()
		.setCustomId(MODAL.mensagem)
		.setTitle('Mensagem de boas-vindas')
		.addTextDisplayComponents(
			texto(
				'Palavras que eu troco na hora:\n`{membro}` menciona quem entrou · `{nome}` nome da pessoa\n`{servidor}` nome do servidor · `{contagem}` total de membros\nÍcones do bot também funcionam: `:presente:`, `:estrela:`... (lista no botão **Ícones** do /anúncio)',
			),
		)
		.addLabelComponents(
			rotulo('Mensagem', 'Aceita negrito, itálico, links e emojis. Até 2.000 caracteres.').setTextInputComponent(
				campo('mensagem', {
					longo: true,
					dica: 'Ex: Olá {membro}, seja bem-vindo(a) ao {servidor}!',
					max: 2000,
					obrigatorio: true,
					valor: config.mensagem,
				}),
			),
		);
}

export function modalCanal(config: ConfigBoasVindas, guild: Guild) {
	const canais = new ChannelSelectMenuBuilder()
		.setCustomId('canal')
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal')
		.setRequired(true);
	if (canalDeTexto(guild, config.canalId)) canais.setDefaultChannels(config.canalId!);
	return new ModalBuilder()
		.setCustomId(MODAL.canal)
		.setTitle('Canal das boas-vindas')
		.addLabelComponents(rotulo('Canal', 'Onde a mensagem de boas-vindas vai aparecer.').setChannelSelectMenuComponent(canais));
}

export function modalTempo(config: ConfigBoasVindas) {
	const personalizado = !TEMPOS.some(([s]) => s === config.apagarApos);
	return new ModalBuilder()
		.setCustomId(MODAL.tempo)
		.setTitle('Tempo da mensagem')
		.addLabelComponents(
			rotulo('Apagar a mensagem depois de', 'Depois desse tempo a mensagem some sozinha.').setStringSelectMenuComponent(
				lista(
					'tempo',
					...TEMPOS.map(([s, nome]) =>
						opcao(String(s), nome, { emoji: icone(s === 0 ? 'infinito' : 'cronometro'), padrao: s === config.apagarApos }),
					),
					opcao('personalizado', 'Personalizado', { emoji: icone('editar'), descricao: 'Use o campo abaixo', padrao: personalizado }),
				).setRequired(true),
			),
			rotulo('Tempo personalizado', 'Usado quando escolher "Personalizado". De 1 segundo a 24 horas.').setTextInputComponent(
				campo('personalizado', {
					dica: 'Ex: 45s, 2m ou 1h',
					max: 20,
					valor: personalizado ? duracaoCurta(config.apagarApos) : undefined,
				}),
			),
		);
}

// ---------- Interações ----------

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	await i.reply({ ...painelBoasVindas(configAtual(i.guildId), i.guild), flags: FLAGS_PAINEL_NOVO });
}

/** Trata botões e formulários do /boas_vindas. Devolve false se a interação não for daqui. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('bv:')) return false;

	if (i.isButton()) {
		const config = configAtual(i.guildId);
		const atualizar = (aviso?: string) =>
			i.update({ ...painelBoasVindas(config, i.guild, aviso), flags: FLAGS_PAINEL });
		switch (i.customId) {
			case ID.ligar:
				if (pendencias(config, i.guild).length) {
					await atualizar();
					break;
				}
				config.ativo = true;
				salvarBoasVindas(i.guildId, config);
				await atualizar(`${icone('cor_verde')} Boas-vindas ligadas.`);
				break;
			case ID.desligar:
				config.ativo = false;
				salvarBoasVindas(i.guildId, config);
				await atualizar(`${icone('cor_vermelho')} Boas-vindas desligadas. A configuração continua salva.`);
				break;
			case ID.mensagem:
				await i.showModal(modalMensagem(config));
				break;
			case ID.canal:
				await i.showModal(modalCanal(config, i.guild));
				break;
			case ID.tempo:
				await i.showModal(modalTempo(config));
				break;
			case ID.testar:
				await testar(i, config);
				break;
		}
		return true;
	}

	if (i.isModalSubmit() && i.isFromMessage()) {
		await i.deferUpdate();
		const config = configAtual(i.guildId);
		let aviso: string | undefined;
		switch (i.customId) {
			case MODAL.mensagem:
				config.mensagem = i.fields.getTextInputValue('mensagem').trim();
				break;
			case MODAL.canal:
				config.canalId = i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null;
				break;
			case MODAL.tempo: {
				const escolha = i.fields.getStringSelectValues('tempo')[0];
				const segundos =
					escolha === 'personalizado' ? lerDuracao(i.fields.getTextInputValue('personalizado')) : Number(escolha);
				if (segundos === null || !Number.isInteger(segundos) || segundos < 0 || segundos > MAX_DURACAO) {
					aviso = `${icone('aviso')} Tempo inválido: use algo como 45s, 2m ou 1h (de 1 segundo a 24 horas). O tempo não mudou.`;
				} else if (escolha === 'personalizado' && segundos === 0) {
					aviso = `${icone('aviso')} O tempo personalizado precisa ser de pelo menos 1 segundo. O tempo não mudou.`;
				} else config.apagarApos = segundos;
				break;
			}
		}
		salvarBoasVindas(i.guildId, config);
		await i.editReply({ ...painelBoasVindas(config, i.guild, aviso), flags: FLAGS_PAINEL });
	}
	return true;
}

async function testar(i: ButtonInteraction<'cached'>, config: ConfigBoasVindas) {
	if (pendencias(config, i.guild).length) {
		return i.update({ ...painelBoasVindas(config, i.guild), flags: FLAGS_PAINEL });
	}
	await i.deferUpdate();
	let aviso: string;
	try {
		const msg = await enviarBoasVindas(i.member, config);
		const apagar = config.apagarApos ? ` Ela some em ${formatarDuracao(config.apagarApos)}.` : '';
		aviso = `${icone('teste')} Teste enviado em ${msg.channel}, como se você tivesse acabado de entrar.${apagar} [Ver mensagem](${msg.url})`;
	} catch (e) {
		console.error('Erro no teste de boas-vindas:', e);
		aviso = `${icone('aviso')} Não consegui enviar o teste: ${explicarErro(e)}.`;
	}
	await i.editReply({ ...painelBoasVindas(config, i.guild, aviso), flags: FLAGS_PAINEL });
}

/** O canal escolhido em Configurações → Canais: com a mensagem pronta, já liga; sem canal, desliga. */
export function definirCanalDasBoasVindas(guild: Guild, id: string | null): string {
	const c = configAtual(guild.id);
	c.canalId = id;
	c.ativo = !!id && !!c.mensagem.trim();
	salvarBoasVindas(guild.id, c);
	if (!id) return `${icone('cor_vermelho')} Boas-vindas desligadas. A mensagem continua salva.`;
	return c.ativo ? `${icone('sucesso')} Boas-vindas ligadas em <#${id}>. O texto fica em **Boas-vindas**, no painel.` : `${icone('info')} Canal salvo. Escreva a mensagem em **Boas-vindas**, no painel, para ligar.`;
}
