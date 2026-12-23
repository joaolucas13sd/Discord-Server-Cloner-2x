import type { Client, Guild } from 'discord.js';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ErroDaFila, conexaoDoSite, receberDaFila, servidorDoSite, type ItemDaFila } from '../site/fila';
import { codigoDe, comVersaoSimples, falhaPassageira, servidorPronto, umaVezSo } from '../util/discord';
import { buscarUsuario, naoRecebeDm } from '../util/membros';
import { emPartes, plural, segundos } from '../util/texto';
import { explicarErro } from '../util/validacao';
import { dadosDaLoja } from '../vendas/catalogo';
import { contar, lerRestock, limparFila, mudarEvento, mudarFila, restockLigado, verFila, type Entrega, type EventoDeRestock } from './dados';
import { contarEstoque, esquecerEstoque, estoqueDe } from './estoque';
import { dmDeRestock } from './mensagem';
import { aindaEsperam, buscarInteressados, esquecerResumo, mandarResultados } from './site';

/**
 * As DMs de restock: a reposição chega pela fila do site, o bot busca quem espera, guarda a lista no disco e manda uma
 * DM por vez. Cada DM tem o próprio estado: um reinício continua de onde parou, uma falha não para as outras, e ninguém
 * recebe duas vezes pelo mesmo pedido.
 */

/** Os testes encurtam. */
export const ritmo = { rodada: 15_000, estoque: 2 * 60_000, umSegundo: 1000 };
const MINUTO = 60_000;
/** DMs entre uma conferência de cancelamentos e outra. */
const POR_VEZ = 10;
const MAX_SEGUIDAS = 3;

const avisar = (guild: Guild, tipo: string, r: Parameters<typeof registrarEvento>[2]) => void registrarEvento(guild, `restock.${tipo}`, r);
const doEvento = (e: Readonly<EventoDeRestock>): [string, string][] => [['Produto', escrito(e.nome, 200)]];

// ---------- A chegada ----------

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const emHttps = (v: unknown): string | null => {
	try {
		const u = new URL(texto(v, 600));
		return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 512 && !/[\s()<>]/.test(u.href) ? u.href : null;
	} catch {
		return null;
	}
};

/** Confere o que veio do site: nada aqui confia no Worker. */
function lerEvento(item: ItemDaFila): EventoDeRestock | string {
	const d = item.dados;
	const nome = texto(d.nome, 200);
	const link = emHttps(d.link);
	const quantidade = d.quantidade ?? null;
	if (!nome || !texto(d.item, 64)) return 'veio sem o produto';
	if (!link) return 'veio sem um link https:// do produto';
	if (quantidade !== null && !(typeof quantidade === 'number' && Number.isSafeInteger(quantidade) && quantidade > 0)) return 'veio com uma quantidade inválida';
	const em = typeof d.reposto_em === 'number' && d.reposto_em > 0 && d.reposto_em <= Date.now() + 5 * MINUTO ? d.reposto_em : item.em;
	const interessados = typeof d.interessados === 'number' && d.interessados > 0 ? Math.floor(d.interessados) : 0;
	return { id: item.id, item: texto(d.item, 64), produto: texto(d.produto, 100), nome, imagem: emHttps(d.imagem), link, quantidade: quantidade as number | null, em, recebidoEm: Date.now(), interessados, estado: 'buscar', falhas: 0, quando: 0, entregas: [], repetidos: 0 };
}

