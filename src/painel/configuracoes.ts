import { ButtonStyle, ChannelSelectMenuBuilder, RoleSelectMenuBuilder, escapeMarkdown, type Guild, type GuildMember, type PermissionsBitField } from 'discord.js';
import { FUSO, nomeDoFuso } from '../agendamentos/tempo';
import { problemaAoSalvar } from '../armazenamento';
import { CORES_DO_TEMA, icone, lerTemaDosIcones } from '../emojis';
import { estado } from '../estado';
import { ID_LOG } from '../logs/ids';
import { resumoDosLogs } from '../logs/painel';
import { podeUsar, recusaParaDar } from '../permissoes';
import { dependenciasDe, diagnosticar, problemaDaDependencia, type DiagnosticoDoModulo, type TipoDeDependencia } from '../registro/conferir';
import { falhasDoRegistro, moduloDeclarado, modulosDeclarados, type CanalDeclarado, type CargoDeclarado, type ModuloDeclarado, type QuemMuda } from '../registro/registro';
import { ID_TEMA } from '../tema/ids';
import {
	TIPOS_DE_CANAL,
	botao,
	container,
	linha,
	lista,
	maiuscula,
	mostrar,
	opcao,
	painel,
	separador,
	texto,
	trecho,
	type Componente,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ID_CFG, ID_PAINEL } from './ids';

/**
 * Configurações (/painel → Configurações). As telas de Cargos, de Canais e o Diagnóstico são
 * montadas com o que cada módulo declara no registro (src/registro): nada aqui conhece um módulo.
 */

type Permissoes = Readonly<PermissionsBitField>;
type Declarada = CargoDeclarado | CanalDeclarado;

/** Cargos ou canais por página: cada um tem o próprio menu, e o Discord aceita 40 peças por mensagem. */
const POR_PAGINA = 5;
/** Quanto texto cabe nas listas, com folga para o limite de 4.000 caracteres do Discord. */
const MAX_TEXTO = 3300;

const TIPOS: Record<TipoDeDependencia, { nome: string; um: string; emoji: 'cargo' | 'canal'; botao: string }> = {
	cargos: { nome: 'Cargos', um: 'cargo', emoji: 'cargo', botao: ID_CFG.cargos },
	canais: { nome: 'Canais', um: 'canal', emoji: 'canal', botao: ID_CFG.canais },
};
const ehTipo = (t: string | undefined): t is TipoDeDependencia => t === 'cargos' || t === 'canais';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

const existe = (guild: Guild, tipo: TipoDeDependencia, id: string) => (tipo === 'cargos' ? guild.roles.cache.has(id) : guild.channels.cache.has(id));

/** "@A @B +2", ou "apagado" para o que não existe mais. */
function mencoes(guild: Guild, tipo: TipoDeDependencia, ids: string[], max = 2): string {
	const nomes = ids.slice(0, max).map((id) => (existe(guild, tipo, id) ? (tipo === 'cargos' ? `<@&${id}>` : `<#${id}>`) : '*apagado*'));
	return `${nomes.join(' ')}${ids.length > max ? ` +${ids.length - max}` : ''}`;
}

const podeVer = (member: GuildMember, permissoes: Permissoes) => (m: ModuloDeclarado) => podeUsar(member, m.funcao, permissoes);
const contarProblemas = (d: DiagnosticoDoModulo[]) => d.reduce((n, x) => n + x.problemas.length, 0) + (problemaAoSalvar() ? 1 : 0) + estado.servicosParados.length + falhasDoRegistro().length;

/** Quantos problemas dos módulos o Diagnóstico mostra a essa pessoa (os do bot inteiro já aparecem no painel principal). */
export const problemasDosModulos = (member: GuildMember, permissoes: Permissoes) => diagnosticar(member.guild, podeVer(member, permissoes)).reduce((n, d) => n + d.problemas.length, 0);

// ---------- Início ----------

