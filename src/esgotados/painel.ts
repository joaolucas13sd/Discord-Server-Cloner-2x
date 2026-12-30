import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, RoleSelectMenuBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { buscarCatalogo, lojaConfigurada } from '../loja/ereemby';
import { canalQueServe, criarCanal, visivelParaTodos } from '../painel/canais-automaticos';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { bom, emPartes, plural, ruim, segundos, voltarPara } from '../util/texto';
import { botao, canalDeTexto, container, encurtar, linha, lista, maiuscula, mostrar, opcao, opcoesDoMenu, painel, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { CANAL, mandarExemplo, postarJa, problemaDeMarcar, problemaDoCanalDosAlertas } from './canal';
import { descartarFila, lerConfig, mudarConfig, verAlertas, verEstoques } from './dados';
import { painelEditar, tratarEdicao } from './editar';
import { ID_ESG } from './ids';
import { avisosDaLoja, erroDaLeitura, itemNaLoja, ligarAlertas, nomesDoItem, rodadaDosEsgotados, verJa } from './motor';

/** Alertas de estoque esgotado (/painel → Configurações → Estoque esgotado). */

/** Os itens em zero que dá para comprar no site, na ordem em que acabaram (os mais novos primeiro). */
const zerados = () =>
	Object.entries(verEstoques().itens)
		.filter(([id, x]) => x.qtd === 0 && itemNaLoja(id))
		.sort((a, b) => (b[1].zerado ?? 0) - (a[1].zerado ?? 0))
		.map(([id, x]) => ({ id, desde: x.zerado }));

export function resumoDosEsgotados(guildId: string): string {
	const c = lerConfig(guildId);
	return c.ativo ? `alertas ligados${c.erroDoCanal || erroDaLeitura ? ', com um aviso' : ''}` : 'alertas desligados';
}

export function painelEsgotados(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const canal = canalDeTexto(guild, c.canalId);
	const problema = c.canalId || c.ativo ? problemaDoCanalDosAlertas(guild) : null;
	const marcar = problemaDeMarcar(guild);
	const { lista: alertas, total } = verAlertas(guild.id);
	const naFila = alertas.filter((a) => !a.mensagem).length;
	const doSite = avisosDaLoja();
	const loja = !lojaConfigurada() ? 'não está conectada' : !c.ativo ? 'conectada' : erroDaLeitura ? `com problema desde <t:${segundos(erroDaLeitura.em)}:t>` : 'conferindo a cada minuto';
	const itens = Object.values(verEstoques().itens);
	const menuCanal = new ChannelSelectMenuBuilder().setCustomId(ID_ESG.canal).setChannelTypes(ChannelType.GuildText).setPlaceholder('Canal dos alertas (só administradores)').setMinValues(0).setMaxValues(1);
	if (canal) menuCanal.setDefaultChannels(canal.id);
	const menuCargo = new RoleSelectMenuBuilder().setCustomId(ID_ESG.cargo).setPlaceholder('Cargo para marcar (opcional)').setMinValues(0).setMaxValues(1);
	if (c.cargoId && guild.roles.cache.has(c.cargoId)) menuCargo.setDefaultRoles(c.cargoId);
	return painel(
		container([
			texto([`## ${icone('estoque')} Estoque esgotado`, '-# Uma mensagem no canal privado quando um produto, ou uma variação dele, chega a zero no site, com o botão **Editar estoque**.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problema || erroDaLeitura ? 'aviso' : 'ligar')} **Alertas** · ${c.ativo ? 'ligados' : 'desligados'}`,
					`${icone('loja')} **Loja** · ${loja}`,
					...(c.ativo && erroDaLeitura ? [`-# ${icone('aviso')} ${maiuscula(trecho(erroDaLeitura.motivo, 250))}.`] : []),
					...(c.ativo && !doSite.bom ? [`-# ${icone('info')} Sem os avisos da própria loja: ${trecho(doSite.motivo ?? '', 120)}. Continuo pelas vendas pagas e pela conferência geral.`] : []),
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}${naFila ? ` · ${plural(naFila, 'alerta esperando', 'alertas esperando')}` : ''}`,
					...(problema ? [`-# ${icone('aviso')} Falta ${problema}.`] : c.erroDoCanal ? [`-# ${icone('aviso')} ${trecho(c.erroDoCanal.motivo, 250)} · <t:${segundos(c.erroDoCanal.em)}:R>`] : []),
					`${icone('sino')} **Quem eu marco** · ${[c.todos && '@everyone', c.cargoId && `<@&${c.cargoId}>`].filter(Boolean).join(' e ') || 'ninguém'}${c.todos ? ' (só chega a quem vê o canal)' : ''}`,
					...(marcar ? [`-# ${icone('aviso')} ${maiuscula(marcar)}.`] : []),
					...(c.ativo ? [`${icone('pacote')} **Vigiando** · ${plural(itens.length, 'item', 'itens')}, ${plural(itens.filter((x) => !x.qtd).length, 'esgotado', 'esgotados')} agora`] : []),
					...(c.fora.length ? [`${icone('sem_sino')} **Sem alerta** · ${plural(c.fora.length, 'produto', 'produtos')}`] : []),
					`${icone('logs')} **Já avisei** · ${plural(total, 'esgotamento', 'esgotamentos')}`,
				].join('\n'),
			),
			linha(menuCanal),
			linha(menuCargo),
		]),
		linha(
			botao(ID_ESG.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(`${ID_ESG.lista}:0`, 'Esgotados agora', { emoji: icone('pacote'), desativado: !c.ativo }),
			botao(ID_ESG.produtos, 'Produtos sem alerta', { emoji: icone('sem_sino'), desativado: !lojaConfigurada() }),
			botao(ID_ESG.todos, c.todos ? 'Não marcar @everyone' : 'Marcar @everyone', { emoji: icone(c.todos ? 'sem_sino' : 'sino') }),
			...(canal ? [botao(ID_ESG.testar, 'Mandar um teste', { emoji: icone('teste') })] : [botao(ID_ESG.criarCanal, 'Criar o canal', { emoji: icone('canal') })]),
		),
		linha(
			botao(ID_ESG.atualizar, 'Conferir agora', { emoji: icone('repetir'), desativado: !c.ativo }),
			botao(`${ID_LOG.ver}:esgotados`, 'Registros', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. */
export function definirCanal(guild: Guild, id: string | null): string {
	mudarConfig(guild.id, (c) => Object.assign(c, { canalId: id, erroDoCanal: null }));
	postarJa(guild.id);
	if (!id) return bom('Tirei o canal. Os alertas esperam até você escolher outro.');
	const problema = problemaDoCanalDosAlertas(guild);
	return problema ? ruim(`escolhi <#${id}>, mas não escrevo ali ainda: falta ${problema}`) : bom(`Os alertas aparecem em <#${id}>.`);
}
export function definirCargo(guild: Guild, id: string | null): string {
	// O menu do Discord também mostra o @everyone, que tem o próprio botão
	const todos = id === guild.roles.everyone.id;
	mudarConfig(guild.id, (c) => (todos ? void (c.todos = true) : void (c.cargoId = id)));
	return bom(todos ? 'Marco @everyone em cada alerta.' : id ? `Marco <@&${id}> em cada alerta.` : 'Não marco nenhum cargo.');
}

/** Usa o canal privado que já existe com esse nome ou cria um. */
async function arrumarCanal(i: Interacao): Promise<string> {
	const existente = canalQueServe(i.guild, CANAL);
	const canal = existente && !visivelParaTodos(i.guild, existente) ? existente : await criarCanal(CANAL, i.member, i.memberPermissions);
	return definirCanal(i.guild, canal.id);
}

async function ligar(i: Componente): Promise<string> {
	const { guild } = i;
	const registrar = (ligado: boolean) => void registrarEvento(guild, 'esgotados.ajustes', { por: i.user.id, cor: ligado ? COR_DO_LOG.bom : COR_DO_LOG.atencao, linhas: [['O que mudou', `alertas de estoque ${ligado ? 'ligados' : 'desligados'}`]] });
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		descartarFila(guild.id);
		registrar(false);
		return bom('Desliguei. O que esgotar enquanto isso não gera alerta depois.');
	}
	// O estoque é o da loja do dono do bot: outro servidor onde o bot está não pode mexer nele
	if (!(await ehDonoDoBot(i.client, i.user.id))) return ruim('só o dono do bot liga os alertas: eles dão acesso ao estoque da loja');
	if (!lojaConfigurada()) return ruim('não liguei: conecte a loja antes, em **Produtos → Conectar loja**');
	let doCanal = '';
	if (!canalDeTexto(guild, lerConfig(guild.id).canalId)) {
		try {
			doCanal = ` ${await arrumarCanal(i)}`;
		} catch (e) {
			return ruim(`não liguei: não consegui criar o canal (${explicarErro(e)}). Escolha um no menu e tente de novo`);
		}
	}
	const problema = problemaDoCanalDosAlertas(guild);
	if (problema) return ruim(`não liguei: falta ${problema}`);
	try {
		await ligarAlertas(guild.id);
	} catch (e) {
		return ruim(`não liguei: não consegui ler o estoque da loja (${explicarErro(e)}). Tente de novo em alguns minutos`);
	}
	registrar(true);
	await rodadaDosEsgotados(i.client);
	const n = zerados().length;
	return `${bom('Liguei.')}${doCanal}${n ? `\n${icone('info')} ${plural(n, 'item já estava esgotado', 'itens já estavam esgotados')}: ${n === 1 ? 'ele não gera' : 'eles não geram'} alerta, mas ${n === 1 ? 'aparece' : 'aparecem'} em **Esgotados agora**.` : ''}`;
}

async function testar(guild: Guild): Promise<string> {
	const problema = problemaDoCanalDosAlertas(guild);
	if (problema) return ruim(`o teste não saiu: falta ${problema}`);
	try {
		await mandarExemplo(guild);
		return bom(`Mandei um exemplo em <#${lerConfig(guild.id).canalId}>, sem marcar ninguém. O botão do exemplo não funciona, porque o produto não existe.`);
	} catch (e) {
		return ruim(`o teste não saiu: ${explicarErro(e)}`);
	}
}

const POR_PAGINA = 25;
function painelLista(pagina: number): Painel {
	const cat = buscarCatalogo.agora();
	const partes = emPartes(zerados(), POR_PAGINA);
	const p = Math.min(Math.max(0, pagina || 0), Math.max(0, partes.length - 1));
	const daPagina = (partes[p] ?? []).map((x) => ({ ...x, ...nomesDoItem(cat, x.id) }));
	const total = partes.reduce((n, x) => n + x.length, 0);
	return painel(
		container([
			texto([`## ${icone('pacote')} Esgotados agora`, total ? `-# ${plural(total, 'item sem estoque', 'itens sem estoque')} no site. Escolha um para editar o estoque dele.` : bom('Nada esgotado: todos os itens à venda têm estoque.')].join('\n')),
			...(daPagina.length
				? [
						separador(),
						texto(daPagina.map((x) => `${icone('seta')} **${trecho(x.produto, 45)}**${x.campo ? ` · ${trecho(x.campo, 60)}` : ''}`).join('\n')),
						linha(lista(ID_ESG.abrirDaLista, ...daPagina.map((x) => opcao(x.id, encurtar(x.campo ?? x.produto, 100), { ...(x.campo ? { descricao: x.produto } : {}) }))).setPlaceholder('Editar o estoque de…')),
					]
				: []),
		]),
		linha(
			...(partes.length > 1 ? [botao(`${ID_ESG.lista}:${p - 1}`, 'Anterior', { desativado: !p }), botao(`${ID_ESG.lista}:${p + 1}`, `Próxima (${p + 1} de ${partes.length})`, { desativado: p >= partes.length - 1 })] : []),
			voltarPara(ID_ESG.inicio),
		),
	);
}

/** Os menus que cabem numa tela: 100 produtos. */
const MENUS = 4;
async function painelProdutos(guild: Guild, aviso?: string): Promise<Painel> {
	const { fora } = lerConfig(guild.id);
	const cat = await buscarCatalogo().catch(() => buscarCatalogo.agora());
	if (!cat) return painel(container([texto(ruim('não consegui ler os produtos da loja agora. Tente de novo em um minuto'))]), linha(voltarPara(ID_ESG.inicio)));
	const produtos = cat.produtos.filter((p) => p.active || fora.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
	const partes = emPartes(produtos, 25);
	return painel(
		container([
			texto([`## ${icone('sem_sino')} Produtos sem alerta`, '-# Os marcados não geram alerta quando acabam. Serve para o que se vende uma vez só, como contas únicas.', ...(aviso ? [aviso] : [])].join('\n')),
			...(partes.length
				? partes.slice(0, MENUS).map((dela, k) =>
						linha(
							lista(`${ID_ESG.fora}:${k}`, ...dela.map((p) => opcao(p.id, encurtar(p.name, 100), { padrao: fora.includes(p.id) })))
								.setMinValues(0)
								.setMaxValues(dela.length)
								.setPlaceholder(partes.length > 1 ? `Produtos, parte ${k + 1} de ${partes.length}` : 'Escolha os produtos'),
						),
					)
				: [texto('A loja não tem produtos.')]),
		]),
		linha(voltarPara(ID_ESG.inicio)),
	);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('esg:')) return false;
	if (await tratarEdicao(i)) return true;
	if (i.isModalSubmit()) return false;
	const { guild } = i;
	const inicio = (aviso?: string) => mostrar(i, painelEsgotados(i.member, aviso));
	const [, , extra] = i.customId.split(':');
	switch (i.customId.split(':').slice(0, 2).join(':')) {
		case ID_ESG.inicio:
			await inicio();
			break;
		case ID_ESG.canal:
			if (i.isChannelSelectMenu()) await inicio(definirCanal(guild, i.values[0] ?? null));
			break;
		case ID_ESG.cargo:
			if (i.isRoleSelectMenu()) await inicio(definirCargo(guild, i.values[0] ?? null));
			break;
		case ID_ESG.todos: {
			const { todos } = mudarConfig(guild.id, (c) => void (c.todos = !c.todos));
			await inicio(bom(todos ? 'Marco @everyone em cada alerta.' : 'Não marco mais @everyone.'));
			break;
		}
		case ID_ESG.ligar:
			await i.deferUpdate();
			await inicio(await ligar(i));
			break;
		case ID_ESG.criarCanal:
			await i.deferUpdate();
			await inicio(await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
			break;
		case ID_ESG.testar:
			await i.deferUpdate();
			await inicio(await testar(guild));
			break;
		case ID_ESG.atualizar:
			await i.deferUpdate();
			verJa(true);
			postarJa(guild.id);
			await rodadaDosEsgotados(i.client);
			await inicio();
			break;
		case ID_ESG.lista:
			await mostrar(i, painelLista(Number(extra)));
			break;
		case ID_ESG.abrirDaLista:
			if (!i.isStringSelectMenu()) return false;
			await i.deferUpdate();
			await mostrar(i, await painelEditar(i.values[0]));
			break;
		case ID_ESG.produtos:
			await i.deferUpdate();
			await mostrar(i, await painelProdutos(guild));
			break;
		case ID_ESG.fora: {
			if (!i.isStringSelectMenu()) return false;
			await i.deferUpdate();
			const doMenu = new Set(opcoesDoMenu(i));
			const { fora } = mudarConfig(guild.id, (c) => void (c.fora = [...c.fora.filter((id) => !doMenu.has(id)), ...i.values]));
			await mostrar(i, await painelProdutos(guild, bom(fora.length ? `${plural(fora.length, 'produto', 'produtos')} sem alerta.` : 'Todos os produtos geram alerta.')));
			break;
		}
		default:
			return false;
	}
	return true;
}
