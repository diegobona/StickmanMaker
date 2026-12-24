"""Repack the verified, disconnected IP38 image as smaller OCI layers, without changing its files."""
from pathlib import Path
import hashlib, tarfile, sys, json, subprocess, tempfile, concurrent.futures
out=Path('.tools/ip39')
out.mkdir(exist_ok=True,parents=True)
def sha(path):
    with path.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def pack(layer):
    dest=out/layer.stem
    dest.with_suffix('.diff').write_text(sha(layer))
    with dest.with_suffix('.gz').open('wb') as f:
        subprocess.run(['gzip','-n','-3','-c',str(layer)],stdout=f,check=True)
def repack(image):
    f=image/'blobs/sha256/1651b1fd4820448613fd6f50c049dfa04c9850f993b7b8563e6f00f20d50d0a4'
    assert sha(f)==f.name
    with tempfile.TemporaryDirectory() as tmp, concurrent.futures.ThreadPoolExecutor(5) as pool,tarfile.open(f) as src:
        layer=None
        tasks=[]
        for member in src:
            if not layer or (layer.offset+member.size>105*1024**2 and layer.offset>0):
                if layer:
                    layer.close()
                    tasks.append(pool.submit(pack,path))
                path=Path(tmp)/('sys%02d.tar'%len(tasks))
                layer=tarfile.open(path,'w')
            layer.addfile(member,src.extractfile(member) if member.isfile() else None)
        layer.close()
        tasks.append(pool.submit(pack,path))
        for t in tasks: t.result()
        (out/'layers.json').write_text(json.dumps(['sys%02d'%i for i in range(len(tasks))]))
if __name__=='__main__': repack(Path(sys.argv[1]))
