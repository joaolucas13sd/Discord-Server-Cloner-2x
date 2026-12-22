import fs from 'node:fs';
import path from 'node:path';
import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	MediaGalleryBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	escapeMarkdown,
	type AttachmentPayload,
	type Guild,
	type GuildMember,
	type PermissionsBitField,
} from 'discord.js';
import { FUSO, nomeDoFuso } from '../agendamentos/tempo';
import { listarAgendamentos, listarSorteios, obterBoasVindas, obterConfig, problemaAoSalvar } from '../armazenamento';
import { CORES_DO_TEMA, icone, lerTemaDosIcones } from '../emojis';
import { resumoEstoque } from '../estoque/comando';
import { resumoLeiloes } from '../leilao/comando';
import { resumoProdutos } from '../loja/produtos';
import { resumoTickets } from '../tickets/comando';
import { resumoPontos } from '../pontos/painel';
import { estado, portalDoBot } from '../estado';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { cargosDeAdmin, cargosDeMembro, cargosDeSuporte, cargosDoTipo, podeMudarCargos, podeUsar, type Funcao, type TipoCargo } from '../permissoes';
import { avisoDoCanal } from '../util/canais';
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

/** Problemas do bot inteiro que quem cuida dele precisa saber na hora. */
function avisosDoBot(appId: string): string[] {
	const avisos = [avisoDeIntents(appId)];
	const disco = problemaAoSalvar();
	if (disco) {
		avisos.push(
			`${icone('aviso')} **Não estou conseguindo gravar os dados** desde <t:${segundos(disco.desde)}:t>. O que mudar agora se perde se eu reiniciar: veja se o disco da hospedagem está cheio.`,
		);
	}
	if (estado.servicosParados.length) {
		avisos.push(`${icone('aviso')} Não ligou: **${estado.servicosParados.map((s) => s.nome).join('**, **')}**. Me reinicie; se continuar, o motivo está no log da hospedagem.`);
	}
	return avisos.filter((a) => a !== null);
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
	const avisos = avisosDoBot(member.client.user.id);
	if (avisos.length) itens.push(texto(avisos.map((a) => `-# ${a}`).join('\n')));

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
/** "@A, @B e @C", ou "nenhum". */
function nomesDosCargos(guild: Guild, ids: string[]): string {
	const nomes = ids.map((id) => nomeDoCargo(guild, id));
	return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}` : (nomes[0] ?? 'nenhum');
}
const nomeDoCanal = (guild: Guild, id?: string | null) => (id ? (canalDeTexto(guild, id)?.toString() ?? 'apagado') : 'nenhum');

export function painelConfiguracoes(guild: Guild, aviso?: string): Painel {
	const c = obterConfig(guild.id);
	const bv = obterBoasVindas(guild.id);
	const topo = [`## ${icone('configuracoes')} Configurações`, `${icone('seta')} O que precisa configurar?`];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('cargo')} **Cargos** · Administrador: ${nomesDosCargos(guild, cargosDeAdmin(guild.id))} · Suporte: ${nomesDosCargos(guild, cargosDeSuporte(guild.id))} · Membro: ${nomesDosCargos(guild, cargosDeMembro(guild.id))}`,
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

export const TIPOS_CARGO: readonly TipoCargo[] = ['admin', 'suporte', 'membro'];
/** Quantos cargos dá para escolher de cada tipo. */
export const MAX_CARGOS_POR_TIPO = 10;

export function painelCargos(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const guild = member.guild;
	const membros = cargosDeMembro(guild.id);
	const valor = (ids: string[]) => (ids.length ? ids.map((id) => (guild.roles.cache.has(id) ? `<@&${id}>` : '*cargo apagado*')).join(' ') : 'Nenhum');

	const topo = [`## ${icone('cargo')} Configurar cargos`, `-# ${escapeMarkdown(guild.name)} · até ${MAX_CARGOS_POR_TIPO} cargos de cada tipo`];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('seta')} **Administrador:** ${valor(cargosDeAdmin(guild.id))}`,
		'-# Conseguem usar todas as funções do bot, mesmo sem as permissões do Discord.',
		`${icone('seta')} **Suporte:** ${valor(cargosDeSuporte(guild.id))}`,
		'-# Atendem os tickets. A IA aprende o jeito de atender com as respostas de quem tem estes cargos.',
		`${icone('seta')} **Membro:** ${valor(membros)}`,
		'-# Eu dou estes cargos automaticamente a quem entra no servidor (menos bots).',
	];
	const alertas: string[] = [];
	for (const id of membros) {
		const cargo = guild.roles.cache.get(id);
		const problema = problemaDoCargoDeMembro(guild, cargo);
		if (problema) alertas.push(`${icone('aviso')} Não consigo dar o Cargo de Membro: ${explicarProblemaDoCargo(problema, cargo?.toString() ?? 'o cargo')}.`);
	}
	if (membros.length && !estado.intentMembros) alertas.push(avisoIntent());
	const pode = podeMudarCargos(member, permissoes);
	if (!pode) alertas.push(`${icone('cadeado')} Só quem tem a permissão **Gerenciar cargos** pode trocar estes cargos.`);

	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(
			lista(
				ID_CFG.escolherCargo,
				opcao('admin', 'Cargos de Administrador', { emoji: icone('escudo'), descricao: 'Conseguem usar todas as funções do bot' }),
				opcao('suporte', 'Cargos de Suporte', { emoji: icone('suporte'), descricao: 'Atendem os tickets e ensinam a IA' }),
				opcao('membro', 'Cargos de Membro', { emoji: icone('usuario'), descricao: 'Dados automaticamente a quem entra no servidor' }),
			)
				.setPlaceholder('Escolha quais cargos definir')
				.setDisabled(!pode),
		),
		linha(botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

/** Nome de cada tipo de cargo nas mensagens. */
export const NOMES_DOS_CARGOS: Record<TipoCargo, string> = {
	admin: 'Cargos de Administrador',
	suporte: 'Cargos de Suporte',
	membro: 'Cargos de Membro',
};

const EXPLICACAO_DOS_CARGOS: Record<TipoCargo, string> = {
	admin:
		'Quem tiver um destes cargos consegue usar todas as funções do bot (menos a Proteção), mesmo sem as permissões do Discord.\n-# Trocar os cargos continua pedindo a permissão **Gerenciar cargos**.',
	suporte:
		'Quem tiver um destes cargos atende os tickets: assume, responde, entrega produtos e fecha.\n-# A IA dos tickets aprende o jeito de escrever e de resolver com as respostas de quem tem estes cargos.',
	membro: 'Eu dou estes cargos automaticamente a todo mundo que entrar no servidor.\n-# Eles precisam ficar abaixo do meu cargo, e eu preciso da permissão **Gerenciar cargos**.',
};

/** Os cargos de um tipo, todos de uma vez (vazio = nenhum). */
export function modalCargo(tipo: TipoCargo, guild: Guild) {
	const cargos = new RoleSelectMenuBuilder().setCustomId('cargos').setPlaceholder('Nenhum cargo').setRequired(false).setMinValues(0).setMaxValues(MAX_CARGOS_POR_TIPO);
	// Só preenche os que ainda existem: um padrão inválido faz o Discord recusar o formulário
	const atuais = cargosDoTipo(guild.id, tipo).filter((id) => guild.roles.cache.has(id)).slice(0, MAX_CARGOS_POR_TIPO);
	if (atuais.length) cargos.setDefaultRoles(atuais);
	return new ModalBuilder()
		.setCustomId(`${MODAL_CFG.cargo}:${tipo}`)
		.setTitle(NOMES_DOS_CARGOS[tipo])
		.addTextDisplayComponents(texto(EXPLICACAO_DOS_CARGOS[tipo]))
		.addLabelComponents(rotulo('Cargos', `Marque todos os que valem (até ${MAX_CARGOS_POR_TIPO}). Para tirar um, desmarque.`).setRoleSelectMenuComponent(cargos));
}

// ---------- Canais ----------

export type TipoCanal = 'boas_vindas' | 'entradas' | 'saidas';
export const TIPOS_CANAL: readonly TipoCanal[] = ['boas_vindas', 'entradas', 'saidas'];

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
	const alertas = [bv?.ativo ? avisoDoCanal(guild, bv.canalId) : null, avisoDoCanal(guild, c.canalEntradas), avisoDoCanal(guild, c.canalSaidas)].filter(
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
