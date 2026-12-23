import { ButtonStyle, ChannelSelectMenuBuilder, ModalBuilder, RoleSelectMenuBuilder, type ButtonBuilder, type Guild, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import type { ConfigDivulgacao } from '../tipos';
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
	opcoesDoMenu,
} from '../util/ui';
import { corHex, explicarErro, lerCorHex } from '../util/validacao';
import { PRIVADA } from './cartoes';
import {
	INTERVALOS_DA_DIVULGACAO,
	PADRAO_TEXTOS_DIVULGACAO,
	intervaloEmTexto,
	lerDivulgacao,
	ligarDivulgacao,
	montarMensagem,
	montarVitrine,
	mudarDivulgacao,
	mudarIntervalo,
	padraoDivulgacao,
	pendenciasDaDivulgacao,
	postarDivulgacao,
	type ResultadoDaDivulgacao,
	type Vitrine,
} from './divulgacao';
import { ErroDaLoja, buscarCatalogo, formatarPreco, lojaConfigurada } from './ereemby';
import { ID_DIV, MODAL_DIV } from './ids';
import { avisoDoCargo, painelProdutos } from './painel';

/** Painel da Divulgação (/painel → Produtos → Divulgação). */

const POR_PAGINA = 25;
const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const listaCurta = (nomes: string[], max = 8) => (nomes.length > max ? `${nomes.slice(0, max).join(', ')} e mais ${nomes.length - max}` : nomes.join(', '));
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));

/** A vitrine com o catálogo já buscado (o painel não espera a loja). */
function vitrineDeAgora(cfg: ConfigDivulgacao): Vitrine | null {
	const cat = buscarCatalogo.agora();
	return cat ? montarVitrine(cat, cfg) : null;
}

function resumoDosProdutos(v: Vitrine | null): string {
	if (!v) return `${icone('pacote')} **Produtos na mensagem**\n-# Toque em **Escolher** para ver os produtos da loja.`;
	const barrados = v.produtos.filter((p) => p.regra && !p.escolhido);
	const linhas = [`${icone('pacote')} **Produtos na mensagem:** ${v.naMensagem} de ${v.produtos.length}`];
	if (barrados.length) {
		linhas.push(
			`-# ${icone('regras')} Ficam de fora pelas regras do Discord: ${listaCurta(barrados.map((p) => trecho(p.nomeNaLoja, 40)), 12)}. Trocar o nome não resolve, porque a regra é sobre o que se vende.`,
		);
	}
	const liberados = v.produtos.filter((p) => p.regra && p.escolhido);
	if (liberados.length) linhas.push(`-# ${icone('aviso')} Colocados de volta por você (podem ir contra as regras do Discord): ${listaCurta(liberados.map((p) => trecho(p.nomeNaLoja, 40)))}.`);
	return linhas.join('\n');
}

