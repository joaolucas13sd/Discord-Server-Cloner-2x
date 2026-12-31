import { randomBytes, randomUUID } from 'node:crypto';
import {
	AttachmentBuilder,
	ButtonStyle,
	DiscordAPIError,
	FileBuilder,
	InteractionContextType,
	MediaGalleryBuilder,
	MessageFlags,
	RESTJSONErrorCodes,
	SlashCommandBuilder,
	escapeMarkdown,
	type AutocompleteInteraction,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildMember,
	type Message,
	type PermissionsBitField,
	type User,
} from 'discord.js';
import { lerModulo, salvarModulo } from '../armazenamento';
import { icone } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { corDaCapa } from '../loja/cor-da-capa';
import { ID_CFG } from '../painel/ids';
import { buscarMembro } from '../util/membros';
import { segundos, voltarPara } from '../util/texto';
import { comTrava } from '../util/trava';
import { conteudoDaEntrega } from './conteudo';
import {
	ErroDaLoja,
	buscarCatalogo,
	buscarLoja,
	comoConectarALoja,
	devolverAoEstoque,
	linhasDoEstoque,
	lojaConfigurada,
	tirarDoEstoque,
	variacoesDoProduto,
	type Catalogo,
	type ItemDoEstoque,
	type Produto,
	type Variante,
} from '../loja/ereemby';
import { linkHttp } from '../loja/loja-publica';
import { motivoDasRegras } from '../loja/regras-do-discord';
import { ehAdminDoBot, ehDonoDoBot, ehSuporte } from '../permissoes';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, container, linha, lista, mostrar, opcao, painel, separador, texto, trecho, type Interacao, type ItemDoContainer, type Painel, type Componente } from '../util/ui';
import { explicarErro } from '../util/validacao';

/**
 * /entregar: a equipe escolhe um produto da loja, a categoria (a opção do produto), a pessoa e a
 * quantidade; o bot tira as unidades do estoque da Ereemby e manda na DM dela.
 *
 * O estoque é a mercadoria da loja, e a chave da loja vale para o bot inteiro: por isso, em cada
 * servidor, só o dono do bot usa o comando até ele liberar a equipe. O conteúdo entregue nunca fica
 * guardado nem aparece no console.
 */

export const MAX_POR_ENTREGA = 25;
/** Quanto tempo a confirmação espera. */
const VALIDADE_DA_CONFIRMACAO = 10 * 60_000;
const MODULO_ENTREGAS = 'entregas';
const MAX_HISTORICO = 100;
/** O valor de "categoria" quando o produto não tem opções. */
const SEM_CATEGORIA = 'unico';

export type QuemEntrega = 'dono' | 'admins' | 'suporte';

interface EntregaFeita {
	em: number;
	por: string;
	para: string;
	produto: string;
	quantidade: number;
}
interface ConfigEntregas {
	quem: QuemEntrega;
	/** As últimas entregas (sem o conteúdo). */
	historico: EntregaFeita[];
}
export const lerEntregas = (guildId: string) => lerModulo(guildId, MODULO_ENTREGAS, (): ConfigEntregas => ({ quem: 'dono', historico: [] }));
const salvarEntregas = (guildId: string, c: ConfigEntregas) => salvarModulo(guildId, MODULO_ENTREGAS, c);

export const data = new SlashCommandBuilder()
	.setName('entregar')
	.setDescription('Entrega um produto da loja na DM de alguém (sai do estoque)')
	.setContexts(InteractionContextType.Guild)
	.addStringOption((o) => o.setName('produto').setDescription('O produto da loja (comece a escrever o nome)').setRequired(true).setAutocomplete(true).setMaxLength(100))
	.addStringOption((o) => o.setName('categoria').setDescription('A categoria desse produto (escolha o produto antes)').setRequired(true).setAutocomplete(true).setMaxLength(100))
	.addUserOption((o) => o.setName('para').setDescription('Quem vai receber na DM').setRequired(true))
	.addIntegerOption((o) => o.setName('quantidade').setDescription(`Quantas unidades (até ${MAX_POR_ENTREGA})`).setRequired(true).setMinValue(1).setMaxValue(MAX_POR_ENTREGA));

