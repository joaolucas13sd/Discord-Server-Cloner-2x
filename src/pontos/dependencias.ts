import { ID_PAINEL } from '../painel/ids';
import { declararModulo, soIds } from '../registro/registro';
import { encurtar } from '../util/ui';
import { lojaDe } from './banco';
import { publicarLoja } from './loja';
import { definirCanalDaLoja, definirCanalDosResgates, definirCargoDaRecompensa, definirCargoExigido } from './painel';
import { problemaDoTopico } from './resgates';

declararModulo({
	id: 'pontos',
	nome: 'Loja de Pontos',
	emoji: 'moedas',
	ordem: 80,
	funcao: 'pontos',
	abrir: `${ID_PAINEL.ir}:pontos`,
	cargos: (guild) =>
		lojaDe(guild.id).recompensas.flatMap((r) => [
			...(r.entrega.tipo === 'cargo'
				? [
						{
							id: `entrega.${r.id}`,
							nome: `Cargo da recompensa "${encurtar(r.nome, 40)}"`,
							descricao: 'O cargo que a pessoa ganha ao resgatar.',
							emoji: 'presente' as const,
							dar: 'como recompensa',
							sempre: true as const,
							obrigatorio: r.ativo,
							ids: soIds(r.entrega.cargoId),
							salvar: ([id]: string[], { member }: { member: { id: string } }) => definirCargoDaRecompensa(guild, r.id, id, member.id),
						},
					]
				: []),
			{
				id: `exige.${r.id}`,
				nome: `Quem resgata "${encurtar(r.nome, 40)}"`,
				descricao: 'Só quem tem este cargo resgata.',
				emoji: 'cadeado' as const,
				vazio: 'todo mundo resgata',
				ids: soIds(r.regras.cargoExigido),
				salvar: ([id]: string[], { member }: { member: { id: string } }) => definirCargoExigido(guild, r.id, id ?? null, member.id),
			},
		]),
	canais: (guild) => {
		const loja = lojaDe(guild.id);
		const manual = loja.recompensas.some((r) => r.ativo && r.modo === 'manual');
		return [
			{
				id: 'loja',
				nome: 'Canal da Loja de Pontos',
				descricao: 'Onde fica a loja. Trocar aqui leva a loja para o canal novo.',
				emoji: 'moedas',
				obrigatorio: !!loja.mensagem,
				ids: soIds(loja.canalId),
				salvar: ([id], { member }) => definirCanalDaLoja(guild, id ?? null, member.id),
			},
			{
				id: 'resgates',
				nome: 'Canal dos atendimentos',
				curto: 'Atendimento dos resgates',
				descricao: 'Onde abrem os tópicos privados dos resgates que a equipe entrega à mão.',
				emoji: 'suporte',
				precisa: ['ViewChannel', 'CreatePrivateThreads', 'SendMessagesInThreads'],
				vazio: 'o canal da loja',
				ids: soIds(loja.canalResgatesId),
				problema: loja.mensagem && manual ? problemaDoTopico(guild) : null,
				salvar: ([id], { member }) => definirCanalDosResgates(guild, id ?? null, member.id),
			},
		];
	},
	permanentes: {
		listar(guild) {
			const { mensagem: m } = lojaDe(guild.id);
			return m ? [{ chave: 'loja', nome: 'Loja de Pontos', tipo: 'painel', canalId: m.canalId, mensagemId: m.mensagemId }] : [];
		},
		async refazer(guild) {
			if (!lojaDe(guild.id).canalId) return null;
			const r = await publicarLoja(guild);
			return r.ok ? lojaDe(guild.id).mensagem : { erro: r.erro };
		},
	},
	logs: [
		{ id: 'pedido', nome: 'Resgate pedido', descricao: 'Quem resgatou, a recompensa e quantos pontos custou.', emoji: 'presente' },
		{ id: 'resgate', nome: 'Resgate aprovado, entregue ou recusado', descricao: 'Quem da equipe decidiu e de quem era.', emoji: 'check' },
		{ id: 'ajuste', nome: 'Pontos ajustados', descricao: 'Quem deu ou tirou pontos, de quem, quanto e por quê.', emoji: 'moedas' },
		{ id: 'recompensas', nome: 'Recompensas mudadas', descricao: 'Recompensas criadas, editadas, ligadas, desligadas ou excluídas.', emoji: 'trofeu' },
		{ id: 'config', nome: 'Configuração da loja', descricao: 'Canal, textos, publicação e o resto da configuração dos pontos.', emoji: 'configuracoes' },
		{ id: 'consulta', nome: 'Pedido consultado', descricao: 'Quem consultou os pontos de um pedido.', emoji: 'olho', desligado: true },
	],
});
