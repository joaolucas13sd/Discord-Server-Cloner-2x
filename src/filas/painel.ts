import { ButtonStyle, ChannelSelectMenuBuilder, CheckboxBuilder, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG } from '../logs/registrar';
import { ID_PAINEL } from '../painel/ids';
import { bom, plural, ruim, voltarPara } from '../util/texto';
import { TIPOS_DE_CANAL, botao, campo, canalDeTexto, container, encurtar, lerInteiro, linha, lista, maiuscula, marcado, mostrar, opcao, painel, rotulo, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { corHex, explicarErro, lerCorHex } from '../util/validacao';
import { criarTeste } from './acoes';
import { bancoDa } from './banco';
import { faltaParaOsCanais } from './canais';
import * as cliques from './cliques';
import { DEPOIS, LIMITES, MAX_PERGUNTA, MAX_PRESENTES, MAX_TEXTO, ehDepois, lerConfig, mudarConfig, outraNaCategoria, palavrasDosPresentes, perguntasDaFila } from './dados';
import { cargosDosEntregadores, todosOsEntregadores } from './equipe';
import type { Fila, Perguntas, Textos } from './fila';
import { contar, mudarPrazoDosArquivados, refazerPendentes, verPedido } from './pedidos';
import { lerPalavras } from './presentes';
import { definirQuadro, prepararQuadro, problemaDoQuadro } from './quadro';
import { registrarNaFila } from './registros';
import { rodadaDaFila } from './rodada';
import { buscarJa, situacaoDoSite } from './site';
import { numerosDaFila, painelPedido } from './telas';
import { FILAS } from './todas';

/** O painel de cada fila (/painel → Fila de Nitro, /painel → Decorações de Perfil, /painel → Impulsos Discord). */

/** O Discord aceita 500 canais por servidor: aviso antes. */
const PERTO_DO_LIMITE = 450;

export function resumoDaFila(f: Fila, guildId: string): string {
	if (bancoDa(f).problema()) return 'parada: o banco não abriu';
	const c = contar(f, guildId);
	const pendentes = c.aguardando + c.em_atendimento + c.em_entrega + c.problema;
	const fila = pendentes ? plural(pendentes, 'pedido na fila', 'pedidos na fila') : 'ninguém na fila';
	return lerConfig(f, guildId).ativo ? fila : pendentes ? `desligada, com ${fila}` : 'desligada';
}

/** O que impede a fila de funcionar direito, uma linha para cada coisa. */
export function problemasDaFila(f: Fila, guild: Guild): string[] {
	const c = lerConfig(f, guild.id);
	const banco = bancoDa(f).problema();
	const falta = faltaParaOsCanais(guild);
	const canais = guild.channels.cache.size;
	const comErro = banco ? 0 : contar(f, guild.id).comErro;
	const quadro = c.ativo ? problemaDoQuadro(f, guild) : null;
	return [
		...(banco ? [`o banco dos pedidos não abriu (${banco})`] : []),
		...(falta.length ? [`falta ao bot a permissão ${falta.join(', ')}`] : []),
		...(todosOsEntregadores(f, guild).length ? [] : ['nenhum cargo de entregador escolhido: só os administradores veem os canais']),
		...(quadro ? [quadro] : []),
		...(comErro ? [`${plural(comErro, 'pedido está', 'pedidos estão')} com um problema no canal: abra a fila`] : []),
		...(canais >= PERTO_DO_LIMITE && c.depois !== 'apagar' ? [`o servidor tem ${canais} dos 500 canais que o Discord permite: apague os arquivados antigos em **Ajustes**`] : []),
	];
}

export function painelDosAjustes(f: Fila, member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(f, guild.id);
	const site = situacaoDoSite(f, guild.id);
	const problemas = problemasDaFila(f, guild);
	const [minutos, dias] = [c.espera, c.apagarDepois];
	const depois = `${DEPOIS[c.depois].nome}${c.depois === 'manter' ? '' : minutos ? ` · ${plural(minutos, 'minuto', 'minutos')} depois` : c.depois === 'apagar' ? ' · 10 minutos depois' : ' · na hora'}${dias && c.depois !== 'apagar' && c.depois !== 'manter' ? ` · os arquivados somem em ${plural(dias, 'dia', 'dias')}` : ''}`;
	const cargos = cargosDosEntregadores(f, guild);
	const quadro = canalDeTexto(guild, c.quadroId ?? null);
	const daCentral = todosOsEntregadores(f, guild).filter((id) => !cargos.includes(id));
	const presentes = lerPalavras(palavrasDosPresentes(f, guild.id));
	const categoria = (id: string | null, nome: string) => (id && guild.channels.cache.has(id) ? `<#${id}>` : `**${nome}**, que eu crio sozinho`);
	const perguntas = perguntasDaFila(f, guild.id);
	const quantas = perguntas ? [perguntas.escolha, ...perguntas.outras.split('\n')].filter(Boolean).length : 0;
	const mudou = Object.keys({ ...c.textos, ...c.perguntas }).length > 0 || c.cor !== null;
	const editar = [
		botao(f.painel.ajustes, 'Ajustes', { emoji: icone('configuracoes') }),
		botao(f.painel.textos, 'Textos e cor', { emoji: icone('editar') }),
		...(perguntas ? [botao(f.painel.perguntas, 'Perguntas', { emoji: icone('chat') })] : []),
		...(mudou ? [botao(f.painel.padrao, 'Voltar ao padrão', { emoji: icone('restaurar') })] : []),
	];
	const sair = [botao(`${ID_LOG.ver}:${f.id}`, 'Canal de registros', { emoji: icone('logs') }), voltarPara(ID_PAINEL.inicio)];
	return painel(
		container([
			texto([`## ${icone(f.icone)} ${f.titulo}`, `-# ${f.sobre}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problemas.length || !site.bom ? 'aviso' : 'ligar')} **Fila** · ${c.ativo ? 'ligada' : 'desligada: os pedidos novos esperam no site'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					...(f.quadro ? [`${icone('canal')} **Canal da equipe** · ${quadro ? `<#${quadro.id}>` : c.ativo ? 'nenhum' : `**${f.quadro.emoji}・${f.quadro.nome}**, que eu crio ao ligar`}`] : []),
					`${icone('arquivo')} **Pendentes** · ${categoria(c.categoriaId, f.categorias.fila)}`,
					`${icone('pacote')} **Finalizados** · ${categoria(c.arquivoId, f.categorias.arquivo)}`,
					`${icone('historico')} **Depois da entrega** · ${depois}`,
					...(perguntas ? [`${icone('chat')} **Perguntas ao cliente** · ${quantas || 'nenhuma'}`] : []),
					`${icone('suporte')} **Entregadores** · ${cargos.length ? cargos.map((id) => `<@&${id}>`).join(' ') : daCentral.length ? '' : 'nenhum cargo'}${daCentral.length ? `${cargos.length ? ' · ' : ''}da Central de entregas: ${daCentral.map((id) => `<@&${id}>`).join(' ')}` : ''}${c.marcar && (cargos.length || daCentral.length) ? ' · marcados em cada pedido novo' : ''}`,
					`${icone('presente')} **Presentes para outra pessoa** · ${presentes.length ? `produtos com ${presentes.map((x) => `“${trecho(x, 40)}”`).join(', ')} abrem um canal` : 'não abrem canal'}`,
					...problemas.map((p) => `-# ${icone('aviso')} ${maiuscula(p)}.`),
				].join('\n'),
			),
			...(bancoDa(f).problema() ? [] : [separador(), texto(numerosDaFila(f, guild.id))]),
			linha(new RoleSelectMenuBuilder().setCustomId(f.painel.cargos).setPlaceholder('Cargos dos entregadores').setMinValues(0).setMaxValues(LIMITES.entregadores).setDefaultRoles(cargos)),
			...(f.quadro ? [linha(new ChannelSelectMenuBuilder().setCustomId(f.painel.quadro).setPlaceholder('Canal da equipe').setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(1).setDefaultChannels(quadro ? [quadro.id] : []))] : []),
			linha(lista(f.painel.depois, ...Object.entries(DEPOIS).map(([id, d]) => opcao(id, d.nome, { descricao: d.descricao, padrao: id === c.depois }))).setPlaceholder('Depois da entrega')),
		]),
		linha(
			botao(f.painel.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(`${f.equipe.fila}:fila:0`, 'Abrir a fila', { estilo: ButtonStyle.Primary, emoji: icone(f.icone) }),
			botao(f.painel.testar, 'Pedido de teste', { emoji: icone('teste') }),
			botao(f.painel.testarPresente, 'Presente de teste', { emoji: icone('presente') }),
			botao(f.painel.atualizar, 'Atualizar', { emoji: icone('repetir') }),
		),
		...(editar.length + sair.length > 5 ? [linha(...editar), linha(...sair)] : [linha(...editar, ...sair)]),
	);
}

const registrarAjuste = (f: Fila, guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarNaFila(f, guild, 'ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

/** Escolhe os cargos dos entregadores, por aqui ou por Configurações → Cargos. Os canais abertos são acertados na próxima volta do relógio. */
export function definirEntregadores(f: Fila, guild: Guild, ids: string[]): string {
	const servem = ids.filter((id) => id !== guild.id && !guild.roles.cache.get(id)?.managed);
	mudarConfig(f, guild.id, (c) => void (c.entregadores = servem.slice(0, LIMITES.entregadores)));
	const recusados = ids.length - servem.length;
	const fora = recusados ? `\n${icone('info')} Deixei de fora ${recusados === 1 ? 'um cargo que não serve' : `${recusados} cargos que não servem`}: @everyone e os cargos de bots.` : '';
	return `${servem.length ? bom(`${servem.map((id) => `<@&${id}>`).join(' ')} ${servem.length === 1 ? 'entrega' : 'entregam'} os pedidos. Os canais abertos mudam em instantes.`) : bom('Nenhum cargo de entregador. Só os administradores veem os canais.')}${fora}`;
}

/** Escolhe a categoria dos pendentes ou a dos finalizados (sem nenhuma, eu acho pelo nome ou crio). */
export function definirCategoria(f: Fila, guild: Guild, qual: 'categoriaId' | 'arquivoId', id: string | null): string {
	const outra = id && outraNaCategoria(f, guild.id, id);
	if (outra) return ruim(`não mudei: <#${id}> já é da **${outra.nome}**, e cada fila tem as próprias categorias`);
	mudarConfig(f, guild.id, (c) => void (c[qual] = id));
	return bom(id ? `Os próximos canais vão para <#${id}>. Os que já existem ficam onde estão.` : 'Sem categoria escolhida: eu acho pelo nome ou crio.');
}

/** Ligada pela primeira vez sem entregadores, a fila começa com os da outra. Devolve de quem são (null = não mudei nada). */
function herdarEntregadores(f: Fila, guild: Guild): Fila | null {
	const { desde, entregadores } = lerConfig(f, guild.id);
	const cargos = f.entregadoresDe && desde === null && !entregadores.length ? cargosDosEntregadores(f.entregadoresDe, guild) : [];
	if (!cargos.length) return null;
	mudarConfig(f, guild.id, (c) => void (c.entregadores = cargos));
	return f.entregadoresDe;
}

async function ligar(f: Fila, i: Componente): Promise<string> {
	const { guild } = i;
	if (lerConfig(f, guild.id).ativo) {
		mudarConfig(f, guild.id, (c) => void (c.ativo = false));
		registrarAjuste(f, guild, i.user.id, 'fila desligada', COR_DO_LOG.atencao);
		return bom('Desliguei. Os canais abertos continuam funcionando, e os pedidos novos esperam no site.');
	}
	const { abrir, problema } = bancoDa(f);
	if (problema() && !abrir()) return ruim(`não liguei: o banco dos pedidos não abre (${problema()})`);
	const falta = faltaParaOsCanais(guild);
	if (falta.length) return ruim(`não liguei: falta ao bot a permissão ${falta.join(', ')}`);
	const herdou = herdarEntregadores(f, guild);
	mudarConfig(f, guild.id, (c) => Object.assign(c, { ativo: true, desde: c.desde ?? Date.now() }));
	registrarAjuste(f, guild, i.user.id, `fila ligada${herdou ? `, com os ${herdou.entregadores}` : ''}`, COR_DO_LOG.bom);
	const quadro = await prepararQuadro(f, i);
	buscarJa(f);
	await rodadaDaFila(f, i.client);
	const site = situacaoDoSite(f, guild.id);
	const cargos = cargosDosEntregadores(f, guild);
	const entregam = herdou ? `Comecei com os ${herdou.entregadores}: ${cargos.map((id) => `<@&${id}>`).join(' ')}. Troque no menu se aqui forem outros.` : cargos.length ? null : 'Escolha os cargos dos entregadores no menu.';
	return [bom('Liguei.'), ...(quadro ? [quadro] : []), ...(site.bom ? [] : [`${icone('info')} Site: ${site.texto}.`]), ...(entregam ? [`${icone('info')} ${entregam}`] : [])].join('\n');
}

async function testar(f: Fila, i: Componente, presente: boolean): Promise<Painel> {
	const problema = bancoDa(f).problema();
	if (problema) return painelDosAjustes(f, i.member, ruim(`o banco dos pedidos não abre (${problema})`));
	try {
		const { id, erro } = await criarTeste(f, i.guild, i.member, presente);
		const p = verPedido(f, i.guildId, id);
		if (p) return painelPedido(i.member, p, erro ? ruim(`o teste não saiu: ${erro}`) : bom(presente ? `Criei um presente de teste, comprado por você. Em <#${p.canal}>, escolha quem recebeu: essa pessoa ganha acesso ao canal de teste. Apague quando terminar.` : `Criei um pedido de teste com você no lugar do cliente. Veja em <#${p.canal}> e apague quando terminar.`));
	} catch (e) {
		return painelDosAjustes(f, i.member, ruim(`o teste não saiu: ${explicarErro(e)}`));
	}
	return painelDosAjustes(f, i.member);
}

function modalDosAjustes(f: Fila, guildId: string) {
	const c = lerConfig(f, guildId);
	return new ModalBuilder()
		.setCustomId(f.painel.ajustes)
		.setTitle('Ajustes da fila')
		.addLabelComponents(
			rotulo('Minutos até arquivar ou apagar', `Contados da entrega. 0 = na hora (para apagar, no mínimo 10). Até ${LIMITES.espera[1].toLocaleString('pt-BR')}.`).setTextInputComponent(campo('espera', { obrigatorio: true, max: 6, valor: String(c.espera) })),
			rotulo('Dias até apagar os canais arquivados', `A conversa fica nos registros. 0 = nunca apagar. Até ${LIMITES.apagarDepois[1]}.`).setTextInputComponent(campo('apagar', { obrigatorio: true, max: 3, valor: String(c.apagarDepois) })),
			rotulo('Marcar os entregadores', 'Menciona os cargos deles em cada pedido novo.').setCheckboxComponent(new CheckboxBuilder().setCustomId('marcar').setDefault(c.marcar)),
			rotulo('Assumir ao escrever no canal', 'O pedido passa para "Em atendimento" quando um entregador escreve nele.').setCheckboxComponent(new CheckboxBuilder().setCustomId('assumir').setDefault(c.assumirAoEscrever)),
			rotulo('Presentes que abrem um canal', 'Palavras do nome do produto, com vírgula. Só os de entrega manual. Vazio = nenhum.').setTextInputComponent(campo('presentes', { max: MAX_PRESENTES, dica: f.presente.palavras, valor: palavrasDosPresentes(f, guildId) })),
		);
}

const CAMPOS_DE_TEXTO = ['topo', 'titulo', 'entrega', 'fim'] as const satisfies readonly (keyof Textos)[];
const explicacaoDo = (f: Fila): Record<keyof Textos, [string, string]> => ({
	topo: ['Texto em cima do cartão', '{cliente} marca o cliente. Também valem {pedido} e {produto}.'],
	titulo: ['Título do cartão', `Ex.: ${f.textos.titulo}`],
	entrega: ['Texto da entrega manual', 'Aparece no fim do cartão, enquanto o pedido espera.'],
	fim: ['Mensagem depois da entrega', 'Vai no canal quando alguém confirma a entrega.'],
});

function modalDosTextos(f: Fila, guildId: string) {
	const c = lerConfig(f, guildId);
	const explicacao = explicacaoDo(f);
	return new ModalBuilder()
		.setCustomId(f.painel.textos)
		.setTitle('Textos e cor')
		.addLabelComponents(
			...CAMPOS_DE_TEXTO.map((t) => rotulo(...explicacao[t]).setTextInputComponent(campo(t, { longo: t !== 'titulo', max: MAX_TEXTO[t], valor: c.textos[t] ?? f.textos[t] }))),
			rotulo('Cor da barra do cartão', 'Em hexadecimal, como #5865F2, enquanto o pedido espera. Vazio = sem cor.').setTextInputComponent(campo('cor', { max: 7, valor: c.cor === null ? '' : corHex(c.cor) })),
		);
}

const CAMPOS_DAS_PERGUNTAS = ['titulo', 'escolha', 'outras'] as const satisfies readonly (keyof Perguntas)[];

function modalDasPerguntas(f: Fila, guildId: string, { textos, rotulo: qual, quando }: NonNullable<Fila['perguntas']>) {
	const agora = { ...textos, ...lerConfig(f, guildId).perguntas };
	const explicacao: Record<keyof Perguntas, [string, string]> = {
		titulo: ['Título', 'Fica em cima das perguntas. Vazio = sem título.'],
		escolha: [qual, quando ?? 'Só quando ele não disse na compra. Valem {faixa} e {quantidade}. Vazio = não pergunto.'],
		outras: ['Outras perguntas', 'Uma por linha, em todo pedido. Nunca peça senha. Vazio = nenhuma.'],
	};
	return new ModalBuilder()
		.setCustomId(f.painel.perguntas)
		.setTitle('Perguntas ao cliente')
		.addLabelComponents(...CAMPOS_DAS_PERGUNTAS.map((t) => rotulo(...explicacao[t]).setTextInputComponent(campo(t, { longo: t !== 'titulo', max: MAX_PERGUNTA[t], dica: encurtar(textos[t], 100), valor: agora[t] }))));
}

function salvarAjustes(f: Fila, i: ModalSubmitInteraction<'cached'>): string {
	const espera = lerInteiro(valorDoCampo(i, 'espera'), ...LIMITES.espera);
	const apagarDepois = lerInteiro(valorDoCampo(i, 'apagar'), ...LIMITES.apagarDepois);
	if (espera === null) return ruim(`não salvei: os minutos vão de ${LIMITES.espera[0]} a ${LIMITES.espera[1].toLocaleString('pt-BR')}`);
	if (apagarDepois === null) return ruim(`não salvei: os dias vão de ${LIMITES.apagarDepois[0]} a ${LIMITES.apagarDepois[1]}`);
	const outroPrazo = lerConfig(f, i.guildId).apagarDepois !== apagarDepois;
	const presentes = lerPalavras(valorDoCampo(i, 'presentes')).join(', ');
	mudarConfig(f, i.guildId, (c) => {
		Object.assign(c, { espera, apagarDepois, marcar: marcado(i, 'marcar'), assumirAoEscrever: marcado(i, 'assumir'), presentes });
		if (presentes === f.presente.palavras) delete c.presentes;
	});
	registrarAjuste(f, i.guild, i.user.id, 'ajustes da fila');
	const vencidos = outroPrazo && !bancoDa(f).problema() ? mudarPrazoDosArquivados(f, i.guildId, apagarDepois) : 0;
	return `${bom('Salvei.')}${vencidos ? `\n${icone('aviso')} ${plural(vencidos, 'canal arquivado já passou', 'canais arquivados já passaram')} desse prazo: apago daqui a 24 horas, com a conversa nos registros.` : ''}`;
}

function salvarTextos(f: Fila, i: ModalSubmitInteraction<'cached'>): string {
	const escrita = valorDoCampo(i, 'cor').trim();
	const cor = escrita ? lerCorHex(escrita) : null;
	if (escrita && cor === null) return ruim('não salvei: a cor vai em hexadecimal, como #5865F2');
	// Só guardo o que mudou: um texto igual ao padrão acompanha o padrão
	const textos = Object.fromEntries(CAMPOS_DE_TEXTO.map((t) => [t, valorDoCampo(i, t).trim()]).filter(([t, v]) => v && v !== f.textos[t as keyof Textos])) as Partial<Textos>;
	mudarConfig(f, i.guildId, (c) => Object.assign(c, { textos, cor }));
	registrarAjuste(f, i.guild, i.user.id, 'textos e cor da mensagem');
	return refazerMensagens(f, i.guildId, 'Salvei.');
}

/** O que a loja nunca pede ao cliente: o cartão diz isso embaixo das perguntas. */
const SEGREDO = /\b(?:senhas?|passwords?|tokens?|2fa)\b|c[oó]digos? (?:d[eoa] )?(?:verifica|autentica|seguran|acesso|backup|reserva|login|e-?mail|\d)/iu;

function salvarPerguntas(f: Fila, i: ModalSubmitInteraction<'cached'>): string | undefined {
	if (!f.perguntas) return;
	const { textos } = f.perguntas;
	// Os números e o tamanho do título são por minha conta: "1.", "-" e "#" do começo saem
	const pergunta = (t: string) => encurtar(t.replace(/^\s*(?:\d{1,2}[.)]|[-–—•*])\s+/, ''), MAX_PERGUNTA.outras);
	const outras = valorDoCampo(i, 'outras').split('\n').map(pergunta).filter(Boolean);
	const novas: Perguntas = { titulo: valorDoCampo(i, 'titulo').replace(/^[\s#]+/, '').trim(), escolha: pergunta(valorDoCampo(i, 'escolha')), outras: outras.join('\n') };
	if (outras.length > LIMITES.perguntas) return ruim(`não salvei: são no máximo ${LIMITES.perguntas} perguntas, uma por linha`);
	if (SEGREDO.test(Object.values(novas).join('\n'))) return ruim('não salvei: a loja nunca pede senha nem código de acesso ao cliente. Esse aviso já aparece embaixo das perguntas');
	const trocadas = Object.fromEntries(CAMPOS_DAS_PERGUNTAS.filter((t) => novas[t] !== textos[t]).map((t) => [t, novas[t]])) as Partial<Perguntas>;
	mudarConfig(f, i.guildId, (c) => void (c.perguntas = trocadas));
	registrarAjuste(f, i.guild, i.user.id, 'perguntas ao cliente');
	return refazerMensagens(f, i.guildId, novas.escolha || novas.outras ? 'Salvei.' : 'Salvei. Os canais não perguntam mais nada ao cliente.');
}

/** Os canais abertos mostram os textos novos na próxima volta do relógio. */
function refazerMensagens(f: Fila, guildId: string, certo: string): string {
	const n = bancoDa(f).problema() ? 0 : refazerPendentes(f, guildId);
	return bom(n ? `${certo} ${plural(n, 'canal aberto muda', 'canais abertos mudam')} em instantes.` : certo);
}

async function tratarDaqui(f: Fila, i: Interacao): Promise<unknown> {
	const ID = f.painel;
	const inicio = (aviso?: string) => mostrar(i, painelDosAjustes(f, i.member, aviso));
	if (i.isModalSubmit()) return inicio(i.customId === ID.textos ? salvarTextos(f, i) : i.customId === ID.perguntas ? salvarPerguntas(f, i) : salvarAjustes(f, i));
	switch (i.customId) {
		case ID.atualizar:
			await i.deferUpdate();
			buscarJa(f);
			await rodadaDaFila(f, i.client);
			return inicio();
		case ID.ligar:
			await i.deferUpdate();
			return inicio(await ligar(f, i));
		case ID.cargos: {
			if (!i.isRoleSelectMenu()) return;
			const aviso = definirEntregadores(f, i.guild, i.values);
			registrarAjuste(f, i.guild, i.user.id, `entregadores: ${cargosDosEntregadores(f, i.guild).map((id) => `<@&${id}>`).join(' ') || 'nenhum'}`);
			return inicio(aviso);
		}
		case ID.quadro: {
			if (!f.quadro || !i.isChannelSelectMenu()) return inicio();
			const antes = lerConfig(f, i.guildId).quadroId ?? null;
			const aviso = definirQuadro(f, i.guild, i.values[0] ?? null);
			const agora = lerConfig(f, i.guildId).quadroId ?? null;
			if (agora !== antes) registrarAjuste(f, i.guild, i.user.id, `canal da equipe: ${agora ? `<#${agora}>` : 'nenhum'}`);
			return inicio(aviso);
		}
		case ID.depois: {
			const depois = i.isStringSelectMenu() ? i.values[0] : '';
			if (!ehDepois(depois)) return inicio();
			mudarConfig(f, i.guildId, (c) => void (c.depois = depois));
			registrarAjuste(f, i.guild, i.user.id, `depois da entrega: ${DEPOIS[depois].nome}`);
			return inicio(bom(`${DEPOIS[depois].nome}. Vale a partir de agora: os canais já arquivados não mudam.`));
		}
		case ID.testar:
			await i.deferUpdate();
			return mostrar(i, await testar(f, i, false));
		case ID.testarPresente:
			await i.deferUpdate();
			return mostrar(i, await testar(f, i, true));
		case ID.ajustes:
			return i.showModal(modalDosAjustes(f, i.guildId));
		case ID.textos:
			return i.showModal(modalDosTextos(f, i.guildId));
		case ID.perguntas:
			return f.perguntas ? i.showModal(modalDasPerguntas(f, i.guildId, f.perguntas)) : inicio();
		case ID.padrao:
			mudarConfig(f, i.guildId, (c) => {
				Object.assign(c, { textos: {}, cor: null });
				delete c.perguntas;
			});
			registrarAjuste(f, i.guild, i.user.id, `textos${f.perguntas ? ', perguntas' : ''} e cor de volta ao padrão`);
			return inicio(refazerMensagens(f, i.guildId, `Os textos${f.perguntas ? ', as perguntas' : ''} e a cor voltaram ao padrão.`));
		default:
			return inicio();
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	const f = FILAS.find((x) => i.customId.startsWith(x.painel.prefixo));
	if (!f) return cliques.tratarComponente(i);
	await tratarDaqui(f, i);
	return true;
}
