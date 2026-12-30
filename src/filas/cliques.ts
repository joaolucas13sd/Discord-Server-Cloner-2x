import { FileUploadBuilder, ModalBuilder, StringSelectMenuBuilder, type Message } from 'discord.js';
import { problema as problemaDaCentral } from '../entregues/banco';
import { comoArquivo } from '../entregues/imagens';
import { LIMITE_DA_PROVA, confirmarProva, lerProva, provaDo, receberProva } from '../entregues/provas';
import { icone } from '../emojis';
import { registrarNegado } from '../logs/negado';
import { FUNCOES } from '../permissoes';
import { buscarMembro } from '../util/membros';
import { bom, ruim } from '../util/texto';
import { explicarErro } from '../util/validacao';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, campo, container, linha, opcao, painel, responder, rotulo, segurar, texto, valorDoCampo, type Interacao, type Painel } from '../util/ui';
import { faltaIdentificar, mudar, notificar, recriarCanal, transferirPresente } from './acoes';
import { bancoDa } from './banco';
import { apagarTeste } from './canais';
import { filaDoCanal, lerConfig } from './dados';
import { podeCuidar, podeEntregar } from './equipe';
import type { Fila } from './fila';
import { SITUACOES, ehFiltro, ehSituacao, impedeTransferir, naFila, pedidoDoCanal, verPedido, type Pedido, type Situacao } from './pedidos';
import { painelDaEntrega, painelDaProva, painelDoPresenteado, painelFila, painelHistorico, painelPedido } from './telas';
import { FILAS } from './todas';

/** Os botões do canal do pedido e das telas da equipe ("ntr:", "dcr:", "ipl:"). Cada clique confere quem é, no servidor, e se o pedido ainda existe na fila do botão. */

const MAX = { mensagem: 1500, motivo: 500 };
const so = (t: string): Painel => painel(container([texto(t)]));
/** A prévia da captura deixou uma imagem na mensagem: ela sai quando a tela muda. */
const semAnexo = (p: Painel): Painel => Object.assign(p, { attachments: [] });
export const semBanco = (f: Fila) => so(ruim(`a fila está parada: não consegui abrir o banco dos pedidos (${bancoDa(f).problema()})`));

const modalDaMensagem = (f: Fila, id: string) =>
	new ModalBuilder()
		.setCustomId(`${f.equipe.notificar}:${id}`)
		.setTitle('Notificar comprador')
		.addLabelComponents(rotulo('Mensagem', 'Vai no canal do pedido, marcando só o cliente. Fica registrado quem mandou.').setTextInputComponent(campo('mensagem', { longo: true, obrigatorio: true, max: MAX.mensagem, dica: f.exemplo })));

/** Onde está o problema de uma entrega num servidor. Vai no começo do motivo. */
const ONDE = {
	link: ['Link do servidor', 'O convite venceu, não abre ou é de outro servidor'],
	entrega: ['Entrega', 'Não consegui impulsionar o servidor'],
	outro: ['Outro', 'Qualquer outra dificuldade'],
} as const;
const campoOnde = () => rotulo('Onde está o problema?').setStringSelectMenuComponent(new StringSelectMenuBuilder().setCustomId('onde').addOptions(Object.entries(ONDE).map(([id, [nome, descricao]]) => opcao(id, nome, { descricao }))));
function lerOnde(i: Interacao): string {
	try {
		const [onde] = i.isModalSubmit() ? i.fields.getStringSelectValues('onde') : [];
		return onde && Object.hasOwn(ONDE, onde) && onde !== 'outro' ? `${ONDE[onde as keyof typeof ONDE][0]}: ` : '';
	} catch {
		return '';
	}
}

const modalDoMotivo = (f: Fila, id: string, para: Situacao) =>
	new ModalBuilder()
		.setCustomId(`${f.equipe.motivo}:${para}:${id}`)
		.setTitle(para === 'cancelado' ? 'Cancelar o pedido' : 'Problema na entrega')
		.addLabelComponents(
			...(f.servidor && para === 'problema' ? [campoOnde()] : []),
			rotulo('Motivo', para === 'cancelado' ? 'Não devolve o dinheiro: o reembolso é feito na loja. Só a equipe e o site veem.' : 'O que aconteceu. Só a equipe e o site veem.').setTextInputComponent(campo('motivo', { longo: true, obrigatorio: true, max: MAX.motivo })),
		);

// ---------- A captura de tela da entrega ----------

