import { ButtonStyle, ChannelSelectMenuBuilder, type Guild, type GuildMember, type PermissionsBitField } from 'discord.js';
import { icone, type NomeIcone } from '../emojis';
import { ID_CFG } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { moduloDeclarado, modulosDeclarados, type EventoDeclarado, type ModuloDeclarado } from '../registro/registro';
import { ENVIAR, avisoDoCanal } from '../util/canais';
import { caber, emPartes } from '../util/texto';
import { TIPOS_DE_CANAL, botao, canalDeTexto, container, linha, lista, mostrar, opcao, painel, separador, texto, trecho, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { canalDoGrupo, canalPadraoDosLogs, canalSoDoEvento, definirCanalDoEvento, definirCanalDoGrupo, definirCanalPadrao, definirLigados, situacaoDoEvento } from './dados';
import { ID_LOG } from './ids';
import { falhaDosLogs, registrarEvento } from './registrar';

/**
 * Configurações → Registros: o canal padrão, o canal de cada módulo e, evento por evento, se é
 * registrado e onde. Os eventos vêm do registro central: um módulo novo aparece aqui sozinho.
 */

type Permissoes = Readonly<PermissionsBitField>;

const comLogs = (): (ModuloDeclarado & { logs: readonly EventoDeclarado[] })[] => modulosDeclarados().filter((m): m is ModuloDeclarado & { logs: readonly EventoDeclarado[] } => !!m.logs?.length);
const nomeDoCanal = (guild: Guild, id: string | null) => (id ? (canalDeTexto(guild, id)?.toString() ?? '*canal apagado*') : 'nenhum canal');

function contar(guild: Guild) {
	let ligados = 0;
	let chegam = 0;
	let total = 0;
	for (const m of comLogs()) {
		for (const e of m.logs) {
			const s = situacaoDoEvento(guild.id, m, e);
			total++;
			if (s.ligado) ligados++;
			if (s.ligado && canalDeTexto(guild, s.canalId)) chegam++;
		}
	}
	return { ligados, chegam, total };
}

/** Uma linha para a tela de Configurações. */
export function resumoDosLogs(guild: Guild): string {
	const { chegam, total } = contar(guild);
	return chegam ? `${chegam} de ${total} eventos registrados` : 'nada é registrado: escolha um canal';
}

function menuDeCanal(guild: Guild, customId: string, atual: string | null, vazio: string) {
	const menu = new ChannelSelectMenuBuilder().setCustomId(customId).setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(1).setPlaceholder(trecho(vazio, 140));
	return canalDeTexto(guild, atual) ? menu.setDefaultChannels(atual!) : menu;
}

/** "Canal padrão (#logs)" para o menu vazio, que não mostra menções. */
const semMencao = (guild: Guild, id: string | null) => {
	const canal = canalDeTexto(guild, id);
	return canal ? `#${canal.name}` : 'nenhum';
};

/** O texto de uma mensagem inteira. */
const MAX_TEXTO = 4000;
/** Um módulo por linha. Os ícones são a parte mais comprida e estão também no menu: sem espaço para todos, a lista vai sem eles. */
function listaDosModulos(linhas: readonly [NomeIcone, string][], max: number): string {
	const comIcones = linhas.map(([emoji, l]) => `${icone(emoji)} ${l}`).join('\n');
	return comIcones.length <= max ? comIcones : caber(linhas.map(([, l]) => l), max).join('\n');
}

export function painelLogs(member: GuildMember, permissoes: Permissoes, aviso?: string): Painel {
	const guild = member.guild;
	const padrao = canalPadraoDosLogs(guild.id);
	const { ligados, chegam } = contar(guild);
	const topo = [`## ${icone('logs')} Registros`, '-# Tudo o que eu faço e a equipe muda, com quem fez, quando e os detalhes. Cada evento pode ter o próprio canal ou ficar desligado.'];
	if (aviso) topo.push(aviso);
	const semCanal = ligados - chegam;
	if (semCanal) topo.push(`-# ${icone('aviso')} ${semCanal === 1 ? '1 evento ligado está' : `${semCanal} eventos ligados estão`} sem canal: escolha o canal padrão abaixo.`);
	const problema = avisoDoCanal(guild, padrao, [...ENVIAR, 'AttachFiles']);
	if (problema) topo.push(`-# ${problema}`);
	const falha = falhaDosLogs(guild.id);
	if (falha) topo.push(`-# ${icone('aviso')} O último registro não chegou em <#${falha.canalId}>: ${falha.motivo}.`);
	const linhas = comLogs().map((m): [NomeIcone, string] => {
		if (!podeUsar(member, m.funcao, permissoes)) return [m.emoji, `**${m.nome}** · ${icone('cadeado')}`];
		const situacoes = m.logs.map((e) => situacaoDoEvento(guild.id, m, e));
		const n = situacoes.filter((s) => s.ligado).length;
		const canais = [...new Set(situacoes.filter((s) => s.ligado).map((s) => s.canalId))];
		// O canal padrão está logo acima: só digo onde quando é outro
		const onde = canais.length > 1 ? ` · ${canais.length} canais` : padrao && canais[0] === padrao ? '' : ` · ${nomeDoCanal(guild, canais[0])}`;
		return [m.emoji, `**${m.nome}** · ${n ? `${n} de ${m.logs.length}${onde}` : 'desligado'}`];
	});
	const oPadrao = `${icone('canal')} **Canal padrão**\n-# Recebe tudo o que não tem outro canal: na lista, os módulos que não dizem para onde vão. Deixe visível só para a equipe.`;
	const abertos = comLogs().filter((m) => podeUsar(member, m.funcao, permissoes));
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(oPadrao),
			linha(menuDeCanal(guild, ID_LOG.canal, padrao, 'Nenhum: só registro o que tem canal próprio')),
			separador(),
			texto(listaDosModulos(linhas, MAX_TEXTO - topo.join('\n').length - oPadrao.length)),
			// Um menu do Discord tem até 25 opções: os outros módulos vão no seguinte
			...emPartes(abertos, 25).map((parte, k) =>
				linha(
					lista(k ? `${ID_LOG.modulo}:${k}` : ID_LOG.modulo, ...parte.map((m) => opcao(m.id, m.nome, { emoji: icone(m.emoji), descricao: trecho(m.logs.map((e) => e.nome).join(', '), 100) }))).setPlaceholder(
						k ? `Mais módulos: ${parte[0].nome} a ${parte.at(-1)!.nome}` : 'Escolha o módulo para configurar',
					),
				),
			),
		]),
		linha(botao(ID_CFG.inicio, 'Voltar', { emoji: icone('voltar') }), botao(ID_CFG.canais, 'Canais', { emoji: icone('canal') })),
	);
}

