import { randomBytes } from 'node:crypto';
import {
	ButtonStyle,
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
	type ButtonBuilder,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildMember,
} from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { escrito, registrarEvento } from '../logs/registrar';
import { ErroDaLoja, lojaConfigurada } from '../loja/ereemby';
import { textoSeguro } from '../loja/regras-do-discord';
import { FLAGS_PAINEL_NOVO, botao, container, linha, lista, maiuscula, mostrar, painel, separador, texto, trecho, type Componente, type Interacao, type ItemDoContainer, type Painel } from '../util/ui';
import { dadosDaLojaJa } from '../vendas/catalogo';
import { ErroDosPontos, PADRAO_TEXTOS_DA_LOJA, carteiraDe, configDosPontos, extratoDe, formatarPontos, lojaDe, pontos, transacao, type Movimento, type Recompensa, type Resgate } from './banco';
import { KP, KPR } from './ids';
import { ID_KP, LIMITE_DE_TEXTO, agendarAtualizacaoDaLoja, iconeDaEntrega, listaDeRecompensas, opcoesDasRecompensas, preencher, recompensasNaLoja } from './loja';
import { chance, estoqueDe, premiosQueValem } from './recompensas';
import { ICONES_DOS_STATUS, NOMES_DOS_STATUS, avisarDoResgate, conferirResgate, dmDoResgate, reservarResgate, resgatesDe, seguirResgates, tratarBotaoDaEquipe } from './resgates';
import { atualizarPontosDoCliente } from './sincronizar';

/** Kiro Points: o que o cliente usa (a mensagem da loja, os cartões e os comandos /loja, /extrato e /ranking). */

const POR_PAGINA_EXTRATO = 10;
const POR_PAGINA_RESGATES = 5;
const ESPERA_ATUALIZAR = 60_000;
const VALIDADE_DO_RANKING = 60_000;

const s = (ms: number) => Math.floor(ms / 1000);

/** Do botão na mensagem pública: resposta nova, só sua. De uma resposta só sua: troca ela. */
async function responder(i: Componente, p: Painel) {
	if (i.message.flags.has(MessageFlags.Ephemeral)) return mostrar(i, p);
	return i.reply({ ...p, flags: FLAGS_PAINEL_NOVO });
}

async function adiar(i: Componente) {
	if (i.message.flags.has(MessageFlags.Ephemeral)) await i.deferUpdate();
	else await i.deferReply({ flags: MessageFlags.Ephemeral });
}

const voltarALoja = () => botao(ID_KP.loja, 'Voltar à loja', { emoji: icone('voltar') });

// ---------- Textos ----------

const NOMES_DOS_MOTIVOS: Record<Movimento['motivo'], string> = {
	compra: 'Compra aprovada',
	estorno: 'Compra reembolsada',
	resgate: 'Resgate',
	devolucao: 'Pontos devolvidos',
	ajuste: 'Ajuste da equipe',
	roleta: 'Prêmio da roleta',
	divida: 'Pagou pontos de uma compra reembolsada',
};

export function linhaDoMovimento(m: Movimento): string {
	const valor = m.valor > 0 ? `**+${m.valor.toLocaleString('pt-BR')}**` : m.valor < 0 ? `**${m.valor.toLocaleString('pt-BR')}**` : '**0**';
	const ref = m.ref ? ` \`${m.ref}\`` : '';
	const nota = m.nota && (m.motivo === 'resgate' || m.motivo === 'ajuste' || m.motivo === 'roleta' || m.motivo === 'devolucao') ? ` · ${trecho(m.nota, 60)}` : '';
	return `${valor} · ${NOMES_DOS_MOTIVOS[m.motivo]}${ref}${nota} · <t:${s(m.em)}:d>`;
}

