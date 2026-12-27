import { ButtonStyle, MessageFlags, type Guild, type MessageCreateOptions } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { caber, segundos } from '../util/texto';
import { botao, container, emCodigo, linha, separador, texto, trecho } from '../util/ui';
import { DIA, lerConfig } from './dados';
import { cargosDosEntregadores } from './equipe';
import type { Fila, Textos } from './fila';
import { SITUACOES, idCurto, linhasDosItens, naFila, valorDe, type Pedido, type Situacao } from './pedidos';

/** O que aparece no canal do pedido: a mensagem principal, com os botões, e os avisos ao cliente. */

const COR: Partial<Record<Situacao, number>> = { problema: COR_DO_LOG.atencao, entregue: COR_DO_LOG.bom, cancelado: COR_DO_LOG.ruim };
const MAX_ITENS = 10;

export const quemComprou = (p: Pick<Pedido, 'pessoa' | 'cliente'>) => (p.pessoa ? `<@${p.pessoa}>` : `**${trecho(p.cliente ?? 'O cliente', 80)}**`);

/** Um texto da equipe com os dados do pedido no lugar de {cliente}, {pedido} e {produto}. */
const preencher = (qual: keyof Textos, p: Pedido) => {
	const dados: Record<string, string> = { cliente: quemComprou(p), pedido: `#${p.id}`, produto: escrito(linhasDosItens(p).join(', '), 200) };
	return (lerConfig(p.fila, p.guild).textos[qual] ?? p.fila.textos[qual]).replace(/\{(cliente|pedido|produto)\}/g, (_, k: string) => dados[k]);
};

/** O texto solto em cima do cartão. Quando o cliente ainda não vê o canal, conta para a equipe por quê. */
function topo(p: Pedido): string {
	if (p.situacao === 'entregue') return `${quemComprou(p)} Este pedido foi entregue.`;
	if (p.situacao === 'cancelado') return `${quemComprou(p)} Este pedido foi cancelado.`;
	if (p.acesso === 'tem') return preencher('topo', p);
	const falta = p.pessoa ? 'não está no servidor. Quando entrar' : 'ainda não conectou o Discord no site. Quando conectar';
	return `${icone('aviso')} ${quemComprou(p)} ${falta}, eu libero este canal e aviso aqui.`;
}

/** O que a equipe precisa que o cliente responda no canal, enquanto o pedido espera (null = nada). */
function perguntas({ fila, itens, situacao }: Pedido): string | null {
	const quais = naFila(situacao) ? (fila.perguntas?.(itens) ?? []) : [];
	if (!quais.length) return null;
	return [
		'### 💬 Responda aqui no canal',
		...(quais.length > 1 ? quais.map((q, k) => `${k + 1}. ${q}`) : quais),
		`-# Nunca pedimos a sua senha.${fila.garantia ? ` A garantia é de ${fila.garantia} dias, contados da entrega.` : ''}`,
	].join('\n');
}

function fim(p: Pedido): string {
	const encerrado = p.encerrado ?? p.mudou;
	const quando = `<t:${segundos(encerrado)}:f>`;
	if (p.situacao === 'entregue') {
		const { garantia } = p.fila;
		return `### ✅ Entrega concluída\n-# Entregue${p.entregador ? ` por <@${p.entregador}>` : ''} em ${quando}.${garantia ? `\n-# A garantia de ${garantia} dias vai até <t:${segundos(encerrado + garantia * DIA)}:D>.` : ''}`;
	}
	if (p.situacao === 'cancelado') return `### ❌ Pedido cancelado\n-# Cancelado em ${quando}.`;
	const linhas = preencher('entrega', p).split('\n').filter((l) => l.trim());
	return `### ${p.fila.emoji} Entrega manual\n${linhas.map((l) => `-# ${l}`).join('\n')}`;
}

