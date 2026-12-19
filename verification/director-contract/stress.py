"""Verify that recovery preserves the script and the exact range of the injected fault."""
from collections import Counter
from pathlib import Path
import json
import sys
from story.planner import build
from characters import resolve_cast

base=Path(__file__).resolve().parent
old=base.parent/'first-pass'
def read(path):
    return json.loads(path.read_bytes())
stats=Counter()
scripts=read(old/'stories.json')
seen=set()
for line in sys.stdin:
    sample=json.loads(line)
    code,i=sample['id'],sample['i']
    assert (code,i) not in seen
    seen.add((code,i))
    if sample['linked']:
        stats['linked']+=1
        continue
    src=old/'runs'/code
    ws=read(src/'timeline.json')['words']
    marks=[dict(word=w['w'],a=w['a'],b=w['b']) for w in ws]
    text=scripts[code][1]
    story=sample['story']
    cast=resolve_cast(read(src/'report.json')['cast'])
    p=build(text,marks,story=story,cast=cast)
    assert p['planner']=='partial'
    assert ' '.join(c['text'] for c in p['captions'])==text
    assert ' '.join(s['text'] for s in p['shots'])==text
    beats=story['beats']
    lo=beats[i]['start']
    hi=beats[i+1]['start'] if i+1<len(beats) else len(ws)
    assert [w for w in p['warnings'] if w['code']=='planner_partial']==[
        dict(code='planner_partial',index=i,start=lo,stop=hi)]
    assert not any(s['start']<k<s['stop'] for k in (lo,hi) for s in p['shots'])
    stats['partial']+=1
assert stats['linked'] and stats['partial']
assert len(seen)==sum(len(read(p)['plan'].get('beats',[])) for p in (base/'runs').glob('*.json'))
print('PASS',len(seen),'faults',dict(stats))