receberDaFila('restock', {
	ligado: restockLigado,
	guardar(guild, item) {
		const e = lerEvento(item);
		if (typeof e === 'string') return avisar(guild, 'integracao', { titulo: 'Reposição recusada', cor: COR_DO_LOG.ruim, linhas: [['Motivo', `${e}. Ninguém foi avisado.`]] });
		const tem = verFila().find((x) => x.id === e.id);
		if (tem) {
			mudarEvento(e.id, (x) => void x.repetidos++);
			return avisar(guild, 'duplicado', { linhas: [...doEvento(tem), ['Reposição', `\`${tem.id}\``]] });
		}
		mudarFila((eventos) => void eventos.push(e));
		avisar(guild, 'evento', { cor: COR_DO_LOG.bom, linhas: [...doEvento(e), ['Quantidade', e.quantidade ?? 'sem limite'], ['Reposto em', `<t:${segundos(e.em)}:f>`], ['Esperavam', plural(e.interessados, 'cliente', 'clientes')], ['Reposição', `\`${e.id}\``]] });
	},
	depois: (guild) => {
		if (verFila().some((e) => e.estado === 'buscar' && !e.falhas)) void rodadaDoRestock(guild.client);
	},
	aoMudar(guild, motivo) {
		avisar(guild, 'integracao', { titulo: motivo ? 'O site parou de responder' : 'O site voltou a responder', cor: motivo ? COR_DO_LOG.ruim : COR_DO_LOG.bom, linhas: [['Motivo', motivo ? escrito(motivo) : null]] });
	},
});

// ---------- Quem avisar ----------

/** O link leva para a loja? O site conectado na Ereemby, ou um liberado no painel. */
async function linkDaLoja(link: string, dominios: string[]): Promise<boolean> {
	const { site } = await dadosDaLoja();
	const host = new URL(link).hostname;
	if ([...(site ? [new URL(site).hostname] : []), ...dominios].some((d) => host === d || host.endsWith(`.${d}`))) return true;
	// Sem o endereço da loja não dá para dizer que o link é ruim: espero ela responder
	if (!site) throw new Error('não consegui conferir o endereço da loja');
	return false;
}

const vencido = (e: Readonly<EventoDeRestock>, horas: number) => Date.now() - e.em > horas * 60 * MINUTO;

/** Os pedidos que já têm uma DM (enviada ou esperando) por outra reposição: ninguém recebe duas pelo mesmo pedido. */
const pedidosCobertos = (menos: string) => new Set(verFila().flatMap((x) => (x.id === menos ? [] : x.entregas.filter((y) => y.estado === 'pendente' || y.estado === 'enviada').map((y) => y.pedido))));

async function buscarQuemEspera(guild: Guild) {
	for (const e of verFila().filter((x) => x.estado === 'buscar' && x.quando <= Date.now())) {
		const cfg = lerRestock(guild.id);
		const terminar = (estado: 'vencido' | 'recusado', motivo: string) => {
			mudarEvento(e.id, (x) => Object.assign(x, { estado, motivo }));
			avisar(guild, 'integracao', { titulo: 'Reposição sem aviso', cor: COR_DO_LOG.atencao, linhas: [...doEvento(e), ['Motivo', `${motivo}. Os clientes continuam na lista de espera.`]] });
		};
		if (vencido(e, cfg.validade)) {
			terminar('vencido', `passou de ${plural(cfg.validade, 'hora', 'horas')} da reposição`);
			continue;
		}
		if (!(await linkDaLoja(e.link, cfg.dominios))) {
			terminar('recusado', `o link do produto não é da loja (${escrito(new URL(e.link).hostname, 100)})`);
			continue;
		}
		try {
			const lista = await buscarInteressados(e.id);
			const cobertos = pedidosCobertos(e.id);
			const pessoas = new Set<string>();
			const entregas: Entrega[] = [];
			for (const x of lista) {
				if (cobertos.has(x.pedido) || pessoas.has(x.pessoa)) continue;
				pessoas.add(x.pessoa);
				entregas.push({ pedido: x.pedido, pessoa: x.pessoa, estado: 'pendente', falhas: 0, quando: 0 });
			}
			mudarEvento(e.id, (x) => Object.assign(x, { entregas, estado: entregas.length ? 'enviando' : 'feito', falhas: 0 }));
			avisar(guild, 'encontrados', { linhas: [...doEvento(e), ['Clientes a avisar', entregas.length], ['Já avisados por outra reposição', lista.length - entregas.length || null]] });
		} catch (erro) {
			if (!(erro instanceof ErroDaFila)) throw erro;
			if (erro.codigo === 'evento') {
				terminar('recusado', 'o site não conhece essa reposição');
				continue;
			}
			mudarEvento(e.id, (x) => {
				x.falhas++;
				x.quando = Date.now() + Math.min(30, 2 ** Math.min(x.falhas, 5)) * MINUTO;
			});
			throw erro;
		}
	}
}

