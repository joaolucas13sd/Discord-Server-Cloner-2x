import { icone } from '../emojis';
import { MAX_CARGOS_POR_TIPO, definirCargosDaEquipe } from '../membros/equipe';
import { FUNCOES, cargosDaFuncao, cargosDeAdmin, cargosDeSuporte, ehAdministrador, podeMudarCargos, salvarCargosDaFuncao, type Funcao } from '../permissoes';
import { declararModulo, type NomeIcone } from '../registro/registro';

const ICONE_DA_FUNCAO: Record<Funcao, NomeIcone> = {
	anuncios: 'anuncio',
	automaticas: 'agendar',
	dm: 'email',
	sorteios: 'sorteio',
	leiloes: 'martelo',
	tickets: 'ticket',
	estoque: 'estoque',
	produtos: 'sacola',
	pontos: 'moedas',
	emails: 'chave',
	encomendas: 'pedido',
	premios: 'presente',
	premios_pagamentos: 'dinheiro',
	pedidos: 'loja',
	identificacao: 'carrinho',
	restock: 'reestoque',
	posvenda: 'entrega',
	streamings: 'calendario',
	nitro: 'entrega',
	entregues: 'pacote',
	decoracoes: 'aparencia',
	impulsos: 'foguete',
	presentes: 'presente',
	esgotados: 'estoque',
	robux: 'moedas',
	afiliados: 'trofeu',
	saques: 'dinheiro',
	niveis: 'diamante',
	olho: 'olho',
	kiro: 'cerebro',
	auth: 'verificado',
	solicitacoes: 'escudo',
	boas_vindas: 'boas_vindas',
	automacoes: 'automacao',
	configuracoes: 'configuracoes',
	customizar: 'customizar',
	protecao: 'escudo',
};

const SO_ADMINISTRADOR = 'só o dono do servidor e quem tem a permissão **Administrador** mudam isto';

declararModulo({
	id: 'equipe',
	nome: 'Equipe e acesso',
	emoji: 'usuarios',
	ordem: 0,
	funcao: 'configuracoes',
	cargos: (guild) => [
		{
			id: 'admin',
			nome: 'Cargos de Administrador',
			principal: 1,
			descricao: 'Usam todas as funções do bot, menos a Proteção, mesmo sem as permissões do Discord.',
			emoji: 'escudo',
			max: MAX_CARGOS_POR_TIPO,
			vazio: 'só quem tem as permissões do Discord usa o bot',
			ids: cargosDeAdmin(guild.id),
			trancado: ({ member, permissoes }) => (ehAdministrador(member, permissoes) ? null : SO_ADMINISTRADOR),
			salvar: (ids, quem) => definirCargosDaEquipe(guild, 'admin', ids, quem),
		},
		{
			id: 'suporte',
			nome: 'Cargos de Suporte',
			principal: 2,
			descricao: 'Atendem os tickets. A IA aprende o jeito de atender com as respostas de quem tem estes cargos.',
			emoji: 'suporte',
			max: MAX_CARGOS_POR_TIPO,
			vazio: 'ninguém além dos administradores atende',
			ids: cargosDeSuporte(guild.id),
			trancado: ({ member, permissoes }) => (podeMudarCargos(member, permissoes) ? null : 'só quem tem a permissão **Gerenciar cargos** muda estes cargos'),
			salvar: (ids, quem) => definirCargosDaEquipe(guild, 'suporte', ids, quem),
		},
		// Uma por função: função nova em permissoes.ts aparece aqui sozinha
		...(Object.keys(FUNCOES) as Funcao[])
			.filter((f) => !FUNCOES[f].soAdministrador)
			.map((f) => ({
				id: `usa.${f}`,
				nome: `Quem usa ${FUNCOES[f].nome}`,
				curto: f === 'automacoes' ? 'Quem usa as automações' : undefined,
				descricao: `Libera só isto. Quem tem a permissão **${FUNCOES[f].nomeDaPermissao}** já pode usar.`,
				emoji: ICONE_DA_FUNCAO[f],
				max: MAX_CARGOS_POR_TIPO,
				vazio: 'ninguém a mais',
				ids: cargosDaFuncao(guild.id, f),
				trancado: ({ member, permissoes }: { member: Parameters<typeof ehAdministrador>[0]; permissoes: Parameters<typeof ehAdministrador>[1] }) => (ehAdministrador(member, permissoes) ? null : SO_ADMINISTRADOR),
				salvar: (ids: string[]) => {
					salvarCargosDaFuncao(guild.id, f, ids);
					return ids.length ? `${icone('sucesso')} ${ids.map((id) => `<@&${id}>`).join(' ')} ${ids.length > 1 ? 'usam' : 'usa'} ${FUNCOES[f].nome}.` : `${icone('info')} Nenhum cargo a mais usa ${FUNCOES[f].nome}.`;
				},
			})),
	],
	alteracoes: [
		{
			dados: '@servidor',
			campos: {
				cargosAdmin: 'Cargos de Administrador',
				cargosSuporte: 'Cargos de Suporte',
				...Object.fromEntries((Object.keys(FUNCOES) as Funcao[]).map((f) => [`cargosPorFuncao.${f}`, `Quem usa ${FUNCOES[f].nome}`])),
			},
		},
	],
});
