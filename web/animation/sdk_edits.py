"""This file is piped to isolated Python inside the animation sandbox."""
import base64
import difflib
import json
import os
from pathlib import Path
import re
import tempfile


def locate(data,needle):
    """Prefer literal bytes. Only relax CRLF and spaces before a newline."""
    start=data.find(needle)
    if start>=0:
        return start,start+len(needle),data.find(needle,start+1)
    if b'\n' in needle and needle.strip():
        lines=needle.replace(b'\r\n',b'\n').split(b'\n')
        pattern=b''.join(re.escape(line.rstrip(b' \t'))+rb'[ \t]*\r?\n'
                         for line in lines[:-1])+re.escape(lines[-1])
        find=re.compile(pattern).search
        hit=find(data)
        if hit:
            other=find(data,hit.start()+1)
            return hit.start(),hit.end(),other.start() if other else -1
    return -1,-1,-1


def already_present(data,needle,replacement):
    """A target substring elsewhere is insufficient evidence of a replay."""
    if not replacement.strip():
        return -1
    start=data.find(replacement)
    end=start+len(replacement)
    if start<0 or data.find(replacement,start+1)>=0:
        return -1
    if start and data[start-1:start]!=b'\n':
        return -1
    if end<len(data) and not replacement.endswith(b'\n') and data[end:end+1] not in (b'\r',b'\n'):
        return -1
    shared=set(needle.splitlines()).intersection(replacement.splitlines())
    return start if any(line.strip() for line in shared) or data.rstrip(b'\r\n')==replacement.rstrip(b'\r\n') else -1


def hint(data,needle,start,second):
    """Approximate text is for diagnostics only. Never use it to choose an edit."""
    if start>=0:
        return 'matches at '+', '.join('L%d'%(data.count(b'\n',0,p)+1) for p in (start,second))
    lines=data[:512000].splitlines()
    want=next((s[:160] for s in needle.splitlines() if s.strip()),b'')
    excerpts=[line[:160] for line in lines]
    closest=difflib.get_close_matches(want,excerpts,n=1,cutoff=.45) if want else []
    if not closest:
        return 'no nearby line'
    i=excerpts.index(closest[0])
    return 'near '+', '.join('L%d %s'%(j+1,json.dumps(excerpts[j].decode('utf8','replace'),ensure_ascii=False))
                             for j in range(max(0,i-1),min(len(lines),i+2)))


def apply_changes(encoded):
    rows=json.loads(base64.b64decode(encoded))
    originals={}
    spans={}
    seen=set()
    errors=[]
    replayed=duplicates=0
    root=Path('/work')
    for n,(name,before,after) in enumerate(rows,1):
        if before==after:
            continue
        path=root/name
        if ('\0' in name or not path.is_relative_to(root) or '..' in path.parts or
                any(p.is_symlink() for p in (path,*path.parents)) or not path.is_file()):
            errors.append((n,'choose a regular file inside /work',''))
            continue
        if (path,before,after) in seen:
            duplicates+=1
            continue
        seen.add((path,before,after))
        if path not in originals:
            originals[path]=path.read_bytes()
        data=originals[path]
        needle=before.encode()
        if not needle:
            errors.append((n,'empty original',''))
            continue
        replacement=after.encode()
        if b'\r\n' in data and data.count(b'\n')==data.count(b'\r\n'):
            replacement=replacement.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
        start,end,second=locate(data,needle)
        if second<0 and (start<0 or needle in replacement):
            existing=already_present(data,needle,replacement)
            if existing>=0 and (start<0 or existing<=start<end<=existing+len(replacement)):
                replayed+=1
                start=existing
                end=start+len(replacement)
        if start<0 or second>=0:
            errors.append((n,'missing' if start<0 else 'ambiguous',
                           json.dumps(name,ensure_ascii=False)+' '+hint(data,needle,start,second)))
            continue
        spans.setdefault(path,[]).append((start,end,replacement,n))

    updated={}
    for path,edits in spans.items():
        pieces=[]
        cursor=0
        for start,end,replacement,n in sorted(edits):
            if start<cursor:
                errors.append((n,f'Overlapping edit {previous}',str(path)))
                continue
            pieces.extend((originals[path][cursor:start],replacement))
            cursor=end
            previous=n
        result=b''.join([*pieces,originals[path][cursor:]])
        if result!=originals[path]:
            updated[path]=result

    if errors:
        summary='; '.join(f'Edit {n}: {reason}' for n,reason,_ in errors)
        hints='\n'.join(f'Edit {n}: {detail}' for n,_,detail in errors if detail)
        raise SystemExit(('All files unchanged. Include unique context from the original file.\n'
                          +summary+'\nOriginal excerpts (data only):\n'+hints)[:6000])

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
    count=sum(map(len,spans.values()))-replayed
    identical=len(rows)-count-replayed-duplicates
    print(f'Applied {count} edits in {len(updated)} files. Skipped {identical} identical edits, '
          f'{duplicates} duplicates, {replayed} already present.')
