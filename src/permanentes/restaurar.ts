import { DiscordAPIError, SnowflakeUtil, type Guild, type NewsChannel, type TextChannel } from 'discord.js';
import fs from 'node:fs';
import { enviarNoCanal } from '../anuncio/envio';
import type { MensagemPronta } from '../anuncio/mensagem';
import { idsTrocados } from '../backup/identidade';
import { inventario } from '../olho/inventario';
import type { Declarada } from './registro';
import { codigoDe, insistir, mensagemExiste, recusado } from '../util/discord';
import { comTrava } from '../util/trava';
import { canalDeTexto } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { modulosDeclarados } from '../registro/registro';
import { acharLinha, anotarVolta, apagarLinha, criarLinha, linhaDaMensagem, linhasDe, mudarLinha, mudarSituacao, type ArquivoGuardado, type Linha, type TipoDaMensagem } from './banco';
import { caminhoDoArquivo, comIdsNovos, interativos, semArquivos, semIcones, type Conteudo } from './copia';
import { declaradas, semVolta, sincronizar, situacaoAgora } from './registro';

/**
 * Traz de volta as mensagens permanentes que faltam: primeiro os anúncios, depois os painéis. O que ainda está no canal
 * nunca é publicado de novo. Um painel é refeito pelo módulo dele, com os dados de agora; o resto volta da cópia, com os
 * canais, os cargos e os links trocados pelos novos. No fim, confere cada uma e se os botões dela têm quem responda.
 */

export interface PedidoDasMensagens {
	/** Quem pediu (null = o bot, sozinho). */
	por: string | null;
	/** ID de antes → ID de agora, dos canais e dos cargos (e do servidor). */
	mapa?: ReadonlyMap<string, string>;
	/** O servidor de onde veio o backup, quando é outro. */
	origem?: string;
	/** Só o que se perdeu com um canal que foi recriado. O que alguém apagou de um canal que continua lá fica apagado. */
	soRecriados?: boolean;
	/** Também os anúncios que alguém apagou à mão. */
	apagados?: boolean;
	/** Só o que os módulos daqui declaram (um servidor reserva não recebe os anúncios de lá). */
	soDeclaradas?: boolean;
	/** Só esta linha do registro. */
	so?: number;
	progresso?(etapa: string): void;
}

export interface FalhaDaMensagem {
	canal: string;
	mensagem: string;
	motivo: string;
}
export interface ResultadoDasMensagens {
	/** Anúncios, comunicados e posts que voltaram. */
	mensagens: number;
	paineis: number;
	/** Botões e menus dessas mensagens que respondem a quem toca. */
	componentes: number;
	falhas: FalhaDaMensagem[];
	/** Quantas de cada módulo. */
	porModulo: Record<string, number>;
}

/** Uma mensagem que pode precisar voltar. */
interface Vez {
	modulo: string;
	chave: string;
	nome: string;
	tipo: TipoDaMensagem;
	livre: boolean;
	canalId: string | null;
	mensagemId: string;
	linha: Linha | null;
	/** Um módulo ainda conta com ela. */
	declarada: boolean;
}

type Canal = TextChannel | NewsChannel;
const nomeDoCanal = (guild: Guild, v: Vez, canal?: Canal) => canal?.name ?? guild.channels.cache.get(v.canalId ?? '')?.name ?? v.linha?.canalNome ?? 'canal que não existe mais';

/** As mensagens livres do servidor antigo vêm para cá com os canais daqui. Duas vezes o mesmo pedido não cria duas. */
function trazerDeLa(guild: Guild, origem: string, trocas: ReadonlyMap<string, string>, apagados: boolean): void {
	for (const l of linhasDe(origem)) {
		const canal = trocas.get(l.canal);
		if (l.livre && canal && (l.situacao !== 'apagada' || apagados)) copiarLinha(guild, l, canal);
	}
}
const copiarLinha = (guild: Guild, { id: _, ...l }: Linha, canal: string): Linha | null => criarLinha({ ...l, guild: guild.id, canal, situacao: 'perdida', desde: Date.now(), mandando: null, vezes: 0 });

