import {
	ButtonBuilder,
	ButtonStyle,
	DiscordAPIError,
	MessageFlags,
	ModalBuilder,
	RESTJSONErrorCodes,
	SectionBuilder,
	ThumbnailBuilder,
	escapeMarkdown,
	type Client,
	type Guild,
	type GuildMember,
	type ModalSubmitInteraction,
	type PartialGuildMember,
	type RESTPostAPIChannelMessageJSONBody,
} from 'discord.js';
import { LIMITE_TEXTO_V2, blocosDeTexto } from '../anuncio/mensagem';
import { GLOBAL, lerModulo, salvarModulo, verModulo } from '../armazenamento';
import { ICONES, ehIcone, icone } from '../emojis';
import { estado } from '../estado';
import { registrarEvento } from '../logs/registrar';
import { ehDonoDoBot } from '../permissoes';
import { falhaPassageira } from '../util/discord';
import { buscarMembro } from '../util/membros';
import { botao, campo, container, linha, mostrar, painel, painelConfirmar, rotulo, secao, separador, texto, trecho, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { ErroDeUsuario, explicarErro } from '../util/validacao';
import { ID_AUTO } from './ids';
import {
	conectarSegundoBot,
	desconectarSegundoBot,
	idDoSegundoBot,
	lerTokenColado,
	mandarPeloSegundoBot,
	nomeDoSegundoBot,
	origemDoSegundoBot,
	segundoBotConectado,
	tokenDoSegundoBotRecusado,
} from './segundo-bot';

/**
 * Enviar DM (/painel → Automações → Enviar DM): quando alguém entra no servidor, um segundo bot
 * manda uma mensagem no privado da pessoa. As DMs saem de uma fila, uma por vez; se entrarem 30
 * pessoas em 3 minutos, elas passam a sair uma a cada 15 segundos (até a fila acabar), para o
 * segundo bot não parecer spam para o Discord.
 */

export const ID_EDM = {
	inicio: 'edm:inicio',
	ligar: 'edm:ligar',
	mensagem: 'edm:mensagem',
	testar: 'edm:testar',
	token: 'edm:token',
	/** Desconecta o segundo bot (depois do "tem certeza?"). */
	tokenTirar: 'edm:tokentirar',
} as const;
export const MODAL_EDM = {
	mensagem: 'edm:m:mensagem',
	token: 'edm:m:token',
} as const;

const MODULO = 'enviar-dm';

export interface TextosDaDm {
	titulo: string;
	mensagem: string;
}

export interface ConfigEnviarDm extends TextosDaDm {
	ativo: boolean;
	enviadas: number;
	/** Quem não aceita DM deste servidor. */
	fechadas: number;
	/** Quem entrou com a fila cheia e ficou sem DM. */
	semVez: number;
	ultimoEnvio: number | null;
	ultimoErro: { em: number; motivo: string } | null;
}

export const PADRAO_DM_DE_ENTRADA: Readonly<TextosDaDm> = {
	titulo: 'Bem-vindo(a) ao {servidor}!',
	mensagem: 'Oi, {usuario}! Que bom ter você por aqui.\nDá uma olhada nos canais do servidor e, se precisar de ajuda, é só chamar a equipe.',
};

export const PALAVRAS_DA_DM = [
	['{usuario}', 'a pessoa (menção)'],
	['{nome}', 'o nome dela'],
	['{servidor}', 'o nome do servidor'],
	['{membros}', 'quantos membros o servidor tem'],
] as const;

const padrao = (): ConfigEnviarDm => ({ ativo: false, ...PADRAO_DM_DE_ENTRADA, enviadas: 0, fechadas: 0, semVez: 0, ultimoEnvio: null, ultimoErro: null });
export const lerEnviarDm = (guildId: string) => lerModulo(guildId, MODULO, padrao);
const salvar = (guildId: string, c: ConfigEnviarDm, logo = true) => salvarModulo(guildId, MODULO, c, { logo });

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

// ---------- A mensagem ----------

const ATALHO = /(?<![\w<]):(\w{2,32}):(?!\d)/g;

/**
 * :nome: para o segundo bot: os ícones deste bot são emojis do aplicativo dele, que o segundo bot
 * não pode usar, então viram o emoji padrão; os emojis do servidor valem (ele está no servidor).
 */
function atalhosDoSegundoBot(t: string, guild: Guild): string {
	return t
		.split(/(```[\s\S]*?```|`[^`\n]*`)/)
		.map((parte, k) =>
			k % 2
				? parte
				: parte.replace(ATALHO, (original, nome: string) => {
						const minusculo = nome.toLowerCase();
						if (ehIcone(minusculo)) return ICONES[minusculo].padrao;
						const e = guild.emojis.cache.find((x) => x.name === nome) ?? guild.emojis.cache.find((x) => x.name?.toLowerCase() === minusculo);
						return e && e.available !== false ? e.toString() : original;
					}),
		)
		.join('');
}

/** A DM como ela chega: uma caixa com o ícone do servidor, o título, a mensagem e de onde ela veio. */
export function montarDmDeEntrada(t: TextosDaDm, membro: GuildMember): RESTPostAPIChannelMessageJSONBody {
	const guild = membro.guild;
	const valores: Record<string, string> = {
		usuario: `<@${membro.id}>`,
		nome: escapeMarkdown(membro.displayName),
		servidor: escapeMarkdown(guild.name),
		membros: guild.memberCount.toLocaleString('pt-BR'),
	};
	const preencher = (s: string) =>
		atalhosDoSegundoBot(s, guild).replace(/\{(\w{1,20})\}/g, (original, nome: string) => valores[nome] ?? (nome === nome.toUpperCase() ? valores[nome.toLowerCase()]?.toUpperCase() : undefined) ?? original);
	const blocos = blocosDeTexto(preencher(t.mensagem));
	if (!blocos.length) throw new ErroDeUsuario('escreva a mensagem');
	const titulo = preencher(t.titulo).replace(/\s+/g, ' ').trim();
	const primeiro = [titulo && `## ${titulo}`, blocos[0]].filter(Boolean).join('\n');
	const rodape = `-# 💬 Mensagem automática de **${escapeMarkdown(guild.name)}**`;
	const tamanho = primeiro.length + blocos.slice(1).reduce((n, b) => n + b.length, 0) + rodape.length;
	if (tamanho > LIMITE_TEXTO_V2) throw new ErroDeUsuario('a mensagem ficou grande demais (cabem 4.000 caracteres, contando os emojis e o nome do servidor)');
	const icon = guild.iconURL({ size: 256 });
	const itens: ItemDoContainer[] = [icon ? new SectionBuilder().addTextDisplayComponents(texto(primeiro)).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)) : texto(primeiro)];
	for (const bloco of blocos.slice(1)) itens.push(separador(), texto(bloco));
	itens.push(separador(), texto(rodape));
	return { components: [container(itens).toJSON()], flags: MessageFlags.IsComponentsV2, allowed_mentions: { parse: [] } };
}