// ---------- As DMs ----------

/** Uma DM: o que aconteceu, ou null para tentar de novo depois. */
async function entregar(guild: Guild, e: Readonly<EventoDeRestock>, x: Readonly<Entrega>, loja: Awaited<ReturnType<typeof dadosDaLoja>>): Promise<{ estado: 'enviada' | 'falhou'; motivo?: string; sumiu?: boolean } | { denovo: string }> {
	try {
		const usuario = await buscarUsuario(guild.client, x.pessoa);
		if (!usuario) return { estado: 'falhou', motivo: 'a conta do Discord não existe mais', sumiu: true };
		// O estoque pode ter mudado desde que a reposição chegou
		const agora = estoqueDe(e.item);
		const { completa, simples } = dmDeRestock(lerRestock(guild.id), { ...e, quantidade: agora === undefined ? e.quantidade : agora }, usuario, loja);
		// O mesmo código para o mesmo pedido: se o bot reiniciar entre mandar e anotar, o Discord não repete a DM
		const codigo = umaVezSo(codigoDe('restock', e.id, x.pedido));
		await comVersaoSimples(completa, simples, (m) => usuario.send({ ...m, ...codigo }));
		return { estado: 'enviada' };
	} catch (erro) {
		if (naoRecebeDm(erro)) return { estado: 'falhou', motivo: 'DM fechada, bot bloqueado ou nenhum servidor em comum' };
		const motivo = explicarErro(erro);
		return falhaPassageira(erro) ? { denovo: motivo } : { estado: 'falhou', motivo };
	}
}

/** Encerra as DMs que não fazem mais sentido: a reposição venceu ou o produto acabou de novo. */
function encerrarSemAvisar(e: Readonly<EventoDeRestock>, horas: number) {
	const motivo = vencido(e, horas) ? 'a reposição venceu antes do aviso' : estoqueDe(e.item) === 0 ? 'o produto acabou de novo antes do aviso' : null;
	if (!motivo) return false;
	mudarEvento(e.id, (x) => {
		for (const y of x.entregas) if (y.estado === 'pendente') Object.assign(y, { estado: 'falhou', motivo, contar: true });
	});
	return true;
}

function fecharProntos(guild: Guild) {
	for (const e of verFila()) {
		if (e.estado !== 'enviando' || e.entregas.some((x) => x.estado === 'pendente')) continue;
		mudarEvento(e.id, (x) => void (x.estado = 'feito'));
		const n = contar(e);
		avisar(guild, 'resultado', { cor: n.falhou ? COR_DO_LOG.atencao : COR_DO_LOG.bom, linhas: [...doEvento(e), ['Enviadas', n.enviada], ['Falhas', n.falhou], ['Cancelaram antes', n.cancelada || null]] });
	}
}

const pessoas = (lista: string[]) => `${lista.slice(0, 20).map((id) => `<@${id}>`).join(' ')}${lista.length > 20 ? ` e mais ${lista.length - 20}` : ''}`;

