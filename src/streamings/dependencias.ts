import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAL, problemaDoCanalDaEquipe } from './canal';
import { MODULO_STREAMINGS, lerConfig } from './dados';
import { ID_STM } from './ids';
import { definirCanal } from './painel';
import { estadoDoSite } from './site';

declararModulo({
	id: 'streamings',
	nome: 'Administração de streamings',
	emoji: 'calendario',
	ordem: 37,
	funcao: 'streamings',
	abrir: ID_STM.inicio,
	canais: (guild) => {
		const { ativo, canalId } = lerConfig(guild.id);
		return [
			{
				id: 'equipe',
				nome: 'Assinaturas de streaming',
				curto: 'Streamings',
				descricao: 'As assinaturas novas, renovadas, vencidas e canceladas, com o e-mail do cliente. Só administradores devem ver esse canal.',
				emoji: 'calendario',
				vazio: 'nenhum: os registros esperam até você escolher',
				obrigatorio: ativo,
				ids: soIds(canalId),
				salvar: ([id]) => definirCanal(guild, id ?? null),
				problema: canalId ? problemaDoCanalDaEquipe(guild) : null,
				automatico: CANAL,
			},
		];
	},
	logs: [
		{ id: 'aviso', nome: 'Aviso de vencimento enviado', descricao: 'Quem recebeu, de qual assinatura e quantos dias faltam.', emoji: 'sucesso' },
		{ id: 'falha', nome: 'Aviso que não chegou', descricao: 'DM fechada, fora do servidor ou sem Discord vinculado. Todas as falhas, todos os dias.', emoji: 'aviso' },
		{ id: 'equipe', nome: 'Ação da equipe', descricao: 'Quem adicionou, renovou, cancelou ou mudou uma assinatura.', emoji: 'editar' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), ou mandou um aviso que não dá para usar.', emoji: 'link' },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou a hora e o ticket.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros dos streamings' },
	alteracoes: [{ dados: MODULO_STREAMINGS, campos: { ativo: 'Administração de streamings', canalId: 'Canal dos streamings', hora: 'Hora dos avisos de vencimento' } }],
	problemas: (guild) => (lerConfig(guild.id).ativo ? [...erroGuardado(estadoDoSite().falha, 'Compras de streaming'), ...erroGuardado(lerConfig(guild.id).erroDoCanal, 'Canal dos streamings')] : []),
});