export function painelConfiguracoes(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const guild = member.guild;
	const diagnostico = diagnosticar(guild, podeVer(member, permissoes));
	const problemas = contarProblemas(diagnostico);
	const contar = (tipo: TipoDeDependencia) => {
		let escolhidos = 0;
		let total = 0;
		for (const m of modulosDeclarados()) {
			const { itens } = dependenciasDe(guild, m, tipo);
			total += itens.length;
			escolhidos += itens.filter((d) => d.ids.length).length;
		}
		return `${escolhidos} de ${total} ${escolhidos === 1 ? 'escolhido' : 'escolhidos'}`;
	};
	const topo = [`## ${icone('configuracoes')} Configurações`, `${icone('seta')} O que precisa configurar?`];
	if (aviso) topo.push(aviso);
	const linhas = [
		`${icone('cargo')} **Cargos** · ${contar('cargos')}\n-# Quem usa o bot, quem atende e os cargos que eu dou ou marco, de todos os módulos.`,
		`${icone('canal')} **Canais** · ${contar('canais')}\n-# Onde cada módulo posta, avisa e atende.`,
		`${icone('logs')} **Registros (logs)** · ${resumoDosLogs(guild)}\n-# O que eu registro, em qual canal, e o que fica desligado.`,
		`${icone('aparencia')} **Tema da loja** · cor dos ícones: ${CORES_DO_TEMA[lerTemaDosIcones().cor].nome}`,
		`${icone(problemas ? 'aviso' : 'sucesso')} **Diagnóstico** · ${problemas ? `${plural(problemas, 'coisa precisa', 'coisas precisam')} de atenção` : 'tudo certo'}`,
		`-# ${icone('relogio')} Fuso dos horários: ${nomeDoFuso(FUSO)} (muda no arquivo .env, em FUSO_HORARIO)`,
	];
	return painel(
		container([texto(topo.join('\n')), separador(), texto(linhas.join('\n'))]),
		linha(
			botao(ID_CFG.cargos, 'Cargos', { emoji: icone('cargo') }),
			botao(ID_CFG.canais, 'Canais', { emoji: icone('canal') }),
			botao(ID_LOG.abrir, 'Registros', { emoji: icone('logs') }),
			botao(ID_TEMA.abrir, 'Tema da loja', { emoji: icone('aparencia') }),
			botao(ID_CFG.diagnostico, 'Diagnóstico', { emoji: icone(problemas ? 'aviso' : 'sucesso') }),
		),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Cargos e Canais: todos os módulos ----------

interface Grupo {
	modulo: ModuloDeclarado;
	itens: Declarada[];
	erro: string | null;
	problemas: number;
	pode: boolean;
}

function gruposDe(member: GuildMember, permissoes: Permissoes, tipo: TipoDeDependencia): Grupo[] {
	return modulosDeclarados()
		.map((modulo) => {
			const { itens, erro } = dependenciasDe(member.guild, modulo, tipo);
			return { modulo, itens, erro, pode: podeUsar(member, modulo.funcao, permissoes), problemas: itens.filter((d) => problemaDaDependencia(member.guild, tipo, d)).length };
		})
		.filter((g) => g.itens.length || g.erro);
}

function linhaDoGrupo(guild: Guild, tipo: TipoDeDependencia, g: Grupo, max: number): string {
	const nome = `${icone(g.modulo.emoji)} **${g.modulo.nome}**`;
	if (!g.pode) return `${nome} · ${icone('cadeado')} só quem pode usar esse módulo vê e muda`;
	if (g.erro) return `${nome}\n-# ${icone('aviso')} Não consegui ler: ${g.erro}.`;
	const escolhidos = g.itens.filter((d) => d.ids.length);
	const partes = escolhidos.slice(0, max).map((d) => `${trecho(d.nome, 40)}: ${mencoes(guild, tipo, d.ids)}`);
	if (escolhidos.length > max) partes.push(`${max ? 'mais ' : ''}${plural(escolhidos.length - max, 'escolhido', 'escolhidos')}`);
	const vazios = g.itens.length - escolhidos.length;
	if (vazios) partes.push(escolhidos.length ? `${vazios} sem escolher` : 'nada escolhido');
	return `${nome}${g.problemas ? ` · ${icone('aviso')} ${plural(g.problemas, 'problema', 'problemas')}` : ''}\n-# ${partes.join(' · ')}`;
}

/** Todos os cargos (ou canais) que o bot usa, por módulo. */
export function painelDependencias(member: GuildMember, permissoes: Permissoes, tipo: TipoDeDependencia, aviso?: string): Painel {
	const guild = member.guild;
	const t = TIPOS[tipo];
	const grupos = gruposDe(member, permissoes, tipo);
	const topo = [
		`## ${icone(t.emoji)} ${t.nome}`,
		`-# Todos os ${tipo} que o bot usa, por módulo. É o mesmo ${t.um} do painel de cada módulo: mudando aqui, muda lá.`,
	];
	if (aviso) topo.push(aviso);
	// Mostra o máximo de detalhes que cabe na mensagem
	let max = 4;
	let linhas: string[];
	do linhas = grupos.map((g) => linhaDoGrupo(guild, tipo, g, max));
	while (linhas.join('\n').length > MAX_TEXTO && max-- > 0);
	const abertos = grupos.filter((g) => g.pode && g.itens.length).slice(0, 25);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n') || `${icone('info')} Nenhum módulo usa ${tipo}.`)];
	if (abertos.length) {
		itens.push(
			separador(),
			linha(
				lista(
					`${ID_CFG.modulo}:${tipo}`,
					...abertos.map((g) =>
						opcao(g.modulo.id, g.modulo.nome, {
							emoji: icone(g.modulo.emoji),
							descricao: `${g.itens.filter((d) => d.ids.length).length} de ${g.itens.length} escolhidos${g.problemas ? ` · ${plural(g.problemas, 'problema', 'problemas')}` : ''}`,
						}),
					),
				).setPlaceholder('Escolha o módulo para ver e mudar'),
			),
		);
	}
	const outro: TipoDeDependencia = tipo === 'cargos' ? 'canais' : 'cargos';
	return painel(
		container(itens),
		linha(
			botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(TIPOS[outro].botao, TIPOS[outro].nome, { emoji: icone(TIPOS[outro].emoji) }),
			botao(ID_CFG.diagnostico, 'Diagnóstico', { emoji: icone('sucesso') }),
		),
	);
}

// ---------- Um módulo ----------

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

/** Os cargos (ou canais) de um módulo, cada um com o próprio menu: escolheu, salvou. */
export function painelDoModulo(member: GuildMember, permissoes: Permissoes, tipo: TipoDeDependencia, moduloId: string, pagina = 0, aviso?: string): Painel {
	const guild = member.guild;
	const m = moduloDeclarado(moduloId);
	if (!m || !podeUsar(member, m.funcao, permissoes)) {
		return painelDependencias(member, permissoes, tipo, `${icone('aviso')} ${m ? 'Você não pode mudar esse módulo.' : 'Esse módulo não existe mais.'}`);
	}
	const { itens: todos, erro } = dependenciasDe(guild, m, tipo);
	const paginas = Math.max(1, Math.ceil(todos.length / POR_PAGINA));
	const p = Math.min(Math.max(0, Math.floor(pagina) || 0), paginas - 1);
	const topo = [`## ${icone(m.emoji)} ${m.nome} · ${TIPOS[tipo].nome}${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}`, '-# Escolheu no menu, está salvo. Para tirar, desmarque.'];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!todos.length) itens.push(texto(erro ? `${icone('aviso')} Não consegui ler: ${erro}.` : `${icone('info')} Esse módulo não usa ${tipo} agora.`));
	for (const d of todos.slice(p * POR_PAGINA, (p + 1) * POR_PAGINA)) {
		const trancado = d.trancado?.({ member, permissoes }) ?? null;
		const problema = problemaDaDependencia(guild, tipo, d);
		const linhas = [`${icone(d.emoji)} **${trecho(d.nome, 90)}**${(d.max ?? 1) > 1 ? ` · até ${d.max}` : ''}`, `-# ${d.descricao}`];
		if (problema) linhas.push(`-# ${icone('aviso')} ${maiuscula(problema)}.`);
		if (trancado) linhas.push(`-# ${icone('cadeado')} ${maiuscula(trancado)}.`);
		itens.push(texto(linhas.join('\n')), linha(menuDa(guild, tipo, d, `${ID_CFG.escolher}:${tipo}:${m.id}:${p}:${d.id}`, !!trancado)));
	}
	const outro: TipoDeDependencia = tipo === 'cargos' ? 'canais' : 'cargos';
	const botoes = [botao(TIPOS[tipo].botao, 'Voltar', { emoji: icone('voltar') })];
	if (paginas > 1) {
		botoes.push(
			botao(`${ID_CFG.ver}:${tipo}:${m.id}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_CFG.ver}:${tipo}:${m.id}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
		);
	}
	if (dependenciasDe(guild, m, outro).itens.length) botoes.push(botao(`${ID_CFG.ver}:${outro}:${m.id}:0`, TIPOS[outro].nome, { emoji: icone(TIPOS[outro].emoji) }));
	if (m.abrir) botoes.push(botao(m.abrir, 'Abrir módulo', { estilo: ButtonStyle.Primary, emoji: icone(m.emoji) }));
	return painel(container(itens), linha(...botoes));
}

const mesmos = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/** Alguém escolheu num menu: confere, manda o módulo guardar e mostra a tela de novo. */
async function escolher(i: Componente, tipo: TipoDeDependencia, moduloId: string, pagina: number, id: string) {
	const voltar = (aviso: string) => mostrar(i, painelDoModulo(i.member, i.memberPermissions, tipo, moduloId, pagina, aviso));
	if (!(tipo === 'cargos' ? i.isRoleSelectMenu() : i.isChannelSelectMenu())) return;
	const escolhidos: string[] = i.isAnySelectMenu() ? i.values : [];
	const m = moduloDeclarado(moduloId);
	if (!m || !podeUsar(i.member, m.funcao, i.memberPermissions)) return voltar('');
	const d = dependenciasDe(i.guild, m, tipo).itens.find((x) => x.id === id);
	if (!d) return voltar(`${icone('aviso')} Isso não existe mais: mudou enquanto o painel estava aberto.`);
	const quem: QuemMuda = { member: i.member, permissoes: i.memberPermissions };
	const trancado = d.trancado?.(quem);
	if (trancado) return voltar(`${icone('cadeado')} ${maiuscula(trancado)}.`);
	const ids = escolhidos.slice(0, d.max ?? 1);
	if (mesmos(ids, d.ids)) return voltar(`${icone('info')} Nada mudou.`);
	if (tipo === 'cargos') {
		if (ids.includes(i.guildId)) return voltar(`${icone('aviso')} Não dá para usar @everyone aqui. Escolha um cargo comum.`);
		// Só os novos são conferidos: os que já estavam foram escolhidos por quem podia
		for (const novo of ids.filter((x) => !d.ids.includes(x))) {
			const cargo = i.guild.roles.cache.get(novo);
			if (!cargo) return voltar(`${icone('aviso')} Não achei um dos cargos. Tente de novo.`);
			const recusa = (d as CargoDeclarado).dar ? recusaParaDar(i.member, cargo, i.memberPermissions) : null;
			if (recusa) return voltar(`${icone('aviso')} ${maiuscula(recusa)}.`);
		}
	}
	// Guardar pode mexer em mensagens do canal: o Discord espera sabendo
	await i.deferUpdate();
	try {
		return voltar(await d.salvar(ids, quem));
	} catch (e) {
		console.error(`Configurações: ${m.id} não guardou "${d.id}":`, e);
		return voltar(`${icone('aviso')} Não consegui salvar: ${explicarErro(e)}.`);
	}
}

// ---------- Diagnóstico ----------

/** O que vale para o bot inteiro e não está em nenhum módulo. */
function problemasDoBot(): string[] {
	const linhas: string[] = [];
	const disco = problemaAoSalvar();
	if (disco) linhas.push(`**Dados:** não consigo gravar desde <t:${Math.floor(disco.desde / 1000)}:t> (${escapeMarkdown(disco.motivo)}). Veja se o disco da hospedagem está cheio.`);
	for (const s of estado.servicosParados) linhas.push(`**${s.nome}:** esse serviço não ligou (${trecho(s.motivo, 120)}). Me reinicie; se continuar, veja o log da hospedagem.`);
	for (const f of falhasDoRegistro()) linhas.push(`**Módulo "${f.pasta}":** não carregou as configurações (${trecho(f.motivo, 120)}).`);
	return linhas;
}

export function painelDiagnostico(member: GuildMember, permissoes: Permissoes): Painel {
	const guild = member.guild;
	const modulos = diagnosticar(guild, podeVer(member, permissoes));
	const total = contarProblemas(modulos);
	const certos = modulos.reduce((n, m) => n + m.certos, 0);
	const linhas: string[] = [];
	const doBot = problemasDoBot();
	if (doBot.length) linhas.push(`${icone('automacao')} **Bot**`, ...doBot.map((l) => `-# ${icone('aviso')} ${l}`));
	for (const { modulo, problemas } of modulos) {
		if (!problemas.length) continue;
		linhas.push(`${icone(modulo.emoji)} **${modulo.nome}**`, ...problemas.map((x) => `-# ${icone('aviso')} ${x.onde ? `**${trecho(x.onde, 60)}:** ` : ''}${x.onde ? x.motivo : maiuscula(x.motivo)}.`));
	}
	let mostradas = linhas.length;
	while (linhas.slice(0, mostradas).join('\n').length > MAX_TEXTO) mostradas--;
	if (mostradas < linhas.length) linhas.splice(mostradas, linhas.length, `-# …e mais. Resolva estes e toque em **Conferir de novo**.`);
	const itens: ItemDoContainer[] = [
		texto(
			[
				`## ${icone(total ? 'aviso' : 'sucesso')} Diagnóstico`,
				`-# Conferi agora (<t:${Math.floor(Date.now() / 1000)}:T>) os cargos, os canais, as permissões e o que cada módulo precisa para funcionar.`,
				total ? `${plural(total, 'coisa precisa', 'coisas precisam')} de atenção · ${plural(certos, 'cargo ou canal certo', 'cargos e canais certos')}.` : `Tudo certo: ${plural(certos, 'cargo ou canal conferido', 'cargos e canais conferidos')}.`,
			].join('\n'),
		),
	];
	if (linhas.length) itens.push(separador(), texto(linhas.join('\n')));
	return painel(
		container(itens),
		linha(
			botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_CFG.diagnostico, 'Conferir de novo', { emoji: icone('repetir') }),
			botao(ID_CFG.cargos, 'Cargos', { emoji: icone('cargo') }),
			botao(ID_CFG.canais, 'Canais', { emoji: icone('canal') }),
		),
	);
}

// ---------- Interações ----------

/** Botões e menus das Configurações ("cfg:"). Devolve false para um botão que não existe mais. */
export async function tratarConfiguracoes(i: Componente): Promise<boolean> {
	const [, acao, tipo, modulo, pagina, ...resto] = i.customId.split(':');
	const aqui = `cfg:${acao}`;
	if (aqui === ID_CFG.inicio) await mostrar(i, painelConfiguracoes(i.member, i.memberPermissions));
	else if (aqui === ID_CFG.cargos || aqui === ID_CFG.canais) await mostrar(i, painelDependencias(i.member, i.memberPermissions, aqui === ID_CFG.cargos ? 'cargos' : 'canais'));
	else if (aqui === ID_CFG.diagnostico) await mostrar(i, painelDiagnostico(i.member, i.memberPermissions));
	else if (aqui === ID_CFG.modulo && ehTipo(tipo) && i.isStringSelectMenu()) await mostrar(i, painelDoModulo(i.member, i.memberPermissions, tipo, i.values[0] ?? ''));
	else if (aqui === ID_CFG.ver && ehTipo(tipo)) await mostrar(i, painelDoModulo(i.member, i.memberPermissions, tipo, modulo ?? '', Number(pagina)));
	else if (aqui === ID_CFG.escolher && ehTipo(tipo)) await escolher(i, tipo, modulo ?? '', Number(pagina), resto.join(':'));
	else return false;
	return true;
}
