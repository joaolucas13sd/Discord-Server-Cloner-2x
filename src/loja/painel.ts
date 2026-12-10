import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ModalBuilder,
	PermissionFlagsBits,
	RoleSelectMenuBuilder,
	escapeMarkdown,
	type ButtonBuilder,
	type ButtonInteraction,
	type Guild,
	type ModalSubmitInteraction,
} from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot } from '../permissoes';
import type { ConfigPostagem } from '../tipos';
import {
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
import { PRIVADA, mensagemDaAba, mensagemDaConta, mensagemDeCompra, mensagemDoJogo, mensagemExpirada } from './cartoes';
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
import { situacaoDasAtualizacoes } from './atualizacoes';
import { ID_ATU, ID_LOJA, ID_PROD, MODAL_PROD } from './ids';
import { acharItem, codigoDoItem, imagemDoJogo, itensDaLoja, itensDoProduto, nomeDaConta, siglaDaLoja, temEstoque, type ItemDaLoja } from './itens';
import {
	INTERVALO_PRODUTOS,
	TIPOS_DE_POST,
	contaDoItem,
	dadosDoPost,
	lerProdutos,
	ligarPosts,
	mudarProdutosAcompanhados,
	nomeDaLoja,
	padraoProdutos,
	pendenciasDosPosts,
	postarAgora,
	problemaDoCanal,
	salvarProdutos,
	sugerirProdutos,
	type TipoDePost,
} from './produtos';

/** Painel de Produtos (/painel → Produtos): os posts de Jogos e de Contas, e os botões dos posts. */

const POR_PAGINA = 25;

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const listaCurta = (nomes: string[], max = 12) => (nomes.length > max ? `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}` : nomes.join(', '));
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));
const ehTipo = (t: string | undefined): t is TipoDePost => TIPOS_DE_POST.includes(t as TipoDePost);

