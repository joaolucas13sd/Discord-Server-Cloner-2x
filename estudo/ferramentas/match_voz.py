import json, subprocess, os, numpy as np
sr=16000; N=400; HOP=160; NF=512
U='/root/.claude/uploads/41a5d34e-0c15-508a-ac4a-e4abc1ef8c99/'
REF={'H Hakuna':'44381f34-Screenrecorder-2026-11-28-01-20-26-270.mp4','1 CENDAP':'58453e83-Screenrecorder-2026-11-28-02-26-51-271.mp4','2 Voltz':'e44d6ea1-Screenrecorder-2026-11-28-02-27-39-480.mp4',
 '3 OpenManager':'3f0823b9-Screenrecorder-2026-11-28-02-28-28-366.mp4','4 Zei':'84345aeb-Screenrecorder-2026-11-28-02-29-13-93.mp4','5 Beaky':'41d85548-Screenrecorder-2026-11-28-02-29-58-447.mp4',
 '6 GesPat':'54d930af-Screenrecorder-2026-11-28-02-30-49-366.mp4','7 SeasonCloud':'bbad3de6-Screenrecorder-2026-11-28-02-31-34-985.mp4','8 bamboo':'facc0576-Screenrecorder-2026-11-28-02-32-53-984.mp4'}
def load(p):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout,np.float32)
def mel_fb(n=30, fmin=100, fmax=7600):
    m=lambda f: 2595*np.log10(1+f/700); im=lambda m_: 700*(10**(m_/2595)-1)
    pts=im(np.linspace(m(fmin),m(fmax),n+2)); bins=np.floor((NF+1)*pts/sr).astype(int); fb=np.zeros((n,NF//2+1))
    for i in range(n):
        a,b,c=bins[i],bins[i+1],bins[i+2]
        fb[i,a:b]=(np.arange(a,b)-a)/max(b-a,1); fb[i,b:c]=(c-np.arange(b,c))/max(c-b,1)
    return fb
FB=mel_fb(); D=np.cos(np.pi/30*np.outer(np.arange(1,16),np.arange(30)+.5))
def feats(x):
    win=np.hamming(N); F=[]; P=[]
    for i in range(0,len(x)-N,HOP):
        fr=x[i:i+N]
        e=np.sqrt(np.mean(fr**2))
        if e<3e-3: continue
        # voicing: normalized autocorr peak 80-400 Hz
        y=fr-fr.mean(); ac=np.fft.irfft(np.abs(np.fft.rfft(y,1024))**2)[:N]; ac/=ac[0]+1e-9
        pk=ac[40:200].max()
        if pk<0.55: continue
        s=np.abs(np.fft.rfft(fr*win,NF))**2
        mf=D@np.log(FB@s+1e-10); F.append(mf); P.append(sr/(40+np.argmax(ac[40:200])))
    F=np.array(F); return F, np.array(P)
def stats(F):
    F=F-F.mean(0,keepdims=True)*0  # keep absolute (timbre); compare mean+std
    return np.concatenate([F.mean(0), F.std(0)])
V=json.load(open('voices.json')); names={v['id']:v['name'] for v in V}
lib={}
for f in os.listdir('prev'):
    F,P=feats(load('prev/'+f))
    if len(F)>50: lib[f[:-4]]=(stats(F), np.median(P))
refs={}
for k,f in REF.items():
    F,P=feats(load(U+f)); refs[k]=(stats(F), np.median(P), len(F))
# standardize over library
M=np.array([v[0] for v in lib.values()]); mu=M.mean(0); sd=M.std(0)+1e-6
res={}
for k,(s,p,n) in refs.items():
    z=(s-mu)/sd; d=[]
    for vid,(ls,lp) in lib.items():
        zl=(ls-mu)/sd; d.append((float(np.linalg.norm((z-zl)[:15])*1.0+np.linalg.norm((z-zl)[15:])*0.5), vid, lp))
    d.sort(); res[k]=d[:6]
    print(f'{k:14s} (F0~{p:.0f} Hz, {n} quadros vozeados):', ' | '.join(f'{names[v][:24]} {dd:.1f} ({lp:.0f}Hz)' for dd,v,lp in d[:5]))
json.dump({k:[(dd,v,names[v]) for dd,v,lp in r] for k,r in res.items()}, open('match.json','w'), ensure_ascii=False, indent=1)

# ---- extra: rank of the Luan test VO and best male/female per reference ----
G={v['id']:(v.get('g') or '') for v in V}
fem=set(k for k in lib if names[k] in ('Amandinha','Giselli9999','Aline Mota profissional') or G.get(k)=='female' or 'Fernanda' in names[k] or 'Elena' in names[k] or 'Keren' in names[k] or 'Ana' in names[k] or 'Carla' in names[k] or 'Roberta' in names[k] or 'Raquel' in names[k] or 'Bia' in names[k] or 'Nina' in names[k] or 'Yasmin' in names[k] or 'Evelin' in names[k] or 'Livia' in names[k] or 'Malu' in names[k] or 'Christine' in names[k] or 'Jenifer' in names[k] or 'Marianne' in names[k] or 'Luana' in names[k] or 'Geni' in names[k] or 'Scheila' in names[k])
F,P=feats(load('/home/user/Discord-Server-Cloner-2x/comofunciona/narrado/audio/vo_luan.mp3')); luan=(stats(F)-mu)/sd
for k,(s,p,n) in refs.items():
    z=(s-mu)/sd
    dl=float(np.linalg.norm((z-luan)[:15])+0.5*np.linalg.norm((z-luan)[15:]))
    allv=sorted((float(np.linalg.norm((z-(ls-mu)/sd)[:15])+0.5*np.linalg.norm((z-(ls-mu)/sd)[15:])), vid) for vid,(ls,lp) in lib.items())
    bm=next((d,names[v]) for d,v in allv if v not in fem); bf=next((d,names[v]) for d,v in allv if v in fem)
    rank=1+sum(1 for d,v in allv if d<dl)
    print(f'{k:14s} teste Luan {dl:.1f} (posição {rank}/{len(allv)+1}) | melhor feminina {bf[1][:22]} {bf[0]:.1f} | melhor masculina {bm[1][:22]} {bm[0]:.1f}')
