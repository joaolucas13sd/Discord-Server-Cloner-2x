import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
	Agendamento,
	ConfigBoasVindas,
	ConfigServidor,
	EstatisticasSorteios,
	ExclusaoAgendada,
	Modelo,
	Rascunho,
	Sorteio,
} from './tipos';

/**
 * Tudo fica em um arquivo JSON simples, em data/ (ou na pasta da variável DATA_DIR).
 * Assim rascunhos, modelos e configurações sobrevivem quando o bot reinicia.
 */
const PASTA = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
/** Um caminho dentro da pasta de dados do bot. */
export const naPastaDeDados = (...partes: string[]) => path.join(PASTA, ...partes);
const ARQUIVO = path.join(PASTA, 'dados.json');
/** O último dados.json que abriu bem (copiado quando o bot liga): se o de agora sumir ou estragar, volto para ele. */
const COPIA = `${ARQUIVO}.anterior`;
const PASTA_IMAGENS = path.join(PASTA, 'imagens');
const NOME_IMAGEM = /^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/;
const PASTA_VIDEOS = path.join(PASTA, 'videos');
const NOME_VIDEO = /^[0-9a-f-]{36}\.(mp4|mov|webm)$/;
/** Sufixo dos arquivos que ainda estão sendo baixados. */
export const SUFIXO_PARCIAL = '.parte';

export const LIMITE_MODELOS = 25;
export const LIMITE_AGENDAMENTOS = 25;
/** Sorteios em andamento ou sendo montados, por servidor. */
export const LIMITE_SORTEIOS = 25;
/** Sorteios que já terminaram e continuam no histórico, por servidor. */
const HISTORICO_SORTEIOS = 25;

interface Banco {
	rascunhos: Record<string, Rascunho>;
	/** Último anúncio enviado por cada pessoa (botão "Reaproveitar"). */
	enviados: Record<string, Rascunho>;
	modelos: Record<string, Modelo[]>;
	boasVindas: Record<string, ConfigBoasVindas>;
	exclusoes: ExclusaoAgendada[];
	/** Mensagens automáticas de todos os servidores. */
	agendamentos: Agendamento[];
	/** Configurações do /painel → Configurações, por servidor. */
	servidores: Record<string, ConfigServidor>;
	sorteios: Sorteio[];
	estatisticasSorteios: Record<string, EstatisticasSorteios>;
	/** Configurações das automações, da proteção e do customizar: servidor (ou "*") → módulo → dados. */
	modulos: Record<string, Record<string, unknown>>;
}

let banco: Banco | undefined;

const vazio = (): Banco => ({
	rascunhos: {},
	enviados: {},
	modelos: {},
	boasVindas: {},
	exclusoes: [],
	agendamentos: [],
	servidores: {},
	sorteios: [],
	estatisticasSorteios: {},
	modulos: {},
});

function db(): Banco {
	if (banco) return banco;
	fs.mkdirSync(PASTA_IMAGENS, { recursive: true });
	fs.mkdirSync(PASTA_VIDEOS, { recursive: true });
	try {
		banco = { ...vazio(), ...JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')) };
		try {
			fs.copyFileSync(ARQUIVO, `${COPIA}.tmp`);
			fs.renameSync(`${COPIA}.tmp`, COPIA);
		} catch {
			/* sem a cópia, o bot liga igual */
		}
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
			const copia = `${ARQUIVO}.corrompido-${Date.now()}`;
			try {
				fs.renameSync(ARQUIVO, copia);
			} catch {
				/* ignora */
			}
			console.warn(`⚠️ Não consegui ler ${ARQUIVO}. Guardei uma cópia em ${copia}.`);
		}
		banco = daCopia() ?? vazio();
	}
	return banco!;
}

/** Os dados da cópia de segurança, se ela existir e abrir. */
function daCopia(): Banco | null {
	try {
		const d = { ...vazio(), ...JSON.parse(fs.readFileSync(COPIA, 'utf8')) };
		console.warn('⚠️ O arquivo de dados sumiu ou estragou: voltei para a cópia de quando o bot ligou da última vez.');
		return d;
	} catch {
		return null;
	}
}

