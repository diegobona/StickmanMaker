"""Offline replay of earlier accepted website exports with the current renderer.

Run inside the renderer environment. Pass one or more verification directories.
Never regenerate a missing image, replace a reference movie, or contact a provider.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def stream(path, selector):
    return subprocess.check_output(['ffmpeg','-v','error','-i',str(path),'-map','0:'+selector,
                                    '-c','copy','-f','hash','-'],text=True,timeout=60).strip()


def replay(root,renderer):
    ref=root/'after'
    original,=(ref/'runs').glob('*/film.mp4')
    report=json.loads(original.with_name('report.json').read_bytes())
    if digest(original)!=report['sha256']:
        raise ValueError('reference movie changed')
    with TemporaryDirectory() as scratch:
        work=Path(scratch)
        for name in ['voice.wav','input.json']:
            shutil.copyfile(ref/'replay'/name,work/name)
        (work/'backgrounds').mkdir()
        for file in (ref/'replay'/'backgrounds').glob('*.img'):
            shutil.copyfile(file,work/'backgrounds'/file.name)
        for options in [('--backdrops',),()]:
            subprocess.run([sys.executable,str(renderer/'render.py'),*options],cwd=work,check=True,
                           stdout=subprocess.DEVNULL,timeout=600)
            if options and json.loads((work/'background-inventory.json').read_bytes())['missing']:
                raise ValueError('reference image unavailable locally')
        actual=work/'film.mp4'
        same=dict(movie=digest(actual)==report['sha256'],
                  video=stream(actual,'v')==stream(original,'v'),
                  audio=stream(actual,'a')==stream(original,'a'),
                  subtitles=digest(work/'captions.srt')==digest(original.with_name('captions.srt')))
        print(root.name,same,flush=True)
        return all(same.values())


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--renderer',type=Path,default=Path('/app'))
    parser.add_argument('reference',nargs='+',type=Path)
    args=parser.parse_args()
    results=[replay(root.resolve(),args.renderer.resolve()) for root in args.reference]
    if not all(results):
        sys.exit('Review changed output against the approved original.')
