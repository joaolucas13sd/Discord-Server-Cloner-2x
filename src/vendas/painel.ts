import { ButtonStyle, ChannelSelectMenuBuilder, ModalBuilder, RoleSelectMenuBuilder, escapeMarkdown, type Guild, type ModalSubmitInteraction } from 'discord.js';
import { erroDaLeitura } from '../compras/canal';
import { corDoTema, icone } from '../emojis';
import { PRIVADA } from '../loja/cartoes';
import { buscarCatalogo, formatarPreco, lojaConfigurada } from '../loja/ereemby';
import { ID_PROD } from '../loja/ids';
import { painelProdutos } from '../loja/painel';
import { explicarProblemaDoCargo } from '../membros/cargo';
import { lerValor } from '../leilao/dados';
import { recusaParaDar } from '../permissoes';
import { escreverData } from '../util/tempo';
import { segundos, listaCurta } from '../util/texto';
import {
	maiuscula,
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
	painelConfirmar,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
	opcoesDoMenu,
} from '../util/ui';
import { verCargo } from '../clientes/cargo-dados';
import { ligarCargoPeloSite, rodadaDoCargo, situacaoDoSite } from '../clientes/cargo-rodada';
import { corHex, explicarErro, lerCorHex } from '../util/validacao';
import { curto, estoqueEmTexto, plural, precoEmTexto, vitrineDasVendas, type Vitrine } from './catalogo';
import { MAX_POSTS, PADRAO_TEXTOS_VENDAS, lerVendas, mudarVendas, posCompraLigado, type ConfigVendas } from './dados';
import { ID_VND, MODAL_VND } from './ids';
import { corDasVendas } from './mensagens';
import {
	agendarAtualizacao,
	apagarPost,
	apagarVitrine,
	avisosEsperando,
	comprasDoMes,
	inicioDeHoje,
	linkDa,
	maisVendidos,
	montarAVitrine,
	mudarPosCompra,
	pendenciasDaVitrine,
	postarProduto,
	postarVitrine,
	problemaDoCargoDeCliente,
	resumirCompras,
	type ResultadoDaVitrine,
	type ResumoDasCompras,
} from './vendas';

/** Painel das Vendas no Discord (/painel → Produtos → Vendas no Discord), no lugar do antigo "Produtos". */

const POR_PAGINA = 25;
const DIA = 24 * 60 * 60_000;
const corDoPainel = (cfg: ConfigVendas) => corDasVendas(cfg, corDoTema());

/** A vitrine com o catálogo já buscado (o painel não espera a loja). */
function vitrineDeAgora(cfg: ConfigVendas): Vitrine | null {
	const cat = buscarCatalogo.agora();
	return cat ? vitrineDasVendas(cat, cfg) : null;
}

function resumoDosProdutos(v: Vitrine | null): string {
	if (!v) return `${icone('pacote')} **Produtos à venda**\n-# Toque em **Escolher** para ver os produtos da loja.`;
	const aVenda = v.produtos.filter((p) => p.escolhido).length;
	const linhas = [`${icone('pacote')} **Produtos à venda:** ${aVenda} de ${v.produtos.length}`];
	const barrados = v.produtos.filter((p) => p.regra && !p.escolhido);
	if (barrados.length) linhas.push(`-# ${icone('regras')} Ficam de fora pelas regras do Discord: ${listaCurta(barrados.map((p) => trecho(p.nomeNaLoja, 40)), 10)}.`);
	const liberados = v.produtos.filter((p) => p.regra && p.escolhido);
	if (liberados.length) linhas.push(`-# ${icone('aviso')} Colocados de volta por você (podem ir contra as regras do Discord): ${listaCurta(liberados.map((p) => trecho(p.nomeNaLoja, 40)))}.`);
	return linhas.join('\n');
}

function resumoDoPosCompra(guild: Guild, cfg: ConfigVendas): string {
	const partes = [cfg.dm ? 'DM ligada' : 'sem DM'];
	if (cfg.cargoId) partes.push(guild.roles.cache.has(cfg.cargoId) ? `cargo <@&${cfg.cargoId}>` : `${icone('aviso')} cargo apagado`);
	else partes.push('sem cargo');
	if (cfg.vip?.cargoId) partes.push(guild.roles.cache.has(cfg.vip.cargoId) ? `VIP <@&${cfg.vip.cargoId}>` : `${icone('aviso')} cargo de VIP apagado`);
	return partes.join(' · ');
}

