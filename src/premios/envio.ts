import type { Client } from 'discord.js';
import { ErroDosPedidos } from '../pedidos/api';
import { recebeAqui } from '../pedidos/dados';
import { chamarRota, objeto, objetos } from '../pedidos/site';
import { abrirCodigo, premios, transacao, type Chave, type EstadoDosPremios, type Saida } from './banco';
import { registrar, registrarFalha, servidorDosPremios } from './canal';
import { NOME_DO_PRODUTO, TIPOS, formatarValor, lerCodigo, numeroDaChave, type TipoDePremio } from './formatos';
import { tirarDoSite, type Acontecimento } from './regras';

/**
 * As chaves do estoque no site: a página da Roleta e a da Raspadinha só aceitam o que está no serviço de pedidos, e quem
 * leva para lá é este arquivo. Cada chave nova vai uma vez; a que foi removida, desativada ou mudou de valor sai de lá
 * antes. Repetir um envio é seguro: sem uma resposta assinada, nada muda aqui e a próxima volta manda de novo.
 */

const LOTE = 100;
const VOLTA = 60_000;
const TIPO_NO_SITE: Record<TipoDePremio, string> = { pix: 'raspadinha', robux: 'roleta' };
const FORMATO: Record<TipoDePremio, RegExp> = { pix: /^PX-[A-Z0-9]{4}-[A-Z0-9]{4}$/, robux: /^RN-[A-Z0-9]{4}-[A-Z0-9]{4}$/ };
/** As casas da roleta e as faixas da raspadinha (em centavos). */
const VALORES: Record<TipoDePremio, readonly number[]> = { pix: [100, 200, 500, 1000, 2000], robux: [10, 50, 100, 500, 1000, 5000, 10_000] };

export const FORMATO_NO_SITE: Record<TipoDePremio, string> = { pix: 'PX-XXXX-XXXX', robux: 'RN-XXXX-XXXX' };
export const valoresNoSite = (tipo: TipoDePremio) => (tipo === 'pix' ? VALORES.pix.map((v) => formatarValor('pix', v)).join(', ') : `${VALORES.robux.map((v) => v.toLocaleString('pt-BR')).join(', ')} Robux`);
/** Só para avisar antes de cadastrar: quem decide é o site. */
export const siteAceita = (tipo: TipoDePremio, c: { codigo: string; valor: number }) => ({ formato: FORMATO[tipo].test(c.codigo), valor: VALORES[tipo].includes(c.valor) });

/** O cliente usou a chave no site antes de o valor novo chegar lá. */
const JA_USADA = 'ja_usada';
export function porQueRecusou(c: Readonly<Pick<Chave, 'tipo' | 'site'>>): string {
	switch (c.site?.motivo) {
		case 'formato_invalido':
			return `o site só aceita códigos no formato ${FORMATO_NO_SITE[c.tipo]}`;
		case 'valor_invalido':
			return `a página não tem esse prêmio. Ela tem: ${valoresNoSite(c.tipo)}`;
		case 'valor_diferente':
			return 'o site já tem esse código com outro prêmio';
		case 'codigo_de_teste':
			return 'é um código de teste da página, que não vale prêmio';
		case JA_USADA:
			return 'o cliente já usou esse código no site, com o prêmio antigo';
		case 'sem_codigo':
			return 'não consigo abrir o código desta chave';
		default:
			return `o site recusou (${c.site?.motivo ?? 'sem motivo'})`;
	}
}

// ---------- O que falta ----------

/** As que o cliente ainda pode usar, inclusive as já vendidas. A de um prêmio que já foi pago nunca volta a valer. */
function esperando(e: Readonly<EstadoDosPremios>, tipo?: TipoDePremio): Chave[] {
	const saindo = new Set(e.saindo?.map((s) => s.resumo));
	const pagas = new Set(e.premios.filter((p) => p.historico.some((h) => h.para === 'pago')).map((p) => p.chave));
	return e.chaves.filter((c) => (!tipo || c.tipo === tipo) && (c.status === 'disponivel' || c.status === 'reservada') && !c.site && !saindo.has(c.resumo) && !pagas.has(c.numero));
}

export function chavesNoSite(tipo: TipoDePremio) {
	const e = premios();
	const vivas = e.chaves.filter((c) => c.tipo === tipo && (c.status === 'disponivel' || c.status === 'reservada'));
	const saindo = (e.saindo ?? []).filter((s) => s.tipo === tipo);
	const voltam = new Set(saindo.map((s) => s.resumo));
	return {
		aceitas: vivas.filter((c) => c.site?.estado === 'aceita').length,
		recusadas: vivas.filter((c) => c.site?.estado === 'recusada'),
		// A que mudou de valor sai e volta: conta como esperando
		esperando: esperando(e, tipo).length + vivas.filter((c) => !c.site && voltam.has(c.resumo)).length,
		saindo: saindo.length,
	};
}
export const faltaMandar = () => !!premios().saindo?.length || esperando(premios()).length > 0;

