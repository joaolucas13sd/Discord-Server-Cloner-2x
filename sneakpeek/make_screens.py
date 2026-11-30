# Tira as telas das gravações da atualização do site (29/11, 17:47–17:52) e prepara para o vídeo.
# Uso: python3 make_screens.py <pasta com as gravações>   ->  raw/*.png (quadro inteiro) e assets/scr/*.jpg (sem a barra do celular)
import glob, os, subprocess, sys
from PIL import Image, ImageFilter
U = sys.argv[1] if len(sys.argv) > 1 else '/root/.claude/uploads/41a5d34e-0c15-508a-ac4a-e4abc1ef8c99'
# nome: (gravação, segundo, topo do corte). O corte tira a barra de status (e a barra de endereço do navegador) e a barra de navegação do Android.
SHOTS = {
  'h1_hero': ('17-47-38-2372', 0.6, 60), 'h3_vistos': ('17-47-27-455', 3.6, 60), 'h4_cat': ('17-47-38-2372', 5.6, 60),
  'h6_emalta': ('17-47-38-2372', 19.6, 60), 'p1_video': ('17-48-52-142', 0.6, 60), 'p2_preco': ('17-48-52-142', 2.6, 60),
  'p4_compare': ('17-48-52-142', 8.6, 60), 's0_steam': ('17-49-30-340', 0.6, 60), 's1_leve3': ('17-49-30-340', 3.6, 60),
  's2_relampago': ('17-49-30-340', 6.6, 60), 's3_grid': ('17-49-30-340', 7.6, 60), 's4_requisitos': ('17-49-30-340', 22.6, 60),
  's5_naoachou': ('17-51-02-498', 1.6, 60), 's6_form': ('17-51-02-498', 4.6, 60), 'a1_indique': ('17-51-34-700', 6.6, 60),
  'a3_comovender': ('17-51-34-700', 10.6, 200), 'a4_onde': ('17-51-34-700', 13.6, 60), 'a5_comp': ('17-51-55-966', 4.6, 60),
  'a6_painel': ('17-51-55-966', 9.0, 60), 'a7_links': ('17-51-55-966', 11.6, 60),
}
BLUR = {'a7_links': [(155, 1248, 170, 52), (430, 1318, 245, 46)]}   # nome do link de afiliado (código pessoal)
# guia "Onde divulgar": as dicas de como divulgar ficam borradas (só o título aparece), a pedido da loja
BLUR['a4_onde'] = [(0, 290, 864, 1410)]
STRONG = {'a4_onde': 26}
BOTTOM = 1700
os.makedirs('raw', exist_ok=True); os.makedirs('assets/scr', exist_ok=True)
for name, (rec, t, top) in SHOTS.items():
    f = glob.glob(f'{U}/*Screenrecorder-2026-11-29-{rec}.mp4')[0]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', f, '-frames:v', '1', f'raw/{name}.png'], check=True)
    im = Image.open(f'raw/{name}.png').convert('RGB')
    for x, y, w, h in BLUR.get(name, []):
        box = (x, y, x + w, y + h); im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(STRONG.get(name, 14))), box)
    im.crop((0, top, 864, BOTTOM)).save(f'assets/scr/{name}.jpg', quality=90)
    print(name, top)
