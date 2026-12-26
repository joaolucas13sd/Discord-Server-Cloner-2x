import { ButtonStyle, MessageFlags, type Guild, type MessageCreateOptions } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { segundos } from '../util/texto';
import { botao, container, emCodigo, linha, separador, texto, trecho } from '../util/ui';
import { COR_PADRAO, TEXTOS, lerConfig, type Textos } from './dados';
import { cargosDosEntregadores } from './equipe';
import { ID_NTR } from './ids';
import { SITUACOES, idCurto, linhasDosItens, naFila, valorDe, type PedidoNitro, type Situacao } from './pedidos';

/** O que aparece no canal do pedido: a mensagem principal, com os botões, e os avisos ao cliente. */

const COR: Partial<Record<Situacao, number>> = { problema: COR_DO_LOG.atencao, entregue: COR_DO_LOG.bom, cancelado: COR_DO_LOG.ruim };
const MAX_ITENS = 10;

export const quemComprou = (p: Pick<PedidoNitro, 'pessoa' | 'cliente'>) => (p.pessoa ? `<@${p.pessoa}>` : `**${trecho(p.cliente ?? 'O cliente', 80)}**`);

/** Um texto da equipe com os dados do pedido no lugar de {cliente}, {pedido} e {produto}. */
const preencher = (guildId: string, qual: keyof Textos, p: PedidoNitro) => {
	const dados: Record<string, string> = { cliente: quemComprou(p), pedido: `#${p.id}`, produto: escrito(linhasDosItens(p).join(', '), 200) };
	return (lerConfig(guildId).textos[qual] ?? TEXTOS[qual]).replace(/\{(cliente|pedido|produto)\}/g, (_, k: string) => dados[k]);
};

/** O texto solto em cima do cartão. Quando o cliente ainda não vê o canal, conta para a equipe por quê. */
function topo(guildId: string, p: PedidoNitro): string {
	if (p.situacao === 'entregue') return `${quemComprou(p)} Este pedido foi entregue.`;
	if (p.situacao === 'cancelado') return `${quemComprou(p)} Este pedido foi cancelado.`;
	if (p.acesso === 'tem') return preencher(guildId, 'topo', p);
	const falta = p.pessoa ? 'não está no servidor. Quando entrar' : 'ainda não conectou o Discord no site. Quando conectar';
	return `${icone('aviso')} ${quemComprou(p)} ${falta}, eu libero este canal e aviso aqui.`;
}

function fim(guildId: string, p: PedidoNitro): string {
	const quando = `<t:${segundos(p.encerrado ?? p.mudou)}:f>`;
	if (p.situacao === 'entregue') return `### ✅ Entrega concluída\n-# Entregue${p.entregador ? ` por <@${p.entregador}>` : ''} em ${quando}.`;
	if (p.situacao === 'cancelado') return `### ❌ Pedido cancelado\n-# Cancelado em ${quando}.`;
	const linhas = preencher(guildId, 'entrega', p).split('\n').filter((l) => l.trim());
	return `### 🚚 Entrega manual\n${linhas.map((l) => `-# ${l}`).join('\n')}`;
}

/** A mensagem principal do canal, como na referência: o texto solto, o cartão e os botões embaixo dele. */
export function cartaoDoPedido(guildId: string, p: PedidoNitro) {
	const itens = linhasDosItens(p);
	const detalhes = itens.slice(0, MAX_ITENS).map((x) => emCodigo(x, 200));
	if (itens.length > MAX_ITENS) detalhes.push(`-# e mais ${itens.length - MAX_ITENS}`);
	const valor = valorDe(p);
	const s = SITUACOES[p.situacao];
	return {
		components: [
			texto(topo(guildId, p)),
			container(
				[
					texto(`### ${preencher(guildId, 'titulo', p)}\n-# Pedido:\n-# **#${p.id.replace(/_/g, '\\_')}**`),
					separador(),
					texto([`**Detalhes:**`, ...detalhes, '', ...(valor ? [`**Total:** ${emCodigo(valor, 40)}`] : []), `**Status:** ${s.emoji} ${emCodigo(s.cliente, 100)}`].join('\n')),
					texto(fim(guildId, p)),
					...(p.teste ? [texto(`-# ${icone('teste')} Pedido de teste: não veio do site, não conta nos números e nada disso vai para lá.`)] : []),
				],
				COR[p.situacao] ?? lerConfig(guildId).cor ?? COR_PADRAO,
			),
			linha(
				...(naFila(p.situacao) ? [botao(`${ID_NTR.entregue}:${p.id}`, 'Já foi Entregue', { estilo: ButtonStyle.Success, emoji: icone('reestoque') })] : []),
				botao(`${ID_NTR.notificar}:${p.id}`, 'Notificar comprador', { estilo: ButtonStyle.Primary }),
				botao(`${ID_NTR.status}:${p.id}`, 'Atualizar status'),
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

const soTexto = (t: string, allowedMentions: MessageCreateOptions['allowedMentions']): MessageCreateOptions => ({ components: [texto(t)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions });
/** Só o cliente deste pedido, e só se ele já vê o canal. */
export const marcaDoCliente = (p: PedidoNitro) => ({ parse: [] as never[], users: p.pessoa && p.acesso === 'tem' ? [p.pessoa] : [] });

/** Marca os entregadores num pedido novo (null = a equipe não quer). */
export function avisoAosEntregadores(guild: Guild): MessageCreateOptions | null {
	const roles = lerConfig(guild.id).marcar ? cargosDosEntregadores(guild) : [];
	return roles.length ? soTexto(`${icone('sino')} ${roles.map((id) => `<@&${id}>`).join(' ')} Pedido novo na fila.`, { parse: [], roles }) : null;
}

/** O que falta dizer ao cliente: que ele já vê o canal, ou que o pedido foi entregue. */
export const avisoAoCliente = (guildId: string, p: PedidoNitro): MessageCreateOptions => soTexto(preencher(guildId, p.dizer === 'entregue' ? 'fim' : 'topo', p), marcaDoCliente(p));

/** A mensagem que a equipe escreveu para o cliente. */
export const notificacao = (p: PedidoNitro, mensagem: string): MessageCreateOptions => ({
	components: [texto(quemComprou(p)), container([texto(`### ${icone('sino')} Mensagem da equipe\n${mensagem}`), separador(), texto(`-# Pedido ${idCurto(p.id)}`)], COR_DO_LOG.neutro)],
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: marcaDoCliente(p),
});

/** Links de presente e senhas que alguém escreveu no canal não ficam nos registros nem no histórico. */
export const semSegredos = (t: string) =>
	t
		.replace(/((?:discord\.gift|discord(?:app)?\.com\/gifts|promos\.discord\.gg)\/)[\w-]+/gi, '$1••••••')
		.replace(/\b(senha|password|pass|token|c[oó]digo|2fa|backup codes?)(\s*(?:[:=]|é)\s*)\S+/gi, '$1$2••••••');
