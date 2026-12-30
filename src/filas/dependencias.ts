import { ChannelType, type Guild } from 'discord.js';
import { declararModulo, erroGuardado, soIds, type CanalDeclarado } from '../registro/registro';
import { maiuscula } from '../util/ui';
import { LIMITES, lerConfig } from './dados';
import { cargosDosEntregadores } from './equipe';
import type { Fila } from './fila';
import { definirCategoria, definirEntregadores, problemasDaFila } from './painel';
import { definirQuadro, problemaDoQuadro, quadroAutomatico } from './quadro';
import { estadoDoSite, falhaDosAvisos } from './site';
import { FILAS } from './todas';

/** As filas de entrega nas Configurações, nos Registros e no Diagnóstico: um módulo para cada uma. */

const CATEGORIAS = {
	pendentes: { campo: 'categoriaId', padrao: 'fila', descricao: 'Onde o canal de cada pedido é criado.' },
	finalizados: { campo: 'arquivoId', padrao: 'arquivo', descricao: 'Para onde os canais vão depois da entrega.' },
} as const;

function categoria(f: Fila, guild: Guild, qual: keyof typeof CATEGORIAS): CanalDeclarado {
	const { campo, padrao, descricao } = CATEGORIAS[qual];
	return {
		id: qual,
		nome: `Categoria dos ${f.pedidos} ${qual}`,
		descricao,
		emoji: 'arquivo',
		tipos: [ChannelType.GuildCategory],
		precisa: ['ViewChannel', 'ManageChannels'],
		// Sem o emoji do começo
		vazio: `“${f.categorias[padrao].replace(/^\P{L}+/u, '')}”, que o bot acha ou cria sozinho`,
		ids: soIds(lerConfig(f, guild.id)[campo]),
		salvar: ([novo]) => definirCategoria(f, guild, campo, novo ?? null),
	};
}

/** O canal da equipe com uma mensagem para cada pedido, nas filas que têm um. */
function quadro(f: Fila, guild: Guild): CanalDeclarado[] {
	const automatico = quadroAutomatico(f);
	if (!automatico) return [];
	const { ativo, quadroId } = lerConfig(f, guild.id);
	return [
		{
			id: 'quadro',
			nome: `Entregas: ${f.curto}`,
			descricao: 'Uma mensagem para cada pedido, com os botões da entrega. Só a equipe pode ver.',
			emoji: f.icone,
			vazio: 'nenhum: os pedidos só aparecem nos canais deles',
			ids: soIds(quadroId ?? null),
			salvar: ([novo]) => definirQuadro(f, guild, novo ?? null),
			problema: ativo && quadroId ? problemaDoQuadro(f, guild) : null,
			automatico,
		},
	];
}

for (const f of FILAS) {
	declararModulo({
		id: f.id,
		nome: f.nome,
		emoji: f.icone,
		ordem: 38,
		funcao: f.id,
		abrir: f.painel.inicio,
		cargos: (guild) => [
			{
				id: 'entregadores',
				nome: maiuscula(f.entregadores),
				curto: 'Entregadores',
				descricao: `Veem os canais dos ${f.pedidos}, entregam e usam os botões. Não mudam os ajustes.`,
				emoji: f.icone,
				max: LIMITES.entregadores,
				vazio: 'só os administradores entregam',
				ids: cargosDosEntregadores(f, guild),
				salvar: (ids) => definirEntregadores(f, guild, ids),
			},
		],
		canais: (guild) => [...quadro(f, guild), categoria(f, guild, 'pendentes'), categoria(f, guild, 'finalizados')],
		logs: [
			{ id: 'novo', nome: 'Pedido novo na fila', descricao: 'O pedido, o cliente, o produto, o valor e o canal criado.', emoji: 'pedido' },
			{ id: 'status', nome: 'Mudança de situação', descricao: 'Quem mudou, de qual situação para qual, e o motivo.', emoji: 'editar', sempreGuarda: true },
			{ id: 'entregue', nome: 'Entrega confirmada', descricao: 'Quem entregou, quando e quanto o cliente esperou.', emoji: 'reestoque', sempreGuarda: true },
			{ id: 'presente', nome: 'Presente para outra pessoa', descricao: 'A transferência do atendimento: o presenteador, o presenteado, quem fez e quando.', emoji: 'presente', sempreGuarda: true },
			{ id: 'notificacao', nome: 'Cliente notificado', descricao: 'Quem mandou a mensagem e o que ela dizia.', emoji: 'notificar', sempreGuarda: true },
			{ id: 'canal', nome: 'Canal de um pedido', descricao: 'Arquivado, criado de novo ou apagado, com a conversa guardada num arquivo.', emoji: 'canal', sempreGuarda: true, anexo: true },
			{ id: 'falha', nome: 'Erro num pedido', descricao: 'O que não deu certo no canal de um pedido. Tento de novo sozinho.', emoji: 'aviso', sempreGuarda: true },
			{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), mandou um pedido inválido ou recusou uma mudança.', emoji: 'link' },
			{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou os entregadores, os textos e o resto.', emoji: 'configuracoes', sempreGuarda: true },
		],
		logsNaLista: { curto: `Registros da ${f.nome[0].toLowerCase()}${f.nome.slice(1)}` },
		alteracoes: [
			{
				dados: f.id,
				campos: {
					ativo: f.nome,
					entregadores: 'Cargos dos entregadores',
					marcar: 'Marcar os entregadores',
					assumirAoEscrever: 'Assumir ao escrever',
					categoriaId: 'Categoria dos pendentes',
					arquivoId: 'Categoria dos finalizados',
					quadroId: 'Canal da equipe',
					depois: 'Depois da entrega',
					espera: 'Minutos até arquivar',
					apagarDepois: 'Dias até apagar os arquivados',
					textos: 'Textos da mensagem',
					cor: 'Cor do cartão',
					presentes: 'Produtos de presente',
				},
			},
		],
		problemas: (guild) =>
			lerConfig(f, guild.id).ativo ? [...problemasDaFila(f, guild), ...erroGuardado(estadoDoSite(f).falha, `${maiuscula(f.pedidos)} do site`), ...erroGuardado(falhaDosAvisos(f), 'Mudanças para o site')] : [],
	});
}