// ---------- O segundo bot no servidor ----------

/** Se o segundo bot está em cada servidor, por 1 minuto (para não perguntar ao Discord a cada DM). */
const noServidor = new Map<string, { sim: boolean; em: number }>();
const VALIDADE_NO_SERVIDOR = 60_000;

async function segundoBotNoServidor(guild: Guild, conferirAgora = false): Promise<boolean> {
	const id = idDoSegundoBot();
	if (!id) return false;
	const guardado = noServidor.get(guild.id);
	if (!conferirAgora && guardado && Date.now() - guardado.em < VALIDADE_NO_SERVIDOR) return guardado.sim;
	let sim: boolean;
	try {
		sim = !!(await buscarMembro(guild, id));
	} catch {
		// O Discord não respondeu: vale o que eu sabia (e, sem saber nada, tento mandar mesmo assim)
		return guardado?.sim ?? true;
	}
	noServidor.set(guild.id, { sim, em: Date.now() });
	return sim;
}
const segundoBotNoServidorAgora = (guild: Guild) => noServidor.get(guild.id)?.sim ?? false;

export const linkDeConvite = (id: string) => `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot&permissions=0`;

// ---------- Mandar ----------

/** `passageiro`: o Discord falhou agora, e tentar de novo daqui a pouco pode dar certo. */
type Resultado = 'enviada' | 'fechada' | 'rapido' | { erro: string; passageiro?: boolean };

