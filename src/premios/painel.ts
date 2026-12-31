import { randomBytes } from 'node:crypto';
import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, FileUploadBuilder, MessageFlags, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { ErroDaLoja, buscarCatalogo, formatarPreco, lojaConfigurada } from '../loja/ereemby';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { estaLigado, recebeAqui } from '../pedidos/dados';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { lerAte } from '../util/baixar';
import { plural, voltarPara, segundos, bom, ruim } from '../util/texto';
import { COR_ATENCAO, botao, campo, canalDeTexto, container, encurtar, linha, lista, mostrar, opcao, painel, painelConfirmar, rotulo, separador, texto, trecho, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { ErroDoPremio, SEM_MUDANCA, canaisDosPremios, daqui, definirCanal, premios, transacao, type CanalDosPremios, type Chave, type StatusDaChave } from './banco';
import { CANAIS_DOS_PREMIOS, NOME_DO_CANAL, avisarJa, porAvisar, problemaDoCanalDePremios, registrar, ultimoErroDosAvisos } from './canal';
import { FORMATO_NO_SITE, chavesNoSite, enviarAoSite, falhaDoEnvio, faltaMandar, porQueRecusou, siteAceita, tentarRecusadas, trocarNoSite, valoresNoSite } from './envio';
import { ICONE_DO_PRODUTO, NOME_DO_PRODUTO, TIPOS, ehTipo, formatarValor, lerValor, numeroDaChave, numeroDoPremio, type TipoDePremio } from './formatos';
import { ID_PRM, ID_PRP } from './ids';
import { leituraDosPremios, lerLojaJa, reconhecerPedido } from './loja';
import { painelLista as painelPagamentos, somaAberta } from './pagamentos';
import { NOME_DA_CHAVE, ativarChave, chavesLivres, codigoCompleto, editarValor, lerLista, reabastecer, removerChave, removerChaves, tirarFalha, type Acontecimento, type LinhaLida } from './regras';
import { reprocessarFalha } from './site';

/**
 * Prêmios (/painel → Configurações → Prêmios): estoque de chaves premiadas, produtos, canais, falhas
 * e o caminho para os pagamentos. Só quem tem a função "premios". O servidor que cuida dos prêmios é
 * um só, escolhido pelo dono do bot: os dados dos clientes não aparecem em nenhum outro.
 */

const POR_PAGINA = 10;
const LIMITE_DO_ARQUIVO = 1024 * 1024;
/** Quanto a pessoa espera a resposta do site; depois disso, o envio continua sozinho. */
const ESPERA_DO_SITE = 12_000;
const STATUS: readonly StatusDaChave[] = ['disponivel', 'reservada', 'utilizada', 'desativada'];
const ICONE_DA_CHAVE = { disponivel: 'cor_verde', reservada: 'cor_amarelo', utilizada: 'sucesso', desativada: 'cor_vermelho' } as const;
const chavesDo = (tipo: TipoDePremio) => premios().chaves.filter((c) => c.tipo === tipo);
const quantas = (tipo: TipoDePremio, s: StatusDaChave) => chavesDo(tipo).filter((c) => c.status === s).length;

// ---------- Início ----------

/** O que falta para ligar (vazio = nada). */
function oQueFalta(guild: Guild): string[] {
	const { produtos } = premios().config;
	const usados = TIPOS.filter((t) => produtos[t].length);
	return [
		...(lojaConfigurada() ? [] : ['conectar a loja em Produtos → Conectar loja']),
		...(usados.length ? [] : ['escolher o produto da loja de pelo menos um dos dois']),
		...usados.flatMap((t) => problemaDoCanalDePremios(guild, t) ?? []),
		// A loja já manda essas compras e guarda o status: com os dois ligados, o mesmo prêmio seria pago duas vezes
		...usados.filter((t) => recebeAqui(guild.id) && estaLigado(guild.id, t === 'pix' ? 'raspadinha' : 'roleta')).map((t) => `desligar os avisos de ${NOME_DO_PRODUTO[t]} em Pedidos do site: a loja já cuida desses prêmios por lá`),
	];
}

function painelDeOutro(member: GuildMember, dono: boolean, aviso?: string): Painel {
	const outro = premios().guildId;
	return painel(
		container([
			texto([`## ${icone('presente')} Prêmios`, '-# Raspadinha Pix e Roleta Robux: estoque de chaves premiadas, pagamentos e entregas.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				`${icone('info')} ${outro ? 'Os prêmios são cuidados em outro servidor, e os dados deles não aparecem aqui.' : 'Falta escolher o servidor que cuida dos prêmios.'} Eles têm dados e pagamentos dos clientes da loja, então ficam em um servidor só.${dono ? '' : `\n-# ${icone('cadeado')} Só o dono do bot escolhe qual.`}`,
			),
		]),
		linha(botao(ID_PRM.aqui, 'Usar neste servidor', { estilo: ButtonStyle.Success, emoji: icone('entrada'), desativado: !dono }), voltarDoInicio(member)),
	);
}
const voltarDoInicio = (member: GuildMember) => voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio);

/** A primeira tela. Em outro servidor, só a explicação (o botão de trazer para cá aparece para o dono). */
export function painelPremios(member: GuildMember, aviso?: string, dono = false): Painel {
	const { guild } = member;
	if (!daqui(guild.id)) return painelDeOutro(member, dono, aviso);
	const { config, falhas } = premios();
	const l = leituraDosPremios();
	const falta = oQueFalta(guild);
	const sem = porAvisar();
	const linhas = TIPOS.map((t) => {
		const a = somaAberta(t);
		return [
			`${icone(ICONE_DO_PRODUTO[t])} **${NOME_DO_PRODUTO[t]}** · ${config.produtos[t].length ? encurtarNomes(config.produtos[t]) : 'sem produto escolhido'}`,
			`-# ${plural(quantas(t, 'disponivel'), 'chave disponível', 'chaves disponíveis')} · ${plural(quantas(t, 'reservada'), 'reservada', 'reservadas')} · ${a.n ? `${plural(a.n, 'em aberto', 'em aberto')}, ${formatarValor(t, a.valor)}` : 'nada em aberto'}${a.analise ? ` · ${icone('aviso')} ${a.analise} em análise` : ''}`,
		].join('\n');
	});
	return painel(
		container([
			texto([`## ${icone('presente')} Prêmios`, '-# Eu reconheço as compras, acho o prêmio no estoque e guardo os pagamentos. Quem paga e entrega é a equipe.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(linhas.join('\n')),
			separador(),
			texto(
				[
					`${icone(config.ativo ? 'ligar' : 'pausar')} **Reconhecimento** · ${config.ativo ? 'ligado' : 'desligado'}`,
					...(config.ativo ? [l ? (l.motivo ? `${icone('cor_vermelho')} **Loja** · com problema <t:${segundos(l.em)}:R>: ${trecho(l.motivo, 160)}` : `${icone('cor_verde')} **Loja** · última leitura <t:${segundos(l.em)}:R>`) : `${icone('cor_amarelo')} **Loja** · ainda não li`] : []),
					...(falta.length ? [`-# ${icone('aviso')} Falta: ${falta.join('; ')}.`] : []),
					...(sem ? [`-# ${icone('info')} ${plural(sem, 'aviso ainda não saiu', 'avisos ainda não saíram')} no canal${ultimoErroDosAvisos() ? `: ${trecho(ultimoErroDosAvisos()!.motivo, 200)}` : '; tento sozinho em instantes'}.`] : []),
					...(falhas.length ? [`${icone('aviso')} **Falhas** · ${plural(falhas.length, 'evento do site espera', 'eventos do site esperam')} uma decisão`] : []),
				].join('\n'),
			),
		]),
		linha(
			botao(ID_PRM.ligar, config.ativo ? 'Desligar' : 'Ligar', { estilo: config.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(config.ativo ? 'pausar' : 'ligar') }),
			...TIPOS.map((t) => botao(`${ID_PRM.estoque}:${t}`, NOME_DO_PRODUTO[t], { estilo: ButtonStyle.Primary, emoji: icone(ICONE_DO_PRODUTO[t]) })),
		),
		linha(
			botao(`${ID_PRP.lista}:pix:abertos:0`, 'Pagamentos de prêmios', { emoji: icone('cartao') }),
			botao(`${ID_PRP.lista}:robux:abertos:0`, 'Entregas de Robux', { emoji: icone('entrega') }),
			botao(`${ID_PRM.falhas}:0`, `Falhas${falhas.length ? ` (${falhas.length})` : ''}`, { emoji: icone('aviso') }),
		),
		linha(
			botao(ID_PRM.canais, 'Canais de logs', { emoji: icone('canal') }),
			botao(ID_PRM.pedido, 'Buscar um pedido', { emoji: icone('pedido'), desativado: !lojaConfigurada() }),
			botao(ID_PRM.ler, 'Ler agora', { emoji: icone('repetir'), desativado: !config.ativo }),
			voltarDoInicio(member),
		),
	);
}
const encurtarNomes = (l: { nome: string }[]) => trecho(l.map((p) => p.nome).join(', '), 90);

function painelCanais(guild: Guild, aviso?: string): Painel {
	const canais = canaisDosPremios(guild.id);
	const menu = (qual: CanalDosPremios) => {
		const m = new ChannelSelectMenuBuilder().setCustomId(`${ID_PRM.canal}:${qual}`).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setPlaceholder(NOME_DO_CANAL[qual]).setMinValues(0).setMaxValues(1);
		const c = canalDeTexto(guild, canais[qual]);
		if (c) m.setDefaultChannels(c.id);
		return m;
	};
	return painel(
		container([
			texto(
				[
					`## ${icone('canal')} Canais dos prêmios`,
					'-# Todos precisam ser só da equipe: eu não posto onde @everyone ou os cargos de membro conseguem ver. A chave Pix nunca sai inteira num canal. São os mesmos de Configurações → Canais.',
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(
				CANAIS_DOS_PREMIOS.map((q) => {
					const problema = canais[q] ? problemaDoCanalDePremios(guild, q) : null;
					return `${icone(problema ? 'aviso' : canais[q] ? 'cor_verde' : 'cor_vermelho')} **${NOME_DO_CANAL[q]}** · ${canalDeTexto(guild, canais[q]) ?? 'nenhum'}${problema ? `\n-# ${ruim(problema)}` : ''}`;
				}).join('\n'),
			),
		]),
		...CANAIS_DOS_PREMIOS.map((q) => linha(menu(q))),
		linha(voltarPara(ID_PRM.inicio)),
	);
}

// ---------- Estoque ----------

/** "R$ 10,00: 3" para cada valor disponível, do maior para o menor. */
function porValor(tipo: TipoDePremio): string[] {
	const n = new Map<number, number>();
	for (const c of chavesDo(tipo)) if (c.status === 'disponivel') n.set(c.valor, (n.get(c.valor) ?? 0) + 1);
	const faixas = [...n].sort((a, b) => b[0] - a[0]);
	const linhas = faixas.slice(0, 20).map(([v, q]) => `**${formatarValor(tipo, v)}** · ${plural(q, 'chave', 'chaves')}`);
	if (faixas.length > 20) linhas.push(`-# … e mais ${faixas.length - 20} valores`);
	return linhas;
}

/** Como as chaves estão na página do site, e o motivo de cada recusa. */
function linhasDoSite(guild: Guild, tipo: TipoDePremio): string[] {
	if (!recebeAqui(guild.id)) return [`${icone('aviso')} **Na página do site** · sem conexão. Conecte em **Pedidos do site**: sem isso, o código não funciona na página.`];
	const { aceitas, esperando, recusadas, saindo } = chavesNoSite(tipo);
	const falha = esperando || saindo ? falhaDoEnvio() : null;
	return [
		`${icone(recusadas.length || falha ? 'aviso' : esperando || saindo ? 'ampulheta' : 'cor_verde')} **Na página do site** · ${[plural(aceitas, 'chave vale', 'chaves valem'), ...(esperando ? [`${esperando} esperando o envio`] : []), ...(recusadas.length ? [plural(recusadas.length, 'recusada', 'recusadas')] : [])].join(' · ')}`,
		...(falha ? [`-# ${ruim(`o último envio falhou <t:${segundos(falha.em)}:R>: ${trecho(falha.motivo, 160)}. Tento de novo sozinho`)}`] : []),
		...recusadas.slice(0, 6).map((c) => `-# ${numeroDaChave(c.numero)} (final ${c.final}): ${porQueRecusou(c)}`),
		...(recusadas.length > 6 ? [`-# … e mais ${recusadas.length - 6}`] : []),
	];
}

/** Leva a mudança ao site antes de responder. O aviso diz se ela não chegou lá. */
async function comOSite(i: Componente | ModalSubmitInteraction<'cached'>, aviso: string): Promise<string> {
	if (!recebeAqui(i.guild.id) || !faltaMandar()) return aviso;
	if (!i.deferred) await i.deferUpdate();
	const recusadas = () => TIPOS.reduce((s, t) => s + chavesNoSite(t).recusadas.length, 0);
	const antes = recusadas();
	let relogio: NodeJS.Timeout | undefined;
	const motivo = await Promise.race([enviarAoSite(i.client), new Promise<string>((r) => void (relogio = setTimeout(() => r('ele está demorando'), ESPERA_DO_SITE)))]);
	clearTimeout(relogio);
	return motivo ? `${aviso}\n-# ${icone('aviso')} O site ainda não recebeu: ${trecho(motivo, 160)}. Tento de novo sozinho.` : recusadas() > antes ? `${aviso}\n-# ${ruim(`o site recusou ${plural(recusadas() - antes, 'chave', 'chaves')}: veja o motivo abaixo`)}` : `${aviso}\n-# ${icone('check')} O site já recebeu.`;
}

function painelEstoque(guild: Guild, tipo: TipoDePremio, aviso?: string): Painel {
	const { produtos } = premios().config;
	const faixas = porValor(tipo);
	const disponivel = chavesDo(tipo).filter((c) => c.status === 'disponivel');
	return painel(
		container([
			texto([`## ${icone(ICONE_DO_PRODUTO[tipo])} ${NOME_DO_PRODUTO[tipo]} · Gerenciar prêmios`, '-# Cada chave é um código premiado que a loja entrega, com o valor dela. Eu uso só o valor cadastrado aqui.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(STATUS.map((s) => `${icone(ICONE_DA_CHAVE[s])} **${NOME_DA_CHAVE[s]}** · ${quantas(tipo, s)}`).join('\n')),
			separador(),
			texto(['**Disponíveis por prêmio**', ...(faixas.length ? [...faixas, `-# Soma: ${formatarValor(tipo, disponivel.reduce((s, c) => s + c.valor, 0))}`] : ['-# Nenhuma chave disponível: reabasteça o estoque.'])].join('\n')),
			separador(),
			texto(`${icone('sacola')} **Produtos da loja** · ${produtos[tipo].length ? encurtarNomes(produtos[tipo]) : 'nenhum: sem isto eu não sei quais compras são deste prêmio'}`),
			texto(linhasDoSite(guild, tipo).join('\n')),
		]),
		linha(
			botao(`${ID_PRM.reabastecer}:${tipo}`, 'Reabastecer estoque', { estilo: ButtonStyle.Success, emoji: icone('reestoque') }),
			botao(`${ID_PRM.chaves}:${tipo}:todas:0`, 'Ver chaves', { estilo: ButtonStyle.Primary, emoji: icone('chave') }),
			botao(`${ID_PRM.produtos}:${tipo}`, 'Produtos da loja', { emoji: icone('sacola') }),
			botao(`${ID_PRM.enviar}:${tipo}`, 'Enviar ao site', { emoji: icone('repetir'), desativado: !recebeAqui(guild.id) || !faltaEnviar(tipo) }),
		),
		linha(
			botao(`${ID_PRP.lista}:${tipo}:todos:0`, tipo === 'pix' ? 'Histórico de raspadinhas' : 'Histórico de entregas', { emoji: icone('historico') }),
			botao(`${ID_PRM.historico}:${tipo}:0`, 'Histórico do estoque', { emoji: icone('logs') }),
			voltarPara(ID_PRM.inicio),
		),
	);
}

function faltaEnviar(tipo: TipoDePremio): boolean {
	const s = chavesNoSite(tipo);
	return s.esperando + s.saindo + s.recusadas.length > 0;
}

type Filtro = StatusDaChave | 'todas';
const lerFiltro = (t: string | undefined): Filtro => (STATUS.includes(t as StatusDaChave) ? (t as StatusDaChave) : 'todas');

function painelChaves(tipo: TipoDePremio, filtro: Filtro, pagina: number, aviso?: string): Painel {
	const todas = chavesDo(tipo);
	const escolhidas = todas.filter((c) => filtro === 'todas' || c.status === filtro).reverse();
	const paginas = Math.max(1, Math.ceil(escolhidas.length / POR_PAGINA));
	const n = Math.min(paginas - 1, Math.max(0, pagina || 0));
	const aqui = escolhidas.slice(n * POR_PAGINA, (n + 1) * POR_PAGINA);
	const itens: ItemDoContainer[] = [
		texto([`## ${icone('chave')} Chaves · ${NOME_DO_PRODUTO[tipo]}${paginas > 1 ? ` (${n + 1}/${paginas})` : ''}`, `-# ${filtro === 'todas' ? 'Todas' : NOME_DA_CHAVE[filtro]}: ${escolhidas.length}. As mais novas primeiro.`, ...(aviso ? [aviso] : [])].join('\n')),
		separador(),
		texto(aqui.length ? aqui.map((c) => `${icone(ICONE_DA_CHAVE[c.status])} **${numeroDaChave(c.numero)}** · ${formatarValor(tipo, c.valor)} · final \`${c.final}\` · ${NOME_DA_CHAVE[c.status]}${c.premio === null ? '' : ` (${numeroDoPremio(c.premio)})`}`).join('\n') : `${icone('info')} Nenhuma chave assim.`),
	];
	return painel(
		container(itens),
		...(aqui.length ? [linha(lista(ID_PRM.abrir, ...aqui.map((c) => opcao(String(c.numero), `${numeroDaChave(c.numero)} · ${formatarValor(tipo, c.valor)}`, { descricao: `${NOME_DA_CHAVE[c.status]} · final ${c.final}`, emoji: icone(ICONE_DA_CHAVE[c.status]) }))).setPlaceholder('Abrir uma chave'))] : []),
		linha(
			lista(
				`${ID_PRM.filtro}:${tipo}`,
				opcao('todas', `Todas (${todas.length})`, { emoji: icone('chave'), padrao: filtro === 'todas' }),
				...STATUS.map((s) => opcao(s, `${NOME_DA_CHAVE[s]} (${quantas(tipo, s)})`, { emoji: icone(ICONE_DA_CHAVE[s]), padrao: filtro === s })),
			),
		),
		linha(
			botao(`${ID_PRM.chaves}:${tipo}:${filtro}:${n - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: n <= 0 }),
			botao(`${ID_PRM.chaves}:${tipo}:${filtro}:${n + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: n >= paginas - 1 }),
			botao(`${ID_PRM.limpar}:${tipo}`, 'Remover todas', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !chavesLivres(todas, tipo).length }),
			voltarPara(`${ID_PRM.estoque}:${tipo}`),
		),
	);
}

const acharChave = (numero: number): Chave | undefined => premios().chaves.find((c) => c.numero === numero);

function painelChave(guild: Guild, numero: number, aviso?: string): Painel {
	const c = acharChave(numero);
	if (!c) return painelPremiosSemChave(aviso);
	const livre = c.premio === null;
	const p = premios().premios.find((x) => x.numero === c.premio);
	const passos = premios().movimentos.filter((m) => m.chave === numero).slice(-8);
	return painel(
		container([
			texto([`## ${icone('chave')} ${numeroDaChave(c.numero)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`**Produto:** ${NOME_DO_PRODUTO[c.tipo]}`,
					`**Prêmio:** ${formatarValor(c.tipo, c.valor)}`,
					`**Código:** final \`${c.final}\``,
					`**Status:** ${icone(ICONE_DA_CHAVE[c.status])} ${NOME_DA_CHAVE[c.status]}${c.motivo ? ` · ${escrito(c.motivo, 100)}` : ''}`,
					...(p ? [`**Usada em:** ${numeroDoPremio(p.numero)}${p.pedidoId ? ` · pedido \`${p.pedidoId}\`` : ''}`] : []),
					`**Cadastrada:** <t:${segundos(c.criadaEm)}:f> por <@${c.criadaPor}>`,
					...(recebeAqui(guild.id) && (c.status === 'disponivel' || c.status === 'reservada') ? [`**Na página do site:** ${!c.site ? 'esperando o envio' : c.site.estado === 'aceita' ? 'vale' : porQueRecusou(c)}`] : []),
					...(livre ? [] : [`-# ${icone('cadeado')} Já faz parte de um prêmio: o valor e o histórico dela não mudam.`]),
				].join('\n'),
			),
			...(passos.length ? [separador(), texto(['**Histórico**', ...passos.map((m) => `-# <t:${segundos(m.em)}:f> · ${m.por ? `<@${m.por}>` : 'o bot'} · ${escrito(m.oQue, 150)}`)].join('\n'))] : []),
		]),
		linha(
			botao(`${ID_PRM.valor}:${numero}`, 'Editar valor', { emoji: icone('editar'), desativado: !livre }),
			botao(`${ID_PRM.ativar}:${numero}:${c.status === 'desativada' ? 1 : 0}`, c.status === 'desativada' ? 'Reativar' : 'Desativar', { emoji: icone(c.status === 'desativada' ? 'ligar' : 'pausar'), desativado: !livre }),
			botao(`${ID_PRM.remover}:${numero}`, 'Remover', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !livre }),
		),
		linha(
			botao(`${ID_PRM.codigo}:${numero}`, 'Ver código', { emoji: icone('olho') }),
			...(c.site?.motivo === 'valor_diferente' && recebeAqui(guild.id) ? [botao(`${ID_PRM.trocar}:${numero}`, `Usar ${formatarValor(c.tipo, c.valor)} no site`, { emoji: icone('repetir') })] : []),
			...(p ? [botao(`${ID_PRP.painel}:${p.numero}`, 'Abrir o prêmio', { emoji: icone('presente') })] : []),
			voltarPara(`${ID_PRM.chaves}:${c.tipo}:todas:0`),
		),
	);
}
const painelPremiosSemChave = (aviso?: string) => painelChaves('pix', 'todas', 0, aviso ?? ruim('essa chave não está mais no estoque'));

function painelHistorico(tipo: TipoDePremio, pagina: number): Painel {
	const daqui = new Map(chavesDo(tipo).map((c) => [c.numero, c]));
	const marca = tipo === 'pix' ? /R\$/ : /Robux/;
	// Os reabastecimentos e as remoções não têm mais uma chave para olhar: o valor escrito diz de qual produto são
	const todos = premios().movimentos.filter((m) => (m.chave !== null && daqui.has(m.chave)) || ((m.chave === null || !acharChave(m.chave)) && marca.test(m.oQue))).reverse();
	const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
	const n = Math.min(paginas - 1, Math.max(0, pagina || 0));
	const aqui = todos.slice(n * POR_PAGINA, (n + 1) * POR_PAGINA);
	return painel(
		container([
			texto(`## ${icone('logs')} Histórico do estoque · ${NOME_DO_PRODUTO[tipo]}${paginas > 1 ? ` (${n + 1}/${paginas})` : ''}`),
			separador(),
			texto(aqui.length ? aqui.map((m) => `<t:${segundos(m.em)}:f> · ${m.por ? `<@${m.por}>` : 'o bot'}\n-# ${m.chave === null ? '' : `${numeroDaChave(m.chave)} · `}${escrito(m.oQue, 160)}`).join('\n') : `${icone('info')} Nada ainda.`),
		]),
		linha(
			botao(`${ID_PRM.historico}:${tipo}:${n - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: n <= 0 }),
			botao(`${ID_PRM.historico}:${tipo}:${n + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: n >= paginas - 1 }),
			voltarPara(`${ID_PRM.estoque}:${tipo}`),
		),
	);
}

// ---------- Reabastecer ----------

interface LoteEsperando {
	tipo: TipoDePremio;
	de: string;
	novas: LinhaLida[];
	em: number;
}
/** O que foi lido e espera o "Adicionar". Só na memória: os códigos não ficam em lugar nenhum antes disso. */
const lotes = new Map<string, LoteEsperando>();
const VALIDADE_DO_LOTE = 15 * 60_000;
/** Um código com menos letras e números que isto dá para descobrir por tentativa. */
const CODIGO_FORTE = 16;

const modalReabastecer = (tipo: TipoDePremio) =>
	new ModalBuilder()
		.setCustomId(`${ID_PRM.modal}:reabastecer:${tipo}`)
		.setTitle('Reabastecer estoque')
		.addLabelComponents(
			rotulo('Chaves, uma por linha', 'O código e o valor. Sem o valor ao lado, vale o valor padrão abaixo.').setTextInputComponent(campo('chaves', { longo: true, max: 4000, dica: tipo === 'pix' ? 'PX-XXXX-XXXX 10,00\nPX-XXXX-XXXX 5' : 'RN-XXXX-XXXX 1000\nRN-XXXX-XXXX 500' })),
			rotulo('Ou um arquivo .txt', 'Opcional, para muitas de uma vez. O mesmo formato: uma por linha. Até 1 MB.').setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1)),
			rotulo(tipo === 'pix' ? 'Valor padrão (R$)' : 'Valor padrão (Robux)', 'Opcional. Vale para as linhas que só têm o código.').setTextInputComponent(campo('valor', { max: 20, dica: tipo === 'pix' ? 'Ex: 10,00' : 'Ex: 1000' })),
		);

async function lerReabastecimento(i: ModalSubmitInteraction<'cached'>, tipo: TipoDePremio) {
	await i.deferUpdate();
	const voltar = (aviso: string) => mostrar(i, painelEstoque(i.guild, tipo, aviso));
	const bruto = i.fields.getTextInputValue('valor').trim();
	const padrao = bruto ? lerValor(tipo, bruto) : null;
	if (bruto && padrao === null) return voltar(ruim('não entendi o valor padrão'));
	let conteudo = i.fields.getTextInputValue('chaves');
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	if (arquivo) {
		if (arquivo.size > LIMITE_DO_ARQUIVO) return voltar(ruim('o arquivo passa de 1 MB'));
		const r = await fetch(arquivo.url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
		if (!r?.ok) return voltar(ruim('não consegui baixar o arquivo: tente de novo'));
		const t = (await lerAte(r, LIMITE_DO_ARQUIVO))?.toString('utf8');
		if (t === undefined || t.includes('\0')) return voltar(ruim('esse arquivo não é um texto que eu consiga ler: use um .txt'));
		conteudo += `\n${t.replace(/^\ufeff/, '')}`;
	}
	const lote = lerLista(tipo, conteudo, padrao);
	const { novas, repetidasNaLista, jaCadastradas, invalidas } = lote;
	if (!novas.length && !repetidasNaLista.length && !jaCadastradas.length && !invalidas.length) return voltar(ruim('nenhuma chave na lista'));
	for (const [k, l] of lotes) if (Date.now() - l.em > VALIDADE_DO_LOTE) lotes.delete(k);
	const codigo = randomBytes(6).toString('hex');
	if (novas.length) lotes.set(codigo, { tipo, de: i.user.id, novas, em: Date.now() });

	const valores = new Map<number, number>();
	for (const c of novas) valores.set(c.valor, (valores.get(c.valor) ?? 0) + 1);
	// Com o site conectado, quem protege os códigos é ele (só o formato curto vale lá)
	const comSite = recebeAqui(i.guild.id);
	const fracas = comSite ? 0 : novas.filter((c) => c.codigo.replace(/[^A-Z0-9]/g, '').length < CODIGO_FORTE).length;
	const foraDoFormato = comSite ? novas.filter((c) => !siteAceita(tipo, c).formato).length : 0;
	const semPremio = comSite ? novas.filter((c) => !siteAceita(tipo, c).valor).length : 0;
	const mais = (n: number, max: number) => (n > max ? ` e mais ${n - max}` : '');
	return mostrar(
		i,
		painel(
			container(
				[
					texto(`## ${icone('reestoque')} Conferir antes de adicionar\n-# ${NOME_DO_PRODUTO[tipo]}. Nada foi gravado ainda.`),
					separador(),
					texto(
						[
							`${icone('sucesso')} **Chaves novas** · ${novas.length}${novas.length ? ` · ${formatarValor(tipo, lote.total)}` : ''}`,
							...[...valores].sort((a, b) => b[0] - a[0]).slice(0, 15).map(([v, q]) => `-# ${formatarValor(tipo, v)} · ${plural(q, 'chave', 'chaves')}`),
							...(valores.size > 15 ? [`-# … e mais ${valores.size - 15} valores`] : []),
							...(jaCadastradas.length ? [`${icone('proibido')} **Já cadastradas (ficam de fora)** · ${jaCadastradas.length}\n-# ${jaCadastradas.slice(0, 8).map((c) => `${numeroDaChave(c.numero)} (final ${c.final}, ${NOME_DA_CHAVE[c.status].toLowerCase()})`).join(', ')}${mais(jaCadastradas.length, 8)}`] : []),
							...(repetidasNaLista.length ? [`${icone('copiar')} **Repetidas na lista (contam uma vez)** · ${repetidasNaLista.length}\n-# ${repetidasNaLista.slice(0, 10).map((f) => `final ${f}`).join(', ')}${mais(repetidasNaLista.length, 10)}`] : []),
							...(invalidas.length ? [`${icone('aviso')} **Linhas que não entendi** · ${invalidas.length}\n-# ${invalidas.slice(0, 8).map((x) => `linha ${x.linha}: ${x.motivo}`).join('; ')}${mais(invalidas.length, 8)}`] : []),
							...(foraDoFormato ? [`${icone('aviso')} ${plural(foraDoFormato, 'código está', 'códigos estão')} fora do formato ${FORMATO_NO_SITE[tipo]}: o site não aceita, e o cliente não conseguiria usar.`] : []),
							...(semPremio ? [`${icone('aviso')} ${plural(semPremio, 'chave tem', 'chaves têm')} um valor que a página não tem. Ela tem: ${valoresNoSite(tipo)}.`] : []),
							...(fracas ? [`${icone('aviso')} ${plural(fracas, 'código é curto', 'códigos são curtos')}: com menos de ${CODIGO_FORTE} letras e números, dá para descobrir por tentativa. Prefira códigos longos e sorteados.`] : []),
						].join('\n'),
					),
				],
				COR_ATENCAO,
			),
			linha(
				botao(`${ID_PRM.confirmar}:${codigo}`, novas.length ? `Adicionar ${plural(novas.length, 'chave', 'chaves')}` : 'Nada para adicionar', { estilo: ButtonStyle.Success, emoji: icone('check'), desativado: !novas.length }),
				botao(`${ID_PRM.estoque}:${tipo}`, 'Cancelar', { emoji: icone('fechar') }),
			),
		),
	);
}

// ---------- Produtos da loja ----------

const PISTA: Record<TipoDePremio, RegExp[]> = { pix: [/raspadinha/i, /raspa|pix/i], robux: [/roleta/i, /robux/i] };

async function painelProdutos(tipo: TipoDePremio, busca = '', aviso?: string): Promise<Painel> {
	const escolhidos = premios().config.produtos[tipo];
	const doOutro = new Set(premios().config.produtos[tipo === 'pix' ? 'robux' : 'pix'].map((p) => p.id));
	let erro: string | null = null;
	let itens: { id: string; nome: string; preco: string }[] = [];
	try {
		const cat = await buscarCatalogo();
		const nota = (nome: string) => PISTA[tipo].reduce((s, r, k) => s + (r.test(nome) ? 2 - k : 0), 0);
		itens = cat.produtos
			.filter((p) => !doOutro.has(p.id) && p.name.toLowerCase().includes(busca.toLowerCase()))
			.sort((a, b) => nota(b.name) - nota(a.name) || a.name.localeCompare(b.name))
			.map((p) => ({ id: p.id, nome: p.name, preco: formatarPreco(p.unit_amount) }));
	} catch (e) {
		if (!(e instanceof ErroDaLoja)) throw e;
		erro = e.message;
	}
	// Os escolhidos sempre aparecem, mesmo fora da busca ou já fora da loja
	const naLista = [...escolhidos.map((p) => itens.find((x) => x.id === p.id) ?? { id: p.id, nome: p.nome, preco: 'escolhido' }), ...itens.filter((x) => !escolhidos.some((p) => p.id === x.id))].slice(0, 25);
	const menu = naLista.length
		? lista(`${ID_PRM.escolher}:${tipo}`, ...naLista.map((p) => opcao(p.id, encurtar(p.nome, 95), { descricao: p.preco, padrao: escolhidos.some((x) => x.id === p.id) })))
				.setPlaceholder('Escolha os produtos')
				.setMinValues(0)
				.setMaxValues(naLista.length)
		: null;
	return painel(
		container([
			texto(
				[
					`## ${icone('sacola')} Produtos · ${NOME_DO_PRODUTO[tipo]}`,
					`-# Marque os produtos da loja que são ${tipo === 'pix' ? 'a Raspadinha Pix' : 'a Roleta Robux'}. Leio o código entregue só nas compras deles. Um produto nunca vale para os dois.`,
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(
				[
					escolhidos.length ? escolhidos.map((p) => `${icone('check')} ${trecho(p.nome, 90)}`).join('\n') : `${icone('info')} Nenhum escolhido.`,
					...(erro ? [ruim(`não consegui ler os produtos: ${erro}`)] : []),
					...(busca ? [`-# Mostrando os que têm "${trecho(busca, 40)}" no nome: ${itens.length}.`] : []),
				].join('\n'),
			),
		]),
		...(menu ? [linha(menu)] : []),
		linha(botao(`${ID_PRM.buscar}:${tipo}`, 'Buscar pelo nome', { emoji: icone('olho') }), voltarPara(`${ID_PRM.estoque}:${tipo}`)),
	);
}

function escolherProdutos(tipo: TipoDePremio, ids: string[], por: string): { aviso: string; acontecimentos: Acontecimento[] } {
	const cat = buscarCatalogo.agora();
	const outro = tipo === 'pix' ? 'robux' : 'pix';
	const r = transacao((e) => {
		const antes = e.config.produtos[tipo];
		const novos = ids.filter((id) => !e.config.produtos[outro].some((p) => p.id === id)).map((id) => ({ id, nome: cat?.produtos.find((p) => p.id === id)?.name ?? antes.find((p) => p.id === id)?.nome ?? id }));
		if (JSON.stringify(antes) === JSON.stringify(novos)) return SEM_MUDANCA;
		e.config.produtos[tipo] = novos;
		return novos;
	});
	if (!r) return { aviso: `${icone('info')} Nada mudou.`, acontecimentos: [] };
	return {
		aviso: bom(r.length ? 'Guardei. As compras de antes podem ser trazidas em **Buscar um pedido**.' : 'Tirei os produtos: não reconheço mais compras deste prêmio.'),
		acontecimentos: [{ canal: 'estoque', titulo: 'Configuração dos prêmios alterada', tom: 'atencao', por, linhas: [['Produtos', NOME_DO_PRODUTO[tipo]], ['Agora', r.map((p) => p.nome).join(', ') || 'nenhum']] }],
	};
}

// ---------- Falhas ----------

function painelFalhas(pagina: number, aviso?: string): Painel {
	const todas = [...premios().falhas].reverse();
	const paginas = Math.max(1, Math.ceil(todas.length / POR_PAGINA));
	const n = Math.min(paginas - 1, Math.max(0, pagina || 0));
	const aqui = todas.slice(n * POR_PAGINA, (n + 1) * POR_PAGINA);
	return painel(
		container([
			texto([`## ${icone('aviso')} Falhas dos prêmios${paginas > 1 ? ` (${n + 1}/${paginas})` : ''}`, '-# O que o site mandou e eu não consegui tratar. Resolva o motivo e reprocesse, ou dispense.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(aqui.length ? aqui.map((f) => `${icone(ICONE_DO_PRODUTO[f.tipo])} <t:${segundos(f.em)}:R> · ${f.daPagina ? 'resgate na página' : 'compra enviada pelo site'}\n-# ${escrito(f.motivo, 200)}`).join('\n') : `${icone('sucesso')} Nenhuma falha.`),
		]),
		...(aqui.length ? [linha(lista(ID_PRM.falha, ...aqui.map((f) => opcao(f.id, encurtar(f.motivo, 95), { descricao: f.daPagina ? 'Resgate na página' : 'Compra enviada pelo site', emoji: icone(ICONE_DO_PRODUTO[f.tipo]) }))).setPlaceholder('Escolher uma falha'))] : []),
		linha(
			botao(`${ID_PRM.falhas}:${n - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: n <= 0 }),
			botao(`${ID_PRM.falhas}:${n + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: n >= paginas - 1 }),
			voltarPara(ID_PRM.inicio),
		),
	);
}

function painelFalha(id: string): Painel {
	const f = premios().falhas.find((x) => x.id === id);
	if (!f) return painelFalhas(0, `${icone('info')} Essa falha já foi resolvida.`);
	return painel(
		container([
			texto([`## ${icone('aviso')} Falha · ${NOME_DO_PRODUTO[f.tipo]}`, `**O que chegou:** ${f.daPagina ? 'um resgate feito na página do site' : 'uma compra enviada pelo site'}`, `**Quando:** <t:${segundos(f.em)}:f>`, `**Motivo:** ${escrito(f.motivo, 300)}`].join('\n')),
		]),
		linha(
			botao(`${ID_PRM.reprocessar}:${f.id}`, 'Reprocessar', { estilo: ButtonStyle.Success, emoji: icone('repetir') }),
			botao(`${ID_PRM.dispensar}:${f.id}`, 'Dispensar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
			voltarPara(`${ID_PRM.falhas}:0`),
		),
	);
}

// ---------- Interações ----------

const modalValor = (c: Chave) =>
	new ModalBuilder()
		.setCustomId(`${ID_PRM.modal}:valor:${c.numero}`)
		.setTitle('Editar valor')
		.addLabelComponents(rotulo(c.tipo === 'pix' ? 'Valor do prêmio (R$)' : 'Prêmio (Robux)', `Hoje: ${formatarValor(c.tipo, c.valor)}. Prêmios já vendidos não mudam.`).setTextInputComponent(campo('valor', { obrigatorio: true, max: 20 })));
const modalBuscar = (tipo: TipoDePremio) =>
	new ModalBuilder().setCustomId(`${ID_PRM.modal}:buscar:${tipo}`).setTitle('Buscar produto').addLabelComponents(rotulo('Parte do nome', 'Como está na loja.').setTextInputComponent(campo('nome', { obrigatorio: true, max: 60 })));
const modalPedido = () =>
	new ModalBuilder()
		.setCustomId(`${ID_PRM.modal}:pedido`)
		.setTitle('Buscar um pedido')
		.addLabelComponents(rotulo('ID do pedido na loja', 'Começa com ord_. Serve para uma compra antiga ou que não apareceu.').setTextInputComponent(campo('id', { obrigatorio: true, max: 80, dica: 'ord_…' })));

/** Faz e registra. Um motivo conhecido vira aviso; o resto sobe. */
function tentar(guild: Guild, fazer: () => Acontecimento[], certo: string): string {
	try {
		const a = fazer();
		registrar(guild, a);
		if (a.length) avisarJa(guild);
		return a.length ? bom(certo) : `${icone('info')} Nada mudou.`;
	} catch (e) {
		if (e instanceof ErroDoPremio) return ruim(e.message);
		throw e;
	}
}

async function tratarBotao(i: Componente) {
	const { guild, member } = i;
	const [, acao, a, b, c] = i.customId.split(':');
	const inicio = (aviso?: string) => mostrar(i, painelPremios(member, aviso));
	const numero = Number(a);

	if (acao !== 'aqui' && !daqui(guild.id)) return mostrar(i, painelPremios(member, undefined, await ehDonoDoBot(i.client, i.user.id)));
	switch (acao) {
		case 'inicio':
			return inicio();
		case 'aqui': {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return inicio(`${icone('cadeado')} Só o dono do bot escolhe o servidor dos prêmios.`);
			transacao((e) => {
				if (e.guildId === guild.id) return SEM_MUDANCA;
				e.guildId = guild.id;
				e.config.ativo = false;
			});
			return inicio(bom('Os prêmios são cuidados neste servidor.'));
		}
		case 'ligar': {
			const { ativo } = premios().config;
			const falta = ativo ? [] : oQueFalta(guild);
			if (falta.length) return inicio(ruim(`não liguei. Falta: ${falta.join('; ')}`));
			transacao((e, agora) => {
				e.config.ativo = !ativo;
				if (!ativo) e.config.desde ??= agora;
			});
			registrar(guild, [{ canal: 'estoque', titulo: 'Configuração dos prêmios alterada', tom: 'atencao', por: i.user.id, linhas: [['Reconhecimento', ativo ? 'desligado' : 'ligado']] }]);
			if (ativo) return inicio(bom('Desliguei. As compras feitas enquanto isso são lidas quando você ligar de novo.'));
			await i.deferUpdate();
			const motivo = await lerLojaJa(i.client);
			return inicio(motivo ? ruim(`liguei, mas a primeira leitura falhou: ${motivo}. Tento de novo sozinho`) : bom('Ligado: reconheço as compras a partir de agora.'));
		}
		case 'ler': {
			await i.deferUpdate();
			const motivo = await lerLojaJa(i.client);
			avisarJa(guild);
			return inicio(motivo ? ruim(`não consegui ler: ${motivo}`) : bom('Li as compras da loja.'));
		}
		case 'canais':
			return mostrar(i, painelCanais(guild));
		case 'canal': {
			if (!i.isChannelSelectMenu() || !CANAIS_DOS_PREMIOS.includes(a as CanalDosPremios)) return;
			const qual = a as CanalDosPremios;
			definirCanal(guild.id, qual, i.values[0] ?? null);
			const problema = i.values[0] ? problemaDoCanalDePremios(guild, qual) : null;
			if (i.values[0] && !problema) avisarJa(guild);
			return mostrar(i, painelCanais(guild, problema ? ruim(`escolhi, mas não posto ali ainda: ${problema}`) : bom(`${NOME_DO_CANAL[qual]}: ${i.values[0] ? `<#${i.values[0]}>` : 'nenhum'}.`)));
		}
		case 'estoque':
			return ehTipo(a) ? mostrar(i, painelEstoque(guild, a)) : undefined;
		case 'enviar': {
			if (!ehTipo(a)) return;
			tentarRecusadas(a);
			const aviso = await comOSite(i, faltaMandar() ? `${icone('info')} Mandei as chaves que faltavam.` : `${icone('info')} Não falta nenhuma chave.`);
			return mostrar(i, painelEstoque(guild, a, aviso));
		}
		case 'trocar':
			trocarNoSite(numero);
			return mostrar(i, painelChave(guild, numero, await comOSite(i, bom('Troquei o prêmio dela no site.'))));
		case 'chaves':
			return ehTipo(a) ? mostrar(i, painelChaves(a, lerFiltro(b), Number(c))) : undefined;
		case 'filtro':
			return ehTipo(a) && i.isStringSelectMenu() ? mostrar(i, painelChaves(a, lerFiltro(i.values[0]), 0)) : undefined;
		case 'abrir':
			return i.isStringSelectMenu() ? mostrar(i, painelChave(guild, Number(i.values[0]))) : undefined;
		case 'valor': {
			const k = acharChave(numero);
			return k && k.premio === null ? i.showModal(modalValor(k)) : mostrar(i, painelChave(guild, numero));
		}
		case 'ativar':
			return mostrar(i, painelChave(guild, numero, await comOSite(i, tentar(guild, () => ativarChave(numero, b === '1', i.user.id), b === '1' ? 'Reativada.' : 'Desativada: ela não é mais distribuída.'))));
		case 'remover': {
			const k = acharChave(numero);
			if (!k || k.premio !== null) return mostrar(i, painelChave(guild, numero));
			return mostrar(
				i,
				painelConfirmar({
					titulo: `Remover ${numeroDaChave(numero)}?`,
					emoji: icone('lixeira'),
					emojiVoltar: icone('voltar'),
					linhas: [`Ela vale ${formatarValor(k.tipo, k.valor)} e ainda não foi vendida. Se o código dela ainda está na loja, quem comprar vai cair em análise: tire de lá também.`],
					sim: { id: `${ID_PRM.removerSim}:${numero}`, rotulo: 'Remover' },
					nao: { id: `${ID_PRM.chaves}:${k.tipo}:todas:0` },
				}),
			);
		}
		case 'removersim': {
			const tipo = acharChave(numero)?.tipo ?? 'pix';
			const aviso = await comOSite(i, tentar(guild, () => removerChave(numero, i.user.id), `${numeroDaChave(numero)} removida.`));
			return mostrar(i, painelChaves(tipo, 'todas', 0, aviso));
		}
		case 'limpar': {
			if (!ehTipo(a)) return;
			const livres = chavesLivres(premios().chaves, a);
			if (!livres.length) return mostrar(i, painelChaves(a, 'todas', 0, ruim('não há chave para remover')));
			const presas = chavesDo(a).length - livres.length;
			return mostrar(
				i,
				painelConfirmar({
					titulo: `Remover ${livres.length === 1 ? 'a chave' : `as ${livres.length} chaves`} de ${NOME_DO_PRODUTO[a]}?`,
					emoji: icone('lixeira'),
					emojiVoltar: icone('voltar'),
					linhas: [
						`Elas somam ${formatarValor(a, livres.reduce((s, k) => s + k.valor, 0))} e ainda não saíram em nenhum prêmio. Não dá para desfazer: para voltar, só cadastrando de novo.`,
						...(presas ? [`${plural(presas, 'chave que já está num prêmio continua', 'chaves que já estão num prêmio continuam')} aqui, com o histórico.`] : []),
						'Elas deixam de funcionar na página do site. O estoque do produto na loja não muda: se os códigos ainda estão lá, tire também.',
					],
					sim: { id: `${ID_PRM.limparSim}:${a}:${Math.max(...livres.map((k) => k.numero))}`, rotulo: 'Remover todas' },
					nao: { id: `${ID_PRM.chaves}:${a}:todas:0` },
				}),
			);
		}
		case 'limparsim': {
			const ate = Number(b);
			if (!ehTipo(a) || !Number.isInteger(ate)) return;
			// Só até a mais nova que a pessoa viu: o que alguém cadastrou nesse meio-tempo fica
			const r = removerChaves(a, ate, i.user.id);
			registrar(guild, r.acontecimentos);
			const aviso = r.removidas ? await comOSite(i, bom(`Removi ${plural(r.removidas, 'chave', 'chaves')} de ${NOME_DO_PRODUTO[a]}.`)) : ruim('não há mais chave para remover');
			return mostrar(i, painelChaves(a, 'todas', 0, aviso));
		}
		case 'codigo': {
			const k = acharChave(numero);
			const aberto = k && codigoCompleto(k);
			if (k) registrar(guild, [{ canal: 'estoque', titulo: 'Código de chave consultado', tom: 'neutro', por: i.user.id, linhas: [['Chave', numeroDaChave(numero)]] }]);
			return i.reply({ content: aberto ? `${icone('chave')} ${numeroDaChave(numero)} (só você vê):\n\`\`\`\n${aberto}\n\`\`\`` : ruim('não consigo abrir o código desta chave'), flags: MessageFlags.Ephemeral });
		}
		case 'reabastecer':
			return ehTipo(a) ? i.showModal(modalReabastecer(a)) : undefined;
		case 'confirmar': {
			const l = lotes.get(a);
			lotes.delete(a);
			if (!l || l.de !== i.user.id || Date.now() - l.em > VALIDADE_DO_LOTE) return inicio(ruim('essa lista não vale mais (15 minutos, ou me reiniciaram): envie de novo'));
			try {
				const r = reabastecer(l.tipo, l.novas, i.user.id);
				registrar(guild, r.acontecimentos);
				avisarJa(guild);
				const total = await comOSite(i, bom(`Adicionei ${plural(r.adicionadas, 'chave', 'chaves')} (${formatarValor(l.tipo, r.total)}). Disponíveis agora: ${quantas(l.tipo, 'disponivel')}.`));
				return mostrar(
					i,
					painelEstoque(
						guild,
						l.tipo,
						[
							total,
							...(r.ignoradas ? [`-# ${plural(r.ignoradas, 'já tinha sido cadastrada', 'já tinham sido cadastradas')} nesse meio-tempo.`] : []),
							...(r.ligados ? [`-# ${plural(r.ligados, 'compra que esperava a chave foi identificada', 'compras que esperavam a chave foram identificadas')}.`] : []),
						].join('\n'),
					),
				);
			} catch (e) {
				if (e instanceof ErroDoPremio) return mostrar(i, painelEstoque(guild, l.tipo, ruim(e.message)));
				throw e;
			}
		}
		case 'produtos':
			if (!ehTipo(a)) return;
			await i.deferUpdate();
			return mostrar(i, await painelProdutos(a));
		case 'escolher': {
			if (!ehTipo(a) || !i.isStringSelectMenu()) return;
			await i.deferUpdate();
			const r = escolherProdutos(a, i.values, i.user.id);
			registrar(guild, r.acontecimentos);
			return mostrar(i, await painelProdutos(a, '', r.aviso));
		}
		case 'buscar':
			return ehTipo(a) ? i.showModal(modalBuscar(a)) : undefined;
		case 'historico':
			return ehTipo(a) ? mostrar(i, painelHistorico(a, Number(b))) : undefined;
		case 'falhas':
			return mostrar(i, painelFalhas(numero));
		case 'falha':
			return i.isStringSelectMenu() ? mostrar(i, painelFalha(i.values[0])) : undefined;
		case 'reprocessar': {
			const motivo = reprocessarFalha(guild, a);
			if (!motivo) avisarJa(guild);
			return mostrar(i, painelFalhas(0, motivo ? ruim(`ainda não deu: ${motivo}`) : bom('Reprocessado.')));
		}
		case 'dispensar':
			tirarFalha(a);
			registrar(guild, [{ canal: 'estoque', titulo: 'Falha dispensada', tom: 'atencao', por: i.user.id, linhas: [] }]);
			return mostrar(i, painelFalhas(0, bom('Dispensada.')));
		case 'pedido':
			return i.showModal(modalPedido());
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild, member } = i;
	const [, , nome, dado] = i.customId.split(':');
	if (!daqui(guild.id)) return mostrar(i, painelPremios(member));
	switch (nome) {
		case 'reabastecer':
			return ehTipo(dado) ? lerReabastecimento(i, dado) : undefined;
		case 'valor': {
			const k = acharChave(Number(dado));
			if (!k) return mostrar(i, painelChave(guild, Number(dado)));
			const valor = lerValor(k.tipo, i.fields.getTextInputValue('valor'));
			if (valor === null) return mostrar(i, painelChave(guild, k.numero, ruim(`não entendi o valor. Digite como ${k.tipo === 'pix' ? '10,00' : '1000'}`)));
			return mostrar(i, painelChave(guild, k.numero, await comOSite(i, tentar(guild, () => editarValor(k.numero, valor, i.user.id), `O prêmio agora é ${formatarValor(k.tipo, valor)}.`))));
		}
		case 'buscar':
			if (!ehTipo(dado)) return;
			await i.deferUpdate();
			return mostrar(i, await painelProdutos(dado, i.fields.getTextInputValue('nome').trim()));
		case 'pedido': {
			await i.deferUpdate();
			const r = await reconhecerPedido(i.client, i.fields.getTextInputValue('id').trim());
			avisarJa(guild);
			return mostrar(i, painelPremios(member, r.motivo ? ruim(r.motivo) : bom(`Esse pedido tem ${plural(r.premios, 'prêmio', 'prêmios')}: veja em Pagamentos ou Entregas.`)));
		}
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('prm:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarBotao(i);
	return true;
}

/** A porta de entrada do /painel para quem só cuida dos prêmios. */
export const painelDeEntrada = (member: GuildMember): Painel => (podeUsar(member, 'premios') ? painelPremios(member) : painelPagamentos(member, 'pix'));
