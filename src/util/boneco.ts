import type { Pixels } from './tela';

/**
 * O boneco do Minecraft em 3D, de três quartos, montado com a skin do jogador (a de 64 × 64 ou a
 * antiga, de 64 × 32) e, se tiver, a capa. Cada face das caixas (cabeça, corpo, braços, pernas e a
 * segunda camada por cima delas) é pintada pixel a pixel com profundidade, no dobro do tamanho, e
 * depois reduzida pela metade (as bordas ficam suaves). Tudo em JavaScript, sem bibliotecas.
 */

type V3 = readonly [number, number, number];

interface Face {
	/** O canto da face onde fica o pixel (0, 0) da área da textura, e os lados U (largura) e V (altura). */
	o: V3;
	u: V3;
	v: V3;
	normal: V3;
	textura: Pixels;
	/** A área da textura, em pixels da própria textura. */
	tx: number;
	ty: number;
	tw: number;
	th: number;
	/** Segunda camada: os pixels transparentes não aparecem. */
	camada: boolean;
	espelhada: boolean;
}

export interface OpcoesDoBoneco {
	/** Braços finos (o modelo "slim", da Alex). */
	fino?: boolean;
	/** A textura da capa (64 × 32 ou maior). */
	capa?: Pixels | null;
	/** De costas (para mostrar a capa). */
	costas?: boolean;
	/** Pixels da imagem por pixel da skin. */
	escala: number;
}

export interface Boneco extends Pixels {
	/** Onde ficam os pés na imagem (para a sombra no chão). */
	pes: { x: number; y: number };
}

const soma = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const menos = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** A skin antiga (64 × 32) com a camada do chapéu toda opaca: o jogo ignora essa camada. */
function chapeuOpaco(skin: Pixels, k: number): boolean {
	for (let y = 0; y < 16 * k; y++)
		for (let x = 32 * k; x < 64 * k; x++) {
			// Só as partes do chapéu que têm desenho (os cantos da área ficam de fora)
			if (y < 8 * k && (x < 40 * k || x >= 56 * k)) continue;
			if (skin.data[(y * skin.width + x) * 4 + 3] < 128) return false;
		}
	return true;
}

/**
 * As seis faces de uma caixa, com a área de cada uma na textura (o mesmo desenho das skins do
 * Minecraft: a partir de (u, v), a fileira de cima tem o topo e a base e a de baixo tem os lados,
 * a frente e as costas). `girar`: para a capa, que fica inclinada.
 */
function caixa(
	faces: Face[],
	textura: Pixels,
	[x0, y0, z0]: V3,
	[w, h, d]: V3,
	[u, v]: readonly [number, number],
	opcoes: { camada?: boolean; inflar?: number; espelhada?: boolean; capa?: boolean; girar?: (p: V3) => V3 } = {},
) {
	const k = textura.width / 64;
	const e = opcoes.inflar ?? 0;
	const [X0, Y0, Z0] = [x0 - e, y0 - e, z0 - e];
	const [X1, Y1, Z1] = [x0 + w + e, y0 + h + e, z0 + d + e];
	const [W, H, D] = [X1 - X0, Y1 - Y0, Z1 - Z0];
	type Molde = [V3, V3, V3, V3, [number, number, number, number]];
	const frente: Molde = [[X0, Y1, Z1], [W, 0, 0], [0, -H, 0], [0, 0, 1], [u + d, v + d, w, h]];
	const costas: Molde = [[X1, Y1, Z0], [-W, 0, 0], [0, -H, 0], [0, 0, -1], [u + 2 * d + w, v + d, w, h]];
	const direita: Molde = [[X0, Y1, Z0], [0, 0, D], [0, -H, 0], [-1, 0, 0], [u, v + d, d, h]];
	const esquerda: Molde = [[X1, Y1, Z1], [0, 0, -D], [0, -H, 0], [1, 0, 0], [u + d + w, v + d, d, h]];
	const topo: Molde = [[X0, Y1, Z0], [W, 0, 0], [0, 0, D], [0, 1, 0], [u + d, v, w, d]];
	const base: Molde = [[X0, Y0, Z1], [W, 0, 0], [0, 0, -D], [0, -1, 0], [u + d + w, v, w, d]];
	// A capa fica virada para trás: o lado de fora (o desenho principal) é o que olha para longe do corpo
	if (opcoes.capa) [frente[4], costas[4]] = [costas[4], frente[4]];
	// Braço e perna esquerdos das skins antigas: o desenho do lado direito, espelhado
	if (opcoes.espelhada) [direita[4], esquerda[4]] = [esquerda[4], direita[4]];
	const girar = opcoes.girar ?? ((p: V3) => p);
	for (const [o, du, dv, n, [tx, ty, tw, th]] of [frente, costas, direita, esquerda, topo, base]) {
		const og = girar(o);
		faces.push({
			o: og,
			u: menos(girar(soma(o, du)), og),
			v: menos(girar(soma(o, dv)), og),
			normal: menos(girar(n), girar([0, 0, 0])),
			textura,
			tx: tx * k,
			ty: ty * k,
			tw: tw * k,
			th: th * k,
			camada: !!opcoes.camada,
			espelhada: !!opcoes.espelhada,
		});
	}
}

