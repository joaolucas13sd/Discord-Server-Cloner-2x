import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
	Agendamento,
	Anuncio,
	ConfigBoasVindas,
	ExclusaoAgendada,
	Modelo,
	Rascunho,
} from './tipos';

/**
 * Tudo fica em um arquivo JSON simples, em data/ (ou na pasta da variável DATA_DIR).
 * Assim rascunhos, modelos e configurações sobrevivem quando o bot reinicia.
 */
const PASTA = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const ARQUIVO = path.join(PASTA, 'dados.json');
const PASTA_IMAGENS = path.join(PASTA, 'imagens');
const NOME_IMAGEM = /^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/;
const PASTA_VIDEOS = path.join(PASTA, 'videos');
const NOME_VIDEO = /^[0-9a-f-]{36}\.(mp4|mov|webm)$/;
/** Sufixo dos vídeos que ainda estão sendo baixados. */
export const SUFIXO_PARCIAL = '.parte';

export const LIMITE_MODELOS = 25;
export const LIMITE_AGENDAMENTOS = 25;

interface Banco {
	rascunhos: Record<string, Rascunho>;
	/** Último anúncio enviado por cada pessoa (botão "Reaproveitar"). */
	enviados: Record<string, Rascunho>;
	modelos: Record<string, Modelo[]>;
	boasVindas: Record<string, ConfigBoasVindas>;
	exclusoes: ExclusaoAgendada[];
	/** Mensagens automáticas de todos os servidores. */
	agendamentos: Agendamento[];
}

let banco: Banco | undefined;

const vazio = (): Banco => ({
	rascunhos: {},
	enviados: {},
	modelos: {},
	boasVindas: {},
	exclusoes: [],
	agendamentos: [],
});

function db(): Banco {
	if (banco) return banco;
	fs.mkdirSync(PASTA_IMAGENS, { recursive: true });
	fs.mkdirSync(PASTA_VIDEOS, { recursive: true });
	try {
		banco = { ...vazio(), ...JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')) };
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
			const copia = `${ARQUIVO}.corrompido-${Date.now()}`;
			try {
				fs.renameSync(ARQUIVO, copia);
			} catch {
				/* ignora */
			}
			console.warn(`⚠️ Não consegui ler ${ARQUIVO}. Guardei uma cópia em ${copia} e comecei do zero.`);
		}
		banco = vazio();
	}
	return banco!;
}

function salvar() {
	const tmp = `${ARQUIVO}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(banco));
	fs.renameSync(tmp, ARQUIVO);
	limparArquivos();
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
	db().boasVindas[guildId] = config;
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

/** Apaga as imagens e vídeos que nenhum rascunho, modelo, anúncio enviado ou mensagem automática usa mais. */
function limparArquivos() {
	const d = db();
	const usados = new Set<string>();
	const marcar = (a: Anuncio | undefined) => {
		if (a?.imagem?.arquivo) usados.add(a.imagem.arquivo);
		if (a?.video?.arquivo) usados.add(a.video.arquivo);
	};
	Object.values(d.rascunhos).forEach(marcar);
	Object.values(d.enviados).forEach(marcar);
	Object.values(d.modelos).flat().forEach((m) => marcar(m.anuncio));
	d.agendamentos.forEach((a) => marcar(a.mensagem));

	const agora = Date.now();
	const limpar = (pasta: string, valido: RegExp) => {
		for (const nome of fs.readdirSync(pasta)) {
			const parcial = nome.endsWith(SUFIXO_PARCIAL);
			if (!parcial && (!valido.test(nome) || usados.has(nome))) continue;
			const arquivo = path.join(pasta, nome);
			try {
				// Margem para não apagar um arquivo que acabou de chegar (ou um vídeo que ainda está baixando)
				const margem = parcial ? 60 * 60_000 : 60_000;
				if (agora - fs.statSync(arquivo).mtimeMs > margem) fs.unlinkSync(arquivo);
			} catch {
				/* ignora */
			}
		}
	};
	limpar(PASTA_IMAGENS, NOME_IMAGEM);
	limpar(PASTA_VIDEOS, NOME_VIDEO);
}
