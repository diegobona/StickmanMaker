"""Offline script-only fixtures + real per-frame observation on the production stage."""
import json
import subprocess
import sys
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from characters import resolve_cast
from story.planner import build
from story.prop_state import compile_props, check_results
from story.prop_world import Command, Ref, World, Blocked, validate

base=Path(__file__).resolve().parent
examples=[
    ("I pick up a sheet of paper. I fold it in half. I open the box. I put it inside the box. I close the lid. She opens the box. She takes the paper out of the box. She hands it to me. I unfold it. I set it on the table.",
     'pickup fold open store close open extract transfer unfold place'),
    ("I take off my cap. I hand it to her. She puts it on. She removes it. She puts it on the chair. I sit down. She picks it up. I sit down. I stand up.",
     'remove transfer wear remove place pickup sit stand'),
    ("I pick up a key and put it in a box. I close the box. I pick up the box. I give the box to her. She puts it on the desk. She opens it. She takes the key out of the box.",
     'pickup store close pickup transfer place open extract'),
    ("I fold a sheet of paper. I crumple it. I unfold it. I tear it in half.",
     'fold crumple unfold tear'),
    ("I pick up an apple. I put it on the table. She picks up another apple. She places it on the table. I pick up the first apple.",
     'pickup place pickup place pickup'),
    ("I sit down on the chair. She sits in the chair. I stand up. She sits down. She stands up.",
     'sit stand sit stand'),
    ("I put on my glasses. I take them off. I set them down. I put the glasses on.",
     'wear remove place wear'),
    ("I drop the ball on the floor. I pick it up. I put it on a chair.",
     'release pickup place'),
    ("I sit down. I pick up a book. I stand up. I hand the book to him.",
     'sit pickup stand transfer'),
    ("She opens a toolbox. She puts a pencil into the toolbox. She closes the lid. She opens it. She takes it out. She passes the pencil to me. I place the pencil on a desk.",
     'open store close open extract transfer place'),
    ("You sit in my chair. I take off your glasses. I hand them to you. You put them back on. You stand up.",
     'sit remove transfer wear stand'),
    ("I put a coin in a bag. I close the bag. I pick up the bag. I put it on the desk. I open the bag. I take out the coin from the bag.",
     'store close pickup place open extract'),
]

def compile_text(text):
    cast=resolve_cast(None)
    cast['spec']['dialogue']=True
    dt=min(.51,29/len(text.split()))
    marks=[dict(word=w,a=i*dt,b=(i+.9)*dt) for i,w in enumerate(text.split())]
    plan=build(text,marks,cast=cast)
    saved=deepcopy(cast)
    compile_props(plan,cast)
    assert cast==saved
    return plan,cast

def events(plan):
    return [e for shot in plan['shots'] for e in shot.get('handling',{}).get('events',[])]

def draw(app,plan,cast,n):
    with TemporaryDirectory() as td:
        path=Path(td)
        for key,value in [('timeline',plan),('cast',cast)]:
            (path/(key+'.json')).write_text(json.dumps(value),encoding='utf8')
        for mode in ['--probe','--sheet']:
            subprocess.run(['node',str(app/'vendor/engine/stage.cjs'),mode],check=True,cwd=path,timeout=90)
        dest=base/'tests'/str(n)
        dest.mkdir(exist_ok=True,parents=True)
        for f in ('motion.json','timeline.json','review.jpg'):
            (dest/f).write_bytes((path/f).read_bytes())
        return json.loads((path/'motion.json').read_bytes())['byShot']

