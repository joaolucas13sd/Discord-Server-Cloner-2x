import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ModalBuilder, type Guild, type GuildMember, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ID_LOG } from '../logs/ids';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { buscarCatalogo } from '../loja/ereemby';
import { itensDaLoja, temEstoque } from '../loja/itens';
import { ID_CFG, ID_PAINEL } from '../painel/ids';
import { ID_PLJ } from '../pedidos/ids';
import { faltaDoSite } from '../pedidos/site';
import { podeUsar } from '../permissoes';
import { comVersaoSimples } from '../util/discord';
import { naoRecebeDm } from '../util/membros';
import { bom, plural, ruim, segundos, voltarPara } from '../util/texto';
import { botao, campo, canalDeTexto, container, encurtar, lerInteiro, linha, mostrar, painel, rotulo, separador, texto, trecho, type Componente, type Interacao, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja } from '../vendas/catalogo';
import { LIMITES, PADRAO_DA_MENSAGEM, lerRestock, mudarRestock, verMemoria, type Reposicao } from './dados';
import { MOTIVOS, falhaDoRestock, recomecar, rodadaDoRestock } from './envio';
import { ID_RST } from './ids';
import { estadoDasInscricoes, problemaDoCanalDasInscricoes, rodadaDasInscricoes, tentarJa } from './inscricoes';
import { contarInscricoes } from './inscricoes-dados';
import { mensagemDaInscricao } from './inscricoes-mensagem';
import { VARIAVEIS, dmDeRestock } from './mensagem';
import { atualizarSaude, saudeDoRestock } from './saude';

/** Notificações de restock (/painel → Configurações → Restock). Quem espera, o estoque e as tentativas são do site. */

export function resumoDoRestock(guildId: string): string {
	if (!lerRestock(guildId).ativo) return 'desligadas';
	if (faltaDoSite(guildId).length) return 'esperando a conexão com o site';
	return falhaDoRestock() ? 'ligadas, mas com problema' : 'ligadas';
}

const quando = (em: number) => `<t:${segundos(em)}:R>`;
const emNumero = (n: number | null) => (n === null ? 'o site não informou' : n.toLocaleString('pt-BR'));
const deUma = (r: Readonly<Reposicao>) => {
	const falhas = Object.entries(r.falhas).map(([k, n]) => `${(MOTIVOS[k] ?? k).toLowerCase()}: ${n}`);
	return `**${trecho(r.nome, 70)}** · ${quando(r.em)}\n-# ${[plural(r.enviados, 'aviso enviado', 'avisos enviados'), ...falhas].join(' · ')}`;
};

export function painelRestock(member: GuildMember, aviso?: string): Painel {
	const { guild } = member;
	const cfg = lerRestock(guild.id);
	const falta = faltaDoSite(guild.id);
	const falha = cfg.ativo ? falhaDoRestock() : null;
	const s = saudeDoRestock();
	const ultimas = verMemoria().reposicoes.slice(-5).reverse();
	return painel(
		container([
			texto([`## ${icone('reestoque')} NOTIFICAÇÕES DE RESTOCK`, '-# Quem toca em **AVISAR QUANDO VOLTAR** no site recebe uma DM quando o produto volta ao estoque.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!cfg.ativo ? 'pausar' : falta.length || falha ? 'aviso' : 'ligar')} **Notificações** · ${cfg.ativo ? 'ligadas' : 'desligadas'}`,
					...falta.map((f) => `-# ${icone('info')} Falta ${f}.`),
					...(falha ? [`-# ${icone('aviso')} ${trecho(falha.motivo, 250)} · ${quando(falha.em)}`] : []),
					`-# ${icone('info')} O botão do site aparece depois da primeira busca do bot e some se ele ficar 3 dias sem buscar.`,
				].join('\n'),
			),
			separador(),
			texto(
				s
					? [`${icone('usuarios')} **Esperando** · ${emNumero(s.esperando)}`, `${icone('ampulheta')} **Na fila** · ${emNumero(s.naFila)}`, `${icone('sucesso')} **Enviados** · ${emNumero(s.enviados)}`, `${icone('aviso')} **Falhas** · ${emNumero(s.falhas)}`, ...(s.whatsapp ? [`${icone('telefone')} **Pelo WhatsApp** · ${emNumero(s.whatsapp.esperando)} esperando · ${emNumero(s.whatsapp.paraAvisar)} para avisar · ${emNumero(s.whatsapp.avisados)} avisados`] : []), `-# Contado pelo site ${quando(s.em)}`].join('\n')
					: `-# ${falta.length ? 'Os números aparecem quando o site estiver conectado.' : 'Toque em **Atualizar** para buscar os números do site.'}`,
			),
			...(ultimas.length ? [separador(), texto(`### Últimas reposições\n${ultimas.map(deUma).join('\n')}`)] : []),
		]),
		linha(
			botao(ID_RST.ligar, cfg.ativo ? 'Desligar' : 'Ligar', { estilo: cfg.ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(cfg.ativo ? 'pausar' : 'ligar') }),
			botao(ID_RST.mensagem, 'Mensagem', { emoji: icone('email') }),
			botao(ID_RST.envio, 'Envio', { emoji: icone('cronometro') }),
			botao(ID_RST.inscricoes, 'Novas inscrições', { emoji: icone('notificar') }),
			botao(ID_RST.atualizar, 'Atualizar', { emoji: icone('repetir'), desativado: falta.length > 0 }),
		),
		linha(
			botao(`${ID_LOG.ver}:restock`, 'Canal de registros', { emoji: icone('logs') }),
			...(podeUsar(member, 'pedidos') ? [botao(ID_PLJ.conexao, 'Conexão com o site', { emoji: icone('link') })] : []),
			voltarPara(podeUsar(member, 'configuracoes') ? ID_CFG.inicio : ID_PAINEL.inicio),
		),
	);
}

