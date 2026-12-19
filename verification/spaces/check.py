"""Offline C14d fixtures. No external model, image request or cloud deployment."""
from pathlib import Path
from tempfile import TemporaryDirectory
from collections import Counter
import json
import os
import sys
import subprocess

from characters import resolve_cast
from story.planner import build
from story.spaces import audit_spaces
from story.prop_state import compile_props, check_results

base=Path(__file__).resolve().parent
venues=["museum","subway","train station","hospital","gym","supermarket","bakery","aquarium","factory","classroom","airport terminal","castle"]
relations=["I am at the {}.","I am inside the {}.","I am outside the {}.","I am walking past the {}.","I am across from the {}.","I never entered the {}.","I imagine being inside the {}.","I blink."]


def make(text):
    cast=resolve_cast(None)
    cast['spec']['dialogue']=True
    dt=min(29/len(text.split()),.52)
    marks=[dict(word=w,a=i*dt,b=(i+.9)*dt) for i,w in enumerate(text.split())]
    plan=build(text,marks,cast=cast)
    compile_props(plan,cast)
    assert ' '.join(c['text'] for c in plan['captions'])==text
    return plan,cast


def draw(app,name,data,library=True,full=True):
    plan,cast=data
    with TemporaryDirectory() as td:
        d=Path(td)
        (d/'timeline.json').write_text(json.dumps(plan))
        (d/'cast.json').write_text(json.dumps(cast))
        engine=app/'vendor/engine/stage.cjs'
        env=dict(os.environ,STICKMAN_PREVIEW_LIBRARY='1' if library else '0')
        def run(opt):
            subprocess.run(['node',str(engine),opt],cwd=d,timeout=100,check=True,env=env)
        run('--inventory')
        inv=json.loads((d/'background-inventory.json').read_bytes())
        if not full:
            return inv
        run('--sheet')
        run('--probe')
        rows=json.loads((d/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==900 and len(plan['shots'])==len(rows)
        report=dict(warnings=list(plan['warnings']))
        audit_spaces(report,rows,inv['requested'])
        check_results(plan,rows)
        dest=base/'tests'/name
        dest.mkdir(exist_ok=True,parents=True)
        for f in ('motion.json','review.jpg','timeline.json','background-inventory.json'):
            (dest/f).write_bytes((d/f).read_bytes())
        (dest/'audit.json').write_text(json.dumps(report,indent=2))
        assert all(w['code']!='prop_result_missing' for w in plan['warnings'])
        return inv,rows,report


def matrix(app):
    counts=Counter()
    for place in venues:
        data=make(' '.join(s.format(place) for s in relations))
        expected=['inside','inside','outside','passing','across','negated','inside','restore']
        shots=data[0]['shots']
        assert [s['spaceCue']['relation'] for s in shots]==expected,shots
        assert all(not s['item'] and s['spaceCue']['place']==place for s in shots),place
        key=place.replace(' ','-')+'-day'
        inv,rows,report=draw(app,place.replace(' ','-'),data)
        assert inv['requested']==[key]
        for i,row in enumerate(rows):
            site=row['site']
            assert (site['plane']=='imagined')==(i==6)
            if i in (0,1,6):
                assert site['side']=='inside' and row['plate']==key
                assert row['background']==('built-in' if inv['missing'] else key)
                assert row.get('exteriorFrames',0)==0
            else:
                assert site['side']=='outside' and row['plate']=='' and row['background']=='built-in'
                assert row['exteriorFrames']==row['frames']
        assert rows[3]['view']=='tracking' and rows[4]['view']=='across'
        assert rows[3]['passingFrames']==rows[3]['frames']
        assert rows[7]['camera']==rows[5]['camera'] and rows[7]['site']['angle']=='across'
        misses=[w['shot'] for w in report['warnings'] if w['code']=='space_missing']
        assert misses==([1,2,7] if inv['missing'] else [])
        counts.update(dict(locations=1,shots=len(rows),frames=900,cache=not inv['missing'],
                           fallback=bool(inv['missing'])))
        print('PASS',place,'fallback' if inv['missing'] else 'cached',flush=True)
    print('Matrix',dict(counts))
    (base/'matrix.json').write_text(json.dumps(counts))


def translated_checks():
    # Deliberately underspecified gloss. Original clause and quote boundaries
    # still decide which non-user-specific plate can be used.
    from story.mandarin import units,native_track,visual_words
    from story.attribution import check_track
    cast=resolve_cast(None)
    cast['spec']['dialogue']=True
    cases=[
        ('我路过博物馆。','I am at the museum','passing','museum'),
        ('我站在机场对面。','I am at the airport','across','airport terminal'),
        ('我站在医院门口。','I am at the hospital','outside','hospital'),
        ('我没有进入水族馆。','I enter the aquarium','negated',''),
        ('我想象自己在城堡里。','I am in the castle','inside','castle'),
        ('我在学校里。','I am inside the school','inside','school'),
    ]
    for text,line,rel,place in cases:
        marks=[dict(word=w,a=i*.27,b=i*.27+.24) for i,w in enumerate(units(text))]
        gloss,words=visual_words(marks,[line])
        track=native_track(text,marks,[line])
        plan=build(gloss,words,cast=cast,track=track)
        check_track(plan)
        state=plan['shots'][0]['spaceCue']
        assert (state['relation'],state['place'])==(rel,place),(text,state)
        if rel in ('negated','outside','passing','across'):
            assert not state['venue']
        if '想象' in text:
            assert state['plane']=='imagined'
    print('PASS',len(cases),'native Chinese constraints')


def check_more(app):
    translated_checks()
    def trace(text):
        plan=make(text)[0]
        return [(s.get('spaceCue',{}).get('place',''),s.get('spaceCue',{}).get('relation','stay')) for s in plan['shots']]
    for venue in venues:
        for sentence in ('I never entered the {}.', "I didn't go to the {}.",'I want to visit the {}.',
                         'She said, "Meet me at the {}."','I am not at the {}.'):
            t=trace(sentence.format(venue))
            assert all(not name for name,_ in t),(sentence,t)
    print('PASS 60 isolated negative, quoted and intended destinations')
    text='I walk past a cafe and enter the bookstore. I walk out of the store. I step inside. I go home.'
    assert trace(text)==[('cafe','passing'),('bookstore','enter'),('bookstore','outside'),
                         ('bookstore','enter'),('home','return')],trace(text)
    text='I wait at the library. I never enter the gym. I plan to go to the museum. He says, "Wait inside the factory." I read a book.'
    assert all(k=='library' for k,r in trace(text)),trace(text)
    text='I am inside the observatory. I look around. I walk past the laundromat.'
    inv,rows,report=draw(app,'unknown',make(text))
    assert inv=={'requested':[],'missing':[]}
    assert [w['shot'] for w in report['warnings'] if w['code']=='space_unmatched']==[1,3]
    assert [r['space'] for r in rows]==['hall','hall','street']
    text='At night I wait outside a railway station. I imagine I am inside a museum in the morning. I wave. I wake up. I step inside. I walk outside. I return to the train station.'
    inv,rows,report=draw(app,'planes',make(text))
    assert inv['requested']==['museum-day','train-station-night'],inv
    assert rows[0]['camera']==rows[3]['camera']
    assert [r['site']['plane'] for r in rows]==['real','imagined','imagined','real','real','real','real']
    assert [r['night'] for r in rows]==[True,False,False,True,True,True,True]
    text='I put a key on a table in a bakery. I walk past the school. I return to the bakery. I pick up the key.'
    plan,cast=make(text)
    shots=plan['shots']
    assert 'handling' not in shots[1] and shots[2]['handling']['bench']
    assert shots[0]['handling']['events'][0]['key']==shots[-1]['handling']['events'][0]['key']
    draw(app,'return',(plan,cast))
    text='I pick up a key in a library. I walk past a hospital. I set the key on a desk in a cafe.'
    inv,rows,report=draw(app,'carry',make(text))
    assert not inv['requested'] and rows[1]['passingFrames']==rows[1]['handFrames']==rows[1]['frames']
    assert rows[1]['maxGripError']<=2
    text='I walk past a cafe. I look through the window. I step inside.'
    inv,rows,report=draw(app,'facade',make(text))
    assert not inv['requested'] and rows[1]['view']=='shop-window' and rows[2]['space']=='cafe'
    assert rows[1]['handFrames']>0 and rows[1]['maxGripError']<=2
    text='I enter the bakery. I am outside the gym. I never visit the museum. I imagine sitting inside the bakery. I blink. I go inside the gym.'
    inv=draw(app,'deny',make(text),False,False)
    assert inv['missing']==inv['requested']==['bakery-day','gym-day'],inv
    text=' '.join('I enter the '+p+'.' for p in venues[:9])+' I go back to the museum.'
    inv,rows,report=draw(app,'budget',make(text),False)
    assert inv['requested']==[p.replace(' ','-')+'-day' for p in venues[:9]]
    assert inv['missing']==inv['requested'][:6]
    assert [w['shot'] for w in report['warnings'] if w['code']=='space_limit']==[7,8,9]
    assert [w['shot'] for w in report['warnings'] if w['code']=='space_missing']==[1,2,3,4,5,6,10]
    print('PASS unknown, temporal layers, scene return, physical props and budget')

if __name__=='__main__':
    app=Path(sys.argv[1]).resolve()
    if '--more' not in sys.argv:matrix(app)
    if '--matrix' not in sys.argv:check_more(app)