/** Tudo o que deveria estar nos canais. */
function reunir(guild: Guild, p: PedidoDasMensagens, trocas: ReadonlyMap<string, string>): Vez[] {
	const vezes: Vez[] = [];
	const vistas = new Set<number>();
	const agora = (id: string | null) => (id ? (trocas.get(id) ?? id) : null);
	for (const x of declaradas(guild).itens) {
		const canalId = agora(x.canalId);
		let linha = acharLinha(guild.id, x.modulo.id, x.chave, x.mensagemId);
		// A configuração veio de outro servidor com o número da mensagem de lá: a cópia dela está no registro de lá
		const deLa = !linha?.conteudo && canalId ? linhaDaMensagem(x.mensagemId) : null;
		if (deLa?.conteudo && canalId) {
			if (linha) apagarLinha(linha.id);
			linha = copiarLinha(guild, { ...deLa, modulo: x.modulo.id, chave: x.chave }, canalId);
		}
		if (linha) vistas.add(linha.id);
		vezes.push({ modulo: x.modulo.id, chave: x.chave, nome: x.nome, tipo: x.tipo, livre: !!x.livre, canalId, mensagemId: x.mensagemId, linha, declarada: true });
	}
	for (const l of linhasDe(guild.id)) {
		if (vistas.has(l.id) || (p.soDeclaradas && l.livre)) continue;
		vezes.push({ modulo: l.modulo, chave: l.chave, nome: l.nome, tipo: l.tipo, livre: !!l.livre, canalId: agora(l.canal), mensagemId: l.mensagem, linha: l, declarada: false });
	}
	return p.so ? vezes.filter((v) => v.linha?.id === p.so) : vezes;
}

/** O que falta no Discord e deve voltar neste pedido, na ordem: anúncios antes de painéis, canal por canal, do mais antigo para o mais novo. */
async function escolher(guild: Guild, p: PedidoDasMensagens, vezes: readonly Vez[]): Promise<Vez[]> {
	const voltar: { v: Vez; canal?: Canal }[] = [];
	for (const v of vezes) {
		const canal = canalDeTexto(guild, v.canalId);
		if (!canal) {
			if (v.linha) mudarSituacao(v.linha, 'perdida');
			// O canal saiu de propósito (se fosse para voltar, já teria voltado). Só o que um módulo ainda espera é um problema
			if ((v.declarada && !p.soRecriados && !v.livre) || p.so) voltar.push({ v });
			continue;
		}
		if (await mensagemExiste(canal, v.mensagemId)) {
			if (v.linha) mudarLinha(v.linha.id, { canal: canal.id, canalNome: canal.name, situacao: 'no_ar', mandando: null });
			continue;
		}
		const comOCanal = v.linha?.situacao === 'perdida' || canal.createdTimestamp > SnowflakeUtil.timestampFrom(v.mensagemId);
		if (v.linha && semVolta(v.linha) && !p.so) continue;
		const quer = comOCanal || !!p.so || (!p.soRecriados && (v.tipo === 'painel' || !!p.apagados));
		if (quer) voltar.push({ v, canal });
		else if (v.linha) mudarSituacao(v.linha, 'apagada');
	}
	const lugar = (c?: Canal) => (c ? (c.parent?.rawPosition ?? -1) * 1000 + c.rawPosition : Infinity);
	return voltar.sort((a, b) => Number(a.v.tipo === 'painel') - Number(b.v.tipo === 'painel') || lugar(a.canal) - lugar(b.canal) || (a.v.linha?.criada ?? 0) - (b.v.linha?.criada ?? 0) || (BigInt(a.v.mensagemId) < BigInt(b.v.mensagemId) ? -1 : 1)).map((x) => x.v);
}

const marcaDe = (c: Conteudo) => JSON.stringify([c.content, c.embeds.map((e) => e.title ?? e.description), textosDe(c.components)]);
/** Os textos e os botões, sem os ícones (o Discord devolve cada um do jeito dele). */
function textosDe(x: unknown): unknown[] {
	if (Array.isArray(x)) return x.flatMap(textosDe);
	if (!x || typeof x !== 'object') return [];
	const o = x as Record<string, unknown>;
	return [...['content', 'label', 'custom_id'].flatMap((k) => (typeof o[k] === 'string' ? [o[k]] : [])), ...textosDe(o.components), ...textosDe(o.accessory)];
}