/** A permissão é conferida aqui (não é uma das funções do painel). */
export const funcao = undefined;

export const ID_ETG = {
	/** + ":<código da confirmação>" */
	confirmar: 'etg:confirmar',
	cancelar: 'etg:cancelar',
	/** Quem pode usar (só o dono do bot vê). + ":<código>" */
	quem: 'etg:quem',
} as const;

// ---------- Quem pode ----------

async function podeEntregar(member: GuildMember, permissoes: Readonly<PermissionsBitField>): Promise<boolean> {
	const { quem } = lerEntregas(member.guild.id);
	if (quem !== 'dono' && ehAdminDoBot(member, permissoes)) return true;
	if (quem === 'suporte' && ehSuporte(member, permissoes)) return true;
	return ehDonoDoBot(member.client as GuildMember['client'] & { application: NonNullable<GuildMember['client']['application']> }, member.id);
}

/** Só o dono do bot escolhe: uma entrega tira produto do estoque da loja. */
export const NOME_DE_QUEM_ENTREGA: Record<QuemEntrega, string> = { dono: 'só o dono do bot', admins: 'administradores', suporte: 'administradores e suporte' };
export const quemEntrega = (guildId: string): QuemEntrega => lerEntregas(guildId).quem;

function escolherQuemEntrega(guildId: string, quem: string): boolean {
	if (!Object.hasOwn(NOME_DE_QUEM_ENTREGA, quem)) return false;
	const c = lerEntregas(guildId);
	c.quem = quem as QuemEntrega;
	salvarEntregas(guildId, c);
	return true;
}

const menuDeQuemEntrega = (id: string, quem: QuemEntrega) =>
	lista(
		id,
		opcao('dono', 'Só o dono do bot', { emoji: icone('coroa'), padrao: quem === 'dono' }),
		opcao('admins', 'Administradores', { emoji: icone('escudo'), descricao: 'O dono do servidor, quem tem Administrador e os Cargos de Administrador', padrao: quem === 'admins' }),
		opcao('suporte', 'Administradores e Suporte', { emoji: icone('suporte'), descricao: 'Também quem tem um dos Cargos de Suporte', padrao: quem === 'suporte' }),
	);

const ultimasEntregas = (guildId: string): string[] =>
	lerEntregas(guildId)
		.historico.slice(-5)
		.reverse()
		.map((h) => `-# <t:${segundos(h.em)}:R> <@${h.por}> entregou ${h.quantidade}× ${escapeMarkdown(trecho(h.produto, 60))} para <@${h.para}>`);

/** Configurações → Entregas: quem usa o /entregar neste servidor. */
export async function tratarQuemEntrega(i: Componente) {
	const dono = await ehDonoDoBot(i.client, i.user.id);
	let dica: string | undefined;
	if (i.isStringSelectMenu()) dica = dono && escolherQuemEntrega(i.guildId, i.values[0]) ? `${icone('sucesso')} Salvo.` : `${icone('cadeado')} Só o dono do bot muda isto.`;
	const topo = [`## ${icone('entrega')} Entregas (/entregar)`, 'A equipe usa o **/entregar** para mandar um produto da loja na DM de um cliente. As unidades saem do estoque de verdade.'];
	if (dica) topo.push(dica);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(`${icone('cadeado')} **Quem pode entregar neste servidor**${dono ? '' : '\n-# Só o dono do bot muda isto.'}`),
		linha(menuDeQuemEntrega(ID_CFG.quemEntrega, quemEntrega(i.guildId)).setDisabled(!dono)),
	];
	const ultimas = dono ? ultimasEntregas(i.guildId) : [];
	if (ultimas.length) itens.push(separador(), texto([`${icone('historico')} **Últimas entregas**`, ...ultimas].join('\n')));
	return mostrar(i, painel(container(itens), linha(voltarPara(ID_CFG.inicio))));
}

const aviso = (conteudo: string): Painel => painel(container([texto(conteudo)]));
const semPermissao = () =>
	aviso(`${icone('cadeado')} **Você não pode usar o /entregar aqui.**\n-# Ele tira produtos do estoque da loja. O dono do bot libera a equipe deste servidor: é em **/painel → Configurações → Entregas**.`);

