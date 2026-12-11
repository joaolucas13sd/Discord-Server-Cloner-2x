import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { naPastaDeDados } from '../armazenamento';
import { desenharBoneco } from '../util/boneco';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { GravadorJpeg } from '../util/jpeg';
import { lerPngReduzido } from '../util/png';
import { Tela, elipse, encaixarTexto, misturar, type Cor, type Pixels } from '../util/tela';
import { baixarImagem } from './cor-da-capa';
import type { CampoDaConta } from './descricao';
import type { Conta } from './itens';
import { legivel, lerFontes, moldura, type BannerGerado } from './vestiario-banner';

/**
 * As contas de Minecraft: a ficha com as informações que a loja escreveu na descrição e o cartão
 * com a skin do jogador em 3D (de frente, e de costas para mostrar a capa). A skin e a capa vêm do
 * perfil público do nick (a API da Mojang); os cartões ficam guardados no disco.
 */

/** Muda quando o desenho muda: os cartões guardados da versão anterior deixam de valer. */
const VERSAO = 1;
const PASTA = naPastaDeDados('minecraft');
const ARQUIVO_DE_PERFIS = path.join(PASTA, 'perfis.json');
const MAX_ARQUIVOS = 200;
const VALIDADE_DO_CARTAO = 7 * 24 * 60 * 60_000;
/** O perfil é conferido de novo depois disso; se a Mojang não responder, o guardado vale por uma semana. */
const PERFIL_NOVO = 6 * 60 * 60_000;
const PERFIL_VELHO = 7 * 24 * 60 * 60_000;
/** Nick que não existe: tenta de novo depois de uma hora. */
const SEM_PERFIL = 60 * 60_000;
const MAX_PERFIS = 500;
const TEMPO = 8_000;

// ---------- As informações da conta ----------

const normalizar = (t: string) =>
	t
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

const ROTULO_NICK = /^(nick|nickname|nick name|ign|username|user|usuario|nome de usuario|nome no jogo|jogador|player|nome do jogador)$/;
const ROTULO_CAPA = /^(capa|capa atual|capa equipada|capa ativa|cape)$/;
const ROTULO_CAPAS = /^(capas|capes|todas as capas|capas da conta|capas disponiveis)$/;
const SEM_CAPA = /^(nao|nenhuma?|sem( capa)?|0|n a|nada|no|none)$/;
/** Os nomes válidos no Minecraft: 3 a 16 letras, números ou _. */
const NICK_VALIDO = /^[A-Za-z0-9_]{3,16}$/;

export interface InfoDoMinecraft {
	nick: string | null;
	/** A capa equipada, como a loja escreveu. */
	capa: string | null;
	/** Todas as capas da conta, como a loja escreveu. */
	capas: string[];
	/** As informações para a ficha do post, na ordem da loja (as das capas vão no cartão). */
	campos: CampoDaConta[];
}

/** O nick, as capas e o resto das informações da conta. */
export function infoDoMinecraft(campos: CampoDaConta[]): InfoDoMinecraft {
	let nick: string | null = null;
	let capa: string | null = null;
	let capas: string[] = [];
	const ficha: CampoDaConta[] = [];
	for (const c of campos) {
		const r = normalizar(c.rotulo);
		if (ROTULO_CAPA.test(r) || ROTULO_CAPAS.test(r)) {
			const nomes = c.valor
				.split(/\s*[,;/|]\s*|\s+e\s+/)
				.map((x) => x.trim())
				.filter((x) => x && !SEM_CAPA.test(normalizar(x)));
			if (ROTULO_CAPA.test(r)) capa ??= nomes[0] ?? null;
			else if (!capas.length) capas = nomes;
			continue;
		}
		if (!nick && ROTULO_NICK.test(r) && NICK_VALIDO.test(c.valor.trim())) nick = c.valor.trim();
		ficha.push(c);
	}
	if (capa && !capas.some((x) => normalizar(x) === normalizar(capa!))) capas.unshift(capa);
	return { nick, capa: capa ?? capas[0] ?? null, capas, campos: ficha };
}

// ---------- O perfil público (Mojang) ----------

