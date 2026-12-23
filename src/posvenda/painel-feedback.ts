import { ButtonStyle, MessageFlags, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { webhookConfigurado } from '../avaliacoes/webhook';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { faltaDoSite } from '../pedidos/site';
import { comVersaoSimples } from '../util/discord';
import { naoRecebeDm } from '../util/membros';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, campo, container, emCodigo, lerInteiro, linha, mostrar, painel, painelConfirmar, rotulo, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja } from '../vendas/catalogo';
import { LIMITES_DO_FEEDBACK as LIMITES, PADRAO_DO_FEEDBACK, lerFeedback, listarCiclos, mudarFeedback, servidorDasEntregas, servidorDoFeedback, type CicloDeFeedback, type StatusDoFeedback } from './dados';
import { avisoDoSite, reagendar } from './feedback';
import { ID_FBK } from './ids';
import { VARIAVEIS, dmDoFeedback, linkDoPedido } from './mensagens';
import { quando } from './painel-entregas';
import { avisarFeedback } from './registros';
import { comecarDeAgora, falhaDaPosVenda, rodadaDaPosVenda } from './rodada';

/** Sistema de Feedback (/painel → Configurações → Pedir avaliação). Os canais só servem para os registros da equipe. */

const POR_PAGINA = 10;
const STATUS: Record<StatusDoFeedback, { nome: string; emoji: 'ampulheta' | 'sucesso' | 'fechar' | 'aviso' }> = {
	pendente: { nome: 'Pendente', emoji: 'ampulheta' },
	concluido: { nome: 'Avaliado', emoji: 'sucesso' },
	cancelado: { nome: 'Encerrado', emoji: 'fechar' },
	erro: { nome: 'Sem DM', emoji: 'aviso' },
};
const FILTROS = {
	pendentes: { nome: 'Pendentes', status: ['pendente'] },
	avaliados: { nome: 'Avaliados', status: ['concluido'] },
	parados: { nome: 'Encerrados', status: ['cancelado', 'erro'] },
} as const satisfies Record<string, { nome: string; status: readonly StatusDoFeedback[] }>;
type Filtro = keyof typeof FILTROS;

export const oQueFaltaNoFeedback = (guild: Guild): string[] => [
	...faltaDoSite(guild.id),
	...(servidorDasEntregas() === guild.id ? [] : ['ligar o **Sistema de Entregas** (o site só libera a avaliação depois que a DM da entrega chega)']),
];
export function resumoDoFeedback(guild: Guild): string {
	const cfg = lerFeedback(guild.id);
	if (!cfg.ativo) return 'desligado';
	if (oQueFaltaNoFeedback(guild).length) return 'ligado, mas falta configurar';
	return falhaDaPosVenda('avaliacoes') ? 'ligado, mas com problema' : `ligado · a cada ${plural(cfg.intervalo, 'hora', 'horas')}`;
}

const contar = () => {
	const n = { pendente: 0, concluido: 0, cancelado: 0, erro: 0, enviados: 0 };
	for (const c of listarCiclos()) {
		n[c.status]++;
		n.enviados += c.enviados;
	}
	return n;
};

