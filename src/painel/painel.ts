import fs from 'node:fs';
import path from 'node:path';
import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	MediaGalleryBuilder,
	ModalBuilder,
	PermissionFlagsBits,
	RoleSelectMenuBuilder,
	escapeMarkdown,
	type AttachmentPayload,
	type Guild,
	type GuildMember,
	type PermissionsBitField,
} from 'discord.js';
import { FUSO, nomeDoFuso } from '../agendamentos/tempo';
import { listarAgendamentos, listarSorteios, obterBoasVindas, obterConfig } from '../armazenamento';
import { CORES_DO_TEMA, icone, lerTemaDosIcones } from '../emojis';
import { resumoEstoque } from '../estoque/comando';
import { resumoLeiloes } from '../leilao/comando';
import { resumoProdutos } from '../loja/produtos';
import { resumoTickets } from '../tickets/comando';
import { resumoPontos } from '../pontos/painel';
import { estado, portalDoBot } from '../estado';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { podeMudarCargos, podeUsar, type Funcao } from '../permissoes';
import {
	TIPOS_DE_CANAL,
	botao,
	canalDeTexto,
	container,
	linha,
	lista,
	opcao,
	painel,
	rotulo,
	separador,
	texto,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { ID_TEMA } from '../tema/ids';
import { ID_CFG, ID_PAINEL, MODAL_CFG } from './ids';

type Permissoes = Readonly<PermissionsBitField>;
export type PainelComArquivos = Painel & { files: AttachmentPayload[] };

const RAIZ = path.join(__dirname, '..', '..');
const BANNER = path.join(RAIZ, 'assets', 'painel.png');
const VERSAO = (() => {
	try {
		return String(JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version ?? '');
	} catch {
		return '';
	}
})();

const segundos = (ms: number) => Math.floor(ms / 1000);

/** "Bom dia", "Boa tarde" ou "Boa noite", no fuso do bot. */
export function saudacao(agora = new Date(), fuso = FUSO): string {
	const hora = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: fuso }).format(agora));
	if (hora >= 5 && hora < 12) return 'Bom dia';
	if (hora >= 12 && hora < 18) return 'Boa tarde';
	return 'Boa noite';
}

/** Para onde cada botão do painel leva, e as funções que liberam o botão (basta poder usar uma). */
export const DESTINOS = {
	anuncios: ['anuncios'],
	automacoes: ['automaticas', 'automacoes'],
	boas_vindas: ['boas_vindas'],
	dm: ['dm'],
	sorteios: ['sorteios'],
	leiloes: ['leiloes'],
	estoque: ['estoque'],
	produtos: ['produtos'],
	tickets: ['tickets'],
	pontos: ['pontos'],
	protecao: ['protecao'],
	customizar: ['customizar'],
	icones: null,
	configuracoes: ['configuracoes'],
} as const satisfies Record<string, readonly Funcao[] | null>;
export type Destino = keyof typeof DESTINOS;

export function podeAbrir(member: GuildMember, destino: Destino, permissoes: Permissoes): boolean {
	const funcoes: readonly Funcao[] | null = DESTINOS[destino];
	return funcoes === null || funcoes.some((f) => podeUsar(member, f, permissoes));
}

const ir = (destino: Destino) => `${ID_PAINEL.ir}:${destino}`;

