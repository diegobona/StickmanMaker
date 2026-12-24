"""Offline only. Replay registered inputs in the existing private studio."""
import hashlib, json, os, shlex, shutil, sys, tempfile, uuid, tarfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'web/animation'))
import sdk_export, studio_run, local

def sha(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def run(prefix, reference=None):
    job, = local.STORE.glob('*/'+prefix+'*')
    plan=json.loads((job/'export.json').read_text())
    story=json.loads((job/'script.json').read_text())
    assert story['pipeline']==7 and plan['argv'][0]=='node'
    base=local.STORE/(uuid.uuid4().hex*2)
    work=base/str(uuid.uuid4())/'work'
    work.mkdir(parents=True)
    try:
        paths=plan['inputs']+list(story['portraits'].values())
        assert sdk_export.recipe(job/'work',plan['argv'],plan['inputs'])==plan
        sdk_export.version(job/'work',paths)
        for rel in paths:
            rel=sdk_export.relative(rel)
            src=job/'work'/rel
            dest=work/rel
            dest.parent.mkdir(exist_ok=True,parents=True)
            if src.is_dir(): shutil.copytree(src,dest)
            else: shutil.copyfile(src,dest)
        refs={name:sha(job/name) for name in story['portraits'].values()}
        assert all(sha(work/name)==value for name,value in refs.items())
        for item in [work,*work.rglob('*')]:
            os.chown(item,65534,65534)
        if reference:
            assert len(os.sched_getaffinity(0))=={3:2,4:4}[reference]
            log=studio_run.execute(work,shlex.join(plan['argv']))
            if not log.startswith('exit 0\n'): raise RuntimeError(log[-450:])
            name=prefix+'-s'+str(reference)
            print(name,sha(work/'movie.mp4'),flush=True)
            shutil.copyfile(work/'movie.mp4',ROOT/'.tools/a05'/('control-'+name+'.mp4'))
            return
        shutil.copyfile(Path(__file__).with_name('text.cjs'),work/'text.cjs')
        cmd=shlex.join(['node','-r','/work/text.cjs',*plan['argv'][1:]])
        log=studio_run.execute(work,'TEXT_CAPTURE=1 '+cmd)
        print(prefix,log[-450:],flush=True)
        if not log.startswith('exit 0\n'): raise RuntimeError('text capture failed')
        assert sha(work/'movie.mp4') == sha(job/'movie.mp4')
        (work/'movie.mp4').unlink()
        assert sdk_export.version(work,plan['inputs'])==plan['version']
        out=ROOT/'.tools/a05'
        out.mkdir(exist_ok=True,parents=True)
        files=[p for p in work.rglob('*') if p.is_file() and p.name!='text.cjs']
        meta=dict(argv=plan['argv'],refs=refs,original=sha(job/'movie.mp4'),
                  files={str(p.relative_to(work)):sha(p) for p in files})
        with tarfile.open(out/(prefix+'.tgz'),'w:gz',compresslevel=4) as t:
            for p in files:t.add(p,str(p.relative_to(work)))
        (out/(prefix+'.json')).write_text(json.dumps(meta))
        print(prefix,'prepared', (out/(prefix+'.tgz')).stat().st_size,flush=True)
        log=studio_run.execute(work,cmd)
        print(prefix,log[-400:],flush=True)
        assert log.startswith('exit 0\n') and sha(work/'movie.mp4')==meta['original'], 'replay differs'
        print(prefix,'label replay exact',flush=True)
    finally:
        shutil.rmtree(base)

if __name__=='__main__':
    run(sys.argv[1],int(sys.argv[2]) if len(sys.argv)>2 else None)
