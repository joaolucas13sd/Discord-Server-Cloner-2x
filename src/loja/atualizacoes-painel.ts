import {
	ButtonStyle,
	ChannelSelectMenuBuilder,
	CheckboxBuilder,
	FileUploadBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	type ButtonBuilder,
	type Guild,
	type ModalSubmitInteraction,
} from 'discord.js';
import { guardarImagem } from '../armazenamento';
import { icone } from '../emojis';
import { ehDonoDoBot } from '../permissoes';
import type { ConfigAtualizacoes, TextosDaAtualizacao } from '../tipos';
import {
	painelConfirmar,
	TIPOS_DE_CANAL,
	botao,
	campo,
	canalDeTexto,
	container,
	linha,
	lista,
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
import {
	ErroDeUsuario,
	LIMITE_IMAGEM_MB,
	baixarImagem,
	corHex,
	ehAnexoDoDiscord,
	ehLinkDeImagem,
	explicarErro,
	lerCorHex,
	lerLink,
} from '../util/validacao';
import {
	INTERVALO_ATUALIZACOES,
	buscarNovidades,
	esquecerNovidades,
	ligarAtualizacoes,
	lerAtualizacoes,
	padraoAtualizacoes,
	pendenciasDasAtualizacoes,
	postarAgora,
	previaDaNovidade,
	salvarAtualizacoes,
} from './atualizacoes';
import { PADRAO_TEXTOS_ATUALIZACAO, PALAVRAS_DA_ATUALIZACAO, PRIVADA } from './cartoes';
import { ErroDaLoja, lojaConfigurada } from './ereemby';
import { ID_ATU, MODAL_ATU } from './ids';
import { dataPorExtenso } from './novidades';
import { avisoDoCargo, painelProdutos } from './painel';
import { problemaDoCanalDosPosts } from './produtos';
import { comoConectarOTema, conectarTema, desconectarTema, lerTokenDoTema, origemDoTokenDoTema, temaConectado } from './tema';

/** Painel das Atualizações do site (/painel → Produtos → Atualizações do site). */

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));

