import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	MessageFlags,
	ModalBuilder,
	RoleSelectMenuBuilder,
	escapeMarkdown,
	type ButtonBuilder,
	type ButtonInteraction,
	type Guild,
	type Message,
	type ModalSubmitInteraction,
} from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot } from '../permissoes';
import type { ConfigJogos, ConfigPostagem, ConfigProdutos, TextosDoJogo } from '../tipos';
import { problemaDaMencao } from '../util/canais';
import {
	maiuscula,
	painelConfirmar,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
	mostrar,
	opcao,
	painel,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { corHex, explicarErro, lerCorHex } from '../util/validacao';
import {
	COR_JOGOS,
	COR_PRODUTOS,
	PADRAO_TEXTOS_JOGO,
	PADRAO_TEXTOS_PRODUTO,
	PALAVRAS_DO_JOGO,
	PALAVRAS_DO_PRODUTO,
	PRIVADA,
	mensagemBuscandoPerfil,
	mensagemDaAba,
	mensagemDaCapa,
	mensagemMontandoAba,
	mensagemMontandoCapa,
	mensagemDeCompra,
	mensagemDoJogo,
	mensagemExpirada,
} from './cartoes';
import { corDaCapa } from './cor-da-capa';
import {
	ErroDaLoja,
	buscarCatalogo,
	buscarLoja,
	comoConectarALoja,
	conectarLoja,
	desconectarLoja,
	formatarPreco,
	lojaConfigurada,
	origemDaChave,
	type Catalogo,
	type Produto,
} from './ereemby';
import { situacaoDosFeedbacks } from '../avaliacoes/canal';
import { ID_AVS } from '../avaliacoes/ids';
import { situacaoDasCompras } from '../compras/canal';
import { ID_CMP } from '../compras/ids';
import { situacaoDasAtualizacoes } from './atualizacoes';
import { situacaoDaDivulgacao } from './divulgacao';
import { bannerDaAba, bannerPronto, paginaValida, type BannerGerado, type PedidoDeBanner } from './vestiario-banner';
import {
	ErroDoBrawl,
	IP_DO_PROXY,
	abaDaVisao,
	abaDoPerfil,
	abasDaConta,
	brawlersDoJogo,
	conectarBrawl,
	desconectarBrawl,
	origemDaChaveDoBrawl,
	perfilDaTag,
	ehListaDeBrawlers,
	resumoDoPerfil,
	visaoDaAba,
	type ResultadoDoPerfil,
} from './brawl';
import { ID_VND } from '../vendas/ids';
import { situacaoDasVendas } from '../vendas/vendas';
import { ID_ATU, ID_DIV, ID_LOJA, ID_PROD, MODAL_PROD } from './ids';
import { acharItem, codigoDoItem, imagemDoJogo, itensDaLoja, itensDoProduto, nomeDaConta, siglaDaLoja, temEstoque, type ItemDaLoja } from './itens';
import { cartaoMinecraft, cartaoPronto, pedidoDoCartao } from './minecraft';
import {
	INTERVALO_PRODUTOS,
	TIPOS_DE_POST,
	categoriasDeFora,
	categoriasDeJogosEContas,
	contaDoItem,
	dadosDoJogo,
	dadosDoPost,
	lerProdutos,
	ligarPosts,
	motivoDeFora,
	mudarProdutosAcompanhados,
	nomeDaLoja,
	padraoProdutos,
	pendenciasDosPosts,
	postDaConta,
	postarAgora,
	problemaDoCanalDosPosts,
	produtosParaPostar,
	salvarProdutos,
	sugerirProdutos,
	type TipoDePost,
} from './produtos';

/** Painel de Produtos (/painel → Produtos): os posts de Produtos, de Jogos e de Contas, e os botões dos posts. */

const POR_PAGINA = 25;

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const listaCurta = (nomes: string[], max = 12) => (nomes.length > max ? `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}` : nomes.join(', '));
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));
const ehTipo = (t: string | undefined): t is TipoDePost => TIPOS_DE_POST.includes(t as TipoDePost);
/** Os tipos com aparência para personalizar (textos, botão e cor da imagem): Produtos e Jogos. */
type TipoComAparencia = Exclude<TipoDePost, 'contas'>;
const temAparencia = (t: TipoDePost): t is TipoComAparencia => t !== 'contas';

const TEXTOS: Record<TipoDePost, { nome: string; icone: NomeIcone; resumo: string; explicacao: string; produtos: string }> = {
	outros: {
		nome: 'Produtos',
		icone: 'pedido',
		resumo: 'Cada produto novo na loja vira um post com a imagem, o preço e o botão **Comprar Agora**. Jogos da Steam e contas ficam de fora.',
		explicacao:
			'Quando um produto novo entra na loja (com estoque), eu posto ele no canal escolhido: imagem, preço e o botão **Comprar Agora**, que leva direto para a página do produto. Os jogos da Steam e as contas ficam de fora: eles têm os posts deles.',
		produtos: 'Cada produto novo na loja, com estoque, vira um post.',
	},
	jogos: {
		nome: 'Jogos',
		icone: 'jogo',
		resumo: 'Cada jogo novo na loja vira um post com a capa, as unidades e o botão **Comprar Agora**.',
		explicacao: 'Quando um jogo novo entra na loja (com estoque), eu posto ele no canal escolhido: capa, unidades e o botão **Comprar Agora**, que leva direto para a página do jogo.',
		produtos: 'Cada item novo desses produtos, com estoque, vira um post.',
	},
	contas: {
		nome: 'Contas',
		icone: 'usuario',
		resumo: 'Cada conta nova no estoque vira um post com **Comprar**; quando ela é vendida, vira **Vendido**.',
		explicacao: 'Quando entra uma conta nova no estoque, eu posto ela no canal escolhido com o botão **Comprar**. Quando ela é vendida, o post muda para **Vendido**.',
		produtos: 'Cada unidade nova no estoque desses produtos vira um post (só itens com controle de estoque).',
	},
};

const nomesDosProdutos = (cat: Catalogo, ids: string[]) => ids.flatMap((id) => cat.produtos.find((p) => p.id === id)?.name.trim() || []);

// ---------- Painel de Produtos ----------

function situacao(guild: Guild, cfg: ConfigPostagem): string {
	if (!cfg.ativo) return `${icone('cor_vermelho')} desligado`;
	const canal = canalDeTexto(guild, cfg.canalId);
	return `${icone('cor_verde')} ligado${canal ? ` em ${canal}` : ''}${cfg.ultimoErro ? ` · ${icone('aviso')} com problema` : ''}`;
}