/** Tenta de novo as recusadas de um produto. A que o cliente já usou fica como está. */
export const tentarRecusadas = (tipo: TipoDePremio) =>
	transacao((e) => {
		for (const c of e.chaves) if (c.tipo === tipo && c.site?.estado === 'recusada' && c.site.motivo !== JA_USADA) c.site = null;
	});
/** O site tem o código com outro prêmio: tira de lá e manda com o valor do cadastro. */
export const trocarNoSite = (numero: number) =>
	transacao((e, agora) => {
		const c = e.chaves.find((x) => x.numero === numero && x.site?.motivo === 'valor_diferente');
		if (c) tirarDoSite(e, agora, c, 'valor');
	});

// ---------- Mandar ----------

interface Resultado {
	aceitas: Record<TipoDePremio, number>;
	recusadas: Chave[];
	usadas: Saida[];
}

const codigosDe = (v: unknown): Set<string> => new Set(Array.isArray(v) ? v.flatMap((x) => (typeof x === 'string' ? (lerCodigo(x) ?? []) : [])) : []);
const semResposta = (n: number) => new ErroDosPedidos(`o site respondeu sem dizer nada sobre ${n === 1 ? 'uma chave' : `${n} chaves`}`, 'resposta');

/** Os códigos do lote, abertos. Os que não abrem (o cofre mudou) ficam de fora. */
const abrir = <T extends { resumo: string; codigo: string }>(lista: readonly T[]) => lista.flatMap((x) => {
	const codigo = abrirCodigo(x);
	return codigo ? [{ x, codigo }] : [];
});

async function tirar(fila: readonly Saida[], r: Resultado) {
	const { tipo } = fila[0];
	const lote = fila.filter((s) => s.tipo === tipo).slice(0, LOTE);
	const abertos = abrir(lote);
	const resposta = abertos.length ? objeto(await chamarRota('POST', 'premios/chaves/remover', { tipo: TIPO_NO_SITE[tipo], codigos: abertos.map((a) => a.codigo) }, { respostaAssinada: true })) : {};
	const usadas = codigosDe(resposta.ja_usadas);
	const fora = new Set([...codigosDe(resposta.removidas), ...codigosDe(resposta.nao_achadas)]);
	const tratadas = new Set([...lote.filter((s) => !abertos.some((a) => a.x === s)), ...abertos.filter((a) => usadas.has(a.codigo) || fora.has(a.codigo)).map((a) => a.x)].map((s) => s.resumo));
	const jaUsadas = new Map(abertos.filter((a) => usadas.has(a.codigo)).map((a) => [a.x.resumo, a.x]));
	if (tratadas.size) {
		transacao((e, agora) => {
			e.saindo = (e.saindo ?? []).filter((s) => !tratadas.has(s.resumo));
			for (const c of e.chaves) if (jaUsadas.get(c.resumo)?.porque === 'valor') c.site = { em: agora, estado: 'recusada', motivo: JA_USADA };
		});
	}
	r.usadas.push(...jaUsadas.values());
	if (tratadas.size < lote.length) throw semResposta(lote.length - tratadas.size);
}

async function mandar(fila: readonly Chave[], r: Resultado) {
	const { tipo } = fila[0];
	const lote = fila.filter((c) => c.tipo === tipo).slice(0, LOTE);
	const abertos = abrir(lote);
	const resposta = abertos.length ? objeto(await chamarRota('POST', 'premios/chaves/enviar', { tipo: TIPO_NO_SITE[tipo], chaves: abertos.map((a) => ({ codigo: a.codigo, valor: a.x.valor })) }, { respostaAssinada: true })) : {};
	const certas = new Set([...codigosDe(resposta.aceitas), ...codigosDe(resposta.ja_existiam)]);
	const motivos = new Map(objetos(resposta.recusadas).map((x) => [typeof x.codigo === 'string' ? lerCodigo(x.codigo) : null, typeof x.motivo === 'string' ? x.motivo.replace(/[^\w-]/g, '').slice(0, 40) : 'sem motivo']));
	const codigoDe = new Map(abertos.map((a) => [a.x.numero, a.codigo]));
	const destino = new Map<number, string | null>();
	for (const c of lote) {
		const codigo = codigoDe.get(c.numero);
		if (!codigo) destino.set(c.numero, 'sem_codigo');
		else if (motivos.has(codigo)) destino.set(c.numero, motivos.get(codigo)!);
		else if (certas.has(codigo)) destino.set(c.numero, null);
	}
	if (destino.size) {
		transacao((e, agora) => {
			const saindo = new Set(e.saindo?.map((s) => s.resumo));
			for (const c of e.chaves) {
				const motivo = destino.get(c.numero);
				// Alguém mexeu nela enquanto o site respondia: ela sai de lá e, se for o caso, vai de novo
				if (motivo === undefined || saindo.has(c.resumo)) continue;
				c.site = { em: agora, estado: motivo ? 'recusada' : 'aceita', motivo };
				if (motivo) r.recusadas.push(c);
				else r.aceitas[c.tipo]++;
			}
		});
	}
	if (destino.size < lote.length) throw semResposta(lote.length - destino.size);
}

