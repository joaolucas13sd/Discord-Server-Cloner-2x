import {
	ActivityType,
	CheckboxBuilder,
	FileUploadBuilder,
	ModalBuilder,
	PermissionFlagsBits,
	SectionBuilder,
	ThumbnailBuilder,
	escapeMarkdown,
	type ActivitiesOptions,
	type Client,
	type Guild,
	type ModalSubmitInteraction,
} from 'discord.js';
import { GLOBAL, lerModulo, salvarModulo } from '../armazenamento';
import { icone, type NomeIcone } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { ID_PAINEL } from '../painel/ids';
import type { ConfigCustomizar, StatusDoBot, TipoStatus } from '../tipos';
import {
	botao,
	campo,
	container,
	linha,
	lista,
	marcado,
	mostrar,
	opcao,
	painel,
	rotulo,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type Painel,
} from '../util/ui';
import { LIMITE_IMAGEM_MB, baixarImagem, lerLink } from '../util/links';
import { ErroDeUsuario, explicarErro } from '../util/validacao';
import { callAtual, lerCall, painelCall, tratarCall } from './call';
import { repetir } from '../util/acompanhar';

/**
 * Customizar: nome, foto e banner do bot neste servidor, os dois status (que se revezam) e a
 * call onde ele fica conectado. Os status valem para o bot inteiro; o resto só para este servidor.
 */

const MODULO = 'customizar';
/** De quanto em quanto tempo o Status 1 e o Status 2 se revezam. */
const INTERVALO_STATUS = 30_000;

const ID = { inicio: 'cust:inicio', escolher: 'cust:escolher' } as const;
const MODAL = { nick: 'cust:m:nick', avatar: 'cust:m:avatar', banner: 'cust:m:banner', status: 'cust:m:status' } as const;

const padrao = (): ConfigCustomizar => ({ status: [null, null], presenca: 'online' });
const ler = () => lerModulo(GLOBAL, MODULO, padrao);
const salvar = (c: ConfigCustomizar) => salvarModulo(GLOBAL, MODULO, c);

const TIPOS: Record<TipoStatus, { nome: string; prefixo: string; tipo: ActivityType; icone: NomeIcone }> = {
	jogando: { nome: 'Jogando', prefixo: 'Jogando', tipo: ActivityType.Playing, icone: 'jogo' },
	assistindo: { nome: 'Assistindo', prefixo: 'Assistindo', tipo: ActivityType.Watching, icone: 'video' },
	ouvindo: { nome: 'Ouvindo', prefixo: 'Ouvindo', tipo: ActivityType.Listening, icone: 'musica' },
	competindo: { nome: 'Competindo', prefixo: 'Competindo em', tipo: ActivityType.Competing, icone: 'trofeu' },
	personalizado: { nome: 'Personalizado', prefixo: '', tipo: ActivityType.Custom, icone: 'chat' },
};
const ehTipo = (x: string): x is TipoStatus => Object.hasOwn(TIPOS, x);

// ---------- Status ----------

let cliente: Client<true> | undefined;
let relogio: NodeJS.Timeout | undefined;
let vez = 0;

/** Troca {membros} e {servidores} pelos números de agora. */
function preencherStatus(t: string, client: Client<true>): string {
	const membros = client.guilds.cache.reduce((n, g) => n + g.memberCount, 0);
	return t
		.replace(/\{membros\}/gi, membros.toLocaleString('pt-BR'))
		.replace(/\{servidores\}/gi, client.guilds.cache.size.toLocaleString('pt-BR'))
		.slice(0, 128);
}

function atividade(s: StatusDoBot, client: Client<true>): ActivitiesOptions {
	const t = preencherStatus(s.texto, client);
	return s.tipo === 'personalizado' ? { type: ActivityType.Custom, name: 'Custom Status', state: t } : { type: TIPOS[s.tipo].tipo, name: t };
}

