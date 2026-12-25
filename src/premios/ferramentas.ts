import type { Guild } from 'discord.js';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { plural, quantoTempo, segundos } from '../util/texto';
import { daqui, premios } from './banco';
import { ICONE_DO_PRODUTO, NOME_DO_PRODUTO, TIPOS, formatarValor, numeroDoPremio, type TipoDePremio } from './formatos';
import { podePagar, somaAberta } from './pagamentos';
import { NOME_DO_STATUS } from './regras';

/** Os prêmios da Raspadinha Pix e da Roleta Robux que esperam a equipe. Sem nome, sem chave Pix e sem código. */

function parados(guild: Guild): string | null {
	try {
		return daqui(guild.id) && premios().config.ativo ? null : 'os prêmios estão desligados neste servidor';
	} catch {
		return 'não consigo ler os dados dos prêmios agora';
	}
}

declararFerramentas('Prêmios', {
	id: 'premios_pendentes',
	nome: 'Prêmios pendentes',
	paraQue: 'para a equipe: prêmios da Raspadinha Pix e da Roleta Robux esperando pagamento ou entrega',
	emoji: 'presente',
	categoria: 'consulta',
	nivel: 3,
	reservada: true,
	parametros: [{ nome: 'tipo', oQue: 'sem isto, os dois', opcoes: ['pix', 'robux'] }],
	pistas: /\bpremios?\b.*\b(?:pendentes?|abertos?|pagar|entregar)\b/,
	parada: parados,
	recusa: ({ member }) => (podePagar(member) ? null : 'só quem cuida dos prêmios vê essa lista'),
	executar(_, { tipo }) {
		const quais = tipo ? [tipo as TipoDePremio] : TIPOS;
		const somas = quais.map((t) => ({ t, ...somaAberta(t) }));
		const lista = premios().premios.filter((p) => quais.includes(p.tipo) && ['aguardando', 'processando', 'analise'].includes(p.status));
		const resposta = lista.length ? `${plural(lista.length, 'prêmio espera', 'prêmios esperam')} a equipe: ${somas.filter((s) => s.n).map((s) => `${s.n} da ${NOME_DO_PRODUTO[s.t]} (${formatarValor(s.t, s.valor)}${s.analise ? `, ${s.analise} em análise` : ''})`).join(' e ')}.` : 'Nenhum prêmio esperando a equipe.';
		return {
			resposta,
			dados: [resposta, ...lista.slice(0, 12).map((p) => `${numeroDoPremio(p.numero)}, ${NOME_DO_PRODUTO[p.tipo]}, ${formatarValor(p.tipo, p.valor)}, ${NOME_DO_STATUS[p.tipo][p.status]}, há ${quantoTempo(Date.now() - p.compradoEm)}`)].join('\n'),
			blocos: lista.length ? [lista.slice(0, 12).map((p) => `${icone(ICONE_DO_PRODUTO[p.tipo])} **${numeroDoPremio(p.numero)}** · ${formatarValor(p.tipo, p.valor)} · ${NOME_DO_STATUS[p.tipo][p.status]} · <t:${segundos(p.compradoEm)}:R>`).join('\n')] : [],
			registro: resposta,
		};
	},
});
