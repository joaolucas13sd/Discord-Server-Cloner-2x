import {
	ButtonStyle,
	FileBuilder,
	MediaGalleryBuilder,
	MessageFlags,
	StringSelectMenuBuilder,
	escapeMarkdown,
	type AttachmentPayload,
	type Guild,
	type MessageActionRowComponentBuilder,
} from 'discord.js';
import { caminhoImagem, imagemExiste } from '../armazenamento';
import { emailsEmUso } from '../emails/dados';
import { ID_COD, ID_EML } from '../emails/ids';
import { corDoTema, emojiDoBotao, icone } from '../emojis';
import { botao, container, linha, opcao, separador, texto, trecho, type ItemDoContainer } from '../util/ui';
import {
	MAX_BOTOES,
	descreverHorario,
	numeroDoTicket,
	type HorarioDeAtendimento,
	type MotivoDaIaParar,
	type OpcaoDeTicket,
	type PainelDeTicket,
	type Ticket,
	type TicketFechado,
} from './dados';
import { ACAO, ID_TKT, ID_TKTDM } from './ids';

/** As mensagens dos tickets: o painel no canal, o começo do ticket, o fechamento, a DM e os registros. */

export interface MensagemComArquivos {
	components: ReturnType<typeof container | typeof linha>[];
	files: AttachmentPayload[];
	flags: MessageFlags.IsComponentsV2;
	allowedMentions: { parse: []; users?: string[]; roles?: string[] };
}

const segundos = (ms: number) => Math.floor(ms / 1000);

/** "2 h 15 min", "3 dias e 4 h", "menos de 1 min" */
export function duracao(ms: number): string {
	const min = Math.floor(ms / 60_000);
	if (min < 1) return 'menos de 1 min';
	const d = Math.floor(min / 1440);
	const h = Math.floor((min % 1440) / 60);
	const m = min % 60;
	if (d) return h ? `${d} ${d === 1 ? 'dia' : 'dias'} e ${h} h` : `${d} ${d === 1 ? 'dia' : 'dias'}`;
	if (h) return m ? `${h} h ${m} min` : `${h} h`;
	return `${m} min`;
}

/** O nome do arquivo da imagem do painel na mensagem (attachment://...). */
const extensao = (arquivo: string) => arquivo.split('.').pop() ?? 'png';
export const nomeDaImagemDoPainel = (p: PainelDeTicket) => (p.imagem && 'arquivo' in p.imagem ? `painel-${p.id}.${extensao(p.imagem.arquivo)}` : null);

/** A imagem do painel (null se não tem ou se o arquivo sumiu). */
function imagemDoPainel(p: PainelDeTicket): { url: string; arquivo?: AttachmentPayload } | null {
	if (!p.imagem) return null;
	if ('url' in p.imagem) return { url: p.imagem.url };
	if (!imagemExiste(p.imagem.arquivo)) return null;
	const nome = nomeDaImagemDoPainel(p)!;
	return { url: `attachment://${nome}`, arquivo: { attachment: caminhoImagem(p.imagem.arquivo), name: nome } };
}

/** O emoji da opção (os ícones do bot ficam guardados como :nome:), ou o do ticket. */
export const emojiDaOpcao = (o: Pick<OpcaoDeTicket, 'emoji'>, guild?: Guild) => emojiDoBotao(o.emoji ?? undefined, guild) ?? icone('ticket');

// ---------- O painel no canal ----------

