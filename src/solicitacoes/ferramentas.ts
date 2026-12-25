import type { Guild } from 'discord.js';
import { podeVer } from '../clientes/consulta';
import { icone } from '../emojis';
import type { CompraNaLista } from '../identificacao/dados';
import { minhasCompras } from '../identificacao/ferramentas';
import { preco } from '../identificacao/pedido';
import { declararFerramentas } from '../kiro/registro';
import { ErroDaFerramenta, FaltaSaber, type Resultado } from '../kiro/tipos';
import { lojaConfigurada } from '../loja/ereemby';
import { oUnico, procurarNaLista } from '../util/busca';
import { escreverData } from '../util/tempo';
import { listaCurta, plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { diasCorridos, prazosProprios, termosDaAnalise } from './analise';
import { abrirCompra, comprasDoCliente, concluir, fatosDaCompra } from './caso';
import { NOME_DO_RESULTADO, NOME_DO_TIPO, acharCaso, podeCuidar, termosEmUso, terminou, verCasos, type Caso } from './dados';
import { ICONE_DA_ETAPA, ICONE_DO_TIPO, nomeDaCompra, nomeDaEtapa } from './mensagens';

/** O que o Kiro diz sobre garantia e reembolso: os fatos da compra e o que está escrito nos termos. Quem decide é a equipe. */

const semTermos = (guild: Guild) => (termosEmUso(guild.id) ? null : 'os termos da loja ainda não foram lidos (Configurações → Reembolsos e garantias → Termos)');
const semLoja = () => (lojaConfigurada() ? null : 'a loja não está conectada');
const daEquipe = (m: Parameters<typeof podeCuidar>[0]) => podeCuidar(m, 'reembolso') || podeCuidar(m, 'garantia');

/** Uma compra só: a que foi dita, ou a única que há. */
function qualCompra(todas: readonly CompraNaLista[], produto: string | undefined, deQuem: string): CompraNaLista {
	const achadas = produto ? procurarNaLista(todas, produto, (c) => [c.nome, [c.numero, c.pedido].filter(Boolean).join(' ')]) : todas;
	if (!achadas.length) throw new ErroDaFerramenta(`não achei uma compra ${deQuem} com "${trecho(produto!, 60)}"`);
	const certa = produto ? oUnico(achadas, produto, (c) => c.nome) : achadas.length === 1 ? achadas[0] : null;
	if (certa) return certa;
	throw new FaltaSaber('produto', `De qual compra? ${listaCurta([...new Set(achadas.map((c) => `**${trecho(c.nome, 60)}**`))], 6)}`);
}

/** As datas, o anúncio e as regras que falam do assunto. Nenhuma conclusão: a decisão precisa da análise no ticket. */
async function sobreACompra(guild: Guild, compra: CompraNaLista, donoId: string): Promise<Resultado> {
	const s = await abrirCompra(guild, compra, donoId);
	if (!s) throw new ErroDaFerramenta('não consegui abrir essa compra na loja agora');
	const f = await fatosDaCompra(s);
	const agora = Date.now();
	const termos = termosEmUso(guild.id);
	const regras = termos ? termosDaAnalise(termos) : '';
	const prazos = [...new Set(prazosProprios(regras, f))];
	const desde = f.entregueEm ?? f.compradoEm;
	const passou = diasCorridos(desde, agora);
	const caso = verCasos(guild.id).filter((c) => c.clienteId === donoId && c.compra?.pedido === compra.pedido && c.compra.nome === compra.nome).at(-1);
	const entrega = f.entregueEm ? `entregue em ${escreverData(f.entregueEm)}, há ${plural(passou, 'dia', 'dias')}` : f.entrega === 'entregue' ? 'entregue, sem a data registrada' : 'ainda não consta como entregue';
	return {
		resposta: `**${trecho(f.produto, 90)}**: comprado em ${escreverData(f.compradoEm)} e ${entrega}. Quem decide sobre garantia e reembolso é a equipe, no ticket.`,
		dados: [
			`Produto: ${f.produto} · Categoria: ${f.categoria ?? 'não informada'}`,
			`Comprado em ${escreverData(f.compradoEm)} (há ${diasCorridos(f.compradoEm, agora)} dias corridos) · ${entrega}`,
			prazos.length ? `Prazo escrito para este produto: ${prazos.join(' ou ')} dias. Já se passaram ${passou}.` : 'Não achei um prazo escrito só para este produto: valem as regras gerais dos termos.',
			`Anúncio, sobre garantia: ${f.anuncio ? f.anuncio.slice(0, 700) : f.anuncio === null ? 'produto não encontrado no catálogo' : 'não fala'}`,
			caso ? `Já existe a solicitação #${caso.numero} (${NOME_DO_TIPO[caso.tipo]}): ${nomeDaEtapa(caso)}` : 'Nenhuma solicitação aberta para esta compra.',
			`Regras da loja sobre o assunto:\n${regras.slice(0, 2200) || 'não disponíveis agora'}`,
			'Não diga que está aprovado nem negado: quem decide é a equipe, no ticket.',
		].join('\n'),
		blocos: [
			[
				`${icone('carrinho')} **${trecho(f.produto, 100)}** · ${preco(s.valor)}`,
				`${icone('calendario')} **Comprado em:** ${escreverData(f.compradoEm)}`,
				`${icone('entrega')} **Entrega:** ${entrega}`,
				...(prazos.length ? [`${icone('escudo')} **Prazo escrito para este produto:** ${prazos.join(' ou ')} dias (já se passaram ${passou})`] : []),
				...(caso ? [`${icone(ICONE_DA_ETAPA[caso.etapa])} **Solicitação #${caso.numero}:** ${nomeDaEtapa(caso)}`] : []),
			].join('\n'),
		],
		registro: `compra de ${escreverData(f.compradoEm)}, ${entrega}`,
	};
}

const linhaDoCaso = (c: Readonly<Caso>, comCliente: boolean) =>
	`${icone(ICONE_DO_TIPO[c.tipo])} **#${c.numero}** · ${NOME_DO_TIPO[c.tipo]} · ${trecho(nomeDaCompra(c), 70)}${comCliente ? ` · <@${c.clienteId}>` : ''}\n-# ${icone(ICONE_DA_ETAPA[c.etapa])} ${nomeDaEtapa(c)}${c.etapa === 'recusada' && c.observacao ? `: ${trecho(c.observacao, 200)}` : ''} · <t:${segundos(c.mudouEm)}:R>`;
const dadosDoCaso = (c: Readonly<Caso>) => `#${c.numero}, ${NOME_DO_TIPO[c.tipo]}, ${nomeDaCompra(c)}: ${nomeDaEtapa(c)}, aberta em ${escreverData(c.criadoEm)}`;

function oCaso(guild: Guild, numero: string): Readonly<Caso> {
	const c = acharCaso(guild.id, Number(numero));
	if (!c) throw new ErroDaFerramenta(`não há uma solicitação #${numero}`);
	if (terminou(c)) throw new ErroDaFerramenta(`a solicitação #${numero} já terminou: ${nomeDaEtapa(c).toLowerCase()}`);
	return c;
}

declararFerramentas(
	'Garantia e reembolso',
	{
		id: 'termos_da_loja',
		nome: 'Termos da loja',
		paraQue: 'o que está escrito nos termos e regras da loja: garantia, reembolso, prazos, entrega, pagamento, cashback',
		emoji: 'regras',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		parametros: [{ nome: 'busca', oQue: 'o assunto', max: 80 }],
		pistas: /\btermos?\b|\bregras? da loja\b|\bpolitica\b/,
		parada: semTermos,
		executar({ guild }, { busca }) {
			const { secoes } = termosEmUso(guild.id)!;
			const achadas = busca ? procurarNaLista(secoes, busca, (s) => [s.titulo, s.texto]) : [];
			// Os assuntos, sem os números da página e sem o título dela
			const assuntos = secoes.map((s) => s.titulo.replace(/^\d+[.)]?\s+/, '')).filter((t) => !/^termos\b/i.test(t));
			if (!achadas.length) return { resposta: `Os termos da loja falam de: ${listaCurta(assuntos, 20)}. Sobre qual assunto você quer saber?`, registro: 'lista dos assuntos' };
			const [primeira] = achadas;
			return {
				resposta: `Os termos da loja, em "${trecho(primeira.titulo, 80)}":`,
				dados: achadas.slice(0, 3).map((s) => `## ${s.titulo}\n${s.texto.slice(0, 1400)}`).join('\n\n'),
				blocos: [`> ${trecho(primeira.texto, 900).replace(/\n+/g, '\n> ')}`],
				registro: `seção "${trecho(primeira.titulo, 60)}"`,
			};
		},
	},
	{
		id: 'garantia_e_reembolso',
		nome: 'Garantia e reembolso da minha compra',
		paraQue: 'para uma compra da própria pessoa: datas, prazo escrito para o produto e as regras de garantia e reembolso',
		emoji: 'escudo',
		categoria: 'consulta',
		nivel: 4,
		pessoal: true,
		parametros: [{ nome: 'produto', oQue: 'a compra, se a pessoa disser', max: 80 }],
		parada: semLoja,
		andamento: 'Conferindo a sua compra e os termos',
		executar: async ({ guild, member, lugar }, { produto }) => sobreACompra(guild, qualCompra(await minhasCompras(member, lugar), produto, 'sua'), member.id),
	},
	{
		id: 'minhas_solicitacoes',
		nome: 'Minhas solicitações',
		paraQue: 'os pedidos de reembolso e de garantia que a própria pessoa fez e em que pé estão',
		emoji: 'escudo',
		categoria: 'consulta',
		nivel: 5,
		noTicket: 'assunto',
		pessoal: true,
		pistas: /\bmeus? (?:reembolsos?|solicitacoes)\b|\bminhas? (?:garantias?|solicitacoes|solicitacao)\b/,
		executar({ guild, member }) {
			const meus = verCasos(guild.id).filter((c) => c.clienteId === member.id).slice(-8).reverse();
			if (!meus.length) return { resposta: 'Você não tem nenhum pedido de reembolso nem de garantia. Para pedir, é só abrir um ticket.', registro: 'nenhuma' };
			const abertos = meus.filter((c) => !terminou(c)).length;
			return { resposta: `Você tem ${plural(meus.length, 'solicitação', 'solicitações')}${abertos ? `, ${abertos} em andamento` : ', todas encerradas'}.`, dados: meus.map(dadosDoCaso).join('\n'), blocos: [meus.map((c) => linhaDoCaso(c, false)).join('\n')], registro: plural(meus.length, 'solicitação', 'solicitações') };
		},
	},
	{
		id: 'conferir_garantia',
		nome: 'Conferir a garantia de um cliente',
		paraQue: 'para a equipe: datas, prazo e regras de garantia e reembolso para a compra de um cliente',
		emoji: 'escudo',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		parametros: [
			{ nome: 'pessoa', oQue: 'o cliente: @menção, ID ou nome no servidor', obrigatorio: true, pergunta: 'De qual cliente? Marque com @ ou mande o Discord ID.', tipo: 'pessoa' },
			{ nome: 'produto', oQue: 'a compra', max: 80 },
		],
		parada: semLoja,
		recusa: ({ member, lugar }, { pessoa }) => (daEquipe(member) || podeVer(member, pessoa, lugar.canalId) ? null : 'só quem cuida de reembolsos e garantias, ou quem atende o ticket deste cliente, confere isso'),
		andamento: 'Conferindo a compra e os termos',
		async executar({ guild }, { pessoa, produto }) {
			const r = await comprasDoCliente(guild, null, pessoa);
			if (!('compras' in r)) throw new ErroDaFerramenta('confirmar' in r || r.nenhuma ? 'não achei uma compra ligada ao Discord desse cliente' : r.falha);
			return sobreACompra(guild, qualCompra(r.compras, produto, 'desse cliente'), pessoa);
		},
	},
	{
		id: 'solicitacoes_abertas',
		nome: 'Reembolsos e garantias em aberto',
		paraQue: 'para a equipe: as solicitações de reembolso e de garantia que ainda não terminaram',
		emoji: 'escudo',
		categoria: 'consulta',
		nivel: 3,
		reservada: true,
		pistas: /\b(?:reembolsos?|garantias?|solicitacoes)\b.*\b(?:abert[ao]s?|pendentes?)\b/,
		recusa: ({ member }) => (daEquipe(member) ? null : 'só quem cuida de reembolsos e garantias vê as solicitações'),
		executar({ guild, member }) {
			const abertas = verCasos(guild.id).filter((c) => !terminou(c) && podeCuidar(member, c.tipo));
			// As que esperam a equipe primeiro
			const ordem = [...abertas].sort((a, b) => Number(b.etapa === 'equipe') - Number(a.etapa === 'equipe') || a.criadoEm - b.criadoEm);
			const daVez = abertas.filter((c) => c.etapa === 'equipe').length;
			const resposta = abertas.length ? `${plural(abertas.length, 'solicitação em aberto', 'solicitações em aberto')}: ${daVez} esperando a equipe.` : 'Nenhuma solicitação em aberto.';
			return { resposta, dados: [resposta, ...ordem.slice(0, 12).map(dadosDoCaso)].join('\n'), blocos: ordem.length ? [ordem.slice(0, 10).map((c) => linhaDoCaso(c, true)).join('\n')] : [], registro: resposta };
		},
	},
	{
		id: 'decidir_solicitacao',
		nome: 'Decidir um reembolso ou garantia',
		paraQue: 'para administradores: marca uma solicitação como concluída (o reembolso já foi pago ou a troca já foi feita) ou recusada. Não paga nada',
		emoji: 'dinheiro',
		categoria: 'critica',
		nivel: 2,
		parametros: [
			{ nome: 'solicitacao', oQue: 'o número dela', obrigatorio: true, pergunta: 'Qual é o número da solicitação?', tipo: 'numero' },
			{ nome: 'decisao', oQue: 'o que decidir', obrigatorio: true, pergunta: 'Você quer concluir ou recusar?', opcoes: ['concluir', 'recusar'] },
			{ nome: 'motivo', oQue: 'o motivo da recusa, que o cliente recebe', max: 200 },
		],
		recusa({ guild, member }, { solicitacao }) {
			const c = acharCaso(guild.id, Number(solicitacao));
			return !c || podeCuidar(member, c.tipo) ? null : `só quem cuida de ${c.tipo === 'reembolso' ? 'reembolsos' : 'garantias'} decide isso`;
		},
		mudanca({ guild }, { solicitacao, decisao, motivo }) {
			const c = oCaso(guild, solicitacao);
			if (decisao === 'recusar' && !motivo) throw new FaltaSaber('motivo', 'Qual é o motivo da recusa? O cliente recebe esse texto.');
			const nome = NOME_DO_TIPO[c.tipo];
			return {
				titulo: decisao === 'concluir' ? (c.tipo === 'reembolso' ? 'Marcar o reembolso como feito' : 'Marcar a garantia como atendida') : `Recusar o pedido de ${nome.toLowerCase()}`,
				linhas: [
					`**Solicitação:** #${c.numero}, de <@${c.clienteId}>`,
					`**Produto:** ${nomeDaCompra(c)}${c.compra ? ` · ${preco(c.compra.valor)}` : ''}`,
					`**Agora:** ${nomeDaEtapa(c)}${c.resultado ? ` · análise: ${NOME_DO_RESULTADO[c.resultado].toLowerCase()}` : ''}`,
					...(decisao === 'recusar' ? [`**Motivo:** ${trecho(motivo, 200)}`] : c.tipo === 'reembolso' ? ['Eu **não transfiro dinheiro**: marque só depois que o pagamento foi feito.'] : []),
					'O cliente é avisado no ticket (ou na DM), e a solicitação é encerrada.',
				],
				botao: decisao === 'concluir' ? 'Concluir' : 'Recusar',
				palavra: `${decisao.toUpperCase()} ${c.numero}`,
			};
		},
		async executar({ guild, member }, { solicitacao, decisao, motivo }) {
			const c = oCaso(guild, solicitacao);
			const aviso = await concluir(guild, c.numero, member.id, decisao === 'recusar' ? motivo : null);
			if (!aviso) throw new ErroDaFerramenta('essa solicitação já tinha terminado');
			return { resposta: `Solicitação #${c.numero} ${decisao === 'concluir' ? 'concluída' : 'recusada'}. ${aviso}`, registro: `solicitação #${c.numero}: ${decisao}` };
		},
	},
);