export function painelDivulgacao(guild: Guild, aviso?: string): Painel {
	const cfg = lerDivulgacao(guild.id);
	const falta = pendenciasDaDivulgacao(guild, cfg);
	const vitrine = vitrineDeAgora(cfg);
	const topo = [
		`## ${icone('anuncio')} Divulgação`,
		'-# Uma mensagem com os produtos da loja (por categoria, com preço e link), montada por mim a partir do site e postada de novo de tempos em tempos no canal escolhido. Cada vez ela sai atualizada. Se ninguém falou no canal desde a última, só atualizo a que já está lá.',
	];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (cfg.ativo) {
		const proxima = cfg.proxima ? ` A próxima sai <t:${segundos(cfg.proxima)}:R>.` : '';
		status = `${icone('cor_verde')} **Ligada** · ${intervaloEmTexto(cfg.intervaloHoras)}\n-#${proxima}${cfg.mensagem ? ` [Ver a mensagem de agora](https://discord.com/channels/${guild.id}/${cfg.mensagem.canalId}/${cfg.mensagem.mensagemId}).` : ''}`;
		acao = botao(ID_DIV.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligada**\n-# ${falta.length ? `Falta: ${falta.join(' · ')}.` : 'Tudo pronto: toque em **Ligar** e a primeira sai na hora.'}`;
		acao = botao(ID_DIV.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 });
	}
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;

	const canal = new ChannelSelectMenuBuilder().setCustomId(ID_DIV.canal).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal da divulgação');
	if (canalDeTexto(guild, cfg.canalId)) canal.setDefaultChannels(cfg.canalId!);
	const cargo = new RoleSelectMenuBuilder().setCustomId(ID_DIV.cargo).setMinValues(0).setMaxValues(1).setPlaceholder('Ninguém é marcado');
	if (cfg.cargoId && guild.roles.cache.has(cfg.cargoId)) cargo.setDefaultRoles(cfg.cargoId);
	const intervalo = lista(
		ID_DIV.intervalo,
		...INTERVALOS_DA_DIVULGACAO.map((h) => opcao(String(h), intervaloEmTexto(h).replace(/^a/, 'A'), { emoji: icone('repetir'), padrao: h === cfg.intervaloHoras })),
	).setPlaceholder('De quanto em quanto tempo');

	const textosMudados = cfg.textos.titulo.trim() !== PADRAO_TEXTOS_DIVULGACAO.titulo || cfg.textos.chamada.trim() !== PADRAO_TEXTOS_DIVULGACAO.chamada;
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('canal')} **Canal da divulgação**`),
		linha(canal),
		texto(`${icone('repetir')} **Postar de novo**`),
		linha(intervalo),
		texto(`${icone('sino')} **Cargo para marcar**\n-# Marco esse cargo em cada divulgação. Deixe vazio para não marcar ninguém.`),
		linha(cargo),
	];
	const cargoComProblema = avisoDoCargo(guild, cfg);
	if (cargoComProblema) itens.push(texto(`-# ${cargoComProblema}`));
	itens.push(
		secao(`${icone('aparencia')} **Cor da barra:** \`${corHex(cfg.cor)}\``, botao(ID_DIV.cor, 'Mudar cor', { emoji: icone('editar') })),
		secao(
			`${icone('texto')} **Textos:** ${textosMudados ? 'os seus' : 'os padrão'}\n-# O título e a frase de abertura. Aceitam {loja} e {qtd}.`,
			botao(ID_DIV.textos, 'Editar textos', { emoji: icone('editar') }),
		),
		separador(),
		secao(resumoDosProdutos(vitrine), botao(`${ID_DIV.produtos}:0`, 'Escolher', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: !lojaConfigurada() })),
		secao(
			`${icone('estoque')} **Esgotados:** ${cfg.esgotados ? 'aparecem como "esgotado"' : 'ficam de fora'}`,
			botao(ID_DIV.esgotados, cfg.esgotados ? 'Esconder' : 'Mostrar', { emoji: icone(cfg.esgotados ? 'olho' : 'mais') }),
		),
	);
	if (vitrine?.trocas.length) itens.push(texto(`-# ${icone('regras')} Para seguir as regras do Discord, troquei nos nomes: ${listaCurta(vitrine.trocas.map((t) => trecho(t, 40)), 6)}.`));

	return painel(
		container(itens, cfg.cor),
		linha(
			botao(ID_DIV.voltar, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_DIV.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !lojaConfigurada() }),
			botao(ID_DIV.postar, 'Postar agora', { emoji: icone('enviar'), desativado: falta.length > 0 }),
		),
	);
}

/** Uma linha de descrição no menu: a categoria e o preço, ou o motivo das regras. */
function descricaoNoMenu(p: Vitrine['produtos'][number], v: Vitrine, categorias: Map<string, string>): string {
	if (p.regra) return `Regras do Discord: ${p.regra}`;
	const cat = p.categoriaId ? categorias.get(p.categoriaId) : null;
	const preco = p.esgotado ? 'esgotado' : `${p.item.aPartirDe ? 'a partir de ' : ''}${formatarPreco(p.item.preco, p.item.moeda)}`;
	return [cat, preco].filter(Boolean).join(' · ');
}

