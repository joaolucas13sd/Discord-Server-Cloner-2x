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
import type { ConfigAtualizacoes } from '../tipos';
import {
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
import { PRIVADA } from './cartoes';
import { ErroDaLoja, lojaConfigurada } from './ereemby';
import { ID_ATU, MODAL_ATU } from './ids';
import { dataPorExtenso } from './novidades';
import { avisoDoCargo, painelProdutos } from './painel';
import { problemaDoCanal } from './produtos';
import { comoConectarOTema, conectarTema, desconectarTema, lerTokenDoTema, origemDoTokenDoTema, temaConectado } from './tema';

/** Painel das Atualizações do site (/painel → Produtos → Atualizações do site). */

const segundos = (ms: number) => Math.floor(ms / 1000);
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
const mensagemDoErro = (e: unknown) => (e instanceof ErroDaLoja ? e.message : explicarErro(e));

const SO_O_DONO = () => `${icone('cadeado')} Só o dono do bot (a conta dona do aplicativo no Developer Portal) conecta o tema: o token vale para o bot inteiro.`;
const TOKEN_NO_ENV = () => `${icone('info')} O token do tema em uso está no .env (EREEMBY_THEME_TOKEN) e vale mais que o do painel. Para trocar, mude ele lá e reinicie o bot.`;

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
		'-# Cada atualização nova na página **Novidades** do site vira uma mensagem no canal escolhido, no estilo de change-log, com o botão **Conferir Atualização**: ele leva para onde a atualização aconteceu no site.',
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
		secao(`${icone('imagem')} **Banner:** ${descricaoDoBanner(cfg)}\n-# A imagem grande de cada post.`, botao(ID_ATU.banner, 'Mudar banner', { emoji: icone('editar') })),
		secao(`${icone('aparencia')} **Cor da barra:** \`${corHex(cfg.cor)}\`\n-# A faixa colorida do lado esquerdo do post.`, botao(ID_ATU.cor, 'Mudar cor', { emoji: icone('editar') })),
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
					.setDisabled(!!problemaDoCanal(guild, cfg)),
			),
		);
	}
	if (cfg.historico.length) {
		itens.push(
			separador(),
			texto(`${icone('logs')} **Últimos posts**\n${cfg.historico.map((h) => `<t:${segundos(h.em)}:d> **${trecho(h.nome, 60)}** · [ver](${h.url})`).join('\n')}`),
		);
	}
	if (!temaConectado()) itens.push(texto(`-# ${icone('chave')} ${comoConectarOTema()}`));
	else if (doSite) itens.push(texto(`-# ${icone('chave')} Tema conectado: ${plural(doSite.novidades.length, 'atualização', 'atualizações')} na página Novidades (\`${doSite.arquivo}\`).`));
	if (falta.length) itens.push(texto(`-# ${icone('aviso')} Para funcionar falta: ${falta.join(' · ')}`));

	const botoes = [
		botao(ID_ATU.voltar, 'Voltar', { emoji: icone('voltar') }),
		// A prévia não precisa do canal: só do site (tema) e da loja (links e imagens)
		botao(ID_ATU.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho'), desativado: !temaConectado() || !lojaConfigurada() }),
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

function modalCor(cor: number) {
	const padrao = corHex(padraoAtualizacoes().cor);
	return new ModalBuilder()
		.setCustomId(MODAL_ATU.cor)
		.setTitle('Cor das atualizações')
		.addTextDisplayComponents(texto('A cor da faixa do lado esquerdo dos posts. Vale para os próximos posts.'))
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
			const c = lerAtualizacoes(i.guildId);
			c.canalId = i.values[0] ?? null;
			c.ultimoErro = null;
			salvarAtualizacoes(i.guildId, c);
			const problema = problemaDoCanal(i.guild, c);
			return voltar(problema ? `${icone('aviso')} Canal salvo, mas falta ${problema}.` : `${icone('sucesso')} As atualizações do site vão sair em <#${c.canalId}>.`);
		}
		case ID_ATU.cargo: {
			if (!i.isRoleSelectMenu()) return;
			const id = i.values[0] ?? null;
			if (id === i.guildId) return voltar(`${icone('aviso')} Não dá para marcar @everyone nas atualizações. Escolha um cargo comum.`);
			const c = lerAtualizacoes(i.guildId);
			c.cargoId = id;
			salvarAtualizacoes(i.guildId, c);
			return voltar(id ? `${icone('sino')} Vou marcar <@&${id}> em cada atualização.` : `${icone('sem_sino')} Não vou marcar ninguém nas atualizações.`);
		}
		case ID_ATU.cor:
			if (!i.isButton()) return;
			return i.showModal(modalCor(lerAtualizacoes(i.guildId).cor));
		case ID_ATU.banner:
			if (!i.isButton()) return;
			return i.showModal(modalBanner(lerAtualizacoes(i.guildId)));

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
	}
}

/** O token colado no formulário: confere na Ereemby antes de guardar. Vazio desconecta. */
async function salvarToken(i: ModalSubmitInteraction<'cached'>) {
	const voltar = (aviso: string) => mostrar(i, painelAtualizacoes(i.guild, aviso));
	if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
	if (origemDoTokenDoTema() === 'env') return voltar(TOKEN_NO_ENV());
	const valor = i.fields.getTextInputValue('token').trim();
	if (!valor) {
		if (origemDoTokenDoTema() !== 'painel') return voltar(`${icone('aviso')} Cole o token do tema para conectar.`);
		desconectarTema();
		esquecerNovidades();
		return voltar(`${icone('cor_vermelho')} Tema desconectado. As atualizações do site param até o tema ser conectado de novo.`);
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
