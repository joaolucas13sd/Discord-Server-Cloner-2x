import { MessageFlags, type Client, type Guild, type MessageCreateOptions } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { icone } from '../emojis';
import { canalPublico } from '../encomendas/canal';
import { formatarPreco } from '../loja/ereemby';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import type { CanalAutomatico } from '../registro/registro';
import { problemaDoCanal } from '../util/canais';
import { acharNoCanal, codigoDe, comVersaoSimples, esperaDaTentativa, falhaPassageira, mandar, servidorPronto } from '../util/discord';
import { FUSO_BRASILIA, escreverData } from '../util/tempo';
import { botao, botaoLink, canalDeTexto, container, emCodigo, linha, separador, texto, type Componente } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abrir, comecar, filaDe, lerConfig, mudarConfig, servidoresComPresentes, tirarDaFila, type Presente } from './dados';
import { ID_PRS } from './ids';
import { lerDoSite } from './site';
import { repetir } from '../util/acompanhar';

/** O canal privado dos presentes: uma mensagem quando um presente é criado e outra quando é resgatado. */

export const CANAL: CanalAutomatico = { nome: 'logs-presentes', emoji: '🎁', quemVe: 'administradores', funcao: 'presentes' };

/** O que impede de escrever no canal agora (null = nada). Quem vê o link pode resgatar o presente: só em canal privado. */
export function problemaDoCanalDosPresentes(guild: Guild): string | null {
	const { canalId } = lerConfig(guild.id);
	const canal = canalDeTexto(guild, canalId);
	return (
		problemaDoCanal(guild, canalId, { escolher: 'escolher o canal dos presentes' }) ??
		(canal && canalPublico(guild, canal) ? 'todo mundo do servidor vê esse canal, e as mensagens têm o link do presente e o e-mail do cliente: tire a permissão Ver canal de @everyone e dos cargos de membro, ou escolha outro' : null)
	);
}

// ---------- As mensagens ----------

/** Um texto que só esta mensagem tem: é por ele que acho a que já saiu. */
const marcaDe = (p: Presente) => `Registro ${p.tipo === 'criado' ? 'da criação' : 'do resgate'} de ${p.id}`;
const FALTA = 'o site não informou';
/** O limite do Discord para um botão de link. */
const MAX_BOTAO = 512;

/** O link para a equipe olhar: o site não marca o presente como aberto. O original não muda, porque leva uma assinatura. */
export function linkDaEquipe(link: string): string {
	const [antes, ...resto] = link.split('#');
	return `${antes}${antes.includes('?') ? '&' : '?'}equipe=1${resto.length ? `#${resto.join('#')}` : ''}`;
}
const pessoa = (nome: string | null, discord: string | null) => [nome && escrito(nome, 60), discord && `<@${discord}> (${emCodigo(discord, 20)})`].filter(Boolean).join(' · ');

