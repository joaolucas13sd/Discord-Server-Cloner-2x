import { ButtonStyle, ChannelSelectMenuBuilder, PermissionFlagsBits, RoleSelectMenuBuilder, escapeMarkdown, type Guild, type GuildBasedChannel, type GuildMember, type PermissionsBitField } from 'discord.js';
import { icone } from '../emojis';
import { podeUsar, recusaParaDar, temPermissao } from '../permissoes';
import { dependenciasDe, problemaDaDependencia, type TipoDeDependencia } from '../registro/conferir';
import { moduloDeclarado, modulosDeclarados, type CanalAutomatico, type CanalDeclarado, type CargoDeclarado, type ModuloDeclarado, type QuemMuda } from '../registro/registro';
import { plural, caber } from '../util/texto';
import { TIPOS_DE_CANAL, botao, container, linha, lista, maiuscula, mostrar, opcao, painel, painelConfirmar, separador, texto, trecho, type Componente, type ItemDoContainer, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { canalQueServe, criarCanal, nomeDoCanalNovo, visivelParaTodos } from './canais-automaticos';
import { ID_CFG } from './ids';

/**
 * Configurações → Cargos e Canais: uma lista com uma linha por cargo (ou canal) e um menu só para
 * redefinir. Tudo vem do que cada módulo declara no registro (src/registro): nada aqui conhece um módulo.
 */

type Permissoes = Readonly<PermissionsBitField>;
type Declarada = CargoDeclarado | CanalDeclarado;

/** Depois da primeira página (os mais usados), quantos por página: o menu do Discord aceita 25. */
const POR_PAGINA = 15;
const MAX_TEXTO = 3300;

export const TIPOS: Record<TipoDeDependencia, { nome: string; um: string; emoji: 'cargo' | 'canal'; botao: string }> = {
	cargos: { nome: 'Cargos', um: 'cargo', emoji: 'cargo', botao: ID_CFG.cargos },
	canais: { nome: 'Canais', um: 'canal', emoji: 'canal', botao: ID_CFG.canais },
};
const ehTipo = (t: string | undefined): t is TipoDeDependencia => t === 'cargos' || t === 'canais';

const existe = (guild: Guild, tipo: TipoDeDependencia, id: string) => (tipo === 'cargos' ? guild.roles.cache.has(id) : guild.channels.cache.has(id));

/** "@A @B +2", ou "apagado" para o que não existe mais. */
function mencoes(guild: Guild, tipo: TipoDeDependencia, ids: string[], max = 3): string {
	const nomes = ids.slice(0, max).map((id) => (existe(guild, tipo, id) ? (tipo === 'cargos' ? `<@&${id}>` : `<#${id}>`) : '*apagado*'));
	return `${nomes.join(' ')}${ids.length > max ? ` +${ids.length - max}` : ''}`;
}

/** "Canal das atualizações" → "Atualizações". */
const nomeCurto = (d: Declarada) => d.curto ?? maiuscula(d.nome.replace(/^(?:Canal|Canais|Cargos?) (?:de|da|do|das|dos) /, ''));
/** "Definir canal de compras". */
const definir = (d: Declarada) => `Definir ${d.nome.charAt(0).toLowerCase()}${d.nome.slice(1)}`;

// ---------- A lista ----------

interface Item {
	modulo: ModuloDeclarado;
	d: Declarada;
}
const chaveDe = (x: Item) => `${x.modulo.id}:${x.d.id}`;

/** O que essa pessoa vê, em páginas: na primeira os mais usados; nas outras, o resto na ordem dos módulos. */
function paginasDe(member: GuildMember, permissoes: Permissoes, tipo: TipoDeDependencia) {
	const itens: Item[] = [];
	const erros: string[] = [];
	let escondidos = 0;
	for (const modulo of modulosDeclarados()) {
		const { itens: ds, erro } = dependenciasDe(member.guild, modulo, tipo);
		if (!podeUsar(member, modulo.funcao, permissoes)) escondidos += ds.length;
		else {
			itens.push(...ds.map((d) => ({ modulo, d })));
			if (erro) erros.push(`${modulo.nome}: não consegui ler (${erro})`);
		}
	}
	const primeiros = itens.filter((x) => x.d.principal !== undefined).sort((a, b) => a.d.principal! - b.d.principal!);
	const principais = primeiros.slice(0, 25);
	const resto = itens.filter((x) => !principais.includes(x));
	const paginas = principais.length ? [principais] : [];
	for (let k = 0; k < resto.length; k += POR_PAGINA) paginas.push(resto.slice(k, k + POR_PAGINA));
	return { itens, paginas: paginas.length ? paginas : [[]], erros, escondidos };
}

function linhaDoItem(guild: Guild, tipo: TipoDeDependencia, { d }: Item): string {
	const nome = `• **${trecho(nomeCurto(d), 60)}:**`;
	const enquantoIsso = !d.ids.length ? (d as CanalDeclarado).enquantoIsso : null;
	const valor = d.ids.length ? mencoes(guild, tipo, d.ids) : enquantoIsso && existe(guild, tipo, enquantoIsso) ? `<#${enquantoIsso}> (logs gerais)` : 'Não definido';
	return `${nome} ${valor}${problemaDaDependencia(guild, tipo, d) ? ` ${icone('aviso')}` : ''}`;
}

/** O nome do servidor e a hora, no fim de cada tela. */
const rodape = (guild: Guild) => texto(`-# ${escapeMarkdown(guild.name)} • <t:${Math.floor(Date.now() / 1000)}:t>`);

/** Todos os cargos (ou canais) que o bot usa, um por linha. */
export function painelDependencias(member: GuildMember, permissoes: Permissoes, tipo: TipoDeDependencia, aviso?: string, pagina = 0): Painel {
	const guild = member.guild;
	const t = TIPOS[tipo];
	const { itens, paginas, erros, escondidos } = paginasDe(member, permissoes, tipo);
	const p = Math.min(Math.max(0, Math.floor(pagina) || 0), paginas.length - 1);
	const aqui = paginas[p];
	const topo = [`## Configurar ${t.nome}${paginas.length > 1 && p ? ` (${p + 1}/${paginas.length})` : ''}`];
	if (aviso) topo.push(aviso);
	const linhas = aqui.map((x) => linhaDoItem(guild, tipo, x));
	while (linhas.join('\n').length > MAX_TEXTO) linhas.pop();
	const notas: string[] = [];
	const comProblema = itens.filter((x) => !aqui.includes(x) && problemaDaDependencia(guild, tipo, x.d)).length;
	if (aqui.some((x) => problemaDaDependencia(guild, tipo, x.d))) notas.push(`-# ${icone('aviso')} Precisa de atenção: escolha no menu para ver o motivo.`);
	if (comProblema) notas.push(`-# ${icone('aviso')} ${comProblema === 1 ? 'Mais 1 precisa' : `Mais ${comProblema} precisam`} de atenção nas outras páginas.`);
	if (escondidos) notas.push(`-# ${icone('cadeado')} ${plural(escondidos, `${t.um} de um módulo que você não pode mudar`, `${tipo} de módulos que você não pode mudar`)}.`);
	for (const e of erros) notas.push(`-# ${icone('aviso')} ${e}.`);
	const corpo: ItemDoContainer[] = [texto([...topo, '', linhas.join('\n') || `${icone('info')} Nenhum ${t.um} para mostrar.`].join('\n'))];
	if (notas.length) corpo.push(texto(notas.join('\n')));
	corpo.push(rodape(guild));

	const partes: Painel['components'] = [container(corpo)];
	if (aqui.length) {
		partes.push(
			linha(
				lista(
					`${ID_CFG.redefinir}:${tipo}:${p}`,
					...aqui.slice(0, linhas.length).map((x) => opcao(chaveDe(x), definir(x.d), { emoji: icone(x.d.emoji) })),
				).setPlaceholder(`Clique aqui para redefinir algum ${t.um}`),
			),
		);
	}
	if (tipo === 'canais') {
		partes.push(
			linha(
				botao(ID_CFG.automatico, 'Criação automática', { estilo: ButtonStyle.Success, emoji: icone('varinha') }),
				botao(ID_CFG.resetar, 'Resetar tudo', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !resetaveis(member, permissoes).length }),
			),
		);
	}
	const navegar = [p ? botao(`${ID_CFG.lista}:${tipo}:${p - 1}`, 'Anterior', { emoji: icone('voltar') }) : botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') })];
	if (p < paginas.length - 1) navegar.push(botao(`${ID_CFG.lista}:${tipo}:${p + 1}`, p ? 'Próxima' : `Mais ${tipo}`, { emoji: icone('seta_direita') }));
	return painel(...partes, linha(...navegar));
}

// ---------- Um cargo ou canal ----------

function menuDa(guild: Guild, tipo: TipoDeDependencia, d: Declarada, customId: string, trancado: boolean) {
	const max = d.max ?? 1;
	const dica = d.ids.length ? undefined : trecho(d.vazio ? maiuscula(d.vazio) : `Nenhum ${TIPOS[tipo].um}`, 140);
	// Só os que ainda existem: um padrão inválido faz o Discord recusar a mensagem
	const atuais = d.ids.filter((id) => existe(guild, tipo, id)).slice(0, max);
	if (tipo === 'cargos') {
		const menu = new RoleSelectMenuBuilder().setCustomId(customId).setMinValues(d.sempre ? 1 : 0).setMaxValues(max).setPlaceholder(dica ?? 'Escolha o cargo').setDisabled(trancado);
		return atuais.length ? menu.setDefaultRoles(atuais) : menu;
	}
	const tipos = (d as CanalDeclarado).tipos ?? TIPOS_DE_CANAL;
	const menu = new ChannelSelectMenuBuilder()
		.setCustomId(customId)
		.setChannelTypes(...tipos)
		.setMinValues(d.sempre ? 1 : 0)
		.setMaxValues(max)
		.setPlaceholder(dica ?? 'Escolha o canal')
		.setDisabled(trancado);
	const servem = atuais.filter((id) => tipos.includes(guild.channels.cache.get(id)!.type));
	return servem.length ? menu.setDefaultChannels(servem) : menu;
}

/** Definir um cargo ou canal: para que serve, o que está errado e o menu do Discord. */
function painelDoItem(member: GuildMember, permissoes: Permissoes, tipo: TipoDeDependencia, moduloId: string, id: string, pagina: number, aviso?: string): Painel {
	const guild = member.guild;
	const m = moduloDeclarado(moduloId);
	if (!m || !podeUsar(member, m.funcao, permissoes)) return painelDependencias(member, permissoes, tipo, `${icone('aviso')} ${m ? 'Você não pode mudar esse módulo.' : 'Esse módulo não existe mais.'}`, pagina);
	const d = dependenciasDe(guild, m, tipo).itens.find((x) => x.id === id);
	if (!d) return painelDependencias(member, permissoes, tipo, `${icone('aviso')} Isso não existe mais: mudou enquanto o painel estava aberto.`, pagina);
	const trancado = d.trancado?.({ member, permissoes }) ?? null;
	const problema = problemaDaDependencia(guild, tipo, d);
	const linhas = [`## ${icone(d.emoji)} ${trecho(definir(d), 100)}`];
	if (aviso) linhas.push(aviso);
	linhas.push(d.descricao, `• **Agora:** ${d.ids.length ? mencoes(guild, tipo, d.ids, 10) : 'Não definido'}${(d.max ?? 1) > 1 ? ` (até ${d.max})` : ''}`);
	if (problema) linhas.push(`${icone('aviso')} ${maiuscula(problema)}.`);
	if (trancado) linhas.push(`${icone('cadeado')} ${maiuscula(trancado)}.`);
	const fim = `${tipo}:${m.id}:${pagina}:${d.id}`;
	const botoes = [botao(`${ID_CFG.lista}:${tipo}:${pagina}`, 'Voltar', { emoji: icone('voltar') })];
	if (!d.sempre) botoes.push(botao(`${ID_CFG.tirar}:${fim}`, `Tirar ${TIPOS[tipo].um}`, { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !!trancado || !d.ids.length }));
	if (m.abrir) botoes.push(botao(m.abrir, 'Abrir módulo', { emoji: icone(m.emoji) }));
	return painel(container([texto(linhas.join('\n')), rodape(guild)]), linha(menuDa(guild, tipo, d, `${ID_CFG.escolher}:${fim}`, !!trancado)), linha(...botoes));
}

const mesmos = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** Alguém escolheu (ou tirou): confere, manda o módulo guardar e volta para a lista. Uma recusa fica na mesma tela, com o motivo. */
async function escolher(i: Componente, tipo: TipoDeDependencia, moduloId: string, pagina: number, id: string, escolhidos: string[]) {
	const ficar = (aviso?: string) => mostrar(i, painelDoItem(i.member, i.memberPermissions, tipo, moduloId, id, pagina, aviso));
	const m = moduloDeclarado(moduloId);
	const d = m && podeUsar(i.member, m.funcao, i.memberPermissions) ? dependenciasDe(i.guild, m, tipo).itens.find((x) => x.id === id) : undefined;
	if (!m || !d) return ficar();
	const quem: QuemMuda = { member: i.member, permissoes: i.memberPermissions };
	// O motivo já aparece na tela
	if (d.trancado?.(quem)) return ficar();
	const ids = escolhidos.slice(0, d.max ?? 1);
	if (!ids.length && d.sempre) return ficar(`${icone('aviso')} Este não pode ficar vazio: escolha outro.`);
	if (mesmos(ids, d.ids)) return ficar(`${icone('info')} Nada mudou.`);
	if (tipo === 'cargos') {
		if (ids.includes(i.guildId)) return ficar(`${icone('aviso')} Não dá para usar @everyone aqui. Escolha um cargo comum.`);
		// Só os novos são conferidos: os que já estavam foram escolhidos por quem podia
		for (const novo of ids.filter((x) => !d.ids.includes(x))) {
			const cargo = i.guild.roles.cache.get(novo);
			if (!cargo) return ficar(`${icone('aviso')} Não achei um dos cargos. Tente de novo.`);
			const recusa = (d as CargoDeclarado).dar ? recusaParaDar(i.member, cargo, i.memberPermissions) : null;
			if (recusa) return ficar(`${icone('aviso')} ${maiuscula(recusa)}.`);
		}
	}
	// Guardar pode mexer em mensagens do canal: o Discord espera sabendo
	await i.deferUpdate();
	try {
		return await mostrar(i, painelDependencias(i.member, i.memberPermissions, tipo, await d.salvar(ids, quem), pagina));
	} catch (e) {
		console.error(`Configurações: ${m.id} não guardou "${d.id}":`, e);
		return ficar(`${icone('aviso')} Não consegui salvar: ${explicarErro(e)}.`);
	}
}

// ---------- Resetar tudo ----------

/** Os canais escolhidos que essa pessoa pode tirar (os que não podem ficar vazios continuam). */
const resetaveis = (member: GuildMember, permissoes: Permissoes) =>
	paginasDe(member, permissoes, 'canais').itens.filter(({ d }) => d.ids.length && !d.sempre && !d.trancado?.({ member, permissoes }));

function painelResetar(member: GuildMember, permissoes: Permissoes): Painel {
	const itens = resetaveis(member, permissoes);
	if (!itens.length) return painelDependencias(member, permissoes, 'canais', `${icone('info')} Não há nenhum canal para tirar.`);
	return painelConfirmar({
		titulo: 'Resetar todos os canais?',
		emoji: icone('aviso'),
		linhas: [
			`${itens.length === 1 ? 'Este canal volta' : `Estes ${itens.length} canais voltam`} para "Não definido", e o que depende deles para até você escolher outro:`,
			...itens.slice(0, 30).map((x) => linhaDoItem(member.guild, 'canais', x)),
			...(itens.length > 30 ? [`… e mais ${itens.length - 30}.`] : []),
			'-# Nenhum canal do servidor é apagado, e os textos e as outras configurações continuam salvos.',
		],
		sim: { id: ID_CFG.resetarSim, rotulo: 'Sim, resetar tudo', emoji: icone('lixeira') },
		nao: { id: ID_CFG.canais },
		emojiVoltar: icone('voltar'),
	});
}

async function resetar(i: Componente) {
	const quem: QuemMuda = { member: i.member, permissoes: i.memberPermissions };
	const itens = resetaveis(i.member, i.memberPermissions);
	await i.deferUpdate();
	const falhas: string[] = [];
	for (const x of itens) {
		try {
			await x.d.salvar([], quem);
		} catch (e) {
			console.error(`Configurações: ${chaveDe(x)} não foi resetado:`, e);
			falhas.push(`${nomeCurto(x.d)} (${explicarErro(e)})`);
		}
	}
	const tirados = itens.length - falhas.length;
	const aviso = [`${icone('sucesso')} ${plural(tirados, 'canal resetado', 'canais resetados')}.`];
	if (falhas.length) aviso.push(`${icone('aviso')} Não consegui: ${trecho(falhas.join(', '), 400)}.`);
	return mostrar(i, painelDependencias(i.member, i.memberPermissions, 'canais', aviso.join('\n')));
}

// ---------- Criação automática ----------

interface DoPlano extends Item {
	d: CanalDeclarado;
	automatico: CanalAutomatico;
	/** O canal do servidor que já serve (null = criar). */
	canal: GuildBasedChannel | null;
	/** Era para ser só da equipe, mas todo mundo vê: só entra se a pessoa marcar. */
	aberto: boolean;
}

/** O que a Criação automática faria agora: só o que não tem canal (ou tinha um que foi apagado). */
function planoAutomatico(member: GuildMember, permissoes: Permissoes): DoPlano[] {
	const guild = member.guild;
	return paginasDe(member, permissoes, 'canais').itens.flatMap(({ modulo, d }): DoPlano[] => {
		const { automatico } = d as CanalDeclarado;
		if (!automatico || d.trancado?.({ member, permissoes }) || d.ids.some((id) => guild.channels.cache.has(id))) return [];
		const canal = canalQueServe(guild, automatico);
		return [{ modulo, d: d as CanalDeclarado, automatico, canal, aberto: !!canal && automatico.quemVe !== 'todos' && visivelParaTodos(guild, canal) }];
	});
}

/** O que cada pessoa marcou na tela (some se o bot reiniciar: aí a tela aparece de novo antes de criar qualquer coisa). */
const marcados = new Map<string, Set<string>>();
const criando = new Set<string>();
const chaveDaPessoa = (member: GuildMember) => `${member.guild.id}:${member.id}`;

/** Por que não dá para criar canais (null = dá). Usar os que já existem sempre dá. */
function problemaParaCriar(member: GuildMember, permissoes: Permissoes): string | null {
	if (!member.guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) return 'para eu criar canais, me dê a permissão **Gerenciar canais**';
	if (!temPermissao(member, PermissionFlagsBits.ManageChannels, permissoes) && member.id !== member.guild.ownerId) return 'só quem tem a permissão **Gerenciar canais** cria canais por aqui';
	return null;
}

const VE = { administradores: 'só administradores veem', equipe: 'administradores e suporte veem', todos: 'todos veem, só eu escrevo' } as const;

function painelAutomatico(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const chave = chaveDaPessoa(member);
	const problema = problemaParaCriar(member, permissoes);
	const plano = planoAutomatico(member, permissoes).filter((x) => x.canal || !problema);
	if (!plano.length) {
		marcados.delete(chave);
		return painelDependencias(member, permissoes, 'canais', problema && planoAutomatico(member, permissoes).length ? `${icone('aviso')} ${maiuscula(problema)}.` : `${icone('sucesso')} Os canais principais já estão todos escolhidos.`);
	}
	if (marcados.size > 500) marcados.clear();
	if (!marcados.has(chave)) marcados.set(chave, new Set(plano.filter((x) => !x.aberto).map(chaveDe)));
	const escolha = marcados.get(chave)!;
	const quantos = plano.filter((x) => escolha.has(chaveDe(x))).length;
	const linhas = plano.map((x) => {
		const oQue = x.canal ? `usar ${x.canal}` : `criar \`${nomeDoCanalNovo(x.automatico)}\` (${VE[x.automatico.quemVe]})`;
		return `${icone(escolha.has(chaveDe(x)) ? 'cor_verde' : 'cor_vermelho')} **${trecho(nomeCurto(x.d), 60)}:** ${oQue}${x.automatico.nota ? ` · ${x.automatico.nota}` : ''}${x.aberto ? `\n-# ${icone('aviso')} Todo mundo vê esse canal. Marque só se estiver certo.` : ''}`;
	});
	const topo = [`## ${icone('varinha')} Criação automática`];
	if (aviso) topo.push(aviso);
	topo.push('Aproveito os canais que você já tem com o nome certo e crio os que faltam. Os que já estão escolhidos não mudam.', '');
	const cabem = caber(linhas, MAX_TEXTO - topo.join('\n').length);
	topo.push(...cabem);
	if (cabem.length < linhas.length) topo.push(`-# …e mais ${linhas.length - cabem.length}, que aparecem no menu.`);
	if (problema) topo.push(`-# ${icone('aviso')} ${maiuscula(problema)}.`);
	return painel(
		container([texto(topo.join('\n')), separador(), rodape(member.guild)]),
		linha(
			lista(ID_CFG.automaticoItens, ...plano.slice(0, 25).map((x) => opcao(chaveDe(x), nomeCurto(x.d), { emoji: icone(x.d.emoji), padrao: escolha.has(chaveDe(x)) })))
				.setMinValues(0)
				.setMaxValues(Math.min(25, plano.length))
				.setPlaceholder('Marque o que eu devo fazer'),
		),
		linha(
			botao(ID_CFG.canais, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_CFG.automaticoSim, `Confirmar (${quantos})`, { estilo: ButtonStyle.Success, emoji: icone('sucesso'), desativado: !quantos }),
		),
	);
}

async function criarAutomatico(i: Componente) {
	const chave = chaveDaPessoa(i.member);
	const escolha = marcados.get(chave);
	if (!escolha) return mostrar(i, painelAutomatico(i.member, i.memberPermissions, `${icone('info')} Confira de novo antes de confirmar.`));
	if (criando.has(i.guildId)) return mostrar(i, painelDependencias(i.member, i.memberPermissions, 'canais', `${icone('ampulheta')} Já estou criando os canais. Espere um pouco e abra de novo.`));
	criando.add(i.guildId);
	const quem: QuemMuda = { member: i.member, permissoes: i.memberPermissions };
	const feitos: string[] = [];
	const falhas: string[] = [];
	try {
		await i.deferUpdate();
		for (const x of planoAutomatico(i.member, i.memberPermissions)) {
			if (!escolha.has(chaveDe(x))) continue;
			try {
				const problema = x.canal ? null : problemaParaCriar(i.member, i.memberPermissions);
				if (problema) {
					falhas.push(`**${nomeCurto(x.d)}:** ${problema}`);
					continue;
				}
				const canal = x.canal ?? (await criarCanal(x.automatico, i.member, i.memberPermissions));
				await x.d.salvar([canal.id], quem);
				feitos.push(`<#${canal.id}>`);
			} catch (e) {
				console.warn(`Criação automática em "${i.guild.name}": ${chaveDe(x)}: ${explicarErro(e)}`);
				falhas.push(`**${nomeCurto(x.d)}:** ${explicarErro(e)}`);
			}
		}
	} finally {
		criando.delete(i.guildId);
		marcados.delete(chave);
	}
	const aviso = feitos.length ? [`${icone('sucesso')} ${plural(feitos.length, 'canal definido', 'canais definidos')}: ${feitos.join(' ')}`] : [];
	aviso.push(...falhas.slice(0, 5).map((f) => `${icone('aviso')} ${f}.`));
	return mostrar(i, painelDependencias(i.member, i.memberPermissions, 'canais', aviso.join('\n') || `${icone('info')} Nada para fazer: isso já foi resolvido.`));
}

// ---------- Interações ----------

/** As telas de Cargos e de Canais. Devolve false para um botão que não é daqui (ou não existe mais). */
export async function tratarCargosECanais(i: Componente): Promise<boolean> {
	const [, acao, tipo, ...resto] = i.customId.split(':');
	const aqui = `cfg:${acao}`;
	const { member, memberPermissions } = i;
	switch (aqui) {
		case ID_CFG.cargos:
			await mostrar(i, painelDependencias(member, memberPermissions, 'cargos'));
			return true;
		case ID_CFG.canais:
			await mostrar(i, painelDependencias(member, memberPermissions, 'canais'));
			return true;
		case ID_CFG.automatico:
			marcados.delete(chaveDaPessoa(member));
			await mostrar(i, painelAutomatico(member, memberPermissions));
			return true;
		case ID_CFG.automaticoItens:
			if (i.isStringSelectMenu()) marcados.set(chaveDaPessoa(member), new Set(i.values));
			await mostrar(i, painelAutomatico(member, memberPermissions));
			return true;
		case ID_CFG.automaticoSim:
			await criarAutomatico(i);
			return true;
		case ID_CFG.resetar:
			await mostrar(i, painelResetar(member, memberPermissions));
			return true;
		case ID_CFG.resetarSim:
			await resetar(i);
			return true;
	}
	if (!ehTipo(tipo)) return false;
	if (aqui === ID_CFG.lista) await mostrar(i, painelDependencias(member, memberPermissions, tipo, undefined, Number(resto[0])));
	else if (aqui === ID_CFG.redefinir && i.isStringSelectMenu()) {
		const [modulo = '', ...id] = (i.values[0] ?? '').split(':');
		await mostrar(i, painelDoItem(member, memberPermissions, tipo, modulo, id.join(':'), Number(resto[0]) || 0));
	} else if (aqui === ID_CFG.escolher || aqui === ID_CFG.tirar) {
		const [modulo = '', pagina, ...id] = resto;
		const escolhidos = aqui === ID_CFG.tirar ? [] : (tipo === 'cargos' && i.isRoleSelectMenu()) || (tipo === 'canais' && i.isChannelSelectMenu()) ? [...i.values] : null;
		if (!escolhidos) return false;
		await escolher(i, tipo, modulo, Number(pagina) || 0, id.join(':'), escolhidos);
	} else return false;
	return true;
}