def negative_checks():
    cases=[
        ('I open a box. I put a coin in it. I close it. I take it out. I open it. I take it out. I take it out.',
         'open store close open extract', [(4,'prop_closed'),(7,'prop_empty')]),
        ('I open the box. I put an apple in it. I put a key in it.',
         'open store', [(3,'prop_capacity')]),
        ('I pick up a coin. I do not give it to her. She says, "Put it away." I put it on the desk.',
         'pickup place', []),
        ('I pick up a book. I pick up another book.', 'pickup', [(2,'prop_conflict')]),
        ('I pick up a coin. She grabs the same coin. I pass it to her.',
         'pickup transfer', [(2,'prop_conflict')]),
        ('I fold a key. I sit on a chair. She puts a book on my chair.',
         'sit', [(1,'prop_unsupported'),(3,'prop_occupied')]),
        ('I wear a coat. I put the coin on the shelf. I take it out of the closed box.',
         '', [(1,'prop_unsupported'),(2,'prop_unsupported'),(3,'prop_closed')]),
        ('I open a box. I take a coin out of the box. I close it.', 'open extract close', []),
        ('I take it off. I fold my arms. I take a deep breath.', '', [(1,'prop_ambiguous')]),
        ('I pick up a key. I pass it to her. She puts it inside a box. She closes it. She tries to open the box. She does not open the box. She takes it out.',
         'pickup transfer store close', [(7,'prop_closed')]),
        ('I pick up a cup. You take it from me. You put it on the table.', 'pickup transfer place', []),
        ('I pick up a coin. I put it on a table. I pick up another coin. I put it on the table. I pick up the second coin.',
         'pickup place pickup place pickup', []),
    ]
    for script,kinds,expected in cases:
        plan,cast=compile_text(script)
        seq=events(plan)
        assert ' '.join(e['kind'] for e in seq)==kinds,(script,seq)
        assert [(w['shot'],w['code']) for w in plan['warnings'] if w['code'].startswith('prop_')]==expected,plan['warnings']
        if kinds=='open extract close':
            assert seq[0]['before'][seq[1]['key']]['parent']==seq[0]['key']
        if kinds=='pickup place pickup place pickup':
            assert seq[2]['key']==seq[-1]['key']!=seq[0]['key']
    # A command cannot remove a prior object on failure or create a new one.
    world=World(cast['spec'])
    world.apply(Command('pickup','lead',Ref('key')))
    world.apply(Command('pickup','guest',Ref('coin')))
    old=deepcopy(world.objects)
    for cmd in [Command('transfer','lead',Ref('key')),Command('wear','guest',Ref('coin')),
                Command('store','lead',Ref('book'),Ref('package')),Command('pickup','guest',Ref('key'))]:
        try:
            world.apply(cmd)
            raise AssertionError(cmd)
        except Blocked:
            assert world.objects==old and world.last=='p2'
    # Simulate lost observations independently of the planning success path.
    for removed in ('contact','result','shared'):
        plan,_=compile_text('I give her a pencil.')
        row=dict(contact=4,result=3,shared=2)
        del row[removed]
        check_results(plan,[dict(effects={'0':row})])
        assert dict(code='prop_result_missing',shot=1,term='transfer') in plan['warnings']
    print('PASS',len(cases),'extra scripts, four rollbacks and three missing observations')

def main(app):
    negative_checks()
    frames=hits=total=0
    for n,(script,expected) in enumerate(examples,1):
        plan,cast=compile_text(script)
        seq=events(plan)
        kinds=' '.join(e['kind'] for e in seq)
        assert kinds==expected,(n,kinds,plan['warnings'])
        for e in seq:
            validate(e['before'])
            validate(e['after'])
        for a,b in zip(seq,seq[1:]):
            assert all(b['before'][key]==val for key,val in a['after'].items())
        if n==1:
            assert seq[3]['after'][seq[0]['key']]['parent']==seq[2]['key']
            assert seq[7]['after'][seq[0]['key']]['form']=='folded'
        if n==3:
            assert seq[-1]['key']==seq[0]['key']
            assert seq[4]['after'][seq[0]['key']]['parent']==seq[4]['key']
        if n==5:
            assert seq[0]['key']!=seq[2]['key'] and seq[0]['key']==seq[-1]['key']
        if n==12:
            assert seq[-1]['actor']=='lead'
        rows=draw(app,plan,cast,n)
        check_results(plan,rows)
        issues=[w for w in plan['warnings'] if w['code'].startswith('prop_')]
        grip=max(r['maxGripError'] for r in rows)
        step=max(r['maxStep'] for r in rows)
        support=max(r.get('maxSupportError',0) for r in rows)
        feet=max(r['maxFloorError'] for r in rows)
        print(n,len(seq),'grip',grip,'support',support,'floor',feet,'step',step,issues,flush=True)
        assert max(grip,support,feet)<=2 and step<=48
        assert [(w['shot'],w['code']) for w in issues]=={2:[(6,'prop_occupied')],6:[(2,'prop_occupied')]}.get(n,[])
        if n in (1,3,12):
            assert any(r.get('hiddenFrames') for r in rows)
        if 'wear' in kinds:
            assert any(r.get('wornFrames') for r in rows)
        if 'sit' in kinds:
            assert any(r.get('seatFrames') for r in rows)
        if 'release' in kinds:
            release=next(r for r in rows if r['action']=='release')
            assert 0<release['handFrames']<release['frames']/2 and release['supportFrames']>0
        assert sum(r['frames'] for r in rows)==900
        total+=len(seq)
        hits+=sum(r['handFrames'] for r in rows)
        frames+=900
    print('PASS',total,'events',frames,'frames',hits,'grips')

if __name__=='__main__':
    main(Path(sys.argv[1]).resolve())
