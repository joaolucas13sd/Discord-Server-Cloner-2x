import { ButtonStyle, MessageFlags, type Client, type Guild } from 'discord.js';
import { buscarFicha, situacaoDoPedido } from '../clientes/api';
import { integracaoAqui } from '../clientes/dados';
import { icone } from '../emojis';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { recebeAqui } from '../pedidos/dados';
import { ehAdminDoBot } from '../permissoes';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { bom, plural, ruim, segundos } from '../util/texto';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { FLAGS_PAINEL, botao, container, encurtar, linha, lista, opcao, painel, painelConfirmar, separador, texto, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import type { Inscricao } from './dados';
import { ID_LDE } from './ids';
import { POR_PAGINA, atualizarNoCanal, buscarInscricao, buscarLista, removerInscricao, responderChamada } from './inscricoes';
import { verChamada, verInscricao } from './inscricoes-dados';
import { botaoDoWhatsapp, cru, linhaDoEmail, linhasDaData, linhasDoCliente, linhasDoWhatsapp, nomeDoProduto, numeroDe } from './inscricoes-mensagem';
import type { SituacaoNoWhatsapp } from './whatsapp';

/** Os botões do aviso de inscrição. Só administradores do bot usam, e a resposta só aparece para quem clicou. */

const so = (t: string): Painel => painel(container([texto(t)]));
const usuarioDe = (client: Client, id: string | null) => (id ? buscarUsuario(client, id).catch(() => null) : Promise.resolve(null));

/** `id`: a inscrição de onde a pessoa veio; dela sai o produto. */
async function painelLista(client: Client, id: string, pagina: number): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	const r = await buscarLista(x.produto.id, x.produto.opcaoId, Math.max(0, pagina));
	const contas = await Promise.all(r.inscricoes.map((y) => usuarioDe(client, y.pessoa)));
	const nomeDe = (y: Inscricao, k: number) => contas[k]?.displayName ?? y.nome ?? (y.whatsapp ? 'Pelo WhatsApp' : y.pessoa ? 'Conta do Discord' : 'Sem Discord vinculado');
	const linhas = r.inscricoes.map((y, k) => {
		const conta = contas[k] ? `@${cru(contas[k].username, 40)} · \`${y.pessoa}\`` : y.pessoa ? `\`${y.pessoa}\`` : y.whatsapp ? `📱 ${numeroDe(y) ?? 'número não informado'}${y.whatsapp.autorizado ? '' : ' (sem autorização)'}` : '⚠️ sem Discord vinculado';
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

const NO_WHATSAPP: Record<SituacaoNoWhatsapp, string> = { esperando: 'esperando o produto', avisar: 'o produto voltou: falta a equipe chamar', avisado: 'avisado pelo WhatsApp', falhou: 'não deu para avisar pelo WhatsApp', cancelada: 'fora da lista' };
function situacaoDe({ ativa, whatsapp }: Inscricao): string {
	const s = whatsapp?.situacao;
	if (!s || (!ativa && (s === 'esperando' || s === 'avisar'))) return ativa ? 'esperando o produto' : 'fora da lista';
	return NO_WHATSAPP[s];
}

async function painelCliente(guild: Guild, id: string): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	const u = await usuarioDe(guild.client, x.pessoa);
	const discord: string[] = [];
	const compras: string[] = [];
	if (x.pessoa) {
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
			texto([`## ${icone('usuario')} Cliente`, ...linhasDoCliente(x, u), ...linhaDoEmail(x, true), ...linhasDoWhatsapp(x), ...discord, ...compras].join('\n')),
			separador(),
			texto([`**Produto:** ${nomeDoProduto(x.produto)}`, ...linhasDaData(x.em), `**Situação:** ${situacaoDe(x)}`, `-# Inscrição \`${x.id}\` · horário de Brasília`].join('\n')),
		]),
		linha(
			...botaoDoWhatsapp(x),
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
		linhas: [`**Cliente:** ${cru(u?.displayName ?? x.nome ?? (x.whatsapp ? `WhatsApp ${numeroDe(x) ?? ''}` : 'sem Discord vinculado'), 80)}${x.pessoa ? ` (\`${x.pessoa}\`)` : ''}`, `**Produto:** ${nomeDoProduto(x.produto)}`, '', 'A pessoa não será avisada quando este produto voltar. Só esta inscrição sai.'],
		sim: { id: `${ID_LDE.tirar}:${id}`, rotulo: 'Remover', emoji: icone('lixeira') },
		nao: { id: `${ID_LDE.cliente}:${id}` },
	});
}

async function remover(i: Interacao, id: string): Promise<Painel> {
	const x = await buscarInscricao(id);
	if (!x) return so(ruim('essa inscrição não existe mais'));
	const estava = await removerInscricao(id, { id: i.user.id, nome: i.user.username });
	// Nos registros, só o produto: quem estava esperando não aparece
	if (estava) void registrarEvento(i.guild, 'restock.ajustes', { por: i.user.id, cor: COR_DO_LOG.atencao, linhas: [['O que mudou', 'removeu uma inscrição da lista de espera'], ['Produto', escrito(x.produto.nome, 200)]] });
	// O aviso de onde a inscrição veio passa a mostrar que ela saiu
	await atualizarNoCanal(i.guild);
	return so(estava ? bom('Removi da lista de espera.') : ruim('essa inscrição já não estava na lista'));
}

const RESPOSTAS = { esgotado: 'Esgotou de novo. A pessoa voltou a esperar.', encerrada: 'Esta inscrição já foi encerrada.', nao_encontrada: 'Inscrição não encontrada.' } as const;
async function resolverChamada(i: Interacao, id: string, ok: boolean): Promise<Painel> {
	const r = await responderChamada(id, ok, { id: i.user.id, nome: i.user.username });
	const produto = verInscricao(verChamada(id)?.inscricao ?? '')?.produto.nome;
	// Nos registros, só o produto: nem o número nem quem é
	if (r === 'ok') void registrarEvento(i.guild, 'restock.ajustes', { por: i.user.id, linhas: [['O que mudou', ok ? 'avisou um cliente da lista de espera no WhatsApp' : 'marcou um número da lista de espera como sem WhatsApp'], ['Produto', produto ? escrito(produto, 200) : null]] });
	await atualizarNoCanal(i.guild);
	return so(r !== 'ok' ? ruim(RESPOSTAS[r]) : bom(ok ? 'Marquei como avisado.' : 'Marquei como número sem WhatsApp.'));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('lde:')) return false;
	const [prefixo, acao, doBotao = '', pagina = '0'] = i.customId.split(':');
	// O clique no canal abre uma mensagem à parte; dentro dela, a tela troca
	if (i.message?.flags.has(MessageFlags.Ephemeral)) await i.deferUpdate();
	else await i.deferReply({ flags: MessageFlags.Ephemeral });
	const responder = async (p: Painel) => {
		await i.editReply({ ...p, flags: FLAGS_PAINEL });
		return true;
	};
	if (!ehAdminDoBot(i.member, i.memberPermissions)) return responder(so(ruim('esse botão é só dos administradores')));
	if (!recebeAqui(i.guildId)) return responder(so(ruim('este servidor não recebe mais os Pedidos do site')));
	const id = i.isStringSelectMenu() ? i.values[0] : doBotao;
	if (id === 'exemplo') return responder(so(`${icone('info')} Esta mensagem é só um teste. Numa inscrição de verdade, este botão funciona.`));
	try {
		switch (`${prefixo}:${acao}`) {
			case ID_LDE.lista:
				return await responder(await painelLista(i.client, id, Number.parseInt(pagina, 10) || 0));
			case ID_LDE.abrir:
			case ID_LDE.cliente:
				return await responder(await painelCliente(i.guild, id));
			case ID_LDE.remover:
				return await responder(await confirmarRemocao(i.client, id));
			case ID_LDE.tirar:
				return await responder(await remover(i, id));
			case ID_LDE.avisei:
				return await responder(await resolverChamada(i, id, true));
			case ID_LDE.semWhatsapp:
				return await responder(await resolverChamada(i, id, false));
		}
		return false;
	} catch (e) {
		return responder(so(ruim(`não deu certo: ${explicarErro(e)}`)));
	}
}
