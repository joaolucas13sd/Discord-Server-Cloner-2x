import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { MODULO_COMPRAS, lerCompras } from './dados';
import { ID_CMP } from './ids';
import { definirCanalDeCompras } from './painel';

declararModulo({
	id: 'compras',
	nome: 'Canal de compras',
	emoji: 'cartao',
	ordem: 32,
	funcao: 'produtos',
	abrir: ID_CMP.abrir,
	canais: (guild) => {
		const c = lerCompras(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal de compras',
				curto: 'Compras (público)',
				principal: 2,
				automatico: { nome: 'compras', emoji: '🛒', aceita: ['compras-aprovadas', 'vendas-aprovadas'], quemVe: 'todos' },
				descricao: 'O comprovante público de cada compra aprovada na loja.',
				emoji: 'cartao',
				precisa: ['ViewChannel', 'SendMessages', 'AttachFiles'],
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDeCompras(guild, id ?? null),
			},
		];
	},
	alteracoes: [{ dados: MODULO_COMPRAS, campos: { ativo: 'Canal de compras', canalId: 'Canal dos comprovantes', mostrarCliente: 'Mostrar quem comprou' } }],
	problemas: (guild) => {
		const c = lerCompras(guild.id);
		return c.ativo ? erroGuardado(c.ultimoErro) : [];
	},
});
