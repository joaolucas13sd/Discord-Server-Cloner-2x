# Som de vídeo SEM narração (o tempo vem da música): funk inteiro com a 1ª batida no quadro 0, efeitos nas batidas, -14 LUFS.
# Uso: python3 maquina/mix_batida.py videos/<pasta>   (lê videos/<pasta>/audio/som.json: {"dur", "musica", "fim", "ev": [[arquivo, batida, dB, pan, filtro, ataque], ...]})
import json, math, os, re, subprocess, sys
import numpy as np
D = sys.argv[1]; C = json.load(open(D + '/audio/som.json')); SR = 48000; R = os.path.dirname(os.path.abspath(__file__)) + '/..'
MUS = R + '/preview/audio/v2/'; SFX = R + '/comofunciona/audio/'
BEAT = 60 / C.get('bpm', 129.19921875); B = lambda n: round(30 * n * BEAT) / 30   # 'bpm' no som.json (histórias: 80)
N = int(C['dur'] * SR)
def load(p, af=None, mono=True):
    a = ['ffmpeg', '-v', 'error', '-i', p] + (['-af', af] if af else []) + ['-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    y = np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32)
    return y if mono else y.reshape(-1, 2)
local = D + '/audio/' + C['musica']                     # trilha própria na pasta do vídeo (ex.: trilha.wav das histórias) ou um dos funks
if os.path.exists(local): off, src = 0.0, local
else: off, src = json.load(open(MUS + C['musica'].replace('.mp3', '.beats.json')))['beats'][0], MUS + C['musica']
music = np.zeros((N, 2), np.float32); y = load(src, 'atrim=start=%.4f,asetpts=PTS-STARTPTS' % off, mono=False)[:N]; music[:len(y)] = y
f = int(B(C['fim']) * SR); n = N - f                       # no logo a música desce 6 dB e some no fim
g = np.ones(N, np.float32); g[f:] = np.linspace(.5, 0, n) if n > 0 else 1; music *= g[:, None]
sfx = np.zeros((N, 2), np.float32)
for fn, b, db, p, x, on in C['ev']:
    src = (MUS if fn in ('coinland.mp3', 'coinring.mp3', 'zap.mp3') else SFX) + fn
    yy = load(src, x or None) * 10 ** (db / 20); st = int(max(0, B(b) - on) * SR); k = min(len(yy), N - st)
    if k <= 0: continue
    gl, gr = math.cos((p + 1) * math.pi / 4) * 1.414, math.sin((p + 1) * math.pi / 4) * 1.414
    sfx[st:st + k, 0] += yy[:k] * gl; sfx[st:st + k, 1] += yy[:k] * gr
mix = music * C.get('musica_ganho', 0.8) + sfx * C.get('sfx_ganho', 1.0); out = D + '/audio/mix.wav'; mix.astype(np.float32).tofile(out + '.f32')
def run(gg):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', out + '.f32', '-af', 'volume=%.2fdB,alimiter=limit=0.66:attack=2:release=60:level=disabled' % gg, '-c:a', 'pcm_s24le', out], check=True)
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', out, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; r = r[r.rfind('Summary'):]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', r).group(1)), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', r).group(1))
gg = 0.0
for _ in range(4):
    I, P = run(gg)
    if abs(I + 14) < 0.2: break
    gg += -14 - I
os.remove(out + '.f32'); print('%s: %.1f LUFS, pico real %.1f dBFS, %d efeitos' % (out, I, P, len(C['ev'])))
