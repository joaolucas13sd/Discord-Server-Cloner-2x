import {
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	FileUploadBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	UserSelectMenuBuilder,
	escapeMarkdown,
	type Guild,
} from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import {
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { LIMITE_IMAGEM_MB } from '../util/validacao';
import {
	LIMITE_LEILOES,
	brl,
	descreverDuracao,
	fimDoDole,
	lerLeiloes,
	lider,
	linkDoLeilao,
	participantes,
	proximoMinimo,
	valorDigitavel,
	CHAMADAS,
	type ConfigLeiloes,
	type Leilao,
	type PassoDoFim,
	type StatusDoLeilao,
} from './dados';
import { ID_LEI, ID_LEILAO, MODAL_LEI, MODAL_LEILAO } from './ids';
import { pendenciasDoLeilao, podeAbrirTopico } from './leiloeiro';
import { corDoLeilao } from './mensagem';

/** Os painéis da equipe (/painel → Leilões) e os formulários. */

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const terminou = (l: Leilao) => l.status === 'encerrado' || l.status === 'cancelado';

const ONDE_FALTA: Record<PassoDoFim, string> = { canal: 'no canal', topico: 'na discussão', vencedor: 'na DM de quem ganhou', vendedor: 'na DM de quem vendeu' };

const STATUS: Record<StatusDoLeilao, { nome: string; emoji: () => string }> = {
	rascunho: { nome: 'Configurando', emoji: () => icone('editar') },
	ativo: { nome: 'Acontecendo', emoji: () => icone('cor_verde') },
	encerrado: { nome: 'Encerrado', emoji: () => icone('trofeu') },
	cancelado: { nome: 'Cancelado', emoji: () => icone('cor_vermelho') },
};

/** Os painéis usam a cor do Tema da loja, como a mensagem do leilão. */
const cor = () => corDoTema();

// ---------- Início ----------

export function painelLeiloes(guild: Guild, aviso?: string): Painel {
	const d = lerLeiloes(guild.id);
	const ativos = Object.values(d.leiloes).filter((l) => l.status === 'ativo');
	const e = d.config.estatisticas;
	const topo = [
		`## ${icone('martelo')} Leilões`,
		'-# Leiloe itens no Discord: cada leilão ganha uma mensagem com o botão **Dar lance**, e quem der o maior lance até o fim leva.',
	];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('grafico')} **Estatísticas**`,
		`${icone('martelo')} Leilões acontecendo: \`${ativos.length}\``,
		`${icone('trofeu')} Vendidos: \`${e.vendidos.toLocaleString('pt-BR')}\` de \`${e.encerrados.toLocaleString('pt-BR')}\` encerrados`,
		`${icone('dinheiro')} Total arrematado: \`${brl(e.arrecadado)}\``,
		`${icone('lance')} Lances dados: \`${e.lances.toLocaleString('pt-BR')}\``,
	];
	const proximo = ativos.filter((l) => l.terminaEm).sort((a, b) => a.terminaEm! - b.terminaEm!)[0];
	if (proximo) linhas.push(`-# ${icone('ampulheta')} O próximo termina <t:${segundos(proximo.terminaEm!)}:R>: “${trecho(proximo.titulo, 50)}”`);
	return painel(
		container([texto(topo.join('\n')), separador(), texto(linhas.join('\n'))], cor()),
		linha(
			botao(ID_LEI.criar, 'Criar leilão', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
			botao(ID_LEI.gerenciar, 'Gerenciar leilões', { emoji: icone('regras') }),
			botao(ID_LEI.config, 'Configurações', { emoji: icone('configuracoes') }),
		),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Formulários ----------

export interface ValoresLeilao {
	titulo?: string;
	descricao?: string;
	inicial?: string;
	incremento?: string;
	duracao?: string;
}

export const valoresDoLeilao = (l: Leilao): ValoresLeilao => ({
	titulo: l.titulo,
	descricao: l.descricao,
	inicial: valorDigitavel(l.inicial),
	incremento: valorDigitavel(l.incremento),
	duracao: descreverDuracao(l.duracao),
});

/** Criar ou editar. Num leilão que já começou só dá para mudar o nome, a descrição e o incremento. */
export function modalLeilao(customId: string, v: ValoresLeilao = {}, comecou = false) {
	const m = new ModalBuilder().setCustomId(customId).setTitle(customId === MODAL_LEI.criar ? 'Criar leilão' : 'Editar leilão');
	m.addLabelComponents(
		rotulo('Item', 'O nome do que está sendo leiloado.').setTextInputComponent(
			campo('titulo', { dica: 'Ex: Espada Lendária', max: 100, obrigatorio: true, valor: v.titulo }),
		),
		rotulo('Descrição', 'Opcional. Até 1.000 caracteres. Aceita negrito, links e ícones (:diamante:).').setTextInputComponent(
			campo('descricao', { longo: true, dica: 'Conte o que vem no item, o estado e como é a entrega...', max: 1000, valor: v.descricao }),
		),
	);
	if (!comecou) {
		m.addLabelComponents(
			rotulo('Lance inicial (R$)', 'O primeiro lance precisa ser pelo menos esse valor.').setTextInputComponent(
				campo('inicial', { dica: 'Ex: 1,00', max: 15, obrigatorio: true, valor: v.inicial }),
			),
		);
	}
	m.addLabelComponents(
		rotulo('Incremento mínimo (R$)', 'Cada lance novo precisa passar o atual por pelo menos isso.').setTextInputComponent(
			campo('incremento', { dica: 'Ex: 1,00', max: 15, obrigatorio: true, valor: v.incremento ?? '1,00' }),
		),
	);
	if (!comecou) {
		m.addLabelComponents(
			rotulo('Duração', 'Ex: 30 minutos, 2 horas, 1 dia. Conta a partir do envio.').setTextInputComponent(
				campo('duracao', { dica: 'Ex: 1 hora', max: 30, obrigatorio: true, valor: v.duracao ?? '1 hora' }),
			),
		);
	}
	return m;
}

export function modalImagem(l: Leilao) {
	return new ModalBuilder()
		.setCustomId(`${MODAL_LEI.imagem}:${l.id}`)
		.setTitle('Imagem do item')
		.addLabelComponents(
			rotulo('Link da imagem', 'Um link direto que termine em .png, .jpg, .gif ou .webp.').setTextInputComponent(
				campo('link', { dica: 'https://...', max: 500, valor: l.imagem && 'url' in l.imagem ? l.imagem.url : undefined }),
			),
			rotulo('Ou envie do seu aparelho', `Opcional. Até ${LIMITE_IMAGEM_MB} MB. Se enviar um arquivo, o link é ignorado.`).setFileUploadComponent(
				new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1),
			),
			rotulo('Tirar a imagem', 'Marque para o leilão sair sem imagem.').setCheckboxComponent(new CheckboxBuilder().setCustomId('tirar').setDefault(false)),
		);
}

export function modalProrrogar(l: Leilao) {
	return new ModalBuilder()
		.setCustomId(`${MODAL_LEI.prorrogar}:${l.id}`)
		.setTitle('Prorrogar leilão')
		.addLabelComponents(
			rotulo('Quanto tempo a mais?', 'Ex: 10 minutos, 1 hora, 1 dia. Soma ao fim de agora.').setTextInputComponent(
				campo('tempo', { dica: 'Ex: 15 minutos', max: 30, obrigatorio: true }),
			),
		);
}

const porcentoDigitavel = (n: number) => String(n).replace('.', ',');

export function modalRegras(c: ConfigLeiloes) {
	return new ModalBuilder()
		.setCustomId(MODAL_LEI.regras)
		.setTitle('Regras dos leilões')
		.addLabelComponents(
			rotulo('Taxa de MM (%)', 'A porcentagem do valor final cobrada pela intermediação. 0 = sem taxa.').setTextInputComponent(
				campo('porcento', { dica: 'Ex: 10', max: 4, obrigatorio: true, valor: porcentoDigitavel(c.taxa.porcento) }),
			),
			rotulo('Taxa mínima de MM (R$)', 'A taxa nunca fica abaixo disso. 0 = sem mínimo.').setTextInputComponent(
				campo('minimo', { dica: 'Ex: 0,50', max: 12, obrigatorio: true, valor: valorDigitavel(c.taxa.minimo) }),
			),
			rotulo('Prorrogação (minutos)', 'Lance nos últimos N minutos adia o fim em N minutos. 0 = desligada.').setTextInputComponent(
				campo('prorrogar', { dica: 'Ex: 2', max: 2, obrigatorio: true, valor: String(c.prorrogar) }),
			),
			rotulo('Tempo do dou-lhe (segundos)', 'Entre “dou-lhe uma”, “dou-lhe duas” e “dou-lhe três”. De 5 a 120.').setTextInputComponent(
				campo('dole', { dica: 'Ex: 10', max: 3, obrigatorio: true, valor: String(c.dole) }),
			),
		);
}

/** O lance, já preenchido com o mínimo (um toque em Enviar dá o lance mínimo). */
export function modalLance(l: Leilao) {
	const minimo = proximoMinimo(l);
	const titulo = `Lance: ${l.titulo.replace(/\s+/g, ' ')}`;
	return new ModalBuilder()
		.setCustomId(`${MODAL_LEILAO.lance}:${l.id}`)
		.setTitle(titulo.length > 45 ? `${titulo.slice(0, 44)}…` : titulo)
		.addLabelComponents(
			rotulo('Seu lance (R$)', `O mínimo agora é ${brl(minimo)}.`).setTextInputComponent(
				campo('valor', { dica: valorDigitavel(minimo), max: 15, obrigatorio: true, valor: valorDigitavel(minimo) }),
			),
		);
}

// ---------- Configurar antes de enviar ----------

function resumo(l: Leilao): string {
	const linhas = [`### ${escapeMarkdown(l.titulo)}`];
	if (l.descricao) {
		const descricao = l.descricao.length > 300 ? `${l.descricao.slice(0, 299)}…` : l.descricao;
		linhas.push(
			descricao
				.split('\n')
				.map((x) => `> ${x}`)
				.join('\n'),
		);
	}
	linhas.push(
		`${icone('lance')} Lance inicial \`${brl(l.inicial)}\` · ${icone('mais')} Incremento \`${brl(l.incremento)}\` · ${icone('ampulheta')} Dura ${descreverDuracao(l.duracao)}`,
		`${icone('imagem')} Imagem: ${!l.imagem ? 'nenhuma' : 'url' in l.imagem ? `[link](${l.imagem.url})` : `\`${trecho(l.imagem.nome, 60)}\``}`,
	);
	return linhas.join('\n');
}

export function painelConfigurar(l: Leilao, guild: Guild, aviso?: string): Painel {
	const topo = [`## ${icone('martelo')} Configurar leilão`, '-# Escolha o canal, quem está vendendo e quem pode dar lance. Depois toque em **Enviar leilão**.'];
	if (aviso) topo.push(aviso);

	const canal = new ChannelSelectMenuBuilder()
		.setCustomId(`${ID_LEI.canal}:${l.id}`)
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal onde o leilão vai aparecer');
	if (canalDeTexto(guild, l.canalId)) canal.setDefaultChannels(l.canalId!);
	const vendedor = new UserSelectMenuBuilder().setCustomId(`${ID_LEI.vendedor}:${l.id}`).setPlaceholder('Quem está vendendo').setDefaultUsers(l.vendedorId);
	const cargos = new RoleSelectMenuBuilder().setCustomId(`${ID_LEI.cargos}:${l.id}`).setMinValues(0).setMaxValues(10).setPlaceholder('Todo mundo pode dar lance');
	const existentes = l.cargos.filter((id) => guild.roles.cache.has(id));
	if (existentes.length) cargos.setDefaultRoles(existentes);

	const falta = pendenciasDoLeilao(l, guild);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(resumo(l)),
		separador(),
		texto(`${icone('canal')} **Canal do leilão**`),
		linha(canal),
		texto(`${icone('usuario')} **Leiloado por**\n-# Aparece na mensagem e não pode dar lance. Recebe na DM o resultado.`),
		linha(vendedor),
		texto(`${icone('cadeado')} **Quem pode dar lance**\n-# Deixe vazio para todo mundo poder dar lance.`),
		linha(cargos),
		separador(),
		linha(
			botao(`${ID_LEI.enviar}:${l.id}`, 'Enviar leilão', { estilo: ButtonStyle.Success, emoji: icone('enviar'), desativado: falta.length > 0 }),
			botao(`${ID_LEI.editar}:${l.id}`, 'Editar informações', { emoji: icone('editar') }),
			botao(`${ID_LEI.imagem}:${l.id}`, 'Imagem', { emoji: icone('imagem') }),
		),
	];
	if (falta.length) itens.push(texto(`-# ${icone('aviso')} Para enviar falta: ${falta.join(' · ')}`));
	else if (lerLeiloes(guild.id).config.topico && !podeAbrirTopico(guild, l.canalId)) {
		itens.push(texto(`-# ${icone('info')} Sem as permissões Criar tópicos públicos e Enviar mensagens em tópicos nesse canal, o leilão sai sem o tópico de discussão.`));
	}
	return painel(
		container(itens, cor()),
		linha(
			botao(ID_LEI.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_LEI.apagar}:${l.id}`, 'Apagar rascunho', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

// ---------- Gerenciar ----------

/** Acontecendo primeiro (pelo fim), depois configurando, depois os que terminaram (mais recentes primeiro). */
function ordenar(leiloes: Leilao[]) {
	const peso = (l: Leilao) => ({ ativo: 0, rascunho: 1, encerrado: 2, cancelado: 2 })[l.status];
	return [...leiloes].sort(
		(a, b) =>
			peso(a) - peso(b) ||
			(a.status === 'ativo' ? (a.terminaEm ?? 0) - (b.terminaEm ?? 0) : (b.encerradoEm ?? b.criadoEm) - (a.encerradoEm ?? a.criadoEm)),
	);
}

function situacao(l: Leilao): string {
	const frente = lider(l);
	switch (l.status) {
		case 'ativo':
			return `termina <t:${segundos(l.terminaEm!)}:R> · ${frente ? `${brl(frente.valor)} · ${plural(l.totalDeLances, 'lance', 'lances')}` : 'sem lances ainda'}`;
		case 'rascunho':
			return 'ainda não foi enviado';
		case 'encerrado':
			return `terminou <t:${segundos(l.encerradoEm ?? l.criadoEm)}:R> · ${l.vencedor ? `vendido por ${brl(l.vencedor.valor)}` : 'sem vencedor'}`;
		case 'cancelado':
			return `cancelado <t:${segundos(l.encerradoEm ?? l.criadoEm)}:R>`;
	}
}

export function painelGerenciar(guild: Guild, aviso?: string): Painel {
	const leiloes = ordenar(Object.values(lerLeiloes(guild.id).leiloes));
	const topo = [`## ${icone('regras')} Gerenciar leilões`, '-# Escolha um leilão para ver os lances, encerrar, prorrogar ou cancelar.'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!leiloes.length) {
		itens.push(texto('**Nenhum leilão ainda**\n-# Toque em **Criar leilão** para fazer o primeiro.'));
	} else {
		const linhas: string[] = [];
		let tamanho = 0;
		for (const l of leiloes) {
			const x = `${STATUS[l.status].emoji()} **${trecho(l.titulo, 60)}**\n-# ${situacao(l)}`;
			if (tamanho + x.length > 3000) {
				linhas.push(`-# … e mais ${leiloes.length - linhas.length}`);
				break;
			}
			linhas.push(x);
			tamanho += x.length + 1;
		}
		itens.push(
			texto(linhas.join('\n')),
			linha(
				lista(
					ID_LEI.escolher,
					...leiloes.slice(0, 25).map((l) => opcao(l.id, l.titulo, { emoji: STATUS[l.status].emoji(), descricao: STATUS[l.status].nome })),
				).setPlaceholder('Escolha um leilão…'),
			),
		);
	}
	const abertos = leiloes.filter((l) => !terminou(l)).length;
	itens.push(texto(`-# ${abertos}/${LIMITE_LEILOES} leilões acontecendo ou sendo configurados`));
	return painel(
		container(itens, cor()),
		linha(
			botao(ID_LEI.criar, 'Criar leilão', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
			botao(ID_LEI.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

export function painelDetalhe(l: Leilao, guild: Guild, aviso?: string): Painel {
	const c = lerLeiloes(guild.id).config;
	const st = STATUS[l.status];
	const topo = [`## ${icone('martelo')} ${escapeMarkdown(l.titulo)}`, `-# ${st.emoji()} ${st.nome} · ID \`${l.id}\``];
	if (aviso) topo.push(aviso);

	const linhas: string[] = [];
	if (l.canalId) linhas.push(`${icone('canal')} **Canal:** <#${l.canalId}>`);
	if (l.status === 'ativo' && l.terminaEm) linhas.push(`${icone('ampulheta')} **Termina:** <t:${segundos(l.terminaEm)}:F> · <t:${segundos(l.terminaEm)}:R>`);
	if (l.status === 'ativo' && l.adiado) {
		linhas.push(`${icone('aviso')} O Discord não respondeu na hora de escolher o vencedor (${trecho(l.adiado.motivo, 120)}). Os lances já fecharam: tento de novo <t:${segundos(l.adiado.ate)}:R>.`);
	}
	if (l.status === 'encerrado' && l.aConcluir) {
		linhas.push(`${icone('ampulheta')} Ainda falta contar o resultado (${l.aConcluir.falta.map((p) => ONDE_FALTA[p]).join(', ')}): tento de novo <t:${segundos(l.aConcluir.ate)}:R>.`);
	}
	if (l.status === 'rascunho') linhas.push(`${icone('ampulheta')} **Duração:** ${descreverDuracao(l.duracao)} (conta a partir do envio)`);
	if (terminou(l) && l.encerradoEm) linhas.push(`${icone('relogio')} **${l.status === 'cancelado' ? 'Cancelado' : 'Terminou'}:** <t:${segundos(l.encerradoEm)}:F>`);
	const frente = lider(l);
	linhas.push(
		frente
			? `${icone('lance')} **Lance ${l.status === 'ativo' ? 'atual' : 'mais alto'}:** ${brl(frente.valor)} por <@${frente.userId}> · ${plural(l.totalDeLances, 'lance', 'lances')} de ${plural(participantes(l), 'pessoa', 'pessoas')}`
			: `${icone('lance')} **Lances:** nenhum ainda (o primeiro precisa ser pelo menos ${brl(l.inicial)})`,
	);
	if (l.status === 'encerrado') {
		linhas.push(
			l.vencedor
				? `${icone('trofeu')} **Vencedor:** <@${l.vencedor.userId}> por ${brl(l.vencedor.valor)}`
				: `${icone('info')} **Vencedor:** ninguém (${l.lances.length ? 'quem deu lance saiu do servidor' : 'ninguém deu lance'})`,
		);
	}
	linhas.push(`${icone('usuario')} **Leiloado por:** <@${l.vendedorId}>`);
	if (l.cargos.length) linhas.push(`${icone('cadeado')} **Quem pode dar lance:** ${l.cargos.map((id) => `<@&${id}>`).join(', ')}`);
	const fim = fimDoDole(l, c);
	if (l.status === 'ativo' && l.dole && fim) linhas.push(`${icone('martelo')} **Contagem:** ${CHAMADAS[l.dole.etapa]} · vendido <t:${segundos(fim)}:R> se ninguém cobrir`);
	if (l.prorrogacoes) linhas.push(`${icone('cronometro')} Prorrogado ${plural(l.prorrogacoes, 'vez', 'vezes')} por lances no fim`);

	const link = linkDoLeilao(guild.id, l);
	const verMensagem = link ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel('Ver mensagem').setEmoji(icone('link'))] : [];
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	switch (l.status) {
		case 'rascunho':
			itens.push(separador(), linha(botao(`${ID_LEI.ver}:${l.id}`, 'Continuar configurando', { estilo: ButtonStyle.Primary, emoji: icone('editar') })));
			break;
		case 'ativo':
			itens.push(
				separador(),
				linha(
					botao(`${ID_LEI.encerrar}:${l.id}`, 'Encerrar agora', { estilo: ButtonStyle.Success, emoji: icone('trofeu') }),
					botao(`${ID_LEI.prorrogar}:${l.id}`, 'Prorrogar', { emoji: icone('cronometro') }),
					botao(`${ID_LEI.remover}:${l.id}`, 'Tirar último lance', { emoji: icone('lixeira'), desativado: !frente }),
					botao(`${ID_LEI.cancelar}:${l.id}`, 'Cancelar leilão', { estilo: ButtonStyle.Danger, emoji: icone('proibido') }),
				),
				linha(
					...(l.dole ? [botao(`${ID_LEI.parar}:${l.id}`, 'Parar dole', { emoji: icone('pausar') })] : []),
					botao(`${ID_LEI.editar}:${l.id}`, 'Editar', { emoji: icone('editar') }),
					botao(`${ID_LEI.reenviar}:${l.id}`, 'Reenviar mensagem', { emoji: icone('enviar') }),
					...verMensagem,
				),
				texto('-# **Tirar último lance** apaga o lance de quem está na frente (o anterior volta a valer). **Reenviar mensagem** manda o leilão de novo no canal e apaga a antiga.'),
			);
			break;
		default:
			itens.push(
				separador(),
				linha(...verMensagem, botao(`${ID_LEI.apagar}:${l.id}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') })),
				texto('-# Apagar tira o leilão da lista; a mensagem no canal continua lá.'),
			);
	}
	return painel(container(itens, corDoLeilao(l)), linha(botao(ID_LEI.gerenciar, 'Voltar', { emoji: icone('voltar') })));
}

const voltarAoLeilao = (l: Leilao) => ({ nao: { id: `${ID_LEI.ver}:${l.id}` }, emojiVoltar: icone('voltar') });

export const painelConfirmarCancelar = (l: Leilao): Painel =>
	painelConfirmar({
		emoji: icone('aviso'),
		titulo: 'Cancelar o leilão?',
		linhas: [
			`“${escapeMarkdown(l.titulo)}” termina sem vencedor e ninguém mais consegue dar lance.`,
			'-# A mensagem no canal continua lá, marcada como cancelada.',
		],
		sim: { id: `${ID_LEI.cancelarSim}:${l.id}`, rotulo: 'Sim, cancelar', emoji: icone('proibido') },
		...voltarAoLeilao(l),
	});

export function painelConfirmarEncerrar(l: Leilao): Painel {
	const frente = lider(l);
	return painelConfirmar({
		emoji: icone('martelo'),
		titulo: 'Encerrar o leilão agora?',
		linhas: [
			frente
				? `“${escapeMarkdown(l.titulo)}” é vendido para <@${frente.userId}> por **${brl(frente.valor)}**, e eu aviso no canal e na DM dos dois lados.`
				: `“${escapeMarkdown(l.titulo)}” ainda não tem lances: ele termina **sem vencedor**.`,
			`-# ${l.terminaEm && l.terminaEm > Date.now() ? `Pelo horário, ele terminaria <t:${segundos(l.terminaEm)}:R>. ` : ''}Depois de encerrar não dá para reabrir.`,
		],
		sim: { id: `${ID_LEI.encerrarSim}:${l.id}`, rotulo: 'Sim, encerrar', emoji: icone('trofeu'), estilo: ButtonStyle.Success },
		cor: corDoLeilao(l),
		...voltarAoLeilao(l),
	});
}

export const painelConfirmarApagar = (l: Leilao): Painel =>
	painelConfirmar({
		emoji: icone('lixeira'),
		titulo: l.status === 'rascunho' ? 'Apagar o rascunho?' : 'Apagar o leilão?',
		linhas:
			l.status === 'rascunho'
				? [`O rascunho “${escapeMarkdown(l.titulo)}” some com tudo o que já foi configurado.`]
				: [`“${escapeMarkdown(l.titulo)}” some da lista, com o histórico de lances e o vencedor.`, '-# A mensagem no canal continua lá.'],
		sim: { id: `${ID_LEI.apagarSim}:${l.id}`, rotulo: 'Sim, apagar' },
		...voltarAoLeilao(l),
	});

export function painelConfirmarRemover(l: Leilao): Painel {
	const frente = lider(l);
	const anterior = l.lances.at(-2);
	const depois = anterior ? `O lance de <@${anterior.userId}> (${brl(anterior.valor)}) volta a valer.` : 'Ninguém fica na frente: o próximo lance volta a ser o inicial.';
	return painel(
		container(
			[
				texto(
					`## ${icone('aviso')} Tirar o último lance?\n${frente ? `O lance de <@${frente.userId}> (**${brl(frente.valor)}**) sai do leilão.` : 'Não há lances.'} ${depois}\n-# Use para lances errados ou de brincadeira. Isso aparece no tópico de discussão.`,
				),
				linha(
					botao(`${ID_LEI.removerSim}:${l.id}`, 'Sim, tirar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !frente }),
					botao(`${ID_LEI.ver}:${l.id}`, 'Não, voltar', { emoji: icone('voltar') }),
				),
			],
			0xed4245,
		),
	);
}

// ---------- Configurações ----------

export function painelConfigLeiloes(guild: Guild, aviso?: string): Painel {
	const c = lerLeiloes(guild.id).config;
	const topo = [`## ${icone('configuracoes')} Configurações dos leilões`, '-# Valem para todos os leilões do servidor.'];
	if (aviso) topo.push(aviso);
	const canal = new ChannelSelectMenuBuilder()
		.setCustomId(ID_LEI.canalPadrao)
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setMinValues(0)
		.setMaxValues(1)
		.setPlaceholder('Nenhum: escolho em cada leilão');
	if (canalDeTexto(guild, c.canalId)) canal.setDefaultChannels(c.canalId!);
	const taxa = c.taxa.porcento || c.taxa.minimo;
	const regras = [
		`${icone('dinheiro')} **Taxa de MM:** ${
			taxa ? `${porcentoDigitavel(c.taxa.porcento)}% do valor${c.taxa.minimo ? ` (mínimo ${brl(c.taxa.minimo)})` : ''}` : 'sem taxa (a linha some da mensagem)'
		}`,
		`${icone('cronometro')} **Prorrogação:** ${c.prorrogar ? `lance nos últimos ${c.prorrogar} min adia o fim para ${c.prorrogar} min depois do lance` : 'desligada'}`,
		`${icone('martelo')} **Dou-lhe:** ${c.dole} segundos entre cada chamada (${c.dole * 3} segundos até o vendido)`,
	];
	const ligado = (sim: boolean) => (sim ? { rotulo: 'Ligado', estilo: ButtonStyle.Success } : { rotulo: 'Desligado', estilo: ButtonStyle.Secondary });
	const avisos = ligado(c.avisarSuperado);
	const topico = ligado(c.topico);
	return painel(
		container(
			[
				texto(topo.join('\n')),
				separador(),
				texto(`${icone('canal')} **Canal padrão**\n-# Os leilões novos já vêm com esse canal (dá para trocar em cada um).`),
				linha(canal),
				separador(),
				texto(regras.join('\n')),
				linha(botao(ID_LEI.regras, 'Editar regras', { emoji: icone('editar') })),
				separador(),
				secao(
					`${icone('notificar')} **Avisar quem foi coberto**\n-# Uma DM quando alguém cobre o lance da pessoa (no máximo uma por minuto em cada leilão).`,
					botao(ID_LEI.avisos, avisos.rotulo, { estilo: avisos.estilo }),
				),
				secao(
					`${icone('chat')} **Tópico de discussão**\n-# Abre um tópico “Discussão” em cada leilão, com a contagem e o resultado.`,
					botao(ID_LEI.topico, topico.rotulo, { estilo: topico.estilo }),
				),
			],
			cor(),
		),
		linha(botao(ID_LEI.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Respostas para quem deu lance ----------

/** Lance bem acima do mínimo: confirmar antes (evita um zero a mais sem querer). */
export function painelConfirmarLance(l: Leilao, valor: number): Painel {
	return painel(
		container(
			[
				texto(
					`## ${icone('aviso')} Confirmar lance de ${brl(valor)}?\nO mínimo agora é **${brl(proximoMinimo(l))}**: seu lance é bem maior. Lance dado não pode ser desfeito.`,
				),
				linha(
					botao(`${ID_LEILAO.confirmar}:${l.id}:${valor}`, `Sim, dar ${brl(valor)}`, { estilo: ButtonStyle.Success, emoji: icone('lance') }),
					botao(`${ID_LEILAO.desistir}:${l.id}`, 'Não, voltar', { emoji: icone('voltar') }),
				),
			],
			corDoLeilao(l),
		),
	);
}

export function painelLanceAceito(l: Leilao, valor: number, prorrogou: boolean, avisa: boolean): Painel {
	const linhas = [
		`## ${icone('sucesso')} Lance registrado!`,
		`Você deu **${brl(valor)}** em **${escapeMarkdown(l.titulo)}** e está na frente.`,
	];
	const rodape: string[] = [];
	if (prorrogou && l.terminaEm) rodape.push(`seu lance foi no fim: o leilão foi até <t:${segundos(l.terminaEm)}:T>`);
	else if (l.terminaEm) rodape.push(`termina <t:${segundos(l.terminaEm)}:R>`);
	if (avisa) rodape.push('se alguém cobrir, eu te aviso na DM');
	if (rodape.length) linhas.push(`-# ${rodape.join(' · ')}`);
	return painel(container([texto(linhas.join('\n'))], corDoLeilao(l)));
}

/** Um aviso curto, com o botão para tentar de novo quando faz sentido. */
export function painelAvisoDoLance(mensagem: string, l?: Leilao, tentarDeNovo = false): Painel {
	const itens: ItemDoContainer[] = [texto(mensagem)];
	if (tentarDeNovo && l) itens.push(linha(botao(`${ID_LEILAO.lance}:${l.id}`, 'Dar lance de novo', { estilo: ButtonStyle.Success, emoji: icone('lance') })));
	return painel(container(itens, l ? corDoLeilao(l) : null));
}
