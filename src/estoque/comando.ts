import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	DiscordAPIError,
	FileUploadBuilder,
	MessageFlags,
	ModalBuilder,
	RESTJSONErrorCodes,
	StringSelectMenuBuilder,
	type ButtonInteraction,
	type Guild,
	type ModalSubmitInteraction,
} from 'discord.js';
import { guardarImagem } from '../armazenamento';
import { icone, recarregarEmojisDoApp } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { ID_PAINEL } from '../painel/ids';
import type { FormularioDoPedido, IconeDoPedido, ImagemDoPedido, ModoDoCampo, PainelDePedidos, PedidoEstoque, TextosDoPedido } from '../tipos';
import { avisoDoCanal } from '../util/canais';
import {
	FLAGS_PAINEL,
	FLAGS_PAINEL_NOVO,
	painelConfirmar,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	lerInteiro,
	linha,
	marcado,
	mostrar,
	opcao,
	painel,
	rotulo,
	secao,
	separador,
	texto,
	trecho,
	type Componente,
	type Interacao,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { mensagemExiste } from '../util/discord';
import { ErroDeUsuario, LIMITE_IMAGEM_MB, baixarImagem, corHex, ehAnexoDoDiscord, ehLinkDeImagem, explicarErro, lerCorHex, lerEmoji, lerLink } from '../util/validacao';
import {
	MAX_COOLDOWN,
	MAX_PAINEIS,
	PADRAO_COR,
	PADRAO_FORMULARIO,
	PADRAO_TEXTOS_PEDIDO,
	PRIMEIRO_PAINEL,
	acharPainel,
	aguardando,
	guardarPedido,
	lerConfig,
	liberadoEm,
	marcarAvisado,
	mudarPainel,
	novoIdDePainel,
	novoIdDePedido,
	numeroDoPainel,
	obterPedido,
	painelPadrao,
	salvarConfig,
} from './dados';
import { ID_EST, ID_LOG_ESTOQUE, ID_PUBLICO_ESTOQUE, MODAL_EST } from './ids';
import {
	avisoDeReestoque,
	cartaoDoPedido,
	componentesDePedidos,
	formatarCooldown,
	mensagemDePedidos,
	preencherTextoDoPedido,
	problemaDaMensagem,
	textoDoCliente,
} from './mensagens';
import {
	CORES_DO_BOTAO,
	ICONES_DO_PEDIDO,
	MAX_LINKS,
	MAX_LIVRE,
	OPCOES_DO_ESTILO,
	arquivosDoVisual,
	comoTextoLivre,
	corDoVisual,
	ehCorDoBotao,
	ehIconeDoPedido,
	iconeDoPedido,
	iconeGuardado,
	lerLinks,
	linksEscritos,
	visualPadrao,
	type OpcaoDoEstilo,
} from './visual';

/**
 * Pedir estoque: os clientes pedem produtos por um formulário, cada pedido chega no canal de logs
 * e a equipe avisa o cliente na DM quando o produto chega. Dá para ter mais de um painel, cada um
 * com a mensagem dele num canal, os textos, o formulário e o canal de logs.
 */

const segundos = (ms: number) => Math.floor(ms / 1000);
const VERMELHO = 0xed4245;
const AMARELO = 0xfee75c;
const VERDE = 0x57f287;

// ---------- Painel (equipe) ----------

/** Um texto do painel como ele aparece (as palavras trocadas), numa linha e sem markdown. */
const comoAparece = (guild: Guild, p: PainelDePedidos, modelo: string, max: number) =>
	trecho(preencherTextoDoPedido(modelo, guild, p, segundos(p.mensagem?.enviadaEm ?? Date.now()), true), max);

/** O nome do painel nas listas: o título da mensagem (ou o do formulário). */
const nomeDoPainel = (guild: Guild, p: PainelDePedidos) => {
	// Na mensagem livre, o nome é a primeira linha dela (sem as marcações e os ícones)
	const primeira = p.visual.livre
		.split('\n')
		.map((l) => l.replace(/<a?:\w+:\d+>|:\w{2,32}:|\*\*|__|^\s*(?:#{1,3}|-#|>)\s+|^\s*\{(?:imagem|bot[aã]o)\}\s*$|^[\s—─_-]+$/giu, '').trim())
		.find(Boolean);
	return (primeira && comoAparece(guild, p, primeira, 60)) || nomePelasSecoes(guild, p);
};
const nomePelasSecoes = (guild: Guild, p: PainelDePedidos) => comoAparece(guild, p, p.textos.titulo, 60) || trecho(p.formulario.titulo, 60) || 'Sem título';

const SUMIU = () => `${icone('aviso')} Esse painel não existe mais.`;
const PAINEL_MUDOU = () => `${icone('info')} O Pedir estoque mudou: agora dá para ter mais de um painel. Abra o painel que você quer mexer.`;

function resumoDoPainel(guild: Guild, p: PainelDePedidos): string {
	const canal = p.mensagem ? canalDeTexto(guild, p.mensagem.canalId) : undefined;
	const logs = canalDeTexto(guild, p.canalLogs);
	return [
		canal ? `mensagem em ${canal}` : 'mensagem ainda não enviada',
		logs ? `logs em ${logs}` : 'sem canal de logs',
		`${p.total} ${p.total === 1 ? 'pedido' : 'pedidos'}`,
	].join(' · ');
}

/** A lista de painéis (/painel → Pedir estoque). */
export function painelEstoque(guild: Guild, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const topo = [
		`## ${icone('estoque')} Pedir estoque`,
		'-# Os clientes pedem produtos por um formulário. Cada pedido chega no canal de logs com um botão para avisar o cliente na DM quando o produto chegar. Crie mais painéis para ter mensagens diferentes em canais diferentes.',
	];
	if (aviso) topo.push(aviso);
	const itens: ItemDoContainer[] = [texto(topo.join('\n')), separador()];
	if (!c.paineis.length) itens.push(texto(`${icone('info')} Nenhum painel ainda: toque em **Criar painel pedir estoque**.`));
	c.paineis.forEach((p, k) =>
		itens.push(
			secao(
				`${icone('pedido')} **${k + 1}. ${nomeDoPainel(guild, p)}**\n-# ${resumoDoPainel(guild, p)}`,
				botao(`${ID_EST.abrir}:${p.id}`, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('seta_direita') }),
			),
		),
	);
	const total = c.paineis.reduce((n, p) => n + p.total, 0);
	const avisados = c.paineis.reduce((n, p) => n + p.avisados, 0);
	const rodape = [
		`${icone('grafico')} **Pedidos:** ${total} ${total === 1 ? 'recebido' : 'recebidos'} · ${aguardando(guild.id)} aguardando reestoque · ${avisados} ${avisados === 1 ? 'cliente avisado' : 'clientes avisados'}`,
	];
	if (c.paineis.length >= MAX_PAINEIS) rodape.push(`-# ${icone('info')} Dá para ter até ${MAX_PAINEIS} painéis: apague um para criar outro.`);
	itens.push(separador(), texto(rodape.join('\n')));
	return painel(
		container(itens),
		linha(
			botao(ID_EST.criar, 'Criar painel pedir estoque', { estilo: ButtonStyle.Success, emoji: icone('mais'), desativado: c.paineis.length >= MAX_PAINEIS }),
			botao(ID_PAINEL.inicio, 'Voltar', { emoji: icone('voltar') }),
		),
	);
}

/** Um painel: o canal de logs, a mensagem no canal e os textos. */
function telaDoPainel(guild: Guild, id: string, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const p = acharPainel(c, id);
	if (!p) return painelEstoque(guild, SUMIU());
	const logs = canalDeTexto(guild, p.canalLogs);
	const canalDaMensagem = p.mensagem ? canalDeTexto(guild, p.mensagem.canalId) : undefined;
	const topo = [`## ${icone('estoque')} Painel ${numeroDoPainel(c, id)} · ${nomeDoPainel(guild, p)}`, '-# Onde os pedidos desse painel chegam, a mensagem com o botão de pedir e os textos dela.'];
	if (aviso) topo.push(aviso);

	const valorLogs = logs ? logs.toString() : p.canalLogs ? 'o canal foi apagado: escolha outro' : 'Não definido: escolha antes de enviar a mensagem';
	const valorMensagem =
		canalDaMensagem && p.mensagem
			? `Enviada em ${canalDaMensagem} <t:${segundos(p.mensagem.enviadaEm)}:R> · [ver mensagem](https://discord.com/channels/${guild.id}/${canalDaMensagem.id}/${p.mensagem.mensagemId})`
			: 'Ainda não enviada';
	const espera = p.cooldown ? `espera de ${formatarCooldown(p.cooldown)} entre pedidos` : 'sem espera entre pedidos';
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(`**Canal de logs**\n-# ${valorLogs}`, botao(`${ID_EST.logs}:${id}`, 'Canal de logs', { emoji: icone('logs') })),
		secao(`**Mensagem de pedidos**\n-# ${valorMensagem}`, botao(`${ID_EST.enviar}:${id}`, 'Enviar mensagem', { estilo: ButtonStyle.Success, emoji: icone('enviar') })),
		secao(
			`**Textos e formulário**\n-# Botão “${comoAparece(guild, p, p.textos.botao, 25)}” · formulário “${trecho(p.formulario.titulo, 30)}” · ${espera}`,
			botao(`${ID_EST.personalizar}:${id}`, 'Personalizar', { emoji: icone('customizar') }),
		),
		separador(),
		texto(
			`${icone('grafico')} **Pedidos deste painel:** ${p.total} ${p.total === 1 ? 'recebido' : 'recebidos'} · ${aguardando(guild.id, id)} aguardando reestoque · ${p.avisados} ${p.avisados === 1 ? 'cliente avisado' : 'clientes avisados'}`,
		),
	];
	const alertas = [avisoDoCanal(guild, p.canalLogs)].filter((a): a is string => !!a);
	if (canalDaMensagem && !logs) alertas.push(`${icone('aviso')} A mensagem está no canal, mas sem canal de logs os clientes não conseguem pedir.`);
	if (alertas.length) itens.push(texto(alertas.map((a) => `-# ${a}`).join('\n')));
	return painel(
		container(itens),
		linha(
			botao(ID_EST.inicio, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_EST.previa}:${id}`, 'Prévia', { emoji: icone('olho') }),
			botao(`${ID_EST.apagar}:${id}`, 'Apagar painel', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

// ---------- Textos e formulário ----------

type Parte = 'topo' | 'secoes' | 'atencao' | 'form' | 'campos';
const PARTES: readonly Parte[] = ['topo', 'secoes', 'atencao', 'form', 'campos'];
const ehParte = (x: string): x is Parte => (PARTES as readonly string[]).includes(x);
/** As partes que mudam a mensagem do canal (as outras mudam só o formulário). */
const DA_MENSAGEM: readonly Parte[] = ['topo', 'secoes', 'atencao'];

const MODOS: Record<ModoDoCampo, { nome: string; explicacao: string }> = {
	opcional: { nome: 'Opcional', explicacao: 'O cliente pode deixar vazio.' },
	obrigatorio: { nome: 'Obrigatório', explicacao: 'O cliente tem que preencher.' },
	escondido: { nome: 'Escondido', explicacao: 'O campo não aparece no formulário.' },
};
const ehModo = (x: string | undefined): x is ModoDoCampo => !!x && Object.hasOwn(MODOS, x);

/** "padrão", "mudado" ou "escondido" (tudo vazio: a parte some). */
function estado(atual: string[], padrao: string[]): string {
	if (atual.every((x) => !x.trim())) return 'escondido';
	return atual.every((x, k) => x === padrao[k]) ? 'padrão' : 'mudado';
}

const formularioPadrao = (f: FormularioDoPedido) => {
	const P = PADRAO_FORMULARIO;
	return (
		f.titulo === P.titulo &&
		f.produto.rotulo === P.produto.rotulo &&
		f.produto.dica === P.produto.dica &&
		(['descricao', 'link'] as const).every((k) => f[k].rotulo === P[k].rotulo && f[k].dica === P[k].dica && f[k].modo === P[k].modo)
	);
};

const textosPadrao = (t: TextosDoPedido) => (Object.keys(PADRAO_TEXTOS_PEDIDO) as (keyof TextosDoPedido)[]).every((k) => t[k] === PADRAO_TEXTOS_PEDIDO[k]);

/** Os textos e o formulário de um painel (Painel → Personalizar). */
function telaPersonalizar(guild: Guild, id: string, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const p = acharPainel(c, id);
	if (!p) return painelEstoque(guild, SUMIU());
	const t = p.textos;
	const f = p.formulario;
	const P = PADRAO_TEXTOS_PEDIDO;
	const topo = [
		`## ${icone('customizar')} Textos do painel ${numeroDoPainel(c, id)}`,
		'-# A mensagem do canal e o formulário que o cliente preenche. Se a mensagem já está no canal, eu atualizo ela sozinho.',
	];
	if (aviso) topo.push(aviso);
	const itensDaLista = t.incluirLista.split('\n').filter((l) => l.trim()).length;
	const editar = (parte: Parte) => botao(`${ID_EST.editar}:${id}:${parte}`, 'Editar', { emoji: icone('editar') });
	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			`${icone('aparencia')} **Visual e mensagem livre**\n-# ${p.visual.livre.trim() ? 'Você escreveu a mensagem do seu jeito: os textos das partes abaixo não aparecem nela.' : 'Escreva a mensagem do seu jeito, troque os ícones, ponha imagens e mude os botões.'}`,
			botao(`${ID_EST.visual}:${id}`, 'Abrir', { estilo: ButtonStyle.Primary, emoji: icone('aparencia') }),
		),
		texto(`${icone('anuncio')} **Mensagem do canal**`),
		secao(
			[
				'**Topo e botão** · título, descrição, botão, espera e cor',
				`-# “${comoAparece(guild, p, t.titulo, 40) || 'sem título'}” · botão “${comoAparece(guild, p, t.botao, 25)}” · ${p.cooldown ? `espera de ${formatarCooldown(p.cooldown)}` : 'sem espera'} · ${p.cor === null ? 'sem cor' : `cor \`${corHex(p.cor)}\``}`,
			].join('\n'),
			editar('topo'),
		),
		secao(
			[
				'**Como funciona?** e **O que incluir**',
				`-# Como funciona: ${estado([t.comoTitulo, t.comoTexto], [P.comoTitulo, P.comoTexto])} · O que incluir: ${estado([t.incluirTitulo, t.incluirLista], [P.incluirTitulo, P.incluirLista])}${itensDaLista ? ` (${itensDaLista} ${itensDaLista === 1 ? 'item' : 'itens'})` : ''}`,
			].join('\n'),
			editar('secoes'),
		),
		secao(
			[
				'**Atenção**, **Pronto para solicitar?** e rodapé',
				`-# Atenção: ${estado([t.atencaoTitulo, t.atencaoTexto], [P.atencaoTitulo, P.atencaoTexto])} · Pronto: ${estado([t.prontoTitulo, t.prontoTexto], [P.prontoTitulo, P.prontoTexto])} · Rodapé: ${estado([t.rodape], [P.rodape])}`,
			].join('\n'),
			editar('atencao'),
		),
		separador(),
		texto(`${icone('texto')} **Formulário do cliente**`),
		secao(`**Título e nomes dos campos**\n-# “${trecho(f.titulo, 45)}” · “${trecho(f.produto.rotulo, 30)}” · “${trecho(f.descricao.rotulo, 30)}”`, editar('form')),
		secao(
			`**Link e campos obrigatórios**\n-# Descrição: ${MODOS[f.descricao.modo].nome.toLowerCase()} · Link: ${MODOS[f.link.modo].nome.toLowerCase()} · “${trecho(f.link.rotulo, 30)}”`,
			editar('campos'),
		),
		separador(),
		texto(
			[
				`${icone('info')} **Palavras que eu troco na mensagem**`,
				'`{servidor}` nome do servidor · `{bot}` meu nome · `{espera}` a espera entre pedidos · `{data}` quando a mensagem foi enviada',
				'-# Ícones também funcionam (`:estoque:`, `:presente:`...). Uma seção some quando o título e o texto dela ficam vazios, e as linhas com `{espera}` somem quando não há espera.',
			].join('\n'),
		),
	];
	const ehPadrao = textosPadrao(t) && formularioPadrao(f) && p.cor === PADRAO_COR && JSON.stringify(p.visual) === JSON.stringify(visualPadrao());
	return painel(
		container(itens),
		linha(
			botao(`${ID_EST.abrir}:${id}`, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_EST.previa}:${id}`, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho') }),
			botao(`${ID_EST.testar}:${id}`, 'Testar formulário', { emoji: icone('teste') }),
			botao(`${ID_EST.padrao}:${id}`, 'Restaurar padrão', { emoji: icone('repetir'), desativado: ehPadrao }),
		),
	);
}

/** A prévia leva as imagens enviadas junto (attachments: [] tira as da prévia de antes). */
function telaPrevia(guild: Guild, id: string): Painel & { files?: ReturnType<typeof arquivosDoVisual>; attachments?: [] } {
	const p = acharPainel(lerConfig(guild.id), id);
	if (!p) return painelEstoque(guild, SUMIU());
	const tela = painel(
		texto(`${icone('olho')} **Prévia** · é assim que a mensagem aparece no canal (aqui o botão fica desativado).`),
		...(componentesDePedidos(guild, p, { previa: true }) as Painel['components']),
		linha(
			botao(`${ID_EST.abrir}:${id}`, 'Voltar', { emoji: icone('voltar') }),
			botao(`${ID_EST.personalizar}:${id}`, 'Textos', { emoji: icone('editar') }),
			botao(`${ID_EST.visual}:${id}`, 'Visual', { emoji: icone('aparencia') }),
			botao(`${ID_EST.enviar}:${id}`, 'Enviar', { estilo: ButtonStyle.Success, emoji: icone('enviar') }),
		),
	);
	return { ...tela, files: arquivosDoVisual(p.visual), attachments: [] };
}

const NOMES_DAS_IMAGENS = { imagem: 'Imagem grande', miniatura: 'Imagem pequena' } as const;
type QualImagem = keyof typeof NOMES_DAS_IMAGENS;
const ehQualImagem = (x: string): x is QualImagem => Object.hasOwn(NOMES_DAS_IMAGENS, x);

/** O visual da mensagem (Personalizar → Visual): a mensagem livre, os ícones, as imagens, os botões e o estilo. */
function telaVisual(guild: Guild, id: string, aviso?: string): Painel {
	const c = lerConfig(guild.id);
	const p = acharPainel(c, id);
	if (!p) return painelEstoque(guild, SUMIU());
	const v = p.visual;
	const livre = v.livre.trim();
	const topo = [`## ${icone('aparencia')} Visual do painel ${numeroDoPainel(c, id)}`, '-# Deixe a mensagem do seu jeito. Se ela já está no canal, eu atualizo sozinho.'];
	if (aviso) topo.push(aviso);
	const daImagem = (qual: QualImagem) => {
		const img = v[qual];
		return img ? ('url' in img ? `um link de ${new URL(img.url).hostname}` : trecho(img.nome, 40)) : 'sem imagem';
	};
	const icones = (Object.keys(ICONES_DO_PEDIDO) as IconeDoPedido[]).map((k) => {
		const pronto = iconeDoPedido(v, k, guild);
		return opcao(k, `Ícone: ${ICONES_DO_PEDIDO[k].nome}`, { ...(pronto && { emoji: pronto }), descricao: iconeGuardado(v, k) ? (k in v.icones ? 'Trocado' : 'O de fábrica') : 'Sem ícone' });
	});
	const estilos = (Object.keys(OPCOES_DO_ESTILO) as OpcaoDoEstilo[]).map((k) => opcao(k, OPCOES_DO_ESTILO[k].nome, { descricao: OPCOES_DO_ESTILO[k].explicacao, padrao: v[k] }));
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			secao(
				`${icone('texto')} **Mensagem livre** · ${livre ? 'ligada' : 'desligada'}\n-# ${livre ? 'A mensagem é o que você escreveu. Para voltar às partes prontas, apague tudo no formulário.' : 'Escreva a mensagem inteira: o que quiser, na ordem que quiser. Já vem com a de agora para você mudar.'}`,
				botao(`${ID_EST.livre}:${id}`, 'Escrever', { estilo: ButtonStyle.Primary, emoji: icone('editar') }),
			),
			...(Object.keys(NOMES_DAS_IMAGENS) as QualImagem[]).map((qual) =>
				secao(
					`${icone('imagem')} **${NOMES_DAS_IMAGENS[qual]}** · ${daImagem(qual)}\n-# ${qual === 'imagem' ? 'Um banner na mensagem.' : 'No canto do primeiro texto, como um logotipo.'}`,
					botao(`${ID_EST.imagem}:${id}:${qual}`, 'Mudar', { emoji: icone('imagem') }),
				),
			),
			secao(
				`${icone('link')} **Botões de link** · ${v.links.length ? v.links.map((l) => trecho(l.nome || 'só ícone', 20)).join(', ') : 'nenhum'}\n-# Até ${MAX_LINKS} botões a mais, como o site ou as regras.`,
				botao(`${ID_EST.links}:${id}`, 'Mudar', { emoji: icone('link') }),
			),
			separador(),
			linha(new StringSelectMenuBuilder().setCustomId(`${ID_EST.icone}:${id}`).setPlaceholder('Trocar um ícone').addOptions(icones)),
			linha(
				new StringSelectMenuBuilder()
					.setCustomId(`${ID_EST.corDoBotao}:${id}`)
					.setPlaceholder('Cor do botão')
					.addOptions((Object.keys(CORES_DO_BOTAO) as (keyof typeof CORES_DO_BOTAO)[]).map((k) => opcao(k, `Botão ${CORES_DO_BOTAO[k].nome.toLowerCase()}`, { padrao: k === v.corDoBotao }))),
			),
			linha(new StringSelectMenuBuilder().setCustomId(`${ID_EST.estilo}:${id}`).setPlaceholder('Estilo: nada ligado').setMinValues(0).setMaxValues(estilos.length).addOptions(estilos)),
			texto(`-# No último menu, deixe marcado o que você quer ligado. A cor da barra${v.corDaImagem ? ' vem da imagem' : p.cor === null ? ' está desligada' : ` é \`${corHex(p.cor)}\``} e o texto do botão ficam em **Textos** → Topo e botão.`),
		]),
		linha(
			botao(`${ID_EST.personalizar}:${id}`, 'Textos', { emoji: icone('voltar') }),
			botao(`${ID_EST.previa}:${id}`, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho') }),
		),
	);
}

const modalLivre = (p: PainelDePedidos, escrito?: string) =>
	new ModalBuilder()
		.setCustomId(`${MODAL_EST.livre}:${p.id}`)
		.setTitle('Mensagem livre')
		.addTextDisplayComponents(
			texto(
				[
					'Numa linha só: `---` faz uma linha divisória, `{botao}` é o lugar do botão e `{imagem}` o da imagem grande.',
					'`#` título grande, `###` título pequeno, `-#` letra pequena, `**negrito**`. Ícones: `:presente:`, um emoji do servidor ou um comum.',
					'`{servidor}` `{bot}` `{espera}` `{data}` viram os valores. Apague tudo para voltar às partes prontas.',
				].join('\n'),
			),
		)
		.addLabelComponents(rotulo('Mensagem').setTextInputComponent(campo('livre', { longo: true, max: MAX_LIVRE, valor: escrito ?? (p.visual.livre.trim() ? p.visual.livre : comoTextoLivre(p)) })));

