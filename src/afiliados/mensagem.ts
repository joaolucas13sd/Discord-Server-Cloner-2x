import { ButtonStyle, MessageFlags, type MessageCreateOptions } from 'discord.js';
import { icone } from '../emojis';
import { formatarPreco } from '../loja/ereemby';
import { escrito } from '../logs/registrar';
import { saudacao, FUSO_BRASILIA } from '../util/tempo';
import { botao, botaoLink, container, emCodigo, linha, separador, texto } from '../util/ui';
import { PAGINA_DO_AFILIADO } from './dados';
import { ID_AFDM } from './ids';
import { SITUACOES, numeroDo, valorDo, type Decisao, type Saque } from './saques';
import type { Venda } from './vendas';

/** As DMs do afiliado: a venda nova, a conquista e o saque. */

type Mensagem = { completa: MessageCreateOptions; simples: () => MessageCreateOptions };

/** CONFERIR abre a página do afiliado; VER PERFIL desenha a imagem de quem clicar. */
export const botoesDoAfiliado = (guildId: string) => linha(botaoLink('CONFERIR', PAGINA_DO_AFILIADO, '📊'), botao(`${ID_AFDM}:${guildId}`, 'VER PERFIL', { emoji: '👤', estilo: ButtonStyle.Secondary }));

function montar(guildId: string, titulo: string, marca: string, corpo: string[], botoes = () => botoesDoAfiliado(guildId)): Mensagem {
	const m = (): MessageCreateOptions => ({
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: [] },
		components: [container([texto(`## ${titulo}\n-# ${marca}`), texto(corpo.join('\n\n')), separador(), botoes()])],
	});
	return { completa: m(), simples: m };
}

/** Um texto que só esta DM tem: é por ele que acho a que já chegou. */
export const marcaDaVenda = (venda: string) => `Venda ${emCodigo(venda, 60)}`;
export const marcaDaConquista = (n: number) => `Conquista ${emCodigo(`AF-${String(n).padStart(4, '0')}`, 20)}`;

export function dmDaVenda(guildId: string, nome: string, v: Pick<Venda, 'id' | 'comissao' | 'moeda'>, agora = Date.now()): Mensagem {
	return montar(guildId, '⚡ NOVA VENDA REGISTRADA!', marcaDaVenda(v.id), [
		`${saudacao(agora, FUSO_BRASILIA)}, **${escrito(nome, 60)}**! Você realizou uma nova venda!`,
		`💰 Sua comissão é de **${formatarPreco(v.comissao, v.moeda)}**!`,
		'Continue divulgando seu link e aumentando seus resultados na **Rei Dos Nitros**!',
	]);
}

/** A do botão Testar a DM: o mesmo modelo, com R$ 0,00 e o aviso de que é um teste. */
export const dmDeTeste = (guildId: string, nome: string): Mensagem => {
	const { simples } = dmDaVenda(guildId, nome, { id: 'TESTE', comissao: 0, moeda: 'BRL' });
	const m = () => ({ ...simples(), components: [texto(`-# ${icone('teste')} Teste pedido no painel: nenhuma venda foi registrada.`), ...simples().components!] });
	return { completa: m(), simples: m };
};

export interface Conquista {
	/** As metas que abriram agora, em centavos. */
	metas: number[];
	/** O cargo novo, se mudou. */
	nivel: string | null;
}
export const valorDaMeta = (centavos: number) => `R$ ${(centavos / 100).toLocaleString('pt-BR')}`;
export function dmDaConquista(guildId: string, nome: string, n: number, c: Conquista, agora = Date.now()): Mensagem {
	const metas = c.metas.map((m) => `**${valorDaMeta(m)}**`).join(' e ');
	return montar(guildId, c.nivel ? '🏆 NOVO CARGO ALCANÇADO!' : '🏆 RECOMPENSA DESBLOQUEADA!', marcaDaConquista(n), [
		`${saudacao(agora, FUSO_BRASILIA)}, **${escrito(nome, 60)}**! Suas vendas levaram você mais longe!`,
		[...(c.nivel ? [`👑 Seu novo cargo é **${escrito(c.nivel, 60)}**!`] : []), ...(metas ? [`🏅 Você desbloqueou a recompensa de ${metas} em vendas!`] : [])].join('\n'),
		'Toque em **VER PERFIL** para ver sua imagem atualizada.',
	]);
}

export const marcaDoSaque = (id: string, situacao: Decisao) => `Saque ${numeroDo(id)} · ${SITUACOES[situacao].nome}`;
/** O que mudou no saque. A chave Pix nunca vai na DM. */
export function dmDoSaque(s: Pick<Saque, 'guild' | 'id' | 'valor' | 'moeda'>, situacao: Decisao, motivo: string | null): Mensagem {
	const [titulo, ...corpo] = {
		aprovado: ['💸 Sua solicitação de saque foi aprovada!', 'Estamos seguindo com o processamento do pagamento.'],
		pago: ['✅ Seu saque foi pago!', 'Obrigado por fazer parte da **Rei Dos Nitros**!'],
		rejeitado: ['⚠️ Sua solicitação de saque foi rejeitada.', `**Motivo:** ${escrito(motivo ?? 'não informado', 500)}`, 'Consulte o painel de afiliados para mais informações.'],
	}[situacao];
	return montar(s.guild, titulo, marcaDoSaque(s.id, situacao), [`**Valor:** ${valorDo(s)}`, ...corpo], () => linha(botaoLink('PAINEL DE AFILIADOS', PAGINA_DO_AFILIADO, '📊')));
}