// ---------- Novas inscrições ----------

function painelInscricoes(guild: Guild, aviso?: string): Painel {
	const { inscricoes: ativo, canalInscricoes } = lerRestock(guild.id);
	const falta = faltaDoSite(guild.id);
	const { semRota, falhaDoSite, falhaDoAviso } = estadoDasInscricoes();
	const canal = canalDeTexto(guild, canalInscricoes);
	const n = contarInscricoes();
	const semCanal = problemaDoCanalDasInscricoes(guild);
	const impede = ativo || n.paraChamar ? semCanal : null;
	const menu = new ChannelSelectMenuBuilder().setCustomId(ID_RST.canalInscricoes).setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setPlaceholder('Escolha o canal (só dos administradores)').setMinValues(0).setMaxValues(1);
	if (canal) menu.setDefaultChannels(canal.id);
	return painel(
		container([
			texto([`## ${icone('notificar')} Novas inscrições na lista de espera`, '-# Cada cliente que entra na lista de espera do site vira um aviso no **canal dos administradores**. Quem se inscreveu pelo WhatsApp é chamado pela equipe: quando o produto volta, o link da conversa sai no mesmo canal.', ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(
				[
					`${icone(!ativo ? 'pausar' : falta.length || impede || semRota || falhaDoSite || falhaDoAviso ? 'aviso' : 'ligar')} **Avisos** · ${ativo ? 'ligados' : 'desligados'}`,
					`${icone('canal')} **Canal** · ${canal ?? 'nenhum'}`,
					...[...falta, ...(impede ? [impede] : [])].map((f) => `-# ${icone('info')} Falta ${f}.`),
					...(semCanal ? [`-# ${icone('info')} Sem o canal, o site não oferece a inscrição pelo WhatsApp.`] : []),
					...(semRota ? [`-# ${icone('info')} O site ainda não manda as inscrições para o bot. Confiro de novo a cada 10 minutos.`] : []),
					...(falhaDoSite ? [`-# ${icone('aviso')} ${trecho(falhaDoSite.motivo, 250)} · ${quando(falhaDoSite.em)}`] : []),
					...(falhaDoAviso && !impede ? [`-# ${icone('aviso')} O aviso não saiu: ${trecho(falhaDoAviso.motivo, 250)} · ${quando(falhaDoAviso.em)}`] : []),
				].join('\n'),
			),
			linha(menu),
			separador(),
			texto(`${icone('usuarios')} **Na lista agora, das que registrei** · ${n.ativas.toLocaleString('pt-BR')}\n${icone('enviar')} **Avisos enviados** · ${n.avisadas.toLocaleString('pt-BR')}\n${icone('ampulheta')} **Esperando o canal** · ${n.faltam.toLocaleString('pt-BR')}\n${icone('telefone')} **Para chamar no WhatsApp** · ${n.paraChamar.toLocaleString('pt-BR')}`),
		]),
		linha(
			botao(ID_RST.ligarInscricoes, ativo ? 'Desligar' : 'Ligar', { estilo: ativo ? ButtonStyle.Danger : ButtonStyle.Success, emoji: icone(ativo ? 'pausar' : 'ligar') }),
			botao(ID_RST.testarInscricao, 'Enviar teste', { emoji: icone('teste'), desativado: !canal }),
			botao(`${ID_RST.inscricoes}:agora`, 'Atualizar', { emoji: icone('repetir'), desativado: falta.length > 0 }),
			voltarPara(ID_RST.inicio),
		),
	);
}

/** Escolhe (ou tira) o canal, por aqui ou por Configurações → Canais. Devolve o aviso. */
export function definirCanalDasInscricoes(guild: Guild, id: string | null): string {
	mudarRestock(guild.id, (c) => void (c.canalInscricoes = id));
	if (!id) return bom('Tirei o canal. As inscrições ficam guardadas até você escolher outro.');
	const impede = problemaDoCanalDasInscricoes(guild);
	if (impede) return ruim(`escolhi <#${id}>, mas não vou postar ali ainda: falta ${impede}`);
	tentarJa();
	void rodadaDasInscricoes(guild.client);
	return bom(`As novas inscrições chegam em <#${id}>.${lerRestock(guild.id).inscricoes ? '' : ' Agora ligue os avisos em Restock → Novas inscrições.'}`);
}

async function testarInscricao(i: Componente): Promise<string> {
	const impede = problemaDoCanalDasInscricoes(i.guild);
	if (impede) return ruim(`o teste não saiu: falta ${impede}`);
	const canal = canalDeTexto(i.guild, lerRestock(i.guildId).canalInscricoes)!;
	try {
		const item = await buscarCatalogo().then((c) => itensDaLoja(c)[0], () => undefined);
		const m = await mensagemDaInscricao(i.client, { id: 'exemplo', produto: { id: 'prod_exemplo', nome: item?.nome ?? 'Produto de exemplo', opcaoId: null, opcao: null, link: item?.url ?? null }, pessoa: i.user.id, nome: null, email: 'cliente@exemplo.com', whatsapp: null, em: Date.now(), posicao: 1, interessados: 1, ativa: true }, { teste: true });
		await comVersaoSimples(m.completa, m.simples, (x) => canal.send(x));
		return bom(`Mandei um exemplo em ${canal}.`);
	} catch (e) {
		return ruim(`o teste não saiu: ${explicarErro(e)}`);
	}
}

// ---------- Mensagem e envio ----------

function painelMensagem(guild: Guild, aviso?: string): Painel {
	const c = lerRestock(guild.id);
	return painel(
		container([
			texto([`## ${icone('email')} Mensagem do aviso`, `-# Você pode usar ${VARIAVEIS.map((v) => `\`${v}\``).join(', ')}.`, ...(aviso ? [aviso] : [])].join('\n')),
			separador(),
			texto(`**Título**\n${trecho(c.titulo, 150)}`),
			texto(`**Texto**\n${c.texto.replace(/^/gm, '> ')}`),
			texto(`**Botão** · ${trecho(c.botao, 80)}, com o link do produto\n**Imagem do produto** · ${c.imagens ? 'ligada' : 'desligada'}\n-# A disponibilidade e a quantidade entram sozinhas, embaixo do texto.`),
		]),
		linha(
			botao(ID_RST.editar, 'Editar', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(ID_RST.imagem, c.imagens ? 'Tirar a imagem' : 'Mostrar a imagem', { emoji: icone('imagem') }),
			botao(ID_RST.testar, 'Testar na minha DM', { emoji: icone('teste') }),
			botao(ID_RST.padrao, 'Voltar ao padrão', { emoji: icone('repetir') }),
			voltarPara(ID_RST.inicio),
		),
	);
}

const modalMensagem = (guildId: string) => {
	const c = lerRestock(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_RST.modal}:mensagem`)
		.setTitle('Mensagem do aviso')
		.addLabelComponents(
			rotulo('Título').setTextInputComponent(campo('titulo', { obrigatorio: true, max: 150, valor: c.titulo })),
			rotulo('Texto', 'Variáveis: {SAUDACAO}, {USUARIO}, {NOME_DO_PRODUTO} e {QUANTIDADE}.').setTextInputComponent(campo('texto', { obrigatorio: true, max: 1500, longo: true, valor: c.texto })),
			rotulo('Texto do botão').setTextInputComponent(campo('botao', { obrigatorio: true, max: 60, valor: c.botao })),
		);
};
const modalEnvio = (guildId: string) => {
	const c = lerRestock(guildId);
	const de = ([a, b]: readonly [number, number] | readonly number[]) => `De ${a} a ${b}.`;
	return new ModalBuilder()
		.setCustomId(`${ID_RST.modal}:envio`)
		.setTitle('Envio dos avisos')
		.addLabelComponents(
			rotulo('Pausa entre uma DM e outra (segundos)', `${de(LIMITES.pausa)} Evita o bloqueio por spam do Discord.`).setTextInputComponent(campo('pausa', { obrigatorio: true, max: 2, valor: String(c.pausa) })),
			rotulo('Outros sites aceitos nos links', 'O da loja já vale. Separe por vírgula: loja2.com.br').setTextInputComponent(campo('dominios', { max: 300, valor: c.dominios.join(', ') })),
		);
};

/** "loja.com.br, https://outra.com/x" → os endereços; null se algum não serve. */
function lerDominios(t: string): string[] | null {
	const partes = t.split(/[\s,;]+/).filter(Boolean).map((x) => x.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''));
	return partes.length <= 5 && partes.every((x) => /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(x)) ? [...new Set(partes)] : null;
}

/** Manda a DM para quem está mexendo no painel, com um produto de verdade da loja. */
async function testar(i: Interacao): Promise<string> {
	try {
		const itens = itensDaLoja(await buscarCatalogo());
		const item = itens.find((x) => temEstoque(x) && x.imagem) ?? itens.find(temEstoque) ?? itens[0];
		if (!item) return ruim('a loja não tem nenhum produto para mostrar no teste');
		const m = dmDeRestock(lerRestock(i.guildId), { nome: item.nome, imagem: item.imagem, link: item.url, quantidade: item.qtd }, i.user, await dadosDaLoja());
		let simples = false;
		await comVersaoSimples(m.completa, () => ((simples = true), m.simples()), (x) => i.user.send(x));
		return bom(`Mandei na sua DM um teste com **${trecho(item.nome, 80)}**.${simples ? ' O Discord recusou a imagem, e foi a versão simples.' : ''}`);
	} catch (e) {
		return ruim(naoRecebeDm(e) ? 'não consegui: a sua DM está fechada para mim' : `o teste não saiu: ${explicarErro(e)}`);
	}
}

const registrarMudanca = (guild: Guild, por: string, oQue: string, cor: number = COR_DO_LOG.neutro) => void registrarEvento(guild, 'restock.ajustes', { por, cor, linhas: [['O que mudou', oQue]] });

async function tratarComponenteDaqui(i: Componente) {
	const { guild } = i;
	const inicio = (aviso?: string) => mostrar(i, painelRestock(i.member, aviso));
	switch (i.customId) {
		case ID_RST.inicio:
		case ID_RST.atualizar: {
			const recente = saudeDoRestock();
			if (faltaDoSite(guild.id).length || (i.customId === ID_RST.inicio && recente && Date.now() - recente.em < 60_000)) return inicio();
			await i.deferUpdate();
			return inicio(await atualizarSaude().then(() => undefined, (e: unknown) => ruim(`não consegui buscar os números: ${explicarErro(e)}`)));
		}
		case ID_RST.ligar: {
			const { ativo } = mudarRestock(guild.id, (c) => void (c.ativo = !c.ativo));
			registrarMudanca(guild, i.user.id, `notificações ${ativo ? 'ligadas' : 'desligadas'}`, ativo ? COR_DO_LOG.bom : COR_DO_LOG.atencao);
			if (ativo) {
				recomecar();
				void rodadaDoRestock(i.client);
			}
			const falta = faltaDoSite(guild.id);
			return inicio(ativo ? (falta.length ? ruim(`liguei, mas falta ${falta[0]}`) : bom('Liguei. O botão do site aparece depois da primeira busca.')) : bom('Desliguei. Os avisos ficam na fila do site; sem busca por 3 dias, o botão some de lá.'));
		}
		case ID_RST.inscricoes:
			return mostrar(i, painelInscricoes(guild));
		case `${ID_RST.inscricoes}:agora`:
			await i.deferUpdate();
			tentarJa();
			await rodadaDasInscricoes(i.client);
			return mostrar(i, painelInscricoes(guild));
		case ID_RST.canalInscricoes:
			return i.isChannelSelectMenu() ? mostrar(i, painelInscricoes(guild, definirCanalDasInscricoes(guild, i.values[0] ?? null))) : undefined;
		case ID_RST.testarInscricao:
			await i.deferUpdate();
			return mostrar(i, painelInscricoes(guild, await testarInscricao(i)));
		case ID_RST.ligarInscricoes: {
			const { inscricoes } = mudarRestock(guild.id, (c) => void (c.inscricoes = !c.inscricoes));
			registrarMudanca(guild, i.user.id, `avisos de novas inscrições ${inscricoes ? 'ligados' : 'desligados'}`, inscricoes ? COR_DO_LOG.bom : COR_DO_LOG.atencao);
			tentarJa();
			return mostrar(i, painelInscricoes(guild, bom(inscricoes ? 'Liguei. Aviso das inscrições a partir de agora.' : 'Desliguei. As inscrições continuam registradas, sem aviso. Os pedidos para chamar alguém no WhatsApp continuam saindo no canal.')));
		}
		case ID_RST.mensagem:
			return mostrar(i, painelMensagem(guild));
		case ID_RST.editar:
			return i.showModal(modalMensagem(guild.id));
		case ID_RST.envio:
			return i.showModal(modalEnvio(guild.id));
		case ID_RST.imagem: {
			const { imagens } = mudarRestock(guild.id, (c) => void (c.imagens = !c.imagens));
			registrarMudanca(guild, i.user.id, `imagem do produto ${imagens ? 'ligada' : 'desligada'}`);
			return mostrar(i, painelMensagem(guild, bom('Salvo.')));
		}
		case ID_RST.padrao:
			mudarRestock(guild.id, (c) => void Object.assign(c, PADRAO_DA_MENSAGEM));
			registrarMudanca(guild, i.user.id, 'mensagem de volta ao padrão');
			return mostrar(i, painelMensagem(guild, bom('A mensagem voltou ao padrão.')));
		case ID_RST.testar:
			await i.deferUpdate();
			return mostrar(i, painelMensagem(guild, await testar(i)));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	const { guild } = i;
	const valor = (id: string) => i.fields.getTextInputValue(id).trim();
	if (i.customId === `${ID_RST.modal}:mensagem`) {
		const nova = { titulo: encurtar(valor('titulo'), 150), texto: valor('texto'), botao: encurtar(valor('botao'), 60) };
		if (!nova.titulo || !nova.texto || !nova.botao) return mostrar(i, painelMensagem(guild, ruim('não salvei: o título, o texto e o botão não podem ficar vazios')));
		mudarRestock(guild.id, (c) => void Object.assign(c, nova));
		registrarMudanca(guild, i.user.id, `mensagem do aviso: ${escrito(nova.titulo, 150)}`);
		return mostrar(i, painelMensagem(guild, bom('Mensagem salva.')));
	}
	if (i.customId !== `${ID_RST.modal}:envio`) return;
	const pausa = lerInteiro(valor('pausa'), LIMITES.pausa[0], LIMITES.pausa[1]);
	const dominios = lerDominios(valor('dominios'));
	if (pausa === null) return mostrar(i, painelRestock(i.member, ruim(`não salvei: a pausa vai de ${LIMITES.pausa.join(' a ')} segundos`)));
	if (!dominios) return mostrar(i, painelRestock(i.member, ruim('não salvei: nos outros sites, escreva só o endereço (loja2.com.br), até 5')));
	mudarRestock(guild.id, (c) => void Object.assign(c, { pausa, dominios }));
	registrarMudanca(guild, i.user.id, `${pausa} s entre as DMs${dominios.length ? `, links também de ${dominios.join(', ')}` : ''}`);
	return mostrar(i, painelRestock(i.member, bom('Salvo.')));
}

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('rst:')) return false;
	await (i.isModalSubmit() ? tratarModal(i) : tratarComponenteDaqui(i));
	return true;
}