const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) conecta o tema: o token vale para o bot inteiro.`;
const TOKEN_NO_ENV = () => `${icone('info')} O token do tema em uso está no .env (EREEMBY_THEME_TOKEN) e vale mais que o do painel. Para trocar, mude ele lá e reinicie o bot.`;

type ParteDoTexto = keyof TextosDaAtualizacao;
const textosNoPadrao = (t: TextosDaAtualizacao) => (Object.keys(PADRAO_TEXTOS_ATUALIZACAO) as ParteDoTexto[]).every((k) => t[k] === PADRAO_TEXTOS_ATUALIZACAO[k]);
/** Como está cada parte da nota: no padrão, mudada ou tirada. */
const estadoDoTexto = (t: TextosDaAtualizacao, k: ParteDoTexto, sem: string) => (!t[k].trim() ? sem : t[k] === PADRAO_TEXTOS_ATUALIZACAO[k] ? 'padrão' : 'mudado');

function descricaoDoBanner(cfg: ConfigAtualizacoes) {
	if (cfg.banner?.arquivo) return `**${trecho(cfg.banner.nome ?? 'imagem enviada', 60)}** (enviado por você)`;
	if (cfg.banner?.url) return `[sua imagem](${cfg.banner.url})`;
	return 'a imagem do produto de cada atualização (quando ela leva a um produto)';
}

export function painelAtualizacoes(guild: Guild, aviso?: string): Painel {
	const cfg = lerAtualizacoes(guild.id);
	const falta = pendenciasDasAtualizacoes(guild, cfg);
	const doSite = buscarNovidades.agora();
	const topo = [
		`## ${icone('novidades')} Atualizações do site`,
		'-# Cada atualização nova na página **Novidades** do site vira uma **Nota de Atualização** no canal escolhido, com o botão **Conferir Atualização**: ele leva para onde a atualização aconteceu no site.',
	];
	if (aviso) topo.push(aviso);

	let status: string;
	let acao: ButtonBuilder;
	if (cfg.ativo) {
		status = `${icone('cor_verde')} **Ligado**\n-# Olho o site a cada ${Math.round(INTERVALO_ATUALIZACOES / 60_000)} minutos. As atualizações que já estavam lá quando liguei não viram mensagem.`;
		acao = botao(ID_ATU.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') });
	} else {
		status = `${icone('cor_vermelho')} **Desligado**\n-# ${falta.length ? 'Configure abaixo e depois ligue.' : 'Tudo pronto: toque em **Ligar**.'}`;
		acao = botao(ID_ATU.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 });
	}
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;
	if (cfg.ativo && cfg.pulou) {
		status += `\n-# ${icone('info')} <t:${segundos(cfg.pulou.em)}:R> apareceram ${plural(cfg.pulou.quantas, 'atualização', 'atualizações')} que eu não conhecia de uma vez (a lista do site foi trocada?): ficaram como vistas, sem post, para não lotar o canal. Use **Postar agora** para mandar alguma.`;
	}

	const canal = new ChannelSelectMenuBuilder().setCustomId(ID_ATU.canal).setChannelTypes(...TIPOS_DE_CANAL).setPlaceholder('Escolha o canal das atualizações');
	if (canalDeTexto(guild, cfg.canalId)) canal.setDefaultChannels(cfg.canalId!);
	const cargo = new RoleSelectMenuBuilder().setCustomId(ID_ATU.cargo).setMinValues(0).setMaxValues(1).setPlaceholder('Ninguém é marcado');
	if (cfg.cargoId && guild.roles.cache.has(cfg.cargoId)) cargo.setDefaultRoles(cfg.cargoId);

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(status, acao),
		separador(),
		texto(`${icone('canal')} **Canal das atualizações**`),
		linha(canal),
		secao(
			`${icone('video')} **Animação:** ${cfg.animacao ? 'ligada' : 'desligada'}\n-# ${
				cfg.animacao
					? 'A demonstração animada da atualização (a mesma da página Novidades, com o mouse e os passos) vai como banner do post, em GIF.'
					: 'Os posts vão com o banner abaixo. Ligue para mandar a demonstração animada da página Novidades (GIF).'
			}`,
			botao(ID_ATU.animacao, cfg.animacao ? 'Desligar' : 'Ligar', { emoji: icone('video'), estilo: cfg.animacao ? ButtonStyle.Secondary : ButtonStyle.Success }),
		),
		secao(
			`${icone('imagem')} **Banner:** ${descricaoDoBanner(cfg)}\n-# ${cfg.animacao ? 'A imagem grande do post quando a atualização não tem demonstração.' : 'A imagem grande de cada post.'}`,
			botao(ID_ATU.banner, 'Mudar banner', { emoji: icone('editar') }),
		),
		secao(`${icone('aparencia')} **Cor da barra:** \`${corHex(cfg.cor)}\`\n-# Cada post sai com a cor que mais aparece no banner (ou na foto do produto). Esta só vale quando não dá para ler a imagem.`, botao(ID_ATU.cor, 'Mudar cor', { emoji: icone('editar') })),
		secao(
			[
				`${icone('texto')} **Textos da Nota de Atualização**`,
				`-# Título: ${estadoDoTexto(cfg.textos, 'titulo', 'só o nome')} · Saudação: ${estadoDoTexto(cfg.textos, 'saudacao', 'sem')} · Título da lista: ${estadoDoTexto(cfg.textos, 'secao', 'sem')} · Frase do fim: ${estadoDoTexto(cfg.textos, 'fechamento', 'sem')} · Botão: “${trecho(cfg.textos.botao, 30)}”`,
				`-# Palavras: ${PALAVRAS_DA_ATUALIZACAO.map(([palavra, oQue]) => `\`${palavra}\` ${oQue}`).join(' · ')}. Em maiúsculas (\`{LOJA}\`), sai em maiúsculas. Ícones como \`:sino:\` também funcionam.`,
			].join('\n'),
			botao(ID_ATU.textos, 'Editar textos', { emoji: icone('editar') }),
		),
		texto(`${icone('sino')} **Cargo para marcar**\n-# Marco esse cargo em cada post. Deixe vazio para não marcar ninguém.`),
		linha(cargo),
	];
	const cargoComProblema = avisoDoCargo(guild, cfg);
	if (cargoComProblema) itens.push(texto(`-# ${cargoComProblema}`));

	const recentes = doSite?.novidades.slice(0, 25) ?? [];
	if (recentes.length) {
		itens.push(
			separador(),
			texto(`${icone('enviar')} **Postar agora**\n-# Escolha uma atualização do site para mandar agora no canal, fora da vez.`),
			linha(
				lista(
					ID_ATU.postar,
					...recentes.map((n) =>
						opcao(n.id, n.titulo, {
							emoji: icone('novidades'),
							descricao: [n.tag, n.data ? dataPorExtenso(n.data) : null].filter(Boolean).join(' · ') || undefined,
						}),
					),
				)
					.setPlaceholder('Escolha uma atualização para postar…')
					.setDisabled(!!problemaDoCanalDosPosts(guild, cfg)),
			),
		);
	}
	if (cfg.historico.length) {
		itens.push(
			separador(),
			texto(`${icone('logs')} **Últimos posts**\n${cfg.historico.map((h) => `<t:${segundos(h.em)}:d> **${trecho(h.nome, 60)}** · [ver](${h.url})`).join('\n')}`),
		);
	}
	// O tema e o que falta numa caixa de texto só (o painel fica perto do limite de 40 componentes)
	const rodape: string[] = [];
	if (!temaConectado()) rodape.push(`-# ${icone('chave')} ${comoConectarOTema()}`);
	else if (doSite) rodape.push(`-# ${icone('chave')} Tema conectado: ${plural(doSite.novidades.length, 'atualização', 'atualizações')} na página Novidades (\`${doSite.arquivo}\`).`);
	if (falta.length) rodape.push(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`);
	if (rodape.length) itens.push(texto(rodape.join('\n')));

	const botoes = [
		botao(ID_ATU.voltar, 'Voltar', { emoji: icone('voltar') }),
		// A prévia não precisa do canal: só do site (tema) e da loja (links e imagens)
		botao(ID_ATU.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !temaConectado() || !lojaConfigurada() }),
		botao(ID_ATU.padrao, 'Textos padrão', { emoji: icone('repetir'), desativado: textosNoPadrao(cfg.textos) }),
	];
	// Com o token no .env, ele vale mais que o do painel: trocar por aqui não mudaria nada
	if (origemDoTokenDoTema() !== 'env') {
		botoes.push(
			temaConectado()
				? botao(ID_ATU.tema, 'Token do tema', { emoji: icone('chave') })
				: botao(ID_ATU.tema, 'Conectar tema', { estilo: ButtonStyle.Success, emoji: icone('chave') }),
		);
	}
	return painel(container(itens, cfg.cor), linha(...botoes));
}

// ---------- Formulários ----------

function modalTema(temToken: boolean) {
	const linhas = [
		'Na Ereemby, abra **Templates**, toque nos 3 pontinhos do tema publicado → **Editar localmente** → **Gerar token**, e cole aqui o token (o código depois de `ereemby login`).',
		'-# Eu só leio a página Novidades: nunca mudo nada no tema. O token fica guardado só no bot e não aparece em nenhum painel.',
	];
	if (temToken) linhas.push('-# Deixe vazio para desconectar o tema.');
	return new ModalBuilder()
		.setCustomId(MODAL_ATU.tema)
		.setTitle('Conectar o tema do site')
		.addTextDisplayComponents(texto(linhas.join('\n')))
		.addLabelComponents(
			rotulo('Token do tema', 'Pode colar o comando inteiro (ereemby login ...): eu pego só o token.').setTextInputComponent(
				campo('token', { dica: 'Cole o token aqui', max: 400, obrigatorio: !temToken }),
			),
		);
}

function modalBanner(cfg: ConfigAtualizacoes) {
	const modal = new ModalBuilder()
		.setCustomId(MODAL_ATU.banner)
		.setTitle('Banner das atualizações')
		.addTextDisplayComponents(texto('A imagem grande que vai em cada post. Sem banner, uso a imagem do produto da atualização, quando ela leva a um produto.'))
		.addLabelComponents(
			rotulo('Link da imagem', 'Um link direto que termine em .png, .jpg, .gif ou .webp.').setTextInputComponent(campo('link', { dica: 'https://.../banner.png', max: 1000, valor: cfg.banner?.url })),
			rotulo('Ou envie do seu aparelho', `Opcional. Até ${LIMITE_IMAGEM_MB} MB. Se enviar um arquivo, o link é ignorado.`).setFileUploadComponent(
				new FileUploadBuilder().setCustomId('arquivo').setRequired(false).setMaxValues(1),
			),
		);
	if (cfg.banner) {
		modal.addLabelComponents(
			rotulo('Tirar o banner', 'Marque para voltar a usar a imagem do produto de cada atualização.').setCheckboxComponent(new CheckboxBuilder().setCustomId('tirar').setDefault(false)),
		);
	}
	return modal;
}

function modalTextos(t: TextosDaAtualizacao) {
	const p = PADRAO_TEXTOS_ATUALIZACAO;
	return new ModalBuilder()
		.setCustomId(MODAL_ATU.textos)
		.setTitle('Textos da Nota de Atualização')
		.addLabelComponents(
			rotulo('Título', 'Em letras grandes. {titulo} é o nome da atualização. Vazio = só o nome.').setTextInputComponent(
				campo('titulo', { max: 150, dica: p.titulo, valor: t.titulo }),
			),
			rotulo('Saudação', '{saudacao} = Bom dia, Boa tarde ou Boa noite; {cargo} = o cargo marcado. Vazio = sem.').setTextInputComponent(
				campo('saudacao', { max: 200, dica: p.saudacao, valor: t.saudacao }),
			),
			rotulo('Título da lista', '{secao} escolhe pela tag (Novo recurso, O que melhorou…). Vazio = só a lista.').setTextInputComponent(
				campo('secao', { max: 150, dica: p.secao, valor: t.secao }),
			),
			rotulo('Frase do fim', 'Depois da lista. {loja} é o nome da loja. Vazio = sem frase.').setTextInputComponent(
				campo('fechamento', { longo: true, max: 300, dica: p.fechamento, valor: t.fechamento }),
			),
			rotulo('Texto do botão', 'Leva para onde a atualização aconteceu no site. Um ícone vira o emoji.').setTextInputComponent(
				campo('botao', { max: 40, obrigatorio: true, dica: p.botao, valor: t.botao }),
			),
		);
}

/** O que alguém escreveu nos textos quando não deu para salvar (para preencher de novo), por servidor e pessoa. */
const tentativasTextos = new Map<string, TextosDaAtualizacao>();

function modalCor(cor: number) {
	const padrao = corHex(padraoAtualizacoes().cor);
	return new ModalBuilder()
		.setCustomId(MODAL_ATU.cor)
		.setTitle('Cor das atualizações')
		.addTextDisplayComponents(texto('A cor da faixa do lado esquerdo dos posts quando não dá para ler a cor do banner (normalmente ela segue o banner). Vale para os próximos posts.'))
		.addLabelComponents(rotulo('Cor', `Em hexadecimal, como ${padrao}. Deixe vazio para a cor padrão.`).setTextInputComponent(campo('cor', { dica: padrao, max: 7, valor: corHex(cor) })));
}

// ---------- Interações ----------

/** Painel das Atualizações do site ("atu:"). */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('atu:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

/** Abre o painel já com a lista do site (avisando antes o Discord, porque pode demorar). */
async function abrir(i: Componente) {
	if (!temaConectado()) return mostrar(i, painelAtualizacoes(i.guild));
	await i.deferUpdate();
	let aviso: string | undefined;
	try {
		await buscarNovidades();
	} catch (e) {
		aviso = `${icone('aviso')} Não consegui ler a página Novidades do site: ${mensagemDoErro(e)}.`;
	}
	return mostrar(i, painelAtualizacoes(i.guild, aviso));
}

/** Guarda o canal das atualizações do site. */
export function definirCanalDasAtualizacoes(guild: Guild, id: string | null): string {
	const c = lerAtualizacoes(guild.id);
	c.canalId = id;
	c.ultimoErro = null;
	salvarAtualizacoes(guild.id, c);
	const problema = problemaDoCanalDosPosts(guild, c);
	return problema ? `${icone('aviso')} Canal salvo, mas falta ${problema}.` : `${icone('sucesso')} As atualizações do site vão sair em <#${id}>.`;
}