let salvarDepois: NodeJS.Timeout | undefined;

/** Com o disco cheio ou sem permissão, tento salvar de novo a cada 30 segundos. */
const TENTAR_DE_NOVO = 30_000;
let falhaAoSalvar: { desde: number; motivo: string } | null = null;
/** O que me impede de gravar os dados agora (null = tudo certo). O /painel avisa. */
export const problemaAoSalvar = () => falhaAoSalvar;

/**
 * Grava tudo (num arquivo novo, que só troca de lugar com o antigo quando está completo). Se o disco
 * recusar, o que mudou continua na memória e tento de novo sozinho: um disco cheio não derruba o bot.
 */
function salvar() {
	clearTimeout(salvarDepois);
	salvarDepois = undefined;
	const json = JSON.stringify(banco);
	try {
		const tmp = `${ARQUIVO}.tmp`;
		fs.writeFileSync(tmp, json);
		fs.renameSync(tmp, ARQUIVO);
	} catch (e) {
		const motivo = e instanceof Error ? e.message : String(e);
		if (!falhaAoSalvar) console.error(`❌ Não consegui gravar os dados (${motivo}). O que mudou continua na memória: tento de novo a cada 30 segundos.`);
		falhaAoSalvar = { desde: falhaAoSalvar?.desde ?? Date.now(), motivo };
		salvarDepois = setTimeout(salvar, TENTAR_DE_NOVO);
		return;
	}
	if (falhaAoSalvar) {
		console.log('✅ Voltei a conseguir gravar os dados.');
		falhaAoSalvar = null;
	}
	if (Date.now() >= proximaLimpeza) limparArquivos(json);
}

/** Para mudanças muito frequentes (ex.: gente entrando num sorteio): junta várias num salvamento só. */
function salvarEmBreve() {
	salvarDepois ??= setTimeout(salvar, 2000);
}

/** Grava o que ainda não foi salvo. Chame antes de desligar o bot. */
export function salvarPendencias() {
	if (salvarDepois) salvar();
}

const chave = (guildId: string, userId: string) => `${guildId}:${userId}`;

// ---------- Rascunhos ----------

export function obterRascunho(guildId: string, userId: string): Rascunho | undefined {
	return db().rascunhos[chave(guildId, userId)];
}

export function salvarRascunho(guildId: string, userId: string, rascunho: Rascunho) {
	rascunho.atualizadoEm = Date.now();
	db().rascunhos[chave(guildId, userId)] = rascunho;
	salvar();
}

export function apagarRascunho(guildId: string, userId: string) {
	delete db().rascunhos[chave(guildId, userId)];
	salvar();
}

/** Depois do envio: o rascunho vira o "último enviado" e sai da lista de rascunhos. */
export function marcarComoEnviado(guildId: string, userId: string, rascunho: Rascunho) {
	const d = db();
	d.enviados[chave(guildId, userId)] = rascunho;
	delete d.rascunhos[chave(guildId, userId)];
	salvar();
}

export function obterEnviado(guildId: string, userId: string): Rascunho | undefined {
	return db().enviados[chave(guildId, userId)];
}

// ---------- Modelos (por servidor) ----------

export function listarModelos(guildId: string): Modelo[] {
	return db().modelos[guildId] ?? [];
}

export function salvarModelo(guildId: string, modelo: Modelo): 'criado' | 'atualizado' | 'limite' {
	const lista = (db().modelos[guildId] ??= []);
	const i = lista.findIndex((m) => m.nome.toLowerCase() === modelo.nome.toLowerCase());
	if (i >= 0) {
		lista[i] = modelo;
		salvar();
		return 'atualizado';
	}
	if (lista.length >= LIMITE_MODELOS) return 'limite';
	lista.push(modelo);
	lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
	salvar();
	return 'criado';
}

export function apagarModelo(guildId: string, nome: string): boolean {
	const lista = db().modelos[guildId] ?? [];
	const i = lista.findIndex((m) => m.nome === nome);
	if (i < 0) return false;
	lista.splice(i, 1);
	salvar();
	return true;
}

