import { AttachmentBuilder, ButtonStyle, ChannelSelectMenuBuilder, FileUploadBuilder, ModalBuilder, RoleSelectMenuBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { registrarEvento } from '../logs/registrar';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { podeUsar } from '../permissoes';
import { numeroDoTicket } from '../tickets/dados';
import { abrirLink, lerAte } from '../util/baixar';
import { nomesFaltando } from '../util/canais';
import { FLAGS_PAINEL_NOVO, TIPOS_DE_CANAL, botao, campo, canalDeTexto, container, encurtar, linha, lista, maiuscula, mostrar, opcao, painel, rotulo, separador, texto, trecho, valorDoCampo, type Componente, type Interacao, type Painel } from '../util/ui';
import { oQueFalta } from './caso';
import { MAX_DA_EQUIPE, NOME_DO_TIPO, acharCaso, atualizarTermos, cargosDoCaso, lerConfig, mudarConfig, termosEmUso, termosGuardados, terminou, verCasos, type TipoDeSolicitacao } from './dados';
import { ID_SLC } from './ids';
import { ICONE_DA_ETAPA, cartaoDaEquipe, nomeDaEtapa } from './mensagens';

/** /painel → Configurações → Reembolsos e garantias. */

const bom = (t: string) => `${icone('sucesso')} ${t}`;
const ruim = (t: string) => `${icone('aviso')} ${maiuscula(t)}${/[.!?]$/.test(t) ? '' : '.'}`;
const voltarPara = (id: string) => botao(id, 'Voltar', { emoji: icone('voltar') });
const segundos = (ms: number) => Math.floor(ms / 1000);
const PRECISA = ['ViewChannel', 'SendMessages', 'ReadMessageHistory'] as const;

const abertas = (guildId: string) => verCasos(guildId).filter((c) => c.etapa === 'equipe' || c.etapa === 'pagamento');

export function resumoDasSolicitacoes(guildId: string): string {
	if (!lerConfig(guildId).ativo) return 'análise desligada';
	if (oQueFalta(guildId).length) return 'ligada, mas falta configurar';
	const n = abertas(guildId).length;
	return n ? `ligada, ${n} com a equipe` : 'ligada';
}

const nomeDosCargos = (guild: Guild, tipo: TipoDeSolicitacao) => {
	const ids = cargosDoCaso(guild, tipo);
	return ids.length ? ids.map((id) => `<@&${id}>`).join(', ') : 'nenhum: marco quem atende o ticket, e só administradores veem a chave PIX';
};

export function painelSolicitacoes(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const c = lerConfig(guild.id);
	const falta = oQueFalta(guild.id);
	const { site } = termosGuardados(guild.id);
	const canal = canalDeTexto(guild, c.canalId);
	const semPermissao = canal ? nomesFaltando(guild, canal, PRECISA) : [];
	return painel(
		container([
			texto([`## ${icone('escudo')} Reembolsos e garantias`, '-# No ticket, a IA confere a compra, a data e os termos da loja. O que se encaixa vai para os responsáveis; o que não dá para confirmar vai para uma pessoa. Quem paga e troca é sempre a equipe.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(c.ativo ? (falta.length ? 'aviso' : 'ligar') : 'pausar')} **Análise automática** · ${c.ativo ? 'ligada' : 'desligada'}`,
					...(c.ativo ? falta.map((f) => `-# ${icone('info')} Falta ${f}.`) : ['-# Os pedidos vão para a equipe, como antes.']),
					`${icone(c.pedirPix ? 'ligar' : 'pausar')} **Pedir a chave PIX sozinho** · ${c.pedirPix ? 'sim, depois de aprovar um reembolso' : 'não, a equipe pede'}`,
					`${icone('regras')} **Termos** · ${site ? `do site, lidos <t:${segundos(site.lidoEm)}:R>` : 'o site ainda não foi lido'}${c.termosDaEquipe ? ' + regras da equipe' : ''}`,
				].join('\n'),
			),
			separador(),
			texto(
				[
					`${icone('dinheiro')} **Responsáveis por reembolsos** · ${nomeDosCargos(guild, 'reembolso')}`,
					`${icone('escudo')} **Responsáveis por garantias** · ${nomeDosCargos(guild, 'garantia')}`,
					`${icone('canal')} **Canal das solicitações** · ${canal ? `<#${canal.id}>` : 'nenhum: o cartão da equipe fica no próprio ticket'}`,
					...(semPermissao.length ? [`-# ${icone('aviso')} Falta me dar lá: ${semPermissao.join(', ')}.`] : []),
					`${icone('historico')} **Solicitações** · ${abertas(guild.id).length} com a equipe, ${verCasos(guild.id).length} no total`,
				].join('\n'),
			),
		]),
		linha(
			botao(ID_SLC.ligar, c.ativo ? 'Desligar a análise' : 'Ligar a análise', { estilo: c.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(c.ativo ? 'pausar' : 'ligar') }),
			botao(ID_SLC.pix, c.pedirPix ? 'Não pedir a chave PIX' : 'Pedir a chave PIX', { emoji: icone('dinheiro') }),
			botao(ID_SLC.termos, 'Termos', { emoji: icone('regras') }),
		),
		linha(
			botao(ID_SLC.cargos, 'Cargos', { emoji: icone('cargo') }),
			botao(ID_SLC.canal, 'Canal', { emoji: icone('canal') }),
			botao(ID_SLC.lista, 'Solicitações', { emoji: icone('historico'), desativado: !verCasos(guild.id).length }),
			botao(`${ID_LOG.ver}:solicitacoes`, 'Registros', { emoji: icone('logs') }),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- Cargos e canal ----------

export function definirCargos(guild: Guild, tipo: TipoDeSolicitacao, ids: string[]): string {
	const certos = ids.filter((id) => id !== guild.id).slice(0, 10);
	mudarConfig(guild.id, (c) => void (c[tipo === 'reembolso' ? 'cargosReembolso' : 'cargosGarantia'] = certos));
	return bom(certos.length ? `${certos.map((id) => `<@&${id}>`).join(', ')} ${certos.length > 1 ? 'cuidam' : 'cuida'} ${tipo === 'reembolso' ? 'dos reembolsos' : 'das garantias'}.` : `Sem um cargo para ${tipo === 'reembolso' ? 'os reembolsos' : 'as garantias'}: marco quem atende o ticket.`);
}
export function definirCanal(guild: Guild, id: string | null): string {
	mudarConfig(guild.id, (c) => void (c.canalId = id));
	const canal = canalDeTexto(guild, id);
	const falta = canal ? nomesFaltando(guild, canal, PRECISA) : [];
	if (falta.length) return ruim(`salvei, mas ainda não consigo postar em <#${id}>. Falta: ${falta.join(', ')}`);
	return bom(id ? `Os cartões das solicitações vão para <#${id}>. Deixe esse canal só para a equipe: eles mostram a compra e o motivo do cliente.` : 'Sem canal: o cartão da equipe fica no próprio ticket.');
}

function painelCargos(guild: Guild, aviso?: string): Painel {
	const menu = (id: string, tipo: TipoDeSolicitacao) => {
		const m = new RoleSelectMenuBuilder().setCustomId(id).setPlaceholder(`Responsáveis por ${tipo === 'reembolso' ? 'reembolsos' : 'garantias'}`).setMinValues(0).setMaxValues(10);
		const ids = cargosDoCaso(guild, tipo);
		return linha(ids.length ? m.setDefaultRoles(ids) : m);
	};
	return painel(
		container([
			texto([`## ${icone('cargo')} Responsáveis`, '-# Eles são marcados no ticket (e passam a ver ele), assumem, concluem e recusam. Nos reembolsos, também abrem a chave PIX.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(`${icone('dinheiro')} **Reembolsos**`),
			menu(ID_SLC.cargosReembolso, 'reembolso'),
			texto(`${icone('escudo')} **Garantias**`),
			menu(ID_SLC.cargosGarantia, 'garantia'),
		]),
		linha(voltarPara(ID_SLC.inicio)),
	);
}

function painelCanal(guild: Guild, aviso?: string): Painel {
	const { canalId } = lerConfig(guild.id);
	const menu = new ChannelSelectMenuBuilder().setCustomId(ID_SLC.escolherCanal).setPlaceholder('Escolha um canal só da equipe').setChannelTypes(...TIPOS_DE_CANAL);
	if (canalDeTexto(guild, canalId)) menu.setDefaultChannels(canalId!);
	return painel(
		container([texto([`## ${icone('canal')} Canal das solicitações`, '-# Cada análise vira um cartão com o ticket, o cliente, o produto, a regra usada, o responsável e o status, que se atualiza sozinho. A chave PIX só aparece mascarada.', ...(aviso ? [aviso] : [])].join('\n')), linha(menu)]),
		linha(botao(ID_SLC.tirarCanal, 'Tirar o canal', { emoji: icone('fechar'), desativado: !canalId }), voltarPara(ID_SLC.inicio)),
	);
}

// ---------- Termos ----------

function painelTermos(guild: Guild, aviso?: string): Painel {
	const { site, falha } = termosGuardados(guild.id);
	const { termosDaEquipe } = lerConfig(guild.id);
	const secoes = termosEmUso(guild.id)?.secoes ?? [];
	return painel(
		container([
			texto([`## ${icone('regras')} Termos que a IA consulta`, '-# A IA só aprova ou nega com uma regra copiada daqui ou do anúncio do produto. Sem uma regra clara, uma pessoa decide.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(site ? 'cor_verde' : 'cor_vermelho')} **Termos do site** · ${site ? `${site.texto.length.toLocaleString('pt-BR')} letras, de \`${site.paginas.join('`, `')}\`` : 'ainda não lidos'}`,
					...(site ? [`-# Lidos <t:${segundos(site.lidoEm)}:R> · última mudança <t:${segundos(site.mudouEm)}:f> · releio a cada 6 horas.`] : []),
					...(falha ? [`${icone('aviso')} Não consegui ler <t:${segundos(falha.em)}:R>: ${trecho(falha.motivo, 200)}.${site ? ' Vale a última leitura.' : ''}`] : []),
					`${icone(termosDaEquipe ? 'cor_verde' : 'cor_cinza')} **Regras da equipe** · ${termosDaEquipe ? `${termosDaEquipe.length.toLocaleString('pt-BR')} letras` : 'nenhuma'}\n-# Somam-se aos termos do site. Use para o que não está lá, como a tabela da Política de Reembolso.`,
				].join('\n'),
			),
			...(secoes.length ? [separador(), texto(`${icone('livro')} **Seções**\n${encurtar(secoes.map((s) => s.titulo).join(' · '), 900)}`)] : []),
		]),
		linha(
			botao(ID_SLC.atualizarTermos, 'Ler do site agora', { estilo: ButtonStyle.Primary, emoji: icone('repetir') }),
			botao(ID_SLC.verTermos, 'Ver o texto', { emoji: icone('olho'), desativado: !secoes.length }),
			botao(ID_SLC.escreverTermos, 'Regras da equipe', { emoji: icone('editar') }),
			voltarPara(ID_SLC.inicio),
		),
	);
}

const modalTermos = (guildId: string) => {
	const { termosDaEquipe } = lerConfig(guildId);
	const cabe = termosDaEquipe.length <= 4000;
	return new ModalBuilder()
		.setCustomId(ID_SLC.modalTermos)
		.setTitle('Regras da equipe')
		.addLabelComponents(
			rotulo('Regras', cabe ? 'Copie as regras oficiais como estão. Vazio apaga. Um "## Título" separa as seções.' : 'O texto atual não cabe aqui. Escrever algo troca ele; vazio mantém.').setTextInputComponent(campo('texto', { longo: true, max: 4000, valor: cabe ? termosDaEquipe : undefined })),
			rotulo('Ou um arquivo .txt', `Para textos maiores, até ${MAX_DA_EQUIPE.toLocaleString('pt-BR')} letras. Vale no lugar do campo de cima.`).setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1)),
		);
};

async function salvarTermos(i: ModalSubmitInteraction<'cached'>): Promise<string> {
	const { guild } = i;
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	const antes = lerConfig(guild.id).termosDaEquipe;
	let novo = valorDoCampo(i, 'texto').trim();
	if (arquivo) {
		if (arquivo.size > 200_000) return ruim('esse arquivo é grande demais (até 200 KB)');
		try {
			const r = await abrirLink(arquivo.url, { signal: AbortSignal.timeout(15_000) });
			const lido = r.ok ? await lerAte(r, 200_000) : null;
			novo = new TextDecoder('utf-8', { fatal: true }).decode(lido ?? new Uint8Array()).trim();
		} catch {
			return ruim('não consegui ler esse arquivo. Ele precisa ser um .txt');
		}
		if (!novo || novo.includes('\0')) return ruim('esse arquivo está vazio ou não é um .txt');
	} else if (!novo && antes.length > 4000) return ruim('nada mudou');
	if (novo.length > MAX_DA_EQUIPE) return ruim(`o texto tem ${novo.length.toLocaleString('pt-BR')} letras; cabem ${MAX_DA_EQUIPE.toLocaleString('pt-BR')}`);
	if (novo === antes) return ruim('nada mudou');
	mudarConfig(guild.id, (c) => void (c.termosDaEquipe = novo));
	void registrarEvento(guild, 'solicitacoes.termos', { por: i.user.id, linhas: [['O que mudou', novo ? 'as regras da equipe foram escritas' : 'as regras da equipe foram apagadas'], ['Tamanho', `${novo.length} letras`]] });
	return bom(novo ? 'Regras salvas: a IA já consulta elas.' : 'Regras da equipe apagadas.');
}

// ---------- Solicitações ----------

function painelLista(guild: Guild, aviso?: string): Painel {
	// Primeiro as que esperam a equipe; depois, as mais novas
	const ordem = [...verCasos(guild.id)].sort((a, b) => Number(b.etapa === 'equipe') - Number(a.etapa === 'equipe') || b.numero - a.numero).slice(0, 15);
	const linhas = ordem.map((c) => `${icone(ICONE_DA_ETAPA[c.etapa])} **#${c.numero}** · ${NOME_DO_TIPO[c.tipo]} · <@${c.clienteId}> · ${c.compra ? trecho(c.compra.nome, 50) : 'sem compra'}\n-# ${nomeDaEtapa(c)} · <t:${segundos(c.mudouEm)}:R>`);
	return painel(
		container([texto([`## ${icone('historico')} Solicitações`, '-# As que esperam a equipe vêm primeiro.', ...(aviso ? [aviso] : [])].join('\n')), separador(), texto(linhas.join('\n') || 'Nenhuma ainda.')]),
		...(ordem.length ? [linha(lista(ID_SLC.abrir, ...ordem.map((c) => opcao(String(c.numero), encurtar(`#${c.numero} · ${NOME_DO_TIPO[c.tipo]} · ${c.compra?.nome ?? 'sem compra'}`, 100), { emoji: icone(ICONE_DA_ETAPA[c.etapa]), descricao: nomeDaEtapa(c) }))).setPlaceholder('Abrir uma solicitação'))] : []),
		linha(voltarPara(ID_SLC.inicio)),
	);
}

// ---------- Cliques ----------

async function tratarBotao(i: Componente): Promise<unknown> {
	const { guild } = i;
	const inicio = (aviso?: string) => mostrar(i, painelSolicitacoes(i.member, aviso));
	switch (i.customId) {
		case ID_SLC.inicio:
			return inicio();
		case ID_SLC.ligar: {
			const { ativo } = mudarConfig(guild.id, (c) => void (c.ativo = !c.ativo));
			return inicio(bom(ativo ? 'Análise ligada.' : 'Análise desligada: os pedidos de reembolso e garantia vão para a equipe.'));
		}
		case ID_SLC.pix: {
			const { pedirPix } = mudarConfig(guild.id, (c) => void (c.pedirPix = !c.pedirPix));
			return inicio(bom(pedirPix ? 'Depois de aprovar um reembolso, pergunto como o cliente quer receber.' : 'Não peço mais a chave PIX: a equipe combina a devolução com o cliente.'));
		}
		case ID_SLC.cargos:
			return mostrar(i, painelCargos(guild));
		case ID_SLC.cargosReembolso:
		case ID_SLC.cargosGarantia:
			return i.isRoleSelectMenu() ? mostrar(i, painelCargos(guild, definirCargos(guild, i.customId === ID_SLC.cargosReembolso ? 'reembolso' : 'garantia', i.values))) : undefined;
		case ID_SLC.canal:
			return mostrar(i, painelCanal(guild));
		case ID_SLC.escolherCanal:
			return i.isChannelSelectMenu() ? mostrar(i, painelCanal(guild, definirCanal(guild, i.values[0] ?? null))) : undefined;
		case ID_SLC.tirarCanal:
			return mostrar(i, painelCanal(guild, definirCanal(guild, null)));
		case ID_SLC.termos:
			return mostrar(i, painelTermos(guild));
		case ID_SLC.atualizarTermos: {
			await i.deferUpdate();
			const { mudou, motivo } = await atualizarTermos(guild.id);
			return mostrar(i, painelTermos(guild, motivo ? ruim(`não consegui ler: ${motivo}`) : bom(mudou ? 'Termos lidos: o texto mudou, e a IA já usa o novo.' : 'Termos lidos: nada mudou.')));
		}
		case ID_SLC.verTermos: {
			const t = termosEmUso(guild.id);
			if (!t) return mostrar(i, painelTermos(guild));
			return i.reply({ files: [new AttachmentBuilder(Buffer.from(t.texto, 'utf8'), { name: 'termos-da-loja.txt' })], flags: FLAGS_PAINEL_NOVO & 64 });
		}
		case ID_SLC.escreverTermos:
			return i.showModal(modalTermos(guild.id));
		case ID_SLC.lista:
			return mostrar(i, painelLista(guild));
		case ID_SLC.abrir: {
			const c = i.isStringSelectMenu() ? acharCaso(guild.id, Number(i.values[0])) : undefined;
			if (!c) return mostrar(i, painelLista(guild, ruim('essa solicitação não existe mais')));
			await i.reply({ ...cartaoDaEquipe(c, numeroDoTicket(c.ticket), !terminou(c)), flags: FLAGS_PAINEL_NOVO, allowedMentions: { parse: [] } });
			// O menu volta a ficar sem nada escolhido
			return i.message.flags.has(64) ? undefined : i.message.edit(painelLista(guild)).catch(() => {});
		}
	}
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('slc:')) return false;
	if (!i.isModalSubmit()) return void (await tratarBotao(i)), true;
	if (i.customId === ID_SLC.modalTermos) {
		await i.deferUpdate();
		await mostrar(i, painelTermos(i.guild, await salvarTermos(i)));
	}
	return true;
}