/** As faces do boneco inteiro (de pé, com os braços retos), em pixels da skin, com os pés em y = 0. */
function facesDoBoneco(skin: Pixels, fino: boolean, capa: Pixels | null | undefined): Face[] {
	const faces: Face[] = [];
	const k = skin.width / 64;
	const antiga = skin.height * 2 === skin.width;
	const b = fino ? 3 : 4;
	caixa(faces, skin, [-4, 24, -4], [8, 8, 8], [0, 0]);
	if (!antiga || !chapeuOpaco(skin, k)) caixa(faces, skin, [-4, 24, -4], [8, 8, 8], [32, 0], { camada: true, inflar: 0.5 });
	caixa(faces, skin, [-4, 12, -2], [8, 12, 4], [16, 16]);
	caixa(faces, skin, [-4 - b, 12, -2], [b, 12, 4], [40, 16]);
	caixa(faces, skin, [-4, 0, -2], [4, 12, 4], [0, 16]);
	if (antiga) {
		caixa(faces, skin, [4, 12, -2], [b, 12, 4], [40, 16], { espelhada: true });
		caixa(faces, skin, [0, 0, -2], [4, 12, 4], [0, 16], { espelhada: true });
	} else {
		caixa(faces, skin, [4, 12, -2], [b, 12, 4], [32, 48]);
		caixa(faces, skin, [0, 0, -2], [4, 12, 4], [16, 48]);
		// A segunda camada: jaqueta, mangas e calça
		caixa(faces, skin, [-4, 12, -2], [8, 12, 4], [16, 32], { camada: true, inflar: 0.25 });
		caixa(faces, skin, [-4 - b, 12, -2], [b, 12, 4], [40, 32], { camada: true, inflar: 0.25 });
		caixa(faces, skin, [4, 12, -2], [b, 12, 4], [48, 48], { camada: true, inflar: 0.25 });
		caixa(faces, skin, [-4, 0, -2], [4, 12, 4], [0, 32], { camada: true, inflar: 0.25 });
		caixa(faces, skin, [0, 0, -2], [4, 12, 4], [0, 48], { camada: true, inflar: 0.25 });
	}
	if (capa && capa.width >= 64 && capa.height * 2 >= capa.width) {
		// A capa pendurada nos ombros, um pouco afastada das costas embaixo (como quando o boneco anda)
		const a = (10 * Math.PI) / 180;
		const girar = ([x, y, z]: V3): V3 => {
			const ry = y - 24;
			const rz = z + 2;
			return [x, 24 + ry * Math.cos(a) - rz * Math.sin(a), -2 + ry * Math.sin(a) + rz * Math.cos(a)];
		};
		caixa(faces, capa, [-5, 8, -3], [10, 16, 1], [0, 0], { capa: true, girar, inflar: 0.01 });
	}
	return faces;
}