const TOKEN_RECUSADO = 'o Discord recusou o token do segundo bot (ele foi trocado ou apagado no Developer Portal?): o dono do bot precisa conectar de novo';
const FORA_DO_SERVIDOR = 'o segundo bot não está no servidor: convide ele pelo botão Convidar do painel';

/** Manda a DM para quem entrou (ou para quem pediu o teste). */
export async function enviarParaMembro(membro: GuildMember, t: TextosDaDm): Promise<Resultado> {
	if (tokenDoSegundoBotRecusado()) return { erro: TOKEN_RECUSADO };
	if (!segundoBotConectado()) return { erro: 'falta conectar o segundo bot' };
	if (!(await segundoBotNoServidor(membro.guild))) return { erro: FORA_DO_SERVIDOR };
	let corpo: RESTPostAPIChannelMessageJSONBody;
	try {
		corpo = montarDmDeEntrada(t, membro);
	} catch (e) {
		return { erro: explicarErro(e) };
	}
	try {
		await mandarPeloSegundoBot(membro.id, corpo);
		return 'enviada';
	} catch (e) {
		if (e instanceof DiscordAPIError) {
			if (e.status === 401) return { erro: TOKEN_RECUSADO };
			if (e.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser) return 'fechada';
			if (e.code === RESTJSONErrorCodes.OpeningDirectMessagesTooFast) return 'rapido';
		}
		return { erro: explicarErro(e), passageiro: falhaPassageira(e) };
	}
}

// ---------- A fila ----------

/** Com tantas entradas na janela (3 minutos), as DMs passam a sair uma a cada 15 segundos. */
export const ENTRADAS_PARA_DEVAGAR = 30;
/** Uma DM por segundo; depois de 30 entradas em 3 minutos, uma a cada 15 s. A fila guarda até 500 pessoas. */
export const RITMO_PADRAO_DA_DM = Object.freeze({ normal: 1_000, devagar: 15_000, janela: 3 * 60_000, maxNaFila: 500 });
let ritmo = { ...RITMO_PADRAO_DA_DM };
/** Só para os testes: intervalos curtos (o padrão volta sem argumento). */
export function ajustarRitmoDaDm(r?: Partial<typeof RITMO_PADRAO_DA_DM>) {
	ritmo = { ...RITMO_PADRAO_DA_DM, ...r };
}

interface NaFila {
	guild: Guild;
	userId: string;
	/** Quando entrou no servidor (ms). */
	em: number;
	/** Quantas vezes o Discord já falhou com essa DM. */
	vezes?: number;
}
const fila: NaFila[] = [];
/** Tentativas por pessoa quando o Discord falha. */
const MAX_TENTATIVAS = 4;

/** A fila também fica salva: um reinício no meio não deixa ninguém sem a DM. */
const MODULO_FILA = 'enviar_dm_fila';
/** Mais velha que isso, a boas-vindas na DM já perdeu o sentido. */
const VALIDADE_DA_FILA = 60 * 60_000;
type FilaSalva = [guildId: string, userId: string, em: number][];
const guardarFila = () => salvarModulo<FilaSalva>(GLOBAL, MODULO_FILA, fila.map((x) => [x.guild.id, x.userId, x.em]), { logo: false });

/** Ao ligar: volta para a fila quem ainda esperava a DM quando o bot desligou. */
export function retomarFilaDaDm(client: Client<true>) {
	const agora = Date.now();
	for (const [guildId, userId, em] of verModulo<FilaSalva>(GLOBAL, MODULO_FILA) ?? []) {
		const guild = client.guilds.cache.get(guildId);
		if (!guild || agora - em > VALIDADE_DA_FILA || fila.some((x) => x.guild.id === guildId && x.userId === userId)) continue;
		fila.push({ guild, userId, em });
	}
	guardarFila();
	agendar();
}
/** Quando cada pessoa entrou (só as dos últimos 3 minutos ficam). */
const entradas: number[] = [];
let devagar = false;
let proximoEnvio = 0;
let enviando = false;
let relogio: NodeJS.Timeout | undefined;

function entradasRecentes(agora = Date.now()) {
	while (entradas.length && entradas[0] <= agora - ritmo.janela) entradas.shift();
	return entradas.length;
}

