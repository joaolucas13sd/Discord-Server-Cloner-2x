import {
	escapeMarkdown,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	CheckboxBuilder,
	FileUploadBuilder,
	ModalBuilder,
	PermissionFlagsBits,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder,
	UserSelectMenuBuilder,
	type Guild,
} from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { estado } from '../estado';
import { MODELOS, modeloDaIa, type ModeloDaIa } from '../ia/claude';
import { descricaoDoModeloDoGroq, limitesDoGroq, modeloDoGroq, modeloQueVeImagens, modelosDoGroq, nomeDoModeloDoGroq } from '../ia/groq';
import { PROVEDORES, PROVEDORES_DA_IA, iaConfigurada, nomeCurtoDoModelo, nomeDoModelo, origemDaChave, outroProvedor, provedorDaIa, temChave } from '../ia/provedor';
import { baseAtualizando, baseDoSite } from '../ia/conhecimento';
import { CAMPOS_DA_MEMORIA, MAX_PERMANENTE, MAX_VERSOES, lerMemoria, textoPermanente, type CampoDaMemoria } from '../ia/memoria';
import { MAX_CANAIS_DUVIDAS, MAX_ESTILO, MAX_EXEMPLO, MAX_INFORMACAO, MAX_PROBLEMA, MAX_SOLUCAO, respondeTodas, usoDeHoje, verIa, type Licao } from '../ia/dados';
import { ID_PAINEL } from '../painel/ids';
import { lerConfig } from '../identificacao/dados';
import { lojaConfigurada } from '../loja/ereemby';
import { recebeAqui } from '../pedidos/dados';
import { cargosDeSuporte } from '../permissoes';
import { ENVIAR, avisoDoCanal } from '../util/canais';
import {
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
	opcao,
	painel,
	painelConfirmar,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { LIMITE_IMAGEM_MB } from '../util/links';
import { corHex } from '../util/validacao';
import { cargosQueAtendem, permissoesQueFaltam, porQueAIaEstaParada } from './atendimento';
import {
	MAX_BOTOES,
	MAX_OPCOES,
	MAX_PAINEIS,
	MAX_PERGUNTAS,
	acharOpcao,
	acharPainel,
	descreverDias,
	descreverHorario,
	hora,
	notaMedia,
	numeroDoTicket,
	textoDoTicket,
	padraoTickets,
	verTickets,
	type DadosTickets,
	type OpcaoDeTicket,
	type PainelDeTicket,
	type PerguntaDoFormulario,
} from './dados';
import { ID_IAC, ID_TKC, IMAGEM_DO_TICKET } from './ids';
import { emojiDaOpcao } from './mensagens';
import { faltaNoCanal } from './paineis';

/** As telas de configuração dos tickets e da IA (/painel → Tickets) e os formulários delas. */

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const cor = () => corDoTema();
const dados = (guildId: string): Readonly<DadosTickets> => verTickets(guildId) ?? padraoTickets();

/** "o canal foi apagado" → "⚠️ O canal foi apagado." */
export const aviso = (mensagem: string) => `${icone('aviso')} ${mensagem[0].toUpperCase()}${mensagem.slice(1)}.`;
export const SUMIU = () => aviso('esse painel não existe mais');
export const SUMIU_OPCAO = () => aviso('essa opção não existe mais');

/** Botão de ligar e desligar, como nas outras telas. */
const alternar = (customId: string, ligado: boolean) => botao(customId, ligado ? 'Ligado' : 'Desligado', { estilo: ligado ? ButtonStyle.Success : ButtonStyle.Secondary });

const nomeDoCanal = (guild: Guild, id: string | null, vazio: string) => {
	if (!id) return vazio;
	const c = guild.channels.cache.get(id);
	return c ? `<#${c.id}>` : 'o canal foi apagado: escolha outro';
};

// ---------- Início ----------

function situacaoDoPainel(guild: Guild, p: PainelDeTicket): string {
	const canal = canalDeTexto(guild, p.canalId);
	const onde = canal ? (p.mensagemId ? `em ${canal}` : `ainda não enviado (${canal})`) : p.canalId ? 'o canal foi apagado' : 'sem canal';
	return `${onde} · ${plural(p.opcoes.length, 'opção', 'opções')}`;
}

/** O que impede os tickets de funcionarem direito (aparece no topo). */
function pendencias(guild: Guild, d: Readonly<DadosTickets>): string[] {
	const lista: string[] = [];
	const falta = permissoesQueFaltam(guild);
	if (falta.length) lista.push(`O bot precisa da permissão ${falta.join(', ')} para abrir os tickets.`);
	else if (guild.members.me && !guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
		lista.push('Sem a permissão **Gerenciar cargos**, o bot não consegue adicionar nem tirar pessoas dos tickets nem mudar o assunto.');
	}
	const semEquipe = d.paineis.some((p) => p.opcoes.some((o) => !cargosQueAtendem(guild, o).length));
	if (semEquipe) lista.push('Nenhum cargo atende algumas opções: escolha o Cargo de Suporte em **Configurações** do /painel ou os cargos de cada opção.');
	for (const p of d.paineis) if (canalDeTexto(guild, p.canalId) && !p.mensagemId) lista.push(`O painel “${trecho(p.nome, 40)}” ainda não foi enviado.`);
	if (d.paineis.some((p) => p.opcoes.some((o) => o.ia)) && iaConfigurada() && verIa(guild.id).ligada && !estado.intentConteudo) {
		lista.push('Falta ativar a **Message Content Intent** no Developer Portal: sem ela a IA não lê as mensagens dos clientes.');
	}
	return lista;
}

/** A IA numa linha: sem chave, desligada ou ligada (com o modelo). */
export function resumoDaIa(guildId: string): string {
	if (!iaConfigurada()) return 'sem chave (o dono do bot conecta em **IA de atendimento**)';
	const c = verIa(guildId);
	if (!c.ligada) return 'desligada neste servidor';
	return `ligada · ${nomeDoModelo()} · ${plural(c.licoes.length, 'lição', 'lições')}`;
}

export function painelTickets(guild: Guild, avisoNoTopo?: string): Painel {
	const d = dados(guild.id);
	const e = d.config.estatisticas;
	const abertos = Object.keys(d.abertos).length;
	const topo = [
		`## ${icone('ticket')} Tickets`,
		'-# Os clientes escolhem o assunto num painel e abrem um canal privado com a equipe. O assistente virtual (IA) pode atender primeiro e chama a equipe quando precisa.',
	];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const media = notaMedia(e.somaNotas, e.notas);
	const linhas = [
		`${icone('grafico')} **Atendimentos**`,
		`${icone('ticket')} Abertos agora: \`${abertos}\` · abertos no total: \`${e.abertos.toLocaleString('pt-BR')}\` · fechados: \`${e.fechados.toLocaleString('pt-BR')}\``,
		`${icone('estrela')} Nota média: ${media ? `\`${media}\` (${plural(e.notas, 'avaliação', 'avaliações')})` : 'sem avaliações ainda'}`,
		`${icone('robo')} IA: ${resumoDaIa(guild.id)}`,
	];
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador(), texto(linhas.join('\n'))];
	const pend = pendencias(guild, d);
	if (pend.length) itens.push(texto(pend.map((p) => `-# ${icone('aviso')} ${p}`).join('\n')));
	itens.push(separador());
	if (!d.paineis.length) itens.push(texto(`${icone('info')} Nenhum painel ainda: toque em **Criar painel** para fazer o primeiro.`));
	else {
		itens.push(texto(d.paineis.map((p, k) => `${icone('painel')} **${k + 1}. ${trecho(p.nome, 40)}** · ${situacaoDoPainel(guild, p)}`).join('\n')));
		itens.push(
			linha(
				lista(ID_TKC.paineis, ...d.paineis.map((p) => opcao(p.id, p.nome, { emoji: icone('painel'), descricao: plural(p.opcoes.length, 'opção', 'opções') }))).setPlaceholder(
					'Abrir um painel para editar',
				),
			),
		);
	}
	if (d.paineis.length >= MAX_PAINEIS) itens.push(texto(`-# ${icone('info')} Dá para ter até ${MAX_PAINEIS} painéis: apague um para criar outro.`));
	return painel(
		container(itens, cor()),
		linha(
			botao(ID_TKC.criar, 'Criar painel', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: d.paineis.length >= MAX_PAINEIS }),
			botao(ID_TKC.config, 'Configurações', { emoji: icone('configuracoes') }),
			botao(ID_IAC.inicio, 'IA de atendimento', { estilo: ButtonStyle.Primary, emoji: icone('robo') }),
			botao(ID_TKC.equipe, 'Equipe', { emoji: icone('usuarios') }),
		),
		linha(botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') })),
	);
}

// ---------- Um painel ----------

const idP = (acao: string, painelId: string) => `${ID_TKC.painel}:${acao}:${painelId}`;
const idO = (acao: string, painelId: string, opcaoId: string) => `${ID_TKC.opcao}:${acao}:${painelId}:${opcaoId}`;

function descreverOpcao(guild: Guild, o: OpcaoDeTicket, k: number): string {
	const cargos = o.cargos.filter((id) => guild.roles.cache.has(id));
	const quem = cargos.length ? cargos.map((id) => `<@&${id}>`).join(' ') : 'Cargo de Suporte';
	const partes = [o.ia ? 'IA atende primeiro' : 'só a equipe', quem, o.perguntas.length ? plural(o.perguntas.length, 'pergunta', 'perguntas') : 'sem formulário'];
	return `${emojiDaOpcao(o, guild)} **${k + 1}. ${trecho(o.nome, 50)}**\n-# ${partes.join(' · ')}`;
}

function descreverEstilo(p: PainelDeTicket): string {
	if (p.estilo === 'menu') return 'Menu: o cliente escolhe o assunto numa lista';
	return p.opcoes.length > MAX_BOTOES ? `Botões, mas com mais de ${MAX_BOTOES} opções o painel usa o menu` : 'Um botão para cada opção';
}

function descreverImagem({ imagem }: Pick<PainelDeTicket, 'imagem'>): string {
	if (!imagem) return 'nenhuma';
	return 'url' in imagem ? `[link](${imagem.url})` : `\`${trecho(imagem.nome, 40)}\``;
}

export function telaDoPainel(guild: Guild, id: string, avisoNoTopo?: string): Painel {
	const d = dados(guild.id);
	const p = acharPainel(d as DadosTickets, id);
	if (!p) return painelTickets(guild, SUMIU());
	const canal = canalDeTexto(guild, p.canalId);
	const enviado = !!(canal && p.mensagemId);
	const topo = [`## ${icone('painel')} ${trecho(p.nome, 60)}`, '-# A mensagem do canal onde os clientes escolhem o assunto e abrem o ticket.'];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const textosDasOpcoes: string[] = [`${icone('regras')} **Opções** (${p.opcoes.length}/${MAX_OPCOES})`];
	let tamanho = 0;
	for (const [k, o] of p.opcoes.entries()) {
		const t = descreverOpcao(guild, o, k);
		if (tamanho + t.length > 2400) {
			textosDasOpcoes.push(`-# … e mais ${p.opcoes.length - k}`);
			break;
		}
		textosDasOpcoes.push(t);
		tamanho += t.length;
	}
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`${icone('aparencia')} **Textos e cor**\n-# “${trecho(p.titulo, 50)}” · cor ${p.cor === null ? 'do Tema da loja' : corHex(p.cor)}`,
			botao(idP('aparencia', id), 'Editar', { emoji: icone('editar') }),
		),
		secao(`${icone('imagem')} **Imagem**\n-# ${descreverImagem(p)}`, botao(idP('imagem', id), 'Imagem', { emoji: icone('imagem') })),
		secao(
			`${icone('setas')} **Estilo**\n-# ${descreverEstilo(p)}`,
			botao(idP('estilo', id), p.estilo === 'botoes' ? 'Usar menu' : 'Usar botões', { emoji: icone('setas'), desativado: p.estilo === 'menu' && p.opcoes.length > MAX_BOTOES }),
		),
		secao(
			`${icone('canal')} **Canal**\n-# ${canal ? `${canal} · ${enviado ? 'enviado' : 'ainda não enviado'}` : p.canalId ? 'o canal foi apagado: escolha outro' : 'nenhum: escolha onde o painel vai ficar'}`,
			botao(idP('canal', id), 'Canal', { emoji: icone('canal') }),
		),
		separador(),
		texto(textosDasOpcoes.join('\n')),
	];
	if (p.opcoes.length) {
		itens.push(
			linha(
				new StringSelectMenuBuilder()
					.setCustomId(idP('opcao', id))
					.setPlaceholder('Editar uma opção')
					.addOptions(p.opcoes.map((o) => opcao(o.id, o.nome, { emoji: emojiDaOpcao(o, guild), descricao: o.descricao || undefined }))),
			),
		);
	}
	itens.push(
		linha(
			botao(idP('addopcao', id), 'Adicionar opção', { emoji: icone('mais'), desativado: p.opcoes.length >= MAX_OPCOES }),
			botao(idP('enviar', id), enviado ? 'Atualizar no canal' : 'Enviar painel', { estilo: ButtonStyle.Success, emoji: icone('enviar'), desativado: !canal || !p.opcoes.length }),
		),
	);
	const falta = faltaNoCanal(guild, p.canalId, p);
	if (falta) itens.push(texto(`-# ${aviso(falta)}`));
	return painel(
		container(itens, cor()),
		linha(
			botao(ID_TKC.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(idP('apagar', id), 'Apagar painel', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

export function telaApagarPainel(guild: Guild, id: string): Painel {
	const p = acharPainel(dados(guild.id) as DadosTickets, id);
	if (!p) return painelTickets(guild, SUMIU());
	return painel(
		container(
			[
				texto(
					[
						`## ${icone('lixeira')} Apagar o painel “${trecho(p.nome, 50)}”?`,
						'A mensagem do painel some do canal e as opções dele são apagadas. Os tickets que já estão abertos continuam até alguém fechar.',
					].join('\n'),
				),
			],
			cor(),
		),
		linha(
			botao(idP('ver', id), 'Cancelar', { emoji: icone('voltar') }),
			botao(idP('apagarsim', id), 'Apagar painel', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

// ---------- Formulários do painel ----------

export function modalAparencia(p: PainelDeTicket) {
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:aparencia:${p.id}`)
		.setTitle('Textos e cor do painel')
		.addLabelComponents(
			rotulo('Nome do painel', 'Só para achar no /painel. Os clientes não veem.').setTextInputComponent(campo('nome', { max: 40, obrigatorio: true, valor: p.nome })),
			rotulo('Título', 'O título grande da mensagem.').setTextInputComponent(campo('titulo', { max: 100, obrigatorio: true, valor: p.titulo })),
			rotulo('Texto', 'Aceita negrito, listas, links e ícones (:loja:).').setTextInputComponent(campo('descricao', { longo: true, max: 2000, obrigatorio: true, valor: p.descricao })),
			rotulo('Texto do menu', 'O que aparece no menu fechado (quando o painel usa menu).').setTextInputComponent(campo('menu', { max: 100, valor: p.textoDoMenu })),
			rotulo('Cor', 'Um código como #895CF5. Vazio = a cor do Tema da loja.').setTextInputComponent(campo('cor', { max: 7, dica: '#895CF5', valor: p.cor === null ? '' : corHex(p.cor) })),
		);
}

export function modalImagemDoPainel(p: PainelDeTicket) {
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:imagem:${p.id}`)
		.setTitle('Imagem do painel')
		.addLabelComponents(
			rotulo('Link da imagem', 'Um link direto que termine em .png, .jpg, .gif ou .webp.').setTextInputComponent(
				campo('link', { dica: 'https://...', max: 500, valor: p.imagem && 'url' in p.imagem ? p.imagem.url : undefined }),
			),
			rotulo('Ou envie do seu aparelho', `Opcional. Até ${LIMITE_IMAGEM_MB} MB. Se enviar um arquivo, o link é ignorado.`).setFileUploadComponent(
				new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1),
			),
			rotulo('Tirar a imagem', 'Marque para o painel ficar sem imagem.').setCheckboxComponent(new CheckboxBuilder().setCustomId('tirar').setDefault(false)),
		);
}

export function modalCanalDoPainel(guild: Guild, p: PainelDeTicket) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal do painel').setRequired(true);
	if (canalDeTexto(guild, p.canalId)) menu.setDefaultChannels(p.canalId!);
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:canal:${p.id}`)
		.setTitle('Canal do painel')
		.addTextDisplayComponents(texto('Onde a mensagem com os botões fica. Se o painel já foi enviado em outro canal, a mensagem antiga sai de lá.'))
		.addLabelComponents(rotulo('Canal').setChannelSelectMenuComponent(menu));
}

// ---------- Uma opção ----------

function descreverPerguntas(o: OpcaoDeTicket): string {
	if (!o.perguntas.length) return 'sem formulário: o ticket abre na hora';
	return o.perguntas.map((q, k) => `${k + 1}. ${trecho(q.titulo, 40)}${q.obrigatorio ? '' : ' (opcional)'}`).join(' · ');
}

export function telaDaOpcao(guild: Guild, painelId: string, opcaoId: string, avisoNoTopo?: string): Painel {
	const p = acharPainel(dados(guild.id) as DadosTickets, painelId);
	const o = acharOpcao(p, opcaoId);
	if (!p) return painelTickets(guild, SUMIU());
	if (!o) return telaDoPainel(guild, painelId, SUMIU_OPCAO());
	const k = p.opcoes.indexOf(o);
	const topo = [`## ${emojiDaOpcao(o, guild)} ${trecho(o.nome, 60)}`, `-# Opção ${k + 1} do painel “${trecho(p.nome, 40)}”.`];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const cargos = o.cargos.filter((id) => guild.roles.cache.has(id));
	const suporte = cargosDeSuporte(guild.id).filter((id) => guild.roles.cache.has(id));
	const quem = cargos.length
		? cargos.map((id) => `<@&${id}>`).join(' ')
		: suporte.length
			? `o Cargo de Suporte (${suporte.map((id) => `<@&${id}>`).join(' ')})`
			: 'ninguém: escolha os cargos ou o Cargo de Suporte nas Configurações do /painel';
	const categoria = o.categoriaId ? guild.channels.cache.get(o.categoriaId) : undefined;
	const semChave = !iaConfigurada() ? ' (a IA ainda não tem chave)' : !verIa(guild.id).ligada ? ' (a IA está desligada neste servidor)' : '';
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(`${icone('texto')} **Textos**\n-# ${trecho(o.descricao || 'sem descrição', 80)}`, botao(idO('textos', painelId, opcaoId), 'Editar', { emoji: icone('editar') })),
		secao(`${icone('suporte')} **Quem atende**\n-# ${quem}`, botao(idO('cargos', painelId, opcaoId), 'Cargos', { emoji: icone('cargo') })),
		secao(
			`${icone('canal')} **Categoria dos tickets**\n-# ${categoria ? `${categoria.name}` : o.categoriaId ? 'a categoria foi apagada: escolha outra' : 'nenhuma: os canais ficam soltos no topo'}`,
			botao(idO('categoria', painelId, opcaoId), 'Categoria', { emoji: icone('canal') }),
		),
		secao(
			`${icone('regras')} **Formulário de abertura** (${o.perguntas.length}/${MAX_PERGUNTAS})\n-# ${descreverPerguntas(o)}`,
			botao(idO('pergunta', painelId, opcaoId), 'Adicionar pergunta', { emoji: icone('mais'), desativado: o.perguntas.length >= MAX_PERGUNTAS }),
		),
		secao(
			`${icone('imagem')} **Imagem no ticket**\n-# ${o.imagem === undefined ? `a mesma do painel (${descreverImagem(p)})` : descreverImagem({ imagem: o.imagem })}`,
			botao(idO('imagem', painelId, opcaoId), 'Imagem', { emoji: icone('imagem') }),
		),
	];
	if (o.perguntas.length) {
		itens.push(
			linha(
				new StringSelectMenuBuilder()
					.setCustomId(idO('perguntas', painelId, opcaoId))
					.setPlaceholder('Editar ou apagar uma pergunta')
					.addOptions(o.perguntas.map((q, n) => opcao(q.id, `${n + 1}. ${q.titulo}`, { emoji: icone('editar'), descricao: q.dica || undefined }))),
			),
		);
	}
	itens.push(
		secao(
			`${icone('robo')} **Assistente virtual**\n-# ${o.ia ? 'A IA responde primeiro e chama a equipe quando precisa' : 'Só a equipe atende'}${semChave}`,
			alternar(idO('ia', painelId, opcaoId), o.ia),
		),
		secao(
			`${icone('notificar')} **Marcar a equipe**\n-# ${o.marcarEquipe ? (o.ia ? 'Marca quem atende quando a IA chama a equipe' : 'Marca quem atende quando o ticket abre') : 'Não marca ninguém (a equipe vê pelo canal)'}`,
			alternar(idO('marcar', painelId, opcaoId), o.marcarEquipe),
		),
		// Só aparece para quem conectou o serviço de pedidos (ou já tinha ligado)
		...(recebeAqui(guild.id) || o.gamepass
			? [
					secao(
						`${icone('jogo')} **Pedido de Gamepass**\n-# ${o.gamepass ? `O cliente escolhe o pedido do site antes de abrir, no lugar do formulário${recebeAqui(guild.id) ? '' : ' (a loja não está conectada: abre como um ticket comum)'}` : 'Abre como um ticket comum'}`,
						alternar(idO('gamepass', painelId, opcaoId), !!o.gamepass),
					),
				]
			: []),
		secao(
			`${icone('carrinho')} **Identificação da compra**\n-# ${descreverCompras(guild.id, !!o.compras)}`,
			alternar(idO('compras', painelId, opcaoId), !!o.compras),
		),
	);
	return painel(
		container(itens, cor()),
		linha(
			botao(idP('ver', painelId), 'Voltar', { emoji: icone('voltar') }),
			botao(idO('subir', painelId, opcaoId), 'Subir', { emoji: icone('seta'), desativado: k === 0 }),
			botao(idO('descer', painelId, opcaoId), 'Descer', { emoji: icone('seta_direita'), desativado: k === p.opcoes.length - 1 }),
			botao(idO('remover', painelId, opcaoId), 'Remover opção', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: p.opcoes.length <= 1 }),
		),
	);
}

const descreverCompras = (guildId: string, ligada: boolean) =>
	!ligada ? 'Não pergunta sobre a compra' : !lojaConfigurada() ? 'Ligada, mas a loja não está conectada: abre como um ticket comum' : !lerConfig(guildId).ativo ? 'Ligada aqui, mas o Sistema de Compras está desligado (Configurações)' : 'O cliente confirma o e-mail e escolhe a compra no ticket';

/** Tirar a opção leva junto o formulário, os cargos e os textos dela: pergunto antes. */
export function telaRemoverOpcao(guild: Guild, painelId: string, opcaoId: string): Painel | null {
	const d = dados(guild.id);
	const o = acharOpcao(acharPainel(d, painelId), opcaoId);
	if (!o) return null;
	const abertos = Object.values(d.abertos).filter((t) => t.painelId === painelId && t.opcaoId === opcaoId).length;
	return painelConfirmar({
		emoji: icone('lixeira'),
		emojiVoltar: icone('voltar'),
		titulo: 'Remover a opção?',
		linhas: [
			`**${trecho(o.nome, 80)}** sai do painel, e os textos, os cargos, a categoria e o formulário dela são apagados.`,
			abertos
				? `-# ${plural(abertos, 'ticket aberto continua', 'tickets abertos continuam')}, mas sem os cargos próprios da opção (atende quem tem o Cargo de Suporte).`
				: '-# Os tickets já fechados continuam nos registros.',
		],
		sim: { id: idO('removersim', painelId, opcaoId), rotulo: 'Sim, remover' },
		nao: { id: idO('ver', painelId, opcaoId) },
	});
}

// ---------- Formulários da opção ----------

export function modalTextosDaOpcao(painelId: string, o: OpcaoDeTicket) {
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:textos:${painelId}:${o.id}`)
		.setTitle('Textos da opção')
		.addLabelComponents(
			rotulo('Nome', 'O texto do botão (ou da opção do menu). Ex: Suporte, Compras, Parcerias.').setTextInputComponent(campo('nome', { max: 80, obrigatorio: true, valor: o.nome })),
			rotulo('Descrição', 'Aparece embaixo do nome no menu. Opcional.').setTextInputComponent(campo('descricao', { max: 100, valor: o.descricao })),
			rotulo('Emoji', 'Um ícone do bot (:loja:), um emoji do servidor ou um emoji comum. Vazio = 🎫.').setTextInputComponent(
				campo('emoji', { max: 60, dica: ':suporte:', valor: o.emoji ?? '' }),
			),
			rotulo('Mensagem de boas-vindas', 'O texto da primeira mensagem do ticket, embaixo do nome da opção.').setTextInputComponent(campo('boasvindas', { longo: true, max: 1500, obrigatorio: true, valor: textoDoTicket(o) })),
		);
}

export function modalImagemDaOpcao(painelId: string, o: OpcaoDeTicket) {
	const atual = o.imagem === undefined ? IMAGEM_DO_TICKET.painel : o.imagem ? IMAGEM_DO_TICKET.propria : IMAGEM_DO_TICKET.nenhuma;
	const opcoes = [
		[IMAGEM_DO_TICKET.painel, 'A mesma do painel'],
		[IMAGEM_DO_TICKET.propria, 'Uma só desta opção'],
		[IMAGEM_DO_TICKET.nenhuma, 'Nenhuma'],
	];
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:imagemdoticket:${painelId}:${o.id}`)
		.setTitle('Imagem no ticket')
		.addLabelComponents(
			rotulo('Qual imagem usar', 'Aparece na primeira mensagem de cada ticket novo.').setStringSelectMenuComponent(
				new StringSelectMenuBuilder()
					.setCustomId('qual')
					.setRequired(true)
					.addOptions(opcoes.map(([valor, nome]) => opcao(valor, nome).setDefault(valor === atual))),
			),
			rotulo('Link da imagem', 'Um link direto que termine em .png, .jpg, .gif ou .webp.').setTextInputComponent(
				campo('link', { dica: 'https://...', max: 500, valor: o.imagem && 'url' in o.imagem ? o.imagem.url : undefined }),
			),
			rotulo('Ou envie do seu aparelho', `Opcional. Até ${LIMITE_IMAGEM_MB} MB. Se enviar um arquivo, o link é ignorado.`).setFileUploadComponent(
				new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1),
			),
		);
}

export function modalCargosDaOpcao(guild: Guild, painelId: string, o: OpcaoDeTicket) {
	const menu = new RoleSelectMenuBuilder().setCustomId('cargos').setMinValues(0).setMaxValues(10).setRequired(false).setPlaceholder('Vazio = o Cargo de Suporte');
	const existentes = o.cargos.filter((id) => guild.roles.cache.has(id));
	if (existentes.length) menu.setDefaultRoles(existentes);
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:cargos:${painelId}:${o.id}`)
		.setTitle('Quem atende essa opção')
		.addTextDisplayComponents(
			texto('Os cargos que veem e atendem os tickets dessa opção. Deixe vazio para usar o Cargo de Suporte das Configurações do /painel.\n-# Os Cargos de Administrador do bot sempre veem os tickets.'),
		)
		.addLabelComponents(rotulo('Cargos').setRoleSelectMenuComponent(menu));
}

export function modalCategoriaDaOpcao(guild: Guild, painelId: string, o: OpcaoDeTicket) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('categoria').setChannelTypes(ChannelType.GuildCategory).setMinValues(0).setMaxValues(1).setRequired(false).setPlaceholder('Nenhuma');
	if (o.categoriaId && guild.channels.cache.get(o.categoriaId)?.type === ChannelType.GuildCategory) menu.setDefaultChannels(o.categoriaId);
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:categoria:${painelId}:${o.id}`)
		.setTitle('Categoria dos tickets')
		.addTextDisplayComponents(texto('A categoria do Discord onde os canais dos tickets dessa opção são criados. Uma categoria comporta até 50 canais: quando enche, o ticket abre na categoria do painel.'))
		.addLabelComponents(rotulo('Categoria').setChannelSelectMenuComponent(menu));
}