function aplicarStatus() {
	if (!cliente) return;
	const c = ler();
	const ativos = c.status.filter((s): s is StatusDoBot => !!s);
	const atual = ativos.length ? ativos[vez++ % ativos.length] : undefined;
	cliente.user.setPresence({ status: c.presenca, activities: atual ? [atividade(atual, cliente)] : [] });
}

/** Liga a troca de status (Status 1 e Status 2 se revezam a cada 30 segundos). */
export function iniciarStatus(client: Client<true>) {
	cliente = client;
	clearInterval(relogio);
	aplicarStatus();
	relogio = repetir('Status do bot', aplicarStatus, INTERVALO_STATUS);
}

export function pararStatus() {
	clearInterval(relogio);
	cliente = undefined;
}

function descreverCall(guild: Guild) {
	const atual = callAtual(guild);
	if (atual) return `conectado em <#${atual}>`;
	return lerCall(guild.id).ativo ? 'entrando…' : 'fora da call';
}

const descreverStatus = (s: StatusDoBot | null) => (s ? `${TIPOS[s.tipo].prefixo ? `${TIPOS[s.tipo].prefixo} ` : ''}**${trecho(s.texto, 80)}**` : 'não definido');

// ---------- Painel ----------

export function painelCustomizar(guild: Guild, aviso?: string): Painel {
	const eu = guild.members.me!;
	const c = ler();
	const topo = [`## ${icone('customizar')} Customizar`, '-# Deixe o bot com a cara do seu servidor.'];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('tag')} **Nickname:** ${eu.nickname ? escapeMarkdown(eu.nickname) : `${escapeMarkdown(eu.user.username)} (padrão)`}`,
		`${icone('usuario')} **Avatar:** ${eu.avatar ? 'personalizado neste servidor' : 'o padrão do bot'}`,
		`${icone('imagem')} **Banner:** ${eu.banner ? 'personalizado neste servidor' : 'o padrão do bot'}`,
		`${icone('status')} **Status 1:** ${descreverStatus(c.status[0] ?? null)}`,
		`${icone('status')} **Status 2:** ${descreverStatus(c.status[1] ?? null)}`,
		`${icone('call')} **Call:** ${descreverCall(guild)}`,
		'-# Nickname, avatar e banner mudam só neste servidor. Com os dois status definidos, eles se revezam a cada 30 segundos.',
	];
	const alertas: string[] = [];
	if (!eu.permissions.has(PermissionFlagsBits.ChangeNickname)) alertas.push(`-# ${icone('aviso')} Para mudar meu nickname preciso da permissão **Mudar apelido**.`);
	const corpo = new SectionBuilder()
		.addTextDisplayComponents(texto(topo.join('\n')), texto(linhas.join('\n')))
		.setThumbnailAccessory(new ThumbnailBuilder().setURL(eu.displayAvatarURL({ size: 256 })));
	return painel(
		container([corpo, ...(alertas.length ? [separador(), texto(alertas.join('\n'))] : [])]),
		linha(
			lista(
				ID.escolher,
				opcao('nick', 'Alterar Nickname', { emoji: icone('tag'), descricao: 'O nome do bot neste servidor' }),
				opcao('avatar', 'Alterar Avatar', { emoji: icone('usuario'), descricao: 'A foto de perfil do bot neste servidor' }),
				opcao('banner', 'Alterar Banner', { emoji: icone('imagem'), descricao: 'O banner do perfil do bot neste servidor' }),
				opcao('status1', 'Alterar Status 1', { emoji: icone('status'), descricao: 'A atividade que aparece no perfil do bot' }),
				opcao('status2', 'Alterar Status 2', { emoji: icone('status'), descricao: 'Se reveza com o Status 1' }),
				opcao('call', 'Call do bot', { emoji: icone('call'), descricao: 'Deixar o bot conectado numa call, 24 horas' }),
			).setPlaceholder('Selecione o que deseja personalizar'),
		),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function modalNick(guild: Guild) {
	return new ModalBuilder()
		.setCustomId(MODAL.nick)
		.setTitle('Alterar Nickname')
		.addLabelComponents(
			rotulo('Nickname', 'Até 32 caracteres. Deixe vazio para voltar ao nome padrão.').setTextInputComponent(
				campo('nick', { dica: guild.members.me?.user.username, max: 32, valor: guild.members.me?.nickname ?? undefined }),
			),
		);
}

function modalImagem(tipo: 'avatar' | 'banner') {
	const nome = tipo === 'avatar' ? 'Avatar' : 'Banner';
	const modal = new ModalBuilder()
		.setCustomId(tipo === 'avatar' ? MODAL.avatar : MODAL.banner)
		.setTitle(`Alterar ${nome}`)
		.addTextDisplayComponents(
			texto(
				tipo === 'avatar'
					? `A foto que aparece no meu perfil neste servidor. Use uma imagem quadrada (PNG, JPG, GIF ou WEBP, até ${LIMITE_IMAGEM_MB} MB).`
					: `A imagem do topo do meu perfil neste servidor. O ideal é 680x240 (PNG, JPG, GIF ou WEBP, até ${LIMITE_IMAGEM_MB} MB).`,
			),
		)
		.addLabelComponents(
			rotulo('Envie a imagem').setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1)),
			rotulo('Ou cole o link da imagem', 'Opcional. Se enviar um arquivo, o link é ignorado.').setTextInputComponent(campo('link', { dica: 'https://...', max: 500 })),
			rotulo(`Voltar ao ${tipo === 'avatar' ? 'avatar' : 'banner'} padrão`, 'Marque para tirar a imagem deste servidor.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('padrao').setDefault(false),
			),
		);
	return modal;
}