export function painelVendas(guild: Guild, aviso?: string): Painel {
	const cfg = lerVendas(guild.id);
	const conectada = lojaConfigurada();
	const v = vitrineDeAgora(cfg);
	const falta = pendenciasDaVitrine(guild, cfg);
	const topo = [
		`## ${icone('carrinho')} Vendas no Discord`,
		'-# Os produtos do site à venda aqui: uma vitrine com as categorias e posts de um produto só. O cliente vê o preço e o estoque de agora, confere o cupom, pede aviso quando o produto voltar e compra no site (o pagamento e a entrega são sempre pelo site). Tudo se atualiza sozinho a cada 2 minutos.',
	];
	if (aviso) topo.push(aviso);

	let status = cfg.vitrine
		? `${icone(cfg.pausado ? 'pausar' : 'cor_verde')} **Vitrine ${cfg.pausado ? 'pausada' : 'no ar'}** em <#${cfg.vitrine.canalId}> · [ver a mensagem](${linkDa(guild.id, cfg.vitrine)})\n-# Mudou pela última vez <t:${segundos(cfg.vitrine.mudouEm)}:R>.`
		: `${icone('cor_vermelho')} **Vitrine não postada**\n-# ${falta.length ? `Falta: ${falta.join(' · ')}.` : 'Tudo pronto: toque em **Postar vitrine**.'}`;
	if (cfg.pausado) status += `\n-# ${icone('pausar')} Vendas pausadas: a vitrine e os posts avisam e não abrem os produtos.`;
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;
	const acoes = cfg.vitrine
		? [
				botao(ID_VND.postar, 'Atualizar agora', { estilo: ButtonStyle.Primary, emoji: icone('repetir'), desativado: falta.length > 0 }),
				botao(`${ID_VND.postar}:novo`, 'Postar de novo', { emoji: icone('enviar'), desativado: falta.length > 0 }),
				botao(ID_VND.apagar, 'Apagar vitrine', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
			]
		: [botao(ID_VND.postar, 'Postar vitrine', { estilo: ButtonStyle.Success, emoji: icone('enviar'), desativado: falta.length > 0 })];
	const canal = new ChannelSelectMenuBuilder().setCustomId(ID_VND.canal).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal da vitrine');
	if (canalDeTexto(guild, cfg.canalId)) canal.setDefaultChannels(cfg.canalId!);

	const esperando = avisosEsperando(guild.id);
	const postsComLink = cfg.posts.slice(0, 4).map((p) => `[${trecho(p.nome.replace(/[[\]]/g, ''), 30)}](${linkDa(guild.id, p)})`);
	const textosMudados =
		cfg.textos.titulo.trim() !== PADRAO_TEXTOS_VENDAS.titulo || cfg.textos.descricao.trim() !== PADRAO_TEXTOS_VENDAS.descricao || cfg.textos.botao.trim() !== PADRAO_TEXTOS_VENDAS.botao;
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(status),
		linha(...acoes),
		linha(canal),
		separador(),
		secao(resumoDosProdutos(v), botao(`${ID_VND.produtos}:0`, 'Escolher', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: !conectada })),
		secao(
			`${icone('estoque')} **Esgotados:** ${cfg.esgotados ? 'aparecem, com **Avisar quando chegar**' : 'ficam de fora da vitrine'}`,
			botao(ID_VND.esgotados, cfg.esgotados ? 'Esconder' : 'Mostrar', { emoji: icone(cfg.esgotados ? 'olho' : 'mais') }),
		),
		secao(
			`${icone('sino')} **Avisos de estoque:** ${cfg.avisos ? 'ligados' : 'desligados'} · ${esperando} esperando · ${cfg.contagem.avisosEnviados} enviados\n-# O cliente toca em **Avisar quando chegar** e recebe uma DM quando o produto volta.`,
			botao(ID_VND.avisos, cfg.avisos ? 'Desligar' : 'Ligar', { emoji: icone(cfg.avisos ? 'sem_sino' : 'sino') }),
		),
		secao(
			`${icone('anuncio')} **Posts de um produto:** ${cfg.posts.length} de ${MAX_POSTS}\n-# ${postsComLink.length ? `${postsComLink.join(' · ')}${cfg.posts.length > postsComLink.length ? ` e mais ${cfg.posts.length - postsComLink.length}` : ''}` : 'Um produto só, com as opções, o estoque e os botões, no canal que você escolher.'}`,
			botao(`${ID_VND.posts}:0`, 'Postar produto', { emoji: icone('mais'), desativado: !conectada || cfg.posts.length >= MAX_POSTS }),
		),
	];
	if (cfg.posts.length) {
		itens.push(
			linha(
				lista(
					ID_VND.apagarPost,
					...cfg.posts.slice(0, 25).map((p) =>
						opcao(p.mensagemId, curto(p.nome), { emoji: icone('lixeira'), descricao: `Em #${guild.channels.cache.get(p.canalId)?.name ?? 'canal apagado'} · postado ${escreverData(p.em)}` }),
					),
				).setPlaceholder('Apagar um post de produto'),
			),
		);
	}
	itens.push(
		secao(
			`${icone('presente')} **Depois da compra:** ${resumoDoPosCompra(guild, cfg)}\n-# DM de agradecimento e cargo de cliente para quem compra com o Discord ligado na conta da loja.`,
			botao(ID_VND.compra, 'Configurar', { emoji: icone('editar') }),
		),
		secao(
			`${icone('aparencia')} **Aparência:** ${cfg.cor === null ? 'a cor do tema' : `\`${corHex(cfg.cor)}\``} · textos ${textosMudados ? 'os seus' : 'os padrão'}`,
			botao(ID_VND.aparencia, 'Editar', { emoji: icone('editar') }),
		),
	);
	if (v?.trocas.length) itens.push(texto(`-# ${icone('regras')} Para seguir as regras do Discord, troquei nos nomes: ${listaCurta(v.trocas.map((t) => trecho(t, 40)), 6)}.`));
	return painel(
		container(itens, corDoPainel(cfg)),
		linha(
			botao(ID_VND.voltar, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_VND.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !conectada }),
			botao(ID_VND.estatisticas, 'Estatísticas', { emoji: icone('grafico'), desativado: !conectada }),
			botao(ID_VND.pausar, cfg.pausado ? 'Retomar' : 'Pausar', { emoji: icone(cfg.pausado ? 'play' : 'pausar') }),
			botao(`${ID_PROD.tipo}:outros`, 'Produtos novos', { emoji: icone('novidades'), desativado: !conectada }),
		),
	);
}

