import { nomeDoAgendamentoNoMenu } from '../anuncio/painel';
import { atualizarAgendamento, listarAgendamentos } from '../armazenamento';
import { icone } from '../emojis';
import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { encurtar } from '../util/ui';
import { ID_AG } from './ids';

declararModulo({
	id: 'automaticas',
	nome: 'Mensagens automáticas',
	emoji: 'agendar',
	ordem: 90,
	funcao: 'automaticas',
	abrir: ID_AG.lista,
	cargos: (guild) =>
		listarAgendamentos(guild.id)
			.filter((a) => a.mensagem.mencao === 'cargo')
			.map((a) => ({
				id: `msg.${a.id}`,
				nome: `Cargo marcado em "${encurtar(nomeDoAgendamentoNoMenu(a), 40)}"`,
				descricao: 'Marcado cada vez que a mensagem sai.',
				emoji: 'sino' as const,
				sempre: true as const,
				obrigatorio: a.ativo,
				mencionarEm: { canalId: a.mensagem.canalId },
				ids: soIds(a.mensagem.cargoId),
				salvar: ([id]: string[]) => {
					atualizarAgendamento(a.id, (x) => (x.mensagem.cargoId = id));
					return `${icone('sucesso')} Essa mensagem marca <@&${id}>.`;
				},
			})),
	canais: (guild) =>
		listarAgendamentos(guild.id).map((a) => ({
			id: `msg.${a.id}`,
			nome: `Canal de "${encurtar(nomeDoAgendamentoNoMenu(a), 40)}"`,
			descricao: a.ativo ? 'Mensagem automática ligada.' : 'Mensagem automática pausada.',
			emoji: 'agendar',
			sempre: true,
			obrigatorio: a.ativo,
			ids: soIds(a.mensagem.canalId),
			salvar: ([id]) => {
				atualizarAgendamento(a.id, (x) => (x.mensagem.canalId = id));
				return `${icone('sucesso')} Essa mensagem sai em <#${id}>.`;
			},
		})),
	permanentes: {
		listar: (guild) => listarAgendamentos(guild.id).flatMap((a) => (a.ultimoEnvio ? [{ chave: a.id, nome: `Mensagem automática: ${encurtar(nomeDoAgendamentoNoMenu(a), 60)}`, tipo: 'anuncio' as const, canalId: a.ultimoEnvio.canalId, mensagemId: a.ultimoEnvio.mensagemId }] : [])),
		trocar(_guild, { chave }, nova) {
			atualizarAgendamento(chave, (a) => {
				a.ultimoEnvio = { em: a.ultimoEnvio?.em ?? Date.now(), ...nova };
			});
		},
	},
	logs: [
		{ id: 'mudou', nome: 'Mensagem automática mudada', descricao: 'Quem criou, editou, pausou, retomou ou apagou.', emoji: 'editar' },
		{ id: 'falhou', nome: 'Mensagem automática que não saiu', descricao: 'Qual mensagem, o motivo e se eu tento de novo.', emoji: 'aviso' },
		{ id: 'enviada', nome: 'Mensagem automática enviada', descricao: 'Cada envio, com o link.', emoji: 'enviar', desligado: true },
	],
	problemas: (guild) => listarAgendamentos(guild.id).flatMap((a) => (a.ativo ? erroGuardado(a.ultimoErro, `"${encurtar(nomeDoAgendamentoNoMenu(a), 40)}"`) : [])),
});
