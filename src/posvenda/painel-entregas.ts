import { ButtonStyle, MessageFlags, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { integracaoAqui } from '../clientes/dados';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG } from '../logs/registrar';
import { lojaConfigurada } from '../loja/ereemby';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { comVersaoSimples } from '../util/discord';
import { naoRecebeDm } from '../util/membros';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, campo, container, encurtar, linha, lista, mostrar, opcao, painel, painelConfirmar, rotulo, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja } from '../vendas/catalogo';
import { BOTOES, PADRAO_DA_ENTREGA, lerEntregas, listarPedidos, mudarEntregas, servidorDasEntregas, verPedido, type BotaoDaEntrega, type EstadoDaEntrega, type PedidoGuardado } from './dados';
import { reenviar } from './entregas';
import { FORMATOS, IDS_DOS_FORMATOS, ehFormato } from './formatos';
import { ID_EDM } from './ids';
import { VARIAVEIS, dmDaEntrega, instrucoesDe, linkDaAvaliacao } from './mensagens';
import { avisarEntregas } from './pedidos';
import { comecarDeAgora, falhaDaPosVenda, rodadaDaPosVenda } from './rodada';
import { situacaoDoSite, type SituacaoDoSite } from './site';
import { assuntosDoAtendimento, opcaoDoAtendimento } from './ticket';

/** Sistema de Entregas (/painel → Configurações → Entrega por DM). Nenhuma tela mostra o que foi entregue. */

const POR_PAGINA = 10;
export const quando = (em: number) => `<t:${segundos(em)}:R>`;

const ESTADO: Record<EstadoDaEntrega, { nome: string; emoji: 'ampulheta' | 'sem_link' | 'enviar' | 'sucesso' | 'aviso' | 'fechar' }> = {
	esperando: { nome: 'Esperando a loja', emoji: 'ampulheta' },
	sem_vinculo: { nome: 'Sem Discord ligado', emoji: 'sem_link' },
	pendente: { nome: 'Na fila', emoji: 'enviar' },
	enviada: { nome: 'Entregue', emoji: 'sucesso' },
	falhou: { nome: 'Falhou', emoji: 'aviso' },
	cancelada: { nome: 'Cancelada', emoji: 'fechar' },
};
const FILTROS = {
	concluidas: { nome: 'Concluídas', estados: ['enviada'] },
	pendentes: { nome: 'Pendentes', estados: ['pendente', 'esperando', 'sem_vinculo'] },
	falhas: { nome: 'Falhas', estados: ['falhou', 'cancelada'] },
} as const satisfies Record<string, { nome: string; estados: readonly EstadoDaEntrega[] }>;
type Filtro = keyof typeof FILTROS;

export const NO_SITE: Record<SituacaoDoSite, string> = {
	sem_conexao: 'sem conexão com os **Pedidos do site**: não consigo contar as entregas a ele',
	sem_rota: 'conectado, mas o site ainda não tem a rota que recebe as confirmações. Guardo tudo e mando quando ela existir',
	ok: 'conectado',
	falha: 'não respondeu da última vez. Tento de novo sozinho',
};

const contar = () => {
	const n = { esperando: 0, sem_vinculo: 0, pendente: 0, enviada: 0, falhou: 0, cancelada: 0 } satisfies Record<EstadoDaEntrega, number>;
	for (const p of listarPedidos()) if (p.entrega) n[p.entrega.estado]++;
	return n;
};

export function oQueFaltaNasEntregas(guild: Guild): string[] {
	const la = servidorDasEntregas();
	return [...(lojaConfigurada() ? [] : ['conectar a loja da Ereemby']), ...(la && la !== guild.id ? ['desligar o Sistema de Entregas no outro servidor (só um servidor entrega)'] : [])];
}
export function resumoDasEntregas(guild: Guild): string {
	if (!lerEntregas(guild.id).ativo) return 'desligado';
	const { falhou } = contar();
	if (oQueFaltaNasEntregas(guild).length) return 'ligado, mas falta configurar';
	return falhaDaPosVenda('loja', 'entregas') ? 'ligado, mas com problema' : falhou ? `ligado · ${plural(falhou, 'falha', 'falhas')}` : 'ligado';
}

