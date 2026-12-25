import { ButtonBuilder, ButtonStyle, MessageFlags, type Client } from 'discord.js';
import { corDoTema, icone } from '../emojis';
import { insistir, umaVezSo } from '../util/discord';
import { container, linha, texto, trecho } from '../util/ui';
import { dadosDaLoja, linkValido, type DadosDaLoja } from '../vendas/catalogo';
import { configDosPontos, formatarPontos } from './banco';
import { atualizarTodasAsLojas, linkDaLoja } from './loja';
import { iniciarRegistrosDosPontos, pararRegistrosDosPontos } from './registros';
import { recuperarResgates, retomarResgates, tirarCargosVencidos } from './resgates';
import { lerAgora, type Aviso } from './sincronizar';
import { lerVinculosDoSite } from './vinculos';
import { repetir, tarefa } from '../util/acompanhar';

/**
 * Kiro Points: o relógio. De tempos em tempos (o intervalo da configuração, 2 minutos por padrão)
 * lê os pedidos e os clientes na Ereemby e os vínculos do site, e manda a DM de quem ganhou ou
 * perdeu pontos. De minuto em minuto tira os cargos temporários vencidos e continua os resgates que
 * esperam o Discord voltar. Ao ligar, termina os resgates que pararam no meio.
 */

/** Entre uma DM e outra (para não parecer spam). */
const ESPACO_ENTRE_DMS = 1200;

let relogio: NodeJS.Timeout | null = null;
let relogioDosCargos: NodeJS.Timeout | null = null;
let cliente: Client<true> | null = null;

/** A DM de "ganhou pontos" ou "pontos estornados". */
export function dmDosPontos(a: Aviso, d: DadosDaLoja, cor: number, link: string | null) {
	const linhas =
		a.tipo === 'ganhou'
			? [
					`## ${icone('moedas')} Você ganhou Kiro Points!`,
					`Sua compra \`${a.pedidoId}\` na **${trecho(d.loja, 60)}** foi aprovada e rendeu **${formatarPontos(a.pontos)}**.`,
					...(a.pagouDivida > 0 ? [`-# ${formatarPontos(a.pagouDivida)} pagaram pontos de uma compra reembolsada.`] : []),
					`${icone('moedas')} **Saldo:** ${formatarPontos(a.saldo)}`,
				]
			: [
					`## ${icone('restaurar')} Pontos estornados`,
					`A compra \`${a.pedidoId}\` na **${trecho(d.loja, 60)}** foi reembolsada, então os **${formatarPontos(a.pontos)}** dela saíram do seu saldo.`,
					...(a.divida > 0 ? [`-# Faltaram ${formatarPontos(a.divida)}: eles saem dos próximos pontos que você ganhar.`] : []),
					`${icone('moedas')} **Saldo:** ${formatarPontos(a.saldo)}`,
				];
	const itens = [texto(linhas.join('\n'))];
	const botoes: ButtonBuilder[] = [];
	if (link) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel('Abrir a loja de pontos').setEmoji(icone('presente')));
	if (linkValido(d.site)) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(d.site).setLabel('Ir para a loja').setEmoji(icone('loja')));
	return {
		components: [container(botoes.length ? [...itens, linha(...botoes)] : itens, cor)],
		flags: MessageFlags.IsComponentsV2 as const,
		allowedMentions: { parse: [] as never[] },
	};
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Manda as DMs (se a pessoa fechou a DM, segue sem avisar). */
export async function mandarAvisos(client: Client, avisos: readonly Aviso[]): Promise<number> {
	if (!avisos.length || !configDosPontos().dmAoGanhar) return 0;
	const d = await dadosDaLoja();
	const cor = corDoTema();
	const link = linkDaLoja();
	let enviadas = 0;
	for (const [n, a] of avisos.entries()) {
		if (n) await esperar(ESPACO_ENTRE_DMS);
		const dm = { ...dmDosPontos(a, d, cor, link), ...umaVezSo() };
		const ok = await insistir(() => client.users.send(a.userId, dm), 1).then(
			() => true,
			() => false,
		);
		if (ok) enviadas++;
	}
	return enviadas;
}

/** Uma rodada completa: pedidos e clientes, depois os vínculos do site, depois as DMs. */
export async function rodadaDosPontos(client: Client): Promise<void> {
	const pedidos = await lerAgora();
	const site = configDosPontos().ativo ? await lerVinculosDoSite() : { avisos: [] as Aviso[] };
	await mandarAvisos(client, [...pedidos.avisos, ...site.avisos]);
}

function agendar(ms: number) {
	if (!cliente) return;
	relogio = setTimeout(tarefa('Kiro Points: leitura', async () => {
		try {
			if (cliente) await rodadaDosPontos(cliente);
		} catch (e) {
			console.warn('⚠️ Kiro Points: a leitura falhou:', e instanceof Error ? e.message : e);
		} finally {
			agendar(Math.max(1, configDosPontos().intervaloMin) * 60_000);
		}
	}), ms);
	relogio.unref?.();
}

/** Liga o relógio dos pontos (no ClientReady). */
export function iniciarPontos(client: Client<true>): void {
	pararPontos();
	cliente = client;
	iniciarRegistrosDosPontos(client);
	void recuperarResgates(client, corDoTema).catch((e) => console.warn('⚠️ Kiro Points: não consegui recuperar os resgates:', e instanceof Error ? e.message : e));
	const aviso = (e: unknown) => console.warn('⚠️ Kiro Points: a rodada dos resgates falhou:', e instanceof Error ? e.message : e);
	relogioDosCargos = repetir('Kiro Points: resgates', () => Promise.all([retomarResgates(client, corDoTema).catch(aviso), tirarCargosVencidos(client).catch(aviso)]), 60_000);
	relogioDosCargos.unref?.();
	void tirarCargosVencidos(client).catch(aviso);
	atualizarTodasAsLojas(client);
	agendar(10_000);
}

/** Faz uma leitura agora (o botão "Ler agora" do painel) e reinicia a contagem do relógio. */
export async function lerPontosAgora(client: Client): Promise<void> {
	if (relogio) clearTimeout(relogio);
	try {
		await rodadaDosPontos(client);
	} finally {
		if (cliente) agendar(Math.max(1, configDosPontos().intervaloMin) * 60_000);
	}
}

export function pararPontos(): void {
	if (relogio) clearTimeout(relogio);
	if (relogioDosCargos) clearInterval(relogioDosCargos);
	relogio = null;
	relogioDosCargos = null;
	cliente = null;
	pararRegistrosDosPontos();
}