export function painelFeedback(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const cfg = lerFeedback(guild.id);
	const falta = oQueFaltaNoFeedback(guild);
	const falha = cfg.ativo ? falhaDaPosVenda('avaliacoes') : null;
	const n = contar();
	return painel(
		container([
			texto([`## ${icone('feedback')} SISTEMA DE FEEDBACK`, '-# Peço a avaliação na DM de quem recebeu a compra e lembro até ela chegar. Nunca em canal, ticket ou e-mail.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!cfg.ativo ? 'pausar' : falta.length || falha ? 'aviso' : 'ligar')} **Pedidos de avaliação** · ${cfg.ativo ? 'ligados' : 'desligados'}${cfg.ativo && cfg.desde ? ` (entregas depois de <t:${segundos(cfg.desde)}:f>)` : ''}`,
					...falta.map((f) => `-# ${icone('info')} Falta ${f}.`),
					...(falha ? [`-# ${icone('aviso')} ${trecho(falha.motivo, 250)} · ${quando(falha.em)}`] : []),
					`${icone('cronometro')} **Lembretes** · a cada ${plural(cfg.intervalo, 'hora', 'horas')}, ${cfg.maximo ? `no máximo ${plural(cfg.maximo, 'mensagem', 'mensagens')} por pedido` : 'sem limite enquanto não avaliar'}`,
					`${icone('email')} **Primeira mensagem** · ${cfg.primeira ? 'assim que a DM da entrega chegar' : `depois de ${plural(cfg.intervalo, 'hora', 'horas')}`}`,
					`${icone('sem_sino')} **Botão para parar os lembretes** · ${cfg.parar ? 'aparece na mensagem' : 'não aparece'}`,
					`${icone('sucesso')} **Avaliações repassadas ao site** · ${webhookConfigurado() ? 'sim, as que a loja manda para o bot' : 'não: o site precisa receber direto da loja'}`,
					...(cfg.ativo && avisoDoSite() ? [`-# ${icone('aviso')} O site avisa: ${trecho(avisoDoSite()!, 250)}`] : []),
				].join('\n'),
			),
			...(!cfg.maximo && !cfg.parar ? [texto(`-# ${icone('info')} O Discord pode limitar um bot que manda muitas DMs repetidas. Um máximo ou o botão para parar reduz esse risco.`)] : []),
			separador(),
			texto(
				[
					`${icone('ampulheta')} **Esperando avaliação** · ${n.pendente.toLocaleString('pt-BR')}`,
					`${icone('estrela')} **Avaliados** · ${n.concluido.toLocaleString('pt-BR')}`,
					`${icone('enviar')} **Mensagens enviadas** · ${n.enviados.toLocaleString('pt-BR')}`,
					`${icone('fechar')} **Encerrados** · ${n.cancelado.toLocaleString('pt-BR')} · **sem DM** · ${n.erro.toLocaleString('pt-BR')}`,
				].join('\n'),
			),
		]),
		linha(
			botao(ID_FBK.ligar, cfg.ativo ? 'Desligar' : 'Ligar', { estilo: cfg.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(cfg.ativo ? 'pausar' : 'ligar') }),
			botao(ID_FBK.lembretes, 'Lembretes', { estilo: ButtonStyle.Primary, emoji: icone('cronometro') }),
			botao(ID_FBK.primeira, cfg.primeira ? 'Não mandar na entrega' : 'Mandar já na entrega', { emoji: icone('email') }),
			botao(ID_FBK.parar, cfg.parar ? 'Tirar o botão de parar' : 'Pôr o botão de parar', { emoji: icone('sem_sino') }),
			botao(ID_FBK.mensagem, 'Mensagem', { emoji: icone('editar') }),
		),
		linha(
			botao(`${ID_FBK.lista}:pendentes:0`, 'Ver pedidos', { emoji: icone('pacote') }),
			botao(ID_FBK.testar, 'Testar', { emoji: icone('teste') }),
			botao(ID_FBK.inicio, 'Atualizar', { emoji: icone('repetir') }),
			botao(`${ID_LOG.ver}:feedback_dm`, 'Canal de registros', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

const ehFiltro = (v: string): v is Filtro => Object.hasOwn(FILTROS, v);

function painelLista(filtro: Filtro, pagina: number): Painel {
	const { nome, status } = FILTROS[filtro];
	const todos = listarCiclos()
		.filter((c) => (status as readonly string[]).includes(c.status))
		.sort((a, b) => (b.terminouEm ?? b.abertoEm) - (a.terminouEm ?? a.abertoEm));
	const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
	const aqui = Math.min(Math.max(0, pagina), paginas - 1);
	const deUm = (c: Readonly<CicloDeFeedback>) => {
		const partes = [plural(c.enviados, 'mensagem', 'mensagens'), c.ultimoEm && `última ${quando(c.ultimoEm)}`, c.proximoEm && `próxima ${quando(c.proximoEm)}`, c.motivo && trecho(c.motivo, 80)].filter(Boolean);
		return `${icone(STATUS[c.status].emoji)} **${trecho(c.produto, 60)}** · <@${c.pessoa}>\n-# ${emCodigo(c.numero, 40)} · ${partes.join(' · ')}`;
	};
	return painel(
		container([texto(`## ${icone('estrela')} Avaliações · ${nome}\n-# ${plural(todos.length, 'pedido', 'pedidos')}`), separador(), texto(todos.slice(aqui * POR_PAGINA, (aqui + 1) * POR_PAGINA).map(deUm).join('\n') || 'Nada por aqui.')]),
		linha(...(Object.keys(FILTROS) as Filtro[]).map((f) => botao(`${ID_FBK.lista}:${f}`, FILTROS[f].nome, { estilo: f === filtro ? ButtonStyle.Primary : ButtonStyle.Secondary, desativado: f === filtro && aqui === 0 }))),
		linha(
			botao(`${ID_FBK.lista}:${filtro}:${aqui - 1}`, 'Anterior', { desativado: aqui === 0 }),
			botao(`${ID_FBK.lista}:${filtro}:${aqui + 1}`, `Próxima (${aqui + 1}/${paginas})`, { desativado: aqui >= paginas - 1 }),
			voltarPara(ID_FBK.inicio),
		),
	);
}

const LIMITE = { titulo: 100, texto: 1200, botao: 60 } as const;

async function testar(i: Componente) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const cfg = lerFeedback(i.guildId);
	const loja = await dadosDaLoja();
	const link = linkDoPedido(loja.site, 'ord_EXEMPLO');
	if (!link) return i.editReply({ content: ruim('não consegui ler o endereço da loja agora. Tente de novo daqui a pouco') });
	const dm = dmDoFeedback(cfg, { id: 'fbk_exemplo', pedido: 'EXEMPLO-0001', produto: 'Produto de exemplo', usuario: i.user, loja, link }, { teste: true });
	try {
		await comVersaoSimples(dm.completa, dm.simples, (x) => i.user.send(x));
		return i.editReply({ content: bom('Mandei o exemplo na sua DM.') });
	} catch (e) {
		return i.editReply({ content: ruim(naoRecebeDm(e) ? 'sua DM está fechada para mim' : explicarErro(e)) });
	}
}

export async function tratarFeedback(i: Componente) {
	const [, acao, a = '', b = ''] = i.customId.split(':');
	const { guild } = i;
	const cfg = lerFeedback(guild.id);
	const anotar = (o: string) => avisarFeedback(guild, 'ajustes', { por: i.user.id, linhas: [['O que mudou', o]] });
	switch (`pvf:${acao}`) {
		case ID_FBK.inicio:
			return mostrar(i, painelFeedback(i.member));
		case ID_FBK.ligar: {
			if (cfg.ativo) {
				mudarFeedback(guild.id, (c) => void (c.ativo = false));
				anotar('Desligou o Sistema de Feedback');
				return mostrar(i, painelFeedback(i.member, bom('Desliguei. Nenhum lembrete sai até você ligar de novo.')));
			}
			const falta = oQueFaltaNoFeedback(guild);
			if (falta.length) return mostrar(i, painelFeedback(i.member, ruim(`antes de ligar, falta ${falta[0]}`)));
			if (a !== 'sim') {
				const pendentes = listarCiclos().filter((c) => c.status === 'pendente').length;
				return mostrar(
					i,
					painelConfirmar({
						titulo: 'Ligar os pedidos de avaliação?',
						emoji: icone('feedback'),
						linhas: [
							`Quem receber uma entrega na DM **a partir de agora** ganha outra pedindo a avaliação, e um lembrete a cada ${plural(cfg.intervalo, 'hora', 'horas')} até avaliar${cfg.maximo ? ` (no máximo ${cfg.maximo})` : ''}.`,
							...(pendentes ? [`${plural(pendentes, 'pedido que já esperava a avaliação continua', 'pedidos que já esperavam a avaliação continuam')} recebendo lembretes.`] : []),
						],
						sim: { id: `${ID_FBK.ligar}:sim`, rotulo: 'Ligar', emoji: icone('ligar'), estilo: ButtonStyle.Success },
						nao: { id: ID_FBK.inicio },
					}),
				);
			}
			comecarDeAgora();
			mudarFeedback(guild.id, (c) => void Object.assign(c, { ativo: true, desde: Date.now() }));
			anotar('Ligou o Sistema de Feedback');
			void rodadaDaPosVenda();
			return mostrar(i, painelFeedback(i.member, bom('Liguei. As próximas compras entregues já recebem o pedido de avaliação.')));
		}
		case ID_FBK.primeira:
			mudarFeedback(guild.id, (c) => void (c.primeira = !c.primeira));
			anotar(cfg.primeira ? 'Desligou a primeira mensagem na entrega' : 'Ligou a primeira mensagem na entrega');
			return mostrar(i, painelFeedback(i.member));
		case ID_FBK.parar:
			mudarFeedback(guild.id, (c) => void (c.parar = !c.parar));
			anotar(cfg.parar ? 'Tirou o botão de parar os lembretes' : 'Pôs o botão de parar os lembretes');
			return mostrar(i, painelFeedback(i.member));
		case ID_FBK.lembretes:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_FBK.modal}:lembretes`)
					.setTitle('Lembretes')
					.addLabelComponents(
						rotulo('Horas entre os lembretes', `De ${LIMITES.intervalo[0]} a ${LIMITES.intervalo[1]}.`).setTextInputComponent(campo('intervalo', { max: 3, valor: String(cfg.intervalo), obrigatorio: true })),
						rotulo('Máximo de mensagens por pedido', '0 = sem limite, até o cliente avaliar.').setTextInputComponent(campo('maximo', { max: 4, valor: String(cfg.maximo), obrigatorio: true })),
					),
			);
		case ID_FBK.mensagem:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_FBK.modal}:mensagem`)
					.setTitle('Mensagem do pedido de avaliação')
					.addLabelComponents(
						rotulo('Título', 'Vazio = volta ao padrão.').setTextInputComponent(campo('titulo', { max: LIMITE.titulo, valor: cfg.titulo })),
						rotulo('Texto', `Pode usar ${VARIAVEIS.join(', ')}. Vazio = padrão.`).setTextInputComponent(campo('texto', { max: LIMITE.texto, valor: cfg.texto, longo: true })),
						rotulo('Nome do botão', 'Vazio = volta ao padrão.').setTextInputComponent(campo('botao', { max: LIMITE.botao, valor: cfg.botao })),
					),
			);
		case ID_FBK.testar:
			return testar(i);
		case ID_FBK.lista:
			return mostrar(i, painelLista(ehFiltro(a) ? a : 'pendentes', Number(b) || 0));
	}
}

