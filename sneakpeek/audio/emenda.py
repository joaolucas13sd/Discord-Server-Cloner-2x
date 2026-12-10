# Troca o fim da narração: "Rei Dos Nitros. Link na bio." (vo_v1.mp3, a partir de 74,6 s) vira "Rei Dos Nitros. Aguarde para mais prévias." (fim_v2.mp3).
# Uso: cd audio && python3 emenda.py  ->  vo.mp3 e vo.words.json novos (o "Rei" continua caindo em 74,73 s)
import json, subprocess
CUT, AT, OFF = 74.6, 74.78, 0.053          # corte na pausa depois de "PS5"; o fim novo entra em AT, sem os 53 ms de silêncio do começo
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'vo_v1.mp3', '-i', 'fim_v2.mp3', '-filter_complex',
  f'[0:a]atrim=0:{CUT},afade=t=out:st={CUT - 0.02}:d=0.02,aresample=44100,apad=whole_dur={AT}[a];'
  f'[1:a]atrim=start={OFF},asetpts=PTS-STARTPTS,aresample=44100[b];[a][b]concat=n=2:v=0:a=1[o]',
  '-map', '[o]', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '192k', 'vo.mp3'], check=True)
W = [w for w in json.load(open('vo_v1.words.json')) if w['start'] < 74.7]
W += [{'w': w['w'], 'start': round(AT + w['start'] - OFF, 3), 'end': round(AT + w['end'] - OFF, 3)} for w in json.load(open('fim_v2.words.json'))]
json.dump(W, open('vo.words.json', 'w'), ensure_ascii=False, indent=0)
print(' '.join(f"{w['w']}@{w['start']}" for w in W[-8:]))