// ---------- Achar o produto ----------

const normal = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.trim();

/** Pelo ID (o que o menu manda) ou pelo nome escrito, se só um bater. */
function acharPorNome<T extends { id: string; name: string }>(itens: readonly T[], escrito: string): T | undefined {
	const porId = itens.find((x) => x.id === escrito);
	if (porId) return porId;
	const alvo = normal(escrito);
	if (!alvo) return undefined;
	const iguais = itens.filter((x) => normal(x.name) === alvo);
	if (iguais.length) return iguais.length === 1 ? iguais[0] : undefined;
	const parecidos = itens.filter((x) => normal(x.name).includes(alvo));
	return parecidos.length === 1 ? parecidos[0] : undefined;
}

const automatico = (x: Produto | Variante) => x.delivery?.automatic === true;
/** Um conteúdo só, igual para todo mundo (não sai do estoque). */
const conteudoUnico = (x: Produto | Variante) => x.delivery?.type === 'text';
const estoqueEmTexto = (x: Produto | Variante) =>
	!automatico(x) ? 'entrega manual' : conteudoUnico(x) ? 'sempre disponível' : x.available_quantity === null ? 'estoque?' : `${x.available_quantity.toLocaleString('pt-BR')} em estoque`;

/** "Nome · 3 em estoque" em até 100 caracteres (o limite do menu do Discord). */
const nomeNoMenu = (x: Produto | Variante, info: string) => `${trecho(x.name.trim() || 'Sem nome', 97 - info.length)} · ${info}`.slice(0, 100);

/** O catálogo para o menu: o que já tenho (e atualizo por trás), ou o da loja se der tempo (o Discord espera 3 s). */
async function catalogoParaOMenu(): Promise<Catalogo | undefined> {
	const buscando = buscarCatalogo().catch(() => undefined);
	return buscarCatalogo.agora() ?? (await Promise.race([buscando, new Promise<undefined>((r) => setTimeout(r, 2300))]));
}

export async function autocompletar(i: AutocompleteInteraction<'cached'>): Promise<void> {
	if (!lojaConfigurada() || !(await podeEntregar(i.member, i.memberPermissions))) return i.respond([]);
	const cat = await catalogoParaOMenu();
	if (!cat) return i.respond([]);
	const foco = i.options.getFocused(true);
	const busca = normal(foco.value);
	if (foco.name === 'produto') {
		const achados = cat.produtos.filter((p) => !busca || normal(p.name).includes(busca) || p.id === foco.value);
		// Os que estão à venda primeiro
		achados.sort((a, b) => Number(b.active) - Number(a.active));
		return i.respond(
			achados.slice(0, 25).map((p) => {
				const n = cat.porProduto.get(p.id)?.length ?? 0;
				return { name: nomeNoMenu(p, p.has_variants ? `${n} ${n === 1 ? 'categoria' : 'categorias'}` : estoqueEmTexto(p)), value: p.id };
			}),
		);
	}
	const produto = acharPorNome(cat.produtos, i.options.getString('produto') ?? '');
	if (!produto) return i.respond([]);
	if (!produto.has_variants) return i.respond([{ name: `Produto único · ${estoqueEmTexto(produto)}`, value: SEM_CATEGORIA }]);
	const opcoes = (variacoesDoProduto.agora(produto.id) ?? cat.porProduto.get(produto.id) ?? []).filter((v) => !busca || normal(v.name).includes(busca) || v.id === foco.value);
	return i.respond(opcoes.slice(0, 25).map((v) => ({ name: nomeNoMenu(v, estoqueEmTexto(v)), value: v.id })));
}

// ---------- Confirmação ----------

interface Pedido {
	guildId: string;
	porId: string;
	para: User;
	quantidade: number;
	item: ItemDoEstoque;
	unico: boolean;
	nome: string;
	banner: string | null;
	alerta: string | null;
	em: number;
}
const pedidos = new Map<string, Pedido>();