/** Como a recompensa é entregue, em uma frase para o cliente. */
export function entregaEmTexto(guild: Guild, r: Recompensa): string {
	const cargo = (id: string | null) => (id ? `<@&${id}>` : 'o cargo');
	const e = r.entrega;
	const auto = r.modo === 'automatico';
	switch (e.tipo) {
		case 'codigo':
			return auto ? 'na hora: você recebe um código aqui e na DM' : 'a equipe aprova e aí você recebe um código aqui e na DM';
		case 'cargo': {
			const tempo = e.horas ? ` por ${e.horas === 1 ? '1 hora' : `${e.horas} horas`}` : '';
			return auto ? `na hora: você ganha ${cargo(e.cargoId)}${tempo}` : `a equipe aprova e aí você ganha ${cargo(e.cargoId)}${tempo}`;
		}
		case 'roleta':
			return auto ? 'na hora: a roleta sorteia um prêmio' : 'a equipe aprova e aí a roleta sorteia um prêmio';
		case 'nenhuma':
			return 'a equipe confere e entrega num atendimento privado com você';
	}
}

function regrasEmTexto(r: Recompensa): string[] {
	const regras: string[] = [];
	if (r.regras.limitePorPessoa !== null) regras.push(r.regras.limitePorPessoa === 1 ? '1 por pessoa' : `até ${r.regras.limitePorPessoa} por pessoa`);
	if (r.regras.intervaloHoras !== null) regras.push(`uma vez a cada ${r.regras.intervaloHoras === 1 ? 'hora' : `${r.regras.intervaloHoras} horas`}`);
	if (r.regras.cargoExigido) regras.push(`só para quem tem <@&${r.regras.cargoExigido}>`);
	return regras;
}

/** O que impede essa pessoa de resgatar agora (null = pode). Usa as mesmas regras do resgate. */
export function problemaParaResgatar(guildId: string, member: GuildMember, recompensaId: string): string | null {
	try {
		transacao((t) => {
			try {
				const loja = t.e.lojas[guildId];
				const r = loja?.recompensas.find((x) => x.id === recompensaId);
				if (!loja || !r) throw new ErroDosPontos('essa recompensa não existe mais', 'inativa');
				conferirResgate(t, guildId, { userId: member.id, cargos: new Set(member.roles.cache.keys()) }, r, loja.recompensas);
			} finally {
				t.descartar();
			}
		});
		return null;
	} catch (e) {
		return e instanceof ErroDosPontos ? e.message : 'não consegui conferir agora';
	}
}

// ---------- Cartões ----------

/** O cartão de uma recompensa, com o botão de confirmar. */
export function cartaoDaRecompensa(guild: Guild, member: GuildMember, recompensaId: string): Painel {
	const loja = lojaDe(guild.id);
	const r = loja.recompensas.find((x) => x.id === recompensaId);
	const cor = loja.cor ?? corDoTema();
	if (!r) return painel(container([texto(`${icone('aviso')} Essa recompensa não existe mais.`), linha(voltarALoja())], cor));
	const saldo = carteiraDe(member.id).saldo;
	const estoque = estoqueDe(r);
	const nome = trecho(textoSeguro(r.nome).texto || 'Recompensa', 80);
	const linhas = [`## ${icone(iconeDaEntrega(r))} ${nome}`];
	if (r.descricao) linhas.push(textoSeguro(r.descricao).texto.slice(0, 300));
	const detalhes = [
		`${icone('moedas')} **Custo:** ${formatarPontos(r.custo)}`,
		`${icone('entrega')} **Entrega:** ${entregaEmTexto(guild, r)}`,
		`${icone('estoque')} **Estoque:** ${estoque === null ? 'sem limite' : estoque.toLocaleString('pt-BR')}`,
	];
	const regras = regrasEmTexto(r);
	if (regras.length) detalhes.push(`${icone('regras')} **Regras:** ${regras.join(' · ')}`);
	const itens: ItemDoContainer[] = [texto(linhas.join('\n')), texto(detalhes.join('\n'))];
	if (r.entrega.tipo === 'roleta') {
		const valem = premiosQueValem(r.entrega.premios, loja.recompensas);
		if (valem.length) itens.push(texto([`### ${icone('dado')} Prêmios da roleta`, ...valem.map((p) => `• ${trecho(p.nome, 60)} · ${chance(p, valem)}`)].join('\n')));
	}
	const problema = problemaParaResgatar(guild.id, member, r.id);
	const depois = saldo - r.custo;
	itens.push(
		separador(),
		texto(
			problema
				? `${icone('moedas')} **Seu saldo:** ${formatarPontos(saldo)}\n${icone('aviso')} ${maiuscula(problema)}.`
				: `${icone('moedas')} **Seu saldo:** ${formatarPontos(saldo)} → depois do resgate: **${formatarPontos(depois)}**${r.modo === 'manual' ? `\n-# ${icone('info')} Os pontos saem agora e ficam reservados; se a equipe recusar, eles voltam sozinhos.` : ''}`,
		),
	);
	const nonce = randomBytes(6).toString('base64url');
	itens.push(
		linha(
			botao(`${ID_KP.sim}:${r.id}:${nonce}`, 'Confirmar resgate', { estilo: ButtonStyle.Success, emoji: icone('sucesso'), desativado: !!problema }),
			voltarALoja(),
		),
	);
	return painel(container(itens, cor));
}