export interface PerfilMinecraft {
	/** O nick como a Mojang escreve (maiúsculas e minúsculas certas). */
	nome: string;
	/** Endereço da skin; null quando o jogador usa a skin padrão. */
	skin: string | null;
	fino: boolean;
	capa: string | null;
	em: number;
}

type Guardado = PerfilMinecraft | { semPerfil: true; em: number };
let perfis: Map<string, Guardado> | null = null;

function lerPerfis(): Map<string, Guardado> {
	if (perfis) return perfis;
	perfis = new Map();
	try {
		const lista = JSON.parse(fs.readFileSync(ARQUIVO_DE_PERFIS, 'utf8')) as [string, PerfilMinecraft][];
		for (const [nick, p] of lista) if (p && typeof p.nome === 'string' && typeof p.em === 'number') perfis.set(nick, p);
	} catch {
		// Primeira vez (ou arquivo estragado): começa vazio
	}
	return perfis;
}

function salvarPerfis() {
	const lista = [...lerPerfis()].filter((e): e is [string, PerfilMinecraft] => !('semPerfil' in e[1])).slice(-MAX_PERFIS);
	try {
		fs.mkdirSync(PASTA, { recursive: true });
		const temporario = `${ARQUIVO_DE_PERFIS}.${process.pid}.parte`;
		fs.writeFileSync(temporario, JSON.stringify(lista));
		fs.renameSync(temporario, ARQUIVO_DE_PERFIS);
	} catch {
		// Sem disco: fica só na memória
	}
}

/** Os endereços de textura vêm com http: troca por https (o mesmo servidor responde). */
const seguro = (url: unknown): string | null => (typeof url === 'string' && /^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/i.test(url) ? url.replace(/^http:/i, 'https:') : null);

async function pedirJson(url: string): Promise<unknown | null> {
	const r = await fetch(url, { signal: AbortSignal.timeout(TEMPO), headers: { accept: 'application/json' } });
	if (r.status === 204 || r.status === 404) return null;
	if (!r.ok) throw new Error(`a Mojang respondeu ${r.status}`);
	return r.json();
}

