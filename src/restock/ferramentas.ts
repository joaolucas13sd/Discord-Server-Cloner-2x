import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { restockLigado, verMemoria } from './dados';
import { contarInscricoes } from './inscricoes-dados';
import { atualizarSaude, saudeDoRestock } from './saude';

/** A lista de espera e as reposições, só com os números: quem espera nunca aparece. */

const numero = (n: number | null) => (n === null ? 'o site não informou' : n.toLocaleString('pt-BR'));

declararFerramentas('Restock', {
	id: 'lista_de_espera',
	nome: 'Lista de espera e reposições',
	paraQue: 'para a equipe: quantas pessoas esperam a volta do estoque no site e as últimas reposições avisadas',
	emoji: 'reestoque',
	categoria: 'consulta',
	nivel: 3,
	pistas: /\blista de espera\b|\breposic(?:ao|oes)\b/,
	parada: (guild) => (restockLigado(guild.id) ? null : 'as notificações de restock estão desligadas neste servidor'),
	andamento: 'Perguntando ao site quem está esperando',
	async executar() {
		await atualizarSaude();
		const s = saudeDoRestock()!;
		const i = contarInscricoes();
		const ultimas = verMemoria().reposicoes.slice(-5).reverse();
		const linhas = [
			`${icone('ampulheta')} **Esperando pelo Discord:** ${numero(s.esperando)}`,
			`${icone('enviar')} **Avisos enviados:** ${numero(s.enviados)} · na fila: ${numero(s.naFila)} · falhas: ${numero(s.falhas)}`,
			...(s.whatsapp ? [`${icone('telefone')} **Pelo WhatsApp:** ${numero(s.whatsapp.esperando)} esperando · ${numero(s.whatsapp.paraAvisar)} para a equipe avisar`] : []),
		];
		return {
			resposta: s.esperando === null ? 'O site respondeu, mas não disse quantas pessoas esperam.' : `${plural(s.esperando, 'pessoa espera', 'pessoas esperam')} a volta de algum produto pelo Discord${s.whatsapp?.esperando ? `, e ${s.whatsapp.esperando} pelo WhatsApp` : ''}.`,
			dados: [`Esperando pelo Discord: ${numero(s.esperando)}`, `Na fila de envio: ${numero(s.naFila)}, enviados: ${numero(s.enviados)}, falhas: ${numero(s.falhas)}`, ...(s.whatsapp ? [`WhatsApp: ${numero(s.whatsapp.esperando)} esperando, ${numero(s.whatsapp.paraAvisar)} para avisar`] : []), `Inscrições no canal da equipe: ${i.ativas} ativas, ${i.paraChamar} para chamar`, ...ultimas.map((r) => `Reposição: ${r.nome}, ${plural(r.enviados, 'aviso enviado', 'avisos enviados')}`)].join('\n'),
			blocos: [linhas.join('\n'), ...(ultimas.length ? [`### Últimas reposições\n${ultimas.map((r) => `${icone('reestoque')} **${trecho(r.nome, 70)}** · ${plural(r.enviados, 'aviso enviado', 'avisos enviados')} · <t:${segundos(r.em)}:R>`).join('\n')}`] : [])],
		};
	},
});
