import { AttachmentBuilder, ButtonStyle, ChannelSelectMenuBuilder, CheckboxBuilder, FileBuilder, MessageFlags, ModalBuilder, UserSelectMenuBuilder, type Guild, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { escrito } from '../logs/registrar';
import { ehAdminDoBot } from '../permissoes';
import { bom, plural, quantoTempo, ruim, segundos } from '../util/texto';
import { FLAGS_PAINEL_NOVO, TIPOS_DE_CANAL, botao, campo, container, lerInteiro, linha, lista, marcado, mostrar, opcao, painel, responder, rotulo, segurar, separador, texto, trecho, valorDoCampo, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, problema } from './banco';
import { ID_SRT, ID_SRTV, MODAL_SRTV } from './ids';
import { ESTADOS, FILTROS, avisarDeNovo, contar, decidir, esperaProva, foiEntregue, impedeDecidir, listar, provasDe, tentarDeNovo, ultimoAviso, verValidacao, type Decisao, type Filtro, type Validacao } from './validacao';
import { andamento, botoesDaValidacao, canalDaAprovacao, definirCanal, imagensDe, linhasDaValidacao, mostrarCartao, prepararCanal, problemaDoCanal, rodadaDoCanal, trocarPrincipal } from './validacao-canal';
import { lerConfig, mudarConfig, podeMudarPrincipal, principalDe } from './validacao-config';
import { resolver, type Resultado } from './validacao-entrega';

/**
 * Sorteios → Validação de ganhadores: o canal, o administrador principal, o prazo, o que está pendente e o histórico; e os
 * botões do cartão. O prefixo é público em src/comandos.ts porque o administrador principal pode não ter cargo nenhum:
 * quem clicou é conferido aqui, a cada toque.
 */

const POR_PAGINA = 8;
/** 0 = sem prazo. */
const MAX_PRAZO = 720;
const SEM_BANCO = () => `o banco da validação não abriu (${problema()}). Nenhum prêmio sai até ele voltar`;
const so = (t: string): Painel => painel(container([texto(t)]));

// ---------- O começo ----------

export function resumoDaValidacao(guild: Guild): string {
	if (problema()) return `${icone('aviso')} o banco não abriu`;
	const [analise, pendentes] = [contar(guild.id, 'analise'), contar(guild.id, 'pendentes')];
	return [analise ? `**${plural(analise, 'prova esperando', 'provas esperando')} aprovação**` : null, pendentes - analise ? `${plural(pendentes - analise, 'outro em aberto', 'outros em aberto')}` : null].filter(Boolean).join(' · ') || 'nada pendente';
}

function painelInicio(guild: Guild, podePrincipal: boolean, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const canal = canalDaAprovacao(guild);
	const problemas = [...(problema() ? [SEM_BANCO()] : []), ...(c.canal || c.semCanal ? [problemaDoCanal(guild)] : [])].filter((x): x is string => !!x);
	const menuDoCanal = new ChannelSelectMenuBuilder().setCustomId(ID_SRTV.canal).setPlaceholder('Canal da aprovação').setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(1);
	if (canal) menuDoCanal.setDefaultChannels(canal.id);
	const n = problema() ? null : (Object.keys(FILTROS) as Filtro[]).map((f) => [f, contar(guild.id, f)] as const);
	return painel(
		container([
			texto([`## ${icone('escudo')} Validação de ganhadores`, '-# Quem ganha manda um print na minha DM, e nenhum prêmio sai sem a aprovação do administrador principal.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone('coroa')} **Administrador principal** · <@${principalDe(guild)}>${c.principal ? '' : ' (o dono do servidor)'}`,
					`${icone('canal')} **Canal da aprovação** · ${canal ?? (c.semCanal || c.canal ? 'nenhum' : 'crio sozinho na primeira prova')}`,
					`${icone('ampulheta')} **Prazo para mandar a prova** · ${c.prazoHoras ? plural(c.prazoHoras, 'hora', 'horas') : 'sem prazo'}`,
					`${icone('repetir')} **Depois de uma rejeição** · ${c.reenvio ? 'o ganhador já pode mandar outra imagem' : 'só se a prova for pedida de novo'}`,
					`${icone('texto')} **Pedido padrão** · ${c.pedido ? `“${trecho(c.pedido, 100)}”` : 'nenhum: uso os requisitos de cada sorteio'}`,
					...problemas.map((p) => ruim(p)),
				].join('\n'),
			),
			...(n ? [separador(), texto(n.filter(([f]) => f !== 'todas').map(([f, q]) => `**${FILTROS[f].nome}** · ${q.toLocaleString('pt-BR')}`).join('\n'))] : []),
			separador(),
			linha(new UserSelectMenuBuilder().setCustomId(ID_SRTV.principal).setPlaceholder('Administrador principal').setMinValues(0).setMaxValues(1).setDefaultUsers(principalDe(guild)).setDisabled(!podePrincipal)),
			texto(podePrincipal ? '-# Só esta pessoa aprova, rejeita ou pede outra prova. Um cargo de administrador não basta.' : `-# ${icone('cadeado')} Só o administrador principal, o dono do servidor ou o dono do bot mudam isto.`),
			linha(menuDoCanal),
		]),
		linha(
			botao(`${ID_SRTV.lista}:pendentes:0`, 'Pendentes e histórico', { estilo: ButtonStyle.Primary, emoji: icone('historico'), desativado: !!problema() }),
			botao(ID_SRTV.ajustes, 'Ajustes', { emoji: icone('editar') }),
			...(canal ? [] : [botao(ID_SRTV.criarCanal, 'Criar o canal', { estilo: ButtonStyle.Success, emoji: icone('mais') })]),
			botao(ID_SRT.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

function modalAjustes(guild: Guild) {
	const c = lerConfig(guild.id);
	return new ModalBuilder()
		.setCustomId(MODAL_SRTV.ajustes)
		.setTitle('Validação de ganhadores')
		.addLabelComponents(
			rotulo('Prazo para mandar a prova, em horas', `De 1 a ${MAX_PRAZO}. 0 = sem prazo.`).setTextInputComponent(campo('prazo', { max: 3, obrigatorio: true, valor: String(c.prazoHoras) })),
			rotulo('Aceitar outra imagem depois de rejeitar', 'Desligado, o ganhador só reenvia se a prova for pedida de novo.').setCheckboxComponent(new CheckboxBuilder().setCustomId('reenvio').setDefault(c.reenvio)),
			rotulo('Pedido padrão', 'O que o print precisa mostrar quando o sorteio não diz nada.').setTextInputComponent(campo('pedido', { longo: true, max: 1000, dica: 'Ex: O seu perfil no servidor, com o nome de usuário aparecendo.', valor: c.pedido })),
		);
}

// ---------- As listas ----------

const situacaoDe = (v: Validacao) => `${ESTADOS[v.estado].emoji} ${ESTADOS[v.estado].nome}`;

function painelLista(guild: Guild, f: Filtro, pedida: number, aviso?: string): Painel {
	const total = contar(guild.id, f);
	const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
	const pagina = Math.min(Math.max(0, pedida), paginas - 1);
	const itens = listar(guild.id, f, pagina, POR_PAGINA);
	const conteudo: ItemDoContainer[] = [
		texto([`## ${icone('historico')} ${FILTROS[f].nome}`, `-# ${plural(total, 'validação', 'validações')} · página ${pagina + 1} de ${paginas}`, ...(aviso ? [aviso] : [])].join('\n')),
		linha(lista(ID_SRTV.filtro, ...(Object.keys(FILTROS) as Filtro[]).map((x) => opcao(x, FILTROS[x].nome, { padrao: x === f, descricao: plural(contar(guild.id, x), 'validação', 'validações') })))),
		separador(),
		texto(itens.length ? itens.map((v) => `\`#${v.id}\` **${escrito(v.premio, 70)}** · <@${v.pessoa}>\n-# ${situacaoDe(v)} · ganhou <t:${segundos(v.ganhou)}:R>${v.tentativa ? ` · ${plural(v.tentativa, 'tentativa', 'tentativas')}` : ''}`).join('\n') : '-# Nada aqui.'),
	];
	if (itens.length) conteudo.push(linha(lista(ID_SRTV.abrir, ...itens.map((v) => opcao(String(v.id), `#${v.id} · ${v.premio}`, { descricao: ESTADOS[v.estado].nome, emoji: ESTADOS[v.estado].emoji }))).setPlaceholder('Abrir uma validação')));
	return painel(
		container(conteudo),
		linha(
			botao(`${ID_SRTV.lista}:${f}:${pagina - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: pagina === 0 }),
			botao(`${ID_SRTV.lista}:${f}:${pagina + 1}`, 'Próxima', { emoji: icone('seta'), desativado: pagina >= paginas - 1 }),
			botao(ID_SRTV.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** Tudo de um ganhador: o cartão, sem as imagens, com o histórico inteiro. */
export function painelValidacao(v: Validacao, aviso?: string): Painel {
	const dm = ultimoAviso(v.id);
	const botoes = botoesDaValidacao(v);
	const provas = provasDe(v.id);
	const DM = { enviado: 'entregue', esperando: 'na fila', falhou: `não chegou (${escrito(dm?.motivo, 120)})` };
	return painel(
		container([
			texto([`## ${icone('presente')} Validação \`#${v.id}\``, `**Status:** ${situacaoDe(v)}`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					...linhasDaValidacao(v),
					...(v.prazo ? [`⏳ **Prazo da prova:** <t:${segundos(v.prazo)}:f>`] : []),
					...(dm ? [`✉️ **Último aviso na DM:** ${DM[dm.estado]}`] : []),
					`📸 **Imagens guardadas:** ${provas.length} em ${plural(v.tentativa, 'tentativa', 'tentativas')}`,
				].join('\n'),
			),
			...(v.pedido ? [texto(`📋 **O que foi pedido:** ${escrito(v.pedido, 600)}`)] : []),
			separador(),
			texto([`${icone('historico')} **Histórico**`, ...(andamento(v, 2000).length ? andamento(v, 2000) : ['-# Nada ainda, além da vitória.'])].join('\n')),
			...(botoes.length ? [separador(), linha(...botoes)] : []),
		]),
		linha(
			botao(`${ID_SRTV.imagens}:${v.id}:${v.tentativa}`, 'Ver as imagens', { emoji: icone('imagem'), desativado: !provas.length }),
			botao(`${ID_SRTV.avisar}:${v.id}`, 'Avisar de novo', { emoji: icone('sino'), desativado: !esperaProva(v) }),
			botao(`${ID_SRTV.ver}:${v.id}`, 'Atualizar', { emoji: icone('repetir') }),
			botao(`${ID_SRTV.lista}:pendentes:0`, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** As imagens de uma tentativa, só para quem pediu. */
async function mostrarImagens(i: Interacao, v: Validacao, pedida: number) {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const provas = provasDe(v.id);
	const tentativas = [...new Set(provas.map((p) => p.tentativa))];
	const qual = tentativas.includes(pedida) ? pedida : tentativas.at(-1);
	const daVez = provas.filter((p) => p.tentativa === qual);
	const { itens, files } = imagensDe(v, daVez);
	if (!files.length) return responder(i, so(ruim('não consegui ler as imagens guardadas')));
	const p = painel(
		container([texto(`### 📸 Prova da validação \`#${v.id}\` · tentativa ${qual}\n-# De <@${v.pessoa}>, recebida <t:${segundos(daVez.at(-1)!.em)}:f>`), ...itens]),
		...(tentativas.length > 1 ? [linha(...tentativas.slice(-5).map((t) => botao(`${ID_SRTV.imagens}:${v.id}:${t}`, `Tentativa ${t}`, { desativado: t === qual })))] : []),
	);
	return i.editReply({ ...p, files, flags: MessageFlags.IsComponentsV2 });
}

// ---------- As decisões ----------

const modalMotivo = (acao: 'rejeitar' | 'outra', v: Validacao, versao: string) =>
	new ModalBuilder()
		.setCustomId(`${MODAL_SRTV[acao]}:${v.id}:${versao}`)
		.setTitle(acao === 'rejeitar' ? 'Rejeitar a prova' : 'Solicitar nova prova')
		.addTextDisplayComponents(texto(`🎁 **${escrito(v.premio, 150)}** · <@${v.pessoa}>\n-# O que você escrever aqui vai na DM do ganhador.`))
		.addLabelComponents(rotulo(acao === 'rejeitar' ? 'Motivo' : 'O que precisa ser corrigido').setTextInputComponent(campo('motivo', { longo: true, max: 500, obrigatorio: true, dica: acao === 'rejeitar' ? 'Ex: O print não mostra o seu nome de usuário.' : 'Ex: Mande a tela inteira, com a data aparecendo.' })));

/** Responde no lugar certo: o painel de quem está nele, ou só uma frase para quem tocou no cartão. */
function terminar(i: Interacao, id: number, aviso: string, sobra?: string[]) {
	const noPainel = !!i.message?.flags.has(MessageFlags.Ephemeral);
	const v = verValidacao(id, i.guildId);
	if (noPainel && v && !sobra) return responder(i, painelValidacao(v, aviso));
	if (!sobra) return responder(i, so(aviso));
	// O que saiu do estoque e não chegou a ninguém: só quem aprovou vê, e só agora
	const p = painel(container([texto(aviso), new FileBuilder().setURL('attachment://nao-entregue.txt')]));
	return i.editReply({ ...p, files: [new AttachmentBuilder(Buffer.from(sobra.join('\n'), 'utf8'), { name: 'nao-entregue.txt' })], flags: MessageFlags.IsComponentsV2 });
}

const DEU_CERTO: Record<Decisao, string> = { aprovada: '', rejeitada: 'Prova rejeitada. O ganhador recebe o motivo na DM.', nova_prova: 'Nova prova pedida. O ganhador recebe a orientação na DM.' };

async function decidirAqui(i: Interacao, v: Validacao, versao: number, decisao: Decisao, motivo: string | null) {
	await segurar(i);
	const recusa = decidir(i.guild, v.id, versao, decisao, i.user.id, motivo);
	if (recusa) return terminar(i, v.id, ruim(recusa));
	return depois(i, v, DEU_CERTO[decisao]);
}

/** Faz o que a decisão pede (as DMs e a entrega) e mostra o resultado. */
async function depois(i: Interacao, v: Validacao, feito: string) {
	let r: Resultado | null = null;
	try {
		r = await resolver(i.guild, v.id, true);
	} catch (e) {
		// O que falta continua no banco: o relógio faz
		console.error(`🎁 Sorteios: não consegui terminar a validação ${v.id}: ${explicarErro(e)}`);
	}
	await mostrarCartao(i.guild, v.id);
	const atual = verValidacao(v.id)!;
	const dm = ultimoAviso(v.id);
	const semDm = dm?.estado === 'falhou' ? `\n-# ${icone('aviso')} O aviso não chegou na DM do ganhador: ${escrito(dm.motivo, 150)}.` : '';
	const problemaDaEntrega = atual.estado === 'erro_entrega' || (atual.estado === 'aprovada' && !!atual.proxima);
	const t = r?.texto || feito || 'Prova aprovada.';
	return terminar(i, v.id, (problemaDaEntrega ? ruim(t) : bom(t)) + semDm, r?.sobra);
}

// ---------- Botões, menus e formulários ----------

const DECISOES = ['aprovar', 'rejeitar', 'outra', 'tentar'];

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('srtv:')) return false;
	const partes = i.customId.split(':');
	const [, acao, a = '', b = ''] = i.isModalSubmit() ? ['srtv', ...partes.slice(2)] : partes;
	const { guild } = i;
	const principal = i.user.id === principalDe(guild);
	if (!principal && !ehAdminDoBot(i.member, i.memberPermissions)) {
		await dizer(i, `${icone('cadeado')} Só a administração mexe na validação dos ganhadores.`);
		return true;
	}
	const inicio = async (aviso?: string) => mostrar(i, painelInicio(guild, await podeMudarPrincipal(i.client, guild, i.user.id), aviso));
	if (problema() && !abrir() && !['inicio', 'canal', 'criar-canal', 'principal', 'ajustes'].includes(acao)) {
		await dizer(i, ruim(SEM_BANCO()));
		return true;
	}

	switch (acao) {
		case 'inicio':
			await inicio();
			return true;
		case 'canal':
			if (i.isChannelSelectMenu()) await inicio(definirCanal(guild, i.values[0] ?? null));
			return true;
		case 'criar-canal':
			await segurar(i);
			await inicio(await prepararCanal(guild, i.member, i.memberPermissions).catch((e) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
			return true;
		case 'principal':
			if (i.isUserSelectMenu()) await inicio(await escolherPrincipal(i, i.values[0] ?? null));
			return true;
		case 'ajustes':
			if (i.isButton()) await i.showModal(modalAjustes(guild));
			else if (i.isModalSubmit()) await inicio(salvarAjustes(i));
			return true;
		case 'lista':
			await mostrar(i, painelLista(guild, Object.hasOwn(FILTROS, a) ? (a as Filtro) : 'pendentes', Number(b) || 0));
			return true;
		case 'filtro':
			if (i.isStringSelectMenu()) await mostrar(i, painelLista(guild, Object.hasOwn(FILTROS, i.values[0]) ? (i.values[0] as Filtro) : 'pendentes', 0));
			return true;
	}

	const v = verValidacao(Number(acao === 'abrir' && i.isStringSelectMenu() ? i.values[0] : a) || 0, guild.id);
	if (!v) {
		await dizer(i, ruim('não achei esta validação'));
		return true;
	}
	// Quem decide é conferido antes de abrir o formulário e de novo ao gravar (`decidir`)
	const impede = DECISOES.includes(acao) ? impedeDecidir(guild, v, i.user.id) : null;
	if (impede) {
		await dizer(i, ruim(impede));
		return true;
	}
	switch (acao) {
		case 'abrir':
		case 'ver':
			await mostrar(i, painelValidacao(v));
			break;
		case 'imagens':
			await mostrarImagens(i, v, Number(b));
			break;
		case 'avisar':
			if (!esperaProva(v)) await mostrar(i, painelValidacao(v, ruim('o ganhador não precisa enviar nada agora')));
			else {
				await segurar(i);
				avisarDeNovo(v);
				await depois(i, v, 'Mandei o pedido de novo na DM do ganhador.');
			}
			break;
		case 'aprovar':
			await decidirAqui(i, v, Number(b), 'aprovada', null);
			break;
		case 'rejeitar':
		case 'outra':
			if (i.isModalSubmit()) await decidirAqui(i, v, Number(b), acao === 'rejeitar' ? 'rejeitada' : 'nova_prova', valorDoCampo(i, 'motivo').trim() || 'não informado');
			else await i.showModal(modalMotivo(acao, v, b));
			break;
		case 'tentar':
			await segurar(i);
			if (tentarDeNovo(v.id)) await depois(i, v, 'Tentei de novo.');
			else await terminar(i, v.id, ruim(v.estado === 'entregue' ? 'este prêmio já foi entregue' : 'esta entrega não está com erro'));
			break;
		case 'entregue': {
			await segurar(i);
			const pelaEquipe = v.estado === 'erro_entrega' || (v.estado === 'aprovada' && v.metodo === 'equipe');
			const motivo = i.user.id === v.pessoa ? 'você ganhou este sorteio: outra pessoa da administração marca a entrega' : !pelaEquipe ? (v.estado === 'entregue' ? 'este prêmio já foi entregue' : 'este prêmio não está esperando a equipe') : null;
			if (motivo || !foiEntregue(guild, v, i.user.id)) {
				await terminar(i, v.id, ruim(motivo ?? 'este prêmio já foi entregue'));
				break;
			}
			await mostrarCartao(guild, v.id);
			await terminar(i, v.id, bom(`Prêmio de <@${v.pessoa}> marcado como entregue.`));
			break;
		}
	}
	return true;
}

/** Uma frase só para quem tocou, sem trocar a tela em que ele está. */
const dizer = (i: Interacao, aviso: string) => i.reply({ ...so(aviso), flags: FLAGS_PAINEL_NOVO });

async function escolherPrincipal(i: Interacao, id: string | null): Promise<string> {
	const { guild } = i;
	if (!(await podeMudarPrincipal(i.client, guild, i.user.id))) return ruim('só o administrador principal, o dono do servidor ou o dono do bot mudam isto');
	const membro = id ? await guild.members.fetch(id).catch(() => null) : null;
	if (id && !membro) return ruim('não mudei: essa pessoa não está no servidor');
	if (membro?.user.bot) return ruim('não mudei: um bot não aprova provas');
	const falhou = await trocarPrincipal(guild, id).then(() => null, (e) => explicarErro(e));
	if (!problema()) void rodadaDoCanal(guild).catch((e) => console.warn(`🎁 Sorteios: não consegui atualizar os cartões: ${explicarErro(e)}`));
	const feito = bom(id ? `Só <@${id}> aprova os prêmios agora.` : `Sem escolha, quem aprova é o dono do servidor: <@${guild.ownerId}>.`);
	return falhou ? `${feito}\n${ruim(`não consegui acertar quem vê o canal da aprovação: ${falhou}`)}` : feito;
}

function salvarAjustes(i: ModalSubmitInteraction<'cached'>): string {
	const prazo = lerInteiro(valorDoCampo(i, 'prazo'), 0, MAX_PRAZO);
	if (prazo === null) return ruim(`nada mudou: o prazo precisa ser um número de 0 a ${MAX_PRAZO}`);
	mudarConfig(i.guildId, (c) => Object.assign(c, { prazoHoras: prazo, reenvio: marcado(i, 'reenvio'), pedido: valorDoCampo(i, 'pedido').trim() }));
	return bom(prazo ? `Salvo. Quem ganhar a partir de agora tem ${quantoTempo(prazo * 60 * 60_000)} para mandar a prova.` : 'Salvo. As provas não têm prazo.');
}
