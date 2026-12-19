"""General, short offline controls. Exercises real joint and object positions."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from replay import build, check, resolve_cast, stage, read

cast=resolve_cast(None)
total=0
def plan(text):
    global total
    total+=1
    marks=[dict(word=w,a=.33*i+.08,b=.33*i+.37) for i,w in enumerate(text.split())]
    p=build(text,marks,seconds=round(marks[-1]['b']+.82,2),cast=cast)
    check(p)
    return p
def group(p,k=-1):
    s=p['shots'][k]
    assert 'layout' in s,s
    return s['layout']
def objects(p,key,k=-1):
    return [o[key] for o in group(p,k)['objects']]
def probe(p):
    with TemporaryDirectory() as folder:
        stage(Path(folder),p,cast,'--probe')
        rows=read(Path(folder)/'motion.json')['byShot']
        for row,shot in zip(rows,p['shots'],strict=True):
            if 'layout' not in shot:continue
            assert row['instanceCount']==len(shot['layout']['objects'])
            assert row['frames']==row['objectFrames'] and not row.get('countErrors')
            assert row['maxGripError']<=2 and row['maxStep']<=48 and row['objectBottom']<=690,row
            assert row.get('maxSupportError',0)<=2 and not row.get('overlapFrames'),row
        return rows

for count,noun in [(2,'coins'),(3,'mugs'),(4,'pencils'),(3,'bananas')]:
    p=plan(f'I counted {count} {noun}.')
    assert len(objects(p,'id'))==count
    probe(p)
for text in ['I read my book for three minutes.','I need three minutes to read my book.',
             'I held no apples.','I picked up a glass of water.','I played three notes on my guitar.']:
    assert not any('layout' in s for s in plan(text)['shots']),text
for text,code in [
    ('I counted six cubes.','quantity_limit'),
    ('I held a ceramic cup.','material_unclear'),
    ('I held three pencils.','placement_unclear'),
    ('I dropped three coins.','placement_unclear'),
    ('I did not pick up two mugs.','comparison_unclear'),
    ('I put three apples on a scale.','placement_unclear')]:
    p=plan(text)
    assert any(w['code']==code for w in p['warnings']),(text,p['warnings'])
for text,materials in [
    ('One spoon is made of wood. The other is made of metal.',['wood','metal']),
    ('I held a wooden fork and a steel one. The steel one felt colder.',['wood','metal']),
    ('I compared a glass cup and a metal cup. Both were the same temperature.',['glass','metal']),
    ('I compared a copper and a steel cylinder.',['copper','metal']),
    ('I placed one metal sphere beside one wooden sphere. I compared their temperatures.',['metal','wood'])]:
    p=plan(text)
    assert objects(p,'material')==materials,(text,group(p))
    probe(p)
for result,sign in [('heavier',1),('lighter',-1)]:
    for side,other,dir in [('left','right',1),('right','left',-1)]:
        p=plan(f'I set a steel block on the {side} pan of a scale. I placed a wooden block on the {other} pan. The steel block was {result}.')
        g=group(p)
        assert objects(p,'material')==['metal','wood']
        assert g['relation']==sign and g['tilt']==sign*dir,g
        row=probe(p)[-1]
        (x,y),(x2,y2)=row['positions']
        assert (x2-x)*dir>0 and (y-y2)*sign>0
        print('PASS first pan',side,result,row['positions'])
p=plan('I put a banana and a mug on the scale. They weigh the same.')
assert group(p)['tilt']==group(p)['relation']==0
left,right=probe(p)[-1]['positions']
assert left[1]==right[1]
p=plan('Two copper rods sit on the table. I lifted the second rod.')
assert objects(p,'pos')==['table','hand']
p=plan('I lifted two boxes. I put one on the left pan. The other went on the right pan.')
assert objects(p,'pos')==['pan','pan'] and objects(p,'pos',1)==['pan','hand']
probe(p)
p=plan('I put the red block to the right of the blue block.')
assert objects(p,'side')==[1,0]
p=plan('I compared a red ball with a blue one. The blue ball was lighter.')
assert group(p)['relation']==1 and objects(p,'color')==['red','blue']
p=plan('I put two pencils on the desk. I picked them up.')
assert objects(p,'pos')==['hand','hand'] and probe(p)[-1]['handFrames']>0
p=plan('The blue rod is longer than the red rod.')
assert group(p)['relation']==1 and group(p)['dimension']=='length'
for key,value in [('item','other.png'),('material','other'),('color','<red>'),('pos','unknown'),('side',1),('id',9)]:
    bad=deepcopy(p)
    group(bad)['objects'][0][key]=value
    try:check(bad)
    except ValueError:continue
    raise AssertionError(key)
print('PASS',total,'inputs, 6 rejected invalid layout fields')
