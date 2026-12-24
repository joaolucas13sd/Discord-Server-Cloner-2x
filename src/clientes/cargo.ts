import type { Guild, GuildMember, User } from 'discord.js';
import { mascararEmail } from '../identificacao/verificacao';
import { COR_DO_LOG, escrito, registrarEvento } from '../logs/registrar';
import { ErroDaLoja, buscarPedidoParaPontos, lojaConfigurada, pedidosDoDiscord } from '../loja/ereemby';
import { explicarProblemaDoCargo, problemaDoCargoDeMembro } from '../membros/cargo';
import { esperaDaTentativa } from '../util/discord';
import { buscarMembro, buscarUsuario } from '../util/membros';
import { comTrava } from '../util/trava';
import { explicarErro } from '../util/validacao';
import { lerVendas, mudarVendas } from '../vendas/dados';
import { ErroDoSite, buscarFicha } from './api';
import { anotarLance, esquecerPessoa, mudarPessoa, verPessoa, type Acao, type CompraConhecida, type Situacao } from './cargo-dados';
import { integracaoAqui } from './dados';

/**
 * O cargo 👑 Cliente (o mesmo de Vendas → Depois da compra). Toda decisão sai de uma conferência feita na hora, na loja e
 * no site: basta uma compra paga para ter direito, e o cargo só sai quando todas as compras conhecidas foram canceladas
 * ou reembolsadas. Sem uma resposta certa, nada muda e o bot confere de novo depois.
 */

/** Pago em parte devolvido continua sendo uma compra aprovada. */
const PAGAS = new Set(['paid', 'partially_refunded']);
const DEVOLVIDAS = new Set(['refunded', 'canceled_paid']);
/** Para uma compra que já esteve paga, qualquer um destes quer dizer que ela não vale mais. */
const ENCERRADAS = new Set([...DEVOLVIDAS, 'canceled', 'expired']);
/** Compras conferidas uma por uma, no máximo. */
const MAX_CONFERIDAS = 30;
/** Depois de tantas tentativas, confiro mais devagar (um cargo acima do meu pode levar dias para alguém arrumar). */
const MAX_TENTATIVAS = 10;
const DEVAGAR = 6 * 60 * 60_000;
/** O começo do problema que aparece no painel de vendas. */
export const PROBLEMA = 'não consegui dar o cargo de cliente';

export interface Direito {
	/** paga: tem direito. devolvida: tudo o que comprou foi devolvido. nenhuma: não achei compra. incerto: alguém não respondeu. */
	resposta: 'paga' | 'devolvida' | 'nenhuma' | 'incerto';
	motivo: string | null;
	/** A compra que decide. */
	compra: { id: string; pagoEm: number | null } | null;
	compras: Record<string, CompraConhecida>;
	email: string | null;
	nome: string | null;
	/** Ligou o Discord à conta do site? null = não sei. */
	vinculado: boolean | null;
}

const maisNova = (compras: Direito['compras'], valida: boolean) =>
	Object.entries(compras)
		.filter(([, c]) => c.valida === valida)
		.sort(([, a], [, b]) => (b.pagoEm ?? 0) - (a.pagoEm ?? 0))
		.map(([id, c]) => ({ id, pagoEm: c.pagoEm }))[0] ?? null;