export function painelProdutos(guild: Guild, aviso?: string): Painel {
	const c = lerProdutos(guild.id);
	const conectada = lojaConfigurada();
	const loja = buscarLoja.agora()?.name.trim();
	const topo = [
		`## ${icone('sacola')} Produtos`,
		`-# A loja${loja ? ` **${escapeMarkdown(loja)}**` : ''} no Discord: a divulgação, as compras, os feedbacks dos clientes, as vendas por aqui, jogos novos, contas novas no estoque e as atualizações do site.`,
	];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		// No topo: a mensagem com todos os produtos, repostada de tempos em tempos
		secao(
			`${icone('anuncio')} **Divulgação** · ${situacaoDaDivulgacao(guild)}\n-# Uma mensagem com todos os produtos da loja, montada por mim e postada de novo de tempos em tempos.`,
			botao(ID_DIV.abrir, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita'), desativado: !conectada }),
		),
		secao(
			`${icone('carrinho')} **Canal de compras** · ${situacaoDasCompras(guild)}\n-# Cada compra aprovada na loja aparece no canal escolhido, com um comprovante na cor do tema da loja.`,
			botao(ID_CMP.abrir, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita'), desativado: !conectada }),
		),
		secao(
			`${icone('estrela_cheia')} **Feedbacks do site** · ${situacaoDosFeedbacks(guild)}\n-# Cada avaliação nova da loja aparece no canal escolhido, com a nota em corações, o comentário e as fotos do cliente.`,
			botao(ID_AVS.abrir, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita'), desativado: !conectada }),
		),
	];
	// No lugar dos posts automáticos de "Produtos" (que agora ficam dentro das vendas, em Produtos novos)
	itens.push(
		secao(
			`${icone('carrinho')} **Vendas no Discord** · ${situacaoDasVendas(guild)}\n-# Os produtos do site à venda aqui: vitrine, posts de produto, estoque de agora, cupom, avisos de estoque e o cargo de cliente. O pagamento é no site.`,
			botao(ID_VND.abrir, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita'), desativado: !conectada }),
		),
	);
	for (const tipo of TIPOS_DE_POST) {
		if (tipo === 'outros') continue;
		const t = TEXTOS[tipo];
		itens.push(
			secao(
				`${icone(t.icone)} **${t.nome}** · ${situacao(guild, c[tipo])}\n-# ${t.resumo}`,
				botao(`${ID_PROD.tipo}:${tipo}`, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita'), desativado: !conectada }),
			),
		);
	}
	// As atualizações também dependem da loja: o endereço do site e o link de cada produto vêm dela
	itens.push(
		secao(
			`${icone('novidades')} **Atualizações do site** · ${situacaoDasAtualizacoes(guild)}\n-# Cada atualização nova da página Novidades do site vira um post com **Conferir Atualização**.`,
			botao(ID_ATU.abrir, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita'), desativado: !conectada }),
		),
	);
	if (!conectada) itens.push(texto(`${icone('loja')} **A loja ainda não está conectada.** O dono do bot toca em **Conectar loja** e cola a chave da API v2 da Ereemby.`));
	const botoes = [botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })];
	// Com a chave no .env, ela vale mais que a do painel: trocar por aqui não mudaria nada
	if (origemDaChave() !== 'env') {
		botoes.push(
			conectada
				? botao(ID_PROD.conectar, 'Chave da loja', { emoji: icone('chave') })
				: botao(ID_PROD.conectar, 'Conectar loja', { estilo: ButtonStyle.Success, emoji: icone('loja') }),
		);
	}
	return painel(container(itens), linha(...botoes));
}

// ---------- Jogos e Contas ----------

/** Aviso quando o cargo escolhido não pode ser marcado no canal dos posts. */
export function avisoDoCargo(guild: Guild, cfg: Pick<ConfigPostagem, 'cargoId' | 'canalId'>): string | null {
	const problema = problemaDaMencao(guild, cfg.cargoId, cfg.canalId);
	return problema && `${icone('aviso')} ${maiuscula(problema)}.`;
}

/** Os itens que dá para postar agora: os mais novos com estoque, dos produtos acompanhados (nos de Produtos, os produtos que podem virar post). */
const paraPostar = (cat: Catalogo, c: ConfigProdutos, tipo: TipoDePost) =>
	tipo === 'outros'
		? produtosParaPostar(cat, c)
		: itensDaLoja(cat, c[tipo].produtos)
				.filter(temEstoque)
				.sort((a, b) => b.criadoEm - a.criadoEm);

const nomeDoItem = (x: ItemDaLoja, tipo: TipoDePost) => (tipo === 'contas' ? nomeDaConta(x) : x.nome);
const descricaoDoItem = (x: ItemDaLoja) =>
	`${x.aPartirDe ? 'a partir de ' : ''}${formatarPreco(x.preco, x.moeda)}${x.qtd !== null ? ` · ${plural(x.qtd, 'unidade', 'unidades')}` : ''}`;

/** Posts de Produtos: o que fica de fora (jogos da Steam, contas e as categorias marcadas), com o menu das categorias. */
function secaoDeFora(c: ConfigProdutos, cat: Catalogo | undefined): ItemDoContainer[] {
	const linhas = [
		`${icone('proibido')} **Ficam de fora**`,
		'-# Os jogos da Steam, as contas (“conta” no nome), os produtos dos posts de Jogos e de Contas e os das categorias marcadas abaixo não viram post aqui.',
	];
	if (!cat) return [texto([...linhas, '-# Abra de novo para ver as categorias da loja.'].join('\n'))];
	const fora = categoriasDeFora(cat, c.outros);
	const aVenda = cat.produtos.filter((p) => p.active);
	const deFora = aVenda.filter((p) => motivoDeFora(p, cat, c, fora)).map((p) => trecho(p.name, 40));
	linhas.push(
		deFora.length
			? `-# Hoje ficam de fora ${deFora.length} dos ${plural(aVenda.length, 'produto', 'produtos')} à venda: ${listaCurta(deFora, 6)}.`
			: `-# Hoje nenhum dos ${plural(aVenda.length, 'produto', 'produtos')} à venda fica de fora.`,
	);
	const categorias = [...cat.categorias].slice(0, 25);
	if (!categorias.length) return [texto([...linhas, '-# A loja não tem categorias.'].join('\n'))];
	const quantos = (id: string) => cat.produtos.filter((p) => p.category_id === id).length;
	return [
		texto(linhas.join('\n')),
		linha(
			lista(
				`${ID_PROD.fora}:outros`,
				...categorias.map(([id, nome]) =>
					opcao(id, nome || 'Sem nome', { emoji: icone(fora.has(id) ? 'proibido' : 'pacote'), descricao: plural(quantos(id), 'produto', 'produtos'), padrao: fora.has(id) }),
				),
			)
				.setMinValues(0)
				.setMaxValues(categorias.length)
				.setPlaceholder('Nenhuma categoria fica de fora'),
		),
	];
}

export function painelTipo(guild: Guild, tipo: TipoDePost, aviso?: string): Painel {
	const c = lerProdutos(guild.id);
	const cfg = c[tipo];
	const t = TEXTOS[tipo];
	const cat = buscarCatalogo.agora();
	const conectada = lojaConfigurada();
	const falta = pendenciasDosPosts(guild, cfg, tipo);
	const topo = [`## ${icone(t.icone)} Posts de ${t.nome}`, `-# ${t.explicacao}`];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (cfg.ativo) {
		status = `${icone('cor_verde')} **Ligado**\n-# Olho a loja a cada ${Math.round(INTERVALO_PRODUTOS / 60_000)} minutos. O que já estava à venda quando liguei não vira post.`;
		acao = botao(`${ID_PROD.ligar}:${tipo}`, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligado**\n-# ${!conectada ? 'A loja ainda não está conectada.' : falta.length ? 'Configure abaixo e depois ligue.' : 'Tudo pronto: toque em **Ligar**.'}`;
		acao = botao(`${ID_PROD.ligar}:${tipo}`, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: !conectada || falta.length > 0 });
	}
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;

	const canal = new ChannelSelectMenuBuilder()
		.setCustomId(`${ID_PROD.canal}:${tipo}`)
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal dos posts');
	if (canalDeTexto(guild, cfg.canalId)) canal.setDefaultChannels(cfg.canalId!);
	const cargo = new RoleSelectMenuBuilder().setCustomId(`${ID_PROD.cargo}:${tipo}`).setMinValues(0).setMaxValues(1).setPlaceholder('Ninguém é marcado');
	if (cfg.cargoId && guild.roles.cache.has(cfg.cargoId)) cargo.setDefaultRoles(cfg.cargoId);

	let produtos: string;
	if (!cfg.produtos.length) produtos = `${icone('pacote')} **Produtos acompanhados**\n-# Nenhum ainda. Toque em **Escolher**.`;
	else {
		const nomes = cat ? nomesDosProdutos(cat, cfg.produtos) : [];
		const sairam = cat ? cfg.produtos.length - nomes.length : 0;
		produtos = [
			`${icone('pacote')} **Produtos acompanhados (${cfg.produtos.length})**`,
			cat ? listaCurta(nomes.map((n) => trecho(n, 40)), 8) || '—' : plural(cfg.produtos.length, 'produto', 'produtos'),
			...(sairam ? [`-# ${icone('aviso')} ${plural(sairam, 'deles não existe', 'deles não existem')} mais na loja.`] : []),
			`-# ${t.produtos}`,
		].join('\n');
	}

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('canal')} **Canal dos posts**`),
		linha(canal),
		...(tipo === 'outros'
			? secaoDeFora(c, cat)
			: [secao(produtos, botao(`${ID_PROD.produtos}:${tipo}:0`, 'Escolher', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: !conectada }))]),
		temAparencia(tipo)
			? secao(
					`${icone('aparencia')} **Aparência do post**\n-# ${resumoDaAparencia(tipo, c[tipo])}`,
					botao(`${ID_PROD.aparencia}:${tipo}`, 'Personalizar', { emoji: icone('customizar') }),
				)
			: secao(`${icone('aparencia')} **Cor da barra:** \`${corHex(cfg.cor)}\`\n-# Cada post sai com a cor que mais aparece no banner da conta. Esta só vale quando o banner não dá para ler.`, botao(`${ID_PROD.cor}:${tipo}`, 'Mudar cor', { emoji: icone('editar') })),
		...(tipo === 'contas' ? [secaoDoBrawl()] : []),
		texto(`${icone('sino')} **Cargo para marcar**\n-# Marco esse cargo em cada post. Deixe vazio para não marcar ninguém.`),
		linha(cargo),
	];
	const cargoComProblema = avisoDoCargo(guild, cfg);
	if (cargoComProblema) itens.push(texto(`-# ${cargoComProblema}`));

	const aVenda = cat && (tipo === 'outros' || cfg.produtos.length) ? paraPostar(cat, c, tipo).slice(0, 25) : [];
	if (aVenda.length) {
		itens.push(
			separador(),
			texto(`${icone('enviar')} **Postar agora**\n-# Escolha um item para postar agora no canal, fora da vez.`),
			linha(
				lista(`${ID_PROD.postar}:${tipo}`, ...aVenda.map((x) => opcao(x.id, nomeDoItem(x, tipo), { emoji: icone(t.icone), descricao: descricaoDoItem(x) })))
					.setPlaceholder('Escolha um item para postar…')
					.setDisabled(!!problemaDoCanalDosPosts(guild, cfg)),
			),
		);
	}
	if (cfg.historico.length) {
		itens.push(
			separador(),
			texto(`${icone('logs')} **Últimos posts**\n${cfg.historico.map((h) => `<t:${segundos(h.em)}:d> **${trecho(h.nome, 60)}** · [ver](${h.url})`).join('\n')}`),
		);
	}
	if (!conectada) itens.push(texto(`-# ${icone('loja')} ${comoConectarALoja()}`));
	else if (falta.length) itens.push(texto(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`));

	return painel(
		container(itens, cfg.cor),
		linha(
			// Os posts de Produtos novos ficam dentro das Vendas no Discord
			botao(tipo === 'outros' ? ID_VND.abrir : ID_PROD.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_PROD.previa}:${tipo}`, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !conectada || (tipo !== 'outros' && !cfg.produtos.length) }),
		),
	);
}

