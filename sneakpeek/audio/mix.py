# Som da sneak peek: narração (vo.mp3) a partir de LEAD; um funk por parte (funk1..4, mesmo andamento de 129 BPM), trocando no número de cada parte,
# com um respiro seco antes da troca; a música abaixa 10 dB sob a voz; efeitos nos golpes. Uso: cd audio && python3 mix.py -> mix.wav (-14 LUFS)
import json, math, re, subprocess
import numpy as np
SR, DUR, LEAD, TARGET = 48000, 78.9, 0.3, -14.0
MUS = '../../preview/audio/v2/'; SFX = '../../comofunciona/audio/'
V = lambda t: round(30 * (t + LEAD)) / 30          # segundo do filme em que a voz diz o segundo t do arquivo
PARTS = [4.46, 23.48, 39.32, 55.56]; ENTER = [6.42, 25.98, 41.62, 58.18]; END = V(74.74) - 1 / 30; PILL = V(76.267)
CUTS = [11.86, 18.84, 21.0, 28.06, 36.46, 43.34, 45.04, 47.0, 48.26, 49.72, 52.52, 54.38, 64.14, 65.48, 66.66, 68.26]
EMO = [7.42, 11.86, 12.74, 13.90, 15.52, 32.24, 34.96, 38.02, 41.62, 46.12, 51.42, 52.52, 59.56, 61.50, 63.32, 64.70, 68.84, 70.94, 72.54, 73.56]
# trechos de música: (arquivo, início no filme, fim no filme)
SEG = [('funk1.mp3', 0.0, V(PARTS[1])), ('funk2.mp3', V(PARTS[1]), V(PARTS[2])), ('funk3.mp3', V(PARTS[2]), V(PARTS[3])), ('funk4.mp3', V(PARTS[3]), DUR)]
# efeitos: (arquivo, segundo do filme, ganho dB, pan, filtro, ataque)
EV = [('whoosh.mp3', 0.05, -10, 0, 'atempo=0.8', 0), ('glitch.mp3', V(1.28), -9, 0, 'atrim=0:0.3,afade=t=out:st=0.22:d=0.08', 0)]
EV += [('tap.mp3', (round(30 * (3.34 + LEAD)) + 3 * i) / 30, -8, -.6 + .4 * i, '', .01) for i in range(4)]
for k, t in enumerate(PARTS):
    EV += [('whoosh.mp3', V(t) - 0.42, -7, 0, 'areverse,atempo=1.6', 0), ('slam.mp3', V(t), -4, 0, '', .055)]
    if k: EV += [('whoosh.mp3', V(t), -9, -.5, 'atempo=1.2', .055)]
EV += [('whoosh.mp3', V(t), -8, .3, 'atempo=0.95', .055) for t in ENTER]
EV += [('whoosh.mp3', V(t), -14, (.3 if i % 2 else -.3), 'atempo=1.3', .055) for i, t in enumerate(CUTS)]
EV += [('pop.mp3', V(t), -9, (.4 if i % 2 else -.4), '', .015) for i, t in enumerate(EMO)]
EV += [('kaching.mp3', V(10.40), -8, .2, 'atrim=0:0.6,afade=t=out:st=0.5:d=0.1', .025), ('kaching.mp3', V(30.72), -8, .2, 'atrim=0:0.6,afade=t=out:st=0.5:d=0.1', .025),
       ('coin', V(59.56), -8, 0, '', .02), ('sparkle.mp3', V(68.84), -9, .3, '', .02), ('ticks.mp3', V(46.12), -12, 0, 'atrim=0:0.9,afade=t=out:st=0.7:d=0.2', 0)]
EV += [('whoosh.mp3', END - 0.4, -6, 0, 'areverse,atempo=1.7', 0), ('impact_logo.mp3', END, -1, 0, '', .165), ('pop.mp3', PILL, -7, 0, '', .015)]
def load(p, af=None, mono=True):
    a = ['ffmpeg', '-v', 'error', '-i', p] + (['-af', af] if af else []) + ['-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    y = np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32)
    return y if mono else y.reshape(-1, 2)
N = int(DUR * SR); music = np.zeros((N, 2), np.float32)
for i, (f, a, b) in enumerate(SEG):
    beats = json.load(open(MUS + f.replace('.mp3', '.beats.json')))['beats']
    off = beats[0]                                              # a primeira batida do trecho cai no golpe do número
    y = load(MUS + f, 'atrim=start=%.4f,asetpts=PTS-STARTPTS' % off, mono=False)
    st, n = int(a * SR), int((b - a) * SR); y = y[:n]
    g = np.ones(len(y), np.float32)
    if i < len(SEG) - 1:                                       # respiro: a música corta 0,35 s antes da próxima parte
        k = int(0.35 * SR); g[-k:] = 0; g[-k - int(.04 * SR):-k] = np.linspace(1, 0, int(.04 * SR))
    else:
        e = int((END - a) * SR); g[e:] = 0.0                    # o funk para seco no logo; só o impacto e a voz
        g[e - int(.3 * SR):e] = np.linspace(1, 0, int(.3 * SR))
    music[st:st + len(y)] += y * g[:, None]
vo = np.zeros(N, np.float32); v = load('vo.mp3'); s = int(LEAD * SR); vo[s:s + len(v)] = v[:N - s]
w = int(.05 * SR); e = np.sqrt(np.convolve(vo ** 2, np.ones(w) / w, 'same')); act = (e > 10 ** (-40 / 20)).astype(np.float32)
k = int(.25 * SR); act = np.clip(np.convolve(act, np.ones(k) / k, 'same') * 3, 0, 1); env = 1 - (1 - 10 ** (-10 / 20)) * act
sfx = np.zeros((N, 2), np.float32)
for f, tt, g, p, x, on in EV:
    y = load(SFX + f if f != 'coin' else MUS + 'coinland.mp3', x or None) * 10 ** (g / 20); st = int(max(0, tt - on) * SR); n = min(len(y), N - st)
    gl, gr = math.cos((p + 1) * math.pi / 4) * 1.414, math.sin((p + 1) * math.pi / 4) * 1.414
    sfx[st:st + n, 0] += y[:n] * gl; sfx[st:st + n, 1] += y[:n] * gr
mix = music * env[:, None] * 0.6 + vo[:, None] * 10 ** (2 / 20) + sfx
mix.astype(np.float32).tofile('mix.f32')
def run(g):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', 'mix.f32', '-af', 'volume=%.2fdB,alimiter=limit=0.66:attack=2:release=60:level=disabled' % g, '-c:a', 'pcm_s24le', 'mix.wav'], check=True)
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', 'mix.wav', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; r = r[r.rfind('Summary'):]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', r).group(1)), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', r).group(1))
g = 0.0
for _ in range(4):
    I, P = run(g)
    if abs(I - TARGET) < 0.2: break
    g += TARGET - I
import os; os.remove('mix.f32'); print('mix.wav: %.1f LUFS, pico real %.1f dBFS, %d efeitos' % (I, P, len(EV)))