/** A mensagem principal do canal, como na referência: o texto solto, o cartão e os botões embaixo dele. */
export function cartaoDoPedido(p: Pedido) {
	const itens = linhasDosItens(p);
	const detalhes = caber(itens.slice(0, MAX_ITENS).map((x) => emCodigo(x, 240)), 2000);
	if (itens.length > detalhes.length) detalhes.push(`-# e mais ${itens.length - detalhes.length}`);
	const valor = valorDe(p);
	const s = SITUACOES[p.situacao];
	const responder = perguntas(p);
	return {
		components: [
			texto(topo(p)),
			container(
				[
					texto(`### ${preencher('titulo', p)}\n-# Pedido:\n-# **#${p.id.replace(/_/g, '\\_')}**`),
					separador(),
					texto([`**Detalhes:**`, ...detalhes, '', ...(valor ? [`**Total:** ${emCodigo(valor, 40)}`] : []), `**Status:** ${s.emoji} ${emCodigo(s.cliente, 100)}`].join('\n')),
					...(responder ? [texto(responder)] : []),
					texto(fim(p)),
					...(p.teste ? [texto(`-# ${icone('teste')} Pedido de teste: não veio do site, não conta nos números e nada disso vai para lá.`)] : []),
				],
				COR[p.situacao] ?? lerConfig(p.fila, p.guild).cor,
			),
			linha(
				...(naFila(p.situacao) ? [botao(`${p.fila.equipe.entregue}:${p.id}`, 'Já foi Entregue', { estilo: ButtonStyle.Success, emoji: icone('reestoque') })] : []),
				botao(`${p.fila.equipe.notificar}:${p.id}`, 'Notificar comprador', { estilo: ButtonStyle.Primary }),
				botao(`${p.fila.equipe.status}:${p.id}`, 'Atualizar status'),
			),
		],
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

const soTexto = (t: string, allowedMentions: MessageCreateOptions['allowedMentions']): MessageCreateOptions => ({ components: [texto(t)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions });
/** Só o cliente deste pedido, e só se ele já vê o canal. */
export const marcaDoCliente = (p: Pedido) => ({ parse: [] as never[], users: p.pessoa && p.acesso === 'tem' ? [p.pessoa] : [] });

/** Marca os entregadores num pedido novo (null = a equipe não quer). */
export function avisoAosEntregadores(f: Fila, guild: Guild): MessageCreateOptions | null {
	const roles = lerConfig(f, guild.id).marcar ? cargosDosEntregadores(f, guild) : [];
	return roles.length ? soTexto(`${icone('sino')} ${roles.map((id) => `<@&${id}>`).join(' ')} Pedido novo na fila.`, { parse: [], roles }) : null;
}

/** O que falta dizer ao cliente: que ele já vê o canal, ou que o pedido foi entregue. */
export const avisoAoCliente = (p: Pedido): MessageCreateOptions => soTexto(preencher(p.dizer === 'entregue' ? 'fim' : 'topo', p), marcaDoCliente(p));

/** A mensagem que a equipe escreveu para o cliente. */
export const notificacao = (p: Pedido, mensagem: string): MessageCreateOptions => ({
	components: [texto(quemComprou(p)), container([texto(`### ${icone('sino')} Mensagem da equipe\n${mensagem}`), separador(), texto(`-# Pedido ${idCurto(p)}`)], COR_DO_LOG.neutro)],
	flags: MessageFlags.IsComponentsV2 as const,
	allowedMentions: marcaDoCliente(p),
});

/** Links de presente e senhas que alguém escreveu no canal não ficam nos registros nem no histórico. */
export const semSegredos = (t: string) =>
	t
		.replace(/((?:discord\.gift|discord(?:app)?\.com\/gifts|promos\.discord\.gg)\/)[\w-]+/gi, '$1••••••')
		.replace(/\b(senha|password|pass|token|c[oó]digo|2fa|backup codes?)(\s*(?:[:=]|é)\s*)\S+/gi, '$1$2••••••');
