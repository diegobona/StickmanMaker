"""Final, previously unused inputs. No complete movies or third-party calls."""
from tempfile import TemporaryDirectory
from pathlib import Path
from freeze import seal
from replay import build, check, read, resolve_cast, stage

code=seal()
cases=[
    "On my desk are two rods. One rod is red. The other rod is blue. The blue rod is shorter than the red rod.",
    "I lifted a coin and a key. I set the key on the left pan of the scale. I set the coin on the right pan. They weigh the same."
]
for i,text in enumerate(cases):
    cast=resolve_cast(None)
    times=[dict(word=w,a=.36*n+.06,b=.36*n+.35) for n,w in enumerate(text.split())]
    p=build(text,times,round(times[-1]['b']+.85,2),cast=cast)
    check(p)
    with TemporaryDirectory() as tmp:
        stage(Path(tmp),p,cast,'--probe')
        rows=read(Path(tmp)/'motion.json')['byShot']
    print(i+1,len(rows),sum(r['frames'] for r in rows),p['warnings'])
    for shot,r in zip(p['shots'],rows,strict=True):
        g=shot['layout']
        assert len(g['objects'])==r['instanceCount']==2 and r['frames']==r['objectFrames']
        assert r['maxGripError']<=2 and r.get('maxSupportError',0)<=2 and not r.get('overlapFrames'),r
        if i==0:assert [o['color'] for o in g['objects']]==['red','blue'],g
    if i==0:
        assert g['dimension']=='length' and g['relation']==1,g
    else:
        assert [o['side'] for o in g['objects']]==[1,0] and g['relation']==g['tilt']==0,g
        assert rows[-1]['positions'][0][1]==rows[-1]['positions'][1][1]
    assert p['warnings']==[]
assert seal()==code
print('PASS',code['sha256'][:12])