// ---------- Boas-vindas (por servidor) ----------

export function obterBoasVindas(guildId: string): ConfigBoasVindas | undefined {
	return db().boasVindas[guildId];
}

export function salvarBoasVindas(guildId: string, config: ConfigBoasVindas) {
	const antes = db().boasVindas[guildId];
	db().boasVindas[guildId] = config;
	salvar();
	if (observador?.interessa()) avisarMudanca(guildId, DADOS_DAS_BOAS_VINDAS, antes, config);
}

// ---------- Configurações do servidor (/painel → Configurações) ----------

/** As configurações do servidor (não mude o objeto: use mudarConfig). */
export function obterConfig(guildId: string): Readonly<ConfigServidor> {
	return db().servidores[guildId] ?? {};
}

export function mudarConfig(guildId: string, mudar: (c: ConfigServidor) => void): ConfigServidor {
	const c = (db().servidores[guildId] ??= {});
	const antes = observador?.interessa() ? structuredClone(c) : null;
	mudar(c);
	salvar();
	if (antes) avisarMudanca(guildId, DADOS_DO_SERVIDOR, antes, c);
	return c;
}

/** Os dados que não são de um módulo, para quem acompanha as mudanças. */
export const DADOS_DO_SERVIDOR = '@servidor';
export const DADOS_DAS_BOAS_VINDAS = '@boas-vindas';

type Observador = (guildId: string, nome: string, antes: unknown, depois: unknown) => void;
let observador: { interessa: () => boolean; avisar: Observador } | null = null;

/**
 * Chama `avisar` cada vez que uma configuração é salva, com o antes e o depois (não mude nem guarde
 * os objetos). `interessa` é perguntado primeiro: o que o bot salva sozinho não custa nada.
 */
export const observarMudancas = (o: typeof observador) => void (observador = o);

function avisarMudanca(guildId: string, nome: string, antes: unknown, depois: unknown) {
	try {
		observador?.avisar(guildId, nome, antes, depois);
	} catch (e) {
		console.error(`Erro ao acompanhar a mudança em "${nome}":`, e);
	}
}

// ---------- Módulos (automações, proteção, customizar) ----------

/** Chave dos módulos que valem para o bot inteiro, e não para um servidor. */
export const GLOBAL = '*';

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Os valores salvos por cima do padrão (objetos dentro de objetos também, para campos novos ganharem o padrão). */
export function mesclar<T>(padrao: T, salvo: unknown): T {
	if (!ehObjeto(padrao) || !ehObjeto(salvo)) return (salvo === undefined ? padrao : salvo) as T;
	const r: Record<string, unknown> = { ...padrao };
	for (const [k, v] of Object.entries(salvo)) r[k] = ehObjeto(r[k]) && ehObjeto(v) ? mesclar(r[k], v) : v;
	return r as T;
}

/** Uma cópia da configuração do módulo, já com o padrão nos campos que faltam. Para mudar, use salvarModulo. */
export function lerModulo<T>(guildId: string, nome: string, padrao: () => T): T {
	const salvo = db().modulos[guildId]?.[nome];
	return salvo === undefined ? padrao() : mesclar(padrao(), structuredClone(salvo));
}

/** A configuração salva, sem copiar (para eventos frequentes, como mensagens). Não mude o objeto. */
export function verModulo<T>(guildId: string, nome: string): Readonly<T> | undefined {
	return db().modulos[guildId]?.[nome] as T | undefined;
}

/** Salva a configuração do módulo. `logo: false` junta mudanças frequentes num salvamento só. */
export function salvarModulo<T>(guildId: string, nome: string, valor: T, { logo = true } = {}) {
	const modulos = (db().modulos[guildId] ??= {});
	const antes = modulos[nome];
	modulos[nome] = valor;
	if (logo) salvar();
	else salvarEmBreve();
	if (observador?.interessa()) avisarMudanca(guildId, nome, antes, valor);
}