function modalStatus(numero: 1 | 2, s: StatusDoBot | null) {
	return new ModalBuilder()
		.setCustomId(`${MODAL.status}:${numero}`)
		.setTitle(`Alterar Status ${numero}`)
		.addTextDisplayComponents(
			texto('Aparece no meu perfil, embaixo do nome.\n-# `{membros}` total de membros · `{servidores}` quantos servidores eu estou. Ícones não funcionam aqui.'),
		)
		.addLabelComponents(
			rotulo('Tipo').setStringSelectMenuComponent(
				lista(
					'tipo',
					...(Object.keys(TIPOS) as TipoStatus[]).map((t) =>
						opcao(t, TIPOS[t].nome, {
							descricao: t === 'personalizado' ? 'Só o texto, sem “Jogando”' : `${TIPOS[t].prefixo} ...`,
							padrao: t === (s?.tipo ?? 'jogando'),
						}),
					),
				).setRequired(true),
			),
			rotulo('Texto', 'Até 128 caracteres.').setTextInputComponent(campo('texto', { dica: 'Ex: com {membros} membros', max: 128, valor: s?.texto })),
			rotulo('Tirar este status', 'Marque para não mostrar mais este status.').setCheckboxComponent(new CheckboxBuilder().setCustomId('tirar').setDefault(false)),
		);
}

// ---------- Interações ----------

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('cust:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	if (i.customId === ID.inicio) return mostrar(i, painelCustomizar(i.guild));
	if (i.customId.startsWith('cust:call')) return tratarCall(i);
	if (i.customId !== ID.escolher || !i.isStringSelectMenu()) return;
	const c = ler();
	switch (i.values[0]) {
		case 'nick':
			return i.showModal(modalNick(i.guild));
		case 'avatar':
			return i.showModal(modalImagem('avatar'));
		case 'banner':
			return i.showModal(modalImagem('banner'));
		case 'status1':
			return i.showModal(modalStatus(1, c.status[0] ?? null));
		case 'status2':
			return i.showModal(modalStatus(2, c.status[1] ?? null));
		case 'call':
			return mostrar(i, painelCall(i.guild));
	}
}

