import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, RoleSelectMenuBuilder, type Guild } from 'discord.js';
import type { GuildMember } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { criarCanal, nomeDoCanalNovo, visivelParaTodos } from '../painel/canais-automaticos';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { modulosDeclarados } from '../registro/registro';
import { tarefasLigadas } from '../util/acompanhar';
import { problemaDaMencao } from '../util/canais';
import { bom, caber, emPartes, plural, ruim, segundos, voltarPara } from '../util/texto';
import { FLAGS_PAINEL_NOVO, botao, canalDeTexto, container, encurtar, linha, lista, mostrar, opcao, painel, painelConfirmar, separador, texto, trecho, type Interacao, type Painel } from '../util/ui';
import { explicarErro, formatarDuracao } from '../util/validacao';
import { mandarAosCanais, rodadaDoOlho } from './canal';
import { DESTINOS, abertas, lerConfig, mudarConfig, mudarDados, ocorrenciaDe, podeSilenciar, resolver, resolvidas, servidorDaCentral, silenciadas, verDados, type Destino, type Ocorrencia } from './dados';
import { CANAIS, canaisFaltando, mandarJa, problemaDoDestino } from './destinos';
import { ID_ODD } from './ids';
import { integracoes, integracoesUsadas } from './integracoes';
import { inventario } from './inventario';
import { BOLA, NOME_DA_GRAVIDADE, dataEHora, duracao, situacaoDe, situacaoGeral } from './mensagens';
import { auditar, auditoriaRodando, baterPonto, corrigir } from './motor';
import { buscarJa, encerrarDoSite, situacaoDoSite } from './site';

/** Olho de Deus (/painel → Configurações → Olho de Deus): a central que vigia o bot e recebe os avisos do site. */

export function resumoDoOlho(guildId: string): string {
	if (!lerConfig(guildId).ativo) return 'desligado';
	const n = abertas(guildId).length;
	return n ? plural(n, 'problema aberto', 'problemas abertos') : 'ligado, sem problemas abertos';
}

const quando = (em: number) => `<t:${segundos(em)}:R>`;

