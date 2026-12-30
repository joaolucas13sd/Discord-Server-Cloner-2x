import { ButtonStyle, MessageFlags, ModalBuilder, RoleSelectMenuBuilder, type AttachmentBuilder, type Guild, type GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { lerValor, valorDigitavel } from '../leilao/dados';
import { formatarPreco } from '../loja/ereemby';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar, recusaParaDar } from '../permissoes';
import type { QuemMuda } from '../registro/registro';
import { codigoDe } from '../util/discord';
import { mandarDm } from '../util/dm';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL, botao, campo, container, emCodigo, linha, lista, maiuscula, opcao, painel, painelConfirmar, responder, rotulo, segurar, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, problema } from './banco';
import { canalDosRegistros, prepararCanal } from './canal';
import { MAX_NIVEIS, MAX_NOME, guardarNiveis, lerConfig, mudarConfig, nivelDe, nivelPorId, novoIdDeNivel, type Nivel } from './dados';
import { ID_AFL, ID_SAQ } from './ids';
import { dmDeTeste, marcaDaVenda } from './mensagem';
import { rodadaDosAfiliados } from './motor';
import { telaDoPerfil } from './perfil';
import { resumoDosSaques } from './saques-painel';
import { buscarJa, situacaoDoSite } from './site';
import { conferirTodos, contar, listarVendas, quemE, repetirFalhas, totalDeVendas, type VendaNaLista } from './vendas';

/** O painel dos Afiliados (/painel → Configurações → Afiliados). */

const SEM_BANCO = () => `o banco dos afiliados não abriu (${problema()})`;

function problemasDaqui(guild: Guild): string[] {
	const c = lerConfig(guild.id);
	return [
		...(problema() ? [SEM_BANCO()] : []),
		...(c.ativo && !canalDosRegistros(guild) ? ['falta o canal dos registros. Toque em **Criar o canal**'] : []),
		...(c.erroDoCargo ? [`${trecho(c.erroDoCargo.motivo, 250)} · <t:${segundos(c.erroDoCargo.em)}:R>`] : []),
	];
}

export function resumoDosAfiliados(guild: Guild): string {
	if (problema()) return 'parados: o banco não abriu';
	if (!lerConfig(guild.id).ativo) return 'desligados';
	const { falhas } = contar(guild.id);
	return `ligados${falhas ? `, com ${plural(falhas, 'DM que não chegou', 'DMs que não chegaram')}` : problemasDaqui(guild).length || !situacaoDoSite(guild.id).bom ? ', com um aviso' : ''}`;
}

function numeros(guildId: string): string {
	const n = contar(guildId);
	const partes = [n.esperando && plural(n.esperando, 'DM na fila', 'DMs na fila'), n.falhas && plural(n.falhas, 'DM não chegou', 'DMs não chegaram')].filter(Boolean);
	return `${icone('dinheiro')} **Vendas** · ${n.vendas ? `${n.vendas.toLocaleString('pt-BR')} de ${plural(n.afiliados, 'afiliado', 'afiliados')} · ${formatarPreco(n.comissoes)} em comissões` : 'nenhuma ainda'}${partes.length ? ` · ${partes.join(' · ')}` : ''}`;
}