/** Comecei a mandar e o bot caiu antes de anotar: ela pode já estar no canal. */
async function acharAQueFicou(canal: Canal, l: Linha, trocas: ReadonlyMap<string, string>): Promise<string | null> {
	if (!l.mandando || !l.conteudo) return null;
	const quero = marcaDe(comIdsNovos(JSON.parse(l.conteudo) as Conteudo, trocas));
	const botoes = interativos((JSON.parse(l.conteudo) as Conteudo).components).sort().join();
	const recentes = await canal.messages.fetch({ limit: 100, cache: false });
	for (const m of recentes.values()) {
		if (m.author.id !== canal.client.user.id || m.createdTimestamp < l.mandando - 60_000 || linhaDaMensagem(m.id, canal.guildId)) continue;
		const components = m.components.map((c) => c.toJSON() as unknown as Record<string, unknown>);
		const dela: Conteudo = { content: m.content, embeds: m.embeds.map((e) => e.toJSON() as unknown as Record<string, unknown>), components, flags: 0 };
		// Um painel é refeito com os dados de agora: o que não muda nele são os botões
		if (l.tipo === 'painel' && botoes ? interativos(components).sort().join() === botoes : marcaDe(dela) === quero) return m.id;
	}
	return null;
}

/** Manda a cópia no canal. Devolve o ID novo e o que ficou faltando nela. */
async function mandarACopia(canal: Canal, l: Linha, trocas: ReadonlyMap<string, string>): Promise<{ id: string; faltou: string[] }> {
	const arquivos = JSON.parse(l.arquivos) as ArquivoGuardado[];
	const [tenho, perdidos] = [arquivos.filter((a) => a.guardado && fs.existsSync(caminhoDoArquivo(a.guardado))), arquivos.filter((a) => !a.guardado || !fs.existsSync(caminhoDoArquivo(a.guardado)))];
	const c = semArquivos(comIdsNovos(JSON.parse(l.conteudo!) as Conteudo, trocas), new Set(perdidos.map((a) => a.nome)));
	const codigo = codigoDe('permanente', l.guild, l.modulo, l.chave, l.mensagem);
	const enviar = (x: Conteudo) => insistir(() => enviarNoCanal(canal, { ...paraMandar(x), arquivos: tenho.map((a) => ({ caminho: caminhoDoArquivo(a.guardado!), nome: a.nome, tipo: a.tipo })) }, codigo), 1);
	try {
		return { id: (await enviar(c)).id, faltou: perdidos.map((a) => a.nome) };
	} catch (e) {
		if (!recusado(e)) throw e;
		return { id: (await enviar(semIcones(c))).id, faltou: [...perdidos.map((a) => a.nome), 'os ícones dos botões'] };
	}
}
/** Do jeito que o Discord recebe. Ninguém é marcado de novo por uma mensagem que voltou. */
const paraMandar = (c: Conteudo) => ({ ...(c.content ? { content: c.content } : {}), ...(c.embeds.length ? { embeds: c.embeds } : {}), components: c.components, flags: c.flags, allowedMentions: { parse: [] } }) as unknown as Omit<MensagemPronta, 'arquivos'>;

const moduloDe = (id: string): Declarada['modulo'] | undefined => modulosDeclarados().find((m): m is Declarada['modulo'] => m.id === id && !!m.permanentes);

/** Publica uma. Devolve onde ela ficou, o motivo de não ter dado, ou null se o módulo não tem mais isso. */
async function publicar(guild: Guild, v: Vez, trocas: ReadonlyMap<string, string>): Promise<{ canalId: string; mensagemId: string; faltou: string[] } | { erro: string } | null> {
	const deles = moduloDe(v.modulo)?.permanentes;
	const canal = canalDeTexto(guild, v.canalId);
	const l = v.linha;
	const ficou = canal && l ? await acharAQueFicou(canal, l, trocas) : null;
	if (l) mudarLinha(l.id, { mandando: Date.now() });
	let motivo = 'não tenho uma cópia dessa mensagem';
	if (deles?.refazer && !v.livre) {
		// A que ficou sem dono sai: o módulo publica outra e guarda o número dela
		if (canal && ficou) await canal.messages.delete(ficou).catch(() => {});
		const r = await deles.refazer(guild, v.chave, v.canalId).catch((e: unknown) => ({ erro: explicarErro(e) }));
		if (!r) return null;
		if (!('erro' in r)) return { canalId: r.canalId, mensagemId: r.mensagemId, faltou: [] };
		if (!deles.trocar) return r;
		motivo = r.erro;
	}
	if (!canal) return { erro: 'o canal não existe mais' };
	if (!l?.conteudo) return { erro: motivo };
	const { id, faltou } = ficou && !deles?.refazer ? { id: ficou, faltou: [] } : await mandarACopia(canal, l, trocas);
	deles?.trocar?.(guild, v, { canalId: canal.id, mensagemId: id });
	return { canalId: canal.id, mensagemId: id, faltou };
}

