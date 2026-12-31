import { listarSorteios } from '../armazenamento';
import { icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { MODULO_DIARIO, lerDiario } from './diario';
import { problema } from './banco';
import { definirDoDiario } from './diario-painel';
import { sorteiosPublicados } from './sorteador';
import { CANAL_DA_APROVACAO, definirCanal, problemaDoCanal } from './validacao-canal';
import { MODULO_VALIDACAO, lerConfig } from './validacao-config';

declararModulo({
	id: 'sorteios',
	nome: 'Sorteios',
	emoji: 'sorteio',
	ordem: 50,
	funcao: 'sorteios',
	abrir: `${ID_PAINEL.ir}:sorteios`,
	cargos: (guild) => [
		{
			id: 'diario',
			nome: 'Quem participa do sorteio diário',
			descricao: 'Só quem tem um destes cargos participa. Nos outros sorteios, os cargos se escolhem ao criar.',
			emoji: 'participar',
			max: 10,
			vazio: 'todo mundo participa',
			ids: lerDiario(guild.id).cargosPermitidos,
			salvar: (ids) => {
				definirDoDiario(guild.id, { cargosPermitidos: ids });
				return ids.length ? `${icone('sucesso')} Só participa quem tem ${ids.map((id) => `<@&${id}>`).join(' ou ')}.` : `${icone('info')} Todo mundo participa do sorteio diário.`;
			},
		},
	],
	canais: (guild) => {
		const c = lerDiario(guild.id);
		return [
			{
				id: 'diario',
				nome: 'Canal do sorteio diário',
				descricao: 'Onde sai o sorteio automático de cada dia. Nos outros sorteios, o canal se escolhe ao criar.',
				emoji: 'sorteio',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => {
					definirDoDiario(guild.id, { canalId: id ?? null });
					return id ? `${icone('sucesso')} O sorteio diário sai em <#${id}>.` : `${icone('info')} Sem canal, o sorteio diário não sai.`;
				},
			},
			{
				id: 'aprovacao',
				nome: 'Canal da aprovação dos ganhadores',
				descricao: 'Onde chegam as provas de quem ganhou, com os botões do administrador principal. Só a administração pode ver.',
				emoji: 'escudo',
				ids: soIds(lerConfig(guild.id).canal),
				automatico: CANAL_DA_APROVACAO,
				problema: lerConfig(guild.id).canal ? problemaDoCanal(guild) : null,
				salvar: ([id]) => definirCanal(guild, id ?? null),
			},
		];
	},
	permanentes: sorteiosPublicados,
	logs: [
		{ id: 'enviado', nome: 'Sorteio enviado', descricao: 'O prêmio, o canal, quando termina e quem enviou.', emoji: 'enviar' },
		{ id: 'encerrado', nome: 'Sorteio encerrado', descricao: 'Os ganhadores e quantos participaram.', emoji: 'trofeu' },
		{ id: 'cancelado', nome: 'Sorteio cancelado', descricao: 'Quem cancelou e qual era o prêmio.', emoji: 'proibido' },
		{ id: 'outro', nome: 'Outro ganhador sorteado', descricao: 'Quem pediu e quem ganhou no lugar.', emoji: 'dado' },
		{ id: 'prova', nome: 'Prova recebida', descricao: 'Quem ganhou, o prêmio e em que tentativa. A imagem fica só no canal da aprovação.', emoji: 'camera' },
		{ id: 'decisao', nome: 'Decisão sobre uma prova', descricao: 'Aprovada, rejeitada, nova prova ou prazo encerrado: quem decidiu e o motivo.', emoji: 'escudo', sempreGuarda: true },
		{ id: 'entregue', nome: 'Prêmio de sorteio entregue', descricao: 'Quem recebeu, o prêmio e quem aprovou. O conteúdo nunca aparece.', emoji: 'presente', sempreGuarda: true },
		{ id: 'premio', nome: 'Prêmio que não chegou', descricao: 'Uma entrega aprovada que falhou, ou uma prova que não chegou ao canal.', emoji: 'aviso' },
		{ id: 'dm', nome: 'Ganhador sem DM', descricao: 'Quem ganhou e não recebeu o meu aviso, e por quê.', emoji: 'aviso' },
		{ id: 'diario_erro', nome: 'Sorteio diário que não saiu', descricao: 'O que impediu o sorteio do dia.', emoji: 'aviso' },
	],
	alteracoes: [
		{
			dados: MODULO_DIARIO,
			campos: {
				ativo: 'Sorteio diário',
				pausado: 'Sorteio diário pausado',
				canalId: 'Canal do sorteio diário',
				cargosPermitidos: 'Quem participa do sorteio diário',
				horario: 'Horário (minutos do dia)',
				vencedores: 'Ganhadores por dia',
				duracao: 'Duração',
				produtos: 'Produtos do sorteio diário',
				titulo: 'Título',
				descricao: 'Descrição',
				mensagemPremio: 'Mensagem do prêmio',
				perguntar: 'Perguntar no fim da rodada',
				requisitos: 'Requisitos do sorteio diário',
				prova: 'Prova do ganhador do sorteio diário',
				doEstoque: 'Entregar do estoque da loja depois de aprovar',
			},
		},
		{
			dados: MODULO_VALIDACAO,
			campos: {
				canal: 'Canal da aprovação dos ganhadores',
				principal: 'Administrador principal dos sorteios',
				prazoHoras: 'Prazo para mandar a prova (horas)',
				reenvio: 'Aceitar outra imagem depois de rejeitar',
				pedido: 'Pedido padrão da prova',
			},
		},
	],
	problemas: (guild) => {
		const c = lerDiario(guild.id);
		return [...(c.ativo ? erroGuardado(c.ultimoErro, 'sorteio diário') : []), ...(problema() && listarSorteios(guild.id).length ? [`o banco da validação de ganhadores não abriu (${problema()}): nenhum prêmio de sorteio sai até ele voltar`] : [])];
	},
});
