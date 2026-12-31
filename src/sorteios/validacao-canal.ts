import { AttachmentBuilder, ButtonStyle, DiscordAPIError, MediaGalleryBuilder, MessageFlags, OverwriteType, PermissionFlagsBits, RESTJSONErrorCodes, type Guild, type GuildMember, type NewsChannel, type TextChannel } from 'discord.js';
import { obterSorteio } from '../armazenamento';
import { icone } from '../emojis';
import { audienciaDe } from '../kiro/niveis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { canalQueServe, criarCanal } from '../painel/canais-automaticos';
import type { Permissoes } from '../permissoes';
import type { CanalAutomatico } from '../registro/registro';
import { darAcesso, tirarAcesso } from '../util/canal-privado';
import { acharNoCanal, apagarMensagem, codigoDe, esperaDaTentativa, mandar } from '../util/discord';
import { bom, caber, plural, ruim, segundos } from '../util/texto';
import { comTrava } from '../util/trava';
import { botao, canalDeTexto, container, emCodigo, linha, separador, texto, type ItemDoContainer } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { ID_SRTV } from './ids';
import { lerConfig, mudarConfig, principalDe } from './validacao-config';
import { ESTADOS, adiarCartao, cartoesNaHora, chegouAoCanal, emAnalise, emAberto, lerProva, linhasDoRegistro, mostrei, passosDe, perderMensagens, podePedirOutra, provasDe, refazerCartoes, ultimoAviso, verValidacao, versaoDe, type Passo, type ProvaEnviada, type Validacao } from './validacao';

/**
 * O canal privado da aprovação: um cartão para cada ganhador, com as imagens que ele mandou e os botões do administrador
 * principal. O cartão muda junto com a validação, e o prêmio nunca aparece nele, só o nome.
 */

const P = PermissionFlagsBits;
export const CANAL_DA_APROVACAO: CanalAutomatico = { nome: 'aprovação-sorteios', emoji: '🔎', quemVe: 'administradores' };

// ---------- O cartão ----------

const quando = (em: number) => `<t:${segundos(em)}:f>`;
const linhaDoNumero = (id: number) => `🔖 **Validação:** \`#${id}\``;

const SITUACAO: Partial<Record<Validacao['estado'], string>> = {
	prova_recebida: 'Aguardando aprovação administrativa',
	aguardando_aprovacao: 'Aguardando aprovação administrativa',
};
const FEITO: Record<Passo['tipo'], (p: Passo) => string[]> = {
	ganhou: () => [],
	prova: (p) => [`📸 **Prova recebida** (tentativa ${p.tentativa}) · ${quando(p.em)}`],
	aprovada: (p) => [`🟢 **Aprovada por** <@${p.por}> · ${quando(p.em)}`],
	rejeitada: (p) => [`🔴 **Rejeitada por** <@${p.por}> (tentativa ${p.tentativa}) · ${quando(p.em)}`, `📝 **Motivo:** ${escrito(p.texto, 400)}`],
	nova_prova: (p) => [`🟣 **Nova prova pedida por** <@${p.por}> · ${quando(p.em)}`, `📝 **O que corrigir:** ${escrito(p.texto, 400)}`],
	entregue: (p) => [`✅ **Prêmio entregue**${p.por ? ` · marcado por <@${p.por}>` : ' na DM'} · ${quando(p.em)}`],
	erro: (p) => [`⚠️ **Erro na entrega** · ${quando(p.em)}: ${escrito(p.texto, 300)}`],
	prazo: (p) => [`⌛ **Prazo encerrado** · ${quando(p.em)}`],
	cancelada: (p) => [`⚫ **Cancelada**${p.por ? ` por <@${p.por}>` : ''} · ${quando(p.em)}: ${escrito(p.texto, 100)}`],
	dm: (p) => [`✉️ **A DM não chegou** · ${quando(p.em)}: ${escrito(p.texto, 200)}`],
};
/** Tudo o que aconteceu, do mais antigo para o mais novo. */
export const andamento = (v: Validacao, max: number): string[] => caber(passosDe(v.id).flatMap((p) => FEITO[p.tipo](p)), max);

/** Como o prêmio sai (ou sairia), para quem aprova saber antes de tocar. */
function comoSai(v: Validacao): string {
	if (v.metodo === 'estoque') return 'uma unidade do estoque da loja, na DM';
	if (v.metodo === 'dm') return 'o texto do prêmio, na DM';
	if (v.metodo === 'equipe') return `pela equipe${v.erro ? ` (${v.erro})` : ''}`;
	const s = obterSorteio(v.sorteio, v.guild);
	if (s?.premio && !s.diario) return 'ao aprovar, mando o texto do prêmio na DM';
	return s?.produto?.doEstoque ? 'ao aprovar, tiro **1 unidade do estoque da loja** e mando na DM. Se não houver, a equipe entrega' : 'pela equipe, depois da aprovação';
}