/** A loja só sua (o /loja e o "Voltar à loja"): seu saldo, as recompensas e o menu. */
export async function lojaSoSua(guild: Guild, member: GuildMember): Promise<Painel> {
	const loja = lojaDe(guild.id);
	const cfg = configDosPontos();
	const d = await dadosDaLojaJa();
	const cor = loja.cor ?? corDoTema();
	const rs = recompensasNaLoja(loja);
	const titulo = trecho(preencher(loja.textos.titulo, PADRAO_TEXTOS_DA_LOJA.titulo, d.loja, cfg.pontosPorCompra), 150);
	const topo = `## ${icone('moedas')} ${titulo}\n${icone('moedas')} **Seu saldo:** ${formatarPontos(carteiraDe(member.id).saldo)}`;
	const itens: ItemDoContainer[] = [texto(topo), separador()];
	if (rs.length) {
		itens.push(
			texto(listaDeRecompensas(rs, LIMITE_DE_TEXTO - topo.length - 200)),
			linha(
				lista(ID_KP.menuAqui, ...opcoesDasRecompensas(rs))
					.setPlaceholder('Escolha uma recompensa para resgatar')
					.setDisabled(!cfg.ativo),
			),
		);
	} else itens.push(texto(`${icone('info')} Nenhuma recompensa disponível agora. Volte mais tarde!`));
	if (!cfg.ativo) itens.push(texto(`-# ${icone('pausar')} Os Kiro Points estão pausados: os resgates voltam logo.`));
	itens.push(separador(), linha(...botoesDoCliente()));
	return painel(container(itens, cor));
}

const botoesDoCliente = (): ButtonBuilder[] => [
	botao(ID_KP.saldo, 'Meu saldo', { estilo: ButtonStyle.Success, emoji: icone('moedas') }),
	botao(`${ID_KP.extrato}:0`, 'Extrato', { emoji: icone('historico') }),
	botao(ID_KP.ranking, 'Ranking', { emoji: icone('trofeu') }),
	botao(`${ID_KP.meus}:0`, 'Meus resgates', { emoji: icone('pacote') }),
];

/** A conta do Discord já apareceu ligada a uma conta da loja (pela Ereemby, pelo site ou por uma compra)? */
export function contaLigada(userId: string): boolean {
	const e = pontos();
	return (
		Object.values(e.clientes).some((c) => c.discordId === userId) ||
		Object.values(e.vinculos).some((v) => v.discordId === userId) ||
		Object.values(e.pedidos).some((p) => p.userId === userId && (p.status === 'creditado' || p.status === 'estornado'))
	);
}