function modalImagem(p: PainelDePedidos, qual: QualImagem) {
	const img = p.visual[qual];
	return new ModalBuilder()
		.setCustomId(`${MODAL_EST.imagem}:${p.id}:${qual}`)
		.setTitle(NOMES_DAS_IMAGENS[qual])
		.addLabelComponents(
			rotulo('Envie do seu aparelho', `PNG, JPG, GIF ou WebP, até ${LIMITE_IMAGEM_MB} MB.`).setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1)),
			rotulo('Ou cole um link', 'Um link direto que termine em .png, .jpg, .gif ou .webp.').setTextInputComponent(
				campo('link', { dica: 'https://...', max: 500, valor: img && 'url' in img ? img.url : undefined }),
			),
			rotulo('Tirar a imagem', 'Marque para a mensagem ficar sem ela.').setCheckboxComponent(new CheckboxBuilder().setCustomId('tirar').setDefault(false)),
		);
}

const modalLinks = (p: PainelDePedidos, escrito?: string) =>
	new ModalBuilder()
		.setCustomId(`${MODAL_EST.links}:${p.id}`)
		.setTitle('Botões de link')
		.addLabelComponents(
			rotulo('Um botão por linha', `Texto | link. Até ${MAX_LINKS}. Um emoji antes do texto vira o ícone. Vazio = nenhum.`).setTextInputComponent(
				campo('links', { longo: true, max: 2400, dica: ':loja: Visitar a loja | https://site.com', valor: escrito ?? linksEscritos(p.visual.links) }),
			),
		);