function resumo(guild: Guild): string[] {
	const bv = obterBoasVindas(guild.id);
	const canalBv = bv?.ativo ? canalDeTexto(guild, bv.canalId) : undefined;
	const ativas = listarAgendamentos(guild.id).filter((a) => a.ativo && a.proximoEnvio);
	const sorteios = listarSorteios(guild.id).filter((s) => s.status === 'ativo' && s.terminaEm);
	const proximo = (lista: number[]) => `<t:${segundos(Math.min(...lista))}:R>`;
	return [
		`${icone('boas_vindas')} **Boas-vindas** · ${canalBv ? `ligadas em ${canalBv}` : bv?.ativo ? 'ligadas, mas sem canal' : 'desligadas'}`,
		`${icone('agendar')} **Mensagens automáticas** · ${
			ativas.length
				? `${ativas.length} ${ativas.length === 1 ? 'ativa' : 'ativas'} · próxima ${proximo(ativas.map((a) => a.proximoEnvio!))}`
				: 'nenhuma ativa'
		}`,
		`${icone('sorteio')} **Sorteios** · ${
			sorteios.length
				? `${sorteios.length} acontecendo · o próximo termina ${proximo(sorteios.map((s) => s.terminaEm!))}`
				: 'nenhum acontecendo'
		}`,
		`${icone('martelo')} **Leilões** · ${resumoLeiloes(guild.id)}`,
		`${icone('estoque')} **Pedir estoque** · ${resumoEstoque(guild)}`,
		`${icone('sacola')} **Produtos** · ${resumoProdutos(guild)}`,
		`${icone('ticket')} **Tickets** · ${resumoTickets(guild)}`,
		`${icone('moedas')} **Loja de Pontos** · ${resumoPontos(guild)}`,
	];
}

/** Aviso no painel principal quando falta ativar intents privilegiadas no Developer Portal. */
function avisoDeIntents(appId: string): string | null {
	const faltam = [
		!estado.intentMembros && { nome: 'Server Members Intent', para: 'boas-vindas, Cargo de Membro, entradas/saídas, Invite Tracker e Enviar DM' },
		!estado.intentConteudo && { nome: 'Message Content Intent', para: 'a IA dos tickets e das dúvidas, alertas de feedback negativo, anti-invite e self-bot' },
	].filter((f) => f !== false);
	if (!faltam.length) return null;
	const nomes = faltam.map((f) => `**${f.nome}**`).join(' e ');
	const parados = faltam.map((f) => f.para).join(', ');
	return `${icone('aviso')} Falta ativar ${nomes} no [Developer Portal](${portalDoBot(appId)}) → Bot → Save Changes, e me reiniciar. Sem ${faltam.length > 1 ? 'elas' : 'ela'}, ${parados} ficam parados.`;
}

/** O painel de controle: banner, saudação, um resumo e um botão para cada função. */
export function painelPrincipal(member: GuildMember, permissoes: Permissoes, aviso?: string): PainelComArquivos {
	const guild = member.guild;
	const itens: ItemDoContainer[] = [];
	const temBanner = fs.existsSync(BANNER);
	if (temBanner) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL('attachment://painel.png').setDescription('Painel de Controle')));
	const topo = [`## ${saudacao()}, ${escapeMarkdown(member.displayName)}!`, '-# Aqui você gerencia o bot de um jeito simples e rápido.'];
	if (aviso) topo.push(aviso);
	itens.push(texto(topo.join('\n')), separador(), texto(resumo(guild).join('\n')));
	const intents = avisoDeIntents(member.client.user.id);
	if (intents) itens.push(texto(`-# ${intents}`));

	const bloqueado = (d: Destino) => !podeAbrir(member, d, permissoes);
	const nomeDoBot = escapeMarkdown(guild.members.me?.displayName ?? member.client.user.username);
	return {
		...painel(
			container(itens),
			linha(
				botao(ir('anuncios'), 'Anúncios', { estilo: ButtonStyle.Success, emoji: icone('anuncio'), desativado: bloqueado('anuncios') }),
				botao(ir('automacoes'), 'Automações', { estilo: ButtonStyle.Primary, emoji: icone('automacao'), desativado: bloqueado('automacoes') }),
				botao(ir('boas_vindas'), 'Boas-vindas', { estilo: ButtonStyle.Primary, emoji: icone('boas_vindas'), desativado: bloqueado('boas_vindas') }),
				botao(ir('tickets'), 'Tickets', { estilo: ButtonStyle.Success, emoji: icone('ticket'), desativado: bloqueado('tickets') }),
				botao(ir('pontos'), 'Loja de Pontos', { estilo: ButtonStyle.Success, emoji: icone('moedas'), desativado: bloqueado('pontos') }),
			),
			linha(
				botao(ir('sorteios'), 'Sorteios', { estilo: ButtonStyle.Success, emoji: icone('sorteio'), desativado: bloqueado('sorteios') }),
				botao(ir('leiloes'), 'Leilões', { estilo: ButtonStyle.Success, emoji: icone('martelo'), desativado: bloqueado('leiloes') }),
				botao(ir('estoque'), 'Pedir estoque', { estilo: ButtonStyle.Success, emoji: icone('estoque'), desativado: bloqueado('estoque') }),
				botao(ir('produtos'), 'Produtos', { estilo: ButtonStyle.Success, emoji: icone('sacola'), desativado: bloqueado('produtos') }),
				botao(ir('dm'), 'Enviar DM', { estilo: ButtonStyle.Primary, emoji: icone('email'), desativado: bloqueado('dm') }),
			),
			linha(
				botao(ir('customizar'), 'Customizar', { estilo: ButtonStyle.Primary, emoji: icone('customizar'), desativado: bloqueado('customizar') }),
				botao(ir('configuracoes'), 'Configurações', { emoji: icone('configuracoes'), desativado: bloqueado('configuracoes') }),
				botao(ir('protecao'), 'Proteção', { emoji: icone('escudo'), desativado: bloqueado('protecao') }),
				botao(ir('icones'), 'Ícones', { emoji: icone('brilho') }),
			),
			texto(`-# ${nomeDoBot}${VERSAO ? ` © v${VERSAO}` : ''}`),
		),
		files: temBanner ? [{ attachment: BANNER, name: 'painel.png' }] : [],
	};
}

