import type { GuildMember, PermissionsBitField, StringSelectMenuOptionBuilder } from 'discord.js';
import { painelAgendamentos } from '../agendamentos/painel';
import { listarAgendamentos } from '../armazenamento';
import { icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import { painelSemPermissao, podeUsar } from '../permissoes';
import { FLAGS_PAINEL_NOVO, botao, container, linha, lista, mostrar, opcao, painel, separador, texto, type Interacao, type Painel } from '../util/ui';
import { painelConvites, resumoConvites } from './convites';
import { abrirEnviarDm, resumoEnviarDm } from './enviar-dm';
import { painelFeedbacks, resumoFeedbacks } from './feedbacks';
import { ID_AUTO } from './ids';
import { painelLock, resumoLock } from './lock';

/** Menu de automações: mensagens automáticas, Lock-Unlock, monitor de feedbacks, Invite Tracker e Enviar DM. */

type Permissoes = Readonly<PermissionsBitField>;

export function painelAutomacoes(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const guild = member.guild;
	const topo = [`## ${icone('automacao')} Automações`, '-# Deixe o bot cuidar das tarefas repetitivas do servidor.'];
	if (aviso) topo.push(aviso);
	const ativas = listarAgendamentos(guild.id).filter((a) => a.ativo && a.proximoEnvio).length;
	const linhas = [
		`${icone('agendar')} **Mensagens automáticas** · ${ativas ? `${ativas} ${ativas === 1 ? 'ativa' : 'ativas'}` : 'nenhuma ativa'}`,
		`${icone('cadeado')} **Lock-Unlock** · ${resumoLock(guild.id)}`,
		`${icone('feedback')} **Monitorar feedbacks** · ${resumoFeedbacks(guild.id)}`,
		`${icone('convite')} **Invite Tracker** · ${resumoConvites(guild.id)}`,
		`${icone('email')} **Enviar DM** · ${resumoEnviarDm(guild.id)}`,
	];
	const automaticas = podeUsar(member, 'automaticas', permissoes);
	const outras = podeUsar(member, 'automacoes', permissoes);
	const opcoes = [
		automaticas && opcao('agendamentos', 'Mensagens automáticas', { emoji: icone('agendar'), descricao: 'Anúncios que eu envio sozinho no horário marcado' }),
		outras && opcao('lock', 'Lock-Unlock', { emoji: icone('cadeado'), descricao: 'Fecha e abre canais em horários definidos' }),
		outras && opcao('feedbacks', 'Monitorar feedbacks', { emoji: icone('feedback'), descricao: 'Reage aos feedbacks e alerta sobre os negativos' }),
		outras && opcao('convites', 'Invite Tracker', { emoji: icone('convite'), descricao: 'Mostra quem convidou cada membro e dá recompensas' }),
		outras && opcao('enviar-dm', 'Enviar DM', { emoji: icone('email'), descricao: 'Um segundo bot manda uma mensagem no privado de quem entra' }),
	].filter((o): o is StringSelectMenuOptionBuilder => !!o);
	const itens = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	if (!outras) itens.push(texto(`-# ${icone('cadeado')} Lock-Unlock, feedbacks, Invite Tracker e Enviar DM pedem a permissão **Gerenciar servidor** (ou o Cargo de Administrador do bot).`));
	return painel(
		container(itens),
		linha(lista(ID_AUTO.escolher, ...opcoes).setPlaceholder('Selecione uma automação')),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

/** O menu de automações ("auto:"). Cada opção confere a permissão da sua função. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('auto:')) return false;
	if (i.customId === ID_AUTO.inicio) {
		await mostrar(i, painelAutomacoes(i.member, i.memberPermissions));
		return true;
	}
	if (i.customId !== ID_AUTO.escolher || !i.isStringSelectMenu()) return true;
	const escolha = i.values[0];
	const funcao = escolha === 'agendamentos' ? 'automaticas' : 'automacoes';
	if (!podeUsar(i.member, funcao, i.memberPermissions)) {
		await i.reply({ ...painelSemPermissao(funcao), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	switch (escolha) {
		case 'agendamentos':
			await mostrar(i, painelAgendamentos(i.guild));
			break;
		case 'lock':
			await mostrar(i, painelLock(i.guild));
			break;
		case 'feedbacks':
			await mostrar(i, painelFeedbacks(i.guild));
			break;
		case 'convites':
			await mostrar(i, painelConvites(i.guild, i.member));
			break;
		case 'enviar-dm':
			await abrirEnviarDm(i);
			break;
	}
	return true;
}
