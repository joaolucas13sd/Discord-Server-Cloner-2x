import { ButtonStyle, type Guild, type GuildMember } from 'discord.js';
import { ID, rascunhoVazio } from '../anuncio/base';
import { nomeDoAgendamento, nomeDoAgendamentoNoMenu, pendencias } from '../anuncio/painel';
import { LIMITE_AGENDAMENTOS, listarAgendamentos } from '../armazenamento';
import { ID_AUTO } from '../automacoes/ids';
import { icone } from '../emojis';
import { botaoPainel } from '../painel/ids';
import type { Agendamento } from '../tipos';
import { nomeDoFuso } from '../util/tempo';
import { segundos } from '../util/texto';
import { botao, container, linha, lista, opcao, painel, separador, texto, type ItemDoContainer, type Painel } from '../util/ui';
import { ID_AG } from './ids';
import { descreverHorario, proximoEnvio } from './tempo';

/** Envio único cujo horário já passou: não tem como retomar sem escolher outra data. */
const encerrada = (a: Agendamento) => !a.ativo && a.repetir === 'uma_vez' && proximoEnvio(a, Date.now()) === null;
const concluida = (a: Agendamento) => encerrada(a) && a.ultimoEnvio !== null;
/** O último envio programado falhou (e nada deu certo depois). */
const falhou = (a: Agendamento) => a.ultimoErro !== null && (!a.ultimoEnvio || a.ultimoErro.em > a.ultimoEnvio.em);

function status(a: Agendamento): { emoji: string; nome: string } {
	if (a.novaTentativa) return { emoji: icone('aviso'), nome: 'O Discord falhou: vou tentar de novo' };
	if (concluida(a)) return { emoji: icone('sucesso'), nome: 'Concluída' };
	if (encerrada(a)) return { emoji: icone('aviso'), nome: 'Não foi enviada' };
	if (!a.ativo) return { emoji: icone('cor_cinza'), nome: 'Pausada' };
	if (falhou(a)) return { emoji: icone('aviso'), nome: 'Ativa, mas o último envio falhou' };
	return { emoji: icone('cor_verde'), nome: 'Ativa' };
}

function situacao(a: Agendamento): string {
	if (a.novaTentativa) return `o Discord falhou: tento de novo <t:${segundos(a.novaTentativa.em)}:R>`;
	if (concluida(a)) return `enviada <t:${segundos(a.ultimoEnvio!.em)}:R>`;
	if (encerrada(a)) return 'o horário passou sem envio';
	if (!a.ativo) return 'pausada';
	const partes = a.proximoEnvio ? [`próximo envio <t:${segundos(a.proximoEnvio)}:R>`] : [];
	if (falhou(a)) partes.push('o último envio falhou');
	return partes.join(' · ');
}

/** O nome, o horário, o canal e a situação. */
export const linhaDoAgendamento = (a: Agendamento) => `${status(a).emoji} **${nomeDoAgendamento(a)}** · ${descreverHorario(a)}\n-# <#${a.mensagem.canalId}> · ${situacao(a)}`;

/** Ativas primeiro (pela hora do próximo envio), depois pausadas e concluídas. */
export function ordenarAgendamentos(lista: Agendamento[]) {
	const peso = (a: Agendamento) => (a.ativo ? 0 : encerrada(a) ? 2 : 1);
	return [...lista].sort((a, b) => peso(a) - peso(b) || (a.proximoEnvio ?? Infinity) - (b.proximoEnvio ?? Infinity) || a.criadoEm - b.criadoEm);
}

export function painelAgendamentos(guild: Guild, aviso?: string): Painel {
	const agendamentos = ordenarAgendamentos(listarAgendamentos(guild.id));
	const cabecalho = [
		`## ${icone('agendar')} Mensagens automáticas`,
		`-# eu envio sozinho no dia e horário que você escolher · ${nomeDoFuso()}`,
	];
	if (aviso) cabecalho.push(aviso);
	const itens: ItemDoContainer[] = [texto(cabecalho.join('\n')), separador()];

	if (!agendamentos.length) {
		itens.push(
			texto(
				'**Nenhuma mensagem automática ainda**\n-# Monte um anúncio e toque em **Agendar** no fim do editor. Ele pode sair uma vez, todo dia ou em alguns dias da semana.',
			),
		);
	} else {
		// Cabe tudo com folga no limite de texto do Discord, mesmo com 25 mensagens
		const linhas: string[] = [];
		let tamanho = 0;
		for (const a of agendamentos) {
			const l = linhaDoAgendamento(a);
			if (tamanho + l.length > 3000) {
				linhas.push(`-# … e mais ${agendamentos.length - linhas.length}`);
				break;
			}
			linhas.push(l);
			tamanho += l.length + 1;
		}
		itens.push(
			texto(linhas.join('\n')),
			linha(
				lista(
					ID_AG.escolher,
					...agendamentos.map((a) => {
						const canal = a.mensagem.canalId ? guild.channels.cache.get(a.mensagem.canalId) : undefined;
						return opcao(a.id, nomeDoAgendamentoNoMenu(a), {
							emoji: status(a).emoji,
							descricao: `${descreverHorario(a)}${canal ? ` · #${canal.name}` : ''}`,
						});
					}),
				).setPlaceholder('Escolha uma para ver, editar, pausar ou apagar…'),
			),
		);
	}

	itens.push(
		separador(),
		linha(
			botao(ID_AG.nova, 'Nova mensagem automática', {
				estilo: ButtonStyle.Primary,
				emoji: icone('mais'),
				desativado: agendamentos.length >= LIMITE_AGENDAMENTOS,
			}),
		),
		texto(`-# ${agendamentos.length}/${LIMITE_AGENDAMENTOS} mensagens automáticas neste servidor`),
	);
	return painel(
		container(itens),
		linha(
			botao(ID_AUTO.inicio, 'Automações', { emoji: icone('automacao') }),
			botao(ID.voltar, 'Anúncios', { emoji: icone('anuncio') }),
			botaoPainel(),
		),
	);
}

