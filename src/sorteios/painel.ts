import {
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	escapeMarkdown,
	type Guild,
} from 'discord.js';
import { LIMITE_SORTEIOS, estatisticasSorteios, listarSorteios } from '../armazenamento';
import { icone } from '../emojis';
import { ID_PAINEL } from '../painel/ids';
import type { Sorteio, UnidadeDeTempo } from '../tipos';
import { problemaDoCanal } from '../util/canais';
import { segundos, plural } from '../util/texto';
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
	separador,
	texto,
	trecho,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { lerDiario, proximoSorteio } from './diario';
import { ID_SRT, ID_SRTD, ID_SRTV, MODAL_SRT } from './ids';
import { COR_SORTEIO, linkDoSorteio, totalDeEntradas, totalDeParticipantes } from './mensagem';
import { resumoDaProva, resumoDosRequisitos } from './requisitos';
import { semValidacaoAinda } from './sorteador';
import { UNIDADES, descreverDuracao } from './tempo';
import { ESTADOS, doSorteio, emAberto } from './validacao';
import { resumoDaValidacao } from './validacao-painel';

const terminou = (s: Sorteio) => s.status === 'encerrado' || s.status === 'cancelado';

const STATUS: Record<Sorteio['status'], { nome: string; emoji: () => string }> = {
	rascunho: { nome: 'Configurando', emoji: () => icone('editar') },
	ativo: { nome: 'Acontecendo', emoji: () => icone('cor_verde') },
	encerrado: { nome: 'Encerrado', emoji: () => icone('trofeu') },
	cancelado: { nome: 'Cancelado', emoji: () => icone('cor_vermelho') },
};

const voltarPainel = () => botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') });

// ---------- Início ----------

export function painelSorteios(guild: Guild, aviso?: string): Painel {
	const sorteios = listarSorteios(guild.id);
	const ativos = sorteios.filter((s) => s.status === 'ativo');
	const stats = estatisticasSorteios(guild.id);
	const participacoes = stats.participacoes + ativos.reduce((n, s) => n + totalDeParticipantes(s), 0);
	const topo = [`## ${icone('sorteio')} Sorteios`, '-# Gerencie todos os sorteios do seu servidor de forma intuitiva.'];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('grafico')} **Estatísticas**`,
		`${icone('sorteio')} Sorteios ativos: \`${ativos.length}\``,
		`${icone('trofeu')} Sorteios realizados: \`${stats.realizados.toLocaleString('pt-BR')}\``,
		`${icone('usuarios')} Participações totais: \`${participacoes.toLocaleString('pt-BR')}\``,
	];
	const proximo = ativos.filter((s) => s.terminaEm).sort((a, b) => a.terminaEm! - b.terminaEm!)[0];
	if (proximo) linhas.push(`-# ${icone('ampulheta')} O próximo termina <t:${segundos(proximo.terminaEm!)}:R>: “${trecho(proximo.titulo, 50)}”`);
	const diario = lerDiario(guild.id);
	const situacaoDiario = !diario.ativo
		? 'desligado'
		: diario.pausado
			? 'pausado, esperando os novos produtos'
			: `ligado · próximo <t:${segundos(proximoSorteio(diario))}:R>`;
	linhas.push(`${icone('calendario')} Sorteio diário: ${situacaoDiario}`, `${icone('escudo')} Validação de ganhadores: ${resumoDaValidacao(guild)}`);
	return painel(
		container([texto(topo.join('\n')), separador(), texto(linhas.join('\n'))], COR_SORTEIO),
		linha(
			botao(ID_SRT.criar, 'Realizar sorteio', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
			botao(ID_SRT.gerenciar, 'Gerenciar sorteios', { emoji: icone('regras') }),
			botao(ID_SRTD.inicio, 'Sorteio diário', { estilo: ButtonStyle.Primary, emoji: icone('calendario') }),
		),
		linha(botao(ID_SRTV.inicio, 'Validação de ganhadores', { emoji: icone('escudo') }), voltarPainel()),
	);
}

