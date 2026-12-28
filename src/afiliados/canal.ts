import { ChannelType, type Guild, type GuildMember } from 'discord.js';
import { audienciaDe } from '../kiro/niveis';
import { canalDoGrupo, definirCanalDoGrupo } from '../logs/dados';
import { criarCanal, nomeSimples } from '../painel/canais-automaticos';
import { cargosDaFuncao, type Permissoes } from '../permissoes';
import { moduloDeclarado, type CanalAutomatico } from '../registro/registro';
import { MODULO_AFILIADOS } from './dados';

/** O canal privado dos registros: comissões e faturamento de cada afiliado, só para a administração. */
export const CANAL: CanalAutomatico = { nome: 'logs-afiliados', emoji: '🏆', quemVe: 'administradores', funcao: 'afiliados' };

const modulo = () => moduloDeclarado(MODULO_AFILIADOS)!;
export const canalDosRegistros = (guild: Guild) => guild.channels.cache.get(canalDoGrupo(guild.id, modulo()) ?? '') ?? null;

/** Usa o canal que já tem esse nome, se só a administração (e quem cuida dos afiliados) vê, ou cria um. */
export async function prepararCanal(guild: Guild, quem: GuildMember, permissoes: Permissoes = quem.permissions): Promise<string> {
	const pronto = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && nomeSimples(c.name) === nomeSimples(CANAL.nome) && audienciaDe(c, cargosDaFuncao(guild.id, 'afiliados')) <= 2);
	const canal = pronto ?? (await criarCanal(CANAL, quem, permissoes));
	definirCanalDoGrupo(guild, modulo(), canal.id);
	return canal.id;
}
