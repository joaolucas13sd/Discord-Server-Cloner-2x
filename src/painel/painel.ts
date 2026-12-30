import fs from 'node:fs';
import path from 'node:path';
import {
	ButtonStyle,
	MediaGalleryBuilder,
	escapeMarkdown,
	type AttachmentPayload,
	type Guild,
	type GuildMember,
	type PermissionsBitField,
} from 'discord.js';
import { listarAgendamentos, listarSorteios, obterBoasVindas, problemaAoSalvar } from '../armazenamento';
import { icone } from '../emojis';
import { resumoEstoque } from '../estoque/comando';
import { resumoDoKiro } from '../kiro/painel';
import { resumoDoAuth } from '../auth/painel';
import { resumoDaFila } from '../filas/painel';
import { FILAS } from '../filas/todas';
import { resumoLeiloes } from '../leilao/comando';
import { resumoProdutos } from '../loja/produtos';
import { resumoTickets } from '../tickets/comando';
import { resumoPontos } from '../pontos/painel';
import { estado, portalDoBot } from '../estado';
import { podeUsar, type Funcao } from '../permissoes';
import { saudacao } from '../util/tempo';
import { segundos } from '../util/texto';
import {
	botao,
	canalDeTexto,
	container,
	linha,
	painel,
	separador,
	texto,
	type ItemDoContainer,
	type Painel,
} from '../util/ui';
import { problemasDosModulos } from './configuracoes';
import { ID_PAINEL } from './ids';

type Permissoes = Readonly<PermissionsBitField>;
export type PainelComArquivos = Painel & { files: AttachmentPayload[] };

const RAIZ = path.join(__dirname, '..', '..');
const BANNER = path.join(RAIZ, 'assets', 'painel.png');
const VERSAO = (() => {
	try {
		return String(JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).version ?? '');
	} catch {
		return '';
	}
})();


/** Para onde cada botão do painel leva, e as funções que liberam o botão (basta poder usar uma). */
export const DESTINOS = {
	anuncios: ['anuncios'],
	automacoes: ['automaticas', 'automacoes'],
	boas_vindas: ['boas_vindas'],
	dm: ['dm'],
	sorteios: ['sorteios'],
	leiloes: ['leiloes'],
	estoque: ['estoque'],
	produtos: ['produtos'],
	tickets: ['tickets'],
	pontos: ['pontos'],
	protecao: ['protecao'],
	customizar: ['customizar'],
	kiro: ['kiro'],
	auth: ['auth'],
	nitro: ['nitro'],
	decoracoes: ['decoracoes'],
	impulsos: ['impulsos'],
	filas: ['nitro', 'decoracoes', 'impulsos'],
	icones: null,
	// Quem só cuida dos e-mails, das encomendas, dos pedidos ou dos prêmios entra direto no painel deles
	configuracoes: ['configuracoes', 'emails', 'encomendas', 'pedidos', 'identificacao', 'restock', 'posvenda', 'streamings', 'presentes', 'esgotados', 'robux', 'afiliados', 'saques', 'niveis', 'entregues', 'olho', 'solicitacoes', 'premios', 'premios_pagamentos'],
} as const satisfies Record<string, readonly Funcao[] | null>;
export type Destino = keyof typeof DESTINOS;

export function podeAbrir(member: GuildMember, destino: Destino, permissoes: Permissoes): boolean {
	const funcoes: readonly Funcao[] | null = DESTINOS[destino];
	return funcoes === null || funcoes.some((f) => podeUsar(member, f, permissoes));
}

const ir = (destino: Destino) => `${ID_PAINEL.ir}:${destino}`;

