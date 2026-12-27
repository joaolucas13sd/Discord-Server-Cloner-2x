import { ButtonStyle, MessageFlags, ModalBuilder, StringSelectMenuBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { lerConfig } from '../filas/dados';
import { DECORACOES } from '../filas/decoracoes';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import type { Loja } from '../pedidos/api';
import { ID_PLJ } from '../pedidos/ids';
import { chamarSite, faltaDoSite, total } from '../pedidos/site';
import { comVersaoSimples } from '../util/discord';
import { naoRecebeDm } from '../util/membros';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, campo, container, emCodigo, encurtar, linha, lista, mostrar, opcao, painel, painelConfirmar, rotulo, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja, linkValido } from '../vendas/catalogo';
import { BOTOES, PADRAO_DA_ENTREGA, lerEntregas, mudarEntregas, type BotaoDaEntrega } from './dados';
import { FORMATOS, IDS_DOS_FORMATOS, ehFormato } from './formatos';
import { ID_EDM } from './ids';
import { VARIAVEIS, dmDaEntrega, instrucoesDe, linkDoPedido } from './mensagens';
import { STATUS, atendenteDe, buscarEntrega, buscarEntregas, formatos, formatosDoSite, totaisDasEntregas, type EntregaNoSite } from './no-site';
import { avisarEntregas } from './registros';
import { comecarDeAgora, falhaDaPosVenda, rodadaDaPosVenda } from './rodada';
import { assuntosDoAtendimento, opcaoDoAtendimento } from './ticket';

/** Sistema de Entregas (/painel → Configurações → Sistema de Entregas). Nenhuma tela mostra o que foi entregue. */

/** Quantas o site manda por lista: cabem numa mensagem e num menu. */
const POR_LISTA = 15;
const FRESCO = 60_000;
export const quando = (em: number) => `<t:${segundos(em)}:R>`;

const FILTROS = {
	equipe: { nome: 'Precisam da equipe', filtro: { intervencao: 1 } },
	preparo: { nome: 'Para preparar', filtro: { status: 'aguardando_preparacao' } },
	falhas: { nome: 'Falhas', filtro: { status: 'falha_no_envio' } },
	entregues: { nome: 'Entregues', filtro: { status: 'entregue_por_dm' } },
	todas: { nome: 'Todas', filtro: {} },
} as const satisfies Record<string, { nome: string; filtro: Record<string, unknown> }>;
type Filtro = keyof typeof FILTROS;
const ehFiltro = (v: string): v is Filtro => Object.hasOwn(FILTROS, v);

export function resumoDasEntregas(guild: Guild): string {
	if (!lerEntregas(guild.id).ativo) return 'desligado';
	if (faltaDoSite(guild.id).length) return 'ligado, mas falta configurar';
	return falhaDaPosVenda('entregas') ? 'ligado, mas com problema' : 'ligado';
}

const emNumero = (n: number | null) => (n === null ? 'o site não informou' : n.toLocaleString('pt-BR'));

