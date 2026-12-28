import fs from 'node:fs';
import path from 'node:path';
import { AttachmentBuilder } from 'discord.js';
import { skinDa } from '../robux/skin';
import { baixarAvatar } from '../util/avatar';
import { naFilaDeImagens } from '../util/fila-de-imagens';
import { Fonte } from '../util/fonte';
import { lerPngReduzido } from '../util/png';
import { Tela, elipse, encaixarTexto, retanguloRedondo, type Cor, type Pixels } from '../util/tela';
import { FUSO_BRASILIA, partesNoFuso } from '../util/tempo';
import { explicarErro } from '../util/validacao';
import type { ContaDoRoblox } from './registro';

/** As imagens das entregas: a skin do Roblox, o registro do Pix da Raspadinha, o dos Robux enviados e o banner do Nitro com o cliente. */

export interface Imagem {
	nome: string;
	bytes: Buffer;
	/** É mesmo a imagem do cliente? `false`: a padrão da loja, ou o banner sem o avatar dele. */
	certa: boolean;
}
export const comoArquivo = (i: Imagem) => new AttachmentBuilder(i.bytes, { name: i.nome });

const daPasta = (...partes: string[]) => path.join(__dirname, '..', '..', 'assets', ...partes);
const falhou = (oQue: string) => (e: unknown) => console.warn(`Central de entregas: não desenhei ${oQue}: ${explicarErro(e)}`);

// ---------- A skin ----------

const PRAZO_DA_SKIN = 15_000;
const VALE_POR = 10 * 60_000;
const MAX_GUARDADAS = 12;
const guardadas = new Map<string, { ate: number; imagem: Imagem }>();
let padrao: Buffer | null = null;

/** A imagem da loja, para quando a skin não carregou. Ela nunca passa por skin do cliente: a mensagem diz isso. */
export const imagemPadrao = (): Imagem => ({ nome: 'rei-dos-nitros.jpg', bytes: (padrao ??= fs.readFileSync(daPasta('entregas', 'sem-skin.jpg'))), certa: false });

/** A skin de agora, pelo User ID. A mesma conta, em poucos minutos, não pergunta ao Roblox de novo. */
export async function skinDoCliente(conta: ContaDoRoblox | null | undefined, limite: AbortSignal = AbortSignal.timeout(PRAZO_DA_SKIN)): Promise<Imagem | null> {
	if (!conta || !(conta.id || conta.avatar || conta.rosto)) return null;
	const chave = conta.id ?? `${conta.avatar}|${conta.rosto}`;
	const ja = guardadas.get(chave);
	if (ja && ja.ate > Date.now()) return ja.imagem;
	guardadas.delete(chave);
	const skin = await skinDa({ userId: conta.id, avatar: conta.avatar, rosto: conta.rosto }, 'lado', limite);
	if (!skin) return null;
	const imagem = { nome: skin.nome, bytes: skin.bytes, certa: true };
	// Só o rosto: o personagem inteiro pode aparecer daqui a pouco
	if (skin.tipo === 'avatar') {
		if (guardadas.size >= MAX_GUARDADAS) guardadas.delete(guardadas.keys().next().value!);
		guardadas.set(chave, { ate: Date.now() + VALE_POR, imagem });
	}
	return imagem;
}

// ---------- O registro do Pix ----------

const fonte = (peso: 400 | 600 | 700) => Fonte.ler(daPasta('fontes', `inter-${peso}.woff`));
const PRETO: Cor = [26, 26, 28];
const CINZA: Cor = [110, 110, 116];
const RISCO: Cor = [226, 226, 230];
const VERDE: Cor = [0, 176, 80];
const BRANCO: Cor = [255, 255, 255];
const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const doisDigitos = (n: number) => String(n).padStart(2, '0');

export interface DadosDoPix {
	/** Como aparece: "R$ 20,00". */
	valor: string;
	em: number;
	/** A hora é a da transferência (quem pagou informou), e não a da entrega no site. */
	daTransacao: boolean;
	idDaTransacao: string | null;
	/** O nome de usuário no Discord, sem o @. */
	cliente: string | null;
}
const ESCONDIDO = 'CENSURADO';

type Secao = [string, [string, string, abaixo?: true][]];
/** Tudo o que está escrito nas seções. Os dados pessoais nunca chegam aqui: não há chave, documento nem nome civil para vazar. */
export function secoesDoPix(d: DadosDoPix): Secao[] {
	const { ano, mes, dia, hora, minuto } = partesNoFuso(d.em, FUSO_BRASILIA);
	const quando = d.daTransacao ? 'da transação' : 'da entrega';
	return [
		['Sobre a transação', [[`Data ${quando}`, `${DIAS[new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()]}, ${doisDigitos(dia)}/${doisDigitos(mes)}/${ano}`], ['Horário', `${doisDigitos(hora)}h${doisDigitos(minuto)}`], d.idDaTransacao ? ['ID da transação', d.idDaTransacao, true] : ['ID da transação', 'Não informado']]],
		['Quem recebeu', [['Nome', d.cliente ? `@${d.cliente}` : 'Discord não conectado'], ['CPF/CNPJ', ESCONDIDO], ['Instituição', 'CENSURADA'], ['Chave Pix', 'CENSURADA']]],
		['Quem pagou', [['Nome', ESCONDIDO], ['CPF/CNPJ', ESCONDIDO], ['Instituição', 'CENSURADA']]],
	];
}

