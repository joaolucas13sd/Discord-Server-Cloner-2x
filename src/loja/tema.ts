import { GLOBAL, salvarModulo } from '../armazenamento';
import { guardarSegredo, lerSegredo } from '../util/segredos';
import { ErroDaLoja, lerJson } from './ereemby';
import { temListaDeNovidades } from './novidades';

/**
 * Leitura do tema do site na Ereemby, com o token do tema (o mesmo do "ereemby login" do editor
 * local). Só leitura: o bot lê o arquivo da página Novidades e nunca muda nada no tema.
 *
 * O token: o do .env (EREEMBY_THEME_TOKEN) ou o que o dono do bot colou no painel.
 */

const BASE = 'https://api.ereemby.app/api/v1/theme';
const TEMPO_LIMITE = 15_000;
const MODULO_TEMA = 'tema';

interface ConfigTema {
	token: string | null;
}

export interface ArquivoDoTema {
	id: string;
	directory: string;
	extension?: string;
}

const tokenDoEnv = () => process.env.EREEMBY_THEME_TOKEN?.trim() ?? '';
const tokenDoPainel = () => lerSegredo(MODULO_TEMA);
/** O do .env (ou das variáveis da hospedagem) vale mais que o do painel. */
export const tokenDoTema = () => tokenDoEnv() || tokenDoPainel();
export const temaConectado = () => tokenDoTema().length > 0;
/** De onde vem o token em uso. */
export const origemDoTokenDoTema = (): 'env' | 'painel' | null => (tokenDoEnv() ? 'env' : tokenDoPainel() ? 'painel' : null);

/** O que fazer quando o tema ainda não está conectado. */
export const comoConectarOTema = () =>
	'O tema do site ainda não está conectado: o dono do bot conecta em **/painel → Produtos → Atualizações do site → Conectar tema**, com o token do tema (ou coloca o token em EREEMBY_THEME_TOKEN no .env).';

/** O arquivo pedido não existe mais no tema (ex.: foi apagado ou trocado de nome). */
class ArquivoSumiu extends ErroDaLoja {}