export function modalPergunta(painelId: string, opcaoId: string, q?: PerguntaDoFormulario) {
	const m = new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:pergunta:${painelId}:${opcaoId}${q ? `:${q.id}` : ''}`)
		.setTitle(q ? 'Editar pergunta' : 'Nova pergunta')
		.addLabelComponents(
			rotulo('Pergunta', 'Até 45 letras. Ex: Qual o número do pedido?').setTextInputComponent(campo('titulo', { max: 45, obrigatorio: true, valor: q?.titulo })),
			rotulo('Exemplo de resposta', 'Aparece apagado dentro da caixa. Opcional.').setTextInputComponent(campo('dica', { max: 100, valor: q?.dica })),
			rotulo('Resposta longa', 'Uma caixa grande, para respostas com várias linhas.').setCheckboxComponent(new CheckboxBuilder().setCustomId('longo').setDefault(q?.longo ?? false)),
			rotulo('Obrigatória', 'O cliente precisa responder para abrir o ticket.').setCheckboxComponent(new CheckboxBuilder().setCustomId('obrigatorio').setDefault(q?.obrigatorio ?? true)),
		);
	if (q) m.addLabelComponents(rotulo('Apagar a pergunta', 'Marque para tirar essa pergunta do formulário.').setCheckboxComponent(new CheckboxBuilder().setCustomId('apagar').setDefault(false)));
	return m;
}

// ---------- Configurações ----------

export function telaConfig(guild: Guild, avisoNoTopo?: string): Painel {
	const c = dados(guild.id).config;
	const topo = [`## ${icone('configuracoes')} Configurações dos tickets`, '-# Valem para todos os painéis.'];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	for (const a of [avisoDoCanal(guild, c.logsId, [...ENVIAR, 'AttachFiles']), avisoDoCanal(guild, c.avaliacoesId)]) if (a) topo.push(`-# ${a}`);
	const tempos = [
		plural(c.limitePorPessoa, 'ticket aberto por pessoa', 'tickets abertos por pessoa'),
		c.espera ? `espera de ${c.espera} min entre um e outro` : 'sem espera entre um e outro',
		c.fecharInativo ? `fecha sozinho com o cliente sumido por ${c.fecharInativo} h` : 'nunca fecha sozinho',
		c.lembrarEquipe ? `lembra a equipe depois de ${c.lembrarEquipe} h sem resposta` : 'não lembra a equipe',
	];
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`${icone('logs')} **Canal de registros**\n-# ${c.logsId ? `${nomeDoCanal(guild, c.logsId, '')} · a abertura e o fechamento de cada ticket, com o transcript` : 'nenhum: o transcript vai só para a DM do cliente'}`,
			botao(`${ID_TKC.cfg}:logs`, 'Canal', { emoji: icone('logs') }),
		),
		secao(
			`${icone('estrela')} **Canal de avaliações**\n-# ${c.avaliacoesId ? `${nomeDoCanal(guild, c.avaliacoesId, '')} · as notas e os comentários dos clientes` : 'nenhum: as notas ficam só nas estatísticas'}`,
			botao(`${ID_TKC.cfg}:avaliacoes`, 'Canal', { emoji: icone('estrela') }),
		),
		secao(`${icone('cronometro')} **Limites e tempos**\n-# ${tempos.join(' · ')}`, botao(`${ID_TKC.cfg}:limites`, 'Editar', { emoji: icone('editar') })),
		secao(
			`${icone('relogio')} **Horário de atendimento**\n-# ${c.horario.ligado ? `${descreverHorario(c.horario)} (horário de Brasília). Fora dele, o cliente é avisado e a IA continua atendendo.` : 'sem horário: a equipe atende a qualquer hora'}`,
			botao(`${ID_TKC.cfg}:horario`, 'Horário', { emoji: icone('relogio') }),
		),
		secao(`${icone('arquivo')} **Transcript na DM**\n-# O cliente recebe a conversa inteira (um arquivo para abrir no navegador) quando o ticket fecha.`, alternar(`${ID_TKC.cfg}:transcript`, c.transcriptNaDm)),
		secao(`${icone('estrela')} **Pedir avaliação**\n-# Na DM, o cliente dá uma nota de 1 a 5 e pode deixar um comentário.`, alternar(`${ID_TKC.cfg}:avaliar`, c.avaliar)),
		secao(`${icone('check')} **Assumir ao responder**\n-# Quem da equipe responder primeiro assume o ticket sozinho.`, alternar(`${ID_TKC.cfg}:assumir`, c.assumirAoResponder)),
		secao(
			`${icone('proibido')} **Bloqueados**\n-# ${c.bloqueados.length ? `${plural(c.bloqueados.length, 'pessoa não pode', 'pessoas não podem')} abrir tickets` : 'ninguém'}`,
			botao(`${ID_TKC.cfg}:bloqueados`, 'Bloqueados', { emoji: icone('proibido') }),
		),
	];
	return painel(container(itens, cor()), linha(botao(ID_TKC.inicio, 'Voltar', { emoji: icone('voltar') })));
}

