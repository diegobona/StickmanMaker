"""This file is piped to isolated Python inside the animation sandbox."""
import base64
import json
import os
from pathlib import Path
import tempfile


def apply_changes(encoded):
    rows=json.loads(base64.b64decode(encoded))
    originals={}
    spans={}
    root=Path('/work')
    for n,(name,before,after) in enumerate(rows,1):
        if before==after:
            continue
        path=root/name
        if (not path.is_relative_to(root) or '..' in path.parts or
                any(p.is_symlink() for p in (path,*path.parents)) or not path.is_file()):
            raise SystemExit(f'Edit {n}: choose a regular file inside /work')
        if path not in originals:
            originals[path]=path.read_bytes()
        data=originals[path]
        needle=before.encode()
        start=data.find(needle)
        if not needle or start<0 or data.find(needle,start+1)!=-1:
            raise SystemExit(f'Edit {n}: unchanged. Include unique context from the original file.')
        spans.setdefault(path,[]).append((start,start+len(needle),after.encode()))

    updated={}
    for path,edits in spans.items():
        pieces=[]
        cursor=0
        for start,end,replacement in sorted(edits):
            if start<cursor:
                raise SystemExit(f'Overlapping edits in {path}. All files unchanged.')
            pieces.extend((originals[path][cursor:start],replacement))
            cursor=end
        updated[path]=b''.join([*pieces,originals[path][cursor:]])

    # Stage every replacement before committing. Keep links to the original
    # files so an error partway through the rename loop can be rolled back.
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        staged={}
        committed=[]
        for i,(path,data) in enumerate(updated.items()):
            out=Path(tmp)/str(i)
            out.write_bytes(data)
            out.chmod(path.stat().st_mode & 0o777)
            backup=out.with_suffix('.bak')
            os.link(path,backup)
            staged[path]=(out,backup)
        try:
            for path,(out,backup) in staged.items():
                os.replace(out,path)
                committed.append(path)
        except OSError:
            for path in reversed(committed):
                os.replace(staged[path][1],path)
            raise
    count=sum(map(len,spans.values()))
    print(f'Applied {count} edits in {len(updated)} files. Skipped {len(rows)-count} identical edits.')
