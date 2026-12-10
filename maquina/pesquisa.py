# Pesquisa de referências: recebe links de vídeos (TikTok funciona; YouTube bloqueia downloads vindos da nuvem),
# lê views, comentários, curtidas e duração com o yt-dlp, dá uma nota de potencial e baixa os melhores para ESTUDO.
# Uso: python3 maquina/pesquisa.py <saida_dir> <url> [url ...]   (ou um arquivo .txt com uma URL por linha)
# Nota = log10(views) + 1,5*log10(1+comentários) + 0,5*log10(1+curtidas) - penalidade se > 60 s (formato curto é o alvo).
import json, math, subprocess, sys, os
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
urls = []
for a in sys.argv[2:]:
    urls += [l.strip() for l in open(a) if l.strip().startswith('http')] if a.endswith('.txt') else [a]
rows = []
for u in dict.fromkeys(urls):
    r = subprocess.run(['yt-dlp', '-j', '--skip-download', '--no-warnings', u], capture_output=True, text=True, timeout=120)
    try: d = json.loads(r.stdout.strip().splitlines()[-1])
    except Exception: print('falhou:', u, (r.stderr or '')[-160:].strip()); continue
    v, c, l, dur = d.get('view_count') or 0, d.get('comment_count') or 0, d.get('like_count') or 0, d.get('duration') or 0
    nota = math.log10(1 + v) + 1.5 * math.log10(1 + c) + .5 * math.log10(1 + l) - (1 if dur > 60 else 0)
    rows.append(dict(url=u, id=d.get('id'), titulo=(d.get('title') or d.get('description') or '')[:120], canal=d.get('uploader'), views=v, comentarios=c, curtidas=l,
                     duracao=dur, data=d.get('upload_date'), nota=round(nota, 2)))
rows.sort(key=lambda x: -x['nota'])
json.dump(rows, open(os.path.join(out, 'ranking.json'), 'w'), ensure_ascii=False, indent=1)
for i, x in enumerate(rows): print('%2d  nota %5.2f  %9d views %6d coment  %3ds  %s' % (i + 1, x['nota'], x['views'], x['comentarios'], x['duracao'], x['titulo'][:60]))
N = int(os.environ.get('BAIXAR', '3'))
for x in rows[:N]:
    subprocess.run(['yt-dlp', '-q', '--no-warnings', '-o', os.path.join(out, 'ref_%s.%%(ext)s' % x['id']), x['url']], timeout=300)
print('baixados (só para estudo):', [f for f in os.listdir(out) if f.startswith('ref_')])