/** Guarda o cargo marcado em cada atualização. */
export function definirCargoDasAtualizacoes(guild: Guild, id: string | null): string {
	const c = lerAtualizacoes(guild.id);
	c.cargoId = id;
	salvarAtualizacoes(guild.id, c);
	return id ? `${icone('sino')} Vou marcar <@&${id}> em cada atualização.` : `${icone('sem_sino')} Não vou marcar ninguém nas atualizações.`;
}

async function tratarPainel(i: Componente) {
	const voltar = (aviso?: string) => mostrar(i, painelAtualizacoes(i.guild, aviso));
	switch (i.customId) {
		case ID_ATU.abrir:
			return abrir(i);
		case ID_ATU.voltar:
			return mostrar(i, painelProdutos(i.guild));

		case ID_ATU.ligar: {
			const cfg = lerAtualizacoes(i.guildId);
			if (cfg.ativo) {
				await i.deferUpdate();
				await ligarAtualizacoes(i.guild, false);
				return voltar(`${icone('cor_vermelho')} Atualizações do site desligadas. As mensagens que já saíram ficam no canal.`);
			}
			const falta = pendenciasDasAtualizacoes(i.guild, cfg);
			if (falta.length) return voltar(`${icone('aviso')} Para ligar falta: ${falta.join(' · ')}`);
			await i.deferUpdate();
			const r = await ligarAtualizacoes(i.guild, true);
			if (r && 'erro' in r) return voltar(`${icone('aviso')} Não liguei: ${r.erro}.`);
			const linhas =
				r && 'semSite' in r
					? [`${icone('cor_verde')} Ligado! O site não respondeu agora (${r.semSite}): quando ele responder, eu marco as atualizações que já estão lá e só mando as que entrarem depois.`]
					: [`${icone('cor_verde')} Ligado! As ${plural(r?.vistas ?? 0, 'atualização que já está', 'atualizações que já estão')} na página Novidades não viram mensagem: só as que você adicionar a partir de agora.`];
			linhas.push('-# Toque em **Prévia** para ver como as mensagens ficam.');
			return voltar(linhas.join('\n'));
		}

		case ID_ATU.canal: {
			if (!i.isChannelSelectMenu()) return;
			return voltar(definirCanalDasAtualizacoes(i.guild, i.values[0] ?? null));
		}
		case ID_ATU.cargo: {
			if (!i.isRoleSelectMenu()) return;
			const id = i.values[0] ?? null;
			if (id === i.guildId) return voltar(`${icone('aviso')} Não dá para marcar @everyone nas atualizações. Escolha um cargo comum.`);
			return voltar(definirCargoDasAtualizacoes(i.guild, id));
		}
		case ID_ATU.cor:
			if (!i.isButton()) return;
			return i.showModal(modalCor(lerAtualizacoes(i.guildId).cor));
		case ID_ATU.banner:
			if (!i.isButton()) return;
			return i.showModal(modalBanner(lerAtualizacoes(i.guildId)));
		case ID_ATU.textos: {
			if (!i.isButton()) return;
			const chave = `${i.guildId}:${i.user.id}`;
			const t = tentativasTextos.get(chave) ?? lerAtualizacoes(i.guildId).textos;
			tentativasTextos.delete(chave);
			return i.showModal(modalTextos(t));
		}
		case ID_ATU.padrao:
			return mostrar(
				i,
				painelConfirmar({
					emoji: icone('repetir'),
					titulo: 'Voltar aos textos padrão?',
					linhas: ['Os textos que você escreveu para a Nota de Atualização são apagados.', '-# Os posts que já saíram não mudam.'],
					sim: { id: ID_ATU.padraoSim, rotulo: 'Voltar ao padrão' },
					nao: { id: ID_ATU.abrir },
					emojiVoltar: icone('voltar'),
				}),
			);
		case ID_ATU.padraoSim: {
			const c = lerAtualizacoes(i.guildId);
			c.textos = { ...PADRAO_TEXTOS_ATUALIZACAO };
			salvarAtualizacoes(i.guildId, c);
			tentativasTextos.delete(`${i.guildId}:${i.user.id}`);
			return voltar(`${icone('repetir')} Os textos da Nota de Atualização voltaram ao padrão. Vale para os próximos posts.`);
		}
		case ID_ATU.animacao: {
			if (!i.isButton()) return;
			const c = lerAtualizacoes(i.guildId);
			c.animacao = !c.animacao;
			salvarAtualizacoes(i.guildId, c);
			return voltar(
				c.animacao
					? `${icone('video')} Animação ligada: os próximos posts levam a demonstração animada da atualização (GIF) como banner.`
					: `${icone('video')} Animação desligada: os próximos posts usam o banner (ou a imagem do produto).`,
			);
		}

		case ID_ATU.previa: {
			await i.deferUpdate();
			const r = await previaDaNovidade(i.guild);
			if ('erro' in r) return voltar(`${icone('aviso')} Sem prévia: ${r.erro}.`);
			await i.followUp({
				components: [texto(`-# ${icone('olho')} Prévia com **${trecho(r.nome, 80)}** (a atualização mais nova do site): é assim que as mensagens vão aparecer.`), ...r.post.components],
				files: r.post.files,
				flags: PRIVADA,
				allowedMentions: { parse: [] },
			});
			return;
		}

		case ID_ATU.postar: {
			if (!i.isStringSelectMenu()) return;
			const id = i.values[0];
			if (!id) return;
			await i.deferUpdate();
			const r = await postarAgora(i.guild, id);
			return voltar('erro' in r ? `${icone('aviso')} Não consegui postar: ${r.erro}.` : `${icone('sucesso')} Postei **${trecho(r.nome, 80)}**: [ver a mensagem](${r.url}).`);
		}

		case ID_ATU.tema: {
			if (!i.isButton()) return;
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
			if (origemDoTokenDoTema() === 'env') return voltar(TOKEN_NO_ENV());
			return i.showModal(modalTema(origemDoTokenDoTema() === 'painel'));
		}
		case ID_ATU.temaTirar: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
			if (origemDoTokenDoTema() === 'painel') {
				desconectarTema();
				esquecerNovidades();
			}
			return voltar(`${icone('cor_vermelho')} Tema desconectado. As atualizações do site param até o tema ser conectado de novo.`);
		}
	}
}

