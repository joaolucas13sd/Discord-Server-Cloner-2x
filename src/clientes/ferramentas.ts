import { icone } from '../emojis';
import { ICONE_DA_SITUACAO, NOME_DA_SITUACAO } from '../identificacao/cartao';
import { preco } from '../identificacao/pedido';
import { declararFerramentas } from '../kiro/registro';
import { escreverData } from '../util/tempo';
import { listaCurta, plural } from '../util/texto';
import { botao, trecho } from '../util/ui';
import { buscarFicha, situacaoDoPedido, type Situacao } from './api';
import { podeVer } from './consulta';
import { integracaoAqui } from './dados';
import { ID_CLI } from './ids';

declararFerramentas('Clientes', {
	id: 'ver_cliente',
	nome: 'Consultar um cliente',
	paraQue: 'para a equipe: o cadastro de um cliente no site e as compras dele. Peça a pessoa marcada com @ ou o Discord ID',
	emoji: 'usuario',
	categoria: 'consulta',
	nivel: 3,
	reservada: true,
	parametros: [{ nome: 'pessoa', oQue: 'o cliente: @menção, ID ou nome no servidor', obrigatorio: true, pergunta: 'Qual cliente? Marque com @ ou mande o Discord ID.', tipo: 'pessoa' }],
	parada: (guild) => (integracaoAqui(guild.id) ? null : 'a consulta de clientes no site está desligada (Configurações → Rei dos Nitros)'),
	recusa: ({ member, lugar }, { pessoa }) => (podeVer(member, pessoa, lugar.canalId) ? null : 'você só consulta o cliente do ticket que atende, dentro dele. Para consultar qualquer um, é preciso um cargo do Sistema de Compras'),
	andamento: 'Consultando o cliente no site',
	async executar({ guild }, { pessoa }) {
		const f = await buscarFicha(guild, pessoa, { fresco: true });
		const verMais = botao(`${ID_CLI.atualizar}:${pessoa}`, 'Ver a ficha completa', { emoji: icone('usuario') });
		const registro = f.cliente ? plural(f.pedidos.length, 'pedido', 'pedidos') : 'sem conta ligada';
		if (!f.cliente) return { resposta: `<@${pessoa}> não ligou este Discord a nenhuma conta do site.`, botoes: [verMais], registro };
		const quantos = (s: Situacao) => f.pedidos.filter((p) => situacaoDoPedido(p) === s).length;
		const novos = [...f.pedidos].sort((a, b) => b.criadoEm - a.criadoEm).slice(0, 6);
		const itens = (p: (typeof novos)[number]) => listaCurta(p.itens.map((i) => trecho(i.nome, 60)), 3);
		const resposta = `<@${pessoa}> tem ${plural(f.pedidos.length, 'pedido', 'pedidos')} no site: ${plural(quantos('entregue'), 'entregue', 'entregues')}, ${quantos('pendente')} sem entrega e ${plural(quantos('cancelado'), 'cancelado ou reembolsado', 'cancelados ou reembolsados')}.`;
		return {
			resposta,
			// Sem o nome e sem o e-mail: a IA não precisa deles, e a ficha completa mostra a quem pode
			dados: [resposta.replace(`<@${pessoa}>`, 'O cliente'), ...novos.map((p) => `- ${p.numero ? `#${p.numero}` : p.id}, ${escreverData(p.criadoEm)}, ${preco(p.total)}, ${NOME_DA_SITUACAO[situacaoDoPedido(p)]}: ${itens(p)}`)].join('\n'),
			blocos: novos.length ? [novos.map((p) => `${icone(ICONE_DA_SITUACAO[situacaoDoPedido(p)])} **${p.numero ? `#${trecho(p.numero, 30)}` : `\`${p.id}\``}** · ${itens(p)}\n-# ${escreverData(p.criadoEm)} · ${preco(p.total)} · ${NOME_DA_SITUACAO[situacaoDoPedido(p)]}`).join('\n')] : [],
			botoes: [verMais],
			registro,
		};
	},
});