// ---------- Aparência dos posts de Produtos e de Jogos ----------

/** O que muda entre a aparência dos posts de Produtos e a dos de Jogos. */
const APARENCIA: Record<TipoComAparencia, { padrao: Readonly<TextosDoJogo>; cor: number; palavras: readonly (readonly [string, string])[]; coisa: string; imagem: string }> = {
	outros: { padrao: PADRAO_TEXTOS_PRODUTO, cor: COR_PRODUTOS, palavras: PALAVRAS_DO_PRODUTO, coisa: 'produto', imagem: 'imagem' },
	jogos: { padrao: PADRAO_TEXTOS_JOGO, cor: COR_JOGOS, palavras: PALAVRAS_DO_JOGO, coisa: 'jogo', imagem: 'capa' },
};

const corDaFaixa = (tipo: TipoComAparencia, cfg: Pick<ConfigJogos, 'corDaCapa' | 'cor'>) =>
	cfg.corDaCapa ? `a da ${APARENCIA[tipo].imagem} de cada ${APARENCIA[tipo].coisa}` : `\`${corHex(cfg.cor)}\``;
const resumoDaAparencia = (tipo: TipoComAparencia, cfg: Pick<ConfigJogos, 'corDaCapa' | 'cor' | 'textos'>) =>
	`Cor: ${corDaFaixa(tipo, cfg)} · botão “${trecho(cfg.textos.botao, 30)}” · textos que você pode mudar`;
const ehPadrao = (tipo: TipoComAparencia, cfg: Pick<ConfigJogos, 'corDaCapa' | 'cor' | 'textos'>) => {
	const a = APARENCIA[tipo];
	return cfg.corDaCapa && cfg.cor === a.cor && (Object.keys(a.padrao) as (keyof TextosDoJogo)[]).every((k) => cfg.textos[k] === a.padrao[k]);
};
/** Como está cada parte do post: no padrão, mudada ou tirada. */
const estado = (tipo: TipoComAparencia, t: TextosDoJogo, k: keyof TextosDoJogo, sem: string) =>
	!t[k].trim() ? sem : t[k] === APARENCIA[tipo].padrao[k] ? 'padrão' : 'mudado';