/** Os textos da Nota de Atualização: só o botão é obrigatório. Uma palavra que eu não conheço sai como está (eu aviso). */
function salvarTextos(i: ModalSubmitInteraction<'cached'>) {
	const ler = (k: ParteDoTexto) => i.fields.getTextInputValue(k).replace(/\s+/g, ' ').trim();
	const fechamento = i.fields
		.getTextInputValue('fechamento')
		.split('\n')
		.map((l) => l.replace(/\s+/g, ' ').trim())
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	const t: TextosDaAtualizacao = { titulo: ler('titulo'), saudacao: ler('saudacao'), secao: ler('secao'), fechamento, botao: ler('botao') };
	if (!t.botao) {
		tentativasTextos.set(`${i.guildId}:${i.user.id}`, t);
		return mostrar(i, painelAtualizacoes(i.guild, `${icone('aviso')} Nada mudou: escreva o texto do botão. Toque em **Editar textos** de novo: o que você escreveu foi guardado.`));
	}
	const c = lerAtualizacoes(i.guildId);
	c.textos = t;
	salvarAtualizacoes(i.guildId, c);
	const conhecidas = new Set<string>(PALAVRAS_DA_ATUALIZACAO.map(([palavra]) => palavra.slice(1, -1)));
	// Do jeito que o post troca: em minúsculas, tudo em maiúsculas ({LOJA}) e o {secao} de qualquer jeito
	const conhece = (p: string) => conhecidas.has(p) || (p === p.toUpperCase() && conhecidas.has(p.toLowerCase())) || p.toLowerCase() === 'secao';
	const estranhas = [...new Set(Object.values(t).flatMap((v) => [...v.matchAll(/\{([\p{L}\p{N}_]{1,20})\}/gu)].map((m) => m[1])))].filter((p) => !conhece(p));
	const nomes = estranhas.map((p) => {
		const certa = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
		return conhecidas.has(certa) ? `\`{${p}}\` (use \`{${certa}}\`)` : `\`{${p}}\``;
	});
	const linhas = [`${icone('sucesso')} Textos salvos. Vale para os próximos posts: toque em **Prévia** para ver como ficam.`];
	if (nomes.length === 1) linhas.push(`-# ${icone('aviso')} Não conheço ${nomes[0]}: ela sai do jeito que está.`);
	else if (nomes.length) linhas.push(`-# ${icone('aviso')} Não conheço ${nomes.slice(0, 5).join(', ')}${nomes.length > 5 ? ` e mais ${nomes.length - 5}` : ''}: elas saem do jeito que estão.`);
	return mostrar(i, painelAtualizacoes(i.guild, linhas.join('\n')));
}

