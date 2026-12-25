import { InteractionContextType, SlashCommandBuilder, type ButtonInteraction, type ChatInputCommandInteraction, type Guild } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ehAdminDoBot, type Funcao } from '../permissoes';
import { Tentativas } from '../util/tentativas';
import { bom, plural, ruim } from '../util/texto';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, container, painel, painelConfirmar, texto, trecho, type Interacao } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { estaFechando, fecharTicket } from './atendimento';
import { numeroDoTicket, verTickets } from './dados';

/**
 * /close_all_tickets: fecha todos os tickets abertos, um de cada vez e do mesmo jeito que o botão de fechar (transcript,
 * DM, registro e canal apagado). Só administradores, e só depois de confirmar.
 */

const ID = { sim: 'tkf:sim', nao: 'tkf:nao' } as const;
export const MOTIVO_PADRAO = 'Encerramento de todos os tickets';
/** De quantos em quantos o andamento é atualizado na tela. */
const A_CADA = 3;
const MAX_NA_TELA = 10;

/** O que a pessoa viu na confirmação: um ticket aberto depois dela não é fechado. */
const pedidos = new Tentativas<{ canais: string[]; motivo: string }>();
const fechandoTodos = new Set<string>();

const aviso = (t: string) => painel(container([texto(t)]));
const SO_ADMIN = () => aviso(`${icone('cadeado')} Só administradores fecham todos os tickets de uma vez.`);
const abertos = (guildId: string) => Object.values(verTickets(guildId)?.abertos ?? {});
export const jaEstaFechandoTodos = (guildId: string) => fechandoTodos.has(guildId);

/** O que a pessoa precisa saber antes de confirmar. */
export function avisosAntesDeFechar(guildId: string, lista: readonly { assumidoPor: string | null }[]): string[] {
	const config = verTickets(guildId)?.config;
	const emAtendimento = lista.filter((t) => t.assumidoPor).length;
	const naDm = [...(config?.transcriptNaDm ? ['a conversa'] : []), ...(config?.avaliar ? ['o pedido de avaliação'] : [])].join(' e ');
	return [
		`Os canais são apagados, e isso não tem volta.${naDm ? ` Cada cliente recebe ${naDm} na DM.` : ''}`,
		...(emAtendimento ? [`${icone('aviso')} ${emAtendimento === 1 ? '1 deles está' : `${emAtendimento} deles estão`} sendo atendido${emAtendimento === 1 ? '' : 's'} por alguém da equipe.`] : []),
	];
}

export const data = new SlashCommandBuilder()
	.setName('close_all_tickets')
	.setDescription('Fecha todos os tickets abertos (só administradores)')
	.setContexts(InteractionContextType.Guild)
	.addStringOption((o) => o.setName('motivo').setDescription('Vai no registro e na DM dos clientes').setMaxLength(300));

/** Quem pode usar é conferido aqui dentro: só administradores do bot, e não todos que cuidam dos tickets. */
export const funcao: Funcao | null = null;

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	if (!ehAdminDoBot(i.member)) return i.reply({ ...SO_ADMIN(), flags: FLAGS_PAINEL_NOVO });
	if (jaEstaFechandoTodos(i.guildId)) return i.reply({ ...aviso(ruim('já estou fechando todos os tickets')), flags: FLAGS_PAINEL_NOVO });
	const lista = abertos(i.guildId);
	if (!lista.length) return i.reply({ ...aviso(`${icone('info')} Não há nenhum ticket aberto.`), flags: FLAGS_PAINEL_NOVO });
	const motivo = i.options.getString('motivo')?.trim() ?? '';
	pedidos.guardar(i, 'todos', { canais: lista.map((t) => t.canalId), motivo });
	return i.reply({
		...painelConfirmar({
			titulo: lista.length === 1 ? 'Fechar o ticket aberto?' : `Fechar os ${lista.length} tickets abertos?`,
			emoji: icone('cadeado'),
			emojiVoltar: icone('voltar'),
			linhas: [
				...avisosAntesDeFechar(i.guildId, lista),
				`**Motivo:** ${motivo ? trecho(motivo, 300) : MOTIVO_PADRAO}`,
			],
			sim: { id: ID.sim, rotulo: lista.length === 1 ? 'Fechar o ticket' : `Fechar os ${lista.length} tickets`, emoji: icone('cadeado') },
			nao: { id: ID.nao, rotulo: 'Deixar abertos' },
		}),
		flags: FLAGS_PAINEL_NOVO,
	});
}