/** O token colado no painel, mesmo que venha com o comando inteiro ("ereemby login <token>"). null se não parecer um token. */
export function lerTokenDoTema(texto: string): string | null {
	const doComando = /ereemby\s+login\s+(\S+)/i.exec(texto);
	const token = (doComando ? doComando[1] : texto).trim().replace(/^[<'"`]+|[>'"`]+$/g, '');
	return /^[A-Za-z0-9._~+/=-]{16,300}$/.test(token) ? token : null;
}

async function pedir<T>(rota: string, token = tokenDoTema()): Promise<T> {
	if (!token) throw new ErroDaLoja('o tema do site não está conectado (falta o token do tema)', 'sem_chave');
	let r: Response;
	try {
		r = await fetch(BASE + rota, { headers: { 'x-theme-token': token, Accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO_LIMITE) });
	} catch (e) {
		const motivo = e instanceof Error && e.name === 'TimeoutError' ? 'demorou demais' : e instanceof Error ? e.message : String(e);
		throw new ErroDaLoja(`não consegui falar com a Ereemby (${motivo})`, 'fora');
	}
	// A proteção do site (Cloudflare) às vezes pede uma verificação: espero e tento de novo depois
	const pagina = (r.headers.get('content-type') ?? '').includes('text/html');
	if (r.headers.get('cf-mitigated') === 'challenge' || (pagina && (r.status === 403 || r.status === 503))) {
		throw new ErroDaLoja('a proteção da Ereemby pediu uma verificação agora (tento de novo mais tarde)', 'limite');
	}
	if (r.status === 401 || r.status === 403) {
		throw new ErroDaLoja('a Ereemby recusou o token do tema (gere um novo em Templates → Editar localmente → Gerar token)', 'chave');
	}
	if (r.status === 404) throw new ArquivoSumiu('esse arquivo não existe mais no tema', 'fora');
	if (r.status === 429) throw new ErroDaLoja('a Ereemby pediu para esperar um pouco (muitas consultas)', 'limite');
	if (!r.ok) throw new ErroDaLoja(`a Ereemby respondeu com o erro ${r.status}`, 'fora');
	return lerJson<T>(r);
}

const listarArquivos = async (token?: string) => (await pedir<{ files?: ArquivoDoTema[] }>('/files', token)).files ?? [];
const lerArquivo = async (id: string, token?: string) => (await pedir<{ content?: unknown }>(`/file/${encodeURIComponent(id)}`, token)).content;

const nomeDoArquivo = (f: ArquivoDoTema) => f.directory.split('/').pop() ?? f.directory;
/** Um script com "novidades" no nome, como assets/rn-novidades2.js. */
const ehDasNovidades = (f: ArquivoDoTema) => /\.js$/i.test(f.directory) && /novidades/i.test(nomeDoArquivo(f));
const temALista = (conteudo: unknown): conteudo is string => typeof conteudo === 'string' && temListaDeNovidades(conteudo);

/** Os arquivos candidatos, o que a página Novidades usa primeiro (depois o de número maior: rn-novidades2 antes de rn-novidades). */
async function candidatos(arquivos: ArquivoDoTema[], token: string): Promise<ArquivoDoTema[]> {
	const lista = arquivos.filter(ehDasNovidades).sort((a, b) => nomeDoArquivo(b).localeCompare(nomeDoArquivo(a), 'pt-BR', { numeric: true }));
	if (lista.length < 2) return lista;
	const pagina = arquivos.find((f) => /^pages\/novidades\.liquid$/i.test(f.directory));
	const html = pagina ? await lerArquivo(pagina.id, token).catch(() => null) : null;
	if (typeof html !== 'string') return lista;
	const usados = lista.filter((f) => html.includes(nomeDoArquivo(f)));
	return [...usados, ...lista.filter((f) => !usados.includes(f))];
}

/**
 * De quanto em quanto tempo confiro de novo qual arquivo a página Novidades usa: o tema costuma
 * ganhar versões novas dos scripts (rn-novidades3.js) e o antigo pode continuar lá, parado.
 */
const REVER_ARQUIVO = 30 * 60_000;

/** O arquivo da lista de novidades: guardo qual é, para ler só ele nas próximas vezes. */
let arquivoDasNovidades: { token: string; arquivo: ArquivoDoTema; em: number } | null = null;

/** Lê do tema o arquivo com a lista de novidades (RN_NOVIDADES). */
export async function lerArquivoDasNovidades(): Promise<{ arquivo: string; conteudo: string }> {
	const token = tokenDoTema();
	if (arquivoDasNovidades?.token === token && Date.now() - arquivoDasNovidades.em < REVER_ARQUIVO) {
		const { arquivo } = arquivoDasNovidades;
		try {
			const conteudo = await lerArquivo(arquivo.id, token);
			if (temALista(conteudo)) return { arquivo: arquivo.directory, conteudo };
		} catch (e) {
			if (!(e instanceof ArquivoSumiu)) throw e;
		}
		// Sumiu, ou a lista foi para outro arquivo: procuro de novo
	}
	arquivoDasNovidades = null;
	const arquivos = await listarArquivos(token);
	for (const arquivo of (await candidatos(arquivos, token)).slice(0, 4)) {
		const conteudo = await lerArquivo(arquivo.id, token).catch((e) => {
			if (e instanceof ArquivoSumiu) return null;
			throw e;
		});
		if (temALista(conteudo)) {
			arquivoDasNovidades = { token, arquivo, em: Date.now() };
			return { arquivo: arquivo.directory, conteudo };
		}
	}
	throw new ErroDaLoja('não achei no tema o arquivo da página Novidades (com a lista RN_NOVIDADES)', 'fora');
}

/** As páginas do tema cujo caminho combina com `quais` (até 6), com o que está escrito nelas. */
export async function lerPaginasDoTema(quais: RegExp): Promise<{ arquivo: string; conteudo: string }[]> {
	const token = tokenDoTema();
	const lidas: { arquivo: string; conteudo: string }[] = [];
	for (const f of (await listarArquivos(token)).filter((x) => quais.test(x.directory)).slice(0, 6)) {
		const conteudo = await lerArquivo(f.id, token).catch((e) => {
			if (e instanceof ArquivoSumiu) return null;
			throw e;
		});
		if (typeof conteudo === 'string') lidas.push({ arquivo: f.directory, conteudo });
	}
	return lidas;
}

/** Esquece o arquivo guardado (ex.: depois de trocar o token). */
export function esquecerTema() {
	arquivoDasNovidades = null;
}

/** Confere o token na Ereemby e, se funcionar, guarda. Devolve o arquivo das novidades que parece ser o certo (se tiver). */
export async function conectarTema(token: string): Promise<{ arquivo: string | null }> {
	const arquivos = await listarArquivos(token);
	salvarModulo(GLOBAL, MODULO_TEMA, { token: guardarSegredo(MODULO_TEMA, token) } satisfies ConfigTema);
	esquecerTema();
	const arquivo = arquivos.filter(ehDasNovidades).sort((a, b) => nomeDoArquivo(b).localeCompare(nomeDoArquivo(a), 'pt-BR', { numeric: true }))[0];
	return { arquivo: arquivo?.directory ?? null };
}

/** Apaga o token guardado pelo painel. */
export function desconectarTema() {
	salvarModulo(GLOBAL, MODULO_TEMA, { token: null } satisfies ConfigTema);
	esquecerTema();
}
