import type { Client, Guild } from 'discord.js';
import { problemaAoSalvar } from '../armazenamento';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { conexaoDosPedidos, servidorDosPedidos } from '../pedidos/dados';
import { chamarSite, dataDe, escrita, idDoSite, objeto, objetos, pessoaDe, type Objeto } from '../pedidos/site';
import { codigoDe, servidorPronto } from '../util/discord';
import { MOTIVO_NO_SITE, mandarDm } from '../util/dm';
import { buscarUsuario } from '../util/membros';
import { emPartes } from '../util/texto';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja, linkDaLoja, linkValido } from '../vendas/catalogo';
import { MAX_REPOSICOES, lerRestock, limparMemoria, mudarMemoria, restockLigado, verAviso, verMemoria } from './dados';
import { dmDeRestock, marcaDoAviso, type ProdutoDoAviso } from './mensagem';
import { atualizarSaude, esquecerSaude, saudeDoRestock } from './saude';
import { repetir } from '../util/acompanhar';

/**
 * As DMs de restock ("AVISAR QUANDO VOLTAR"). A cada 30 segundos o bot reserva no site os avisos prontos, manda cada um
 * na DM de quem pediu e conta o resultado. Um aviso reservado e não confirmado volta sozinho para a fila do site; a
 * memória no disco é o que impede uma segunda DM.
 */

/** Os testes encurtam. */
export const ritmo = { rodada: 30_000, umSegundo: 1000 };
const LOTES = 3;
const RESULTADOS_POR_VEZ = 50;
const MAX_SEGUIDAS = 3;
/** A reserva dura 3 minutos: peço só o que dá para mandar em 2, e perto do fim não começo outra DM. */
const TEMPO_DO_LOTE = 120_000;
const RESERVA = 150_000;
const MAX_POR_LOTE = 30;
const SAUDE = 5 * 60_000;

const avisar = (guild: Guild, tipo: string, r: Parameters<typeof registrarEvento>[2]) => void registrarEvento(guild, `restock.${tipo}`, r);

/** Conta ao site o que aconteceu. O que ele não recebeu fica no disco para a próxima rodada. */
async function contarResultados(): Promise<void> {
	const falta = Object.entries(verMemoria().avisos).filter(([, a]) => a.contar);
	for (const parte of emPartes(falta, RESULTADOS_POR_VEZ)) {
		await chamarSite((l) => l.restockResultado(parte.map(([id, a]) => (a.estado === 'enviado' ? { id, ok: true } : { id, ok: false, motivo: a.motivo ?? 'temporario' }))));
		mudarMemoria((d) => {
			for (const [id] of parte) delete d.avisos[id]?.contar;
		});
	}
}

/** Um aviso. Devolve o que somar na reposição, ou null se ele já tinha saído. */
async function entregar(guild: Guild, aviso: Objeto, evento: string, p: Omit<ProdutoDoAviso, 'link'>, linkDoProduto: string | null): Promise<'enviado' | 'dm_fechada' | 'fora_do_servidor' | 'usuario_inexistente' | 'temporario' | null> {
	const id = idDoSite(aviso.id);
	if (!id) throw new Error('o site mandou um aviso de restock num formato que não entendi');
	const antes = verAviso(id);
	// Já mandei e o site não soube: só confirmo de novo
	if (antes?.estado === 'enviado') return mudarMemoria((d) => void (d.avisos[id].contar = true)), null;
	const falhou = (motivo: 'dm_fechada' | 'fora_do_servidor' | 'usuario_inexistente' | 'temporario', tentando?: number) => {
		mudarMemoria((d) => void (d.avisos[id] = { estado: 'falhou', em: Date.now(), motivo, contar: true, ...(tentando ? { tentando } : {}) }));
		return motivo;
	};
	const pessoa = pessoaDe(aviso.discord_id);
	// O link do aviso já abre na opção certa: vale mais que o do produto
	const link = escrita(512, aviso.link) ?? linkDoProduto;
	if (!pessoa || !link || !(await linkDaLoja(link, lerRestock(guild.id).dominios))) {
		falhou('temporario');
		throw new Error(pessoa ? 'o link do produto que veio do site não é da loja: não mandei o aviso' : 'o site mandou um aviso de restock sem um Discord válido');
	}
	const client = guild.client;
	const [loja, usuario] = await Promise.all([dadosDaLoja(), buscarUsuario(client, pessoa).catch(() => null)]);
	const dm = dmDeRestock(lerRestock(guild.id), { ...p, link }, { displayName: usuario?.displayName ?? 'cliente' }, loja, { id });
	// Anoto antes de mandar: se o bot cair agora, a próxima vez procura a mensagem na DM antes de repetir
	const desde = antes?.tentando;
	const tentando = desde ?? Date.now();
	mudarMemoria((d) => void (d.avisos[id] = { estado: 'mandando', em: Date.now(), tentando }));
	if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não mando nenhum aviso assim, para não repetir depois');
	const foi = await mandarDm(client, guild, pessoa, dm, { codigo: codigoDe('restock', evento, id), marca: marcaDoAviso(id), desde });
	if (!foi.ok) return falhou(MOTIVO_NO_SITE[foi.tipo], foi.tipo === 'passageira' ? tentando : undefined);
	mudarMemoria((d) => void (d.avisos[id] = { estado: 'enviado', em: Date.now(), contar: true }));
	return 'enviado';
}

