import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, registrarEvento } from '../logs/registrar';
import { canalQueServe, criarCanal, visivelParaTodos } from '../painel/canais-automaticos';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { faltaDoSite } from '../pedidos/site';
import { podeUsar } from '../permissoes';
import { assuntosDoAtendimento } from '../posvenda/ticket';
import { comVersaoSimples } from '../util/discord';
import { naoRecebeDm } from '../util/membros';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import {
	FLAGS_PAINEL_NOVO,
	botao,
	campo,
	canalDeTexto,
	container,
	encurtar,
	lerInteiro,
	linha,
	lista,
	mostrar,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	separador,
	texto,
	trecho,
	valorDoCampo,
	type Componente,
	type Interacao,
	type Painel,
} from '../util/ui';
import { explicarErro } from '../util/validacao';
import { cancelar, ligarPessoa, reativar, renovar, separar } from './assinaturas';
import { assuntoDaRenovacao, dmDoAviso } from './avisos';
import { CANAL, postarFila, problemaDoCanalDaEquipe } from './canal';
import { DIA, DIAS_DE_AVISO, DIAS_PADRAO, LIMITES, codigoDa, emData, lerConfig, listar, mudarConfig, situacaoDa, verAssinatura, verDados } from './dados';
import { ID_STM } from './ids';
import { rodadaDosStreamings } from './rodada';
import { buscarJa, estadoDoSite } from './site';
import { painelAssinatura, painelHistorico, painelLista } from './telas';

/** Administração de streamings (/painel → Configurações → Streamings). */

const LIGACAO = /^(.+)\|(.+)$/;
const quando = (em: number) => `<t:${segundos(em)}:R>`;

/** O que o site está respondendo, numa frase. */
function situacaoDoSite(guildId: string): { bom: boolean; texto: string } {
	const falta = faltaDoSite(guildId);
	const { semRota, falha, lidoEm, saude, recusados } = estadoDoSite();
	if (falta.length) return { bom: false, texto: `falta ${falta.join(' e ')}` };
	if (semRota) return { bom: false, texto: 'o site ainda não manda as compras de streaming. Confiro de novo a cada 10 minutos; até lá, use **/streaming adicionar**' };
	if (falha) return { bom: false, texto: `${trecho(falha.motivo, 250)} · ${quando(falha.em)}` };
	if (!lidoEm) return { bom: true, texto: 'ainda não li os avisos' };
	const n = saude?.recusados ?? recusados;
	return { bom: !n, texto: `lido ${quando(lidoEm)}${saude?.pendentes ? ` · ${plural(saude.pendentes, 'aviso na fila', 'avisos na fila')}` : ''}${n ? ` · ${plural(n, 'aviso recusado', 'avisos recusados')}: veja os registros` : ''}` };
}

export function resumoDosStreamings(guildId: string): string {
	const c = lerConfig(guildId);
	if (!c.ativo) return 'desligada';
	const n = listar(guildId).filter((a) => !['cancelada', 'vencida'].includes(situacaoDa(a))).length;
	return `${plural(n, 'assinatura em andamento', 'assinaturas em andamento')}${c.erroDoCanal || !situacaoDoSite(guildId).bom ? ', com um aviso' : ''}`;
}

