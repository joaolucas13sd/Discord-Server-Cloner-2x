import { ButtonStyle, MessageFlags, ModalBuilder, type ButtonBuilder, type Guild, type ModalSubmitInteraction } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { iconeDaCategoria } from '../loja/divulgacao';
import { CODIGO_DE_CUPOM, ErroDaLoja, buscarCatalogo, buscarComprasDoCliente, buscarCupom, formatarPreco, lojaConfigurada, type Catalogo, type Compra } from '../loja/ereemby';
import { temEstoque, type ItemDaLoja } from '../loja/itens';
import { textoSeguro } from '../loja/regras-do-discord';
import {
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	botao,
	campo,
	container,
	linha,
	lista,
	opcao,
	painel,
	rotulo,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import {
	categoriasDoProduto,
	curto,
	dadosDaLoja,
	estoqueEmTexto,
	limitesDaCompra,
	nomeDaOpcao,
	nomeSeguro,
	opcaoPadrao,
	opcoesDeAgora,
	plural,
	precoEmTexto,
	produtoAVenda,
	resumoDoProduto,
	rotuloSeguro,
	semONomeDoProduto,
	vendidosEmTexto,
	vitrineDasVendas,
	type Vitrine,
} from './catalogo';
import { conferirCupom, descreverCupom, tentarCupom } from './cupom';
import { MAX_AVISOS_POR_PESSOA, PADRAO_TEXTOS_VENDAS, alternarAviso, avisosDe, cancelarAvisos, lerVendas, temAviso, type ConfigVendas } from './dados';
import { ID_VNDC, MODAL_VNDC } from './ids';
import { MAIS_CATEGORIAS, SEM_CATEGORIA, botaoDoSite, comImagem, corDasVendas, descricaoDoProduto, idDaCategoria, opcoesNoMenu, resumoDaCategoria } from './mensagens';

/**
 * O lado do cliente ("vndc:"): a vitrine e os posts ficam no canal, e cada toque abre uma resposta
 * que só a pessoa vê (as categorias, o cartão do produto com as opções e o estoque de agora, o
 * cupom, os avisos de estoque e as compras dela). Comprar é sempre no site.
 */

const POR_PAGINA = 25;
/** Opções listadas no texto do cartão (as outras ficam no menu). */
const MAX_OPCOES_NO_CARTAO = 10;
/** Um cupom conferido fica valendo nos outros produtos por esse tempo. */
const VALIDADE_DO_CUPOM_LEMBRADO = 15 * 60_000;
/** As compras de uma pessoa são reaproveitadas por esse tempo (tocar de novo não consulta a loja). */
const VALIDADE_DAS_COMPRAS = 30_000;

interface Contexto {
	guild: Guild;
	userId: string;
	cfg: ConfigVendas;
	cat: Catalogo;
	v: Vitrine;
	cor: number;
}

async function contexto(i: Interacao): Promise<Contexto> {
	const cfg = lerVendas(i.guildId);
	const cat = await buscarCatalogo();
	return { guild: i.guild, userId: i.user.id, cfg, cat, v: vitrineDasVendas(cat, cfg), cor: corDasVendas(cfg, corDoTema()) };
}

const corDoServidor = (guildId: string) => corDasVendas(lerVendas(guildId), corDoTema());

/** Uma resposta simples, com botões embaixo (opcional). */
function simples(conteudo: string, cor: number, botoes: ButtonBuilder[] = []): Painel {
	return botoes.length ? painel(container([texto(conteudo)], cor), linha(...botoes)) : painel(container([texto(conteudo)], cor));
}

function falhou(e: unknown, cor: number): Painel {
	if (!(e instanceof ErroDaLoja)) console.error('Vendas: erro ao montar a resposta:', e);
	const motivo = e instanceof ErroDaLoja && (e.tipo === 'fora' || e.tipo === 'limite') ? 'a loja não respondeu agora' : 'não consegui ler a loja';
	return simples(`${icone('aviso')} Não deu para abrir: ${motivo}. Tente de novo em instantes.`, cor);
}

/**
 * Responde só para quem tocou. Na mensagem do canal: numa resposta nova (e o menu do canal volta a
 * ficar sem nada escolhido, para dar para escolher o mesmo de novo). Numa resposta: troca ela.
 */
async function abrir(i: Interacao, montar: () => Promise<Painel>) {
	const mensagem = i.isModalSubmit() ? (i.isFromMessage() ? i.message : null) : i.message;
	const doCanal = !mensagem?.flags.has(MessageFlags.Ephemeral);
	const menu = !i.isModalSubmit() && i.isStringSelectMenu();
	if (doCanal && menu && mensagem) await i.update({ components: mensagem.components, flags: MessageFlags.IsComponentsV2 });
	else if (doCanal) await i.deferReply({ flags: MessageFlags.Ephemeral });
	else await i.deferUpdate();
	let p: Painel;
	try {
		p = await montar();
	} catch (e) {
		p = falhou(e, corDoServidor(i.guildId));
	}
	if (doCanal && menu) return i.followUp({ ...p, flags: FLAGS_PAINEL_NOVO });
	return i.editReply({ ...p, flags: FLAGS_PAINEL });
}

async function pausadas(guildId: string): Promise<Painel> {
	const d = await dadosDaLoja();
	const site = botaoDoSite(d.site, 'Ver loja');
	return simples(`${icone('pausar')} As vendas pelo Discord estão pausadas agora. Você ainda pode comprar direto no site da loja.`, corDoServidor(guildId), site ? [site] : []);
}

// ---------- Cupom lembrado ----------

const cuponsLembrados = new Map<string, { codigo: string; em: number }>();

function cupomLembrado(guildId: string, userId: string): string | null {
	const c = cuponsLembrados.get(`${guildId}:${userId}`);
	if (!c) return null;
	if (Date.now() - c.em < VALIDADE_DO_CUPOM_LEMBRADO) return c.codigo;
	cuponsLembrados.delete(`${guildId}:${userId}`);
	return null;
}

function lembrarCupom(guildId: string, userId: string, codigo: string | null) {
	const chave = `${guildId}:${userId}`;
	cuponsLembrados.delete(chave);
	if (codigo) cuponsLembrados.set(chave, { codigo, em: Date.now() });
	while (cuponsLembrados.size > 2000) cuponsLembrados.delete(cuponsLembrados.keys().next().value!);
}

/** A linha do cupom no cartão (e se ele deve ser esquecido). */
async function linhaDoCupom(ctx: Contexto, item: ItemDaLoja): Promise<string | null> {
	const codigo = cupomLembrado(ctx.guild.id, ctx.userId);
	if (!codigo) return null;
	const mostrado = `**${trecho(codigo.toUpperCase(), 40)}**`;
	let cupom;
	try {
		cupom = await buscarCupom(codigo);
	} catch (e) {
		if (e instanceof ErroDaLoja && (e.tipo === 'permissao' || e.tipo === 'chave')) {
			lembrarCupom(ctx.guild.id, ctx.userId, null);
			return `${icone('aviso')} Não consegui conferir o cupom ${mostrado}: a loja não liberou essa consulta. Se ele for válido, continua valendo no pagamento, no site.`;
		}
		return `${icone('aviso')} Não consegui conferir o cupom ${mostrado} agora. Tente de novo em instantes.`;
	}
	const r = conferirCupom(cupom, {
		produtoId: item.produto.id,
		varianteId: item.variante?.id ?? null,
		categorias: categoriasDoProduto(ctx.cat, item.produto),
		preco: item.preco,
		moeda: item.moeda,
	});
	if (!r.ok) {
		if (r.geral) lembrarCupom(ctx.guild.id, ctx.userId, null);
		return `${icone('desconto')} Cupom ${mostrado}: ${r.motivo}.`;
	}
	const linhas = [
		`${icone('desconto')} Cupom ${mostrado} (${descreverCupom(cupom!, item.moeda)}): ~~${formatarPreco(item.preco, item.moeda)}~~ **${formatarPreco(r.final, item.moeda)}** nesta opção.`,
		...r.avisos.map((a) => `-# ${a}`),
	];
	return linhas.join('\n');
}

function modalDoCupom(produtoId: string, opcaoId: string, atual: string | null) {
	return new ModalBuilder()
		.setCustomId(`${MODAL_VNDC.cupom}:${produtoId}:${opcaoId}`)
		.setTitle('Conferir cupom')
		.addTextDisplayComponents(texto('Digite o código para ver quanto fica. O desconto é aplicado no pagamento, no site. Deixe vazio para tirar o cupom.'))
		.addLabelComponents(rotulo('Código do cupom').setTextInputComponent(campo('codigo', { dica: 'Ex.: BEMVINDO10', max: 40, obrigatorio: false, valor: atual ?? undefined })));
}

// ---------- Cartão do produto ----------

interface ExtrasDoCartao {
	/** A opção escolhida (id da variação). */
	escolhida?: string | null;
	aviso?: string;
	/** As opções já buscadas (para não pedir de novo à loja). */
	opcoes?: { itens: ItemDaLoja[]; exato: boolean };
}

const opcaoDoItem = (item: ItemDaLoja) => (item.variante ? item.id : '-');

async function cartaoDoProduto(ctx: Contexto, produtoId: string, extras: ExtrasDoCartao = {}): Promise<Painel> {
	const p = produtoAVenda(ctx.v, produtoId);
	const voltarParaCategorias = botao(`${ID_VNDC.categorias}:0`, 'Ver categorias', { emoji: icone('voltar') });
	if (!p) return simples(`${icone('info')} Esse produto não está mais à venda por aqui.${extras.aviso ? `\n${extras.aviso}` : ''}`, ctx.cor, [voltarParaCategorias]);
	const { itens, exato } = extras.opcoes ?? (await opcoesDeAgora(ctx.cat, p.item.produto));
	const voltar = botao(`${ID_VNDC.voltar}:${p.categoriaId ?? SEM_CATEGORIA}`, 'Voltar', { emoji: icone('voltar') });
	const escolhida = itens.find((x) => x.id === extras.escolhida) ?? opcaoPadrao(itens);
	if (!escolhida) return simples(`${icone('info')} **${trecho(p.nome, 100)}** não tem opções à venda agora.`, ctx.cor, [voltar]);

	const categoria = p.categoriaId ? ctx.cat.categorias.get(p.categoriaId) : null;
	const sub = [categoria && trecho(textoSeguro(categoria).texto, 60), escolhida.automatica ? 'entrega automática' : 'entrega manual', vendidosEmTexto(p.item.produto)].filter(Boolean);
	const itensDoCartao: ItemDoContainer[] = [comImagem(`## ${trecho(p.nome, 120)}${sub.length ? `\n-# ${sub.join(' · ')}` : ''}`, escolhida.imagem ?? p.item.imagem)];
	const resumo = resumoDoProduto(p.item.produto);
	if (resumo) itensDoCartao.push(texto(resumo));
	itensDoCartao.push(separador());
	if (itens.length > 1) {
		const linhas = itens
			.slice(0, MAX_OPCOES_NO_CARTAO)
			.map((x) => `${icone(temEstoque(x) ? 'cor_verde' : 'cor_vermelho')} ${nomeDaOpcao(x, 60)} — ${temEstoque(x) ? `${precoEmTexto(x)} · ${estoqueEmTexto(x.qtd)}` : 'esgotado'}`);
		if (itens.length > MAX_OPCOES_NO_CARTAO) linhas.push(`-# ${icone('mais')} E mais ${plural(itens.length - MAX_OPCOES_NO_CARTAO, 'opção', 'opções')} no menu.`);
		itensDoCartao.push(texto(`### Opções\n${linhas.join('\n')}`), linha(lista(`${ID_VNDC.variante}:${p.id}`, ...opcoesNoMenu(itens, escolhida.id)).setPlaceholder('Escolha uma opção')));
		itensDoCartao.push(
			texto(`${icone('seta_direita')} **${nomeDaOpcao(escolhida, 70)}** — ${temEstoque(escolhida) ? `${precoEmTexto(escolhida)} · ${estoqueEmTexto(escolhida.qtd)}` : 'esgotada'}`),
		);
	} else {
		itensDoCartao.push(texto(`${icone('dinheiro')} ${precoEmTexto(escolhida)} · ${icone('estoque')} ${estoqueEmTexto(escolhida.qtd)}`));
	}
	const limites = limitesDaCompra(p.item.produto);
	if (limites) itensDoCartao.push(texto(`-# ${icone('info')} ${limites[0].toUpperCase()}${limites.slice(1)}.`));
	const cupom = await linhaDoCupom(ctx, escolhida);
	if (cupom) itensDoCartao.push(texto(cupom));

	const varianteId = escolhida.variante ? escolhida.id : null;
	const avisoLigado = temAviso(ctx.guild.id, ctx.userId, p.id, varianteId);
	if (varianteId && !avisoLigado && temAviso(ctx.guild.id, ctx.userId, p.id, null)) {
		itensDoCartao.push(texto(`-# ${icone('sino')} Você já vai receber um aviso quando qualquer opção deste produto voltar ao estoque.`));
	}
	if (extras.aviso) itensDoCartao.push(texto(extras.aviso));
	itensDoCartao.push(separador());

	const botoes: ButtonBuilder[] = [];
	const site = botaoDoSite(escolhida.url, ctx.cfg.textos.botao || PADRAO_TEXTOS_VENDAS.botao);
	if (site) botoes.push(site);
	botoes.push(botao(`${ID_VNDC.cupom}:${p.id}:${opcaoDoItem(escolhida)}`, cupom ? 'Trocar cupom' : 'Tenho um cupom', { emoji: icone('desconto') }));
	if (ctx.cfg.avisos && (avisoLigado || !temEstoque(escolhida))) {
		botoes.push(
			botao(`${ID_VNDC.avisar}:${p.id}:${opcaoDoItem(escolhida)}`, avisoLigado ? 'Cancelar aviso' : 'Avisar quando chegar', {
				emoji: icone(avisoLigado ? 'sem_sino' : 'sino'),
				estilo: avisoLigado ? ButtonStyle.Secondary : ButtonStyle.Primary,
			}),
		);
	}
	itensDoCartao.push(linha(...botoes));
	const ondeEscolher = itens.length > 1 ? `No site, escolha **${nomeDaOpcao(escolhida, 50)}**${cupom ? ' e use o cupom no pagamento' : ''}.` : cupom ? 'Use o cupom no pagamento, no site.' : '';
	itensDoCartao.push(texto(`-# ${icone('info')} ${ondeEscolher ? `${ondeEscolher} ` : ''}O pagamento e a entrega são pelo site.${exato ? '' : ' O estoque pode estar um pouco atrasado.'}`));
	return painel(container(itensDoCartao, ctx.cor), linha(voltar));
}

// ---------- Listas ----------

const limitar = (n: number, paginas: number) => Math.min(Math.max(0, Math.floor(n) || 0), paginas - 1);

function listaDaCategoria(ctx: Contexto, catId: string, pagina: number): Painel {
	const grupo = ctx.v.categorias.find((c) => idDaCategoria(c) === catId);
	const todas = botao(`${ID_VNDC.categorias}:0`, 'Todas as categorias', { emoji: icone('sacola') });
	if (!grupo) return simples(`${icone('info')} Essa categoria não tem produtos à venda agora.`, ctx.cor, [todas]);
	const paginas = Math.max(1, Math.ceil(grupo.produtos.length / POR_PAGINA));
	const pg = limitar(pagina, paginas);
	const aqui = grupo.produtos.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA);
	const linhas = aqui.map(
		(p) => `${icone(p.esgotado ? 'cor_vermelho' : 'cor_verde')} **${trecho(p.nome, 60)}** — ${p.esgotado ? 'esgotado' : `${precoEmTexto(p.item)} · ${estoqueEmTexto(p.item.qtd)}`}`,
	);
	const itens: ItemDoContainer[] = [
		texto(`## ${icone(iconeDaCategoria(grupo.nome))} ${trecho(grupo.nome, 80)}\n-# ${resumoDaCategoria(grupo.produtos)}. Toque em um produto para ver as opções, o estoque e comprar.`),
		separador(),
		texto(linhas.join('\n')),
		linha(
			lista(ID_VNDC.produto, ...aqui.map((p) => opcao(p.id, curto(p.nome), { emoji: icone(p.esgotado ? 'cor_vermelho' : 'cor_verde'), descricao: descricaoDoProduto(p) }))).setPlaceholder(
				paginas > 1 ? `Escolha um produto (página ${pg + 1}/${paginas})` : 'Escolha um produto',
			),
		),
	];
	const botoes: ButtonBuilder[] = [];
	if (paginas > 1) {
		botoes.push(
			botao(`${ID_VNDC.pagina}:${catId}:${pg - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: pg === 0 }),
			botao(`${ID_VNDC.pagina}:${catId}:${pg + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: pg >= paginas - 1 }),
		);
	}
	if (ctx.v.categorias.length > 1) botoes.push(todas);
	return botoes.length ? painel(container(itens, ctx.cor), linha(...botoes)) : painel(container(itens, ctx.cor));
}

function listaDasCategorias(ctx: Contexto, pagina: number): Painel {
	const todas = ctx.v.categorias;
	if (!todas.length) return simples(`${icone('info')} Nenhum produto à venda por aqui agora. Confira o site da loja.`, ctx.cor);
	const paginas = Math.max(1, Math.ceil(todas.length / POR_PAGINA));
	const pg = limitar(pagina, paginas);
	const aqui = todas.slice(pg * POR_PAGINA, (pg + 1) * POR_PAGINA);
	const itens: ItemDoContainer[] = [
		texto(`## ${icone('sacola')} Categorias\n-# ${plural(todas.length, 'categoria', 'categorias')} · ${plural(ctx.v.naMensagem, 'produto', 'produtos')}`),
		separador(),
		texto(aqui.map((c) => `${icone(iconeDaCategoria(c.nome))} **${trecho(c.nome, 60)}** · ${resumoDaCategoria(c.produtos)}`).join('\n')),
		linha(
			lista(ID_VNDC.categoria, ...aqui.map((c) => opcao(idDaCategoria(c), curto(c.nome), { emoji: icone(iconeDaCategoria(c.nome)), descricao: resumoDaCategoria(c.produtos) }))).setPlaceholder(
				'Escolha uma categoria',
			),
		),
	];
	if (paginas === 1) return painel(container(itens, ctx.cor));
	return painel(
		container(itens, ctx.cor),
		linha(
			botao(`${ID_VNDC.categorias}:${pg - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: pg === 0 }),
			botao(`${ID_VNDC.categorias}:${pg + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: pg >= paginas - 1 }),
		),
	);
}

// ---------- Avisos de estoque ----------

/** O nome de um aviso: o produto e a opção (ou "qualquer opção"). */
function nomeDoAviso(cat: Catalogo, produtoId: string, varianteId: string | null): string | null {
	const p = cat.produtos.find((x) => x.id === produtoId);
	if (!p) return null;
	if (!varianteId) return p.has_variants ? `${p.name.trim()} (qualquer opção)` : p.name.trim();
	const v = cat.variantes.find((x) => x.id === varianteId);
	return v ? `${p.name.trim()} — ${semONomeDoProduto(p.name, v.name)}` : `${p.name.trim()} (opção que saiu da loja)`;
}

function painelDosAvisos(ctx: Contexto, aviso?: string): Painel {
	const meus = avisosDe(ctx.guild.id, ctx.userId);
	const itens: ItemDoContainer[] = [texto(`## ${icone('sino')} Meus avisos de estoque\n-# Te aviso na DM quando eles voltarem ao estoque. Cada aviso vale uma vez.`), separador()];
	if (!meus.length) {
		itens.push(texto(`${icone('info')} Você não tem avisos. Abra um produto esgotado e toque em **Avisar quando chegar**.`));
	} else {
		itens.push(
			texto(meus.map((a) => `• **${nomeSeguro(nomeDoAviso(ctx.cat, a.p, a.v) ?? 'Produto que saiu da loja', 90)}** · pedido <t:${Math.floor(a.em / 1000)}:R>`).join('\n')),
			linha(
				lista(
					ID_VNDC.cancelar,
					...meus.map((a) => opcao(`${a.p}:${a.v ?? '-'}`, rotuloSeguro(nomeDoAviso(ctx.cat, a.p, a.v) ?? 'Produto que saiu da loja'), { emoji: icone('sem_sino') })),
				)
					.setMinValues(1)
					.setMaxValues(meus.length)
					.setPlaceholder('Cancelar avisos'),
			),
		);
	}
	if (aviso) itens.push(texto(aviso));
	itens.push(texto(`-# Até ${MAX_AVISOS_POR_PESSOA} avisos por pessoa. Um aviso que não chegar some depois de 60 dias.${ctx.cfg.avisos ? '' : ' Os avisos estão desligados neste servidor agora.'}`));
	return painel(container(itens, ctx.cor));
}

async function alternarDoCliente(ctx: Contexto, produtoId: string, opcaoId: string | undefined): Promise<Painel> {
	const varianteId = opcaoId && opcaoId !== '-' ? opcaoId : null;
	if (!ctx.cfg.avisos) return cartaoDoProduto(ctx, produtoId, { escolhida: varianteId, aviso: `${icone('info')} Os avisos de estoque estão desligados neste servidor.` });
	const p = produtoAVenda(ctx.v, produtoId);
	if (!p) return cartaoDoProduto(ctx, produtoId);
	const opcoes = await opcoesDeAgora(ctx.cat, p.item.produto);
	const alvo = varianteId ? opcoes.itens.filter((x) => x.id === varianteId) : opcoes.itens;
	const cartao = (aviso: string) => cartaoDoProduto(ctx, produtoId, { escolhida: varianteId, aviso, opcoes });
	if (!alvo.length) return cartao(`${icone('info')} Essa opção não está mais à venda.`);
	const jaTem = temAviso(ctx.guild.id, ctx.userId, produtoId, varianteId);
	if (!jaTem && alvo.some(temEstoque)) return cartao(`${icone('sucesso')} ${varianteId ? 'Essa opção está' : 'Esse produto está'} com estoque agora: dá para comprar já.`);
	const nome = varianteId ? `**${nomeDaOpcao(alvo[0], 60)}**` : `**${trecho(p.nome, 60)}**`;
	switch (alternarAviso(ctx.guild.id, ctx.userId, produtoId, varianteId)) {
		case 'ligado':
			return cartao(`${icone('sino')} Pronto: te aviso na DM quando ${nome} voltar ao estoque.\n-# Deixe as mensagens diretas deste servidor abertas para receber.`);
		case 'desligado':
			return cartao(`${icone('sem_sino')} Aviso cancelado.`);
		case 'limite':
			return cartao(`${icone('aviso')} Você já tem ${MAX_AVISOS_POR_PESSOA} avisos. Cancele algum em **Meus avisos** para pedir outro.`);
		case 'cheio':
			return cartao(`${icone('aviso')} A lista de avisos deste servidor está cheia agora. Tente de novo mais tarde.`);
	}
}

// ---------- Minhas compras ----------

const comprasGuardadas = new Map<string, { busca: Promise<Compra[]>; em: number }>();

function comprasDe(userId: string): Promise<Compra[]> {
	const g = comprasGuardadas.get(userId);
	if (g && Date.now() - g.em < VALIDADE_DAS_COMPRAS) return g.busca;
	const busca = buscarComprasDoCliente(userId, 10);
	comprasGuardadas.set(userId, { busca, em: Date.now() });
	// Um erro não fica guardado: tocar de novo tenta de novo
	busca.catch(() => {
		if (comprasGuardadas.get(userId)?.busca === busca) comprasGuardadas.delete(userId);
	});
	if (comprasGuardadas.size > 1000) {
		for (const [id, x] of comprasGuardadas) if (Date.now() - x.em >= VALIDADE_DAS_COMPRAS) comprasGuardadas.delete(id);
	}
	return busca;
}

const NOMES_DOS_METODOS: Record<string, string> = { pix: 'Pix', card: 'cartão', ltc: 'Litecoin', other: 'outra forma' };
/** Um texto destacado como `código`: sem crases (que fechariam o destaque) e sem escapar nada (lá dentro o markdown não vale). */
const emCodigo = (valor: string, max = 40) => `\`${valor.replace(/`/g, '').replace(/\s+/g, ' ').trim().slice(0, max) || '—'}\``;