async function perguntarAMojang(nick: string): Promise<PerfilMinecraft | null> {
	const id = (await pedirJson(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(nick)}`)) as { id?: string; name?: string } | null;
	if (!id?.id || !/^[0-9a-f]{32}$/i.test(id.id)) return null;
	const sessao = (await pedirJson(`https://sessionserver.mojang.com/session/minecraft/profile/${id.id}`)) as { name?: string; properties?: { name: string; value: string }[] } | null;
	if (!sessao) return null;
	const valor = sessao.properties?.find((p) => p.name === 'textures')?.value;
	let texturas: { SKIN?: { url?: string; metadata?: { model?: string } }; CAPE?: { url?: string } } = {};
	if (valor) {
		try {
			texturas = JSON.parse(Buffer.from(valor, 'base64').toString('utf8')).textures ?? {};
		} catch {
			// Sem texturas: skin padrão
		}
	}
	return {
		nome: typeof sessao.name === 'string' && NICK_VALIDO.test(sessao.name) ? sessao.name : (id.name ?? nick),
		skin: seguro(texturas.SKIN?.url),
		fino: texturas.SKIN?.metadata?.model === 'slim',
		capa: seguro(texturas.CAPE?.url),
		em: Date.now(),
	};
}

/** Nicks em que a Mojang falhou há pouco: não pergunta de novo por um minuto (cada pergunta pode levar 16 segundos). */
const falhouEm = new Map<string, number>();
const ESPERA_DEPOIS_DE_FALHA = 60_000;
/** A mesma pergunta feita duas vezes ao mesmo tempo (o post e o botão Ver Capa) vai uma vez só. */
const perguntando = new Map<string, Promise<PerfilMinecraft | null>>();

/**
 * O perfil do nick: o guardado, se for recente; senão pergunta à Mojang (e, se ela não responder,
 * usa o guardado de até uma semana). null se o nick não existe ou não deu para saber.
 */
export async function perfilDoNick(nick: string): Promise<PerfilMinecraft | null> {
	const chave = nick.toLowerCase();
	const guardados = lerPerfis();
	const g = guardados.get(chave);
	if (g && 'semPerfil' in g && Date.now() - g.em < SEM_PERFIL) return null;
	if (g && !('semPerfil' in g) && Date.now() - g.em < PERFIL_NOVO) return g;
	const velho = () => (g && !('semPerfil' in g) && Date.now() - g.em < PERFIL_VELHO ? g : null);
	if (Date.now() - (falhouEm.get(chave) ?? 0) < ESPERA_DEPOIS_DE_FALHA) return velho();
	let pergunta = perguntando.get(chave);
	if (!pergunta) {
		pergunta = perguntarAMojang(nick).finally(() => perguntando.delete(chave));
		perguntando.set(chave, pergunta);
	}
	try {
		const p = await pergunta;
		falhouEm.delete(chave);
		guardados.delete(chave);
		guardados.set(chave, p ?? { semPerfil: true, em: Date.now() });
		// Os mais antigos saem (o Map guarda na ordem em que entraram)
		while (guardados.size > MAX_PERFIS) guardados.delete(guardados.keys().next().value!);
		if (p) salvarPerfis();
		return p;
	} catch {
		falhouEm.set(chave, Date.now());
		if (falhouEm.size > MAX_PERFIS) falhouEm.delete(falhouEm.keys().next().value!);
		return velho();
	}
}

/** Esquece os perfis e as falhas guardados na memória (o arquivo fica): a próxima pergunta lê o disco de novo. */
export function esquecerPerfis() {
	perfis = null;
	falhouEm.clear();
}

// ---------- O cartão ----------

export interface PedidoDoCartao {
	nick: string;
	capa: string | null;
	capas: string[];
	/** Código de identificação da conta. */
	codigo: string;
	/** A cor dos posts de contas (a moldura do cartão). */
	cor: number;
	/** De costas, para mostrar a capa (o botão Ver Capa). */
	costas: boolean;
}

export interface CartaoGerado extends BannerGerado {
	/** A conta tem capa (no perfil ou no que a loja escreveu): o post ganha o botão Ver Capa. */
	temCapa: boolean;
}

/** O pedido do cartão de uma conta de Minecraft; null se não for de Minecraft ou não tiver um nick válido. */
export function pedidoDoCartao(conta: Pick<Conta, 'jogo' | 'campos'>, codigo: string, cor: number, costas = false): PedidoDoCartao | null {
	if (conta.jogo !== 'minecraft') return null;
	const info = infoDoMinecraft(conta.campos);
	return info.nick ? { nick: info.nick, capa: info.capa, capas: info.capas, codigo, cor, costas } : null;
}

const corDoNumero = (n: number): Cor => [(n >> 16) & 255, (n >> 8) & 255, n & 255];

function chaveDoCartao(p: PedidoDoCartao, perfil: PerfilMinecraft): string {
	const dados = JSON.stringify([VERSAO, p.costas, perfil.nome, perfil.skin, perfil.fino, perfil.capa, p.capa, p.capas, p.codigo, p.cor]);
	return crypto.createHash('sha1').update(dados).digest('hex').slice(0, 24);
}

const nomeDoArquivo = (p: PedidoDoCartao, perfil: PerfilMinecraft) => `minecraft-${p.costas ? 'capa' : 'skin'}-${perfil.nome.toLowerCase()}.jpg`;
const temCapa = (p: PedidoDoCartao, perfil: PerfilMinecraft) => !!perfil.capa || !!p.capa || p.capas.length > 0;

/** Uma skin sem desenho (cinza, como um manequim), para quem usa a skin padrão ou quando ela não baixa. */
function skinNeutra(): Pixels {
	const data = new Uint8Array(64 * 64 * 4);
	for (let y = 0; y < 64; y++)
		for (let x = 0; x < 64; x++) {
			const i = (y * 64 + x) * 4;
			// Um pouco de textura (o cinza varia de leve), para as faces não ficarem chapadas
			const v = 150 + (((x * 7 + y * 13) % 5) - 2) * 3;
			data.set([v, v + 2, v + 6, 255], i);
		}
	return { width: 64, height: 64, data };
}

async function baixarTextura(url: string | null, largura: number, altura: number): Promise<Pixels | null> {
	if (!url) return null;
	try {
		const bytes = await baixarImagem(url, TEMPO);
		return bytes ? await lerPngReduzido(bytes, largura, altura) : null;
	} catch {
		return null;
	}
}

/** Apaga os cartões antigos (mais de uma semana, ou além dos 200 mais novos). No máximo uma vez por hora. */
let limpouEm = 0;
function limparAntigos() {
	if (Date.now() - limpouEm < 60 * 60_000) return;
	limpouEm = Date.now();
	try {
		const arquivos = fs
			.readdirSync(PASTA)
			.filter((n) => /^[0-9a-f]{24}\.jpg$/.test(n))
			.map((n) => ({ n, em: fs.statSync(path.join(PASTA, n)).mtimeMs }))
			.sort((a, b) => b.em - a.em);
		arquivos.forEach((a, k) => {
			if (k >= MAX_ARQUIVOS || Date.now() - a.em > VALIDADE_DO_CARTAO) fs.rmSync(path.join(PASTA, a.n), { force: true });
		});
	} catch {
		// Pasta sumiu ou sem permissão: tenta de novo na próxima
	}
}

const LARGURA = 600;
const ALTURA = 900;

async function gerarCartao(p: PedidoDoCartao, perfil: PerfilMinecraft, caminho: string) {
	const [skinBaixada, capa] = await Promise.all([baixarTextura(perfil.skin, 64, 64), baixarTextura(perfil.capa, 64, 32)]);
	const skin = skinBaixada && skinBaixada.width === 64 && (skinBaixada.height === 64 || skinBaixada.height === 32) ? skinBaixada : skinNeutra();
	const f = lerFontes();
	const cor = corDoNumero(p.cor);
	const clara = legivel(cor);
	const tela = new Tela(LARGURA, ALTURA, [11, 11, 14]);

	// Fundo: a cor da loja vindo do canto de cima, um brilho embaixo e uma faixa de luz na diagonal
	tela.retangulo(0, 0, LARGURA, ALTURA, { radial: [LARGURA * 0.25, ALTURA * 0.12, LARGURA * 0.95, ALTURA * 0.62], paradas: [[0, misturar(cor, [0, 0, 0], 0.35), 0.75], [1, cor, 0]] });
	tela.retangulo(0, 0, LARGURA, ALTURA, { radial: [LARGURA * 0.85, ALTURA * 0.98, LARGURA * 0.7, ALTURA * 0.4], paradas: [[0, cor, 0.22], [1, cor, 0]] });
	tela.preencher([[LARGURA * 0.62, 0, LARGURA * 0.62 + 120, 0, LARGURA * 0.62 + 120 - ALTURA * 0.7, ALTURA, LARGURA * 0.62 - ALTURA * 0.7, ALTURA]], [255, 255, 255], 0.035);
	tela.preencher([[LARGURA * 0.62 + 150, 0, LARGURA * 0.62 + 156, 0, LARGURA * 0.62 + 156 - ALTURA * 0.7, ALTURA, LARGURA * 0.62 + 150 - ALTURA * 0.7, ALTURA]], [255, 255, 255], 0.06);

	// A moldura na cor da loja, com um brilho em volta
	tela.preencher(moldura(16, 16, LARGURA - 32, ALTURA - 32, 30, 10), cor, 0.14);
	tela.preencher(moldura(22, 22, LARGURA - 44, ALTURA - 44, 26, 3), clara, 0.95);

	// Em cima: o jogo (e se é a capa) à esquerda, o código à direita
	tela.texto(f.rotulo, p.costas ? 'MINECRAFT · CAPA' : 'MINECRAFT', 52, 76, 17, [255, 255, 255], { alfa: 0.6, espaco: 2.4 });
	const codigo = encaixarTexto(f.nome, p.codigo.toUpperCase(), 250, 28, 18);
	tela.texto(f.nome, codigo.texto, LARGURA - 52, 80, codigo.tamanho, [255, 255, 255], { alinhar: 'direita', alfa: 0.94 });

	// O boneco, em pé num brilho da cor da loja, com a sombra embaixo
	const boneco = desenharBoneco(skin, { fino: perfil.fino, capa, costas: p.costas, escala: 16 });
	const chao = 700;
	const x = Math.round(LARGURA / 2 - boneco.pes.x);
	const y = Math.round(chao - boneco.pes.y);
	tela.preencher([elipse(LARGURA / 2, chao + 4, 190, 40)], { radial: [LARGURA / 2, chao + 4, 190, 40], paradas: [[0, clara, 0.32], [1, clara, 0]] });
	tela.preencher([elipse(LARGURA / 2, chao + 2, 120, 22)], { radial: [LARGURA / 2, chao + 2, 120, 22], paradas: [[0, [0, 0, 0], 0.6], [1, [0, 0, 0], 0]] });
	tela.imagem(boneco, x, y, boneco.width, boneco.height);

	// Embaixo: o nick e a capa
	tela.retangulo(70, 742, LARGURA - 140, 1, [255, 255, 255], 0.1);
	const nick = encaixarTexto(f.nome, perfil.nome, LARGURA - 140, 48, 26);
	tela.texto(f.nome, nick.texto, LARGURA / 2, 800, nick.tamanho, [255, 255, 255], { alinhar: 'centro' });
	const capas = p.costas ? (p.capas.length ? p.capas : p.capa ? [p.capa] : []) : p.capa ? [p.capa] : [];
	const legenda = capas.length ? `${p.costas && capas.length > 1 ? 'CAPAS' : 'CAPA'} · ${capas.join(', ').toUpperCase()}` : perfil.capa ? 'COM CAPA' : 'SEM CAPA';
	const linha = encaixarTexto(f.rotulo, legenda, LARGURA - 140, 19, 13, 2.2);
	tela.texto(f.rotulo, linha.texto, LARGURA / 2, 842, linha.tamanho, capas.length || perfil.capa ? clara : [255, 255, 255], {
		alinhar: 'centro',
		alfa: capas.length || perfil.capa ? 1 : 0.45,
		espaco: 2.2,
	});

	const jpg = new GravadorJpeg(LARGURA, ALTURA, 88);
	jpg.linhas(tela.dados, ALTURA);
	const arquivo = jpg.terminar();
	fs.mkdirSync(PASTA, { recursive: true });
	const temporario = `${caminho}.${process.pid}.parte`;
	fs.writeFileSync(temporario, arquivo);
	fs.renameSync(temporario, caminho);
	limparAntigos();
}

/** O cartão já está pronto no disco (sai na hora). */
export async function cartaoPronto(p: PedidoDoCartao): Promise<boolean> {
	const perfil = await perfilDoNick(p.nick);
	return !!perfil && fs.existsSync(path.join(PASTA, `${chaveDoCartao(p, perfil)}.jpg`));
}

/**
 * O cartão do jogador (gera, ou usa o que já está guardado), na mesma fila das imagens do
 * vestiário. null se o nick não existe, a Mojang não respondeu ou a fila está cheia.
 */
export async function cartaoMinecraft(p: PedidoDoCartao): Promise<CartaoGerado | null> {
	const perfil = await perfilDoNick(p.nick);
	if (!perfil) return null;
	const chave = chaveDoCartao(p, perfil);
	const caminho = path.join(PASTA, `${chave}.jpg`);
	const pronto: CartaoGerado = { caminho, nome: nomeDoArquivo(p, perfil), temCapa: temCapa(p, perfil) };
	if (fs.existsSync(caminho)) return pronto;
	return naFilaDeImagens(
		`minecraft:${chave}`,
		() => gerarCartao(p, perfil, caminho).then(() => pronto),
		(e) => console.warn(`Não consegui montar o cartão da skin (${p.nick}, ${p.codigo}):`, e instanceof Error ? e.message : e),
	);
}

/** O cartão de frente de uma conta (só nas de Minecraft com nick); null nas outras ou se não deu. */
export async function cartaoDaConta(conta: Pick<Conta, 'jogo' | 'campos'>, codigo: string, cor: number): Promise<CartaoGerado | null> {
	const pedido = pedidoDoCartao(conta, codigo, cor);
	if (!pedido) return null;
	try {
		return await cartaoMinecraft(pedido);
	} catch {
		return null;
	}
}