function guardarPedido(p: Pedido): string {
	for (const [k, x] of pedidos) if (Date.now() - x.em > VALIDADE_DA_CONFIRMACAO) pedidos.delete(k);
	const codigo = randomBytes(6).toString('hex');
	pedidos.set(codigo, p);
	return codigo;
}

function painelConfirmar(guild: Guild, p: Pedido, codigo: string, dono: boolean, avisoDeCima?: string): Painel {
	const c = lerEntregas(guild.id);
	const topo = [`## ${icone('entrega')} Confirmar entrega`];
	if (avisoDeCima) topo.push(avisoDeCima);
	const linhas = [
		`${icone('pacote')} **Produto:** ${escapeMarkdown(p.nome)}`,
		`${icone('usuario')} **Para:** ${p.para} (${escapeMarkdown(p.para.username)})`,
		`${icone('estoque')} **Quantidade:** ${p.quantidade}`,
		p.unico ? '-# Este produto tem um conteúdo único: ele vai uma vez só e não sai do estoque.' : '-# Ao confirmar, as unidades saem do estoque da loja e vão na DM da pessoa. Não dá para desfazer.',
	];
	if (p.alerta) linhas.push(`-# ${icone('aviso')} ${p.alerta}`);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(linhas.join('\n')),
		linha(botao(`${ID_ETG.confirmar}:${codigo}`, 'Entregar', { estilo: ButtonStyle.Success, emoji: icone('entrega') }), botao(`${ID_ETG.cancelar}:${codigo}`, 'Cancelar', { emoji: icone('fechar') })),
	];
	if (dono) {
		const ultimas = ultimasEntregas(guild.id);
		itens.push(
			separador(),
			texto(`${icone('cadeado')} **Quem pode entregar neste servidor**\n-# Só você (o dono do bot) vê e muda isto.${ultimas.length ? `\n${ultimas.join('\n')}` : ''}`),
			linha(menuDeQuemEntrega(`${ID_ETG.quem}:${codigo}`, c.quem)),
		);
	}
	return painel(container(itens));
}

const motivoDoErro = (e: unknown) => {
	if (!(e instanceof ErroDaLoja)) return explicarErro(e);
	return e.tipo === 'permissao' ? `${e.message}. Na Ereemby, crie uma chave v2 com **stock:write** (além das que você já usa) e troque em **/painel → Produtos → Chave da loja**` : e.message;
};

export async function executar(i: ChatInputCommandInteraction<'cached'>): Promise<void> {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const responder = async (p: Painel) => void (await i.editReply({ ...p, flags: FLAGS_PAINEL, allowedMentions: { parse: [] } }));
	const avisar = (t: string) => responder(aviso(`${icone('aviso')} ${t}`));
	if (!(await podeEntregar(i.member, i.memberPermissions))) return responder(semPermissao());
	if (!lojaConfigurada()) return avisar(comoConectarALoja());
	const para = i.options.getUser('para', true);
	const quantidade = Math.min(MAX_POR_ENTREGA, Math.max(1, i.options.getInteger('quantidade', true)));
	if (para.bot) return avisar('Não dá para entregar para um bot.');

	let produto: Produto | undefined;
	let variante: Variante | undefined;
	let disponiveis: number;
	let categoria: string | null;
	try {
		const cat = await buscarCatalogo();
		produto = acharPorNome(cat.produtos, i.options.getString('produto', true));
		if (!produto) return avisar('Não achei esse produto na loja. Escolha um da lista que aparece ao escrever o nome.');
		if (produto.has_variants) {
			variante = acharPorNome(await variacoesDoProduto(produto.id, { atualizar: true }), i.options.getString('categoria', true));
			if (!variante) return avisar(`Não achei essa categoria em **${escapeMarkdown(trecho(produto.name, 80))}**. Escolha uma da lista que aparece no campo **categoria**.`);
		}
		categoria = produto.category_id ? (cat.categorias.get(produto.category_id) ?? null) : null;
		const alvo = variante ?? produto;
		if (!automatico(alvo)) return avisar('Este item é de **entrega manual** na loja: não tem conteúdo no estoque para eu mandar. Use o **/dm** para enviar por conta própria, ou ative a entrega automática na Ereemby.');
		const item: ItemDoEstoque = { produtoId: produto.id, varianteId: variante?.id ?? null };
		disponiveis = (await linhasDoEstoque(item, conteudoUnico(alvo) ? 1 : quantidade)).length;
	} catch (e) {
		return avisar(`Não consegui ver o estoque: ${motivoDoErro(e)}.`);
	}
	const alvo = variante ?? produto;
	const unico = conteudoUnico(alvo);
	if (!disponiveis) return avisar('Este item está **sem estoque** na loja.');
	if (!unico && disponiveis < quantidade) return avisar(`Só ${disponiveis === 1 ? 'tem **1** unidade' : `têm **${disponiveis}** unidades`} em estoque, e você pediu ${quantidade}.`);

	const regra = motivoDasRegras(produto.name, categoria) ?? (variante ? motivoDasRegras(variante.name) : null);
	const dono = await ehDonoDoBot(i.client, i.user.id);
	const pedido: Pedido = {
		guildId: i.guildId,
		porId: i.user.id,
		para,
		quantidade: unico ? 1 : quantidade,
		item: { produtoId: produto.id, varianteId: variante?.id ?? null },
		unico,
		nome: trecho(variante ? `${produto.name.trim()} | ${variante.name.trim()}` : produto.name.trim(), 200),
		banner: linkHttp(variante?.image) ?? linkHttp([...(produto.images ?? [])].sort((a, b) => a.position - b.position)[0]?.url),
		alerta: regra ? `As regras do Discord não permitem ${regra}: a entrega é por sua conta e risco.` : null,
		em: Date.now(),
	};
	return responder(painelConfirmar(i.guild, pedido, guardarPedido(pedido), dono));
}

