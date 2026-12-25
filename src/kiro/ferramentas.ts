import { icone } from '../emojis';
import { lerHistorico } from '../historico/arquivo';
import { nomeDoRegistro, semMarcacao } from '../historico/exportar';
import { listaCurta, plural, segundos } from '../util/texto';
import { botao, trecho } from '../util/ui';
import { ofertaPara } from './contexto';
import { nomeDoKiro } from './dados';
import { ID_KIB } from './ids';
import { esquecerPessoa } from './memoria';
import { partesDaMemoria } from './mensagens';
import { declararFerramentas } from './registro';

/** O que o Kiro conta dele mesmo: o que faz por cada pessoa, o que lembra dela e o que já fez. */

const DIA = 24 * 60 * 60_000;

declararFerramentas(
	'Kiro',
	{
		id: 'o_que_posso_fazer',
		nome: 'O que posso fazer por você',
		paraQue: 'tudo o que você faz por esta pessoa, quando ela pergunta como você ajuda ou o que sabe fazer',
		emoji: 'cerebro',
		categoria: 'consulta',
		nivel: 5,
		pistas: /\bo que (?:voce|vc) (?:faz|sabe|pode)\b|\bcomo (?:voce|vc) (?:me )?ajuda\b/,
		executar({ guild, member, nivel, lugar }) {
			// Num canal com mais gente, só o que é de todos: a lista da equipe aparece na conversa particular
			const todas = ofertaPara(guild, member, nivel).pode;
			const mostrar = lugar.audiencia === 0 ? todas : todas.filter((f) => f.nivel >= 4);
			const modulos = new Map<string, string[]>();
			for (const f of mostrar) modulos.set(f.modulo, [...(modulos.get(f.modulo) ?? []), f.nome]);
			const resposta = `Fale comigo do seu jeito, sem comando. Eu respondo sobre a loja e faço ${plural(mostrar.length, 'coisa', 'coisas')} por você.`;
			return {
				resposta,
				dados: [resposta, ...[...modulos].map(([m, nomes]) => `${m}: ${nomes.join(', ')}`)].join('\n'),
				blocos: [[...modulos].map(([m, nomes]) => `**${m}** · ${nomes.join(', ')}`).join('\n'), `-# ${icone('cadeado')} Antes de mudar algo, eu mostro o que muda e espero você confirmar.${mostrar.length < todas.length ? ' A equipe tem mais ferramentas: pergunte em `/kiro`.' : ''}`],
			};
		},
	},
	{
		id: 'minha_memoria',
		nome: 'O que eu lembro de você',
		paraQue: 'o que você guardou desta pessoa (preferências e conversa), com o botão para apagar',
		emoji: 'cerebro',
		categoria: 'consulta',
		nivel: 5,
		pessoal: true,
		pistas: /\bo que (?:voce|vc) (?:lembra|sabe) (?:de|sobre) mim\b/,
		executar({ guild, member }) {
			const { linhas, preferencias, vazia } = partesDaMemoria(guild.id, member.id);
			return {
				resposta: 'Isto é tudo o que eu guardo de você:',
				blocos: [linhas.join('\n')],
				botoes: [...preferencias.slice(0, 4), ...(vazia ? [] : [botao(ID_KIB.esquecer, 'Esquecer tudo', { emoji: icone('lixeira') })])],
				registro: plural(preferencias.length, 'preferência guardada', 'preferências guardadas'),
				pronta: true,
			};
		},
	},
	{
		id: 'esquecer_de_mim',
		nome: 'Esquecer de mim',
		paraQue: 'apaga a memória que você tem desta pessoa',
		emoji: 'lixeira',
		categoria: 'alteracao',
		nivel: 5,
		pessoal: true,
		mudanca: () => ({ titulo: 'Esquecer tudo sobre você', linhas: ['Apago as suas preferências, a nossa conversa e a tarefa que estava pela metade.', 'Os seus pedidos, tickets e registros não mudam.'], botao: 'Esquecer' }),
		executar({ guild, member }) {
			esquecerPessoa(guild.id, member.id);
			return { resposta: 'Pronto: esqueci as suas preferências e a nossa conversa.', registro: 'memória da pessoa apagada', pronta: true };
		},
	},
	{
		id: 'atividade_do_kiro',
		nome: 'Atividade do Kiro',
		paraQue: 'o que as pessoas pediram a você: ações feitas, falhas e tentativas negadas',
		emoji: 'historico',
		categoria: 'consulta',
		nivel: 1,
		reservada: true,
		pistas: /\batividade do (?:kiro|bot)\b/,
		executar({ guild }) {
			const todos = lerHistorico([guild.id], { evento: 'kiro.', limite: 3000 });
			const semana = todos.filter((g) => Date.now() - g.em < 7 * DIA);
			if (!semana.length) return { resposta: `Ninguém pediu nada a ${nomeDoKiro(guild.id)} nos últimos 7 dias.` };
			const porTipo = new Map<string, number>();
			for (const g of semana) porTipo.set(g.evento, (porTipo.get(g.evento) ?? 0) + 1);
			const tipos = [...porTipo].sort((a, b) => b[1] - a[1]).map(([evento, n]) => `${nomeDoRegistro(evento).replace(/^.* › /, '')}: ${n}`);
			const resposta = `${plural(semana.length, 'registro', 'registros')} nos últimos 7 dias: ${listaCurta(tipos, 6)}.`;
			return {
				resposta,
				dados: resposta,
				blocos: semana.slice(0, 8).map((g) => `**${nomeDoRegistro(g.evento).replace(/^.* › /, '')}** · <t:${segundos(g.em)}:R>\n-# ${trecho(semMarcacao(g.texto).split('\n').filter((l) => /(?:Responsável|Ferramenta|Resultado):/.test(l)).join(' · '), 260)}`),
			};
		},
	},
);