export function painelDetalhe(a: Agendamento, guild: Guild, member: GuildMember, aviso?: string): Painel {
	const st = status(a);
	const cabecalho = [
		`## ${icone('agendar')} ${nomeDoAgendamento(a)}`,
		`-# ${st.emoji} ${st.nome} · ${descreverHorario(a)} (${nomeDoFuso(a.fuso)})`,
	];
	if (aviso) cabecalho.push(aviso);

	const linhas: string[] = [];
	if (a.novaTentativa) linhas.push(`**Nova tentativa**\n-# O Discord falhou na hora do envio: tento de novo <t:${segundos(a.novaTentativa.em)}:R>.`);
	if (concluida(a)) linhas.push('**Próximo envio**\n-# Nenhum: ela já foi enviada. Toque em **Horário** para escolher uma nova data.');
	else if (encerrada(a) && !a.novaTentativa) linhas.push('**Próximo envio**\n-# Nenhum: o horário passou. Toque em **Horário** para escolher uma nova data.');
	else if (!a.ativo && !a.novaTentativa) linhas.push('**Próximo envio**\n-# Pausada. Toque em **Retomar** para voltar a enviar.');
	else if (a.proximoEnvio) linhas.push(`**Próximo envio**\n-# <t:${segundos(a.proximoEnvio)}:F> · <t:${segundos(a.proximoEnvio)}:R>`);

	const mencoes = { ninguem: 'ninguém', everyone: '@everyone', here: '@here', cargo: a.mensagem.cargoId ? `<@&${a.mensagem.cargoId}>` : 'um cargo' };
	const envio = [`-# Canal · ${a.mensagem.canalId ? `<#${a.mensagem.canalId}>` : 'nenhum'} · Menção · ${mencoes[a.mensagem.mencao]}`];
	if (a.apagarAnterior) envio.push('-# Apaga a mensagem anterior quando envia de novo');
	linhas.push(`**Envio**\n${envio.join('\n')}`);

	const ultimo: string[] = [];
	if (a.ultimoEnvio) {
		const { em, canalId, mensagemId } = a.ultimoEnvio;
		ultimo.push(`-# <t:${segundos(em)}:R> · [Ver mensagem](https://discord.com/channels/${a.guildId}/${canalId}/${mensagemId})`);
	} else ultimo.push('-# Ainda não enviei esta mensagem.');
	if (falhou(a)) {
		// O motivo é escrito pelo bot (pode ter uma data <t:...>), então vai sem escapar
		const motivo = a.ultimoErro!.motivo.replace(/\s+/g, ' ').slice(0, 300);
		ultimo.push(`-# ${icone('aviso')} <t:${segundos(a.ultimoErro!.em)}:R>: ${motivo}`);
	}
	linhas.push(`**Último envio**\n${ultimo.join('\n')}`);

	const falta = pendencias({ ...rascunhoVazio(), ...a.mensagem }, guild, member);
	if (falta.length) linhas.push(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`);

	const retomavel = proximoEnvio(a, Date.now()) !== null;
	const itens: ItemDoContainer[] = [
		texto(cabecalho.join('\n')),
		separador(),
		texto(linhas.join('\n')),
		separador(),
		linha(
			botao(`${ID_AG.editar}:${a.id}`, 'Editar mensagem', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(`${ID_AG.horario}:${a.id}`, 'Horário', { emoji: icone('relogio') }),
			botao(`${ID_AG.previa}:${a.id}`, 'Prévia', { emoji: icone('olho') }),
		),
		linha(
			a.ativo || a.novaTentativa
				? botao(`${ID_AG.pausar}:${a.id}`, 'Pausar', { emoji: icone('pausar') })
				: botao(`${ID_AG.retomar}:${a.id}`, 'Retomar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: !retomavel }),
			botao(`${ID_AG.enviar}:${a.id}`, 'Enviar agora', { emoji: icone('enviar') }),
			botao(`${ID_AG.apagar}:${a.id}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
		texto('-# **Enviar agora** manda uma cópia na hora, sem mudar o horário programado.'),
	];
	return painel(container(itens), linha(botao(ID_AG.lista, 'Voltar', { emoji: icone('voltar') })));
}

export function painelConfirmarApagar(a: Agendamento): Painel {
	return painel(
		container(
			[
				texto(
					[
						`## ${icone('lixeira')} Apagar mensagem automática?`,
						`-# “${nomeDoAgendamento(a)}” · ${descreverHorario(a)}`,
						'-# Ela para de ser enviada e some da lista. O que já foi enviado continua no canal.',
					].join('\n'),
				),
				linha(
					botao(`${ID_AG.confirmarApagar}:${a.id}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
					botao(`${ID_AG.ver}:${a.id}`, 'Cancelar', { emoji: icone('fechar') }),
				),
			],
			0xed4245,
		),
	);
}