const modalIcone = (p: PainelDePedidos, qual: IconeDoPedido) =>
	new ModalBuilder()
		.setCustomId(`${MODAL_EST.icone}:${p.id}:${qual}`)
		.setTitle(`Ícone: ${ICONES_DO_PEDIDO[qual].nome}`.slice(0, 45))
		.addLabelComponents(
			rotulo('Emoji', 'Um emoji comum, do servidor (:nome:) ou um ícone meu (:presente:). Vazio = sem ícone.').setTextInputComponent(
				campo('emoji', { max: 80, dica: ICONES_DO_PEDIDO[qual].padrao, valor: iconeGuardado(p.visual, qual) }),
			),
			rotulo('Voltar ao de fábrica', 'Marque para usar o ícone de antes.').setCheckboxComponent(new CheckboxBuilder().setCustomId('padrao').setDefault(false)),
		);

/**
 * Muda o visual (na configuração de agora), confere se a mensagem cabe no Discord, atualiza a que
 * está no canal e volta para a tela.
 */
async function aplicarVisual(i: Interacao, id: string, feito: string, mudar: (p: PainelDePedidos) => void, recusado?: () => void) {
	if (!i.deferred && !i.replied) await i.deferUpdate();
	const c = lerConfig(i.guildId!);
	const p = acharPainel(c, id);
	if (!p) return mostrar(i, painelEstoque(i.guild!, SUMIU()));
	mudar(p);
	const problema = problemaDaMensagem(i.guild!, p);
	if (problema) {
		recusado?.();
		return mostrar(i, telaVisual(i.guild!, id, `${icone('aviso')} Nada mudou: ${problema}.${recusado ? ' O que você escreveu foi guardado: abra de novo para corrigir.' : ''}`));
	}
	salvarConfig(i.guildId!, c);
	let extra = '';
	if (p.visual.corDaImagem) {
		const cor = await corDoVisual(p.visual);
		// Enquanto lia a imagem, outra pessoa pode ter mudado alguma coisa
		const depois = lerConfig(i.guildId!);
		const q = acharPainel(depois, id);
		if (cor !== null && q?.visual.corDaImagem) {
			q.cor = cor;
			salvarConfig(i.guildId!, depois);
		} else if (cor === null) extra = p.visual.imagem || p.visual.miniatura ? ' Não consegui ler a cor da imagem: a barra fica com a cor de antes.' : ' Ponha uma imagem para a barra pegar a cor dela.';
	}
	const atual = acharPainel(lerConfig(i.guildId!), id);
	if (!atual) return mostrar(i, painelEstoque(i.guild!, SUMIU()));
	console.log(`Visual do painel de estoque ${numeroDoPainel(c, id)} de "${i.guild!.name}" mudou (por ${i.user.tag}).`);
	const r = await atualizarMensagemNoCanal(i.guild!, atual);
	return mostrar(i, telaVisual(i.guild!, id, `${icone('sucesso')} ${feito}${extra}${textoDaAtualizacao(r)}`));
}

