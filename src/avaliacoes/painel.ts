import { ButtonStyle, ChannelSelectMenuBuilder, MessageFlags, ModalBuilder, type ButtonBuilder, type Guild, type ModalSubmitInteraction } from 'discord.js';
import { icone } from '../emojis';
import { ErroDaLoja, buscarLoja, lojaConfigurada } from '../loja/ereemby';
import {
	buscarAvaliacoes,
	buscarLojaPublica,
	conectarChavePublica,
	desconectarChavePublica,
	lojaPublicaAgora,
	origemDaChavePublica,
	pareceChaveSecreta,
	temChavePublica,
	type Avaliacao,
} from '../loja/loja-publica';
import { painelProdutos } from '../loja/painel';
import { motivoDasRegras } from '../loja/regras-do-discord';
import { ehDonoDoBot } from '../permissoes';
import {
	painelConfirmar,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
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
import { corHex, explicarErro, lerCorHex } from '../util/validacao';
import { MAX_ULTIMAS, atualizarPostadas, avaliacoesRecentes, completarAutor, contextoDasAvaliacoes, erroDaLeituraAtual, fonteDosFeedbacks, liberadosDo, ligarAvaliacoes, pendenciasDosFeedbacks, podeAnexarNoCanal, postarUltimas, apressarPendentes } from './canal';
import {
	PADRAO_BOTAO_DOS_FEEDBACKS,
	PADRAO_TEXTOS_FEEDBACKS,
	lerAvaliacoesDoServidor,
	padraoVisual,
	salvarAvaliacoesDoServidor,
	visualDe,
	type ConfigAvaliacoes,
	type TextosDosFeedbacks,
	type VisualDosFeedbacks,
} from './dados';
import { enderecoDoWebhook } from './webhook';
import { ID_AVS, MODAL_AVS } from './ids';
import { VARIAVEIS_DOS_FEEDBACKS, mensagemPronta, motivoParaFicarDeFora, passaNosFiltros, type ContextoDaAvaliacao } from './mensagem';

/** Painel dos Feedbacks do site (/painel → Produtos → Feedbacks do site). */

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));

/** As opções da nota mínima. */
export const NOTAS = [
	{ nota: 1, nome: 'Todas as notas', descricao: 'De 1 a 5 estrelas' },
	{ nota: 2, nome: '2 estrelas ou mais', descricao: 'Fora as de 1 estrela' },
	{ nota: 3, nome: '3 estrelas ou mais', descricao: 'Fora as de 1 e 2 estrelas' },
	{ nota: 4, nome: '4 estrelas ou mais', descricao: 'Só as de 4 e 5 estrelas' },
	{ nota: 5, nome: 'Só 5 estrelas', descricao: 'Só as notas máximas' },
] as const;
/** As opções do "Postar as últimas". */
export const QUANTAS_ULTIMAS = [5, 10, 25] as const;
/** Ao abrir o painel, releio a loja da chave pública se o que tenho é mais velho que isso. */
const LOJA_VELHA = 10 * 60_000;

const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) coloca a chave pública da loja: ela vale para o bot inteiro.`;
const CHAVE_NO_ENV = () => `${icone('info')} A chave pública em uso está no .env (EREEMBY_PUBLIC_KEY) e vale mais que a do painel. Para trocar, mude ela lá e reinicie o bot.`;

/** Avisos sobre a loja da chave pública: é outra loja, ou as avaliações estão desligadas no site. */
export function avisosDaLojaPublica(): string[] {
	const publica = lojaPublicaAgora();
	if (!publica) return [];
	const avisos: string[] = [];
	const conectada = buscarLoja.agora();
	if (conectada?.id && publica.id && conectada.id !== publica.id) {
		const nomeDaPublica = publica.nome ? ` (**${trecho(publica.nome, 40)}**)` : '';
		const nomeDaConectada = conectada.name.trim() ? ` (**${trecho(conectada.name.trim(), 40)}**)` : '';
		avisos.push(`${icone('aviso')} A chave pública é de outra loja${nomeDaPublica}, não da conectada${nomeDaConectada}: os produtos das avaliações não vão aparecer.`);
	}
	if (!publica.avaliacoesLigadas) avisos.push(`${icone('aviso')} As avaliações estão desligadas na loja: a Ereemby não mostra nenhuma até elas serem ligadas de novo nas configurações da loja.`);
	return avisos;
}

/** A chave pública da loja: só o dono do bot coloca. */
function secaoDaChave(): ItemDoContainer {
	const origem = origemDaChavePublica();
	const loja = lojaPublicaAgora();
	const situacao = origem === 'env' ? 'chave no .env' : origem === 'painel' ? 'conectada' : 'sem chave';
	const daLoja = origem && loja?.nome ? ` · loja **${trecho(loja.nome, 40)}**` : '';
	return secao(
		`${icone('chave')} **Chave pública da loja** · ${situacao}${daLoja}\n-# As avaliações vêm da parte pública da loja, que pede a chave pública (pk_...), não a chave secreta da API. Só o dono do bot coloca.`,
		botao(ID_AVS.chave, origem === 'painel' ? 'Trocar chave' : 'Colocar chave', {
			emoji: icone('chave'),
			estilo: origem ? ButtonStyle.Secondary : ButtonStyle.Success,
			desativado: origem === 'env',
		}),
	);
}