// ---------- Criar e editar ----------

export interface ValoresSorteio {
	titulo?: string;
	descricao?: string;
	vencedores?: string;
	duracao?: string;
	unidade?: UnidadeDeTempo;
}

export const valoresDoSorteio = (s: Sorteio): ValoresSorteio => ({
	titulo: s.titulo,
	descricao: s.descricao,
	vencedores: String(s.vencedores),
	duracao: String(s.duracao.valor),
	unidade: s.duracao.unidade,
});

export function modalSorteio(customId: string, v: ValoresSorteio = {}) {
	const unidade = v.unidade ?? 'horas';
	return new ModalBuilder()
		.setCustomId(customId)
		.setTitle(customId === MODAL_SRT.criar ? 'Realizar sorteio' : 'Editar sorteio')
		.addLabelComponents(
			rotulo('Título').setTextInputComponent(campo('titulo', { dica: 'Ex: Sorteio de Nitro', max: 100, obrigatorio: true, valor: v.titulo })),
			rotulo('Descrição', 'Até 1.000 caracteres. Aceita negrito, links, ícones (:presente:) e --- para dividir.').setTextInputComponent(
				campo('descricao', { longo: true, dica: 'Conte o que vai ser sorteado e as regras...', max: 1000, obrigatorio: true, valor: v.descricao }),
			),
			rotulo('Número de vencedores', 'De 1 a 50.').setTextInputComponent(
				campo('vencedores', { dica: 'Ex: 1', max: 2, obrigatorio: true, valor: v.vencedores ?? '1' }),
			),
			rotulo('Duração', 'Quanto tempo o sorteio fica aberto, na unidade escolhida abaixo.').setTextInputComponent(
				campo('duracao', { dica: 'Ex: 30', max: 6, obrigatorio: true, valor: v.duracao }),
			),
			rotulo('Unidade da duração').setStringSelectMenuComponent(
				lista(
					'unidade',
					...(Object.keys(UNIDADES) as UnidadeDeTempo[]).map((u) =>
						opcao(u, u[0].toUpperCase() + u.slice(1), { emoji: icone(u === 'meses' || u === 'dias' ? 'calendario' : 'relogio'), descricao: `Ex: ${UNIDADES[u].exemplo}`, padrao: u === unidade }),
					),
				).setRequired(true),
			),
		);
}

export function modalPremio(s: Sorteio) {
	return new ModalBuilder()
		.setCustomId(`${MODAL_SRT.premio}:${s.id}`)
		.setTitle('Prêmio na DM')
		.addTextDisplayComponents(
			texto(
				'Depois que a prova do ganhador for **aprovada**, eu envio este texto na DM dele.\n-# Pode ser um texto, um link ou um código. Deixe vazio para não entregar nada na DM.',
			),
		)
		.addLabelComponents(
			rotulo('Prêmio', 'Até 2.000 caracteres.').setTextInputComponent(
				campo('premio', { longo: true, max: 2000, dica: 'Ex: Seu código é ABCD-1234', valor: s.premio?.texto }),
			),
			rotulo('Um prêmio diferente para cada vencedor', 'Cada linha vai para um vencedor (ex.: um código por linha).').setCheckboxComponent(
				new CheckboxBuilder().setCustomId('por_linha').setDefault(s.premio?.porLinha ?? false),
			),
		);
}

// ---------- Configurar antes de enviar ----------

/** O que falta para enviar o sorteio (vazio = pronto). */
export function pendenciasDoSorteio(s: Sorteio, guild: Guild): string[] {
	const falta: string[] = [];
	const canal = problemaDoCanal(guild, s.canalId);
	if (canal) falta.push(canal);
	if (s.premio?.porLinha) {
		const linhas = s.premio.texto.split('\n').filter((l) => l.trim()).length;
		if (linhas < s.vencedores) falta.push(`o prêmio tem ${plural(linhas, 'linha', 'linhas')} para ${plural(s.vencedores, 'vencedor', 'vencedores')}`);
	}
	return falta;
}

