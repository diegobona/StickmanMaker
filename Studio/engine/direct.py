"""Paragraph -> sentence/timing alignment -> semantic retrieval -> motion plan.
No film identifiers, manual timing data, prompts, or per-project parameters."""
import re, json, math
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
ROOT=Path(__file__).resolve().parents[1]
keys,desc,terms=zip(*[s.split('\t') for s in (ROOT/'engine/catalog.tsv').read_text(encoding='utf8').strip().splitlines()])
terms=[set(s.split()) for s in terms]
def semantic(inputs):
    cfg=ort.SessionOptions()
    cfg.intra_op_num_threads=4
    ses=ort.InferenceSession(str(ROOT/'model/minilm.onnx'),cfg,providers=['CPUExecutionProvider'])
    tk=Tokenizer.from_file(str(ROOT/'model/tokenizer.json'))
    tk.padding=None
    enc=tk.compile()
    ids=[v.ids for v in enc.encode_batch(list(inputs))]
    ids=np.array([a+[0]*(max(map(len,ids))-len(a)) for a in ids],np.int64)
    mask=(ids!=0).astype(np.int64)
    vectors=ses.run(None,dict(input_ids=ids,attention_mask=mask,token_type_ids=ids*0))[0]
    pooled=np.sum(vectors*mask[:,:,None],axis=1)
    return pooled/np.maximum(np.linalg.norm(pooled,axis=1,keepdims=True),1e-6)
def clean(s):return re.sub('[^a-z0-9]','',s.lower())
def words(text,aligned):
    raw=text.split()
    visible=''.join(map(clean,raw)); audio=''.join(clean(w['word']) for w in aligned)
    if visible!=audio: raise ValueError('Voice/text mismatch: '+audio+' vs '+visible)
    timing=[]
    for w in aligned:
        n=len(clean(w['word']))
        timing.extend([(w['a']+i*(w['b']-w['a'])/n,w['a']+(i+1)*(w['b']-w['a'])/n) for i in range(n)])
    out=[];i=0
    for w in raw:
        n=len(clean(w))
        if n:out.append(dict(w=w,a=timing[i][0],b=timing[i+n-1][1]))
        i+=n
    return out
def split(ws):
    # Find cuts at pauses; short questions can stand on their own.
    n=len(ws); scores=[0]+[math.inf]*n; prev=[0]*(n+1)
    for j in range(1,n+1):
        for i in range(max(j-17,0),j):
            sec=(ws[j]['a'] if j<n else ws[-1]['b']+.3)-ws[i]['a']
            before=ws[j-1]['w'].strip("'\"")
            cost=.35*((sec-2.48)**2)+8*max(0,1.36-sec)**2+max(0,sec-3.55)**2
            if j!=n:
                cost+=0 if before[-1] in '?!.' else .74 if before[-1] in ',:;' else 1.42
            cost+=.42*sum(w['w'].strip("'\"")[-1] in '.!?' for w in ws[i:j-1])
            if scores[i]+cost<scores[j]:scores[j]=scores[i]+cost;prev[j]=i
    cuts=[n]
    while cuts[-1]:cuts.append(prev[cuts[-1]])
    return list(reversed(cuts))
def captions(ws,start,end):
    bad=set('a an on the and at of to for i my it his they in we you so with from this or but your that'.split())
    scores={start:0};prev={}
    for j in range(start+1,end+1):
        for k in range(max(start,j-5),j):
            text=' '.join(q['w'] for q in ws[k:j])
            dt=ws[j-1]['b']-ws[k]['a']
            p=.2*(j-k-3)**2+.45*(dt-1.03)**2+max(0,len(text)-17)**2*.19
            if j<end and clean(ws[j-1]['w']) in bad:p+=2
            if ws[j-1]['w'][-1] in '.,?!:':p-=.55
            p+=sum(.87 for w in ws[k:j-1] if w['w'][-1] in ',.?!:')
            if scores[k]+p<scores.get(j,math.inf):scores[j]=scores[k]+p;prev[j]=k
    groups=[]
    j=end
    while j>start:
        k=prev[j];groups.append([k,j]);j=k
    return groups[::-1]
def direct(text,aligned,seconds):
    ws=words(text,aligned);cuts=split(ws)
    chunks=[' '.join(q['w'] for q in ws[a:b]) for a,b in zip(cuts,cuts[1:])]
    emotions=['worry, confusion, sadness, uneasy, a problem with my thoughts','optimistic physical activity, energy, confidence and achievement']
    vec=semantic([*desc,*chunks,text,*emotions])
    feel=vec[-3]@vec[-2:].T
    tense=bool(feel[0]>feel[1]);rank=vec[len(keys):-3]@vec[:len(keys)].T
    shots=[];caps=[];used=[]
    for i,(a,b,line) in enumerate(zip(cuts,cuts[1:],chunks)):
        tokens=[clean(w['w']) for w in ws[a:b]]
        scores=rank[i].copy()
        for k,key in enumerate(keys):
            hits=set(tokens)&terms[k]
            scores[k]+=sum(.14 if w in 'day first time one down why let thought more said just start think walk again text little'.split() else .38 for w in hits)
            scores[k]-=.24*used.count(key)+.33*(key in used[-3:])+.98*(key in used[-1:])
            if key in ['brain','money','book','coffee','phone','clock','run','train','grow','work','night','calendar','chat','note'] and not hits:scores[k]-=.22
            if i==len(chunks)-1 and key in ('win','peak','grow','light','park','breath','wave','proud'):scores[k]+=.095
        key=keys[int(np.argmax(scores))]
        used.append(key)
        hits=terms[keys.index(key)]&set(tokens)
        focus=max(range(a,b),key=lambda n: (10 if tokens[n-a] in hits else 0)+len(tokens[n-a]))
        quotes=re.findall(r'"([^"]{1,26})"',line)
        mood=float(vec[len(keys)+i]@(vec[-1]-vec[-2]))
        entry=max(0,ws[a]['a']-.072) if i else 0
        shots.append(dict(at=entry,scene=key,text=line,word=tokens[focus-a].upper(),quote=quotes[0] if quotes else '',focus=ws[focus]['a'],vibe=mood,score=round(float(scores.max()),3)))
        caps+=captions(ws,a,b)
    for i,s in enumerate(shots):
        s['end']=shots[i+1]['at'] if i+1<len(shots) else seconds
    groups=[]
    for a,b in caps:
        groups.append(dict(i=a,j=b,text=' '.join(q['w'] for q in ws[a:b]),a=max(0,ws[a]['a']-.055) if a else 0,b=ws[b]['a']-.055 if b<len(ws) else seconds-.08))
    return dict(seconds=seconds,words=ws,shots=shots,captions=groups,mood='introspective' if tense else 'upbeat')
