"""Package only recorded script + final export, with the checked A05 source archive."""
import io,json,hashlib,tarfile
from pathlib import Path
root=Path('.tools/ip39')
store=Path.home()/'.local/share/stickman-local-5194/animation-jobs'
meta={}
for prefix in ('a439db20','b9b4b607'):
    job,=store.glob('*/'+prefix+'*')
    turns=[json.loads(f.read_bytes()) for f in sorted(job.glob('turn-???.json'))]
    last=turns[-2]['tool_calls'][0]['function']
    assert last['name']=='export_movie'
    recipe=json.loads(last['arguments'])
    export=json.loads((job/'export.json').read_bytes())
    assert recipe['argv']==export['argv']
    story=json.loads((job/'script.json').read_bytes())
    assert story['pipeline']==7
    data=dict(story=story,export=export,answer=turns[-1]['content'] or 'done')
    archive=root/(prefix+'.tgz')
    verified=json.loads((Path('.tools/a05')/(prefix+'.json')).read_bytes())
    with tarfile.open(Path('.tools/a05')/(prefix+'.tgz'),'r:gz') as source,tarfile.open(archive,'w:gz',compresslevel=1) as out:
        for tar in source:
            raw=source.extractfile(tar).read()
            assert tar.isfile() and tar.name in verified['files'] and hashlib.sha256(raw).hexdigest()==verified['files'][tar.name]
            assert 'movie.mp4' not in tar.name and not Path(tar.name).is_absolute() and '..' not in Path(tar.name).parts
            out.addfile(tar,io.BytesIO(raw))
        record=json.dumps(data).encode()
        f=tarfile.TarInfo('record.json')
        f.size=len(record)
        out.addfile(f,io.BytesIO(record))
    meta[prefix]=dict(bytes=archive.stat().st_size,sha=hashlib.sha256(archive.read_bytes()).hexdigest())
    print(prefix,meta[prefix]['bytes'],len(turns))
(root/'cases.json').write_text(json.dumps(meta))
