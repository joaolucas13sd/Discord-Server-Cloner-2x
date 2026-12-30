import { ButtonStyle, MessageFlags, type Guild, type MessageCreateOptions } from 'discord.js';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { caber, listaCurta, segundos } from '../util/texto';
import { botao, container, emCodigo, encurtar, linha, separador, texto, trecho } from '../util/ui';
import { DIA, lerConfig, perguntasDaFila } from './dados';
import { todosOsEntregadores } from './equipe';
import type { Fila, Textos } from './fila';
import { conviteDe, quantosImpulsos } from './quadro';
import { SITUACOES, idCurto, linhasDosItens, naFila, outrosDaCompra, valorDe, type Pedido, type Situacao } from './pedidos';

/** O que aparece no canal do pedido: a mensagem principal, com os botões, e os avisos ao cliente. */

const COR: Partial<Record<Situacao, number>> = { problema: COR_DO_LOG.atencao, entregue: COR_DO_LOG.bom, cancelado: COR_DO_LOG.ruim };
const MAX_ITENS = 10;
/** O Discord aceita 4.000 letras por mensagem: a lista dos itens fica com o que sobrar, até a metade. */
const MAX_LETRAS = 3900, MAX_LISTA = 2000;

export const quemComprou = (p: Pick<Pedido, 'pessoa' | 'cliente'>) => (p.pessoa ? `<@${p.pessoa}>` : `**${escrito(p.cliente ?? 'O cliente', 80)}**`);

/** Os dados do pedido que entram nos textos da equipe, no lugar de {cliente}, {pedido} e {produto}. */
const dadosDo = (p: Pedido) => ({ cliente: quemComprou(p), pedido: `#${p.id}`, produto: escrito(linhasDosItens(p).join(', '), 200) });
const trocar = (t: string, dados: Record<string, string>) => t.replace(new RegExp(`\\{(${Object.keys(dados).join('|')})\\}`, 'g'), (_, k: string) => dados[k]);
const preencher = (qual: keyof Textos, p: Pedido) => trocar(lerConfig(p.fila, p.guild).textos[qual] ?? p.fila.textos[qual], dadosDo(p));

/** O texto solto em cima do cartão. Quando o cliente ainda não vê o canal, conta para a equipe por quê. */
function topo(p: Pedido): string {
	if (p.situacao === 'entregue') return `${quemComprou(p)} Este pedido foi entregue.`;
	if (p.situacao === 'cancelado') return `${quemComprou(p)} Este pedido foi cancelado.`;
	if (p.presente && !p.transferido) {
		const sem = p.acesso === 'tem' ? '' : `\n-# ${icone('aviso')} ${p.pessoa ? 'O presenteador não está no servidor' : 'O presenteador não conectou o Discord no site'}: alguém da administração pode identificar por ele.`;
		return `${quemComprou(p)} Diga quem recebeu este presente, no botão **IDENTIFICAR PRESENTEADO**.${sem}`;
	}
	if (p.acesso === 'tem') return preencher('topo', p);
	if (p.presente) return `${icone('aviso')} ${quemComprou(p)} não está no servidor. Quando voltar, eu libero este canal e aviso aqui.`;
	const falta = p.pessoa ? 'não está no servidor. Quando entrar' : 'ainda não conectou o Discord no site. Quando conectar';
	return `${icone('aviso')} ${quemComprou(p)} ${falta}, eu libero este canal e aviso aqui.`;
}

/** O servidor que recebe os impulsos, nas filas que entregam num. */
const doServidor = (p: Pedido): string[] => (p.fila.servidor ? [`🚀 **Quantidade:** ${quantosImpulsos(p)}`, `🔗 **Servidor:** ${conviteDe(p)}`] : []);

