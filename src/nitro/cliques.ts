import { MessageFlags, ModalBuilder, type Message } from 'discord.js';
import { registrarNegado } from '../logs/negado';
import { bom, ruim } from '../util/texto';
import { FLAGS_PAINEL_NOVO, campo, container, mostrar, painel, rotulo, texto, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { mudar, notificar, recriarCanal } from './acoes';
import { problemaDoBanco } from './banco';
import { apagarTeste } from './canais';
import { ehCanalDaFila, lerConfig } from './dados';
import { podeCuidar, podeEntregar } from './equipe';
import { ID_NTR } from './ids';
import { SITUACOES, ehFiltro, ehSituacao, naFila, pedidoDoCanal, verPedido, type Situacao } from './pedidos';
import { painelDaEntrega, painelFila, painelHistorico, painelPedido } from './telas';

/** Os botões do canal do pedido e das telas da equipe ("ntr:"). Cada clique confere quem é, no servidor, e se o pedido ainda existe. */

const MAX = { mensagem: 1500, motivo: 500 };
const so = (t: string): Painel => painel(container([texto(t)]));
export const semBanco = () => so(ruim(`a fila está parada: não consegui abrir o banco dos pedidos (${problemaDoBanco()})`));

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

const modalDaMensagem = (id: string) =>
	new ModalBuilder()
		.setCustomId(`${ID_NTR.notificar}:${id}`)
		.setTitle('Notificar comprador')
		.addLabelComponents(rotulo('Mensagem', 'Vai no canal do pedido, marcando só o cliente. Fica registrado quem mandou.').setTextInputComponent(campo('mensagem', { longo: true, obrigatorio: true, max: MAX.mensagem, dica: 'Ex.: Seu Nitro está pronto. Me avise quando puder receber.' })));

const modalDoMotivo = (id: string, para: Situacao) =>
	new ModalBuilder()
		.setCustomId(`${ID_NTR.motivo}:${para}:${id}`)
		.setTitle(para === 'cancelado' ? 'Cancelar o pedido' : 'Problema na entrega')
		.addLabelComponents(
			rotulo('Motivo', para === 'cancelado' ? 'Não devolve o dinheiro: o reembolso é feito na loja. Só a equipe e o site veem.' : 'O que aconteceu. Só a equipe e o site veem.').setTextInputComponent(campo('motivo', { longo: true, obrigatorio: true, max: MAX.motivo })),
		);

async function tratar(i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const [, nome, x = '', y = ''] = i.customId.split(':');
	const acao = `ntr:${nome}`;
	const escolha = i.isStringSelectMenu() ? i.values[0] : '';

	if (acao === ID_NTR.fila || acao === ID_NTR.filtro) {
		const filtro = acao === ID_NTR.filtro ? escolha : x;
		return responder(i, painelFila(member, ehFiltro(filtro) ? filtro : 'fila', Number(y) || 0));
	}
	const id = acao === ID_NTR.abrir ? escolha : acao === ID_NTR.motivo ? y : x;
	const p = verPedido(guild.id, id);
	if (!p) return responder(i, painelFila(member, 'fila', 0, ruim('esse pedido não está mais guardado')));
	/** O pedido como está agora, com o que acabou de acontecer. */
	const ver = (aviso?: string) => {
		const agora = verPedido(guild.id, id);
		return responder(i, agora ? painelPedido(member, agora, aviso) : painelFila(member, 'fila', 0, aviso));
	};
	const fazer = (para: Situacao, certo: string, motivo?: string) => {
		const reabre = !naFila(p.situacao) && p.situacao !== para;
		const erro = reabre && !podeCuidar(member, i.memberPermissions) ? 'só quem cuida da fila reabre um pedido que já terminou' : mudar(guild, id, para, member, motivo);
		return ver(erro ? ruim(erro) : bom(certo));
	};

	switch (acao) {
		case ID_NTR.entregue:
			return naFila(p.situacao) ? responder(i, painelDaEntrega(p)) : ver(ruim(`esse pedido já está como **${SITUACOES[p.situacao].nome}**`));
		case ID_NTR.entregueSim:
			return fazer('entregue', `Entrega registrada no seu nome. ${p.teste ? 'Num pedido de verdade, o site também saberia.' : 'O cliente e o site estão sendo avisados.'}`);
		case ID_NTR.notificar: {
			if (!i.isModalSubmit()) return i.showModal(modalDaMensagem(id));
			const mensagem = valorDoCampo(i, 'mensagem').trim();
			if (!mensagem) return ver(ruim('não mandei: a mensagem está vazia'));
			await segurar(i);
			const erro = await notificar(guild, id, mensagem, member);
			return ver(erro ? ruim(erro) : bom('Mandei a mensagem no canal, marcando o cliente.'));
		}
		case ID_NTR.mudar:
			if (!ehSituacao(escolha)) return ver();
			if (escolha === 'entregue') return responder(i, painelDaEntrega(p));
			if (escolha === 'problema' || escolha === 'cancelado') return i.isModalSubmit() ? undefined : i.showModal(modalDoMotivo(id, escolha));
			return fazer(escolha, `Agora está como **${SITUACOES[escolha].nome}**.`);
		case ID_NTR.motivo: {
			const motivo = i.isModalSubmit() ? valorDoCampo(i, 'motivo').trim() : '';
			if (!ehSituacao(x) || !motivo) return ver(ruim('não mudei: escreva o motivo'));
			return fazer(x, x === 'cancelado' ? 'Cancelei. O dinheiro não volta sozinho: se for o caso, faça o reembolso na loja.' : 'Registrei o problema. O pedido continua na fila.', motivo);
		}
		case ID_NTR.historico:
			return responder(i, painelHistorico(p, Number(y) || 0));
		case ID_NTR.canal: {
			await segurar(i);
			const erro = await recriarCanal(guild, id);
			return ver(erro ? ruim(`não consegui criar o canal: ${erro}`) : bom('O canal está pronto.'));
		}
		case ID_NTR.apagar: {
			if (!p.teste || !podeCuidar(member, i.memberPermissions)) return ver(ruim('só quem cuida da fila apaga, e só um pedido de teste'));
			// A resposta some junto com o canal do teste: ali, aviso antes
			const dentro = i.channelId === p.canal;
			await (dentro ? responder(i, so(bom('Apagando o pedido de teste e este canal.'))) : segurar(i));
			await apagarTeste(guild, id);
			return dentro ? undefined : ver(bom('Apaguei o pedido de teste.'));
		}
		// "Atualizar status" no canal, "Ver" e o menu da fila mostram o pedido
		default:
			return ver();
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('ntr:')) return false;
	if (!podeEntregar(i.member, i.memberPermissions)) {
		registrarNegado(i, 'a fila de entregas do Nitro');
		await i.reply({ ...so(ruim('só os entregadores autorizados usam estes botões. Se precisar de algo sobre o seu pedido, escreva neste canal')), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	if (problemaDoBanco()) await responder(i, semBanco());
	else await tratar(i);
	return true;
}

/** Um entregador escreveu no canal de um pedido que ainda esperava: ele assumiu. */
export function aoEscreverNaFila(m: Message): void {
	if (!m.inGuild() || m.author.bot || !m.member || !ehCanalDaFila(m.guildId, m.channelId) || problemaDoBanco()) return;
	if (!lerConfig(m.guildId).assumirAoEscrever || !podeEntregar(m.member)) return;
	const p = pedidoDoCanal(m.guildId, m.channelId);
	if (p?.situacao === 'aguardando' && p.pessoa !== m.author.id) mudar(m.guild, p.id, 'em_atendimento', m.member);
}
