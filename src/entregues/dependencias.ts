import { declararModulo, soIds } from '../registro/registro';
import { MODULO_ENTREGUES, lerConfig } from './dados';
import { TIPOS_DO_PRINCIPAL, canalPrincipal } from './destinos';
import { cargosDosEntregadores } from './equipe';
import { ID_ENT } from './ids';
import { definirEntregadores, definirPrincipal, problemasDaCentral } from './painel';

declararModulo({
	id: 'entregues',
	nome: 'Central de entregas',
	emoji: 'pacote',
	ordem: 34,
	funcao: 'entregues',
	abrir: ID_ENT.inicio,
	cargos: (guild) => [
		{
			id: 'entregadores',
			nome: 'Entregadores',
			curto: 'Entregadores',
			descricao: 'Confirmam as entregas de todos os produtos e veem as próprias. Não mudam ajustes nem dados de pagamento.',
			emoji: 'entrega',
			max: 10,
			vazio: 'só a equipe de cada módulo confirma as entregas',
			ids: cargosDosEntregadores(guild),
			salvar: (ids) => definirEntregadores(guild, ids),
		},
	],
	canais: (guild) => {
		const { ativo, canalId } = lerConfig(guild.id);
		return [
			{
				id: 'principal',
				nome: 'Canal das entregas',
				curto: 'Entregas publicadas',
				descricao: 'O fórum ou canal com o tópico de cada produto. O tópico de cada um é escolhido na Central de entregas.',
				emoji: 'pacote',
				tipos: [...TIPOS_DO_PRINCIPAL],
				vazio: 'nenhum: os tópicos são escolhidos um a um',
				obrigatorio: false,
				ids: soIds(canalId),
				salvar: ([id]) => definirPrincipal(guild, id ?? null),
				problema: ativo && canalId && !canalPrincipal(guild) ? 'não existe mais: escolha outro' : null,
			},
		];
	},
	logs: [
		{ id: 'confirmada', nome: 'Entrega confirmada', descricao: 'O produto, o pedido, o cliente, quem entregou e o comprovante. Os do Nitro, das Decorações e dos Impulsos saem nos registros da fila deles.', emoji: 'sucesso', sempreGuarda: true },
		{ id: 'falha', nome: 'Entrega que não foi publicada', descricao: 'O motivo, uma vez só, e quando ela finalmente sai. Tento de novo sozinho.', emoji: 'aviso', sempreGuarda: true },
		{ id: 'dm', nome: 'DM que não chegou', descricao: 'O cliente está com as DMs fechadas ou saiu do servidor. A entrega continua valendo.', emoji: 'email', sempreGuarda: true },
		{ id: 'corrigida', nome: 'Entrega corrigida pela equipe', descricao: 'Quem publicou de novo, apagou, reenviou a DM ou desfez o registro, e o motivo.', emoji: 'editar', sempreGuarda: true },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou configurou a Central.', emoji: 'configuracoes', sempreGuarda: true },
	],
	logsNaLista: { curto: 'Registros da Central de entregas' },
	alteracoes: [{ dados: MODULO_ENTREGUES, campos: { ativo: 'Publicação das entregas', canalId: 'Canal das entregas', destinos: 'Tópicos dos produtos', links: 'Links dos botões de comprar', entregadores: 'Cargos dos entregadores', dm: 'DM ao cliente', verPix: 'Entregadores veem a chave Pix' } }],
	problemas: problemasDaCentral,
});
