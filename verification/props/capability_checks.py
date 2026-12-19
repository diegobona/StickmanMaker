"""C14g: no provider calls, no old test output overwritten."""
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
import json,sys,subprocess,importlib.util
from story.prop_state import check_results
from story.capabilities import report_assets, explain
from story.prop_world import validate

base=Path(__file__).resolve().parent
app=Path(sys.argv[1]).resolve()
spec=importlib.util.spec_from_file_location('prop_suite',base.parent/'prop-state'/'check.py')
suite=importlib.util.module_from_spec(spec)
spec.loader.exec_module(suite)
suite.base=base/'capability-tests'
read=lambda p:json.loads(p.read_bytes())
def inspect(text,expected=None,requests=()):
    plan,cast=suite.compile_text(text)
    events=suite.events(plan)
    assert ' '.join(w['w'] for w in plan['words'])==text
    assert ' '.join(c['text'] for c in plan['captions'])==text
    if expected is not None:
        assert ' '.join(e['kind'] for e in events)==expected,(text,[e['kind'] for e in events],plan['warnings'])
    assert plan.get('propRequests',[])==list(requests),(text,plan.get('propRequests'))
    for e in events:
        validate(e['before'])
        validate(e['after'])
    return plan,cast

samples=[
 ('I grasp a pencil. I jiggle it. I hand it to her. She rotates it. She sets it on the desk.',
  'pickup shake transfer spin place'),
 ('I hold an apple. I raise it. I tilt it. I lower it. I wave it. I put it on the table.',
  'hold raise tilt lower wave place'),
 ('I pick up a key. I put it on the table. I examine the key. I stow it in a backpack. I close the backpack.',
  'pickup place pickup inspect store close'),
 ('I open a backpack. Inside I find a smaller box. I open it. I discover an even smaller case. I open the last case.',
  'open unpack open unpack open'),
 ('I pick up a coin. I do not shake it. I pass it to her. She twirls it. She gives it back to me.',
  'pickup transfer spin transfer'),
]
for n,(text,kinds) in enumerate(samples,1):
    p,cast=inspect(text,kinds)
    assert not any(w['code']=='action_gap' for w in p['warnings']),p['warnings']
    rows=suite.draw(app,p,cast,n)
    check_results(p,rows)
    assert not any(w['code']=='prop_result_missing' for w in p['warnings']),p['warnings']
    if n==1:
        # Keep grip and final pose intact. A completely still object must fail.
        changed=deepcopy(rows)
        for row in changed:
            for mark in row.get('effects',{}).values():mark.pop('motion',None)
        mutation=deepcopy(p)
        check_results(mutation,changed)
        assert {w['term'] for w in mutation['warnings'] if w['code']=='prop_result_missing'}=={'shake','spin'}
    assert all(r['maxGripError']<=2 and r.get('maxSupportError',0)<=2 for r in rows)
    if n==4:
        assert len({e['key'] for e in suite.events(p) if e['kind']=='open'})==3
    print(n,kinds,flush=True)

for text in [
 'I never hold a metronome.', 'I refuse to shake a sextant.', 'If I hold a gyroscope, I laugh.',
 'I do not pick up a metronome.', 'I might lift a sundial.', 'Can I take a gyroscope?',
 'She says, "I pick up a metronome."', 'I pick up two gyroscopes.', 'I take a deep breath.',
 'I wave my hand. I shake my head.', 'I hold a meeting.', 'I set a goal.', 'I pick up London.',
]:
    p,_=inspect(text)
    assert not any(e['kind'] in ('shake','wave') for e in suite.events(p))
for text,kinds,asset in [
 ('I grasp an ocarina. I stow it in a backpack. I close the bag. I open it. I take the ocarina out of the bag.',
  'pickup store close open extract','prop-ocarina'),
 ('I pick up a tuning fork. I wave it. I pass it to you.','pickup wave transfer','prop-tuning-fork'),
 ('I hold a gyroscope. I rotate it. I put it on the floor. I examine it.',
  'hold spin place pickup inspect','prop-gyroscope'),
]:
    p,cast=inspect(text,kinds,[asset])
    events=suite.events(p)
    assert len({e['key'] for e in events if e['after'][e['key']]['asset']==asset})==1
    for reason in ['disabled','rejected','invalid','unavailable','timeout','limit']:
        report={'warnings':[]}
        report_assets(p,[{} for s in p['shots']],report,{asset:reason})
        explain(p,report)
        assert len(report['warnings'])==1 and report['warnings'][0]['original']
        if reason=='limit':assert report['warnings'][0]['code']=='sprite_limit'
p,_=inspect('I hold a pencil. I pick up an ocarina. I tilt it.','hold')
assert {w['code'] for w in p['warnings']} >= {'prop_conflict','prop_ambiguous'}
for text,code in [('I hold a key. I polish it.','action_gap'),('I engrave a coin.','action_gap'),
                  ('I tip water out of my boot.','flow_gap'),('I fold a key.','prop_unsupported')]:
    p,_=inspect(text)
    explain(p,p)
    assert any(w['code']==code and w.get('original') for w in p['warnings']),p['warnings']

with TemporaryDirectory() as td:
    d=Path(td)
    (d/'props').mkdir()
    create="""const {createCanvas}=require('@napi-rs/canvas'),fs=require('node:fs');
const s=createCanvas(940,1672),c=s.getContext('2d')
c.fillStyle='white';c.fillRect(0,0,940,1672)
const save=key=>fs.writeFileSync('props/prop-'+key+'.img',s.toBuffer('image/png'))
save('blank')
c.fillStyle='#112237';c.fillRect(170,440,600,800)
c.fillStyle='white';c.fillRect(270,540,400,600);save('dial')
c.fillStyle='#112237';c.fillRect(0,440,260,440);save('clipped')"""
    subprocess.run(['node','-e',create],cwd=d,check=True)
    for key in ('blank','dial','clipped','../../unsafe'):
        r=subprocess.run(['node',app/'story'/'cutout.cjs','prop-'+key],cwd=d)
        assert (r.returncode==0)==(key=='dial')
    subprocess.run(['node','-e',"""const {loadImage,createCanvas}=require('@napi-rs/canvas')
loadImage('props/prop-dial.png').then(img=>{
const c=createCanvas(384,384).getContext('2d');c.drawImage(img,0,0)
if(c.getImageData(144,192,1,1).data[3]!==255)process.exit(1)
})"""],cwd=d,check=True)
print('PASS 5 changed scripts, 4500 frames, 13 exclusions, 3 unknown props, 18 delivery failures, collision, 4 gaps, matte boundary checks')