function resumo(guild: Guild): string[] {
	const bv = obterBoasVindas(guild.id);
	const canalBv = bv?.ativo ? canalDeTexto(guild, bv.canalId) : undefined;
	const ativas = listarAgendamentos(guild.id).filter((a) => a.ativo && a.proximoEnvio);
	const sorteios = listarSorteios(guild.id).filter((s) => s.status === 'ativo' && s.terminaEm);
	const proximo = (lista: number[]) => `<t:${segundos(Math.min(...lista))}:R>`;
	return [
		`${icone('boas_vindas')} **Boas-vindas** · ${canalBv ? `ligadas em ${canalBv}` : bv?.ativo ? 'ligadas, mas sem canal' : 'desligadas'}`,
		`${icone('agendar')} **Mensagens automáticas** · ${
			ativas.length
				? `${ativas.length} ${ativas.length === 1 ? 'ativa' : 'ativas'} · próxima ${proximo(ativas.map((a) => a.proximoEnvio!))}`
				: 'nenhuma ativa'
		}`,
		`${icone('sorteio')} **Sorteios** · ${
			sorteios.length
				? `${sorteios.length} acontecendo · o próximo termina ${proximo(sorteios.map((s) => s.terminaEm!))}`
				: 'nenhum acontecendo'
		}`,
		`${icone('martelo')} **Leilões** · ${resumoLeiloes(guild.id)}`,
		`${icone('estoque')} **Pedir estoque** · ${resumoEstoque(guild)}`,
		`${icone('sacola')} **Produtos** · ${resumoProdutos(guild)}`,
		`${icone('ticket')} **Tickets** · ${resumoTickets(guild)}`,
		`${icone('moedas')} **Loja de Pontos** · ${resumoPontos(guild)}`,
		`${icone('cerebro')} **Kiro** · ${resumoDoKiro(guild.id)}`,
		`${icone('verificado')} **Auth** · ${resumoDoAuth(guild)}`,
		...FILAS.map((f) => `${icone(f.icone)} **${f.nome}** · ${resumoDaFila(f, guild.id)}`),
	];
}

/** Aviso no painel principal quando falta ativar intents privilegiadas no Developer Portal. */
function avisoDeIntents(appId: string): string | null {
	const faltam = [
		!estado.intentMembros && { nome: 'Server Members Intent', para: 'boas-vindas, Cargo de Membro, entradas/saídas, Invite Tracker e Enviar DM' },
		!estado.intentConteudo && { nome: 'Message Content Intent', para: 'a IA dos tickets e das dúvidas, alertas de feedback negativo, anti-invite e self-bot' },
	].filter((f) => f !== false);
	if (!faltam.length) return null;
	const nomes = faltam.map((f) => `**${f.nome}**`).join(' e ');
	const parados = faltam.map((f) => f.para).join(', ');
	return `${icone('aviso')} Falta ativar ${nomes} no [Developer Portal](${portalDoBot(appId)}) → Bot → Save Changes, e me reiniciar. Sem ${faltam.length > 1 ? 'elas' : 'ela'}, ${parados} ficam parados.`;
}

/** Problemas do bot inteiro que quem cuida dele precisa saber na hora. */
function avisosDoBot(appId: string): string[] {
	const avisos = [avisoDeIntents(appId)];
	const disco = problemaAoSalvar();
	if (disco) {
		avisos.push(
			`${icone('aviso')} **Não estou conseguindo gravar os dados** desde <t:${segundos(disco.desde)}:t>. O que mudar agora se perde se eu reiniciar: veja se o disco da hospedagem está cheio.`,
		);
	}
	if (estado.servicosParados.length) {
		avisos.push(`${icone('aviso')} Não ligou: **${estado.servicosParados.map((s) => s.nome).join('**, **')}**. Me reinicie; se continuar, o motivo está no log da hospedagem.`);
	}
	return avisos.filter((a) => a !== null);
}

/** Para quem mexe nas configurações: o que o Diagnóstico tem para mostrar. */
function avisoDoDiagnostico(member: GuildMember, permissoes: Permissoes): string | null {
	if (!podeUsar(member, 'configuracoes', permissoes)) return null;
	const n = problemasDosModulos(member, permissoes);
	return n ? `${icone('aviso')} ${n === 1 ? '**1 configuração** precisa' : `**${n} configurações** precisam`} de atenção: veja em **Configurações → Diagnóstico**.` : null;
}

