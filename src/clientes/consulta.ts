import type { ChatInputCommandInteraction, GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { ICONE_DA_SITUACAO, NOME_DA_SITUACAO } from '../identificacao/cartao';
import { emailCadastrado, lerConfig, podeConsultar, verAndamento } from '../identificacao/dados';
import { ID_IDT } from '../identificacao/ids';
import { nomeDoPagamento, preco } from '../identificacao/pedido';
import { mascararEmail } from '../identificacao/verificacao';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { problema as semBancoDeNiveis } from '../niveis/banco';
import { reais, verCliente } from '../niveis/clientes';
import { lerConfig as lerNiveis, nivelDe } from '../niveis/dados';
import { ID_NIV } from '../niveis/ids';
import { painelDoCliente as painelDoNivel } from '../niveis/painel';
import { faltaParaConsultar } from '../niveis/site';
import { ehAdminDoBot, painelSemPermissao, podeUsar } from '../permissoes';
import { acharOpcao, acharPainel, ticketDoCanal, verTickets, type DadosTickets } from '../tickets/dados';
import { escreverData } from '../util/tempo';
import { caber, listaCurta, plural, ruim, segundos } from '../util/texto';
import { COR_ATENCAO, FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, container, encurtar, linha, lista, opcao, painel, separador, texto, trecho, type Interacao, type Painel } from '../util/ui';
import { ErroDoSite, ID_VALIDO, buscarFicha, situacaoDoPedido, type Ficha, type PedidoDoSite, type Situacao } from './api';
import { integracaoAqui } from './dados';
import { ID_CLI } from './ids';

/**
 * O cliente e as compras dele no site, só para a equipe e só para quem pediu ver: no ticket, em "Consultar (equipe)",
 * e em qualquer canal, com /cliente. O e-mail inteiro aparece só para administradores.
 */

const POR_PAGINA = 6;

/** Quem consulta qualquer cliente: quem configura o Sistema de Compras e os cargos escolhidos nele. */
const consultaQualquer = (m: GuildMember) => podeUsar(m, 'identificacao') || lerConfig(m.guild.id).cargos.some((id) => m.roles.cache.has(id));
/** Quem atende um ticket consulta só quem abriu ele. */
export function podeVer(m: GuildMember, discordId: string, canalId: string | null): boolean {
	if (consultaQualquer(m)) return true;
	const t = canalId ? ticketDoCanal(m.guild.id, canalId) : undefined;
	if (!t || t.donoId !== discordId) return false;
	const d = verTickets(m.guild.id) as DadosTickets | undefined;
	return podeConsultar(m, acharOpcao(d && acharPainel(d, t.painelId), t.opcaoId));
}

const linhaDoPedido = (p: PedidoDoSite) => {
	const s = situacaoDoPedido(p);
	const nomes = listaCurta(p.itens.map((i) => `${trecho(i.nome, 60)}${i.quantidade > 1 ? ` (${i.quantidade})` : ''}`), 3);
	return `${icone(ICONE_DA_SITUACAO[s])} **${p.numero ? `#${trecho(p.numero, 30)}` : `\`${p.id}\``}** · ${nomes}\n-# ${escreverData(p.criadoEm)} · ${preco(p.total)} · ${trecho(nomeDoPagamento(p.pagamento), 40)} · ${NOME_DA_SITUACAO[s]}${s === 'entregue' && p.entregueEm ? ` em ${escreverData(p.entregueEm)}` : ''}${p.numero ? ` · \`${p.id}\`` : ''}`;
};

/** O nível de cliente, com o que li por último no site. */
function linhaDoNivel(m: GuildMember, discordId: string): string[] {
	const c = semBancoDeNiveis() ? undefined : verCliente(m.guild.id, discordId);
	if (!c?.lido || !c.vinculado) return [];
	return [`${icone('diamante')} **Nível:** ${trecho(nivelDe(lerNiveis(m.guild.id).niveis, c.total)?.nome ?? 'nenhum ainda', 60)} · ${reais(c.total, c.moeda)} gastos${c.problema ? ` · ${icone('aviso')} ${trecho(c.problema, 120)}` : ''}`];
}

function resumo(m: GuildMember, f: Ficha, discordId: string): string[] {
	const c = f.cliente!;
	const quantos = (s: Situacao) => f.pedidos.filter((p) => situacaoDoPedido(p) === s).length;
	const produtos = [...new Set(f.pedidos.flatMap((p) => p.itens.map((i) => i.nome)))].map((n) => trecho(n, 50));
	const email = !c.email ? 'o site não informou' : ehAdminDoBot(m) ? `\`${c.email.replace(/`/g, '')}\`` : `${mascararEmail(c.email)} (inteiro só para administradores)`;
	return [
		`${icone('usuario')} **Discord:** <@${discordId}> (\`${discordId}\`)`,
		`${icone('verificado')} **Nome:** ${c.nome ? trecho(c.nome, 80) : 'o site não informou'}`,
		`${icone('email')} **E-mail:** ${email}`,
		...(c.conectadoEm ? [`${icone('link')} **Conta conectada em:** <t:${segundos(c.conectadoEm)}:d>`] : []),
		`${icone('pedido')} **Pedidos:** ${f.pedidos.length} · ${quantos('pendente')} sem entrega · ${plural(quantos('entregue'), 'entregue', 'entregues')} · ${quantos('cancelado')} cancelados ou reembolsados`,
		...linhaDoNivel(m, discordId),
		...(produtos.length ? [`${icone('pacote')} **Produtos:** ${encurtar(listaCurta(produtos, 6), 400)}`] : []),
	];
}