export function painelAfiliados(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const site = situacaoDoSite(guild.id);
	const problemas = problemasDaqui(guild);
	const semBanco = !!problema();
	const canal = canalDosRegistros(guild);
	const comCargo = c.niveis.filter((n) => n.cargoId).length;
	return painel(
		container([
			texto([`## ${icone('trofeu')} Afiliados`, '-# Cada venda aprovada no site vira uma DM para o afiliado, com a comissão e a imagem do perfil dele.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problemas.length || !site.bom ? 'aviso' : 'ligar')} **Notificações** · ${c.ativo ? 'ligadas' : 'desligadas'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					`${icone('canal')} **Registros** · ${canal ?? 'nenhum canal'}`,
					`${icone('coroa')} **Cargos** · ${plural(c.niveis.length, 'faixa', 'faixas')}, ${comCargo ? `${comCargo.toLocaleString('pt-BR')} com cargo do Discord` : 'nenhuma com cargo do Discord'}${c.doSite ? ' · lista do site' : ''}`,
					...(semBanco ? [] : [numeros(guild.id)]),
					`${icone('moedas')} **Saques** · ${resumoDosSaques(guild)}`,
					...problemas.map((p) => `-# ${icone('aviso')} ${maiuscula(p)}.`),
				].join('\n'),
			),
		]),
		linha(
			botao(ID_AFL.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(ID_AFL.niveis, 'Cargos', { estilo: ButtonStyle.Primary, emoji: icone('coroa') }),
			botao(`${ID_AFL.vendas}:0`, 'Ver as vendas', { emoji: icone('dinheiro'), desativado: semBanco }),
			botao(ID_AFL.testar, 'Testar a DM', { emoji: icone('teste') }),
			botao(ID_AFL.previa, 'Ver a imagem', { emoji: icone('imagem') }),
		),
		linha(
			canal ? botao(`${ID_LOG.ver}:afiliados`, 'Canal de registros', { emoji: icone('logs') }) : botao(ID_AFL.criarCanal, 'Criar o canal', { emoji: icone('canal') }),
			...(!semBanco && contar(guild.id).falhas ? [botao(ID_AFL.repetir, 'Tentar de novo', { emoji: icone('repetir') })] : []),
			botao(ID_SAQ.inicio, 'Saques', { emoji: icone('moedas'), desativado: !podeUsar(member, 'saques') }),
			botao(ID_AFL.atualizar, 'Atualizar', { emoji: icone('repetir') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- Os cargos ----------

const cargoDo = (guild: Guild, n: Nivel) => (n.cargoId ? (guild.roles.cache.has(n.cargoId) ? `<@&${n.cargoId}>` : `${icone('aviso')} o cargo foi apagado`) : 'sem cargo do Discord');

function painelNiveis(guild: Guild, aviso?: string): Painel {
	const { niveis, doSite } = lerConfig(guild.id);
	const cheia = niveis.length >= MAX_NIVEIS;
	return painel(
		container([
			texto(
				[
					`## ${icone('coroa')} Cargos de afiliado`,
					`-# O cargo sobe com o faturamento total. ${doSite ? 'Esta lista vem do site: os nomes e os valores mudam lá, e aqui você escolhe o cargo do Discord.' : 'O nome aparece na imagem do perfil.'}`,
					...(aviso ? [aviso] : []),
				].join('\n'),
			),
			separador(),
			texto(niveis.length ? niveis.map((n) => `**${escrito(n.nome, MAX_NOME)}** · a partir de ${formatarPreco(n.minimo)}\n-# ${cargoDo(guild, n)}`).join('\n') : 'Nenhuma faixa. Sem elas, a imagem do perfil sai sem cargo.'),
			...(niveis.length ? [linha(lista(ID_AFL.nivel, ...niveis.map((n) => opcao(trecho(n.nome, 100), n.id, { descricao: `A partir de ${formatarPreco(n.minimo)}` }))).setPlaceholder('Escolha uma faixa para mudar'))] : []),
			texto(`-# ${icone('info')} Use cargos feitos só para isto: quem muda de faixa ganha o cargo novo e perde o anterior.`),
		]),
		linha(...(doSite ? [] : [botao(ID_AFL.novo, 'Nova faixa', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: cheia })]), botao(ID_AFL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

function painelNivel(guild: Guild, n: Nivel, aviso?: string): Painel {
	const { doSite } = lerConfig(guild.id);
	const cargo = guild.roles.cache.get(n.cargoId ?? '');
	const falta = n.cargoId ? problemaDoCargoDeMembro(guild, cargo) : null;
	const menu = new RoleSelectMenuBuilder().setCustomId(`${ID_AFL.cargo}:${n.id}`).setMinValues(0).setMaxValues(1).setPlaceholder('Cargo do Discord desta faixa');
	if (cargo) menu.setDefaultRoles(cargo.id);
	return painel(
		container([
			texto([`## ${icone('coroa')} ${escrito(n.nome, MAX_NOME)}`, `**A partir de** ${formatarPreco(n.minimo)} em vendas`, `**Cargo do Discord:** ${cargoDo(guild, n)}`, ...(falta ? [`-# ${icone('aviso')} ${maiuscula(explicarProblemaDoCargo(falta, `${cargo}`, 'a afiliados'))}.`] : []), ...(aviso ? [aviso] : [])].join('\n')),
			linha(menu),
		]),
		linha(
			...(doSite ? [] : [botao(`${ID_AFL.editar}:${n.id}`, 'Mudar nome e valor', { emoji: icone('editar') }), botao(`${ID_AFL.apagar}:${n.id}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') })]),
			botao(ID_AFL.niveis, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

const modalDoNivel = (n?: Nivel) =>
	new ModalBuilder()
		.setCustomId(n ? `${ID_AFL.editar}:${n.id}` : ID_AFL.novo)
		.setTitle(n ? 'Mudar a faixa' : 'Nova faixa')
		.addLabelComponents(
			rotulo('Nome do cargo', 'Aparece na imagem do perfil e na DM.').setTextInputComponent(campo('nome', { obrigatorio: true, max: MAX_NOME, valor: n?.nome, dica: 'Ex.: Afiliado Ouro' })),
			rotulo('Faturamento total para chegar nela', 'Em reais. Use 0 para a faixa de quem está começando.').setTextInputComponent(campo('minimo', { obrigatorio: true, max: 20, valor: n ? valorDigitavel(n.minimo) : undefined, dica: 'Ex.: 10.000' })),
		);

const registrarAjuste = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'afiliados.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

function mudarNiveis(guild: Guild, por: string, niveis: readonly Nivel[], oQue: string): void {
	guardarNiveis(guild.id, niveis);
	registrarAjuste(guild, por, oQue);
	// Cada afiliado é conferido de novo: o cargo dele pode ser outro agora
	if (!problema()) conferirTodos(guild.id);
}

function salvarNivel(i: Interacao, id: string | null): Painel {
	const { niveis, doSite } = lerConfig(i.guildId);
	if (doSite) return painelNiveis(i.guild, ruim('a lista agora vem do site: mude lá'));
	const atual = id ? nivelPorId(i.guildId, id) : null;
	if (id && !atual) return painelNiveis(i.guild, ruim('essa faixa não existe mais'));
	if (!i.isModalSubmit()) return painelNiveis(i.guild);
	const nome = valorDoCampo(i, 'nome').replace(/\s+/g, ' ').trim();
	const minimo = lerValor(valorDoCampo(i, 'minimo'));
	const outros = niveis.filter((n) => n.id !== id);
	const erro = !nome
		? 'escreva o nome do cargo'
		: minimo === null
			? 'não entendi o valor. Escreva só o número, como 10.000'
			: outros.some((n) => n.minimo === minimo)
				? 'já existe uma faixa com esse valor'
				: outros.some((n) => n.nome.toLowerCase() === nome.toLowerCase())
					? 'já existe uma faixa com esse nome'
					: outros.length >= MAX_NIVEIS
						? `o limite é de ${MAX_NIVEIS} faixas`
						: null;
	if (erro || minimo === null) return painelNiveis(i.guild, ruim(erro!));
	const novo: Nivel = { id: atual?.id ?? novoIdDeNivel(), nome, minimo, cargoId: atual?.cargoId ?? null };
	mudarNiveis(i.guild, i.user.id, [...outros, novo], `faixa ${escrito(nome, MAX_NOME)}: a partir de ${formatarPreco(minimo)}`);
	return painelNivel(i.guild, novo, bom(atual ? 'Salvei. Confiro o cargo de cada afiliado de novo.' : 'Criei a faixa. Escolha o cargo do Discord dela, se quiser.'));
}

/** Troca o cargo do Discord de uma faixa, por aqui ou por Configurações → Cargos. */
export function definirCargoDaFaixa(guild: Guild, idDaFaixa: string, id: string | null, { member, permissoes }: QuemMuda): string {
	const { niveis } = lerConfig(guild.id);
	const n = niveis.find((x) => x.id === idDaFaixa);
	if (!n) return ruim('essa faixa não existe mais');
	if (id === n.cargoId) return `${icone('info')} Nada mudou.`;
	if (id) {
		const cargo = guild.roles.cache.get(id);
		if (!cargo) return ruim('não achei esse cargo. Tente de novo');
		const recusa = recusaParaDar(member, cargo, permissoes);
		if (recusa) return ruim(recusa);
		const falta = problemaDoCargoDeMembro(guild, cargo);
		if (falta) return ruim(explicarProblemaDoCargo(falta, `${cargo}`, 'a afiliados'));
		if (niveis.some((x) => x.id !== n.id && x.cargoId === id)) return ruim(`${cargo} já é o cargo de outra faixa`);
	}
	mudarConfig(guild.id, (c) => void (c.erroDoCargo = null));
	mudarNiveis(guild, member.id, niveis.map((x) => (x.id === n.id ? { ...n, cargoId: id } : x)), `faixa ${escrito(n.nome, MAX_NOME)}: ${id ? `cargo <@&${id}>` : 'sem cargo do Discord'}`);
	return bom(`${id ? `Quem está nesta faixa recebe <@&${id}> aos poucos.` : 'Esta faixa não dá mais um cargo do Discord.'}${n.cargoId ? ` Quem já tinha <@&${n.cargoId}> continua com ele.` : ''}`);
}

// ---------- As vendas ----------

const NA_PAGINA = 8;
function situacaoDa(v: VendaNaLista): string {
	if (v.estornada) return `estornada <t:${segundos(v.estornada)}:R>`;
	if (v.estado === 'enviado') return 'DM enviada';
	const motivo = v.erro ? `: ${escrito(v.erro, 120)}` : '';
	return v.estado === 'falhou' ? `${icone('aviso')} a DM não chegou${motivo}` : v.estado === 'esperando' ? `a DM está na fila${motivo}` : `sem DM${motivo}`;
}
function painelVendas(guildId: string, pagina: number): Painel {
	const total = totalDeVendas(guildId);
	const paginas = Math.max(1, Math.ceil(total / NA_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const linhas = listarVendas(guildId, p, NA_PAGINA).map((v) => `**${formatarPreco(v.comissao, v.moeda)}** de comissão · ${quemE(v)}\n-# ${emCodigo(v.id, 40)} · <t:${segundos(v.aprovada)}:d> · ${situacaoDa(v)}`);
	return painel(
		container([texto(`## ${icone('dinheiro')} Vendas de afiliados\n-# ${total ? `${plural(total, 'venda guardada', 'vendas guardadas')} · página ${p + 1} de ${paginas}` : 'As vendas aparecem aqui assim que o site mandar.'}`), ...(linhas.length ? [separador(), texto(linhas.join('\n'))] : [])]),
		linha(
			...(paginas > 1 ? [botao(`${ID_AFL.vendas}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }), botao(`${ID_AFL.vendas}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 })] : []),
			botao(ID_AFL.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

// ---------- Os botões do começo ----------

const arrumarCanal = async (i: Interacao) => bom(`Os registros dos afiliados aparecem em <#${await prepararCanal(i.guild, i.member, i.memberPermissions)}>.`);

async function verAgora(i: Interacao) {
	buscarJa();
	await rodadaDosAfiliados(i.client);
}

async function ligar(i: Componente): Promise<string> {
	const { guild } = i;
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		registrarAjuste(guild, i.user.id, 'notificações dos afiliados desligadas', COR_DO_LOG.atencao);
		return bom('Desliguei. As vendas novas esperam na fila do site.');
	}
	if (problema() && !abrir()) return ruim(`não liguei: ${SEM_BANCO()}`);
	let doCanal = '';
	if (!canalDosRegistros(guild)) doCanal = ` ${await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal dos registros (${explicarErro(e)})`))}`;
	mudarConfig(guild.id, (c) => void (c.ativo = true));
	registrarAjuste(guild, i.user.id, 'notificações dos afiliados ligadas', COR_DO_LOG.bom);
	await verAgora(i);
	const site = situacaoDoSite(guild.id);
	return `${bom('Liguei.')}${doCanal}${site.bom ? '' : `\n${icone('info')} Site: ${site.texto}.`}`;
}

async function testar(i: Componente): Promise<string> {
	const r = await mandarDm(i.client, i.guild, i.user.id, dmDeTeste(i.guildId, i.member.displayName), { codigo: codigoDe('afiliado-teste', i.id), marca: marcaDaVenda('TESTE') });
	return r.ok ? bom('Mandei um teste na sua DM, com R$ 0,00 de comissão. Nada foi registrado.') : ruim(`o teste não chegou: ${r.motivo}`);
}

/** O desenho com o nome e o avatar de quem pediu, tudo em zero: nenhum número inventado. */
async function previa(i: Componente): Promise<Painel & { files: AttachmentBuilder[] }> {
	const zerado = { afiliado: `previa-${i.user.id}`, nome: i.member.displayName, moeda: 'BRL', total: 0, vendas: 0, maior: null, rank: null, rankMes: null, totalMes: 0, nivel: nivelDe(lerConfig(i.guildId).niveis, 0)?.id ?? null };
	return telaDoPerfil(i.guild, zerado, i.user, 'Prévia com tudo em zero. Cada afiliado vê os próprios números.');
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('afl:')) return false;
	await tratar(i);
	return true;
}

async function tratar(i: Interacao): Promise<unknown> {
	const { guild, member } = i;
	const [, nome, x = ''] = i.customId.split(':');
	const inicio = (aviso?: string) => responder(i, painelAfiliados(member, aviso));
	const nivel = nivelPorId(guild.id, nome === 'nivel' && i.isStringSelectMenu() ? i.values[0] : x);
	const sumiu = () => responder(i, painelNiveis(guild, ruim('essa faixa não existe mais')));

	switch (`afl:${nome}`) {
		case ID_AFL.niveis:
			return responder(i, painelNiveis(guild));
		case ID_AFL.nivel:
			return nivel ? responder(i, painelNivel(guild, nivel)) : sumiu();
		case ID_AFL.novo:
			return i.isModalSubmit() ? responder(i, salvarNivel(i, null)) : i.showModal(modalDoNivel());
		case ID_AFL.editar:
			if (i.isModalSubmit()) return responder(i, salvarNivel(i, x));
			return nivel ? i.showModal(modalDoNivel(nivel)) : sumiu();
		case ID_AFL.cargo:
			if (!nivel) return sumiu();
			if (!i.isRoleSelectMenu()) return responder(i, painelNivel(guild, nivel));
			{
				const aviso = definirCargoDaFaixa(guild, nivel.id, i.values[0] ?? null, { member, permissoes: i.memberPermissions });
				return responder(i, painelNivel(guild, nivelPorId(guild.id, nivel.id)!, aviso));
			}
		case ID_AFL.apagar:
			if (!nivel || lerConfig(guild.id).doSite) return sumiu();
			return responder(i, painelConfirmar({ titulo: 'Apagar a faixa?', emoji: icone('lixeira'), linhas: [`**${escrito(nivel.nome, MAX_NOME)}**, a partir de ${formatarPreco(nivel.minimo)}. Quem está nela passa para a faixa de baixo.`, ...(nivel.cargoId ? [`O cargo <@&${nivel.cargoId}> continua no servidor e com quem já tem.`] : [])], sim: { id: `${ID_AFL.apagarSim}:${nivel.id}`, rotulo: 'Apagar' }, nao: { id: ID_AFL.niveis } }));
		case ID_AFL.apagarSim: {
			if (!nivel || lerConfig(guild.id).doSite) return sumiu();
			mudarNiveis(guild, i.user.id, lerConfig(guild.id).niveis.filter((n) => n.id !== nivel.id), `faixa ${escrito(nivel.nome, MAX_NOME)} apagada`);
			return responder(i, painelNiveis(guild, bom('Apaguei a faixa.')));
		}
	}
	if (i.isModalSubmit()) return inicio();
	switch (`afl:${nome}`) {
		case ID_AFL.ligar:
			await segurar(i);
			return inicio(await ligar(i));
		case ID_AFL.criarCanal:
			await segurar(i);
			return inicio(await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
		case ID_AFL.testar:
			await segurar(i);
			return inicio(await testar(i));
		case ID_AFL.previa:
			// Numa mensagem à parte: o painel continua onde está
			await i.deferReply({ flags: MessageFlags.Ephemeral });
			return i.editReply({ ...(await previa(i)), flags: FLAGS_PAINEL });
		case ID_AFL.vendas:
			return responder(i, problema() ? painelAfiliados(member, ruim(SEM_BANCO())) : painelVendas(guild.id, Number(x) || 0));
		case ID_AFL.repetir: {
			await segurar(i);
			if (problema()) return inicio(ruim(SEM_BANCO()));
			if (!lerConfig(guild.id).ativo) return inicio(ruim('ligue as notificações primeiro'));
			const n = repetirFalhas(guild.id);
			if (n) registrarAjuste(guild, i.user.id, `${plural(n, 'DM pedida', 'DMs pedidas')} de novo`);
			await verAgora(i);
			return inicio(n ? bom(`Tentei ${plural(n, 'DM', 'DMs')} de novo. O resultado aparece em **Ver as vendas**.`) : `${icone('info')} Não há DM para mandar de novo.`);
		}
		case ID_AFL.atualizar:
			await segurar(i);
			await verAgora(i);
			return inicio();
		default:
			return inicio();
	}
}