async function mandarDms(guild: Guild, vez: number) {
	const loja = await dadosDaLoja();
	let seguidas = 0;
	for (const { id } of verFila().filter((x) => x.estado === 'enviando')) {
		const foram: string[] = [];
		const falharam = new Map<string, string[]>();
		const anotarNoLog = () => {
			const e = verFila().find((x) => x.id === id);
			if (e && foram.length) avisar(guild, 'enviada', { cor: COR_DO_LOG.bom, linhas: [...doEvento(e), [foram.length === 1 ? 'Cliente' : `Clientes (${foram.length})`, pessoas(foram)]] });
			if (e && falharam.size) avisar(guild, 'falha', { cor: COR_DO_LOG.ruim, linhas: [...doEvento(e), ...[...falharam].map(([motivo, lista]): [string, string] => [escrito(motivo, 200), pessoas(lista)])] });
		};
		try {
			for (;;) {
				const cfg = lerRestock(guild.id);
				const e = verFila().find((x) => x.id === id);
				if (!e || vez !== geracao || !cfg.ativo || encerrarSemAvisar(e, cfg.validade)) break;
				const lote = e.entregas.filter((x) => x.estado === 'pendente' && x.quando <= Date.now()).slice(0, POR_VEZ);
				if (!lote.length) break;
				// Confere na hora: quem cancelou no site não recebe
				const valem = await aindaEsperam(lote.map((x) => x.pedido));
				mudarEvento(id, (ev) => {
					for (const x of ev.entregas) if (x.estado === 'pendente' && !valem.has(x.pedido) && lote.some((y) => y.pedido === x.pedido)) x.estado = 'cancelada';
				});
				for (const x of lote.filter((y) => valem.has(y.pedido))) {
					if (vez !== geracao || !lerRestock(guild.id).ativo) return;
					const r = await entregar(guild, e, x, loja);
					// `logo: false`: até dois segundos de anotações por gravação (o código da DM cobre um corte no meio)
					mudarEvento(
						id,
						(ev) => {
							const y = ev.entregas.find((z) => z.pedido === x.pedido);
							if (!y) return;
							if (!('denovo' in r)) return void Object.assign(y, r, { contar: true, quando: Date.now() });
							y.falhas++;
							y.motivo = r.denovo;
							if (y.falhas >= cfg.tentativas) Object.assign(y, { estado: 'falhou', contar: true, quando: Date.now() });
							else y.quando = Date.now() + cfg.intervalo * MINUTO * 2 ** Math.min(y.falhas - 1, 6);
						},
						false,
					);
					const y = verFila().find((z) => z.id === id)?.entregas.find((z) => z.pedido === x.pedido);
					if (y?.estado === 'enviada') foram.push(x.pessoa);
					else if (y?.estado === 'falhou') falharam.set(y.motivo ?? 'erro', [...(falharam.get(y.motivo ?? 'erro') ?? []), x.pessoa]);
					seguidas = 'denovo' in r ? seguidas + 1 : 0;
					// O Discord está fora do ar: insistir com os outros só gasta as tentativas deles
					if (seguidas >= MAX_SEGUIDAS) return;
					await new Promise((pronto) => setTimeout(pronto, cfg.pausa * ritmo.umSegundo));
				}
			}
		} finally {
			anotarNoLog();
		}
	}
}

/** Conta ao site o que aconteceu com cada DM. Se ele não responder, fica para a próxima rodada. */
async function contarAoSite() {
	const falta = verFila().flatMap((e) => e.entregas.filter((x) => x.contar).map((x) => ({ e: e.id, x })));
	for (const parte of emPartes(falta, 400)) {
		await mandarResultados(parte.map(({ e, x }) => ({ pedido: x.pedido, evento: e, status: x.estado === 'enviada' ? 'enviada' : 'falhou', motivo: x.motivo, em: x.quando || Date.now(), conta_inexistente: x.sumiu })));
		mudarFila((eventos) => {
			for (const { e, x } of parte) {
				const y = eventos.find((z) => z.id === e)?.entregas.find((z) => z.pedido === x.pedido);
				// Se alguém mandou tentar de novo nesse meio tempo, o resultado novo ainda vai
				if (y && y.estado === x.estado) delete y.contar;
			}
		});
		esquecerResumo();
	}
}

/** Tenta de novo as DMs que falharam (menos as de contas que não existem mais). Devolve quantas. */
export function tentarDeNovo(eventoId: string, validade: number): number | string {
	const e = verFila().find((x) => x.id === eventoId);
	if (!e) return 'essa reposição não está mais na fila';
	if (vencido(e, validade)) return `já passaram ${plural(validade, 'hora', 'horas')} dessa reposição`;
	if (estoqueDe(e.item) === 0) return 'o produto está esgotado de novo';
	if (e.estado === 'recusado') {
		mudarEvento(e.id, (x) => Object.assign(x, { estado: 'buscar', falhas: 0, quando: 0, motivo: undefined }));
		return 0;
	}
	const cobertos = pedidosCobertos(e.id);
	let n = 0;
	mudarEvento(e.id, (x) => {
		for (const y of x.entregas) {
			if (y.estado !== 'falhou' || y.sumiu || cobertos.has(y.pedido)) continue;
			Object.assign(y, { estado: 'pendente', falhas: 0, quando: 0 });
			delete y.contar;
			n++;
		}
		if (n) x.estado = 'enviando';
	});
	return n;
}

