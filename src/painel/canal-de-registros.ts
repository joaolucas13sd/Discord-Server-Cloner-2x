import { ChannelType, type Guild, type GuildMember } from 'discord.js';
import { audienciaDe } from '../kiro/niveis';
import { canalDoGrupo, definirCanalDoGrupo } from '../logs/dados';
import { cargosDaFuncao, type Permissoes } from '../permissoes';
import { moduloDeclarado, type CanalAutomatico } from '../registro/registro';
import { criarCanal, nomeSimples } from './canais-automaticos';

/** O canal privado dos registros de um módulo, com dados que só a administração (e quem cuida dele) pode ver. */
export function canalDeRegistros(modulo: string, canal: CanalAutomatico) {
	const oModulo = () => moduloDeclarado(modulo)!;
	return {
		atual: (guild: Guild) => guild.channels.cache.get(canalDoGrupo(guild.id, oModulo()) ?? '') ?? null,
		/** Usa o canal que já tem esse nome, se só essas pessoas veem, ou cria um. */
		async preparar(guild: Guild, quem: GuildMember, permissoes: Permissoes = quem.permissions): Promise<string> {
			const daFuncao = canal.funcao ? cargosDaFuncao(guild.id, canal.funcao) : [];
			const pronto = guild.channels.cache.find((c) => c.type === ChannelType.GuildText && nomeSimples(c.name) === nomeSimples(canal.nome) && audienciaDe(c, daFuncao) <= 2);
			const { id } = pronto ?? (await criarCanal(canal, quem, permissoes));
			definirCanalDoGrupo(guild, oModulo(), id);
			return id;
		},
	};
}