/** O painel que fica no canal: o texto, a imagem e um botão (ou o menu) para cada opção. */
export function mensagemDoPainel(p: PainelDeTicket, horario: HorarioDeAtendimento, iaAtende: boolean, guild?: Guild): MensagemComArquivos {
	const itens: ItemDoContainer[] = [];
	const imagem = imagemDoPainel(p);
	if (imagem) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL(imagem.url).setDescription(trecho(p.titulo, 200))));
	itens.push(texto(`## ${p.titulo}\n${p.descricao}`.slice(0, 3800)));
	if (horario.ligado) {
		itens.push(
			texto(`-# ${icone('relogio')} Atendimento da equipe: ${descreverHorario(horario)}${iaAtende ? ' · fora desse horário, o assistente virtual atende' : ''}`),
		);
	} else if (iaAtende) itens.push(texto(`-# ${icone('robo')} O assistente virtual atende na hora, e a equipe entra quando você precisar.`));
	itens.push(separador());
	const opcoes = p.opcoes;
	if (p.estilo === 'botoes' && opcoes.length <= MAX_BOTOES) {
		itens.push(
			linha(
				...opcoes.map((o) =>
					botao(`${ID_TKT.abrir}:${p.id}:${o.id}`, o.nome.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Abrir ticket', { estilo: ButtonStyle.Secondary, emoji: emojiDaOpcao(o, guild) }),
				),
			),
		);
	} else {
		const menu = new StringSelectMenuBuilder()
			.setCustomId(`${ID_TKT.menu}:${p.id}`)
			.setPlaceholder(trecho(p.textoDoMenu, 150) || 'Escolha o assunto')
			.addOptions(opcoes.map((o) => opcao(o.id, o.nome, { emoji: emojiDaOpcao(o, guild), descricao: o.descricao || undefined })));
		itens.push(linha(menu));
	}
	return {
		components: [container(itens, p.cor ?? corDoTema())],
		files: imagem?.arquivo ? [imagem.arquivo] : [],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
	};
}

// ---------- O começo do ticket ----------

export interface SituacaoDoTicket {
	/** O assistente virtual está atendendo agora. */
	iaAtende: boolean;
	/** O horário da equipe, quando ela está fora dele agora. */
	foraDoHorario: HorarioDeAtendimento | null;
	/** Os cargos que atendem (marcados ao abrir, quando a opção pede). */
	equipe: string[];
	marcarEquipe: boolean;
	/** Há contas com código de verificação: mostra o botão "Código". */
	codigos?: boolean;
}

/** A primeira mensagem do ticket: boas-vindas, as respostas do formulário e os botões. */
export function mensagemDeAbertura(t: Ticket, o: OpcaoDeTicket, s: SituacaoDoTicket) {
	const itens: ItemDoContainer[] = [
		texto(`## ${icone('ticket')} Ticket #${numeroDoTicket(t.numero)} · ${trecho(o.nome, 80)}`),
		texto(`Olá, <@${t.donoId}>! ${o.boasVindas}`.slice(0, 2000)),
	];
	if (t.respostas.length) {
		itens.push(texto(t.respostas.map((r) => `**${escapeMarkdown(r.pergunta)}**\n${r.resposta.split('\n').map((l) => `> ${l}`).join('\n')}`).join('\n').slice(0, 3000)));
	}
	const notas: string[] = [];
	if (t.assumidoPor) notas.push(`${icone('suporte')} Atendido por <@${t.assumidoPor}>`);
	else if (s.iaAtende) notas.push(`${icone('robo')} O assistente virtual responde primeiro. Para falar com uma pessoa, toque em **Chamar atendente**.`);
	if (s.foraDoHorario) notas.push(`${icone('relogio')} A equipe atende ${descreverHorario(s.foraDoHorario)} e responde aqui assim que voltar.`);
	if (s.marcarEquipe && s.equipe.length && !s.iaAtende) notas.push(s.equipe.map((id) => `<@&${id}>`).join(' '));
	if (notas.length) itens.push(texto(notas.map((n) => `-# ${n}`).join('\n')));
	itens.push(separador());
	itens.push(
		linha(
			botao(ID_TKT.chamar, 'Chamar atendente', { estilo: ButtonStyle.Primary, emoji: icone('suporte') }),
			t.assumidoPor
				? botao(ID_TKT.assumir, 'Assumido', { estilo: ButtonStyle.Success, emoji: icone('check'), desativado: true })
				: botao(ID_TKT.assumir, 'Assumir', { estilo: ButtonStyle.Success, emoji: icone('check') }),
			...(s.codigos ? [botao(ID_COD.pedir, 'Código', { emoji: icone('chave') })] : []),
			botao(ID_TKT.gerenciar, 'Gerenciar', { emoji: icone('configuracoes') }),
			botao(ID_TKT.fechar, 'Fechar', { estilo: ButtonStyle.Danger, emoji: icone('cadeado') }),
		),
	);
	return {
		components: [container(itens, corDoTema())],
		flags: MessageFlags.IsComponentsV2 as const,
		// Só quem abriu e, quando a opção pede (sem a IA na frente), a equipe são marcados
		allowedMentions: { parse: [] as [], users: [t.donoId], roles: s.marcarEquipe && !s.iaAtende ? s.equipe : [] },
	};
}