/** Os formulários do Visual. */
async function tratarModalDoVisual(i: ModalSubmitInteraction<'cached'>, qual: string, p: PainelDePedidos, extra: string) {
	const id = p.id;
	const chave = `${i.guildId}:${i.user.id}:${id}:${qual}`;
	// O que foi recusado antes não vale mais: chegou um envio novo
	tentativas.delete(chave);
	const guardar = (escrito: string) => () => {
		if (tentativas.size > 1000) tentativas.clear();
		tentativas.set(chave, { escrito });
	};
	if (qual === MODAL_EST.livre) {
		const livre = variasLinhas(valorDoCampo(i, 'livre')).slice(0, MAX_LIVRE);
		return aplicarVisual(i, id, livre ? 'Mensagem salva.' : 'A mensagem voltou às partes prontas.', (x) => (x.visual.livre = livre), guardar(livre));
	}
	if (qual === MODAL_EST.links) {
		const escrito = valorDoCampo(i, 'links');
		const lido = lerLinks(escrito, i.guild);
		if ('erro' in lido) {
			guardar(escrito)();
			return mostrar(i, telaVisual(i.guild, id, `${icone('aviso')} Nada mudou: ${lido.erro}. O que você escreveu foi guardado: abra de novo para corrigir.`));
		}
		return aplicarVisual(i, id, lido.links.length ? 'Botões de link salvos.' : 'A mensagem fica sem botões de link.', (x) => (x.visual.links = lido.links));
	}
	if (qual === MODAL_EST.icone && ehIconeDoPedido(extra)) {
		const nome = ICONES_DO_PEDIDO[extra].nome;
		if (marcado(i, 'padrao')) return aplicarVisual(i, id, `Ícone de fábrica de volta em **${nome}**.`, (x) => delete x.visual.icones[extra]);
		const escrito = valorDoCampo(i, 'emoji').trim();
		if (!escrito) return aplicarVisual(i, id, `**${nome}** fica sem ícone.`, (x) => (x.visual.icones[extra] = ''));
		let lido = lerEmoji(escrito, i.guild);
		if ('naoAchou' in lido && lido.naoAchou) {
			await i.deferUpdate();
			await recarregarEmojisDoApp().catch(() => {});
			lido = lerEmoji(escrito, i.guild);
		}
		if ('erro' in lido) return mostrar(i, telaVisual(i.guild, id, `${icone('aviso')} Nada mudou: ${lido.erro}.`));
		const { emoji } = lido;
		return aplicarVisual(i, id, `Ícone trocado em **${nome}**.`, (x) => (x.visual.icones[extra] = emoji));
	}
	if (qual === MODAL_EST.imagem && ehQualImagem(extra)) {
		const por = (img: ImagemDoPedido, feito: string) => aplicarVisual(i, id, feito, (x) => (x.visual[extra] = img));
		if (marcado(i, 'tirar')) return por(null, `${NOMES_DAS_IMAGENS[extra]} tirada.`);
		const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
		const link = valorDoCampo(i, 'link').trim();
		try {
			if (arquivo && arquivo.size > LIMITE_IMAGEM_MB * 1024 * 1024) throw new ErroDeUsuario(`a imagem passa de ${LIMITE_IMAGEM_MB} MB`);
			const url = arquivo ? null : link ? lerLink(link) : null;
			if (!arquivo && !link) return mostrar(i, telaVisual(i.guild, id, `${icone('info')} Nada mudou: envie uma imagem ou cole um link.`));
			if (!arquivo && !url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
			// Links de anexos do Discord expiram: a imagem é guardada
			if (arquivo || ehAnexoDoDiscord(url!)) {
				await i.deferUpdate();
				const { dados, extensao } = await baixarImagem(arquivo ? arquivo.url : url!.href);
				return await por({ arquivo: guardarImagem(dados, extensao), nome: arquivo?.name ?? (url!.pathname.split('/').pop() || 'imagem') }, `${NOMES_DAS_IMAGENS[extra]} salva.`);
			}
			if (!ehLinkDeImagem(url!)) throw new ErroDeUsuario('use um link direto que termine em .png, .jpg, .gif ou .webp, ou envie o arquivo');
			return await por({ url: url!.href }, `${NOMES_DAS_IMAGENS[extra]} salva.`);
		} catch (e) {
			if (!(e instanceof ErroDeUsuario)) console.error('Erro ao salvar a imagem do Pedir estoque:', e);
			return mostrar(i, telaVisual(i.guild, id, `${icone('aviso')} Não consegui usar a imagem: ${explicarErro(e)}.`));
		}
	}
}

function telaApagar(guild: Guild, id: string): Painel {
	const c = lerConfig(guild.id);
	const p = acharPainel(c, id);
	if (!p) return painelEstoque(guild, SUMIU());
	const canal = p.mensagem ? canalDeTexto(guild, p.mensagem.canalId) : undefined;
	return painel(
		container(
			[
				texto(
					[
						`### ${icone('lixeira')} Apagar o painel ${numeroDoPainel(c, id)}?`,
						`**${nomeDoPainel(guild, p)}**${canal ? `\nA mensagem dele em ${canal} também é apagada.` : ''}`,
						'-# Os pedidos que já chegaram continuam no canal de logs, e o botão Notificar reestoque deles continua funcionando.',
					].join('\n'),
				),
			],
			VERMELHO,
		),
		linha(
			botao(`${ID_EST.abrir}:${id}`, 'Cancelar', { emoji: icone('voltar') }),
			botao(`${ID_EST.confirmarApagar}:${id}`, 'Apagar painel', { estilo: ButtonStyle.Danger, emoji: icone('lixeira') }),
		),
	);
}

function menuDeCanal(guild: Guild, atual: string | null | undefined, dica: string) {
	const menu = new ChannelSelectMenuBuilder().setCustomId('canal').setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder(dica).setRequired(true);
	if (canalDeTexto(guild, atual ?? null)) menu.setDefaultChannels(atual!);
	return menu;
}

const modalLogs = (guild: Guild, p: PainelDePedidos) =>
	new ModalBuilder()
		.setCustomId(`${MODAL_EST.logs}:${p.id}`)
		.setTitle('Canal de logs')
		.addTextDisplayComponents(
			texto('Cada pedido chega nesse canal com o cliente, o produto e um botão para avisar o cliente na DM quando o produto voltar ao estoque.\n-# Deixe esse canal visível só para a equipe.'),
		)
		.addLabelComponents(rotulo('Canal').setChannelSelectMenuComponent(menuDeCanal(guild, p.canalLogs, 'Escolha o canal de logs')));

const modalEnviar = (guild: Guild, p: PainelDePedidos) =>
	new ModalBuilder()
		.setCustomId(`${MODAL_EST.enviar}:${p.id}`)
		.setTitle('Enviar mensagem de pedidos')
		.addTextDisplayComponents(texto(`Envio nesse canal a mensagem com o botão **${comoAparece(guild, p, p.textos.botao, 40)}**. Quem vê o canal consegue pedir.`))
		.addLabelComponents(rotulo('Canal').setChannelSelectMenuComponent(menuDeCanal(guild, p.mensagem?.canalId, 'Escolha onde a mensagem vai ficar')));

/** Os valores de um formulário de edição, pelo id de cada campo. */
type Valores = Record<string, string>;
/** O que alguém escreveu num formulário com erro (para preencher de novo): por pessoa, painel e parte. */
const tentativas = new Map<string, Valores>();

interface CampoDeTexto {
	id: string;
	titulo: string;
	descricao?: string;
	longo?: boolean;
	max: number;
	obrigatorio?: boolean;
	dica?: string;
}

const P = PADRAO_TEXTOS_PEDIDO;
const F = PADRAO_FORMULARIO;
/** Os campos de texto do formulário de cada parte. */
const CAMPOS: Record<Parte, CampoDeTexto[]> = {
	topo: [
		{ id: 'titulo', titulo: 'Título', descricao: 'Vazio = sem título.', max: 80, dica: P.titulo },
		{ id: 'descricao', titulo: 'Descrição', descricao: 'Aparece logo abaixo do título.', longo: true, max: 400, dica: P.descricao },
		{ id: 'botao', titulo: 'Texto do botão', max: 40, obrigatorio: true, dica: P.botao },
		{
			id: 'cooldown',
			titulo: 'Espera entre pedidos (minutos)',
			descricao: `Tempo para a mesma pessoa pedir de novo nesse painel. 0 = sem espera; no máximo ${MAX_COOLDOWN}.`,
			max: 5,
			obrigatorio: true,
		},
		{ id: 'cor', titulo: 'Cor da barra (opcional)', descricao: 'Em hexadecimal, como #FFFFFF. Vazio = sem cor.', max: 7 },
	],
	secoes: [
		{ id: 'comoTitulo', titulo: 'Como funciona? (título)', descricao: 'Título e texto vazios = a seção some.', max: 80, dica: P.comoTitulo },
		{ id: 'comoTexto', titulo: 'Como funciona? (texto)', longo: true, max: 500, dica: 'Clique no botão abaixo e preencha o formulário...' },
		{ id: 'incluirTitulo', titulo: 'O que incluir (título)', descricao: 'Título e itens vazios = a seção some.', max: 80, dica: P.incluirTitulo },
		{ id: 'incluirLista', titulo: 'O que incluir (itens)', descricao: 'Um item por linha (até 15). Cada um ganha uma setinha.', longo: true, max: 500, dica: 'Nome claro do produto' },
	],
	atencao: [
		{ id: 'atencaoTitulo', titulo: 'Atenção (título)', descricao: 'Título e texto vazios = a seção some.', max: 80, dica: P.atencaoTitulo },
		{
			id: 'atencaoTexto',
			titulo: 'Atenção (texto)',
			descricao: 'Linhas com {espera} somem quando não há espera entre pedidos.',
			longo: true,
			max: 500,
			dica: 'Há um cooldown de **{espera}** entre solicitações.',
		},
		{ id: 'prontoTitulo', titulo: 'Pronto para solicitar? (título)', descricao: 'Fica do lado do botão.', max: 80, dica: P.prontoTitulo },
		{ id: 'prontoTexto', titulo: 'Pronto para solicitar? (texto)', longo: true, max: 200, dica: P.prontoTexto },
		{ id: 'rodape', titulo: 'Rodapé', descricao: '{bot}, {servidor} e {data} viram os valores. Vazio = sem rodapé.', max: 150, dica: P.rodape },
	],
	form: [
		{ id: 'titulo', titulo: 'Título do formulário', descricao: 'Aparece no topo do formulário.', max: 45, obrigatorio: true, dica: F.titulo },
		{ id: 'produtoRotulo', titulo: 'Nome do produto: título do campo', descricao: 'Esse campo é sempre obrigatório.', max: 45, obrigatorio: true, dica: F.produto.rotulo },
		{ id: 'produtoDica', titulo: 'Nome do produto: exemplo no campo', descricao: 'O texto cinza que aparece com o campo vazio.', max: 100, dica: F.produto.dica },
		{ id: 'descricaoRotulo', titulo: 'Descrição: título do campo', max: 45, obrigatorio: true, dica: F.descricao.rotulo },
		{ id: 'descricaoDica', titulo: 'Descrição: exemplo no campo', max: 100, dica: F.descricao.dica },
	],
	campos: [
		{ id: 'linkRotulo', titulo: 'Link: título do campo', max: 45, obrigatorio: true, dica: F.link.rotulo },
		{ id: 'linkDica', titulo: 'Link: exemplo no campo', descricao: 'O texto cinza que aparece com o campo vazio.', max: 100, dica: F.link.dica },
	],
};

const TITULOS_DAS_PARTES: Record<Parte, string> = {
	topo: 'Topo e botão',
	secoes: 'Como funciona? e O que incluir',
	atencao: 'Atenção, Pronto e rodapé',
	form: 'Formulário: título e campos',
	campos: 'Formulário: link e obrigatórios',
};

/** O que cada parte tem agora (vem preenchido no formulário). */
function valoresDaParte(p: PainelDePedidos, parte: Parte): Valores {
	const t = p.textos;
	const f = p.formulario;
	switch (parte) {
		case 'topo':
			return { titulo: t.titulo, descricao: t.descricao, botao: t.botao, cooldown: String(p.cooldown), cor: p.cor === null ? '' : corHex(p.cor) };
		case 'secoes':
			return { comoTitulo: t.comoTitulo, comoTexto: t.comoTexto, incluirTitulo: t.incluirTitulo, incluirLista: t.incluirLista };
		case 'atencao':
			return { atencaoTitulo: t.atencaoTitulo, atencaoTexto: t.atencaoTexto, prontoTitulo: t.prontoTitulo, prontoTexto: t.prontoTexto, rodape: t.rodape };
		case 'form':
			return { titulo: f.titulo, produtoRotulo: f.produto.rotulo, produtoDica: f.produto.dica, descricaoRotulo: f.descricao.rotulo, descricaoDica: f.descricao.dica };
		case 'campos':
			return { linkRotulo: f.link.rotulo, linkDica: f.link.dica, descricaoModo: f.descricao.modo, linkModo: f.link.modo };
	}
}

const menuDeModo = (id: string, atual: ModoDoCampo) =>
	new StringSelectMenuBuilder()
		.setCustomId(id)
		.setRequired(true)
		.addOptions((Object.keys(MODOS) as ModoDoCampo[]).map((m) => opcao(m, MODOS[m].nome, { descricao: MODOS[m].explicacao, padrao: m === atual })));

function modalDaParte(p: PainelDePedidos, parte: Parte, t?: Valores) {
	const v = t ?? valoresDaParte(p, parte);
	const modal = new ModalBuilder()
		.setCustomId(`${MODAL_EST.parte}:${p.id}:${parte}`)
		.setTitle(TITULOS_DAS_PARTES[parte])
		.addLabelComponents(
			...CAMPOS[parte].map((x) =>
				rotulo(x.titulo, x.descricao).setTextInputComponent(campo(x.id, { longo: x.longo, max: x.max, obrigatorio: x.obrigatorio, dica: x.dica, valor: v[x.id] })),
			),
		);
	if (parte === 'campos') {
		modal.addLabelComponents(
			rotulo('Campo da descrição', 'Opcional, obrigatório ou escondido.').setStringSelectMenuComponent(
				menuDeModo('descricaoModo', ehModo(v.descricaoModo) ? v.descricaoModo : p.formulario.descricao.modo),
			),
			rotulo('Campo do link', 'Opcional, obrigatório ou escondido.').setStringSelectMenuComponent(menuDeModo('linkModo', ehModo(v.linkModo) ? v.linkModo : p.formulario.link.modo)),
		);
	}
	return modal;
}

/** Atualiza a mensagem que já está no canal. Devolve null (não há mensagem), "ok", "apagada" ou o erro. */
async function atualizarMensagemNoCanal(guild: Guild, p: PainelDePedidos): Promise<string | null> {
	const enviada = p.mensagem;
	if (!enviada) return null;
	const esquecer = () => {
		const c = lerConfig(guild.id);
		const atual = acharPainel(c, p.id);
		if (atual?.mensagem?.mensagemId === enviada.mensagemId) {
			atual.mensagem = null;
			salvarConfig(guild.id, c);
		}
		return 'apagada';
	};
	const canal = canalDeTexto(guild, enviada.canalId);
	if (!canal) return esquecer();
	try {
		// attachments: [] tira as imagens antigas; as de agora vão de novo em files
		await canal.messages.edit(enviada.mensagemId, { ...mensagemDePedidos(guild, p, enviada.enviadaEm), attachments: [] });
		return 'ok';
	} catch (e) {
		if (e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage) return esquecer();
		return explicarErro(e);
	}
}

/** Os ícones mudaram de cor (Tema da loja): atualiza as mensagens de pedidos que estão nos canais. Devolve quantas. */
export async function atualizarMensagensDePedidos(guild: Guild): Promise<number> {
	let feitas = 0;
	for (const p of lerConfig(guild.id).paineis) {
		if ((await atualizarMensagemNoCanal(guild, p)) === 'ok') feitas++;
	}
	return feitas;
}

/** Uma vez só, depois da atualização: as mensagens que estão nos canais ganham o modelo novo (texto, imagem, linha e botão). */
export async function atualizarModeloDosPedidos(guild: Guild): Promise<number> {
	let feitas = 0;
	for (const p of lerConfig(guild.id).paineis) {
		if (!p.mensagem?.refazer) continue;
		const r = await atualizarMensagemNoCanal(guild, p);
		if (r === 'ok') {
			feitas++;
			mudarPainel(guild.id, p.id, (x) => {
				if (x.mensagem) delete x.mensagem.refazer;
			});
			// Se o Discord falhou agora, tento de novo na próxima vez que ligar
		} else if (r !== 'apagada') console.warn(`Não consegui atualizar a mensagem de pedidos de "${guild.name}": ${r}`);
	}
	return feitas;
}

/**
 * Depois de restaurar um backup: manda de novo as mensagens de pedidos que não existem mais (no
 * servidor novo, os canais são outros). Devolve quantas foram enviadas.
 */
export async function reenviarMensagensDePedidos(guild: Guild): Promise<number> {
	let enviadas = 0;
	for (const p of lerConfig(guild.id).paineis) {
		const m = p.mensagem;
		if (!m) continue;
		const canal = canalDeTexto(guild, m.canalId);
		if (canal && (await mensagemExiste(canal, m.mensagemId))) continue;
		let nova: PainelDePedidos['mensagem'] = null;
		if (canal) {
			try {
				const msg = await canal.send(mensagemDePedidos(guild, p, m.enviadaEm));
				nova = { canalId: canal.id, mensagemId: msg.id, enviadaEm: m.enviadaEm };
				enviadas++;
			} catch (e) {
				console.warn(`Não consegui mandar de novo a mensagem de pedidos em #${canal.name}:`, explicarErro(e));
			}
		}
		mudarPainel(guild.id, p.id, (x) => {
			x.mensagem = nova;
		});
	}
	return enviadas;
}

const textoDaAtualizacao = (r: string | null) =>
	r === null
		? ''
		: r === 'ok'
			? ' A mensagem no canal também foi atualizada.'
			: r === 'apagada'
				? ' A mensagem que estava no canal foi apagada: envie de novo.'
				: ` Não consegui atualizar a mensagem no canal: ${r}.`;

async function tratarPainel(i: Componente) {
	// "est:<ação>[:<painel>[:<parte>]]"
	const [, nome = '', id = '', extra = ''] = i.customId.split(':');
	const acao = `est:${nome}`;
	if (acao === ID_EST.inicio) return mostrar(i, painelEstoque(i.guild));
	if (acao === ID_EST.criar) {
		const c = lerConfig(i.guildId);
		if (c.paineis.length >= MAX_PAINEIS) return mostrar(i, painelEstoque(i.guild, `${icone('aviso')} Dá para ter até ${MAX_PAINEIS} painéis: apague um para criar outro.`));
		// O canal de logs de um painel que já existe vem escolhido (dá para trocar)
		const logs = c.paineis.find((x) => canalDeTexto(i.guild, x.canalLogs))?.canalLogs ?? null;
		const novo = painelPadrao(novoIdDePainel(c), logs);
		c.paineis.push(novo);
		salvarConfig(i.guildId, c);
		console.log(`Painel de pedir estoque ${c.paineis.length} criado em "${i.guild.name}" por ${i.user.tag}.`);
		const passos = logs ? `Os pedidos dele chegam em <#${logs}> (dá para trocar). Mude os textos em **Personalizar** e toque em **Enviar mensagem**.` : 'Escolha o **canal de logs**, mude os textos em **Personalizar** e toque em **Enviar mensagem**.';
		return mostrar(i, telaDoPainel(i.guild, novo.id, `${icone('sucesso')} Painel ${c.paineis.length} criado! ${passos}`));
	}

	const c = lerConfig(i.guildId);
	const p = id ? acharPainel(c, id) : undefined;
	// Um painel apagado, ou um botão de antes dos painéis (sem o id)
	if (!p) return mostrar(i, painelEstoque(i.guild, id ? SUMIU() : PAINEL_MUDOU()));

	switch (acao) {
		case ID_EST.abrir:
			return mostrar(i, telaDoPainel(i.guild, id));
		case ID_EST.personalizar:
			return mostrar(i, telaPersonalizar(i.guild, id));
		case ID_EST.previa:
			return mostrar(i, telaPrevia(i.guild, id));
		case ID_EST.visual:
			return mostrar(i, telaVisual(i.guild, id));
		case ID_EST.livre:
		case ID_EST.links: {
			if (!i.isButton()) return;
			const chave = `${i.guildId}:${i.user.id}:${id}:${acao === ID_EST.livre ? MODAL_EST.livre : MODAL_EST.links}`;
			const escrito = tentativas.get(chave)?.escrito;
			tentativas.delete(chave);
			return i.showModal(acao === ID_EST.livre ? modalLivre(p, escrito) : modalLinks(p, escrito));
		}
		case ID_EST.imagem:
			if (!i.isButton() || !ehQualImagem(extra)) return;
			return i.showModal(modalImagem(p, extra));
		case ID_EST.icone: {
			if (!i.isStringSelectMenu() || !ehIconeDoPedido(i.values[0])) return;
			return i.showModal(modalIcone(p, i.values[0]));
		}
		case ID_EST.corDoBotao: {
			const cor = i.isStringSelectMenu() ? i.values[0] : '';
			if (!ehCorDoBotao(cor)) return;
			return aplicarVisual(i, id, `Botão ${CORES_DO_BOTAO[cor].nome.toLowerCase()}.`, (x) => (x.visual.corDoBotao = cor));
		}
		case ID_EST.estilo: {
			if (!i.isStringSelectMenu()) return;
			const ligados = new Set(i.values);
			return aplicarVisual(i, id, 'Estilo salvo.', (x) => {
				for (const k of Object.keys(OPCOES_DO_ESTILO) as OpcaoDoEstilo[]) x.visual[k] = ligados.has(k);
			});
		}
		case ID_EST.apagar:
			return mostrar(i, telaApagar(i.guild, id));
		case ID_EST.logs:
			if (!i.isButton()) return;
			return i.showModal(modalLogs(i.guild, p));
		case ID_EST.enviar:
			if (!i.isButton()) return;
			if (!canalDeTexto(i.guild, p.canalLogs)) return mostrar(i, telaDoPainel(i.guild, id, `${icone('aviso')} Escolha o **canal de logs** antes: é para lá que os pedidos vão.`));
			return i.showModal(modalEnviar(i.guild, p));
		case ID_EST.editar: {
			if (!i.isButton() || !ehParte(extra)) return;
			const chave = `${i.guildId}:${i.user.id}:${id}:${extra}`;
			const t = tentativas.get(chave);
			tentativas.delete(chave);
			return i.showModal(modalDaParte(p, extra, t));
		}
		case ID_EST.testar:
			if (!i.isButton()) return;
			return i.showModal(modalPedido(p, undefined, `${MODAL_EST.teste}:${id}`));
		case ID_EST.padrao:
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('repetir'),
					titulo: 'Voltar ao padrão?',
					linhas: [
						`Os textos, o visual, o formulário e a cor que você escolheu para esse painel são apagados${p.mensagem ? ', e a mensagem no canal muda na hora' : ''}.`,
						'-# O canal, os pedidos e a espera entre um pedido e outro continuam.',
					],
					sim: { id: `${ID_EST.padraoSim}:${id}`, rotulo: 'Restaurar padrão' },
					nao: { id: `${ID_EST.personalizar}:${id}` },
					emojiVoltar: icone('voltar'),
				}),
			);
		case ID_EST.padraoSim: {
			p.textos = { ...PADRAO_TEXTOS_PEDIDO };
			p.formulario = structuredClone(PADRAO_FORMULARIO) as FormularioDoPedido;
			p.cor = PADRAO_COR;
			p.visual = visualPadrao();
			salvarConfig(i.guildId, c);
			console.log(`Textos do painel de estoque ${numeroDoPainel(c, id)} de "${i.guild.name}" voltaram ao padrão (por ${i.user.tag}).`);
			if (p.mensagem) await i.deferUpdate();
			const r = await atualizarMensagemNoCanal(i.guild, p);
			return mostrar(i, telaPersonalizar(i.guild, id, `${icone('repetir')} Os textos, o visual, o formulário e a cor voltaram ao padrão (a espera entre pedidos continua a mesma).${textoDaAtualizacao(r)}`));
		}
		case ID_EST.confirmarApagar: {
			await i.deferUpdate();
			let problema = '';
			if (p.mensagem) {
				const canal = canalDeTexto(i.guild, p.mensagem.canalId);
				try {
					await canal?.messages.delete(p.mensagem.mensagemId);
				} catch (e) {
					if (!(e instanceof DiscordAPIError && e.code === RESTJSONErrorCodes.UnknownMessage)) {
						problema = ` Não consegui apagar a mensagem dele em ${canal} (${explicarErro(e)}): apague à mão, o botão dela não funciona mais.`;
					}
				}
			}
			const atual = lerConfig(i.guildId);
			const numero = numeroDoPainel(atual, id);
			atual.paineis = atual.paineis.filter((x) => x.id !== id);
			salvarConfig(i.guildId, atual);
			console.log(`Painel de pedir estoque ${numero} apagado em "${i.guild.name}" por ${i.user.tag}.`);
			return mostrar(i, painelEstoque(i.guild, `${icone('lixeira')} Painel ${numero} apagado.${problema}`));
		}
	}
}