/** `canalId`: o ticket de onde a equipe consulta (dá para usar uma compra nele). Só para quem já pode ver. */
export async function painelDoCliente(m: GuildMember, discordId: string, o: { canalId?: string | null; pagina?: number; fresco?: boolean } = {}): Promise<Painel> {
	const { guild } = m;
	const t = o.canalId ? ticketDoCanal(guild.id, o.canalId) : undefined;
	const noTicket = t?.donoId === discordId;
	const titulo = `## ${icone('usuario')} Cliente no site`;
	const deNovo = botao(`${ID_CLI.atualizar}:${discordId}`, 'Atualizar', { emoji: icone('repetir') });
	const porId = noTicket ? [botao(ID_IDT.porId, 'Procurar pelo ID do pedido', { emoji: icone('pedido') })] : [];
	let f: Ficha;
	try {
		f = await buscarFicha(guild, discordId, { fresco: o.fresco });
	} catch (e) {
		const motivo = e instanceof ErroDoSite ? e.message : 'erro inesperado';
		return painel(container([texto(`${titulo}\n<@${discordId}> (\`${discordId}\`)\n${ruim(`não consegui consultar o site: ${motivo}`)}\n-# O atendimento continua normalmente.`)], COR_ATENCAO), linha(deNovo, ...porId));
	}
	if (o.pagina === undefined || o.fresco) void registrarEvento(guild, 'clientes.consulta', { por: m.id, linhas: [['Cliente', `<@${discordId}> (\`${discordId}\`)`], ['Resultado', f.cliente ? plural(f.pedidos.length, 'pedido', 'pedidos') : 'sem conta ligada'], ...(noTicket ? [['Ticket', `<#${o.canalId}>`] as [string, string]] : [])] });
	if (!f.cliente) {
		const email = emailCadastrado(guild.id, discordId);
		return painel(
			container([texto([titulo, `<@${discordId}> (\`${discordId}\`)`, `${icone('sem_link')} Este Discord não está ligado a nenhuma conta do site.`, ...(email ? [`${icone('email')} **E-mail confirmado num ticket:** ${mascararEmail(email)}`] : []), '-# O cliente liga em **Conectar Discord**, no cartão do ticket.'].join('\n'))], COR_DO_LOG.atencao),
			linha(deNovo, ...porId),
		);
	}
	const paginas = Math.max(1, Math.ceil(f.pedidos.length / POR_PAGINA));
	const pagina = Math.min(Math.max(0, o.pagina ?? 0), paginas - 1);
	const aqui = f.pedidos.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
	const escolhida = noTicket ? verAndamento(guild.id, o.canalId!)?.escolhida : null;
	const usaveis = noTicket ? aqui.flatMap((p) => p.itens.map((i, n) => opcao(`${p.id}|${n}`, encurtar(i.nome, 100), { emoji: icone('pacote'), descricao: encurtar(`${p.numero ? `#${p.numero}` : p.id} · ${escreverData(p.criadoEm)} · ${NOME_DA_SITUACAO[situacaoDoPedido(p)]}`, 100) }))).slice(0, 25) : [];
	return painel(
		container([
			texto([titulo, '-# Só você vê esta mensagem.', ...(f.velha ? [ruim('o site não respondeu agora: isto é da última consulta')] : []), ...resumo(m, f, discordId)].join('\n')),
			...(escolhida ? [separador(), texto(`${icone('ticket')} **Compra deste ticket:** ${trecho(escolhida.nome, 100)} · ${escolhida.numero ? `#${trecho(escolhida.numero, 30)}` : `\`${escolhida.pedido}\``}`)] : []),
			separador(),
			texto(aqui.length ? ['### Histórico de pedidos', ...caber(aqui.map(linhaDoPedido), 2200)].join('\n') : 'Nenhum pedido nesta conta.'),
			texto(`-# Consultado <t:${segundos(f.em)}:R>.`),
		]),
		...(usaveis.length ? [linha(lista(ID_IDT.usar, ...usaveis).setPlaceholder('Usar uma compra neste ticket'))] : []),
		linha(
			...(paginas > 1
				? [
						botao(`${ID_CLI.pagina}:${discordId}:${pagina - 1}`, 'Mais novos', { emoji: icone('voltar'), desativado: pagina === 0 }),
						botao(`${ID_CLI.pagina}:${discordId}:${pagina + 1}`, `Mais antigos (${pagina + 1} de ${paginas})`, { emoji: icone('seta_direita'), desativado: pagina >= paginas - 1 }),
					]
				: []),
			deNovo,
			...porId,
			...(podeUsar(m, 'niveis') && !semBancoDeNiveis() ? [botao(`${ID_NIV.cliente}:${discordId}`, 'Nível e cargo', { emoji: icone('diamante') })] : []),
		),
	);
}

// ---------- /cliente consultar (src/niveis/comandos.ts) ----------

/** Além da função, valem os cargos do Sistema de Compras. */
export async function consultar(i: ChatInputCommandInteraction<'cached'>) {
	const dizer = (t: string) => i.reply({ ...painel(container([texto(t)])), flags: FLAGS_PAINEL_NOVO });
	if (!consultaQualquer(i.member)) return i.reply({ ...painelSemPermissao('identificacao'), flags: FLAGS_PAINEL_NOVO });
	const comNiveis = podeUsar(i.member, 'niveis') && !semBancoDeNiveis() && !faltaParaConsultar(i.guildId);
	if (!integracaoAqui(i.guildId) && !comNiveis) return dizer(ruim('a integração com o site está desligada neste servidor. Ligue em **/painel → Configurações → Rei dos Nitros**'));
	const discordId = i.options.getUser('pessoa')?.id ?? i.options.getString('id')?.trim() ?? '';
	if (!discordId) return dizer(ruim('escolha a pessoa ou escreva o Discord ID dela'));
	if (!ID_VALIDO.test(discordId)) return dizer(ruim('esse Discord ID não parece certo: são só números, de 17 a 20'));
	await i.deferReply({ flags: FLAGS_PAINEL_NOVO });
	// Sem a API de clientes, ainda dá para mostrar o nível
	return i.editReply({ ...(integracaoAqui(i.guildId) ? await painelDoCliente(i.member, discordId, { canalId: i.channelId }) : await painelDoNivel(i.guild, discordId)), flags: FLAGS_PAINEL });
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('cli:') || i.isModalSubmit()) return false;
	const [, acao, discordId = '', pagina] = i.customId.split(':');
	if (!integracaoAqui(i.guildId) || !ID_VALIDO.test(discordId) || !podeVer(i.member, discordId, i.channelId)) {
		await i.reply({ ...painelSemPermissao('identificacao'), flags: FLAGS_PAINEL_NOVO });
		return true;
	}
	await i.deferUpdate();
	await i.editReply(await painelDoCliente(i.member, discordId, { canalId: i.channelId, ...(acao === 'pag' ? { pagina: Number(pagina) || 0 } : { fresco: true }) }));
	return true;
}