const ORIGEM = { evento: 'canal próprio', modulo: 'canal do módulo', padrao: 'canal padrão' } as const;

function painelDoModulo(member: GuildMember, permissoes: Permissoes, m: ModuloDeclarado & { logs: readonly EventoDeclarado[] }, aviso?: string): Painel {
	const guild = member.guild;
	const topo = [`## ${icone(m.emoji)} Registros de ${m.nome}`];
	if (aviso) topo.push(aviso);
	const linhas = m.logs.map((e) => {
		const s = situacaoDoEvento(guild.id, m, e);
		const onde = !s.ligado ? 'desligado' : s.canalId ? `${nomeDoCanal(guild, s.canalId)} · ${ORIGEM[s.origem!]}` : 'ligado, mas sem canal';
		return `${icone(!s.ligado ? 'cor_vermelho' : canalDeTexto(guild, s.canalId) ? 'cor_verde' : 'cor_amarelo')} **${e.nome}** · ${onde}\n-# ${e.descricao}`;
	});
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(linhas.join('\n')),
		separador(),
		texto(`${icone('ligar')} **O que é registrado**\n-# Marque os ligados. Os desmarcados não são registrados.`),
		linha(
			lista(`${ID_LOG.ligados}:${m.id}`, ...m.logs.map((e) => opcao(e.id, e.nome, { emoji: icone(e.emoji), padrao: situacaoDoEvento(guild.id, m, e).ligado })))
				.setMinValues(0)
				.setMaxValues(m.logs.length)
				.setPlaceholder('Nenhum evento registrado'),
		),
	];
	if (m.logs.some((e) => !e.canal)) {
		itens.push(
			texto(`${icone('canal')} **Canal de ${m.nome}**\n-# Para os eventos deste módulo que não têm um canal próprio.`),
			linha(menuDeCanal(guild, `${ID_LOG.canalDoModulo}:${m.id}`, canalDoGrupo(guild.id, m), `O canal padrão (${semMencao(guild, canalPadraoDosLogs(guild.id))})`)),
		);
	}
	itens.push(linha(lista(`${ID_LOG.evento}:${m.id}`, ...m.logs.map((e) => opcao(e.id, e.nome, { emoji: icone(e.emoji) }))).setPlaceholder('Abrir um evento: canal próprio e teste')));
	const botoes = [botao(ID_LOG.abrir, 'Voltar', { emoji: icone('voltar') })];
	if (m.abrir) botoes.push(botao(m.abrir, 'Abrir módulo', { emoji: icone(m.emoji) }));
	return painel(container(itens), linha(...botoes));
}