export async function cartaoDoSaldo(guild: Guild, userId: string): Promise<Painel> {
	const c = carteiraDe(userId);
	const cfg = configDosPontos();
	const d = await dadosDaLojaJa();
	const cor = lojaDe(guild.id).cor ?? corDoTema();
	const linhas = [`## ${icone('moedas')} Seus Kiro Points`, `**Saldo:** ${formatarPontos(c.saldo)}`, `-# Ganhos: ${c.ganhos.toLocaleString('pt-BR')} · Gastos: ${c.gastos.toLocaleString('pt-BR')}`];
	if (c.devendo > 0) linhas.push(`${icone('aviso')} Faltam **${formatarPontos(c.devendo)}** de uma compra reembolsada: os próximos pontos pagam isso primeiro.`);
	linhas.push(
		contaLigada(userId)
			? `${icone('sucesso')} Sua conta da loja está ligada a este Discord: os pontos das compras caem aqui sozinhos.`
			: `${icone('info')} Ainda não vi sua conta da loja ligada a este Discord. Ligue o Discord na sua conta do site para os pontos das compras caírem aqui.`,
	);
	const itens: ItemDoContainer[] = [
		texto(linhas.join('\n')),
		separador(),
		texto(`### ${icone('info')} Como ganhar\nCada compra aprovada na **${trecho(d.loja, 60)}** vale **${formatarPontos(cfg.pontosPorCompra)}**.`),
		linha(
			botao(`${ID_KP.extrato}:0`, 'Extrato', { emoji: icone('historico') }),
			botao(`${ID_KP.meus}:0`, 'Meus resgates', { emoji: icone('pacote') }),
			botao(ID_KP.atualizar, 'Atualizar meus pontos', { emoji: icone('restaurar'), desativado: !cfg.ativo || !lojaConfigurada() }),
			voltarALoja(),
		),
	];
	return painel(container(itens, cor));
}

