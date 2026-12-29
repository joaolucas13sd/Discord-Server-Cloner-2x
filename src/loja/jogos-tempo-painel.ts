import { ButtonStyle, ModalBuilder, type Guild, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { icone } from '../emojis';
import { lerDuracao } from '../leilao/dados';
import { plural, segundos } from '../util/texto';
import { botao, campo, canalDeTexto, container, linha, lista, maiuscula, mostrar, opcao, painel, rotulo, secao, separador, texto, trecho, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { buscarCatalogo, lojaConfigurada } from './ereemby';
import { ID_JGT, ID_PROD, MODAL_JGT } from './ids';
import {
	MAX_INTERVALO,
	MAX_POR_POSTAGEM,
	MIN_INTERVALO,
	cadaQuanto,
	jogosParaPostar,
	ligarJogosNoTempo,
	mudarIntervaloDosJogos,
	pendenciasDosJogos,
	postarJogosDaVez,
	type ResultadoDosJogos,
} from './jogos-tempo';
import { lerJogosNoTempo, mudarJogosNoTempo } from './jogos-tempo-dados';
import { lerProdutos } from './produtos';

/** Painel da postagem automática de jogos (/painel → Produtos → Jogos → Postagem automática). */

const HORAS = [1, 2, 3, 6, 12, 24, 48, 72, 168] as const;
const OUTRO = 'outro';

export function painelJogosNoTempo(guild: Guild, aviso?: string): Painel {
	const cfg = lerJogosNoTempo(guild.id);
	const jogos = lerProdutos(guild.id).jogos;
	const falta = pendenciasDosJogos(guild);
	const topo = [
		`## ${icone('cronometro')} Postagem automática de jogos`,
		'-# De tempos em tempos eu posto jogos da loja no canal, com a capa, as unidades e o botão **Comprar Agora**. Só entram jogos com estoque, e um jogo só se repete depois que todos os outros já saíram.',
	];
	if (aviso) topo.push(aviso);

	let status = cfg.ativo
		? `${icone('cor_verde')} **Ligada** · ${cadaQuanto(cfg.intervaloMin)}${cfg.proxima ? `\n-# A próxima sai <t:${segundos(cfg.proxima)}:R>.` : ''}`
		: `${icone('cor_vermelho')} **Desligada**\n-# ${falta.length ? `Falta: ${falta.join(' · ')}.` : 'Tudo pronto: toque em **Ligar** e a primeira sai na hora.'}`;
	if (cfg.ultimoErro) status += `\n-# ${icone('aviso')} Problema <t:${segundos(cfg.ultimoErro.em)}:R>: ${trecho(cfg.ultimoErro.motivo, 160)}`;

	const minutos: number[] = HORAS.map((h) => h * 60);
	if (!minutos.includes(cfg.intervaloMin)) minutos.push(cfg.intervaloMin);
	minutos.sort((a, b) => a - b);

	const canal = canalDeTexto(guild, jogos.canalId);
	const cat = buscarCatalogo.agora();
	const aVenda = cat && jogos.produtos.length ? jogosParaPostar(guild, cat) : null;
	const jaSairam = new Set(cfg.postados);
	const daLoja = [`${icone('jogo')} **Jogos e canal**`, `-# Os mesmos dos posts de Jogos: o canal ${canal ?? '(ainda não escolhido)'}, os produtos, a aparência e o cargo marcado. Para mudar, toque em **Voltar**.`];
	if (aVenda) daLoja.push(`-# ${plural(aVenda.length, 'jogo com estoque', 'jogos com estoque')} agora · ${plural(aVenda.filter((x) => !jaSairam.has(x.id)).length, 'ainda não saiu', 'ainda não saíram')}.`);

	const itens: ItemDoContainer[] = [
		texto(topo.join('\n')),
		separador(),
		secao(
			status,
			cfg.ativo
				? botao(ID_JGT.ligar, 'Desligar', { estilo: ButtonStyle.Danger, emoji: icone('ligar') })
				: botao(ID_JGT.ligar, 'Ligar', { estilo: ButtonStyle.Success, emoji: icone('ligar'), desativado: falta.length > 0 }),
		),
		separador(),
		texto(`${icone('repetir')} **De quanto em quanto tempo**`),
		linha(
			lista(
				ID_JGT.intervalo,
				...minutos.map((m) => opcao(String(m), maiuscula(cadaQuanto(m)), { emoji: icone('repetir'), padrao: m === cfg.intervaloMin })),
				opcao(OUTRO, 'Outro tempo…', { emoji: icone('editar'), descricao: 'Escreva o tempo que quiser' }),
			).setPlaceholder('De quanto em quanto tempo'),
		),
		texto(`${icone('enviar')} **Jogos por postagem**`),
		linha(
			lista(
				ID_JGT.quantidade,
				...Array.from({ length: MAX_POR_POSTAGEM }, (_, k) => opcao(String(k + 1), plural(k + 1, 'jogo por vez', 'jogos por vez'), { emoji: icone('jogo'), padrao: k + 1 === cfg.quantidade })),
			).setPlaceholder('Quantos jogos por vez'),
		),
		separador(),
		texto(daLoja.join('\n')),
	];
	if (jogos.historico.length) itens.push(texto(`${icone('logs')} **Últimos posts**\n${jogos.historico.map((h) => `<t:${segundos(h.em)}:f> **${trecho(h.nome, 60)}** · [ver](${h.url})`).join('\n')}`));
	return painel(
		container(itens),
		linha(
			botao(`${ID_PROD.tipo}:jogos`, 'Voltar', { emoji: icone('voltar') }),
			botao(ID_JGT.postar, 'Postar agora', { estilo: ButtonStyle.Primary, emoji: icone('enviar'), desativado: falta.length > 0 }),
		),
	);
}

const modalIntervalo = () =>
	new ModalBuilder()
		.setCustomId(MODAL_JGT.intervalo)
		.setTitle('De quanto em quanto tempo')
		.addLabelComponents(
			rotulo('Tempo entre as postagens', 'Ex.: 36 horas, 1h30, 45 minutos, 5 dias. Só o número conta como horas.').setTextInputComponent(campo('tempo', { dica: '36 horas', max: 40 })),
		);

/** O tempo escrito, em minutos ("36" são 36 horas), ou null se não deu para entender. */
export function lerIntervalo(escrito: string): number | null {
	const t = escrito.trim();
	const ms = lerDuracao(/^\d+$/.test(t) ? `${t} horas` : t);
	return ms === null ? null : Math.round(ms / 60_000);
}

function avisoDoResultado(r: ResultadoDosJogos | null, antes: string): string {
	if (!r || 'erro' in r) return `${icone('aviso')} ${antes}: ${r?.erro ?? 'tente de novo'}.`;
	return `${icone('sucesso')} Postei ${r.postados.map((p) => `[${trecho(p.nome.replace(/[[\]]/g, ''), 60)}](${p.url})`).join(', ')}.`;
}

function salvarIntervalo(guildId: string, minutos: number): string {
	const c = mudarIntervaloDosJogos(guildId, minutos);
	return `${icone('repetir')} Os jogos saem ${cadaQuanto(minutos)}.${c.ativo && c.proxima ? ` A próxima: <t:${segundos(c.proxima)}:R>.` : ''}`;
}

/** Painel da postagem automática de jogos ("jgt:"): mesma permissão dos Produtos. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('jgt:')) return false;
	if (i.isModalSubmit()) await tratarModal(i);
	else await tratarPainel(i);
	return true;
}

async function tratarPainel(i: Componente) {
	const voltar = (aviso?: string) => mostrar(i, painelJogosNoTempo(i.guild, aviso));
	switch (i.customId) {
		case ID_JGT.abrir: {
			if (!lojaConfigurada()) return voltar();
			await i.deferUpdate();
			const erro = await buscarCatalogo().then(
				() => undefined,
				(e: unknown) => `${icone('aviso')} Não consegui ler a loja: ${explicarErro(e)}.`,
			);
			return voltar(erro);
		}
		case ID_JGT.ligar: {
			await i.deferUpdate();
			if (lerJogosNoTempo(i.guildId).ativo) {
				await ligarJogosNoTempo(i.guild, false);
				return voltar(`${icone('cor_vermelho')} Postagem automática desligada. Os posts que já saíram ficam no canal.`);
			}
			return voltar(avisoDoResultado(await ligarJogosNoTempo(i.guild, true), 'Não liguei'));
		}
		case ID_JGT.postar:
			await i.deferUpdate();
			return voltar(avisoDoResultado(await postarJogosDaVez(i.guild), 'Não consegui postar'));
		case ID_JGT.intervalo: {
			const [valor] = (i as StringSelectMenuInteraction<'cached'>).values;
			if (valor === OUTRO) return i.showModal(modalIntervalo());
			const minutos = Number(valor);
			if (!Number.isInteger(minutos) || minutos < MIN_INTERVALO || minutos > MAX_INTERVALO) return;
			return voltar(salvarIntervalo(i.guildId, minutos));
		}
		case ID_JGT.quantidade: {
			const n = Number((i as StringSelectMenuInteraction<'cached'>).values[0]);
			if (!Number.isInteger(n) || n < 1 || n > MAX_POR_POSTAGEM) return;
			mudarJogosNoTempo(i.guildId, (c) => (c.quantidade = n));
			return voltar(`${icone('sucesso')} ${plural(n, 'jogo', 'jogos')} por postagem.`);
		}
	}
}

async function tratarModal(i: ModalSubmitInteraction<'cached'>) {
	if (!i.isFromMessage() || i.customId !== MODAL_JGT.intervalo) return;
	const escrito = i.fields.getTextInputValue('tempo');
	const minutos = lerIntervalo(escrito);
	const problema =
		minutos === null
			? `Não entendi “${trecho(escrito.trim(), 30)}”. Escreva como 36 horas, 1h30 ou 5 dias`
			: minutos < MIN_INTERVALO
				? `O menor tempo é ${MIN_INTERVALO} minutos`
				: minutos > MAX_INTERVALO
					? 'O maior tempo é 30 dias'
					: null;
	return mostrar(i, painelJogosNoTempo(i.guild, problema ? `${icone('aviso')} ${problema}.` : salvarIntervalo(i.guildId, minutos!)));
}