export const linhasDaValidacao = (v: Validacao): string[] => [
	`🏆 **Ganhador:** <@${v.pessoa}>`,
	`🆔 **Discord ID:** ${emCodigo(v.pessoa, 20)}`,
	`🎁 **Prêmio:** ${escrito(v.premio, 200)}`,
	`🎲 **ID do sorteio:** ${emCodigo(v.sorteio, 20)}`,
	`📅 **Data da vitória:** ${quando(v.ganhou)}`,
	linhaDoNumero(v.id),
	...(v.confirmou ? [`☑️ **Declarou ter cumprido os requisitos:** ${quando(v.confirmou)}`] : []),
	`📦 **Entrega:** ${comoSai(v)}`,
];

/** As imagens, prontas para uma mensagem. */
export function imagensDe(v: Validacao, provas: readonly ProvaEnviada[]): { itens: ItemDoContainer[]; files: AttachmentBuilder[] } {
	const files = provas.flatMap((p, k) => {
		const bytes = lerProva(p.arquivo);
		return bytes ? [new AttachmentBuilder(bytes, { name: `prova-${v.id}-${k + 1}.${p.arquivo.split('.').at(-1)}` })] : [];
	});
	return { files, itens: files.length ? [new MediaGalleryBuilder().addItems(files.map((f) => ({ media: { url: `attachment://${f.name}` }, description: `Prova enviada pelo ganhador, tentativa ${v.tentativa}` })))] : [] };
}

/** Os botões que ainda fazem sentido. Quem pode usar é conferido no toque. */
export function botoesDaValidacao(v: Validacao) {
	const id = `${v.id}:${versaoDe(v.id)}`;
	const botoes = [];
	if (emAnalise(v))
		botoes.push(
			botao(`${ID_SRTV.aprovar}:${id}`, v.print ? 'APROVAR PROVA' : 'APROVAR PRÊMIO', { estilo: ButtonStyle.Success, emoji: '🟢' }),
			botao(`${ID_SRTV.rejeitar}:${id}`, 'REJEITAR PROVA', { estilo: ButtonStyle.Danger, emoji: '🔴', desativado: !v.print }),
		);
	if (podePedirOutra(v)) botoes.push(botao(`${ID_SRTV.outra}:${id}`, v.print ? 'SOLICITAR NOVA PROVA' : 'PEDIR UMA PROVA', { emoji: '📋' }));
	if (v.estado === 'erro_entrega') botoes.push(botao(`${ID_SRTV.tentar}:${v.id}`, 'Tentar de novo', { estilo: ButtonStyle.Primary, emoji: icone('repetir') }));
	if (v.estado === 'erro_entrega' || (v.estado === 'aprovada' && v.metodo === 'equipe')) botoes.push(botao(`${ID_SRTV.entregue}:${v.id}`, 'Marcar como entregue', { estilo: ButtonStyle.Success, emoji: '✅' }));
	return botoes;
}

