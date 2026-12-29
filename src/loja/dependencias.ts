import type { Guild } from 'discord.js';
import { declararModulo, erroGuardado, soIds, type CanalDeclarado, type CargoDeclarado, type NomeIcone } from '../registro/registro';
import { lerAtualizacoes } from './atualizacoes';
import { definirCanalDasAtualizacoes, definirCargoDasAtualizacoes } from './atualizacoes-painel';
import { lerDivulgacao } from './divulgacao';
import { definirCanalDaDivulgacao, definirCargoDaDivulgacao } from './divulgacao-painel';
import { ID_ATU, ID_DIV, ID_PROD, MODULO_ATUALIZACOES, MODULO_DIVULGACAO } from './ids';
import { MODULO_JOGOS_NO_TEMPO, lerJogosNoTempo } from './jogos-tempo-dados';
import { definirCanalDosPosts, definirCargoDosPosts } from './painel';
import { TIPOS_DE_POST, lerProdutos, type TipoDePost } from './produtos';

const TIPOS: Record<TipoDePost, { nome: string; emoji: NomeIcone; oQue: string }> = {
	outros: { nome: 'Produtos', emoji: 'pacote', oQue: 'cada produto novo da loja' },
	jogos: { nome: 'Jogos', emoji: 'jogo', oQue: 'cada jogo novo da loja' },
	contas: { nome: 'Contas', emoji: 'usuario', oQue: 'cada conta que entra no estoque' },
};

const marcar = (id: string, nome: string, onde: string, c: { cargoId: string | null; canalId: string | null }, emoji: NomeIcone, salvar: (id: string | null) => string): CargoDeclarado => ({
	id,
	nome,
	descricao: `Marcado em ${onde}, para avisar quem quer saber.`,
	emoji,
	vazio: 'ninguém é marcado',
	mencionarEm: { canalId: c.canalId },
	ids: soIds(c.cargoId),
	salvar: ([x]) => salvar(x ?? null),
});

declararModulo({
	id: 'posts',
	nome: 'Posts de produtos',
	emoji: 'sacola',
	ordem: 36,
	funcao: 'produtos',
	abrir: ID_PROD.inicio,
	cargos: (guild) => {
		const c = lerProdutos(guild.id);
		return TIPOS_DE_POST.map((t) => marcar(t, `Cargo marcado nos posts de ${TIPOS[t].nome}`, TIPOS[t].oQue, c[t], TIPOS[t].emoji, (id) => definirCargoDosPosts(guild, t, id)));
	},
	canais: (guild) => {
		const c = lerProdutos(guild.id);
		return TIPOS_DE_POST.map(
			(t): CanalDeclarado => ({
				id: t,
				nome: `Canal dos posts de ${TIPOS[t].nome}`,
				descricao: `Um post para ${TIPOS[t].oQue}.`,
				emoji: TIPOS[t].emoji,
				obrigatorio: c[t].ativo || (t === 'jogos' && lerJogosNoTempo(guild.id).ativo),
				ids: soIds(c[t].canalId),
				salvar: ([id]) => definirCanalDosPosts(guild, t, id ?? null),
			}),
		);
	},
	logs: [
		{ id: 'post', nome: 'Post publicado', descricao: 'Um produto, jogo ou conta postado, com o link.', emoji: 'enviar', desligado: true },
		{ id: 'erro', nome: 'Post que não saiu', descricao: 'O que impediu um post da loja.', emoji: 'aviso' },
		{ id: 'loja', nome: 'Loja conectada ou desconectada', descricao: 'Quem trocou ou tirou a chave da loja (a chave nunca aparece).', emoji: 'chave' },
	],
	alteracoes: [
		{
			dados: 'produtos',
			campos: Object.fromEntries(
				TIPOS_DE_POST.flatMap((t) =>
					Object.entries({ ativo: 'ligado', canalId: 'canal', cargoId: 'cargo marcado', cor: 'cor', corDaCapa: 'cor da capa', textos: 'textos', produtos: 'produtos escolhidos', categoriasDeFora: 'categorias de fora' }).map(([campo, nome]) => [
						`${t}.${campo}`,
						`Posts de ${TIPOS[t].nome}: ${nome}`,
					]),
				),
			),
		},
		{
			dados: MODULO_JOGOS_NO_TEMPO,
			campos: { ativo: 'Postagem automática de jogos', intervaloMin: 'Postagem automática de jogos: intervalo (minutos)', quantidade: 'Postagem automática de jogos: quantos por vez' },
		},
	],
	problemas: (guild: Guild) => {
		const c = lerProdutos(guild.id);
		const tempo = lerJogosNoTempo(guild.id);
		return [
			...TIPOS_DE_POST.flatMap((t) => (c[t].ativo ? erroGuardado(c[t].ultimoErro, `posts de ${TIPOS[t].nome}`) : [])),
			...(tempo.ativo ? erroGuardado(tempo.ultimoErro, 'postagem automática de jogos') : []),
		];
	},
});