async function painelDasCompras(guildId: string, userId: string): Promise<Painel> {
	const cor = corDoServidor(guildId);
	const d = await dadosDaLoja();
	const site = botaoDoSite(d.site, 'Ir para a loja');
	const topo = `## ${icone('pedido')} Minhas compras\n-# As últimas compras aprovadas da conta da loja ligada a este Discord.`;
	let compras: Compra[];
	try {
		compras = await comprasDe(userId);
	} catch (e) {
		const motivo =
			e instanceof ErroDaLoja && e.tipo === 'permissao'
				? 'a loja ainda não liberou essa consulta (falta a permissão **customers:read** na chave da API: quem cuida da loja resolve isso no painel da Ereemby)'
				: 'não consegui falar com a loja agora. Tente de novo em instantes';
		return painel(container([texto(topo), separador(), texto(`${icone('aviso')} ${motivo[0].toUpperCase()}${motivo.slice(1)}.`)], cor));
	}
	const itens: ItemDoContainer[] = [texto(topo), separador()];
	if (!compras.length) {
		itens.push(
			texto(
				`${icone('info')} Não achei compras aprovadas ligadas a esta conta do Discord.\n-# Para elas aparecerem aqui, entre na sua conta no site da loja e conecte o seu Discord.`,
			),
		);
	} else {
		itens.push(
			texto(
				compras
					.map((c) => {
						const metodo = c.metodo ? ` · ${NOMES_DOS_METODOS[c.metodo] ?? c.metodo}` : '';
						const nomes = c.itens.map((x) => `${x.quantidade > 1 ? `${x.quantidade}× ` : ''}${trecho(textoSeguro(x.nome).texto || 'Produto', 40)}`);
						const produtos = nomes.length > 4 ? `${nomes.slice(0, 4).join(', ')} e mais ${nomes.length - 4}` : nomes.join(', ');
						return `**<t:${Math.floor(c.pagoEm / 1000)}:d>** · **${formatarPreco(c.total, c.moeda)}**${metodo} · ${emCodigo(c.id)}\n-# ${produtos || 'Compra'}`;
					})
					.join('\n'),
			),
		);
	}
	itens.push(texto('-# A entrega e o suporte das compras ficam no site da loja.'));
	if (site) itens.push(linha(site));
	return painel(container(itens, cor));
}