export function painelEntregas(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const cfg = lerEntregas(guild.id);
	const falta = faltaDoSite(guild.id);
	const falha = cfg.ativo ? falhaDaPosVenda('entregas') : null;
	const assunto = opcaoDoAtendimento(guild);
	const t = totaisDasEntregas.ver();
	const n = (...nomes: string[]) => emNumero(total(t!.v, ...nomes));
	return painel(
		container([
			texto([`## ${icone('entrega')} SISTEMA DE ENTREGAS`, '-# Quando o site libera uma compra paga, o cliente recebe o produto na DM. Nunca em canal, ticket ou e-mail.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!cfg.ativo ? 'pausar' : falta.length || falha ? 'aviso' : 'ligar')} **Entregas** · ${cfg.ativo ? 'ligadas' : 'desligadas'}`,
					...falta.map((f) => `-# ${icone('info')} Falta ${f}.`),
					...(falha ? [`-# ${icone('aviso')} ${trecho(falha.motivo, 250)} · ${quando(falha.em)}`] : []),
					`${icone('ticket')} **Atendimento** · ${assunto ? `abre em **${trecho(assunto.opcao.nome, 60)}**` : 'sem assunto de ticket: o botão não aparece'}`,
				].join('\n'),
			),
			separador(),
			texto(
				falta.length
					? '-# Os números aparecem quando o site estiver conectado.'
					: t
						? [
								`${icone('aviso')} **Precisam da equipe** · ${n('intervencao', 'intervencoes', 'precisam_da_equipe', 'precisam', 'equipe')}`,
								`${icone('configuracoes')} **Para preparar** · ${n('aguardando_preparacao')}`,
								`${icone('enviar')} **Prontas para sair** · ${n('pronto_para_entrega')}`,
								`${icone('sucesso')} **Entregues na DM** · ${n('entregue_por_dm')}`,
								`${icone('fechar')} **Falhas no envio** · ${n('falha_no_envio')}`,
								`-# Contado pelo site ${quando(t.em)}`,
							].join('\n')
						: '-# Toque em **Atualizar** para buscar os números do site.',
			),
			...(lerConfig(DECORACOES, guild.id).ativo
				? [texto(`-# ${icone('info')} Cada compra de Decorações de Perfil também conta em **Precisam da equipe**. O atendimento é um só: o canal dela na fila.`)]
				: []),
			texto(`-# ${icone('info')} O site só libera quem ligou o Discord à conta, com o e-mail do Discord confirmado. Os outros continuam recebendo o produto no site.`),
		]),
		linha(
			botao(ID_EDM.ligar, cfg.ativo ? 'Desligar' : 'Ligar', { estilo: cfg.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(cfg.ativo ? 'pausar' : 'ligar') }),
			botao(`${ID_EDM.lista}:equipe`, 'Ver entregas', { estilo: ButtonStyle.Primary, emoji: icone('pacote'), desativado: falta.length > 0 }),
			botao(ID_EDM.mensagem, 'Mensagem', { emoji: icone('email') }),
			botao(ID_EDM.botoes, 'Botões', { emoji: icone('configuracoes') }),
		),
		linha(
			botao(`${ID_EDM.inicio}:agora`, 'Atualizar', { emoji: icone('repetir'), desativado: falta.length > 0 }),
			botao(`${ID_LOG.ver}:entregas_dm`, 'Canal de registros', { emoji: icone('logs') }),
			...(podeUsar(member, 'pedidos') ? [botao(ID_PLJ.conexao, 'Conexão com o site', { emoji: icone('link') })] : []),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- As entregas ----------

const nomeDoStatus = (e: EntregaNoSite) => (e.status ? STATUS[e.status].nome : 'Situação desconhecida');
const iconeDoStatus = (e: EntregaNoSite) => icone(e.status ? STATUS[e.status].emoji : 'info');

async function painelLista(filtro: Filtro, busca?: string): Promise<Painel> {
	let todas: EntregaNoSite[] = [];
	let erro: string | null = null;
	try {
		todas = (await buscarEntregas({ ...(busca ? { pedido: busca } : FILTROS[filtro].filtro), limite: POR_LISTA })).slice(0, POR_LISTA);
	} catch (e) {
		erro = ruim(`não consegui buscar as entregas: ${explicarErro(e)}`);
	}
	const deUma = (e: EntregaNoSite) => `${iconeDoStatus(e)} **${trecho(e.produto, 60)}**${e.em ? ` · ${quando(e.em)}` : ''}\n-# ${emCodigo(e.numero, 40)} · ${nomeDoStatus(e)}${e.motivo ? `: ${trecho(e.motivo, 80)}` : ''}`;
	return painel(
		container([
			texto(`## ${icone('pacote')} Entregas · ${busca ? `pedido ${emCodigo(busca, 40)}` : FILTROS[filtro].nome}\n-# ${todas.length === POR_LISTA ? `As ${POR_LISTA} mais recentes.` : plural(todas.length, 'entrega', 'entregas')}`),
			separador(),
			texto(erro ?? (todas.map(deUma).join('\n') || 'Nada por aqui.')),
		]),
		...(todas.length ? [linha(lista(ID_EDM.abrir, ...todas.map((e) => opcao(e.id, encurtar(e.produto, 100), { descricao: encurtar(`${nomeDoStatus(e)} · ${e.numero}`, 100) }))).setPlaceholder('Abrir uma entrega'))] : []),
		linha(...(Object.keys(FILTROS) as Filtro[]).map((f) => botao(`${ID_EDM.lista}:${f}`, FILTROS[f].nome, { estilo: f === filtro && !busca ? ButtonStyle.Primary : ButtonStyle.Secondary }))),
		linha(botao(ID_EDM.procurar, 'Procurar um pedido', { emoji: icone('olho') }), voltarPara(ID_EDM.inicio)),
	);
}

async function painelEntrega(id: string, aviso?: string): Promise<Painel> {
	let e: EntregaNoSite | null = null;
	let erro = 'não achei essa entrega no site';
	try {
		[e] = await Promise.all([buscarEntrega(id), formatosDoSite.atualizar(10 * FRESCO).catch(() => undefined)]);
	} catch (x) {
		erro = `não consegui abrir a entrega: ${explicarErro(x)}`;
	}
	if (!e) return painel(container([texto([...(aviso ? [aviso] : []), ruim(erro)].join('\n'))]), linha(voltarPara(`${ID_EDM.lista}:equipe`)));
	const preparar = e.status === 'aguardando_preparacao';
	const itens: ItemDoContainer[] = [
		texto([`## ${iconeDoStatus(e)} ${nomeDoStatus(e)}`, `-# Pedido ${emCodigo(e.numero, 60)} · entrega \`${e.id}\``, ...(aviso ? [aviso] : [])].join('\n')),
		separador(),
		texto(
			[
				`${icone('pacote')} **Produto** · ${trecho(e.produto, 150)}`,
				`${icone('usuario')} **Cliente** · ${e.pessoa ? `<@${e.pessoa}> (\`${e.pessoa}\`)` : 'o site não informou'}`,
				...(e.motivo ? [`${icone('info')} **Motivo** · ${trecho(e.motivo, 300)}`] : []),
				...(e.formato ? [`${icone('configuracoes')} **Formato** · ${trecho(formatos().find((f) => f.id === e.formato)?.nome ?? e.formato, 60)}`] : []),
				...(preparar && e.acompanhada ? ['-# Robux e Gamepass saem sozinhos quando o pedido ficar **entregue** em **Pedidos do site**.'] : []),
				'-# O conteúdo fica no site. Eu recebo na hora de mandar e só mostro para o cliente.',
			].join('\n'),
		),
		...(e.datas.length ? [separador(), texto(e.datas.map((d) => `• ${trecho(d.nome, 60)} · <t:${segundos(d.em)}:f>`).join('\n'))] : []),
	];
	return painel(
		container(itens),
		linha(
			botao(`${ID_EDM.liberar}:${e.id}`, 'Liberar', { estilo: ButtonStyle.Success, emoji: icone('sucesso'), desativado: !preparar || e.acompanhada }),
			botao(`${ID_EDM.reenviar}:${e.id}`, 'Reenviar', { estilo: ButtonStyle.Primary, emoji: icone('enviar'), desativado: e.status !== 'falha_no_envio' }),
			botao(`${ID_EDM.cancelar}:${e.id}`, 'Cancelar', { estilo: ButtonStyle.Danger, emoji: icone('fechar'), desativado: e.status === 'entregue_por_dm' || e.status === 'cancelado' || e.status === 'enviando_por_discord' }),
			botao(`${ID_EDM.formato}:${e.id}`, 'Formato do produto', { emoji: icone('configuracoes'), desativado: !e.produtoId }),
		),
		linha(botao(`${ID_EDM.pedido}:${e.id}`, 'Atualizar', { emoji: icone('repetir') }), voltarPara(`${ID_EDM.lista}:equipe`)),
	);
}

/** Uma ação da equipe no site, com o registro de quem fez. O conteúdo de uma entrega nunca entra no registro. */
async function agir(i: Interacao, id: string, oQue: string, feito: string, fazer: (loja: Loja) => Promise<unknown>) {
	if (!i.deferred && !i.replied) await i.deferUpdate();
	let aviso: string;
	try {
		await chamarSite(fazer);
		avisarEntregas(i.guild, 'reenvio', { cor: COR_DO_LOG.neutro, por: i.user.id, linhas: [['O que fez', oQue], ['Entrega', `\`${id}\``]] });
		void rodadaDaPosVenda();
		aviso = bom(feito);
	} catch (e) {
		aviso = ruim(`não deu certo: ${explicarErro(e)}`);
	}
	return mostrar(i, await painelEntrega(id, aviso));
}

const SEM_REGRA = 'tirar';
const modalDoFormato = (id: string) =>
	new ModalBuilder()
		.setCustomId(`${ID_EDM.modal}:formato:${id}`)
		.setTitle('Formato deste produto')
		.addLabelComponents(
			rotulo('Formato', 'Vale para as próximas entregas deste produto.').setStringSelectMenuComponent(
				new StringSelectMenuBuilder().setCustomId('formato').addOptions(...formatos().map((f, n) => opcao(f.id, encurtar(f.nome, 100), { padrao: n === 0 })), opcao(SEM_REGRA, 'Tirar a regra deste produto', { descricao: 'Volta a valer a da categoria ou a padrão' })),
			),
			rotulo('Quando sai').setStringSelectMenuComponent(
				new StringSelectMenuBuilder().setCustomId('liberacao').addOptions(opcao('automatica', 'Sozinha', { descricao: 'Assim que o conteúdo estiver disponível', padrao: true }), opcao('manual', 'Só depois que a equipe liberar')),
			),
			rotulo('Instruções', 'Opcional. Entram na mensagem, no lugar das do painel.').setTextInputComponent(campo('instrucoes', { max: 900, longo: true })),
			rotulo('Link', 'Opcional. Vira um botão na mensagem: https://...').setTextInputComponent(campo('link', { max: 400 })),
		);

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
		{ id: 'ent_exemplo', pedido: 'EXEMPLO-0001', compradoEm: Date.now(), nome: 'Produto de exemplo', quantidade: 1, formato: 'codigo', conteudos: ['EXEMPLO-1234-ABCD'], instrucoes: null, link: null, usuario: i.user, loja, avaliar: linkDoPedido(loja.site, 'ord_EXEMPLO'), atende: !!opcaoDoAtendimento(i.guild) },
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
	avaliar: { nome: 'Avaliar', faz: 'leva para o pedido no site, onde o cliente avalia' },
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
	const [, acao, a = ''] = i.customId.split(':');
	const { guild } = i;
	const cfg = lerEntregas(guild.id);
	const anotar = (o: string) => avisarEntregas(guild, 'ajustes', { por: i.user.id, linhas: [['O que mudou', o]] });
	switch (`pve:${acao}`) {
		case ID_EDM.inicio: {
			if (faltaDoSite(guild.id).length) return mostrar(i, painelEntregas(i.member));
			await i.deferUpdate();
			const erro = await totaisDasEntregas.atualizar(a === 'agora' ? 0 : FRESCO).then(() => undefined, (e: unknown) => ruim(`não consegui buscar os números: ${explicarErro(e)}`));
			return mostrar(i, painelEntregas(i.member, erro));
		}
		case ID_EDM.ligar: {
			if (cfg.ativo) {
				mudarEntregas(guild.id, (c) => void (c.ativo = false));
				anotar('Desligou o Sistema de Entregas');
				return mostrar(i, painelEntregas(i.member, bom('Desliguei. O que estava na fila continua guardado.')));
			}
			const falta = faltaDoSite(guild.id);
			if (falta.length) return mostrar(i, painelEntregas(i.member, ruim(`antes de ligar, falta ${falta[0]}`)));
			if (a !== 'sim') {
				return mostrar(
					i,
					painelConfirmar({
						titulo: 'Ligar as entregas por DM?',
						emoji: icone('entrega'),
						linhas: [
							'O bot começa a buscar as entregas no site e manda cada uma na DM do comprador. As compras pagas antes da primeira busca não são enviadas.',
							'Se as entregas já estiveram ligadas antes, o que ficou esperando no site também sai.',
							'Quem não ligou o Discord à conta do site não recebe nada por aqui: o produto continua no site.',
						],
						sim: { id: `${ID_EDM.ligar}:sim`, rotulo: 'Ligar', emoji: icone('ligar'), estilo: ButtonStyle.Success },
						nao: { id: ID_EDM.inicio },
					}),
				);
			}
			comecarDeAgora();
			mudarEntregas(guild.id, (c) => void (c.ativo = true));
			anotar('Ligou o Sistema de Entregas');
			void rodadaDaPosVenda();
			return mostrar(i, painelEntregas(i.member, bom('Liguei. As próximas compras já chegam na DM do cliente.')));
		}
		case ID_EDM.lista:
			await i.deferUpdate();
			return mostrar(i, await painelLista(ehFiltro(a) ? a : 'equipe'));
		case ID_EDM.procurar:
			return i.showModal(new ModalBuilder().setCustomId(`${ID_EDM.modal}:procurar`).setTitle('Procurar um pedido').addLabelComponents(rotulo('Pedido', 'O número ou o ID da loja (ord_...).').setTextInputComponent(campo('pedido', { max: 60, obrigatorio: true }))));
		case ID_EDM.abrir:
		case ID_EDM.pedido:
			await i.deferUpdate();
			return mostrar(i, await painelEntrega(i.isStringSelectMenu() ? i.values[0] : a));
		case ID_EDM.liberar:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_EDM.modal}:liberar:${a}`)
					.setTitle('Liberar a entrega')
					.addLabelComponents(
						rotulo('O que o cliente recebe', 'Vazio = o que a loja já entregou. O site guarda cifrado e apaga depois.').setTextInputComponent(campo('conteudo', { max: 3000, longo: true })),
						rotulo('Instruções', 'Opcional. Entram na mensagem.').setTextInputComponent(campo('instrucoes', { max: 900, longo: true })),
					),
			);
		case ID_EDM.reenviar:
			return agir(i, a, 'Mandou reenviar', 'Voltou para a fila: sai em instantes.', (l) => l.entregaReenviar(a, atendenteDe(i.user)));
		case ID_EDM.cancelar:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_EDM.modal}:cancelar:${a}`)
					.setTitle('Não entregar por DM')
					.addLabelComponents(rotulo('Por quê?', 'Só a entrega por DM é cancelada. O pagamento não muda.').setTextInputComponent(campo('nota', { max: 300, longo: true, obrigatorio: true }))),
			);
		case ID_EDM.formato:
			return i.showModal(modalDoFormato(a));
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