/** Pergunta à loja e ao site se esta pessoa tem uma compra paga. Só leitura. */
export async function direitoDe(guild: Guild, id: string): Promise<Direito> {
	const compras: Direito['compras'] = {};
	const falhas: string[] = [];
	let [listou, email, nome, vinculado]: [boolean, string | null, string | null, boolean | null] = [false, null, null, null];
	const conhecidas = verPessoa(guild.id, id)?.compras ?? {};
	/** As que só o site ou a memória dizem que foram pagas: confiro na loja, uma por uma. */
	const conferir = new Map<string, { pagoEm: number | null; conhecida: boolean; pagaNoSite: boolean }>(Object.entries(conhecidas).map(([k, c]) => [k, { pagoEm: c.pagoEm, conhecida: true, pagaNoSite: false }]));

	const daLoja = lojaConfigurada();
	if (integracaoAqui(guild.id)) {
		try {
			const f = await buscarFicha(guild, id, { fresco: true });
			listou = true;
			vinculado = !!f.cliente;
			({ email, nome } = f.cliente ?? { email, nome });
			for (const p of f.pedidos) {
				if (DEVOLVIDAS.has(p.pagamento) || (conferir.has(p.id) && ENCERRADAS.has(p.pagamento))) compras[p.id] = { valida: false, pagoEm: conhecidas[p.id]?.pagoEm ?? null };
				else if (PAGAS.has(p.pagamento)) {
					if (!daLoja) compras[p.id] = { valida: true, pagoEm: p.criadoEm };
					else conferir.set(p.id, { pagoEm: conhecidas[p.id]?.pagoEm ?? p.criadoEm, conhecida: Object.hasOwn(conhecidas, p.id), pagaNoSite: true });
				}
			}
		} catch (e) {
			falhas.push(e instanceof ErroDoSite ? e.message : 'o site não respondeu');
		}
	}
	if (daLoja) {
		try {
			for (const p of await pedidosDoDiscord(id, 100)) {
				compras[p.id] = { valida: true, pagoEm: p.pagoEm };
				email ??= p.email;
			}
			listou = true;
		} catch (e) {
			// Sem customers:read a loja nunca responde por pessoa: não é uma falha de agora
			if (!(e instanceof ErroDaLoja && e.tipo === 'permissao')) falhas.push(explicarErro(e));
		}
	}
	const achei = () => Object.values(compras).some((c) => c.valida);
	for (const [pedido, c] of [...conferir].sort(([, a], [, b]) => (b.pagoEm ?? 0) - (a.pagoEm ?? 0)).slice(0, MAX_CONFERIDAS)) {
		if (achei()) break;
		if (!daLoja) {
			if (!compras[pedido]) falhas.push('não consigo conferir a compra: conecte a loja');
			continue;
		}
		try {
			const p = await buscarPedidoParaPontos(pedido, true);
			email ??= p?.email ?? null;
			if (p && PAGAS.has(p.status)) compras[pedido] = { valida: true, pagoEm: p.pagoEm ?? c.pagoEm };
			else if (p && (DEVOLVIDAS.has(p.status) || (c.conhecida && ENCERRADAS.has(p.status)))) compras[pedido] = { valida: false, pagoEm: p.pagoEm ?? c.pagoEm };
			// Um pedido que só existe no site: vale a resposta dele
			else if (!p && c.pagaNoSite) compras[pedido] = { valida: true, pagoEm: c.pagoEm };
			else if (c.conhecida && !compras[pedido]) falhas.push(p ? 'a loja mostra a compra sem pagamento aprovado' : 'a loja não encontrou a compra');
		} catch (e) {
			falhas.push(explicarErro(e));
		}
	}
	const pronto = (resposta: Direito['resposta'], motivo: string | null, compra: Direito['compra']): Direito => ({ resposta, motivo, compra, compras, email, nome, vinculado });
	if (achei()) return pronto('paga', null, maisNova(compras, true));
	if (falhas.length) return pronto('incerto', falhas[0], null);
	if (!listou) return pronto('incerto', 'nenhuma fonte de compras está conectada', null);
	if (Object.keys(compras).length) return pronto('devolvida', 'todas as compras foram canceladas ou reembolsadas', maisNova(compras, false));
	return pronto('nenhuma', vinculado === false ? 'esta conta do Discord não está ligada ao site e não tem compra aprovada' : 'não há compra aprovada', null);
}

// ---------- Dar e tirar ----------

export interface Conferencia {
	situacao: Situacao | 'sem_compra' | 'desligado';
	/** O que mudou agora. */
	mudou: 'dado' | 'tirado' | null;
	motivo: string | null;
	/** Não sei a resposta ainda. */
	incerto: boolean;
}

