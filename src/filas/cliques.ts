import { MessageFlags, ModalBuilder, type Message } from 'discord.js';
import { registrarNegado } from '../logs/negado';
import { FUNCOES } from '../permissoes';
import { bom, ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, campo, container, mostrar, painel, rotulo, texto, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { mudar, notificar, recriarCanal } from './acoes';
import { bancoDa } from './banco';
import { apagarTeste } from './canais';
import { filaDoCanal, lerConfig } from './dados';
import { podeCuidar, podeEntregar } from './equipe';
import type { Fila } from './fila';
import { SITUACOES, ehFiltro, ehSituacao, naFila, pedidoDoCanal, verPedido, type Situacao } from './pedidos';
import { painelDaEntrega, painelFila, painelHistorico, painelPedido } from './telas';
import { FILAS } from './todas';

/** Os botões do canal do pedido e das telas da equipe ("ntr:", "dcr:"). Cada clique confere quem é, no servidor, e se o pedido ainda existe na fila do botão. */

const MAX = { mensagem: 1500, motivo: 500 };
const so = (t: string): Painel => painel(container([texto(t)]));
export const semBanco = (f: Fila) => so(ruim(`a fila está parada: não consegui abrir o banco dos pedidos (${bancoDa(f).problema()})`));

/** No canal, respondo numa mensagem só de quem clicou; dentro dela, troco a tela. */
const responder = (i: Interacao, p: Painel) => {
	const mensagem = i.isModalSubmit() ? (i.isFromMessage() ? i.message : null) : i.message;
	return i.deferred || i.replied || mensagem?.flags.has(MessageFlags.Ephemeral) ? mostrar(i, p) : i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
};
/** O mesmo, para o que demora mais do que os 3 segundos do Discord. */
const segurar = (i: Interacao) => {
	const mensagem = i.isModalSubmit() ? (i.isFromMessage() ? i.message : null) : i.message;
	return mensagem?.flags.has(MessageFlags.Ephemeral) ? i.deferUpdate() : i.deferReply({ flags: MessageFlags.Ephemeral });
};

const modalDaMensagem = (f: Fila, id: string) =>
	new ModalBuilder()
		.setCustomId(`${f.equipe.notificar}:${id}`)
		.setTitle('Notificar comprador')
		.addLabelComponents(rotulo('Mensagem', 'Vai no canal do pedido, marcando só o cliente. Fica registrado quem mandou.').setTextInputComponent(campo('mensagem', { longo: true, obrigatorio: true, max: MAX.mensagem, dica: f.exemplo })));

const modalDoMotivo = (f: Fila, id: string, para: Situacao) =>
	new ModalBuilder()
		.setCustomId(`${f.equipe.motivo}:${para}:${id}`)
		.setTitle(para === 'cancelado' ? 'Cancelar o pedido' : 'Problema na entrega')
		.addLabelComponents(
			rotulo('Motivo', para === 'cancelado' ? 'Não devolve o dinheiro: o reembolso é feito na loja. Só a equipe e o site veem.' : 'O que aconteceu. Só a equipe e o site veem.').setTextInputComponent(campo('motivo', { longo: true, obrigatorio: true, max: MAX.motivo })),
		);

async function tratar(f: Fila, i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const ID = f.equipe;
	const [, nome, x = '', y = ''] = i.customId.split(':');
	const acao = `${ID.prefixo}${nome}`;
	const escolha = i.isStringSelectMenu() ? i.values[0] : '';

	if (acao === ID.fila || acao === ID.filtro) {
		const filtro = acao === ID.filtro ? escolha : x;
		return responder(i, painelFila(f, member, ehFiltro(filtro) ? filtro : 'fila', Number(y) || 0));
	}
	const id = acao === ID.abrir ? escolha : acao === ID.motivo ? y : x;
	const p = verPedido(f, guild.id, id);
	if (!p) return responder(i, painelFila(f, member, 'fila', 0, ruim('esse pedido não está mais guardado')));
	/** O pedido como está agora, com o que acabou de acontecer. */
	const ver = (aviso?: string) => {
		const agora = verPedido(f, guild.id, id);
		return responder(i, agora ? painelPedido(member, agora, aviso) : painelFila(f, member, 'fila', 0, aviso));
	};
	const fazer = (para: Situacao, certo: string, motivo?: string) => {
		const reabre = !naFila(p.situacao) && p.situacao !== para;
		const erro = reabre && !podeCuidar(f, member, i.memberPermissions) ? 'só quem cuida da fila reabre um pedido que já terminou' : mudar(f, guild, id, para, member, motivo);
		return ver(erro ? ruim(erro) : bom(certo));
	};

	switch (acao) {
		case ID.entregue:
			return naFila(p.situacao) ? responder(i, painelDaEntrega(p)) : ver(ruim(`esse pedido já está como **${SITUACOES[p.situacao].nome}**`));
		case ID.entregueSim:
			return fazer('entregue', `Entrega registrada no seu nome. ${p.teste ? 'Num pedido de verdade, o site também saberia.' : 'O cliente e o site estão sendo avisados.'}`);
		case ID.notificar: {
			if (!i.isModalSubmit()) return i.showModal(modalDaMensagem(f, id));
			const mensagem = valorDoCampo(i, 'mensagem').trim();
			if (!mensagem) return ver(ruim('não mandei: a mensagem está vazia'));
			await segurar(i);
			const erro = await notificar(f, guild, id, mensagem, member);
			return ver(erro ? ruim(erro) : bom('Mandei a mensagem no canal, marcando o cliente.'));
		}
		case ID.mudar:
			if (!ehSituacao(escolha)) return ver();
			if (escolha === 'entregue') return responder(i, painelDaEntrega(p));
			if (escolha === 'problema' || escolha === 'cancelado') return i.isModalSubmit() ? undefined : i.showModal(modalDoMotivo(f, id, escolha));
			return fazer(escolha, `Agora está como **${SITUACOES[escolha].nome}**.`);
		case ID.motivo: {
			const motivo = i.isModalSubmit() ? valorDoCampo(i, 'motivo').trim() : '';
			if (!ehSituacao(x) || !motivo) return ver(ruim('não mudei: escreva o motivo'));
			return fazer(x, x === 'cancelado' ? 'Cancelei. O dinheiro não volta sozinho: se for o caso, faça o reembolso na loja.' : 'Registrei o problema. O pedido continua na fila.', motivo);
		}
		case ID.historico:
			return responder(i, painelHistorico(p, Number(y) || 0));
		case ID.canal: {
			await segurar(i);
			const erro = await recriarCanal(f, guild, id);
			return ver(erro ? ruim(`não consegui criar o canal: ${erro}`) : bom('O canal está pronto.'));
		}
		case ID.apagar: {
			if (!p.teste || !podeCuidar(f, member, i.memberPermissions)) return ver(ruim('só quem cuida da fila apaga, e só um pedido de teste'));
			// A resposta some junto com o canal do teste: ali, aviso antes
			const dentro = i.channelId === p.canal;
			await (dentro ? responder(i, so(bom('Apagando o pedido de teste e este canal.'))) : segurar(i));
			await apagarTeste(f, guild, id);
			return dentro ? undefined : ver(bom('Apaguei o pedido de teste.'));
		}
		// "Atualizar status" no canal, "Ver" e o menu da fila mostram o pedido
		default:
			return ver();
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	const f = FILAS.find((x) => i.customId.startsWith(x.equipe.prefixo));
	if (!f) return false;
	if (!podeEntregar(f, i.member, i.memberPermissions)) {
		registrarNegado(i, FUNCOES[f.id].nome);
		await i.reply({ ...so(ruim('só os entregadores autorizados usam estes botões. Se precisar de algo sobre o seu pedido, escreva neste canal')), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	if (bancoDa(f).problema()) await responder(i, semBanco(f));
	else await tratar(f, i);
	return true;
}

/** Um entregador escreveu no canal de um pedido que ainda esperava: ele assumiu. */
export function aoEscreverNaFila(m: Message): void {
	if (!m.inGuild() || m.author.bot || !m.member) return;
	const f = filaDoCanal(m.guildId, m.channelId);
	if (!f || bancoDa(f).problema() || !lerConfig(f, m.guildId).assumirAoEscrever || !podeEntregar(f, m.member)) return;
	const p = pedidoDoCanal(f, m.guildId, m.channelId);
	if (p?.situacao === 'aguardando' && p.pessoa !== m.author.id) mudar(f, m.guild, p.id, 'em_atendimento', m.member);
}
