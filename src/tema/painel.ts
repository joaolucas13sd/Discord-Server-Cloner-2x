import {
	ButtonStyle,
	MediaGalleryBuilder,
	type AttachmentPayload,
	type ButtonBuilder,
	type ChatInputCommandInteraction,
} from 'discord.js';
import {
	CORES_DO_TEMA,
	corDoTema,
	ehCorDoTema,
	escolherCorDosIcones,
	icone,
	lerTemaDosIcones,
	situacaoDosIcones,
	type CorDoTema,
} from '../emojis';
import { lojaConfigurada } from '../loja/ereemby';
import { modalChave, usarChaveDoFormulario } from '../loja/painel';
import { ID_PAINEL } from '../painel/ids';
import { painelConfiguracoes } from '../painel/configuracoes';
import { ehDonoDoBot, podeUsar } from '../permissoes';
import { FLAGS_PAINEL, FLAGS_PAINEL_NOVO, botao, container, linha, painel, separador, texto, trecho, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { NOME_DO_BANNER, bannerDoTema } from './banner';
import { ID_TEMA, MODAL_TEMA, ehOrigemDoTema, type OrigemDoTema } from './ids';

/**
 * Tema da loja: a cor de todos os ícones do bot. Aparece sozinho no primeiro /painel do dono e
 * fica em Configurações → Tema da loja. Depois da primeira escolha, o bot pede a chave da loja.
 */

export type PainelDoTema = Painel & { files: AttachmentPayload[] };

interface OpcoesDoTema {
	origem: OrigemDoTema;
	/** Dono do servidor ou do bot: a cor vale para o bot inteiro. */
	podeMudar: boolean;
	/** O dono do bot, com a loja ainda sem chave: aparece o Conectar a loja. */
	podeConectar: boolean;
	aviso?: string;
}

const nomeDaCor = (c: CorDoTema) => CORES_DO_TEMA[c].nome;

export function painelTema(o: OpcoesDoTema): PainelDoTema {
	const tema = lerTemaDosIcones();
	const cor = tema.cor;
	const s = situacaoDosIcones();
	const topo = [
		`## ${icone('aparencia')} Tema da loja`,
		'Escolha a cor dos ícones do bot: todos eles (nos painéis, nos botões e nas mensagens) ficam dessa cor.',
	];
	if (o.origem === 'inicio') topo.push('-# Dá para trocar quando quiser em **Configurações → Tema da loja**.');

	const linhas = [`${icone(`tema_${cor}`)} **Cor escolhida:** ${nomeDaCor(cor)}`];
	if (s.andamento) {
		linhas.push(`${icone('ampulheta')} Pintando os ícones de **${nomeDaCor(s.andamento.cor)}**: ${s.andamento.feitos} de ${s.andamento.total}. Eles trocam todos juntos quando terminar.`);
	} else if (s.falha?.cor === cor) {
		linhas.push(`${icone('aviso')} Não consegui pintar todos os ícones de ${nomeDaCor(cor)} (${trecho(s.falha.motivo, 120)}). Toque na cor de novo para tentar.`);
	} else if (s.emUso && s.emUso !== cor) {
		linhas.push(`${icone('ampulheta')} Preparando os ícones de **${nomeDaCor(cor)}**…`);
	} else if (s.emUso === cor) {
		linhas.push(`${icone('sucesso')} Todos os ícones estão em **${nomeDaCor(cor)}**.`);
	}
	if (!o.podeMudar) linhas.push(`${icone('cadeado')} Só o dono do servidor ou do bot troca o tema: ele vale para o bot inteiro.`);
	if (o.origem === 'inicio') {
		if (lojaConfigurada()) linhas.push(`${icone('loja')} Loja da Ereemby conectada.`);
		else if (o.podeConectar) linhas.push(`${icone('chave')} **Próximo passo:** conecte a sua loja da Ereemby em **Conectar a loja**, com a chave da API.`);
		else linhas.push(`-# ${icone('info')} A loja da Ereemby é conectada pelo dono do bot, em **Produtos → Conectar loja**.`);
	}
	if (o.aviso) linhas.push(o.aviso);

	const itens: ItemDoContainer[] = [
		new MediaGalleryBuilder().addItems((m) => m.setURL(`attachment://${NOME_DO_BANNER}`).setDescription('Tema da loja')),
		texto(topo.join('\n')),
		separador(),
		texto(linhas.join('\n')),
	];
	// As cores, 4 por fileira; a escolhida fica destacada
	const cores = Object.keys(CORES_DO_TEMA) as CorDoTema[];
	for (let k = 0; k < cores.length; k += 4) {
		itens.push(
			linha(
				...cores.slice(k, k + 4).map((c) =>
					botao(`${ID_TEMA.cor}:${c}:${o.origem}`, nomeDaCor(c), {
						estilo: c === cor ? ButtonStyle.Primary : ButtonStyle.Secondary,
						emoji: icone(`tema_${c}`),
						desativado: !o.podeMudar,
					}),
				),
			),
		);
	}

	const botoes: ButtonBuilder[] = [
		o.origem === 'inicio'
			? botao(ID_PAINEL.inicio, 'Continuar para o painel', { estilo: ButtonStyle.Success, emoji: icone('seta_direita') })
			: botao(ID_TEMA.voltar, 'Voltar', { emoji: icone('voltar') }),
	];
	if (s.andamento || (s.emUso !== cor && s.falha?.cor !== cor)) botoes.push(botao(`${ID_TEMA.ver}:${o.origem}`, 'Atualizar', { emoji: icone('repetir') }));
	if (o.podeConectar) botoes.push(botao(`${ID_TEMA.conectar}:${o.origem}`, 'Conectar a loja', { estilo: ButtonStyle.Primary, emoji: icone('loja') }));
	return {
		...painel(container(itens, corDoTema()), linha(...botoes)),
		files: [{ attachment: bannerDoTema(cor), name: NOME_DO_BANNER }],
	};
}

type QuemPede = Interacao | ChatInputCommandInteraction<'cached'>;

/** O que a pessoa pode fazer no Tema da loja. */
async function permissoesDoTema(i: QuemPede, origem: OrigemDoTema, aviso?: string): Promise<OpcoesDoTema> {
	const dono = await ehDonoDoBot(i.client, i.user.id);
	return { origem, aviso, podeMudar: dono || i.user.id === i.guild.ownerId, podeConectar: dono && !lojaConfigurada() };
}

/** Mostra o Tema da loja no lugar do painel atual (o banner antigo sai, o do tema entra). */
async function mostrarTema(i: Interacao, origem: OrigemDoTema, aviso?: string) {
	const p = painelTema(await permissoesDoTema(i, origem, aviso));
	if (i.isModalSubmit() || i.deferred || i.replied) {
		if (!i.deferred && !i.replied) await i.deferUpdate();
		return i.editReply({ ...p, attachments: [], flags: FLAGS_PAINEL });
	}
	return i.update({ ...p, attachments: [], flags: FLAGS_PAINEL });
}

/**
 * No primeiro /painel (enquanto ninguém escolheu o tema), o dono do servidor ou do bot vê a escolha
 * do tema antes do painel. Devolve true se mostrou.
 */
export async function abrirTemaNaPrimeiraVez(i: ChatInputCommandInteraction<'cached'>): Promise<boolean> {
	if (lerTemaDosIcones().escolhido || !podeUsar(i.member, 'configuracoes', i.memberPermissions)) return false;
	const opcoes = await permissoesDoTema(i, 'inicio');
	if (!opcoes.podeMudar) return false;
	await i.reply({ ...painelTema(opcoes), flags: FLAGS_PAINEL_NOVO });
	return true;
}

/** Botões do Tema da loja ("tema:") e o formulário da chave. */
export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (!i.customId.startsWith('tema:')) return false;
	const partes = i.customId.split(':');
	if (i.isModalSubmit()) {
		if (`${partes[0]}:${partes[1]}:${partes[2]}` === MODAL_TEMA.chave) {
			const origem = ehOrigemDoTema(partes[3]) ? partes[3] : 'cfg';
			await mostrarTema(i, origem, await usarChaveDoFormulario(i));
		}
		return true;
	}
	const acao = `${partes[0]}:${partes[1]}`;
	switch (acao) {
		case ID_TEMA.abrir:
			await mostrarTema(i, 'cfg');
			break;
		case ID_TEMA.voltar:
			await i.update({ ...painelConfiguracoes(i.member, i.memberPermissions), attachments: [], flags: FLAGS_PAINEL });
			break;
		case ID_TEMA.ver:
			await mostrarTema(i, ehOrigemDoTema(partes[2]) ? partes[2] : 'cfg');
			break;
		case ID_TEMA.conectar: {
			const origem = ehOrigemDoTema(partes[2]) ? partes[2] : 'cfg';
			const opcoes = await permissoesDoTema(i, origem);
			if (!opcoes.podeConectar || !i.isButton()) {
				await mostrarTema(i, origem, lojaConfigurada() ? `${icone('info')} A loja já está conectada.` : `${icone('cadeado')} Só o dono do bot conecta a loja: a chave vale para o bot inteiro.`);
				break;
			}
			await i.showModal(modalChave(false, `${MODAL_TEMA.chave}:${origem}`));
			break;
		}
		case ID_TEMA.cor:
			await escolher(i, partes[2], ehOrigemDoTema(partes[3]) ? partes[3] : 'cfg');
			break;
	}
	return true;
}

/** A pessoa tocou numa cor: guarda, começa a pintar os ícones e, na primeira escolha, pede a chave da loja. */
async function escolher(i: Interacao, cor: string, origem: OrigemDoTema) {
	if (!ehCorDoTema(cor)) return;
	const opcoes = await permissoesDoTema(i, origem);
	if (!opcoes.podeMudar) return mostrarTema(i, origem);
	const primeiraVez = !lerTemaDosIcones().escolhido;
	void escolherCorDosIcones(cor).catch((e) => console.warn('⚠️ Não consegui trocar a cor dos ícones:', e instanceof Error ? e.message : e));
	// Depois do tema, a chave da loja (só na primeira escolha, para não abrir o formulário a cada cor)
	if (primeiraVez && opcoes.podeConectar && i.isButton()) return i.showModal(modalChave(false, `${MODAL_TEMA.chave}:${origem}`));
	return mostrarTema(i, origem);
}
