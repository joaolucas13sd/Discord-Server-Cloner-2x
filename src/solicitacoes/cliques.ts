import { ModalBuilder, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { iniciarIdentificacao } from '../identificacao/fluxo';
import { COR_DO_LOG } from '../logs/registrar';
import { agendarRespostaDaIa } from '../tickets/eventos';
import { verTickets } from '../tickets/dados';
import { FLAGS_PAINEL_NOVO, campo, container, emCodigo, maiuscula, painel, rotulo, texto, valorDoCampo, type Interacao } from '../util/ui';
import { NOME_DO_TIPO, abrirPix, acharCaso, mudarCaso, podeCuidar, terminou, type Caso } from './dados';
import { chamarResponsaveis, concluir, escolherPagamento, ligacoes, publicarCartao, registrar } from './caso';
import { ID_SLT } from './ids';

/** Os botões das solicitações: os do cliente no ticket e os da equipe no cartão. Cada um confere quem clicou. */

ligacoes.identificar = (guild, canalId) => iniciarIdentificacao(guild, canalId, null);

const modalPix = (n: number) =>
	new ModalBuilder()
		.setCustomId(`${ID_SLT.modal}:pix:${n}`)
		.setTitle('Receber o reembolso por PIX')
		.addLabelComponents(rotulo('Chave PIX', 'CPF, CNPJ, telefone com DDD, e-mail ou aleatória. Só a equipe responsável vê.').setTextInputComponent(campo('chave', { obrigatorio: true, max: 80 })));
const modalRecusar = (c: Readonly<Caso>) =>
	new ModalBuilder()
		.setCustomId(`${ID_SLT.modal}:recusar:${c.numero}`)
		.setTitle(`Recusar a solicitação #${c.numero}`)
		.addLabelComponents(rotulo('Motivo', 'O cliente recebe este texto no ticket.').setTextInputComponent(campo('motivo', { obrigatorio: true, longo: true, max: 800 })));

const DO_CLIENTE = new Set(['compra', 'pix', 'saldo', 'humano']);
const JA_TERMINOU = 'esta solicitação já terminou';

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('slt:')) return false;
	const { guild } = i;
	const partes = i.customId.split(':');
	const acao = i.isModalSubmit() ? partes[2] : partes[1];
	const n = Number(partes.at(-1));
	const c = acharCaso(guild.id, n);
	const dizer = (t: string) => {
		const p = { ...painel(container([texto(t)])), flags: FLAGS_PAINEL_NOVO };
		return i.deferred || i.replied ? i.followUp(p) : i.reply(p);
	};
	const ruim = (t: string) => dizer(`${icone('aviso')} ${maiuscula(t)}.`);
	if (!c) return void (await ruim('esta solicitação não existe mais')), true;
	if (DO_CLIENTE.has(acao)) await doCliente(i, acao, c, dizer, ruim);
	else if (!podeCuidar(i.member as GuildMember, c.tipo)) await dizer(`${icone('cadeado')} Só os responsáveis por ${c.tipo === 'reembolso' ? 'reembolsos' : 'garantias'} usam estes botões. Eles são escolhidos em **/painel → Configurações → Reembolsos e garantias**.`);
	else await daEquipe(i, acao, c, dizer, ruim);
	return true;
}

type Dizer = (t: string) => Promise<unknown>;

