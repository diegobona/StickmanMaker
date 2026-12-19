"""Change scripts, direction and timings without injecting actions or a camera."""
from pathlib import Path
from copy import deepcopy
import json
import sys
import subprocess
from tempfile import TemporaryDirectory

from characters import resolve_cast
from story.planner import build
from story.cinematography import direct_camera,audit_camera
from story.prop_state import compile_props

app=Path(sys.argv[1]).resolve()
base=Path(__file__).resolve().parent
read=lambda f:json.loads(f.read_bytes())
def plan_for(text,duo=True):
    cast=resolve_cast(None)
    cast['spec']['dialogue']=duo
    words=text.split()
    t=28/len(words)
    marks=[dict(word=w,a=.25+t*i,b=.25+t*(i+.9)) for i,w in enumerate(words)]
    p=build(text,marks,cast=cast)
    before=deepcopy([p['words'],p['captions'],p['attribution']])
    direct_camera(p,cast)
    compile_props(p,cast)
    assert before==[p['words'],p['captions'],p['attribution']]
    return p,cast

def probe(text,kind):
    p,cast=plan_for(text)
    tracks=p.get('cameraTrack',[])
    assert [e['kind'] for e in tracks]==kind.split(),(text,tracks)
    with TemporaryDirectory() as td:
        d=Path(td)
        for name,data in [('timeline',p),('cast',cast)]:
            (d/(name+'.json')).write_text(json.dumps(data),encoding='utf8')
        subprocess.run(['node',app/'vendor/engine/stage.cjs','--probe'],cwd=td,check=True)
        rows=read(d/'motion.json')['byShot']
    assert sum(r['frames'] for r in rows)==900
    report={}
    audit_camera(p,rows,report)
    print(kind,report['camera'],flush=True)
    assert not report['warnings'],(text,report['warnings'])
    return tracks[0]

leaf='I lift a rock and a leaf to the same height. I release both. The rock hits the ground first. The leaf drifts slowly down.'
paper='I hold two sheets of paper. I crumple the left sheet. I drop both. The left ball lands first. The flat sheet floats slowly to the floor.'
glass='I invert the jar. I lower it into water. I tilt the jar. Air bubbles escape. Water flows in.'
coins='You sit across from me. Look at my hands. I hold two coins, one silver and one gold. You point to the silver coin. You open your hand. I place the coin in your palm.'
card='Look at me across the desk. You see a red card in my hand. I pass it to you. You see a book behind you.'
film='An apple disappears. I put a phone on a shelf. I start recording. A hand comes into view. I replay the footage. I see my brother take the apple and eat it. He puts the empty plate back.'
photo='Dad stands in the sun. I take a photo. Today I find that picture. I see his familiar face in the picture.'
reject=[
    leaf.replace('release','never release'),
    leaf.replace('I release both.','What if I release both?'),
    'I hold a stone. I drop it onto the floor and the stone lands.',
    glass.replace('I lower','I might lower'),
    glass.replace('I invert','I do not invert'),
    coins.replace('I place','I refuse to place'),
    'You see my hands. I have a coin in my pocket. My hands stay in my pocket.',
    film.replace('I replay','I never replay'),
    film.replace('I start recording','I start singing').replace('a phone','a book'),
    'I take a photograph and frame it. My hands are cold.',
    photo.replace('I take','I do not take'),
]
for sample in reject:
    assert not plan_for(sample)[0].get('cameraTrack'),sample
for sample in (coins,film):
    assert not plan_for(sample,False)[0].get('cameraTrack'),sample
assert not plan_for(photo,False)[0].get('cameraTrack')
solo=plan_for('I take a photo. Today I find that picture. I see my own face in the picture.',False)[0]
assert solo['cameraTrack'][0]['who']=='lead' and not solo['cameraTrack'][0]['outside']
print('Negative and single-actor controls passed',len(reject)+4)
assert probe(leaf,'drop')['items']==['rock','fallen-leaf']
assert probe(paper,'drop')['side']==0
assert not probe(glass,'section')['pad']
assert probe(coins,'subjective')['chosen']==0
assert probe(card,'subjective')['target']=='closed-book'
assert probe(film,'playback')['who']=='guest'
assert not probe(photo,'photo')['hands']
probe(leaf+' Then we move on to another experiment. '+glass,'drop section')
print('PASS 8 changes, 7200 frames')

for case,marker in [('fall','rightDown1'),('water','bubbles'),('viewer','received'),('recording','anonymous')]:
    d=base/'after'/case
    plan=read(d/'timeline.json')
    prior=read(base/'before'/case/'timeline.json')
    assert all(plan[field]==prior[field] for field in ('attribution','captions','words','deliveryTrack'))
    assert (d/'voice.wav').read_bytes()==(base/'before'/case/'voice.wav').read_bytes()
    rows=read(d/'motion.json')['byShot']
    result=read(d/'report.json')
    assert result['frames']==900 and not result['camera'][0]['missing']
    report={'warnings':[dict(shot=1,code='unknown')]}
    audit_camera(plan,rows,report)
    assert report['warnings']==[dict(shot=1,code='unknown')]
    assert report['camera']==result['camera']
    for r in rows:r.get('evidence',{}).pop(marker,None)
    audit_camera(plan,rows,report)
    assert report['warnings'][-1]['code']=='camera_gap'
    if case in ('viewer','recording'):
        key='target' if case=='viewer' else 'identity'
        sample=next(r['evidence'][key] for r in rows if key in r.get('evidence',{}))
        # The motion file rounds to milliseconds. A sub-millisecond change
        # from rounding is valid, a full frame early must be rejected.
        sample['first']=plan['cameraTrack'][0]['reveal']-.000499
        rounded={}
        audit_camera(plan,rows,rounded)
        assert key not in rounded['camera'][0]['missing']
        sample['first']-=1/30
        try:audit_camera(plan,rows,{})
        except ValueError as err:assert 'early camera reveal' in str(err)
        else:raise AssertionError('spoiler missed')
print('PASS 4 aligned films, 4 missing cues, 2 early reveals')