// ---------- Entregar ----------

const FLAGS_DM = MessageFlags.IsComponentsV2 as const;

/** O começo da DM: o banner, o produto e a loja. */
async function base(p: Pedido) {
	const cor = p.banner ? await corDaCapa(p.banner) : null;
	const loja = lojaConfigurada() ? await buscarLoja().catch(() => undefined) : undefined;
	const montar = (linhas: string[], resto: ItemDoContainer[] = [], comBanner = true) =>
		container(
			[...(comBanner && p.banner ? [new MediaGalleryBuilder().addItems((m) => m.setURL(p.banner!)), separador()] : []), texto(linhas.join('\n')), ...resto],
			cor,
		);
	return { montar, loja: loja?.name.trim() ?? '' };
}

const dmFechada = (e: unknown) => e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser;

/**
 * A ordem protege o estoque: primeiro abro a DM (se estiver fechada, nada sai da loja), depois tiro
 * as unidades e só então mando o conteúdo. Se o envio falhar, elas voltam para o estoque.
 */
async function entregar(p: Pedido): Promise<{ ok: boolean; entregues: number; texto: string; sobra?: string[] }> {
	const { montar, loja } = await base(p);
	const daLoja = loja ? ` da **${escapeMarkdown(trecho(loja, 80))}**` : '';
	const semBanner = async (enviar: (comBanner: boolean) => Promise<Message>) => {
		try {
			return await enviar(true);
		} catch (e) {
			// O Discord pode recusar a imagem: tento uma vez sem ela
			if (!p.banner || dmFechada(e)) throw e;
			return enviar(false);
		}
	};
	let msg: Message;
	try {
		msg = await semBanner((b) => p.para.send({ components: [montar([`## ${icone('ampulheta')} Preparando sua entrega${daLoja}`, `**${escapeMarkdown(p.nome)}**`], [], b)], flags: FLAGS_DM, allowedMentions: { parse: [] } }));
	} catch (e) {
		return { ok: false, entregues: 0, texto: dmFechada(e) ? `A DM de ${p.para} está fechada: peça para a pessoa liberar as mensagens diretas do servidor. Nada saiu do estoque.` : `Não consegui abrir a DM: ${explicarErro(e)}. Nada saiu do estoque.` };
	}

	const conteudos: string[] = [];
	const incertas: string[] = [];
	let erro: string | null = null;
	try {
		const vistas = new Set<string>();
		// Se alguém comprar uma unidade no meio, pego a próxima da fila
		while (conteudos.length + incertas.length < p.quantidade) {
			const novas = (await linhasDoEstoque(p.item, p.quantidade - conteudos.length)).filter((l) => !vistas.has(l.id));
			if (!novas.length) break;
			for (const l of novas) {
				vistas.add(l.id);
				if (p.unico) {
					conteudos.push(l.conteudo);
					break;
				}
				const r = await tirarDoEstoque(l.id);
				if (r === 'tirada') conteudos.push(l.conteudo);
				if (r === 'incerta') incertas.push(l.id);
			}
			if (p.unico) break;
		}
	} catch (e) {
		erro = motivoDoErro(e);
	}
	const duvida = incertas.length ? ` A loja não respondeu sobre ${incertas.map((x) => `\`${x}\``).join(', ')}: confira no painel da Ereemby se saiu do estoque (não mandei).` : '';
	if (!conteudos.length) {
		await msg.delete().catch(() => {});
		return { ok: false, entregues: 0, texto: `Não entreguei: ${erro ?? 'o estoque acabou antes'}.${duvida}` };
	}

	const { itens, files } = conteudoDaEntrega(conteudos);
	const n = conteudos.length;
	const pronta = (b: boolean) => ({
		components: [
			montar(
				[`## ${icone('entrega')} Sua entrega${daLoja} chegou!`, `${icone('pacote')} **${escapeMarkdown(p.nome)}**${n > 1 ? ` · ${n} unidades` : ''}`],
				[...itens, separador(), texto(`-# ${icone('cadeado')} Guarde estes dados e não mostre para ninguém.`)],
				b,
			),
		],
		files,
		allowedMentions: { parse: [] as never[] },
	});
	try {
		await semBanner((b) => msg.edit({ ...pronta(b), flags: FLAGS_DM })).catch(async () => {
			await p.para.send({ ...pronta(false), flags: FLAGS_DM });
			await msg.delete().catch(() => {});
		});
	} catch (e) {
		await msg.delete().catch(() => {});
		if (p.unico) return { ok: false, entregues: 0, texto: `Não consegui mandar a DM: ${explicarErro(e)}.` };
		try {
			await devolverAoEstoque(p.item, conteudos, randomUUID());
			return { ok: false, entregues: 0, texto: `Não consegui mandar a DM: ${explicarErro(e)}. As unidades voltaram para o estoque.${duvida}` };
		} catch {
			return { ok: false, entregues: 0, texto: `Não consegui mandar a DM (${explicarErro(e)}) nem devolver ao estoque. O que saiu da loja está no arquivo abaixo: guarde agora.${duvida}`, sobra: conteudos };
		}
	}
	const faltou = n < p.quantidade ? ` Você pediu ${p.quantidade}: ${erro ? `parei porque ${erro}` : 'o resto acabou antes'}.` : '';
	return { ok: true, entregues: n, texto: `Entreguei **${n}× ${escapeMarkdown(p.nome)}** na DM de ${p.para}.${faltou}${duvida}` };
}

