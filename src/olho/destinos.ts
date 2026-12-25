import type { Guild, MessageCreateOptions, NewsChannel, TextChannel } from 'discord.js';
import { canalPublico } from '../encomendas/canal';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import type { CanalAutomatico } from '../registro/registro';
import { problemaDoCanal } from '../util/canais';
import { acharNoCanal, codigoDe, esperaDaTentativa, falhaPassageira, mandar } from '../util/discord';
import { canalDeTexto, texto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { DESTINOS, lerConfig, mudarConfig, type Destino, type Gravidade } from './dados';

/** Os cinco canais privados do Olho de Deus, e como escrever neles sem repetir nem travar. */

export const CANAIS: Record<Destino, { nome: string; para: string; automatico: CanalAutomatico }> = {
	central: { nome: 'Central (relatórios)', para: 'O relatório de cada auditoria, a minha e a do site.', automatico: { nome: 'olho-de-deus', emoji: '🛡️', quemVe: 'administradores', funcao: 'olho' } },
	criticos: { nome: 'Alertas críticos', para: 'Só o que é crítico, na hora.', automatico: { nome: 'alertas-criticos', emoji: '🔴', quemVe: 'administradores', funcao: 'olho' } },
	site: { nome: 'Problemas do site', para: 'Tudo o que o site avisa.', automatico: { nome: 'logs-site', emoji: '🌐', quemVe: 'administradores', funcao: 'olho' } },
	bot: { nome: 'Problemas do bot', para: 'Tudo o que eu percebo no bot.', automatico: { nome: 'logs-bot', emoji: '🤖', quemVe: 'administradores', funcao: 'olho' } },
	restaurados: { nome: 'Sistemas restaurados', para: 'O que foi resolvido e quanto tempo ficou parado.', automatico: { nome: 'sistemas-restaurados', emoji: '✅', quemVe: 'administradores', funcao: 'olho' } },
};

/** O que impede de escrever num dos canais agora (null = nada). Os avisos têm detalhes do bot: só em canal privado. */
export function problemaDoDestino(guild: Guild, d: Destino): string | null {
	const id = lerConfig(guild.id).canais[d];
	const canal = canalDeTexto(guild, id);
	return (
		problemaDoCanal(guild, id, { escolher: `escolher o canal "${CANAIS[d].nome}"`, precisa: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'] }) ??
		(canal && canalPublico(guild, canal) ? `tirar a permissão Ver canal de @everyone e dos cargos de membro em ${canal}, porque os avisos são só para administradores` : null)
	);
}
export const canaisFaltando = (guild: Guild) => DESTINOS.filter((d) => problemaDoDestino(guild, d));

const falhas = new Map<Destino, { vezes: number; proxima: number }>();
/** Tentar agora, sem esperar a próxima vez. */
export const mandarJa = () => falhas.clear();

export type CanalDoOlho = TextChannel | NewsChannel;
/** Faz algo num canal. Se ele falhar, os outros seguem, e este espera cada vez mais. */
export async function noCanal(guild: Guild, d: Destino, fazer: (canal: CanalDoOlho) => Promise<void>): Promise<boolean> {
	const f = falhas.get(d);
	if (f && Date.now() < f.proxima) return false;
	let motivo = problemaDoDestino(guild, d);
	motivo &&= `falta ${motivo}`;
	if (!motivo) {
		try {
			await fazer(canalDeTexto(guild, lerConfig(guild.id).canais[d])!);
			falhas.delete(d);
			if (!falhas.size && lerConfig(guild.id).erroDoCanal) {
				mudarConfig(guild.id, (c) => void (c.erroDoCanal = null));
				void registrarEvento(guild, 'olho.falha', { titulo: 'Os canais do Olho de Deus voltaram a funcionar', cor: COR_DO_LOG.bom });
			}
			return true;
		} catch (e) {
			motivo = falhaPassageira(e) ? `o Discord não respondeu (${explicarErro(e)})` : explicarErro(e);
		}
	}
	const vezes = (f?.vezes ?? 0) + 1;
	falhas.set(d, { vezes, proxima: Date.now() + esperaDaTentativa(vezes) });
	const frase = `${CANAIS[d].nome}: ${motivo}`;
	if (lerConfig(guild.id).erroDoCanal?.motivo !== frase) {
		mudarConfig(guild.id, (c) => void (c.erroDoCanal = { em: Date.now(), motivo: frase }));
		void registrarEvento(guild, 'olho.falha', { cor: COR_DO_LOG.ruim, linhas: [['Motivo', frase]] });
		console.warn(`🛡️ Olho de Deus: não consigo escrever em "${CANAIS[d].nome}": ${motivo}`);
	}
	return false;
}

/** Manda e devolve o ID. Se eu já tinha começado (e caí no meio), procuro no canal antes de repetir. */
export const mandarUmaVez = async (canal: CanalDoOlho, d: Destino, m: MessageCreateOptions, marca: string, jaComecei: boolean): Promise<string> =>
	(jaComecei && (await acharNoCanal(canal, marca))) || (await mandar(canal, m, { codigo: codigoDe('olho', canal.guildId, d, marca), vezes: 0 })).id;

/** Marca o cargo escolhido, uma vez por problema: nos alertas críticos ou, se a equipe quis também os altos, no canal deles. */
export function comMencao(guild: Guild, m: MessageCreateOptions, gravidade: Gravidade, d: Destino): MessageCreateOptions {
	const { cargo, mencionar } = lerConfig(guild.id);
	const marcar = gravidade === 'critico' ? d === 'criticos' : gravidade === 'alto' && mencionar === 'alto' && (d === 'site' || d === 'bot');
	if (!marcar || !cargo || !guild.roles.cache.has(cargo)) return m;
	return { ...m, components: [texto(`<@&${cargo}>`), ...(m.components ?? [])], allowedMentions: { roles: [cargo] } };
}