function painelDoEvento(guild: Guild, m: ModuloDeclarado, e: EventoDeclarado, aviso?: string): Painel {
	const s = situacaoDoEvento(guild.id, m, e);
	const topo = [`## ${icone(e.emoji)} ${e.nome}`, `-# ${m.nome} · ${e.descricao}`];
	if (aviso) topo.push(aviso);
	const semProprio = canalDoGrupo(guild.id, m) ?? canalPadraoDosLogs(guild.id);
	const problema = s.ligado ? avisoDoCanal(guild, s.canalId, e.anexo ? [...ENVIAR, 'AttachFiles'] : ENVIAR) : null;
	const alvo = `${m.id}:${e.id}`;
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			texto(
				[
					`${icone(s.ligado ? 'cor_verde' : 'cor_vermelho')} **${s.ligado ? 'Ligado' : 'Desligado'}**`,
					`${icone('canal')} **Vai para:** ${nomeDoCanal(guild, s.canalId)}${s.origem ? ` (${ORIGEM[s.origem]})` : ''}`,
					...(problema ? [`-# ${problema}`] : []),
				].join('\n'),
			),
			texto(`${icone('canal')} **Canal só deste evento**\n-# Vazio, ele vai para o canal do módulo ou para o padrão.`),
			linha(menuDeCanal(guild, `${ID_LOG.canalDoEvento}:${alvo}`, canalSoDoEvento(guild.id, m, e), `Sem canal próprio (vai para ${semMencao(guild, semProprio)})`)),
		]),
		linha(
			botao(`${ID_LOG.ver}:${m.id}`, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_LOG.alternar}:${alvo}`, s.ligado ? 'Desligar' : 'Ligar', { estilo: s.ligado ? ButtonStyle.Secondary : ButtonStyle.Success, emoji: icone('ligar') }),
			botao(`${ID_LOG.testar}:${alvo}`, 'Enviar teste', { estilo: ButtonStyle.Primary, emoji: icone('teste'), desativado: !canalDeTexto(guild, s.canalId) }),
		),
	);
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('log:')) return false;
	if (!i.isModalSubmit()) await tratar(i);
	return true;
}

async function tratar(i: Componente) {
	const { guild, member, memberPermissions } = i;
	const [, acao, moduloId, eventoId] = i.customId.split(':');
	const qual = `log:${acao}`;
	const inicio = (aviso?: string) => mostrar(i, painelLogs(member, memberPermissions, aviso));
	const ok = (t: string) => `${icone('sucesso')} ${t}`;

	if (qual === ID_LOG.abrir) return inicio();
	if (qual === ID_LOG.canal) {
		if (!i.isChannelSelectMenu()) return;
		const id = i.values[0] ?? null;
		definirCanalPadrao(guild, id);
		return inicio(id ? ok(`Os registros vão para <#${id}>, menos os que têm um canal próprio.`) : `${icone('info')} Sem canal padrão: só registro o que tem um canal próprio.`);
	}

	const m = moduloDeclarado(qual === ID_LOG.modulo && i.isStringSelectMenu() ? (i.values[0] ?? '') : (moduloId ?? ''));
	if (!m?.logs?.length) return inicio();
	if (!podeUsar(member, m.funcao, memberPermissions)) return inicio(`${icone('cadeado')} Você não pode mudar os registros de ${m.nome}.`);
	const modulo = m as ModuloDeclarado & { logs: readonly EventoDeclarado[] };
	const doModulo = (aviso?: string) => mostrar(i, painelDoModulo(member, memberPermissions, modulo, aviso));

	switch (qual) {
		case ID_LOG.modulo:
		case ID_LOG.ver:
			return doModulo();
		case ID_LOG.ligados: {
			if (!i.isStringSelectMenu()) return;
			definirLigados(guild, m, i.values);
			return doModulo(ok(i.values.length ? `${i.values.length === 1 ? '1 evento ligado' : `${i.values.length} eventos ligados`}.` : 'Nada deste módulo é registrado.'));
		}
		case ID_LOG.canalDoModulo: {
			if (!i.isChannelSelectMenu()) return;
			const id = i.values[0] ?? null;
			definirCanalDoGrupo(guild, m, id);
			return doModulo(id ? ok(`Os registros de ${m.nome} vão para <#${id}>.`) : `${icone('info')} Sem canal próprio: vale o canal padrão.`);
		}
	}

	const e = modulo.logs.find((x) => x.id === (qual === ID_LOG.evento && i.isStringSelectMenu() ? i.values[0] : eventoId));
	if (!e) return doModulo();
	const doEvento = (aviso?: string) => mostrar(i, painelDoEvento(guild, m, e, aviso));
	switch (qual) {
		case ID_LOG.evento:
			return doEvento();
		case ID_LOG.alternar: {
			const ligar = !situacaoDoEvento(guild.id, m, e).ligado;
			definirLigados(guild, m, modulo.logs.filter((x) => (x === e ? ligar : situacaoDoEvento(guild.id, m, x).ligado)).map((x) => x.id));
			return doEvento(ligar ? ok('Ligado.') : `${icone('cor_vermelho')} Desligado: não registro mais.`);
		}
		case ID_LOG.canalDoEvento: {
			if (!i.isChannelSelectMenu()) return;
			const id = i.values[0] ?? null;
			definirCanalDoEvento(guild, m, e, id);
			return doEvento(id ? ok(`Vai para <#${id}>.`) : `${icone('info')} Sem canal próprio.`);
		}
		case ID_LOG.testar: {
			await i.deferUpdate();
			const { canalId } = situacaoDoEvento(guild.id, m, e);
			const foi = await registrarEvento(guild, `${m.id}.${e.id}`, { titulo: `Teste: ${e.nome}`, por: i.user.id, linhas: [['O que aparece aqui', e.descricao]] }, { teste: true });
			return doEvento(foi ? ok(`Teste enviado em <#${canalId}>.`) : `${icone('aviso')} Não consegui mandar: ${falhaDosLogs(guild.id)?.motivo ?? 'escolha um canal que exista'}.`);
		}
		default:
			return doModulo();
	}
}