/** O token colado no formulário: confere na Ereemby antes de guardar. Vazio desconecta (perguntando antes). */
async function salvarToken(i: ModalSubmitInteraction<'cached'>) {
	const voltar = (aviso: string) => mostrar(i, painelAtualizacoes(i.guild, aviso));
	if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
	if (origemDoTokenDoTema() === 'env') return voltar(TOKEN_NO_ENV());
	const valor = i.fields.getTextInputValue('token').trim();
	if (!valor) {
		if (origemDoTokenDoTema() !== 'painel') return voltar(`${icone('aviso')} Cole o token do tema para conectar.`);
		return mostrar(
			i,
			painelConfirmar({
				emoji: icone('novidades'),
				titulo: 'Desconectar o tema?',
				linhas: ['As atualizações do site param de sair no canal até o tema ser conectado de novo.', '-# As configurações continuam salvas. Para conectar de novo, será preciso gerar e colar um token do tema.'],
				sim: { id: ID_ATU.temaTirar, rotulo: 'Desconectar tema' },
				nao: { id: ID_ATU.abrir },
				emojiVoltar: icone('voltar'),
			}),
		);
	}
	const token = lerTokenDoTema(valor);
	if (!token) return voltar(`${icone('aviso')} Isso não parece um token do tema: copie de novo o código que vem depois de \`ereemby login\`.`);
	await i.deferUpdate();
	try {
		const { arquivo } = await conectarTema(token);
		esquecerNovidades();
		const doSite = await buscarNovidades({ atualizar: true }).catch(() => null);
		if (doSite) return voltar(`${icone('sucesso')} Tema conectado! Achei ${plural(doSite.novidades.length, 'atualização', 'atualizações')} na página Novidades (\`${doSite.arquivo}\`).`);
		return voltar(
			arquivo
				? `${icone('sucesso')} Tema conectado, mas não consegui ler a lista de novidades em \`${arquivo}\` agora: tento de novo nas próximas olhadas.`
				: `${icone('aviso')} Tema conectado, mas não achei nele o arquivo da página Novidades (um script com “novidades” no nome e a lista RN_NOVIDADES).`,
		);
	} catch (e) {
		return voltar(`${icone('aviso')} Não consegui conectar o tema: ${mensagemDoErro(e)}.`);
	}
}