/** O que a equipe precisa que o cliente responda no canal, enquanto o pedido espera (null = esta fila não pergunta nada). */
function perguntas(p: Pedido): string | null {
	const { perguntas: padrao, garantia } = p.fila;
	const textos = perguntasDaFila(p.fila, p.guild);
	// Num presente, quem responde é quem recebeu
	if (!padrao || !textos || !naFila(p.situacao) || (p.presente && !p.transferido)) return null;
	// Quem entrega num servidor só precisa do convite
	const falta = p.fila.servidor ? !p.servidor : p.itens.some((x) => !x.decoracao);
	const semNome = p.itens.filter((x) => !x.decoracao);
	const itens = semNome.length ? semNome : p.itens;
	const quantas = itens.reduce((n, x) => n + x.quantidade, 0);
	const faixas = new Set(itens.flatMap((x) => x.opcao ?? []));
	const faixa = listaCurta([...(faixas.size ? faixas : new Set(itens.map((x) => x.produto)))].map((x) => emCodigo(x, 40)), 3);
	const dados = { ...dadosDo(p), faixa, quantidade: String(p.impulsos ?? quantas) };
	const escolha = textos.escolha === padrao.textos.escolha ? padrao.escolha(quantas, faixas.size) : textos.escolha;
	const quais = caber([...(falta ? [escolha] : []), ...textos.outras.split('\n').filter((q) => !p.presente || !/\bpresente\b/i.test(q))].filter(Boolean).map((q) => encurtar(trocar(q, dados), 500)), 1200);
	return [
		...(quais.length && textos.titulo ? [`### ${encurtar(trocar(textos.titulo, dados), 200)}`] : []),
		...(quais.length > 1 ? quais.map((q, k) => `${k + 1}. ${q}`) : quais),
		`-# Nunca pedimos a sua senha.${garantia ? ` A garantia é de ${garantia} dias, contados da entrega.` : ''}`,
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

/** Só o presenteador (ou quem cuida da fila) usa: src/filas/cliques.ts confere. */
export const botaoDoPresente = (p: Pedido) => botao(`${p.fila.equipe.presente}:${p.id}`, 'IDENTIFICAR PRESENTEADO', { estilo: ButtonStyle.Primary, emoji: '🎁' });

const osBotoes = (p: Pedido) =>
	linha(
		...(naFila(p.situacao) ? [botao(`${p.fila.equipe.entregue}:${p.id}`, 'Já foi Entregue', { estilo: ButtonStyle.Success, emoji: icone('reestoque') })] : []),
		botao(`${p.fila.equipe.notificar}:${p.id}`, 'Notificar comprador', { estilo: ButtonStyle.Primary }),
		botao(`${p.fila.equipe.status}:${p.id}`, 'Atualizar status'),
	);
const doTeste = (p: Pedido) => (p.teste ? [`-# ${icone('teste')} Pedido de teste: não veio do site, não conta nos números e nada disso vai para lá.`] : []);

/** O cartão de um presente: quem comprou, quem recebeu e, enquanto ninguém disse quem é, o botão. O valor fica com a equipe: o presenteado vê este canal. */
function cartaoDoPresente(p: Pedido) {
	const s = SITUACOES[p.situacao];
	const responder = perguntas(p);
	const falta = !p.transferido && naFila(p.situacao);
	const outros = outrosDaCompra(p);
	const itens = linhasDosItens(p);
	const pessoa = (id: string | null, nome: string | null) => (id ? `<@${id}>${nome ? ` (${trecho(nome, 40)})` : ''}` : nome ? trecho(nome, 60) : null);
	const dados = [
		`📦 **Produto:** ${caber(itens.slice(0, MAX_ITENS).map((x) => emCodigo(x, 200)), 1000).join(', ')}`,
		...doServidor(p),
		`🆔 **Pedido:** ${emCodigo(`#${p.compra ?? p.id}`, 80)}`,
		`🎁 **Presenteador:** ${pessoa(p.presenteador, p.presenteadorNome) ?? 'não informado'}`,
		`👤 **Presenteado:** ${pessoa(p.presenteado, p.presenteadoNome) ?? 'Ainda não identificado.'}`,
		...(p.presenteado ? [`🪪 **Discord ID:** ${emCodigo(p.presenteado, 30)}`] : []),
		`📅 **Data da compra:** <t:${segundos(p.aprovado)}:f>`,
		`${s.emoji} **Status:** ${emCodigo(s.cliente, 100)}`,
	];
	const embaixo = [
		...(p.transferido ? ['🟢 **Presenteado identificado com sucesso!**'] : falta ? ['Para continuar com a entrega, precisamos identificar quem recebeu este presente.'] : []),
		...(outros ? [`-# ${icone('info')} Esta compra tem mais ${outros === 1 ? 'um pedido' : `${outros} pedidos`} na fila: cada presente tem o próprio canal.`] : []),
		...(responder ? [responder] : []),
		...(falta ? [] : [fim(p)]),
		...doTeste(p),
	];
	return {
		components: [texto(topo(p)), container([texto('### 🎁 ENTREGA DE PRESENTE'), separador(), texto(dados.join('\n')), separador(), ...embaixo.map((t) => texto(t)), ...(falta ? [linha(botaoDoPresente(p))] : [])], COR[p.situacao] ?? lerConfig(p.fila, p.guild).cor), osBotoes(p)],
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

/** A mensagem principal do canal, como na referência: o texto solto, o cartão e os botões embaixo dele. */
export function cartaoDoPedido(p: Pedido) {
	if (p.presente) return cartaoDoPresente(p);
	const emCima = topo(p);
	const titulo = `### ${preencher('titulo', p)}\n-# Pedido:\n-# **#${p.id.replace(/_/g, '\\_')}**`;
	const valor = valorDe(p);
	const s = SITUACOES[p.situacao];
	const daCompra = p.fila.servidor ? [...doServidor(p), ...(p.cliente ? [`👤 **Cliente:** ${escrito(p.cliente, 80)}`] : []), `📅 **Data:** <t:${segundos(p.aprovado)}:f>`] : [];
	const resumo = [...(daCompra.length ? ['', ...daCompra] : []), '', ...(valor ? [`**Total:** ${emCodigo(valor, 40)}`] : []), `**Status:** ${s.emoji} ${emCodigo(s.cliente, 100)}`];
	const responder = perguntas(p);
	const embaixo = [
		...(responder ? [responder] : []),
		fim(p),
		...doTeste(p),
	];
	const itens = linhasDosItens(p);
	const sobram = MAX_LETRAS - [emCima, titulo, ...resumo, ...embaixo].join('\n').length;
	const detalhes = caber(itens.slice(0, MAX_ITENS).map((x) => emCodigo(x, 240)), Math.min(MAX_LISTA, sobram));
	if (itens.length > detalhes.length) detalhes.push(`-# e mais ${itens.length - detalhes.length}`);
	return {
		components: [
			texto(emCima),
			container([texto(titulo), separador(), texto(['**Detalhes:**', ...detalhes, ...resumo].join('\n')), ...embaixo.map((t) => texto(t))], COR[p.situacao] ?? lerConfig(p.fila, p.guild).cor),
			osBotoes(p),
		],
		flags: MessageFlags.IsComponentsV2 as const,
	};
}

const soTexto = (t: string, allowedMentions: MessageCreateOptions['allowedMentions']): MessageCreateOptions => ({ components: [texto(t)], flags: MessageFlags.IsComponentsV2 as const, allowedMentions });
/** Só o cliente deste pedido, e só se ele já vê o canal. */
export const marcaDoCliente = (p: Pedido) => ({ parse: [] as never[], users: p.pessoa && p.acesso === 'tem' ? [p.pessoa] : [] });

/** Marca os entregadores num pedido novo (null = a equipe não quer). */
export function avisoAosEntregadores(f: Fila, guild: Guild): MessageCreateOptions | null {
	const roles = lerConfig(f, guild.id).marcar ? todosOsEntregadores(f, guild) : [];
	return roles.length ? soTexto(`${icone('sino')} ${roles.map((id) => `<@&${id}>`).join(' ')} Pedido novo na fila.`, { parse: [], roles }) : null;
}

/** O que falta dizer ao cliente: que ele já vê o canal, ou que o pedido foi entregue. */
export const avisoAoCliente = (p: Pedido): MessageCreateOptions => soTexto(p.dizer === 'entregue' ? preencher('fim', p) : topo(p), marcaDoCliente(p));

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
