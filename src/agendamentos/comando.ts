import {
	InteractionContextType,
	SlashCommandBuilder,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction,
} from 'discord.js';
import { rascunhoVazio, temConteudo } from '../anuncio/base';
import { enviarPrevia } from '../anuncio/envio';
import { montarMensagem } from '../anuncio/mensagem';
import { painelEditor } from '../anuncio/painel';
import { apagarAgendamento, apagarRascunho, atualizarAgendamento, obterAgendamento, obterRascunho, salvarRascunho } from '../armazenamento';
import { icone } from '../emojis';
import type { Funcao } from '../permissoes';
import type { Rascunho } from '../tipos';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, painelConfirmar, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { enviarAgendamento, registrarMudanca, reprogramar } from './agendador';
import { ID_AG, MODAL_AG } from './ids';
import { guardarTentativa, lerModalHorario, modalHorario, pegarTentativa, valoresDoAgendamento } from './modal';
import { painelAgendamentos, painelConfirmarApagar, painelDetalhe } from './painel';
import { proximoEnvio } from './tempo';

export const data = new SlashCommandBuilder()
	.setName('mensagens_automáticas')
	.setDescription('Vê e gerencia os anúncios que o bot envia sozinho no horário marcado')
	.setContexts(InteractionContextType.Guild);

/** Quem pode usar: Gerenciar mensagens ou o Cargo de Administrador do bot (conferido ao usar). */
export const funcao: Funcao = 'automaticas';

type Qualquer = ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'> | ModalSubmitInteraction<'cached'>;

export async function executar(i: ChatInputCommandInteraction<'cached'>) {
	await i.reply({ ...painelAgendamentos(i.guild), flags: FLAGS_PAINEL_NOVO });
}

const atualizar = (i: ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>, p: Painel) =>
	i.update({ ...p, flags: FLAGS_PAINEL });
const editar = (i: Qualquer, p: Painel) => i.editReply({ ...p, flags: FLAGS_PAINEL });
const chaveTentativa = (i: Qualquer, id: string) => `${i.guildId}:${i.user.id}:horario:${id}`;
const segundos = (ms: number) => Math.floor(ms / 1000);