/**
 * Muda a configuração do módulo de uma vez: lê o que está salvo agora, aplica `mudar` e salva, sem
 * nada no meio. Depois de um `await`, use isto em vez de salvar uma cópia lida antes dele (ela
 * apagaria o que mudou enquanto isso).
 */
export function mudarModulo<T>(guildId: string, nome: string, padrao: () => T, mudar: (valor: T) => void, opcoes: { logo?: boolean } = {}): T {
	const valor = lerModulo(guildId, nome, padrao);
	mudar(valor);
	salvarModulo(guildId, nome, valor, opcoes);
	return valor;
}

/** IDs dos servidores com algo salvo nesse módulo. */
export function servidoresComModulo(nome: string): string[] {
	return Object.entries(db().modulos)
		.filter(([id, m]) => id !== GLOBAL && m[nome] !== undefined)
		.map(([id]) => id);
}

// ---------- Tudo de um servidor (backup) ----------

/** O que o bot guarda de um servidor: configurações, boas-vindas, módulos e mensagens automáticas. */
export interface DadosDoServidor {
	servidor: ConfigServidor | null;
	boasVindas: ConfigBoasVindas | null;
	modulos: Record<string, unknown>;
	agendamentos: Agendamento[];
	/** Os sorteios só voltam no mesmo servidor (quem participou está lá). Backups antigos não têm. */
	sorteios?: Sorteio[];
}

/** Uma cópia de tudo o que o bot guarda desse servidor. */
export function dadosDoServidor(guildId: string): DadosDoServidor {
	const d = db();
	return structuredClone({
		servidor: d.servidores[guildId] ?? null,
		boasVindas: d.boasVindas[guildId] ?? null,
		modulos: d.modulos[guildId] ?? {},
		agendamentos: d.agendamentos.filter((a) => a.guildId === guildId),
		sorteios: d.sorteios.filter((s) => s.guildId === guildId),
	});
}

/**
 * Põe os dados (de um backup) neste servidor: as configurações e os módulos que vieram ficam no
 * lugar dos daqui; as mensagens automáticas entram com IDs novos (até o limite).
 */
export function colocarDadosNoServidor(guildId: string, dados: DadosDoServidor) {
	const d = db();
	if (dados.servidor) d.servidores[guildId] = { ...(d.servidores[guildId] ?? {}), ...structuredClone(dados.servidor) };
	if (dados.boasVindas) d.boasVindas[guildId] = structuredClone(dados.boasVindas);
	const modulos = (d.modulos[guildId] ??= {});
	for (const [nome, valor] of Object.entries(dados.modulos)) modulos[nome] = structuredClone(valor);
	let vagas = LIMITE_AGENDAMENTOS - d.agendamentos.filter((a) => a.guildId === guildId).length;
	for (const a of dados.agendamentos) {
		if (vagas-- <= 0) break;
		d.agendamentos.push({ ...structuredClone(a), id: randomUUID(), guildId, ultimoEnvio: null, ultimoErro: null });
	}
	salvar();
}

/** Troca tudo o que o bot guarda desse servidor por estes dados (restauração no mesmo servidor: os IDs mudaram). */
export function substituirDadosDoServidor(guildId: string, dados: DadosDoServidor) {
	const d = db();
	if (dados.servidor) d.servidores[guildId] = structuredClone(dados.servidor);
	else delete d.servidores[guildId];
	if (dados.boasVindas) d.boasVindas[guildId] = structuredClone(dados.boasVindas);
	else delete d.boasVindas[guildId];
	d.modulos[guildId] = structuredClone(dados.modulos);
	d.agendamentos = [...d.agendamentos.filter((a) => a.guildId !== guildId), ...structuredClone(dados.agendamentos).map((a) => ({ ...a, guildId }))];
	if (dados.sorteios) d.sorteios = [...d.sorteios.filter((s) => s.guildId !== guildId), ...structuredClone(dados.sorteios).map((s) => ({ ...s, guildId }))];
	salvar();
}

// ---------- Mensagens para apagar depois ----------