/** Os textos, o botão e a cor dos posts de Produtos ou de Jogos (/painel → Produtos → Produtos ou Jogos → Personalizar). */
export function painelAparencia(guild: Guild, tipo: TipoComAparencia, aviso?: string): Painel {
	const cfg = lerProdutos(guild.id)[tipo];
	const a = APARENCIA[tipo];
	const t = cfg.textos;
	const topo = [`## ${icone('customizar')} Aparência dos posts de ${TEXTOS[tipo].nome}`, '-# Os textos, o botão e a cor dos posts. Vale para os próximos posts.'];
	if (aviso) topo.push(aviso);
	const linhasDaLista = t.lista.split('\n').filter((l) => l.trim()).length;
	const lista = linhasDaLista ? `${estado(tipo, t, 'lista', '')} (${plural(linhasDaLista, 'linha', 'linhas')})` : 'sem lista';
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			[
				`${icone('texto')} **Textos e botão**`,
				`-# Destaque: ${estado(tipo, t, 'destaque', 'sem destaque')} · Lista: ${lista} · Rodapé: ${estado(tipo, t, 'rodape', 'sem rodapé')}`,
				`-# Botão: “${trecho(t.botao, 40)}”, que leva direto para a página do ${a.coisa} no site.`,
			].join('\n'),
			botao(`${ID_PROD.textos}:${tipo}`, 'Editar textos', { emoji: icone('editar') }),
		),
		secao(
			`${icone('aparencia')} **Cor da barra:** ${corDaFaixa(tipo, cfg)}\n-# ${cfg.corDaCapa ? `Cada post sai com a cor que mais aparece na ${a.imagem} do ${a.coisa}.` : 'Todos os posts saem com essa cor.'}`,
			botao(`${ID_PROD.cor}:${tipo}`, 'Mudar cor', { emoji: icone('editar') }),
		),
		separador(),
		texto(
			[
				`${icone('info')} **Palavras que eu troco nos textos**`,
				a.palavras.map(([palavra, oQue]) => `\`${palavra}\` ${oQue}`).join(' · '),
				'-# Em maiúsculas (`{LOJA}`), o valor sai em maiúsculas. Ícones também funcionam: `:raio:`, `:cadeado:`... Linhas com `{qtd}` ou `{unidades}` somem quando a loja não controla o estoque.',
			].join('\n'),
		),
	];
	return painel(
		container(itens, cfg.corDaCapa ? a.cor : cfg.cor),
		linha(
			botao(`${ID_PROD.tipo}:${tipo}`, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_PROD.previa}:${tipo}:aparencia`, 'Prévia', {
				estilo: ButtonStyle.Primary,
				emoji: icone('olho'),
				desativado: !lojaConfigurada() || (tipo === 'jogos' && !cfg.produtos.length),
			}),
			botao(`${ID_PROD.padrao}:${tipo}`, 'Restaurar padrão', { emoji: icone('repetir'), desativado: ehPadrao(tipo, cfg) }),
		),
	);
}

function modalTextos(tipo: TipoComAparencia, t: TextosDoJogo) {
	const a = APARENCIA[tipo];
	return new ModalBuilder()
		.setCustomId(`${MODAL_PROD.textos}:${tipo}`)
		.setTitle(`Textos dos posts de ${TEXTOS[tipo].nome}`)
		.addTextDisplayComponents(texto(`-# Palavras: ${a.palavras.map(([palavra]) => `\`${palavra}\``).join(' ')} · ícones como \`:raio:\` (a lista completa está no painel).`))
		.addLabelComponents(
			rotulo('Destaque', `A linha logo abaixo do nome do ${a.coisa}. Vazio = sem essa linha.`).setTextInputComponent(
				campo('destaque', { max: 150, dica: a.padrao.destaque, valor: t.destaque }),
			),
			rotulo('Lista', 'Uma vantagem por linha. Vazio = sem a lista.').setTextInputComponent(
				campo('lista', { longo: true, max: 1000, dica: a.padrao.lista.replace(/\n/g, ' · '), valor: t.lista }),
			),
			rotulo('Rodapé', 'O texto pequeno no fim do post. Vazio = sem rodapé.').setTextInputComponent(campo('rodape', { max: 150, dica: a.padrao.rodape, valor: t.rodape })),
			rotulo('Texto do botão', `O botão leva direto para a página do ${a.coisa} no site.`).setTextInputComponent(
				campo('botao', { max: 40, obrigatorio: true, dica: a.padrao.botao, valor: t.botao }),
			),
		);
}

/** O que alguém escreveu nos textos quando não deu para salvar (para preencher de novo), por servidor, pessoa e tipo. */
const tentativasTextos = new Map<string, TextosDoJogo>();

// ---------- Escolher os produtos ----------

/** Os produtos da loja, na ordem dela (os desativados no fim). */
const produtosDaLoja = (cat: Catalogo): Produto[] => [...cat.produtos.filter((p) => p.active), ...cat.produtos.filter((p) => !p.active)];

/** Bolinha do estoque: verde com estoque, vermelha sem, amarela quando a loja não controla, cinza desativado. */
function bolinha(cat: Catalogo, p: Produto) {
	if (!p.active) return icone('cor_cinza');
	const itens = itensDoProduto(cat, p);
	if (itens.length && itens.every((x) => x.qtd === null)) return icone('cor_amarelo');
	return icone(itens.some(temEstoque) ? 'cor_verde' : 'cor_vermelho');
}

function descricaoDoProduto(cat: Catalogo, p: Produto) {
	if (!p.active) return 'Desativado na loja';
	const itens = itensDoProduto(cat, p);
	const partes = [p.has_variants ? plural(itens.length, 'variação', 'variações') : 'sem variações'];
	const categoria = cat.categorias.get(p.category_id ?? '');
	if (categoria) partes.push(categoria);
	const controlados = itens.filter((x) => x.qtd !== null);
	if (controlados.length) partes.push(`estoque ${controlados.reduce((n, x) => n + (x.qtd ?? 0), 0).toLocaleString('pt-BR')}`);
	return partes.join(' · ');
}

export function painelEscolher(guild: Guild, tipo: TipoDePost, cat: Catalogo, pagina: number, aviso?: string): Painel {
	const cfg = lerProdutos(guild.id)[tipo];
	const daLoja = produtosDaLoja(cat);
	const paginas = Math.max(1, Math.ceil(daLoja.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const aqui = daLoja.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const escolhidos = new Set(cfg.produtos);

	const topo = [`## ${icone('pacote')} Produtos dos posts de ${TEXTOS[tipo].nome}`, `-# Marque os produtos que eu acompanho. ${TEXTOS[tipo].produtos}`];
	if (aviso) topo.push(aviso);
	const nomes = daLoja.filter((x) => escolhidos.has(x.id)).map((x) => trecho(x.name, 40));
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(nomes.length ? `**Acompanhados (${nomes.length}):** ${listaCurta(nomes, 25)}` : '**Nenhum produto escolhido ainda.**'),
	];
	if (aqui.length) {
		itens.push(
			linha(
				lista(
					`${ID_PROD.escolher}:${tipo}:${p}`,
					...aqui.map((x) => opcao(x.id, x.name.trim() || 'Sem nome', { emoji: bolinha(cat, x), descricao: descricaoDoProduto(cat, x), padrao: escolhidos.has(x.id) })),
				)
					.setMinValues(0)
					.setMaxValues(aqui.length)
					.setPlaceholder(`Página ${p + 1}/${paginas} · marque os produtos`),
			),
			texto(`-# ${icone('cor_verde')} com estoque · ${icone('cor_vermelho')} sem estoque · ${icone('cor_amarelo')} a loja não controla o estoque · ${icone('cor_cinza')} desativado`),
		);
	} else itens.push(texto(`${icone('info')} A loja ainda não tem nenhum produto.`));

	return painel(
		container(itens, cfg.cor),
		linha(
			botao(`${ID_PROD.produtos}:${tipo}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_PROD.produtos}:${tipo}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(`${ID_PROD.sugerir}:${tipo}`, 'Usar sugestão', { emoji: icone('brilho') }),
		),
		linha(botao(`${ID_PROD.tipo}:${tipo}`, 'Voltar', { emoji: icone('voltar') })),
	);
}

/** O que fica escolhido depois de marcar uma página (o que está nas outras páginas não muda). */
function aplicarEscolha(cfg: ConfigPostagem, cat: Catalogo, pagina: number, valores: string[]) {
	const daLoja = produtosDaLoja(cat);
	const naLoja = new Set(daLoja.map((x) => x.id));
	const daPagina = new Set(daLoja.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map((x) => x.id));
	const marcados = new Set(valores.filter((v) => daPagina.has(v)));
	const sairam = cfg.produtos.filter((id) => !naLoja.has(id));
	const produtos = [...cfg.produtos.filter((id) => naLoja.has(id) && (!daPagina.has(id) || marcados.has(id))), ...[...marcados].filter((id) => !cfg.produtos.includes(id))];
	const avisos = [`${icone('sucesso')} ${plural(produtos.length, 'produto acompanhado', 'produtos acompanhados')}.`];
	if (sairam.length) avisos.push(`${icone('info')} Tirei ${plural(sairam.length, 'produto que não existe', 'produtos que não existem')} mais na loja.`);
	return { produtos, aviso: avisos.join('\n') };
}

/** O dono do bot mandou o formulário da chave vazio, com uma chave guardada pelo painel: quer tirar ela (eu pergunto antes). */
const pediuParaTirar = async (i: ModalSubmitInteraction<'cached'>, origem: string | null) =>
	origem === 'painel' && !i.fields.getTextInputValue('chave').trim() && (await ehDonoDoBot(i.client, i.user.id));

/** O formulário da chave da loja (o Tema da loja usa o mesmo, com outro customId). */
export function modalChave(temChave: boolean, customId: string = MODAL_PROD.chave) {
	const linhas = [
		'Cole a chave da API **v2** da sua loja (painel da Ereemby → API), com a permissão **products:read**. Para o **Canal de compras**, também **orders:read** (e **customers:read** para mostrar quem comprou). Para as **Vendas no Discord**, **coupons:read**, **orders:read** e **customers:read**.',
		'-# Eu só leio: nunca mexo nos produtos, nos cupons, no estoque ou nos pedidos. O que foi entregue aos clientes eu descarto na hora. A chave fica guardada só no bot e não aparece em nenhum painel.',
	];
	if (temChave) linhas.push('-# Deixe vazio para desconectar a loja.');
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle('Conectar a loja da Ereemby')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('Chave da API', 'A chave v2 que você criou no painel da Ereemby, na página de API.').setTextInputComponent(campo('chave', { dica: 'Cole a chave aqui', max: 200, obrigatorio: !temChave })),
		);
}

const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) conecta a loja: a chave vale para o bot inteiro.`;
const CHAVE_NO_ENV = () => `${icone('info')} A chave em uso está no .env (EREEMBY_API_KEY) e vale mais que a do painel. Para trocar, mude ela lá e reinicie o bot.`;

// ---------- A chave do Brawl Stars (os botões Brawlers e Classes das contas) ----------

const SO_O_DONO_BRAWL = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) coloca a chave do Brawl Stars: ela vale para o bot inteiro.`;
const BRAWL_NO_ENV = () => `${icone('info')} A chave do Brawl Stars em uso está no .env (BRAWL_STARS_API_KEY) e vale mais que a do painel. Para trocar, mude ela lá e reinicie o bot.`;

/** No painel de Contas: a chave da API do Brawl Stars, que liga os botões Brawlers e Classes. */
function secaoDoBrawl(): ItemDoContainer {
	const origem = origemDaChaveDoBrawl();
	const situacao = origem === 'env' ? 'chave no .env' : origem === 'painel' ? 'conectado' : 'sem chave';
	return secao(
		`${icone('trofeu')} **Brawl Stars** · ${situacao}\n-# Com a chave da API do Brawl Stars, as contas que têm a tag do jogador na descrição ganham os botões **Brawlers** e **Classes**, com o perfil de verdade.`,
		botao(`${ID_PROD.brawl}:contas`, origem === 'painel' ? 'Trocar chave' : 'Conectar', { emoji: icone('chave'), estilo: origem ? ButtonStyle.Secondary : ButtonStyle.Success, desativado: origem === 'env' }),
	);
}

/** O formulário da chave da API do Brawl Stars (nunca vem preenchido). */
export function modalBrawl(temChave: boolean) {
	const linhas = [
		'1. Entre em **developer.brawlstars.com** com a sua conta da Supercell e crie uma chave (**My Account → Create New Key**).',
		`2. Em **Allowed IP addresses**, coloque **${IP_DO_PROXY}**: é o IP fixo do proxy da RoyaleAPI, por onde o bot pergunta (a hospedagem do bot não tem IP fixo).`,
		'3. Copie o token da chave e cole aqui.',
		'-# O bot só lê os perfis públicos dos jogadores. A chave fica guardada só no bot e não aparece em nenhum painel.',
	];
	if (temChave) linhas.push('-# Deixe vazio para tirar a chave.');
	return new ModalBuilder()
		.setCustomId(`${MODAL_PROD.brawl}:contas`)
		.setTitle('Chave da API do Brawl Stars')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('Token da chave', 'O token da chave criada em developer.brawlstars.com.').setTextInputComponent(campo('chave', { longo: true, dica: 'Cole o token aqui', max: 2000, obrigatorio: !temChave })),
		);
}

/** A chave colada no formulário: confere na API do Brawl Stars antes de guardar. */
async function usarChaveDoBrawl(i: ModalSubmitInteraction<'cached'>): Promise<string> {
	if (!(await ehDonoDoBot(i.client, i.user.id))) return SO_O_DONO_BRAWL();
	if (origemDaChaveDoBrawl() === 'env') return BRAWL_NO_ENV();
	const chave = i.fields.getTextInputValue('chave').trim();
	if (!chave) return `${icone('aviso')} Cole o token da chave do Brawl Stars.`;
	if (/\s/.test(chave)) return `${icone('aviso')} O token não tem espaços nem quebras de linha: copie de novo, só o token.`;
	await i.deferUpdate();
	try {
		await conectarBrawl(chave);
		return `${icone('sucesso')} Chave do Brawl Stars conectada! As contas com a tag do jogador na descrição (como “Tag: #8LQ9URJ2Y”) ganham os botões **Brawlers** e **Classes** nos próximos posts.`;
	} catch (e) {
		return `${icone('aviso')} Não consegui usar a chave: ${e instanceof ErroDoBrawl ? e.message : 'a API do Brawl Stars não respondeu'}.`;
	}
}

async function salvarChaveDoBrawl(i: ModalSubmitInteraction<'cached'>) {
	if (await pediuParaTirar(i, origemDaChaveDoBrawl())) {
		return mostrar(
			i,
			painelConfirmar({
				emoji: icone('chave'),
				titulo: 'Tirar a chave do Brawl Stars?',
				linhas: ['Os próximos posts de contas de Brawl Stars mostram só a lista da descrição, sem os botões **Brawlers** e **Classes**.', '-# Para voltar atrás, será preciso colar uma chave de novo.'],
				sim: { id: `${ID_PROD.brawlTirar}:contas`, rotulo: 'Tirar chave' },
				nao: { id: `${ID_PROD.tipo}:contas` },
				emojiVoltar: icone('voltar'),
			}),
		);
	}
	const aviso = await usarChaveDoBrawl(i);
	return mostrar(i, painelTipo(i.guild, 'contas', aviso));
}

function modalCor(tipo: TipoDePost, cor: number, daCapa = false) {
	if (temAparencia(tipo)) {
		const a = APARENCIA[tipo];
		return new ModalBuilder()
			.setCustomId(`${MODAL_PROD.cor}:${tipo}`)
			.setTitle(`Cor dos posts de ${TEXTOS[tipo].nome}`)
			.addTextDisplayComponents(texto('A faixa colorida do lado esquerdo dos posts. Vale para os próximos posts.'))
			.addLabelComponents(
				rotulo('Cor', `Vazio = a cor que mais aparece na ${a.imagem} de cada ${a.coisa}. Ou um código, como #895CF5.`).setTextInputComponent(
					campo('cor', { dica: `Vazio = a cor da ${a.imagem} de cada ${a.coisa}`, max: 7, valor: daCapa ? '' : corHex(cor) }),
				),
			);
	}
	const padrao = corHex(padraoProdutos()[tipo].cor);
	return new ModalBuilder()
		.setCustomId(`${MODAL_PROD.cor}:${tipo}`)
		.setTitle(`Cor dos posts de ${TEXTOS[tipo].nome}`)
		.addTextDisplayComponents(texto('A cor da faixa do lado esquerdo dos posts. Vale para os próximos posts.'))
		.addLabelComponents(rotulo('Cor', `Em hexadecimal, como ${padrao}. Deixe vazio para a cor padrão.`).setTextInputComponent(campo('cor', { dica: padrao, max: 7, valor: corHex(cor) })));
}

// ---------- Interações ----------

/** Painel de Produtos ("prod:") e os botões dos posts ("loja:", qualquer pessoa usa). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith('loja:')) {
		if (i.isButton()) await tratarBotaoDoPost(i);
		return true;
	}
	if (!i.customId.startsWith('prod:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Lê os produtos da loja (avisando antes o Discord, porque pode demorar). `volta`: o painel dos avisos. */
async function comCatalogo(i: Componente, tipo: TipoDePost, seguir: (cat: Catalogo) => Promise<unknown>, volta = (aviso: string) => painelTipo(i.guild, tipo, aviso)) {
	if (!lojaConfigurada()) return mostrar(i, volta(`${icone('loja')} ${comoConectarALoja()}`));
	await i.deferUpdate();
	let cat: Catalogo;
	try {
		cat = await buscarCatalogo();
	} catch (e) {
		return mostrar(i, volta(`${icone('aviso')} Não consegui ler a loja: ${mensagemDoErro(e)}.`));
	}
	return seguir(cat);
}

/** Abre Produtos, Jogos ou Contas. Na primeira vez, Jogos e Contas já deixam escolhidos os produtos que parecem ser desse tipo. */
async function abrirTipo(i: Componente, tipo: TipoDePost) {
	if (!lojaConfigurada()) return mostrar(i, painelTipo(i.guild, tipo));
	await i.deferUpdate();
	let aviso: string | undefined;
	try {
		const cat = await buscarCatalogo();
		const cfg = lerProdutos(i.guildId)[tipo];
		if (tipo !== 'outros' && !cfg.escolheuProdutos && !cfg.produtos.length) {
			const sugeridos = sugerirProdutos(cat, tipo);
			if (sugeridos.length) {
				await mudarProdutosAcompanhados(i.guild, tipo, sugeridos, cat);
				aviso = `${icone('brilho')} Já deixei escolhidos ${listaCurta(nomesDosProdutos(cat, sugeridos).map((n) => `**${escapeMarkdown(n)}**`))}. Mude em **Escolher** se quiser.`;
			}
		}
	} catch (e) {
		aviso = `${icone('aviso')} Não consegui ler a loja: ${mensagemDoErro(e)}.`;
	}
	return mostrar(i, painelTipo(i.guild, tipo, aviso));
}

/** Um item para a prévia: o mais novo com estoque dos produtos acompanhados. */
function exemplo(cat: Catalogo, cfg: ConfigPostagem, tipo: TipoDePost): ItemDaLoja | null {
	const todos = itensDaLoja(cat, cfg.produtos).sort((a, b) => b.criadoEm - a.criadoEm);
	const comEstoque = todos.filter(temEstoque);
	const preferidos = tipo === 'contas' ? comEstoque.filter((x) => x.qtd !== null) : comEstoque;
	return preferidos[0] ?? comEstoque[0] ?? todos[0] ?? null;
}

/** Guarda o canal dos posts de Produtos, de Jogos ou de Contas. */
export function definirCanalDosPosts(guild: Guild, tipo: TipoDePost, id: string | null): string {
	const c = lerProdutos(guild.id);
	c[tipo].canalId = id;
	c[tipo].ultimoErro = null;
	salvarProdutos(guild.id, c);
	const problema = problemaDoCanalDosPosts(guild, c[tipo]);
	return problema ? `${icone('aviso')} Canal salvo, mas falta ${problema}.` : `${icone('sucesso')} Os posts de ${TEXTOS[tipo].nome} vão sair em <#${id}>.`;
}

/** Guarda o cargo marcado nos posts. */
export function definirCargoDosPosts(guild: Guild, tipo: TipoDePost, id: string | null): string {
	const c = lerProdutos(guild.id);
	c[tipo].cargoId = id;
	salvarProdutos(guild.id, c);
	return id ? `${icone('sino')} Vou marcar <@&${id}> em cada post.` : `${icone('sem_sino')} Não vou marcar ninguém nos posts.`;
}

async function tratarPainel(i: Componente) {
	const [, acao, tipo, extra] = i.customId.split(':');
	if (`prod:${acao}` === ID_PROD.inicio) return mostrar(i, painelProdutos(i.guild));
	if (`prod:${acao}` === ID_PROD.conectar) {
		if (!i.isButton()) return;
		if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelProdutos(i.guild, SO_O_DONO()));
		if (origemDaChave() === 'env') return mostrar(i, painelProdutos(i.guild, CHAVE_NO_ENV()));
		return i.showModal(modalChave(origemDaChave() === 'painel'));
	}
	if (`prod:${acao}` === ID_PROD.desconectar) {
		if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelProdutos(i.guild, SO_O_DONO()));
		if (origemDaChave() === 'painel') {
			desconectarLoja();
			void registrarEvento(i.guild, 'posts.loja', { titulo: 'Loja desconectada', cor: COR_DO_LOG.ruim, por: i.user.id });
		}
		return mostrar(i, painelProdutos(i.guild, `${icone('cor_vermelho')} Loja desconectada. Tudo o que lê a loja para até ela ser conectada de novo.`));
	}
	if (!ehTipo(tipo)) return;
	const t = TEXTOS[tipo];
	const voltar = (aviso?: string) => mostrar(i, painelTipo(i.guild, tipo, aviso));

	switch (`prod:${acao}`) {
		case ID_PROD.tipo:
			return abrirTipo(i, tipo);

		case ID_PROD.brawl: {
			if (!i.isButton()) return;
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO_BRAWL());
			if (origemDaChaveDoBrawl() === 'env') return voltar(BRAWL_NO_ENV());
			return i.showModal(modalBrawl(origemDaChaveDoBrawl() === 'painel'));
		}
		case ID_PROD.brawlTirar: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO_BRAWL());
			if (origemDaChaveDoBrawl() === 'painel') desconectarBrawl();
			return voltar(`${icone('cor_vermelho')} Chave do Brawl Stars tirada. Os próximos posts de contas de Brawl Stars mostram só a lista da descrição.`);
		}

		case ID_PROD.ligar: {
			const cfg = lerProdutos(i.guildId)[tipo];
			if (cfg.ativo) {
				await i.deferUpdate();
				await ligarPosts(i.guild, tipo, false);
				return voltar(`${icone('cor_vermelho')} Posts de ${t.nome} desligados. Os posts que já saíram ficam no canal${tipo === 'contas' ? ', mas não mudam mais para Vendido' : ''}.`);
			}
			if (!lojaConfigurada()) return voltar(`${icone('loja')} ${comoConectarALoja()}`);
			const falta = pendenciasDosPosts(i.guild, cfg, tipo);
			if (falta.length) return voltar(`${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`);
			await i.deferUpdate();
			const r = await ligarPosts(i.guild, tipo, true);
			const novos = tipo === 'outros' ? 'os produtos novos' : tipo === 'jogos' ? 'os jogos que entrarem na loja' : 'as contas que entrarem no estoque';
			const jaNaLoja =
				tipo === 'contas'
					? 'As contas que já estão no estoque não viram post'
					: tipo === 'outros'
						? `Os ${plural(r && 'vistos' in r ? r.vistos : 0, 'produto que já está', 'produtos que já estão')} na loja não viram post`
						: `Os ${plural(r && 'vistos' in r ? r.vistos : 0, 'item que já está', 'itens que já estão')} na loja não viram post`;
			const linhas =
				r && 'semLoja' in r
					? [`${icone('cor_verde')} Ligado! A loja não respondeu agora (${r.semLoja}): quando ela responder, eu marco o que já está à venda e só posto ${novos} depois disso.`]
					: [`${icone('cor_verde')} Ligado! ${jaNaLoja}: só ${novos} a partir de agora.`];
			linhas.push('-# Toque em **Prévia** para ver como os posts ficam.');
			return voltar(linhas.join('\n'));
		}

		case ID_PROD.canal: {
			if (!i.isChannelSelectMenu()) return;
			return voltar(definirCanalDosPosts(i.guild, tipo, i.values[0] ?? null));
		}
		case ID_PROD.cargo: {
			if (!i.isRoleSelectMenu()) return;
			const id = i.values[0] ?? null;
			if (id === i.guildId) return voltar(`${icone('aviso')} Não dá para marcar @everyone nos posts. Escolha um cargo comum.`);
			return voltar(definirCargoDosPosts(i.guild, tipo, id));
		}
		case ID_PROD.cor: {
			if (!i.isButton()) return;
			const c = lerProdutos(i.guildId);
			return i.showModal(modalCor(tipo, c[tipo].cor, temAparencia(tipo) && c[tipo].corDaCapa));
		}
		case ID_PROD.aparencia:
			if (!temAparencia(tipo)) return;
			return mostrar(i, painelAparencia(i.guild, tipo));
		case ID_PROD.textos: {
			if (!i.isButton() || !temAparencia(tipo)) return;
			const chave = `${i.guildId}:${i.user.id}:${tipo}`;
			const t = tentativasTextos.get(chave);
			tentativasTextos.delete(chave);
			return i.showModal(modalTextos(tipo, t ?? lerProdutos(i.guildId)[tipo].textos));
		}
		case ID_PROD.padrao:
			if (!temAparencia(tipo)) return;
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('repetir'),
					titulo: 'Voltar ao padrão?',
					linhas: [`Os textos, o botão e a cor que você escolheu para os posts de ${t.nome} são apagados.`, '-# Os posts que já saíram não mudam.'],
					sim: { id: `${ID_PROD.padraoSim}:${tipo}`, rotulo: 'Restaurar padrão' },
					nao: { id: `${ID_PROD.aparencia}:${tipo}` },
					emojiVoltar: icone('voltar'),
				}),
			);
		case ID_PROD.padraoSim: {
			if (!temAparencia(tipo)) return;
			const c = lerProdutos(i.guildId);
			c[tipo].textos = { ...APARENCIA[tipo].padrao };
			c[tipo].corDaCapa = true;
			c[tipo].cor = APARENCIA[tipo].cor;
			salvarProdutos(i.guildId, c);
			return mostrar(i, painelAparencia(i.guild, tipo, `${icone('repetir')} Os textos, o botão e a cor voltaram ao padrão.`));
		}
		case ID_PROD.fora: {
			if (!i.isStringSelectMenu() || tipo !== 'outros') return;
			const valores = i.values;
			return comCatalogo(i, tipo, async (cat) => {
				const c = lerProdutos(i.guildId);
				// As categorias que não couberam no menu (passou de 25) continuam como estavam
				const noMenu = new Set([...cat.categorias.keys()].slice(0, 25));
				const marcadas = valores.filter((id) => noMenu.has(id));
				const antes = c.outros.categoriasDeFora ?? categoriasDeJogosEContas(cat);
				c.outros.categoriasDeFora = [...antes.filter((id) => !noMenu.has(id)), ...marcadas];
				salvarProdutos(i.guildId, c);
				const nomes = marcadas.map((id) => `**${escapeMarkdown(cat.categorias.get(id) ?? id)}**`);
				return voltar(
					nomes.length
						? `${icone('proibido')} Ficam de fora os produtos novos de ${listaCurta(nomes)} (e os jogos da Steam e as contas dos outros posts).`
						: `${icone('info')} Nenhuma categoria fica de fora: só os jogos da Steam, as contas e os produtos dos posts de Jogos e de Contas.`,
				);
			});
		}

		case ID_PROD.produtos:
			if (tipo === 'outros') return;
			return comCatalogo(i, tipo, (cat) => mostrar(i, painelEscolher(i.guild, tipo, cat, Number(extra) || 0)));
		case ID_PROD.escolher: {
			if (!i.isStringSelectMenu() || tipo === 'outros') return;
			const valores = i.values;
			const pagina = Number(extra) || 0;
			return comCatalogo(i, tipo, async (cat) => {
				const r = aplicarEscolha(lerProdutos(i.guildId)[tipo], cat, pagina, valores);
				await mudarProdutosAcompanhados(i.guild, tipo, r.produtos, cat);
				return mostrar(i, painelEscolher(i.guild, tipo, cat, pagina, r.aviso));
			});
		}
		case ID_PROD.sugerir:
			if (tipo === 'outros') return;
			return comCatalogo(i, tipo, async (cat) => {
				const sugeridos = sugerirProdutos(cat, tipo);
				if (!sugeridos.length) return mostrar(i, painelEscolher(i.guild, tipo, cat, 0, `${icone('info')} Não achei produtos de ${t.nome.toLowerCase()} na loja: marque abaixo.`));
				await mudarProdutosAcompanhados(i.guild, tipo, sugeridos, cat);
				return mostrar(i, painelEscolher(i.guild, tipo, cat, 0, `${icone('brilho')} Escolhi ${listaCurta(nomesDosProdutos(cat, sugeridos).map((n) => `**${escapeMarkdown(n)}**`))}.`));
			});

		case ID_PROD.previa: {
			// Da aparência, os avisos voltam para ela
			const volta = (aviso: string) => (temAparencia(tipo) && extra === 'aparencia' ? painelAparencia(i.guild, tipo, aviso) : painelTipo(i.guild, tipo, aviso));
			return comCatalogo(
				i,
				tipo,
				async (cat) => {
					const c = lerProdutos(i.guildId);
					const item = tipo === 'outros' ? (produtosParaPostar(cat, c)[0] ?? null) : exemplo(cat, c[tipo], tipo);
					if (!item) {
						return mostrar(
							i,
							volta(
								tipo === 'outros'
									? `${icone('info')} A loja não tem nenhum produto à venda que vire post aqui para mostrar na prévia.`
									: `${icone('info')} Os produtos acompanhados não têm nenhum item à venda para mostrar na prévia.`,
							),
						);
					}
					const loja = await nomeDaLoja();
					let post;
					// O cartão da skin (contas de Minecraft) vai como anexo
					let anexos: { attachment: string; name: string }[] = [];
					let sobre = '';
					if (temAparencia(tipo)) {
						const dados = dadosDoJogo(i.guild, c[tipo], loja);
						const capa = await imagemDoJogo(item);
						const daCapa = dados.corDaCapa && capa ? await corDaCapa(capa) : null;
						const cor = daCapa ?? dados.cor;
						const imagem = APARENCIA[tipo].imagem;
						if (dados.corDaCapa) sobre = daCapa !== null ? ` · cor da ${imagem}: \`${corHex(cor)}\`` : ` · não consegui ler a cor da ${imagem}: usei \`${corHex(cor)}\``;
						post = mensagemDoJogo(item, capa, { ...dados, cor }, i.guild);
					} else {
						post = await postDaConta(item, contaDoItem(item, cat), codigoDoItem(siglaDaLoja(loja), item.id), 'venda', dadosDoPost(i.guild, c.contas, loja));
						anexos = post.files;
					}
					await i.followUp({
						components: [texto(`-# ${icone('olho')} Prévia com **${trecho(nomeDoItem(item, tipo), 80)}**${sobre}: é assim que os posts vão aparecer.`), ...post.components],
						files: anexos,
						flags: PRIVADA,
						allowedMentions: { parse: [] },
					});
				},
				volta,
			);
		}

		case ID_PROD.postar: {
			if (!i.isStringSelectMenu()) return;
			const itemId = i.values[0];
			if (!itemId) return;
			await i.deferUpdate();
			const r = await postarAgora(i.guild, tipo, itemId);
			return voltar('erro' in r ? `${icone('aviso')} Não consegui postar: ${r.erro}.` : `${icone('sucesso')} Postei **${trecho(r.nome, 80)}**: [ver o post](${r.url}).`);
		}
	}
}

