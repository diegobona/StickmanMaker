"""Build an offline, event-aligned view of existing web exports. No rendering."""
import json,hashlib
from pathlib import Path
root=Path(__file__).resolve().parent
def read(p):return json.loads(p.read_bytes())
timing=read(root/'comparison.json')
rows=[]
for k,(title,script) in read(root/'stories.json').items():
    f=root/'runs'/k
    web=read(f/'web.json')
    assert hashlib.sha256(script.encode()).hexdigest()==web['source']
    job=read(root/'ledger.json')[k]
    p=read(f/'provider.json')
    u=p['usage']
    assert job['tries']==1 and job['images']==[]
    cost=(u['input']-.98*u['hit']+4*u['output'])/1e6
    idea,result,indices=timing['notes'][k]
    if web['state']=='ready':
        report=read(f/'report.json')
        assert report['frames']==900 and report['seconds']==30
        assert hashlib.sha256((f/'film.mp4').read_bytes()).hexdigest()==report['sha256']
        data=read(f/'timeline.json')
        assert ' '.join(w['w'] for w in data['words'])==script
        shots=data['shots']
        assert len(indices)==len(timing['events']) and sorted(indices)==indices and min(indices)>=1 and max(indices)<=len(shots)
        points=[dict(i=i,start=shots[i-1]['at'],stop=shots[i-1]['end'],text=shots[i-1]['text']) for i in indices]
    else:
        assert not indices and job['settlement']=='released'
        points=[]
    rows.append(dict(k=k,script=script,title=title,idea=idea,result=result,points=points,
                     cost=cost,elapsed=web['seconds'],error=web.get('error'),reason=p.get('error')))
for t,*rest in timing['events']:
    assert (root/'evidence'/f'C1-{t}.jpg').exists()
template=(root/'template.html').read_text('utf8')
(root/'index.html').write_text(template.replace('__DATA__',json.dumps(dict(rows=rows,**timing),ensure_ascii=False).replace('</','<\\/')),encoding='utf8')
print(len(rows),sum(r['cost'] for r in rows))
