import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { conexaoDoSite, leituraDaFila, servidorDoSite } from '../site/fila';
import { canalDeTexto } from '../util/ui';
import { POR_QUE_PUBLICO, canalPublico } from './canal';
import { MODULO_ENCOMENDAS, lerEncomendas } from './dados';
import { ID_ENC } from './ids';
import { definirCanal } from './painel';

declararModulo({
	id: 'encomendas',
	nome: 'Encomendas do site',
	emoji: 'pedido',
	ordem: 33,
	funcao: 'encomendas',
	abrir: ID_ENC.inicio,
	canais: (guild) => {
		const d = lerEncomendas(guild.id);
		const canal = canalDeTexto(guild, d.canalId);
		return [
			{
				id: 'canal',
				nome: 'Logs de encomendas',
				curto: 'Logs de encomendas',
				principal: 12,
				descricao: 'Onde chega cada pedido do formulário **Sob encomenda** do site, com o contato do cliente. Só a equipe pode ver esse canal. Em **Abrir módulo** você liga e desliga os avisos, manda um teste e vê a integração com o site.',
				emoji: 'pedido',
				vazio: 'nenhum: os pedidos ficam guardados até você escolher',
				obrigatorio: d.ativo,
				ids: soIds(d.canalId),
				salvar: ([id]) => definirCanal(guild, id ?? null),
				problema: canal && canalPublico(guild, canal) ? POR_QUE_PUBLICO : null,
				automatico: { nome: 'logs-encomendas', emoji: '🛒', aceita: ['encomendas', 'pedidos-sob-encomenda'], quemVe: 'equipe' },
			},
		];
	},
	logs: [
		{ id: 'recebida', nome: 'Encomenda recebida', descricao: 'O número, o jogo e o orçamento. O nome e o WhatsApp ficam só no canal das encomendas.', emoji: 'pedido' },
		{ id: 'situacao', nome: 'Situação da encomenda', descricao: 'Quem atendeu, concluiu, cancelou ou reabriu.', emoji: 'suporte' },
		{ id: 'falha', nome: 'Falha nas encomendas', descricao: 'O site parou de responder (ou voltou), um pedido veio errado ou o aviso não saiu.', emoji: 'aviso' },
		{ id: 'conexao', nome: 'Conexão com o site', descricao: 'Quem conectou ou desconectou o Worker do site. O segredo nunca aparece.', emoji: 'link' },
	],
	logsNaLista: { curto: 'Registros das encomendas' },
	alteracoes: [{ dados: MODULO_ENCOMENDAS, campos: { ativo: 'Avisos de encomendas', canalId: 'Canal das encomendas', dias: 'Dias que guardo os dados dos clientes' } }],
	problemas: (guild) => {
		const d = lerEncomendas(guild.id);
		if (!d.ativo) return [];
		if (!conexaoDoSite()) return ['falta conectar o site (Encomendas → Conexão com o site)'];
		if (servidorDoSite() !== guild.id) return ['os pedidos do site vão para outro servidor'];
		const l = leituraDaFila();
		return [...(l?.motivo ? erroGuardado({ em: l.em, motivo: l.motivo }, 'Site') : []), ...erroGuardado(d.ultimoErro, 'Aviso no canal')];
	},
});
