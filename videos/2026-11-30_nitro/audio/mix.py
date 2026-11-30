# Som do vídeo do Nitro: narração (vo.mp3) a partir de LEAD; funk 3 abaixando 10 dB sob a voz e parando seco no logo; efeitos nos golpes.
# Uso: cd audio && python3 mix.py -> mix.wav (-14 LUFS)
import json, math, re, subprocess
import numpy as np
SR, DUR, LEAD, TARGET = 48000, 14.3, 0.3, -14.0
MUS = '../../../preview/audio/v2/'; SFX = '../../../comofunciona/audio/'
V = lambda t: round(30 * (t + LEAD)) / 30
C1 = V(3.20) - 2 / 30; END = V(11.70) - 1 / 30
EV = [('tap.mp3', V(0.58), -6, 0, '', .01), ('glitch.mp3', V(2.30), -7, 0, 'atrim=0:0.3,afade=t=out:st=0.22:d=0.08', 0),
      ('whoosh.mp3', C1 - 0.05, -7, 0, 'atempo=1.1', .055), ('whoosh.mp3', V(4.24), -13, .3, 'atempo=1.3', .055),
      ('whoosh.mp3', V(5.32) - 0.42, -8, 0, 'areverse,atempo=1.6', 0), ('slam.mp3', V(5.32), -4, 0, '', .055),
      ('kaching.mp3', V(5.84), -7, .2, 'atrim=0:0.6,afade=t=out:st=0.5:d=0.1', .025), ('slam.mp3', V(7.64), -7, 0, '', .055),
      ('whoosh.mp3', V(9.12), -10, -.3, 'atempo=1.2', .055), ('pop.mp3', V(7.24), -9, -.4, '', .015), ('pop.mp3', V(9.24), -9, .4, '', .015),
      ('pop.mp3', V(10.90), -9, -.4, '', .015), ('whoosh.mp3', END - 0.4, -6, 0, 'areverse,atempo=1.7', 0), ('impact_logo.mp3', END, -1, 0, '', .165),
      ('pop.mp3', V(12.6), -7, 0, '', .015)]
def load(p, af=None, mono=True):
    a = ['ffmpeg', '-v', 'error', '-i', p] + (['-af', af] if af else []) + ['-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    y = np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32)
    return y if mono else y.reshape(-1, 2)
N = int(DUR * SR); music = np.zeros((N, 2), np.float32)
off = json.load(open(MUS + 'funk3.beats.json'))['beats'][0]
y = load(MUS + 'funk3.mp3', 'atrim=start=%.4f,asetpts=PTS-STARTPTS' % off, mono=False)[:N]
g = np.ones(len(y), np.float32); e = int(END * SR); g[e:] = 0; g[e - int(.3 * SR):e] = np.linspace(1, 0, int(.3 * SR))
k = int(.3 * SR); s0 = int((V(5.32) - .3) * SR); g[s0:s0 + k] *= 0.15          # respiro antes do preço
music[:len(y)] = y * g[:, None]
vo = np.zeros(N, np.float32); v = load('vo.mp3'); s = int(LEAD * SR); vo[s:s + len(v)] = v[:N - s]
w = int(.05 * SR); en = np.sqrt(np.convolve(vo ** 2, np.ones(w) / w, 'same')); act = (en > 10 ** (-40 / 20)).astype(np.float32)
k = int(.25 * SR); act = np.clip(np.convolve(act, np.ones(k) / k, 'same') * 3, 0, 1); env = 1 - (1 - 10 ** (-10 / 20)) * act
sfx = np.zeros((N, 2), np.float32)
for f, tt, gdb, p, x, on in EV:
    yy = load(SFX + f, x or None) * 10 ** (gdb / 20); st = int(max(0, tt - on) * SR); n = min(len(yy), N - st)
    gl, gr = math.cos((p + 1) * math.pi / 4) * 1.414, math.sin((p + 1) * math.pi / 4) * 1.414
    sfx[st:st + n, 0] += yy[:n] * gl; sfx[st:st + n, 1] += yy[:n] * gr
mix = music * env[:, None] * 0.6 + vo[:, None] * 10 ** (2 / 20) + sfx
mix.astype(np.float32).tofile('mix.f32')
def run(gg):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', 'mix.f32', '-af', 'volume=%.2fdB,alimiter=limit=0.66:attack=2:release=60:level=disabled' % gg, '-c:a', 'pcm_s24le', 'mix.wav'], check=True)
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', 'mix.wav', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; r = r[r.rfind('Summary'):]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', r).group(1)), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', r).group(1))
gg = 0.0
for _ in range(4):
    I, P = run(gg)
    if abs(I - TARGET) < 0.2: break
    gg += TARGET - I
import os; os.remove('mix.f32'); print('mix.wav: %.1f LUFS, pico real %.1f dBFS, %d efeitos' % (I, P, len(EV)))