const TEXTOS: Record<TipoDePost, { nome: string; icone: NomeIcone; resumo: string; explicacao: string; produtos: string }> = {
	jogos: {
		nome: 'Jogos',
		icone: 'jogo',
		resumo: 'Cada jogo novo na loja vira um post com a capa, as unidades e o link para comprar.',
		explicacao: 'Quando um jogo novo entra na loja (com estoque), eu posto ele no canal escolhido: capa, unidades e o link para comprar.',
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
	const topo = [`## ${icone('sacola')} Produtos`, `-# Posts automáticos da loja${loja ? ` **${escapeMarkdown(loja)}**` : ''}: jogos novos, contas novas no estoque e as atualizações do site.`];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	for (const tipo of TIPOS_DE_POST) {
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
	if (!cfg.cargoId) return null;
	const cargo = guild.roles.cache.get(cfg.cargoId);
	if (!cargo) return `${icone('aviso')} O cargo escolhido foi apagado: escolha outro ou deixe vazio.`;
	if (cargo.mentionable) return null;
	const eu = guild.members.me;
	const canal = canalDeTexto(guild, cfg.canalId);
	const pode = eu && (canal ? canal.permissionsFor(eu).has(PermissionFlagsBits.MentionEveryone) : eu.permissions.has(PermissionFlagsBits.MentionEveryone));
	return pode
		? null
		: `${icone('aviso')} ${cargo} não vai ser notificado: ative **Permitir que todos @mencionem este cargo** nele, ou me dê a permissão **Mencionar @everyone, @here e todos os cargos**.`;
}

/** Os itens que dá para postar agora: os mais novos com estoque, dos produtos acompanhados. */
const paraPostar = (cat: Catalogo, cfg: ConfigPostagem) =>
	itensDaLoja(cat, cfg.produtos)
		.filter(temEstoque)
		.sort((a, b) => b.criadoEm - a.criadoEm);

const nomeDoItem = (x: ItemDaLoja, tipo: TipoDePost) => (tipo === 'contas' ? nomeDaConta(x) : x.nome);
const descricaoDoItem = (x: ItemDaLoja) => `${formatarPreco(x.preco, x.moeda)}${x.qtd !== null ? ` · ${plural(x.qtd, 'unidade', 'unidades')}` : ''}`;

export function painelTipo(guild: Guild, tipo: TipoDePost, aviso?: string): Painel {
	const cfg = lerProdutos(guild.id)[tipo];
	const t = TEXTOS[tipo];
	const cat = buscarCatalogo.agora();
	const conectada = lojaConfigurada();
	const falta = pendenciasDosPosts(guild, cfg);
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
		secao(produtos, botao(`${ID_PROD.produtos}:${tipo}:0`, 'Escolher', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: !conectada })),
		secao(`${icone('aparencia')} **Cor da barra:** \`${corHex(cfg.cor)}\`\n-# A faixa colorida do lado esquerdo do post.`, botao(`${ID_PROD.cor}:${tipo}`, 'Mudar cor', { emoji: icone('editar') })),
		texto(`${icone('sino')} **Cargo para marcar**\n-# Marco esse cargo em cada post. Deixe vazio para não marcar ninguém.`),
		linha(cargo),
	];
	const cargoComProblema = avisoDoCargo(guild, cfg);
	if (cargoComProblema) itens.push(texto(`-# ${cargoComProblema}`));

	const aVenda = cat && cfg.produtos.length ? paraPostar(cat, cfg).slice(0, 25) : [];
	if (aVenda.length) {
		itens.push(
			separador(),
			texto(`${icone('enviar')} **Postar agora**\n-# Escolha um item para postar agora no canal, fora da vez.`),
			linha(
				lista(`${ID_PROD.postar}:${tipo}`, ...aVenda.map((x) => opcao(x.id, nomeDoItem(x, tipo), { emoji: icone(t.icone), descricao: descricaoDoItem(x) })))
					.setPlaceholder('Escolha um item para postar…')
					.setDisabled(!!problemaDoCanal(guild, cfg)),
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
			botao(ID_PROD.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_PROD.previa}:${tipo}`, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !conectada || !cfg.produtos.length }),
		),
	);
}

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

function modalChave(temChave: boolean) {
	const linhas = [
		'Cole a chave da API **v2** da sua loja (painel da Ereemby → API), com a permissão **products:read**.',
		'-# Eu só leio os produtos: nunca o estoque nem os pedidos. A chave fica guardada só no bot e não aparece em nenhum painel.',
	];
	if (temChave) linhas.push('-# Deixe vazio para desconectar a loja.');
	return new ModalBuilder()
		.setCustomId(MODAL_PROD.chave)
		.setTitle('Conectar a loja da Ereemby')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('Chave da API', 'A chave v2 que você criou no painel da Ereemby, na página de API.').setTextInputComponent(campo('chave', { dica: 'Cole a chave aqui', max: 200, obrigatorio: !temChave })),
		);
}

const SO_O_DONO = `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) conecta a loja: a chave vale para o bot inteiro.`;
const CHAVE_NO_ENV = `${icone('info')} A chave em uso está no .env (EREEMBY_API_KEY) e vale mais que a do painel. Para trocar, mude ela lá e reinicie o bot.`;

function modalCor(tipo: TipoDePost, cor: number) {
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

/** Lê os produtos da loja (avisando antes o Discord, porque pode demorar). */
async function comCatalogo(i: Componente, tipo: TipoDePost, seguir: (cat: Catalogo) => Promise<unknown>) {
	if (!lojaConfigurada()) return mostrar(i, painelTipo(i.guild, tipo, `${icone('loja')} ${comoConectarALoja()}`));
	await i.deferUpdate();
	let cat: Catalogo;
	try {
		cat = await buscarCatalogo();
	} catch (e) {
		return mostrar(i, painelTipo(i.guild, tipo, `${icone('aviso')} Não consegui ler a loja: ${mensagemDoErro(e)}.`));
	}
	return seguir(cat);
}

/** Abre Jogos ou Contas. Na primeira vez, já deixa escolhidos os produtos que parecem ser desse tipo. */
async function abrirTipo(i: Componente, tipo: TipoDePost) {
	if (!lojaConfigurada()) return mostrar(i, painelTipo(i.guild, tipo));
	await i.deferUpdate();
	let aviso: string | undefined;
	try {
		const cat = await buscarCatalogo();
		const cfg = lerProdutos(i.guildId)[tipo];
		if (!cfg.escolheuProdutos && !cfg.produtos.length) {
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

async function tratarPainel(i: Componente) {
	const [, acao, tipo, extra] = i.customId.split(':');
	if (`prod:${acao}` === ID_PROD.inicio) return mostrar(i, painelProdutos(i.guild));
	if (`prod:${acao}` === ID_PROD.conectar) {
		if (!i.isButton()) return;
		if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelProdutos(i.guild, SO_O_DONO));
		if (origemDaChave() === 'env') return mostrar(i, painelProdutos(i.guild, CHAVE_NO_ENV));
		return i.showModal(modalChave(origemDaChave() === 'painel'));
	}
	if (!ehTipo(tipo)) return;
	const t = TEXTOS[tipo];
	const voltar = (aviso?: string) => mostrar(i, painelTipo(i.guild, tipo, aviso));

	switch (`prod:${acao}`) {
		case ID_PROD.tipo:
			return abrirTipo(i, tipo);

		case ID_PROD.ligar: {
			const cfg = lerProdutos(i.guildId)[tipo];
			if (cfg.ativo) {
				await i.deferUpdate();
				await ligarPosts(i.guild, tipo, false);
				return voltar(`${icone('cor_vermelho')} Posts de ${t.nome} desligados. Os posts que já saíram ficam no canal${tipo === 'contas' ? ', mas não mudam mais para Vendido' : ''}.`);
			}
			if (!lojaConfigurada()) return voltar(`${icone('loja')} ${comoConectarALoja()}`);
			const falta = pendenciasDosPosts(i.guild, cfg);
			if (falta.length) return voltar(`${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`);
			await i.deferUpdate();
			const r = await ligarPosts(i.guild, tipo, true);
			const novos = tipo === 'jogos' ? 'os jogos que entrarem na loja' : 'as contas que entrarem no estoque';
			const linhas =
				r && 'semLoja' in r
					? [`${icone('cor_verde')} Ligado! A loja não respondeu agora (${r.semLoja}): quando ela responder, eu marco o que já está à venda e só posto ${novos} depois disso.`]
					: [
							`${icone('cor_verde')} Ligado! ${tipo === 'jogos' ? `Os ${plural(r?.vistos ?? 0, 'item que já está', 'itens que já estão')} na loja não viram post` : 'As contas que já estão no estoque não viram post'}: só ${novos} a partir de agora.`,
						];
			linhas.push('-# Toque em **Prévia** para ver como os posts ficam.');
			return voltar(linhas.join('\n'));
		}

		case ID_PROD.canal: {
			if (!i.isChannelSelectMenu()) return;
			const c = lerProdutos(i.guildId);
			c[tipo].canalId = i.values[0] ?? null;
			c[tipo].ultimoErro = null;
			salvarProdutos(i.guildId, c);
			const problema = problemaDoCanal(i.guild, c[tipo]);
			return voltar(problema ? `${icone('aviso')} Canal salvo, mas falta ${problema}.` : `${icone('sucesso')} Os posts de ${t.nome} vão sair em <#${c[tipo].canalId}>.`);
		}
		case ID_PROD.cargo: {
			if (!i.isRoleSelectMenu()) return;
			const id = i.values[0] ?? null;
			if (id === i.guildId) return voltar(`${icone('aviso')} Não dá para marcar @everyone nos posts. Escolha um cargo comum.`);
			const c = lerProdutos(i.guildId);
			c[tipo].cargoId = id;
			salvarProdutos(i.guildId, c);
			return voltar(id ? `${icone('sino')} Vou marcar <@&${id}> em cada post.` : `${icone('sem_sino')} Não vou marcar ninguém nos posts.`);
		}
		case ID_PROD.cor:
			if (!i.isButton()) return;
			return i.showModal(modalCor(tipo, lerProdutos(i.guildId)[tipo].cor));

		case ID_PROD.produtos:
			return comCatalogo(i, tipo, (cat) => mostrar(i, painelEscolher(i.guild, tipo, cat, Number(extra) || 0)));
		case ID_PROD.escolher: {
			if (!i.isStringSelectMenu()) return;
			const valores = i.values;
			const pagina = Number(extra) || 0;
			return comCatalogo(i, tipo, async (cat) => {
				const r = aplicarEscolha(lerProdutos(i.guildId)[tipo], cat, pagina, valores);
				await mudarProdutosAcompanhados(i.guild, tipo, r.produtos, cat);
				return mostrar(i, painelEscolher(i.guild, tipo, cat, pagina, r.aviso));
			});
		}
		case ID_PROD.sugerir:
			return comCatalogo(i, tipo, async (cat) => {
				const sugeridos = sugerirProdutos(cat, tipo);
				if (!sugeridos.length) return mostrar(i, painelEscolher(i.guild, tipo, cat, 0, `${icone('info')} Não achei produtos de ${t.nome.toLowerCase()} na loja: marque abaixo.`));
				await mudarProdutosAcompanhados(i.guild, tipo, sugeridos, cat);
				return mostrar(i, painelEscolher(i.guild, tipo, cat, 0, `${icone('brilho')} Escolhi ${listaCurta(nomesDosProdutos(cat, sugeridos).map((n) => `**${escapeMarkdown(n)}**`))}.`));
			});

		case ID_PROD.previa:
			return comCatalogo(i, tipo, async (cat) => {
				const cfg = lerProdutos(i.guildId)[tipo];
				const item = exemplo(cat, cfg, tipo);
				if (!item) return voltar(`${icone('info')} Os produtos acompanhados não têm nenhum item à venda para mostrar na prévia.`);
				const loja = await nomeDaLoja();
				const d = dadosDoPost(i.guild, cfg, loja);
				const post =
					tipo === 'jogos'
						? mensagemDoJogo(item, await imagemDoJogo(item), d)
						: mensagemDaConta(item, contaDoItem(item, cat), codigoDoItem(siglaDaLoja(loja), item.id), 'venda', d);
				await i.followUp({
					components: [texto(`-# ${icone('olho')} Prévia com **${trecho(nomeDoItem(item, tipo), 80)}**: é assim que os posts vão aparecer.`), ...post.components],
					flags: PRIVADA,
					allowedMentions: { parse: [] },
				});
			});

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

/** A chave colada no formulário: confere na Ereemby antes de guardar. Vazio desconecta. */
async function salvarChave(i: ModalSubmitInteraction<'cached'>) {
	if (!(await ehDonoDoBot(i.client, i.user.id))) return mostrar(i, painelProdutos(i.guild, SO_O_DONO));
	if (origemDaChave() === 'env') return mostrar(i, painelProdutos(i.guild, CHAVE_NO_ENV));
	const chave = i.fields.getTextInputValue('chave').trim();
	if (!chave) {
		if (origemDaChave() !== 'painel') return mostrar(i, painelProdutos(i.guild, `${icone('aviso')} Cole a chave da API para conectar a loja.`));
		desconectarLoja();
		return mostrar(i, painelProdutos(i.guild, `${icone('cor_vermelho')} Loja desconectada. Os posts de produtos e o sorteio diário param até a loja ser conectada de novo.`));
	}
	if (/\s/.test(chave)) return mostrar(i, painelProdutos(i.guild, `${icone('aviso')} A chave não tem espaços: copie de novo, só a chave.`));
	await i.deferUpdate();
	try {
		const loja = await conectarLoja(chave);
		return mostrar(i, painelProdutos(i.guild, `${icone('sucesso')} Loja **${escapeMarkdown(loja.name.trim() || 'da Ereemby')}** conectada! Agora abra **Jogos** ou **Contas**.`));
	} catch (e) {
		return mostrar(i, painelProdutos(i.guild, `${icone('aviso')} Não consegui conectar: ${mensagemDoErro(e)}.`));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const [, , formulario, tipo] = i.customId.split(':');
	if (`prod:m:${formulario}` === MODAL_PROD.chave) return salvarChave(i);
	if (`prod:m:${formulario}` !== MODAL_PROD.cor || !ehTipo(tipo)) return;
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

/** Comprar e as abas do vestiário: a resposta (só para quem tocou) usa a loja de agora. */
async function tratarBotaoDoPost(i: ButtonInteraction<'cached'>) {
	const [, acao, itemId = '', ...resto] = i.customId.split(':');
	const qual = `loja:${acao}`;
	if (qual !== ID_LOJA.comprar && qual !== ID_LOJA.aba) return i.deferUpdate();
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

	if (qual === ID_LOJA.aba) {
		const chave = resto.join(':');
		const aba = contaDoItem(item, cat).abas.find((a) => a.chave.slice(0, 30) === chave);
		if (!aba) return i.followUp(mensagemExpirada('essa lista mudou na loja.'));
		return i.followUp(mensagemDaAba(aba, codigoDoItem(siglaDaLoja(loja), item.id), cor));
	}
	if (item.qtd === 0) return i.followUp(avisoPrivado(`${icone('cadeado')} **Essa conta já foi vendida.**\n-# Fique de olho no canal: quando entrar uma nova, ela aparece aqui.`));
	return i.followUp(mensagemDeCompra(item, nomeDaConta(item), loja, cor));
}