/** Lê um campo de texto que pode não estar no formulário (aí vem vazio). */
function valorDoCampo(i: ModalSubmitInteraction, id: string): string {
	try {
		return i.fields.getTextInputValue(id) ?? '';
	} catch {
		return '';
	}
}

function valorDaLista(i: ModalSubmitInteraction, id: string): string {
	try {
		return i.fields.getStringSelectValues(id)[0] ?? '';
	} catch {
		return '';
	}
}

const umaLinha = (v: string) => v.replace(/\s+/g, ' ').trim();
/** Texto de várias linhas: sem espaços no fim das linhas e sem linhas em branco demais. */
const variasLinhas = (v: string) =>
	v
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();

/** Aplica uma parte dos textos no painel. Devolve o problema (e nada muda) ou null. */
function aplicarParte(p: PainelDePedidos, parte: Parte, v: Valores): string | null {
	const t = p.textos;
	const f = p.formulario;
	switch (parte) {
		case 'topo': {
			const cooldown = lerInteiro(v.cooldown, 0, MAX_COOLDOWN);
			const cor = v.cor.trim() ? lerCorHex(v.cor) : null;
			if (!umaLinha(v.botao)) return 'escreva o texto do botão';
			if (cooldown === null) return `a espera precisa ser um número de 0 a ${MAX_COOLDOWN} minutos`;
			if (v.cor.trim() && cor === null) return 'a cor precisa ser um código como #FFFFFF';
			Object.assign(t, { titulo: umaLinha(v.titulo), descricao: variasLinhas(v.descricao), botao: umaLinha(v.botao) });
			p.cooldown = cooldown;
			// Uma cor escolhida à mão vale mais que a da imagem
			if (cor !== p.cor) p.visual.corDaImagem = false;
			p.cor = cor;
			return null;
		}
		case 'secoes':
			Object.assign(t, { comoTitulo: umaLinha(v.comoTitulo), comoTexto: variasLinhas(v.comoTexto), incluirTitulo: umaLinha(v.incluirTitulo), incluirLista: variasLinhas(v.incluirLista) });
			return null;
		case 'atencao':
			Object.assign(t, {
				atencaoTitulo: umaLinha(v.atencaoTitulo),
				atencaoTexto: variasLinhas(v.atencaoTexto),
				prontoTitulo: umaLinha(v.prontoTitulo),
				prontoTexto: variasLinhas(v.prontoTexto),
				rodape: umaLinha(v.rodape),
			});
			return null;
		case 'form': {
			const titulo = umaLinha(v.titulo);
			const produto = umaLinha(v.produtoRotulo);
			const descricao = umaLinha(v.descricaoRotulo);
			if (!titulo) return 'escreva o título do formulário';
			if (!produto || !descricao) return 'escreva o título de cada campo';
			f.titulo = titulo;
			f.produto = { rotulo: produto, dica: umaLinha(v.produtoDica) };
			f.descricao = { ...f.descricao, rotulo: descricao, dica: umaLinha(v.descricaoDica) };
			return null;
		}
		case 'campos': {
			const link = umaLinha(v.linkRotulo);
			if (!link) return 'escreva o título do campo do link';
			if (!ehModo(v.descricaoModo) || !ehModo(v.linkModo)) return 'escolha como fica cada campo';
			f.link = { rotulo: link, dica: umaLinha(v.linkDica), modo: v.linkModo };
			f.descricao = { ...f.descricao, modo: v.descricaoModo };
			return null;
		}
	}
}