// ---------- Configurações ----------

const nomeDoCargo = (guild: Guild, id?: string | null) => (id ? (guild.roles.cache.has(id) ? `<@&${id}>` : 'apagado') : 'nenhum');
/** "@A e @B" (o cargo principal e o "+1"), ou "nenhum". */
function nomesDosCargos(guild: Guild, ...ids: (string | null | undefined)[]): string {
	const validos = ids.filter((id): id is string => !!id);
	return validos.length ? validos.map((id) => nomeDoCargo(guild, id)).join(' e ') : 'nenhum';
}
const nomeDoCanal = (guild: Guild, id?: string | null) => (id ? (canalDeTexto(guild, id)?.toString() ?? 'apagado') : 'nenhum');

export function painelConfiguracoes(guild: Guild, aviso?: string): Painel {
	const c = obterConfig(guild.id);
	const bv = obterBoasVindas(guild.id);
	const topo = [`## ${icone('configuracoes')} Configurações`, `${icone('seta')} O que precisa configurar?`];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('cargo')} **Cargos** · Administrador: ${nomesDosCargos(guild, c.cargoAdmin, c.cargoAdminExtra)} · Suporte: ${nomesDosCargos(guild, c.cargoSuporte, c.cargoSuporteExtra)} · Membro: ${nomeDoCargo(guild, c.cargoMembro)}`,
		`${icone('canal')} **Canais** · Boas-vindas: ${bv?.ativo ? nomeDoCanal(guild, bv.canalId) : 'desligadas'} · Entradas: ${nomeDoCanal(guild, c.canalEntradas)} · Saídas: ${nomeDoCanal(guild, c.canalSaidas)}`,
		`${icone('aparencia')} **Tema da loja** · Cor dos ícones: ${CORES_DO_TEMA[lerTemaDosIcones().cor].nome}`,
		`-# ${icone('relogio')} Fuso dos horários: ${nomeDoFuso(FUSO)} (muda no arquivo .env, em FUSO_HORARIO)`,
	];
	return painel(
		container([texto(topo.join('\n')), separador(), texto(linhas.join('\n'))]),
		linha(
			botao(ID_CFG.cargos, 'Cargos', { emoji: icone('cargo') }),
			botao(ID_CFG.canais, 'Canais', { emoji: icone('canal') }),
			botao(ID_TEMA.abrir, 'Tema da loja', { emoji: icone('aparencia') }),
		),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

const avisoIntent = () =>
	`${icone('aviso')} Para eu perceber quem entra e sai, ative **Server Members Intent** no Developer Portal (seu aplicativo → Bot) e me reinicie.`;

// ---------- Cargos ----------

/** "extra" é o "+1 cargo": mais um de Administrador e/ou mais um de Suporte. */
export type TipoCargo = 'admin' | 'suporte' | 'membro' | 'extra';
export const TIPOS_CARGO: readonly TipoCargo[] = ['admin', 'suporte', 'membro', 'extra'];

export function painelCargos(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const guild = member.guild;
	const c = obterConfig(guild.id);
	const membro = c.cargoMembro ? guild.roles.cache.get(c.cargoMembro) : undefined;
	const valor = (id?: string | null) => (id ? (guild.roles.cache.has(id) ? `<@&${id}>` : 'o cargo foi apagado') : 'Não definido');

	const topo = [`## ${icone('cargo')} Configurar cargos`, `-# ${escapeMarkdown(guild.name)}`];
	if (aviso) topo.push(aviso);
	const extras = [
		c.cargoAdminExtra && `${valor(c.cargoAdminExtra)} (administrador)`,
		c.cargoSuporteExtra && `${valor(c.cargoSuporteExtra)} (suporte)`,
	].filter((x): x is string => !!x);
	const linhas = [
		`${icone('seta')} **Cargo de Administrador:** ${valor(c.cargoAdmin)}`,
		'-# Consegue usar todas as funções do bot, mesmo sem as permissões do Discord.',
		`${icone('seta')} **Cargo de Suporte:** ${valor(c.cargoSuporte)}`,
		'-# Atende os tickets. A IA aprende o jeito de atender com as respostas de quem tem este cargo.',
		`${icone('seta')} **Cargo de Membro:** ${valor(c.cargoMembro)}`,
		'-# Eu dou este cargo automaticamente a quem entra no servidor (menos bots).',
		`${icone('mais')} **+1 cargo:** ${extras.length ? extras.join(' · ') : 'nenhum'}`,
		'-# Mais um cargo de Administrador ou de Suporte, com as mesmas funções.',
	];
	const alertas: string[] = [];
	if (c.cargoMembro) {
		const problema = problemaDoCargoDeMembro(guild, membro);
		if (problema) alertas.push(`${icone('aviso')} Não consigo dar o Cargo de Membro: ${explicarProblemaDoCargo(problema, membro?.toString() ?? 'o cargo')}.`);
		if (!estado.intentMembros) alertas.push(avisoIntent());
	}
	const pode = podeMudarCargos(member, permissoes);
	if (!pode) alertas.push(`${icone('cadeado')} Só quem tem a permissão **Gerenciar cargos** pode trocar estes cargos.`);

	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(
			lista(
				ID_CFG.escolherCargo,
				opcao('admin', 'Cargo de Administrador', { emoji: icone('escudo'), descricao: 'Consegue usar todas as funções do bot' }),
				opcao('suporte', 'Cargo de Suporte', { emoji: icone('suporte'), descricao: 'Atende os tickets e ensina a IA' }),
				opcao('membro', 'Cargo de Membro', { emoji: icone('usuario'), descricao: 'Dado automaticamente a quem entra no servidor' }),
				opcao('extra', '+1 cargo (Administrador ou Suporte)', { emoji: icone('mais'), descricao: 'Mais um cargo com as mesmas funções' }),
			)
				.setPlaceholder('Clique aqui para redefinir algum cargo')
				.setDisabled(!pode),
		),
		linha(botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

/** Nome de cada cargo nas mensagens. */
export const NOMES_DOS_CARGOS: Record<Exclude<TipoCargo, 'extra'>, string> = {
	admin: 'Cargo de Administrador',
	suporte: 'Cargo de Suporte',
	membro: 'Cargo de Membro',
};

/** O "+1 cargo": mais um de Administrador e mais um de Suporte (vazio = sem). */
function modalCargoExtra(guild: Guild) {
	const c = obterConfig(guild.id);
	const menu = (id: string, atual?: string | null) => {
		const m = new RoleSelectMenuBuilder().setCustomId(id).setPlaceholder('Nenhum').setRequired(false).setMinValues(0).setMaxValues(1);
		if (atual && guild.roles.cache.has(atual)) m.setDefaultRoles(atual);
		return m;
	};
	return new ModalBuilder()
		.setCustomId(`${MODAL_CFG.cargo}:extra`)
		.setTitle('+1 cargo')
		.addTextDisplayComponents(texto('Mais um cargo com as mesmas funções do Cargo de Administrador ou do Cargo de Suporte.\n-# Deixe vazio para tirar.'))
		.addLabelComponents(
			rotulo('+1 Cargo de Administrador', 'Usa todas as funções do bot (menos a Proteção)').setRoleSelectMenuComponent(menu('admin', c.cargoAdminExtra)),
			rotulo('+1 Cargo de Suporte', 'Atende os tickets e ensina a IA').setRoleSelectMenuComponent(menu('suporte', c.cargoSuporteExtra)),
		);
}

export function modalCargo(tipo: TipoCargo, guild: Guild) {
	if (tipo === 'extra') return modalCargoExtra(guild);
	const c = obterConfig(guild.id);
	const atual = tipo === 'admin' ? c.cargoAdmin : tipo === 'suporte' ? c.cargoSuporte : c.cargoMembro;
	const cargos = new RoleSelectMenuBuilder().setCustomId('cargo').setPlaceholder('Escolha o cargo').setRequired(!atual);
	// Só preenche o que ainda existe: um padrão inválido faz o Discord recusar o formulário
	if (atual && guild.roles.cache.has(atual)) cargos.setDefaultRoles(atual);
	const explicacao =
		tipo === 'admin'
			? 'Quem tiver este cargo consegue usar todas as funções do bot (anúncios, automações, DM, sorteios, pedidos de estoque, produtos, boas-vindas e configurações), mesmo sem as permissões do Discord.\n-# Trocar os cargos continua pedindo a permissão **Gerenciar cargos**.'
			: tipo === 'suporte'
				? 'Quem tiver este cargo atende os tickets: assume, responde, entrega produtos e fecha.\n-# A IA dos tickets aprende o jeito de escrever e de resolver com as respostas de quem tem este cargo.'
				: 'Eu dou este cargo automaticamente a todo mundo que entrar no servidor.\n-# Ele precisa ficar abaixo do meu cargo, e eu preciso da permissão **Gerenciar cargos**.';
	const modal = new ModalBuilder()
		.setCustomId(`${MODAL_CFG.cargo}:${tipo}`)
		.setTitle(NOMES_DOS_CARGOS[tipo])
		.addTextDisplayComponents(texto(explicacao))
		.addLabelComponents(rotulo('Cargo').setRoleSelectMenuComponent(cargos));
	if (atual) {
		modal.addLabelComponents(
			rotulo(tipo === 'membro' ? 'Não dar cargo a quem entra' : `Não usar ${NOMES_DOS_CARGOS[tipo]}`, 'Marque para tirar este cargo das configurações.').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('tirar').setDefault(false),
			),
		);
	}
	return modal;
}

// ---------- Canais ----------

export type TipoCanal = 'boas_vindas' | 'entradas' | 'saidas';
export const TIPOS_CANAL: readonly TipoCanal[] = ['boas_vindas', 'entradas', 'saidas'];

/** Aviso quando eu não consigo enviar no canal escolhido. */
function faltaNoCanal(guild: Guild, id?: string | null): string | null {
	const canal = canalDeTexto(guild, id ?? null);
	const eu = guild.members.me;
	if (!canal || !eu) return null;
	const p = canal.permissionsFor(eu);
	const falta = [
		!p.has(PermissionFlagsBits.ViewChannel) && 'Ver canal',
		!p.has(PermissionFlagsBits.SendMessages) && 'Enviar mensagens',
	].filter(Boolean);
	return falta.length ? `${icone('aviso')} Não consigo enviar em ${canal}: falta a permissão ${falta.join(' e ')}.` : null;
}

export function painelCanais(guild: Guild, aviso?: string): Painel {
	const c = obterConfig(guild.id);
	const bv = obterBoasVindas(guild.id);
	const valor = (id?: string | null) => (id ? (canalDeTexto(guild, id)?.toString() ?? 'o canal foi apagado') : 'Não definido');
	const boasVindas = bv?.ativo ? valor(bv.canalId) : bv?.canalId ? `${valor(bv.canalId)} · desligadas` : 'Não definido';

	const topo = [`## ${icone('canal')} Configurar canais`, `-# ${escapeMarkdown(guild.name)}`];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('seta')} **Boas-vindas:** ${boasVindas}`,
		'-# Mando uma mensagem automática nesse canal assim que alguém entra. O texto fica em **Boas-vindas**, no painel.',
		`${icone('seta')} **Entradas:** ${valor(c.canalEntradas)}`,
		'-# Aviso quem entrou, com quando a conta foi criada e quantos membros o servidor tem.',
		`${icone('seta')} **Saídas:** ${valor(c.canalSaidas)}`,
		'-# Aviso quem saiu, com quando entrou, quanto tempo ficou e os cargos que tinha.',
	];
	const alertas = [bv?.ativo ? faltaNoCanal(guild, bv.canalId) : null, faltaNoCanal(guild, c.canalEntradas), faltaNoCanal(guild, c.canalSaidas)].filter(
		(a): a is string => !!a,
	);
	if (!estado.intentMembros && (bv?.ativo || c.canalEntradas || c.canalSaidas)) alertas.push(avisoIntent());

	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(
			lista(
				ID_CFG.escolherCanal,
				opcao('boas_vindas', 'Canal de Boas-vindas', { emoji: icone('boas_vindas'), descricao: 'Mensagem automática para quem entra' }),
				opcao('entradas', 'Canal de Entradas', { emoji: icone('entrada'), descricao: 'Aviso com as informações de quem entrou' }),
				opcao('saidas', 'Canal de Saídas', { emoji: icone('saida'), descricao: 'Aviso com as informações de quem saiu' }),
			).setPlaceholder('Clique aqui para redefinir algum canal'),
		),
		linha(botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

const TEXTOS_CANAL: Record<TipoCanal, { titulo: string; explicacao: string; tirar: string; tirarDescricao: string }> = {
	boas_vindas: {
		titulo: 'Canal de Boas-vindas',
		explicacao:
			'Assim que alguém entrar no servidor, eu mando a mensagem de boas-vindas nesse canal.\n-# O texto e o tempo para apagar ficam em **Boas-vindas**, no painel.',
		tirar: 'Desligar as boas-vindas',
		tirarDescricao: 'Marque para eu parar de mandar a mensagem de boas-vindas.',
	},
	entradas: {
		titulo: 'Canal de Entradas',
		explicacao: 'Sempre que alguém entrar, eu aviso nesse canal: quem é, quando a conta foi criada e quantos membros o servidor tem agora.',
		tirar: 'Não avisar mais as entradas',
		tirarDescricao: 'Marque para eu parar de avisar quem entra.',
	},
	saidas: {
		titulo: 'Canal de Saídas',
		explicacao: 'Sempre que alguém sair, eu aviso nesse canal: quem era, quando entrou, quanto tempo ficou, os cargos que tinha e quantos membros sobraram.',
		tirar: 'Não avisar mais as saídas',
		tirarDescricao: 'Marque para eu parar de avisar quem sai.',
	},
};

export function modalCanal(tipo: TipoCanal, guild: Guild) {
	const c = obterConfig(guild.id);
	const bv = obterBoasVindas(guild.id);
	const atual = tipo === 'boas_vindas' ? bv?.canalId : tipo === 'entradas' ? c.canalEntradas : c.canalSaidas;
	const podeTirar = tipo === 'boas_vindas' ? !!bv?.ativo : !!atual;
	const canais = new ChannelSelectMenuBuilder()
		.setCustomId('canal')
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal')
		.setRequired(!podeTirar);
	if (canalDeTexto(guild, atual ?? null)) canais.setDefaultChannels(atual!);
	const t = TEXTOS_CANAL[tipo];
	const modal = new ModalBuilder()
		.setCustomId(`${MODAL_CFG.canal}:${tipo}`)
		.setTitle(t.titulo)
		.addTextDisplayComponents(texto(t.explicacao))
		.addLabelComponents(rotulo('Canal').setChannelSelectMenuComponent(canais));
	if (podeTirar) {
		modal.addLabelComponents(rotulo(t.tirar, t.tirarDescricao).setCheckboxComponent(new CheckboxBuilder().setCustomId('tirar').setDefault(false)));
	}
	return modal;
}
