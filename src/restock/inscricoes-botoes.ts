import { ButtonStyle, MessageFlags, type ButtonInteraction, type Client, type StringSelectMenuInteraction } from 'discord.js';
import { buscarFicha, situacaoDoPedido } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { servidorDosPedidos } from '../pedidos/dados';
import { idDoDono } from '../permissoes';
import { servidorPronto } from '../util/discord';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { bom, plural, ruim, segundos } from '../util/texto';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { FLAGS_PAINEL, botao, container, encurtar, linha, lista, opcao, painel, painelConfirmar, separador, texto, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import type { Inscricao } from './dados';
import { ID_LDE } from './ids';
import { POR_PAGINA, buscarInscricao, buscarLista, removerInscricao, verInscricao } from './inscricoes';
import { cru, dmDaInscricao, linhaDoEmail, linhasDaData, linhasDoCliente, nomeDoProduto } from './inscricoes-dm';

/** Os botões da DM de inscrição. Só o dono do bot usa: a mensagem pode ter sido encaminhada. */

const so = (t: string): Painel => painel(container([texto(t)]));
const usuarioDe = (client: Client, id: string | null) => (id ? buscarUsuario(client, id).catch(() => null) : Promise.resolve(null));

/** `id`: a inscrição de onde a pessoa veio; dela sai o produto. */
async function painelLista(client: Client, id: string, pagina: number): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	const r = await buscarLista(x.produto.id, x.produto.opcaoId, Math.max(0, pagina));
	const contas = await Promise.all(r.inscricoes.map((y) => usuarioDe(client, y.pessoa)));
	const nomeDe = (y: Inscricao, k: number) => contas[k]?.displayName ?? y.nome ?? (y.pessoa ? 'Conta do Discord' : 'Sem Discord vinculado');
	const linhas = r.inscricoes.map((y, k) => {
		const conta = contas[k] ? `@${cru(contas[k].username, 40)} · \`${y.pessoa}\`` : y.pessoa ? `\`${y.pessoa}\`` : '⚠️ sem Discord vinculado';
		return `**${(y.posicao ?? r.pagina * POR_PAGINA + k + 1).toLocaleString('pt-BR')}.** ${cru(nomeDe(y, k), 60)}\n-# ${conta} · ${escreverData(y.em, 'comSegundos', FUSO_BRASILIA)}`;
	});
	return painel(
		container([
			texto(`## ${icone('usuarios')} Lista de espera\n**${nomeDoProduto(x.produto)}** · \`${x.produto.id}\`\n-# ${plural(r.total, 'pessoa esperando', 'pessoas esperando')} · horários de Brasília`),
			separador(),
			texto(linhas.join('\n') || 'Ninguém está esperando este produto agora.'),
		]),
		...(r.inscricoes.length ? [linha(lista(ID_LDE.abrir, ...r.inscricoes.map((y, k) => opcao(y.id, encurtar(nomeDe(y, k), 100), { descricao: encurtar(escreverData(y.em, 'comSegundos', FUSO_BRASILIA), 100) }))).setPlaceholder('Abrir um cliente'))] : []),
		linha(
			botao(`${ID_LDE.lista}:${id}:${r.pagina - 1}`, 'Anterior', { desativado: r.pagina <= 0 }),
			botao(`${ID_LDE.lista}:${id}:${r.pagina + 1}`, `Próxima (${r.pagina + 1}/${r.paginas})`, { desativado: r.pagina >= r.paginas - 1 }),
		),
	);
}

