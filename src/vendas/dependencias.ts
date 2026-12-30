import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { lerVendas, mudarVendas, posCompraLigado } from './dados';
import { ID_VND, MODULO_VENDAS } from './ids';
import { definirCanalDaVitrine, definirCargoDeCliente } from './painel';
import { comecarRegistros } from './registros';
import { postarProduto, postarVitrine } from './vendas';

const PRODUTO = 'Produto: ';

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
				descricao: 'Dado a quem vinculou o Discord no site e tem uma compra aprovada. Sai se todas forem canceladas ou reembolsadas. Consulte com /cargo_cliente.',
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
	permanentes: {
		listar(guild) {
			const { vitrine: v, posts } = lerVendas(guild.id);
			return [
				...(v ? [{ chave: 'vitrine', nome: 'Vitrine da loja', tipo: 'painel' as const, canalId: v.canalId, mensagemId: v.mensagemId }] : []),
				...posts.map((p) => ({ chave: `post.${p.produtoId}.${p.mensagemId}`, nome: `${PRODUTO}${p.nome}`, tipo: 'anuncio' as const, canalId: p.canalId, mensagemId: p.mensagemId })),
			];
		},
		async refazer(guild, chave, canalId) {
			if (chave === 'vitrine') {
				if (!lerVendas(guild.id).canalId) return null;
				const r = await postarVitrine(guild);
				return 'erro' in r ? r : lerVendas(guild.id).vitrine;
			}
			const [, produtoId, mensagemId] = chave.split('.');
			if (!canalId) return null;
			const antigo = lerVendas(guild.id).posts.find((p) => p.mensagemId === mensagemId);
			mudarVendas(guild.id, (c) => (c.posts = c.posts.filter((p) => p.mensagemId !== mensagemId)));
			const r = await postarProduto(guild, produtoId, canalId);
			if (!('erro' in r)) return lerVendas(guild.id).posts.at(-1) ?? null;
			if (antigo) mudarVendas(guild.id, (c) => c.posts.push(antigo));
			return r;
		},
		// Sem conseguir ler a loja, vai a cópia guardada: a próxima leitura acerta o preço e o estoque
		trocar(guild, { chave, nome, mensagemId }, nova) {
			mudarVendas(guild.id, (c) => {
				const agora = { em: Date.now(), ...nova, assinatura: null, mudouEm: Date.now() };
				if (chave === 'vitrine') c.vitrine = agora;
				else c.posts = [...c.posts.filter((p) => p.mensagemId !== mensagemId), { ...agora, produtoId: chave.split('.')[1], nome: nome.replace(PRODUTO, '') }];
			});
		},
	},
	logs: [
		{ id: 'venda', nome: 'Venda aprovada', descricao: 'Cada compra paga na loja: itens, total, forma de pagamento e quem comprou (nunca o e-mail).', emoji: 'dinheiro', aoLigar: comecarRegistros },
		{ id: 'reembolso', nome: 'Pagamento devolvido', descricao: 'Um pedido pago que a loja reembolsou: valor, cliente e quando foi pago.', emoji: 'repetir', aoLigar: comecarRegistros },
		{ id: 'cargo', nome: 'Cargo de cliente dado ou tirado', descricao: 'Quem ganhou ou perdeu o cargo de cliente (ou ganhou o de VIP): Discord ID, compra, data da aprovação e motivo.', emoji: 'cargo' },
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
