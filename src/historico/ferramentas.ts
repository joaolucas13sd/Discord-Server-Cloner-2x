import type { GuildMember } from 'discord.js';
import { declararFerramentas } from '../kiro/registro';
import { acharEvento } from '../logs/dados';
import { podeUsar } from '../permissoes';
import { semAcentos } from '../util/busca';
import { dataISO, escreverData, hojeNoFuso, instanteLocal, somarDias } from '../util/tempo';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { lerHistorico, type Guardado } from './arquivo';
import { emArquivo, nomeDoRegistro, semMarcacao } from './exportar';

/** Os registros (logs) que o bot guardou, para a administração achar o que aconteceu sem procurar canal por canal. */

/** Quantos dos mais novos eu olho: chega para uma semana cheia sem ler anos de histórico. */
const OLHAR = 3000;
const PERIODOS = ['hoje', 'ontem', '7 dias'] as const;

function doPeriodo(periodo: string | undefined): (g: Guardado) => boolean {
	const hoje = hojeNoFuso();
	const inicio = (dias: number) => instanteLocal(somarDias(hoje, dias), 0);
	if (periodo === 'hoje') return (g) => g.em >= inicio(0);
	if (periodo === 'ontem') return (g) => g.em >= inicio(-1) && g.em < inicio(0);
	return periodo ? (g) => g.em >= inicio(-6) : () => true;
}

/** Só o que é de um módulo que a pessoa pode usar: o registro mostra o que o painel dele mostraria. */
const podeLer = (member: GuildMember, g: Guardado) => {
	const modulo = acharEvento(g.evento)?.modulo;
	return !!modulo && podeUsar(member, modulo.funcao);
};

declararFerramentas('Registros', {
	id: 'registros_do_bot',
	nome: 'Registros do bot',
	paraQue: 'procura nos logs guardados o que aconteceu: quem mudou uma configuração, usou um comando, fechou um ticket, entrou',
	emoji: 'logs',
	categoria: 'consulta',
	nivel: 2,
	reservada: true,
	parametros: [
		{ nome: 'busca', oQue: 'palavras do que procurar, ou o nome de alguém', max: 80 },
		{ nome: 'periodo', oQue: 'quando', opcoes: PERIODOS },
	],
	pistas: /\blogs?\b|\bregistros?\b/,
	executar({ guild, member }, { busca = '', periodo }) {
		const palavras = semAcentos(busca).split(/\s+/).filter(Boolean);
		const noPeriodo = doPeriodo(periodo);
		const achados = lerHistorico([guild.id], { limite: OLHAR }).filter((g) => {
			if (!noPeriodo(g) || !podeLer(member, g)) return false;
			const texto = palavras.length ? semAcentos(`${nomeDoRegistro(g.evento)} ${semMarcacao(g.texto)}`) : '';
			return palavras.every((p) => texto.includes(p));
		});
		const filtro = [busca && `com "${trecho(busca, 40)}"`, periodo && (periodo === '7 dias' ? 'nos últimos 7 dias' : `de ${periodo}`)].filter(Boolean).join(' ');
		if (!achados.length) return { resposta: `Não achei nenhum registro${filtro ? ` ${filtro}` : ''} entre os que você pode ver.` };
		const porTipo = new Map<string, number>();
		for (const g of achados) porTipo.set(g.evento, (porTipo.get(g.evento) ?? 0) + 1);
		const tipos = [...porTipo].sort((a, b) => b[1] - a[1]).slice(0, 12);
		const arquivo = emArquivo(achados)!;
		const resposta = `Achei ${plural(achados.length, 'registro', 'registros')}${filtro ? ` ${filtro}` : ''}. ${achados.length > 1 ? 'Os mais novos aparecem abaixo, e todos estão no arquivo.' : 'Ele aparece abaixo.'}`;
		return {
			resposta,
			// O texto dos registros tem dados de clientes: a IA recebe só o que aconteceu, quando e quantas vezes
			dados: [resposta, ...tipos.map(([evento, n]) => `${nomeDoRegistro(evento)}: ${n}`), `O mais novo é de ${escreverData(achados[0].em, 'dataEHora')} (${nomeDoRegistro(achados[0].evento)}). O mais antigo é de ${escreverData(achados.at(-1)!.em, 'dataEHora')}.`].join('\n'),
			blocos: achados.slice(0, 8).map((g) => `**${nomeDoRegistro(g.evento)}** · <t:${segundos(g.em)}:R>\n-# ${trecho(semMarcacao(g.texto), 220)}`),
			arquivo: { nome: `registros-${dataISO(hojeNoFuso())}.txt`, conteudo: arquivo.arquivo },
			registro: `${plural(achados.length, 'registro achado', 'registros achados')}`,
		};
	},
});
