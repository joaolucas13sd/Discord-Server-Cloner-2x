import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { canalQueServe, criarCanal, visivelParaTodos } from '../painel/canais-automaticos';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, canalDeTexto, container, linha, mostrar, painel, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja } from '../vendas/catalogo';
import { CANAL, linkDaMensagem, mandarExemplos, postarJa, problemaDoCanalDosPresentes, rodadaDosPresentes } from './canal';
import { filaDe, lerConfig, mudarConfig, quantosRegistrados } from './dados';
import { ID_PRS } from './ids';
import { buscarJa, situacaoDoSite } from './site';

/** Logs de presentes (/painel → Configurações → Presentes). */

export function resumoDosPresentes(guildId: string): string {
	const c = lerConfig(guildId);
	if (!c.ativo) return 'desligados';
	return `ligados${c.erroDoCanal || !situacaoDoSite(guildId).bom ? ', com um aviso' : ''}`;
}

export function painelPresentes(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const site = situacaoDoSite(guild.id);
	const problema = c.canalId || c.ativo ? problemaDoCanalDosPresentes(guild) : null;
	const canal = canalDeTexto(guild, c.canalId);
	const naFila = filaDe(guild.id).length;
	const menu = new ChannelSelectMenuBuilder().setCustomId(ID_PRS.canal).setChannelTypes(ChannelType.GuildText).setPlaceholder('Canal dos presentes (só administradores)').setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	return painel(
		container([
			texto(['## 🎁 LOGS DE PRESENTES', '-# Uma mensagem no canal privado quando um presente é criado no site, e outra quando ele é resgatado.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problema || !site.bom ? 'aviso' : 'ligar')} **Logs** · ${c.ativo ? 'ligados' : 'desligados'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}${naFila ? ` · ${plural(naFila, 'mensagem esperando', 'mensagens esperando')}` : ''}`,
					...(problema ? [`-# ${icone('aviso')} Falta ${problema}.`] : c.erroDoCanal ? [`-# ${icone('aviso')} ${trecho(c.erroDoCanal.motivo, 250)} · <t:${segundos(c.erroDoCanal.em)}:R>`] : []),
					`${icone('logs')} **Já registrei** · ${plural(quantosRegistrados(guild.id), 'criação ou resgate', 'criações e resgates')}`,
				].join('\n'),
			),
			linha(menu),
			texto(`-# ${icone('cadeado')} Quem vê o link pode resgatar o presente. Por isso só escrevo em canal privado.`),
		]),
		linha(
			botao(ID_PRS.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			...(canal ? [botao(ID_PRS.testar, 'Mandar um teste', { emoji: icone('teste') })] : [botao(ID_PRS.criarCanal, 'Criar o canal', { emoji: icone('canal') })]),
			botao(ID_PRS.atualizar, 'Atualizar', { emoji: icone('repetir') }),
			botao(`${ID_LOG.ver}:presentes`, 'Registro de falhas', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. */
export function definirCanal(guild: Guild, id: string | null): string {
	mudarConfig(guild.id, (c) => Object.assign(c, { canalId: id, erroDoCanal: null }));
	postarJa();
	if (!id) return bom('Tirei o canal. As mensagens esperam até você escolher outro.');
	const problema = problemaDoCanalDosPresentes(guild);
	return problema ? ruim(`escolhi <#${id}>, mas não escrevo ali ainda: falta ${problema}`) : bom(`Os presentes aparecem em <#${id}>.`);
}

/** Usa o canal privado que já existe com esse nome ou cria um. */
async function arrumarCanal(i: Interacao): Promise<string> {
	const existente = canalQueServe(i.guild, CANAL);
	const canal = existente && !visivelParaTodos(i.guild, existente) ? existente : await criarCanal(CANAL, i.member, i.memberPermissions);
	return definirCanal(i.guild, canal.id);
}

async function ligar(i: Componente): Promise<string> {
	const { guild } = i;
	const registrar = (ligado: boolean) => void registrarEvento(guild, 'presentes.ajustes', { por: i.user.id, cor: ligado ? COR_DO_LOG.bom : COR_DO_LOG.atencao, linhas: [['O que mudou', `logs de presentes ${ligado ? 'ligados' : 'desligados'}`]] });
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		registrar(false);
		return bom('Desliguei. Os presentes criados e resgatados esperam na fila do site.');
	}
	let doCanal = '';
	if (!canalDeTexto(guild, lerConfig(guild.id).canalId)) {
		try {
			doCanal = ` ${await arrumarCanal(i)}`;
		} catch (e) {
			return ruim(`não liguei: não consegui criar o canal (${explicarErro(e)}). Escolha um no menu e tente de novo`);
		}
	}
	const problema = problemaDoCanalDosPresentes(guild);
	if (problema) return ruim(`não liguei: falta ${problema}`);
	mudarConfig(guild.id, (c) => void (c.ativo = true));
	registrar(true);
	buscarJa();
	await rodadaDosPresentes(i.client);
	const site = situacaoDoSite(guild.id);
	return `${bom('Liguei.')}${doCanal}${site.bom ? '' : `\n${icone('info')} Site: ${site.texto}.`}`;
}

async function testar(guild: Guild): Promise<string> {
	const problema = problemaDoCanalDosPresentes(guild);
	if (problema) return ruim(`o teste não saiu: falta ${problema}`);
	try {
		const loja = await dadosDaLoja().catch(() => null);
		await mandarExemplos(guild, loja?.site ?? 'https://example.com');
		return bom(`Mandei os dois exemplos em <#${lerConfig(guild.id).canalId}>. O botão do exemplo não abre um presente de verdade.`);
	} catch (e) {
		return ruim(`o teste não saiu: ${explicarErro(e)}`);
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('prs:')) return false;
	const inicio = (aviso?: string) => mostrar(i, painelPresentes(i.member, aviso));
	if (i.isModalSubmit()) return false;
	switch (i.customId) {
		case ID_PRS.inicio:
			await inicio();
			break;
		case ID_PRS.canal:
			if (i.isChannelSelectMenu()) await inicio(definirCanal(i.guild, i.values[0] ?? null));
			break;
		case ID_PRS.ligar:
			await i.deferUpdate();
			await inicio(await ligar(i));
			break;
		case ID_PRS.criarCanal:
			await i.deferUpdate();
			await inicio(await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
			break;
		case ID_PRS.testar:
			await i.deferUpdate();
			await inicio(await testar(i.guild));
			break;
		case ID_PRS.abrir: {
			const link = linkDaMensagem(i);
			await i.reply({ ...painel(container([texto(link ? `## 🎁 Abrir o presente\nEste link é só para olhar: não marca o presente como aberto.\n\n${link}` : ruim('não achei o link nesta mensagem'))])), flags: FLAGS_PAINEL_NOVO });
			break;
		}
		case ID_PRS.atualizar:
			await i.deferUpdate();
			buscarJa();
			postarJa();
			await rodadaDosPresentes(i.client);
			await inicio();
	}
	return true;
}
