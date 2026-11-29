# Gera a legenda palavra por palavra a partir da narração e embute no index.html do vídeo.
# Uso: python3 maquina/caps.py videos/<pasta>   (lê audio/vo.words.json de maquina/transcreve.py; junta "R" "$7" ",99" em "R$ 7,99")
import json, re, sys
d = sys.argv[1]; W = json.load(open(d + '/audio/vo.words.json')); out = []
for w in W:
    t = w['w']
    if out and (t.startswith('$') or t.startswith(',')): out[-1]['w'] += t; out[-1]['end'] = w['end']; continue
    out.append(dict(w))
for o in out: o['w'] = re.sub(r'R\s*\$\s*', 'R$ ', o['w'])
json.dump(out, open(d + '/audio/caps.json', 'w'), ensure_ascii=False)
p = d + '/index.html'; s = open(p).read()
s = re.sub(r'const CAPS = (/\*CAPS\*/)?\[.*?\];', 'const CAPS = ' + json.dumps([{'w': c['w'], 'start': c['start']} for c in out], ensure_ascii=False) + ';', s, count=1, flags=re.S)
open(p, 'w').write(s); print(len(out), 'palavras:', ' '.join(f"{c['w']}@{c['start']}" for c in out))