export async function modalDoFeedback(i: ModalSubmitInteraction<'cached'>) {
	const qual = i.customId.split(':')[2];
	const { guild } = i;
	const anotar = (o: string) => avisarFeedback(guild, 'ajustes', { por: i.user.id, linhas: [['O que mudou', o]] });
	const ir = (aviso: string) => {
		const p = painelFeedback(i.member, aviso);
		return i.isFromMessage() ? mostrar(i as Interacao, p) : i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
	};
	if (qual === 'lembretes') {
		const intervalo = lerInteiro(valorDoCampo(i, 'intervalo'), ...LIMITES.intervalo);
		const maximo = lerInteiro(valorDoCampo(i, 'maximo'), ...LIMITES.maximo);
		if (intervalo === null || maximo === null) return ir(ruim(`escreva o intervalo de ${LIMITES.intervalo[0]} a ${LIMITES.intervalo[1]} horas e o máximo de ${LIMITES.maximo[0]} a ${LIMITES.maximo[1]}`));
		mudarFeedback(guild.id, (c) => void Object.assign(c, { intervalo, maximo }));
		if (servidorDoFeedback() === guild.id) reagendar(guild.id);
		anotar(`Lembretes a cada ${plural(intervalo, 'hora', 'horas')}, ${maximo ? `no máximo ${maximo}` : 'sem limite'}`);
		return ir(bom('Salvei. Os pedidos que já esperam seguem a regra nova.'));
	}
	if (qual === 'mensagem') {
		const ler = (id: 'titulo' | 'texto' | 'botao') => valorDoCampo(i, id).trim() || PADRAO_DO_FEEDBACK[id];
		mudarFeedback(guild.id, (c) => void Object.assign(c, { titulo: ler('titulo'), texto: ler('texto'), botao: ler('botao') }));
		anotar('Os textos do pedido de avaliação');
		return ir(bom('Salvei. Toque em **Testar** para ver na sua DM.'));
	}
}
