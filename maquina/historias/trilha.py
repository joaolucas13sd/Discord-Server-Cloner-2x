# Trilha calma e original para as histórias animadas (gerada aqui, sem música de terceiros).
# Lo-fi a 80 BPM: piano elétrico, pad, baixo macio, vinil. Começa triste (acordes menores, sem bateria) e na "virada"
# (quando a Rei Dos Nitros chega) sobe um respiro e vira maior, com bateria leve.
# Uso: python3 maquina/historias/trilha.py <saida.wav> <duração s> <batida da virada> [bpm=80] [batida_desde_o_inicio=0|1]
# (1 = bateria leve já na parte triste, para o vídeo não perder ritmo: pedido do cliente nas histórias v2)
import subprocess, sys
import numpy as np
OUT, DUR, TURN = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
BPM = float(sys.argv[4]) if len(sys.argv) > 4 else 80.0
DRIVE = len(sys.argv) > 5 and sys.argv[5] == '1'
SR = 48000; BT = 60 / BPM; N = int((DUR + 2.5) * SR)
rng = np.random.default_rng(7)
mix = np.zeros((N, 2), np.float32)
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def add(sig, t, pan=0.0, g=1.0):
    s = int(t * SR); e = min(N, s + len(sig))
    if e <= s: return
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    mix[s:e, 0] += sig[:e - s] * g * l * 1.414; mix[s:e, 1] += sig[:e - s] * g * r * 1.414
def ep(m, dur=2.6, vel=1.0):          # piano elétrico: parciais com decaimento e leve trêmulo
    t = np.arange(int(dur * SR)) / SR; f = hz(m)
    env = np.minimum(1, t / 0.006) * np.exp(-t * 1.6)
    s = np.sin(2 * np.pi * f * t) + .28 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3) + .1 * np.sin(6 * np.pi * f * t) * np.exp(-t * 5)
    return (s * env * (1 + .06 * np.sin(2 * np.pi * 4.8 * t)) * .11 * vel).astype(np.float32)
def pad(ms, dur):
    t = np.arange(int(dur * SR)) / SR; env = np.minimum(1, t / .9) * np.minimum(1, (dur - t) / .9).clip(0)
    s = sum(np.sin(2 * np.pi * hz(m) * (1 + d) * t) for m in ms for d in (-.0025, .0025))
    return (s * env * .012).astype(np.float32)
def bass(m, dur):
    t = np.arange(int(dur * SR)) / SR; env = np.minimum(1, t / .01) * np.exp(-t * 1.2)
    return ((np.sin(2 * np.pi * hz(m) * t) + .25 * np.sin(4 * np.pi * hz(m) * t)) * env * .16).astype(np.float32)
def kick():
    t = np.arange(int(.35 * SR)) / SR; f = 45 + 75 * np.exp(-t * 30)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * .35).astype(np.float32)
def noise_hit(dur, decay, lo, hi, g):
    n = rng.standard_normal(int(dur * SR)); F = np.fft.rfft(n); fr = np.fft.rfftfreq(len(n), 1 / SR); F[(fr < lo) | (fr > hi)] = 0
    t = np.arange(len(n)) / SR; return (np.fft.irfft(F, len(n)) * np.exp(-t * decay) * g).astype(np.float32)
# progressões (notas MIDI do acorde, baixo): triste em Lá menor; feliz em Dó maior
SAD = [([57, 60, 64, 67], 45), ([53, 57, 60, 64], 41), ([50, 53, 57, 60], 38), ([52, 56, 59, 62], 40)]   # Am7 Fmaj7 Dm7 E7
HAPPY = [([60, 64, 67, 71], 48), ([55, 59, 62, 66], 43), ([57, 60, 64, 67], 45), ([53, 57, 60, 65], 41)]  # Cmaj7 Gmaj7 Am7 Fmaj7(add)
turn_t = TURN * BT
def bars(start, end, prog, happy):
    k, t = 0, start
    while t < end - .05:
        ch, b = prog[k % len(prog)]; L = min(4 * BT, end - t)
        for i, m in enumerate(ch): add(ep(m, vel=.9 if happy else .75), t + .012 * i, pan=-.3 + .2 * i)
        if L > 2 * BT: [add(ep(m, 1.6, .45), t + 2 * BT + .015 * i, pan=.3 - .2 * i) for i, m in enumerate(ch[1:])]
        add(pad(ch, L + .4), t, g=.9 if happy else 1.1)
        add(bass(b, 2 * BT), t); add(bass(b, 2 * BT), t + 2 * BT, g=.8 if happy else .6)
        for q in range(int(round(L / BT))):
            tb = t + q * BT
            if happy:
                if q % 2 == 0: add(kick(), tb, g=.9)
                else: add(noise_hit(.18, 22, 1200, 6000, .05), tb, pan=.1)
                add(noise_hit(.05, 70, 6000, 14000, .02), tb + BT / 2, pan=.3)
            elif DRIVE:
                if q % 2 == 0: add(kick(), tb, g=.6)
                add(noise_hit(.04, 80, 6000, 14000, .012), tb + BT / 2, pan=-.3)
            elif q == 0: add(kick(), tb, g=.5)
        t += 4 * BT; k += 1
bars(0, turn_t, SAD, False)
# respiro antes da virada: ruído que sobe (crescendo) e um sino suave na batida da virada
sw = noise_hit(1.6, 0, 800, 9000, .05)[::-1] * np.linspace(0, 1, int(1.6 * SR)) ** 2; add(sw.astype(np.float32), turn_t - 1.6)
for i, m in enumerate([84, 88, 91]): add(ep(m, 2.4, .5), turn_t + .05 * i, pan=-.4 + .4 * i)
bars(turn_t, DUR, HAPPY, True)
# acorde final que soa até o fim + vinil
for i, m in enumerate([60, 64, 67, 72]): add(ep(m, 3.0, .8), DUR - 1.8 + .02 * i)
crack = np.zeros(N, np.float32); idx = rng.integers(0, N, int(DUR * 9)); crack[idx] = rng.uniform(-.25, .25, len(idx))
mix[:, 0] += crack * .05 + rng.standard_normal(N).astype(np.float32) * .0015; mix[:, 1] += np.roll(crack, 37) * .05 + rng.standard_normal(N).astype(np.float32) * .0015
mix = mix[:int(DUR * SR)]
mix.astype(np.float32).tofile(OUT + '.f32')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', OUT + '.f32', '-af',
  'aecho=0.8:0.6:70|140:0.22|0.12,lowpass=f=7000,afade=t=in:d=0.6,afade=t=out:st=%.2f:d=1.2,volume=2' % (DUR - 1.2), '-c:a', 'pcm_s16le', OUT], check=True)
import os; os.remove(OUT + '.f32'); print(OUT, '%.1f s, virada em %.2f s' % (DUR, turn_t))