/** Entrega e anota. Duas entregas do mesmo item, uma de cada vez. */
async function entregarEAnotar(guild: Guild, p: Pedido, quem: string) {
	const r = await comTrava(`etg:${p.item.varianteId ?? p.item.produtoId}`, () => entregar(p));
	if (r.entregues) {
		const c = lerEntregas(guild.id);
		c.historico = [...c.historico, { em: Date.now(), por: p.porId, para: p.para.id, produto: p.nome, quantidade: r.entregues }].slice(-MAX_HISTORICO);
		salvarEntregas(guild.id, c);
		void registrarEvento(guild, 'entregas.feita', { por: p.porId, pessoa: p.para, linhas: [['Produto', escrito(p.nome)], ['Quantidade', r.entregues]] });
		console.log(`🚚 ${quem} em "${guild.name}": entreguei ${r.entregues}× ${p.nome}.`);
		if (p.item.varianteId) void variacoesDoProduto(p.item.produtoId, { atualizar: true }).catch(() => {});
	}
	return r;
}

/** Uma unidade pronta para sair do estoque, ou por que a equipe precisa entregar por conta própria. */
export type DoEstoque = { entregar: () => ReturnType<typeof entregar> } | { equipe: string };

/**
 * O prêmio de um sorteio, pelo mesmo caminho do /entregar: uma unidade, do estoque da loja para a DM. Vale a mesma regra
 * de quem pode entregar, conferida em quem aprovou. Lança quando a loja não responde.
 */