async function doCliente(i: Interacao, acao: string, c: Readonly<Caso>, dizer: Dizer, ruim: Dizer): Promise<unknown> {
	const { guild } = i;
	if (i.user.id !== c.clienteId) return dizer(`${icone('cadeado')} Só o cliente desta solicitação usa estes botões.`);
	if (terminou(c)) return ruim(JA_TERMINOU);
	switch (acao) {
		case 'compra': {
			const compra = i.isStringSelectMenu() ? c.opcoes[Number(i.values[0])] : undefined;
			if (c.etapa !== 'compra' || !compra) return ruim('a compra desta solicitação já foi escolhida');
			mudarCaso(guild.id, c.numero, (x) => {
				x.compra = compra;
				x.opcoes = [];
				x.etapa = 'analisar';
			});
			await i.deferUpdate();
			await i.editReply(painel(container([texto(`${icone('carrinho')} Compra escolhida: **${compra.nome.replace(/[*_`~|]/g, '')}**\n-# Estou conferindo os termos e já te respondo.`)])));
			if (verTickets(guild.id)?.abertos[c.canalId]?.ia.ligada) agendarRespostaDaIa(guild, c.canalId, 500);
			else await chamarResponsaveis(guild, c.numero);
			return;
		}
		case 'pix': {
			if (i.isButton()) return c.resultado === 'valido' && c.tipo === 'reembolso' ? i.showModal(modalPix(c.numero)) : ruim('esta solicitação não está esperando uma chave PIX');
			if (!i.isModalSubmit()) return;
			await i.deferUpdate();
			const r = await escolherPagamento(guild, c.numero, { pix: valorDoCampo(i, 'chave') });
			if (r === 'invalida') return ruim('essa chave PIX não parece certa. Confira se é um CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória e tente de novo no botão');
			return r === 'tarde' ? ruim('não dá mais para mudar como receber') : undefined;
		}
		case 'saldo':
			await i.deferUpdate();
			return (await escolherPagamento(guild, c.numero, 'saldo')) === 'ok' ? undefined : ruim('não dá mais para mudar como receber');
		case 'humano': {
			if (c.etapa !== 'negada') return ruim('esta solicitação já está com a equipe');
			mudarCaso(guild.id, c.numero, (x) => {
				x.resultado = 'humano';
				x.observacao = 'o cliente discordou da análise automática';
			});
			await i.deferUpdate();
			await chamarResponsaveis(guild, c.numero);
			registrar(guild, 'status', acharCaso(guild.id, c.numero)!, { cor: COR_DO_LOG.atencao, titulo: 'O cliente pediu a análise de uma pessoa' });
			return dizer(`${icone('sucesso')} Pedi para uma pessoa da equipe analisar o seu caso. Ela responde por aqui.`);
		}
	}
}

async function daEquipe(i: Interacao, acao: string, c: Readonly<Caso>, dizer: Dizer, ruim: Dizer): Promise<unknown> {
	const { guild } = i;
	if (terminou(c)) return ruim(JA_TERMINOU);
	switch (acao) {
		case 'verpix': {
			const chave = abrirPix(guild.id, c);
			if (!chave) return ruim('esta solicitação não tem uma chave PIX guardada');
			registrar(guild, 'pix', c, { por: i.user.id });
			return dizer(`## ${icone('dinheiro')} Chave PIX · solicitação #${c.numero}\n${emCodigo(chave, 80)}\n-# Só você vê esta mensagem, e a consulta ficou registrada. A chave é apagada quando a solicitação termina.`);
		}
		case 'assumir':
			if (c.responsavelId) return ruim(`<@${c.responsavelId}> já assumiu esta solicitação`);
			registrar(guild, 'status', mudarCaso(guild.id, c.numero, (x) => void (x.responsavelId = i.user.id))!, { por: i.user.id, titulo: 'Solicitação assumida' });
			await i.deferUpdate();
			return publicarCartao(guild, c.numero);
		case 'concluir':
			await i.deferUpdate();
			return (await concluir(guild, c.numero, i.user.id, null)) ? dizer(`${icone('sucesso')} ${NOME_DO_TIPO[c.tipo]} #${c.numero} concluído. Avisei o cliente.`) : ruim(JA_TERMINOU);
		case 'recusar': {
			if (i.isButton()) return i.showModal(modalRecusar(c));
			if (!i.isModalSubmit()) return;
			const motivo = valorDoCampo(i, 'motivo').trim();
			if (!motivo) return ruim('escreva o motivo');
			await i.deferUpdate();
			return (await concluir(guild, c.numero, i.user.id, motivo)) ? dizer(`${icone('sucesso')} Solicitação #${c.numero} recusada. Mandei o motivo ao cliente.`) : ruim(JA_TERMINOU);
		}
	}
}