export function modalCanalDaConfig(guild: Guild, tipo: 'logs' | 'avaliacoes') {
	const c = dados(guild.id).config;
	const atual = tipo === 'logs' ? c.logsId : c.avaliacoesId;
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(1).setRequired(false).setPlaceholder('Nenhum');
	if (canalDeTexto(guild, atual)) menu.setDefaultChannels(atual!);
	const explicacao =
		tipo === 'logs'
			? 'Cada ticket aberto e fechado aparece nesse canal; os fechados vêm com o transcript, o atendente, a duração e o motivo.\n-# Deixe esse canal visível só para a equipe.'
			: 'Cada avaliação dos clientes aparece nesse canal, com a nota, o atendente e o comentário. Pode ser um canal público, como prova do bom atendimento.';
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:${tipo}`)
		.setTitle(tipo === 'logs' ? 'Canal de registros' : 'Canal de avaliações')
		.addTextDisplayComponents(texto(explicacao))
		.addLabelComponents(rotulo('Canal', 'Deixe vazio para não usar.').setChannelSelectMenuComponent(menu));
}

export function modalLimites(guild: Guild) {
	const c = dados(guild.id).config;
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:limites`)
		.setTitle('Limites e tempos')
		.addLabelComponents(
			rotulo('Tickets abertos por pessoa', 'Quantos tickets a mesma pessoa pode ter abertos ao mesmo tempo (1 a 5).').setTextInputComponent(
				campo('limite', { max: 1, obrigatorio: true, valor: String(c.limitePorPessoa) }),
			),
			rotulo('Espera entre tickets (minutos)', 'Depois de abrir um, quanto esperar para abrir outro. 0 = sem espera.').setTextInputComponent(
				campo('espera', { max: 4, obrigatorio: true, valor: String(c.espera) }),
			),
			rotulo('Fechar parado (horas)', 'Fecha quando o cliente some depois da resposta (avisa antes). 0 = nunca.').setTextInputComponent(
				campo('inativo', { max: 3, obrigatorio: true, valor: String(c.fecharInativo) }),
			),
			rotulo('Lembrar a equipe (horas)', 'Marca a equipe se o cliente espera resposta por esse tempo. 0 = nunca.').setTextInputComponent(
				campo('lembrar', { max: 3, obrigatorio: true, valor: String(c.lembrarEquipe) }),
			),
		);
}

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export function modalHorario(guild: Guild) {
	const h = dados(guild.id).config.horario;
	const dias = new StringSelectMenuBuilder()
		.setCustomId('dias')
		.setMinValues(1)
		.setMaxValues(7)
		.addOptions(DIAS.map((nome, n) => opcao(String(n), nome, { padrao: h.dias.includes(n) })));
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:horario`)
		.setTitle('Horário de atendimento')
		.addLabelComponents(
			rotulo('Usar horário de atendimento', 'Fora do horário, o cliente é avisado de quando a equipe volta.').setCheckboxComponent(new CheckboxBuilder().setCustomId('ligado').setDefault(h.ligado)),
			rotulo('Começa', 'Horário de Brasília. Ex: 09:00').setTextInputComponent(campo('inicio', { max: 5, obrigatorio: true, valor: hora(h.inicio) })),
			rotulo('Termina', 'Ex: 18:00. Pode passar da meia-noite (ex: 18:00 às 02:00).').setTextInputComponent(campo('fim', { max: 5, obrigatorio: true, valor: hora(h.fim) })),
			rotulo('Dias', `Agora: ${descreverDias(h.dias)}`).setStringSelectMenuComponent(dias),
		);
}

export function modalBloqueados(guild: Guild) {
	const c = dados(guild.id).config;
	const menu = new UserSelectMenuBuilder().setCustomId('pessoas').setMinValues(0).setMaxValues(25).setRequired(false).setPlaceholder('Ninguém bloqueado');
	if (c.bloqueados.length) menu.setDefaultUsers(c.bloqueados.slice(0, 25));
	return new ModalBuilder()
		.setCustomId(`${ID_TKC.modal}:bloqueados`)
		.setTitle('Bloqueados')
		.addTextDisplayComponents(texto('Quem está aqui não consegue abrir tickets (ex.: quem abre tickets só para atrapalhar). Tire a pessoa da lista para liberar.'))
		.addLabelComponents(rotulo('Pessoas', 'Até 25.').setUserSelectMenuComponent(menu));
}

// ---------- Equipe ----------

export function telaEquipe(guild: Guild, avisoNoTopo?: string): Painel {
	const d = dados(guild.id);
	const topo = [`## ${icone('usuarios')} Equipe`, '-# Quem mais atendeu e as notas que recebeu, e os tickets abertos agora.'];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const ranking = Object.entries(d.config.equipe)
		.filter(([, e]) => e.atendidos > 0 || e.notas > 0)
		.sort((a, b) => b[1].atendidos - a[1].atendidos || b[1].somaNotas - a[1].somaNotas)
		.slice(0, 15);
	const medalhas = ['trofeu', 'medalha', 'estrela'] as const;
	const linhasDoRanking = ranking.map(([id, e], k) => {
		const media = notaMedia(e.somaNotas, e.notas);
		const posicao = k < 3 ? icone(medalhas[k]) : `**${k + 1}.**`;
		return `${posicao} <@${id}> · ${plural(e.atendidos, 'atendimento', 'atendimentos')} · ${media ? `nota ${media} (${e.notas})` : 'sem notas'}`;
	});
	const abertos = Object.values(d.abertos).sort((a, b) => a.abertoEm - b.abertoEm);
	const fila = abertos.slice(0, 10).map((t) => {
		const quem = t.assumidoPor ? `com <@${t.assumidoPor}>` : t.ia.ligada ? 'com a IA' : 'esperando a equipe';
		return `${icone('ticket')} <#${t.canalId}> · <@${t.donoId}> · ${quem} · aberto <t:${segundos(t.abertoEm)}:R>`;
	});
	if (abertos.length > 10) fila.push(`-# … e mais ${abertos.length - 10}`);
	return painel(
		container(
			[
				texto(topo.join('\n')),
				separador(),
				texto(`${icone('trofeu')} **Ranking**\n${linhasDoRanking.length ? linhasDoRanking.join('\n') : '-# Ninguém atendeu ainda.'}`),
				separador(),
				texto(`${icone('ticket')} **Abertos agora** (${abertos.length})\n${fila.length ? fila.join('\n') : '-# Nenhum ticket aberto.'}`),
			],
			cor(),
		),
		linha(
			botao(ID_TKC.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_TKC.zerar, 'Zerar ranking', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !ranking.length }),
		),
	);
}