/** Guarda o canal onde chegam os pedidos de um painel. */
export function definirCanalDosPedidos(guild: Guild, painelId: string, canalId: string): string {
	if (!mudarPainel(guild.id, painelId, (p) => (p.canalLogs = canalId))) return SUMIU();
	return avisoDoCanal(guild, canalId) ?? `${icone('sucesso')} Os pedidos desse painel vão chegar em <#${canalId}>.`;
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	// "est:m:<formulário>:<painel>[:<parte>]"
	const [, , nome = '', id = '', extra = ''] = i.customId.split(':');
	const qual = `est:m:${nome}`;
	const c = lerConfig(i.guildId);
	const p = id ? acharPainel(c, id) : undefined;
	if (!p) return mostrar(i, painelEstoque(i.guild, id ? SUMIU() : PAINEL_MUDOU()));

	if (qual === MODAL_EST.teste) {
		return mostrar(i, telaPersonalizar(i.guild, id, `${icone('teste')} Era só um teste: nenhum pedido foi enviado. É assim que o cliente vê o formulário.`));
	}

	if (qual === MODAL_EST.livre || qual === MODAL_EST.links || qual === MODAL_EST.icone || qual === MODAL_EST.imagem) return tratarModalDoVisual(i, qual, p, extra);

	if (qual === MODAL_EST.logs) {
		const canal = canalDeTexto(i.guild, i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null);
		if (!canal) return mostrar(i, telaDoPainel(i.guild, id, `${icone('info')} Nada mudou.`));
		return mostrar(i, telaDoPainel(i.guild, id, definirCanalDosPedidos(i.guild, id, canal.id)));
	}

	if (qual === MODAL_EST.enviar) {
		const canal = canalDeTexto(i.guild, i.fields.getSelectedChannels('canal', false, TIPOS_DE_CANAL)?.first()?.id ?? null);
		if (!canal) return mostrar(i, telaDoPainel(i.guild, id, `${icone('info')} Nada foi enviado.`));
		if (!canalDeTexto(i.guild, p.canalLogs)) return mostrar(i, telaDoPainel(i.guild, id, `${icone('aviso')} Escolha o **canal de logs** antes: é para lá que os pedidos vão.`));
		const falta = avisoDoCanal(i.guild, canal.id);
		if (falta) return mostrar(i, telaDoPainel(i.guild, id, falta));
		await i.deferUpdate();
		try {
			const enviadaEm = Date.now();
			const msg = await canal.send(mensagemDePedidos(i.guild, p, enviadaEm));
			const atual = lerConfig(i.guildId);
			const doPainel = acharPainel(atual, id);
			if (doPainel) {
				doPainel.mensagem = { canalId: canal.id, mensagemId: msg.id, enviadaEm };
				salvarConfig(i.guildId, atual);
			}
			console.log(`Mensagem de pedidos de estoque (painel ${numeroDoPainel(atual, id)}) enviada em #${canal.name} ("${i.guild.name}") por ${i.user.tag}.`);
			return mostrar(i, telaDoPainel(i.guild, id, `${icone('sucesso')} Mensagem enviada em ${canal}.`));
		} catch (e) {
			return mostrar(i, telaDoPainel(i.guild, id, `${icone('aviso')} Não consegui enviar: ${explicarErro(e)}.`));
		}
	}

	if (qual === MODAL_EST.parte && ehParte(extra)) {
		const valores: Valores = {};
		for (const x of CAMPOS[extra]) valores[x.id] = valorDoCampo(i, x.id);
		if (extra === 'campos') {
			valores.descricaoModo = valorDaLista(i, 'descricaoModo');
			valores.linkModo = valorDaLista(i, 'linkModo');
		}
		const problema = aplicarParte(p, extra, valores) ?? (DA_MENSAGEM.includes(extra) ? problemaDaMensagem(i.guild, p) : null);
		if (problema) {
			if (tentativas.size > 1000) tentativas.clear();
			tentativas.set(`${i.guildId}:${i.user.id}:${id}:${extra}`, valores);
			return mostrar(i, telaPersonalizar(i.guild, id, `${icone('aviso')} Nada mudou: ${problema}. Toque em **Editar** de novo: o que você escreveu foi guardado.`));
		}
		salvarConfig(i.guildId, c);
		console.log(`Textos do painel de estoque ${numeroDoPainel(c, id)} de "${i.guild.name}" mudaram (${TITULOS_DAS_PARTES[extra]}, por ${i.user.tag}).`);
		if (!DA_MENSAGEM.includes(extra)) {
			return mostrar(i, telaPersonalizar(i.guild, id, `${icone('sucesso')} Formulário salvo. Toque em **Testar formulário** para ver como ficou.`));
		}
		await i.deferUpdate();
		const r = await atualizarMensagemNoCanal(i.guild, p);
		return mostrar(i, telaPersonalizar(i.guild, id, `${icone('sucesso')} Textos salvos.${textoDaAtualizacao(r)}`));
	}
}

