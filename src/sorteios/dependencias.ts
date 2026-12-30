import { icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import { declararModulo, erroGuardado, soIds } from '../registro/registro';
import { MODULO_DIARIO, lerDiario } from './diario';
import { definirDoDiario } from './diario-painel';
import { sorteiosPublicados } from './sorteador';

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
		];
	},
	permanentes: sorteiosPublicados,
	logs: [
		{ id: 'enviado', nome: 'Sorteio enviado', descricao: 'O prêmio, o canal, quando termina e quem enviou.', emoji: 'enviar' },
		{ id: 'encerrado', nome: 'Sorteio encerrado', descricao: 'Os ganhadores e quantos participaram.', emoji: 'trofeu' },
		{ id: 'cancelado', nome: 'Sorteio cancelado', descricao: 'Quem cancelou e qual era o prêmio.', emoji: 'proibido' },
		{ id: 'outro', nome: 'Outro ganhador sorteado', descricao: 'Quem pediu e quem ganhou no lugar.', emoji: 'dado' },
		{ id: 'premio', nome: 'Prêmio que não chegou', descricao: 'Quem ganhou e não recebeu o prêmio na DM.', emoji: 'aviso' },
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
			},
		},
	],
	problemas: (guild) => {
		const c = lerDiario(guild.id);
		return c.ativo ? erroGuardado(c.ultimoErro, 'sorteio diário') : [];
	},
});