/** Uma reposição e quem espera por ela. Devolve quantas DMs seguidas o Discord não respondeu. */
async function mandarReposicao(guild: Guild, e: Objeto, pode: () => boolean): Promise<number> {
	const produto = objeto(e.produto);
	const id = idDoSite(e.id) ?? 'sem_id';
	const opcao = escrita(100, produto.opcao);
	const base = escrita(200, produto.nome) ?? 'Produto';
	const nome = opcao && !base.includes(opcao) ? `${base} (${opcao})` : base;
	const quantidade = typeof e.estoque === 'number' && e.estoque >= 0 ? e.estoque : null;
	const imagem = escrita(512, produto.imagem);
	const p = { nome, imagem: linkValido(imagem) ? imagem : null, quantidade };
	const soma = { enviados: 0, falhas: {} as Record<string, number> };
	let seguidas = 0;
	let falha: unknown = null;
	for (const aviso of objetos(e.avisos)) {
		if (!pode() || seguidas >= MAX_SEGUIDAS) break;
		try {
			const r = await entregar(guild, aviso, id, p, escrita(512, produto.link));
			if (r === null) continue;
			if (r === 'enviado') soma.enviados++;
			else soma.falhas[r] = (soma.falhas[r] ?? 0) + 1;
			seguidas = r === 'temporario' ? seguidas + 1 : 0;
		} catch (x) {
			falha ??= x;
		}
		await new Promise((pronto) => setTimeout(pronto, lerRestock(guild.id).pausa * ritmo.umSegundo));
	}
	// Uma falha passageira volta sozinha: só entra na conta o que terminou
	const terminaram = Object.entries(soma.falhas).filter(([k]) => k !== 'temporario');
	if (soma.enviados || terminaram.length) {
		mudarMemoria((d) => {
			let r = d.reposicoes.find((x) => x.id === id);
			if (!r) d.reposicoes.push((r = { id, nome, quantidade, em: dataDe(e.reposto_em) ?? Date.now(), enviados: 0, falhas: {} }));
			r.enviados += soma.enviados;
			for (const [k, n] of terminaram) r.falhas[k] = (r.falhas[k] ?? 0) + n;
			d.reposicoes = d.reposicoes.slice(-MAX_REPOSICOES);
		});
		// Só os números: quem pediu o aviso não aparece junto do produto
		avisar(guild, 'enviada', { cor: terminaram.length ? COR_DO_LOG.atencao : COR_DO_LOG.bom, linhas: [['Produto', escrito(nome, 200)], ['Avisos enviados', soma.enviados], ...Object.entries(soma.falhas).map(([k, n]): [string, number] => [MOTIVOS[k] ?? k, n])] });
	}
	if (falha) throw falha;
	return seguidas;
}
export const MOTIVOS: Record<string, string> = { dm_fechada: 'DM fechada', fora_do_servidor: 'Fora do servidor', usuario_inexistente: 'Conta que não existe mais', temporario: 'Vou tentar de novo' };

// ---------- O relógio ----------

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
/** Muda quando o serviço para: a rodada antiga percebe e não manda mais nada. */
let geracao = 0;
let andando: Promise<void> | null = null;
let falha: { vezes: number; em: number; motivo: string } | null = null;
export const falhaDoRestock = () => falha;

async function rodar(guild: Guild): Promise<void> {
	const vez = geracao;
	await contarResultados();
	for (let n = 0; n < LOTES && restockLigado(guild.id) && vez === geracao; n++) {
		const pegueiEm = Date.now();
		const pode = () => vez === geracao && restockLigado(guild.id) && Date.now() - pegueiEm < RESERVA;
		const limite = Math.min(MAX_POR_LOTE, Math.max(1, Math.floor(TEMPO_DO_LOTE / (lerRestock(guild.id).pausa * 1000 + 500))));
		const eventos = objetos(await chamarSite((l) => l.restockPegar(limite)));
		if (!eventos.length) break;
		let erro: unknown = null;
		let caiu = false;
		for (const e of eventos) {
			if (!pode() || caiu) break;
			try {
				caiu = (await mandarReposicao(guild, e, pode)) >= MAX_SEGUIDAS;
			} catch (x) {
				erro ??= x;
			}
			// Logo depois de cada reposição: a reserva dos avisos corre no site
			await contarResultados();
		}
		if (erro) throw erro;
		if (caiu) break;
	}
	if (restockLigado(guild.id) && Date.now() - (saudeDoRestock()?.em ?? 0) > SAUDE) await atualizarSaude();
	limparMemoria();
}

export function rodadaDoRestock(c: Client<true> | null = cliente): Promise<void> {
	const guild = c && conexaoDosPedidos() ? servidorPronto(c, servidorDosPedidos()) : undefined;
	if (!guild) return Promise.resolve();
	return (andando ??= rodar(guild)
		.then(
			() => {
				if (falha && falha.vezes >= 3) avisar(guild, 'integracao', { titulo: 'Os avisos de restock voltaram ao normal', cor: COR_DO_LOG.bom });
				falha = null;
			},
			(e) => {
				const motivo = explicarErro(e);
				falha = { vezes: (falha?.vezes ?? 0) + 1, em: Date.now(), motivo };
				console.warn(`📦 Restock: ${motivo}`);
				// Uma falha passageira não vira registro: só na terceira seguida
				if (falha.vezes === 3) avisar(guild, 'integracao', { titulo: 'Os avisos de restock estão com problema', cor: COR_DO_LOG.ruim, linhas: [['Motivo', escrito(motivo)], ['O que acontece', 'Continuo tentando: os avisos ficam na fila do site.']] });
			},
		)
		.finally(() => void (andando = null)));
}

export function recomecar() {
	falha = null;
	esquecerSaude();
}
export function iniciarRestock(c: Client<true>) {
	pararRestock();
	cliente = c;
	recomecar();
	relogio = repetir('Restock', () => rodadaDoRestock(), ritmo.rodada);
	relogio.unref();
}
export function pararRestock() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