/** O intervalo até a próxima DM: depois de 30 entradas em 3 minutos, 15 s até a fila acabar. */
function intervalo(): number {
	if (entradasRecentes() >= ENTRADAS_PARA_DEVAGAR) devagar = true;
	else if (!fila.length) devagar = false;
	return devagar ? ritmo.devagar : ritmo.normal;
}

function agendar() {
	if (relogio || enviando || !fila.length) return;
	relogio = setTimeout(
		() => {
			relogio = undefined;
			void mandarAProxima();
		},
		Math.max(0, proximoEnvio - Date.now()),
	);
	relogio.unref();
}

async function mandarAProxima() {
	const item = fila.shift();
	if (!item) return;
	enviando = true;
	try {
		await entregar(item);
	} catch (e) {
		console.error('Enviar DM: erro ao mandar uma DM da fila:', e);
	} finally {
		enviando = false;
		guardarFila();
		proximoEnvio = Date.now() + intervalo();
		agendar();
	}
}

/** O Discord falhou com essa DM: ela volta para o fim da fila (até MAX_TENTATIVAS vezes). */
function voltarParaAFila(item: NaFila): boolean {
	const vezes = (item.vezes ?? 0) + 1;
	if (vezes >= MAX_TENTATIVAS) return false;
	fila.push({ ...item, vezes });
	return true;
}

async function entregar(item: NaFila) {
	const { guild, userId } = item;
	const c = lerEnviarDm(guild.id);
	if (!c.ativo || !segundoBotConectado()) return;
	// Quem saiu antes da vez não recebe
	let membro: GuildMember | null;
	try {
		membro = await buscarMembro(guild, userId);
	} catch {
		return void voltarParaAFila(item);
	}
	if (!membro) return;
	const r = await enviarParaMembro(membro, c);
	if (r === 'rapido') {
		// O Discord pediu calma: volto para a frente da fila e passo a mandar devagar
		fila.unshift(item);
		devagar = true;
		return;
	}
	if (typeof r === 'object' && r.passageiro && voltarParaAFila(item)) return;
	const novo = lerEnviarDm(guild.id);
	if (r === 'enviada') {
		novo.enviadas++;
		novo.ultimoEnvio = Date.now();
		novo.ultimoErro = null;
	} else if (r === 'fechada') novo.fechadas++;
	else novo.ultimoErro = { em: Date.now(), motivo: r.erro };
	salvar(guild.id, novo, false);
	void registrarEvento(guild, 'enviar_dm.resultado', { pessoa: membro.user, linhas: [['Resultado', r === 'enviada' ? 'chegou' : r === 'fechada' ? 'a pessoa está com a DM fechada' : `não saiu: ${r.erro}`]] });
}

/** Alguém entrou: vai para a fila da DM (bots não recebem). */
export function aoEntrarEnviarDm(membro: GuildMember) {
	if (membro.id === idDoSegundoBot()) noServidor.set(membro.guild.id, { sim: true, em: Date.now() });
	if (membro.user.bot) return;
	const c = verModulo<ConfigEnviarDm>(membro.guild.id, MODULO);
	if (!c?.ativo || !segundoBotConectado()) return;
	if (fila.some((x) => x.guild.id === membro.guild.id && x.userId === membro.id)) return;
	entradas.push(Date.now());
	if (fila.length >= ritmo.maxNaFila) {
		const novo = lerEnviarDm(membro.guild.id);
		novo.semVez++;
		salvar(membro.guild.id, novo, false);
		return;
	}
	fila.push({ guild: membro.guild, userId: membro.id, em: Date.now() });
	guardarFila();
	intervalo();
	agendar();
}

/** Alguém saiu: sai da fila (e, se foi o segundo bot, eu anoto). */
export function aoSairEnviarDm(membro: GuildMember | PartialGuildMember) {
	if (membro.id === idDoSegundoBot()) noServidor.set(membro.guild.id, { sim: false, em: Date.now() });
	const k = fila.findIndex((x) => x.guild.id === membro.guild.id && x.userId === membro.id);
	if (k < 0) return;
	fila.splice(k, 1);
	guardarFila();
}

const naFilaDoServidor = (guildId: string) => fila.filter((x) => x.guild.id === guildId).length;