/** Os botões e os menus da mensagem que está no canal: quantos têm quem responda, e os que não têm. */
async function conferir(guild: Guild, canalId: string, mensagemId: string): Promise<{ certos: number; sem: string[] } | { erro: string }> {
	const canal = canalDeTexto(guild, canalId);
	const m = await canal?.messages.fetch({ message: mensagemId, cache: false, force: true }).catch(() => null);
	if (!m) return { erro: 'publiquei, mas ela não apareceu no canal quando fui conferir' };
	const rotas = new Set(inventario.botoes());
	const ids = interativos(m.components.map((c) => c.toJSON()));
	const sem = [...new Set(ids.map((id) => id.split(':')[0]).filter((x) => rotas.size && !rotas.has(x)))];
	return { certos: ids.filter((id) => !sem.includes(id.split(':')[0])).length, sem };
}

/** Acima disto, não mando os arquivos de novo só para trocar um link (eles passam pela memória, que é pouca). */
const MAX_PARA_EDITAR = 4 * 1024 * 1024;
/** As mensagens livres que continuam no ar e falam de um canal recriado, ou têm o link de uma mensagem que voltou com outro número. */
async function trocarReferencias(guild: Guild, trocas: ReadonlyMap<string, string>, falhas: FalhaDaMensagem[]): Promise<void> {
	for (const l of linhasDe(guild.id)) {
		if (!l.livre || l.situacao !== 'no_ar' || !l.conteudo) continue;
		const certo = comIdsNovos(JSON.parse(l.conteudo) as Conteudo, trocas);
		const pronto = JSON.stringify(certo);
		if (pronto === l.conteudo) continue;
		const arquivos = (JSON.parse(l.arquivos) as ArquivoGuardado[]).filter((a) => a.guardado && fs.existsSync(caminhoDoArquivo(a.guardado)));
		const falhou = (motivo: string) => falhas.push({ canal: l.canalNome ?? 'canal', mensagem: l.nome, motivo: `ela fala de um canal ou mensagem que mudou de endereço, e não consegui corrigir: ${motivo}` });
		if (arquivos.length !== (JSON.parse(l.arquivos) as unknown[]).length || arquivos.reduce((n, a) => n + a.tamanho, 0) > MAX_PARA_EDITAR) {
			falhou('os arquivos dela são grandes demais para mandar de novo');
			continue;
		}
		try {
			const { flags: _, ...edicao } = paraMandar(certo);
			await canalDeTexto(guild, l.canal)?.messages.edit(l.mensagem, { ...edicao, files: arquivos.map((a) => ({ attachment: caminhoDoArquivo(a.guardado!), name: a.nome })), attachments: [] });
			mudarLinha(l.id, { conteudo: pronto });
		} catch (e) {
			falhou(explicarErro(e));
		}
	}
}

/** Traz de volta o que falta. Uma por vez em cada servidor: dois pedidos juntos não publicam duas vezes. */
export const restaurarMensagens = (guild: Guild, p: PedidoDasMensagens): Promise<ResultadoDasMensagens> => comTrava(`permanentes:${guild.id}`, () => restaurar(guild, p));

