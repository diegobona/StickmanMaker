"""Opt-in isolated IP15e CLI. Uses the same SDK implementation as the website."""
import argparse
import asyncio
import os
from pathlib import Path
import secrets
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web/animation'))
from sdk_session import HOME, event, ledger, run, save, workshop


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--paid',action='store_true',required=True)
    p.add_argument('--resume',action='store_true')
    p.add_argument('input',type=Path)
    p.add_argument('result',type=Path)
    args=p.parse_args()
    os.umask(0o077)
    spec=ledger.read(args.input)
    assert spec['seconds']==60 and workshop.budget(spec['seconds'])['limit']==3
    if args.resume:
        root=Path((args.result/'workspace.txt').read_text())
        assert root.resolve().parent.parent==HOME/'animation-jobs' and ledger.read(root/'input.json')==spec
        assert not (root/'answer.json').exists()
    else:
        root=HOME/'animation-jobs'/secrets.token_hex(32)/str(uuid.uuid4())
        args.result.mkdir(parents=True,exist_ok=False)
        (args.result/'workspace.txt').write_text(str(root))
        for name in ('work','calls','charges','empty','app','sessions','art','media'):
            (root/name).mkdir(parents=True)
        (root/'work').chmod(0o755)
        os.chown(root/'work',65534,65534)
        save(root/'input.json',spec)
    start=time.time()
    prefix=f'resume-{int(start)}-' if args.resume else ''
    save(root/(prefix+'started.json'),dict(at=start))
    try:
        asyncio.run(run(root,args.resume))
    finally:
        elapsed=round(time.time()-start,2)
        save(root/(prefix+'elapsed.json'),dict(seconds=elapsed))
        event('exit',seconds=elapsed)
