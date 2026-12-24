import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { lerVendas, posCompraLigado } from './dados';
import { ID_VND, MODULO_VENDAS } from './ids';
import { definirCanalDaVitrine, definirCargoDeCliente } from './painel';
import { comecarRegistros } from './registros';

declararModulo({
	id: 'vendas',
	logsNaLista: { curto: 'Vendas (equipe)', principal: 1, automatico: { nome: 'logs-vendas', emoji: '⚙️', aceita: ['logs-pedidos', 'logs-pagamentos'], quemVe: 'administradores' } },
	nome: 'Vendas',
	emoji: 'carrinho',
	ordem: 30,
	funcao: 'produtos',
	abrir: ID_VND.abrir,
	cargos: (guild) => {
		const c = lerVendas(guild.id);
		return [
			{
				id: 'cliente',
				nome: 'Cargo de cliente',
				principal: 3,
				descricao: 'Dado a quem tem uma compra paga e o Discord ligado ao site. Sai se todas forem canceladas ou reembolsadas. Consulte com /cargo_cliente.',
				emoji: 'cargo',
				dar: 'a quem compra',
				ids: soIds(c.cargoId),
				salvar: ([id]) => definirCargoDeCliente(guild, id ?? null),
			},
			{
				id: 'vip',
				nome: 'Cargo de cliente VIP',
				principal: 4,
				descricao: 'Dado a quem já gastou o valor escolhido em Vendas → Depois da compra.',
				emoji: 'coroa',
				dar: 'a quem compra',
				ids: soIds(c.vip.cargoId),
				salvar: ([id]) => definirCargoDeCliente(guild, id ?? null, true),
			},
		];
	},
	canais: (guild) => {
		const c = lerVendas(guild.id);
		return [
			{
				id: 'vitrine',
				nome: 'Canal da vitrine',
				principal: 12,
				descricao: 'Onde fica a vitrine com os produtos à venda. Trocar aqui leva a vitrine para o canal novo.',
				emoji: 'loja',
				obrigatorio: !!c.vitrine,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDaVitrine(guild, id ?? null),
			},
		];
	},
	logs: [
		{ id: 'venda', nome: 'Venda aprovada', descricao: 'Cada compra paga na loja: itens, total, forma de pagamento e quem comprou (nunca o e-mail).', emoji: 'dinheiro', aoLigar: comecarRegistros },
		{ id: 'reembolso', nome: 'Pagamento devolvido', descricao: 'Um pedido pago que a loja reembolsou: valor, cliente e quando foi pago.', emoji: 'repetir', aoLigar: comecarRegistros },
		{ id: 'cargo', nome: 'Cargo de cliente dado ou tirado', descricao: 'Quem ganhou ou perdeu o cargo de cliente (ou ganhou o de VIP): Discord ID, compra, data da aprovação e o e-mail mascarado.', emoji: 'cargo' },
		{ id: 'cargo_falha', nome: 'Cargo de cliente pendente', descricao: 'Quem tem direito e não está no servidor, e por que um cargo não foi dado.', emoji: 'aviso' },
		{ id: 'aviso_estoque', nome: 'Aviso de estoque mandado', descricao: 'Quem foi avisado na DM de que um produto voltou.', emoji: 'notificar', desligado: true },
	],
	alteracoes: [
		{
			dados: MODULO_VENDAS,
			campos: {
				canalId: 'Canal da vitrine',
				pausado: 'Vendas pausadas',
				cor: 'Cor',
				textos: 'Textos da vitrine',
				tirados: 'Produtos fora da vitrine',
				liberados: 'Produtos liberados',
				esgotados: 'Mostrar esgotados',
				avisos: 'Avisos de estoque',
				dm: 'DM de agradecimento',
				cargoId: 'Cargo de cliente',
				'vip.cargoId': 'Cargo de cliente VIP',
				'vip.minimo': 'Valor do cliente VIP (centavos)',
			},
		},
	],
	problemas: (guild) => {
		const c = lerVendas(guild.id);
		return c.canalId || posCompraLigado(c) ? erroGuardado(c.ultimoErro) : [];
	},
});
