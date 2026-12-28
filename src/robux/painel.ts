import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ModalBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { canalPublico } from '../encomendas/canal';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { canalQueServe, criarCanal, visivelParaTodos } from '../painel/canais-automaticos';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import * as pedidos from '../pedidos/dados';
import { leituraDosPedidos, lerPedidosDaLoja } from '../pedidos/leitura';
import { faltaDoSite } from '../pedidos/site';
import { podeUsar } from '../permissoes';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { botao, campo, canalDeTexto, container, emCodigo, linha, maiuscula, painel, responder, rotulo, segurar, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { problema } from './banco';
import { emRobux } from './campos';
import { CANAL, abrirBanco, mandarJa, mandarTeste, problemaDoCanalDoRobux, rodadaDoRobux } from './canal';
import { verCompra } from './compras';
import { contar, ehFiltro, largarAntigas, pedirAvisos, procurar, totais } from './consultas';
import { DIA, lerConfig, mudarConfig } from './dados';
import { ID_RBX } from './ids';
import { conferirPedidosJa } from './loja';
import { dinheiro, pedidoDa } from './mensagem';
import { painelCompra, painelCompras, painelRecebidos } from './telas';

/** O painel das Compras de Robux (/painel → Configurações → Compras de Robux). */

const SEM_BANCO = () => `o banco das compras não abriu (${problema()})`;
/** As compras vêm dos Pedidos do site: sem eles, nada chega aqui. */
export function situacaoDoSite(guildId: string): { bom: boolean; texto: string } {
	const falta = faltaDoSite(guildId);
	if (falta.length) return { bom: false, texto: `falta ${falta.join(' e ')}` };
	const lido = leituraDosPedidos();
	if (!lido) return { bom: true, texto: 'ainda não li os pedidos' };
	return lido.motivo ? { bom: false, texto: `${trecho(lido.motivo, 200)} · <t:${segundos(lido.em)}:R>` } : { bom: true, texto: `lido <t:${segundos(lido.em)}:R>` };
}

/** O que atrapalha as compras, uma linha para cada coisa. */
export function problemasDoRobux(guild: Guild): string[] {
	const { ativo, canalId, erroDoCanal } = lerConfig(guild.id);
	const doCanal = canalId || ativo ? problemaDoCanalDoRobux(guild) : null;
	return [
		...(problema() ? [SEM_BANCO()] : []),
		...(doCanal ? [`falta ${doCanal}`] : erroDoCanal ? [`${trecho(erroDoCanal.motivo, 250)} · <t:${segundos(erroDoCanal.em)}:R>`] : []),
		...(canalId && pedidos.canalDe(guild.id, 'robux') === canalId && pedidos.estaLigado(guild.id, 'robux') ? ['os Pedidos do site também avisam nesse canal: cada compra aparece duas vezes. Troque um dos dois, ou desligue o de lá'] : []),
	];
}

export function resumoDoRobux(guild: Guild): string {
	if (problema()) return 'paradas: o banco não abriu';
	if (!lerConfig(guild.id).ativo) return 'desligadas';
	const { falhas } = contar(guild.id);
	return `ligadas${falhas ? `, com ${plural(falhas, 'mensagem que não saiu', 'mensagens que não saíram')}` : problemasDoRobux(guild).length || !situacaoDoSite(guild.id).bom ? ', com um aviso' : ''}`;
}

const NOS_TOTAIS = 30;
function linhasDosNumeros(guildId: string): string[] {
	const n = contar(guildId);
	const partes = [n.entregar && `${n.entregar.toLocaleString('pt-BR')} esperando a entrega`, n.esperando && plural(n.esperando, 'mensagem na fila', 'mensagens na fila'), n.falhas && plural(n.falhas, 'mensagem não saiu', 'mensagens não saíram')].filter(Boolean);
	const soma = totais(guildId, Date.now() - NOS_TOTAIS * DIA).map((t) => `${dinheiro(t.valor, t.moeda)} em ${plural(t.compras, 'compra', 'compras')}${t.robux ? ` (${emRobux(t.robux)})` : ''}`);
	return [`${icone('moedas')} **Compras** · ${n.compras ? `${n.compras.toLocaleString('pt-BR')} guardadas` : 'nenhuma ainda'}${partes.length ? ` · ${partes.join(' · ')}` : ''}`, ...(soma.length ? [`${icone('dinheiro')} **Últimos ${NOS_TOTAIS} dias** · ${soma.join(' · ')}`] : [])];
}

export function painelRobux(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const canal = canalDeTexto(guild, c.canalId);
	const problemas = problemasDoRobux(guild);
	const site = situacaoDoSite(guild.id);
	const semBanco = !!problema();
	const parou = !semBanco && (contar(guild.id).falhas > 0 || !!c.erroDoCanal);
	const menu = new ChannelSelectMenuBuilder().setCustomId(ID_RBX.canal).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setPlaceholder('Canal das compras de Robux').setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	return painel(
		container([
			texto([`## ${icone('moedas')} Compras de Robux`, '-# Cada compra aprovada no site vira uma mensagem no canal, com a skin do cliente no Roblox.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problemas.length || !site.bom ? 'aviso' : 'ligar')} **Mensagens no canal** · ${c.ativo ? 'ligadas' : 'desligadas'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}`,
					...(canal && canalPublico(guild, canal) ? [`-# ${icone('info')} Todo mundo vê esse canal: as mensagens saem sem o cliente e sem o número do pedido.`] : []),
					`${icone('usuario')} **Skin** · ${c.skin === 'lado' ? 'ao lado do título' : 'grande, embaixo do título'}`,
					...(semBanco ? [] : linhasDosNumeros(guild.id)),
					...problemas.map((p) => `-# ${icone('aviso')} ${maiuscula(p)}.`),
				].join('\n'),
			),
			linha(menu),
		]),
		linha(
			botao(ID_RBX.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(`${ID_RBX.compras}:todas:0`, 'Ver as compras', { estilo: ButtonStyle.Primary, emoji: icone('moedas'), desativado: semBanco }),
			canal ? botao(ID_RBX.testar, 'Mandar um teste', { emoji: icone('teste') }) : botao(ID_RBX.criarCanal, 'Criar o canal', { emoji: icone('canal') }),
			botao(ID_RBX.skin, c.skin === 'lado' ? 'Skin grande' : 'Skin ao lado', { emoji: icone('usuario') }),
			...(parou ? [botao(ID_RBX.repetir, 'Tentar de novo', { emoji: icone('repetir') })] : []),
		),
		linha(
			botao(`${ID_RBX.recebidos}:0`, 'Avisos do site', { emoji: icone('link'), desativado: semBanco }),
			botao(`${ID_LOG.ver}:robux`, 'Canal de registros', { emoji: icone('logs') }),
			botao(ID_RBX.atualizar, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

const registrarAjuste = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'robux.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. */
export function definirCanal(guild: Guild, id: string | null): string {
	mudarConfig(guild.id, (c) => Object.assign(c, { canalId: id, erroDoCanal: null }));
	mandarJa(guild.id);
	if (!id) return bom('Tirei o canal. As compras novas esperam até você escolher outro.');
	const falta = problemaDoCanalDoRobux(guild);
	return falta ? ruim(`escolhi <#${id}>, mas não escrevo ali ainda: falta ${falta}`) : bom(`As compras de Robux aparecem em <#${id}>.`);
}

/** Usa o canal privado que já existe com esse nome ou cria um. */
async function arrumarCanal(i: Interacao): Promise<string> {
	const existente = canalQueServe(i.guild, CANAL);
	const canal = existente && !visivelParaTodos(i.guild, existente) ? existente : await criarCanal(CANAL, i.member, i.memberPermissions);
	return definirCanal(i.guild, canal.id);
}

async function ligar(i: Componente): Promise<string> {
	const { guild } = i;
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		registrarAjuste(guild, i.user.id, 'mensagens das compras desligadas', COR_DO_LOG.atencao);
		return bom('Desliguei. Continuo guardando as compras, sem mandar mensagem.');
	}
	if (problema() && !abrirBanco()) return ruim(`não liguei: ${SEM_BANCO()}`);
	let doCanal = '';
	if (!canalDeTexto(guild, lerConfig(guild.id).canalId)) {
		try {
			doCanal = ` ${await arrumarCanal(i)}`;
		} catch (e) {
			return ruim(`não liguei: não consegui criar o canal (${explicarErro(e)}). Escolha um no menu e tente de novo`);
		}
	}
	const falta = problemaDoCanalDoRobux(guild);
	if (falta) return ruim(`não liguei: falta ${falta}`);
	largarAntigas(guild.id);
	mudarConfig(guild.id, (c) => Object.assign(c, { ativo: true, desde: c.desde ?? Date.now() }));
	registrarAjuste(guild, i.user.id, 'mensagens das compras ligadas', COR_DO_LOG.bom);
	await verAgora(i);
	const site = situacaoDoSite(guild.id);
	return `${bom('Liguei. Vale para as compras aprovadas a partir de agora.')}${doCanal}${site.bom ? '' : `\n${icone('info')} Site: ${site.texto}.`}`;
}

/** Lê o site e manda o que falta, sem esperar o relógio. */
async function verAgora(i: Interacao) {
	await lerPedidosDaLoja(i.client);
	conferirPedidosJa();
	mandarJa(i.guildId);
	await rodadaDoRobux(i.client);
}

async function testar(i: Componente): Promise<string> {
	const falta = problemaDoCanalDoRobux(i.guild);
	if (falta) return ruim(`o teste não saiu: falta ${falta}`);
	try {
		const comSkin = await mandarTeste(i.guild, i.user.id);
		return bom(`Mandei um exemplo em <#${lerConfig(i.guildId).canalId}>.${comSkin ? '' : ' O Roblox não respondeu, e ele foi sem a skin: numa compra de verdade, eu volto para colocar.'}`);
	} catch (e) {
		return ruim(`o teste não saiu: ${explicarErro(e)}`);
	}
}

/** Manda de novo o que não saiu: tudo, ou uma compra só (e aí também o que não era para sair). */
async function repetir(i: Interacao, compra: string | null = null): Promise<string> {
	if (!lerConfig(i.guildId).ativo) return ruim('ligue as mensagens primeiro, em **Ajustes**');
	const n = pedirAvisos(i.guildId, { compra, semAviso: !!compra });
	if (!n) return `${icone('info')} Não há mensagem para mandar de novo.`;
	const qual = compra && verCompra(i.guildId, compra);
	registrarAjuste(i.guild, i.user.id, `${plural(n, 'mensagem pedida', 'mensagens pedidas')} de novo${qual ? `, do pedido ${emCodigo(pedidoDa(qual), 70)}` : ''}`);
	await verAgora(i);
	return bom(`Pedi ${plural(n, 'mensagem', 'mensagens')} de novo. O que aconteceu com ${n === 1 ? 'ela' : 'cada uma'} aparece na compra.`);
}

const modalDaBusca = () =>
	new ModalBuilder()
		.setCustomId(ID_RBX.procurar)
		.setTitle('Procurar uma compra')
		.addLabelComponents(rotulo('Pedido, conta do Roblox ou cliente', 'O número ou o ID da compra, o usuário ou User ID do Roblox, ou o ID do Discord de quem comprou.').setTextInputComponent(campo('busca', { obrigatorio: true, max: 80, dica: 'Ex.: ROBLOX-0012 ou lorena_rbx' })));

const so = (t: string): Painel => painel(container([texto(t)]));

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('rbx:')) return false;
	await tratar(i);
	return true;
}

async function tratar(i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const [, nome, x = '', y = ''] = i.customId.split(':');
	const acao = `rbx:${nome}`;
	const inicio = (aviso?: string) => responder(i, painelRobux(member, aviso));

	// Os ajustes funcionam mesmo sem o banco
	if (!i.isModalSubmit()) {
		switch (acao) {
			case ID_RBX.inicio:
				return inicio();
			case ID_RBX.canal:
				return i.isChannelSelectMenu() ? inicio(definirCanal(guild, i.values[0] ?? null)) : inicio();
			case ID_RBX.skin: {
				const skin = lerConfig(guild.id).skin === 'lado' ? 'grande' : 'lado';
				mudarConfig(guild.id, (c) => void (c.skin = skin));
				return inicio(bom(`Nas próximas mensagens, a skin aparece ${skin === 'lado' ? 'ao lado do título' : 'grande, embaixo do título'}.`));
			}
			case ID_RBX.ligar:
				await segurar(i);
				return inicio(await ligar(i));
			case ID_RBX.criarCanal:
				await segurar(i);
				return inicio(await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
			case ID_RBX.testar:
				await segurar(i);
				return inicio(await testar(i));
			case ID_RBX.atualizar:
				await segurar(i);
				await verAgora(i);
				return inicio();
		}
	}

	if (problema()) return responder(i, so(ruim(SEM_BANCO())));
	switch (acao) {
		case ID_RBX.repetir:
			await segurar(i);
			return inicio(await repetir(i));
		case ID_RBX.recebidos:
			return responder(i, painelRecebidos(guild.id, Number(x) || 0));
		case ID_RBX.compras:
			return responder(i, painelCompras(guild.id, ehFiltro(x) ? x : 'todas', Number(y) || 0));
		case ID_RBX.filtro: {
			const [filtro] = i.isStringSelectMenu() ? i.values : [];
			return responder(i, painelCompras(guild.id, ehFiltro(filtro) ? filtro : 'todas'));
		}
		case ID_RBX.procurar: {
			if (!i.isModalSubmit()) return i.showModal(modalDaBusca());
			const busca = valorDoCampo(i, 'busca');
			const achados = procurar(guild.id, busca);
			if (achados.length === 1) return responder(i, painelCompra(achados[0]));
			return responder(i, achados.length ? painelCompras(guild.id, 'todas', 0, { achados }) : painelCompras(guild.id, 'todas', 0, { aviso: ruim(`não achei nenhuma compra com ${emCodigo(busca, 60)}`) }));
		}
		case ID_RBX.abrir:
		case ID_RBX.ver:
		case ID_RBX.avisar: {
			const id = acao === ID_RBX.abrir ? (i.isStringSelectMenu() ? i.values[0] : '') : x;
			const compra = verCompra(guild.id, id);
			if (!compra) return responder(i, painelCompras(guild.id, 'todas', 0, { aviso: ruim('essa compra não está mais guardada') }));
			if (acao !== ID_RBX.avisar) return responder(i, painelCompra(compra));
			await segurar(i);
			const aviso = await repetir(i, id);
			return responder(i, painelCompra(verCompra(guild.id, id) ?? compra, aviso));
		}
		default:
			return inicio();
	}
}