export function mensagemDoPresente(p: Presente, { teste = false } = {}): { completa: MessageCreateOptions; simples: () => MessageCreateOptions } {
	const criado = p.tipo === 'criado';
	const quando = `${escreverData(p.em, 'dataEHora', FUSO_BRASILIA)} (horário de Brasília)`;
	const criador = pessoa(p.criador.nome, p.criador.discord);
	const cartao = [p.de && `de ${escrito(p.de, 60)}`, p.para && `para ${escrito(p.para, 60)}`].filter(Boolean).join(' ');
	const doPresente = [
		`📦 **Produto:** ${escrito(p.produto, 150)}`,
		`🆔 **ID do presente:** ${emCodigo(p.id, 60)}${p.codigo ? `\n-# Código ${emCodigo(p.codigo, 40)}` : ''}`,
	];
	const doCartao = [...(cartao ? [`💌 **Cartão:** ${cartao}`] : []), ...(p.pedido ? [`🧾 **Pedido:** ${emCodigo(p.pedido, 60)}`] : [])];
	const { identificado = false, nome = null, email = null, discord = null } = p.cliente ?? {};
	// O que o site não mandou não aparece, ou aparece como não informado: nada é inventado
	const linhas = criado
		? [
				...doPresente,
				`🔗 **Link para resgate:**\n${p.link ?? FALTA}`,
				...(p.valor ? [`💰 **Valor:** ${formatarPreco(p.valor.centavos, p.valor.moeda)}`] : []),
				`📅 **Data de criação:** ${quando}`,
				...(criador ? [`👤 **Criado por:** ${criador}`] : []),
				...doCartao,
			]
		: [
				...doPresente,
				...(identificado
					? [`👤 **Cliente:** ${nome ? escrito(nome, 60) : FALTA}`, `📧 **E-mail:** ${email ? emCodigo(email, 120) : FALTA}`]
					: [`👤 **Cliente:** ${nome ? `${escrito(nome, 60)} (nome do cartão, não confirmado)` : FALTA}`, '📧 **E-mail:** abriu sem entrar na conta do site']),
				...(discord ? [`🪪 **Discord:** ${pessoa(null, discord)}`] : []),
				`📅 **Data do resgate:** ${quando}`,
				`🔗 **Link do presente:**\n${p.link ?? FALTA}`,
				...doCartao,
			];
	const daEquipe = p.link && linkDaEquipe(p.link);
	const montar = (rico: boolean): MessageCreateOptions => {
		const abrir = !daEquipe || !criado ? null : daEquipe.length <= MAX_BOTAO ? botaoLink('ABRIR PRESENTE', daEquipe, rico ? '🔗' : undefined) : botao(ID_PRS.abrir, 'ABRIR PRESENTE', { emoji: rico ? '🔗' : undefined });
		return {
			flags: MessageFlags.IsComponentsV2,
			allowedMentions: { parse: [] },
			components: [
				container(
					[
						texto(criado ? '## 🎁 NOVO PRESENTE CRIADO' : `## ${rico ? icone('presente') : '🎁'} PRESENTE RESGATADO`),
						separador(),
						texto(linhas.join('\n\n')),
						separador(),
						texto(criado ? `${rico ? icone('sucesso') : '✅'} **Presente criado com sucesso!**` : '🟢 **Presente resgatado com sucesso!**'),
						...(abrir ? [linha(abrir), texto('-# O botão abre só para olhar. Abrir o presente pelo link do texto conta como resgate.')] : []),
						texto(teste ? '-# Isto é só um teste do painel, com dados de exemplo.' : `-# ${marcaDe(p)}`),
					],
					criado ? COR_DO_LOG.neutro : COR_DO_LOG.bom,
				),
			],
		};
	};
	return { completa: montar(true), simples: () => montar(false) };
}