/** Só para os testes: a fila e o ritmo do começo. */
export function zerarFilaDaDm() {
	fila.length = 0;
	entradas.length = 0;
	devagar = false;
	proximoEnvio = 0;
	noServidor.clear();
	if (relogio) clearTimeout(relogio);
	relogio = undefined;
}
export const estadoDaFilaDaDm = () => ({ naFila: fila.length, devagar, proximoEnvio, enviando });

// ---------- Painel ----------

export function resumoEnviarDm(guildId: string): string {
	if (!verModulo<ConfigEnviarDm>(guildId, MODULO)?.ativo) return 'desligado';
	return segundoBotConectado() ? 'ligado' : 'ligado, mas falta o segundo bot';
}

/** O que falta para as DMs saírem. */
export function pendenciasDoEnviarDm(guild: Guild): string[] {
	const falta: string[] = [];
	if (!estado.intentMembros) falta.push('ativar o **Server Members Intent** deste bot no Developer Portal (para eu saber quem entra)');
	if (tokenDoSegundoBotRecusado()) falta.push('conectar o segundo bot de novo (o Discord recusou o token)');
	else if (!segundoBotConectado()) falta.push('conectar o segundo bot (o dono do bot, em **Conectar segundo bot**)');
	else if (!segundoBotNoServidorAgora(guild)) falta.push('convidar o segundo bot para o servidor (botão **Convidar**)');
	return falta;
}

