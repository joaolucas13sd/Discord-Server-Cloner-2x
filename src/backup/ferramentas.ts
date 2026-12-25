import { icone } from '../emojis';
import { contarHistorico } from '../historico/arquivo';
import { semMarcacao } from '../historico/exportar';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta } from '../kiro/tipos';
import { escreverData } from '../util/tempo';
import { plural, quantoTempo, segundos } from '../util/texto';
import { maiuscula, trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { automaticoLigado } from './config';
import { MOTIVOS, temBackup, versaoAtual, versoesDe } from './dados';
import { lerRelatorios } from './diario';
import { fazendoBackup, perdaDesdeOUltimo } from './fazer';
import { servidoresDoHistorico } from './identidade';
import { proximoBackup } from './monitor';
import { backupAMao, problemasAgora } from './painel';
import { estaRestaurando } from './restaurar';

/** O backup pelo Kiro: ver e fazer. Restaurar fica no /backup, que mostra antes tudo o que vai mudar. */

const ONDE_RESTAURA = 'Para restaurar, use /backup restaurar: ele mostra antes tudo o que vai mudar.';

declararFerramentas(
	'Backup',
	{
		id: 'situacao_do_backup',
		nome: 'Situação do backup',
		paraQue: 'o último backup do servidor, o que ele guarda, as últimas mudanças e o que está errado',
		emoji: 'backup',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'protecao',
		pistas: /\bbackups?\b/,
		executar({ guild }) {
			const v = versaoAtual(guild.id);
			const versoes = versoesDe(guild.id);
			const automatico = automaticoLigado(guild.id);
			const problemas = problemasAgora(guild);
			const h = contarHistorico(servidoresDoHistorico(guild.id));
			const restauracao = lerRelatorios(guild.id)[0];
			const mudaram = versoes.filter((x) => x.mudancas.length).slice(0, 4);
			const resposta = !v
				? temBackup(guild.id)
					? 'Nenhum dos backups deste servidor abre. Faça um novo agora.'
					: 'Este servidor ainda não tem nenhum backup.'
				: `O último backup é de ${quantoTempo(Date.now() - v.em)} atrás e está inteiro. ${automatico ? 'O automático está ligado' : 'O automático está desligado'}${problemas.length ? `, e ${plural(problemas.length, 'ponto precisa', 'pontos precisam')} de atenção` : ''}.`;
			const guardado = v && `${plural(v.resumo.categorias, 'categoria', 'categorias')}, ${plural(v.resumo.canais - v.resumo.categorias, 'canal', 'canais')}, ${plural(v.resumo.cargos, 'cargo', 'cargos')}, ${plural(v.resumo.feedbacks, 'feedback', 'feedbacks')} e ${plural(v.resumo.logs, 'tipo de registro', 'tipos de registro')}`;
			return {
				resposta,
				dados: [
					resposta,
					...(v ? [`Versão ${v.n} (${MOTIVOS[v.motivo]}), de ${escreverData(v.em, 'dataEHora')}. Guarda ${guardado}. ${plural(versoes.length, 'versão guardada', 'versões guardadas')}.`] : []),
					automatico ? `Próximo automático: ${escreverData(proximoBackup(guild.id), 'dataEHora')}.` : 'Automático desligado: ele é ligado em /backup configurar.',
					...problemas.map((p) => `Problema: ${semMarcacao(p)}`),
					...mudaram.map((x) => `Mudanças vistas em ${escreverData(x.em, 'dataEHora')}: ${x.mudancas.slice(0, 5).map(semMarcacao).join('; ')}`),
					ONDE_RESTAURA,
				].join('\n'),
				blocos: [
					[
						...(v ? [`${icone('backup')} **Versão ${v.n}** · ${MOTIVOS[v.motivo]} · <t:${segundos(v.em)}:R>`, `${icone('pacote')} **Guarda** · ${guardado}`] : []),
						`${icone('relogio')} **Próximo** · ${automatico ? `<t:${segundos(proximoBackup(guild.id))}:R>` : 'o automático está desligado'}`,
						`${icone('historico')} **Histórico** · ${h.total ? `${plural(h.total, 'registro', 'registros')} desde ${escreverData(h.desde!)}` : 'nenhum registro ainda'}`,
						...(restauracao ? [`${icone('restaurar')} **Última restauração** · <t:${segundos(restauracao.em)}:R>`] : []),
					].join('\n'),
					...(problemas.length ? [problemas.map((p) => `${icone('aviso')} ${maiuscula(p)}`).join('\n')] : []),
					...(mudaram.length ? [`**Últimas mudanças no servidor**\n${mudaram.map((x) => `- <t:${segundos(x.em)}:R>: ${trecho(x.mudancas[0], 150)}${x.mudancas.length > 1 ? ` (+${x.mudancas.length - 1})` : ''}`).join('\n')}`] : []),
				],
				registro: v ? `versão ${v.n}, ${plural(problemas.length, 'problema', 'problemas')}` : temBackup(guild.id) ? 'nenhuma versão abre' : 'sem backup',
			};
		},
	},
	{
		id: 'fazer_backup',
		nome: 'Fazer um backup',
		paraQue: 'guarda agora uma cópia do servidor (cargos, canais, permissões e configurações). Restaurar não é por aqui: é em /backup restaurar',
		emoji: 'backup',
		categoria: 'alteracao',
		nivel: 2,
		funcao: 'protecao',
		andamento: 'Fazendo o backup do servidor…',
		prazo: 300,
		parada: (guild) => (fazendoBackup(guild.id) || estaRestaurando(guild.id) ? 'já estou no meio de um backup ou de uma restauração. Espere terminar' : null),
		mudanca({ guild }) {
			const perda = perdaDesdeOUltimo(guild);
			return {
				titulo: 'Fazer um backup agora',
				linhas: [
					'Guardo os cargos, os canais, as permissões, os registros e as configurações como estão agora. Nada muda no servidor, e os backups de antes continuam guardados.',
					...(perda ? [`${icone('aviso')} O servidor está bem menor que no último backup: tinha ${perda.antes.canais} canais e ${perda.antes.cargos} cargos, e agora tem ${perda.canais} e ${perda.cargos}. Se foi um ataque, não faça outro: use \`/backup restaurar\`.`] : []),
				],
				botao: 'Fazer o backup',
			};
		},
		async executar({ guild, member }) {
			try {
				return { resposta: await backupAMao(guild, member.id) };
			} catch (e) {
				throw new ErroDaFerramenta(`o backup não deu certo: ${explicarErro(e)}`);
			}
		},
	},
);