const PORQUE: Record<Saida['porque'], string> = { removida: 'removida do estoque', desativada: 'desativada', valor: 'com o valor alterado', cancelada: 'com o prêmio cancelado' };
function contar(r: Resultado): Acontecimento[] {
	const finais = (l: readonly Chave[]) => l.slice(0, 10).map((c) => `final ${c.final}: ${porQueRecusou(c)}`).join('; ') + (l.length > 10 ? ` e mais ${l.length - 10}` : '');
	return [
		...TIPOS.filter((t) => r.aceitas[t]).map((t): Acontecimento => ({ canal: 'estoque', titulo: 'Chaves enviadas ao site', tom: 'bom', por: null, linhas: [['Produto', NOME_DO_PRODUTO[t]], ['Chaves na página', String(r.aceitas[t])]] })),
		...TIPOS.flatMap((t): Acontecimento[] => {
			const l = r.recusadas.filter((c) => c.tipo === t);
			return l.length ? [{ canal: 'estoque', titulo: 'O site recusou chaves', tom: 'ruim', por: null, linhas: [['Produto', NOME_DO_PRODUTO[t]], ['Chaves recusadas', String(l.length)], ['Motivos', finais(l)]] }] : [];
		}),
		// Num prêmio cancelado a chave já saiu: ter sido usada é o esperado
		...r.usadas.filter((s) => s.porque !== 'cancelada').map((s): Acontecimento => ({ canal: 'estoque', titulo: 'A chave já tinha sido usada no site', tom: 'ruim', por: null, linhas: [['Chave', `${numeroDaChave(s.numero)} (final ${s.final}), ${PORQUE[s.porque]}`], ['Produto', NOME_DO_PRODUTO[s.tipo]], ['Atenção', `o cliente usou o código antes, e a página mostrou ${formatarValor(s.tipo, s.valor)}`]] })),
	];
}

let enviando: Promise<string | null> | null = null;
let falhas = 0;
let proxima = 0;
let ultima: { em: number; motivo: string } | null = null;
/** O último envio que não deu certo (null = o último deu). */
export const falhaDoEnvio = () => ultima;

/** Manda tudo o que falta. Devolve o motivo se não deu (null = deu). Dois envios nunca andam juntos. */
export function enviarAoSite(client: Client<true>): Promise<string | null> {
	enviando ??= (async () => {
		const guild = servidorDosPremios(client);
		if (!guild || !recebeAqui(guild.id)) return 'o site não está conectado neste servidor';
		const r: Resultado = { aceitas: { pix: 0, robux: 0 }, recusadas: [], usadas: [] };
		let motivo: string | null = null;
		try {
			for (;;) {
				// Primeiro o que sai: a que mudou de valor só volta depois
				const e = premios();
				const novas = e.saindo?.length ? [] : esperando(e);
				if (e.saindo?.length) await tirar(e.saindo, r);
				else if (novas.length) await mandar(novas, r);
				else break;
			}
		} catch (e) {
			motivo = e instanceof ErroDosPedidos ? e.message : 'erro inesperado ao mandar as chaves';
			if (!(e instanceof ErroDosPedidos)) console.error('Prêmios: erro ao mandar as chaves ao site:', e instanceof Error ? e.message : String(e));
		}
		registrar(guild, contar(r));
		falhas = motivo ? falhas + 1 : 0;
		proxima = motivo ? Date.now() + Math.min(10 * 60_000, VOLTA * 2 ** Math.min(falhas - 1, 4)) : 0;
		ultima = motivo ? { em: Date.now(), motivo } : null;
		// Uma falha passageira não vira registro: só na terceira seguida
		if (falhas === 3) registrarFalha(guild, `não consigo mandar as chaves ao site: ${motivo}`);
		return motivo;
	})().finally(() => void (enviando = null));
	return enviando;
}

/** A volta do relógio: só quando falta algo, e respeitando a pausa depois de uma falha. */
export const voltaDoEnvio = async (client: Client<true>) => {
	if (Date.now() >= proxima && faltaMandar()) await enviarAoSite(client);
};
export const RITMO_DO_ENVIO = VOLTA;
export function esquecerEnvio() {
	falhas = proxima = 0;
	ultima = null;
}
