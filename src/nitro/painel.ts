import { ButtonStyle, CheckboxBuilder, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { ID_PAINEL } from '../painel/ids';
import { bom, plural, ruim, voltarPara } from '../util/texto';
import { botao, campo, container, lerInteiro, linha, lista, maiuscula, marcado, mostrar, opcao, painel, rotulo, separador, texto, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { corHex, explicarErro, lerCorHex } from '../util/validacao';
import { criarTeste } from './acoes';
import { abrirBanco, problemaDoBanco } from './banco';
import { faltaParaOsCanais } from './canais';
import * as cliques from './cliques';
import { COR_PADRAO, DEPOIS, LIMITES, MAX_TEXTO, TEXTOS, ehDepois, lerConfig, mudarConfig, type Textos } from './dados';
import { cargosDosEntregadores } from './equipe';
import { ID_NITRO, ID_NTR } from './ids';
import { contar, mudarPrazoDosArquivados, refazerPendentes, verPedido } from './pedidos';
import { rodadaDaFila } from './rodada';
import { buscarJa, situacaoDoSite } from './site';
import { numerosDaFila, painelPedido } from './telas';

/** O painel da fila de entregas do Nitro (/painel → Fila de Nitro). */

/** O Discord aceita 500 canais por servidor: aviso antes. */
const PERTO_DO_LIMITE = 450;

export function resumoDaFila(guildId: string): string {
	if (problemaDoBanco()) return 'parada: o banco não abriu';
	const c = contar(guildId);
	const pendentes = c.aguardando + c.em_atendimento + c.em_entrega + c.problema;
	const fila = pendentes ? plural(pendentes, 'pedido na fila', 'pedidos na fila') : 'ninguém na fila';
	return lerConfig(guildId).ativo ? fila : pendentes ? `desligada, com ${fila}` : 'desligada';
}

/** O que impede a fila de funcionar direito, uma linha para cada coisa. */
export function problemasDaFila(guild: Guild): string[] {
	const c = lerConfig(guild.id);
	const banco = problemaDoBanco();
	const falta = faltaParaOsCanais(guild);
	const canais = guild.channels.cache.size;
	const comErro = banco ? 0 : contar(guild.id).comErro;
	return [
		...(banco ? [`o banco dos pedidos não abriu (${banco})`] : []),
		...(falta.length ? [`falta ao bot a permissão ${falta.join(', ')}`] : []),
		...(cargosDosEntregadores(guild).length ? [] : ['nenhum cargo de entregador escolhido: só os administradores veem os canais']),
		...(comErro ? [`${plural(comErro, 'pedido está', 'pedidos estão')} com um problema no canal: abra a fila`] : []),
		...(canais >= PERTO_DO_LIMITE && c.depois !== 'apagar' ? [`o servidor tem ${canais} dos 500 canais que o Discord permite: apague os arquivados antigos em **Ajustes**`] : []),
	];
}

export function painelNitro(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const site = situacaoDoSite(guild.id);
	const problemas = problemasDaFila(guild);
	const [minutos, dias] = [c.espera, c.apagarDepois];
	const depois = `${DEPOIS[c.depois].nome}${c.depois === 'manter' ? '' : minutos ? ` · ${plural(minutos, 'minuto', 'minutos')} depois` : c.depois === 'apagar' ? ' · 10 minutos depois' : ' · na hora'}${dias && c.depois !== 'apagar' && c.depois !== 'manter' ? ` · os arquivados somem em ${plural(dias, 'dia', 'dias')}` : ''}`;
	const cargos = cargosDosEntregadores(guild);
	const categoria = (id: string | null, nome: string) => (id && guild.channels.cache.has(id) ? `<#${id}>` : `**${nome}**, que eu crio sozinho`);
	const mudou = Object.keys(c.textos).length > 0 || c.cor !== null;
	return painel(
		container([
			texto([`## ${icone('entrega')} FILA DE ENTREGAS DO NITRO`, '-# Cada compra de Nitro aprovada no site abre um canal privado, com o cliente e os entregadores.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problemas.length || !site.bom ? 'aviso' : 'ligar')} **Fila** · ${c.ativo ? 'ligada' : 'desligada: os pedidos novos esperam no site'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					`${icone('arquivo')} **Pendentes** · ${categoria(c.categoriaId, '📂 FILA DE ESPERA')}`,
					`${icone('pacote')} **Finalizados** · ${categoria(c.arquivoId, '📁 PEDIDOS FINALIZADOS')}`,
					`${icone('historico')} **Depois da entrega** · ${depois}`,
					`${icone('suporte')} **Entregadores** · ${cargos.length ? cargos.map((id) => `<@&${id}>`).join(' ') : 'nenhum cargo'}${c.marcar && cargos.length ? ' · marcados em cada pedido novo' : ''}`,
					...problemas.map((p) => `-# ${icone('aviso')} ${maiuscula(p)}.`),
				].join('\n'),
			),
			...(problemaDoBanco() ? [] : [separador(), texto(numerosDaFila(guild.id))]),
			linha(new RoleSelectMenuBuilder().setCustomId(ID_NITRO.cargos).setPlaceholder('Cargos dos entregadores').setMinValues(0).setMaxValues(LIMITES.entregadores).setDefaultRoles(cargos)),
			linha(lista(ID_NITRO.depois, ...Object.entries(DEPOIS).map(([id, d]) => opcao(id, d.nome, { descricao: d.descricao, padrao: id === c.depois }))).setPlaceholder('Depois da entrega')),
		]),
		linha(
			botao(ID_NITRO.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(`${ID_NTR.fila}:fila:0`, 'Abrir a fila', { estilo: ButtonStyle.Primary, emoji: icone('entrega') }),
			botao(ID_NITRO.testar, 'Pedido de teste', { emoji: icone('teste') }),
			botao(ID_NITRO.atualizar, 'Atualizar', { emoji: icone('repetir') }),
		),
		linha(
			botao(ID_NITRO.ajustes, 'Ajustes', { emoji: icone('configuracoes') }),
			botao(ID_NITRO.textos, 'Textos e cor', { emoji: icone('editar') }),
			...(mudou ? [botao(ID_NITRO.padrao, 'Voltar ao padrão', { emoji: icone('restaurar') })] : []),
			botao(`${ID_LOG.ver}:nitro`, 'Canal de registros', { emoji: icone('logs') }),
			voltarPara(ID_PAINEL.inicio),
		),
	);
}

const registrarAjuste = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'nitro.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

/** Escolhe os cargos dos entregadores, por aqui ou por Configurações → Cargos. Os canais abertos são acertados na próxima volta do relógio. */
export function definirEntregadores(guild: Guild, ids: string[]): string {
	const servem = ids.filter((id) => id !== guild.id && !guild.roles.cache.get(id)?.managed);
	mudarConfig(guild.id, (c) => void (c.entregadores = servem.slice(0, LIMITES.entregadores)));
	const recusados = ids.length - servem.length;
	const fora = recusados ? `\n${icone('info')} Deixei de fora ${recusados === 1 ? 'um cargo que não serve' : `${recusados} cargos que não servem`}: @everyone e os cargos de bots.` : '';
	return `${servem.length ? bom(`${servem.map((id) => `<@&${id}>`).join(' ')} ${servem.length === 1 ? 'entrega' : 'entregam'} os pedidos. Os canais abertos mudam em instantes.`) : bom('Nenhum cargo de entregador. Só os administradores veem os canais.')}${fora}`;
}

/** Escolhe a categoria dos pendentes ou a dos finalizados (sem nenhuma, eu acho pelo nome ou crio). */
export function definirCategoria(guild: Guild, qual: 'categoriaId' | 'arquivoId', id: string | null): string {
	mudarConfig(guild.id, (c) => void (c[qual] = id));
	return bom(id ? `Os próximos canais vão para <#${id}>. Os que já existem ficam onde estão.` : 'Sem categoria escolhida: eu acho pelo nome ou crio.');
}

async function ligar(i: Componente): Promise<string> {
	const { guild } = i;
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		registrarAjuste(guild, i.user.id, 'fila desligada', COR_DO_LOG.atencao);
		return bom('Desliguei. Os canais abertos continuam funcionando, e os pedidos novos esperam no site.');
	}
	if (problemaDoBanco() && !abrirBanco()) return ruim(`não liguei: o banco dos pedidos não abre (${problemaDoBanco()})`);
	const falta = faltaParaOsCanais(guild);
	if (falta.length) return ruim(`não liguei: falta ao bot a permissão ${falta.join(', ')}`);
	mudarConfig(guild.id, (c) => Object.assign(c, { ativo: true, desde: c.desde ?? Date.now() }));
	registrarAjuste(guild, i.user.id, 'fila ligada', COR_DO_LOG.bom);
	buscarJa();
	await rodadaDaFila(i.client);
	const site = situacaoDoSite(guild.id);
	return [bom('Liguei.'), ...(site.bom ? [] : [`${icone('info')} Site: ${site.texto}.`]), ...(cargosDosEntregadores(guild).length ? [] : [`${icone('info')} Escolha os cargos dos entregadores no menu.`])].join('\n');
}

async function testar(i: Componente): Promise<Painel> {
	if (problemaDoBanco()) return painelNitro(i.member, ruim(`o banco dos pedidos não abre (${problemaDoBanco()})`));
	try {
		const { id, erro } = await criarTeste(i.guild, i.member);
		const p = verPedido(i.guildId, id);
		if (p) return painelPedido(i.member, p, erro ? ruim(`o teste não saiu: ${erro}`) : bom(`Criei um pedido de teste com você no lugar do cliente. Veja em <#${p.canal}> e apague quando terminar.`));
	} catch (e) {
		return painelNitro(i.member, ruim(`o teste não saiu: ${explicarErro(e)}`));
	}
	return painelNitro(i.member);
}

function modalDosAjustes(guildId: string) {
	const c = lerConfig(guildId);
	return new ModalBuilder()
		.setCustomId(ID_NITRO.ajustes)
		.setTitle('Ajustes da fila')
		.addLabelComponents(
			rotulo('Minutos até arquivar ou apagar', `Contados da entrega. 0 = na hora (para apagar, no mínimo 10). Até ${LIMITES.espera[1].toLocaleString('pt-BR')}.`).setTextInputComponent(campo('espera', { obrigatorio: true, max: 6, valor: String(c.espera) })),
			rotulo('Dias até apagar os canais arquivados', `A conversa fica nos registros. 0 = nunca apagar. Até ${LIMITES.apagarDepois[1]}.`).setTextInputComponent(campo('apagar', { obrigatorio: true, max: 3, valor: String(c.apagarDepois) })),
			rotulo('Marcar os entregadores', 'Menciona os cargos deles em cada pedido novo.').setCheckboxComponent(new CheckboxBuilder().setCustomId('marcar').setDefault(c.marcar)),
			rotulo('Assumir ao escrever no canal', 'O pedido passa para "Em atendimento" quando um entregador escreve nele.').setCheckboxComponent(new CheckboxBuilder().setCustomId('assumir').setDefault(c.assumirAoEscrever)),
		);
}

const DOS_TEXTOS: Record<keyof Textos, [string, string]> = {
	topo: ['Texto em cima do cartão', '{cliente} marca o cliente. Também valem {pedido} e {produto}.'],
	titulo: ['Título do cartão', 'Ex.: 📦 Pagamento confirmado'],
	entrega: ['Texto da entrega manual', 'Aparece no fim do cartão, enquanto o pedido espera.'],
	fim: ['Mensagem depois da entrega', 'Vai no canal quando alguém confirma a entrega.'],
};
const CAMPOS_DE_TEXTO = Object.keys(DOS_TEXTOS) as (keyof Textos)[];

function modalDosTextos(guildId: string) {
	const c = lerConfig(guildId);
	return new ModalBuilder()
		.setCustomId(ID_NITRO.textos)
		.setTitle('Textos e cor')
		.addLabelComponents(
			...CAMPOS_DE_TEXTO.map((t) => rotulo(...DOS_TEXTOS[t]).setTextInputComponent(campo(t, { longo: t !== 'titulo', max: MAX_TEXTO[t], valor: c.textos[t] ?? TEXTOS[t] }))),
			rotulo('Cor da barra do cartão', 'Em hexadecimal, enquanto o pedido espera.').setTextInputComponent(campo('cor', { max: 7, valor: corHex(c.cor ?? COR_PADRAO) })),
		);
}

function salvarAjustes(i: ModalSubmitInteraction<'cached'>): string {
	const espera = lerInteiro(valorDoCampo(i, 'espera'), ...LIMITES.espera);
	const apagarDepois = lerInteiro(valorDoCampo(i, 'apagar'), ...LIMITES.apagarDepois);
	if (espera === null) return ruim(`não salvei: os minutos vão de ${LIMITES.espera[0]} a ${LIMITES.espera[1].toLocaleString('pt-BR')}`);
	if (apagarDepois === null) return ruim(`não salvei: os dias vão de ${LIMITES.apagarDepois[0]} a ${LIMITES.apagarDepois[1]}`);
	const outroPrazo = lerConfig(i.guildId).apagarDepois !== apagarDepois;
	mudarConfig(i.guildId, (c) => Object.assign(c, { espera, apagarDepois, marcar: marcado(i, 'marcar'), assumirAoEscrever: marcado(i, 'assumir') }));
	registrarAjuste(i.guild, i.user.id, 'ajustes da fila');
	const vencidos = outroPrazo && !problemaDoBanco() ? mudarPrazoDosArquivados(i.guildId, apagarDepois) : 0;
	return `${bom('Salvei.')}${vencidos ? `\n${icone('aviso')} ${plural(vencidos, 'canal arquivado já passou', 'canais arquivados já passaram')} desse prazo: apago daqui a 24 horas, com a conversa nos registros.` : ''}`;
}

function salvarTextos(i: ModalSubmitInteraction<'cached'>): string {
	const escrita = valorDoCampo(i, 'cor').trim();
	const cor = escrita ? lerCorHex(escrita) : COR_PADRAO;
	if (cor === null) return ruim('não salvei: a cor vai em hexadecimal, como #ffffff');
	// Só guardo o que mudou: um texto igual ao padrão acompanha o padrão
	const textos = Object.fromEntries(CAMPOS_DE_TEXTO.map((t) => [t, valorDoCampo(i, t).trim()]).filter(([t, v]) => v && v !== TEXTOS[t as keyof Textos])) as Partial<Textos>;
	mudarConfig(i.guildId, (c) => Object.assign(c, { textos, cor: cor === COR_PADRAO ? null : cor }));
	registrarAjuste(i.guild, i.user.id, 'textos e cor da mensagem');
	return refazerMensagens(i.guildId, 'Salvei.');
}
/** Os canais abertos mostram os textos novos na próxima volta do relógio. */
function refazerMensagens(guildId: string, certo: string): string {
	const n = problemaDoBanco() ? 0 : refazerPendentes(guildId);
	return bom(n ? `${certo} ${plural(n, 'canal aberto muda', 'canais abertos mudam')} em instantes.` : certo);
}

async function tratarDaqui(i: Interacao): Promise<unknown> {
	const inicio = (aviso?: string) => mostrar(i, painelNitro(i.member, aviso));
	if (i.isModalSubmit()) return inicio(i.customId === ID_NITRO.textos ? salvarTextos(i) : salvarAjustes(i));
	switch (i.customId) {
		case ID_NITRO.atualizar:
			await i.deferUpdate();
			buscarJa();
			await rodadaDaFila(i.client);
			return inicio();
		case ID_NITRO.ligar:
			await i.deferUpdate();
			return inicio(await ligar(i));
		case ID_NITRO.cargos: {
			if (!i.isRoleSelectMenu()) return;
			const aviso = definirEntregadores(i.guild, i.values);
			registrarAjuste(i.guild, i.user.id, `entregadores: ${cargosDosEntregadores(i.guild).map((id) => `<@&${id}>`).join(' ') || 'nenhum'}`);
			return inicio(aviso);
		}
		case ID_NITRO.depois: {
			const depois = i.isStringSelectMenu() ? i.values[0] : '';
			if (!ehDepois(depois)) return inicio();
			mudarConfig(i.guildId, (c) => void (c.depois = depois));
			registrarAjuste(i.guild, i.user.id, `depois da entrega: ${DEPOIS[depois].nome}`);
			return inicio(bom(`${DEPOIS[depois].nome}. Vale a partir de agora: os canais já arquivados não mudam.`));
		}
		case ID_NITRO.testar:
			await i.deferUpdate();
			return mostrar(i, await testar(i));
		case ID_NITRO.ajustes:
			return i.showModal(modalDosAjustes(i.guildId));
		case ID_NITRO.textos:
			return i.showModal(modalDosTextos(i.guildId));
		case ID_NITRO.padrao:
			mudarConfig(i.guildId, (c) => Object.assign(c, { textos: {}, cor: null }));
			registrarAjuste(i.guild, i.user.id, 'textos e cor de volta ao padrão');
			return inicio(refazerMensagens(i.guildId, 'Os textos e a cor voltaram ao padrão.'));
		default:
			return inicio();
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith('ntr:')) return cliques.tratarComponente(i);
	if (!i.customId.startsWith('nitro:')) return false;
	await tratarDaqui(i);
	return true;
}