/** O boneco desenhado numa imagem transparente (RGBA), do tamanho certo para ele. */
export function desenharBoneco(skin: Pixels, opcoes: OpcoesDoBoneco): Boneco {
	const faces = facesDoBoneco(skin, !!opcoes.fino, opcoes.capa);
	// De três quartos: a frente e o lado direito do boneco (ou as costas e o lado esquerdo), olhando um pouco de cima
	const giro = ((opcoes.costas ? 205 : 28) * Math.PI) / 180;
	const inclinacao = (12 * Math.PI) / 180;
	const [cg, sg, ci, si] = [Math.cos(giro), Math.sin(giro), Math.cos(inclinacao), Math.sin(inclinacao)];
	const ver = (p: V3): V3 => {
		const x = p[0] * cg + p[2] * sg;
		const z = -p[0] * sg + p[2] * cg;
		return [x, p[1] * ci - z * si, p[1] * si + z * ci];
	};
	// A luz vem de cima, da esquerda e da frente (de quem olha)
	const luz: V3 = [-0.42, 0.62, 0.66];
	const tamanhoDaLuz = Math.hypot(...luz);

	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for (const f of faces)
		for (const p of [f.o, soma(f.o, f.u), soma(f.o, f.v), soma(soma(f.o, f.u), f.v)]) {
			const [x, y] = ver(p);
			minX = Math.min(minX, x);
			maxX = Math.max(maxX, x);
			minY = Math.min(minY, y);
			maxY = Math.max(maxY, y);
		}
	// No dobro do tamanho; depois a média de cada 2 × 2 dá as bordas suaves
	const s = opcoes.escala * 2;
	const margem = 4;
	const w2 = Math.ceil((maxX - minX) * s) + margem * 2;
	const h2 = Math.ceil((maxY - minY) * s) + margem * 2;
	const cor = new Uint8ClampedArray(w2 * h2 * 4);
	const profundidade = new Float32Array(w2 * h2).fill(-Infinity);
	const naTela = (p: V3) => {
		const [x, y, z] = ver(p);
		return [(x - minX) * s + margem, (maxY - y) * s + margem, z] as const;
	};

	for (const f of faces) {
		const n = ver(f.normal);
		if (n[2] <= 1e-6) continue; // de costas para quem olha
		const brilho = Math.min(1.08, 0.5 + 0.62 * Math.max(0, (n[0] * luz[0] + n[1] * luz[1] + n[2] * luz[2]) / tamanhoDaLuz));
		const [ax, ay, az] = naTela(f.o);
		const pu = naTela(soma(f.o, f.u));
		const pv = naTela(soma(f.o, f.v));
		const [bx, by, bz] = [pu[0] - ax, pu[1] - ay, pu[2] - az];
		const [cx, cy, cz] = [pv[0] - ax, pv[1] - ay, pv[2] - az];
		const det = bx * cy - by * cx;
		if (Math.abs(det) < 1e-9) continue;
		// Meio pixel de folga nas bordas: faces vizinhas se encontram sem fresta
		const folgaA = 0.5 / Math.max(1, Math.hypot(bx, by));
		const folgaB = 0.5 / Math.max(1, Math.hypot(cx, cy));
		const x0 = Math.max(0, Math.floor(Math.min(ax, ax + bx, ax + cx, ax + bx + cx)));
		const x1 = Math.min(w2 - 1, Math.ceil(Math.max(ax, ax + bx, ax + cx, ax + bx + cx)));
		const y0 = Math.max(0, Math.floor(Math.min(ay, ay + by, ay + cy, ay + by + cy)));
		const y1 = Math.min(h2 - 1, Math.ceil(Math.max(ay, ay + by, ay + cy, ay + by + cy)));
		const { textura, tx, ty, tw, th } = f;
		const largura = textura.width;
		const dados = textura.data;
		for (let py = y0; py <= y1; py++) {
			const dy = py + 0.5 - ay;
			for (let px = x0; px <= x1; px++) {
				const dx = px + 0.5 - ax;
				const a = (dx * cy - dy * cx) / det;
				if (a < -folgaA || a > 1 + folgaA) continue;
				const b = (bx * dy - by * dx) / det;
				if (b < -folgaB || b > 1 + folgaB) continue;
				const i = py * w2 + px;
				const z = az + a * bz + b * cz;
				if (z <= profundidade[i]) continue;
				let tu = Math.min(tw - 1, Math.max(0, Math.floor(a * tw)));
				if (f.espelhada) tu = tw - 1 - tu;
				const tv = Math.min(th - 1, Math.max(0, Math.floor(b * th)));
				const t = ((ty + tv) * largura + tx + tu) * 4;
				// A primeira camada é sempre opaca (como no jogo); a segunda some onde a skin é transparente
				if (f.camada && dados[t + 3] < 128) continue;
				profundidade[i] = z;
				cor[i * 4] = dados[t] * brilho;
				cor[i * 4 + 1] = dados[t + 1] * brilho;
				cor[i * 4 + 2] = dados[t + 2] * brilho;
				cor[i * 4 + 3] = 255;
			}
		}
	}

	// Metade do tamanho: a média de cada quadrado de 2 × 2 (só dos pixels pintados, para a cor não escurecer nas bordas)
	const w = w2 >> 1;
	const h = h2 >> 1;
	const data = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			let r = 0;
			let g = 0;
			let bl = 0;
			let pintados = 0;
			for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
				const i = ((y * 2 + oy) * w2 + x * 2 + ox) * 4;
				if (!cor[i + 3]) continue;
				r += cor[i];
				g += cor[i + 1];
				bl += cor[i + 2];
				pintados++;
			}
			if (!pintados) continue;
			const o = (y * w + x) * 4;
			data[o] = r / pintados;
			data[o + 1] = g / pintados;
			data[o + 2] = bl / pintados;
			data[o + 3] = (pintados * 255) / 4;
		}
	const [pesX, pesY] = naTela([0, 0, 0]);
	return { width: w, height: h, data, pes: { x: pesX / 2, y: pesY / 2 } };
}