const modalDaProva = (f: Fila, id: string) =>
	new ModalBuilder()
		.setCustomId(`${f.equipe.prova}:${id}`)
		.setTitle('Comprovar a entrega')
		.addLabelComponents(rotulo('Captura de tela', `O perfil do cliente com a decoração. PNG, JPG ou WEBP, até ${LIMITE_DA_PROVA / 1024 / 1024} MB.`).setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(true).setMinValues(1).setMaxValues(1)));

/** Um pedaço do nome do arquivo: o botão de confirmar só vale para a captura que a pessoa viu. */
const marcaDa = (arquivo: string) => arquivo.split('-').pop()!.split('.')[0];

/** O caminho da entrega que precisa de comprovação: enviar a imagem, conferir a prévia e só então confirmar. */
async function comprovar(f: Fila, i: Interacao, p: Pedido, enviar: boolean): Promise<unknown> {
	const { guild } = i;
	const nao = (motivo: string) => responder(i, semAnexo(painel(container([texto(ruim(motivo))]), linha(botao(`${f.equipe.prova}:${p.id}`, 'Enviar a captura', { emoji: icone('camera') }), botao(`${f.equipe.ver}:${p.id}`, 'Voltar ao pedido', { emoji: icone('voltar') })))));
	if (problemaDaCentral()) return nao(`não consigo guardar a comprovação agora: o registro das entregas não abriu (${problemaDaCentral()})`);
	let prova = provaDo(guild.id, f.id, p.id);
	if (i.isModalSubmit()) {
		const anexo = i.fields.getUploadedFiles('arquivo')?.first();
		if (!anexo) return nao('nenhuma imagem chegou: envie a captura de tela');
		await segurar(i);
		try {
			prova = await receberProva(guild.id, f.id, p.id, anexo, i.user.id);
		} catch (e) {
			return nao(explicarErro(e));
		}
	} else if (enviar || !prova || !lerProva(prova.arquivo)) return i.showModal(modalDaProva(f, p.id));
	if (!i.deferred) await segurar(i);
	const anexo = `comprovacao.${prova!.arquivo.split('.').pop()}`;
	return i.editReply({ ...painelDaProva(p, { anexo, marca: marcaDa(prova!.arquivo), em: prova!.em }), files: [comoArquivo({ nome: anexo, bytes: lerProva(prova!.arquivo)!, certa: true })], attachments: [], flags: FLAGS_PAINEL });
}

