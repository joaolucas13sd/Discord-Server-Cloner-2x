import type { Guild, User } from 'discord.js';
import { salvarPendencias } from '../armazenamento';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { ErroDosPedidos } from '../pedidos/api';
import { recebeAqui } from '../pedidos/dados';
import { chamarRota, dataDe, escrita, objeto, pessoaDe, type Objeto } from '../pedidos/site';
import { esperaDaTentativa, falhaPassageira } from '../util/discord';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import { lerVendas, mudarVendas } from '../vendas/dados';
import { anotarLance, mudarPessoa, verCargo, verPessoa, type Acao, type CompraDoCargo, type Situacao } from './cargo-dados';

/**
 * O cargo 👑 Cliente (o mesmo de Vendas → Depois da compra). Quem diz se a pessoa é cliente é o site: tem o Discord
 * vinculado e pelo menos uma compra aprovada que não foi cancelada nem reembolsada. O bot só obedece: dá o cargo, ou tira
 * de quem ele mesmo deu. Sem uma resposta certa, ninguém perde o cargo.
 */

/** Depois de tantas tentativas, confiro mais devagar (um cargo acima do meu pode levar dias para alguém arrumar). */
const MAX_TENTATIVAS = 10;
const DEVAGAR = 6 * 60 * 60_000;
/** O começo do problema que aparece no painel de vendas. */
const PROBLEMA = 'não consegui mexer no cargo de cliente';

export interface Decisao {
	elegivel: boolean;
	/** false = a loja não respondeu ao site, e esta é a última resposta conhecida: não dá para tirar o cargo por ela. */
	certa: boolean;
	/** Cresce a cada mudança da pessoa no site. */
	sequencia: number | null;
	compra: CompraDoCargo | null;
	motivo: string | null;
}

// ---------- O que o site diz ----------