export function painelEntregas(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const cfg = lerEntregas(guild.id);
	const falta = oQueFaltaNasEntregas(guild);
	const falha = cfg.ativo ? falhaDaPosVenda('loja', 'entregas', 'site') : null;
	const n = contar();
	const assunto = opcaoDoAtendimento(guild);
	return painel(
		container([
			texto([`## ${icone('entrega')} SISTEMA DE ENTREGAS`, '-# Quando a loja entrega uma compra aprovada, o cliente recebe o produto na DM. Nunca em canal, ticket ou e-mail.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!cfg.ativo ? 'pausar' : falta.length || falha ? 'aviso' : 'ligar')} **Entregas** · ${cfg.ativo ? 'ligadas' : 'desligadas'}${cfg.ativo && cfg.desde ? ` (compras pagas depois de <t:${segundos(cfg.desde)}:f>)` : ''}`,
					...falta.map((f) => `-# ${icone('info')} Falta ${f}.`),
					...(falha ? [`-# ${icone('aviso')} ${trecho(falha.motivo, 250)} · ${quando(falha.em)}`] : []),
					`${icone('verificado')} **Conferir o Discord no site** · ${!cfg.conferirNoSite ? 'desligado: vale só o que a loja informa' : integracaoAqui(guild.id) || situacaoDoSite(guild.id) === 'ok' ? 'ligado' : 'ligado, mas a integração **Rei dos Nitros** não está ativa: vale o que a loja informa'}`,
					`${icone('link')} **Site** · ${NO_SITE[situacaoDoSite(guild.id)]}`,
					`${icone('ticket')} **Atendimento** · ${assunto ? `abre em **${trecho(assunto.opcao.nome, 60)}**` : 'sem assunto de ticket: o botão não aparece'}`,
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('sucesso')} **Concluídas** · ${n.enviada.toLocaleString('pt-BR')}`,
					`${icone('enviar')} **Na fila** · ${n.pendente.toLocaleString('pt-BR')}`,
					`${icone('ampulheta')} **Esperando a loja liberar** · ${n.esperando.toLocaleString('pt-BR')}`,
					`${icone('sem_link')} **Clientes sem Discord ligado** · ${n.sem_vinculo.toLocaleString('pt-BR')}`,
					`${icone('aviso')} **Falhas** · ${n.falhou.toLocaleString('pt-BR')}`,
				].join('\n'),
			),
		]),
		linha(
			botao(ID_EDM.ligar, cfg.ativo ? 'Desligar' : 'Ligar', { estilo: cfg.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(cfg.ativo ? 'pausar' : 'ligar') }),
			botao(`${ID_EDM.lista}:pendentes:0`, 'Ver entregas', { estilo: ButtonStyle.Primary, emoji: icone('pacote') }),
			botao(ID_EDM.mensagem, 'Mensagem', { emoji: icone('email') }),
			botao(ID_EDM.botoes, 'Botões', { emoji: icone('configuracoes') }),
			botao(ID_EDM.conferir, cfg.conferirNoSite ? 'Não conferir no site' : 'Conferir no site', { emoji: icone('verificado') }),
		),
		linha(botao(ID_EDM.inicio, 'Atualizar', { emoji: icone('repetir') }), botao(`${ID_LOG.ver}:entregas_dm`, 'Canal de registros', { emoji: icone('logs') }), voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio)),
	);
}

// ---------- As entregas ----------

const ehFiltro = (v: string): v is Filtro => Object.hasOwn(FILTROS, v);
const nomeDoPedido = (p: Readonly<PedidoGuardado>) => p.itens.map((i) => i.nome).join(', ') || 'Compra';

function painelLista(filtro: Filtro, pagina: number, aviso?: string): Painel {
	const { nome, estados } = FILTROS[filtro];
	const todas = listarPedidos()
		.filter((p) => p.entrega && (estados as readonly string[]).includes(p.entrega.estado))
		.sort((a, b) => (b.entrega!.enviadaEm ?? b.pagoEm) - (a.entrega!.enviadaEm ?? a.pagoEm));
	const paginas = Math.max(1, Math.ceil(todas.length / POR_PAGINA));
	const aqui = Math.min(Math.max(0, pagina), paginas - 1);
	const parte = todas.slice(aqui * POR_PAGINA, (aqui + 1) * POR_PAGINA);
	const deUma = (p: Readonly<PedidoGuardado>) => {
		const e = p.entrega!;
		const { nome: estado, emoji } = ESTADO[e.estado];
		return `${icone(emoji)} **${trecho(nomeDoPedido(p), 60)}** · ${quando(e.enviadaEm ?? p.pagoEm)}\n-# \`${p.id}\` · ${estado}${e.motivo ? `: ${trecho(e.motivo, 100)}` : ''}`;
	};
	return painel(
		container([texto([`## ${icone('pacote')} Entregas · ${nome}`, `-# ${plural(todas.length, 'pedido', 'pedidos')}. Guardo os pedidos terminados por 90 dias.`, ...(aviso ? [aviso] : [])].join('\n')), separador(), texto(parte.map(deUma).join('\n') || 'Nada por aqui.')]),
		...(parte.length ? [linha(lista(ID_EDM.abrir, ...parte.map((p) => opcao(p.id, encurtar(nomeDoPedido(p), 100), { descricao: encurtar(`${ESTADO[p.entrega!.estado].nome} · ${p.id}`, 100) }))).setPlaceholder('Abrir um pedido'))] : []),
		linha(...(Object.keys(FILTROS) as Filtro[]).map((f) => botao(`${ID_EDM.lista}:${f}`, FILTROS[f].nome, { estilo: f === filtro ? ButtonStyle.Primary : ButtonStyle.Secondary, desativado: f === filtro && aqui === 0 }))),
		linha(
			botao(`${ID_EDM.lista}:${filtro}:${aqui - 1}`, 'Anterior', { desativado: aqui === 0 }),
			botao(`${ID_EDM.lista}:${filtro}:${aqui + 1}`, `Próxima (${aqui + 1}/${paginas})`, { desativado: aqui >= paginas - 1 }),
			voltarPara(ID_EDM.inicio),
		),
	);
}

function painelPedido(guild: Guild, id: string, aviso?: string): Painel {
	const p = verPedido(id);
	if (!p?.entrega) return painelLista('pendentes', 0, ruim('esse pedido não está mais nas entregas'));
	const e = p.entrega;
	const cfg = lerEntregas(guild.id);
	const produtos = [...new Map(p.itens.flatMap((i) => (i.produtoId ? [[i.produtoId, i.nome] as const] : []))).entries()].slice(0, 2);
	const daPra = e.estado === 'enviada' || e.estado === 'falhou';
	return painel(
		container([
			texto([`## ${icone(ESTADO[e.estado].emoji)} ${ESTADO[e.estado].nome}`, `-# Pedido \`${p.id}\` · <t:${segundos(p.pagoEm)}:f>`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('pacote')} **Produto** · ${trecho(nomeDoPedido(p), 400)}`,
					`${icone('usuario')} **Cliente** · ${p.pessoa ? `<@${p.pessoa}> (\`${p.pessoa}\`)` : 'sem Discord confirmado'}`,
					...(e.motivo ? [`${icone('info')} **Motivo** · ${trecho(e.motivo, 300)}`] : []),
					...(e.enviadaEm ? [`${icone('enviar')} **Enviada** · <t:${segundos(e.enviadaEm)}:f> · mensagem \`${e.mensagemId}\``] : []),
					...(e.falhas ? [`${icone('repetir')} **Tentativas que falharam** · ${e.falhas}`] : []),
					...(e.reenvios ? [`${icone('repetir')} **Reenvios da equipe** · ${e.reenvios}`] : []),
					'-# O conteúdo fica guardado na loja. Eu leio na hora de mandar e só mostro para o cliente.',
				].join('\n'),
			),
		]),
		...produtos.map(([produtoId, nome], n) => {
			const atual = Object.hasOwn(cfg.formatos, produtoId) ? cfg.formatos[produtoId] : 'auto';
			return linha(
				lista(`${ID_EDM.formato}:${p.id}:${n}`, opcao('auto', 'Formato: reconhecer sozinho', { padrao: atual === 'auto' }), ...IDS_DOS_FORMATOS.map((f) => opcao(f, `Formato: ${FORMATOS[f].nome}`, { emoji: icone(FORMATOS[f].icone), padrao: atual === f }))).setPlaceholder(encurtar(`Formato de ${nome}`, 100)),
			);
		}),
		linha(
			botao(`${ID_EDM.reenviar}:${p.id}`, daPra ? 'Reenviar' : 'Conferir agora', { estilo: ButtonStyle.Primary, emoji: icone('enviar'), desativado: e.estado === 'pendente' || e.estado === 'cancelada' }),
			botao(`${ID_EDM.pedido}:${p.id}`, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(`${ID_EDM.lista}:${(Object.keys(FILTROS) as Filtro[]).find((f) => (FILTROS[f].estados as readonly string[]).includes(e.estado))}:0`),
		),
	);
}

function mandarDeNovo(i: Componente, id: string): Painel {
	const erro = reenviar(verPedido(id));
	if (erro) return painelPedido(i.guild, id, ruim(erro));
	avisarEntregas(i.guild, 'reenvio', { cor: COR_DO_LOG.neutro, por: i.user.id, linhas: [['Pedido', `\`${id}\``]] });
	void rodadaDaPosVenda();
	return painelPedido(i.guild, id, bom(lerEntregas(i.guildId).ativo ? 'Vou conferir o pedido e mandar em seguida.' : 'Está na fila. Sai quando o Sistema de Entregas for ligado.'));
}

// ---------- Mensagem ----------

const LIMITE = { titulo: 100, abertura: 400, agradecimento: 300, instrucoes: 600, botao: 40 } as const;

function painelMensagem(guild: Guild, aviso?: string): Painel {
	const cfg = lerEntregas(guild.id);
	return painel(
		container([
			texto([`## ${icone('email')} Mensagem da entrega`, `-# Você pode usar ${VARIAVEIS.map((v) => `\`${v}\``).join(', ')}. Os dados do pedido e o produto entram sozinhos.`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(`**Título**\n${trecho(cfg.titulo, 150)}\n**Abertura**\n${trecho(cfg.abertura, 500)}\n**Final**\n${cfg.agradecimento ? trecho(cfg.agradecimento, 400) : '-# vazio'}`),
			separador(),
			texto(`### Instruções de cada formato\n${IDS_DOS_FORMATOS.map((f) => `${icone(FORMATOS[f].icone)} **${FORMATOS[f].nome}** · ${trecho(instrucoesDe(cfg, f) || 'sem instruções', 160)}`).join('\n')}`),
		]),
		linha(lista(ID_EDM.instrucoes, ...IDS_DOS_FORMATOS.map((f) => opcao(f, FORMATOS[f].nome, { emoji: icone(FORMATOS[f].icone) }))).setPlaceholder('Editar as instruções de um formato')),
		linha(botao(ID_EDM.editar, 'Editar textos', { estilo: ButtonStyle.Primary, emoji: icone('editar') }), botao(ID_EDM.testar, 'Testar na minha DM', { emoji: icone('teste') }), botao(ID_EDM.padrao, 'Voltar ao padrão', { emoji: icone('repetir') }), voltarPara(ID_EDM.inicio)),
	);
}

async function testar(i: Componente) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const cfg = lerEntregas(i.guildId);
	const loja = await dadosDaLoja();
	const dm = dmDaEntrega(
		cfg,
		{ pedido: 'ord_EXEMPLO', pagoEm: Date.now(), itens: [{ nome: 'Produto de exemplo', quantidade: 1, formato: 'codigo', conteudos: ['EXEMPLO-1234-ABCD'] }], usuario: i.user, loja, avaliar: await linkDaAvaliacao(loja.site, 'ord_EXEMPLO', null, 'compras'), atende: !!opcaoDoAtendimento(i.guild) },
		{ teste: true },
	);
	try {
		await comVersaoSimples(dm.completa, dm.simples, (x) => i.user.send(x));
		return i.editReply({ content: bom('Mandei o exemplo na sua DM.') });
	} catch (e) {
		return i.editReply({ content: ruim(naoRecebeDm(e) ? 'sua DM está fechada para mim' : explicarErro(e)) });
	}
}

