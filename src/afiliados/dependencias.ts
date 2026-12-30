import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { CANAL, canalDosRegistros } from './canal';
import { MODULO_AFILIADOS, lerConfig } from './dados';
import { ID_AFL } from './ids';
import { definirCargoDaFaixa } from './painel';
import { CANAL_DOS_SAQUES, definirCanalDosSaques, problemaDoCanalDosSaques } from './saques-canal';
import { estadoDosSaques } from './saques-leitor';
import { estadoDoSite } from './site';

declararModulo({
	id: 'afiliados',
	nome: 'Afiliados',
	emoji: 'trofeu',
	ordem: 40,
	funcao: 'afiliados',
	abrir: ID_AFL.inicio,
	cargos: (guild) =>
		lerConfig(guild.id).niveis.map((n) => ({
			id: n.id,
			nome: n.nome,
			descricao: 'Dado ao afiliado que chega nesta faixa de faturamento. Sai quando ele muda de faixa.',
			emoji: 'coroa',
			dar: 'a afiliados',
			vazio: 'nenhum: a faixa só aparece no perfil',
			ids: soIds(n.cargoId),
			salvar: ([id], quem) => definirCargoDaFaixa(guild, n.id, id ?? null, quem),
		})),
	canais: (guild) => {
		const { saquesAtivo, saquesCanal } = lerConfig(guild.id);
		return [
			{
				id: 'saques',
				nome: 'Saques dos afiliados',
				descricao: 'Uma mensagem para cada saque, com a chave Pix e os botões. Só a administração e quem cuida dos saques podem ver.',
				emoji: 'dinheiro',
				vazio: 'nenhum: os saques ficam guardados e não aparecem',
				ids: soIds(saquesCanal),
				salvar: ([novo]) => definirCanalDosSaques(guild, novo ?? null),
				problema: saquesAtivo && saquesCanal ? problemaDoCanalDosSaques(guild) : null,
				precisa: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'],
				automatico: CANAL_DOS_SAQUES,
			},
		];
	},
	logs: [
		{ id: 'venda', nome: 'Nova venda e comissão', descricao: 'Cada venda aprovada de um afiliado, com a comissão gerada.', emoji: 'dinheiro' },
		{ id: 'estorno', nome: 'Venda estornada', descricao: 'O site desfez uma venda: ela sai das contas, e a DM que ainda não saiu é cancelada.', emoji: 'repetir' },
		{ id: 'recompensa', nome: 'Nova recompensa desbloqueada', descricao: 'Um afiliado chegou a uma das metas de faturamento.', emoji: 'trofeu' },
		{ id: 'nivel', nome: 'Novo cargo alcançado', descricao: 'Um afiliado subiu de faixa.', emoji: 'coroa' },
		{ id: 'ranking', nome: 'Alteração de ranking', descricao: 'A posição de um afiliado mudou no ranking geral ou no mensal.', emoji: 'grafico' },
		{ id: 'falha_dm', nome: 'Falha ao enviar a DM', descricao: 'A DM de uma venda ou conquista não chegou, com o motivo.', emoji: 'aviso' },
		{ id: 'imagem', nome: 'Falha na geração da imagem', descricao: 'Não consegui desenhar o perfil de um afiliado.', emoji: 'imagem' },
		{ id: 'cargo', nome: 'Cargo que não consegui mudar', descricao: 'Não dei ou não tirei o cargo do Discord de um afiliado, com o motivo.', emoji: 'cargo' },
		{ id: 'integracao', nome: 'Problema com o site', descricao: 'O site parou de responder (ou voltou), ou mandou uma venda com dados que não servem.', emoji: 'link' },
		{ id: 'saque', nome: 'Saque de afiliado', descricao: 'Um pedido novo, e quem aprovou, pagou ou rejeitou. A chave Pix nunca aparece aqui.', emoji: 'dinheiro', sempreGuarda: true },
		{ id: 'saque_falha', nome: 'Problema num saque', descricao: 'O site não aceitou uma decisão, os dados não batem ou a mensagem do canal não saiu.', emoji: 'aviso', sempreGuarda: true },
		{ id: 'ajustes', nome: 'Ajustes', descricao: 'Quem ligou, desligou ou mudou as faixas e os saques.', emoji: 'configuracoes' },
	],
	logsNaLista: { curto: 'Registros dos afiliados', automatico: CANAL },
	alteracoes: [{ dados: MODULO_AFILIADOS, campos: { ativo: 'Notificações dos afiliados', niveis: 'Cargos de afiliado', saquesAtivo: 'Saques dos afiliados', saquesCanal: 'Canal dos saques' } }],
	problemas: (guild) => {
		const c = lerConfig(guild.id);
		const dosSaques = c.saquesAtivo ? [...(problemaDoCanalDosSaques(guild) && !c.saquesCanal ? ['falta o canal dos saques: eles estão guardados, mas ninguém vê'] : []), ...erroGuardado(estadoDosSaques().falha, 'Saques do site')] : [];
		if (!c.ativo) return dosSaques;
		return [
			...dosSaques,
			...(canalDosRegistros(guild) ? [] : ['falta um canal só para os registros dele (dá para criar no painel dos Afiliados). Eles mostram quanto cada afiliado ganha']), ...erroGuardado(estadoDoSite().falha, 'Afiliados do site'), ...erroGuardado(c.erroDoCargo, 'Cargos dos afiliados'),
		];
	},
});