export function painelEnviarDm(guild: Guild, aviso?: string): Painel {
	const c = lerEnviarDm(guild.id);
	const falta = pendenciasDoEnviarDm(guild);
	const topo = [
		`## ${icone('email')} Enviar DM`,
		'-# Quando alguém entra no servidor, um segundo bot manda uma mensagem no privado da pessoa. Se entrarem 30 pessoas em 3 minutos, as mensagens passam a sair uma a cada 15 segundos.',
	];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (c.ativo) {
		status = `${icone('cor_verde')} **Ligado**\n-# Cada pessoa que entra recebe a mensagem abaixo no privado.`;
		acao = botao(ID_EDM.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligado**\n-# ${falta.length ? 'Configure abaixo e depois ligue.' : 'Tudo pronto: toque em **Ligar**.'}`;
		acao = botao(ID_EDM.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 });
	}
	const naFila = naFilaDoServidor(guild.id);
	if (naFila) status += `\n-# ${icone('ampulheta')} ${plural(naFila, 'pessoa', 'pessoas')} na fila${devagar ? ' · uma DM a cada 15 segundos (entraram muitas pessoas de uma vez)' : ''}`;
	const numeros = [
		plural(c.enviadas, 'DM enviada', 'DMs enviadas'),
		c.fechadas ? `${plural(c.fechadas, 'pessoa', 'pessoas')} com a DM fechada` : '',
		c.semVez ? `${plural(c.semVez, 'pessoa', 'pessoas')} sem DM (fila cheia)` : '',
	].filter(Boolean);
	status += `\n-# ${numeros.join(' · ')}${c.ultimoEnvio ? ` · a última <t:${segundos(c.ultimoEnvio)}:R>` : ''}`;
	if (c.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(c.ultimoErro.em)}:R>: ${trecho(c.ultimoErro.motivo, 200)}`;

	const origem = origemDoSegundoBot();
	const id2 = idDoSegundoBot();
	const nome = nomeDoSegundoBot();
	const noServ = segundoBotNoServidorAgora(guild);
	let bot: string;
	if (tokenDoSegundoBotRecusado())
		bot = `${icone('aviso')} **Segundo bot:** o Discord recusou o token\n-# Ele foi trocado ou apagado no Developer Portal? ${
			origem === 'env' ? 'Troque o DM_BOT_TOKEN no .env e reinicie o bot.' : 'O dono do bot precisa conectar de novo.'
		}`;
	else if (!origem) bot = `${icone('robo')} **Segundo bot:** não conectado\n-# É ele quem manda as DMs. O dono do bot cria outro bot no Developer Portal e cola o token dele em **Conectar segundo bot**.`;
	else
		bot = `${icone('robo')} **Segundo bot:** ${nome ? `**${escapeMarkdown(nome)}**` : 'conectado'}${origem === 'env' ? ' (token no .env)' : ''}\n-# ${
			noServ ? 'Está no servidor e pronto para mandar as DMs.' : 'Ainda não está no servidor: toque em **Convidar** (ele não precisa de nenhuma permissão).'
		}`;
	const convidar = origem && !tokenDoSegundoBotRecusado() && id2 && !noServ ? new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(linkDeConvite(id2)).setLabel('Convidar').setEmoji(icone('convite')) : null;

	const previa = [c.titulo ? `**${trecho(c.titulo, 80)}**` : '', trecho(c.mensagem, 160)].filter(Boolean).join(' · ');
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		convidar ? secao(bot, convidar) : texto(bot),
		secao(
			[
				`${icone('texto')} **Mensagem**`,
				`-# ${previa}`,
				`-# Palavras: ${PALAVRAS_DA_DM.map(([palavra, oQue]) => `\`${palavra}\` ${oQue}`).join(' · ')}. Ícones como \`:sino:\` também funcionam.`,
			].join('\n'),
			botao(ID_EDM.mensagem, 'Editar mensagem', { emoji: icone('editar') }),
		),
	];
	if (falta.length) itens.push(texto(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`));

	const botoes = [
		botao(ID_AUTO.inicio, 'Voltar', { emoji: icone('voltar') }),
		botao(ID_EDM.testar, 'Testar', { emoji: icone('teste'), desativado: !segundoBotConectado() }),
	];
	// Com o token no .env, ele vale mais que o do painel: trocar por aqui não mudaria nada
	if (origem !== 'env') {
		botoes.push(
			origem
				? botao(ID_EDM.token, 'Token do segundo bot', { emoji: icone('chave') })
				: botao(ID_EDM.token, 'Conectar segundo bot', { estilo: ButtonStyle.Success, emoji: icone('chave') }),
		);
	}
	return painel(container(itens), linha(...botoes));
}

/** Mostra o painel, conferindo antes (se faz tempo) se o segundo bot está no servidor. */
async function mostrarPainel(i: Interacao, aviso?: string) {
	const guardado = noServidor.get(i.guildId);
	if (idDoSegundoBot() && !(guardado && Date.now() - guardado.em < VALIDADE_NO_SERVIDOR)) {
		if (!i.deferred && !i.replied && (!i.isModalSubmit() || i.isFromMessage())) await i.deferUpdate();
		await segundoBotNoServidor(i.guild);
	}
	return mostrar(i, painelEnviarDm(i.guild, aviso));
}

/** Abre o painel pelo menu de Automações. */
export const abrirEnviarDm = (i: Interacao) => mostrarPainel(i);

// ---------- Formulários ----------

function modalMensagem(t: TextosDaDm) {
	return new ModalBuilder()
		.setCustomId(MODAL_EDM.mensagem)
		.setTitle('Mensagem da DM de entrada')
		.addTextDisplayComponents(
			texto(`-# Palavras: ${PALAVRAS_DA_DM.map(([palavra]) => `\`${palavra}\``).join(' ')} · \`---\` numa linha vira uma linha divisória · ícones como \`:sino:\` e os emojis do servidor.`),
		)
		.addLabelComponents(
			rotulo('Título', 'Opcional. Aparece em destaque no topo.').setTextInputComponent(campo('titulo', { max: 200, dica: PADRAO_DM_DE_ENTRADA.titulo, valor: t.titulo })),
			rotulo('Mensagem', 'Até 3.000 caracteres. Aceita negrito, itálico e links.').setTextInputComponent(
				campo('mensagem', { longo: true, obrigatorio: true, max: 3000, dica: 'Oi, {usuario}! Que bom ter você por aqui...', valor: t.mensagem }),
			),
		);
}

function modalToken(temToken: boolean) {
	const linhas = [
		'No [Developer Portal](https://discord.com/developers/applications), crie outro aplicativo (o segundo bot), abra **Bot** → **Reset Token**, copie o token e cole aqui.',
		'-# O token fica guardado só neste bot e não aparece em nenhum painel. Depois eu mostro o link para convidar o segundo bot (ele não precisa de nenhuma permissão).',
	];
	if (temToken) linhas.push('-# Deixe vazio para desconectar o segundo bot.');
	return new ModalBuilder()
		.setCustomId(MODAL_EDM.token)
		.setTitle('Conectar o segundo bot')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('Token do segundo bot', 'É o token do outro bot, não o deste.').setTextInputComponent(campo('token', { dica: 'Cole o token aqui', max: 200, obrigatorio: !temToken })),
		);
}