/** De onde vêm as avaliações, pelo webhook: o endereço para colar na Ereemby. */
function secaoDoWebhook(): ItemDoContainer {
	const url = enderecoDoWebhook();
	return texto(
		url
			? `${icone('link')} **Webhook da Ereemby** · em uso\n-# Na Ereemby: **Integrações → Webhook → Criar webhook**, com este endereço:\n\`${url}\`\n-# Depois grave o Secret que ela mostrar no Worker (\`EREEMBY_SEGREDO_WEBHOOK\`). Só chegam as avaliações que a loja publica sozinha (**Auto Publicar**), e o nome e a foto vêm do Discord ligado na conta da loja.`
			: `${icone('link')} **Webhook da Ereemby** · falta a API do Kiro\n-# É o jeito que não precisa de chave pública. Instale a API na Cloudflare (o passo a passo está em \`tools/kiro-points-api/README.md\`) e coloque o endereço e o segredo do bot em **Loja de Pontos → API de vínculos**: aí o endereço do webhook aparece aqui.`,
	);
}

export function painelAvaliacoes(guild: Guild, aviso?: string): Painel {
	const cfg = lerAvaliacoesDoServidor(guild.id);
	const falta = pendenciasDosFeedbacks(guild, cfg);
	const topo = [
		`## ${icone('estrela_cheia')} Feedbacks do site`,
		'-# Cada avaliação nova aprovada na loja vira uma mensagem no canal escolhido, com a arte do Kiro (quem avaliou, as estrelas, o produto e o comentário), as fotos do cliente e o botão **Comprar Agora**, que leva para o mesmo produto. Em **Personalizar** dá para trocar a arte pela mensagem de texto.',
	];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (cfg.ativo) {
		const canal = canalDeTexto(guild, cfg.canalId);
		const ultima = cfg.ultima ? ` [Ver a última](https://discord.com/channels/${guild.id}/${cfg.ultima.canalId}/${cfg.ultima.mensagemId}).` : '';
		status = `${icone('cor_verde')} **Ligado**${canal ? ` em ${canal}` : ''} · ${plural(cfg.postadas, 'avaliação postada', 'avaliações postadas')}\n-# Olho a loja a cada minuto. Só aparecem as avaliações aprovadas depois de ligar${cfg.desde ? ` (<t:${segundos(cfg.desde)}:f>)` : ''}.${ultima}`;
		acao = botao(ID_AVS.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligado**\n-# ${falta.length ? `Falta: ${falta.join(' · ')}.` : 'Tudo pronto: toque em **Ligar**. Só as avaliações aprovadas depois disso aparecem.'}`;
		acao = botao(ID_AVS.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 });
	}
	// Ligado, mas parado: a chave foi tirada, o canal sumiu, a loja foi desconectada...
	if (cfg.ativo && falta.length) status += `\n-# ${icone('aviso')} Parado: falta ${falta.join(' · ')}.`;
	const erroDaLeitura = erroDaLeituraAtual();
	if (cfg.ativo && erroDaLeitura) status += `\n-# ${icone('aviso')} Não consegui ler as avaliações <t:${segundos(erroDaLeitura.em)}:R>: ${trecho(erroDaLeitura.motivo, 160)}.`;
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;
	if (cfg.deFora) status += `\n-# ${plural(cfg.deFora, 'avaliação ficou de fora', 'avaliações ficaram de fora')} por ser de produto que as regras do Discord não deixam divulgar.`;

	const canal = new ChannelSelectMenuBuilder().setCustomId(ID_AVS.canal).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal dos feedbacks');
	if (canalDeTexto(guild, cfg.canalId)) canal.setDefaultChannels(cfg.canalId!);
	const nota = lista(ID_AVS.nota, ...NOTAS.map((n) => opcao(String(n.nota), n.nome, { descricao: n.descricao, padrao: cfg.notaMinima === n.nota }))).setPlaceholder('Nota mínima');
	const ultimas = lista(ID_AVS.ultimas, ...QUANTAS_ULTIMAS.map((n) => opcao(String(n), `As ${n} mais novas`)))
		.setPlaceholder('Escolha quantas postar agora')
		.setDisabled(falta.length > 0);

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('canal')} **Canal dos feedbacks**`),
		linha(canal),
		texto(`${icone('estrela')} **Nota mínima**`),
		linha(nota),
		secao(
			cfg.soComComentario
				? `${icone('chat')} **Só com comentário:** ligado\n-# As avaliações só de estrelas, sem texto, não aparecem.`
				: `${icone('chat')} **Só com comentário:** desligado\n-# Aparecem também as avaliações só de estrelas, sem texto.`,
			botao(ID_AVS.comentario, cfg.soComComentario ? 'Desligar' : 'Ligar', { emoji: icone('chat') }),
		),
		secao(
			cfg.mostrarFotos
				? `${icone('imagem')} **Fotos do cliente:** aparecem\n-# Até 4 fotos juntas na mensagem; as outras viram link.`
				: `${icone('imagem')} **Fotos do cliente:** ficam escondidas\n-# A mensagem só diz quantas fotos a avaliação tem no site.`,
			botao(ID_AVS.fotos, cfg.mostrarFotos ? 'Esconder' : 'Mostrar', { emoji: icone(cfg.mostrarFotos ? 'cadeado' : 'olho') }),
		),
		secao(
			cfg.mostrarCliente
				? `${icone('usuario')} **Quem avaliou:** aparece\n-# O nome e a foto públicos do cliente no site. As avaliações anônimas nunca mostram.`
				: `${icone('usuario')} **Quem avaliou:** fica escondido\n-# A mensagem mostra "Cliente da loja".`,
			botao(ID_AVS.cliente, cfg.mostrarCliente ? 'Esconder' : 'Mostrar', { emoji: icone(cfg.mostrarCliente ? 'cadeado' : 'olho') }),
		),
		separador(),
		secaoDoWebhook(),
		// Com o webhook, a chave pública não é usada
		...(fonteDosFeedbacks() === 'webhook' ? [] : [secaoDaChave()]),
	];
	const avisos = avisosDaLojaPublica();
	if (avisos.length) itens.push(texto(avisos.map((a) => `-# ${a}`).join('\n')));
	itens.push(
		separador(),
		texto(`${icone('historico')} **Postar as últimas**\n-# Para trazer as que já estavam no site: posto agora as mais novas que passam nos filtros (menos as que já foram postadas aqui).`),
		linha(ultimas),
	);

	return painel(
		container(itens),
		linha(botao(ID_AVS.voltar, 'Voltar', { emoji: icone('voltar') }), botao(ID_AVS.personalizar, 'Personalizar', { emoji: icone('aparencia') }), botao(ID_AVS.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho') })),
	);
}

// ---------- Personalizar ----------

/** O painel "Personalizar": formato, partes, cor e textos da mensagem. */
export function painelPersonalizar(guild: Guild, aviso?: string): Painel {
	const cfg = lerAvaliacoesDoServidor(guild.id);
	const v = visualDe(cfg);
	const semAnexo = v.arte && !!canalDeTexto(guild, cfg.canalId) && !podeAnexarNoCanal(guild, cfg.canalId);
	const topo = [`## ${icone('aparencia')} Personalizar feedbacks`, '-# Vale para as próximas mensagens. Toque em **Prévia** para ver como fica e em **Atualizar** para mudar também as que já estão no canal.'];
	if (aviso) topo.push(aviso);
	const editados = (Object.keys(PADRAO_TEXTOS_FEEDBACKS) as (keyof TextosDosFeedbacks)[]).filter((k) => v.textos[k] !== PADRAO_TEXTOS_FEEDBACKS[k]).length;
	const caixa = v.formato === 'caixa';
	const mostrarOuNao = (m: boolean) => (m ? 'Esconder' : 'Mostrar');
	return painel(
		container([
			texto(topo.join('\n')),
			separador(),
			secao(
				v.arte
					? `${icone('estrela_cheia')} **Arte de feedback:** ligada\n-# ${semAnexo ? `${icone('aviso')} Falta a permissão **Anexar arquivos** no canal: até lá, os feedbacks saem sem a arte.` : 'O nome, as estrelas, o produto e o comentário saem na imagem. O que não couber nela vai escrito embaixo.'}`
					: `${icone('estrela_cheia')} **Arte de feedback:** desligada\n-# Os feedbacks saem em texto, com o banner do produto.`,
				botao(ID_AVS.arte, v.arte ? 'Desligar' : 'Ligar', { emoji: icone('imagem'), estilo: v.arte ? ButtonStyle.Secondary : ButtonStyle.Success }),
			),
			secao(
				caixa ? `${icone('container')} **Formato:** na embed\n-# A mensagem fica dentro da caixa, com a barra de cor do lado.` : `${icone('container')} **Formato:** sem embed\n-# O banner e os textos ficam soltos no canal, sem a caixa e sem a barra.`,
				botao(ID_AVS.formato, caixa ? 'Tirar da embed' : 'Colocar na embed', { emoji: icone('embed') }),
			),
			secao(
				!caixa
					? `${icone('aparencia')} **Cor da barra:** só na embed`
					: v.cor === null
						? v.arte
							? `${icone('aparencia')} **Cor da barra:** o roxo da arte`
							: `${icone('aparencia')} **Cor da barra:** a principal do banner do produto\n-# Muda sozinha em cada feedback. Se o banner não der para ler, vale a cor do tema.`
						: `${icone('aparencia')} **Cor da barra:** fixa em ${corHex(v.cor)}`,
				botao(ID_AVS.cor, 'Mudar cor', { emoji: icone('editar'), desativado: !caixa }),
			),
			secao(`${icone('imagem')} **Banner do produto:** ${v.arte ? 'só sem a arte' : v.mostrarBanner ? 'aparece' : 'escondido'}`, botao(ID_AVS.banner, mostrarOuNao(v.mostrarBanner), { emoji: icone(v.mostrarBanner ? 'cadeado' : 'olho'), desativado: v.arte })),
			secao(`${icone('loja')} **Resposta da loja:** ${v.mostrarResposta ? 'aparece' : 'escondida'}`, botao(ID_AVS.resposta, mostrarOuNao(v.mostrarResposta), { emoji: icone(v.mostrarResposta ? 'cadeado' : 'olho') })),
			secao(`${icone('texto')} **Linhas entre as partes:** ${v.divisores ? 'aparecem' : 'escondidas'}`, botao(ID_AVS.divisores, mostrarOuNao(v.divisores), { emoji: icone(v.divisores ? 'cadeado' : 'olho') })),
			separador(),
			secao(
				`${icone('editar')} **Textos da mensagem** · ${editados ? plural(editados, 'editado', 'editados') : 'os de fábrica'}\n-# O cabeçalho, o comentário, a resposta, o rodapé e um texto a mais no fim.${v.arte ? ' Com a arte, o cabeçalho e o comentário só aparecem embaixo dela se você editar.' : ''}`,
				botao(ID_AVS.textos, 'Editar textos', { emoji: icone('editar') }),
			),
			secao(
				`${icone('carrinho')} **Botão do produto:** ${v.botao ? `**${trecho(v.botao, 40)}**` : 'escondido'}\n-# Leva para a página do mesmo produto que o cliente comprou (ou para a loja, se ele saiu do site).`,
				botao(ID_AVS.botao, 'Editar botão', { emoji: icone('editar') }),
			),
			secao(
				`${icone('repetir')} **Mensagens já postadas**\n-# Passa as últimas do canal (até ${MAX_ULTIMAS}) para o visual de agora.`,
				botao(ID_AVS.atualizar, 'Atualizar', { emoji: icone('repetir') }),
			),
		]),
		linha(
			botao(ID_AVS.abrir, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_AVS.restaurar, 'Restaurar padrão', { emoji: icone('restaurar') }),
			botao(ID_AVS.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho') }),
		),
	);
}

function modalCor(v: VisualDosFeedbacks) {
	return new ModalBuilder()
		.setCustomId(MODAL_AVS.cor)
		.setTitle('Cor da barra')
		.addLabelComponents(
			rotulo('Cor fixa (código hex)', v.arte ? 'Deixe vazio para usar o roxo da arte.' : 'Deixe vazio para usar a cor principal do banner de cada produto.').setTextInputComponent(campo('hex', { dica: '#A855F7', max: 7, valor: v.cor === null ? undefined : corHex(v.cor) })),
		);
}

/** Tamanho de cada texto no formulário. */
const MAX_TEXTO_EDITADO = 400;

function modalTextos(v: VisualDosFeedbacks) {
	const c = (nome: keyof TextosDosFeedbacks, dica: string) => campo(nome, { longo: true, max: MAX_TEXTO_EDITADO, valor: v.textos[nome] || undefined, dica });
	return new ModalBuilder()
		.setCustomId(MODAL_AVS.textos)
		.setTitle('Textos dos feedbacks')
		.addLabelComponents(
			// Os nomes das variáveis cabem na descrição de cada campo (até 100 caracteres)
			rotulo('Cabeçalho', '{coracoes} {estrelas} {nota} {avaliacao} {cliente} {loja} {produto} {data}').setTextInputComponent(c('cabecalho', 'Vazio = sem cabeçalho')),
			rotulo('Comentário', '{comentario} é o que o cliente escreveu, em citação. {icone_comentario}').setTextInputComponent(c('comentario', 'Vazio = sem o comentário')),
			rotulo('Título da resposta da loja', '{icone_loja} {loja}').setTextInputComponent(c('resposta', 'Vazio = só a resposta')),
			rotulo('Rodapé', '{icone_data} {data} {icone_produto} {produto} {loja} {nota}').setTextInputComponent(c('rodape', 'Vazio = sem rodapé')),
			rotulo('Texto a mais no fim', 'Aceita as mesmas variáveis. Por exemplo: Obrigado pela preferência!').setTextInputComponent(c('extra', 'Vazio = sem texto a mais')),
		);
}

const modalBotao = (v: VisualDosFeedbacks) =>
	new ModalBuilder()
		.setCustomId(MODAL_AVS.botao)
		.setTitle('Botão do produto')
		.addLabelComponents(
			rotulo('Texto do botão', 'Vazio = sem o botão. Aceita {produto} e {loja}.').setTextInputComponent(campo('botao', { dica: PADRAO_BOTAO_DOS_FEEDBACKS, max: 80, valor: v.botao || undefined })),
		);

/** Muda o visual do servidor. */
function mudarVisual(guildId: string, mudar: (v: VisualDosFeedbacks) => void): VisualDosFeedbacks {
	const c = lerAvaliacoesDoServidor(guildId);
	const v = visualDe(c);
	mudar(v);
	c.visual = v;
	salvarAvaliacoesDoServidor(guildId, c);
	return v;
}

function salvarCor(i: ModalSubmitInteraction<'cached'>): string {
	const escrito = i.fields.getTextInputValue('hex').trim();
	const cor = escrito ? lerCorHex(escrito) : null;
	if (escrito && cor === null) return `${icone('aviso')} Não entendi essa cor. Use um código como **#A855F7**.`;
	const v = mudarVisual(i.guildId, (x) => (x.cor = cor));
	return cor === null ? `${icone('sucesso')} A barra usa ${v.arte ? 'o roxo da arte' : 'a cor principal do banner de cada produto'}.` : `${icone('sucesso')} A barra fica sempre em ${corHex(cor)}.`;
}

function salvarTextos(i: ModalSubmitInteraction<'cached'>): string {
	const nomes = Object.keys(PADRAO_TEXTOS_FEEDBACKS) as (keyof TextosDosFeedbacks)[];
	const novos = Object.fromEntries(nomes.map((n) => [n, i.fields.getTextInputValue(n).replace(/\r\n?/g, '\n').trim()])) as unknown as TextosDosFeedbacks;
	const conhecidas: readonly string[] = VARIAVEIS_DOS_FEEDBACKS;
	const estranhas = [...new Set(nomes.flatMap((n) => [...novos[n].matchAll(/\{([^{}\s]{1,30})\}/g)].map((m) => m[1])))].filter((x) => !conhecidas.includes(x));
	mudarVisual(i.guildId, (v) => (v.textos = novos));
	return estranhas.length
		? `${icone('aviso')} Textos salvos, mas não conheço ${estranhas.slice(0, 5).map((x) => `\`{${x}}\``).join(', ')}: vai aparecer escrito assim mesmo.`
		: `${icone('sucesso')} Textos salvos.`;
}

/** O formulário da chave pública da loja (nunca vem preenchido). */
export function modalChavePublica(temChave: boolean) {
	const linhas = [
		'Cole a **chave pública** da sua loja na Ereemby. Ela começa com **pk_** (como pk_ereemby_...) e só abre a parte pública da loja: os produtos e as avaliações aprovadas, o que qualquer visitante do site vê.',
		'-# Não é a chave secreta da API (sk_...): essa nunca vai aqui. Se não achar a chave pública no painel da Ereemby, peça ao suporte deles.',
		'-# A chave fica guardada só no bot e não aparece em nenhum painel.',
	];
	if (temChave) linhas.push('-# Deixe vazio para tirar a chave.');
	return new ModalBuilder()
		.setCustomId(MODAL_AVS.chave)
		.setTitle('Chave pública da loja')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('Chave pública', 'A chave pública da loja na Ereemby (começa com pk_).').setTextInputComponent(campo('chave', { dica: 'pk_ereemby_...', max: 250, obrigatorio: !temChave })),
		);
}

/** A chave colada no formulário: confere na Ereemby antes de guardar. */
async function usarChavePublica(i: ModalSubmitInteraction<'cached'>): Promise<string> {
	if (!(await ehDonoDoBot(i.client, i.user.id))) return SO_O_DONO();
	if (origemDaChavePublica() === 'env') return CHAVE_NO_ENV();
	const chave = i.fields.getTextInputValue('chave').trim();
	if (!chave) return `${icone('aviso')} Cole a chave pública da loja (começa com pk_).`;
	if (/\s/.test(chave)) return `${icone('aviso')} A chave não tem espaços nem quebras de linha: copie de novo, só a chave.`;
	// A secreta nunca sai do bot por aqui (nem para conferir): a Ereemby trata isso como vazamento
	if (pareceChaveSecreta(chave)) return `${icone('aviso')} Essa é a chave secreta da API (sk_): ela nunca vai aqui, e eu não guardei. Cole a chave pública, que começa com pk_.`;
	await i.deferUpdate();
	try {
		const loja = await conectarChavePublica(chave);
		// Para conferir se é a mesma loja da chave secreta
		if (lojaConfigurada() && !buscarLoja.agora()) await buscarLoja().catch(() => undefined);
		return [`${icone('sucesso')} Chave pública conectada${loja.nome ? `: loja **${trecho(loja.nome, 60)}**` : ''}.`, ...avisosDaLojaPublica()].join('\n');
	} catch (e) {
		return `${icone('aviso')} Não consegui usar a chave: ${mensagemDoErro(e)}.`;
	}
}

/** A avaliação da prévia: a mais nova do site que passaria nos filtros e nas regras, ou uma de exemplo. */
async function avaliacaoDaPrevia(i: Componente, cfg: ConfigAvaliacoes, ctx: ContextoDaAvaliacao): Promise<{ a: Avaliacao; nota: string }> {
	let motivo: string;
	const fonte = fonteDosFeedbacks();
	if (fonte) {
		try {
			const recentes = fonte === 'webhook' ? await avaliacoesRecentes() : await buscarAvaliacoes({ maxPaginas: 1, porPagina: 50 });
			const liberados = liberadosDo(i.guildId);
			const real = recentes.find((a) => passaNosFiltros(a, cfg) && !motivoParaFicarDeFora(a, ctx.catalogo, liberados));
			if (real) return { a: await completarAutor(real, i.client), nota: 'Prévia com a avaliação mais nova do site que passa nos filtros (só você está vendo).' };
			motivo = recentes.length ? 'nenhuma das mais novas do site passa nos filtros' : fonte === 'webhook' ? 'ainda não chegou nenhuma avaliação pelo webhook' : 'o site ainda não tem avaliações aprovadas';
		} catch (e) {
			motivo = `não consegui ler as avaliações: ${mensagemDoErro(e)}`;
		}
	} else motivo = 'falta ligar o webhook da Ereemby ou colocar a chave pública';
	// Um produto da loja que pode ir para o Discord, e quem tocou em Prévia como cliente
	const cat = ctx.catalogo;
	const produto = cat?.produtos.find((p) => p.active && !motivoDasRegras(p.name, p.category_id ? (cat.categorias.get(p.category_id) ?? null) : null));
	return {
		a: {
			id: `exemplo_${i.id}`,
			produtoId: produto?.id ?? null,
			varianteId: null,
			nota: 5,
			comentario: 'Chegou na hora e funcionou certinho. Recomendo!',
			anonima: false,
			autor: { nome: i.member.displayName, avatar: i.user.displayAvatarURL({ size: 128 }) },
			imagens: [],
			opinioes: ['Entrega rápida', 'Recomendo'],
			resposta: 'Obrigado pela confiança! Volte sempre.',
			criadaEm: Date.now(),
		},
		nota: `Prévia com uma avaliação de exemplo, porque ${motivo} (só você está vendo).`,
	};
}

// ---------- Interações ----------

/** Painel dos Feedbacks do site ("avs:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('avs:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Abre o painel, relendo antes as duas lojas (a da chave pública e a conectada) para os avisos, se precisar. */
async function abrir(i: Componente) {
	const publica = lojaPublicaAgora();
	const lerPublica = temChavePublica() && (!publica || Date.now() - publica.em >= LOJA_VELHA);
	const lerConectada = lojaConfigurada() && !buscarLoja.agora();
	if (!lerPublica && !lerConectada) return mostrar(i, painelAvaliacoes(i.guild));
	await i.deferUpdate();
	let aviso: string | undefined;
	if (lerConectada) await buscarLoja().catch(() => undefined);
	if (lerPublica) {
		try {
			await buscarLojaPublica();
		} catch (e) {
			aviso = `${icone('aviso')} Não consegui ler a loja com a chave pública: ${mensagemDoErro(e)}.`;
		}
	}
	return mostrar(i, painelAvaliacoes(i.guild, aviso));
}

/** Guarda o canal dos feedbacks do site. */
export function definirCanalDosFeedbacks(guild: Guild, id: string | null): string {
	const c = lerAvaliacoesDoServidor(guild.id);
	c.canalId = id;
	c.ultimoErro = null;
	salvarAvaliacoesDoServidor(guild.id, c);
	if (id) apressarPendentes(guild.id);
	const falta = pendenciasDosFeedbacks(guild, c);
	return falta.length ? `${icone('aviso')} Canal salvo, mas falta ${falta.join(' e ')}.` : `${icone('sucesso')} Os feedbacks vão aparecer em <#${id}>.`;
}

