import { DiscordAPIError, RESTJSONErrorCodes, type Guild } from 'discord.js';
import { ENVIAR, nomesFaltando } from '../util/canais';
import type { MensagensPermanentes } from '../registro/registro';
import { mandar } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto, encurtar } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { iaDisponivel } from './atendimento';
import { acharPainel, lerTickets, salvarTickets, verTickets, type DadosTickets, type PainelDeTicket } from './dados';
import { mensagemDoPainel } from './mensagens';

/**
 * Os painéis de ticket nos canais: mandar, atualizar (quando a aparência, as opções, o horário
 * ou a IA mudam) e mandar de novo depois de restaurar um backup.
 */

/** O assistente virtual atende em alguma opção desse painel? */
export const iaNoPainel = (guildId: string, p: PainelDeTicket) => iaDisponivel(guildId) && p.opcoes.some((o) => o.ia);

/** O que falta ao bot para mandar o painel nesse canal (null = nada). */
export function faltaNoCanal(guild: Guild, canalId: string | null, p?: PainelDeTicket): string | null {
	const canal = canalDeTexto(guild, canalId);
	const falta = canal ? nomesFaltando(guild, canal, p?.imagem && 'arquivo' in p.imagem ? [...ENVIAR, 'AttachFiles'] : ENVIAR) : [];
	return falta.length ? `não consigo mandar em ${canal}: falta a permissão ${falta.join(' e ')}` : null;
}

export type ResultadoDoEnvio = { canalId: string; mensagemId: string; nova: boolean } | { erro: string };

/** Manda o painel no canal escolhido, ou atualiza a mensagem que já está lá. Um envio por vez: dois cliques não mandam dois painéis. */
export const enviarPainel = (guild: Guild, painelId: string): Promise<ResultadoDoEnvio> => comTrava(`painel:${guild.id}:${painelId}`, () => mandarOuAtualizar(guild, painelId));

async function mandarOuAtualizar(guild: Guild, painelId: string): Promise<ResultadoDoEnvio> {
	const d = verTickets(guild.id) as DadosTickets | undefined;
	const p = d && acharPainel(d, painelId);
	if (!d || !p) return { erro: 'esse painel não existe mais' };
	if (!p.opcoes.length) return { erro: 'o painel precisa de pelo menos uma opção' };
	const canal = canalDeTexto(guild, p.canalId);
	if (!canal) return { erro: p.canalId ? 'o canal do painel foi apagado: escolha outro' : 'escolha o canal do painel' };
	const falta = faltaNoCanal(guild, canal.id, p);
	if (falta) return { erro: falta };
	const msg = mensagemDoPainel(p, d.config.horario, iaNoPainel(guild.id, p), guild);

	if (p.mensagemId) {
		try {
			// attachments: [] tira a imagem antiga; a de agora vai de novo em files
			await canal.messages.edit(p.mensagemId, { components: msg.components, files: msg.files, attachments: [], allowedMentions: msg.allowedMentions });
			return { canalId: canal.id, mensagemId: p.mensagemId, nova: false };
		} catch (e) {
			// A mensagem foi apagada: manda outra
			if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) return { erro: `não consegui atualizar a mensagem (${explicarErro(e)})` };
		}
	}
	try {
		const enviada = await mandar(canal, msg, { vezes: 1 });
		const atual = lerTickets(guild.id);
		const x = acharPainel(atual, painelId);
		if (x) {
			x.canalId = canal.id;
			x.mensagemId = enviada.id;
			salvarTickets(guild.id, atual);
		}
		return { canalId: canal.id, mensagemId: enviada.id, nova: true };
	} catch (e) {
		return { erro: `não consegui mandar o painel (${explicarErro(e)})` };
	}
}

/** Apaga a mensagem do painel no canal (ao trocar de canal ou apagar o painel). */
export async function apagarMensagemDoPainel(guild: Guild, p: Pick<PainelDeTicket, 'canalId' | 'mensagemId'>) {
	const canal = canalDeTexto(guild, p.canalId);
	if (canal && p.mensagemId) await canal.messages.delete(p.mensagemId).catch(() => {});
}

/** Atualiza as mensagens de todos os painéis já enviados (cor nova, horário, IA ligada ou desligada). */
export async function atualizarPaineisDeTicket(guild: Guild): Promise<number> {
	let feitas = 0;
	for (const p of verTickets(guild.id)?.paineis ?? []) {
		if (!p.mensagemId || !canalDeTexto(guild, p.canalId)) continue;
		const r = await enviarPainel(guild, p.id);
		if ('erro' in r) console.warn(`Não consegui atualizar o painel de ticket "${p.nome}" em ${guild.name}: ${r.erro}`);
		else feitas++;
	}
	return feitas;
}

/** Junta pedidos de atualização seguidos (ex.: várias mudanças no painel) numa atualização só. */
const agendadas = new Map<string, NodeJS.Timeout>();
function agendar(chave: string, espera: number, fazer: () => Promise<unknown>) {
	const antes = agendadas.get(chave);
	if (antes) clearTimeout(antes);
	agendadas.set(
		chave,
		setTimeout(() => {
			agendadas.delete(chave);
			void fazer().catch((e) => console.warn('Não consegui atualizar um painel de ticket:', explicarErro(e)));
		}, espera).unref(),
	);
}

/** Atualiza todos os painéis já enviados daqui a pouco (horário, IA ligada ou desligada). */
export const atualizarPaineisEmBreve = (guild: Guild, espera = 3000) => agendar(guild.id, espera, () => atualizarPaineisDeTicket(guild));

/** Atualiza a mensagem de um painel já enviado daqui a pouco (depois de mexer nele no /painel). */
export function atualizarPainelEmBreve(guild: Guild, painelId: string, espera = 2000) {
	const p = acharPainel((verTickets(guild.id) ?? { paineis: [] }) as DadosTickets, painelId);
	if (!p?.mensagemId || !canalDeTexto(guild, p.canalId)) return;
	agendar(`${guild.id}:${painelId}`, espera, async () => {
		const r = await enviarPainel(guild, painelId);
		if ('erro' in r) console.warn(`Não consegui atualizar o painel de ticket em ${guild.name}: ${r.erro}`);
	});
}

/** Os painéis publicados, para o backup das mensagens (src/permanentes): um que sumiu do canal é mandado de novo. */
export const paineisPublicados: MensagensPermanentes = {
	listar: (guild) => (verTickets(guild.id)?.paineis ?? []).flatMap((p) => (p.mensagemId ? [{ chave: p.id, nome: `Painel de ticket: ${encurtar(p.nome, 60)}`, tipo: 'painel' as const, canalId: p.canalId, mensagemId: p.mensagemId }] : [])),
	async refazer(guild, id) {
		const p = verTickets(guild.id)?.paineis.find((x) => x.id === id);
		if (!p) return null;
		if (!canalDeTexto(guild, p.canalId)) {
			// O canal não volta: o painel fica guardado, esperando a equipe escolher outro
			const d = lerTickets(guild.id);
			const x = acharPainel(d, id);
			if (x) x.canalId = x.mensagemId = null;
			salvarTickets(guild.id, d);
			return { erro: 'o canal do painel foi apagado: escolha outro no painel dos tickets' };
		}
		return enviarPainel(guild, id);
	},
};