/** Trata botões, menus e formulários das mensagens automáticas. Devolve false se a interação não for daqui. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('ag:')) return false;
	if (i.isModalSubmit()) {
		await tratarModal(i);
		return true;
	}
	if (i.isStringSelectMenu()) {
		if (i.customId === ID_AG.escolher) {
			const a = obterAgendamento(i.values[0], i.guildId);
			await atualizar(i, a ? painelDetalhe(a, i.guild, i.member) : painelAgendamentos(i.guild, `${icone('aviso')} Essa mensagem automática não existe mais.`));
		}
		return true;
	}
	if (!i.isButton()) return true;

	if (i.customId === ID_AG.lista) {
		await atualizar(i, painelAgendamentos(i.guild));
		return true;
	}
	if (i.customId === ID_AG.nova) {
		let r = obterRascunho(i.guildId, i.user.id);
		// Estava editando outra mensagem automática: começa uma nova do zero
		if (!r || r.agendamentoId) {
			if (r) apagarRascunho(i.guildId, i.user.id);
			r = rascunhoVazio();
		}
		await atualizar(
			i,
			painelEditor(r, {
				guild: i.guild,
				member: i.member,
				aviso: `${icone('info')} Monte a mensagem e toque em **Agendar** no fim do painel para escolher o horário.`,
			}),
		);
		return true;
	}

	const [, acao, id] = i.customId.split(':');
	const a = obterAgendamento(id ?? '', i.guildId);
	if (!a) {
		await atualizar(i, painelAgendamentos(i.guild, `${icone('aviso')} Essa mensagem automática não existe mais.`));
		return true;
	}
	const detalhe = (aviso?: string) => painelDetalhe(obterAgendamento(a.id) ?? a, i.guild, i.member, aviso);

	switch (`ag:${acao}`) {
		case ID_AG.ver:
			await atualizar(i, detalhe());
			break;

		case ID_AG.editar:
		case ID_AG.editarSim: {
			const atual = obterRascunho(i.guildId, i.user.id);
			if (`ag:${acao}` === ID_AG.editar && atual && temConteudo(atual) && atual.agendamentoId !== a.id) {
				await atualizar(
					i,
					painelConfirmar({
						emoji: icone('aviso'),
						titulo: 'Trocar o rascunho por essa mensagem?',
						linhas: ['O anúncio que você estava montando no /anúncio é apagado para abrir essa mensagem no editor.', '-# Para guardar ele, abra **Anúncios** → **Continuar** → **Salvar modelo** antes.'],
						sim: { id: `${ID_AG.editarSim}:${a.id}`, rotulo: 'Trocar e editar', emoji: icone('editar') },
						nao: { id: `${ID_AG.ver}:${a.id}` },
						emojiVoltar: icone('voltar'),
					}),
				);
				break;
			}
			const r: Rascunho = { ...rascunhoVazio(), ...structuredClone(a.mensagem), agendamentoId: a.id };
			salvarRascunho(i.guildId, i.user.id, r);
			const aviso = `${icone('editar')} Mude o que quiser e toque em **Salvar** no fim do painel.`;
			await atualizar(i, painelEditor(r, { guild: i.guild, member: i.member, aviso }));
			break;
		}

		case ID_AG.horario:
			await i.showModal(
				modalHorario(`${MODAL_AG.horario}:${a.id}`, pegarTentativa(chaveTentativa(i, a.id)) ?? valoresDoAgendamento(a), 'Horário da mensagem'),
			);
			break;

		case ID_AG.previa:
			try {
				await enviarPrevia(i, montarMensagem(a.mensagem, { previa: true, guild: i.guild }));
			} catch (e) {
				console.error('Erro na prévia da mensagem automática:', e);
				const p = detalhe(`${icone('aviso')} O Discord recusou a prévia: ${explicarErro(e)}.`);
				if (i.deferred) await editar(i, p);
				else if (!i.replied) await atualizar(i, p);
			}
			break;

		case ID_AG.pausar:
			atualizarAgendamento(a.id, (x) => {
				x.ativo = false;
				x.novaTentativa = null;
			});
			reprogramar();
			registrarMudanca(i.guild, a, 'pausada', i.user.id);
			await atualizar(i, detalhe(`${icone('pausar')} Pausada. Não envio mais até você tocar em **Retomar**.`));
			break;

		case ID_AG.retomar: {
			const proximo = proximoEnvio(a, Date.now());
			if (proximo === null) {
				await atualizar(i, detalhe(`${icone('aviso')} Esse dia e horário já passaram. Toque em **Horário** para escolher outro.`));
				break;
			}
			atualizarAgendamento(a.id, (x) => {
				x.ativo = true;
				x.proximoEnvio = proximo;
				x.novaTentativa = null;
			});
			reprogramar();
			registrarMudanca(i.guild, a, 'retomada', i.user.id);
			await atualizar(i, detalhe(`${icone('play')} Retomada. Próximo envio <t:${segundos(proximo)}:R>.`));
			break;
		}

		case ID_AG.enviar: {
			await i.deferUpdate();
			const resultado = await enviarAgendamento(a.id, 'manual');
			await editar(
				i,
				detalhe(
					'url' in resultado
						? `${icone('sucesso')} Enviada agora. [Ver mensagem](${resultado.url})`
						: `${icone('aviso')} Não consegui enviar: ${resultado.erro}.`,
				),
			);
			break;
		}

		case ID_AG.apagar:
			await atualizar(i, painelConfirmarApagar(a));
			break;

		case ID_AG.confirmarApagar:
			if (apagarAgendamento(a.id)) registrarMudanca(i.guild, a, 'apagada', i.user.id);
			reprogramar();
			await atualizar(i, painelAgendamentos(i.guild, `${icone('lixeira')} Mensagem automática apagada.`));
			break;
	}
	return true;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage() || !i.customId.startsWith(`${MODAL_AG.horario}:`)) return;
	await i.deferUpdate();
	const id = i.customId.split(':')[3];
	const a = obterAgendamento(id, i.guildId);
	if (!a) return editar(i, painelAgendamentos(i.guild, `${icone('aviso')} Essa mensagem automática não existe mais.`));

	const lido = lerModalHorario(i);
	if ('erro' in lido) {
		guardarTentativa(chaveTentativa(i, a.id), lido.valores);
		return editar(
			i,
			painelDetalhe(a, i.guild, i.member, `${icone('aviso')} Horário não mudou: ${lido.erro}. Toque em **Horário** de novo: o que você escreveu foi guardado.`),
		);
	}
	const atualizado = atualizarAgendamento(a.id, (x) => {
		Object.assign(x, lido.horario);
		x.apagarAnterior = lido.apagarAnterior;
		x.proximoEnvio = lido.proximo;
		x.novaTentativa = null;
		x.ativo = true;
		x.atualizadoEm = Date.now();
	});
	if (atualizado) registrarMudanca(i.guild, atualizado, 'editada', i.user.id);
	reprogramar();
	return editar(
		i,
		painelDetalhe(atualizado ?? a, i.guild, i.member, `${icone('relogio')} Horário salvo. Próximo envio <t:${segundos(lido.proximo)}:R>.`),
	);
}