// ---------- Mensagem de pedidos (qualquer pessoa) ----------

interface ValoresPedido {
	produto: string;
	descricao: string;
	link: string;
}

/** O que o cliente escreveu quando o pedido não foi (para preencher de novo): por pessoa e painel. */
const tentativasPedido = new Map<string, ValoresPedido>();
/** Pedidos sendo enviados agora (evita pedido duplicado com dois cliques rápidos). */
const enviando = new Set<string>();

function guardarTentativa(chave: string, valores: ValoresPedido) {
	if (tentativasPedido.size > 1000) tentativasPedido.clear();
	tentativasPedido.set(chave, valores);
}

/** O painel de um botão ou formulário do cliente ("…:<painel>"); os de antes dos painéis são do primeiro. */
function painelDoId(customId: string): string {
	const partes = customId.split(':');
	const id = customId.startsWith(`${ID_PUBLICO_ESTOQUE.formulario}`) ? partes[3] : partes[2];
	return id || PRIMEIRO_PAINEL;
}

/** O formulário do cliente, com os textos do painel. `customId`: outro id (o teste da equipe). */
function modalPedido(p: PainelDePedidos, t?: ValoresPedido, customId = `${ID_PUBLICO_ESTOQUE.formulario}:${p.id}`) {
	const f = p.formulario;
	// O Discord recusa títulos com mais de 45 letras
	const titulo = (valor: string, padrao: string) => umaLinha(valor).slice(0, 45) || padrao;
	const dica = (valor: string) => umaLinha(valor).slice(0, 100) || undefined;
	const modal = new ModalBuilder()
		.setCustomId(customId)
		.setTitle(titulo(f.titulo, PADRAO_FORMULARIO.titulo))
		.addLabelComponents(
			rotulo(titulo(f.produto.rotulo, PADRAO_FORMULARIO.produto.rotulo)).setTextInputComponent(
				campo('produto', { dica: dica(f.produto.dica), max: 100, obrigatorio: true, valor: t?.produto }),
			),
		);
	if (f.descricao.modo !== 'escondido') {
		modal.addLabelComponents(
			rotulo(titulo(f.descricao.rotulo, PADRAO_FORMULARIO.descricao.rotulo)).setTextInputComponent(
				campo('descricao', { longo: true, dica: dica(f.descricao.dica), max: 1000, obrigatorio: f.descricao.modo === 'obrigatorio', valor: t?.descricao }),
			),
		);
	}
	if (f.link.modo !== 'escondido') {
		modal.addLabelComponents(
			rotulo(titulo(f.link.rotulo, PADRAO_FORMULARIO.link.rotulo)).setTextInputComponent(
				campo('link', { dica: dica(f.link.dica), max: 500, obrigatorio: f.link.modo === 'obrigatorio', valor: t?.link }),
			),
		);
	}
	return modal;
}