async function tratarPainel(i: Componente) {
	const voltar = (aviso?: string) => mostrar(i, painelAvaliacoes(i.guild, aviso));
	switch (i.customId) {
		case ID_AVS.abrir:
			return abrir(i);
		case ID_AVS.voltar:
			return mostrar(i, painelProdutos(i.guild));

		case ID_AVS.ligar: {
			const cfg = lerAvaliacoesDoServidor(i.guildId);
			if (cfg.ativo) {
				await ligarAvaliacoes(i.guildId, false);
				return voltar(`${icone('cor_vermelho')} Feedbacks do site desligados. As mensagens que já saíram ficam no canal.`);
			}
			const falta = pendenciasDosFeedbacks(i.guild, cfg);
			if (falta.length) return voltar(`${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`);
			await i.deferUpdate();
			try {
				await ligarAvaliacoes(i.guildId, true);
			} catch (e) {
				const dica = e instanceof ErroDaLoja && e.tipo === 'chave' ? ' O dono do bot troca a chave em **Chave pública da loja**, aqui no painel.' : '';
				return voltar(`${icone('aviso')} Não liguei: ${mensagemDoErro(e)}.${dica}`);
			}
			return voltar(
				[
					`${icone('sucesso')} Feedbacks do site ligados em <#${cfg.canalId}>. Cada avaliação aprovada a partir de agora aparece lá em até 1 minuto.`,
					'-# As que já estão no site não são postadas: para trazer algumas, use **Postar as últimas**.',
					...avisosDaLojaPublica(),
				].join('\n'),
			);
		}

		case ID_AVS.canal: {
			if (!i.isChannelSelectMenu()) return;
			return voltar(definirCanalDosFeedbacks(i.guild, i.values[0] ?? null));
		}
		case ID_AVS.nota: {
			if (!i.isStringSelectMenu()) return;
			const escolhida = NOTAS.find((n) => String(n.nota) === i.values[0]);
			if (!escolhida) return voltar();
			const c = lerAvaliacoesDoServidor(i.guildId);
			c.notaMinima = escolhida.nota;
			salvarAvaliacoesDoServidor(i.guildId, c);
			const qual = escolhida.nota === 1 ? 'Aparecem as avaliações de todas as notas.' : escolhida.nota === 5 ? 'Só aparecem as avaliações de 5 estrelas.' : `Só aparecem as avaliações de ${escolhida.nota} estrelas ou mais.`;
			return voltar(`${icone('estrela_cheia')} ${qual}`);
		}
		case ID_AVS.comentario: {
			const c = lerAvaliacoesDoServidor(i.guildId);
			c.soComComentario = !c.soComComentario;
			salvarAvaliacoesDoServidor(i.guildId, c);
			return voltar(c.soComComentario ? `${icone('chat')} Só aparecem as avaliações com comentário.` : `${icone('chat')} Aparecem também as avaliações só de estrelas.`);
		}
		case ID_AVS.fotos: {
			const c = lerAvaliacoesDoServidor(i.guildId);
			c.mostrarFotos = !c.mostrarFotos;
			salvarAvaliacoesDoServidor(i.guildId, c);
			return voltar(c.mostrarFotos ? `${icone('imagem')} As fotos do cliente aparecem na mensagem.` : `${icone('cadeado')} As fotos do cliente ficam escondidas (a mensagem só diz quantas são).`);
		}
		case ID_AVS.cliente: {
			const c = lerAvaliacoesDoServidor(i.guildId);
			c.mostrarCliente = !c.mostrarCliente;
			salvarAvaliacoesDoServidor(i.guildId, c);
			return voltar(c.mostrarCliente ? `${icone('olho')} A mensagem mostra quem avaliou (menos nas anônimas).` : `${icone('cadeado')} A mensagem esconde quem avaliou ("Cliente da loja").`);
		}

		case ID_AVS.personalizar:
			return mostrar(i, painelPersonalizar(i.guild));
		case ID_AVS.formato: {
			const v = mudarVisual(i.guildId, (x) => (x.formato = x.formato === 'caixa' ? 'simples' : 'caixa'));
			return mostrar(i, painelPersonalizar(i.guild, `${icone('sucesso')} ${v.formato === 'caixa' ? 'Os feedbacks saem dentro da embed.' : 'Os feedbacks saem sem a embed.'}`));
		}
		case ID_AVS.arte: {
			const v = mudarVisual(i.guildId, (x) => (x.arte = !x.arte));
			return mostrar(i, painelPersonalizar(i.guild, `${icone('sucesso')} ${v.arte ? 'Os próximos feedbacks saem com a arte.' : 'Os próximos feedbacks saem em texto, com o banner do produto.'}`));
		}
		case ID_AVS.banner:
			mudarVisual(i.guildId, (x) => (x.mostrarBanner = !x.mostrarBanner));
			return mostrar(i, painelPersonalizar(i.guild));
		case ID_AVS.resposta:
			mudarVisual(i.guildId, (x) => (x.mostrarResposta = !x.mostrarResposta));
			return mostrar(i, painelPersonalizar(i.guild));
		case ID_AVS.divisores:
			mudarVisual(i.guildId, (x) => (x.divisores = !x.divisores));
			return mostrar(i, painelPersonalizar(i.guild));
		case ID_AVS.cor:
			return i.showModal(modalCor(visualDe(lerAvaliacoesDoServidor(i.guildId))));
		case ID_AVS.textos:
			return i.showModal(modalTextos(visualDe(lerAvaliacoesDoServidor(i.guildId))));
		case ID_AVS.botao:
			return i.showModal(modalBotao(visualDe(lerAvaliacoesDoServidor(i.guildId))));
		case ID_AVS.atualizar: {
			await i.deferUpdate();
			const voltarAo = (aviso: string) => mostrar(i, painelPersonalizar(i.guild, aviso));
			try {
				const r = await atualizarPostadas(i.guild);
				if (r.erro) return voltarAo(`${icone('aviso')} ${r.atualizadas ? `Atualizei ${plural(r.atualizadas, 'mensagem', 'mensagens')} e parei` : 'Não atualizei'}: ${trecho(r.erro, 200)}.`);
				if (!r.atualizadas) return voltarAo(`${icone('info')} Nenhuma mensagem para atualizar: não achei no canal as avaliações mais novas do site.`);
				return voltarAo(`${icone('sucesso')} ${plural(r.atualizadas, 'mensagem atualizada', 'mensagens atualizadas')} no canal.${r.semMudar ? ` ${plural(r.semMudar, 'ficou como estava', 'ficaram como estavam')} (não achei a mensagem).` : ''}`);
			} catch (e) {
				return voltarAo(`${icone('aviso')} Não atualizei: ${mensagemDoErro(e)}.`);
			}
		}
		case ID_AVS.restaurar:
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('repetir'),
					titulo: 'Voltar ao visual de fábrica?',
					linhas: ['A arte, o formato, a cor, os textos e o botão que você escolheu para os feedbacks são apagados.', '-# Os feedbacks que já estão no canal só mudam se você tocar em **Atualizar** depois.'],
					sim: { id: ID_AVS.restaurarSim, rotulo: 'Restaurar' },
					nao: { id: ID_AVS.personalizar },
					emojiVoltar: icone('voltar'),
				}),
			);
		case ID_AVS.restaurarSim:
			mudarVisual(i.guildId, (x) => Object.assign(x, padraoVisual()));
			return mostrar(i, painelPersonalizar(i.guild, `${icone('sucesso')} O visual voltou ao de fábrica.`));

		case ID_AVS.chave: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
			if (origemDaChavePublica() === 'env') return voltar(CHAVE_NO_ENV());
			return i.showModal(modalChavePublica(origemDaChavePublica() === 'painel'));
		}
		case ID_AVS.chaveTirar: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
			if (origemDaChavePublica() === 'painel') desconectarChavePublica();
			return voltar(`${icone('cor_vermelho')} Chave pública tirada. Os feedbacks do site param até alguém colocar outra.`);
		}

		case ID_AVS.ultimas: {
			if (!i.isStringSelectMenu()) return;
			const quantas = QUANTAS_ULTIMAS.find((n) => String(n) === i.values[0]);
			if (!quantas) return voltar();
			const cfg = lerAvaliacoesDoServidor(i.guildId);
			const falta = pendenciasDosFeedbacks(i.guild, cfg);
			if (falta.length) return voltar(`${icone('aviso')} Para postar falta: ${falta.join(' · ')}`);
			await i.deferUpdate();
			let r: Awaited<ReturnType<typeof postarUltimas>>;
			try {
				r = await postarUltimas(i.guild, quantas);
			} catch (e) {
				return voltar(`${icone('aviso')} Não postei: ${mensagemDoErro(e)}.`);
			}
			const linhas = [
				r.postadas
					? `${icone('sucesso')} Postei ${plural(r.postadas, 'avaliação', 'avaliações')} em <#${cfg.canalId}>.`
					: r.erro
						? `${icone('aviso')} Não postei nenhuma.`
						: `${icone('info')} Nenhuma avaliação para postar: as mais novas que passam nos filtros já estão no canal (ou o site ainda não tem avaliações aprovadas).`,
			];
			if (r.erro) linhas.push(`${icone('aviso')} Parei: ${trecho(r.erro, 200)}.`);
			if (r.deFora) linhas.push(`-# ${plural(r.deFora, 'avaliação ficou de fora', 'avaliações ficaram de fora')} por ser de produto que as regras do Discord não deixam divulgar.`);
			return voltar(linhas.join('\n'));
		}

		case ID_AVS.previa: {
			await i.deferUpdate();
			try {
				const cfg = lerAvaliacoesDoServidor(i.guildId);
				const ctx = await contextoDasAvaliacoes();
				const { a, nota } = await avaliacaoDaPrevia(i, cfg, ctx);
				const msg = await mensagemPronta(a, ctx, cfg, !cfg.canalId || podeAnexarNoCanal(i.guild, cfg.canalId));
				// A mesma mensagem do canal, só que privada (com a nota da prévia em cima)
				await i.followUp({
					components: [texto(`-# ${icone('olho')} ${nota}`), ...msg.components],
					files: msg.files,
					flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
					allowedMentions: { parse: [] },
				});
			} catch (e) {
				return voltar(`${icone('aviso')} Sem prévia: ${mensagemDoErro(e)}.`);
			}
			return;
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	if (i.customId === MODAL_AVS.cor) return mostrar(i, painelPersonalizar(i.guild, salvarCor(i)));
	if (i.customId === MODAL_AVS.botao) {
		const escrito = i.fields.getTextInputValue('botao').replace(/\s+/g, ' ').trim();
		mudarVisual(i.guildId, (v) => (v.botao = escrito));
		return mostrar(i, painelPersonalizar(i.guild, escrito ? `${icone('sucesso')} Botão salvo: **${trecho(escrito, 60)}**.` : `${icone('sucesso')} As próximas mensagens saem sem o botão.`));
	}
	if (i.customId === MODAL_AVS.textos) return mostrar(i, painelPersonalizar(i.guild, salvarTextos(i)));
	if (i.customId === MODAL_AVS.chave) {
		// Vazio, com uma chave guardada pelo painel: quer tirar ela (pergunto antes)
		if (origemDaChavePublica() === 'painel' && !i.fields.getTextInputValue('chave').trim() && (await ehDonoDoBot(i.client, i.user.id))) {
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('chave'),
					titulo: 'Tirar a chave pública?',
					linhas: ['Os feedbacks do site param de chegar ao canal até alguém colocar outra chave.', '-# As configurações e os feedbacks que já estão no canal continuam.'],
					sim: { id: ID_AVS.chaveTirar, rotulo: 'Tirar chave' },
					nao: { id: ID_AVS.abrir },
					emojiVoltar: icone('voltar'),
				}),
			);
		}
		return mostrar(i, painelAvaliacoes(i.guild, await usarChavePublica(i)));
	}
}
