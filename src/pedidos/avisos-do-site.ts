import type { Guild } from 'discord.js';
import { problemaAoSalvar, salvarPendencias } from '../armazenamento';
import { COR_DO_LOG, registrarEvento, type Registro } from '../logs/registrar';
import { esperaDaTentativa } from '../util/discord';
import { plural, segundos } from '../util/texto';
import { trecho } from '../util/ui';
import { explicarErro } from '../util/validacao';
import { ErroDosPedidos } from './api';
import { chamarRota, faltaDoSite, idDoSite, lerTotais, objeto, objetos, total, type Objeto } from './site';

/**
 * As filas de avisos que o site guarda para o bot, pela conexão assinada dos Pedidos do site: compras de streaming,
 * presentes... Quase todas têm as mesmas três rotas (`<rota>/eventos/pegar`, `<rota>/eventos/confirmar` e `<rota>/saude`).
 * Cada módulo só diz como ler um aviso e o que guardar.
 *
 * As mesmas rotas podem atender mais de uma fila (as de entrega). Aí as que estão ligadas vão numa chamada só, cada uma com a
 * própria situação, e o que dá errado com uma não para as outras.
 */

/** Os testes encurtam. */
export const ritmo = { avisos: 60_000, semRota: 10 * 60_000, saude: 5 * 60_000 };
const POR_VEZ = 10;
const MAX_VEZES = 20;

interface Rotas {
	/** O começo delas: "streamings". */
	rota: string;
	/** Os nomes das rotas, quando não são os de sempre. `saude: null` = o site não tem essa. */
	caminhos?: { pegar: string; confirmar: string; saude: string | null };
	/** De quanto em quanto tempo busco (sem isto, uma vez por minuto). */
	ritmo?: { avisos: number };
	/** O site também assina as respostas destas rotas: sem a assinatura certa, não leio nada. */
	respostaAssinada?: boolean;
}
interface Fila<T> {
	/** O nome dela no site, quando as rotas atendem mais de uma: "profile_decoration". */
	fila?: string;
	/** O registro das falhas e recusas: "streamings.integracao". */
	evento: string;
	/** O que vem primeiro em cada um desses registros. */
	linhas?: NonNullable<Registro['linhas']>;
	/** Como aparece no console: "📺 Streamings". */
	nome: string;
	/** Dá para receber os avisos dela agora? Se não, eles esperam no site. */
	pronta?(guildId: string): boolean;
	/** Confere o aviso inteiro. Um texto é o motivo da recusa, e volta para o site. */
	ler(aviso: Objeto): T | string;
	/** Guarda os aceitos. Repetir um aviso não pode mudar nada. Os que devolver não são confirmados: o site manda de novo. */
	guardar(guild: Guild, aceitos: T[]): void | Promise<readonly T[]>;
}

/** O site respondeu com um erro que pode ser de uma fila só. Sem resposta, com o segredo errado, sem a rota ou com pedidos demais, é de todas. */
const podeSerDeUma = (e: unknown) => e instanceof ErroDosPedidos && (e.status ? ![401, 404, 429].includes(e.status) : e.codigo !== 'rede');