async function painelCliente(client: Client, id: string): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	const guild = servidorPronto(client, servidorDosPedidos());
	const u = await usuarioDe(client, x.pessoa);
	const discord: string[] = [];
	const compras: string[] = [];
	if (x.pessoa && guild) {
		const m = await buscarMembro(guild, x.pessoa).catch(() => undefined);
		if (u) discord.push(`**Conta criada em:** <t:${segundos(u.createdTimestamp)}:d>`);
		if (m !== undefined) discord.push(`**No servidor:** ${m ? `sim${m.joinedTimestamp ? `, desde <t:${segundos(m.joinedTimestamp)}:d>` : ''}` : 'não'}`);
		if (integracaoAqui(guild.id)) {
			try {
				const f = await buscarFicha(guild, x.pessoa);
				const quantos = (s: string) => f.pedidos.filter((p) => situacaoDoPedido(p) === s).length;
				compras.push(f.cliente ? `**Compras no site:** ${f.pedidos.length} · ${plural(quantos('entregue'), 'entregue', 'entregues')} · ${quantos('pendente')} sem entrega` : '**Compras no site:** esta conta do Discord não está ligada ao site');
			} catch {
				compras.push('**Compras no site:** o site não respondeu agora');
			}
		}
	}
	return painel(
		container([
			texto([`## ${icone('usuario')} Cliente`, ...linhasDoCliente(x, u), linhaDoEmail(x), ...discord, ...compras].join('\n')),
			separador(),
			texto([`**Produto:** ${nomeDoProduto(x.produto)}`, ...linhasDaData(x.em), `**Situação:** ${x.ativa ? 'esperando o produto' : 'fora da lista'}`, `-# Inscrição \`${x.id}\` · horário de Brasília`].join('\n')),
		]),
		linha(
			botao(`${ID_LDE.lista}:${id}:0`, 'Ver lista de espera', { emoji: icone('usuarios') }),
			botao(`${ID_LDE.remover}:${id}`, 'Remover da lista', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !x.ativa }),
		),
	);
}

async function confirmarRemocao(client: Client, id: string): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	if (!x.ativa) return so(ruim('essa inscrição já saiu da lista'));
	const u = await usuarioDe(client, x.pessoa);
	return painelConfirmar({
		titulo: 'Remover da lista de espera?',
		emoji: icone('lixeira'),
		linhas: [`**Cliente:** ${cru(u?.displayName ?? x.nome ?? 'sem Discord vinculado', 80)}${x.pessoa ? ` (\`${x.pessoa}\`)` : ''}`, `**Produto:** ${nomeDoProduto(x.produto)}`, '', 'A pessoa não será avisada quando este produto voltar. Só esta inscrição sai.'],
		sim: { id: `${ID_LDE.tirar}:${id}`, rotulo: 'Remover', emoji: icone('lixeira') },
		nao: { id: `${ID_LDE.cliente}:${id}` },
	});
}

async function remover(i: ButtonInteraction | StringSelectMenuInteraction, id: string): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	const estava = await removerInscricao(id, { id: i.user.id, nome: i.user.username });
	const guild = servidorPronto(i.client, servidorDosPedidos());
	// Nos registros, só o produto: quem estava esperando não aparece
	if (guild && estava) void registrarEvento(guild, 'restock.ajustes', { por: i.user.id, cor: COR_DO_LOG.atencao, linhas: [['O que mudou', 'removeu uma inscrição da lista de espera'], ['Produto', escrito(x.produto.nome, 200)]] });
	// A DM de onde a inscrição veio passa a mostrar que ela saiu
	const mensagemId = verInscricao(id)?.mensagemId;
	if (mensagemId) {
		const dm = await dmDaInscricao(i.client, x, { fim: '**❌ Removida da lista**' });
		await i.user
			.createDM()
			.then((c) => c.messages.edit(mensagemId, { components: dm.completa.components }))
			.catch(() => undefined);
	}
	return so(estava ? bom('Removi da lista de espera.') : ruim('essa inscrição já não estava na lista'));
}

export async function tratarDm(i: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
	const [prefixo, acao, doBotao = '', pagina = '0'] = i.customId.split(':');
	// O clique na DM abre uma mensagem à parte; dentro dela, a tela troca
	if (i.message.flags.has(MessageFlags.Ephemeral)) await i.deferUpdate();
	else await i.deferReply({ flags: MessageFlags.Ephemeral });
	const responder = async (p: Painel) => void (await i.editReply({ ...p, flags: FLAGS_PAINEL }));
	if ((await idDoDono(i.client)) !== i.user.id) return responder(so(ruim('esse botão é só do dono do bot')));
	const id = i.isStringSelectMenu() ? i.values[0] : doBotao;
	if (id === 'exemplo') return responder(so(`${icone('info')} Esta mensagem é só um teste. Numa inscrição de verdade, este botão funciona.`));
	try {
		switch (`${prefixo}:${acao}`) {
			case ID_LDE.lista:
				return await responder(await painelLista(i.client, id, Number.parseInt(pagina, 10) || 0));
			case ID_LDE.abrir:
			case ID_LDE.cliente:
				return await responder(await painelCliente(i.client, id));
			case ID_LDE.remover:
				return await responder(await confirmarRemocao(i.client, id));
			case ID_LDE.tirar:
				return await responder(await remover(i, id));
		}
	} catch (e) {
		return responder(so(ruim(`não deu certo: ${explicarErro(e)}`)));
	}
}
