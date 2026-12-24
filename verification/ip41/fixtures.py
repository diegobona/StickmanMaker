"""Build test client payloads outside the deployment directory."""
from pathlib import Path
import tarfile,base64,json,hashlib,uuid
root=Path('.tools/ip41')
for sample in ('a439db20','b9b4b607'):
    archive=Path('.tools/ip39')/(sample+'.tgz')
    with tarfile.open(archive) as tar:
        story=json.load(tar.extractfile('record.json'))['story']
        film={k:story[k] for k in ('seconds','script','background','characters','style','ratio')}
        film['images']=[dict(id=k,data=base64.b64encode(tar.extractfile(name).read()).decode()) for k,name in story['portraits'].items()]
    draft=dict(idea=story['background'][:450] or 'offline',targetSeconds=story['seconds'],roles=[],roleInstructions='')
    obj=dict(film=film,draft=draft,bytes=archive.stat().st_size)
    (root/(sample+'.json')).write_text(json.dumps(obj,ensure_ascii=False))
    if sample=='a439db20':
        did=str(uuid.uuid4())
        film.update(draftCredit=30,draftId=did)
        (root/'offline.json').write_text(json.dumps(dict(owner=str(uuid.uuid4()),draftId=did,filmId=str(uuid.uuid4()),draft=draft,film=film)))