/**
 * A chave colada no formulário: confere na Ereemby antes de guardar. Devolve o aviso para mostrar no
 * painel (`depois`: o que fazer em seguida, quando a loja conecta).
 */
export async function usarChaveDoFormulario(i: ModalSubmitInteraction<'cached'>, depois = ''): Promise<string> {
	if (!(await ehDonoDoBot(i.client, i.user.id))) return SO_O_DONO();
	if (origemDaChave() === 'env') return CHAVE_NO_ENV();
	const chave = i.fields.getTextInputValue('chave').trim();
	if (!chave) return `${icone('aviso')} Cole a chave da API para conectar a loja.`;
	if (/\s/.test(chave)) return `${icone('aviso')} A chave não tem espaços: copie de novo, só a chave.`;
	await i.deferUpdate();
	try {
		const loja = await conectarLoja(chave);
		void registrarEvento(i.guild, 'posts.loja', { titulo: 'Loja conectada', cor: COR_DO_LOG.bom, por: i.user.id, linhas: [['Loja', escrito(loja.name)]] });
		return `${icone('sucesso')} Loja **${escapeMarkdown(loja.name.trim() || 'da Ereemby')}** conectada!${depois}`;
	} catch (e) {
		return `${icone('aviso')} Não consegui conectar: ${mensagemDoErro(e)}.`;
	}
}