export async function premioDoEstoque(guild: Guild, porId: string, produtoId: string, campoId: string, para: User): Promise<DoEstoque> {
	if (!lojaConfigurada()) return { equipe: 'a loja não está conectada' };
	const membro = await buscarMembro(guild, porId);
	if (!membro || !(await podeEntregar(membro, membro.permissions))) return { equipe: 'quem aprovou não pode usar o /entregar' };
	const cat = await buscarCatalogo();
	const produto = cat.produtos.find((x) => x.id === produtoId);
	const variante = produto?.has_variants ? (await variacoesDoProduto(produto.id, { atualizar: true })).find((v) => v.id === campoId) : undefined;
	if (!produto || (produto.has_variants && !variante)) return { equipe: 'o produto não está mais na loja' };
	const alvo = variante ?? produto;
	if (!automatico(alvo)) return { equipe: 'este produto é de entrega manual na loja' };
	const item: ItemDoEstoque = { produtoId: produto.id, varianteId: variante?.id ?? null };
	if (!(await linhasDoEstoque(item, 1)).length) return { equipe: 'este produto está sem estoque na loja' };
	const p: Pedido = {
		guildId: guild.id,
		porId,
		para,
		quantidade: 1,
		item,
		unico: conteudoUnico(alvo),
		nome: trecho(variante ? `${produto.name.trim()} | ${variante.name.trim()}` : produto.name.trim(), 200),
		banner: linkHttp(variante?.image) ?? linkHttp([...(produto.images ?? [])].sort((a, b) => a.position - b.position)[0]?.url),
		alerta: null,
		em: Date.now(),
	};
	return { entregar: () => entregarEAnotar(guild, p, 'prêmio de sorteio') };
}

// ---------- Botões ----------

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('etg:')) return false;
	if (i.isModalSubmit()) return true;
	const [, acao, codigo] = i.customId.split(':');
	if (!(await podeEntregar(i.member, i.memberPermissions))) {
		await i.reply({ ...semPermissao(), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	const p = pedidos.get(codigo);
	if (!p || p.porId !== i.user.id || p.guildId !== i.guildId || Date.now() - p.em > VALIDADE_DA_CONFIRMACAO) {
		pedidos.delete(codigo);
		await mostrar(i, aviso(`${icone('relogio')} Esta confirmação não vale mais. Use o **/entregar** de novo.`));
		return true;
	}
	if (acao === 'quem' && i.isStringSelectMenu()) {
		const dono = await ehDonoDoBot(i.client, i.user.id);
		if (dono) escolherQuemEntrega(i.guildId, i.values[0]);
		await mostrar(i, painelConfirmar(i.guild, p, codigo, dono, dono ? `${icone('sucesso')} Salvo.` : undefined));
		return true;
	}
	if (acao === 'cancelar') {
		pedidos.delete(codigo);
		await mostrar(i, aviso(`${icone('info')} Entrega cancelada. Nada saiu do estoque.`));
		return true;
	}
	if (acao !== 'confirmar') return true;
	// Um toque só: o segundo não acha mais o pedido
	pedidos.delete(codigo);
	await mostrar(i, aviso(`${icone('ampulheta')} Entregando...`));
	const r = await entregarEAnotar(i.guild, p, '/entregar');
	const files = r.sobra ? [new AttachmentBuilder(Buffer.from(r.sobra.join('\n'), 'utf8'), { name: 'nao-entregue.txt' })] : [];
	const itens: ItemDoContainer[] = [texto(`${icone(r.ok ? 'sucesso' : 'aviso')} ${r.texto}`)];
	if (files.length) itens.push(new FileBuilder().setURL('attachment://nao-entregue.txt'));
	await i.editReply({ ...painel(container(itens)), files, flags: FLAGS_PAINEL, allowedMentions: { parse: [] } });
	return true;
}
