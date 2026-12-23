#!/usr/bin/env python3
"""
Gera assets/feedback/banner.gif: o banner "Mais um FEEDBACK" (assets/feedback/banner.png, sem nenhuma
mudança no desenho) com um brilho discreto que passa de vez em quando.

    python3 tools/arte-feedback/banner.py

Só é preciso rodar ao trocar o banner. Precisa do Pillow (não é uma dependência do bot).
"""
from pathlib import Path
from PIL import Image

PASTA = Path(__file__).resolve().parents[2] / 'assets' / 'feedback'
QUADROS, FAIXA, FORCA, INCLINACAO = 22, 95, 0.30, 0.45
PARADO, PASSO = 4500, 50  # ms

original = Image.open(PASTA / 'banner.png').convert('RGB')
largura, altura = original.size
# Uma paleta só, com as cores do banner e as do brilho: nada pisca entre um quadro e outro
branco = Image.new('RGB', original.size, 'white')


def quadro(k: int) -> Image.Image:
	meio = -FAIXA - altura * INCLINACAO + (largura + 2 * FAIXA + 2 * altura * INCLINACAO) * k / QUADROS
	mascara = Image.new('L', original.size)
	mascara.putdata([
		int(255 * FORCA * max(0.0, 1 - abs(x + y * INCLINACAO - altura * INCLINACAO / 2 - meio) / FAIXA) ** 1.5)
		for y in range(altura) for x in range(largura)
	])
	return Image.composite(branco, original, mascara)


quadros = [original] + [quadro(k) for k in range(1, QUADROS)]
amostra = Image.new('RGB', (largura, altura * 4))
for n, k in enumerate((0, 0, 7, 14)):
	amostra.paste(quadros[k], (0, altura * n))
paleta = amostra.quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
prontos = [q.quantize(palette=paleta, dither=Image.Dither.NONE) for q in quadros]
prontos[0].save(PASTA / 'banner.gif', save_all=True, append_images=prontos[1:], duration=[PARADO] + [PASSO] * (QUADROS - 1), loop=0, optimize=False, disposal=1)
print((PASTA / 'banner.gif').stat().st_size)
