import type { Guild } from 'discord.js';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta } from '../kiro/tipos';
import { escrito } from '../logs/registrar';
import { plural, quantoTempo, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { NOME_DA_SITUACAO, jaMudou, mudarSituacao, podeAtender, podeIrPara, situacaoDa } from './canal';
import { clienteDa, codigoDaEncomenda, verEncomendas, type Encomenda, type Situacao } from './dados';

/** As encomendas do site, sem o nome e o WhatsApp do cliente: esses só aparecem no canal da equipe. */

const parada = (guild: Guild) => (verEncomendas(guild.id)?.ativo ? null : 'as encomendas do site estão desligadas');
const SO_EQUIPE = 'só a equipe atende as encomendas';
const PARA: Record<string, Situacao> = { atender: 'atendendo', concluir: 'concluida', cancelar: 'cancelada', reabrir: 'aguardando' };

function aEncomenda(guild: Guild, numero: string): Readonly<Encomenda> {
	const e = verEncomendas(guild.id)?.lista.find((x) => x.numero === Number(numero));
	if (!e) throw new ErroDaFerramenta(`não há uma encomenda ${codigoDaEncomenda(Number(numero))}`);
	return e;
}

declararFerramentas(
	'Encomendas',
	{
		id: 'encomendas_abertas',
		nome: 'Encomendas em aberto',
		paraQue: 'para a equipe: pedidos do formulário Sob Encomenda esperando atendimento ou sendo atendidos',
		emoji: 'pedido',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		pistas: /\bencomendas?\b.*\b(?:abert[ao]s?|pendentes?|esperando)\b|\bquantas encomendas\b/,
		parada,
		recusa: ({ member }) => (podeAtender(member) ? null : SO_EQUIPE),
		executar({ guild }) {
			const agora = Date.now();
			const lista = verEncomendas(guild.id)!.lista.filter((e) => e.situacao === 'aguardando' || e.situacao === 'atendendo').sort((a, b) => Number(a.situacao === 'atendendo') - Number(b.situacao === 'atendendo') || a.recebidaEm - b.recebidaEm);
			const esperando = lista.filter((e) => e.situacao === 'aguardando').length;
			const resposta = lista.length ? `${plural(lista.length, 'encomenda em aberto', 'encomendas em aberto')}: ${esperando} esperando atendimento.` : 'Nenhuma encomenda em aberto.';
			const oQue = (e: Readonly<Encomenda>) => {
				const c = clienteDa(e);
				return c ? { jogo: c.jogo, orcamento: c.orcamento } : { jogo: 'dados apagados pelo prazo', orcamento: '—' };
			};
			return {
				resposta,
				dados: [resposta, ...lista.slice(0, 12).map((e) => `${codigoDaEncomenda(e.numero)}, ${trecho(oQue(e).jogo, 80)}, orçamento ${trecho(oQue(e).orcamento, 60)}, ${NOME_DA_SITUACAO[e.situacao]}, recebida há ${quantoTempo(agora - e.recebidaEm)}`)].join('\n'),
				blocos: lista.length ? [lista.slice(0, 10).map((e) => `${icone('pedido')} **${codigoDaEncomenda(e.numero)}** · ${escrito(oQue(e).jogo, 70)} · ${escrito(oQue(e).orcamento, 40)}\n-# ${situacaoDa(e)} · recebida <t:${segundos(e.recebidaEm)}:R>`).join('\n')] : [],
				registro: resposta,
			};
		},
	},
	{
		id: 'mudar_encomenda',
		nome: 'Mudar uma encomenda',
		paraQue: 'para a equipe: atende, conclui, cancela ou reabre uma encomenda do site',
		emoji: 'pedido',
		categoria: 'alteracao',
		nivel: 3,
		parametros: [
			{ nome: 'encomenda', oQue: 'o número dela', obrigatorio: true, pergunta: 'Qual é o número da encomenda?', tipo: 'numero' },
			{ nome: 'acao', oQue: 'o que fazer', obrigatorio: true, pergunta: 'O que faço com ela?', opcoes: ['atender', 'concluir', 'cancelar', 'reabrir'] },
		],
		parada,
		recusa: ({ member }) => (podeAtender(member) ? null : SO_EQUIPE),
		mudanca({ guild }, { encomenda, acao }) {
			const e = aEncomenda(guild, encomenda);
			const para = PARA[acao];
			if (e.situacao === para) throw new ErroDaFerramenta(`ela já está ${NOME_DA_SITUACAO[para].toLowerCase()}`);
			if (!podeIrPara(e.situacao, para)) throw new ErroDaFerramenta(`ela está ${NOME_DA_SITUACAO[e.situacao].toLowerCase()}, e daí não dá para ${acao}`);
			const c = clienteDa(e);
			return {
				titulo: `${acao[0].toUpperCase()}${acao.slice(1)} uma encomenda`,
				linhas: [`**Encomenda:** ${codigoDaEncomenda(e.numero)}${c ? ` · ${escrito(c.jogo, 80)}` : ''}`, `**Situação:** ${NOME_DA_SITUACAO[e.situacao]} → **${NOME_DA_SITUACAO[para]}**`],
				botao: `${acao[0].toUpperCase()}${acao.slice(1)}`,
			};
		},
		async executar({ guild, member }, { encomenda, acao }) {
			const { numero } = aEncomenda(guild, encomenda);
			const r = await mudarSituacao(guild, member.id, numero, PARA[acao]);
			if (typeof r === 'string') throw new ErroDaFerramenta(r === 'sumiu' ? 'essa encomenda não está mais na lista' : jaMudou(guild, numero));
			return { resposta: `${codigoDaEncomenda(numero)} está **${NOME_DA_SITUACAO[r.encomenda.situacao]}**.${r.falha ? ` Só não consegui atualizar o aviso no canal: ${r.falha}.` : ''}`, registro: `${codigoDaEncomenda(numero)}: ${NOME_DA_SITUACAO[r.encomenda.situacao]}` };
		},
	},
);
