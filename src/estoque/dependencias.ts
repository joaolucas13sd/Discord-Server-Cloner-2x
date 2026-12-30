import { ID_PAINEL } from '../painel/ids';
import { declararModulo, soIds } from '../registro/registro';
import { trecho } from '../util/ui';
import { definirCanalDosPedidos, mensagensPublicadas } from './comando';
import { lerConfig } from './dados';

declararModulo({
	id: 'estoque',
	nome: 'Pedir estoque',
	emoji: 'estoque',
	ordem: 70,
	funcao: 'estoque',
	abrir: `${ID_PAINEL.ir}:estoque`,
	canais: (guild) => {
		const { paineis } = lerConfig(guild.id);
		return paineis.map((p, k) => ({
			id: `pedidos.${p.id}`,
			nome: `Canal dos pedidos${paineis.length > 1 ? ` do painel ${k + 1}` : ''}`,
			curto: `Solicitações de estoque${paineis.length > 1 ? ` ${k + 1}` : ''}`,
			principal: 11,
			automatico: k ? undefined : { nome: 'pedidos-de-estoque', emoji: '📦', aceita: ['pedidos-estoque', 'solicitacoes-de-estoque', 'solicitacoes-estoque'], quemVe: 'equipe' as const },
			descricao: `Onde chegam os pedidos de "${trecho(p.textos.titulo, 60)}", com o botão para avisar o cliente.`,
			emoji: 'pedido',
			sempre: true,
			obrigatorio: !!p.mensagem,
			ids: soIds(p.canalLogs),
			salvar: ([id]) => definirCanalDosPedidos(guild, p.id, id),
		}));
	},
	permanentes: mensagensPublicadas,
	logs: [{ id: 'avisado', nome: 'Cliente avisado do reestoque', descricao: 'Quem avisou, o cliente e o produto.', emoji: 'reestoque' }],
	alteracoes: [{ dados: 'estoque', campos: {}, listas: [{ caminho: 'paineis', nome: 'Painel de pedir estoque', titulo: 'textos.titulo', ignorar: ['mensagem', 'total', 'avisados'] }] }],
});
