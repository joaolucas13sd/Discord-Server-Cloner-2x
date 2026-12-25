import { ChannelType, PermissionFlagsBits, type Guild, type TextChannel } from 'discord.js';
import { textoDaMensagem } from '../historico/arquivo';
import { semMarcacao } from '../historico/exportar';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta } from '../kiro/tipos';
import { icone } from '../emojis';
import { nomeSimples, visivelParaTodos } from '../painel/canais-automaticos';
import { escreverData } from '../util/tempo';
import { plural, segundos } from '../util/texto';
import { TIPOS_DE_CANAL, botaoLink, trecho } from '../util/ui';

/** O que qualquer pessoa pode saber do servidor: só o que @everyone já vê. */

/** A posição na lista de canais do Discord: os de fora das categorias vêm primeiro. */
const posicao = (c: TextChannel) => (c.parent ? c.parent.rawPosition + 1 : 0) * 1000 + c.rawPosition;
const canaisPublicos = (guild: Guild) =>
	[...guild.channels.cache.values()]
		.filter((c): c is TextChannel => (TIPOS_DE_CANAL as readonly ChannelType[]).includes(c.type) && visivelParaTodos(guild, c))
		.sort((a, b) => posicao(a) - posicao(b));

/** O canal de regras do Discord, ou um com esse nome. Um que nem todos veem não é das regras do servidor. */
function canalDasRegras(guild: Guild): TextChannel | null {
	const publicos = canaisPublicos(guild);
	return publicos.find((c) => c.id === guild.rulesChannelId) ?? publicos.find((c) => /^regras?(?:doservidor)?$/.test(nomeSimples(c.name))) ?? publicos.find((c) => nomeSimples(c.name).includes('regras')) ?? null;
}

declararFerramentas(
	'Servidor',
	{
		id: 'informacoes_do_servidor',
		nome: 'Informações do servidor',
		paraQue: 'quantos membros o servidor tem, quando foi criado, os impulsos e em que canal público fica cada assunto',
		emoji: 'info',
		categoria: 'consulta',
		nivel: 5,
		pistas: /\bquantos membros\b|\b(?:informac(?:ao|oes)|dados) (?:do|sobre o) servidor\b/,
		executar({ guild }) {
			const canais = canaisPublicos(guild);
			const impulsos = guild.premiumSubscriptionCount ?? 0;
			const resposta = `O servidor **${trecho(guild.name, 60)}** tem ${plural(guild.memberCount, 'membro', 'membros')} e existe desde ${escreverData(guild.createdTimestamp, 'data')}.`;
			return {
				resposta,
				dados: [semMarcacao(resposta), `Impulsos: ${impulsos}.`, ...(guild.description ? [`Descrição: ${guild.description}`] : []), `Canais que todos veem: ${canais.slice(0, 40).map((c) => `${c.name} = <#${c.id}>`).join('; ')}`].join('\n'),
				blocos: [
					[`${icone('usuarios')} **Membros** · ${guild.memberCount.toLocaleString('pt-BR')}`, `${icone('calendario')} **Criado** · <t:${segundos(guild.createdTimestamp)}:D>`, `${icone('brilho')} **Impulsos** · ${impulsos}`, ...(guild.description ? [`-# ${trecho(guild.description, 200)}`] : [])].join('\n'),
					...(canais.length ? [`**Canais**\n${canais.slice(0, 20).map((c) => `<#${c.id}>`).join(' ')}`] : []),
				],
			};
		},
	},
	{
		id: 'regras_do_servidor',
		nome: 'Regras do servidor',
		paraQue: 'as regras de convivência do servidor (as de compra e reembolso são outras)',
		emoji: 'regras',
		categoria: 'consulta',
		nivel: 5,
		parada: (guild) => (canalDasRegras(guild) ? null : 'não achei um canal de regras que todos vejam neste servidor'),
		pistas: /\bregras?\b/,
		async executar({ guild }) {
			const canal = canalDasRegras(guild)!;
			if (!guild.members.me || !canal.permissionsFor(guild.members.me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) throw new ErroDaFerramenta(`as regras ficam em <#${canal.id}>, mas eu não consigo ler as mensagens de lá`);
			const mensagens = await canal.messages.fetch({ limit: 15 });
			const texto = [...mensagens.values()]
				.sort((a, b) => a.createdTimestamp - b.createdTimestamp)
				.map((m) => textoDaMensagem(m as unknown as Parameters<typeof textoDaMensagem>[0]))
				.filter(Boolean)
				.join('\n\n')
				.trim();
			const link = botaoLink('Abrir as regras', `https://discord.com/channels/${guild.id}/${canal.id}`, icone('regras'));
			if (!texto) return { resposta: `As regras ficam em <#${canal.id}>. Elas estão numa imagem, que eu não consigo ler por aqui.`, botoes: [link] };
			return {
				resposta: `As regras do servidor ficam em <#${canal.id}>.`,
				dados: `As regras do servidor, escritas em <#${canal.id}>:\n${semMarcacao(texto).slice(0, 2200)}`,
				blocos: [texto.length > 1500 ? `${texto.slice(0, 1500)}…\n-# O resto está no canal.` : texto],
				botoes: [link],
				registro: 'regras lidas do canal',
			};
		},
	},
);
