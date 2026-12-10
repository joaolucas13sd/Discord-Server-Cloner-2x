# Folha de contato dos ícones sobre o fundo claro dos vídeos. Uso: python3 maquina/icones/folha.py
import glob, os
from PIL import Image, ImageDraw
D = os.path.dirname(os.path.abspath(__file__)); fs = sorted(glob.glob(D + '/png/*.png')); cols, T = 10, 180
c = Image.new('RGB', (cols * T, (len(fs) + cols - 1) // cols * (T + 22)), (246, 246, 248)); d = ImageDraw.Draw(c)
for i, f in enumerate(fs):
    im = Image.open(f).convert('RGBA'); im.thumbnail((T, T)); x, y = (i % cols) * T, (i // cols) * (T + 22)
    c.paste(im, (x, y), im); d.text((x + 6, y + T + 4), os.path.basename(f)[:-4], fill=(60, 60, 60))
c.save(D + '/folha.png'); print(len(fs), 'ícones; folha.png', c.size)
