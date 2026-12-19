"""Check each of the ten replays against its frozen script, speaker and subtitle file."""
from hashlib import sha256
import json
from replay import here, original, read, build, resolve_cast
from collections import Counter

rows=[]
problems=Counter()
for d in sorted((here/'after').glob('??')):
    source=original(d.name)
    data=read(d/'input.json')
    for file in ('input.json','voice.wav','captions.srt'):
        assert (d/file).read_bytes()==(source/file).read_bytes(),(d,file)
    report=read(d/'report.json')
    timeline=read(d/'timeline.json')
    old=read(source/'timeline.json')
    assert timeline==build(data['text'],data['words'],story=data['storyboard']),d
    assert timeline['planner']=='structured'
    assert timeline['captions']==old['captions']
    assert report['cast']==resolve_cast(data.get('cast'))==read(source/'report.json')['cast']
    assert report['sha256']==sha256((d/'film.mp4').read_bytes()).hexdigest()
    assert report['frames']==900 and report['seconds']==30
    track=read(d/'motion.json')['byShot']
    assert sum(x['frames'] for x in track)==900
    assert all(x['frames']>0 and x['maxGripError']<=2 and x['maxFloorError']<=2 for x in track)
    assert len(track)==report['shots']==len(old['shots'])
    before=read(here/'before'/d.name/'labels.json')
    after=read(d/'labels.json')
    assert not after['labels'] and after['calls']>=report['frames']
    assert not any(x['binding']=='unsupported' for x in timeline['shots'])
    issues=[w['code'] for w in report['warnings']]
    problems.update(issues)
    row={'film':d.name,'shots':len(track),'before':before['labels'],'after':after['labels'],
         'calls':after['calls'],'frames':report['frames'],'seconds':report['elapsedSeconds']['qc'],
         'warnings':report['warnings'],'sha256':report['sha256']}
    rows.append(row)
    print(d.name,len(track),'shots,',len(row['before']),'to 0,',row['seconds'],'s',issues)
assert len(rows)==10 and sum(r['shots'] for r in rows)==97
assert sum(len(r['before']) for r in rows)==20
assert set(problems)<= {'background_fallback','spatial_approximation'},problems
(here/'audit.json').write_text(json.dumps(rows,indent=2))
print('PASS',sum(r['frames'] for r in rows),'frames,',sum(r['calls'] for r in rows),'canvas text calls,',problems)
