import { randomBytes } from 'node:crypto';
import { ButtonStyle, FileUploadBuilder, ModalBuilder, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { buscarCatalogo, devolverAoEstoque, ErroDaLoja, esquecerVariacoes, estoqueDeAgora, mudarQuantidade, type EstoqueDeAgora } from '../loja/ereemby';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { lerAte } from '../util/baixar';
import { bom, plural, ruim } from '../util/texto';
import { botao, campo, container, lerInteiro, linha, painel, responder, rotulo, segurar, separador, texto, valorDoCampo, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { unidades } from './canal';
import { lerConfig } from './dados';
import { ID_ESG, MODAL_ESG } from './ids';
import { anotarLeitura, itemDoId, nomesDoItem, rodadaDosEsgotados } from './motor';

/**
 * Editar estoque: quem administra muda o estoque de um item da loja. O id do item vem no botão, e a quantidade é lida na
 * loja a cada passo: a mensagem pode ser antiga. Nada muda sem a confirmação. O conteúdo das unidades (o que o comprador
 * recebe) fica só na memória até ela, e não aparece em tela, registro nem erro.
 */

const MAX_QUANTIDADE = 1_000_000;
/** Os limites da loja para uma entrada de estoque. */
const MAX_UNIDADES = 500;
const MAX_CONTEUDO = 5000;
const MAX_ARQUIVO = 1024 * 1024;
const VALIDADE = 15 * 60_000;

/** Uma mudança escrita e ainda não confirmada. */
interface Mudanca {
	de: string;
	item: string;
	em: number;
	lido: EstoqueDeAgora;
	/** A quantidade nova, ou o que entra na fila de entrega (sem as repetidas) e as repetidas à parte. */
	quantidade?: number;
	novas?: string[];
	repetidas?: string[];
}
const esperando = new Map<string, Mudanca>();
function guardar(m: Mudanca): string {
	for (const [k, x] of esperando) if (Date.now() - x.em > VALIDADE) esperando.delete(k);
	const codigo = randomBytes(8).toString('hex');
	esperando.set(codigo, m);
	return codigo;
}

const tela = (itens: (string | ItemDoContainer)[], ...botoes: ReturnType<typeof botao>[]): Painel => painel(container(itens.map((x) => (typeof x === 'string' ? texto(x) : x))), ...(botoes.length ? [linha(...botoes)] : []));
const erroNaTela = (t: string, item?: string) => tela([ruim(t)], ...(item ? [botao(`${ID_ESG.editar}:${item}`, 'Tentar de novo', { emoji: icone('repetir') })] : []));

/** O motivo de uma mudança que não passou, para quem administra. */
function porque(e: unknown): string {
	if (!(e instanceof ErroDaLoja)) return explicarErro(e);
	if (e.tipo === 'permissao') return `${e.message}. O dono do bot precisa criar uma chave com essa permissão na Ereemby e trocar em **Produtos → Chave da loja**`;
	if (e.extras.status === 422) return 'a loja não aceitou essa mudança: o tipo de entrega desse item pode ter mudado. Abra de novo e confira';
	return e.message;
}

const cabecalho = (item: string, lido: EstoqueDeAgora) => {
	const n = nomesDoItem(buscarCatalogo.agora(), item, lido);
	return [`**Produto:** ${escrito(n.produto, 200)}`, `**Variação:** ${n.campo ? escrito(n.campo, 200) : 'este produto não tem variações'}`];
};

/** O produto, a variação e o estoque de agora, com o botão que muda. */
export async function painelEditar(item: string, aviso?: string): Promise<Painel> {
	let lido: EstoqueDeAgora | null;
	try {
		// Os nomes do produto e da categoria vêm da lista da loja
		if (!buscarCatalogo.agora()) await buscarCatalogo();
		lido = await estoqueDeAgora(itemDoId(item));
	} catch (e) {
		return erroNaTela(`não consegui ler o estoque na loja: ${porque(e)}`, item);
	}
	anotarLeitura(item, lido);
	if (!lido) return erroNaTela('esse produto não existe mais na loja, então não há estoque para mudar');
	const semLimite = lido.jeito === 'sem_limite';
	const agora = lido.qtd === null ? 'sem limite' : unidades(lido.qtd);
	return tela(
		[
			[`## ${icone('pacote')} Editar estoque`, ...(aviso ? [aviso] : [])].join('\n'),
			separador(),
			[...cabecalho(item, lido), `**Estoque agora:** ${agora}`, ...(lido.ativo ? [] : [`-# ${icone('aviso')} Este item está desativado na loja: ninguém consegue comprar.`])].join('\n'),
			separador(),
			lido.jeito === 'linhas'
				? `${icone('info')} A entrega dele é automática: cada unidade é o conteúdo que o comprador recebe (a conta, o código). Por isso o estoque aumenta com o conteúdo de cada unidade, e não só com um número.`
				: semLimite
					? `${icone('info')} A loja não conta o estoque deste item: ele não esgota, e não há quantidade para mudar.`
					: `${icone('info')} A quantidade que você escrever passa a ser o estoque dele no site.`,
		],
		...(semLimite ? [] : [lido.jeito === 'linhas' ? botao(`${ID_ESG.somar}:${item}`, 'Adicionar unidades', { estilo: ButtonStyle.Primary, emoji: icone('mais') }) : botao(`${ID_ESG.mudar}:${item}`, 'Mudar a quantidade', { estilo: ButtonStyle.Primary, emoji: icone('editar') })]),
		botao(`${ID_ESG.editar}:${item}`, 'Atualizar', { emoji: icone('repetir') }),
	);
}

/** O formulário do item. O botão já diz qual é: ler a loja antes de abrir passaria dos 3 segundos do Discord. */
function formulario(item: string, porConteudo: boolean) {
	const m = new ModalBuilder().setCustomId(`${porConteudo ? MODAL_ESG.unidades : MODAL_ESG.quantidade}:${item}`).setTitle('Editar estoque');
	return porConteudo
		? m.addLabelComponents(
				rotulo('Unidades, uma por linha', 'Cada linha é o que um comprador recebe. Elas entram no fim da fila de entrega.').setTextInputComponent(campo('unidades', { longo: true, max: 4000 })),
				rotulo('Ou um arquivo .txt', `Opcional. O mesmo formato: uma por linha, até ${MAX_UNIDADES} de uma vez.`).setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1)),
			)
		: m.addLabelComponents(rotulo('Nova quantidade', 'O total que fica à venda no site, e não quanto somar.').setTextInputComponent(campo('quantidade', { max: 9, dica: 'Ex: 10', obrigatorio: true })));
}