export function telaZerar(): Painel {
	return painel(
		container([texto(`## ${icone('lixeira')} Zerar o ranking da equipe?\nOs atendimentos e as notas de cada pessoa voltam a zero. As estatísticas gerais (total de tickets e a nota média) continuam.`)], cor()),
		linha(
			botao(ID_TKC.equipe, 'Cancelar', { emoji: icone('voltar') }),
			botao(ID_TKC.zerarSim, 'Zerar ranking', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

// ---------- IA de atendimento ----------

export function telaIa(guild: Guild, avisoNoTopo?: string): Painel {
	const c = verIa(guild.id);
	const e = c.estatisticas;
	const base = baseDoSite();
	const provedor = provedorDaIa();
	const origem = origemDaChave(provedor);
	const topo = [
		`## ${icone('robo')} IA de atendimento`,
		'-# O assistente virtual atende primeiro nos tickets (nas opções com a IA ligada) e responde os canais de dúvidas. Ele estuda como a equipe atende e aprende sozinho o jeito de escrever e as soluções.',
	];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const manuais = c.licoes.filter((l) => l.origem === 'manual').length;
	const linhas = [
		`${icone('chave')} **IA:** ${PROVEDORES[provedor].rotulo} · **Chave:** ${origem === 'env' ? 'conectada (no .env)' : origem === 'painel' ? 'conectada' : 'sem chave: o dono do bot conecta em **Chave da IA**'} · ${icone('cerebro')} **Modelo:** ${nomeCurtoDoModelo()}`,
		`${icone('grafico')} **Hoje:** ${usoDeHoje(guild.id)} de ${c.limites.porDia} pedidos · **Respostas:** ${e.respostas} · **Chamou a equipe:** ${e.chamouEquipe} · **Dúvidas:** ${e.duvidas} (${e.naoSoube} sem resposta)`,
		`${icone('livro')} **Aprendeu:** ${plural(c.licoes.length, 'lição', 'lições')} (${manuais} escritas pela equipe) · jeito de escrever ${c.estilo ? 'aprendido' : 'ainda não aprendido'}`,
		`${icone('globo')} **Site:** ${
			baseAtualizando() ? 'lendo agora…' : base ? `lido <t:${segundos(base.atualizadoEm)}:R> · ${plural(base.produtos, 'produto', 'produtos')}, ${plural(base.posts, 'post', 'posts')} do blog e ${plural(base.paginas, 'página', 'páginas')}` : 'ainda não lido'
		}`,
	];
	if (base?.avisos.length) linhas.push(`-# ${icone('info')} ${trecho(base.avisos.join(' · '), 300)}`);
	const doGroq = provedor === 'groq' && origem ? limitesDoGroq() : null;
	if (doGroq && doGroq.restamPedidos !== null) {
		const tokens = doGroq.tokensPorMinuto ? ` · ${doGroq.tokensPorMinuto.toLocaleString('pt-BR')} tokens por minuto` : '';
		linhas.push(`-# ${icone('info')} Plano do Groq: restam ${doGroq.restamPedidos}${doGroq.pedidosPorDia !== null ? ` de ${doGroq.pedidosPorDia}` : ''} pedidos por dia (visto <t:${segundos(doGroq.em)}:R>)${tokens}.`);
	}
	if (provedor === 'groq' && origem) {
		const visao = modeloQueVeImagens();
		linhas.push(
			`-# ${icone('info')} ${visao ? `Imagens: quando chega uma imagem, quem lê é o ${nomeDoModeloDoGroq(visao)} (o modelo do Groq que vê imagens).` : 'Nenhum modelo da chave do Groq vê imagens: quando o cliente manda um print importante, a IA chama a equipe.'}`,
		);
	}
	if (origem && temChave(outroProvedor(provedor))) linhas.push(`-# ${icone('info')} A outra IA (${PROVEDORES[outroProvedor(provedor)].nome}) também tem chave: troque em **Chave da IA**.`);
	if (!estado.intentConteudo) linhas.push(`-# ${aviso('falta ativar a Message Content Intent no Developer Portal: sem ela a IA não lê as mensagens')}`);
	// O botão mostra o estado; o texto diz o que ele quer dizer agora e, ligada, o que impede a IA de responder
	const parada = porQueAIaEstaParada(guild.id);
	const atender = !c.ligada
		? 'Desligada: ela não responde em nenhum ticket nem canal de dúvidas.'
		: parada.length
			? `${icone('aviso')} Ligada, mas parada: ${parada.join(' · ')}.`
			: 'Ligada: ela responde nos tickets (nas opções com a IA ligada) e nos canais de dúvidas.';
	const preenchidas = Object.values(c.informacoes).filter((t) => t.trim()).length;
	const canais = c.duvidas.canais.filter((id) => canalDeTexto(guild, id));
	const citar = c.duvidas.citarId ? guild.channels.cache.get(c.duvidas.citarId) : undefined;
	const todas = respondeTodas(c);
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(linhas.join('\n')),
		separador(),
		secao(`${icone('escudo')} **Memória permanente**\n-# Quem ela é, como trata os clientes e como atende. Vai em toda resposta, e apagar mensagens não mexe nela.`, botao(ID_IAC.memoria, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('escudo') })),
		secao(`${icone('ligar')} **Atender neste servidor**\n-# ${atender}`, alternar(ID_IAC.ligar, c.ligada)),
		secao(`${icone('cerebro')} **Aprender com a equipe**\n-# Estuda os tickets fechados e as respostas da equipe nos canais de dúvidas (sem dados dos clientes).`, alternar(ID_IAC.aprender, c.aprender)),
		secao(`${icone('livro')} **Ensinar a IA**\n-# Regras, pagamento, entrega e o que mais ela precisa saber · ${preenchidas}/4 preenchidas`, botao(ID_IAC.ensinar, 'Ensinar', { emoji: icone('livro') })),
		secao(`${icone('regras')} **Lições e jeito de escrever**\n-# ${plural(c.licoes.length, 'lição', 'lições')}: o que ela aprendeu e o que a equipe escreveu`, botao(`${ID_IAC.licoes}:0`, 'Ver lições', { emoji: icone('regras') })),
		secao(
			`${icone('chat')} **Canais de dúvidas**\n-# ${canais.length ? canais.map((id) => `<#${id}>`).join(' ') : 'nenhum'}${citar ? ` · quando não sabe, manda abrir ticket em <#${citar.id}>` : ''}`,
			botao(ID_IAC.duvidas, 'Canais', { emoji: icone('chat') }),
		),
		secao(
			`${icone('usuarios')} **Responder todas as mensagens**\n-# ${
				todas
					? 'Ligado: responde toda mensagem dos canais de dúvidas, até da equipe (quando a equipe responde um membro, ela só aprende).'
					: `Desligado: responde só as perguntas; a equipe, só se marcar <@${guild.client.user.id}>.`
			}`,
			alternar(ID_IAC.todas, todas),
		),
		secao(
			`${icone('limite')} **Nome e limites**\n-# Se apresenta como “${trecho(c.nome, 30)}” · até ${c.limites.porTicket} respostas por ticket · ${c.limites.porDia} pedidos por dia`,
			botao(ID_IAC.limites, 'Editar', { emoji: icone('editar') }),
		),
		linha(
			botao(ID_IAC.base, 'Ler o site de novo', { emoji: icone('globo'), desativado: baseAtualizando() }),
			botao(ID_IAC.chave, 'Chave da IA', { emoji: icone('chave') }),
			botao(ID_IAC.modelo, 'Modelo', { emoji: icone('cerebro'), desativado: !iaConfigurada() }),
		),
	];
	return painel(container(itens, cor()), linha(botao(ID_TKC.inicio, 'Voltar', { emoji: icone('voltar') })));
}

// ---------- Memória permanente ----------

export function telaMemoria(guild: Guild, avisoNoTopo?: string): Painel {
	const c = verIa(guild.id);
	const m = lerMemoria(guild.id);
	const p = textoPermanente(guild.id, c);
	const manuais = c.licoes.filter((l) => l.origem === 'manual').length;
	const topo = [
		`## ${icone('escudo')} Memória permanente · ${escapeMarkdown(trecho(c.nome, 32))}`,
		'-# Vai inteira em toda resposta. Limpar o chat, fechar tickets, apagar canais ou reiniciar o bot não mexe nela: só este painel muda.',
	];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const campos = CAMPOS_DA_MEMORIA.map((f) => {
		const valor = m.instrucoes[f.id].trim();
		return `**${f.titulo}**\n-# ${valor ? escapeMarkdown(trecho(valor.replace(/\s+/g, ' '), 200)) : 'vazio'}`;
	});
	const fora = manuais - p.licoes.size;
	const linhas = [
		`${icone('regras')} **Regras escritas pela equipe:** ${p.licoes.size} de ${manuais} vão em toda resposta${fora ? ` (as outras ${fora}, quando têm a ver com a conversa)` : ''}`,
		`${icone('grafico')} **Tamanho:** ${p.texto.length.toLocaleString('pt-BR')} de ${MAX_PERMANENTE.toLocaleString('pt-BR')} letras`,
		`${icone('relogio')} **Última atualização:** ${m.atualizadaEm ? `<t:${segundos(m.atualizadaEm)}:f>${m.por ? ` por <@${m.por}>` : ''}` : 'nenhuma por aqui ainda'}`,
	];
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		texto(campos.join('\n')),
		separador(),
		texto(linhas.join('\n')),
		linha(
			botao(ID_IAC.memPersonalidade, 'Personalidade', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(ID_IAC.memAtendimento, 'Atendimento', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			botao(`${ID_IAC.licoes}:0`, 'Regras da equipe', { emoji: icone('regras') }),
			botao(ID_IAC.memVer, 'Ver tudo', { emoji: icone('olho') }),
		),
	];
	if (m.versoes.length) {
		itens.push(
			linha(
				new StringSelectMenuBuilder()
					.setCustomId(ID_IAC.memVersao)
					.setPlaceholder('Restaurar uma versão anterior')
					.addOptions([...m.versoes].reverse().map((v) => opcao(v.id, `Antes de ${dataDaVersao(v.em)}`, { emoji: icone('relogio'), descricao: `O que mudou: ${v.motivo}` }))),
			),
			texto(`-# Ficam guardadas as ${MAX_VERSOES} últimas versões.`),
		);
	}
	return painel(container(itens, cor()), linha(botao(ID_IAC.inicio, 'Voltar', { emoji: icone('voltar') })));
}

const dataDaVersao = (em: number) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(em));

export function telaRestaurarMemoria(guild: Guild, id: string): Painel {
	const v = lerMemoria(guild.id).versoes.find((x) => x.id === id);
	if (!v) return telaMemoria(guild, aviso('essa versão não existe mais'));
	const campos = CAMPOS_DA_MEMORIA.map((f) => `**${f.titulo}**\n-# ${v.instrucoes[f.id]?.trim() ? escapeMarkdown(trecho(v.instrucoes[f.id].replace(/\s+/g, ' '), 200)) : 'vazio'}`);
	return painel(
		container(
			[
				texto(`## ${icone('relogio')} Voltar para esta versão?\nComo estava até ${dataDaVersao(v.em)}. A de agora também fica guardada, para você poder desfazer.`),
				separador(),
				texto(`**Nome:** ${escapeMarkdown(v.nome)} · **Regras da equipe:** ${v.licoes.length} · **Ensinar a IA:** ${Object.values(v.informacoes).filter((t) => t.trim()).length}/4\n${campos.join('\n')}`),
			],
			cor(),
		),
		linha(botao(ID_IAC.memoria, 'Cancelar', { emoji: icone('voltar') }), botao(`${ID_IAC.memRestaurar}:${id}`, 'Restaurar', { estilo: ButtonStyle.Success, emoji: icone('sucesso') })),
	);
}

/** Os dois formulários da memória (um formulário do Discord tem até 5 campos). */
export const CAMPOS_DO_FORMULARIO = {
	mempers: ['personalidade', 'tratamento', 'exemplos', 'regras'],
	mematend: ['prioridades', 'encaminhamento', 'consulta'],
} as const satisfies Record<string, readonly CampoDaMemoria[]>;

export function modalMemoria(guildId: string, qual: keyof typeof CAMPOS_DO_FORMULARIO) {
	const { instrucoes } = lerMemoria(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:${qual}`)
		.setTitle(qual === 'mempers' ? 'Personalidade' : 'Atendimento')
		.addLabelComponents(
			CAMPOS_DO_FORMULARIO[qual].map((id) => {
				const f = CAMPOS_DA_MEMORIA.find((x) => x.id === id)!;
				return rotulo(f.titulo, f.ajuda).setTextInputComponent(campo(id, { longo: true, max: f.max, dica: f.exemplo, valor: instrucoes[id] }));
			}),
		);
}

export function modalEnsinar(guildId: string) {
	const i = verIa(guildId).informacoes;
	const caixa = (id: string, valor: string, dica: string) => campo(id, { longo: true, max: MAX_INFORMACAO, dica, valor });
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:ensinar`)
		.setTitle('Ensinar a IA')
		.addTextDisplayComponents(texto('O que a IA precisa saber e não está no site. Isso vale mais que o site. Deixe vazio o que não quiser usar.'))
		.addLabelComponents(
			rotulo('Regras e políticas', 'Garantia, trocas, reembolso, o que pode e o que não pode.').setTextInputComponent(caixa('regras', i.regras, 'Ex: Garantia de 7 dias para contas. Não fazemos reembolso depois da entrega.')),
			rotulo('Pagamento', 'Formas de pagamento, como pagar, cupons.').setTextInputComponent(caixa('pagamento', i.pagamento, 'Ex: Pix (aprovação na hora) e cartão. O pagamento é feito no site.')),
			rotulo('Entrega', 'Como e quando o cliente recebe.').setTextInputComponent(caixa('entrega', i.entrega, 'Ex: A entrega é automática no e-mail da compra, em até 5 minutos.')),
			rotulo('Outras informações', 'Horários, contatos, avisos, perguntas frequentes.').setTextInputComponent(caixa('extras', i.extras, 'Ex: Pedidos feitos de madrugada são conferidos às 9h.')),
		);
}

export function modalDuvidas(guild: Guild) {
	const c = verIa(guild.id).duvidas;
	const canais = new ChannelSelectMenuBuilder().setCustomId('canais').setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(MAX_CANAIS_DUVIDAS).setRequired(false).setPlaceholder('Nenhum');
	const validos = c.canais.filter((id) => canalDeTexto(guild, id));
	if (validos.length) canais.setDefaultChannels(validos);
	const citar = new ChannelSelectMenuBuilder().setCustomId('citar').setChannelTypes(...TIPOS_DE_CANAL).setMinValues(0).setMaxValues(1).setRequired(false).setPlaceholder('O canal do primeiro painel de ticket');
	if (canalDeTexto(guild, c.citarId)) citar.setDefaultChannels(c.citarId!);
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:duvidas`)
		.setTitle('Canais de dúvidas')
		.addTextDisplayComponents(
			texto(
				'Nesses canais a IA responde as mensagens com o que sabe do site e do que a equipe ensinou (todas ou só as perguntas: veja **Responder todas as mensagens**). Quando não sabe, ela manda a pessoa abrir um ticket.\n-# A equipe pode responder também: a IA aprende com as respostas da equipe (quem responde marcando a pergunta).',
			),
		)
		.addLabelComponents(
			rotulo('Canais de dúvidas', `Até ${MAX_CANAIS_DUVIDAS}.`).setChannelSelectMenuComponent(canais),
			rotulo('Canal de atendimento', 'O canal citado quando ela não sabe (“abra um ticket em #canal”).').setChannelSelectMenuComponent(citar),
			rotulo('Espera entre respostas (segundos)', 'Para a mesma pessoa. Evita flood e economiza a IA. De 0 a 600.').setTextInputComponent(
				campo('espera', { max: 3, obrigatorio: true, valor: String(c.espera) }),
			),
		);
}

export function modalLimitesDaIa(guildId: string) {
	const c = verIa(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:limites`)
		.setTitle('Nome e limites da IA')
		.addLabelComponents(
			rotulo('Nome', 'Como ela se apresenta. Ex: Assistente, Luna.').setTextInputComponent(campo('nome', { max: 32, obrigatorio: true, valor: c.nome })),
			rotulo('Respostas por ticket', 'Depois disso ela chama a equipe (1 a 100).').setTextInputComponent(campo('porticket', { max: 3, obrigatorio: true, valor: String(c.limites.porTicket) })),
			rotulo('Pedidos por dia', 'Protege a conta da API: passou disso, só a equipe atende até o dia seguinte (10 a 5.000).').setTextInputComponent(
				campo('pordia', { max: 5, obrigatorio: true, valor: String(c.limites.porDia) }),
			),
		);
}

/** A IA e a chave dela (só o dono do bot). Nunca vem preenchida: a chave não aparece em lugar nenhum. */
export function modalChaveDaIa() {
	const atual = provedorDaIa();
	const menu = new StringSelectMenuBuilder()
		.setCustomId('provedor')
		.setMinValues(1)
		.setMaxValues(1)
		.addOptions(PROVEDORES_DA_IA.map((p) => opcao(p, PROVEDORES[p].rotulo, { descricao: PROVEDORES[p].descricao, padrao: p === atual })));
	const linhas = [
		'Escolha a IA e cole a chave dela. Vale para o bot inteiro.',
		'- **Claude** (pago, o melhor): a chave é criada em platform.claude.com → API Keys e começa com `sk-ant-`. O uso é cobrado na conta dela.',
		'- **Groq** (grátis): a chave é criada em console.groq.com → API Keys e começa com `gsk_`. O plano grátis tem limite de pedidos por dia; as imagens vão para o Qwen, o modelo do Groq que vê imagens.',
		'-# A chave fica guardada só no bot e não aparece em nenhum painel ou registro.',
		'-# Chave vazia: escolhendo a outra IA, troca para ela (se ela já tiver chave); com a IA de agora, desconecta.',
	];
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:chave`)
		.setTitle('Chave da IA')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('IA', 'Qual IA atende os tickets e as dúvidas.').setStringSelectMenuComponent(menu),
			rotulo('Chave da API', 'sk-ant-… (Claude) ou gsk_… (Groq). Vazia: só troca de IA ou desconecta.').setTextInputComponent(
				campo('chave', { dica: 'Cole a chave aqui', max: 300, obrigatorio: false }),
			),
		);
}

export function modalModelo() {
	const groq = provedorDaIa() === 'groq';
	const menu = new StringSelectMenuBuilder().setCustomId('modelo').setMinValues(1).setMaxValues(1);
	if (groq) {
		const atual = modeloDoGroq();
		menu.addOptions(modelosDoGroq().map((m) => opcao(m, nomeDoModeloDoGroq(m), { descricao: descricaoDoModeloDoGroq(m), padrao: m === atual })));
	} else {
		const atual = modeloDaIa();
		menu.addOptions((Object.keys(MODELOS) as ModeloDaIa[]).map((m) => opcao(m, MODELOS[m].nome, { descricao: MODELOS[m].descricao, padrao: m === atual })));
	}
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:modelo`)
		.setTitle('Modelo da IA')
		.addTextDisplayComponents(
			texto(groq ? 'O modelo do Groq que atende. Vale para o bot inteiro. O GPT-OSS 120B é o mais capaz do plano grátis.' : 'O modelo do Claude que atende. Vale para o bot inteiro.'),
		)
		.addLabelComponents(rotulo('Modelo').setStringSelectMenuComponent(menu));
}

