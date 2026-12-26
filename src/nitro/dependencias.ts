import { ChannelType } from 'discord.js';
import { declararModulo, erroGuardado, soIds, type CanalDeclarado } from '../registro/registro';
import { LIMITES, MODULO_NITRO, lerConfig } from './dados';
import { cargosDosEntregadores } from './equipe';
import { ID_NITRO } from './ids';
import { definirCategoria, definirEntregadores, problemasDaFila } from './painel';
import { estadoDoSite, falhaDosAvisos } from './site';

const categoria = (id: string, nome: string, descricao: string, padrao: string, qual: 'categoriaId' | 'arquivoId', atual: string | null): ((guild: Parameters<typeof definirCategoria>[0]) => CanalDeclarado) => (guild) => ({
	id,
	nome,
	descricao,
	emoji: 'arquivo',
	tipos: [ChannelType.GuildCategory],
	precisa: ['ViewChannel', 'ManageChannels'],
	vazio: `“${padrao}”, que o bot acha ou cria sozinho`,
	ids: soIds(atual),
	salvar: ([novo]) => definirCategoria(guild, qual, novo ?? null),
});

declararModulo({
	id: 'nitro',
	nome: 'Fila de Nitro',
	emoji: 'entrega',
	ordem: 38,
	funcao: 'nitro',
	abrir: ID_NITRO.inicio,
	cargos: (guild) => [
		{
			id: 'entregadores',
			nome: 'Entregadores do Nitro',
			curto: 'Entregadores',
			descricao: 'Veem os canais dos pedidos de Nitro, entregam e usam os botões. Não mudam os ajustes.',
			emoji: 'entrega',
			max: LIMITES.entregadores,
			vazio: 'só os administradores entregam',
			ids: cargosDosEntregadores(guild),
			salvar: (ids) => definirEntregadores(guild, ids),
		},
	],
	canais: (guild) => {
		const c = lerConfig(guild.id);
		return [
			categoria('pendentes', 'Categoria dos pedidos de Nitro pendentes', 'Onde o canal de cada pedido é criado.', '📂 FILA DE ESPERA', 'categoriaId', c.categoriaId)(guild),
			categoria('finalizados', 'Categoria dos pedidos de Nitro finalizados', 'Para onde os canais vão depois da entrega.', '📁 PEDIDOS FINALIZADOS', 'arquivoId', c.arquivoId)(guild),
		];
	},
	logs: [
		{ id: 'novo', nome: 'Pedido novo na fila', descricao: 'O pedido, o cliente, o produto, o valor e o canal criado.', emoji: 'pedido' },
		{ id: 'status', nome: 'Mudança de situação', descricao: 'Quem mudou, de qual situação para qual, e o motivo.', emoji: 'editar', sempreGuarda: true },
		{ id: 'entregue', nome: 'Entrega confirmada', descricao: 'Quem entregou, quando e quanto o cliente esperou.', emoji: 'reestoque', sempreGuarda: true },
		{ id: 'notificacao', nome: 'Cliente notificado', descricao: 'Quem mandou a mensagem e o que ela dizia.', emoji: 'notificar', sempreGuarda: true },
		{ id: 'canal', nome: 'Canal de um pedido', descricao: 'Arquivado, criado de novo ou apagado, com a conversa guardada num arquivo.', emoji: 'canal', sempreGuarda: true, anexo: true },
		{ id: 'falha', nome: 'Erro num pedido', descricao: 'O que não deu certo no canal de um pedido. Tento de novo sozinho.', emoji: 'aviso', sempreGuarda: true },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), mandou um pedido inválido ou recusou uma mudança.', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou os entregadores, os textos e o resto.', emoji: 'configuracoes', sempreGuarda: true },
	],
	logsNaLista: { curto: 'Registros da fila de Nitro' },
	alteracoes: [
		{
			dados: MODULO_NITRO,
			campos: {
				ativo: 'Fila de Nitro',
				entregadores: 'Cargos dos entregadores',
				marcar: 'Marcar os entregadores',
				assumirAoEscrever: 'Assumir ao escrever',
				categoriaId: 'Categoria dos pendentes',
				arquivoId: 'Categoria dos finalizados',
				depois: 'Depois da entrega',
				espera: 'Minutos até arquivar',
				apagarDepois: 'Dias até apagar os arquivados',
				textos: 'Textos da mensagem',
				cor: 'Cor do cartão',
			},
		},
	],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...problemasDaFila(guild), ...erroGuardado(estadoDoSite().falha, 'Pedidos de Nitro do site'), ...erroGuardado(falhaDosAvisos(), 'Mudanças para o site')] : []),
});
