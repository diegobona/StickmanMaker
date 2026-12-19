"""Compare app-generated timelines and actual per-frame instrumentation with C08."""
from replay import build,resolve_cast,ROOT,SOURCE,read,stage
from hashlib import sha256
from collections import Counter
from tempfile import TemporaryDirectory
from pathlib import Path
import json

audit={}
warnings=Counter()
modes=Counter()
for d in sorted((ROOT/'after').glob('??')):
    name=d.name
    old=SOURCE/name
    for file in ('input.json','voice.wav','captions.srt'):
        assert (old/file).read_bytes()==(d/file).read_bytes(),(name,file)
    inp=read(d/'input.json')
    cast=resolve_cast(inp['cast'])
    plan=build(inp['text'],inp['words'],story=inp['storyboard'],cast=cast)
    assert plan==read(d/'timeline.json'),name
    assert plan['captions']==read(old/'timeline.json')['captions']
    assert plan['planner']=='structured'
    report=read(d/'report.json')
    assert report['cast']==read(old/'report.json')['cast']==cast
    assert report['sha256']==sha256((d/'film.mp4').read_bytes()).hexdigest()
    assert report['frames']==900 and report['seconds']==30
    assert report['levels']['speech']>0 and report['levels']['music']>0
    rows=read(d/'motion.json')['byShot']
    assert sum(r['frames'] for r in rows)==900
    with TemporaryDirectory() as folder:
        # Probe every frame with the final renderer. Stage scale differs during a
        # probe, so compare discrete events rather than sub-pixel coordinates.
        stage(Path(folder),plan,cast,'--probe')
        probe=read(Path(folder)/'motion.json')['byShot']
    for shot,row,observed in zip(plan['shots'],rows,probe,strict=True):
        assert shot['binding']!='unsupported'
        assert all(row.get(k)==observed.get(k) for k in ('frames','actor','mode','interaction','owner',
            'leadFrames','guestFrames','leadSpeaking','guestSpeaking','handFrames','sharedGrip','doorMin','doorMax')),(name,row,observed)
        assert row['frames']>0 and row['maxGripError']<=2 and row['maxFloorError']<=2
        assert row['maxStep']<=48 and row['objectBottom']<=690
        assert shot['ownerAfter']==row['owner']
        modes[shot['mode']]+=1
        if shot['mode'] in ('memory','message'):
            assert not row['speaking'] and not (row['guestFrames'] and row.get('leadFrames')),(name,row)
        if shot['mode']=='dialogue':
            for who in ('lead','guest'):
                assert bool(row.get(who+'Speaking'))==(shot['speaker'] in (who,'both')),(name,row)
        if shot['performer'] in ('lead','guest'):
            assert row.get(shot['performer']+'Frames')==row['frames'],(name,row)
        if shot['interaction']=='transfer':
            assert row['sharedGrip']>0 and row['startOwner']==shot['actor'] and row['endOwner']==shot['recipient']
        if shot['interaction']=='knock':
            assert row['doorMax']==0 and row['handFrames']
        if shot['interaction']=='open' and shot['item']=='door':
            assert row['doorMin']==0 and row['doorMax']==1 and row['handFrames']
    warnings.update(w['code'] for w in report['warnings'])
    audit[name]=rows
    print(name,'PASS',len(rows),'shots',report['elapsedSeconds']['qc'],'s',report['warnings'],flush=True)

def event(name,n,role,interaction):
    row=audit[name][n-1]
    assert (row['actor'],row['interaction'])==(role,interaction),row
    return row

assert event('w1',3,'guest','none')['action']=='show'
assert event('w1',4,'guest','none')['guestSpeaking']>0
assert event('w1',5,'guest','point')['item']=='electric-plug'
assert event('w2',1,'guest','none')['mode']==event('w2',2,'guest','none')['mode']=='message'
assert event('w2',6,'lead','none')['mode']=='memory'
assert event('w2',7,'guest','transfer')['endOwner']=='lead'
assert event('w2',8,'guest','none')['guestSpeaking']>0
assert event('w2',11,'lead','carry')['item']=='notebook'
assert event('s1',1,'lead','none')['owner']=='table'
assert event('s1',2,'lead','pickup')['owner']=='lead'
assert event('s1',3,'lead','carry')['item']=='wallet'
assert event('s1',4,'guest','none')['owner']=='lead'
assert event('s2',4,'lead','knock')['doorMax']==0
assert event('s2',5,'guest','open')['doorMax']==1
assert event('p1',1,'guest','pass')['leadFrames']>0
assert event('g2',8,'guest','none')['guestSpeaking']>0
assert len(audit)==10 and sum(modes.values())==97
assert set(warnings)<= {'background_fallback'}
print('PASS 9000 frames',modes,warnings)
(ROOT/'audit.json').write_text(json.dumps(dict(modes=modes,warnings=warnings,films=audit),indent=2))