/** A imagem enviada ou do link, como data URI (o formato que o Discord pede). */
async function lerImagem(i: ModalSubmitInteraction<'cached'>): Promise<string | null> {
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	const link = i.fields.getTextInputValue('link').trim();
	let endereco: string | undefined;
	if (arquivo) {
		if (arquivo.size > LIMITE_IMAGEM_MB * 1024 * 1024) throw new ErroDeUsuario(`a imagem passa de ${LIMITE_IMAGEM_MB} MB`);
		endereco = arquivo.url;
	} else if (link) {
		const url = lerLink(link);
		if (!url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
		endereco = url.toString();
	}
	if (!endereco) return null;
	const { dados, extensao } = await baixarImagem(endereco);
	const tipo = extensao === 'jpg' ? 'jpeg' : extensao;
	return `data:image/${tipo};base64,${dados.toString('base64')}`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	await i.deferUpdate();
	const [, , formulario, extra] = i.customId.split(':');
	let aviso: string;
	let mudou: [string, string] | null = null;
	try {
		switch (`cust:m:${formulario}`) {
			case MODAL.nick: {
				const nick = i.fields.getTextInputValue('nick').trim();
				await i.guild.members.editMe({ nick: nick || null, reason: `Customizar: por ${i.user.tag}` });
				mudou = ['Apelido', escrito(nick) || 'o nome padrão'];
				aviso = nick ? `${icone('tag')} Nickname mudado para **${escapeMarkdown(nick)}**.` : `${icone('tag')} Voltei ao nome padrão.`;
				break;
			}
			case MODAL.avatar:
			case MODAL.banner: {
				const campoDaImagem = formulario === 'avatar' ? 'avatar' : 'banner';
				const nome = campoDaImagem === 'avatar' ? 'Avatar' : 'Banner';
				if (marcado(i, 'padrao')) {
					await i.guild.members.editMe({ [campoDaImagem]: null, reason: `Customizar: por ${i.user.tag}` });
					mudou = [nome, 'voltou ao padrão'];
					aviso = `${icone('imagem')} ${nome} padrão de volta neste servidor.`;
					break;
				}
				const imagem = await lerImagem(i);
				if (!imagem) {
					aviso = `${icone('info')} Nada mudou: envie uma imagem ou cole um link.`;
					break;
				}
				await i.guild.members.editMe({ [campoDaImagem]: imagem, reason: `Customizar: por ${i.user.tag}` });
				mudou = [nome, 'imagem nova'];
				aviso = `${icone('sucesso')} ${nome} atualizado neste servidor.`;
				break;
			}
			case MODAL.status: {
				const numero = extra === '2' ? 2 : 1;
				const c = ler();
				const tipo = i.fields.getStringSelectValues('tipo')[0];
				const textoStatus = i.fields.getTextInputValue('texto').replace(/\s+/g, ' ').trim();
				while (c.status.length < 2) c.status.push(null);
				if (marcado(i, 'tirar')) {
					c.status[numero - 1] = null;
					aviso = `${icone('status')} Status ${numero} tirado.`;
				} else if (!textoStatus || !ehTipo(tipo)) {
					aviso = `${icone('aviso')} Escreva o texto do status. Nada mudou.`;
					break;
				} else {
					c.status[numero - 1] = { tipo, texto: textoStatus };
					aviso = `${icone('status')} Status ${numero} salvo: ${descreverStatus(c.status[numero - 1])}.`;
				}
				salvar(c);
				mudou = [`Status ${numero}`, escrito(c.status[numero - 1]?.texto) || 'tirado'];
				vez = numero - 1;
				aplicarStatus();
				break;
			}
			default:
				return;
		}
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.warn('Erro no Customizar:', e instanceof Error ? e.message : e);
		aviso = `${icone('aviso')} Não consegui: ${explicarErro(e)}.`;
	}
	if (mudou) void registrarEvento(i.guild, 'call.identidade', { por: i.user.id, linhas: [mudou] });
	// O membro do bot muda depois do editMe: busca de novo para o painel mostrar como ficou
	await i.guild.members.fetchMe().catch(() => {});
	return mostrar(i, painelCustomizar(i.guild, aviso));
}