// ---------- Lições ----------

export const LICOES_POR_PAGINA = 10;
const ORIGEM: Record<Licao['origem'], { nome: string; icone: () => string }> = {
	ticket: { nome: 'Aprendida num ticket', icone: () => icone('ticket') },
	duvida: { nome: 'Aprendida no canal de dúvidas', icone: () => icone('chat') },
	manual: { nome: 'Escrita pela equipe', icone: () => icone('editar') },
};

/** As lições, das mais novas para as mais antigas. */
export const licoesOrdenadas = (guildId: string) => [...verIa(guildId).licoes].sort((a, b) => b.em - a.em);

export function telaLicoes(guild: Guild, pagina: number, avisoNoTopo?: string): Painel {
	const c = verIa(guild.id);
	const licoes = licoesOrdenadas(guild.id);
	const paginas = Math.max(1, Math.ceil(licoes.length / LICOES_POR_PAGINA));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const daPagina = licoes.slice(p * LICOES_POR_PAGINA, (p + 1) * LICOES_POR_PAGINA);
	const topo = [
		`## ${icone('regras')} Lições da IA`,
		'-# Cada lição é um problema e como a equipe resolve. A IA aprende sozinha com os atendimentos e a equipe pode escrever as suas (essas nunca saem sozinhas).',
	];
	if (avisoNoTopo) topo.push(avisoNoTopo);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	itens.push(
		texto(
			`${icone('chat')} **Jeito de escrever**\n${c.estilo ? `-# ${trecho(c.estilo, 400)}` : '-# Ainda não aprendido: ela aprende quando a equipe atende tickets.'}${c.exemplos.length ? `\n-# ${plural(c.exemplos.length, 'exemplo', 'exemplos')} de mensagens da equipe guardados.` : ''}`,
		),
		separador(),
	);
	if (!daPagina.length) itens.push(texto('-# Nenhuma lição ainda. Toque em **Escrever lição** ou deixe a IA aprender com os atendimentos.'));
	else {
		itens.push(
			texto(
				daPagina
					.map((l, k) => `${ORIGEM[l.origem].icone()} **${p * LICOES_POR_PAGINA + k + 1}.** ${trecho(l.problema, 90)}\n-# → ${trecho(l.solucao, 110)}`)
					.join('\n'),
			),
			linha(
				new StringSelectMenuBuilder()
					.setCustomId(`${ID_IAC.licao}:${p}`)
					.setPlaceholder('Ver, editar ou apagar uma lição')
					.addOptions(daPagina.map((l, k) => opcao(l.id, `${p * LICOES_POR_PAGINA + k + 1}. ${l.problema}`, { emoji: ORIGEM[l.origem].icone(), descricao: ORIGEM[l.origem].nome }))),
			),
		);
	}
	if (paginas > 1) itens.push(texto(`-# Página ${p + 1} de ${paginas}`));
	return painel(
		container(itens, cor()),
		linha(
			botao(`${ID_IAC.licoes}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p === 0 }),
			botao(`${ID_IAC.licoes}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(ID_IAC.adicionar, 'Escrever lição', { estilo: ButtonStyle.Success, emoji: icone('mais') }),
			botao(ID_IAC.estilo, 'Jeito de escrever', { emoji: icone('editar') }),
		),
		linha(
			botao(ID_IAC.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_IAC.limpar, 'Apagar o que aprendeu', { estilo: ButtonStyle.Danger, emoji: icone('lixeira'), desativado: !c.licoes.some((l) => l.origem !== 'manual') && !c.estilo && !c.exemplos.length }),
		),
	);
}

export function telaLicao(guild: Guild, id: string, pagina: number, avisoNoTopo?: string): Painel {
	const l = verIa(guild.id).licoes.find((x) => x.id === id);
	if (!l) return telaLicoes(guild, pagina, aviso('essa lição não existe mais'));
	const linhas = [`## ${ORIGEM[l.origem].icone()} Lição`, `-# ${ORIGEM[l.origem].nome} <t:${segundos(l.em)}:R>.`];
	if (avisoNoTopo) linhas.push(avisoNoTopo);
	return painel(
		container([texto(linhas.join('\n')), separador(), texto(`**Problema**\n${l.problema}\n\n**Como resolver**\n${l.solucao}`)], cor()),
		linha(
			botao(`${ID_IAC.licoes}:${pagina}`, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_IAC.editar}:${l.id}:${pagina}`, 'Editar', { emoji: icone('editar') }),
			botao(`${ID_IAC.apagar}:${l.id}:${pagina}`, 'Apagar', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

export function telaApagarLicao(guild: Guild, id: string, pagina: number): Painel {
	const l = verIa(guild.id).licoes.find((x) => x.id === id);
	if (!l) return telaLicoes(guild, pagina, aviso('essa lição não existe mais'));
	return painelConfirmar({
		emoji: icone('lixeira'),
		emojiVoltar: icone('voltar'),
		titulo: 'Apagar a lição?',
		linhas: [`**${trecho(l.problema, 200)}**`, `A IA deixa de saber responder isso.${l.origem === 'manual' ? ' Essa foi escrita pela equipe.' : ''}`],
		sim: { id: `${ID_IAC.apagarSim}:${l.id}:${pagina}`, rotulo: 'Sim, apagar' },
		nao: { id: `${ID_IAC.ver}:${l.id}:${pagina}` },
	});
}

export function modalLicao(l?: Licao, pagina = 0) {
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:licao${l ? `:${l.id}:${pagina}` : ''}`)
		.setTitle(l ? 'Editar lição' : 'Escrever lição')
		.addLabelComponents(
			rotulo('Problema ou dúvida', 'Em uma frase. Ex: Cliente não recebeu o e-mail da compra.').setTextInputComponent(campo('problema', { max: MAX_PROBLEMA, obrigatorio: true, valor: l?.problema })),
			rotulo('Como resolver', 'O que a IA deve responder ou fazer, passo a passo se precisar.').setTextInputComponent(
				campo('solucao', { longo: true, max: MAX_SOLUCAO, obrigatorio: true, valor: l?.solucao }),
			),
		);
}

export function modalEstilo(guildId: string) {
	const c = verIa(guildId);
	return new ModalBuilder()
		.setCustomId(`${ID_IAC.modal}:estilo`)
		.setTitle('Jeito de escrever da equipe')
		.addTextDisplayComponents(texto('A IA imita esse jeito de escrever e atualiza ele sozinha, estudando a equipe. O que não pode mudar nunca vai na **Memória permanente**.'))
		.addLabelComponents(
			rotulo('Jeito de escrever', 'Tom, cumprimentos, emojis, tamanho das mensagens.').setTextInputComponent(
				campo('estilo', { longo: true, max: MAX_ESTILO, dica: 'Ex: Informal e simpático, chama o cliente de "mano", usa poucos emojis, responde curto.', valor: c.estilo }),
			),
			rotulo('Exemplos de mensagens da equipe', `Um por linha. Até ${MAX_EXEMPLO} letras cada.`).setTextInputComponent(
				campo('exemplos', { longo: true, max: 4000, valor: c.exemplos.join('\n') }),
			),
		);
}

export function telaLimpar(): Painel {
	return painel(
		container(
			[
				texto(
					`## ${icone('lixeira')} Apagar o que a IA aprendeu?\nAs lições que ela aprendeu sozinha, o jeito de escrever e os exemplos são apagados. As lições escritas pela equipe, o **Ensinar a IA** e a **Memória permanente** continuam.`,
				),
			],
			cor(),
		),
		linha(
			botao(`${ID_IAC.licoes}:0`, 'Cancelar', { emoji: icone('voltar') }),
			botao(ID_IAC.limparSim, 'Apagar o aprendido', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

/** "#0042" para as mensagens do painel. */
export const nomeDoTicket = (numero: number) => `#${numeroDoTicket(numero)}`;