/** Um ✓ com as pontas e o canto redondos. `g`: metade da grossura. */
function visto(t: Tela, pontos: readonly (readonly [number, number])[], g: number, cor: Cor) {
	for (let k = 0; k + 1 < pontos.length; k++) {
		const [[x0, y0], [x1, y1]] = [pontos[k], pontos[k + 1]];
		const n = Math.hypot(x1 - x0, y1 - y0);
		const [nx, ny] = [(-(y1 - y0) / n) * g, ((x1 - x0) / n) * g];
		t.preencher([[x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny]], cor);
	}
	for (const [x, y] of pontos) t.preencher([elipse(x, y, g)], cor);
}
const logoDaLoja = () => lerPngReduzido(fs.readFileSync(daPasta('entregas', 'logo.png')), 720, 240);

async function desenharPix(d: DadosDoPix): Promise<Buffer> {
	const [normal, meia] = [fonte(400), fonte(600)];
	const [W, M] = [900, 56];
	const secoes = secoesDoPix(d);
	const [LINHA, TITULO, ENTRE] = [72, 84, 70];
	const alturaDas = secoes.reduce((s, [, linhas]) => s + TITULO + linhas.reduce((t, l) => t + LINHA + (l[2] ? 44 : 0), 0), 0);
	const H = 640 + alturaDas + ENTRE * 2 * (secoes.length - 1) + 130;
	const t = new Tela(W, H, BRANCO);

	const logo = await logoDaLoja();
	if (logo) {
		const largura = 380;
		const altura = (largura * logo.height) / logo.width;
		t.imagem(logo, (W - largura) / 2, 48, largura, altura);
	}
	// O círculo verde e o ✓, com as pontas e o canto redondos
	const [cx, cy, r] = [W / 2, 290, 74];
	t.preencher([elipse(cx, cy, r)], VERDE);
	visto(t, [[cx - 30, cy + 4], [cx - 9, cy + 25], [cx + 31, cy - 20]], 3.4, BRANCO);
	t.texto(meia, 'PIX ENVIADO', W / 2, 440, 56, PRETO, { alinhar: 'centro' });
	const valor = encaixarTexto(meia, d.valor, W - M * 2, 56, 30);
	t.texto(meia, valor.texto, W / 2, 508, valor.tamanho, PRETO, { alinhar: 'centro' });

	let y = 640;
	secoes.forEach(([titulo, linhas], k) => {
		if (k) {
			y += ENTRE - 40;
			for (let x = M; x < W - M; x += 18) t.retangulo(x, Math.round(y), Math.min(11, W - M - x), 2, RISCO);
			y += ENTRE + 40;
		}
		t.texto(meia, titulo, M, y, 36, PRETO);
		y += TITULO - 6;
		for (const [nome, v, abaixo] of linhas) {
			const largura = t.texto(normal, nome, M, y, 31, CINZA);
			const cabe = encaixarTexto(meia, v, abaixo ? W - M * 2 : W - M * 2 - largura - 30, 31, 20);
			if (abaixo) t.texto(meia, cabe.texto, M, (y += 46), cabe.tamanho, PRETO);
			else t.texto(meia, cabe.texto, W - M, y, cabe.tamanho, PRETO, { alinhar: 'direita' });
			y += LINHA;
		}
	});
	t.texto(normal, 'Registro de entrega — Rei dos Nitros. Não é um comprovante bancário.', W / 2, H - 44, 23, CINZA, { alinhar: 'centro' });
	return t.jpeg(92);
}
export async function registroDoPix(d: DadosDoPix): Promise<Imagem | null> {
	const bytes = await naFilaDeImagens(`pix:${JSON.stringify(d)}`, () => desenharPix(d), falhou('o registro do Pix'));
	return bytes && { nome: 'registro-do-pix.jpg', bytes, certa: true };
}

// ---------- Os Robux enviados ----------

export interface DadosDoEnvio {
	/** Como aparece: "1.000 Robux". */
	robux: string;
	/** "@usuario" no Roblox. */
	conta: string | null;
}
const AZUL: Cor = [51, 95, 255];

