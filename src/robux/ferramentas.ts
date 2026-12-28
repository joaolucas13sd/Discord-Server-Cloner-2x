import type { Guild } from 'discord.js';
import { icone } from '../emojis';
import { declararFerramentas } from '../kiro/registro';
import { escrito } from '../logs/registrar';
import { escreverData } from '../util/tempo';
import { listaCurta, plural, segundos } from '../util/texto';
import { botao, emCodigo, maiuscula } from '../util/ui';
import { problema } from './banco';
import { contasDa, type Compra } from './compras';
import { contar, daPessoa, eventosRecebidos, listar, procurar, totais, totalDe, type Filtro } from './consultas';
import { DIA, lerConfig } from './dados';
import { ID_RBX } from './ids';
import { dinheiro, nomeDoRoblox, pedidoDa, robuxDa } from './mensagem';
import { problemasDoRobux, siteBem } from './painel';
import { situacaoDoSite } from './site';
import { ENTREGAS, PAGAMENTOS, avisoNoCanal, daCompra, daConta, daLista, entregaDa, motivoDa, resumoDasContas } from './telas';

/** O que o Kiro conta das compras de Robux. O nome e o Discord do cliente nunca vão para a IA. */

const parada = ({ id }: Guild) => (problema() ? 'o banco das compras de Robux não abriu' : lerConfig(id).desde === null ? 'as Compras de Robux ainda não foram ligadas' : null);

/** Uma compra em texto simples, para a IA. O pagamento e a entrega vão separados. */
function paraAIa(c: Compra): string {
	const contas = contasDa(c);
	const quais = listaCurta(contas.map(nomeDoRoblox), 10);
	return [`Pedido ${pedidoDa(c)}`, contas.length > 1 ? `${contas.length} contas: ${quais}` : quais, resumoDasContas(contas).robux, dinheiro(totalDe(c, contas), c.moeda), `pagamento ${PAGAMENTOS[c.pagamento].nome}`, `entrega: ${entregaDa(contas)}`, `aprovada em ${escreverData(c.aprovado, 'dataEHora')}`].filter(Boolean).join('; ');
}
/** "a compra #ROBLOX-0012, de 1.000 Robux para @lorena" */
function comoChamo(c: Compra): string {
	const { naTela, robux } = resumoDasContas(contasDa(c));
	return `${emCodigo(pedidoDa(c), 70)}${robux ? `, de ${escrito(robux, 80)}` : ''} para ${naTela}`;
}
const abrir = (c: Compra) => botao(`${ID_RBX.ver}:${c.id}`, 'Abrir a compra', { emoji: icone('moedas') });

const POR_FILTRO: Record<string, Filtro> = { 'esperando a entrega': 'entregar', entregues: 'entregues', 'reembolsadas ou canceladas': 'devolvidas' };
const NA_LISTA = 10;