const TITULO: Record<Acao, string> = { dado: 'Cargo de cliente dado', tirado: 'Cargo de cliente tirado', pendente: 'Cargo de cliente esperando a pessoa', falha: 'Cargo de cliente não foi dado' };
interface DoRegistro {
	pessoa: string | null;
	usuario?: User | null;
	d: Pick<Direito, 'email' | 'nome' | 'compra'>;
	cargoId: string | null;
	motivo: string | null;
	por: string | null;
}
/** No histórico e no canal de registros. O e-mail sempre mascarado: inteiro, só no comando. */
export function registrarCargo(guild: Guild, acao: Acao, { pessoa, usuario, d, cargoId, motivo, por }: DoRegistro) {
	const nome = usuario?.displayName ?? d.nome;
	const email = d.email && mascararEmail(d.email);
	anotarLance(guild.id, { acao, pessoa, nome, email, compra: d.compra?.id ?? null, pagoEm: d.compra?.pagoEm ?? null, cargoId, motivo, por });
	void registrarEvento(guild, acao === 'dado' || acao === 'tirado' ? 'vendas.cargo' : 'vendas.cargo_falha', {
		titulo: TITULO[acao],
		cor: acao === 'dado' ? COR_DO_LOG.bom : acao === 'pendente' ? COR_DO_LOG.atencao : COR_DO_LOG.ruim,
		pessoa: usuario,
		...(por ? { por } : {}),
		linhas: [
			['Cliente', pessoa ? `${nome ? `${escrito(nome, 80)} · ` : ''}<@${pessoa}> (\`${pessoa}\`)` : 'sem Discord ligado ao site'],
			['E-mail no site', email ?? 'não informado'],
			['Compra', d.compra && `\`${d.compra.id}\``],
			['Pagamento aprovado em', d.compra?.pagoEm && `<t:${Math.floor(d.compra.pagoEm / 1000)}:f>`],
			['Cargo', cargoId && `<@&${cargoId}>`],
			['Motivo', motivo && escrito(motivo, 300)],
		],
	});
}

interface Pedido {
	/** Uma compra que a loja acabou de mostrar como paga. */
	paga?: { id: string; pagoEm: number };
	por?: string | null;
}

async function conferir(guild: Guild, id: string, { paga, por = null }: Pedido): Promise<Conferencia> {
	const { cargoId } = lerVendas(guild.id);
	if (!cargoId) return { situacao: 'desligado', mudou: null, motivo: 'nenhum cargo escolhido', incerto: false };
	const antes = verPessoa(guild.id, id);
	// Anoto antes de tudo: se o bot cair no meio, confiro de novo ao ligar
	if (paga || antes) mudarPessoa(guild.id, id, (p) => {
		if (paga) p.compras[paga.id] = { valida: true, pagoEm: paga.pagoEm };
		p.proxima ??= Date.now();
	});

	/** Se um aviso novo chegar durante a conferência, este valor muda: aí confiro outra vez. */
	const pedida = verPessoa(guild.id, id)?.proxima ?? null;
	let d: Direito = { resposta: 'incerto', motivo: null, compra: null, compras: {}, email: null, nome: null, vinculado: null };
	let usuario: User | null = null;
	const falhou = (motivo: string): Conferencia => {
		const p = verPessoa(guild.id, id);
		if (p || d.resposta === 'paga') {
			const vezes = (p?.vezes ?? 0) + 1;
			mudarPessoa(guild.id, id, (x) => Object.assign(x, { compras: { ...x.compras, ...d.compras }, vezes, motivo, proxima: Date.now() + (vezes < MAX_TENTATIVAS ? esperaDaTentativa(vezes) : DEVAGAR) }));
			// O mesmo problema se repete a cada tentativa: registro só quando ele muda
			if (motivo !== antes?.motivo) registrarCargo(guild, 'falha', { pessoa: id, usuario, d, cargoId, motivo, por });
		}
		return { situacao: p?.situacao ?? 'falta', mudou: null, motivo, incerto: true };
	};
	const fechar = (situacao: Situacao, mudou: Conferencia['mudou'] = null, motivo: string | null = null): Conferencia => {
		mudarPessoa(guild.id, id, (p) => Object.assign(p, { compras: { ...p.compras, ...d.compras }, situacao, motivo, vezes: 0, proxima: p.proxima === pedida ? null : p.proxima }));
		return { situacao, mudou, motivo, incerto: false };
	};

	try {
		d = await direitoDe(guild, id);
		// A loja acabou de mostrar esta compra paga: vale mesmo sem outra resposta agora
		if (paga && d.resposta !== 'paga' && d.compras[paga.id]?.valida !== false) d = { ...d, resposta: 'paga', compra: paga, compras: { ...d.compras, [paga.id]: { valida: true, pagoEm: paga.pagoEm } } };
		if (d.resposta === 'incerto') return falhou(d.motivo!);
		if (d.resposta === 'nenhuma') {
			if (antes) esquecerPessoa(guild.id, id);
			return { situacao: 'sem_compra', mudou: null, motivo: d.motivo, incerto: false };
		}
		const membro = await buscarMembro(guild, id);
		if (membro?.user.bot) return esquecerPessoa(guild.id, id), { situacao: 'sem_compra', mudou: null, motivo: 'é um bot', incerto: false };
		usuario = membro?.user ?? (await buscarUsuario(guild.client, id).catch(() => null));
		const cargo = guild.roles.cache.get(cargoId);
		const problema = problemaDoCargoDeMembro(guild, cargo);
		const tem = !!membro?.roles.cache.has(cargoId);
		const registro = { pessoa: id, usuario, d, cargoId, por };

		if (d.resposta === 'devolvida') {
			if (!membro || !tem) return fechar('sem_direito', null, d.motivo);
			if (problema && problema.tipo !== 'perigoso') return falhou(`não consegui tirar o cargo: ${explicarProblemaDoCargo(problema, `@${cargo?.name}`, 'a quem compra').replaceAll('**', '')}`);
			await membro.roles.remove(cargoId, 'Todas as compras foram canceladas ou reembolsadas');
			registrarCargo(guild, 'tirado', { ...registro, motivo: d.motivo });
			return fechar('sem_direito', 'tirado', d.motivo);
		}
		if (!membro || membro.pending) {
			const motivo = membro ? 'ainda não aceitou as regras do servidor' : 'não está no servidor: ganha o cargo quando entrar';
			if (antes?.situacao !== 'fora' || antes.motivo !== motivo) registrarCargo(guild, 'pendente', { ...registro, motivo });
			return fechar('fora', null, motivo);
		}
		if (tem) return fechar('com_cargo');
		if (problema || !cargo) return falhou(explicarProblemaDoCargo(problema ?? { tipo: 'apagado' }, `@${cargo?.name}`, 'a quem compra').replaceAll('**', ''));
		await membro.roles.add(cargo, `Compra aprovada na loja: ${d.compra!.id}`);
		mudarVendas(guild.id, (c) => {
			c.contagem.cargos++;
			if (c.ultimoErro?.motivo.startsWith(PROBLEMA)) c.ultimoErro = null;
		}, { logo: false });
		registrarCargo(guild, 'dado', { ...registro, motivo: null });
		return fechar('com_cargo', 'dado');
	} catch (e) {
		return falhou(`o Discord não deixou agora: ${explicarErro(e)}`);
	}
}