// ---------- Interações ----------

/** Os toques nas mensagens das vendas ("vndc:"): qualquer pessoa usa. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('vndc:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarToque(i);
	return true;
}

/** O que dá para usar com as vendas pausadas. */
const LIVRES_NA_PAUSA: readonly string[] = [ID_VNDC.compras, ID_VNDC.avisos, ID_VNDC.cancelar];

async function tratarToque(i: Componente) {
	const partes = i.customId.split(':');
	const acao = `vndc:${partes[1]}`;
	if (!lojaConfigurada()) return abrir(i, async () => simples(`${icone('info')} A loja não está conectada agora. Tente de novo mais tarde.`, corDoServidor(i.guildId)));
	if (acao === ID_VNDC.cupom) {
		if (!i.isButton() || !partes[2]) return;
		if (lerVendas(i.guildId).pausado) return abrir(i, () => pausadas(i.guildId));
		return i.showModal(modalDoCupom(partes[2], partes[3] || '-', cupomLembrado(i.guildId, i.user.id)));
	}
	if (lerVendas(i.guildId).pausado && !LIVRES_NA_PAUSA.includes(acao)) return abrir(i, () => pausadas(i.guildId));
	switch (acao) {
		case ID_VNDC.categoria: {
			if (!i.isStringSelectMenu()) return;
			const valor = i.values[0] ?? '';
			if (valor.startsWith('p:')) return abrir(i, async () => cartaoDoProduto(await contexto(i), valor.slice(2)));
			if (valor === MAIS_CATEGORIAS) return abrir(i, async () => listaDasCategorias(await contexto(i), 0));
			return abrir(i, async () => listaDaCategoria(await contexto(i), valor, 0));
		}
		case ID_VNDC.categorias:
			return abrir(i, async () => listaDasCategorias(await contexto(i), Number(partes[2])));
		case ID_VNDC.pagina:
			return abrir(i, async () => listaDaCategoria(await contexto(i), partes[2] ?? SEM_CATEGORIA, Number(partes[3])));
		case ID_VNDC.voltar:
			return abrir(i, async () => listaDaCategoria(await contexto(i), partes[2] ?? SEM_CATEGORIA, 0));
		case ID_VNDC.produto: {
			const id = i.isStringSelectMenu() ? i.values[0] : partes[2];
			if (!id) return;
			return abrir(i, async () => cartaoDoProduto(await contexto(i), id));
		}
		case ID_VNDC.variante: {
			if (!i.isStringSelectMenu() || !partes[2]) return;
			const escolhida = i.values[0] ?? null;
			return abrir(i, async () => cartaoDoProduto(await contexto(i), partes[2], { escolhida }));
		}
		case ID_VNDC.avisar:
			if (!partes[2]) return;
			return abrir(i, async () => alternarDoCliente(await contexto(i), partes[2], partes[3]));
		case ID_VNDC.avisos:
			return abrir(i, async () => painelDosAvisos(await contexto(i)));
		case ID_VNDC.cancelar: {
			if (!i.isStringSelectMenu()) return;
			const n = cancelarAvisos(i.guildId, i.user.id, i.values);
			return abrir(i, async () => painelDosAvisos(await contexto(i), n ? `${icone('sucesso')} ${n === 1 ? 'Aviso cancelado' : `${n} avisos cancelados`}.` : undefined));
		}
		case ID_VNDC.compras:
			return abrir(i, () => painelDasCompras(i.guildId, i.user.id));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const [, , nome, produtoId, opcaoId] = i.customId.split(':');
	if (`vndc:m:${nome}` !== MODAL_VNDC.cupom || !produtoId) return;
	if (!lojaConfigurada()) return abrir(i, async () => simples(`${icone('info')} A loja não está conectada agora. Tente de novo mais tarde.`, corDoServidor(i.guildId)));
	if (lerVendas(i.guildId).pausado) return abrir(i, () => pausadas(i.guildId));
	const escolhida = opcaoId && opcaoId !== '-' ? opcaoId : null;
	const codigo = i.fields.getTextInputValue('codigo').trim();
	const cartao = (aviso?: string) => abrir(i, async () => cartaoDoProduto(await contexto(i), produtoId, { escolhida, aviso }));
	if (!codigo) {
		const tinha = cupomLembrado(i.guildId, i.user.id);
		lembrarCupom(i.guildId, i.user.id, null);
		return cartao(tinha ? `${icone('sucesso')} Cupom tirado.` : undefined);
	}
	if (!CODIGO_DE_CUPOM.test(codigo)) return cartao(`${icone('aviso')} “${trecho(codigo, 40)}” não parece um código de cupom: use só letras, números, - e _.`);
	const espera = tentarCupom(i.guildId, i.user.id);
	if (espera) return cartao(`${icone('relogio')} Muitas tentativas de cupom seguidas. Tente de novo <t:${Math.ceil(espera / 1000)}:R>.`);
	lembrarCupom(i.guildId, i.user.id, codigo);
	return cartao();
}
