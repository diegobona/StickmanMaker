"""Read only the isolated local site database. Do not save accounts, keys or signed URLs."""
from pathlib import Path
import json,sqlite3,sys
root=Path(__file__).resolve().parent
dbpath=Path(sys.argv[1]).resolve()
db=sqlite3.connect('file:'+str(dbpath)+'?mode=ro',uri=True)
db.row_factory=sqlite3.Row
stories=json.loads((root/'stories.json').read_bytes())
rows=list(db.execute("""SELECT j.id,j.state,j.tries,j.error,r.script,r.character_version,t.state settlement,
    t.units,t.completed-t.created processing FROM sm_jobs j JOIN sm_revisions r ON j.revision_id=r.id
    JOIN starter_tasks t ON t.id=j.charge_id ORDER BY t.created"""))
assert len(rows)<=16
snapshot={}
images=0
for row in rows:
    key=next(name for name,(_,s) in stories.items() if s==row['script'])
    assert key not in snapshot
    folder=root/'runs'/key
    web=json.loads((folder/'web.json').read_bytes())
    assert web.get('id',row['id'])==row['id'] and row['character_version']==2
    files={r['name']:r['size'] for r in db.execute('SELECT name,size FROM sm_artifacts WHERE job_id=?',[row['id']])}
    attempts=[dict(x) for x in db.execute("""SELECT slot,plate,state,estimated_micro_cny,settled_micro_cny,
            finished-started seconds FROM sm_image_attempts WHERE job_id=? ORDER BY slot""",[row['id']])]
    images+=len(attempts)
    snapshot[key]={**{k:row[k] for k in row.keys() if k not in ('id','script')},'bytes':files,'images':attempts}
    if web['state'] in ('ready','failed'):
        assert row['state']==web['state']
        if row['state']=='ready':
            assert row['settlement']=='spent' and row['units']==30
            for f,n in files.items():
                if (folder/f).exists():assert (folder/f).stat().st_size==n
assert images<=16
(root/'ledger.json').write_text(json.dumps(snapshot,indent=2))
print('Website jobs',len(rows),'ready',sum(r['state']=='ready' for r in rows),'attempts',sum(r['tries'] for r in rows),'image requests',images)
