"""Pipe in the normalized worker fixture. No API credentials or network required."""
from copy import deepcopy
import json
import sys
from characters import resolve_cast
from story.contract import validated, BeatError, director_report
from story.planner import build, spans, portion_item

data=json.load(sys.stdin)
text=data['text']
marks=[dict(word=w,a=i*2,b=i*2+1.7) for i,w in enumerate(text.split())]
cast=resolve_cast(None)
def compile_plan(story):
    p=build(text,marks,story=story,cast=cast)
    assert ' '.join(c['text'] for c in p['captions'])==text
    assert [w['w'] for w in p['words']]==text.split()
    assert [(s['start'],s['stop']) for s in p['shots']]==[(0,4),(4,8),(8,12)]
    return p

ok=compile_plan(data['ok'])
partial=compile_plan(data['partial'])
local=compile_plan(None)
assert [p['planner'] for p in (ok,partial,local)]==['structured','partial','local-minilm']
for i in (0,2):
    assert partial['shots'][i]==ok['shots'][i]
assert partial['shots'][1]==local['shots'][1]
assert any(w==dict(code='planner_partial',index=1,start=4,stop=8) for w in partial['warnings'])
assert director_report(data['partial'])['validation']==data['partial']['validation']
assert director_report(data['zh'])['validation']==data['zh']['validation']
for i,patch in [(0,{'start':False}),(1,{'local':1}),(1,{'ref':3}),(2,{'ref':7}),
                (1,{'cue':8}),(0,{'unapproved':1}),(0,{'action':[]}),
                (2,{'object':''}),(2,{'recipient':'lead'}),(0,{'actor':'unknown'})]:
    s=deepcopy(data['partial'])
    s['beats'][i].update(patch)
    try:
        validated(s,12)
    except BeatError as e:
        assert e.detail['index']==i
    else:
        raise AssertionError(patch)
assert compile_plan(s)['planner']=='local-minilm'
s=deepcopy(data['partial'])
s['validation']['local']=[0]
assert compile_plan(s)['planner']=='local-minilm'
s['validation']['issues'].append({'field':'object','index':0,'reason':'not-for-logs'})
s['usage']={'input':'not-for-logs','extra':'not-for-logs'}
assert 'not-for-logs' not in json.dumps(director_report(s))
# After a cut inside a beat its earlier clause must not borrow a future prop.
merged=dict(data['ok']['beats'][0],object='box',ref=7)
assert next(spans(ok['words'],[merged],{}))[2]['ref']==-1
print('PASS worker -> renderer. Local shot restored, neighbors identical, exact captions, unsafe inputs rejected.')

# The provider can point to the measuring unit of a multiword noun.
for phrase,item in [('piece of pizza','pizza'),('wedge of pear','pear'),
                    ('portion of sandwich','sandwich'),('chunk of banana','banana')]:
    prose=f'I hold a {phrase}. I show it.'
    times=[dict(word=w,a=i*3,b=i*3+2) for i,w in enumerate(prose.split())]
    beats=[dict(data['ok']['beats'][0],object=phrase,ref=3,start=i,cue=i+1) for i in (0,6)]
    p=build(prose,times,story=dict(beats=beats),cast=cast)
    assert [x['item'] for x in p['shots']]==[item,item],p['shots']
    assert sum(w['code']=='portion_approximation' for w in p['warnings'])==2
for phrase,ref,end,nominal,mentions in [
        ('photo of pizza',0,3,'photo of pizza',{2:'pizza'}),
        ('box of pizza',0,3,'box of pizza',{0:'package',2:'pizza'}),
        ('piece of pizza',0,2,'piece of pizza',{2:'pizza'}),
        ('piece of pizza',0,3,'wedge of pear',{2:'pear'}),
        ('piece of pizza',1,4,'piece of pizza now',{2:'pizza'}),
        ('slice of guitar',0,3,'slice of guitar',{2:'guitar'}),
        ('piece of pizza',0,3,'piece of pizza',{2:'banana'})]:
    assert portion_item(phrase,ref,0,end,nominal.split(),mentions) is None
print('PASS 4 quantity phrases with backward references, 7 exclusions.')
