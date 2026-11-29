# Baixa o catálogo REAL da loja pela API v2 da Ereemby (a chave é injetada pelo proxy do ambiente; o header aqui é só um marcador).
# Uso: python3 maquina/catalogo.py  ->  maquina/catalogo.json (nome, preço, preço "de", link, imagens, variantes, vendidos)
import json, subprocess, os
API = 'https://api.ereemby.app/api/v2'
def get(path):
    r = subprocess.run(['curl', '-s', '--max-time', '30', '-H', 'x-api-key: proxy', API + path], capture_output=True, text=True).stdout
    return json.loads(r)
items, cur = [], None
while True:
    d = get('/products' + ('?cursor=' + cur if cur else ''))
    items += d.get('items', [])
    cur = d.get('next_cursor')
    if not cur or not d.get('items'): break
cats = {c['id']: c.get('name') for c in get('/categories').get('items', [])} if True else {}
out = []
for p in items:
    if not p.get('active') or 'teste' in p['name'].lower(): continue
    v = get('/products/%s/variants' % p['id']).get('items', []) if p.get('has_variants') else []
    out.append({'id': p['id'], 'nome': p['name'], 'categoria': cats.get(p.get('category_id')), 'preco': p['unit_amount'] / 100,
                'preco_de': (p['compare_at_amount'] or 0) / 100 or None, 'url': p['url'], 'imagens': p.get('images'), 'vendidos': p.get('sold_count'),
                'variantes': [{'nome': x.get('name'), 'preco': (x.get('unit_amount') or 0) / 100, 'preco_de': (x.get('compare_at_amount') or 0) / 100 or None} for x in v]})
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'catalogo.json'), 'w'), ensure_ascii=False, indent=1)
for o in out: print('%-40s %-22s R$ %7.2f  variantes %d  vendidos %s' % (o['nome'][:40], (o['categoria'] or '')[:22], o['preco'], len(o['variantes']), o['vendidos']))