// ---------- Os botões ----------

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
		return responder(i, semAnexo(agora ? painelPedido(member, agora, aviso) : painelFila(f, member, 'fila', 0, aviso)));
	};
	const fazer = (para: Situacao, certo: string, motivo?: string) => {
		const reabre = !naFila(p.situacao) && p.situacao !== para;
		const erro = reabre && !podeCuidar(f, member, i.memberPermissions) ? 'só quem cuida da fila reabre um pedido que já terminou' : mudar(f, guild, id, para, member, motivo);
		return ver(erro ? ruim(erro) : bom(certo));
	};

	const certoDaEntrega = `Entrega registrada no seu nome. ${p.teste ? 'Num pedido de verdade, o site também saberia.' : p.sequencia < 0 ? 'O cliente está sendo avisado.' : 'O cliente e o site estão sendo avisados.'}`;
	/** "Já foi Entregue": pede a confirmação ou, nas filas que precisam, a captura de tela. */
	const entregar = (outra: boolean) => {
		if (!naFila(p.situacao)) return ver(ruim(`esse pedido já está como **${SITUACOES[p.situacao].nome}**`));
		const falta = faltaIdentificar(p, member);
		if (falta) return ver(ruim(falta));
		return f.exigeProva ? comprovar(f, i, p, outra) : responder(i, painelDaEntrega(p));
	};

	switch (acao) {
		case ID.iniciar: {
			const com = p.situacao === 'em_atendimento' && p.entregador !== member.id ? p.entregador : null;
			if (!naFila(p.situacao)) return ver(ruim(`esse pedido já está como **${SITUACOES[p.situacao].nome}**`));
			if (com && !podeCuidar(f, member, i.memberPermissions)) return ver(ruim(`<@${com}> já está com esse pedido`));
			return fazer('em_entrega', p.situacao === 'problema' ? 'Entrega retomada, no seu nome.' : 'Entrega iniciada, no seu nome.');
		}
		case ID.problema:
			if (!naFila(p.situacao) || p.situacao === 'problema') return ver(ruim(`esse pedido já está como **${SITUACOES[p.situacao].nome}**`));
			return i.isModalSubmit() ? undefined : i.showModal(modalDoMotivo(f, id, 'problema'));
		case ID.entregue:
		case ID.prova:
			return entregar(acao === ID.prova);
		case ID.provaSim: {
			const prova = problemaDaCentral() ? null : provaDo(guild.id, f.id, id);
			if (!prova || marcaDa(prova.arquivo) !== y || !lerProva(prova.arquivo)) return ver(ruim('essa captura foi trocada: confira a de agora em **Já foi Entregue**'));
			if (naFila(p.situacao) && !faltaIdentificar(p, member)) confirmarProva(guild.id, f.id, id, prova.arquivo);
			return fazer('entregue', certoDaEntrega);
		}
		case ID.entregueSim:
			if (f.exigeProva) return entregar(false);
			return fazer('entregue', certoDaEntrega);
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
			if (escolha === 'entregue') return entregar(false);
			if (escolha === 'problema' || escolha === 'cancelado') return i.isModalSubmit() ? undefined : i.showModal(modalDoMotivo(f, id, escolha));
			return fazer(escolha, `Agora está como **${SITUACOES[escolha].nome}**.`);
		case ID.motivo: {
			const motivo = i.isModalSubmit() ? valorDoCampo(i, 'motivo').trim() : '';
			if (!ehSituacao(x) || !motivo) return ver(ruim('não mudei: escreva o motivo'));
			return fazer(x, x === 'cancelado' ? 'Cancelei. O dinheiro não volta sozinho: se for o caso, faça o reembolso na loja.' : 'Registrei o problema. O pedido continua na fila.', x === 'problema' ? `${lerOnde(i)}${motivo}` : motivo);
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

// ---------- O presenteado ----------

/** O presenteador, que não é da equipe, diz quem recebeu; quem cuida da fila faz por ele ou corrige. Mais ninguém. */
async function tratarPresente(f: Fila, i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const p = verPedido(f, guild.id, i.customId.split(':')[2] ?? '');
	if (!p) return responder(i, so(ruim('esse pedido não está mais guardado')));
	const cuida = podeCuidar(f, member, i.memberPermissions);
	if (!cuida && p.presenteador !== member.id) {
		registrarNegado(i, 'Identificar presenteado');
		return i.reply({ ...so(ruim('só quem comprou o presente diz quem recebeu. Se foi você, conecte no site a mesma conta do Discord')), flags: FLAGS_PAINEL_NOVO });
	}
	const erro = impedeTransferir(p, cuida);
	if (erro) return responder(i, so(ruim(erro)));
	if (!i.isUserSelectMenu()) return responder(i, painelDoPresenteado(p));
	const escolhido = i.users.first();
	if (!escolhido) return responder(i, painelDoPresenteado(p));
	if (escolhido.bot) return responder(i, painelDoPresenteado(p, ruim('um bot não recebe presentes: escolha uma pessoa')));
	await segurar(i);
	let quem;
	try {
		quem = await buscarMembro(guild, escolhido.id);
	} catch {
		return responder(i, painelDoPresenteado(p, ruim('o Discord não respondeu: tente de novo')));
	}
	if (!quem) return responder(i, painelDoPresenteado(p, ruim(`<@${escolhido.id}> não está neste servidor: peça para entrar e escolha de novo`)));
	const r = await transferirPresente(f, guild, p.id, quem, member, cuida);
	if ('erro' in r) return responder(i, painelDoPresenteado(verPedido(f, guild.id, p.id) ?? p, ruim(r.erro)));
	const certo = `${bom(`Pronto: <@${quem.id}> agora é o cliente deste pedido.`)}\n-# ${r.pendente ? `O canal ainda não mudou (${r.pendente}). Tento de novo sozinho.` : 'O canal já é dessa pessoa, e a entrega continua com ela. Se foi engano, peça à equipe para corrigir.'}`;
	const agora = verPedido(f, guild.id, p.id);
	return responder(i, cuida && agora ? painelPedido(member, agora, certo) : so(certo));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	const f = FILAS.find((x) => i.customId.startsWith(x.equipe.prefixo));
	if (!f) return false;
	if ([f.equipe.presente, f.equipe.presenteado].includes(i.customId.split(':').slice(0, 2).join(':'))) {
		await (bancoDa(f).problema() ? responder(i, semBanco(f)) : tratarPresente(f, i));
		return true;
	}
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
	if (p?.situacao === 'aguardando' && ![p.pessoa, p.presenteador].includes(m.author.id)) mudar(f, m.guild, p.id, 'em_atendimento', m.member);
}