/** Lê o item de novo para a confirmação mostrar o estoque de verdade. Devolve a tela do problema, se houver. */
async function reler(item: string, jeito: EstoqueDeAgora['jeito']): Promise<EstoqueDeAgora | Painel> {
	try {
		const lido = await estoqueDeAgora(itemDoId(item));
		if (!lido) return erroNaTela('esse produto não existe mais na loja');
		return lido.jeito === jeito ? lido : erroNaTela('o tipo de entrega desse item mudou na loja: abra de novo', item);
	} catch (e) {
		return erroNaTela(`não consegui ler o estoque na loja: ${porque(e)}`, item);
	}
}
const ehTela = (x: EstoqueDeAgora | Painel): x is Painel => 'components' in x;

const confirmar = (m: Mudanca, para: string[], ...sims: ReturnType<typeof botao>[]) =>
	tela([`## ${icone('pacote')} Confirmar a mudança\n-# Nada mudou na loja ainda.`, separador(), [...cabecalho(m.item, m.lido), ...para].join('\n')], ...sims, botao(`${ID_ESG.editar}:${m.item}`, 'Cancelar', { emoji: icone('fechar') }));

async function pedirQuantidade(i: ModalSubmitInteraction<'cached'>, item: string): Promise<Painel> {
	const quantidade = lerInteiro(valorDoCampo(i, 'quantidade'), 0, MAX_QUANTIDADE);
	if (quantidade === null) return painelEditar(item, ruim(`escreva um número inteiro de 0 a ${MAX_QUANTIDADE.toLocaleString('pt-BR')}`));
	const lido = await reler(item, 'quantidade');
	return ehTela(lido) ? lido : telaDaQuantidade({ de: i.user.id, item, em: Date.now(), lido, quantidade });
}
function telaDaQuantidade(m: Mudanca, aviso?: string): Painel {
	if (m.lido.qtd === m.quantidade) return tela([bom(`O estoque já é de ${unidades(m.quantidade)}: nada para mudar.`)], botao(`${ID_ESG.editar}:${m.item}`, 'Voltar', { emoji: icone('voltar') }));
	return confirmar(
		m,
		[`**Estoque:** ${unidades(m.lido.qtd ?? 0)} → **${unidades(m.quantidade!)}**`, ...(aviso ? [aviso] : []), ...(m.quantidade === 0 ? [`-# ${icone('aviso')} Com zero, ninguém consegue comprar este item.`] : [])],
		botao(`${ID_ESG.sim}:${guardar(m)}`, 'Confirmar', { estilo: ButtonStyle.Success, emoji: icone('check') }),
	);
}