/** O que alguém escreveu na mensagem quando não deu para salvar (para preencher de novo), por servidor e pessoa. */
const tentativas = new Map<string, TextosDaDm>();

const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot conecta o segundo bot (o token dá acesso a ele).`;
const TOKEN_NO_ENV = () => `${icone('info')} O token do segundo bot está no .env (DM_BOT_TOKEN) e vale mais que o do painel. Para trocar, mude ele lá e reinicie o bot.`;

// ---------- Interações ----------

/** O painel do Enviar DM ("edm:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('edm:')) return false;
	if (i.isModalSubmit()) {
		if (!i.isFromMessage()) return true;
		if (i.customId === MODAL_EDM.mensagem) await salvarMensagem(i);
		else if (i.customId === MODAL_EDM.token) await salvarToken(i);
		return true;
	}
	switch (i.customId) {
		case ID_EDM.inicio:
			await mostrarPainel(i);
			break;
		case ID_EDM.ligar: {
			const ligar = !lerEnviarDm(i.guildId).ativo;
			if (ligar) {
				await i.deferUpdate();
				await segundoBotNoServidor(i.guild, true);
				const falta = pendenciasDoEnviarDm(i.guild);
				if (falta.length) {
					await mostrar(i, painelEnviarDm(i.guild, `${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`));
					break;
				}
			}
			// Relido agora: a conferência acima espera o Discord, e a mensagem pode ter mudado nesse meio-tempo
			const c = lerEnviarDm(i.guildId);
			c.ativo = ligar;
			if (ligar) c.ultimoErro = null;
			else {
				for (let k = fila.length - 1; k >= 0; k--) if (fila[k].guild.id === i.guildId) fila.splice(k, 1);
				guardarFila();
			}
			salvar(i.guildId, c);
			await mostrarPainel(
				i,
				c.ativo ? `${icone('cor_verde')} Enviar DM ligado: quem entrar a partir de agora recebe a mensagem no privado.` : `${icone('cor_vermelho')} Enviar DM desligado. Quem estava na fila não recebe mais.`,
			);
			break;
		}
		case ID_EDM.mensagem: {
			if (!i.isButton()) break;
			const chave = `${i.guildId}:${i.user.id}`;
			const t = tentativas.get(chave) ?? lerEnviarDm(i.guildId);
			tentativas.delete(chave);
			await i.showModal(modalMensagem(t));
			break;
		}
		case ID_EDM.testar: {
			await i.deferUpdate();
			const r = await enviarParaMembro(i.member, lerEnviarDm(i.guildId));
			const nome = nomeDoSegundoBot();
			const aviso =
				r === 'enviada'
					? `${icone('email')} Mandei a mensagem no seu privado${nome ? `, pelo **${escapeMarkdown(nome)}**` : ''}. É assim que ela chega para quem entra.`
					: r === 'fechada'
						? `${icone('aviso')} O segundo bot não conseguiu te mandar DM: libere as mensagens diretas deste servidor (toque no nome do servidor → Configurações de privacidade → Mensagens diretas) e tente de novo.`
						: r === 'rapido'
							? `${icone('aviso')} O Discord pediu para o segundo bot ir mais devagar: tente de novo em alguns segundos.`
							: `${icone('aviso')} Não consegui mandar: ${r.erro}.`;
			await mostrar(i, painelEnviarDm(i.guild, aviso));
			break;
		}
		case ID_EDM.token: {
			if (!i.isButton()) break;
			if (!(await ehDonoDoBot(i.client, i.user.id))) await mostrarPainel(i, SO_O_DONO());
			else if (origemDoSegundoBot() === 'env') await mostrarPainel(i, TOKEN_NO_ENV());
			else await i.showModal(modalToken(origemDoSegundoBot() === 'painel'));
			break;
		}
		case ID_EDM.tokenTirar: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) {
				await mostrarPainel(i, SO_O_DONO());
				break;
			}
			if (origemDoSegundoBot() === 'painel') {
				desconectarSegundoBot();
				fila.length = 0;
				guardarFila();
				noServidor.clear();
			}
			await mostrarPainel(i, `${icone('cor_vermelho')} Segundo bot desconectado. As DMs param até outro ser conectado.`);
			break;
		}
	}
	return true;
}

async function salvarMensagem(i: ModalSubmitInteraction<'cached'>) {
	const t: TextosDaDm = { titulo: i.fields.getTextInputValue('titulo').replace(/\s+/g, ' ').trim(), mensagem: i.fields.getTextInputValue('mensagem').trim() };
	try {
		montarDmDeEntrada(t, i.member);
	} catch (e) {
		tentativas.set(`${i.guildId}:${i.user.id}`, t);
		return mostrarPainel(i, `${icone('aviso')} Nada mudou: ${explicarErro(e)}. Toque em **Editar mensagem** de novo: o que você escreveu foi guardado.`);
	}
	const c = lerEnviarDm(i.guildId);
	c.titulo = t.titulo;
	c.mensagem = t.mensagem;
	salvar(i.guildId, c);
	const conhecidas = new Set<string>(PALAVRAS_DA_DM.map(([palavra]) => palavra.slice(1, -1)));
	const conhece = (p: string) => conhecidas.has(p) || (p === p.toUpperCase() && conhecidas.has(p.toLowerCase()));
	const nomes = [...new Set(`${t.titulo}\n${t.mensagem}`.match(/\{[\p{L}\p{N}_]{1,20}\}/gu) ?? [])]
		.map((x) => x.slice(1, -1))
		.filter((p) => !conhece(p))
		.map((p) => {
			const certa = p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
			return conhecidas.has(certa) ? `\`{${p}}\` (use \`{${certa}}\`)` : `\`{${p}}\``;
		});
	const linhas = [`${icone('sucesso')} Mensagem salva. Toque em **Testar** para receber ela no seu privado.`];
	if (nomes.length === 1) linhas.push(`-# ${icone('aviso')} Não conheço ${nomes[0]}: ela sai do jeito que está.`);
	else if (nomes.length) linhas.push(`-# ${icone('aviso')} Não conheço ${nomes.slice(0, 5).join(', ')}${nomes.length > 5 ? ` e mais ${nomes.length - 5}` : ''}: elas saem do jeito que estão.`);
	return mostrarPainel(i, linhas.join('\n'));
}