/** Um link comprido demais para um botão do Discord: leio o da própria mensagem e respondo só para quem clicou. */
export function linkDaMensagem(i: Componente): string | null {
	const link = /Link para resgate:\*\*\\n(https:\/\/[^\s()<>"\\]+)/.exec(JSON.stringify(i.message.components.map((c) => c.toJSON())))?.[1];
	return link ? linkDaEquipe(link) : null;
}

/** Os exemplos do botão de teste do painel. */
export async function mandarExemplos(guild: Guild, link: string): Promise<void> {
	const canal = canalDeTexto(guild, lerConfig(guild.id).canalId)!;
	const base = { id: 'exemplo', codigo: 'RDN-EXEMPLO', produto: 'Produto de exemplo', link, em: Date.now(), valor: { centavos: 1990, moeda: 'BRL' }, de: 'João', para: 'Maria', criador: { nome: 'João de exemplo', discord: null }, pedido: null, cliente: { identificado: true, nome: 'Maria de exemplo', email: 'cliente@exemplo.com', discord: null } };
	for (const tipo of ['criado', 'resgatado'] as const) {
		const m = mensagemDoPresente({ ...base, tipo }, { teste: true });
		await comVersaoSimples(m.completa, m.simples, (x) => canal.send(x));
	}
}

// ---------- A fila ----------

const falha = { vezes: 0, proxima: 0 };
/** Tentar agora, sem esperar a próxima vez. */
export const postarJa = () => void Object.assign(falha, { vezes: 0, proxima: 0 });

/** Posta o que está na fila, em ordem. Se o canal falhar, para ali e tenta de novo mais tarde. */
async function postarFila(guild: Guild): Promise<void> {
	if (!filaDe(guild.id).length || Date.now() < falha.proxima) return;
	const anotar = (motivo: string | null) => {
		if (motivo) Object.assign(falha, { vezes: falha.vezes + 1, proxima: Date.now() + esperaDaTentativa(falha.vezes + 1) });
		else postarJa();
		const antes = lerConfig(guild.id).erroDoCanal;
		if ((antes?.motivo ?? null) === motivo) return;
		mudarConfig(guild.id, (c) => void (c.erroDoCanal = motivo ? { em: Date.now(), motivo } : null));
		if (motivo) console.warn(`🎁 Presentes: não consigo escrever no canal: ${motivo}`);
		void registrarEvento(guild, 'presentes.falha', motivo ? { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] } : { titulo: 'O canal dos presentes voltou a funcionar', cor: COR_DO_LOG.bom });
	};
	for (const { id } of [...filaDe(guild.id)]) {
		if (!lerConfig(guild.id).ativo) return;
		const x = filaDe(guild.id).find((y) => y.id === id);
		if (!x) continue;
		const problema = problemaDoCanalDosPresentes(guild);
		if (problema) return anotar(problema);
		const canal = canalDeTexto(guild, lerConfig(guild.id).canalId)!;
		const p = abrir(x);
		if (p) {
			// Anoto antes de mandar: se eu cair agora, a próxima vez procura no canal antes de repetir
			const { desde } = x;
			comecar(guild.id, id);
			if (problemaAoSalvar()) return anotar('não consigo gravar no disco: não posto assim, para não repetir depois');
			try {
				const m = mensagemDoPresente(p);
				if (!desde || !(await acharNoCanal(canal, marcaDe(p)))) await comVersaoSimples(m.completa, m.simples, (y) => mandar(canal, y, { codigo: codigoDe('presente', guild.id, id), vezes: 0 }));
			} catch (e) {
				return anotar(falhaPassageira(e) ? `o Discord não respondeu (${explicarErro(e)})` : explicarErro(e));
			}
		} else void registrarEvento(guild, 'presentes.falha', { titulo: 'Um presente não foi registrado', cor: COR_DO_LOG.ruim, linhas: [['Motivo', 'não consegui abrir os dados guardados: a chave do cofre mudou']] });
		tirarDaFila(guild.id, id);
	}
	anotar(null);
}

// ---------- O relógio ----------

const A_CADA = 20_000;
/** Com o canal parado, os avisos novos esperam no site em vez de encher o disco. */
const MAX_NA_FILA = 100;
let relogio: NodeJS.Timeout | undefined;
let andando: Promise<void> | null = null;

/** Duas rodadas nunca andam juntas: é o que impede duas mensagens do mesmo presente. */
export const rodadaDosPresentes = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		for (const id of servidoresComPresentes()) {
			const guild = servidorPronto(client, id);
			if (!guild) continue;
			if (filaDe(id).length < MAX_NA_FILA) await lerDoSite(guild);
			await postarFila(guild);
		}
	})()
		.catch((e) => console.error(`🎁 Presentes: ${explicarErro(e)}`))
		.finally(() => void (andando = null)));

export function iniciarPresentes(client: Client<true>) {
	pararPresentes();
	relogio = repetir('Logs de presentes', () => rodadaDosPresentes(client), A_CADA);
	void rodadaDosPresentes(client);
}
export function pararPresentes() {
	clearInterval(relogio);
	relogio = undefined;
}
