import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { buscarCatalogo } from '../loja/ereemby';
import type { Avaliacao } from '../loja/loja-publica';
import { escrito } from '../logs/registrar';
import { procurarNaLista } from '../util/busca';
import { segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { avaliacoesRecentes, fonteDosFeedbacks } from './canal';

/** As avaliações que qualquer pessoa vê no site. Quem escreveu não aparece. */

declararFerramentas('Avaliações', {
	id: 'avaliacoes_da_loja',
	nome: 'Avaliações da loja',
	paraQue: 'o que os clientes acharam: nota média e últimos comentários do site, da loja ou de um produto. Use quando perguntam se a loja é confiável',
	emoji: 'estrela',
	categoria: 'consulta',
	nivel: 5,
	parametros: [{ nome: 'produto', oQue: 'um produto só', max: 80 }],
	pistas: /\bavaliac(?:ao|oes)\b|\bfeedbacks?\b|\bconfiavel\b/,
	parada: () => (fonteDosFeedbacks() ? null : 'as avaliações do site não estão conectadas'),
	andamento: 'Lendo as avaliações do site',
	async executar(_, { produto }) {
		const [todas, cat] = await Promise.all([avaliacoesRecentes(), buscarCatalogo().catch(() => null)]);
		const nomeDo = (a: Avaliacao) => a.produtoNome ?? cat?.produtos.find((p) => p.id === a.produtoId)?.name ?? '';
		const lista = (produto ? procurarNaLista(todas, produto, (a) => [nomeDo(a)]) : [...todas]).sort((a, b) => b.criadaEm - a.criadaEm);
		if (!lista.length) return { resposta: produto ? `Não achei avaliações recentes de "${trecho(produto, 60)}".` : 'Ainda não há avaliações no site.', registro: 'nenhuma avaliação' };
		const media = (lista.reduce((s, a) => s + a.nota, 0) / lista.length).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
		const comTexto = lista.filter((a) => a.comentario?.trim()).slice(0, 4);
		const resposta = `Nota média ${media} de 5 ${lista.length > 1 ? `nas ${lista.length} avaliações mais recentes` : 'na única avaliação recente'}${produto ? ` de "${trecho(produto, 60)}"` : ''}.`;
		return {
			resposta,
			dados: [resposta, ...comTexto.map((a) => `- ${a.nota}/5, ${trecho(nomeDo(a) || 'produto', 60)}: "${trecho(a.comentario!.replace(/\s+/g, ' '), 200)}"`)].join('\n'),
			blocos: comTexto.length ? [comTexto.map((a) => `${icone('estrela').repeat(Math.round(a.nota))} **${trecho(nomeDo(a) || 'Compra na loja', 70)}** · <t:${segundos(a.criadaEm)}:R>\n> ${escrito(a.comentario!.replace(/\s+/g, ' '), 220)}`).join('\n')] : [],
			registro: resposta,
		};
	},
});
