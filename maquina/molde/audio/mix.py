# Som: narração (vo.mp3) a partir de LEAD, música abaixando sob a voz, efeitos nos golpes. Uso: cd audio && python3 mix.py -> mix.wav (-14 LUFS)
import math, re, subprocess, json
import numpy as np
SR, DUR, LEAD, TARGET = 48000, 20.3, 0.25, -14.0
MUSIC, MUSIC_START = '../../../preview/audio/v2/funk3.mp3', 7.2      # trecho do funk (versão 3) a partir do drop
SFX = '../../../comofunciona/audio/'
V = lambda t: round(30 * (t + LEAD)) / 30
# efeitos: (arquivo, segundo do filme, ganho dB, pan, filtro, ataque)
P_AT = [3.80, 7.04, 9.12, 11.42, 13.70]; P_PT = [5.64, 7.68, 10.18, 12.38, 14.92]; T_END = 17.26; T_BIO = 18.26
EV = [('glitch.mp3', V(1.08), -6, 0, 'atrim=0:0.3,afade=t=out:st=0.22:d=0.08', 0), ('whoosh.mp3', V(2.68), -7, 0, 'atempo=0.9', .055), ('whoosh.mp3', V(3.80), -9, 0, '', .055)]
EV += [('whoosh.mp3', V(t), -9, .4, 'atempo=1.1', .055) for t in P_AT[1:]]
EV += [('slam.mp3', V(t), -6, 0, '', .055) for t in P_PT] + [('kaching.mp3', V(P_PT[-1]), -6, .2, 'atrim=0:0.5,afade=t=out:st=0.4:d=0.1', .025)]
EV += [('whoosh.mp3', V(T_END) - 0.4, -6, 0, 'areverse,atempo=1.7', 0), ('impact_logo.mp3', V(T_END) - 1 / 30, 0, 0, '', .165), ('pop.mp3', V(T_BIO), -8, 0, '', .015)]
def load(p, af=None, mono=True):
    a = ['ffmpeg', '-v', 'error', '-i', p] + (['-af', af] if af else []) + ['-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    y = np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32)
    return y if mono else y.reshape(-1, 2)
N = int(DUR * SR); music = np.zeros((N, 2), np.float32)
m = load(MUSIC, 'atrim=start=%.3f,asetpts=PTS-STARTPTS,afade=t=out:st=%.2f:d=1.2' % (MUSIC_START, DUR - 1.4), mono=False)[:N]; music[:len(m)] = m
vo = np.zeros(N, np.float32); v = load('vo.mp3'); s = int(LEAD * SR); vo[s:s + len(v)] = v[:N - s]
w = int(.05 * SR); e = np.sqrt(np.convolve(vo ** 2, np.ones(w) / w, 'same')); act = (e > 10 ** (-40 / 20)).astype(np.float32)
k = int(.25 * SR); act = np.clip(np.convolve(act, np.ones(k) / k, 'same') * 3, 0, 1); env = 1 - (1 - 10 ** (-10 / 20)) * act
sfx = np.zeros((N, 2), np.float32)
for f, tt, g, p, x, on in EV:
    y = load(SFX + f, x or None) * 10 ** (g / 20); st = int(max(0, tt - on) * SR); n = min(len(y), N - st)
    gl, gr = math.cos((p + 1) * math.pi / 4) * 1.414, math.sin((p + 1) * math.pi / 4) * 1.414
    sfx[st:st + n, 0] += y[:n] * gl; sfx[st:st + n, 1] += y[:n] * gr
mix = music * env[:, None] * 0.7 + vo[:, None] * 10 ** (2 / 20) + sfx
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