export function painelStreamings(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const site = situacaoDoSite(guild.id);
	const problema = c.canalId || c.ativo ? problemaDoCanalDaEquipe(guild) : null;
	const conta = { ativa: 0, proxima: 0, vencida: 0, renovada: 0, cancelada: 0 };
	for (const a of listar(guild.id)) conta[situacaoDa(a)]++;
	const { fila } = verDados(guild.id);
	const assuntos = assuntosDoAtendimento(guild).slice(0, 24);
	const atual = assuntoDaRenovacao(guild);
	const chave = (a: (typeof assuntos)[number]) => `${a.painel.id}|${a.opcao.id}`;
	const menuDoCanal = new ChannelSelectMenuBuilder().setCustomId(ID_STM.canal).setChannelTypes(ChannelType.GuildText).setPlaceholder('Canal da equipe (só administradores)').setMinValues(0).setMaxValues(1);
	const canal = canalDeTexto(guild, c.canalId);
	if (canal) menuDoCanal.setDefaultChannels(canal.id);
	return painel(
		container([
			texto(['## 📺 ADMINISTRAÇÃO DE STREAMINGS', '-# Cada compra de streaming vira uma assinatura com prazo. O cliente é avisado na DM, uma vez por dia, nos últimos 7 dias.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!c.ativo ? 'pausar' : problema || !site.bom ? 'aviso' : 'ligar')} **Administração** · ${c.ativo ? 'ligada' : 'desligada'}`,
					`${icone('link')} **Site** · ${site.texto}`,
					`${icone('canal')} **Canal da equipe** · ${canal ?? 'nenhum'}${fila.length ? ` · ${plural(fila.length, 'registro esperando', 'registros esperando')}` : ''}`,
					...(problema ? [`-# ${icone('aviso')} Falta ${problema}.`] : c.erroDoCanal ? [`-# ${icone('aviso')} ${trecho(c.erroDoCanal.motivo, 250)} · ${quando(c.erroDoCanal.em)}`] : []),
					`${icone('relogio')} **Hora dos avisos** · a partir das ${c.hora}h, horário de Brasília`,
					`${icone('ticket')} **Ticket da renovação** · ${atual ? trecho(atual.opcao.nome, 80) : 'nenhum assunto: crie um em **Tickets**'}`,
				].join('\n'),
			),
			separador(),
			texto(`🟢 Ativas: **${conta.ativa}** · 🔵 Renovadas: **${conta.renovada}** · 🟡 Perto do vencimento: **${conta.proxima}**\n🔴 Vencidas: **${conta.vencida}** · ⚫ Canceladas: **${conta.cancelada}**`),
			linha(menuDoCanal),
			...(assuntos.length ? [linha(lista(ID_STM.assunto, opcao('auto', 'Escolher sozinho', { padrao: !c.ticket }), ...assuntos.map((a) => opcao(chave(a), encurtar(a.opcao.nome, 100), { descricao: encurtar(a.painel.nome, 100), padrao: !!c.ticket && !!atual && chave(a) === chave(atual) }))).setPlaceholder('Assunto do ticket da renovação'))] : []),
		]),
		linha(
			botao(ID_STM.ligar, c.ativo ? 'Desligar' : 'Ligar', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(`${ID_STM.lista}:vigentes:0`, 'Assinaturas', { estilo: ButtonStyle.Primary, emoji: icone('usuarios') }),
			botao(ID_STM.ajustes, 'Hora dos avisos', { emoji: icone('relogio') }),
			botao(ID_STM.testar, 'Testar na minha DM', { emoji: icone('teste') }),
			botao(ID_STM.atualizar, 'Atualizar', { emoji: icone('repetir') }),
		),
		linha(
			...(canal ? [] : [botao(ID_STM.criarCanal, 'Criar o canal', { emoji: icone('canal') })]),
			botao(`${ID_LOG.ver}:streamings`, 'Canal de registros', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

const registrarAjuste = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'streamings.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. */
export function definirCanal(guild: Guild, id: string | null): string {
	mudarConfig(guild.id, (c) => Object.assign(c, { canalId: id, erroDoCanal: null }));
	if (!id) return bom('Tirei o canal. Os registros esperam até você escolher outro.');
	const problema = problemaDoCanalDaEquipe(guild);
	if (problema) return ruim(`escolhi <#${id}>, mas não escrevo ali ainda: falta ${problema}`);
	void postarFila(guild);
	return bom(`Os registros das assinaturas chegam em <#${id}>.`);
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
		registrarAjuste(guild, i.user.id, 'administração desligada', COR_DO_LOG.atencao);
		return bom('Desliguei. As assinaturas continuam guardadas, sem avisos, e as compras novas esperam na fila do site.');
	}
	let doCanal = '';
	if (!canalDeTexto(guild, lerConfig(guild.id).canalId)) {
		try {
			doCanal = ` ${await arrumarCanal(i)}`;
		} catch (e) {
			return ruim(`não liguei: não consegui criar o canal da equipe (${explicarErro(e)}). Escolha um no menu e tente de novo`);
		}
	}
	const problema = problemaDoCanalDaEquipe(guild);
	if (problema) return ruim(`não liguei: falta ${problema}`);
	mudarConfig(guild.id, (c) => void (c.ativo = true));
	registrarAjuste(guild, i.user.id, 'administração ligada', COR_DO_LOG.bom);
	buscarJa();
	await rodadaDosStreamings(i.client);
	const site = situacaoDoSite(guild.id);
	return `${bom('Liguei.')}${doCanal}${site.bom ? '' : `\n${icone('info')} Site: ${site.texto}.`}`;
}

async function testar(i: Componente): Promise<string> {
	try {
		const m = dmDoAviso(i.guild, { n: 0, produto: 'Netflix', venc: Date.now() + DIAS_DE_AVISO * DIA }, DIAS_DE_AVISO);
		await comVersaoSimples(m.completa, m.simples, (x) => i.user.send(x));
		return bom('Mandei um exemplo na sua DM. O botão dele não abre ticket, porque não há uma assinatura de verdade.');
	} catch (e) {
		return ruim(naoRecebeDm(e) ? 'não consegui: a sua DM está fechada para mim' : `o teste não saiu: ${explicarErro(e)}`);
	}
}

/** O que a equipe faz numa assinatura: registra e já leva para o canal. */
export function agir(guild: Guild, por: string, n: number, oQue: string, erro: string | null, certo: string): string {
	if (erro) return ruim(erro);
	void registrarEvento(guild, 'streamings.equipe', { por, linhas: [['Assinatura', codigoDa(n)], ['O que fez', oQue]] });
	void postarFila(guild);
	return bom(certo);
}

async function naAssinatura(i: Componente, acao: string, n: number, resto: string) {
	const { guild } = i;
	const por = i.user.id;
	const ver = (aviso?: string) => {
		const a = verAssinatura(guild.id, n);
		return a ? painelAssinatura(a, aviso) : painelLista(guild, 'vigentes', 0, ruim(`não achei a assinatura ${codigoDa(n)}`));
	};
	switch (acao) {
		// Os botões do canal da equipe respondem numa mensagem só de quem clicou
		case ID_STM.cartao:
			return i.reply({ ...ver(), flags: FLAGS_PAINEL_NOVO });
		case ID_STM.separar: {
			const r = separar(guild.id, n, resto, por);
			const aviso = typeof r === 'number' ? agir(guild, por, n, `separou uma compra na ${codigoDa(r)}`, null, `Separei: a compra agora é a **${codigoDa(r)}**, e esta voltou ao vencimento de antes.`) : ruim(r.erro);
			return i.reply({ ...ver(aviso), flags: FLAGS_PAINEL_NOVO });
		}
		case ID_STM.ver:
			return mostrar(i, ver());
		case ID_STM.historico: {
			const a = verAssinatura(guild.id, n);
			return mostrar(i, a ? painelHistorico(a) : ver());
		}
		case ID_STM.renovar: {
			const erro = renovar(guild.id, n, DIAS_PADRAO, por);
			return mostrar(i, ver(agir(guild, por, n, `renovou por ${DIAS_PADRAO} dias`, erro, `Renovei. O novo vencimento é ${emData(verAssinatura(guild.id, n)?.venc ?? 0)}.`)));
		}
		case ID_STM.cancelar:
			return mostrar(
				i,
				painelConfirmar({
					titulo: `Cancelar a ${codigoDa(n)}?`,
					emoji: icone('fechar'),
					emojiVoltar: icone('voltar'),
					linhas: ['O cliente para de receber os avisos. Nada muda no pedido nem no pagamento, e dá para reativar depois.'],
					sim: { id: `${ID_STM.cancelarSim}:${n}`, rotulo: 'Cancelar a assinatura' },
					nao: { id: `${ID_STM.ver}:${n}` },
				}),
			);
		case ID_STM.cancelarSim:
			return mostrar(i, ver(agir(guild, por, n, 'cancelou', cancelar(guild.id, n, 'cancelada pela equipe', por), 'Cancelei a assinatura.')));
		case ID_STM.reativar:
			return mostrar(i, ver(agir(guild, por, n, 'reativou', reativar(guild.id, n, por), 'Reativei a assinatura.')));
		case ID_STM.pessoa: {
			const pessoa = i.isUserSelectMenu() ? i.users.first() : undefined;
			if (!pessoa) return;
			if (pessoa.bot) return mostrar(i, ver(ruim('um bot não pode ser o cliente')));
			return mostrar(i, ver(agir(guild, por, n, `ligou ao Discord <@${pessoa.id}>`, ligarPessoa(guild.id, n, pessoa.id, por), `O cliente agora é <@${pessoa.id}>.`)));
		}
	}
}

async function tratarComponenteDaqui(i: Componente) {
	const { guild } = i;
	const inicio = (aviso?: string) => mostrar(i, painelStreamings(i.member, aviso));
	const [prefixo, nome, x = '', y = ''] = i.customId.split(':');
	const acao = `${prefixo}:${nome}`;
	switch (acao) {
		case ID_STM.inicio:
			return inicio();
		case ID_STM.atualizar:
			await i.deferUpdate();
			buscarJa();
			await rodadaDosStreamings(i.client);
			return inicio();
		case ID_STM.ligar:
			await i.deferUpdate();
			return inicio(await ligar(i));
		case ID_STM.criarCanal:
			await i.deferUpdate();
			return inicio(await arrumarCanal(i).catch((e: unknown) => ruim(`não consegui criar o canal: ${explicarErro(e)}`)));
		case ID_STM.canal:
			return i.isChannelSelectMenu() ? inicio(definirCanal(guild, i.values[0] ?? null)) : undefined;
		case ID_STM.testar:
			await i.deferUpdate();
			return inicio(await testar(i));
		case ID_STM.assunto: {
			const [, painelId, opcaoId] = LIGACAO.exec(i.isStringSelectMenu() ? i.values[0] : '') ?? [];
			if (painelId && !assuntosDoAtendimento(guild).some((a) => a.painel.id === painelId && a.opcao.id === opcaoId)) return inicio(ruim('esse assunto não existe mais'));
			mudarConfig(guild.id, (c) => void (c.ticket = painelId ? { painelId, opcaoId } : null));
			registrarAjuste(guild, i.user.id, 'assunto do ticket da renovação');
			return inicio(bom('Escolhido.'));
		}
		case ID_STM.ajustes:
			return i.showModal(
				new ModalBuilder()
					.setCustomId(`${ID_STM.modal}:ajustes`)
					.setTitle('Hora dos avisos')
					.addLabelComponents(rotulo('A partir de que horas', `De ${LIMITES.hora[0]} a ${LIMITES.hora[1]}, no horário de Brasília. Sai um aviso por dia.`).setTextInputComponent(campo('hora', { obrigatorio: true, max: 2, valor: String(lerConfig(guild.id).hora) }))),
			);
		case ID_STM.lista:
			return mostrar(i, painelLista(guild, i.isStringSelectMenu() ? i.values[0] : x, Number(y) || 0));
		case ID_STM.abrir:
			return naAssinatura(i, ID_STM.ver, Number(i.isStringSelectMenu() ? i.values[0] : 0), '');
		default:
			return naAssinatura(i, acao, Number(x), y);
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const hora = lerInteiro(valorDoCampo(i, 'hora'), ...LIMITES.hora);
	if (hora === null) return mostrar(i, painelStreamings(i.member, ruim(`não salvei: escreva uma hora de ${LIMITES.hora[0]} a ${LIMITES.hora[1]}`)));
	mudarConfig(i.guildId, (c) => void (c.hora = hora));
	registrarAjuste(i.guild, i.user.id, `avisos a partir das ${hora}h`);
	return mostrar(i, painelStreamings(i.member, bom(`Os avisos saem a partir das ${hora}h.`)));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('stm:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarComponenteDaqui(i));
	return true;
}
