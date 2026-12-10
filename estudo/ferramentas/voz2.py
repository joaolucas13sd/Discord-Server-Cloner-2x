import json, os, numpy as np
ns={}; exec(open(os.path.join(os.path.dirname(__file__), 'match_voz.py')).read().split('V=json.load')[0], ns)
load, feats, stats = ns['load'], ns['feats'], ns['stats']
V=json.load(open('voices.json')); names={v['id']:v['name'] for v in V}; gen={v['id']:(v.get('g') or '') for v in V}
lib={}
for f in os.listdir('prev'):
    F,P=feats(load('prev/'+f))
    if len(F)>50: lib[f[:-4]]=(stats(F), np.median(P))
M=np.array([v[0] for v in lib.values()]); mu=M.mean(0); sd=M.std(0)+1e-6
L=[l.strip() for l in open('../est2/list.txt')]
out={}
for f in L:
    name=f.split('/')[-1][9:-4]; x=load(f); dur=len(x)/16000
    F,P=feats(x)
    vs=len(F)*0.01/dur   # fração do tempo com quadros vozeados (hop 10 ms)
    if len(F)<80: out[name]=dict(voz=round(vs,2)); print(f'{name:26s} vozeado {vs:.2f}  (quase sem voz)'); continue
    z=(stats(F)-mu)/sd
    d=sorted((float(np.linalg.norm((z-(ls-mu)/sd)[:15])+.5*np.linalg.norm((z-(ls-mu)/sd)[15:])),vid) for vid,(ls,lp) in lib.items())
    out[name]=dict(voz=round(vs,2), f0=round(float(np.median(P))), top=[(names[v],round(dd,1)) for dd,v in d[:3]])
    print(f'{name:26s} vozeado {vs:.2f}  F0 {np.median(P):.0f} Hz  ->', ' | '.join(f'{names[v][:22]} {dd:.1f}' for dd,v in d[:3]))
json.dump(out,open('../est2/voz.json','w'),ensure_ascii=False,indent=1)