/** O token colado no formulário: confere no Discord antes de guardar. Vazio desconecta (perguntando antes). */
async function salvarToken(i: ModalSubmitInteraction<'cached'>) {
	if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrarPainel(i, SO_O_DONO());
	if (origemDoSegundoBot() === 'env') return mostrarPainel(i, TOKEN_NO_ENV());
	const token = lerTokenColado(i.fields.getTextInputValue('token'));
	if (!token) {
		if (origemDoSegundoBot() !== 'painel') return mostrarPainel(i, `${icone('aviso')} Cole o token do segundo bot para conectar.`);
		return mostrar(
			i,
			painelConfirmar({
				emoji: icone('robo'),
				titulo: 'Desconectar o segundo bot?',
				linhas: ['As DMs de quem entra param até outro bot ser conectado, e quem está na fila não recebe mais.', '-# A mensagem continua salva. Para conectar de novo, será preciso colar o token.'],
				sim: { id: ID_EDM.tokenTirar, rotulo: 'Desconectar' },
				nao: { id: ID_EDM.inicio },
				emojiVoltar: icone('voltar'),
			}),
		);
	}
	await i.deferUpdate();
	try {
		const nome = await conectarSegundoBot(token, i.client.user.id);
		noServidor.clear();
		await segundoBotNoServidor(i.guild, true);
		const onde = segundoBotNoServidorAgora(i.guild) ? ' Ele já está no servidor.' : ' Agora toque em **Convidar** para colocar ele no servidor.';
		return mostrar(i, painelEnviarDm(i.guild, `${icone('sucesso')} Segundo bot conectado: **${escapeMarkdown(nome)}**.${onde}`));
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.warn('Enviar DM: erro ao conectar o segundo bot:', e instanceof Error ? e.message : e);
		return mostrar(i, painelEnviarDm(i.guild, `${icone('aviso')} Não conectei: ${explicarErro(e)}.`));
	}
}