/** Uma mensagem curta do bot no ticket (aviso, mudança), com quem pode ser marcado. */
export function avisoNoTicket(conteudo: string, marcar: { users?: string[]; roles?: string[] } = {}) {
	return {
		components: [container([texto(conteudo.slice(0, 3900))], corDoTema())],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [], users: marcar.users ?? [], roles: marcar.roles ?? [] },
	};
}

// ---------- Painel da equipe ----------

const POR_QUE_A_IA_PAROU: Record<MotivoDaIaParar['tipo'], string> = {
	equipe: 'a equipe entrou no atendimento',
	'pediu-humano': 'o cliente pediu uma pessoa',
	'nao-sabe': 'ela não sabia responder',
	'precisa-equipe': 'o caso precisa da equipe',
	limite: 'chegou ao limite de respostas',
	desligada: 'a equipe desligou',
	erro: 'deu erro ao falar com a IA',
};

export function situacaoDaIa(t: Ticket, iaDisponivel: boolean): string {
	if (t.ia.ligada && iaDisponivel) return `atendendo (${t.ia.respostas} ${t.ia.respostas === 1 ? 'resposta' : 'respostas'})`;
	if (t.ia.parou) return `parou: ${POR_QUE_A_IA_PAROU[t.ia.parou.tipo]}`;
	return iaDisponivel ? 'desligada neste ticket' : 'desligada';
}

/** O painel da equipe (só quem clicou vê). */
export function painelDaEquipe(guild: Guild, t: Ticket, o: OpcaoDeTicket | undefined, iaDisponivel: boolean, aviso?: string) {
	const call = t.callId && guild.channels.cache.has(t.callId) ? `<#${t.callId}>` : 'nenhuma';
	const linhas = [
		`## ${icone('configuracoes')} Ticket #${numeroDoTicket(t.numero)}${o ? ` · ${trecho(o.nome, 60)}` : ''}`,
		`${icone('usuario')} **Cliente:** <@${t.donoId}> · aberto <t:${segundos(t.abertoEm)}:R>`,
		`${icone('suporte')} **Atendente:** ${t.assumidoPor ? `<@${t.assumidoPor}>` : 'ninguém ainda'}`,
		`${icone('robo')} **Assistente virtual:** ${situacaoDaIa(t, iaDisponivel)}`,
		`${icone('usuarios')} **Adicionados:** ${t.adicionados.length ? t.adicionados.map((id) => `<@${id}>`).join(', ') : 'ninguém'}`,
		`${icone('call')} **Call:** ${call}`,
	];
	const itens: ItemDoContainer[] = [texto(linhas.join('\n'))];
	if (aviso) itens.push(texto(aviso));
	const a = (acao: string) => `${ID_TKT.acao}:${acao}`;
	const temCall = t.callId && guild.channels.cache.has(t.callId);
	return {
		components: [
			container(itens, corDoTema()),
			linha(
				t.assumidoPor
					? botao(a(ACAO.liberar), 'Largar', { emoji: icone('cadeado_aberto') })
					: botao(a(ACAO.assumir), 'Assumir', { estilo: ButtonStyle.Success, emoji: icone('check') }),
				botao(a(ACAO.transferir), 'Passar para outro', { emoji: icone('setas') }),
				botao(a(ACAO.notificar), 'Avisar cliente', { emoji: icone('notificar') }),
				botao(a(ACAO.renomear), 'Renomear', { emoji: icone('editar') }),
			),
			linha(
				botao(a(ACAO.adicionar), 'Adicionar pessoa', { emoji: icone('mais') }),
				botao(a(ACAO.remover), 'Tirar pessoa', { emoji: icone('expulsar'), desativado: !t.adicionados.length }),
				botao(a(ACAO.mover), 'Mudar assunto', { emoji: icone('tag') }),
				botao(a(ACAO.call), temCall ? 'Apagar call' : 'Criar call', { emoji: icone('call') }),
			),
			linha(
				botao(a(ACAO.entregar), 'Entregar produto', { estilo: ButtonStyle.Success, emoji: icone('entrega') }),
				botao(a(ACAO.resumo), 'Resumo da IA', { emoji: icone('cerebro'), desativado: !iaDisponivel }),
				botao(a(ACAO.ia), t.ia.ligada ? 'Desligar IA' : 'Ligar IA', { emoji: icone('robo'), desativado: !iaDisponivel }),
				botao(a(ACAO.transcript), 'Transcript', { emoji: icone('arquivo') }),
			),
			linha(
				...(emailsEmUso(guild.id) ? [botao(ID_EML.ticket, 'Conta e códigos', { emoji: icone('chave') })] : []),
				botao(a(ACAO.fechar), 'Fechar ticket', { estilo: ButtonStyle.Danger, emoji: icone('cadeado') }),
			),
		] as (ReturnType<typeof container> | ReturnType<typeof linha>)[],
		allowedMentions: { parse: [] as [] },
	};
}