/** Aceita "site.com/produto" (vira https://) e só endereços com domínio de verdade. */
export function lerLinkDoCliente(valor: string): string | null {
	const t = valor.trim();
	if (!t || /\s/.test(t)) return null;
	const url = lerLink(/^[a-z][a-z\d+.-]*:\/\//i.test(t) ? t : `https://${t}`);
	if (!url || !url.hostname.includes('.') || url.hostname.endsWith('.')) return null;
	// Os botões de link do Discord aceitam até 512 caracteres
	return url.href.length <= 512 ? url.href : null;
}

const fechado = () =>
	painel(container([texto(`${icone('aviso')} **Os pedidos de estoque não estão funcionando agora.**\n-# Avise a equipe do servidor.`)], VERMELHO));

/** Por que a pessoa não pode pedir agora (painel apagado, sem canal de logs ou a espera entre pedidos). */
function bloqueioDoPedido(guild: Guild, p: PainelDePedidos | undefined, userId: string): Painel | null {
	if (!p || !canalDeTexto(guild, p.canalLogs) || avisoDoCanal(guild, p.canalLogs)) return fechado();
	const fim = liberadoEm(guild.id, userId, p.cooldown, p.id);
	if (fim) {
		return painel(container([texto(`${icone('ampulheta')} **Você fez um pedido há pouco.**\nVocê pode pedir de novo <t:${segundos(fim)}:R>.`)], AMARELO));
	}
	return null;
}

const painelCorrigir = (erro: string, painelId: string) =>
	painel(
		container(
			[
				texto(`${icone('aviso')} **Seu pedido não foi enviado.**\n${erro}\n-# O que você escreveu foi guardado: toque em **Corrigir pedido**.`),
				linha(botao(`${ID_PUBLICO_ESTOQUE.corrigir}:${painelId}`, 'Corrigir pedido', { estilo: ButtonStyle.Primary, emoji: icone('editar') })),
			],
			VERMELHO,
		),
	);

function painelEnviado(pedido: PedidoEstoque, cooldown: number): Painel {
	const proximo = cooldown ? ` Você pode fazer outro pedido <t:${segundos(pedido.criadoEm + cooldown * 60_000)}:R>.` : '';
	return painel(
		container(
			[
				texto(
					[
						`### ${icone('sucesso')} Pedido enviado!`,
						`A equipe vai avaliar **${textoDoCliente(pedido.produto)}**. Quando ele chegar ao estoque, você recebe um aviso na sua DM.`,
						`-# Deixe sua DM aberta para receber o aviso.${proximo}`,
					].join('\n'),
				),
			],
			VERDE,
		),
	);
}

/**
 * Responde só para quem clicou. Se o clique veio de uma resposta que só a pessoa vê (o "Corrigir
 * pedido"), troca essa resposta em vez de mandar outra.
 */
async function responderCliente(i: ButtonInteraction<'cached'> | ModalSubmitInteraction<'cached'>, p: Painel) {
	if (i.deferred || i.replied) return i.editReply({ ...p, flags: FLAGS_PAINEL });
	if (i.isButton() && i.message.flags.has(MessageFlags.Ephemeral)) return i.update({ ...p, flags: FLAGS_PAINEL });
	if (i.isModalSubmit() && i.isFromMessage() && i.message.flags.has(MessageFlags.Ephemeral)) return i.update({ ...p, flags: FLAGS_PAINEL });
	return i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
}

/** Com mais de um painel, o pedido no canal de logs mostra por qual painel ele veio. */
function origemDoPedido(guild: Guild, painelId: string): string | undefined {
	const c = lerConfig(guild.id);
	const p = acharPainel(c, painelId);
	return p && c.paineis.length > 1 ? `${numeroDoPainel(c, painelId)}. ${nomeDoPainel(guild, p)}` : undefined;
}

async function tratarPublico(i: Interacao) {
	const painelId = painelDoId(i.customId);
	if (i.isModalSubmit()) {
		if (i.customId === ID_PUBLICO_ESTOQUE.formulario || i.customId.startsWith(`${ID_PUBLICO_ESTOQUE.formulario}:`)) await receberPedido(i, painelId);
		return;
	}
	if (!i.isButton()) return;
	const [, nome] = i.customId.split(':');
	if (`estoque:${nome}` !== ID_PUBLICO_ESTOQUE.solicitar && `estoque:${nome}` !== ID_PUBLICO_ESTOQUE.corrigir) return;
	const p = acharPainel(lerConfig(i.guildId), painelId);
	const bloqueio = bloqueioDoPedido(i.guild, p, i.user.id);
	if (bloqueio || !p) return responderCliente(i, bloqueio ?? fechado());
	return i.showModal(modalPedido(p, tentativasPedido.get(`${i.guildId}:${i.user.id}:${painelId}`)));
}

async function receberPedido(i: ModalSubmitInteraction<'cached'>, painelId: string) {
	const chave = `${i.guildId}:${i.user.id}:${painelId}`;
	const p = acharPainel(lerConfig(i.guildId), painelId);
	const f = p?.formulario ?? PADRAO_FORMULARIO;
	// Um campo que a equipe escondeu depois que o cliente abriu o formulário não conta
	const valores: ValoresPedido = {
		produto: umaLinha(valorDoCampo(i, 'produto')),
		descricao: f.descricao.modo === 'escondido' ? '' : variasLinhas(valorDoCampo(i, 'descricao')),
		link: f.link.modo === 'escondido' ? '' : valorDoCampo(i, 'link').trim(),
	};
	const bloqueio = bloqueioDoPedido(i.guild, p, i.user.id);
	if (bloqueio || !p) {
		guardarTentativa(chave, valores);
		return responderCliente(i, bloqueio ?? fechado());
	}
	const link = valores.link ? lerLinkDoCliente(valores.link) : null;
	const falta = (rotulo_: string) => `Preencha o campo **${trecho(rotulo_, 45)}**.`;
	const erro = !valores.produto
		? falta(f.produto.rotulo)
		: f.descricao.modo === 'obrigatorio' && !valores.descricao
			? falta(f.descricao.rotulo)
			: f.link.modo === 'obrigatorio' && !valores.link
				? falta(f.link.rotulo)
				: valores.link && !link
					? `O link não parece um endereço válido. Use algo como https://site.com/produto${f.link.modo === 'obrigatorio' ? '' : ' ou deixe o campo vazio'}.`
					: null;
	if (erro) {
		guardarTentativa(chave, valores);
		return responderCliente(i, painelCorrigir(erro, painelId));
	}
	const chaveEnvio = `${i.guildId}:${i.user.id}`;
	if (enviando.has(chaveEnvio)) return responderCliente(i, painel(container([texto(`${icone('ampulheta')} Seu pedido ainda está sendo enviado.`)])));

	enviando.add(chaveEnvio);
	try {
		await responderCliente(i, painel(container([texto(`${icone('ampulheta')} Enviando seu pedido para a equipe...`)])));
		const canal = canalDeTexto(i.guild, p.canalLogs)!;
		const pedido: PedidoEstoque = {
			id: novoIdDePedido(i.guildId),
			userId: i.user.id,
			usuario: i.user.username,
			produto: valores.produto,
			descricao: valores.descricao,
			link,
			criadoEm: Date.now(),
			logCanalId: canal.id,
			logMensagemId: null,
			avisadoEm: null,
			avisadoPor: null,
			painelId,
		};
		try {
			pedido.logMensagemId = (await canal.send(cartaoDoPedido(pedido, i.user, origemDoPedido(i.guild, painelId)))).id;
		} catch (e) {
			console.warn(`Não consegui registrar um pedido de estoque em "${i.guild.name}": ${explicarErro(e)}`);
			guardarTentativa(chave, valores);
			return i.editReply({
				...painel(
					container(
						[
							texto(`${icone('aviso')} **Não consegui enviar seu pedido para a equipe agora.**\n-# Tente de novo daqui a pouco. O que você escreveu foi guardado.`),
							linha(botao(`${ID_PUBLICO_ESTOQUE.corrigir}:${painelId}`, 'Tentar de novo', { estilo: ButtonStyle.Primary, emoji: icone('repetir') })),
						],
						VERMELHO,
					),
				),
				flags: FLAGS_PAINEL,
			});
		}
		guardarPedido(i.guildId, pedido);
		tentativasPedido.delete(chave);
		console.log(`Pedido de estoque de ${i.user.tag} em "${i.guild.name}": ${pedido.produto}`);
		return i.editReply({ ...painelEnviado(pedido, p.cooldown), flags: FLAGS_PAINEL });
	} finally {
		enviando.delete(chaveEnvio);
	}
}

// ---------- Pedido no canal de logs (equipe) ----------

interface ValoresAviso {
	recado: string;
	link: string;
}

const tentativasAviso = new Map<string, ValoresAviso>();
/** Pedidos com aviso sendo enviado agora (evita avisar o cliente duas vezes). */
const avisando = new Set<string>();

function modalAviso(p: PedidoEstoque, t?: ValoresAviso) {
	return new ModalBuilder()
		.setCustomId(`${ID_LOG_ESTOQUE.formulario}:${p.id}`)
		.setTitle('Avisar reestoque')
		.addTextDisplayComponents(
			texto(`Vou avisar **${textoDoCliente(p.usuario)}** na DM que **${textoDoCliente(p.produto)}** chegou ao estoque.\n-# Os dois campos são opcionais: dá para enviar direto.`),
		)
		.addLabelComponents(
			rotulo('Recado para o cliente (opcional)').setTextInputComponent(
				campo('recado', { longo: true, dica: 'Ex.: Já está à venda no canal da loja. Corre que é por tempo limitado!', max: 1000, valor: t?.recado }),
			),
			rotulo('Link do produto (opcional)', 'Vira um botão "Ver produto" no aviso.').setTextInputComponent(campo('link', { dica: 'https://...', max: 500, valor: t?.link })),
		);
}

const respostaDaEquipe = (conteudo: string, cor: number | null = null) => ({ ...painel(container([texto(conteudo)], cor)), flags: FLAGS_PAINEL_NOVO });

const naoSalvo = () =>
	respostaDaEquipe(`${icone('aviso')} Esse pedido não está mais salvo: ele é antigo demais (guardo os últimos 500 pedidos de cada servidor).`);
const jaAvisado = (p: PedidoEstoque) =>
	respostaDaEquipe(`${icone('check')} Esse cliente já foi avisado por <@${p.avisadoPor}> <t:${segundos(p.avisadoEm ?? Date.now())}:R>.`, VERDE);

async function tratarLog(i: Interacao) {
	// "estlog:avisar:<pedido>" (botão) e "estlog:m:avisar:<pedido>" (formulário)
	const id = i.customId.split(':').at(-1) ?? '';
	if (i.isButton() && i.customId.startsWith(`${ID_LOG_ESTOQUE.avisar}:`)) {
		const p = obterPedido(i.guildId, id);
		if (!p) return i.reply(naoSalvo());
		if (p.avisadoEm) return i.reply(jaAvisado(p));
		const chave = `${i.guildId}:${i.user.id}:${p.id}`;
		const t = tentativasAviso.get(chave);
		tentativasAviso.delete(chave);
		return i.showModal(modalAviso(p, t));
	}
	if (i.isModalSubmit() && i.customId.startsWith(`${ID_LOG_ESTOQUE.formulario}:`)) return avisarCliente(i, id);
}

async function avisarCliente(i: ModalSubmitInteraction<'cached'>, id: string) {
	const p = obterPedido(i.guildId, id);
	if (!p) return i.reply(naoSalvo());
	if (p.avisadoEm) return i.reply(jaAvisado(p));
	const valores: ValoresAviso = { recado: i.fields.getTextInputValue('recado').trim(), link: i.fields.getTextInputValue('link').trim() };
	const chave = `${i.guildId}:${i.user.id}:${p.id}`;
	const link = valores.link ? lerLinkDoCliente(valores.link) : null;
	if (valores.link && !link) {
		tentativasAviso.set(chave, valores);
		return i.reply(
			respostaDaEquipe(
				`${icone('aviso')} O link do produto não parece um endereço válido (use algo como https://site.com/produto). Toque em **Notificar reestoque** de novo: o que você escreveu foi guardado.`,
				VERMELHO,
			),
		);
	}
	if (avisando.has(p.id)) return i.reply(respostaDaEquipe(`${icone('ampulheta')} Alguém da equipe está avisando esse cliente agora.`));

	avisando.add(p.id);
	try {
		// O formulário veio do botão no log: confirma agora e edita essa mesma mensagem no fim
		if (i.isFromMessage()) await i.deferUpdate();
		else await i.deferReply({ flags: MessageFlags.Ephemeral });
		const cliente = await i.client.users.fetch(p.userId).catch(() => null);
		if (!cliente) return i.followUp(respostaDaEquipe(`${icone('aviso')} Não achei a conta desse cliente: ela pode ter sido apagada.`, VERMELHO));
		try {
			await cliente.send(avisoDeReestoque(p, i.guild, valores.recado, link));
		} catch (e) {
			tentativasAviso.set(chave, valores);
			return i.followUp(respostaDaEquipe(`${icone('aviso')} Não consegui avisar ${cliente}: ${explicarErro(e)}. Toque em **Notificar reestoque** para tentar de novo.`, VERMELHO));
		}
		const atualizado = marcarAvisado(i.guildId, p.id, i.user.id) ?? { ...p, avisadoEm: Date.now(), avisadoPor: i.user.id };
		void registrarEvento(i.guild, 'estoque.avisado', { por: i.user.id, linhas: [['Cliente', `${cliente}`], ['Produto', escrito(p.produto)], ['Pedido feito', `<t:${segundos(p.criadoEm)}:R>`]] });
		console.log(`Reestoque avisado para ${cliente.tag} em "${i.guild.name}" (${p.produto}) por ${i.user.tag}.`);
		if (i.isFromMessage()) await i.editReply(cartaoDoPedido(atualizado, cliente, origemDoPedido(i.guild, atualizado.painelId ?? PRIMEIRO_PAINEL))).catch(() => {});
		return i.followUp(respostaDaEquipe(`${icone('reestoque')} Avisei ${cliente} na DM que **${textoDoCliente(p.produto)}** chegou ao estoque.`, VERDE));
	} finally {
		avisando.delete(p.id);
	}
}

// ---------- Roteamento ----------

/** Painel ("est:"), mensagem de pedidos ("estoque:") e pedidos no canal de logs ("estlog:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	const prefixo = i.customId.split(':')[0];
	if (prefixo === 'estoque') await tratarPublico(i);
	else if (prefixo === 'estlog') await tratarLog(i);
	else if (prefixo === 'est') {
		if (i.isModalSubmit()) await tratarModal(i);
		else await tratarPainel(i);
	} else return false;
	return true;
}

/** Resumo para o painel principal. */
export function resumoEstoque(guild: Guild): string {
	const c = lerConfig(guild.id);
	if (!c.paineis.some((p) => canalDeTexto(guild, p.canalLogs))) return 'não configurado';
	const n = aguardando(guild.id);
	const pedidos = n ? `${n} ${n === 1 ? 'pedido aguardando' : 'pedidos aguardando'} reestoque` : 'nenhum pedido aguardando';
	return c.paineis.length > 1 ? `${c.paineis.length} painéis · ${pedidos}` : pedidos;
}