declararModulo({
	id: 'divulgacao',
	nome: 'Divulgação',
	emoji: 'foguete',
	ordem: 38,
	funcao: 'produtos',
	abrir: ID_DIV.abrir,
	cargos: (guild) => [marcar('cargo', 'Cargo marcado na divulgação', 'cada divulgação', lerDivulgacao(guild.id), 'foguete', (id) => definirCargoDaDivulgacao(guild, id))],
	canais: (guild) => {
		const c = lerDivulgacao(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal da divulgação',
				descricao: 'A mensagem com todos os produtos da loja, repostada de tempos em tempos.',
				emoji: 'foguete',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDaDivulgacao(guild, id ?? null),
			},
		];
	},
	logs: [
		{ id: 'enviada', nome: 'Divulgação enviada', descricao: 'Quando a mensagem saiu e em que canal.', emoji: 'enviar', desligado: true },
		{ id: 'erro', nome: 'Divulgação que não saiu', descricao: 'O que impediu a divulgação.', emoji: 'aviso' },
	],
	alteracoes: [
		{
			dados: MODULO_DIVULGACAO,
			campos: { ativo: 'Divulgação', canalId: 'Canal da divulgação', cargoId: 'Cargo marcado na divulgação', intervaloHoras: 'Intervalo (horas)', cor: 'Cor', textos: 'Textos', esgotados: 'Mostrar esgotados', tirados: 'Produtos de fora', liberados: 'Produtos liberados' },
		},
	],
	problemas: (guild) => {
		const c = lerDivulgacao(guild.id);
		return c.ativo ? erroGuardado(c.ultimoErro) : [];
	},
});

declararModulo({
	id: 'atualizacoes',
	nome: 'Atualizações do site',
	emoji: 'novidades',
	ordem: 40,
	funcao: 'produtos',
	abrir: ID_ATU.abrir,
	cargos: (guild) => [marcar('cargo', 'Cargo marcado nas atualizações', 'cada atualização do site', lerAtualizacoes(guild.id), 'novidades', (id) => definirCargoDasAtualizacoes(guild, id))],
	canais: (guild) => {
		const c = lerAtualizacoes(guild.id);
		return [
			{
				id: 'canal',
				nome: 'Canal das atualizações',
				curto: 'Atualizações do site',
				principal: 10,
				automatico: { nome: 'atualizações', emoji: '🆕', aceita: ['novidades', 'atualizacoes-do-site'], quemVe: 'todos' },
				descricao: 'O que entra na página Novidades do site aparece aqui.',
				emoji: 'novidades',
				obrigatorio: c.ativo,
				ids: soIds(c.canalId),
				salvar: ([id]) => definirCanalDasAtualizacoes(guild, id ?? null),
			},
		];
	},
	logs: [
		{ id: 'post', nome: 'Atualização publicada', descricao: 'Uma novidade do site postada no canal, com o link.', emoji: 'enviar', desligado: true },
		{ id: 'erro', nome: 'Atualização que não saiu', descricao: 'O que impediu um post das novidades do site.', emoji: 'aviso' },
		{ id: 'tema', nome: 'Tema conectado ou desconectado', descricao: 'Quem trocou ou tirou o token do tema (o token nunca aparece).', emoji: 'chave' },
	],
	alteracoes: [{ dados: MODULO_ATUALIZACOES, campos: { ativo: 'Atualizações do site', canalId: 'Canal das atualizações', cargoId: 'Cargo marcado nas atualizações', cor: 'Cor', banner: 'Banner', animacao: 'Animação', textos: 'Textos' } }],
	problemas: (guild) => {
		const c = lerAtualizacoes(guild.id);
		return c.ativo ? erroGuardado(c.ultimoErro) : [];
	},
});