// ---------- Fechamento ----------

export function mensagemFechando(porId: string, motivo: string, apagaEm: number) {
	const linhas = [`## ${icone('cadeado')} Ticket fechado`, `Fechado por <@${porId}>.`];
	if (motivo) linhas.push(`**Motivo:** ${trecho(motivo, 500)}`);
	linhas.push(`-# Este canal será apagado <t:${segundos(apagaEm)}:R>.`);
	return avisoNoTicket(linhas.join('\n'));
}

export interface InfoDoFechamento {
	servidor: string;
	opcao: string;
	/** Nomes para mostrar na DM (lá as menções nem sempre aparecem). */
	nomeDoAtendente: string | null;
	nomeDeQuemFechou: string;
	mensagens: number;
	ia: string;
	arquivo: string | null;
}

/** A DM para quem abriu: o resumo e o transcript. */
export function dmDoFechamento(f: TicketFechado, info: InfoDoFechamento) {
	const linhas = [
		`## ${icone('ticket')} Seu atendimento foi encerrado`,
		`**${trecho(info.servidor, 80)}** · Ticket #${numeroDoTicket(f.numero)} · ${trecho(info.opcao, 60)}`,
		'',
		`${icone('calendario')} **Aberto:** <t:${segundos(f.abertoEm)}:f>`,
		`${icone('relogio')} **Duração:** ${duracao(f.fechadoEm - f.abertoEm)}`,
	];
	if (info.nomeDoAtendente) linhas.push(`${icone('suporte')} **Atendido por:** ${escapeMarkdown(info.nomeDoAtendente)}`);
	linhas.push(`${icone('cadeado')} **Fechado por:** ${escapeMarkdown(info.nomeDeQuemFechou)}`);
	if (f.motivo) linhas.push(`${icone('texto')} **Motivo:** ${trecho(f.motivo, 300)}`);
	const itens: ItemDoContainer[] = [texto(linhas.join('\n'))];
	if (info.arquivo) {
		itens.push(new FileBuilder().setURL(`attachment://${info.arquivo}`));
		itens.push(texto(`-# A conversa inteira está no arquivo acima: abra no navegador.`));
	}
	return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** O pedido de avaliação (uma mensagem à parte na DM, para a nota mudar só ela). */
export function pedidoDeAvaliacao(guildId: string, f: TicketFechado) {
	return {
		components: [
			container(
				[
					texto(`### ${icone('estrela')} Como foi o atendimento?\n-# Ticket #${numeroDoTicket(f.numero)} · toque numa nota de 1 (ruim) a 5 (ótimo). Sua opinião ajuda a equipe a melhorar.`),
					linha(...botoesDeNota(guildId, f.numero)),
				],
				corDoTema(),
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

export function botoesDeNota(guildId: string, numero: number, escolhida?: number): MessageActionRowComponentBuilder[] {
	return [1, 2, 3, 4, 5].map((n) =>
		botao(`${ID_TKTDM.nota}:${guildId}:${numero}:${n}`, String(n), {
			estilo: escolhida === n ? ButtonStyle.Success : ButtonStyle.Secondary,
			emoji: icone('estrela'),
			desativado: escolhida !== undefined,
		}),
	);
}

/** A DM depois de avaliar: agradece e oferece deixar um comentário. */
export function avaliacaoRecebida(guildId: string, f: TicketFechado) {
	const estrelas = icone('estrela').repeat(f.nota ?? 0);
	const linhas = [`### ${icone('coracao')} Obrigado pela avaliação!`, `${estrelas} **${f.nota}/5** · Ticket #${numeroDoTicket(f.numero)}`];
	if (f.comentario) linhas.push(`> ${trecho(f.comentario, 900)}`);
	const itens: ItemDoContainer[] = [texto(linhas.join('\n')), linha(...botoesDeNota(guildId, f.numero, f.nota ?? undefined))];
	if (!f.comentario) itens.push(linha(botao(`${ID_TKTDM.comentar}:${guildId}:${f.numero}`, 'Deixar um comentário', { emoji: icone('chat') })));
	return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** O registro do ticket fechado, para a equipe (canal de logs). */
export function registroDoFechamento(f: TicketFechado, info: InfoDoFechamento) {
	const linhas = [
		`## ${icone('logs')} Ticket #${numeroDoTicket(f.numero)} fechado`,
		`${icone('usuario')} **Cliente:** <@${f.donoId}> (\`${f.donoId}\`)`,
		`${icone('tag')} **Assunto:** ${trecho(info.opcao, 80)}`,
		`${icone('suporte')} **Atendente:** ${f.assumidoPor ? `<@${f.assumidoPor}>` : 'ninguém assumiu'}`,
		`${icone('cadeado')} **Fechado por:** <@${f.fechadoPor}>${f.motivo ? ` · ${trecho(f.motivo, 300)}` : ''}`,
		`${icone('relogio')} **Duração:** ${duracao(f.fechadoEm - f.abertoEm)} · ${info.mensagens} mensagens`,
		`${icone('robo')} **Assistente virtual:** ${info.ia}`,
	];
	const itens: ItemDoContainer[] = [texto(linhas.join('\n'))];
	if (info.arquivo) itens.push(new FileBuilder().setURL(`attachment://${info.arquivo}`));
	return { components: [container(itens, corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** O registro de um ticket aberto (uma linha, no canal de logs). */
export function registroDaAbertura(t: Ticket, o: OpcaoDeTicket) {
	return {
		components: [texto(`-# ${icone('ticket')} Ticket #${numeroDoTicket(t.numero)} aberto por <@${t.donoId}> · ${trecho(o.nome, 60)} · <#${t.canalId}>`)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as [] },
	};
}

/** A avaliação no canal de avaliações. */
export function avaliacaoNoCanal(f: TicketFechado, opcao: string) {
	const linhas = [
		`### ${icone('estrela').repeat(f.nota ?? 0)} ${f.nota}/5`,
		`**Ticket #${numeroDoTicket(f.numero)}** · ${trecho(opcao, 60)}`,
		`${icone('usuario')} **Cliente:** <@${f.donoId}>`,
		`${icone('suporte')} **Atendente:** ${f.assumidoPor ? `<@${f.assumidoPor}>` : 'ninguém assumiu'}`,
	];
	if (f.comentario) linhas.push(`> ${trecho(f.comentario, 900)}`);
	return { components: [container([texto(linhas.join('\n'))], corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}

/** A DM com o produto entregue. O conteúdo vai só aqui: não é guardado nem registrado. */
export function dmDoProduto(servidor: string, numero: number, produto: string, conteudo: string, observacao: string, quem: string) {
	const bloco = conteudo.replace(/```/g, 'ˋˋˋ');
	const linhas = [
		`## ${icone('pacote')} Produto entregue`,
		`**${trecho(servidor, 80)}** · Ticket #${numeroDoTicket(numero)}`,
		'',
		`**Produto:** ${trecho(produto, 200)}`,
		'```',
		bloco,
		'```',
	];
	if (observacao) linhas.push(`**Observação:** ${observacao}`);
	linhas.push(`-# Entregue por ${escapeMarkdown(quem)}. Guarde estas informações num lugar seguro e não mostre para ninguém.`);
	return { components: [container([texto(linhas.join('\n').slice(0, 3990))], corDoTema())], flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] as [] } };
}
