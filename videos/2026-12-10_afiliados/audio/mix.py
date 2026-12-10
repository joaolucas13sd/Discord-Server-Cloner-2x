# Som do vídeo de afiliados: narração (vo.mp3) a partir de LEAD; funk 1 abaixando 10 dB sob a voz e parando seco no logo; efeitos nos golpes.
# Uso: cd audio && python3 mix.py -> mix.wav (-14 LUFS)
import json, math, re, subprocess
import numpy as np
SR, DUR, LEAD, TARGET = 48000, 19.8, 0.2, -14.0
MUS = '../../../preview/audio/v2/'; SFX = '../../../comofunciona/audio/'
V = lambda t: round(30 * (t + LEAD)) / 30
C1 = V(3.36); END = V(17.2) - 1 / 30
EV = [('pop.mp3', V(0.2) + 0.1 * i, -12, (-.5 if i % 2 else .5), '', .015) for i in range(0, 12, 3)]
EV += [('coinland.mp3', V(2.0), -8, 0, '', .02), ('whoosh.mp3', C1 - 0.05, -7, 0, 'atempo=1.1', .055), ('slam.mp3', V(5.04), -6, 0, '', .055),
       ('kaching.mp3', V(5.3), -9, .2, 'atrim=0:0.6,afade=t=out:st=0.5:d=0.1', .025), ('whoosh.mp3', V(7.2), -10, -.3, 'atempo=1.2', .055),
       ('tap.mp3', V(8.32), -7, -.3, '', .01), ('tap.mp3', V(9.64), -7, -.3, '', .01), ('tap.mp3', V(10.72), -8, .3, '', .01),
       ('whoosh.mp3', V(12.64), -8, .4, 'atempo=1.1', .055), ('pop.mp3', V(13.4), -9, -.4, '', .015), ('whoosh.mp3', V(14.84), -11, -.3, 'atempo=1.4', .055),
       ('ticks.mp3', V(14.9), -14, .2, 'atrim=0:1.1,afade=t=out:st=0.9:d=0.2', 0), ('pop.mp3', V(16.08), -7, .2, '', .015), ('sparkle.mp3', V(16.52), -9, .3, '', .02),
       ('whoosh.mp3', END - 0.4, -6, 0, 'areverse,atempo=1.7', 0), ('impact_logo.mp3', END, -2, 0, '', .165), ('pop.mp3', V(17.6), -8, 0, '', .015)]
def load(p, af=None, mono=True):
    a = ['ffmpeg', '-v', 'error', '-i', p] + (['-af', af] if af else []) + ['-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    y = np.frombuffer(subprocess.run(a, capture_output=True, check=True).stdout, np.float32)
    return y if mono else y.reshape(-1, 2)
N = int(DUR * SR); music = np.zeros((N, 2), np.float32)
off = json.load(open(MUS + 'funk1.beats.json'))['beats'][0]
y = load(MUS + 'funk1.mp3', 'atrim=start=%.4f,asetpts=PTS-STARTPTS' % off, mono=False)[:N]
g = np.ones(len(y), np.float32); e = int(END * SR); g[e:] = np.linspace(.55, 0, len(g) - e)   # no logo a música baixa e some até o fim
music[:len(y)] = y * g[:, None]
vo = np.zeros(N, np.float32); v = load('vo.mp3'); s = int(LEAD * SR); vo[s:s + len(v)] = v[:N - s]
w = int(.05 * SR); en = np.sqrt(np.convolve(vo ** 2, np.ones(w) / w, 'same')); act = (en > 10 ** (-40 / 20)).astype(np.float32)
k = int(.25 * SR); act = np.clip(np.convolve(act, np.ones(k) / k, 'same') * 3, 0, 1); env = 1 - (1 - 10 ** (-10 / 20)) * act
sfx = np.zeros((N, 2), np.float32)
for f, tt, gdb, p, x, on in EV:
    yy = load((MUS if f == 'coinland.mp3' else SFX) + f, x or None) * 10 ** (gdb / 20); st = int(max(0, tt - on) * SR); n = min(len(yy), N - st)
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