export function listarExclusoes(): ExclusaoAgendada[] {
	return [...db().exclusoes];
}

export function adicionarExclusao(exclusao: ExclusaoAgendada) {
	db().exclusoes.push(exclusao);
	salvar();
}

export function removerExclusao(mensagemId: string) {
	const d = db();
	const antes = d.exclusoes.length;
	d.exclusoes = d.exclusoes.filter((e) => e.mensagemId !== mensagemId);
	if (d.exclusoes.length !== antes) salvar();
}

// ---------- Mensagens automáticas ----------

export function listarAgendamentos(guildId?: string): Agendamento[] {
	const todos = db().agendamentos;
	return guildId ? todos.filter((a) => a.guildId === guildId) : [...todos];
}

export function obterAgendamento(id: string, guildId?: string): Agendamento | undefined {
	const a = db().agendamentos.find((x) => x.id === id);
	return a && (!guildId || a.guildId === guildId) ? a : undefined;
}

/** Cria a mensagem automática (ou devolve false se o servidor já chegou ao limite). */
export function criarAgendamento(agendamento: Agendamento): boolean {
	const d = db();
	if (d.agendamentos.filter((a) => a.guildId === agendamento.guildId).length >= LIMITE_AGENDAMENTOS) return false;
	d.agendamentos.push(agendamento);
	salvar();
	return true;
}

/** Muda uma mensagem automática que ainda existe e salva. Devolve a mensagem, ou undefined se ela foi apagada. */
export function atualizarAgendamento(id: string, mudar: (a: Agendamento) => void): Agendamento | undefined {
	const a = db().agendamentos.find((x) => x.id === id);
	if (!a) return undefined;
	mudar(a);
	salvar();
	return a;
}

export function apagarAgendamento(id: string): boolean {
	const d = db();
	const antes = d.agendamentos.length;
	d.agendamentos = d.agendamentos.filter((a) => a.id !== id);
	if (d.agendamentos.length === antes) return false;
	salvar();
	return true;
}

// ---------- Sorteios ----------

const terminou = (s: Sorteio) => s.status === 'encerrado' || s.status === 'cancelado';

export function listarSorteios(guildId?: string): Sorteio[] {
	const todos = db().sorteios;
	return guildId ? todos.filter((s) => s.guildId === guildId) : [...todos];
}

export function obterSorteio(id: string, guildId?: string): Sorteio | undefined {
	const s = db().sorteios.find((x) => x.id === id);
	return s && (!guildId || s.guildId === guildId) ? s : undefined;
}

/** Cria o sorteio (ou devolve false se o servidor já tem sorteios demais em andamento). */
export function criarSorteio(sorteio: Sorteio): boolean {
	const d = db();
	if (d.sorteios.filter((s) => s.guildId === sorteio.guildId && !terminou(s)).length >= LIMITE_SORTEIOS) return false;
	d.sorteios.push(sorteio);
	salvar();
	return true;
}

/** Muda um sorteio e salva. Devolve o sorteio, ou undefined se ele foi apagado. */
export function atualizarSorteio(id: string, mudar: (s: Sorteio) => void, { logo = true } = {}): Sorteio | undefined {
	const d = db();
	const s = d.sorteios.find((x) => x.id === id);
	if (!s) return undefined;
	const antes = terminou(s);
	mudar(s);
	if (!antes && terminou(s)) {
		// Guarda só os últimos sorteios encerrados de cada servidor
		const historico = d.sorteios
			.filter((x) => x.guildId === s.guildId && terminou(x) && !x.validando)
			.sort((a, b) => (b.encerradoEm ?? 0) - (a.encerradoEm ?? 0));
		const sobra = new Set(historico.slice(HISTORICO_SORTEIOS).map((x) => x.id));
		if (sobra.size) d.sorteios = d.sorteios.filter((x) => !sobra.has(x.id));
	}
	if (logo) salvar();
	else salvarEmBreve();
	return s;
}