// ---------- Produtos à venda ----------

function descricaoNoMenu(p: Vitrine['produtos'][number], categorias: Map<string, string>): string {
	if (p.regra) return `Regras do Discord: ${p.regra}`;
	const cat = p.categoriaId ? categorias.get(p.categoriaId) : null;
	return [cat, p.esgotado ? 'esgotado' : precoEmTexto(p.item, { simples: true })].filter(Boolean).join(' · ');
}

export function painelProdutosDasVendas(guild: Guild, pagina: number, aviso?: string): Painel {
	const cfg = lerVendas(guild.id);
	const cat = buscarCatalogo.agora();
	const v = cat ? vitrineDasVendas(cat, cfg) : null;
	const todos = v?.produtos ?? [];
	const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
	const p = Math.min(Math.max(0, Math.floor(pagina) || 0), paginas - 1);
	const aqui = todos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const topo = [
		`## ${icone('pacote')} Produtos à venda no Discord`,
		`-# Marque os que aparecem na vitrine e podem ter post. Os com ${icone('regras')} podem ir contra as regras do Discord: ficam de fora até você marcar, por sua conta.`,
	];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (aqui.length && cat) {
		itens.push(
			linha(
				lista(
					`${ID_VND.escolher}:${p}`,
					...aqui.map((x) =>
						opcao(x.id, x.nomeNaLoja, { emoji: icone(x.regra ? 'regras' : x.esgotado ? 'cor_vermelho' : 'cor_verde'), descricao: descricaoNoMenu(x, cat.categorias), padrao: x.escolhido }),
					),
				)
					.setMinValues(0)
					.setMaxValues(aqui.length)
					.setPlaceholder(`Página ${p + 1}/${paginas} · marque os produtos`),
			),
			texto(`-# ${icone('cor_verde')} à venda · ${icone('cor_vermelho')} esgotado${cfg.esgotados ? '' : ' (fora da vitrine: os esgotados estão escondidos)'} · ${icone('regras')} regras do Discord`),
		);
	} else itens.push(texto(cat ? `${icone('info')} A loja ainda não tem produtos à venda.` : `${icone('aviso')} Não consegui ler a loja agora. Tente de novo em instantes.`));
	return painel(
		container(itens, corDoPainel(cfg)),
		linha(
			botao(`${ID_VND.produtos}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_VND.produtos}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(ID_VND.abrir, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** Marca uma página: o que está nas outras não muda. `daPagina`: os produtos que a pessoa via no menu. */
function aplicarEscolha(guildId: string, daPagina: string[], valores: string[]): string {
	const cat = buscarCatalogo.agora();
	if (!cat) return `${icone('aviso')} Não consegui ler a loja agora. Tente de novo.`;
	const marcados = new Set(valores);
	let aVenda = 0;
	let comRegra: string[] = [];
	mudarVendas(guildId, (cfg) => {
		const aqui = vitrineDasVendas(cat, cfg).produtos.filter((p) => daPagina.includes(p.id));
		const tirados = new Set(cfg.tirados);
		const liberados = new Set(cfg.liberados);
		for (const p of aqui) {
			const quer = marcados.has(p.id);
			if (p.regra) {
				if (quer) liberados.add(p.id);
				else liberados.delete(p.id);
			} else if (quer) tirados.delete(p.id);
			else tirados.add(p.id);
		}
		// Só guarda o que ainda existe na loja
		const existem = new Set(cat.produtos.map((x) => x.id));
		cfg.tirados = [...tirados].filter((id) => existem.has(id));
		cfg.liberados = [...liberados].filter((id) => existem.has(id));
		aVenda = vitrineDasVendas(cat, cfg).produtos.filter((p) => p.escolhido).length;
		comRegra = aqui.filter((p) => p.regra && marcados.has(p.id)).map((p) => trecho(p.nomeNaLoja, 40));
	});
	return `${icone('sucesso')} Salvo: ${plural(aVenda, 'produto à venda', 'produtos à venda')} no Discord.${comRegra.length ? `\n-# ${icone('aviso')} Você colocou de volta ${listaCurta(comRegra)}: eles podem ir contra as regras do Discord, e o servidor pode ser punido por isso.` : ''}`;
}

// ---------- Posts de um produto ----------

function painelPostarProduto(guild: Guild, pagina: number, aviso?: string): Painel {
	const cfg = lerVendas(guild.id);
	const cat = buscarCatalogo.agora();
	const todos = cat ? vitrineDasVendas(cat, cfg).produtos.filter((p) => p.escolhido) : [];
	const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
	const p = Math.min(Math.max(0, Math.floor(pagina) || 0), paginas - 1);
	const aqui = todos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const topo = [`## ${icone('anuncio')} Postar um produto`, '-# Escolha o produto e depois o canal. O post mostra as opções e o estoque de agora e se atualiza sozinho.'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (aqui.length && cat) {
		itens.push(
			linha(
				lista(
					`${ID_VND.postProduto}:${p}`,
					...aqui.map((x) =>
						opcao(x.id, x.nomeNaLoja, {
							emoji: icone(x.esgotado ? 'cor_vermelho' : 'cor_verde'),
							descricao: x.esgotado ? 'Esgotado' : `${precoEmTexto(x.item, { simples: true })} · ${estoqueEmTexto(x.item.qtd)}`,
						}),
					),
				).setPlaceholder(paginas > 1 ? `Escolha o produto (página ${p + 1}/${paginas})` : 'Escolha o produto'),
			),
		);
	} else itens.push(texto(cat ? `${icone('info')} Nenhum produto à venda no Discord agora. Confira **Produtos à venda**.` : `${icone('aviso')} Não consegui ler a loja agora. Tente de novo em instantes.`));
	const botoes = [];
	if (paginas > 1) {
		botoes.push(
			botao(`${ID_VND.posts}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_VND.posts}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		);
	}
	botoes.push(botao(ID_VND.abrir, 'Voltar', { emoji: icone('voltar') }));
	return painel(container(itens, corDoPainel(cfg)), linha(...botoes));
}

function painelCanalDoPost(guild: Guild, produtoId: string): Painel {
	const cfg = lerVendas(guild.id);
	const nome = buscarCatalogo.agora()?.produtos.find((p) => p.id === produtoId)?.name.trim() || 'o produto';
	const canal = new ChannelSelectMenuBuilder().setCustomId(`${ID_VND.postCanal}:${produtoId}`).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal do post');
	return painel(
		container([texto(`## ${icone('canal')} Onde postar **${trecho(nome, 80)}**?\n-# Escolha o canal: o post sai na hora.`), separador(), linha(canal)], corDoPainel(cfg)),
		linha(botao(`${ID_VND.posts}:0`, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Depois da compra ----------

function painelPosCompra(guild: Guild, aviso?: string): Painel {
	const cfg = lerVendas(guild.id);
	const topo = [
		`## ${icone('presente')} Depois da compra`,
		'-# Quando alguém compra no site com a conta do Discord ligada (no perfil da loja) e está neste servidor, eu mando uma DM de agradecimento e dou o cargo de cliente. Só as compras aprovadas depois de ligar contam. A chave da loja precisa das permissões **orders:read** e **customers:read**.',
	];
	if (aviso) topo.push(aviso);
	const menuDeCargo = (id: string, atual: string | null) => {
		const menu = new RoleSelectMenuBuilder().setCustomId(id).setMinValues(0).setMaxValues(1).setPlaceholder('Nenhum cargo');
		return atual && guild.roles.cache.has(atual) ? menu.setDefaultRoles(atual) : menu;
	};
	const problemaDo = (id: string | null) => {
		if (!id) return [];
		const r = guild.roles.cache.get(id);
		const problema = problemaDoCargoDeCliente(guild, r);
		return problema ? [texto(`-# ${icone('aviso')} Não vou conseguir dar o cargo: ${explicarProblemaDoCargo(problema, r ? `${r}` : 'o cargo', 'a quem compra')}.`)] : [];
	};
	const peloSite = verCargo(guild.id).automatico !== false;
	const site = situacaoDoSite(guild.id);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`${icone('email')} **DM de agradecimento:** ${cfg.dm ? 'ligada' : 'desligada'}\n-# Os itens, o total e um botão para a loja. Nunca o que foi entregue: isso fica no site.`,
			botao(ID_VND.dm, cfg.dm ? 'Desligar' : 'Ligar', { estilo: cfg.dm ? ButtonStyle.Secondary : ButtonStyle.Success, emoji: icone('ligar') }),
		),
		texto(`${icone('cargo')} **Cargo de cliente**\n-# Basta uma compra aprovada. Quem não está no servidor ganha ao entrar. Consulte e sincronize com **/cargo_cliente**. Vazio = não dar cargo.`),
		linha(menuDeCargo(ID_VND.cargo, cfg.cargoId)),
		...problemaDo(cfg.cargoId),
		secao(
			`${icone('link')} **Cargo automático pelo site:** ${peloSite ? 'ligado' : 'desligado'}\n-# O site diz quem é cliente: Discord vinculado e uma compra que não foi cancelada nem reembolsada. Só tiro o cargo de quem eu dei.\n-# ${site.bom ? '' : `${icone('aviso')} `}${trecho(site.texto, 300)}`,
			botao(ID_VND.cargoPeloSite, peloSite ? 'Desligar' : 'Ligar', { estilo: peloSite ? ButtonStyle.Secondary : ButtonStyle.Success, emoji: icone('ligar') }),
		),
		secao(
			`${icone('coroa')} **Cargo de cliente VIP:** a partir de ${formatarPreco(cfg.vip.minimo)}\n-# Dado a quem já gastou esse valor na loja, somando todas as compras pagas (até as 100 mais novas). Confiro a cada compra; não tiro o cargo de ninguém.`,
			botao(ID_VND.vipMinimo, 'Mudar valor', { emoji: icone('editar') }),
		),
		linha(menuDeCargo(ID_VND.vip, cfg.vip.cargoId)),
		...problemaDo(cfg.vip.cargoId),
	];
	if (posCompraLigado(cfg) && erroDaLeitura) itens.push(texto(`-# ${icone('aviso')} Não estou conseguindo ler as compras: ${trecho(erroDaLeitura.motivo, 160)}.`));
	itens.push(
		texto(
			`-# ${icone('grafico')} ${plural(cfg.contagem.dms, 'DM mandada', 'DMs mandadas')} · ${plural(cfg.contagem.cargos, 'cargo dado', 'cargos dados')}${cfg.posCompraDesde ? ` · ligado desde <t:${segundos(cfg.posCompraDesde)}:f>` : ''}`,
		),
	);
	return painel(container(itens, corDoPainel(cfg)), linha(botao(ID_VND.abrir, 'Voltar', { emoji: icone('voltar') })));
}

// ---------- Estatísticas ----------

function linhaDoResumo(nome: string, r: ResumoDasCompras): string {
	const medio = r.qtd ? ` · ticket médio ${formatarPreco(Math.round(r.total / r.qtd), r.moeda)}` : '';
	return `${icone('calendario')} **${nome}:** ${plural(r.qtd, 'compra', 'compras')} · ${formatarPreco(r.total, r.moeda)}${medio}`;
}

async function painelEstatisticas(guild: Guild, atualizar: boolean): Promise<Painel> {
	const cfg = lerVendas(guild.id);
	const cor = corDoPainel(cfg);
	const topo = `## ${icone('grafico')} Estatísticas da loja`;
	const botoes = linha(botao(ID_VND.abrir, 'Voltar', { emoji: icone('voltar') }), botao(`${ID_VND.estatisticas}:1`, 'Atualizar', { emoji: icone('repetir') }));
	let dados: Awaited<ReturnType<typeof comprasDoMes>>;
	try {
		dados = await comprasDoMes({ atualizar });
	} catch (e) {
		return painel(container([texto(topo), separador(), texto(`${icone('aviso')} Não consegui ler as compras: ${explicarErro(e)}.`)], cor), botoes);
	}
	const agora = Date.now();
	const doMes = dados.compras.filter((c) => c.pagoEm >= agora - 30 * DIA);
	const top = maisVendidos(doMes);
	const comDiscord = doMes.filter((c) => c.cliente.discordId);
	const aqui = comDiscord.filter((c) => guild.members.cache.has(c.cliente.discordId!)).length;
	const itens: ItemDoContainer[] = [
		texto(`${topo}\n-# As compras aprovadas no site (todas, não só as que vieram pelo Discord). Lidas <t:${segundos(dados.em)}:R>.`),
		separador(),
		texto(
			[
				linhaDoResumo('Hoje', resumirCompras(doMes, inicioDeHoje(agora))),
				linhaDoResumo('7 dias', resumirCompras(doMes, agora - 7 * DIA)),
				linhaDoResumo('30 dias', resumirCompras(doMes, agora - 30 * DIA)),
			].join('\n'),
		),
	];
	if (!dados.completas) itens.push(texto(`-# ${icone('info')} Muitas compras no mês: conto só as ${dados.compras.length.toLocaleString('pt-BR')} mais recentes.`));
	if (top.length) itens.push(texto([`### ${icone('trofeu')} Mais vendidos (30 dias)`, ...top.map((t, k) => `${k + 1}. **${trecho(t.nome, 60)}** · ${plural(t.qtd, 'unidade', 'unidades')}`)].join('\n')));
	itens.push(
		texto(
			[
				`### ${icone('usuarios')} No Discord`,
				`${icone('link')} **Compras com o Discord ligado:** ${comDiscord.length} de ${doMes.length}${comDiscord.length ? ` · ${aqui} de gente que está aqui no servidor` : ''}`,
				`${icone('sino')} **Avisos de estoque:** ${avisosEsperando(guild.id)} esperando · ${cfg.contagem.avisosEnviados} enviados`,
				`${icone('presente')} **Depois da compra:** ${plural(cfg.contagem.dms, 'DM mandada', 'DMs mandadas')} · ${plural(cfg.contagem.cargos, 'cargo dado', 'cargos dados')}`,
			].join('\n'),
		),
	);
	return painel(container(itens, cor), botoes);
}

// ---------- Aparência ----------

function modalAparencia(cfg: ConfigVendas) {
	return new ModalBuilder()
		.setCustomId(MODAL_VND.aparencia)
		.setTitle('Aparência das vendas')
		.addTextDisplayComponents(texto('Use **{loja}** para o nome da loja e **{qtd}** para quantos produtos estão à venda. Deixe vazio para o padrão.'))
		.addLabelComponents(
			rotulo('Título da vitrine').setTextInputComponent(campo('titulo', { dica: PADRAO_TEXTOS_VENDAS.titulo, max: 150, valor: cfg.textos.titulo })),
			rotulo('Frase de abertura').setTextInputComponent(campo('descricao', { longo: true, dica: trecho(PADRAO_TEXTOS_VENDAS.descricao, 100), max: 600, valor: cfg.textos.descricao })),
			rotulo('Botão que leva ao site').setTextInputComponent(campo('botao', { dica: PADRAO_TEXTOS_VENDAS.botao, max: 40, valor: cfg.textos.botao })),
			rotulo('Cor', 'Em hexadecimal, como #3B82F6. Deixe vazio para a cor do tema da loja.').setTextInputComponent(
				campo('cor', { dica: '#3B82F6', max: 7, valor: cfg.cor === null ? undefined : corHex(cfg.cor) }),
			),
		);
}

function avisoDaVitrine(r: ResultadoDaVitrine, antes: string): string {
	if ('erro' in r) return `${icone('aviso')} ${antes}: ${r.erro}.`;
	return r.editada
		? `${icone('sucesso')} Vitrine atualizada: [ver a mensagem](${r.url}) (${plural(r.qtd, 'produto', 'produtos')}).`
		: `${icone('sucesso')} Vitrine postada: [ver a mensagem](${r.url}) (${plural(r.qtd, 'produto', 'produtos')}).`;
}

// ---------- Interações ----------

/** Painel das vendas ("vnd:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('vnd:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Abre a tela já com a loja lida (avisando antes o Discord, porque pode demorar). */
async function comALoja(i: Componente, montar: (aviso?: string) => Painel) {
	if (!lojaConfigurada()) return mostrar(i, montar());
	await i.deferUpdate();
	let aviso: string | undefined;
	try {
		await buscarCatalogo();
	} catch (e) {
		aviso = `${icone('aviso')} Não consegui ler a loja: ${explicarErro(e)}.`;
	}
	return mostrar(i, montar(aviso));
}

/** Guarda o canal da vitrine (e leva a vitrine para ele, se ela já estava em outro). */
export async function definirCanalDaVitrine(guild: Guild, id: string | null): Promise<string> {
	const c = mudarVendas(guild.id, (x) => {
		x.canalId = id;
		x.ultimoErro = null;
	});
	const problema = pendenciasDaVitrine(guild, c);
	if (problema.length) return `${icone('aviso')} Canal salvo, mas falta ${problema.join(' e ')}.`;
	if (c.vitrine && c.vitrine.canalId !== id) return avisoDaVitrine(await postarVitrine(guild), 'Canal salvo, mas não consegui mudar a vitrine para ele');
	return `${icone('sucesso')} A vitrine vai ficar em <#${id}>.${c.vitrine ? '' : ' Toque em **Postar vitrine**.'}`;
}

/** Guarda o cargo dado a quem compra (ou o de VIP, dado a quem já gastou bastante). */
export function definirCargoDeCliente(guild: Guild, id: string | null, vip = false): string {
	const c = mudarPosCompra(guild.id, (x) => {
		if (vip) x.vip.cargoId = id;
		else x.cargoId = id;
	});
	if (!id) return `${icone('info')} ${vip ? 'Ninguém ganha o cargo VIP.' : 'Ninguém ganha cargo depois da compra.'}`;
	const cargo = guild.roles.cache.get(id);
	const problema = problemaDoCargoDeCliente(guild, cargo);
	return problema ? `${icone('aviso')} Cargo salvo, mas ${explicarProblemaDoCargo(problema, `${cargo}`, 'a quem compra')}.` : `${icone('sucesso')} Quem comprar daqui em diante${vip ? ` e já tiver gasto ${formatarPreco(c.vip.minimo)}` : ''} ganha ${cargo}.`;
}

async function tratarPainel(i: Componente) {
	const voltar = (aviso?: string) => mostrar(i, painelVendas(i.guild, aviso));
	const [, acao, extra] = i.customId.split(':');
	switch (`vnd:${acao}`) {
		case ID_VND.abrir:
			return comALoja(i, (aviso) => painelVendas(i.guild, aviso));
		case ID_VND.voltar:
			return mostrar(i, painelProdutos(i.guild));

		case ID_VND.canal: {
			if (!i.isChannelSelectMenu()) return;
			await i.deferUpdate();
			return voltar(await definirCanalDaVitrine(i.guild, i.values[0] ?? null));
		}
		case ID_VND.postar: {
			await i.deferUpdate();
			return voltar(avisoDaVitrine(await postarVitrine(i.guild, { novaMensagem: extra === 'novo' }), 'Não consegui postar'));
		}
		case ID_VND.apagar:
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('lixeira'),
					titulo: 'Apagar a vitrine?',
					linhas: [
						`A mensagem da vitrine some do canal${lerVendas(i.guildId).vitrine ? ` <#${lerVendas(i.guildId).vitrine!.canalId}>` : ''} e os clientes deixam de ver os produtos por ela.`,
						'-# As configurações, os posts de um produto e os avisos de estoque continuam. Dá para postar de novo quando quiser. Para só parar por um tempo, use **Pausar**.',
					],
					sim: { id: ID_VND.apagarSim, rotulo: 'Apagar vitrine' },
					nao: { id: ID_VND.abrir },
					emojiVoltar: icone('voltar'),
				}),
			);
		case ID_VND.apagarSim: {
			await i.deferUpdate();
			return voltar((await apagarVitrine(i.guild)) ? `${icone('lixeira')} Vitrine apagada do canal.` : `${icone('info')} Não tinha vitrine postada.`);
		}
		case ID_VND.pausar: {
			const c = mudarVendas(i.guildId, (x) => (x.pausado = !x.pausado));
			agendarAtualizacao(i.guild, 500);
			return voltar(
				c.pausado
					? `${icone('pausar')} Vendas pausadas: a vitrine e os posts avisam e não abrem os produtos (o site continua vendendo normalmente).`
					: `${icone('play')} Vendas retomadas.`,
			);
		}
		case ID_VND.esgotados: {
			const c = mudarVendas(i.guildId, (x) => (x.esgotados = !x.esgotados));
			agendarAtualizacao(i.guild);
			return voltar(c.esgotados ? `${icone('olho')} Os esgotados aparecem na vitrine, com **Avisar quando chegar**.` : `${icone('info')} Os esgotados ficam de fora da vitrine.`);
		}
		case ID_VND.avisos: {
			const c = mudarVendas(i.guildId, (x) => (x.avisos = !x.avisos));
			agendarAtualizacao(i.guild);
			return voltar(
				c.avisos
					? `${icone('sino')} Avisos de estoque ligados: o cliente pede em um produto esgotado e recebe uma DM quando ele volta.`
					: `${icone('sem_sino')} Avisos de estoque desligados. Os pedidos que já existem ficam guardados até voltarem a ser ligados.`,
			);
		}

		case ID_VND.produtos:
			return comALoja(i, (aviso) => painelProdutosDasVendas(i.guild, Number(extra) || 0, aviso));
		case ID_VND.escolher: {
			if (!i.isStringSelectMenu()) return;
			const pagina = Number(extra) || 0;
			const aviso = aplicarEscolha(i.guildId, opcoesDoMenu(i), i.values);
			agendarAtualizacao(i.guild);
			return mostrar(i, painelProdutosDasVendas(i.guild, pagina, aviso));
		}

		case ID_VND.posts:
			return comALoja(i, (aviso) => painelPostarProduto(i.guild, Number(extra) || 0, aviso));
		case ID_VND.postProduto: {
			if (!i.isStringSelectMenu() || !i.values[0]) return;
			return mostrar(i, painelCanalDoPost(i.guild, i.values[0]));
		}
		case ID_VND.postCanal: {
			if (!i.isChannelSelectMenu() || !extra || !i.values[0]) return;
			await i.deferUpdate();
			const r = await postarProduto(i.guild, extra, i.values[0]);
			return voltar('erro' in r ? `${icone('aviso')} Não consegui postar: ${r.erro}.` : `${icone('sucesso')} Produto postado: [ver o post](${r.url}).`);
		}
		case ID_VND.apagarPost: {
			if (!i.isStringSelectMenu() || !i.values[0]) return;
			const post = lerVendas(i.guildId).posts.find((p) => p.mensagemId === i.values[0]);
			if (!post) return voltar(`${icone('info')} Esse post já não existia.`);
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('lixeira'),
					titulo: 'Apagar esse post?',
					linhas: [`O post de **${escapeMarkdown(trecho(post.nome, 60))}** some de <#${post.canalId}>.`, '-# O produto continua à venda na vitrine e no site. Dá para postar de novo quando quiser.'],
					sim: { id: `${ID_VND.apagarPostSim}:${post.mensagemId}`, rotulo: 'Apagar post' },
					nao: { id: ID_VND.abrir },
					emojiVoltar: icone('voltar'),
				}),
			);
		}
		case ID_VND.apagarPostSim: {
			await i.deferUpdate();
			const post = await apagarPost(i.guild, extra ?? '');
			return voltar(post ? `${icone('lixeira')} Apaguei o post de **${trecho(post.nome, 60)}**.` : `${icone('info')} Esse post já não existia.`);
		}

		case ID_VND.compra:
			return mostrar(i, painelPosCompra(i.guild));
		case ID_VND.cargoPeloSite: {
			const ligar = verCargo(i.guildId).automatico === false;
			ligarCargoPeloSite(i.guildId, ligar);
			await i.deferUpdate();
			if (ligar) await rodadaDoCargo(i.client);
			return mostrar(i, painelPosCompra(i.guild, ligar ? `${icone('sucesso')} Ligado: quem já é cliente no site ganha o cargo aos poucos.` : `${icone('info')} Desligado. Ninguém perde o cargo que já tem.`));
		}
		case ID_VND.dm: {
			const c = mudarPosCompra(i.guildId, (x) => (x.dm = !x.dm));
			return mostrar(
				i,
				painelPosCompra(
					i.guild,
					c.dm ? `${icone('sucesso')} DM ligada: quem comprar daqui em diante recebe o agradecimento na DM.` : `${icone('info')} DM de agradecimento desligada.`,
				),
			);
		}
		case ID_VND.cargo:
		case ID_VND.vip: {
			if (!i.isRoleSelectMenu()) return;
			const vip = i.customId === ID_VND.vip;
			const cfg = lerVendas(i.guildId);
			const id = i.values[0] ?? null;
			const cargo = id ? i.guild.roles.cache.get(id) : undefined;
			const recusa = cargo && id !== (vip ? cfg.vip.cargoId : cfg.cargoId) ? recusaParaDar(i.member, cargo, i.memberPermissions) : null;
			return mostrar(i, painelPosCompra(i.guild, recusa ? `${icone('aviso')} ${maiuscula(recusa)}.` : definirCargoDeCliente(i.guild, id, vip)));
		}
		case ID_VND.vipMinimo: {
			if (!i.isButton()) return;
			return i.showModal(
				new ModalBuilder()
					.setCustomId(MODAL_VND.vipMinimo)
					.setTitle('Cliente VIP')
					.addLabelComponents(
						rotulo('Quanto a pessoa precisa ter gasto', 'Em reais, somando as compras pagas dela na loja.').setTextInputComponent(
							campo('minimo', { dica: '200,00', max: 12, obrigatorio: true, valor: (lerVendas(i.guildId).vip.minimo / 100).toFixed(2).replace('.', ',') }),
						),
					),
			);
		}

		case ID_VND.estatisticas: {
			await i.deferUpdate();
			return mostrar(i, await painelEstatisticas(i.guild, extra === '1'));
		}
		case ID_VND.aparencia:
			if (!i.isButton()) return;
			return i.showModal(modalAparencia(lerVendas(i.guildId)));

		case ID_VND.previa: {
			await i.deferUpdate();
			let montada: Awaited<ReturnType<typeof montarAVitrine>>;
			try {
				montada = await montarAVitrine(i.guild);
			} catch (e) {
				return voltar(`${icone('aviso')} Sem prévia: ${explicarErro(e)}.`);
			}
			await i.followUp({
				components: [texto(`-# ${icone('olho')} Prévia: é assim que a vitrine vai aparecer (só você está vendo).`), ...montada.mensagem.components],
				flags: PRIVADA,
				allowedMentions: { parse: [] },
			});
			return;
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	if (i.customId === MODAL_VND.vipMinimo) {
		const minimo = lerValor(i.fields.getTextInputValue('minimo'));
		if (!minimo) return mostrar(i, painelPosCompra(i.guild, `${icone('aviso')} Não salvei: use um valor em reais, como 200 ou 199,90.`));
		mudarVendas(i.guildId, (c) => (c.vip.minimo = minimo));
		return mostrar(i, painelPosCompra(i.guild, `${icone('sucesso')} O cargo VIP vai para quem já gastou ${formatarPreco(minimo)}.`));
	}
	if (i.customId !== MODAL_VND.aparencia) return;
	const valorDaCor = i.fields.getTextInputValue('cor').trim();
	const cor = valorDaCor ? lerCorHex(valorDaCor) : null;
	if (valorDaCor && cor === null) return mostrar(i, painelVendas(i.guild, `${icone('aviso')} “${trecho(valorDaCor, 20)}” não é uma cor. Use o formato #3B82F6 (ou deixe vazio para a cor do tema).`));
	mudarVendas(i.guildId, (c) => {
		c.cor = cor;
		c.textos = {
			titulo: i.fields.getTextInputValue('titulo').trim() || PADRAO_TEXTOS_VENDAS.titulo,
			descricao: i.fields.getTextInputValue('descricao').trim() || PADRAO_TEXTOS_VENDAS.descricao,
			botao: i.fields.getTextInputValue('botao').trim() || PADRAO_TEXTOS_VENDAS.botao,
		};
	});
	agendarAtualizacao(i.guild);
	return mostrar(i, painelVendas(i.guild, `${icone('sucesso')} Aparência salva. A vitrine e os posts mudam em instantes (toque em **Prévia** para ver).`));
}
