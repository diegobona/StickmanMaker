"""Offline audit of the 32 settled records. No provider imports, secrets, or request IDs in the CSV."""
import csv
import json
from pathlib import Path
import statistics

HERE=Path(__file__).resolve().parent
STORE=HERE.parents[1]/'.tools/ip20g'
rows=[json.loads(p.read_bytes()) for p in STORE.glob('??-?.json')]
rows.sort(key=lambda r:r['started'])
assert len(rows)==32 and len({r['request_id'] for r in rows})==32
assert len({r['digest'] for r in rows})==32
assert len(set(json.loads((STORE/'plan.json').read_bytes())['tags'].values()))==4
for r in rows:
    assert r['state']=='settled' and r['http']==200 and r['ok'] and r['finish'].lower()=='stop'
    assert r['prompt']==r['billPrompt'] and r['output']==r['billOutput']
    assert r['billHit'] is not None and 0<=r['billHit']<=r['billPrompt']
    assert r['hit'] is None or r['hit']==r['billHit']
    assert (r.get('billImage') or 0)==(0 if r['group']=='A' else 1080)
    price=(r['billPrompt']*1.05-r['billHit']*.9975+r['billOutput']*5.25)/1e6
    assert abs(r['paid']-price)<.000001
for n in range(1,9):
    group=[r for r in rows if r['turn']==n]
    assert sorted(r['group'] for r in group)==list('ABCD')
    assert len({r['billPrompt'] for r in group if r['group']!='A'})==1
paid=sum(r['paid'] for r in rows)
assert paid<=.50
print('total',round(paid,7),'elapsed',round(rows[-1]['started']+rows[-1]['seconds']-rows[0]['started'],1))
def rate(a):
    return 100*sum(r['billHit'] for r in a)/sum(r['billPrompt'] for r in a)
for g in 'ABCD':
    a=[r for r in rows if r['group']==g]
    print(g, [r['billHit'] for r in a],sum(r['billPrompt'] for r in a),sum(r['billHit'] for r in a),
          sum(r['billOutput'] for r in a),'%.3f%% %.3f%% %.7f mean %.3f median %.3f'%(
              rate(a),rate(a[1:]),sum(r['paid'] for r in a),statistics.mean(r['seconds'] for r in a),
              statistics.median(r['seconds'] for r in a)))
fields='group turn prompt image hit output billPrompt billImage billHit billOutput seconds paid state'.split()
with (HERE/'receipts.csv').open('w',encoding='utf8',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=fields,extrasaction='ignore',lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