const nomeDoLink = (url: URL) => {
	try {
		return decodeURIComponent(url.pathname.split('/').pop() || 'banner');
	} catch {
		return 'banner';
	}
};

/** O banner: um arquivo enviado (ou um anexo do Discord, que expira) fica guardado no bot; um link direto, só o link. */
async function salvarBanner(i: ModalSubmitInteraction<'cached'>) {
	const link = i.fields.getTextInputValue('link').trim();
	const arquivo = i.fields.getUploadedFiles('arquivo')?.first();
	const aplicar = (banner: ConfigAtualizacoes['banner'], aviso: string) => {
		// Lê de novo e salva logo depois de guardar a imagem (sem nada no meio), para ela não ser apagada como sobra
		const c = lerAtualizacoes(i.guildId);
		c.banner = banner;
		salvarAtualizacoes(i.guildId, c);
		return mostrar(i, painelAtualizacoes(i.guild, aviso));
	};
	if (marcado(i, 'tirar')) return aplicar(null, `${icone('proibido')} Banner tirado: os posts usam a imagem do produto de cada atualização (quando tiver).`);
	try {
		if (arquivo) {
			if (arquivo.size > LIMITE_IMAGEM_MB * 1024 * 1024) throw new ErroDeUsuario(`a imagem passa de ${LIMITE_IMAGEM_MB} MB`);
			await i.deferUpdate();
			const { dados, extensao } = await baixarImagem(arquivo.url);
			return aplicar({ arquivo: guardarImagem(dados, extensao), nome: arquivo.name }, `${icone('imagem')} Banner salvo: **${trecho(arquivo.name, 60)}**.`);
		}
		if (!link) return mostrar(i, painelAtualizacoes(i.guild));
		const url = lerLink(link);
		if (!url) throw new ErroDeUsuario('o link precisa ser um endereço completo, começando com https://');
		if (ehAnexoDoDiscord(url)) {
			// Links de anexos do Discord expiram: baixa e guarda a imagem
			await i.deferUpdate();
			const { dados, extensao } = await baixarImagem(url.toString());
			return aplicar({ arquivo: guardarImagem(dados, extensao), nome: nomeDoLink(url) }, `${icone('imagem')} Banner salvo: **${trecho(nomeDoLink(url), 60)}**.`);
		}
		if (!ehLinkDeImagem(url)) throw new ErroDeUsuario('use um link direto que termine em .png, .jpg, .gif ou .webp, ou envie o arquivo');
		return aplicar({ url: url.href }, `${icone('imagem')} Banner salvo.`);
	} catch (e) {
		if (!(e instanceof ErroDeUsuario)) console.error('Erro ao salvar o banner das atualizações:', e);
		return mostrar(i, painelAtualizacoes(i.guild, `${icone('aviso')} Não consegui usar a imagem: ${explicarErro(e)}.`));
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage()) return;
	switch (i.customId) {
		case MODAL_ATU.tema:
			return salvarToken(i);
		case MODAL_ATU.banner:
			return salvarBanner(i);
		case MODAL_ATU.textos:
			return salvarTextos(i);
		case MODAL_ATU.cor: {
			const valor = i.fields.getTextInputValue('cor').trim();
			const cor = valor ? lerCorHex(valor) : padraoAtualizacoes().cor;
			if (cor === null) return mostrar(i, painelAtualizacoes(i.guild, `${icone('aviso')} “${trecho(valor, 20)}” não é uma cor. Use o formato #F59E0B.`));
			const c = lerAtualizacoes(i.guildId);
			c.cor = cor;
			salvarAtualizacoes(i.guildId, c);
			return mostrar(i, painelAtualizacoes(i.guild, `${icone('aparencia')} Cor das atualizações: \`${corHex(cor)}\`${valor ? '' : ' (a padrão)'}. Vale para os próximos posts.`));
		}
	}
}