/** O cartão é da loja, com a logo e o nome dela: não imita uma tela do Roblox. */
async function desenharEnvio(d: DadosDoEnvio): Promise<Buffer> {
	const [normal, meia] = [fonte(400), fonte(600)];
	const [W, H, M] = [1000, 620, 44];
	const t = new Tela(W, H, BRANCO);
	t.texto(meia, 'Robux enviados', M, 82, 38, PRETO);
	const logo = await logoDaLoja();
	if (logo) t.imagem(logo, W - M - 200, 30, 200, (200 * logo.height) / logo.width);

	const [cx, cy, r] = [W / 2, 218, 54];
	t.preencher([elipse(cx, cy, r)], PRETO);
	t.preencher([elipse(cx, cy, r - 6)], BRANCO);
	visto(t, [[cx - 20, cy + 2], [cx - 6, cy + 16], [cx + 21, cy - 14]], 3.6, PRETO);
	const valor = encaixarTexto(meia, `${d.robux} enviados`, W - M * 2, 52, 30);
	t.texto(meia, valor.texto, cx, 354, valor.tamanho, PRETO, { alinhar: 'centro' });
	const para = d.conta && encaixarTexto(normal, `para ${desenhavel(normal, d.conta)}`, W - M * 2, 32, 20);
	if (para) t.texto(normal, para.texto, cx, 406, para.tamanho, CINZA, { alinhar: 'centro' });

	t.preencher([retanguloRedondo(M, 450, W - M * 2, 88, 20)], AZUL);
	t.texto(meia, 'Entregue', cx, 506, 36, BRANCO, { alinhar: 'centro' });
	t.texto(normal, 'Registro de entrega — Rei dos Nitros', cx, H - 32, 23, CINZA, { alinhar: 'centro' });
	return t.png();
}
export async function registroDosRobux(d: DadosDoEnvio): Promise<Imagem | null> {
	const bytes = await naFilaDeImagens(`robux:${JSON.stringify(d)}`, () => desenharEnvio(d), falhou('os Robux enviados'));
	return bytes && { nome: 'robux-enviados.png', bytes, certa: true };
}

// ---------- O banner do Nitro ----------

/** Só o que a fonte sabe desenhar: um emoji no nome viraria um quadrado. */
const desenhavel = (f: Fonte, t: string) => [...t.normalize('NFC')].filter((c) => c === ' ' || f.letrasQueTem(c)).join('').trim();

/** O avatar e o nome ficam entre o topo e a caixa "NITRO ACTIVATED". */
const FAIXA = { meio: 433, avatar: 94, vao: 20, maior: 44, menor: 24, largura: 880 };

async function desenharNitro(nome: string | null, avatar: Pixels | null): Promise<Buffer> {
	const fundo = await lerPngReduzido(fs.readFileSync(daPasta('entregas', 'nitro.png')), 1104, 1076);
	if (!fundo) throw new Error('o banner do Nitro não abriu');
	const t = new Tela(fundo.width, fundo.height, fundo);
	const f = fonte(700);
	const escrito = nome && desenhavel(f, nome);
	const lado = avatar ? FAIXA.avatar : 0;
	const vao = avatar && escrito ? FAIXA.vao : 0;
	const n = escrito ? encaixarTexto(f, escrito, FAIXA.largura - lado - vao, FAIXA.maior, FAIXA.menor) : null;
	let x = (fundo.width - (lado + vao + (n ? f.medir(n.texto, n.tamanho) : 0))) / 2;
	if (avatar) {
		const r = lado / 2;
		const camada = new Tela(lado, lado, [54, 57, 62]);
		camada.imagem(avatar, 0, 0, lado, lado);
		const [ex, ey] = [Math.round(x), Math.round(FAIXA.meio - r)];
		t.preencher([elipse(ex + r, ey + r, r + 5)], { linear: [ex, ey, ex + lado, ey + lado], paradas: [[0, [176, 116, 236]], [1, [226, 142, 176]]] });
		t.preencher([elipse(ex + r, ey + r, r)], { camada, x: ex, y: ey });
		x = ex + lado + vao;
	}
	if (n) t.texto(f, n.texto, x, FAIXA.meio + n.tamanho * 0.36, n.tamanho, BRANCO);
	return t.jpeg(93);
}

/** Sem Discord conectado (ou sem o avatar), o banner sai só com o nome, ou como ele é. */
export async function bannerDoNitro(cliente: { nome: string | null; avatar: string | null }): Promise<Imagem | null> {
	const avatar = await baixarAvatar(cliente.avatar, 192);
	const bytes = await naFilaDeImagens(`nitro:${cliente.nome}:${cliente.avatar}:${!!avatar}`, () => desenharNitro(cliente.nome, avatar), falhou('o banner do Nitro'));
	return bytes && { nome: 'nitro.jpg', bytes, certa: !cliente.avatar || !!avatar };
}