export function painelOlho(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const d = verDados(guild.id);
	const lista = abertas(guild.id);
	const site = situacaoDoSite(guild.id);
	const doBot = situacaoDe(lista.filter((o) => o.origem === 'bot'));
	const faltam = c.ativo ? canaisFaltando(guild) : [];
	const a = d.auditoria;
	const quietos = silenciadas(guild.id);
	return painel(
		container([
			texto(['## 🛡️ OLHO DE DEUS', '-# Vigio o bot o tempo todo, faço uma auditoria completa a cada hora e recebo os avisos do site.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : faltam.length ? 'aviso' : 'ligar')} **Monitoramento** · ${c.ativo ? 'ligado' : 'desligado'}`,
					...(c.ativo && a ? [`${doBot.bola} **Bot** · ${doBot.texto}`, `${icone('info')} **Geral** · ${situacaoGeral(lista, d.site, quietos.length)}`] : []),
					`${icone('globo')} **Site** · ${site.texto}${d.site ? ` · última auditoria ${quando(d.site.em)}` : ''}`,
					`${icone('aviso')} **Problemas abertos** · ${lista.length}${lista.length ? ` (${(['critico', 'alto', 'medio', 'baixo'] as const).flatMap((g) => { const n = lista.filter((o) => o.gravidade === g).length; return n ? [`${n} ${NOME_DA_GRAVIDADE[g].toLowerCase()}`] : []; }).join(', ')})` : ''}`,
					...(quietos.length ? [`${icone('pausar')} **Marcados como resolvidos, mas continuam** · ${quietos.slice(0, 5).map((o) => o.id).join(', ')}`] : []),
					`${icone('relogio')} **Última auditoria** · ${a ? `${dataEHora(a.em)} (${quando(a.em)})` : 'nenhuma ainda'}`,
					...(c.ativo ? [`${icone('agendar')} **Próxima auditoria** · ${d.proxima ? `${dataEHora(d.proxima)} (${quando(d.proxima)})` : 'em instantes'}`] : []),
					`${icone('automacao')} **Recuperação automática** · ${c.recuperar ? 'ligada: ligo de novo um serviço ou uma tarefa que parou' : 'desligada: só aviso'}`,
				].join('\n'),
			),
			...(faltam.length ? [separador(), texto(faltam.map((x) => `-# ${icone('aviso')} Falta ${problemaDoDestino(guild, x)}.`).join('\n'))] : []),
			...(c.erroDoCanal ? [texto(`-# ${icone('aviso')} ${trecho(c.erroDoCanal.motivo, 250)} · ${quando(c.erroDoCanal.em)}`)] : []),
			separador(),
			linha(
				botao(`${ID_ODD.lista}:abertas:0`, 'Ocorrências', { emoji: icone('logs') }),
				botao(`${ID_ODD.sistemas}:0`, 'Sistemas', { emoji: icone('olho') }),
				botao(ID_ODD.canais, 'Canais', { emoji: icone('canal') }),
				botao(ID_ODD.avisos, 'Avisos', { emoji: icone('notificar') }),
				botao(ID_ODD.recuperar, `Recuperação: ${c.recuperar ? 'desligar' : 'ligar'}`, { emoji: icone('automacao') }),
			),
		]),
		linha(
			botao(ID_ODD.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(ID_ODD.auditar, 'Auditar agora', { estilo: ButtonStyle.Primary, emoji: icone('repetir'), desativado: !c.ativo }),
			botao(`${ID_LOG.ver}:olho`, 'Registros', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- Ocorrências ----------

const POR_PAGINA = 8;
function painelLista(guild: Guild, quais: 'abertas' | 'resolvidas', pagina: number): Painel {
	const todas = quais === 'abertas' ? abertas(guild.id) : resolvidas(guild.id);
	const paginas = emPartes(todas, POR_PAGINA);
	const p = Math.min(Math.max(pagina, 0), Math.max(paginas.length - 1, 0));
	const desta = paginas[p] ?? [];
	const linhas = desta.map((o) => `${o.resolvida ? '🟢' : BOLA[o.gravidade]} **${o.id}** · ${o.origem === 'site' ? 'Site' : 'Bot'} · ${trecho(o.area, 60)}\n-# ${trecho(o.problema, 160)}\n-# ${o.resolvida ? `Resolvida ${quando(o.resolvida.em)}` : `Desde ${quando(o.abertaEm)}`} · ${plural(o.vezes, 'vez', 'vezes')}${o.piorando && !o.resolvida ? ' · piorando' : ''}`);
	return painel(
		container([
			texto([`## ${icone('logs')} Ocorrências ${quais}`, `-# ${todas.length ? `${plural(todas.length, 'ocorrência', 'ocorrências')}${paginas.length > 1 ? ` · página ${p + 1} de ${paginas.length}` : ''}` : quais === 'abertas' ? 'Nenhum problema aberto agora.' : 'Nada foi resolvido nos últimos 30 dias.'}`].join('\n')),
			...(linhas.length ? [separador(), texto(linhas.join('\n')), linha(lista(ID_ODD.escolher, ...desta.map((o) => opcao(o.id, `${o.id} · ${encurtar(o.area, 60)}`, { descricao: encurtar(o.problema, 100) }))).setPlaceholder('Ver os detalhes de uma'))] : []),
		]),
		linha(
			voltarPara(ID_ODD.inicio),
			botao(`${ID_ODD.lista}:${quais === 'abertas' ? 'resolvidas' : 'abertas'}:0`, quais === 'abertas' ? 'Ver as resolvidas' : 'Ver as abertas', { emoji: icone(quais === 'abertas' ? 'sucesso' : 'aviso') }),
			...(p > 0 ? [botao(`${ID_ODD.lista}:${quais}:${p - 1}`, 'Anterior', { emoji: icone('voltar') })] : []),
			...(p < paginas.length - 1 ? [botao(`${ID_ODD.lista}:${quais}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita') })] : []),
		),
	);
}

/** O histórico completo de uma ocorrência. */
function painelOcorrencia(o: Readonly<Ocorrencia>, { noPainel }: { noPainel: boolean }): Painel {
	const marcos: [number, string][] = [
		[o.abertaEm, o.voltou ? 'voltou a acontecer' : 'detectado pela primeira vez'],
		...o.recuperacoes.map((r): [number, string] => [r.em, `${escrito(r.oQue, 150)}: ${r.certo ? 'feito' : 'não deu certo'}`]),
		...(o.vezes > 1 ? [[o.ultimaEm, 'última vez que aconteceu'] as [number, string]] : []),
		...(o.resolvida ? [[o.resolvida.em, `resolvida: ${escrito(o.resolvida.como, 200)}`] as [number, string]] : []),
	];
	// O texto do site é dado: sai sem formatação. O meu usa negrito
	const deFora = (t: string) => (o.doSite ? escrito(t, 400) : t);
	const horas = Object.entries(o.horas).sort(([a], [b]) => Number(b) - Number(a)).slice(0, 6).map(([h, n]) => `${dataEHora(Number(h) * 3_600_000).slice(-5)}: ${n}`);
	const link = (d: Destino) => (o.mensagens[d] ? `[${CANAIS[d].nome}](https://discord.com/channels/${servidorDaCentral()}/${o.mensagens[d]!.canalId}/${o.mensagens[d]!.id})` : null);
	const links = DESTINOS.flatMap((d) => link(d) ?? []);
	return painel(
		container([
			texto(
				caber(
					[
						`## ${o.resolvida ? '🟢' : BOLA[o.gravidade]} ${o.id}`,
						`**${escrito(o.area, 100)}** · ${o.origem === 'site' ? 'Site' : 'Bot'} · gravidade ${NOME_DA_GRAVIDADE[o.gravidade].toLowerCase()}`,
						escrito(o.problema, 500),
						'### Histórico',
						...marcos.sort(([a], [b]) => a - b).map(([em, t]) => `• ${dataEHora(em)}: ${t}`),
						`• Total: ${plural(o.vezes, 'vez', 'vezes')}${o.voltou ? `; voltou ${plural(o.voltou, 'vez', 'vezes')} depois de resolvida` : ''}${o.piorando && !o.resolvida ? '; **piorando**' : ''}`,
						...(o.tipo === 'evento' && !o.doSite && horas.length ? [`• Por hora (de Brasília): ${horas.join(' · ')}`] : []),
						...(o.resolvida ? [`• Tempo parado: ${o.resolvida.parado === null ? 'não dá para medir neste caso' : duracao(o.resolvida.parado)}`] : []),
						'### Possível causa',
						...o.causas.map((x) => `• ${deFora(x)}`),
						'### O que fazer',
						...o.solucoes.map((x) => `• ${deFora(x)}`),
						...(o.evidencias.length ? ['### Evidência', ...o.evidencias.map((x) => `• ${escrito(x, 300)}`)] : []),
						...(links.length ? [`-# Mensagens: ${links.join(' · ')}`] : []),
					],
					3800,
				).join('\n'),
			),
		]),
		...(noPainel || !o.resolvida
			? [
					linha(
						...(noPainel ? [voltarPara(`${ID_ODD.lista}:${o.resolvida ? 'resolvidas' : 'abertas'}:0`)] : []),
						...(o.resolvida ? [] : [...(o.correcao ? [botao(`${ID_ODD.corrigir}:${o.id}`, 'Autorizar a correção', { estilo: ButtonStyle.Primary, emoji: icone('configuracoes') })] : []), botao(`${ID_ODD.resolver}:${o.id}`, 'Marcar como resolvida', { emoji: icone('sucesso') })]),
					),
				]
			: []),
	);
}

// ---------- Sistemas ----------

const NOMES_DAS_PAGINAS = ['Integrações', 'Tarefas', 'Módulos e comandos'] as const;
function painelSistemas(guild: Guild, pagina: number): Painel {
	const p = Math.min(Math.max(pagina, 0), NOMES_DAS_PAGINAS.length - 1);
	const problemas = abertas(guild.id);
	const linhas: string[] = [];
	if (p === 0) {
		const usadas = new Map(integracoesUsadas().map(({ e }) => [e.host, e]));
		const vistos = new Set<string>();
		for (const [host, i] of integracoes()) {
			if (vistos.has(i.nome)) continue;
			vistos.add(i.nome);
			const e = usadas.get(host);
			const caiu = problemas.find((o) => o.chave === `api:${host}`);
			linhas.push(caiu ? `🔴 **${i.nome}** · com problema (${caiu.id})` : e?.ultimaBoa && !e.seguidas ? `🟢 **${i.nome}** · respondeu ${quando(e.ultimaBoa)}${e.respostas ? `, ${Math.round(e.tempo / e.respostas)} ms em média` : ''}` : e?.seguidas ? `🟡 **${i.nome}** · falhou agora há pouco, estou acompanhando` : `⚪ **${i.nome}** · ainda não foi usada desde que o bot ligou`);
		}
	} else if (p === 1) {
		for (const t of [...tarefasLigadas()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))) {
			const ruimAgora = problemas.find((o) => o.chave === `tarefa:${t.nome}`);
			linhas.push(`${ruimAgora ? '🔴' : '🟢'} **${t.nome}** · ${t.aCada ? `a cada ${formatarDuracao(Math.round(t.aCada / 1000))}` : 'quando chega a hora'}${t.terminou ? `, última volta ${quando(t.terminou)}` : ', esperando a primeira volta'}${ruimAgora ? ` (${ruimAgora.id})` : ''}`);
		}
	} else {
		const ruins = new Set(problemas.flatMap((o) => o.modulo ?? []));
		linhas.push(
			`**Módulos** · ${modulosDeclarados().map((m) => `${ruins.has(m.id) ? '🔴 ' : ''}${m.nome}`).join(', ')}`,
			'',
			`**Serviços** · ${inventario.servicos().map((s) => `${problemas.some((o) => o.chave === `servico:${s.nome}`) ? '🔴 ' : ''}${s.nome}`).join(', ')}`,
			'',
			`**Comandos** · ${inventario.comandos().map((n) => `\`/${n}\``).join(', ')}`,
			'',
			`**Botões e menus** · ${plural(inventario.botoes().length, 'grupo', 'grupos')} · **Eventos do Discord** · ${inventario.eventos.size}`,
			'-# Um módulo, serviço ou comando novo entra aqui sozinho e aparece no próximo relatório.',
		);
	}
	const nome = NOMES_DAS_PAGINAS[p];
	return painel(
		container([texto([`## ${icone('olho')} Sistemas monitorados`, `### ${nome}`, ...caber(linhas.length ? linhas : ['Nada por aqui ainda.'], 3500)].join('\n'))]),
		linha(voltarPara(ID_ODD.inicio), ...NOMES_DAS_PAGINAS.map((n, k) => botao(`${ID_ODD.sistemas}:${k}`, n, { desativado: k === p }))),
	);
}

// ---------- Canais ----------

function painelCanais(guild: Guild, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	return painel(
		container([
			texto([`## ${icone('canal')} Canais do Olho de Deus`, '-# Só escrevo em canal privado: tudo aqui é da administração.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			...DESTINOS.flatMap((d) => {
				const canal = canalDeTexto(guild, c.canais[d]);
				const menu = new ChannelSelectMenuBuilder().setCustomId(`${ID_ODD.canal}:${d}`).setChannelTypes(ChannelType.GuildText).setPlaceholder(`${CANAIS[d].nome}: escolher`).setMinValues(0).setMaxValues(1);
				if (canal) menu.setDefaultChannels(canal.id);
				const problema = canal ? problemaDoDestino(guild, d) : null;
				return [texto(`**${CANAIS[d].nome}** · ${CANAIS[d].para}${problema ? `\n-# ${icone('aviso')} Falta ${problema}.` : ''}`), linha(menu)];
			}),
		]),
		linha(voltarPara(ID_ODD.inicio), botao(ID_ODD.criarCanais, 'Criar os que faltam', { emoji: icone('canal'), estilo: ButtonStyle.Success })),
	);
}

// ---------- Avisos ----------

function painelAvisos(guild: Guild, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const menu = new RoleSelectMenuBuilder().setCustomId(ID_ODD.cargo).setPlaceholder('Ninguém é marcado').setMinValues(0).setMaxValues(1);
	if (c.cargo && guild.roles.cache.has(c.cargo)) menu.setDefaultRoles(c.cargo);
	const problema = problemaDaMencao(guild, c.cargo, c.canais.criticos);
	return painel(
		container([
			texto([`## ${icone('notificar')} Avisos do Olho de Deus`, '-# Vale para os problemas do bot e do site. Relatórios e recuperações nunca marcam ninguém.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(`**Cargo marcado** · ${c.mencionar === 'alto' ? 'nos problemas críticos e altos' : 'só nos problemas críticos'}${problema ? `\n-# ${icone('aviso')} ${problema}.` : ''}`),
			linha(menu),
			linha(botao(ID_ODD.mencionar, c.mencionar === 'alto' ? 'Marcar só nos críticos' : 'Marcar também nos altos', { emoji: icone('notificar') })),
			separador(),
			texto(`**Relatórios das auditorias** · ${c.relatorios ? 'ligados' : 'desligados: as auditorias continuam, e os avisos de problema também'}`),
			linha(botao(ID_ODD.relatorios, c.relatorios ? 'Desligar os relatórios' : 'Ligar os relatórios', { emoji: icone(c.relatorios ? 'pausar' : 'ligar') })),
		]),
		linha(voltarPara(ID_ODD.inicio)),
	);
}

/** Escolhe (ou tira) quem é marcado, por aqui ou por Configurações → Cargos. */
export function definirCargo(guild: Guild, id: string | null): string {
	if (id === guild.id) return ruim('não marco @everyone: escolha um cargo da equipe');
	mudarConfig(guild.id, (c) => void (c.cargo = id));
	return bom(id ? `Marco <@&${id}> nos problemas graves.` : 'Não marco mais ninguém.');
}

/** Escolhe (ou tira) um canal, por aqui ou por Configurações → Canais. */
export function definirCanal(guild: Guild, d: Destino, id: string | null): string {
	mudarConfig(guild.id, (c) => {
		c.canais[d] = id;
		c.erroDoCanal = null;
	});
	mandarJa();
	if (!id) return bom(`Tirei o canal "${CANAIS[d].nome}". O que era para ele espera até você escolher outro.`);
	const problema = problemaDoDestino(guild, d);
	return problema ? ruim(`escolhi <#${id}>, mas não escrevo ali ainda: falta ${problema}`) : bom(`${CANAIS[d].nome} em <#${id}>.`);
}

/** Usa o canal privado que já tem exatamente esse nome, ou cria. (Um "logs-bot" de outro módulo não serve.) */
async function criarOsQueFaltam(i: Interacao): Promise<void> {
	for (const d of DESTINOS) {
		if (canalDeTexto(i.guild, lerConfig(i.guild.id).canais[d])) continue;
		const { automatico } = CANAIS[d];
		const existente = i.guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === nomeDoCanalNovo(automatico) && !visivelParaTodos(i.guild, c));
		const canal = existente ?? (await criarCanal(automatico, i.member, i.memberPermissions));
		definirCanal(i.guild, d, canal.id);
	}
}

// ---------- Ações ----------

const registrarAjuste = (i: Interacao, oQue: string, ligado: boolean) => void registrarEvento(i.guild, 'olho.ajustes', { por: i.user.id, cor: ligado ? COR_DO_LOG.bom : COR_DO_LOG.atencao, linhas: [['O que mudou', oQue]] });

async function ligar(i: Interacao): Promise<string> {
	const { guild } = i;
	if (lerConfig(guild.id).ativo) {
		mudarConfig(guild.id, (c) => void (c.ativo = false));
		registrarAjuste(i, 'Olho de Deus desligado', false);
		return bom('Desliguei. O histórico continua guardado.');
	}
	const outro = servidorDaCentral();
	if (outro && outro !== guild.id) return ruim('a central já está ligada em outro servidor deste bot. Ela vigia o bot inteiro, então fica em um só: desligue lá primeiro');
	try {
		await criarOsQueFaltam(i);
	} catch (e) {
		return ruim(`não liguei: não consegui criar os canais (${explicarErro(e)}). Escolha em **Canais** e tente de novo`);
	}
	const faltam = canaisFaltando(guild);
	if (faltam.length) return ruim(`não liguei: falta ${problemaDoDestino(guild, faltam[0])}`);
	baterPonto();
	mudarDados(guild.id, (d) => void (d.proxima = null));
	mudarConfig(guild.id, (c) => void (c.ativo = true));
	registrarAjuste(i, 'Olho de Deus ligado', true);
	buscarJa();
	await rodadaDoOlho(i.client);
	return bom(verDados(guild.id).auditoria ? 'Liguei e já fiz a primeira auditoria. A próxima sai em 1 hora.' : 'Liguei. A primeira auditoria sai em instantes.');
}

const soParaQuemClicou = (p: Painel) => ({ ...p, flags: FLAGS_PAINEL_NOVO }) as const;
const recado = (t: string): Painel => painel(container([texto(t)]));
const SUMIU = 'não achei essa ocorrência: ela é antiga e saiu do histórico';

export const O_QUE_FAZ = {
	servico: 'Desligo e ligo de novo só esse serviço. Os outros continuam, e nenhum dado muda.',
	comandos: 'Mando de novo ao Discord a lista dos comandos deste bot.',
	reiniciar: 'Salvo tudo e reinicio o bot. Ele fica fora do ar por alguns segundos.',
} as const;

async function tratarOcorrencia(i: Interacao, acao: string, id: string): Promise<boolean> {
	const o = ocorrenciaDe(i.guild.id, id);
	const responder = async (p: Painel) => void (await i.reply(soParaQuemClicou(p)));
	if (acao === ID_ODD.ver) await responder(o ? painelOcorrencia(o, { noPainel: false }) : recado(ruim(SUMIU)));
	else if (acao === ID_ODD.corrigir || acao === ID_ODD.resolver) {
		const corrigindo = acao === ID_ODD.corrigir;
		if (!o) await responder(recado(ruim(SUMIU)));
		else if (o.resolvida) await responder(recado(bom(`${o.id} já foi resolvida.`)));
		else if (corrigindo && !o.correcao) await responder(recado(ruim('essa ocorrência não tem uma correção que eu possa fazer')));
		else
			await responder(
				painelConfirmar({
					titulo: corrigindo ? 'Autorizar a correção?' : 'Marcar como resolvida?',
					linhas: [`**${o.id}** · ${trecho(o.area, 80)}`, corrigindo ? O_QUE_FAZ[o.correcao!.tipo] : o.doSite ? 'Quem confere este problema é o site. Isto encerra só aqui: ele volta a aparecer se o site avisar de novo.' : podeSilenciar(o) ? 'Não aviso de novo sobre ele por 24 horas, a não ser que piore, ou que passe e volte depois de mais de 1 hora.' : o.tipo === 'estado' ? 'Eu ainda estou tentando arrumar isto: se continuar, abro de novo na próxima conferência.' : 'Se voltar a acontecer, abro de novo.'],
					sim: { id: `${corrigindo ? ID_ODD.corrigirSim : ID_ODD.resolverSim}:${o.id}`, rotulo: corrigindo ? 'Autorizar' : 'Marcar', estilo: corrigindo ? ButtonStyle.Primary : ButtonStyle.Success, emoji: icone('sucesso') },
					nao: { id: ID_ODD.cancelar, rotulo: 'Cancelar' },
					emoji: icone('aviso'),
					cor: COR_DO_LOG.atencao,
				}),
			);
	} else if (acao === ID_ODD.resolverSim) {
		await mostrar(i, recado(o ? bom(`Marquei ${o.id} como resolvida.`) : ruim(SUMIU)));
		if (o && !o.resolvida) {
			if (o.doSite) encerrarDoSite(i.guild.id, o, i.user.username);
			else resolver(i.guild.id, id, `marcada como resolvida por ${i.user.username}`, { medir: o.tipo === 'estado', silenciar: podeSilenciar(o) });
			void registrarEvento(i.guild, 'olho.correcoes', { por: i.user.id, cor: COR_DO_LOG.bom, linhas: [['Ocorrência', o.id], ['O que fez', 'marcou como resolvida']] });
			void mandarAosCanais(i.guild);
		}
	} else if (acao === ID_ODD.corrigirSim) {
		if (!i.isModalSubmit()) await i.deferUpdate();
		void registrarEvento(i.guild, 'olho.correcoes', { por: i.user.id, cor: COR_DO_LOG.atencao, linhas: [['Ocorrência', id], ['O que autorizou', o?.correcao ? O_QUE_FAZ[o.correcao.tipo] : null]] });
		if (o?.correcao?.tipo === 'reiniciar') await mostrar(i, recado(bom('Autorizado. Estou salvando tudo e reiniciando.')));
		const erro = await corrigir(i.guild.id, id);
		await mostrar(i, recado(erro ? ruim(`não deu certo: ${escrito(erro, 300)}`) : bom('Feito. Na próxima conferência digo se o problema passou.')));
		void mandarAosCanais(i.guild);
	} else return false;
	return true;
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('odd:') || i.isModalSubmit()) return false;
	const [, acao, a = '', b = ''] = i.customId.split(':');
	const inicio = (aviso?: string) => mostrar(i, painelOlho(i.member, aviso));
	switch (`odd:${acao}`) {
		case ID_ODD.inicio:
			await inicio();
			break;
		case ID_ODD.abrir:
			await i.reply(soParaQuemClicou(painelOlho(i.member)));
			break;
		case ID_ODD.ligar:
			await i.deferUpdate();
			await inicio(await ligar(i));
			break;
		case ID_ODD.auditar: {
			if (!lerConfig(i.guild.id).ativo) {
				await inicio(ruim('ligue o monitoramento primeiro'));
				break;
			}
			await i.deferUpdate();
			const jaRodava = auditoriaRodando();
			const r = await auditar(i.client, i.guild);
			await mandarAosCanais(i.guild);
			await inicio(bom(`${jaRodava ? 'Uma auditoria já estava rodando, e terminou' : 'Auditoria feita'} em ${r.durou < 1000 ? 'menos de 1 segundo' : formatarDuracao(Math.round(r.durou / 1000))}: ${plural(abertas(i.guild.id).length, 'problema aberto', 'problemas abertos')}.`));
			break;
		}
		case ID_ODD.recuperar: {
			const c = mudarConfig(i.guild.id, (x) => void (x.recuperar = !x.recuperar));
			registrarAjuste(i, `recuperação automática ${c.recuperar ? 'ligada' : 'desligada'}`, c.recuperar);
			await inicio(bom(c.recuperar ? 'Liguei a recuperação automática.' : 'Desliguei. Eu só aviso, e a equipe autoriza cada correção.'));
			break;
		}
		case ID_ODD.lista:
			await mostrar(i, painelLista(i.guild, a === 'resolvidas' ? 'resolvidas' : 'abertas', Number(b) || 0));
			break;
		case ID_ODD.escolher: {
			const o = i.isStringSelectMenu() ? ocorrenciaDe(i.guild.id, i.values[0]) : undefined;
			await mostrar(i, o ? painelOcorrencia(o, { noPainel: true }) : painelLista(i.guild, 'abertas', 0));
			break;
		}
		case ID_ODD.sistemas:
			await mostrar(i, painelSistemas(i.guild, Number(a) || 0));
			break;
		case ID_ODD.canais:
			await mostrar(i, painelCanais(i.guild));
			break;
		case ID_ODD.canal:
			if (i.isChannelSelectMenu() && (DESTINOS as readonly string[]).includes(a)) await mostrar(i, painelCanais(i.guild, definirCanal(i.guild, a as Destino, i.values[0] ?? null)));
			break;
		case ID_ODD.avisos:
			await mostrar(i, painelAvisos(i.guild));
			break;
		case ID_ODD.cargo:
			if (i.isRoleSelectMenu()) await mostrar(i, painelAvisos(i.guild, definirCargo(i.guild, i.values[0] ?? null)));
			break;
		case ID_ODD.mencionar: {
			const c = mudarConfig(i.guild.id, (x) => void (x.mencionar = x.mencionar === 'alto' ? 'critico' : 'alto'));
			await mostrar(i, painelAvisos(i.guild, bom(c.mencionar === 'alto' ? 'Marco nos críticos e nos altos.' : 'Marco só nos críticos.')));
			break;
		}
		case ID_ODD.relatorios: {
			const c = mudarConfig(i.guild.id, (x) => void (x.relatorios = !x.relatorios));
			registrarAjuste(i, `relatórios das auditorias ${c.relatorios ? 'ligados' : 'desligados'}`, c.relatorios);
			await mostrar(i, painelAvisos(i.guild, bom(c.relatorios ? 'Liguei os relatórios.' : 'Desliguei os relatórios. Os avisos de problema continuam.')));
			break;
		}
		case ID_ODD.criarCanais:
			await i.deferUpdate();
			await mostrar(i, painelCanais(i.guild, await criarOsQueFaltam(i).then(() => bom('Os cinco canais estão prontos.'), (e: unknown) => ruim(`não consegui criar os canais: ${explicarErro(e)}`))));
			break;
		case ID_ODD.cancelar:
			await mostrar(i, recado('Tudo bem, não mudei nada.'));
			break;
		default:
			return tratarOcorrencia(i, `odd:${acao}`, a);
	}
	return true;
}
