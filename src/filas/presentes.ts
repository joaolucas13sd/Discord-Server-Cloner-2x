import type { Guild } from 'discord.js';
import { COR_DO_LOG, escrito } from '../logs/registrar';
import { buscarCatalogo, lojaConfigurada } from '../loja/ereemby';
import type { Presente } from '../presentes/dados';
import { semAcentos } from '../util/busca';
import { bancoDa } from './banco';
import { lerConfig, palavrasDosPresentes } from './dados';
import type { Fila } from './fila';
import { anotar, doPresente, esquecer, gravar, receberPresente, verPedido, type Pedido } from './pedidos';
import { registrar } from './registros';
import { FILAS } from './todas';

/**
 * Os presentes de terceiros, que chegam pelos avisos de presentes do site (src/presentes/): quando o produto é de entrega
 * manual, o presente entra na fila dele e abre um canal com quem comprou. O link do presente fica nos avisos: não vem para cá.
 */

/** "Decoração-de Perfil" → " decoracao de perfil ": com as pontas soltas, "Nitro" só vale como palavra inteira. */
const junto = (t: string) => ` ${semAcentos(t.normalize('NFKC')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
export const lerPalavras = (t: string): string[] => [...new Set(t.split(/[,;\n]/).map((x) => x.trim()).filter((x) => junto(x).trim()))];

/** De que fila é este produto: vale a palavra mais longa. Só as filas ligadas. */
export function filaDoPresente(guildId: string, produto: string): Fila | null {
	const nome = junto(produto);
	const achadas = FILAS.filter((f) => lerConfig(f, guildId).ativo).flatMap((f) =>
		lerPalavras(palavrasDosPresentes(f, guildId))
			.filter((x) => nome.includes(junto(x)))
			.map((x) => ({ f, letras: junto(x).length })),
	);
	return achadas.sort((a, b) => b.letras - a.letras)[0]?.f ?? null;
}

/** Os avisos novos do site. Lança se a fila certa está sem banco: o aviso espera no site, em vez de se perder. */
export function receberPresentes(guild: Guild, lista: readonly Presente[]): void {
	for (const x of lista) {
		if (x.tipo === 'resgatado') {
			abriram(guild, x);
			continue;
		}
		const f = filaDoPresente(guild.id, x.produto);
		if (!f) continue;
		const parado = bancoDa(f).problema();
		if (parado) throw new Error(`o banco dos ${f.pedidos} não abriu (${parado})`);
		const { r, id } = receberPresente(f, guild.id, {
			id: x.id,
			pedido: x.pedido,
			item: { produto: x.produto.slice(0, 100), opcao: null, quantidade: 1 },
			produto: `${x.produtoId ?? ''}/${x.opcaoId ?? ''}`,
			em: x.em,
			valor: x.valor,
			comprador: { nome: x.criador.nome ?? x.de, discord: x.criador.discord },
		});
		const p = r === 'virou' ? verPedido(f, guild.id, id) : null;
		if (p) void registrar(guild, 'presente', p, { titulo: 'O pedido é um presente', linhas: [['Agora', 'o presenteador diz no canal quem recebeu']] });
	}
}

/** O presente foi aberto no site por alguém que ele identificou: ajuda a equipe a conferir, e não muda nada sozinho. */
function abriram(guild: Guild, x: Presente) {
	const quem = x.cliente?.identificado ? x.cliente.discord : null;
	if (!quem) return;
	for (const f of FILAS) {
		if (bancoDa(f).problema()) continue;
		const p = doPresente(f, guild.id, x.id);
		if (p) anotar(p, 'presente', `O presente foi aberto no site por <@${quem}>`);
	}
}

/** Depois de tantas falhas da loja, sigo: as palavras da fila já dizem que o produto é de entrega manual. */
const MAX_FALHAS = 4;
/** A loja entrega este produto sozinha? Só os presentes que ainda não têm canal são conferidos. Devolve null se ele saiu da fila. */
export async function conferirEntrega(guild: Guild, p: Pedido): Promise<Pedido | null> {
	if (p.conferir === null || p.canal) return p;
	if (lojaConfigurada() && p.vezes < MAX_FALHAS) {
		const [produtoId, opcaoId] = p.conferir.split('/');
		const cat = await buscarCatalogo();
		const nome = junto(p.itens[0].produto);
		const iguais = cat.produtos.filter((x) => junto(x.name) === nome);
		const produto = cat.produtos.find((x) => x.id === produtoId) ?? (iguais.length === 1 ? iguais[0] : undefined);
		const opcao = produto && opcaoId ? cat.porProduto.get(produto.id)?.find((v) => v.id === opcaoId) : undefined;
		if ((opcao?.delivery ?? produto?.delivery)?.automatic) {
			await registrar(guild, 'presente', p, { titulo: 'Presente de entrega automática: não abri canal', cor: COR_DO_LOG.neutro, linhas: [['Motivo', `a loja entrega ${escrito(produto!.name, 80)} sozinha`]] });
			esquecer(p);
			return null;
		}
	}
	return gravar(p, { conferir: null });
}
