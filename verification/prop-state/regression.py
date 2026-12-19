"""Compare against the C14b offline baseline without modifying its output."""
from pathlib import Path
import json
import re
import sys
from collections import Counter

from story.prop_state import check_results
base=Path(__file__).resolve().parent
previous=base.parent/'attribution'
sys.path.insert(0,str(previous))
from compare import expected,read,replay,verify_frames,score,prior


def run(app):
    scripts=read(prior.parent/'first-pass/stories.json')
    totals=Counter()
    result={}
    for k,(_,text) in scripts.items():
        if not re.fullmatch('[A-G][12]',k) or k=='E1':
            continue
        data=read(prior/'runs'/f'{k}.json')
        playback=replay(app,k,text,data['plan'],output=base/'review')
        orig=read(previous/'review'/k/'timeline.json')
        new=read(base/'review'/k/'timeline.json')
        rows=read(base/'review'/k/'motion.json')['byShot']
        check_results(new,rows)
        assert new['captions']==orig['captions'] and new['attribution']==orig['attribution']
        assert score(k,text,new)==expected.get(k,'')
        verify_frames(new,rows,expected.get(k,''))
        if k in ('G1','G2'):
            assert all(r.get('leadFrames',0) and not r['guestFrames'] for r in rows)
        shots=[s for s in new['shots'] if 'handling' in s]
        events=[e for s in shots for e in s['handling']['events']]
        warns=[w for w in new['warnings'] if w['code'].startswith('prop_')]
        counts=dict(frames=playback['frames'],shots=len(rows),handled=len(shots),events=len(events),
                    warnings=len(warns),quotes=len(expected.get(k,'')))
        gaps=[(r['n'],r['maxGripError'],r['maxFloorError'],r.get('maxSupportError',0)) for r,s in zip(rows,new['shots'],strict=True)
              if 'handling' in s and max(r['maxGripError'],r['maxFloorError'],r.get('maxSupportError',0))>2]
        print(k,len(events),'events',warns,gaps,flush=True)
        assert not gaps and all(w['code']!='prop_result_missing' for w in warns)
        result[k]=dict(counts,issues=warns)
        totals.update(counts)
    assert len(result)==13
    (base/'comparison.json').write_text(json.dumps(result,indent=2))
    print('PASS',dict(totals))

if __name__=='__main__':
    run(Path(sys.argv[1]).resolve())
