"""Same C14a responses, C12 word timings and cast. No model or TTS traffic."""
import collections
import json
from pathlib import Path
import re
import sys

base=Path(__file__).resolve().parent
prior=base.parent/'director-contract'
sys.path.insert(0,str(prior))
from replay import read, replay

# Human labels, in source order. Split speech tags count as separate spans.
# The third-person cashier scene has no narrator; either costume convention
# is legal. Normalize it against the first explicit speaker in each rendering.
expected={'B1':'GG','C1':'LGLGLGLG','C2':'LGLGLG','D1':'G','E2':'GLGLG','F1':'-'}
roles={'lead':'L','guest':'G','none':'-','both':'B'}

def blocks(text):
    for m in re.finditer(r'"[^"]+"',text):
        yield len(text[:m.start()].split()),len(text[:m.end()].split())

def score(k,text,plan):
    def assignment(i,j):
        return {roles[s['speaker']] for s in plan['shots'] if s['start']<j and s['stop']>i}
    answers=[assignment(i,j) for i,j in blocks(text)]
    if k=='C1' and answers[0]=={'G'}:
        answers=[{x.translate(str.maketrans('GL','LG')) for x in a} for a in answers]
    return ''.join(next(iter(a)) if len(a)==1 else '?' for a in answers)

def verify_frames(t,rows,labels):
    data=collections.defaultdict(collections.Counter)
    for row in rows:
        for i,counts in row.get('spokenEvents',{}).items():
            data[int(i)].update(counts)
    turns=[x for x in t['attribution']['events'] if x['quoted']]
    result=[]
    for e,target in zip(turns,labels,strict=True):
        counts=data[e['i']]
        assert roles[e['speaker']]==target,(e,target)
        if target=='-':
            assert sum(counts.values())==0
        else:
            assert sum(counts.values())==counts[e['speaker']]>0,(e,counts)
        result.append(sum(counts.values()))
    for e in t['attribution']['events']:
        if e['kind'] in ('tag','message','thought','reported','off','device','unresolved'):
            assert not sum(data[e['i']].values()),e
    return result

def main(app):
    scripts=read(prior.parent/'first-pass/stories.json')
    out={}
    for k,(_,text) in scripts.items():
        if not re.fullmatch('[A-G][12]',k) or k=='E1':continue
        data=read(prior/'runs'/f'{k}.json')
        summary=replay(app,k,text,data['plan'],output=base/'review')
        old=read(prior/'review'/k/'timeline.json')
        new=read(base/'review'/k/'timeline.json')
        motion=read(base/'review'/k/'motion.json')['byShot']
        baseline=score(k,text,old)
        current=score(k,text,new)
        target=expected.get(k,'')
        old_ok=sum(x==y for x,y in zip(baseline,target,strict=True))
        new_ok=sum(x==y for x,y in zip(current,target,strict=True))
        actors=lambda p:''.join(roles[s['performer']] for s in p['shots'])
        print(k,len(new['shots']),baseline,current,target,actors(old),actors(new),flush=True)
        row=dict(shots=len(new['shots']),before=baseline,current=current,target=target,old_ok=old_ok,new_ok=new_ok,
                 previous=actors(old),performers=actors(new),frames=summary['frames'])
        if k in ('G1','G2'):
            assert len(set(row['performers']))==1
            assert all(r.get('leadFrames',0)>0 and r['guestFrames']==0 for r in motion)
        row['speakingFrames']=verify_frames(new,motion,target)
        out[k]=row
    assert len(out)==13
    (base/'comparison.json').write_text(json.dumps(out,indent=2))
    print('totals',{key:sum(x[key] for x in out.values()) for key in ('frames','shots','old_ok','new_ok')})
    assert all(x['target']==x['current'] for x in out.values())

if __name__=='__main__':
    main(Path(sys.argv[1]).resolve())
