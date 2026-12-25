import { listarAgendamentos } from '../armazenamento';
import { semMarcacao } from '../historico/exportar';
import { declararFerramentas } from '../kiro/registro';
import { plural } from '../util/texto';
import { linhaDoAgendamento, ordenarAgendamentos } from './painel';

declararFerramentas('Mensagens automáticas', {
	id: 'mensagens_automaticas',
	nome: 'Mensagens automáticas',
	paraQue: 'as mensagens que o bot envia sozinho: em que canal, quando sai a próxima e se alguma falhou',
	emoji: 'agendar',
	categoria: 'consulta',
	nivel: 2,
	funcao: 'automaticas',
	pistas: /\bmensage(?:m|ns) (?:automaticas?|agendadas?|programadas?)\b/,
	executar({ guild }) {
		const lista = ordenarAgendamentos(listarAgendamentos(guild.id));
		if (!lista.length) return { resposta: 'Não há nenhuma mensagem automática. Elas são criadas em /mensagens_automáticas.' };
		const ativas = lista.filter((a) => a.ativo).length;
		const linhas = lista.map(linhaDoAgendamento);
		const resposta = `${plural(lista.length, 'mensagem automática', 'mensagens automáticas')}, ${plural(ativas, 'ligada', 'ligadas')}. Para mudar, use /mensagens_automáticas.`;
		return { resposta, dados: [resposta, ...linhas.map((l) => semMarcacao(l.replace(/<a?:\w+:\d+>\s*/g, '')).replace(/\n/g, ' '))].join('\n'), blocos: [linhas.join('\n')] };
	},
});