// ---------- O relógio ----------

let cliente: Client<true> | null = null;
let relogio: NodeJS.Timeout | undefined;
/** Muda quando o serviço para: a rodada antiga percebe e não manda mais nada. */
let geracao = 0;
let proximoEstoque = 0;

/** As duas partes falham e voltam cada uma por si: a contagem do estoque e as DMs. */
type Parte = 'estoque' | 'avisos';
const andando = new Map<Parte, Promise<void>>();
const falhas = new Map<Parte, { vezes: number; em: number; motivo: string }>();
export const falhaDoRestock = () => [...falhas.values()][0] ?? null;

function rodar(parte: Parte, guild: Guild, passos: (() => Promise<void> | void)[]): Promise<void> {
	const ja = andando.get(parte);
	if (ja) return ja;
	const vez = geracao;
	const nova = (async () => {
		let motivo: string | null = null;
		for (const passo of passos) {
			if (vez !== geracao) return;
			try {
				await passo();
			} catch (e) {
				// Um passo que falhou não segura os outros
				if (!(e instanceof ErroDaFila)) console.warn(`📦 Restock: ${explicarErro(e)}`);
				motivo ??= e instanceof ErroDaFila ? e.message : explicarErro(e);
			}
		}
		if (vez !== geracao) return;
		const antes = falhas.get(parte)?.vezes ?? 0;
		if (motivo) falhas.set(parte, { vezes: antes + 1, em: Date.now(), motivo });
		else falhas.delete(parte);
		// Uma falha passageira não vira registro: só na terceira seguida
		const oQue = parte === 'estoque' ? 'A contagem do estoque' : 'O envio dos avisos';
		if (motivo && antes === 2) avisar(guild, 'integracao', { titulo: `${oQue} está com problema`, cor: COR_DO_LOG.ruim, linhas: [['Motivo', escrito(motivo)], ['O que acontece', 'Continuo tentando: nada se perde.']] });
		if (!motivo && antes >= 3) avisar(guild, 'integracao', { titulo: `${oQue} voltou ao normal`, cor: COR_DO_LOG.bom });
	})().finally(() => andando.delete(parte));
	andando.set(parte, nova);
	return nova;
}

export async function rodadaDoRestock(c: Client<true> | null = cliente): Promise<void> {
	const guild = c && servidorPronto(c, servidorDoSite());
	if (!guild || !conexaoDoSite()) return;
	const vez = geracao;
	const ligado = restockLigado(guild.id);
	// Separadas: com muita gente para avisar, o estoque continua sendo contado
	const contarJa = ligado && Date.now() >= proximoEstoque;
	if (contarJa) proximoEstoque = Date.now() + ritmo.estoque;
	await Promise.all([
		contarJa && rodar('estoque', guild, [contarEstoque]),
		rodar('avisos', guild, [contarAoSite, ...(ligado ? [() => buscarQuemEspera(guild), () => mandarDms(guild, vez), () => fecharProntos(guild), contarAoSite] : []), limparFila]),
	]);
}

/** Ligaram ou mudaram a conexão: conto o estoque já na próxima rodada. */
export function recomecar() {
	esquecerEstoque();
	esquecerResumo();
	proximoEstoque = 0;
	falhas.clear();
}

export function iniciarRestock(c: Client<true>) {
	pararRestock();
	cliente = c;
	recomecar();
	relogio = setInterval(() => void rodadaDoRestock(), ritmo.rodada);
	relogio.unref();
}
export function pararRestock() {
	geracao++;
	clearInterval(relogio);
	relogio = undefined;
	cliente = null;
}
