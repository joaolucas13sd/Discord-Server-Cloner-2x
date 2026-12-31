import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	MessageFlags,
	ModalBuilder,
	RoleSelectMenuBuilder,
	escapeMarkdown,
	type ButtonBuilder,
	type ButtonInteraction,
	type Guild,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction,
} from 'discord.js';
import { obterSorteio } from '../armazenamento';
import { icone } from '../emojis';
import { buscarCatalogo, comoConectarALoja, formatarPreco, lojaConfigurada, type Catalogo } from '../loja/ereemby';
import { podeUsar } from '../permissoes';
import type { ConfigSorteioDiario, RequisitosSorteio, UnidadeDeTempo } from '../tipos';
import { buscarMembro } from '../util/membros';
import { formatarHorario, lerHorario, nomeDoFuso } from '../util/tempo';
import { Tentativas } from '../util/tentativas';
import { segundos, plural, listaCurta } from '../util/texto';
import {
	FLAGS_PAINEL,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	lista,
	marcado,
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
import { explicarErro } from '../util/validacao';
import {
	camposDaLoja,
	comecarNoHorario,
	faltamNaRodada,
	lerDiario,
	liberarTentativas,
	mudarCampos,
	mudarProdutos,
	pendenciasDoDiario,
	produtoSorteavel,
	produtosDaLoja,
	proximoSorteio,
	salvarDiario,
	sortearDoDia,
	sugerirProdutos,
	type CampoDaLoja,
} from './diario';
import { ID_SRT, ID_SRTD, ID_SRTDM, MODAL_SRTD } from './ids';
import { lerProvaDoFormulario, lerRequisitos, modalProva, modalRequisitos, resumoDaProva, resumoDosRequisitos } from './requisitos';
import { COR_SORTEIO, linkDoSorteio } from './mensagem';
import { UNIDADES, descreverDuracao, ehUnidade, problemaDaDuracao } from './tempo';

/** Painel do sorteio diário (/painel → Sorteios → Sorteio diário) e a escolha de produtos na DM. */

const POR_PAGINA = 25;
/** Produtos escolhidos no máximo (o menu de campos mostra 25). */
const LIMITE_PRODUTOS = 25;
const MAX_VENCEDORES = 50;


// ---------- Painel principal ----------

export function painelDiario(guild: Guild, aviso?: string): Painel {
	const c = lerDiario(guild.id);
	const falta = pendenciasDoDiario(c, guild);
	const topo = [
		`## ${icone('calendario')} Sorteio diário`,
		'-# Todo dia, no horário escolhido, eu sorteio um produto da loja. Cada produto sai uma vez por rodada, com um campo aleatório.',
	];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (c.ativo && c.pausado) {
		status = `${icone('pausar')} **Pausado**\n-# Esperando os novos produtos. Toque em **Retomar** para continuar com os escolhidos.`;
		acao = botao(ID_SRTD.retomar, 'Retomar', { estilo: ButtonStyle.Success, emoji: icone('play'), desativado: falta.length > 0 });
	} else if (c.ativo) {
		const t = proximoSorteio(c);
		status = `${icone('cor_verde')} **Ligado**\n-# Próximo sorteio <t:${segundos(t)}:R> · <t:${segundos(t)}:f>`;
		acao = botao(ID_SRTD.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligado**\n-# ${falta.length ? 'Configure abaixo e depois ligue.' : 'Tudo pronto: toque em **Ligar**.'}`;
		acao = botao(ID_SRTD.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 });
	}
	if (c.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(c.ultimoErro.em)}:R>: ${trecho(c.ultimoErro.motivo, 160)}`;

	const canal = new ChannelSelectMenuBuilder()
		.setCustomId(ID_SRTD.canal)
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal onde os sorteios vão aparecer');
	if (canalDeTexto(guild, c.canalId)) canal.setDefaultChannels(c.canalId!);
	const cargos = new RoleSelectMenuBuilder().setCustomId(ID_SRTD.cargos).setMinValues(0).setMaxValues(10).setPlaceholder('Todos podem participar');
	const cargosExistentes = c.cargosPermitidos.filter((id) => guild.roles.cache.has(id));
	if (cargosExistentes.length) cargos.setDefaultRoles(cargosExistentes);

	const horario = [
		`${icone('relogio')} **Horário:** ${formatarHorario(c.horario)} · ${nomeDoFuso()}`,
		`-# ${icone('ampulheta')} Cada sorteio dura ${descreverDuracao(c.duracao)} · ${icone('trofeu')} ${plural(c.vencedores, 'vencedor', 'vencedores')}`,
	].join('\n');

	let produtos: string;
	if (!c.produtos.length) produtos = `${icone('pacote')} **Produtos**\n-# Nenhum ainda. Toque em **Produtos** para escolher o que pode sair.`;
	else {
		const so = c.produtos.length === 1;
		const faltam = faltamNaRodada(c);
		const rodada = so
			? `faltam ${plural(faltam.length, 'campo', 'campos')} de ${c.produtos[0].campos.length}`
			: `já saíram ${c.produtos.length - faltam.length} de ${c.produtos.length}${faltam.length && faltam.length < c.produtos.length ? ` · faltam: ${listaCurta(faltam.map((n) => trecho(n, 30)), 5)}` : ''}`;
		produtos = [
			`${icone('pacote')} **Produtos (${c.produtos.length})**`,
			listaCurta(c.produtos.map((p) => trecho(p.nome, 40)), 12),
			...(so ? ['-# Um produto só: cada sorteio usa um campo diferente, até todos saírem.'] : []),
			`-# ${icone('repetir')} Rodada ${c.rodada} · ${rodada}`,
		].join('\n');
	}

	const premioNaDm = c.mensagemPremio.trim() ? 'sim' : 'não';
	const quem = c.responsavel ? `<@${c.responsavel}>` : 'quem ligar o sorteio';

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('canal')} **Canal dos sorteios**`),
		linha(canal),
		secao(horario, botao(ID_SRTD.horario, 'Editar', { emoji: icone('editar') })),
		texto(`${icone('cadeado')} **Quem pode participar**\n-# Deixe vazio para todo mundo poder participar.`),
		linha(cargos),
		separador(),
		secao(produtos, botao(`${ID_SRTD.produtos}:0`, 'Produtos', { estilo: ButtonStyle.Primary, emoji: icone('pacote') })),
	];
	if (c.produtos.length) {
		itens.push(
			linha(
				lista(
					ID_SRTD.abrirCampos,
					...c.produtos.slice(0, 25).map((p) =>
						opcao(p.id, p.nome, {
							emoji: icone('tag'),
							descricao: p.todos ? `Todos os campos (${p.campos.length})` : plural(p.campos.length, 'campo escolhido', 'campos escolhidos'),
						}),
					),
				).setPlaceholder('Escolher os campos de um produto…'),
			),
		);
	}
	itens.push(
		secao(
			`${icone('texto')} **Mensagem e prêmio**\n-# Título: “${trecho(c.titulo, 50)}” · Prêmio na DM: ${premioNaDm}`,
			botao(ID_SRTD.textos, 'Textos', { emoji: icone('editar') }),
		),
		texto(`${icone('regras')} **Requisitos:** ${resumoDosRequisitos(c.requisitos)}\n${icone('camera')} **Prova do ganhador:** ${resumoDaProva(c.prova)}\n${icone('entrega')} **Depois da aprovação:** ${c.doEstoque ? 'entrego 1 unidade do estoque da loja, se houver' : 'a equipe entrega'}`),
		linha(botao(ID_SRTD.requisitos, 'Requisitos', { emoji: icone('regras') }), botao(ID_SRTD.prova, 'Prova e entrega', { emoji: icone('camera') })),
		secao(
			`${icone(c.perguntar ? 'sino' : 'sem_sino')} **Pergunta no fim da rodada:** ${c.perguntar ? 'ligada' : 'desligada'}\n-# Quando tudo sair, pergunto na DM de ${quem} se continuo com os mesmos produtos.`,
			botao(ID_SRTD.perguntar, c.perguntar ? 'Desligar' : 'Ligar', { emoji: icone(c.perguntar ? 'sem_sino' : 'sino') }),
		),
	);

	const historico = c.historico.slice(0, 5).map((h) => {
		const s = obterSorteio(h.sorteioId, guild.id);
		const link = s ? linkDoSorteio(s) : null;
		const situacao =
			s?.status === 'ativo'
				? ' · acontecendo'
				: s?.status === 'encerrado'
					? s.ganhadores.length
						? ` · ${icone('trofeu')} <@${s.ganhadores[0]}>`
						: ' · sem ganhador'
					: s?.status === 'cancelado'
						? ' · cancelado'
						: '';
		return `<t:${segundos(h.em)}:d> **${trecho(h.premio, 60)}**${h.semEstoque ? ` ${icone('aviso')} sem estoque` : ''}${situacao}${link ? ` · [ver](${link})` : ''}`;
	});
	if (historico.length) itens.push(separador(), texto(`${icone('logs')} **Últimos sorteios**\n${historico.join('\n')}`));
	if (falta.length) itens.push(texto(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`));

	return painel(
		container(itens, COR_SORTEIO),
		linha(
			botao(ID_SRT.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_SRTD.agora, 'Sortear agora', { estilo: ButtonStyle.Primary, emoji: icone('dado'), desativado: falta.length > 0 }),
		),
	);
}

// ---------- Escolher produtos (no painel e na DM) ----------

/** Bolinha do estoque: verde com estoque, vermelha sem, amarela quando a loja não controla. */
function bolinha(campos: CampoDaLoja[]) {
	if (campos.every((f) => f.estoque === null)) return icone('cor_amarelo');
	return icone(campos.some((f) => f.estoque === null || f.estoque > 0) ? 'cor_verde' : 'cor_vermelho');
}

function descricaoDoProduto(cat: Catalogo, categoria: string | null, campos: CampoDaLoja[]) {
	const partes = [plural(campos.length, 'campo', 'campos')];
	const nomeCategoria = categoria ? cat.categorias.get(categoria) : undefined;
	if (nomeCategoria) partes.push(nomeCategoria);
	const controlados = campos.filter((f) => f.estoque !== null);
	if (controlados.length) partes.push(`estoque ${controlados.reduce((n, f) => n + (f.estoque ?? 0), 0).toLocaleString('pt-BR')}`);
	return partes.join(' · ');
}

/**
 * Os produtos da loja, 25 por página, para marcar o que pode sair. Na DM (dm = id do servidor),
 * o botão de baixo salva e retoma o sorteio.
 */
export function painelProdutos(c: ConfigSorteioDiario, cat: Catalogo, pagina: number, dm: { guildId: string; nome: string } | null, aviso?: string): Painel {
	const daLoja = produtosDaLoja(cat);
	const paginas = Math.max(1, Math.ceil(daLoja.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const aqui = daLoja.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const escolhidos = new Set(c.produtos.map((x) => x.id));
	const id = (base: string, ...resto: (string | number)[]) => [base, ...(dm ? [dm.guildId] : []), ...resto].join(':');

	const topo = [
		`## ${icone('pacote')} Produtos do sorteio diário`,
		dm ? `-# Servidor **${escapeMarkdown(dm.nome)}**. Marque o que pode sair e toque em **Salvar e retomar**.` : '-# Marque o que pode sair. Cada rodada sorteia todos, um por dia, sem repetir; de cada produto sai um campo aleatório.',
	];
	if (aviso) topo.push(aviso);
	const nomes = c.produtos.map((x) => trecho(x.nome, 40));
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(nomes.length ? `**Escolhidos (${nomes.length}/${LIMITE_PRODUTOS}):** ${listaCurta(nomes, 25)}` : '**Nenhum produto escolhido ainda.**'),
	];
	if (aqui.length) {
		itens.push(
			linha(
				lista(
					id(dm ? ID_SRTDM.escolherProdutos : ID_SRTD.escolherProdutos, p),
					...aqui.map(({ produto, campos }) =>
						opcao(produto.id, produto.name.trim(), { emoji: bolinha(campos), descricao: descricaoDoProduto(cat, produto.category_id, campos), padrao: escolhidos.has(produto.id) }),
					),
				)
					.setMinValues(0)
					.setMaxValues(aqui.length)
					.setPlaceholder(`Página ${p + 1}/${paginas} · marque os produtos`),
			),
			texto(`-# ${icone('cor_verde')} com estoque · ${icone('cor_vermelho')} sem estoque · ${icone('cor_amarelo')} a loja não controla o estoque`),
		);
	} else itens.push(texto(`${icone('info')} A loja não tem nenhum produto à venda agora.`));

	const navegar = linha(
		botao(id(dm ? ID_SRTDM.produtos : ID_SRTD.produtos, p - 1), 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
		botao(id(dm ? ID_SRTDM.produtos : ID_SRTD.produtos, p + 1), 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		botao(id(dm ? ID_SRTDM.sugerir : ID_SRTD.sugerir), 'Usar sugestão', { emoji: icone('brilho') }),
	);
	const fim = dm
		? linha(botao(id(ID_SRTDM.salvar), 'Salvar e retomar', { estilo: ButtonStyle.Success, emoji: icone('check'), desativado: !c.produtos.length }))
		: linha(botao(ID_SRTD.inicio, 'Voltar', { emoji: icone('voltar') }));
	return painel(container(itens, COR_SORTEIO), navegar, fim);
}

/** Aplica o que foi marcado numa página (`daPagina`: os produtos que a pessoa via no menu). Devolve o aviso para mostrar. */
function aplicarProdutos(c: ConfigSorteioDiario, cat: Catalogo, daPagina: string[], valores: string[]): string {
	const naLoja = new Set(produtosDaLoja(cat).map((x) => x.produto.id));
	const saiuDaLoja = c.produtos.filter((x) => !naLoja.has(x.id));
	let nova = [
		...c.produtos.filter((x) => naLoja.has(x.id) && (!daPagina.includes(x.id) || valores.includes(x.id))),
		...valores
			.filter((v) => !c.produtos.some((x) => x.id === v))
			.map((v) => produtoSorteavel(cat, v))
			.filter((x) => x !== null),
	];
	const avisos: string[] = [];
	if (nova.length > LIMITE_PRODUTOS) {
		nova = nova.slice(0, LIMITE_PRODUTOS);
		avisos.push(`${icone('aviso')} Dá para escolher até ${LIMITE_PRODUTOS} produtos.`);
	}
	mudarProdutos(c, nova);
	if (saiuDaLoja.length) avisos.push(`${icone('info')} Tirei ${listaCurta(saiuDaLoja.map((x) => trecho(x.nome, 40)), 12)}: não está mais à venda.`);
	return avisos.join('\n') || `${icone('sucesso')} ${plural(nova.length, 'produto escolhido', 'produtos escolhidos')}.`;
}

function aplicarSugestao(c: ConfigSorteioDiario, cat: Catalogo): string {
	const sugeridos = sugerirProdutos(cat);
	if (!sugeridos.length) return `${icone('info')} Não achei Netflix, Disney, HBO, Crunchyroll, Prime Video, Jogos Steam nem Discord Nitro na loja.`;
	mudarProdutos(c, sugeridos);
	return `${icone('brilho')} Escolhi ${listaCurta(sugeridos.map((x) => `**${escapeMarkdown(x.nome)}**`), 12)}, com todos os campos.`;
}

// ---------- Escolher campos ----------

/** "Netflix Plano Premium (COM PIN) - Estoque: 0 - R$ 14,99", como na lista de entrega da loja. */
function rotuloDoCampo(f: CampoDaLoja) {
	const extra = [f.estoque !== null ? `Estoque: ${f.estoque}` : null, formatarPreco(f.preco, f.moeda)].filter(Boolean).join(' - ');
	const max = 100 - extra.length - 3;
	return `${f.nome.length > max ? `${f.nome.slice(0, max - 1)}…` : f.nome} - ${extra}`;
}

const bolinhaDoCampo = (f: CampoDaLoja) => icone(f.estoque === null ? 'cor_amarelo' : f.estoque > 0 ? 'cor_verde' : 'cor_vermelho');

export function painelCampos(c: ConfigSorteioDiario, cat: Catalogo, produtoId: string, pagina: number, aviso?: string): Painel | null {
	const produto = c.produtos.find((x) => x.id === produtoId);
	if (!produto) return null;
	const voltar = linha(botao(ID_SRTD.inicio, 'Voltar', { emoji: icone('voltar') }));
	const daLoja = camposDaLoja(cat, produtoId);
	const topo = [`## ${icone('tag')} ${escapeMarkdown(produto.nome)}`, '-# Marque os campos que podem sair. Em cada rodada, só um deles é sorteado.'];
	if (c.produtos.length === 1) topo[1] = '-# Marque os campos que podem sair. Com um produto só, cada sorteio usa um campo diferente até todos saírem.';
	if (aviso) topo.push(aviso);
	if (!daLoja?.length) {
		return painel(container([texto(topo.join('\n')), separador(), texto(`${icone('aviso')} Esse produto não está mais à venda na loja. Tire ele em **Produtos**.`)], COR_SORTEIO), voltar);
	}

	const paginas = Math.max(1, Math.ceil(daLoja.length / POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const aqui = daLoja.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA);
	const escolhidos = new Set(produto.todos ? daLoja.map((f) => f.id) : produto.campos.map((f) => f.id));
	const total = daLoja.filter((f) => escolhidos.has(f.id)).length;

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`${icone('infinito')} **Todos os campos:** ${produto.todos ? 'sim' : 'não'}\n-# ${produto.todos ? 'Inclui os campos que a loja criar depois.' : 'Só os marcados abaixo podem sair.'}`,
			botao(`${ID_SRTD.todosOsCampos}:${produtoId}:${p}`, produto.todos ? 'Escolher um por um' : 'Marcar todos', {
				estilo: produto.todos ? ButtonStyle.Secondary : ButtonStyle.Success,
				emoji: icone(produto.todos ? 'editar' : 'infinito'),
			}),
		),
		linha(
			lista(`${ID_SRTD.escolherCampos}:${produtoId}:${p}`, ...aqui.map((f) => opcao(f.id, rotuloDoCampo(f), { emoji: bolinhaDoCampo(f), padrao: escolhidos.has(f.id) })))
				.setMinValues(0)
				.setMaxValues(aqui.length)
				.setPlaceholder(`Página ${p + 1}/${paginas} · marque os campos`),
		),
		texto(`-# Página ${p + 1}/${paginas} · ${plural(daLoja.length, 'campo', 'campos')} na loja · ${plural(total, 'escolhido', 'escolhidos')}`),
	];
	return painel(
		container(itens, COR_SORTEIO),
		linha(
			botao(`${ID_SRTD.campos}:${produtoId}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_SRTD.campos}:${produtoId}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		),
		voltar,
	);
}

// ---------- Formulários ----------

function modalHorario(c: ConfigSorteioDiario) {
	return new ModalBuilder()
		.setCustomId(MODAL_SRTD.horario)
		.setTitle('Horário e duração')
		.addLabelComponents(
			rotulo('Horário do sorteio', `Todo dia nesse horário (${nomeDoFuso()}). Ex: 18:00`).setTextInputComponent(
				campo('horario', { dica: '18:00', max: 5, obrigatorio: true, valor: formatarHorario(c.horario) }),
			),
			rotulo('Duração de cada sorteio', 'Quanto tempo cada sorteio fica aberto, na unidade abaixo.').setTextInputComponent(
				campo('duracao', { dica: 'Ex: 1', max: 6, obrigatorio: true, valor: String(c.duracao.valor) }),
			),
			rotulo('Unidade da duração').setStringSelectMenuComponent(
				lista(
					'unidade',
					...(Object.keys(UNIDADES) as UnidadeDeTempo[]).map((u) =>
						opcao(u, u[0].toUpperCase() + u.slice(1), { emoji: icone(u === 'meses' || u === 'dias' ? 'calendario' : 'relogio'), descricao: `Ex: ${UNIDADES[u].exemplo}`, padrao: u === c.duracao.unidade }),
					),
				).setRequired(true),
			),
			rotulo('Número de vencedores', `De 1 a ${MAX_VENCEDORES}.`).setTextInputComponent(
				campo('vencedores', { dica: 'Ex: 1', max: 2, obrigatorio: true, valor: String(c.vencedores) }),
			),
		);
}

function modalTextos(c: ConfigSorteioDiario) {
	return new ModalBuilder()
		.setCustomId(MODAL_SRTD.textos)
		.setTitle('Mensagem e prêmio')
		.addTextDisplayComponents(texto('Use **{premio}**, **{produto}**, **{campo}**, **{preco}** e **{link}**: eu troco pelo que for sorteado no dia.'))
		.addLabelComponents(
			rotulo('Título', 'Até 100 caracteres.').setTextInputComponent(campo('titulo', { max: 100, obrigatorio: true, valor: c.titulo })),
			rotulo('Descrição', 'Até 1.000 caracteres. Aceita negrito, links, ícones e --- para dividir.').setTextInputComponent(
				campo('descricao', { longo: true, max: 1000, obrigatorio: true, valor: c.descricao }),
			),
			rotulo('Prêmio na DM', 'Vai na DM depois da aprovação, quando é a equipe que entrega. Vazio = um aviso simples.').setTextInputComponent(
				campo('premio', { longo: true, max: 2000, valor: c.mensagemPremio, dica: 'Ex: Abra um ticket para resgatar {premio}' }),
			),
		);
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	const c = lerDiario(i.guildId);
	if (i.customId === MODAL_SRTD.horario) {
		const erro = (motivo: string) => mostrar(i, painelDiario(i.guild, `${icone('aviso')} Nada mudou: ${motivo}.`));
		const horario = lerHorario(i.fields.getTextInputValue('horario'));
		if (horario === null) return erro('o horário precisa ser como 18:00');
		const unidade = i.fields.getStringSelectValues('unidade')[0];
		if (!ehUnidade(unidade)) return erro('escolha a unidade da duração');
		const duracao = lerInteiro(i.fields.getTextInputValue('duracao'), 0, 999_999);
		const problema = problemaDaDuracao(duracao, unidade);
		if (problema) return erro(problema);
		const vencedores = lerInteiro(i.fields.getTextInputValue('vencedores'), 1, MAX_VENCEDORES);
		if (vencedores === null) return erro(`o número de vencedores precisa ser de 1 a ${MAX_VENCEDORES}`);
		const mudouHorario = horario !== c.horario;
		Object.assign(c, { horario, duracao: { valor: duracao!, unidade }, vencedores });
		const pulou = mudouHorario && c.ativo && comecarNoHorario(c);
		salvarDiario(i.guildId, c);
		liberarTentativas(i.guildId);
		const t = proximoSorteio(c);
		return mostrar(
			i,
			painelDiario(
				i.guild,
				`${icone('sucesso')} Salvo.${c.ativo ? ` O próximo sorteio sai <t:${segundos(t)}:R>.` : ''}${pulou ? '\n-# O novo horário de hoje já passou: o próximo fica para amanhã.' : ''}`,
			),
		);
	}
	if (i.customId === MODAL_SRTD.requisitos) {
		const { valores, erro } = lerRequisitos(i);
		if (erro) {
			tentativasDosRequisitos.guardar(i, 'requisitos', valores);
			return mostrar(i, painelDiario(i.guild, `${icone('aviso')} Nada mudou: ${erro}. Toque em **Requisitos** de novo: o que você escreveu foi guardado.`));
		}
		c.requisitos = valores;
		salvarDiario(i.guildId, c);
		return mostrar(i, painelDiario(i.guild, `${icone('sucesso')} Requisitos ${valores.ativo ? 'ligados' : 'desligados'}.\n${PARA_OS_PROXIMOS}`));
	}
	if (i.customId === MODAL_SRTD.prova) {
		c.prova = lerProvaDoFormulario(i);
		c.doEstoque = marcado(i, 'estoque');
		salvarDiario(i.guildId, c);
		return mostrar(i, painelDiario(i.guild, `${icone('sucesso')} Salvo. O prêmio continua esperando a aprovação do administrador principal.\n${PARA_OS_PROXIMOS}`));
	}
	if (i.customId === MODAL_SRTD.textos) {
		c.titulo = i.fields.getTextInputValue('titulo').replace(/\s+/g, ' ').trim() || c.titulo;
		c.descricao = i.fields.getTextInputValue('descricao').trim() || c.descricao;
		c.mensagemPremio = i.fields.getTextInputValue('premio').trim();
		salvarDiario(i.guildId, c);
		return mostrar(i, painelDiario(i.guild, `${icone('sucesso')} Textos salvos.${c.mensagemPremio ? '' : ' Quando a equipe for entregar, o ganhador recebe só um aviso simples.'}`));
	}
}

const tentativasDosRequisitos = new Tentativas<RequisitosSorteio>();
const PARA_OS_PROXIMOS = '-# Vale para os próximos sorteios. O que já está no canal muda em **Gerenciar sorteios**.';

// ---------- Botões e menus do painel ----------

/** Botões, menus e formulários do sorteio diário ("srtd:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('srtd:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Lê os produtos da loja (avisando antes o Discord, porque pode demorar) e segue com a configuração de agora. */
async function comCatalogo(i: Componente, seguir: (cat: Catalogo, c: ConfigSorteioDiario) => Promise<unknown>) {
	if (!lojaConfigurada()) return mostrar(i, painelDiario(i.guild, `${icone('loja')} ${comoConectarALoja()}`));
	await i.deferUpdate();
	let cat: Catalogo;
	try {
		cat = await buscarCatalogo();
	} catch (e) {
		return mostrar(i, painelDiario(i.guild, `${icone('aviso')} Não consegui ler os produtos da loja: ${explicarErro(e)}.`));
	}
	return seguir(cat, lerDiario(i.guildId));
}

/** Na primeira vez, já deixa escolhidos os produtos do pedido (Netflix, Disney, HBO...). */
async function abrir(i: Componente) {
	const c = lerDiario(i.guildId);
	if (c.escolheuProdutos || c.produtos.length || !lojaConfigurada()) return mostrar(i, painelDiario(i.guild));
	await i.deferUpdate();
	let aviso: string | undefined;
	try {
		const cat = await buscarCatalogo();
		const atual = lerDiario(i.guildId);
		if (!atual.produtos.length) {
			aviso = `${aplicarSugestao(atual, cat)} Mude em **Produtos** se quiser.`;
			atual.escolheuProdutos = true;
			salvarDiario(i.guildId, atual);
		}
	} catch (e) {
		aviso = `${icone('aviso')} Não consegui ler os produtos da loja: ${explicarErro(e)}.`;
	}
	return mostrar(i, painelDiario(i.guild, aviso));
}

/** Guarda o canal ou os cargos que participam do sorteio diário. */
export function definirDoDiario(guildId: string, mudou: Partial<Pick<ConfigSorteioDiario, 'canalId' | 'cargosPermitidos'>>) {
	salvarDiario(guildId, { ...lerDiario(guildId), ...mudou });
	liberarTentativas(guildId);
}

async function tratarPainel(i: Componente) {
	const [, acao, a, b] = i.customId.split(':');
	const c = lerDiario(i.guildId);
	const salvar = (aviso?: string) => {
		salvarDiario(i.guildId, c);
		liberarTentativas(i.guildId);
		return mostrar(i, painelDiario(i.guild, aviso));
	};

	switch (`srtd:${acao}`) {
		case ID_SRTD.inicio:
			return abrir(i);

		case ID_SRTD.ligar: {
			if (c.ativo) {
				c.ativo = false;
				c.pausado = false;
				return salvar(`${icone('cor_vermelho')} Sorteio diário desligado. Os sorteios que já estão acontecendo vão até o fim.`);
			}
			const falta = pendenciasDoDiario(c, i.guild);
			if (falta.length) return mostrar(i, painelDiario(i.guild, `${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`));
			Object.assign(c, { ativo: true, pausado: false, responsavel: i.user.id, ultimoErro: null });
			const pulou = comecarNoHorario(c);
			const t = proximoSorteio(c);
			return salvar(
				`${icone('cor_verde')} Ligado! O primeiro sorteio sai <t:${segundos(t)}:R> (<t:${segundos(t)}:f>).${pulou ? '\n-# O horário de hoje já passou. Para começar hoje, toque em **Sortear agora**.' : ''}`,
			);
		}
		case ID_SRTD.retomar: {
			c.pausado = false;
			const pulou = c.ativo && comecarNoHorario(c);
			const t = proximoSorteio(c);
			return salvar(`${icone('play')} Retomado com os produtos escolhidos.${c.ativo ? ` O próximo sorteio sai <t:${segundos(t)}:R>.` : ''}${pulou ? '\n-# O horário de hoje já passou.' : ''}`);
		}

		case ID_SRTD.canal:
			if (!i.isChannelSelectMenu()) return;
			definirDoDiario(i.guildId, { canalId: i.values[0] ?? null });
			return mostrar(i, painelDiario(i.guild));
		case ID_SRTD.cargos:
			if (!i.isRoleSelectMenu()) return;
			definirDoDiario(i.guildId, { cargosPermitidos: i.values.filter((id) => id !== i.guildId) });
			return mostrar(i, painelDiario(i.guild));

		case ID_SRTD.horario:
			if (!i.isButton()) return;
			return i.showModal(modalHorario(c));
		case ID_SRTD.textos:
			if (!i.isButton()) return;
			return i.showModal(modalTextos(c));
		case ID_SRTD.requisitos:
			if (!i.isButton()) return;
			return i.showModal(modalRequisitos(MODAL_SRTD.requisitos, tentativasDosRequisitos.pegar(i, 'requisitos') ?? c.requisitos, true));
		case ID_SRTD.prova:
			if (!i.isButton()) return;
			return i.showModal(
				modalProva(MODAL_SRTD.prova, c.prova).addLabelComponents(
					rotulo('Entregar do estoque da loja depois de aprovar', 'Só produtos de entrega automática, e só se quem aprova pode usar o /entregar.').setCheckboxComponent(new CheckboxBuilder().setCustomId('estoque').setDefault(c.doEstoque)),
				),
			);
		case ID_SRTD.perguntar:
			c.perguntar = !c.perguntar;
			return salvar(c.perguntar ? `${icone('sino')} Vou perguntar na DM no fim de cada rodada.` : `${icone('sem_sino')} Não vou mais perguntar: no fim de cada rodada, eu continuo com os mesmos produtos.`);

		case ID_SRTD.agora: {
			await i.deferUpdate();
			const r = await sortearDoDia(i.guild);
			liberarTentativas(i.guildId);
			if ('erro' in r) return mostrar(i, painelDiario(i.guild, `${icone('aviso')} O sorteio não saiu: ${r.erro}.`));
			const atual = lerDiario(i.guildId);
			const linhas = [`${icone('sorteio')} Sorteio enviado em <#${r.sorteio.canalId}>: **${escapeMarkdown(r.premio)}**.`];
			if (r.semEstoque) linhas.push(`-# ${icone('aviso')} Esse campo está sem estoque na loja: reponha antes de entregar.`);
			if (r.fimDaRodada) linhas.push(`-# ${icone('repetir')} Rodada concluída${atual.perguntar ? ': mandei a pergunta na DM.' : '.'}`);
			if (atual.ativo && !atual.pausado) linhas.push(`-# Esse conta como o sorteio de hoje: o próximo sai <t:${segundos(proximoSorteio(atual))}:R>.`);
			return mostrar(i, painelDiario(i.guild, linhas.join('\n')));
		}

		case ID_SRTD.produtos:
			return comCatalogo(i, (cat, atual) => mostrar(i, painelProdutos(atual, cat, Number(a) || 0, null)));
		case ID_SRTD.escolherProdutos: {
			if (!i.isStringSelectMenu()) return;
			const daPagina = opcoesDoMenu(i);
			const valores = i.values;
			return comCatalogo(i, (cat, atual) => {
				const aviso = aplicarProdutos(atual, cat, daPagina, valores);
				salvarDiario(i.guildId, atual);
				liberarTentativas(i.guildId);
				return mostrar(i, painelProdutos(atual, cat, Number(a) || 0, null, aviso));
			});
		}
		case ID_SRTD.sugerir:
			return comCatalogo(i, (cat, atual) => {
				const aviso = aplicarSugestao(atual, cat);
				salvarDiario(i.guildId, atual);
				return mostrar(i, painelProdutos(atual, cat, 0, null, aviso));
			});

		case ID_SRTD.abrirCampos: {
			if (!i.isStringSelectMenu()) return;
			const produtoId = i.values[0];
			return comCatalogo(i, (cat, atual) => mostrar(i, painelCampos(atual, cat, produtoId, 0) ?? painelDiario(i.guild, `${icone('aviso')} Esse produto não está mais na lista.`)));
		}
		case ID_SRTD.campos:
			return comCatalogo(i, (cat, atual) => mostrar(i, painelCampos(atual, cat, a ?? '', Number(b) || 0) ?? painelDiario(i.guild, `${icone('aviso')} Esse produto não está mais na lista.`)));
		case ID_SRTD.escolherCampos: {
			if (!i.isStringSelectMenu()) return;
			const daPagina = opcoesDoMenu(i);
			const valores = i.values;
			return comCatalogo(i, (cat, atual) => {
				const produto = atual.produtos.find((x) => x.id === a);
				const daLoja = camposDaLoja(cat, a ?? '');
				if (!produto || !daLoja) return mostrar(i, painelDiario(i.guild, `${icone('aviso')} Esse produto não está mais na lista.`));
				const pagina = Number(b) || 0;
				const antes = new Set(produto.todos ? daLoja.map((f) => f.id) : produto.campos.map((f) => f.id));
				const escolhidos = daLoja.filter((f) => (daPagina.includes(f.id) ? valores.includes(f.id) : antes.has(f.id)));
				if (!escolhidos.length) {
					return mostrar(i, painelCampos(atual, cat, produto.id, pagina, `${icone('aviso')} Deixe pelo menos um campo marcado. Para tirar o produto do sorteio, use **Produtos**.`)!);
				}
				mudarCampos(atual, produto.id, escolhidos, daLoja);
				salvarDiario(i.guildId, atual);
				liberarTentativas(i.guildId);
				return mostrar(i, painelCampos(atual, cat, produto.id, pagina, `${icone('sucesso')} ${plural(escolhidos.length, 'campo escolhido', 'campos escolhidos')}.`)!);
			});
		}
		case ID_SRTD.todosOsCampos:
			return comCatalogo(i, (cat, atual) => {
				const produto = atual.produtos.find((x) => x.id === a);
				const daLoja = camposDaLoja(cat, a ?? '');
				if (!produto || !daLoja?.length) return mostrar(i, painelDiario(i.guild, `${icone('aviso')} Esse produto não está mais na lista.`));
				// "Escolher um por um" começa com todos marcados; "Marcar todos" passa a incluir os novos também
				mudarCampos(atual, produto.id, produto.todos ? daLoja : 'todos', daLoja);
				salvarDiario(i.guildId, atual);
				liberarTentativas(i.guildId);
				const aviso = produto.todos
					? `${icone('infinito')} Todos os campos podem sair, inclusive os que a loja criar depois.`
					: `${icone('editar')} Agora só os campos marcados podem sair: desmarque os que não quiser.`;
				return mostrar(i, painelCampos(atual, cat, produto.id, Number(b) || 0, aviso)!);
			});
	}
}

// ---------- DM: fim da rodada ----------

type InteracaoDm = ButtonInteraction | StringSelectMenuInteraction;

const mostrarNaDm = (i: InteracaoDm, p: Painel) => (i.deferred || i.replied ? i.editReply({ ...p, flags: FLAGS_PAINEL }) : i.update({ ...p, flags: FLAGS_PAINEL }));

const avisoNaDm = (linhas: string[], cor: number | null = COR_SORTEIO) => painel(container([texto(linhas.join('\n'))], cor));

/** Botões e menus da pergunta do fim da rodada, na DM de quem cuida do sorteio ("srtdm:"). */
export async function tratarDm(i: InteracaoDm): Promise<void> {
	const [, acao, guildId, extra] = i.customId.split(':');
	const guild = i.client.guilds.cache.get(guildId ?? '');
	if (!guild) {
		await mostrarNaDm(i, avisoNaDm([`${icone('aviso')} Não estou mais nesse servidor.`], null));
		return;
	}
	const membro = await buscarMembro(guild, i.user.id).catch(() => undefined);
	if (membro === undefined) {
		await i.reply({ content: `${icone('aviso')} O Discord não respondeu agora. Tente de novo.`, flags: MessageFlags.Ephemeral });
		return;
	}
	if (!membro || !podeUsar(membro, 'sorteios')) {
		await i.reply({ content: `${icone('cadeado')} Só quem pode mexer nos sorteios de **${escapeMarkdown(guild.name)}** decide isso.`, flags: MessageFlags.Ephemeral });
		return;
	}
	const servidor = { guildId: guild.id, nome: guild.name };
	const nomeDoServidor = escapeMarkdown(guild.name);
	const proximo = (c: ConfigSorteioDiario) => (c.ativo && !c.pausado ? `-# Próximo sorteio <t:${segundos(proximoSorteio(c))}:R>.` : '-# O sorteio diário está desligado no painel.');

	/** Lê a loja (pode demorar) e mostra os produtos; se a loja não responder, explica e deixa continuar com os mesmos. */
	const comCatalogoNaDm = async (seguir: (cat: Catalogo, c: ConfigSorteioDiario) => Painel) => {
		if (!i.deferred && !i.replied) await i.deferUpdate();
		try {
			const cat = await buscarCatalogo();
			const c = lerDiario(guild.id);
			await mostrarNaDm(i, seguir(cat, c));
		} catch (e) {
			const motivo = lojaConfigurada() ? `Não consegui ler os produtos da loja: ${explicarErro(e)}.` : comoConectarALoja();
			await mostrarNaDm(
				i,
				painel(
					container(
						[
							texto(`## ${icone('aviso')} Produtos do sorteio diário\n${motivo}\n-# Dá para escolher depois em /painel → Sorteios → Sorteio diário → Produtos.`),
							separador(),
							linha(
								botao(`${ID_SRTDM.novos}:${guild.id}`, 'Tentar de novo', { emoji: icone('repetir') }),
								botao(`${ID_SRTDM.continuar}:${guild.id}`, 'Continuar com os mesmos', { estilo: ButtonStyle.Success, emoji: icone('check') }),
							),
						],
						COR_SORTEIO,
					),
				),
			);
		}
	};

	const c = lerDiario(guild.id);
	switch (`srtdm:${acao}`) {
		case ID_SRTDM.continuar: {
			c.pausado = false;
			salvarDiario(guild.id, c);
			liberarTentativas(guild.id);
			await mostrarNaDm(i, avisoNaDm([`## ${icone('sucesso')} Combinado`, `Continuo sorteando os mesmos produtos em **${nomeDoServidor}**. A rodada ${c.rodada} já começou.`, proximo(c)]));
			return;
		}
		case ID_SRTDM.silenciar: {
			c.perguntar = false;
			c.pausado = false;
			salvarDiario(guild.id, c);
			await mostrarNaDm(
				i,
				avisoNaDm([
					`## ${icone('sem_sino')} Não vou mais perguntar`,
					`No fim de cada rodada em **${nomeDoServidor}**, eu continuo com os mesmos produtos.`,
					'-# Para voltar a perguntar: /painel → Sorteios → Sorteio diário.',
				]),
			);
			return;
		}
		case ID_SRTDM.novos: {
			if (c.ativo && !c.pausado) {
				c.pausado = true;
				salvarDiario(guild.id, c);
			}
			await comCatalogoNaDm((cat, atual) =>
				painelProdutos(atual, cat, 0, servidor, atual.ativo ? `${icone('pausar')} Pausei o sorteio diário até você salvar.` : undefined),
			);
			return;
		}
		case ID_SRTDM.produtos:
			await comCatalogoNaDm((cat, atual) => painelProdutos(atual, cat, Number(extra) || 0, servidor));
			return;
		case ID_SRTDM.escolherProdutos: {
			if (!i.isStringSelectMenu()) return;
			const daPagina = opcoesDoMenu(i);
			const valores = i.values;
			await comCatalogoNaDm((cat, atual) => {
				const aviso = aplicarProdutos(atual, cat, daPagina, valores);
				salvarDiario(guild.id, atual);
				return painelProdutos(atual, cat, Number(extra) || 0, servidor, aviso);
			});
			return;
		}
		case ID_SRTDM.sugerir:
			await comCatalogoNaDm((cat, atual) => {
				const aviso = aplicarSugestao(atual, cat);
				salvarDiario(guild.id, atual);
				return painelProdutos(atual, cat, 0, servidor, aviso);
			});
			return;
		case ID_SRTDM.salvar: {
			if (!c.produtos.length) {
				await i.reply({ content: `${icone('aviso')} Marque pelo menos um produto.`, flags: MessageFlags.Ephemeral });
				return;
			}
			c.pausado = false;
			if (c.ativo) comecarNoHorario(c);
			salvarDiario(guild.id, c);
			liberarTentativas(guild.id);
			await mostrarNaDm(
				i,
				avisoNaDm([
					`## ${icone('sucesso')} Produtos salvos`,
					`O sorteio diário de **${nomeDoServidor}** vai sortear: ${listaCurta(c.produtos.map((x) => `**${escapeMarkdown(x.nome)}**`), 25)}.`,
					proximo(c),
				]),
			);
			return;
		}
	}
}
