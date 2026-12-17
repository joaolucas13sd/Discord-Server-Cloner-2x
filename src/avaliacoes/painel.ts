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
import { explicarErro } from '../util/validacao';
import { contextoDasAvaliacoes, erroDaLeituraAtual, liberadosDo, ligarAvaliacoes, pendenciasDosFeedbacks, postarUltimas } from './canal';
import { lerAvaliacoesDoServidor, salvarAvaliacoesDoServidor, type ConfigAvaliacoes } from './dados';
import { ID_AVS, MODAL_AVS } from './ids';
import { mensagemDaAvaliacao, motivoParaFicarDeFora, passaNosFiltros, type ContextoDaAvaliacao } from './mensagem';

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

export function painelAvaliacoes(guild: Guild, aviso?: string): Painel {
	const cfg = lerAvaliacoesDoServidor(guild.id);
	const falta = pendenciasDosFeedbacks(guild, cfg);
	const topo = [
		`## ${icone('estrela_cheia')} Feedbacks do site`,
		'-# Cada avaliação nova aprovada na loja vira uma mensagem no canal escolhido, com o banner do produto, a nota em corações, quem avaliou, o comentário, as fotos e a data com o nome do produto.',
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
		secaoDaChave(),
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
		linha(botao(ID_AVS.voltar, 'Voltar', { emoji: icone('voltar') }), botao(ID_AVS.previa, 'Prévia', { estilo: ButtonStyle.Primary, emoji: icone('olho') })),
	);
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

/** A chave colada no formulário: confere na Ereemby antes de guardar. Vazio tira a chave. */
async function usarChavePublica(i: ModalSubmitInteraction<'cached'>): Promise<string> {
	if (!(await ehDonoDoBot(i.client, i.user.id))) return SO_O_DONO();
	if (origemDaChavePublica() === 'env') return CHAVE_NO_ENV();
	const chave = i.fields.getTextInputValue('chave').trim();
	if (!chave) {
		if (origemDaChavePublica() !== 'painel') return `${icone('aviso')} Cole a chave pública da loja (começa com pk_).`;
		desconectarChavePublica();
		return `${icone('cor_vermelho')} Chave pública tirada. Os feedbacks do site param até alguém colocar outra.`;
	}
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
	if (temChavePublica()) {
		try {
			const recentes = await buscarAvaliacoes({ maxPaginas: 1, porPagina: 50 });
			const liberados = liberadosDo(i.guildId);
			const real = recentes.find((a) => passaNosFiltros(a, cfg) && !motivoParaFicarDeFora(a, ctx.catalogo, liberados));
			if (real) return { a: real, nota: 'Prévia com a avaliação mais nova do site que passa nos filtros (só você está vendo).' };
			motivo = recentes.length ? 'nenhuma das mais novas do site passa nos filtros' : 'o site ainda não tem avaliações aprovadas';
		} catch (e) {
			motivo = `não consegui ler as avaliações: ${mensagemDoErro(e)}`;
		}
	} else motivo = 'falta a chave pública da loja';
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
			const c = lerAvaliacoesDoServidor(i.guildId);
			c.canalId = i.values[0] ?? null;
			c.ultimoErro = null;
			salvarAvaliacoesDoServidor(i.guildId, c);
			const falta = pendenciasDosFeedbacks(i.guild, c);
			return voltar(falta.length ? `${icone('aviso')} Canal salvo, mas falta ${falta.join(' e ')}.` : `${icone('sucesso')} Os feedbacks vão aparecer em <#${c.canalId}>.`);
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

		case ID_AVS.chave: {
			if (!(await ehDonoDoBot(i.client, i.user.id))) return voltar(SO_O_DONO());
			if (origemDaChavePublica() === 'env') return voltar(CHAVE_NO_ENV());
			return i.showModal(modalChavePublica(origemDaChavePublica() === 'painel'));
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
				const msg = mensagemDaAvaliacao(a, ctx, cfg);
				// A mesma mensagem do canal, só que privada (com a nota da prévia em cima)
				await i.followUp({
					components: [texto(`-# ${icone('olho')} ${nota}`), ...msg.components],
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
	if (i.customId === MODAL_AVS.chave) return mostrar(i, painelAvaliacoes(i.guild, await usarChavePublica(i)));
}
