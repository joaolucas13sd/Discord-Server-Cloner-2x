import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { semAcentos } from '../util/busca';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { verPedidos } from './dados';

declararFerramentas('Pedidos de estoque', {
	id: 'pedidos_de_estoque',
	nome: 'Pedidos de estoque',
	paraQue: 'para a equipe: o que os clientes pediram para repor no "Pedir estoque" e ainda não foi avisado',
	emoji: 'estoque',
	categoria: 'consulta',
	nivel: 3,
	pistas: /\bpedidos? de estoque\b|\bo que (?:os clientes )?pediram\b/,
	executar({ guild }) {
		const abertos = verPedidos(guild.id).filter((p) => !p.avisadoEm);
		// O mesmo produto, escrito de jeitos parecidos, conta junto
		const grupos = new Map<string, { nome: string; n: number; ultimo: number }>();
		for (const p of abertos) {
			const chave = semAcentos(p.produto).replace(/[^a-z0-9]+/g, ' ').trim();
			const g = grupos.get(chave);
			if (g) Object.assign(g, { n: g.n + 1, ultimo: Math.max(g.ultimo, p.criadoEm) });
			else grupos.set(chave, { nome: p.produto, n: 1, ultimo: p.criadoEm });
		}
		const lista = [...grupos.values()].sort((a, b) => b.n - a.n || b.ultimo - a.ultimo);
		const resposta = abertos.length ? `${plural(abertos.length, 'pedido de estoque espera', 'pedidos de estoque esperam')} aviso, de ${plural(lista.length, 'produto', 'produtos')}.` : 'Nenhum pedido de estoque esperando.';
		return {
			resposta,
			dados: [resposta, ...lista.slice(0, 20).map((g) => `${trecho(g.nome, 80)}: ${plural(g.n, 'pedido', 'pedidos')}`)].join('\n'),
			blocos: lista.length ? [lista.slice(0, 15).map((g) => `${icone('estoque')} **${trecho(g.nome, 70)}** · ${plural(g.n, 'pedido', 'pedidos')} · último <t:${segundos(g.ultimo)}:R>`).join('\n')] : [],
			registro: resposta,
		};
	},
});