declararFerramentas(
	'Compras de Robux',
	{
		id: 'minhas_compras_de_robux',
		nome: 'Minhas compras de Robux',
		paraQue: 'as compras de Robux da própria pessoa: quantos comprou, para qual conta do Roblox e se já foram entregues',
		emoji: 'moedas',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		pessoal: true,
		pistas: /\b(?:meus?|minhas?|comprei|cade|recebi)\b.*\brobux\b|\brobux\b.*\b(?:comprei|nao cheg\w+|nao recebi|nao cai\w+)\b/,
		parada,
		executar({ guild, member }) {
			// Só pelo Discord de quem pede: nada do que se escreve na conversa muda isso
			const { itens, total } = daPessoa(guild.id, member.id, NA_LISTA);
			if (!total) return { resposta: 'Não achei nenhuma compra de Robux ligada ao seu Discord. Se você comprou, confira se entrou no site com este Discord, ou abra um ticket para a equipe ver.', registro: 'nenhuma compra' };
			const vistas = itens.map((c) => ({ c, contas: contasDa(c) }));
			const esperam = vistas.filter(({ c, contas }) => c.pagamento === 'aprovado' && contas.some((x) => x.entrega === 'aguardando' || x.entrega === 'em_entrega')).length;
			const [{ c: nova, contas: dela }] = vistas;
			const situacao = nova.pagamento === 'aprovado' ? entregaDa(dela) : `pagamento ${PAGAMENTOS[nova.pagamento].nome}`;
			const resposta = total === 1 ? `A sua compra ${comoChamo(nova)}: ${situacao}.` : `Você tem ${plural(total, 'compra', 'compras')} de Robux. ${esperam ? `${plural(esperam, 'ainda espera', 'ainda esperam')} a entrega.` : 'Nenhuma das mais novas espera a entrega.'}`;
			const linhas = vistas.flatMap(({ c, contas }) => [
				[`${icone(PAGAMENTOS[c.pagamento].icone)} ${emCodigo(pedidoDa(c), 70)}`, dinheiro(totalDe(c, contas), c.moeda), `<t:${segundos(c.aprovado)}:d>`, c.pagamento === 'aprovado' ? null : `pagamento ${PAGAMENTOS[c.pagamento].nome}`].filter(Boolean).join(' · '),
				...contas.slice(0, 10).map((x) => `-# ${icone(ENTREGAS[x.entrega].icone)} ${[emCodigo(nomeDoRoblox(x), 45), robuxDa(x) && escrito(robuxDa(x), 60), ENTREGAS[x.entrega].nome].filter(Boolean).join(' · ')}`),
				...(contas.length > 10 ? [`-# e mais ${plural(contas.length - 10, 'conta', 'contas')}`] : []),
			]);
			return {
				resposta,
				dados: [resposta, ...itens.map(paraAIa)].join('\n'),
				blocos: [[...linhas, ...(total > itens.length ? [`-# e mais ${total - itens.length} mais antigas`] : [])].join('\n')],
				registro: `${plural(total, 'compra mostrada', 'compras mostradas')} à própria pessoa`,
			};
		},
	},
	{
		id: 'compras_de_robux',
		nome: 'Compras de Robux',
		paraQue: 'para administradores: as compras de Robux do site, por pedido, conta do Roblox ou situação: quantidades, valores, pagamento e entrega',
		emoji: 'moedas',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'robux',
		reservada: true,
		parametros: [
			{ nome: 'busca', oQue: 'o número (ROBLOX-0001) ou o ID do pedido, o usuário ou User ID do Roblox, ou o Discord ID', max: 80 },
			{ nome: 'filtro', oQue: 'só se a pessoa pedir', opcoes: Object.keys(POR_FILTRO) },
			{ nome: 'dias', oQue: 'os últimos dias dos totais; sem isto, 30', tipo: 'numero', max: 4 },
		],
		pistas: /^(?!.*\b(?:falh|err[oa]|problem|minhas?|meus?)).*\b(?:compras?|vendas?|pedidos?) de robux\b/,
		parada,
		executar({ guild }, { busca, filtro, dias }) {
			const qual = filtro ? POR_FILTRO[filtro] : 'todas';
			const achadas = busca ? procurar(guild.id, busca, qual) : listar(guild.id, qual, 0, NA_LISTA).itens;
			if (busca && achadas.length === 1) {
				const [c] = achadas;
				const contas = contasDa(c);
				return {
					resposta: `A compra ${comoChamo(c)}: pagamento ${PAGAMENTOS[c.pagamento].nome}, ${entregaDa(contas)}.`,
					dados: [paraAIa(c), ...contas.slice(0, 15).map((x) => `Conta ${x.n}: ${nomeDoRoblox(x)}; ${ENTREGAS[x.entrega].nome}; mensagem no canal: ${{ enviado: 'enviada', esperando: 'na fila', falhou: 'não saiu', sem_aviso: 'não era para sair' }[x.aviso]}`)].join('\n'),
					blocos: [daCompra(c, contas), contas.slice(0, 8).map((x) => daConta(x, c.moeda, contas.length > 1)).join('\n')],
					botoes: [abrir(c)],
					registro: `a compra ${pedidoDa(c)}`,
				};
			}
			const total = busca ? achadas.length : listar(guild.id, qual, 0, 0).total;
			const quais = `${plural(total, 'compra', 'compras')} de Robux${filtro ? ` (${filtro})` : ''}${busca ? ' com essa busca' : ''}`;
			const periodo = Math.min(3650, Math.max(1, Number(dias) || 30));
			const somas = busca || filtro ? [] : totais(guild.id, Date.now() - periodo * DIA);
			const { entregar } = contar(guild.id);
			const resposta = busca || filtro
				? `${total ? quais : `Nenhuma ${quais.replace(/^0 compras/, 'compra')}`}.`
				: `${periodo === 1 ? 'No último dia' : `Nos últimos ${periodo} dias`}: ${somas.map((t) => `${plural(t.compras, 'compra', 'compras')} de Robux, ${t.robux.toLocaleString('pt-BR')} Robux, ${dinheiro(t.valor, t.moeda)}`).join('; ') || 'nenhuma compra de Robux'}. ${entregar ? `${plural(entregar, 'espera', 'esperam')} a entrega.` : 'Nenhuma espera a entrega.'}`;
			const mostro = achadas.slice(0, NA_LISTA);
			return {
				resposta,
				dados: [resposta, ...(mostro.length ? ['As mais novas:', ...mostro.map(paraAIa)] : [])].join('\n'),
				blocos: mostro.length ? [[...mostro.map(daLista), ...(total > mostro.length ? [`-# e mais ${(total - mostro.length).toLocaleString('pt-BR')}`] : [])].join('\n')] : [],
				botoes: mostro.length ? [botao(`${ID_RBX.compras}:${qual}:0`, 'Abrir a lista', { emoji: icone('moedas') })] : [],
				registro: resposta,
			};
		},
	},
	{
		id: 'falhas_das_compras_de_robux',
		nome: 'Falhas das compras de Robux',
		paraQue: 'para administradores: o que não funcionou nas compras de Robux: mensagens que não saíram no canal, avisos do site recusados e problemas de conexão',
		emoji: 'aviso',
		categoria: 'consulta',
		nivel: 2,
		funcao: 'robux',
		reservada: true,
		pistas: /\b(?:falhas?|falhou|falharam|erros?|problemas?)\b.*\brobux\b/,
		parada: ({ id }) => (lerConfig(id).desde === null ? 'as Compras de Robux ainda não foram ligadas' : null),
		executar({ guild }) {
			const problemas = [...problemasDoRobux(guild), ...(siteBem(guild.id) ? [] : [`site: ${situacaoDoSite(guild.id).texto}`])];
			const comFalha = problema() ? { itens: [], total: 0 } : listar(guild.id, 'falhas', 0, 8);
			const recusados = problema() ? { itens: [], total: 0 } : eventosRecebidos(guild.id, 0, { so: 'recusada', quantos: 5 });
			const resposta = [
				comFalha.total || recusados.total || problemas.length ? null : 'Nenhuma falha nas compras de Robux.',
				comFalha.total ? `${plural(comFalha.total, 'compra está', 'compras estão')} com mensagem que não saiu.` : null,
				recusados.total ? `Recusei ${plural(recusados.total, 'aviso', 'avisos')} do site.` : null,
				problemas.length ? `${plural(problemas.length, 'coisa precisa', 'coisas precisam')} de atenção.` : null,
				lerConfig(guild.id).ativo ? null : 'As mensagens das compras estão desligadas.',
			].filter(Boolean).join(' ');
			const dasCompras = comFalha.itens.flatMap((c) => contasDa(c).filter((x) => x.erro).slice(0, 3).map((x) => ({ c, x })));
			const doSite = recusados.itens.map((e) => ({ e, motivo: motivoDa(e) ?? 'sem motivo' }));
			return {
				resposta,
				dados: [resposta, ...problemas.map((p) => `Atenção: ${p}`), ...dasCompras.map(({ c, x }) => `Pedido ${pedidoDa(c)}, ${nomeDoRoblox(x)}: ${x.aviso === 'falhou' ? 'a mensagem não saiu' : 'a mensagem espera'}, ${x.erro}`), ...doSite.map(({ e, motivo }) => `Aviso recusado${e.compra ? ` do pedido ${e.compra}` : ''}, em ${escreverData(e.em, 'dataEHora')}: ${motivo}`)].join('\n'),
				blocos: [
					problemas.map((p) => `${icone('aviso')} ${maiuscula(p)}.`),
					dasCompras.map(({ c, x }) => `${icone('moedas')} ${emCodigo(pedidoDa(c), 70)} · ${emCodigo(nomeDoRoblox(x), 45)}\n-# ${maiuscula(avisoNoCanal(x))}`),
					doSite.map(({ e, motivo }) => `${icone('link')} Aviso recusado${e.compra ? ` do pedido ${emCodigo(e.compra, 60)}` : ''} · <t:${segundos(e.em)}:R>\n-# ${maiuscula(escrito(motivo, 100))}`),
				].filter((b) => b.length).map((b) => b.join('\n')),
				botoes: comFalha.total ? [botao(`${ID_RBX.compras}:falhas:0`, 'Ver as compras', { emoji: icone('moedas') })] : [],
				registro: resposta,
			};
		},
	},
);