const MOTIVOS: Record<string, string> = { compra_aprovada: 'compra aprovada', sem_compra: 'não há compra aprovada', sem_compras: 'não há compra aprovada', nao_vinculado: 'o Discord não está vinculado ao site', desvinculado: 'o Discord foi desvinculado do site' };
export const motivoDoSite = (v: unknown): string | null => {
	const m = escrita(100, v);
	return m && (Object.hasOwn(MOTIVOS, m) ? MOTIVOS[m] : m.replaceAll('_', ' '));
};
const compraDe = (v: unknown): CompraDoCargo | null => {
	const c = objeto(v);
	const id = escrita(80, c.id);
	return id && /^[\w.:#-]+$/.test(id) ? { id, pagoEm: dataDe(c.aprovada_em) } : null;
};
/** null = não entendi, e aí não faço nada. */
export function lerDecisao(elegibilidade: unknown, compra: unknown, certa: boolean, motivo?: unknown): Decisao | null {
	const e = objeto(elegibilidade);
	if (typeof e.elegivel !== 'boolean') return null;
	return { elegivel: e.elegivel, certa, sequencia: Number.isSafeInteger(e.sequencia) ? (e.sequencia as number) : null, compra: compraDe(compra), motivo: motivoDoSite(motivo) ?? motivoDoSite(e.motivo) };
}

/** Se o site decide neste servidor: ligado no painel e conectado aqui. */
export const siteDecide = (guildId: string) => verCargo(guildId).automatico !== false && recebeAqui(guildId);

export interface Consulta {
	decisao: Decisao;
	cliente: Objeto;
	elegibilidade: Objeto;
	ultimaCompra: Objeto | null;
}
/** A situação da pessoa no site, agora. Só leitura. */
export async function consultarSite(id: string): Promise<Consulta> {
	let r: Objeto;
	try {
		r = objeto(await chamarRota('GET', 'clientes/consultar', { discord_id: id }));
	} catch (e) {
		if (!(e instanceof ErroDosPedidos) || e.status !== 404) throw e;
		// Não basta para tirar o cargo de ninguém
		return { decisao: { elegivel: false, certa: false, sequencia: null, compra: null, motivo: 'o site não conhece esta pessoa' }, cliente: {}, elegibilidade: {}, ultimaCompra: null };
	}
	const cliente = objeto(r.cliente);
	const decisao = lerDecisao(r.elegibilidade, r.ultima_compra, r.em_dia === true);
	// A resposta de outra pessoa nunca dá nem tira o cargo desta
	if (!decisao || (pessoaDe(cliente.discord_id) ?? id) !== id) throw new ErroDosPedidos('o site mandou uma resposta que não entendi', 'resposta');
	return { decisao, cliente, elegibilidade: objeto(r.elegibilidade), ultimaCompra: r.ultima_compra ? objeto(r.ultima_compra) : null };
}

// ---------- Dar e tirar ----------

export interface Conferencia {
	situacao: Situacao | 'desligado';
	/** O que mudou agora. */
	mudou: 'dado' | 'tirado' | null;
	motivo: string | null;
	/** Não terminei: tenho de tentar de novo (e não confirmo o aviso ao site). */
	incerto: boolean;
}

const TITULO: Record<Acao, string> = { dado: 'Cargo de cliente dado', tirado: 'Cargo de cliente tirado', pendente: 'Cargo de cliente esperando a pessoa', falha: 'Não consegui mexer no cargo de cliente' };
interface Registro {
	pessoa: string;
	usuario: User | null;
	compra: CompraDoCargo | null;
	cargoId: string;
	motivo: string | null;
	por: string | null;
}
/** No histórico e, se `noCanal`, no canal de registros. */
function registrar(guild: Guild, acao: Acao, { pessoa, usuario, compra, cargoId, motivo, por }: Registro, noCanal = true) {
	const nome = usuario?.displayName ?? null;
	anotarLance(guild.id, { acao, pessoa, nome, compra: compra?.id ?? null, pagoEm: compra?.pagoEm ?? null, cargoId, motivo, por });
	if (!noCanal) return;
	void registrarEvento(guild, acao === 'dado' || acao === 'tirado' ? 'vendas.cargo' : 'vendas.cargo_falha', {
		titulo: TITULO[acao],
		cor: acao === 'dado' ? COR_DO_LOG.bom : acao === 'pendente' ? COR_DO_LOG.atencao : COR_DO_LOG.ruim,
		pessoa: usuario,
		...(por ? { por } : {}),
		linhas: [
			['Cliente', `${nome ? `${escrito(nome, 80)} · ` : ''}<@${pessoa}> (\`${pessoa}\`)`],
			['Compra', compra && `\`${compra.id}\``],
			['Pagamento aprovado em', compra?.pagoEm && `<t:${Math.floor(compra.pagoEm / 1000)}:f>`],
			['Cargo', `<@&${cargoId}>`],
			['Motivo', motivo && escrito(motivo, 300)],
		],
	});
}

async function aplicar(guild: Guild, id: string, d: Decisao, por: string | null): Promise<Conferencia> {
	const { cargoId } = lerVendas(guild.id);
	if (!cargoId) return { situacao: 'desligado', mudou: null, motivo: 'nenhum cargo escolhido', incerto: false };
	const antes = verPessoa(guild.id, id);
	// Já tratei uma decisão mais nova do site
	if (antes && d.sequencia !== null && antes.sequencia !== null && d.sequencia < antes.sequencia) return { situacao: antes.situacao, mudou: null, motivo: antes.motivo, incerto: false };
	const compra = d.compra ?? antes?.compra ?? null;
	let usuario: User | null = null;

	const falhou = (motivo: string, daEquipe: boolean): Conferencia => {
		const vezes = (antes?.vezes ?? 0) + 1;
		const situacao = antes?.situacao ?? 'falta';
		mudarPessoa(guild.id, id, { compra, situacao: situacao === 'com_cargo' || situacao === 'fora' ? situacao : 'falta', motivo, vezes, proxima: Date.now() + (vezes < MAX_TENTATIVAS ? esperaDaTentativa(vezes) : DEVAGAR) });
		if (daEquipe) {
			// A equipe é avisada uma vez só, mesmo que o problema pegue várias pessoas
			const problema = `${PROBLEMA}: ${motivo}`;
			const novo = lerVendas(guild.id).ultimoErro?.motivo !== problema;
			if (novo) mudarVendas(guild.id, (c) => (c.ultimoErro = { em: Date.now(), motivo: problema }));
			if (novo || motivo !== antes?.motivo) registrar(guild, 'falha', { pessoa: id, usuario, compra, cargoId, motivo, por }, novo);
		}
		return { situacao: 'falta', mudou: null, motivo, incerto: true };
	};
	const fechar = (situacao: Situacao, cargoDado: string | null, motivo: string | null = null, mudou: Conferencia['mudou'] = null): Conferencia => {
		// De quem não é cliente e nunca foi, não guardo nada
		if (antes || situacao !== 'sem_direito' || d.sequencia) mudarPessoa(guild.id, id, { sequencia: d.sequencia ?? antes?.sequencia ?? null, cargoDado, compra, situacao, motivo, vezes: 0, proxima: null });
		return { situacao, mudou, motivo, incerto: false };
	};
	const deuCerto = () => {
		if (lerVendas(guild.id).ultimoErro?.motivo.startsWith(PROBLEMA)) mudarVendas(guild.id, (c) => (c.ultimoErro = null));
	};

	try {
		const membro = await buscarMembro(guild, id);
		if (membro?.user.bot) return { situacao: 'sem_direito', mudou: null, motivo: 'é um bot', incerto: false };
		usuario = membro?.user ?? (await buscarUsuario(guild.client, id).catch(() => null));
		const tem = (qual: string) => !!membro?.roles.cache.has(qual);

		if (!d.elegivel) {
			const dado = antes?.cargoDado;
			if (!dado || !tem(dado)) return fechar('sem_direito', null, tem(cargoId) ? 'o cargo foi dado pela equipe: não tiro' : (d.motivo ?? 'não há compra aprovada'));
			if (!d.certa) return falhou('a loja não respondeu ao site: espero para ter certeza', false);
			const cargo = guild.roles.cache.get(dado);
			const problema = problemaDoCargoDeMembro(guild, cargo);
			if (problema && problema.tipo !== 'perigoso') return falhou(explicarProblemaDoCargo(problema, `@${cargo?.name}`, 'a quem compra').replaceAll('**', ''), true);
			await membro!.roles.remove(dado, 'O site diz que não é mais cliente');
			registrar(guild, 'tirado', { pessoa: id, usuario, compra, cargoId: dado, motivo: d.motivo, por });
			deuCerto();
			return fechar('sem_direito', null, d.motivo, 'tirado');
		}
		if (!membro || membro.pending) {
			const motivo = membro ? 'ainda não aceitou as regras do servidor' : 'não está no servidor: ganha o cargo quando entrar';
			if (antes?.situacao !== 'fora' || antes.motivo !== motivo) registrar(guild, 'pendente', { pessoa: id, usuario, compra, cargoId, motivo, por });
			return fechar('fora', null, motivo);
		}
		if (tem(cargoId)) return fechar('com_cargo', antes?.cargoDado === cargoId ? cargoId : null);
		const cargo = guild.roles.cache.get(cargoId);
		const problema = problemaDoCargoDeMembro(guild, cargo);
		if (problema || !cargo) return falhou(explicarProblemaDoCargo(problema ?? { tipo: 'apagado' }, `@${cargo?.name}`, 'a quem compra').replaceAll('**', ''), true);
		// No disco antes de dar: se o bot cair no meio, ele ainda sabe que foi ele quem deu
		mudarPessoa(guild.id, id, { cargoDado: cargoId });
		salvarPendencias();
		await membro.roles.add(cargo, `Cliente da loja${compra ? `: ${compra.id}` : ''}`);
		mudarVendas(guild.id, (c) => c.contagem.cargos++, { logo: false });
		registrar(guild, 'dado', { pessoa: id, usuario, compra, cargoId, motivo: d.motivo, por });
		deuCerto();
		return fechar('com_cargo', cargoId, null, 'dado');
	} catch (e) {
		// O Discord recusou de vez: o cargo não é meu. Se só a resposta se perdeu, ele pode ter chegado
		if (!falhaPassageira(e) && verPessoa(guild.id, id)) mudarPessoa(guild.id, id, { cargoDado: antes?.cargoDado ?? null });
		return falhou(`o Discord não deixou agora: ${explicarErro(e)}`, !falhaPassageira(e));
	}
}

const travado = <T>(guild: Guild, id: string, fazer: () => Promise<T>) => comTrava(`cargo-cliente:${guild.id}:${id}`, fazer);

/** Dá ou tira o cargo pela decisão do site. Uma por vez para cada pessoa. */
export const aplicarDecisao = (guild: Guild, id: string, d: Decisao, por: string | null = null) => travado(guild, id, () => aplicar(guild, id, d, por));

/** Pergunta ao site agora e aplica. */
export const conferirCargo = (guild: Guild, id: string, por: string | null = null): Promise<Conferencia> =>
	travado(guild, id, async () => {
		let d: Decisao;
		try {
			d = (await consultarSite(id)).decisao;
		} catch (e) {
			const motivo = explicarErro(e);
			const p = verPessoa(guild.id, id);
			// Só quem já tinha algo pendente espera uma nova vez aqui; os outros voltam pela fila ou pela lista diária
			if (p) mudarPessoa(guild.id, id, { vezes: p.vezes + 1, proxima: Date.now() + (p.vezes + 1 < MAX_TENTATIVAS ? esperaDaTentativa(p.vezes + 1) : DEVAGAR) });
			return { situacao: p?.situacao ?? 'falta', mudou: null, motivo, incerto: true };
		}
		return aplicar(guild, id, d, por);
	});

/**
 * Uma compra que a loja acabou de mostrar como paga. Se o site responde com certeza que a pessoa não é cliente (não vinculou
 * o Discord nele, por exemplo), vale o site. Se ele não respondeu, a compra basta: a lista diária confere depois.
 */
export async function cargoDaCompra(guild: Guild, pessoa: string, c: { id: string; pagoEm: number; total: number }): Promise<Conferencia | null> {
	const p = verPessoa(guild.id, pessoa);
	if (c.total <= 0 || (p?.compra?.id === c.id && p.situacao !== 'falta')) return null;
	const compra = { id: c.id, pagoEm: c.pagoEm };
	let d: Decisao = { elegivel: true, certa: true, sequencia: null, compra, motivo: null };
	if (siteDecide(guild.id)) {
		const s = await consultarSite(pessoa).catch(() => null);
		if (s?.decisao.certa && !s.decisao.elegivel) return { situacao: 'sem_direito', mudou: null, motivo: s.decisao.motivo, incerto: false };
		if (s?.decisao.elegivel) d = { ...s.decisao, compra };
	}
	return aplicarDecisao(guild, pessoa, d);
}
