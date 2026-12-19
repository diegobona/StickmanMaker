"""Two new, short narrated sequences, introduced after the second engine seal."""
from pathlib import Path
from tempfile import TemporaryDirectory
from freeze import seal
from replay import build, check, resolve_cast, stage, read

version=seal()
samples=[
    ("I found two cylinders. I lifted a plastic cylinder and a copper cylinder. "
     "I placed the copper cylinder on the right pan of the scale. "
     "I put the plastic cylinder on the left pan. The plastic cylinder was lighter."),
    ("I set two mugs on the desk. One mug is red and the other mug is green. "
     "I hold the green mug near my eye. I set both mugs on the table.")
]
for index,text in enumerate(samples):
    marks=[dict(word=w,a=.34*i+.06,b=.34*i+.35) for i,w in enumerate(text.split())]
    cast=resolve_cast(None)
    plan=build(text,marks,seconds=round(marks[-1]['b']+.9,2),cast=cast)
    check(plan)
    with TemporaryDirectory() as folder:
        stage(Path(folder),plan,cast,'--probe')
        rows=read(Path(folder)/'motion.json')['byShot']
    groups=[s['layout'] for s in plan['shots']]
    print(index+1,plan['warnings'],len(groups),sum(r['frames'] for r in rows),'frames',flush=True)
    for g,r in zip(groups,rows,strict=True):
        expected=['red','green'] if index else ['plastic','copper']
        key='color' if index else 'material'
        assert [o[key] for o in g['objects']]==expected,g
        assert r['frames']==r['objectFrames'] and r['instanceCount']==2
        assert r['maxGripError']<=2 and r['maxStep']<=48 and r['objectBottom']<=690
        assert r.get('maxSupportError',0)<=2 and not r.get('overlapFrames')
    if index:
        assert groups[-2]['near']==1 and groups[-1]['near'] is None
        assert [o['pos'] for o in groups[-1]['objects']]==['table','table']
    else:
        assert groups[-1]['tilt']==-1 and groups[-1]['relation']==-1
        left,right=rows[-1]['positions']
        assert left[0]<right[0] and left[1]<right[1]
    assert not plan['warnings']
assert seal()==version
print('PASS two post-seal sequences',version['sha256'][:12])