async function restaurar(guild: Guild, p: PedidoDasMensagens): Promise<ResultadoDasMensagens> {
	const r: ResultadoDasMensagens = { mensagens: 0, paineis: 0, componentes: 0, falhas: [], porModulo: {} };
	if (guild.available === false) return r;
	const trocas = new Map([...idsTrocados(guild.id), ...(p.mapa ?? [])]);
	const outro = p.origem && p.origem !== guild.id ? p.origem : null;
	if (!outro) sincronizar(guild);
	else if (!p.soDeclaradas) trazerDeLa(guild, outro, trocas, !!p.apagados);
	const vezes = await escolher(guild, p, reunir(guild, p, trocas));
	const feitas: { v: Vez; canalId: string; mensagemId: string }[] = [];
	for (const [k, v] of vezes.entries()) {
		p.progresso?.(`Mensagens e painéis: ${k + 1}/${vezes.length}`);
		const falhou = (motivo: string) => r.falhas.push({ canal: nomeDoCanal(guild, v, canalDeTexto(guild, v.canalId)), mensagem: v.nome, motivo });
		const anotar = (nova: string | null, motivo: string | null) => anotarVolta({ guild: guild.id, modulo: v.modulo, chave: v.chave, nome: v.nome, canal: v.canalId ?? '', antiga: v.mensagemId, nova, em: Date.now(), por: p.por, motivo });
		let x: Awaited<ReturnType<typeof publicar>>;
		try {
			x = await publicar(guild, v, trocas);
		} catch (e) {
			x = { erro: e instanceof DiscordAPIError ? `o Discord recusou (${explicarErro(e)})` : explicarErro(e) };
		}
		if (!x) {
			if (v.linha) apagarLinha(v.linha.id);
			continue;
		}
		if ('erro' in x) {
			// `mandando` fica: se a resposta do Discord se perdeu, na próxima vez procuro a que pode ter chegado
			if (v.linha) mudarLinha(v.linha.id, { erro: x.erro });
			falhou(x.erro);
			anotar(null, x.erro);
			continue;
		}
		if (v.linha) {
			// A cópia passa a ser do que está no canal agora, com os números novos. A próxima volta lê de novo
			const conteudo = v.linha.conteudo && JSON.stringify(comIdsNovos(JSON.parse(v.linha.conteudo) as Conteudo, trocas));
			mudarLinha(v.linha.id, { mensagem: x.mensagemId, canal: x.canalId, canalNome: canalDeTexto(guild, x.canalId)?.name, conteudo, copiada: null, situacao: 'no_ar', desde: Date.now(), mandando: null, erro: null, vezes: v.linha.vezes + 1 });
		}
		trocas.set(v.mensagemId, x.mensagemId);
		if (x.faltou.length) falhou(`voltou, mas sem ${x.faltou.join(', ')}: não tenho mais esse pedaço guardado, ou o Discord não aceitou`);
		anotar(x.mensagemId, null);
		r[v.tipo === 'painel' ? 'paineis' : 'mensagens']++;
		r.porModulo[v.modulo] = (r.porModulo[v.modulo] ?? 0) + 1;
		feitas.push({ v, canalId: x.canalId, mensagemId: x.mensagemId });
	}
	// Os números novos entram no registro antes de conferir: daqui em diante, ninguém depende dos antigos
	sincronizar(guild);
	await trocarReferencias(guild, trocas, r.falhas);
	for (const { v, canalId, mensagemId } of feitas) {
		const c = await conferir(guild, canalId, mensagemId);
		if ('erro' in c || c.sem.length) r.falhas.push({ canal: nomeDoCanal(guild, v, canalDeTexto(guild, canalId)), mensagem: v.nome, motivo: 'erro' in c ? c.erro : `há botões que ninguém responde (${c.sem.join(', ')})` });
		if (!('erro' in c)) r.componentes += c.certos;
	}
	return r;
}

/** O que está faltando agora, sem publicar nada: painéis, anúncios que foram embora com o canal e anúncios apagados à mão. */
export function oQueFalta(guild: Guild): { paineis: Linha[]; perdidos: Linha[]; apagados: Linha[] } {
	const quais = (tipo: TipoDaMensagem, ...situacoes: Linha['situacao'][]) => linhasDe(guild.id).filter((l) => l.tipo === tipo && situacoes.includes(situacaoAgora(guild, l)) && !semVolta(l));
	return { paineis: quais('painel', 'apagada', 'perdida'), perdidos: quais('anuncio', 'perdida'), apagados: quais('anuncio', 'apagada') };
}