// ---------- Botões ----------

const NOME_DO_BOTAO: Record<BotaoDaEntrega, { nome: string; faz: string }> = {
	avaliar: { nome: 'Avaliar', faz: 'leva para a avaliação do pedido no site' },
	ticket: { nome: 'Atendimento', faz: 'abre um ticket já com o pedido escrito' },
	pedido: { nome: 'Meu pedido', faz: 'mostra a situação do pedido, sem o conteúdo' },
};

function painelBotoes(guild: Guild, aviso?: string): Painel {
	const cfg = lerEntregas(guild.id);
	const assuntos = assuntosDoAtendimento(guild).slice(0, 25);
	const atual = opcaoDoAtendimento(guild);
	const chave = (a: (typeof assuntos)[number]) => `${a.painel.id}:${a.opcao.id}`;
	return painel(
		container([
			texto([`## ${icone('configuracoes')} Botões da entrega`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(BOTOES.map((b) => `${icone(cfg.botoes[b].ligado ? 'ligar' : 'pausar')} **${trecho(cfg.botoes[b].texto, 60)}** · ${cfg.botoes[b].ligado ? 'aparece' : 'escondido'}\n-# ${NOME_DO_BOTAO[b].faz}`).join('\n')),
			texto(assuntos.length ? '-# O menu escolhe o assunto do ticket que o botão de atendimento abre.' : `-# ${icone('info')} Crie um assunto em **Tickets** para o botão de atendimento aparecer na mensagem.`),
		]),
		...(assuntos.length ? [linha(lista(ID_EDM.opcaoDoTicket, ...assuntos.map((a) => opcao(chave(a), encurtar(a.opcao.nome, 100), { descricao: encurtar(a.painel.nome, 100), padrao: !!atual && chave(a) === `${atual.painel.id}:${atual.opcao.id}` }))).setPlaceholder('Assunto do atendimento'))] : []),
		linha(...BOTOES.map((b) => botao(`${ID_EDM.alternarBotao}:${b}`, `${cfg.botoes[b].ligado ? 'Esconder' : 'Mostrar'} ${NOME_DO_BOTAO[b].nome}`))),
		linha(botao(ID_EDM.nomesDosBotoes, 'Mudar os nomes', { estilo: ButtonStyle.Primary, emoji: icone('editar') }), voltarPara(ID_EDM.inicio)),
	);
}

// ---------- Rotas ----------

export async function tratarEntregas(i: Componente) {
	const [, acao, a = '', b = ''] = i.customId.split(':');
	const { guild } = i;
	const cfg = lerEntregas(guild.id);
	const anotar = (o: string) => avisarEntregas(guild, 'ajustes', { por: i.user.id, linhas: [['O que mudou', o]] });
	switch (`pve:${acao}`) {
		case ID_EDM.inicio:
			return mostrar(i, painelEntregas(i.member));
		case ID_EDM.ligar: {
			if (cfg.ativo) {
				mudarEntregas(guild.id, (c) => void (c.ativo = false));
				anotar('Desligou o Sistema de Entregas');
				return mostrar(i, painelEntregas(i.member, bom('Desliguei. O que estava na fila continua guardado.')));
			}
			const falta = oQueFaltaNasEntregas(guild);
			if (falta.length) return mostrar(i, painelEntregas(i.member, ruim(`antes de ligar, falta ${falta[0]}`)));
			if (a !== 'sim') {
				const n = contar();
				return mostrar(
					i,
					painelConfirmar({
						titulo: 'Ligar as entregas por DM?',
						emoji: icone('entrega'),
						linhas: [
							'Cada compra paga **a partir de agora** vai para a DM do comprador assim que a loja registrar a entrega. As compras antigas não são enviadas.',
							...(n.pendente + n.esperando + n.sem_vinculo ? [`${plural(n.pendente + n.esperando + n.sem_vinculo, 'pedido que já estava na fila continua', 'pedidos que já estavam na fila continuam')}.`] : []),
							'Quem não ligou o Discord à conta do site não recebe nada por aqui: o produto continua no site.',
						],
						sim: { id: `${ID_EDM.ligar}:sim`, rotulo: 'Ligar', emoji: icone('ligar'), estilo: ButtonStyle.Success },
						nao: { id: ID_EDM.inicio },
					}),
				);
			}
			comecarDeAgora();
			mudarEntregas(guild.id, (c) => void Object.assign(c, { ativo: true, desde: Date.now() }));
			anotar('Ligou o Sistema de Entregas');
			void rodadaDaPosVenda();
			return mostrar(i, painelEntregas(i.member, bom('Liguei. As próximas compras já chegam na DM do cliente.')));
		}
		case ID_EDM.conferir:
			mudarEntregas(guild.id, (c) => void (c.conferirNoSite = !c.conferirNoSite));
			anotar(cfg.conferirNoSite ? 'Desligou a conferência do Discord no site' : 'Ligou a conferência do Discord no site');
			return mostrar(i, painelEntregas(i.member));
		case ID_EDM.lista:
			return mostrar(i, painelLista(ehFiltro(a) ? a : 'pendentes', Number(b) || 0));
		case ID_EDM.abrir:
			return mostrar(i, painelPedido(guild, i.isStringSelectMenu() ? i.values[0] : ''));
		case ID_EDM.pedido:
			return mostrar(i, painelPedido(guild, a));
		case ID_EDM.reenviar: {
			const p = verPedido(a);
			if (p?.entrega?.estado !== 'enviada') return mostrar(i, mandarDeNovo(i, a));
			return mostrar(
				i,
				painelConfirmar({
					titulo: 'Mandar esta entrega outra vez?',
					emoji: icone('enviar'),
					linhas: [`O cliente já recebeu o pedido \`${p.id}\` ${quando(p.entrega.enviadaEm!)}. Ele vai receber a mesma entrega em uma nova mensagem.`],
					sim: { id: `${ID_EDM.reenviarSim}:${p.id}`, rotulo: 'Reenviar', estilo: ButtonStyle.Primary },
					nao: { id: `${ID_EDM.pedido}:${p.id}` },
				}),
			);
		}
		case ID_EDM.reenviarSim:
			return mostrar(i, mandarDeNovo(i, a));
		case ID_EDM.formato: {
			const produtos = [...new Set(verPedido(a)?.itens.flatMap((x) => x.produtoId ?? []) ?? [])];
			const produto = produtos[Number(b)];
			const v = i.isStringSelectMenu() ? i.values[0] : '';
			if (!produto) return mostrar(i, painelPedido(guild, a, ruim('não achei esse produto no pedido')));
			mudarEntregas(guild.id, (c) => {
				if (ehFormato(v)) c.formatos[produto] = v;
				else delete c.formatos[produto];
			});
			anotar(`Formato de um produto: ${ehFormato(v) ? FORMATOS[v].nome : 'reconhecer sozinho'}`);
			return mostrar(i, painelPedido(guild, a, bom('Vale para as próximas entregas desse produto.')));
		}
		case ID_EDM.mensagem:
			return mostrar(i, painelMensagem(guild));
		case ID_EDM.editar:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_EDM.modal}:mensagem`)
					.setTitle('Mensagem da entrega')
					.addLabelComponents(
						rotulo('Título').setTextInputComponent(campo('titulo', { max: LIMITE.titulo, valor: cfg.titulo, obrigatorio: true })),
						rotulo('Abertura', `Pode usar ${VARIAVEIS.join(', ')}`).setTextInputComponent(campo('abertura', { max: LIMITE.abertura, valor: cfg.abertura, longo: true, obrigatorio: true })),
						rotulo('Final', 'Opcional. Fica depois do produto.').setTextInputComponent(campo('agradecimento', { max: LIMITE.agradecimento, valor: cfg.agradecimento, longo: true })),
					),
			);
		case ID_EDM.instrucoes: {
			const f = i.isStringSelectMenu() ? i.values[0] : '';
			if (!ehFormato(f)) return mostrar(i, painelMensagem(guild));
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_EDM.modal}:instrucoes:${f}`)
					.setTitle(encurtar(`Instruções: ${FORMATOS[f].nome}`, 45))
					.addLabelComponents(rotulo('Instruções', 'Vazio = sem instruções neste formato.').setTextInputComponent(campo('instrucoes', { max: LIMITE.instrucoes, valor: instrucoesDe(cfg, f), longo: true }))),
			);
		}
		case ID_EDM.padrao:
			mudarEntregas(guild.id, (c) => void Object.assign(c, PADRAO_DA_ENTREGA, { instrucoes: {} }));
			anotar('Voltou a mensagem ao padrão');
			return mostrar(i, painelMensagem(guild, bom('Voltei aos textos do padrão.')));
		case ID_EDM.testar:
			return testar(i);
		case ID_EDM.botoes:
			return mostrar(i, painelBotoes(guild));
		case ID_EDM.alternarBotao: {
			const qual = BOTOES.find((x) => x === a);
			if (qual) {
				mudarEntregas(guild.id, (c) => void (c.botoes[qual].ligado = !c.botoes[qual].ligado));
				anotar(`Botão ${NOME_DO_BOTAO[qual].nome}: ${cfg.botoes[qual].ligado ? 'escondido' : 'aparece'}`);
			}
			return mostrar(i, painelBotoes(guild));
		}
		case ID_EDM.nomesDosBotoes:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_EDM.modal}:botoes`)
					.setTitle('Nomes dos botões')
					.addLabelComponents(...BOTOES.map((x) => rotulo(NOME_DO_BOTAO[x].nome).setTextInputComponent(campo(x, { max: LIMITE.botao, valor: cfg.botoes[x].texto, obrigatorio: true })))),
			);
		case ID_EDM.opcaoDoTicket: {
			const [painelId, opcaoId] = (i.isStringSelectMenu() ? i.values[0] : '').split(':');
			if (!assuntosDoAtendimento(guild).some((x) => x.painel.id === painelId && x.opcao.id === opcaoId)) return mostrar(i, painelBotoes(guild, ruim('esse assunto não existe mais')));
			mudarEntregas(guild.id, (c) => void (c.ticket = { painelId, opcaoId }));
			anotar('Assunto do botão de atendimento');
			return mostrar(i, painelBotoes(guild, bom('Escolhido.')));
		}
	}
}

export async function modalDasEntregas(i: ModalSubmitInteraction<'cached'>) {
	const [, , qual, formato] = i.customId.split(':');
	const { guild } = i;
	const ler = (id: string) => valorDoCampo(i, id).trim();
	const anotar = (o: string) => avisarEntregas(guild, 'ajustes', { por: i.user.id, linhas: [['O que mudou', o]] });
	const ir = (p: Painel) => (i.isFromMessage() ? mostrar(i as Interacao, p) : i.reply({ ...p, flags: FLAGS_PAINEL_NOVO }));
	if (qual === 'mensagem') {
		const novo = { titulo: ler('titulo'), abertura: ler('abertura'), agradecimento: ler('agradecimento') };
		if (!novo.titulo || !novo.abertura) return ir(painelMensagem(guild, ruim('o título e a abertura não podem ficar vazios')));
		mudarEntregas(guild.id, (c) => void Object.assign(c, novo));
		anotar('Os textos da mensagem');
		return ir(painelMensagem(guild, bom('Salvei os textos.')));
	}
	if (qual === 'instrucoes' && ehFormato(formato)) {
		mudarEntregas(guild.id, (c) => void (c.instrucoes[formato] = ler('instrucoes')));
		anotar(`As instruções de ${FORMATOS[formato].nome}`);
		return ir(painelMensagem(guild, bom('Salvei as instruções.')));
	}
	if (qual === 'botoes') {
		const nomes = BOTOES.map((b) => [b, ler(b)] as const);
		if (nomes.some(([, n]) => !n)) return ir(painelBotoes(guild, ruim('os botões precisam de um nome')));
		mudarEntregas(guild.id, (c) => {
			for (const [b, n] of nomes) c.botoes[b].texto = n;
		});
		anotar('Os nomes dos botões');
		return ir(painelBotoes(guild, bom('Salvei os nomes.')));
	}
}