/** Um leitor para cada fila destas rotas, na mesma ordem. A primeira é a que o site manda quando o bot não diz qual quer. */
export function criarLeitoresDeAvisos<T extends object>({ rota, caminhos = { pegar: 'eventos/pegar', confirmar: 'eventos/confirmar', saude: 'saude' }, ritmo: passo = ritmo, respostaAssinada }: Rotas, filas: readonly Fila<T>[]) {
	const leitores = filas.map((fila) => ({
		fila,
		estado: {
			/** O site ainda não tem esta fila, ou nenhuma destas rotas. */
			semRota: false,
			falha: null as { em: number; motivo: string } | null,
			lidoEm: null as number | null,
			recusados: 0,
			saude: null as { pendentes: number | null; recusados: number | null; resposta: Objeto } | null,
			vezes: 0,
			proxima: 0,
			proximaSaude: 0,
		},
	}));
	type Leitor = (typeof leitores)[number];
	const primeira = leitores[0];
	const nomeDa = (x: Leitor) => x.fila.fila;

	const chamar = (metodo: 'GET' | 'POST', caminho: string, dados: Record<string, unknown>) => chamarRota(metodo, `${rota}/${caminho}`, dados, { respostaAssinada });
	const registrar = ({ fila }: Leitor, guild: Guild, r: Registro) => void registrarEvento(guild, fila.evento, { ...r, linhas: [...(fila.linhas ?? []), ...(r.linhas ?? [])] });

	// ---------- Como foi com cada fila ----------

	function deuCerto(x: Leitor, guild: Guild) {
		const { fila, estado } = x;
		if (estado.falha) registrar(x, guild, { titulo: 'O site voltou a responder', cor: COR_DO_LOG.bom });
		if (estado.semRota || !estado.lidoEm) console.log(`${fila.nome}: lendo os avisos do site.`);
		Object.assign(estado, { semRota: false, falha: null, vezes: 0, lidoEm: Date.now(), proxima: Date.now() + passo.avisos });
	}

	function naoTem({ fila, estado }: Leitor, oQue: string) {
		if (!estado.semRota) console.log(`${fila.nome}: o site ainda não tem ${oQue}. Confiro de novo a cada 10 minutos.`);
		Object.assign(estado, { semRota: true, falha: null, vezes: 0, proxima: Date.now() + ritmo.semRota });
	}

	/** Espero cada vez mais, e a equipe fica sabendo uma vez por motivo. */
	function deuErrado(x: Leitor, guild: Guild, e: unknown) {
		if (e instanceof ErroDosPedidos && e.status === 404) return naoTem(x, 'estas rotas');
		const { fila, estado } = x;
		const motivo = explicarErro(e);
		if (estado.falha?.motivo !== motivo) {
			console.warn(`${fila.nome}: ${motivo}`);
			registrar(x, guild, { cor: COR_DO_LOG.ruim, linhas: [['Motivo', motivo]] });
		}
		estado.vezes++;
		Object.assign(estado, { semRota: false, falha: { em: estado.falha?.em ?? Date.now(), motivo }, proxima: Date.now() + esperaDaTentativa(estado.vezes) });
	}

	// ---------- A leitura ----------

	/** Pega os próximos avisos destas filas. A que o site não atende sai de `vao`. */
	async function pegar(vao: Set<Leitor>): Promise<Objeto[]> {
		// A primeira sozinha é pedida sem dizer o nome, como era antes de existirem outras
		const sozinha = vao.size === 1 && vao.has(primeira);
		const resposta = objeto(await chamar('POST', caminhos.pegar, { limite: POR_VEZ, ...(sozinha ? {} : { filas: [...vao].map(nomeDa) }) }));
		if (!sozinha) {
			// Sem dizer quais atendeu, é um site de antes das outras filas
			const atendidas = Array.isArray(resposta.filas) ? resposta.filas : [nomeDa(primeira)];
			// A primeira o site sempre teve: se faltou só aqui, ela vai sozinha, como antes
			if (vao.has(primeira) && !atendidas.includes(nomeDa(primeira))) throw new ErroDosPedidos('o site não respondeu por todas as filas', 'resposta');
			for (const x of vao) {
				if (atendidas.includes(nomeDa(x))) continue;
				naoTem(x, 'esta fila');
				vao.delete(x);
			}
		}
		return objetos(resposta.eventos);
	}

	/** Guarda os avisos de uma fila, e diz o que contar ao site sobre eles. */
	async function receber({ fila }: Leitor, guild: Guild, eventos: Objeto[]) {
		const ids: string[] = [];
		const recusados: { id: string; motivo: string }[] = [];
		const aceitos: T[] = [];
		for (const e of eventos) {
			const id = idDoSite(e.id);
			if (!id) continue;
			const lido = fila.ler(e);
			if (typeof lido === 'string') recusados.push({ id, motivo: lido });
			else {
				ids.push(id);
				aceitos.push(lido);
			}
		}
		if (eventos.length && !ids.length && !recusados.length) throw new Error('o site mandou avisos sem ID');
		const esperam = (aceitos.length && (await fila.guardar(guild, aceitos))) || [];
		return { ids: ids.filter((_, n) => !esperam.includes(aceitos[n])), recusados, esperam: esperam.length };
	}

	/** Lê tudo o que o site guarda para estas filas. A que dá errado sai de `vao`, e as outras seguem. */
	async function lerTudo(guild: Guild, vao: Set<Leitor>) {
		for (let n = 0; n < MAX_VEZES && vao.size; n++) {
			const eventos = await pegar(vao);
			const ids: string[] = [];
			const recusados = new Map<Leitor, { id: string; motivo: string }[]>();
			let tem = false;
			for (const x of vao) {
				// Um aviso de uma fila que eu não pedi fica como está: não é desta
				const dela = leitores.length === 1 ? eventos : eventos.filter((e) => (e.fila ?? nomeDa(primeira)) === nomeDa(x));
				try {
					const r = await receber(x, guild, dela);
					ids.push(...r.ids);
					recusados.set(x, r.recusados);
					// O limite vale para cada fila: a que veio cheia pode ter mais. Com algum esperando, viriam os mesmos
					tem ||= dela.length >= POR_VEZ && !r.esperam;
				} catch (e) {
					deuErrado(x, guild, e);
					vao.delete(x);
				}
			}
			const todos = [...recusados.values()].flat();
			if (ids.length || todos.length) {
				// O site só esquece um aviso depois que ele está no disco
				salvarPendencias();
				if (problemaAoSalvar()) throw new Error('não consigo gravar no disco: não confirmo os avisos');
				await chamar('POST', caminhos.confirmar, { ids, recusados: todos });
			}
			for (const [x, r] of recusados) {
				if (!r.length) continue;
				x.estado.recusados += r.length;
				registrar(x, guild, { titulo: 'Avisos do site recusados', cor: COR_DO_LOG.atencao, linhas: [['Quantos', r.length], ['Motivo', [...new Set(r.map((y) => y.motivo))].join(', ')], ['Avisos', r.map((y) => `\`${y.id}\``).join(', ')]] });
			}
			if (!tem) return;
		}
	}

	/** Os números da fila no site, de tempos em tempos. Sem eles, sigo igual. */
	async function verSaude(x: Leitor) {
		const { estado } = x;
		if (!caminhos.saude || Date.now() < estado.proximaSaude) return;
		estado.proximaSaude = Date.now() + ritmo.saude;
		const resposta = objeto(await chamar('GET', caminhos.saude, x === primeira ? {} : { fila: nomeDa(x) }).catch(() => ({})));
		const t = lerTotais(resposta);
		estado.saude = { pendentes: total(t, 'pendentes'), recusados: total(t, 'recusados'), resposta };
	}

	async function lerJuntas(guild: Guild, quais: Leitor[]): Promise<void> {
		const vao = new Set(quais);
		try {
			await lerTudo(guild, vao);
			await Promise.all([...vao].map(verSaude));
			for (const x of vao) deuCerto(x, guild);
		} catch (e) {
			// O problema pode ser de uma só: cada uma tenta sozinha, e a que está bem segue
			if (vao.size > 1 && podeSerDeUma(e)) for (const x of vao) await lerJuntas(guild, [x]);
			else for (const x of vao) deuErrado(x, guild, e);
		}
	}

	let lendo: Promise<void> | null = null;
	/** Busca os avisos, se já está na hora. As filas que estão bem vão juntas; uma com problema vai sozinha, para não parar as outras. */
	async function buscar(guild: Guild): Promise<void> {
		// O relógio de outra fila já está buscando, e pode ser também os desta
		while (lendo) await lendo;
		const agora = Date.now();
		const naHora = (x: Leitor) => agora >= x.estado.proxima;
		const prontas = leitores.filter((x) => x.fila.pronta?.(guild.id) ?? true);
		const bem = prontas.filter((x) => !x.estado.falha && (naHora(x) || !x.estado.semRota));
		const grupos = [...(bem.some(naHora) ? [bem] : []), ...prontas.filter((x) => x.estado.falha && naHora(x)).map((x) => [x])];
		if (!grupos.length || faltaDoSite(guild.id).length) return;
		lendo = (async () => {
			for (const quais of grupos) await lerJuntas(guild, quais);
		})().finally(() => void (lendo = null));
		await lendo;
	}

	return leitores.map(({ estado }) => ({
		buscar,
		estado: () => estado as Readonly<typeof estado>,
		/** A próxima volta do relógio busca de qualquer jeito. */
		buscarJa: () => void Object.assign(estado, { proxima: 0, proximaSaude: 0 }),
		/** O que o site está respondendo, numa frase. `semRota` = o que dizer se ele ainda não tem esta fila. */
		situacao(guildId: string, semRota: string): { bom: boolean; texto: string } {
			const quando = (em: number) => `<t:${segundos(em)}:R>`;
			const falta = faltaDoSite(guildId);
			if (falta.length) return { bom: false, texto: `falta ${falta.join(' e ')}` };
			if (estado.semRota) return { bom: false, texto: semRota };
			if (estado.falha) return { bom: false, texto: `${trecho(estado.falha.motivo, 250)} · ${quando(estado.falha.em)}` };
			if (!estado.lidoEm) return { bom: true, texto: 'ainda não li os avisos' };
			const pendentes = estado.saude?.pendentes;
			const n = estado.saude?.recusados ?? estado.recusados;
			return { bom: !n, texto: `lido ${quando(estado.lidoEm)}${pendentes ? ` · ${plural(pendentes, 'aviso na fila', 'avisos na fila')}` : ''}${n ? ` · ${plural(n, 'aviso recusado', 'avisos recusados')}: veja os registros` : ''}` };
		},
	}));
}

/** O leitor de rotas que atendem uma fila só. */
export const criarLeitorDeAvisos = <T extends object>(x: Rotas & Fila<T>) => criarLeitoresDeAvisos<T>(x, [x])[0];