export function cartaoDoExtrato(guild: Guild, userId: string, pagina: number): Painel {
	const cor = lojaDe(guild.id).cor ?? corDoTema();
	const { itens: movimentos, total } = extratoDe(userId, { pagina, porPagina: POR_PAGINA_EXTRATO });
	const paginas = Math.max(1, Math.ceil(total / POR_PAGINA_EXTRATO));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const linhas = [`## ${icone('historico')} Extrato${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}`, `${icone('moedas')} **Saldo:** ${formatarPontos(carteiraDe(userId).saldo)}`];
	const itens: ItemDoContainer[] = [texto(linhas.join('\n')), separador()];
	itens.push(texto(movimentos.length ? movimentos.map(linhaDoMovimento).join('\n') : `${icone('info')} Nenhum movimento ainda. Cada compra aprovada no site rende pontos.`));
	itens.push(
		linha(
			botao(`${ID_KP.extrato}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${ID_KP.extrato}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			botao(ID_KP.saldo, 'Meu saldo', { emoji: icone('moedas') }),
			voltarALoja(),
		),
	);
	return painel(container(itens, cor));
}

function linhaDoResgate(x: Resgate): string {
	const partes = [`${icone(ICONES_DOS_STATUS[x.status])} **${trecho(x.nome, 60)}** · \`${x.id}\` · ${NOMES_DOS_STATUS[x.status]} · <t:${s(x.criadoEm)}:d>`];
	if (x.status === 'entregue') {
		if (x.entrega?.codigo) partes.push(`-# ${icone('chave')} Código: ||${x.entrega.codigo}||`);
		if (x.entrega?.premio) partes.push(`-# ${icone('dado')} Prêmio: ${trecho(x.entrega.premio, 60)}`);
		if (x.entrega?.expiraEm) partes.push(`-# ${icone('relogio')} O cargo sai <t:${s(x.entrega.expiraEm)}:R>`);
	}
	if ((x.status === 'pendente' || x.status === 'aprovado') && x.canalId) partes.push(`-# ${icone('chat')} Atendimento: <#${x.canalId}>`);
	return partes.join('\n');
}

export function cartaoDosResgates(guild: Guild, userId: string, pagina: number): Painel {
	const cor = lojaDe(guild.id).cor ?? corDoTema();
	const meus = resgatesDe(userId, guild.id);
	const paginas = Math.max(1, Math.ceil(meus.length / POR_PAGINA_RESGATES));
	const p = Math.min(Math.max(0, pagina), paginas - 1);
	const vez = meus.slice(p * POR_PAGINA_RESGATES, (p + 1) * POR_PAGINA_RESGATES);
	const itens: ItemDoContainer[] = [texto(`## ${icone('pacote')} Meus resgates${paginas > 1 ? ` (${p + 1}/${paginas})` : ''}`), separador()];
	itens.push(texto(vez.length ? vez.map(linhaDoResgate).join('\n') : `${icone('info')} Você ainda não resgatou nada. Escolha uma recompensa na loja!`));
	itens.push(
		linha(
			botao(`${ID_KP.meus}:${p - 1}`, 'Anterior', { emoji: icone('voltar'), desativado: p <= 0 }),
			botao(`${ID_KP.meus}:${p + 1}`, 'Próxima', { emoji: icone('seta_direita'), desativado: p >= paginas - 1 }),
			voltarALoja(),
		),
	);
	return painel(container(itens, cor));
}

/** O ranking do servidor (só quem está no servidor), guardado por 1 minuto. */
const rankings = new Map<string, { em: number; top: [string, number][] }>();
export async function topDoServidor(guild: Guild, max = 10): Promise<[string, number][]> {
	const guardado = rankings.get(guild.id);
	if (guardado && Date.now() - guardado.em < VALIDADE_DO_RANKING) return guardado.top;
	const candidatos = Object.entries(pontos().carteiras)
		.filter(([, c]) => c.saldo > 0)
		.sort((a, b) => b[1].saldo - a[1].saldo)
		.slice(0, 50);
	const top: [string, number][] = [];
	for (let n = 0; n < candidatos.length && top.length < max; n += 10) {
		const vez = candidatos.slice(n, n + 10);
		const membros = await Promise.all(vez.map(([id]) => guild.members.cache.get(id) ?? guild.members.fetch(id).catch(() => null)));
		vez.forEach(([id, c], k) => {
			if (membros[k] && top.length < max) top.push([id, c.saldo]);
		});
	}
	rankings.set(guild.id, { em: Date.now(), top });
	return top;
}

export async function cartaoDoRanking(guild: Guild, userId: string): Promise<Painel> {
	const cor = lojaDe(guild.id).cor ?? corDoTema();
	const top = await topDoServidor(guild);
	const medalhas = ['coroa', 'medalha', 'medalha'] as const;
	const linhas = top.map(([id, saldo], n) => `${n < 3 ? icone(medalhas[n]) : `**${n + 1}.**`} <@${id}> — ${formatarPontos(saldo)}`);
	const minhaPosicao = top.findIndex(([id]) => id === userId);
	const itens: ItemDoContainer[] = [
		texto(`## ${icone('trofeu')} Ranking de Kiro Points\n-# Quem tem mais pontos aqui no servidor agora.`),
		separador(),
		texto(linhas.length ? linhas.join('\n') : `${icone('info')} Ninguém tem pontos ainda. Que tal ser o primeiro?`),
		texto(`${icone('moedas')} **Você:** ${formatarPontos(carteiraDe(userId).saldo)}${minhaPosicao >= 0 ? ` · ${minhaPosicao + 1}º lugar` : ''}`),
		linha(botao(ID_KP.saldo, 'Meu saldo', { emoji: icone('moedas') }), voltarALoja()),
	];
	return painel(container(itens, cor));
}

// ---------- Resgatar ----------

async function confirmar(i: Componente, recompensaId: string, nonce: string) {
	const guild = i.guild;
	const cor = lojaDe(guild.id).cor ?? corDoTema();
	await i.deferUpdate();
	let principal: Resgate;
	let seguir: Resgate[];
	try {
		({ principal, seguir } = transacao((t) => reservarResgate(t, guild.id, { userId: i.user.id, cargos: new Set(i.member.roles.cache.keys()) }, recompensaId, nonce)));
	} catch (e) {
		const msg = e instanceof ErroDosPontos ? e.message : 'não consegui fazer o resgate agora; nada foi descontado';
		await i.editReply({ ...painel(container([texto(`${icone('aviso')} ${maiuscula(msg)}.`), linha(voltarALoja())], cor)), flags: MessageFlags.IsComponentsV2 });
		return;
	}
	void registrarEvento(guild, 'pontos.pedido', { pessoa: i.user, linhas: [['Recompensa', escrito(principal.nome)], ['Resgate', `\`${principal.id}\``], ['Custou', formatarPontos(principal.custo)]] });
	await seguirResgates(guild, seguir, cor);
	agendarAtualizacaoDaLoja(guild);
	const x = pontos().resgates[principal.id] ?? principal;
	const filhos = Object.values(pontos().resgates).filter((y) => y.pai === x.id);
	const dm = await avisarDoResgate(i.client, guild, x, cor);
	for (const f of filhos) await avisarDoResgate(i.client, guild, f, cor);
	const cartao = dmDoResgate(guild, x, carteiraDe(i.user.id).saldo, cor);
	const extras: string[] = [];
	for (const f of filhos) extras.push(`${icone(ICONES_DOS_STATUS[f.status])} Prêmio **${trecho(f.nome, 60)}** (\`${f.id}\`): ${NOMES_DOS_STATUS[f.status]}${f.canalId ? ` · <#${f.canalId}>` : ''}${f.entrega?.codigo && f.status === 'entregue' ? ` · código ||${f.entrega.codigo}||` : ''}`);
	if (dm) extras.push(`-# ${icone('email')} Mandei os detalhes na sua DM também.`);
	await i.editReply({
		...painel(cartao.components[0], ...(extras.length ? [texto(extras.join('\n'))] : []), linha(botao(`${ID_KP.meus}:0`, 'Meus resgates', { emoji: icone('pacote') }), voltarALoja())),
		flags: MessageFlags.IsComponentsV2,
	});
}

const ultimaAtualizacao = new Map<string, number>();

async function atualizarMeusPontos(i: Componente) {
	const cor = lojaDe(i.guild.id).cor ?? corDoTema();
	const quando = ultimaAtualizacao.get(i.user.id) ?? 0;
	if (Date.now() - quando < ESPERA_ATUALIZAR) {
		await responder(i, painel(container([texto(`${icone('relogio')} Você acabou de atualizar. Tente de novo <t:${s(quando + ESPERA_ATUALIZAR)}:R>.`), linha(botao(ID_KP.saldo, 'Meu saldo', { emoji: icone('moedas') }))], cor)));
		return;
	}
	ultimaAtualizacao.set(i.user.id, Date.now());
	await adiar(i);
	let linhas: string[];
	try {
		if (!configDosPontos().ativo) throw new ErroDosPontos('os Kiro Points estão pausados agora', 'desligado');
		const r = await atualizarPontosDoCliente(i.user.id);
		const ganhos = r.creditados.filter((a) => a.tipo === 'ganhou').reduce((n, a) => n + a.pontos, 0);
		linhas = r.creditados.length
			? [`${icone('sucesso')} Achei ${r.creditados.length === 1 ? '1 compra nova' : `${r.creditados.length} compras novas`}: **+${formatarPontos(ganhos)}**.`]
			: r.achados
				? [`${icone('sucesso')} Suas compras já estão com os pontos em dia.`]
				: [`${icone('info')} Não achei compras pagas ligadas a este Discord. Ligue o Discord na sua conta da loja (no site) e tente de novo.`];
		if (r.creditados.length) agendarAtualizacaoDaLoja(i.guild);
	} catch (e) {
		linhas = [
			e instanceof ErroDaLoja && e.tipo === 'permissao'
				? `${icone('aviso')} A loja ainda não deixa eu ver as contas do Discord ligadas. Seus pontos chegam pela leitura automática ou pelo vínculo do site.`
				: e instanceof ErroDosPontos
					? `${icone('aviso')} ${maiuscula(e.message)}.`
					: `${icone('aviso')} A loja não respondeu agora. Tente de novo daqui a pouco.`,
		];
	}
	linhas.push(`${icone('moedas')} **Saldo:** ${formatarPontos(carteiraDe(i.user.id).saldo)}`);
	await i.editReply({ ...painel(container([texto(linhas.join('\n')), linha(botao(ID_KP.saldo, 'Meu saldo', { emoji: icone('moedas') }), voltarALoja())], cor)), flags: MessageFlags.IsComponentsV2 });
}

// ---------- Rotas ----------

export async function tratarComponente(i: Interacao): Promise<boolean> {
	if (i.customId.startsWith(`${KPR}:`)) {
		if (i.isButton() || i.isModalSubmit()) await tratarBotaoDaEquipe(i, lojaDe(i.guild.id).cor ?? corDoTema());
		return true;
	}
	if (!i.customId.startsWith(`${KP}:`)) return false;
	if (i.isModalSubmit()) return true;
	const [, acao, a, b] = i.customId.split(':');
	const pagina = Math.max(0, Number(a) || 0);
	switch (acao) {
		case 'menu':
		case 'menu-aqui': {
			if (!i.isStringSelectMenu()) return true;
			const p = cartaoDaRecompensa(i.guild, i.member, i.values[0] ?? '');
			if (acao === 'menu-aqui') await mostrar(i, p);
			else {
				// Volta o menu da mensagem pública ao normal (senão escolher a mesma recompensa de novo
				// não faz nada) e responde só para a pessoa
				await i.update({ components: i.message.components, flags: MessageFlags.IsComponentsV2 }).catch(() => i.deferUpdate().catch(() => {}));
				await i.followUp({ ...p, flags: FLAGS_PAINEL_NOVO });
			}
			return true;
		}
		case 'loja':
			await responder(i, await lojaSoSua(i.guild, i.member));
			return true;
		case 'saldo':
			await responder(i, await cartaoDoSaldo(i.guild, i.user.id));
			return true;
		case 'extrato':
			await responder(i, cartaoDoExtrato(i.guild, i.user.id, pagina));
			return true;
		case 'meus':
			await responder(i, cartaoDosResgates(i.guild, i.user.id, pagina));
			return true;
		case 'ranking':
			await adiar(i);
			await i.editReply({ ...(await cartaoDoRanking(i.guild, i.user.id)), flags: MessageFlags.IsComponentsV2 });
			return true;
		case 'atualizar':
			await atualizarMeusPontos(i);
			return true;
		case 'sim':
			if (a && b) await confirmar(i, a, b);
			return true;
		case 'nao':
			await responder(i, await lojaSoSua(i.guild, i.member));
			return true;
	}
	return true;
}

// ---------- Comandos ----------

type Comando = { data: SlashCommandBuilder; funcao: null; executar(i: ChatInputCommandInteraction<'cached'>): Promise<unknown> };

export const comandoLoja: Comando = {
	data: new SlashCommandBuilder().setName('loja').setDescription('Abre a loja de Kiro Points: seu saldo e as recompensas').setContexts(InteractionContextType.Guild),
	funcao: null,
	executar: async (i) => i.reply({ ...(await lojaSoSua(i.guild, i.member)), flags: FLAGS_PAINEL_NOVO }),
};

export const comandoExtrato: Comando = {
	data: new SlashCommandBuilder().setName('extrato').setDescription('Mostra o extrato dos seus Kiro Points').setContexts(InteractionContextType.Guild),
	funcao: null,
	executar: (i) => i.reply({ ...cartaoDoExtrato(i.guild, i.user.id, 0), flags: FLAGS_PAINEL_NOVO }),
};

export const comandoRanking: Comando = {
	data: new SlashCommandBuilder().setName('ranking').setDescription('Mostra quem tem mais Kiro Points no servidor').setContexts(InteractionContextType.Guild),
	funcao: null,
	executar: async (i) => {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		return i.editReply({ ...(await cartaoDoRanking(i.guild, i.user.id)), flags: MessageFlags.IsComponentsV2 });
	},
};

export const comandosDosPontos = [comandoLoja, comandoExtrato, comandoRanking];

export function _esquecerCliente() {
	rankings.clear();
	ultimaAtualizacao.clear();
}