export function apagarSorteio(id: string): boolean {
	const d = db();
	const antes = d.sorteios.length;
	d.sorteios = d.sorteios.filter((s) => s.id !== id);
	if (d.sorteios.length === antes) return false;
	salvar();
	return true;
}

export function estatisticasSorteios(guildId: string): EstatisticasSorteios {
	return db().estatisticasSorteios[guildId] ?? { realizados: 0, participacoes: 0 };
}

export function contarSorteioRealizado(guildId: string, participacoes: number) {
	const e = (db().estatisticasSorteios[guildId] ??= { realizados: 0, participacoes: 0 });
	e.realizados++;
	e.participacoes += participacoes;
	salvar();
}

// ---------- Imagens enviadas ----------

/** Guarda a imagem e devolve o nome do arquivo. Salve o rascunho logo em seguida, sem await no meio. */
export function guardarImagem(dados: Buffer, extensao: string): string {
	db();
	const nome = `${randomUUID()}.${extensao}`;
	fs.writeFileSync(path.join(PASTA_IMAGENS, nome), dados);
	return nome;
}

export function caminhoImagem(nome: string): string {
	if (!NOME_IMAGEM.test(nome)) throw new Error(`Nome de imagem inválido: ${nome}`);
	return path.join(PASTA_IMAGENS, nome);
}

export function imagemExiste(nome: string): boolean {
	try {
		return fs.statSync(caminhoImagem(nome)).isFile();
	} catch {
		return false;
	}
}

// ---------- Vídeos enviados ----------

/** Um nome novo para guardar um vídeo. Salve o rascunho logo depois de terminar de gravar o arquivo. */
export function novoVideo(extensao: string): { nome: string; caminho: string } {
	db();
	const nome = `${randomUUID()}.${extensao}`;
	if (!NOME_VIDEO.test(nome)) throw new Error(`Tipo de vídeo inválido: ${extensao}`);
	return { nome, caminho: path.join(PASTA_VIDEOS, nome) };
}

export function caminhoVideo(nome: string): string {
	if (!NOME_VIDEO.test(nome)) throw new Error(`Nome de vídeo inválido: ${nome}`);
	return path.join(PASTA_VIDEOS, nome);
}

export function videoExiste(nome: string): boolean {
	try {
		return fs.statSync(caminhoVideo(nome)).isFile();
	} catch {
		return false;
	}
}

// ---------- Limpeza ----------

/** Margem para não apagar um arquivo que acabou de chegar. */
const MARGEM_DA_LIMPEZA = 60_000;
/** O mesmo, para um vídeo que ainda está sendo baixado. */
const MARGEM_DO_PARCIAL = 60 * 60_000;
let proximaLimpeza = 0;

/**
 * Apaga as imagens e os vídeos que nada mais usa (no máximo uma vez por minuto). "Usado" é todo
 * arquivo citado em qualquer lugar dos dados salvos: um módulo novo não precisa se registrar aqui.
 */
function limparArquivos(json: string) {
	const agora = Date.now();
	proximaLimpeza = agora + 60_000;
	const usados = new Set(json.match(/[0-9a-f]{8}-[0-9a-f-]{27}\.(?:png|jpg|gif|webp|mp4|mov|webm)/g));
	const limpar = (pasta: string, valido: RegExp) => {
		for (const nome of fs.readdirSync(pasta)) {
			const parcial = nome.endsWith(SUFIXO_PARCIAL);
			if (!parcial && (!valido.test(nome) || usados.has(nome))) continue;
			const arquivo = path.join(pasta, nome);
			if (agora - fs.statSync(arquivo).mtimeMs > (parcial ? MARGEM_DO_PARCIAL : MARGEM_DA_LIMPEZA)) fs.unlinkSync(arquivo);
		}
	};
	try {
		limpar(PASTA_IMAGENS, NOME_IMAGEM);
		limpar(PASTA_VIDEOS, NOME_VIDEO);
	} catch {
		/* fica para a próxima */
	}
}

/** Só para os testes: a próxima gravação já limpa os arquivos. */
export const _limparNaProxima = () => {
	proximaLimpeza = 0;
};