async function mudarFormato(i: ModalSubmitInteraction<'cached'>, id: string) {
	const formato = i.fields.getStringSelectValues('formato')[0] ?? 'auto';
	const manual = i.fields.getStringSelectValues('liberacao')[0] === 'manual';
	const [instrucoes, link] = [valorDoCampo(i, 'instrucoes').trim(), valorDoCampo(i, 'link').trim()];
	await i.deferUpdate();
	const falhou = async (motivo: string) => mostrar(i, await painelEntrega(id, ruim(motivo)));
	if (link && !(link.startsWith('https://') && linkValido(link))) return falhou('não salvei: o link precisa começar com https://');
	const produtoId = await buscarEntrega(id).then((e) => e?.produtoId ?? null, () => null);
	if (!produtoId) return falhou('não salvei: o site não disse qual é o produto desta entrega');
	const dados = formato === SEM_REGRA ? ({ remover: true } as const) : { formato, liberacao: manual ? ('manual' as const) : ('automatica' as const), ...(instrucoes ? { instrucoes } : {}), ...(link ? { link } : {}) };
	return agir(i, id, formato === SEM_REGRA ? 'Tirou a regra de formato do produto' : `Mudou o formato do produto para ${formatos().find((f) => f.id === formato)?.nome ?? formato}${manual ? ', com liberação da equipe' : ''}`, 'Vale para as próximas entregas deste produto.', (l) => l.entregaFormato(`produto:${produtoId}`, atendenteDe(i.user), dados));
}

export async function modalDasEntregas(i: ModalSubmitInteraction<'cached'>) {
	const [, , qual, extra = ''] = i.customId.split(':');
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
	if (qual === 'procurar') {
		await i.deferUpdate();
		return mostrar(i as Interacao, await painelLista('todas', ler('pedido')));
	}
	if (qual === 'liberar') return agir(i as Interacao, extra, 'Liberou a entrega', 'Liberei: sai em instantes.', (l) => l.entregaLiberar(extra, atendenteDe(i.user), { conteudo: ler('conteudo') || undefined, instrucoes: ler('instrucoes') || undefined }));
	if (qual === 'cancelar') return agir(i as Interacao, extra, 'Cancelou a entrega por DM', 'Cancelei a entrega por DM. O pagamento não mudou.', (l) => l.entregaCancelar(extra, atendenteDe(i.user), ler('nota')));
	if (qual === 'formato') return mudarFormato(i as Interacao & ModalSubmitInteraction<'cached'>, extra);
	if (qual === 'instrucoes' && ehFormato(extra)) {
		mudarEntregas(guild.id, (c) => void (c.instrucoes[extra] = ler('instrucoes')));
		anotar(`As instruções de ${FORMATOS[extra].nome}`);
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
