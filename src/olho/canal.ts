import type { Client, Guild, MessageCreateOptions } from 'discord.js';
import { conectado } from '../conexao';
import { repetir } from '../util/acompanhar';
import { falhaPassageira, servidorPronto, sumiu } from '../util/discord';
import { FLAGS_PAINEL, canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { abertas, lerConfig, mudarDados, mudarOcorrencia, ocorrenciaDe, resolvidas, servidorDaCentral, silenciadas, verDados, type Destino, type Ocorrencia } from './dados';
import { comMencao, mandarJa, mandarUmaVez, noCanal } from './destinos';
import { memoriaEmUso } from './memoria';
import { limiteDeMemoria, medirAtraso, pararDeMedir } from './verificacoes';
import { marcaDo, marcaDoRelatorio, mensagemDaVolta, mensagemDoProblema, mensagemDoRelatorio, type Recursos } from './mensagens';
import { baterPonto, conferirAVolta, esquecerMemoria, receberSinal, vigiar } from './motor';
import { publicarDoSite } from './publicar';
import { enderecosUsados, ouvirSinais } from './sinais';
import { lerDoSite, situacaoDoSite } from './site';

/** O que o bot percebe vira mensagem aqui, e o relógio do Olho de Deus. Os avisos do site saem pelo publicar.ts. */

/** Manda uma vez só: anoto antes, e se eu cair no meio, procuro no canal antes de repetir. */
async function postar(guild: Guild, o: Readonly<Ocorrencia>, d: Destino, m: MessageCreateOptions, marca: string): Promise<boolean> {
	return noCanal(guild, d, async (canal) => {
		const jaComecei = !!o.mandando?.[d];
		if (!jaComecei) mudarOcorrencia(guild.id, o.id, (x) => void ((x.mandando ??= {})[d] = Date.now()), { logo: true });
		// Com o disco cheio, a anotação fica só na memória: sigo assim mesmo, porque é justo aí que o aviso importa
		const id = await mandarUmaVez(canal, d, m, marca, jaComecei);
		mudarOcorrencia(
			guild.id,
			o.id,
			(x) => {
				x.mensagens[d] = { canalId: canal.id, id };
				delete x.mandando?.[d];
			},
			{ logo: true },
		);
	});
}

const EDITAR_A_CADA = 60_000;
/** Atualiza as mensagens que já saíram: um problema que se repete não vira outra mensagem. */
async function editar(guild: Guild, o: Readonly<Ocorrencia>): Promise<void> {
	let certo = true;
	const { components } = mensagemDoProblema(o);
	for (const d of ['criticos', o.origem] as const) {
		const m = o.mensagens[d];
		const canal = m && canalDeTexto(guild, m.canalId);
		if (!m || !canal) continue;
		try {
			await canal.messages.edit(m.id, { components: components as never, flags: FLAGS_PAINEL, allowedMentions: { parse: [] } });
		} catch (e) {
			// Apagaram a mensagem: não insisto nela. O resto tenta de novo na próxima volta
			if (falhaPassageira(e)) certo = false;
			else if (!sumiu(e)) console.warn(`🛡️ Olho de Deus: não consegui atualizar ${o.id}: ${explicarErro(e)}`);
		}
	}
	mudarOcorrencia(guild.id, o.id, (x) => {
		x.editadaEm = Date.now();
		// Mudou de novo enquanto eu editava? Então ainda falta mostrar
		if (certo && x.vezes === o.vezes && !!x.resolvida === !!o.resolvida && x.recuperacoes.length === o.recuperacoes.length) x.mudou = false;
	});
}

const destinosDo = (o: Readonly<Ocorrencia>): Destino[] => (o.gravidade === 'critico' ? ['criticos', o.origem] : [o.origem]);
/** Só por volta: um monte de problemas de uma vez não pode travar o bot no limite de mensagens do Discord. */
const POR_VOLTA = 10;

export function recursos(client: Client): Recursos {
	const d = enderecosUsados().find((e) => e.host === 'discord.com');
	const limite = limiteDeMemoria();
	const mb = (n: number) => Math.round(n / 1024 / 1024);
	return { memoriaMB: mb(memoriaEmUso()), limiteMB: limite && mb(limite), ping: client.ws.ping > 0 ? Math.round(client.ws.ping) : null, resposta: d?.respostas ? Math.round(d.tempo / d.respostas) : null };
}

async function esvaziar(guild: Guild): Promise<void> {
	const livres = { n: POR_VOLTA };
	await publicarDoSite(guild, livres);
	for (const { id, doSite } of abertas(guild.id)) {
		if (doSite) continue;
		for (const d of destinosDo(ocorrenciaDe(guild.id, id)!)) {
			const o = ocorrenciaDe(guild.id, id);
			if (!o || o.resolvida || o.mensagens[d] || livres.n <= 0) continue;
			livres.n--;
			// A mensagem já sai com o que se sabe agora
			await postar(guild, o, d, comMencao(guild, mensagemDoProblema(o), o.gravidade, d), marcaDo(o, 'alerta'));
		}
		const o = ocorrenciaDe(guild.id, id);
		if (o?.mudou && Object.keys(o.mensagens).length && Date.now() - o.editadaEm >= EDITAR_A_CADA) await editar(guild, o);
	}
	// As mais antigas primeiro: a ordem no canal é a ordem em que passaram
	for (const { id, doSite } of resolvidas(guild.id).reverse()) {
		if (doSite) continue;
		const o = ocorrenciaDe(guild.id, id)!;
		if (o.mudou && (o.mensagens.criticos || o.mensagens[o.origem])) await editar(guild, o);
		if (o.mensagens.restaurados || livres.n <= 0) continue;
		livres.n--;
		await postar(guild, o, 'restaurados', mensagemDaVolta(o), marcaDo(o, 'restaurado'));
	}
	const { relatorio, auditoria, site, proxima } = verDados(guild.id);
	if (!relatorio || !auditoria) return;
	if (!lerConfig(guild.id).relatorios) return void mudarDados(guild.id, (d) => void (d.relatorio = null));
	const saiu = await noCanal(guild, 'central', async (canal) => {
		const marca = marcaDoRelatorio(auditoria);
		const jaComecei = !!relatorio.desde;
		if (!jaComecei) mudarDados(guild.id, (d) => void (d.relatorio && (d.relatorio.desde = Date.now())), { logo: true });
		await mandarUmaVez(canal, 'central', mensagemDoRelatorio(auditoria, abertas(guild.id), site, situacaoDoSite(guild.id).texto, proxima, recursos(guild.client), silenciadas(guild.id)), marca, jaComecei);
	});
	if (saiu) mudarDados(guild.id, (d) => void (d.relatorio?.em === relatorio.em && (d.relatorio = null)), { logo: true });
}

let mandando: Promise<void> | null = null;
let deNovo = false;
/** Leva para os canais o que mudou. Duas levas nunca andam juntas: é o que impede duas mensagens iguais. */
export function mandarAosCanais(guild: Guild): Promise<void> {
	if (mandando) {
		deNovo = true;
		return mandando;
	}
	return (mandando = (async () => {
		do {
			deNovo = false;
			if (lerConfig(guild.id).ativo && conectado(guild.client)) await esvaziar(guild);
		} while (deNovo);
	})()
		.catch((e) => console.error(`🛡️ Olho de Deus: ${explicarErro(e)}`))
		.finally(() => void (mandando = null)));
}

// ---------- O relógio ----------

const A_CADA = 60_000;
/** Um problema novo não espera o relógio: sai em segundos (e um monte junto sai de uma vez). */
const PRESSA = 2_000;
let relogio: NodeJS.Timeout | undefined;
let pressa: NodeJS.Timeout | undefined;
let primeira: NodeJS.Timeout | undefined;
let cliente: Client<true> | null = null;
let andando: Promise<void> | null = null;
const daCentral = () => (cliente ? servidorPronto(cliente, servidorDaCentral()) : undefined);

function comPressa() {
	pressa ??= setTimeout(() => {
		pressa = undefined;
		const guild = daCentral();
		if (guild) void mandarAosCanais(guild);
	}, PRESSA);
	pressa.unref();
}

/** Uma volta: confere tudo, lê o site e leva as novidades para os canais. */
export const rodadaDoOlho = (client: Client<true>): Promise<void> =>
	(andando ??= (async () => {
		const guild = servidorPronto(client, servidorDaCentral());
		if (!guild) return;
		try {
			await lerDoSite(guild);
		} catch (e) {
			console.error(`🛡️ Olho de Deus: ao ler o site: ${explicarErro(e)}`);
		}
		await vigiar(client, guild);
		await mandarAosCanais(guild);
	})()
		.catch((e) => console.error(`🛡️ Olho de Deus: ${explicarErro(e)}`))
		.finally(() => void (andando = null)));

export function iniciarOlho(client: Client<true>) {
	pararOlho();
	cliente = client;
	esquecerMemoria();
	mandarJa();
	const guildId = servidorDaCentral();
	if (guildId) conferirAVolta(guildId);
	medirAtraso();
	ouvirSinais((s) => void (receberSinal(s) && comPressa()));
	relogio = repetir('Olho de Deus', () => rodadaDoOlho(client), A_CADA);
	relogio.unref();
	// A primeira volta espera os outros serviços ligarem e o Discord entregar os canais
	primeira = setTimeout(() => void rodadaDoOlho(client), 15_000);
	primeira.unref();
}
export function pararOlho() {
	if (cliente && servidorDaCentral()) baterPonto({ desligando: true });
	clearTimeout(primeira);
	clearInterval(relogio);
	clearTimeout(pressa);
	relogio = pressa = primeira = undefined;
	cliente = null;
	ouvirSinais(null);
	pararDeMedir();
}