function resumo(s: Sorteio): string {
	const descricao = s.descricao.length > 300 ? `${s.descricao.slice(0, 299)}…` : s.descricao;
	const premio = s.premio ? (s.premio.porLinha ? 'um por vencedor' : 'configurado') : 'não';
	return [
		`### ${escapeMarkdown(s.titulo)}`,
		descricao
			.split('\n')
			.map((l) => `> ${l}`)
			.join('\n'),
		`${icone('trofeu')} ${plural(s.vencedores, 'vencedor', 'vencedores')} · ${icone('ampulheta')} dura ${descreverDuracao(s.duracao)} · ${icone('presente')} Prêmio na DM: ${premio}`,
		`${icone('regras')} Requisitos: ${resumoDosRequisitos(s.requisitos)}`,
		`${icone('camera')} Prova do ganhador: ${resumoDaProva(s.prova)}`,
	].join('\n');
}

export function painelConfigurar(s: Sorteio, guild: Guild, aviso?: string): Painel {
	const topo = [`## ${icone('sorteio')} Configurar sorteio`, '-# Escolha onde enviar e quem pode participar. Depois toque em **Enviar sorteio**.'];
	if (aviso) topo.push(aviso);

	const canal = new ChannelSelectMenuBuilder()
		.setCustomId(`${ID_SRT.canal}:${s.id}`)
		.setChannelTypes(...TIPOS_DE_CANAL)
		.setPlaceholder('Escolha o canal onde o sorteio vai aparecer');
	if (canalDeTexto(guild, s.canalId)) canal.setDefaultChannels(s.canalId!);
	const cargos = (customId: string, ids: string[], dica: string) => {
		const menu = new RoleSelectMenuBuilder().setCustomId(customId).setMinValues(0).setMaxValues(10).setPlaceholder(dica);
		const existentes = ids.filter((id) => guild.roles.cache.has(id));
		if (existentes.length) menu.setDefaultRoles(existentes);
		return menu;
	};

	const falta = pendenciasDoSorteio(s, guild);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(resumo(s)),
		separador(),
		texto(`${icone('canal')} **Canal do sorteio**`),
		linha(canal),
		texto(`${icone('cadeado')} **Quem pode participar**\n-# Deixe vazio para todo mundo poder participar.`),
		linha(cargos(`${ID_SRT.cargos}:${s.id}`, s.cargosPermitidos, 'Todos podem participar')),
		texto(`${icone('estrela')} **Cargos com 2 entradas**\n-# Quem tiver um destes cargos entra com 2 chances de ganhar.`),
		linha(cargos(`${ID_SRT.duplos}:${s.id}`, s.cargosDuplos, 'Ninguém tem entrada dupla')),
		separador(),
		linha(
			botao(`${ID_SRT.enviar}:${s.id}`, 'Enviar sorteio', { estilo: ButtonStyle.Success, emoji: icone('enviar'), desativado: falta.length > 0 }),
			botao(`${ID_SRT.editar}:${s.id}`, 'Editar informações', { emoji: icone('editar') }),
			botao(`${ID_SRT.premio}:${s.id}`, 'Prêmio na DM', { emoji: icone('presente') }),
			botao(`${ID_SRT.requisitos}:${s.id}`, 'Requisitos', { emoji: icone('regras') }),
			botao(`${ID_SRT.prova}:${s.id}`, 'Prova', { emoji: icone('camera') }),
		),
	];
	if (falta.length) itens.push(texto(`-# ${icone('aviso')} Para enviar falta: ${falta.join(' · ')}`));
	return painel(
		container(itens, COR_SORTEIO),
		linha(
			botao(ID_SRT.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_SRT.apagar}:${s.id}`, 'Apagar rascunho', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

// ---------- Gerenciar ----------

/** Acontecendo primeiro (pelo fim), depois configurando, depois os que terminaram (mais recentes primeiro). */
function ordenar(sorteios: Sorteio[]) {
	const peso = (s: Sorteio) => ({ ativo: 0, rascunho: 1, encerrado: 2, cancelado: 2 })[s.status];
	return [...sorteios].sort(
		(a, b) =>
			peso(a) - peso(b) ||
			(a.status === 'ativo' ? (a.terminaEm ?? 0) - (b.terminaEm ?? 0) : (b.encerradoEm ?? b.criadoEm) - (a.encerradoEm ?? a.criadoEm)),
	);
}

function situacao(s: Sorteio): string {
	switch (s.status) {
		case 'ativo':
			return `termina <t:${segundos(s.terminaEm!)}:R> · ${plural(totalDeParticipantes(s), 'participante', 'participantes')}`;
		case 'rascunho':
			return 'ainda não foi enviado';
		case 'encerrado':
			return `terminou <t:${segundos(s.encerradoEm ?? s.criadoEm)}:R> · ${plural(s.ganhadores.length, 'ganhador', 'ganhadores')}`;
		case 'cancelado':
			return `cancelado <t:${segundos(s.encerradoEm ?? s.criadoEm)}:R>`;
	}
}

export function painelGerenciar(guild: Guild, aviso?: string): Painel {
	const sorteios = ordenar(listarSorteios(guild.id));
	const topo = [`## ${icone('regras')} Gerenciar sorteios`, '-# Escolha um sorteio para ver os detalhes, encerrar, sortear de novo ou apagar.'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!sorteios.length) {
		itens.push(texto('**Nenhum sorteio ainda**\n-# Toque em **Realizar sorteio** para criar o primeiro.'));
	} else {
		const linhas: string[] = [];
		let tamanho = 0;
		for (const s of sorteios) {
			const l = `${STATUS[s.status].emoji()} **${trecho(s.titulo, 60)}**\n-# ${situacao(s)}`;
			if (tamanho + l.length > 3000) {
				linhas.push(`-# … e mais ${sorteios.length - linhas.length}`);
				break;
			}
			linhas.push(l);
			tamanho += l.length + 1;
		}
		itens.push(
			texto(linhas.join('\n')),
			linha(
				lista(
					ID_SRT.escolher,
					...sorteios.slice(0, 25).map((s) => opcao(s.id, s.titulo, { emoji: STATUS[s.status].emoji(), descricao: STATUS[s.status].nome })),
				).setPlaceholder('Escolha um sorteio…'),
			),
		);
	}
	const emAndamento = sorteios.filter((s) => !terminou(s)).length;
	itens.push(texto(`-# ${emAndamento}/${LIMITE_SORTEIOS} sorteios em andamento ou sendo configurados`));
	return painel(
		container(itens, COR_SORTEIO),
		linha(
			botao(ID_SRT.criar, 'Realizar sorteio', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
			botao(ID_SRT.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

export function painelDetalhe(s: Sorteio, guild: Guild, aviso?: string): Painel {
	const st = STATUS[s.status];
	const topo = [`## ${icone('sorteio')} ${escapeMarkdown(s.titulo)}`, `-# ${st.emoji()} ${st.nome} · ID \`${s.id}\``];
	if (aviso) topo.push(aviso);

	const antigos = s.status === 'encerrado' ? semValidacaoAinda(s) : [];
	const linhas: string[] = [];
	if (s.canalId) linhas.push(`${icone('canal')} **Canal:** <#${s.canalId}>`);
	if (s.status === 'ativo' && s.terminaEm) linhas.push(`${icone('ampulheta')} **Termina:** <t:${segundos(s.terminaEm)}:F> · <t:${segundos(s.terminaEm)}:R>`);
	if (s.status === 'rascunho') linhas.push(`${icone('ampulheta')} **Duração:** ${descreverDuracao(s.duracao)} (conta a partir do envio)`);
	if (s.status === 'ativo' && s.adiado) {
		linhas.push(`${icone('aviso')} O Discord não respondeu na hora de escolher os ganhadores (${trecho(s.adiado.motivo, 120)}). Ninguém foi eliminado: tento de novo <t:${segundos(s.adiado.ate)}:R>.`);
	}
	if (s.status === 'encerrado' && s.aConcluir) {
		linhas.push(`${icone('ampulheta')} Ainda falta ${s.aConcluir.anunciar ? 'contar o resultado no canal' : 'abrir a validação dos ganhadores'}: tento de novo <t:${segundos(s.aConcluir.ate)}:R>.`);
	}
	if (terminou(s) && s.encerradoEm) linhas.push(`${icone('relogio')} **${s.status === 'cancelado' ? 'Cancelado' : 'Terminou'}:** <t:${segundos(s.encerradoEm)}:F>`);
	const entradas = totalDeEntradas(s);
	const participantes = totalDeParticipantes(s);
	linhas.push(
		`${icone('trofeu')} **Vencedores:** ${s.vencedores}`,
		`${icone('usuarios')} **Participantes:** ${participantes.toLocaleString('pt-BR')}${entradas !== participantes ? ` (${plural(entradas, 'entrada', 'entradas')})` : ''}`,
	);
	if (s.cargosPermitidos.length) linhas.push(`${icone('cadeado')} **Quem pode participar:** ${s.cargosPermitidos.map((id) => `<@&${id}>`).join(', ')}`);
	if (s.cargosDuplos.length) linhas.push(`${icone('estrela')} **Entrada dupla:** ${s.cargosDuplos.map((id) => `<@&${id}>`).join(', ')}`);
	linhas.push(`${icone('presente')} **Prêmio na DM:** ${s.premio ? (s.premio.porLinha ? 'um diferente para cada vencedor' : 'sim') : 'não'}`);
	if (s.status === 'ativo' || s.requisitos?.ativo) linhas.push(`${icone('regras')} **Requisitos:** ${resumoDosRequisitos(s.requisitos)}`);
	if (s.status === 'ativo') linhas.push(`${icone('camera')} **Prova do ganhador:** ${resumoDaProva(s.prova)}`);

	if (s.status === 'encerrado') {
		linhas.push(
			s.ganhadores.length
				? `${icone('trofeu')} **Ganhadores:** ${s.ganhadores.map((id) => `<@${id}>`).join(', ')}`
				: `${icone('info')} **Ganhadores:** ninguém pôde ganhar`,
		);
		const validacoes = doSorteio(s.guildId, s.id);
		if (validacoes.length || Object.keys(s.entregas).length) {
			linhas.push(`${icone('presente')} **Prêmios entregues:** ${s.ganhadores.filter((id) => s.entregas[id]?.ok || validacoes.some((v) => v.pessoa === id && v.estado === 'entregue')).length}/${s.ganhadores.length}`);
			for (const v of validacoes.slice(-10)) linhas.push(`-# ${ESTADOS[v.estado].emoji} <@${v.pessoa}>: ${ESTADOS[v.estado].nome.toLowerCase()} (validação \`#${v.id}\`)`);
			for (const id of antigos.slice(0, 10)) linhas.push(`-# ${icone('aviso')} <@${id}>: ${s.entregas[id].motivo ?? 'não chegou'}`);
		}
	}

	const acoes: ButtonBuilder[] = [];
	const link = linkDoSorteio(s);
	switch (s.status) {
		case 'rascunho':
			acoes.push(botao(`${ID_SRT.configurar}:${s.id}`, 'Continuar configurando', { estilo: ButtonStyle.Primary, emoji: icone('editar') }));
			break;
		case 'ativo':
			acoes.push(
				botao(`${ID_SRT.encerrar}:${s.id}`, 'Encerrar agora', { estilo: ButtonStyle.Success, emoji: icone('trofeu') }),
				botao(`${ID_SRT.cancelar}:${s.id}`, 'Cancelar sorteio', { estilo: ButtonStyle.Danger, emoji: icone('proibido') }),
				botao(`${ID_SRT.requisitos}:${s.id}`, 'Requisitos', { emoji: icone('regras') }),
				botao(`${ID_SRT.prova}:${s.id}`, 'Prova', { emoji: icone('camera') }),
			);
			break;
		case 'encerrado': {
			acoes.push(botao(`${ID_SRT.sortearOutro}:${s.id}`, 'Sortear outro', { estilo: ButtonStyle.Primary, emoji: icone('dado') }));
			if (antigos.length) acoes.push(botao(`${ID_SRT.validar}:${s.id}`, 'Pedir a prova', { emoji: icone('presente') }));
			break;
		}
	}
	if (link) acoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel('Ver mensagem').setEmoji(icone('link')));
	if (s.status !== 'ativo') acoes.push(botao(`${ID_SRT.apagar}:${s.id}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }));

	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	if (acoes.length) itens.push(separador(), linha(...acoes.slice(0, 5)));
	if (s.status === 'encerrado') itens.push(texto('-# **Sortear outro** escolhe mais um ganhador entre quem participou, sem repetir.'));
	return painel(container(itens, COR_SORTEIO), linha(botao(ID_SRT.gerenciar, 'Voltar', { emoji: icone('voltar') })));
}

export const painelConfirmarCancelar = (s: Sorteio): Painel =>
	painelConfirmar({
		emoji: icone('aviso'),
		titulo: 'Cancelar o sorteio?',
		linhas: [
			`“${escapeMarkdown(s.titulo)}” termina sem ganhador e ninguém mais consegue participar.`,
			'-# A mensagem no canal continua lá, marcada como cancelada.',
		],
		sim: { id: `${ID_SRT.confirmarCancelar}:${s.id}`, rotulo: 'Sim, cancelar', emoji: icone('proibido') },
		nao: { id: `${ID_SRT.ver}:${s.id}` },
		emojiVoltar: icone('voltar'),
	});

export function painelConfirmarEncerrar(s: Sorteio): Painel {
	const linhas = [
		`Eu escolho agora ${plural(s.vencedores, 'ganhador', 'ganhadores')} entre ${plural(totalDeParticipantes(s), 'participante', 'participantes')} de “${escapeMarkdown(s.titulo)}”, aviso no canal e peço a prova na DM. O prêmio só sai depois da aprovação.`,
	];
	if (s.terminaEm && s.terminaEm > Date.now()) linhas.push(`-# Pelo horário, ele terminaria <t:${segundos(s.terminaEm)}:R>. Depois de encerrar não dá para reabrir.`);
	else linhas.push('-# Depois de encerrar não dá para reabrir.');
	return painelConfirmar({
		emoji: icone('trofeu'),
		titulo: 'Encerrar o sorteio agora?',
		linhas,
		sim: { id: `${ID_SRT.confirmarEncerrar}:${s.id}`, rotulo: 'Sim, encerrar', estilo: ButtonStyle.Success },
		nao: { id: `${ID_SRT.ver}:${s.id}` },
		emojiVoltar: icone('voltar'),
		cor: COR_SORTEIO,
	});
}

export function painelConfirmarApagar(s: Sorteio): Painel {
	const rascunho = s.status === 'rascunho';
	const falhas = doSorteio(s.guildId, s.id).filter(emAberto).length;
	const linhas = [
		rascunho
			? `O rascunho “${escapeMarkdown(s.titulo)}” some com tudo o que já foi configurado.`
			: `“${escapeMarkdown(s.titulo)}” some do histórico: não dá mais para sortear outro ganhador nem entregar o que falta.`,
	];
	if (falhas) linhas.push(`${icone('aviso')} ${plural(falhas, 'ganhador ainda espera', 'ganhadores ainda esperam')} a validação: apagando, ela é cancelada e o prêmio não sai mais. O histórico fica.`);
	if (!rascunho) linhas.push('-# A mensagem no canal continua lá.');
	return painelConfirmar({
		emoji: icone('lixeira'),
		titulo: rascunho ? 'Apagar o rascunho?' : 'Apagar o sorteio?',
		linhas,
		sim: { id: `${ID_SRT.confirmarApagar}:${s.id}`, rotulo: 'Sim, apagar' },
		nao: { id: `${ID_SRT.ver}:${s.id}` },
		emojiVoltar: icone('voltar'),
	});
}