/** O painel de controle: banner, saudação, um resumo e um botão para cada função. */
export function painelPrincipal(member: GuildMember, permissoes: Permissoes, aviso?: string): PainelComArquivos {
	const guild = member.guild;
	const itens: ItemDoContainer[] = [];
	const temBanner = fs.existsSync(BANNER);
	if (temBanner) itens.push(new MediaGalleryBuilder().addItems((m) => m.setURL('attachment://painel.png').setDescription('Painel de Controle')));
	const topo = [`## ${saudacao()}, ${escapeMarkdown(member.displayName)}!`, '-# Aqui você gerencia o bot de um jeito simples e rápido.'];
	if (aviso) topo.push(aviso);
	itens.push(texto(topo.join('\n')), separador(), texto(resumo(guild).join('\n')));
	const avisos = [...avisosDoBot(member.client.user.id), avisoDoDiagnostico(member, permissoes)].filter((a) => a !== null);
	if (avisos.length) itens.push(texto(avisos.map((a) => `-# ${a}`).join('\n')));

	const bloqueado = (d: Destino) => !podeAbrir(member, d, permissoes);
	const nomeDoBot = escapeMarkdown(guild.members.me?.displayName ?? member.client.user.username);
	return {
		...painel(
			container(itens),
			linha(
				botao(ir('anuncios'), 'Anúncios', { estilo: ButtonStyle.Success, emoji: icone('anuncio'), desativado: bloqueado('anuncios') }),
				botao(ir('automacoes'), 'Automações', { estilo: ButtonStyle.Primary, emoji: icone('automacao'), desativado: bloqueado('automacoes') }),
				botao(ir('boas_vindas'), 'Boas-vindas', { estilo: ButtonStyle.Primary, emoji: icone('boas_vindas'), desativado: bloqueado('boas_vindas') }),
				botao(ir('tickets'), 'Tickets', { estilo: ButtonStyle.Success, emoji: icone('ticket'), desativado: bloqueado('tickets') }),
				botao(ir('pontos'), 'Loja de Pontos', { estilo: ButtonStyle.Success, emoji: icone('moedas'), desativado: bloqueado('pontos') }),
			),
			linha(
				botao(ir('sorteios'), 'Sorteios', { estilo: ButtonStyle.Success, emoji: icone('sorteio'), desativado: bloqueado('sorteios') }),
				botao(ir('leiloes'), 'Leilões', { estilo: ButtonStyle.Success, emoji: icone('martelo'), desativado: bloqueado('leiloes') }),
				botao(ir('estoque'), 'Pedir estoque', { estilo: ButtonStyle.Success, emoji: icone('estoque'), desativado: bloqueado('estoque') }),
				botao(ir('produtos'), 'Produtos', { estilo: ButtonStyle.Success, emoji: icone('sacola'), desativado: bloqueado('produtos') }),
				botao(ir('dm'), 'Enviar DM', { estilo: ButtonStyle.Primary, emoji: icone('email'), desativado: bloqueado('dm') }),
			),
			linha(
				botao(ir('kiro'), 'Kiro', { estilo: ButtonStyle.Primary, emoji: icone('cerebro'), desativado: bloqueado('kiro') }),
				botao(ir('customizar'), 'Customizar', { estilo: ButtonStyle.Primary, emoji: icone('customizar'), desativado: bloqueado('customizar') }),
				botao(ir('configuracoes'), 'Configurações', { emoji: icone('configuracoes'), desativado: bloqueado('configuracoes') }),
				botao(ir('protecao'), 'Proteção', { emoji: icone('escudo'), desativado: bloqueado('protecao') }),
				botao(ir('icones'), 'Ícones', { emoji: icone('brilho') }),
			),
			linha(
				botao(ir('auth'), 'Auth', { estilo: ButtonStyle.Success, emoji: icone('verificado'), desativado: bloqueado('auth') }),
				...FILAS.map((f) => botao(ir(f.id), f.noPainel, { estilo: ButtonStyle.Success, emoji: icone(f.icone), desativado: bloqueado(f.id) })),
				botao(ir('filas'), 'Filas de entrega', { estilo: ButtonStyle.Primary, emoji: icone('painel'), desativado: bloqueado('filas') }),
			),
			texto(`-# ${nomeDoBot}${VERSAO ? ` © v${VERSAO}` : ''}`),
		),
		files: temBanner ? [{ attachment: BANNER, name: 'painel.png' }] : [],
	};
}