async function pedirUnidades(i: ModalSubmitInteraction<'cached'>, item: string): Promise<Painel> {
	let bruto = valorDoCampo(i, 'unidades');
	const voltar = (t: string) => painelEditar(item, ruim(t));
	const arquivo = i.fields.fields.has('arquivo') ? i.fields.getUploadedFiles('arquivo')?.first() : undefined;
	if (arquivo) {
		if (arquivo.size > MAX_ARQUIVO) return voltar('o arquivo passa de 1 MB');
		const r = await fetch(arquivo.url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
		const t = r?.ok ? (await lerAte(r, MAX_ARQUIVO).catch(() => null))?.toString('utf8') : undefined;
		if (t === undefined || t.includes('\0') || t.includes('\ufffd')) return voltar('não consegui ler esse arquivo: use um .txt em UTF-8');
		bruto += `\n${t.replace(/^\ufeff/, '')}`;
	}
	const linhas = bruto.split(/\r\n|[\n\r\u2028\u2029]/).map((l) => l.trim()).filter(Boolean);
	if (!linhas.length) return voltar('nenhuma unidade: escreva uma por linha ou mande um arquivo .txt');
	if (linhas.length > MAX_UNIDADES) return voltar(`são ${linhas.length.toLocaleString('pt-BR')} linhas, e a loja aceita até ${MAX_UNIDADES} de uma vez: mande em partes`);
	const comprida = linhas.findIndex((l) => l.length > MAX_CONTEUDO);
	if (comprida >= 0) return voltar(`a unidade ${comprida + 1} passa de ${MAX_CONTEUDO.toLocaleString('pt-BR')} letras, o limite da loja`);
	const lido = await reler(item, 'linhas');
	if (ehTela(lido)) return lido;
	const novas = [...new Set(linhas)];
	const vistas = new Set<string>();
	const repetidas = linhas.filter((l) => vistas.has(l) || !vistas.add(l));
	const m: Mudanca = { de: i.user.id, item, em: Date.now(), lido, novas, repetidas };
	const codigo = guardar(m);
	return confirmar(
		m,
		[
			`**Estoque:** ${unidades(lido.qtd ?? 0)} → **${unidades((lido.qtd ?? 0) + novas.length)}**`,
			`**Entram na fila de entrega:** ${unidades(novas.length)}`,
			...(repetidas.length ? [`${icone('aviso')} ${plural(repetidas.length, 'linha repetida ficou', 'linhas repetidas ficaram')} de fora, para dois compradores não receberem o mesmo.`] : []),
			`-# ${icone('cadeado')} O conteúdo não aparece aqui nem nos registros. Depois de entrar, só o painel da Ereemby tira.`,
		],
		botao(`${ID_ESG.sim}:${codigo}`, `Adicionar ${novas.length}`, { estilo: ButtonStyle.Success, emoji: icone('check') }),
		...(repetidas.length ? [botao(`${ID_ESG.sim}:${codigo}:todas`, `Adicionar as ${linhas.length}, com repetidas`)] : []),
	);
}

const MUDOU = () => `${icone('aviso')} O item mudou na loja enquanto você confirmava. Confira o estoque de agora e confirme de novo.`;
/** Grava na loja o que foi confirmado, lê de novo e conta o que ficou. */
async function aplicar(i: Componente, codigo: string, comRepetidas: boolean): Promise<Painel> {
	const m = esperando.get(codigo);
	// Sai da lista antes de gravar: um segundo toque não manda de novo
	if (!m || m.de !== i.user.id || Date.now() - m.em > VALIDADE) return tela([ruim('essa confirmação venceu ou já foi usada. Toque em **Editar estoque** no alerta para começar de novo')]);
	esperando.delete(codigo);
	const alvo = itemDoId(m.item);
	const conteudos = m.novas && [...m.novas, ...(comRepetidas ? (m.repetidas ?? []) : [])];
	try {
		if (conteudos) await devolverAoEstoque(alvo, conteudos, `esg-${codigo}`);
		else {
			// Uma venda no meio: a quantidade escrita foi pensada para outro estoque
			const lido = await reler(m.item, 'quantidade');
			if (ehTela(lido)) return lido;
			if (lido.qtd !== m.lido.qtd) return telaDaQuantidade({ ...m, em: Date.now(), lido }, MUDOU());
			await mudarQuantidade(alvo, m.quantidade!, lido.versao);
		}
	} catch (e) {
		if (e instanceof ErroDaLoja && e.extras.status === 412) {
			const lido = await reler(m.item, 'quantidade');
			return ehTela(lido) ? lido : telaDaQuantidade({ ...m, em: Date.now(), lido }, MUDOU());
		}
		// Sem resposta, pode ter gravado: o mesmo código, na loja, não entra duas vezes
		const semResposta = e instanceof ErroDaLoja && (e.tipo === 'limite' || (e.tipo === 'fora' && (e.extras.status ?? 500) >= 500));
		void registrarEvento(i.guild, 'esgotados.edicao', { titulo: 'Uma mudança de estoque falhou', por: i.user.id, cor: COR_DO_LOG.ruim, linhas: [...linhasDoRegistro(m), ['Motivo', e instanceof ErroDaLoja ? e.message : explicarErro(e)]] });
		if (!semResposta) return erroNaTela(`o estoque não mudou: ${porque(e)}`, m.item);
		esperando.set(codigo, m);
		return tela([ruim(`a loja não confirmou a mudança: ${porque(e)}. Tentar de novo aqui não duplica nada`)], botao(i.customId, 'Tentar de novo', { estilo: ButtonStyle.Primary, emoji: icone('repetir') }), botao(`${ID_ESG.editar}:${m.item}`, 'Ver o estoque agora', { emoji: icone('pacote') }));
	}
	esquecerVariacoes(m.lido.produtoId);
	const depois = await estoqueDeAgora(alvo).catch(() => null);
	if (depois) anotarLeitura(m.item, depois, { por: i.user.id });
	const esperado = conteudos ? null : m.quantidade!;
	const ficou = depois?.qtd ?? esperado;
	void registrarEvento(i.guild, 'esgotados.edicao', {
		por: i.user.id,
		cor: COR_DO_LOG.bom,
		linhas: [...linhasDoRegistro(m), ['Estoque', `${unidades(m.lido.qtd ?? 0)} → ${ficou === null ? 'a loja não respondeu quanto ficou' : unidades(ficou)}`], ['Como', conteudos ? `${plural(conteudos.length, 'unidade adicionada', 'unidades adicionadas')} à fila de entrega` : 'quantidade escrita à mão']],
	});
	// O alerta no canal passa a mostrar a reposição
	void rodadaDosEsgotados(i.client);
	return tela(
		[`## ${icone('sucesso')} Estoque atualizado`, separador(), [...cabecalho(m.item, depois ?? m.lido), `**Estoque agora:** ${ficou === null ? 'a loja aceitou, mas não respondeu quanto ficou' : unidades(ficou)}`].join('\n')],
		botao(`${ID_ESG.editar}:${m.item}`, 'Editar de novo', { emoji: icone('editar') }),
	);
}
function linhasDoRegistro(m: Mudanca): [string, string][] {
	const n = nomesDoItem(buscarCatalogo.agora(), m.item, m.lido);
	return [['Produto', escrito(n.produto, 200)], ...(n.campo ? [['Variação', escrito(n.campo, 200)] as [string, string]] : [])];
}

/** Os botões e formulários do Editar estoque. A permissão já foi conferida para o clique, e vale também numa mensagem antiga. */
export async function tratarEdicao(i: Interacao): Promise<boolean> {
	const partes = i.customId.split(':');
	const acao = `esg:${partes[1]}`;
	const item = partes.slice(i.isModalSubmit() ? 3 : 2).join(':');
	const meus: string[] = [ID_ESG.editar, ID_ESG.mudar, ID_ESG.somar, ID_ESG.sim];
	if (!i.isModalSubmit() && !meus.includes(acao)) return false;
	if (!lerConfig(i.guildId).ativo) {
		await responder(i, erroNaTela('os alertas de estoque estão desligados neste servidor. Ligue em **Configurações → Estoque esgotado** para usar este botão'));
		return true;
	}
	if (!i.isModalSubmit() && (acao === ID_ESG.mudar || acao === ID_ESG.somar)) {
		await i.showModal(formulario(item, acao === ID_ESG.somar));
		return true;
	}
	await segurar(i);
	let t: Painel;
	if (i.isModalSubmit()) t = await (`${acao}:${partes[2]}` === MODAL_ESG.unidades ? pedirUnidades(i, item) : pedirQuantidade(i, item));
	else t = acao === ID_ESG.sim ? await aplicar(i, partes[2], partes[3] === 'todas') : await painelEditar(item);
	await responder(i, t);
	return true;
}