async function salvarChave(i: ModalSubmitInteraction<'cached'>) {
	if (await pediuParaTirar(i, origemDaChave())) {
		return mostrar(
			i,
			painelConfirmar({
				emoji: icone('loja'),
				titulo: 'Desconectar a loja?',
				linhas: [
					'Param até a loja ser conectada de novo: os posts de produtos, jogos e contas, as vendas, o canal de compras, a divulgação, as atualizações, o sorteio diário e os pontos das compras novas.',
					'-# As configurações continuam salvas. Para conectar de novo, será preciso colar uma chave da API.',
				],
				sim: { id: ID_PROD.desconectar, rotulo: 'Desconectar loja' },
				nao: { id: ID_PROD.inicio },
				emojiVoltar: icone('voltar'),
			}),
		);
	}
	const aviso = await usarChaveDoFormulario(i, ' Agora abra **Jogos** ou **Contas**.');
	return mostrar(i, painelProdutos(i.guild, aviso));
}

/** Os textos do post de jogo (ou de produto): só o botão é obrigatório. */
function salvarTextos(i: ModalSubmitInteraction<'cached'>, tipo: TipoComAparencia) {
	const t: TextosDoJogo = {
		destaque: i.fields.getTextInputValue('destaque').trim(),
		lista: i.fields
			.getTextInputValue('lista')
			.split('\n')
			.map((l) => l.trimEnd())
			.join('\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim(),
		rodape: i.fields.getTextInputValue('rodape').replace(/\s+/g, ' ').trim(),
		botao: i.fields.getTextInputValue('botao').replace(/\s+/g, ' ').trim(),
	};
	if (!t.botao) {
		tentativasTextos.set(`${i.guildId}:${i.user.id}:${tipo}`, t);
		return mostrar(i, painelAparencia(i.guild, tipo, `${icone('aviso')} Nada mudou: escreva o texto do botão. Toque em **Editar textos** de novo: o que você escreveu foi guardado.`));
	}
	const c = lerProdutos(i.guildId);
	c[tipo].textos = t;
	salvarProdutos(i.guildId, c);
	return mostrar(i, painelAparencia(i.guild, tipo, `${icone('sucesso')} Textos salvos. Vale para os próximos posts: toque em **Prévia** para ver como ficam.`));
}

/** A cor dos posts de jogo (ou de produto): vazio = a cor da capa de cada jogo (ou da imagem de cada produto). */
function salvarCorDaImagem(i: ModalSubmitInteraction<'cached'>, tipo: TipoComAparencia) {
	const a = APARENCIA[tipo];
	const valor = i.fields.getTextInputValue('cor').trim();
	const c = lerProdutos(i.guildId);
	if (!valor) {
		c[tipo].corDaCapa = true;
		salvarProdutos(i.guildId, c);
		return mostrar(i, painelAparencia(i.guild, tipo, `${icone('aparencia')} Cada post vai sair com a cor que mais aparece na ${a.imagem} do ${a.coisa}.`));
	}
	const cor = lerCorHex(valor);
	if (cor === null) {
		return mostrar(i, painelAparencia(i.guild, tipo, `${icone('aviso')} “${trecho(valor, 20)}” não é uma cor. Use o formato #895CF5, ou deixe vazio para usar a cor da ${a.imagem}.`));
	}
	c[tipo].corDaCapa = false;
	c[tipo].cor = cor;
	salvarProdutos(i.guildId, c);
	return mostrar(i, painelAparencia(i.guild, tipo, `${icone('aparencia')} Todos os posts vão sair com a cor \`${corHex(cor)}\`.`));
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const [, , formulario, tipo] = i.customId.split(':');
	if (`prod:m:${formulario}` === MODAL_PROD.chave) return salvarChave(i);
	if (`prod:m:${formulario}` === MODAL_PROD.brawl) return salvarChaveDoBrawl(i);
	if (!ehTipo(tipo)) return;
	if (`prod:m:${formulario}` === MODAL_PROD.textos) return temAparencia(tipo) ? salvarTextos(i, tipo) : undefined;
	if (`prod:m:${formulario}` !== MODAL_PROD.cor) return;
	if (temAparencia(tipo)) return salvarCorDaImagem(i, tipo);
	const valor = i.fields.getTextInputValue('cor').trim();
	const cor = valor ? lerCorHex(valor) : padraoProdutos()[tipo].cor;
	if (cor === null) return mostrar(i, painelTipo(i.guild, tipo, `${icone('aviso')} “${trecho(valor, 20)}” não é uma cor. Use o formato #895CF5.`));
	const c = lerProdutos(i.guildId);
	c[tipo].cor = cor;
	salvarProdutos(i.guildId, c);
	return mostrar(i, painelTipo(i.guild, tipo, `${icone('aparencia')} Cor dos posts: \`${corHex(cor)}\`${valor ? '' : ' (a padrão)'}. Vale para os próximos posts.`));
}

// ---------- Botões dos posts ----------

const avisoPrivado = (conteudo: string) => ({ components: [container([texto(conteudo)])], flags: PRIVADA, allowedMentions: { parse: [] as never[] } });

/** Comprar, as abas do vestiário e o Ver Capa: a resposta (só para quem tocou) usa a loja de agora. */
async function tratarBotaoDoPost(i: ButtonInteraction<'cached'>) {
	const [, acao, itemId = '', ...resto] = i.customId.split(':');
	const qual = `loja:${acao}`;
	if (qual !== ID_LOJA.comprar && qual !== ID_LOJA.aba && qual !== ID_LOJA.pagina && qual !== ID_LOJA.capa) return i.deferUpdate();
	await i.deferUpdate();
	if (!lojaConfigurada()) return i.followUp(mensagemExpirada('a loja não está mais conectada ao bot.'));
	let cat: Catalogo;
	try {
		cat = await buscarCatalogo();
	} catch {
		return i.followUp(avisoPrivado(`${icone('aviso')} A loja não respondeu agora. Tente de novo em instantes.`));
	}
	const item = acharItem(cat, itemId);
	if (!item) return i.followUp(mensagemExpirada('essa conta não está mais à venda.'));
	const loja = await nomeDaLoja();
	const cor = lerProdutos(i.guildId).contas.cor;

	if (qual === ID_LOJA.capa) {
		// O jogador de costas, com a capa (o cartão é montado na primeira vez e depois fica guardado)
		const pedido = pedidoDoCartao(contaDoItem(item, cat), codigoDoItem(siglaDaLoja(loja), item.id), cor, true);
		if (!pedido) return i.followUp(mensagemExpirada('essa conta não tem mais o nick na loja.'));
		const cartao = () => cartaoMinecraft(pedido).catch(() => null);
		if (await cartaoPronto(pedido)) return i.followUp(mensagemDaCapa(pedido, await cartao()));
		const espera = await i.followUp(mensagemMontandoCapa(pedido));
		const resposta = mensagemDaCapa(pedido, await cartao());
		try {
			return await i.editReply({ ...resposta, message: espera, flags: MessageFlags.IsComponentsV2 });
		} catch {
			return i.followUp(resposta);
		}
	}

	if (qual === ID_LOJA.aba || qual === ID_LOJA.pagina) {
		// ◀ ▶ trazem a página antes da aba; o botão da aba no post abre a primeira página
		const navegando = qual === ID_LOJA.pagina;
		const [paginaPedida, ...partes] = navegando ? resto : ['1', ...resto];
		const chave = partes.join(':');
		const conta = contaDoItem(item, cat);
		const codigo = codigoDoItem(siglaDaLoja(loja), item.id);
		let aba = abasDaConta(conta).find((a) => a.chave.slice(0, 30) === chave);
		let perfil: PedidoDeBanner['perfil'] = null;
		const extra: { nota?: string; aviso?: string } = {};
		/** A resposta que vai sendo trocada (buscando o perfil → montando a imagem → a imagem). */
		let espera: Message | null = null;
		const visao = visaoDaAba({ chave });
		if (visao) {
			// Brawlers e Classes: o perfil do jogador, da API do Brawl Stars (fica guardado por algumas horas)
			let r: ResultadoDoPerfil;
			if (!conta.tag) r = { perfil: null, motivo: 'a conta não tem mais a tag do jogador na loja' };
			else {
				const buscando = perfilDaTag(conta.tag);
				const rapido = await Promise.race([buscando, new Promise<null>((ok) => setTimeout(ok, 1500, null))]);
				if (!rapido && !navegando) espera = await i.followUp(mensagemBuscandoPerfil(abaDaVisao(visao), codigo, cor, conta.tag));
				r = rapido ?? (await buscando);
			}
			const reserva = conta.abas.find(ehListaDeBrawlers);
			if (r.perfil) {
				const jogo = await brawlersDoJogo();
				aba = abaDoPerfil(visao, r.perfil, jogo);
				perfil = resumoDoPerfil(visao, r.perfil, jogo);
				extra.nota = `${perfil.brawlers}${perfil.totalDeBrawlers ? ` de ${perfil.totalDeBrawlers}` : ''} brawlers · perfil ${r.perfil.tag} no jogo · dados de ${perfil.data}`;
			} else if (reserva) {
				// Sem o perfil (API fora do ar, chave errada...): a lista da descrição, com o aviso
				aba = reserva;
				extra.aviso = `-# ${icone('aviso')} O perfil do jogo não abriu agora (${r.motivo}): esta é a lista da descrição da conta.`;
			} else {
				const aviso = avisoPrivado(`${icone('aviso')} Não consegui abrir o perfil do jogador agora: ${r.motivo}.`);
				if (espera) {
					try {
						return await i.editReply({ ...aviso, message: espera, flags: MessageFlags.IsComponentsV2 });
					} catch {
						// A resposta sumiu: manda outra
					}
				}
				return i.followUp(aviso);
			}
		}
		if (!aba) return i.followUp(mensagemExpirada('essa lista mudou na loja.'));
		const pagina = paginaValida(aba, Number(paginaPedida));
		const categoria = cat.categorias.get(item.produto.category_id ?? '') ?? null;
		const pedido: PedidoDeBanner = { aba, codigo, loja, conta: nomeDaConta(item), categoria, pagina, campos: conta.campos, perfil };
		const nav = { itemId: item.id, pagina };
		const pronto = !aba.itens.length || bannerPronto(pedido);
		const mostrarAba = (banner: BannerGerado | null) => mensagemDaAba(aba, codigo, cor, banner, nav, extra);
		if (navegando) {
			// Troca a página na mesma mensagem; a imagem anterior sai junto (attachments vazio)
			const editar = (m: ReturnType<typeof mensagemDaAba>) => i.editReply({ ...m, attachments: [], flags: MessageFlags.IsComponentsV2 });
			let banner: BannerGerado | null | undefined;
			try {
				if (!pronto) await editar(mensagemMontandoAba(aba, codigo, cor, nav));
				banner = await bannerDaAba(pedido);
				return await editar(mostrarAba(banner));
			} catch {
				return i.followUp(mostrarAba(banner === undefined ? await bannerDaAba(pedido) : banner));
			}
		}
		/** Troca a resposta que já está lá (se der) ou manda uma nova. */
		const responder = async (m: ReturnType<typeof mensagemDaAba> | ReturnType<typeof mensagemMontandoAba>) => {
			if (espera) {
				try {
					return await i.editReply({ ...m, message: espera, flags: MessageFlags.IsComponentsV2 });
				} catch {
					// A resposta sumiu: manda outra
				}
			}
			return (espera = await i.followUp(m));
		};
		if (pronto) return responder(mostrarAba(await bannerDaAba(pedido)));
		// Primeira vez dessa aba: avisa que está montando e troca pela imagem quando ficar pronta
		await responder(mensagemMontandoAba(aba, codigo, cor, nav));
		return responder(mostrarAba(await bannerDaAba(pedido)));
	}
	if (item.qtd === 0) return i.followUp(avisoPrivado(`${icone('cadeado')} **Essa conta já foi vendida.**\n-# Fique de olho no canal: quando entrar uma nova, ela aparece aqui.`));
	return i.followUp(mensagemDeCompra(item, nomeDaConta(item), loja, cor));
}