export function painelProdutosDaDivulgacao(guild: Guild, pagina: number, aviso?: string): Painel {
	const cfg = lerDivulgacao(guild.id);
	const cat = buscarCatalogo.agora();
	const v = cat ? montarVitrine(cat, cfg) : null;
	const todos = v?.produtos ?? [];
	const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const aqui = todos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const topo = [
		`## ${icone('pacote')} Produtos da divulgação`,
		`-# Marque os que entram na mensagem. Os com ${icone('regras')} podem ir contra as regras do Discord: ficam de fora até você marcar, por sua conta.`,
	];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (aqui.length && cat) {
		itens.push(
			linha(
				lista(
					`${ID_DIV.escolher}:${p}`,
					...aqui.map((x) =>
						opcao(x.id, x.nomeNaLoja, {
							emoji: icone(x.regra ? 'regras' : x.esgotado ? 'cor_vermelho' : 'cor_verde'),
							descricao: descricaoNoMenu(x, v!, cat.categorias),
							padrao: x.escolhido,
						}),
					),
				)
					.setMinValues(0)
					.setMaxValues(aqui.length)
					.setPlaceholder(`Página ${p + 1}/${paginas} · marque os produtos`),
			),
			texto(`-# ${icone('cor_verde')} à venda · ${icone('cor_vermelho')} esgotado${cfg.esgotados ? '' : ' (fica de fora: os esgotados estão escondidos)'} · ${icone('regras')} regras do Discord`),
		);
	} else itens.push(texto(cat ? `${icone('info')} A loja ainda não tem produtos à venda.` : `${icone('aviso')} Não consegui ler a loja agora. Tente de novo em instantes.`));
	return painel(
		container(itens, cfg.cor),
		linha(
			botao(`${ID_DIV.produtos}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_DIV.produtos}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(ID_DIV.abrir, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** Marca uma página: o que está nas outras não muda. `daPagina`: os produtos que a pessoa via no menu. */
function aplicarEscolha(guildId: string, daPagina: string[], valores: string[]): string {
	const cfg = lerDivulgacao(guildId);
	const cat = buscarCatalogo.agora();
	if (!cat) return `${icone('aviso')} Não consegui ler a loja agora. Tente de novo.`;
	const aqui = montarVitrine(cat, cfg).produtos.filter((p) => daPagina.includes(p.id));
	const marcados = new Set(valores);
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
	const salvo = mudarDivulgacao(guildId, (c) => {
		c.tirados = [...tirados].filter((id) => existem.has(id));
		c.liberados = [...liberados].filter((id) => existem.has(id));
	});
	const v = montarVitrine(cat, salvo);
	const comRegra = aqui.filter((p) => p.regra && marcados.has(p.id));
	return `${icone('sucesso')} Salvo: ${plural(v.naMensagem, 'produto entra', 'produtos entram')} na próxima mensagem.${comRegra.length ? `\n-# ${icone('aviso')} Você colocou de volta ${listaCurta(comRegra.map((p) => trecho(p.nomeNaLoja, 40)))}: eles podem ir contra as regras do Discord, e o servidor pode ser punido por isso.` : ''}`;
}

function modalTextos(cfg: ConfigDivulgacao) {
	return new ModalBuilder()
		.setCustomId(MODAL_DIV.textos)
		.setTitle('Textos da divulgação')
		.addTextDisplayComponents(texto('Use **{loja}** para o nome da loja e **{qtd}** para quantos produtos estão na mensagem. Deixe vazio para o texto padrão.'))
		.addLabelComponents(
			rotulo('Título').setTextInputComponent(campo('titulo', { dica: PADRAO_TEXTOS_DIVULGACAO.titulo, max: 150, obrigatorio: false, valor: cfg.textos.titulo })),
			rotulo('Frase de abertura').setTextInputComponent(campo('chamada', { longo: true, dica: PADRAO_TEXTOS_DIVULGACAO.chamada, max: 400, obrigatorio: false, valor: cfg.textos.chamada })),
		);
}

function modalCor(cor: number) {
	const padrao = corHex(padraoDivulgacao().cor);
	return new ModalBuilder()
		.setCustomId(MODAL_DIV.cor)
		.setTitle('Cor da divulgação')
		.addTextDisplayComponents(texto('A cor da faixa do lado esquerdo da mensagem. Vale a partir da próxima.'))
		.addLabelComponents(rotulo('Cor', `Em hexadecimal, como ${padrao}. Deixe vazio para a cor padrão.`).setTextInputComponent(campo('cor', { dica: padrao, max: 7, obrigatorio: false, valor: corHex(cor) })));
}

function avisoDoResultado(r: ResultadoDaDivulgacao, antes: string): string {
	if ('erro' in r) return `${icone('aviso')} ${antes}: ${r.erro}.`;
	return r.editada
		? `${icone('sucesso')} Ninguém falou no canal desde a última, então só atualizei ela: [ver a mensagem](${r.url}) (${plural(r.qtd, 'produto', 'produtos')}).`
		: `${icone('sucesso')} Postei a divulgação: [ver a mensagem](${r.url}) (${plural(r.qtd, 'produto', 'produtos')}).`;
}

// ---------- Interações ----------

/** Painel da Divulgação ("div:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('div:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Abre o painel (ou a lista dos produtos) já com a loja lida (avisando antes o Discord, porque pode demorar). */
async function comALoja(i: Componente, montar: (aviso?: string) => Painel) {
	if (!lojaConfigurada()) return mostrar(i, montar());
	await i.deferUpdate();
	let aviso: string | undefined;
	try {
		await buscarCatalogo();
	} catch (e) {
		aviso = `${icone('aviso')} Não consegui ler a loja: ${mensagemDoErro(e)}.`;
	}
	return mostrar(i, montar(aviso));
}

/** Guarda o canal da divulgação. */
export function definirCanalDaDivulgacao(guild: Guild, id: string | null): string {
	const c = mudarDivulgacao(guild.id, (x) => {
		x.canalId = id;
		x.ultimoErro = null;
	});
	const problema = pendenciasDaDivulgacao(guild, c);
	return problema.length ? `${icone('aviso')} Canal salvo, mas falta ${problema.join(' e ')}.` : `${icone('sucesso')} A divulgação vai sair em <#${id}>.`;
}

/** Guarda o cargo marcado em cada divulgação. */
export function definirCargoDaDivulgacao(guild: Guild, id: string | null): string {
	mudarDivulgacao(guild.id, (c) => (c.cargoId = id));
	return id ? `${icone('sino')} Vou marcar <@&${id}> em cada divulgação.` : `${icone('sem_sino')} Não vou marcar ninguém na divulgação.`;
}

async function tratarPainel(i: Componente) {
	const voltar = (aviso?: string) => mostrar(i, painelDivulgacao(i.guild, aviso));
	const [, acao, extra] = i.customId.split(':');
	switch (`div:${acao}`) {
		case ID_DIV.abrir:
			return comALoja(i, (aviso) => painelDivulgacao(i.guild, aviso));
		case ID_DIV.voltar:
			return mostrar(i, painelProdutos(i.guild));

		case ID_DIV.ligar: {
			const cfg = lerDivulgacao(i.guildId);
			await i.deferUpdate();
			if (cfg.ativo) {
				await ligarDivulgacao(i.guild, false);
				return voltar(`${icone('cor_vermelho')} Divulgação desligada. A última mensagem fica no canal.`);
			}
			const falta = pendenciasDaDivulgacao(i.guild, cfg);
			if (falta.length) return voltar(`${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`);
			const r = await ligarDivulgacao(i.guild, true);
			if (!r || 'erro' in r) return voltar(`${icone('aviso')} Não liguei: ${r?.erro ?? 'tente de novo'}.`);
			return voltar(`${avisoDoResultado(r, '')}\n-# ${icone('repetir')} A próxima sai ${intervaloEmTexto(lerDivulgacao(i.guildId).intervaloHoras)}.`);
		}

		case ID_DIV.canal: {
			if (!i.isChannelSelectMenu()) return;
			return voltar(definirCanalDaDivulgacao(i.guild, i.values[0] ?? null));
		}
		case ID_DIV.intervalo: {
			if (!i.isStringSelectMenu()) return;
			const horas = Number(i.values[0]);
			if (!INTERVALOS_DA_DIVULGACAO.includes(horas as (typeof INTERVALOS_DA_DIVULGACAO)[number])) return;
			const c = mudarIntervalo(i.guildId, horas);
			return voltar(`${icone('repetir')} A divulgação sai ${intervaloEmTexto(horas)}.${c.ativo && c.proxima ? ` A próxima: <t:${segundos(c.proxima)}:R>.` : ''}`);
		}
		case ID_DIV.cargo: {
			if (!i.isRoleSelectMenu()) return;
			const id = i.values[0] ?? null;
			if (id === i.guildId) return voltar(`${icone('aviso')} Não dá para marcar @everyone na divulgação. Escolha um cargo comum.`);
			return voltar(definirCargoDaDivulgacao(i.guild, id));
		}
		case ID_DIV.cor:
			if (!i.isButton()) return;
			return i.showModal(modalCor(lerDivulgacao(i.guildId).cor));
		case ID_DIV.textos:
			if (!i.isButton()) return;
			return i.showModal(modalTextos(lerDivulgacao(i.guildId)));
		case ID_DIV.esgotados: {
			const c = mudarDivulgacao(i.guildId, (x) => (x.esgotados = !x.esgotados));
			return voltar(c.esgotados ? `${icone('olho')} Os esgotados aparecem na mensagem como "esgotado".` : `${icone('info')} Os esgotados ficam de fora da mensagem.`);
		}

		case ID_DIV.produtos:
			return comALoja(i, (aviso) => painelProdutosDaDivulgacao(i.guild, Number(extra) || 0, aviso));
		case ID_DIV.escolher: {
			if (!i.isStringSelectMenu()) return;
			const pagina = Number(extra) || 0;
			return mostrar(i, painelProdutosDaDivulgacao(i.guild, pagina, aplicarEscolha(i.guildId, opcoesDoMenu(i), i.values)));
		}

		case ID_DIV.previa: {
			await i.deferUpdate();
			let montada: Awaited<ReturnType<typeof montarMensagem>>;
			try {
				montada = await montarMensagem(i.guild);
			} catch (e) {
				return voltar(`${icone('aviso')} Sem prévia: ${mensagemDoErro(e)}.`);
			}
			if (!montada.vitrine.naMensagem) return voltar(`${icone('aviso')} Sem prévia: nenhum produto entra na mensagem (todos esgotados ou de fora).`);
			await i.followUp({
				components: [texto(`-# ${icone('olho')} Prévia: é assim que a divulgação vai aparecer (só você está vendo).`), ...montada.mensagem.components],
				flags: PRIVADA,
				allowedMentions: { parse: [] },
			});
			return;
		}
		case ID_DIV.postar: {
			await i.deferUpdate();
			return voltar(avisoDoResultado(await postarDivulgacao(i.guild), 'Não consegui postar'));
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	switch (i.customId) {
		case MODAL_DIV.cor: {
			const valor = i.fields.getTextInputValue('cor').trim();
			const cor = valor ? lerCorHex(valor) : padraoDivulgacao().cor;
			if (cor === null) return mostrar(i, painelDivulgacao(i.guild, `${icone('aviso')} “${trecho(valor, 20)}” não é uma cor. Use o formato #3B82F6.`));
			mudarDivulgacao(i.guildId, (c) => (c.cor = cor));
			return mostrar(i, painelDivulgacao(i.guild, `${icone('aparencia')} Cor da divulgação: \`${corHex(cor)}\`${valor ? '' : ' (a padrão)'}. Vale a partir da próxima.`));
		}
		case MODAL_DIV.textos: {
			const textos = {
				titulo: i.fields.getTextInputValue('titulo').trim() || PADRAO_TEXTOS_DIVULGACAO.titulo,
				chamada: i.fields.getTextInputValue('chamada').trim() || PADRAO_TEXTOS_DIVULGACAO.chamada,
			};
			mudarDivulgacao(i.guildId, (c) => (c.textos = textos));
			return mostrar(i, painelDivulgacao(i.guild, `${icone('sucesso')} Textos salvos. Vale a partir da próxima (toque em **Prévia** para ver).`));
		}
	}
}
