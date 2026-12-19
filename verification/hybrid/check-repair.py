"""Offline multi-scene regression for the queue. Never modifies a first-pass artifact."""
import subprocess, pathlib, json, shutil, tempfile, os, time
root=pathlib.Path(__file__).resolve().parent
stage=pathlib.Path('/app/vendor/engine/stage.cjs')
def data(p): return json.loads(p.read_bytes())

for name in ('s1','s2'):
    for file in ('input.json','voice.wav'):
        assert (root/'runs'/name/file).read_bytes()==(root/'recovered'/name/file).read_bytes()
    assert data(root/'recovered'/name/'timeline.json')==data(root/(name+'-snapshot')/'timeline.json')
    print('Identical source, voice and timeline',name)
for name,plate in [('p1','airport-terminal-day'),('g1','gym-day')]:
    with tempfile.TemporaryDirectory() as tmp:
        d=pathlib.Path(tmp)
        shutil.copyfile(root/'runs'/name/'timeline.json',d/'timeline.json')
        (d/'cast.json').write_text(json.dumps(data(root/'runs'/name/'report.json')['cast']))
        subprocess.run(['node',stage,'--probe'],cwd=d,check=True,timeout=22)
        rows=data(d/'motion.json')['byShot']
        assert all(x['background']==plate for x in rows),[x['background'] for x in rows]
        print(name,len(rows),'shots stay in',plate)
# Force an error *after* starting the encoder. Require a fast failure without a dangling pipe.
with tempfile.TemporaryDirectory() as tmp:
    d=pathlib.Path(tmp)
    for file in ('timeline.json','cast.json','sound.wav'):
        shutil.copyfile(root/'recovered/s1'/file,d/file)
    check=d/'vendor/engine/test-fail.cjs'
    check.parent.mkdir(parents=True)
    for child in stage.parent.iterdir():
        (check.parent/child.name).symlink_to(child)
    for child in ('story','node_modules','preview-cache'):
        (d/child).symlink_to('/app/'+child)
    source=stage.read_text()
    needle="const result=once(ff,'exit');try{"
    assert needle in source
    check.write_text(source.replace(needle,needle+"throw Error('injected drawing exception');"))
    t=time.monotonic()
    result=subprocess.run(['node',check],cwd=d,timeout=8,capture_output=True)
    assert result.returncode and b'injected drawing exception' in result.stderr,result.stderr[:450]
    print('Immediate encoder shutdown on drawing exception',round(time.monotonic()-t,2),'s')
