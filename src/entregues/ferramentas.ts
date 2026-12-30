import type { Guild } from 'discord.js';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { escrito } from '../logs/registrar';
import { escreverData } from '../util/tempo';
import { plural, segundos } from '../util/texto';
import { botao, emCodigo } from '../util/ui';
import { problema } from './banco';
import { ID_ENT } from './ids';
import { clienteDe, contaDe, dinheiro } from './mensagens';
import { linkDaMensagem } from './motor';
import { CATEGORIAS, NOME_DA_ORIGEM, PRODUTOS } from './produtos';
import { contar, daPessoa, listar, passosDo, procurar, type Entrega, type Filtro } from './registro';

/** O que o Kiro conta das entregas. Ele só consulta: confirmar continua no botão Produto Entregue. O cliente nunca vai para a IA. */

const parada = (_: Guild) => (problema() ? 'o registro das entregas não abriu' : null);
const PUBLICACAO: Record<Entrega['publicacao'], string> = { nao: 'sem publicação', falta: 'esperando para publicar', publicada: 'publicada', falhou: 'a publicação falhou', apagada: 'publicação apagada' };

export const paraAIa = (e: Entrega): string =>
	[`${PRODUTOS[e.categoria].nome}, pedido ${e.pedido}`, e.produto, contaDe(e.dados.roblox) && `conta do Roblox ${contaDe(e.dados.roblox)}`, dinheiro(e), `origem: ${NOME_DA_ORIGEM[e.origem]}`, e.situacao === 'desfeita' ? 'registro desfeito' : `entregue em ${escreverData(e.em, 'dataEHora')}`, PUBLICACAO[e.publicacao], e.erro && `motivo: ${e.erro}`].filter(Boolean).join('; ');
const naTela = (e: Entrega, comCliente: boolean): string => {
	const link = linkDaMensagem(e);
	return `${icone(PRODUTOS[e.categoria].icone)} ${[emCodigo(`#${e.pedido}`, 60), escrito(e.produto, 80), comCliente && clienteDe(e), `<t:${segundos(e.em)}:d>`, comCliente && e.quem && `por <@${e.quem}>`, comCliente && link].filter(Boolean).join(' · ')}`;
};

const POR_PRODUTO: Record<string, Filtro> = { ...Object.fromEntries(CATEGORIAS.map((c) => [PRODUTOS[c].nome.toLowerCase(), c])), 'com falha': 'falhas', 'sem publicação': 'naoPublicadas' };
const NA_LISTA = 8;

declararFerramentas(
	'Central de entregas',
	{
		id: 'minhas_entregas_recebidas',
		nome: 'Entregas que recebi',
		paraQue: 'os pedidos da própria pessoa que a equipe já entregou: Robux, Gamepass, Roleta, Raspadinha, Impulsos Discord, Nitro e Decoração de Perfil',
		emoji: 'pacote',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		pessoal: true,
		pistas: /\b(?:meus?|minhas?)\b.*\b(?:entregues?|entregas?)\b/,
		parada,
		executar({ guild, member }) {
			// Só pelo Discord de quem pede: nada do que se escreve na conversa muda isso
			const itens = daPessoa(guild.id, member.id, NA_LISTA);
			const resposta = itens.length ? `A equipe já entregou ${plural(itens.length, 'pedido seu', 'pedidos seus')}${itens.length === NA_LISTA ? ', ou mais' : ''}.` : 'Não achei nenhuma entrega registrada no seu Discord. Se você espera um pedido, veja o seu ticket ou o canal do pedido.';
			return { resposta, dados: [resposta, ...itens.map(paraAIa)].join('\n'), blocos: itens.length ? [itens.map((e) => naTela(e, false)).join('\n')] : [], registro: resposta };
		},
	},
	{
		id: 'entregas_da_equipe',
		nome: 'Entregas da equipe',
		paraQue: 'para administradores: o que a equipe entregou, por pedido, conta do Roblox, cliente ou produto: quem entregou, quando, a publicação e as falhas',
		emoji: 'pacote',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'entregues',
		reservada: true,
		parametros: [
			{ nome: 'busca', oQue: 'o número do pedido, a conta do Roblox, o usuário ou o ID do Discord', max: 80 },
			{ nome: 'filtro', oQue: 'só se a pessoa pedir', opcoes: Object.keys(POR_PRODUTO) },
		],
		pistas: /^(?!.*\b(?:minhas?|meus?)).*\b(?:entregas (?:da equipe|feitas|publicadas)|quem entregou|central de entregas)\b/,
		parada,
		executar({ guild }, { busca, filtro }) {
			const qual = filtro ? POR_PRODUTO[filtro] : 'todas';
			const { itens, total } = busca ? { itens: procurar(guild.id, busca), total: null } : listar(guild.id, qual, 0, null, NA_LISTA);
			const n = contar(guild.id);
			const quantas = total ?? itens.length;
			const resposta = busca || filtro
				? quantas ? `${plural(quantas, 'entrega', 'entregas')}${filtro ? ` (${filtro})` : ''}${busca ? ' com essa busca' : ''}.` : 'Nenhuma entrega assim.'
				: `${plural(n.entregues, 'entrega registrada', 'entregas registradas')}, ${n.publicadas.toLocaleString('pt-BR')} publicadas${n.falhas ? ` e ${plural(n.falhas, 'com falha', 'com falha')}` : ''}.`;
			const uma = itens.length === 1 ? itens[0] : null;
			return {
				resposta,
				dados: [resposta, ...itens.map(paraAIa), ...(uma ? passosDo(guild.id, uma.pedido, 10).map((p) => `${escreverData(p.em, 'dataEHora')}: ${p.texto}`) : [])].join('\n'),
				blocos: itens.length ? [itens.map((e) => naTela(e, true)).join('\n')] : [],
				botoes: [uma ? botao(`${ID_ENT.entrega}:${uma.chave}`, 'Abrir a entrega', { emoji: icone('pacote') }) : botao(`${ID_ENT.lista}:${qual}:0`, 'Ver as entregas', { emoji: icone('historico') })],
				registro: resposta,
			};
		},
	},
);