function cartao(guild: Guild, v: Validacao) {
	const daVez = provasDe(v.id).filter((p) => p.tentativa === v.tentativa);
	const { itens, files } = imagensDe(v, daVez);
	const { emoji, nome } = ESTADOS[v.estado];
	const botoes = botoesDaValidacao(v);
	const aviso = ultimoAviso(v.id);
	const prova = !v.print && !daVez.length ? ['📸 **Prova:** este sorteio não pede print. Confira a participação antes de aprovar.'] : daVez.length ? [`📸 **PROVA ENVIADA** · ${plural(files.length, 'imagem', 'imagens')} · tentativa ${v.tentativa} · ${quando(daVez.at(-1)!.em)}`, ...(files.length < daVez.length ? [`-# ${icone('aviso')} Não consegui ler ${plural(daVez.length - files.length, 'imagem guardada', 'imagens guardadas')}.`] : [])] : ['📸 **Prova:** ainda não enviada.'];
	return {
		components: [
			container(
				[
					texto('### 🎁 VALIDAÇÃO DE GANHADOR — SORTEIO'),
					separador(),
					texto(linhasDaValidacao(v).join('\n')),
					...(v.pedido ? [texto(`📋 **O que foi pedido:** ${escrito(v.pedido, 600)}`)] : []),
					separador(),
					texto(prova.join('\n')),
					...itens,
					separador(),
					texto(
						[
							`${emAnalise(v) ? '🟡' : emoji} **Status:** ${SITUACAO[v.estado] ?? nome}.`,
							...andamento(v, 1500),
							...(aviso?.estado === 'esperando' && aviso.vezes ? [`-# ✉️ O ganhador ainda não recebeu o último aviso (${escrito(aviso.motivo, 100)}): tento de novo sozinho.`] : []),
							...(emAnalise(v) ? [`-# Só <@${principalDe(guild)}> pode decidir.`] : []),
						].join('\n'),
					),
					...(botoes.length ? [linha(...botoes)] : []),
				],
				v.estado === 'entregue' ? COR_DO_LOG.bom : v.estado === 'erro_entrega' ? COR_DO_LOG.ruim : undefined,
			),
		],
		files,
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

// ---------- O canal ----------

export const canalDaAprovacao = (guild: Guild) => canalDeTexto(guild, lerConfig(guild.id).canal);

/** Só a administração e o administrador principal podem ver o canal. */
const soAdministracao = (guild: Guild, canal: TextChannel | NewsChannel) => audienciaDe(canal, [], (id) => id === principalDe(guild)) <= 2;

/** Por que não posso usar este canal (null = posso). */
function impede(guild: Guild, canal: TextChannel | NewsChannel): string | null {
	if (!soAdministracao(guild, canal)) return 'outras pessoas veem esse canal, e nele ficam as provas dos ganhadores: deixe só os administradores';
	const eu = canal.permissionsFor(guild.members.me!);
	return eu?.has(P.ViewChannel) && eu.has(P.SendMessages) && eu.has(P.ReadMessageHistory) && eu.has(P.AttachFiles) ? null : 'preciso de Ver canal, Enviar mensagens, Anexar arquivos e Ler histórico nele';
}

export function problemaDoCanal(guild: Guild): string | null {
	const canal = canalDaAprovacao(guild);
	if (!canal) return lerConfig(guild.id).canal ? 'o canal da aprovação foi apagado: escolha ou crie outro' : 'nenhum canal escolhido para a aprovação';
	const motivo = impede(guild, canal);
	return motivo && `não posto as provas em <#${canal.id}>: ${motivo}`;
}

/** Escolhe o canal (null = nenhum). O que está em aberto muda para ele na próxima volta do relógio. */
export function definirCanal(guild: Guild, id: string | null): string {
	const canal = canalDeTexto(guild, id);
	if (id && !canal) return ruim('não mudei: esse canal não existe mais ou não é de texto');
	mudarConfig(guild.id, (c) => Object.assign(c, { canal: id, semCanal: !id }));
	const motivo = canal && impede(guild, canal);
	if (motivo) return ruim(`escolhi <#${id}>, mas não vou postar ali ainda: ${motivo}`);
	return canal ? bom(`As provas dos ganhadores chegam em <#${canal.id}>.`) : ruim('sem canal, as provas ficam guardadas e esperam aqui em **Pendentes**. Nenhum prêmio sai sozinho');
}

/** Usa o canal que já tem esse nome, se só a administração vê, ou cria um. */
export async function prepararCanal(guild: Guild, quem: GuildMember, permissoes: Permissoes = quem.permissions): Promise<string> {
	const jaTem = canalDeTexto(guild, canalQueServe(guild, CANAL_DA_APROVACAO)?.id ?? null);
	return definirCanal(guild, jaTem && soAdministracao(guild, jaTem) ? jaTem.id : (await criarCanal(CANAL_DA_APROVACAO, quem, permissoes)).id);
}

/** O administrador principal precisa ver o canal, mesmo sem um cargo de administrador. */
async function deixarVer(guild: Guild, canal: TextChannel | NewsChannel): Promise<void> {
	const quem = guild.members.cache.get(principalDe(guild)) ?? (await guild.members.fetch(principalDe(guild)).catch(() => null));
	if (quem && !canal.permissionsFor(quem)?.has(P.ViewChannel)) await darAcesso(canal, quem.id, OverwriteType.Member, [P.ViewChannel, P.ReadMessageHistory], 'Aprovação dos sorteios: administrador principal');
}

/** Troca quem decide (null = o dono do servidor). O anterior deixa de ver o canal, se só via por ser o principal. */
export async function trocarPrincipal(guild: Guild, id: string | null): Promise<void> {
	const antes = principalDe(guild);
	mudarConfig(guild.id, (c) => void (c.principal = id));
	if (antes === principalDe(guild)) return;
	// Os cartões dizem quem decide
	if (!problema()) refazerCartoes(guild.id);
	const canal = canalDaAprovacao(guild);
	if (canal?.permissionOverwrites.cache.get(antes)?.allow.has(P.ViewChannel)) await tirarAcesso(canal, antes, 'Aprovação dos sorteios: o administrador principal mudou');
	if (canal) await deixarVer(guild, canal);
}

// ---------- Mandar e editar ----------

/** Deixa o cartão igual à validação. Repetir não faz nada de novo, e cada uma tem um só. */
export const mostrarCartao = (guild: Guild, id: number): Promise<void> =>
	comTrava(`validacao-canal:${guild.id}:${id}`, async () => {
		const canal = canalDaAprovacao(guild);
		const v = canal ? verValidacao(id, guild.id) : null;
		if (!canal || !v) return;
		try {
			await postar(guild, canal, v);
		} catch (e) {
			adiarCartao(id, Date.now() + esperaDaTentativa(v.cartaoVezes + 1));
			if (!v.cartaoVezes) void registrarEvento(guild, 'sorteios.premio', { titulo: 'Prova que não chegou ao canal', cor: COR_DO_LOG.ruim, linhas: [...linhasDoRegistro(v), ['Motivo', explicarErro(e)], ['Tento de novo', 'sozinho, daqui a pouco']] });
		}
	});

async function postar(guild: Guild, canal: TextChannel | NewsChannel, v: Validacao): Promise<void> {
	const aberto = emAberto(v);
	if (impede(guild, canal) && !(v.mensagem && !aberto)) return;
	let conhecida = v.mensagem;
	if (conhecida && v.canal !== canal.id && aberto) {
		// O canal agora é outro: o cartão vai junto (as imagens estão guardadas aqui)
		await apagarMensagem(guild.client, v.canal!, conhecida);
		conhecida = null;
	}
	const onde = conhecida ? canalDeTexto(guild, v.canal) : canal;
	const versao = versaoDe(v.id);
	if (!onde) return void mostrei(v, versao, canal.id, null);
	const pronto = cartao(guild, v);
	const saiu = async (mensagem: string) => {
		if (!mostrei(v, versao, onde.id, mensagem) || v.estado !== 'prova_recebida') return;
		chegouAoCanal(v.id);
		// Editar não avisa ninguém: a prova nova de um cartão que já existia ganha um chamado, uma vez só
		if (v.tentativa > 1) await mandar(onde, { components: [container([texto(`📸 <@${principalDe(guild)}>, chegou uma **nova prova** de <@${v.pessoa}> (tentativa ${v.tentativa}): https://discord.com/channels/${guild.id}/${onde.id}/${mensagem}`)])], flags: MessageFlags.IsComponentsV2, allowedMentions: { users: [principalDe(guild)] } }, { codigo: codigoDe('nova-prova', v.id, v.tentativa), vezes: 1 }).catch((e) => console.warn(`🎁 Sorteios: não consegui avisar da prova nova: ${explicarErro(e)}`));
	};
	// O que mandei, mas não deu tempo de guardar qual era
	const mensagem = conhecida ?? (await acharNoCanal(onde, linhaDoNumero(v.id), v.ganhou));
	if (mensagem) {
		try {
			await onde.messages.edit(mensagem, { ...pronto, attachments: [], allowedMentions: { parse: [] } });
			return await saiu(mensagem);
		} catch (e) {
			if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) throw e;
			if (!aberto) return void mostrei(v, versao, onde.id, null);
		}
	}
	const chamar = emAnalise(v) ? [principalDe(guild)] : [];
	await saiu((await mandar(onde, { ...pronto, allowedMentions: { users: chamar } }, { codigo: codigoDe('validacao', guild.id, v.id, onde.id, mensagem ?? v.mensagem, versao) })).id);
}

/** Apagaram o cartão de uma validação em aberto: mando de novo. */
export async function aoApagarValidacoes(guild: Guild, canalId: string, mensagens: readonly string[]): Promise<void> {
	if (lerConfig(guild.id).canal === canalId && !problema() && perderMensagens(guild.id, mensagens)) await rodadaDoCanal(guild);
}

const tentouCriar = new Map<string, number>();
/** O relógio: o canal (que crio sozinho na primeira prova), quem o vê e os cartões que faltam ou mudaram. */
export async function rodadaDoCanal(guild: Guild): Promise<void> {
	const c = lerConfig(guild.id);
	if (!c.canal && !c.semCanal && cartoesNaHora(guild.id, '').length && Date.now() - (tentouCriar.get(guild.id) ?? 0) > 10 * 60_000) {
		tentouCriar.set(guild.id, Date.now());
		await prepararCanal(guild, guild.members.me!).catch((e) => console.warn(`🎁 Sorteios: não consegui criar o canal da aprovação: ${explicarErro(e)}`));
	}
	const canal = canalDaAprovacao(guild);
	if (!canal) return;
	const faltam = cartoesNaHora(guild.id, canal.id);
	if (faltam.length) await deixarVer(guild, canal).catch((e) => console.warn(`🎁 Sorteios: não consegui dar o canal da aprovação ao administrador principal: ${explicarErro(e)}`));
	for (const id of faltam) await mostrarCartao(guild, id);
}