/** Um por vez: cada conversa é lida inteira, e a memória do bot é pequena. Devolve quantos fechou e os que não deu (null = já estava fechando todos). */
export async function fecharTodos(guild: Guild, canais: string[], por: { id: string; nome: string }, motivo: string, andamento: (feitos: number) => unknown) {
	if (fechandoTodos.has(guild.id)) return null;
	fechandoTodos.add(guild.id);
	try {
		let fechados = 0;
		const falhas: { numero: number; canalId: string; motivo: string }[] = [];
		for (const [n, canalId] of canais.entries()) {
			const t = verTickets(guild.id)?.abertos[canalId];
			// Alguém fechou (ou está fechando) este por fora
			if (!t || estaFechando(canalId)) continue;
			const { numero } = t;
			const problema = await fecharTicket(guild, canalId, { porId: por.id, porNome: por.nome, motivo }).catch((e) => explicarErro(e));
			if (!problema) fechados++;
			else if (verTickets(guild.id)?.abertos[canalId]) falhas.push({ numero, canalId, motivo: problema });
			if ((n + 1) % A_CADA === 0) await andamento(n + 1);
		}
		void registrarEvento(guild, 'tickets.todos', {
			cor: falhas.length ? COR_DO_LOG.atencao : COR_DO_LOG.neutro,
			por: por.id,
			linhas: [['Fechados', fechados], ...(falhas.length ? [['Continuam abertos', falhas.map((f) => `#${numeroDoTicket(f.numero)}`).slice(0, 50).join(', ')] as [string, string]] : []), ['Motivo', escrito(motivo, 300)]],
		});
		return { fechados, falhas };
	} finally {
		fechandoTodos.delete(guild.id);
	}
}

async function confirmar(i: ButtonInteraction<'cached'>) {
	const { guild } = i;
	const p = pedidos.pegar(i, 'todos');
	const trocar = (t: string) => i.editReply({ ...aviso(t), flags: FLAGS_PAINEL });
	await i.deferUpdate();
	if (!p) return trocar(ruim('essa confirmação venceu. Use **/close_all_tickets** de novo'));
	const jaFechando = ruim('já estou fechando todos os tickets');
	if (jaEstaFechandoTodos(guild.id)) return trocar(jaFechando);
	// O canal em que a pessoa está fica por último: é nele que ela acompanha
	const canais = [...p.canais.filter((id) => id !== i.channelId), ...p.canais.filter((id) => id === i.channelId)];
	const situacao = (n: number) => trocar(`${icone('ampulheta')} Fechando os tickets… ${n} de ${canais.length}`).catch(() => {});
	await situacao(0);
	const r = await fecharTodos(guild, canais, { id: i.user.id, nome: i.member.displayName }, p.motivo || MOTIVO_PADRAO, situacao);
	if (!r) return trocar(jaFechando);
	const { fechados, falhas } = r;
	const linhas = [
		fechados ? bom(`${plural(fechados, 'ticket fechado', 'tickets fechados')}. Os canais somem em alguns segundos.`) : `${icone('info')} Nenhum ticket foi fechado.`,
		...(falhas.length
			? [ruim(`${falhas.length === 1 ? '1 continua aberto' : `${falhas.length} continuam abertos`}. Use o comando de novo daqui a pouco`), ...falhas.slice(0, MAX_NA_TELA).map((f) => `-# <#${f.canalId}>: ${trecho(f.motivo, 150)}`), ...(falhas.length > MAX_NA_TELA ? [`-# e mais ${falhas.length - MAX_NA_TELA}`] : [])]
			: []),
	];
	// Se demorou demais, ou se este canal era um dos tickets, a tela pode já não existir: fica o registro
	await trocar(linhas.join('\n')).catch(() => {});
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('tkf:') || !i.isButton()) return false;
	if (!ehAdminDoBot(i.member)) await i.reply({ ...SO_ADMIN(), flags: FLAGS_PAINEL_NOVO });
	else if (i.customId === ID.sim) await confirmar(i);
	else {
		pedidos.esquecer(i, 'todos');
		await i.update({ ...aviso(`${icone('check')} Tudo bem, os tickets continuam abertos.`), flags: FLAGS_PAINEL });
	}
	return true;
}