/** Confere na hora e dá ou tira o cargo. Uma conferência por vez para cada pessoa. */
export const conferirCargo = (guild: Guild, id: string, o: Pedido = {}) => comTrava(`cargo-cliente:${guild.id}:${id}`, () => conferir(guild, id, o));

/** Uma compra paga que a loja mostrou com o Discord de quem comprou. Repetida, não faz nada: as pendências têm o ritmo delas. */
export async function cargoDaCompra(guild: Guild, pessoa: string, paga: { id: string; pagoEm: number }): Promise<Conferencia | null> {
	if (Object.hasOwn(verPessoa(guild.id, pessoa)?.compras ?? {}, paga.id)) return null;
	return conferirCargo(guild, pessoa, { paga });
}

// ---------- Quem entra e a conferência de todos ----------

/** Pessoas para conferir aos poucos: quem entrou e não conheço, e os membros quando alguém pede todos. Só na memória. */
const filas = new Map<string, Set<string>>();
export const naFilaDoCargo = (guildId: string) => filas.get(guildId)?.size ?? 0;
export const filaDoCargo = (guildId: string): Set<string> => {
	let f = filas.get(guildId);
	if (!f) filas.set(guildId, (f = new Set()));
	return f;
};
const MAX_NA_FILA = 20_000;

/** Entrou no servidor (ou aceitou as regras): se tem uma compra, ganha o cargo. */
export async function aoEntrarCliente(membro: GuildMember): Promise<void> {
	if (membro.user.bot || membro.pending || !lerVendas(membro.guild.id).cargoId) return;
	if (verPessoa(membro.guild.id, membro.id)) return void (await conferirCargo(membro.guild, membro.id));
	const fila = filaDoCargo(membro.guild.id);
	if (fila.size < MAX_NA_FILA) fila.add(membro.id);
}

/** Põe na fila todos os membros que ainda não têm o cargo. Devolve quantos. */
export async function conferirTodos(guild: Guild): Promise<number> {
	const { cargoId } = lerVendas(guild.id);
	if (!cargoId) return 0;
	const fila = filaDoCargo(guild.id);
	for (const m of (await guild.members.fetch()).values()) if (!m.user.bot && !m.pending && !m.roles.cache.has(cargoId) && fila.size < MAX_NA_FILA) fila.add(m.id);
	return fila.size;
}
