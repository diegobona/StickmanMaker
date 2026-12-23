"""Preview sets for the SDK. Only read ordinary images inside this job's workspace."""
import io
import json
import math
import os
from pathlib import Path

import artwork
import ledger
import studio_run
from runner import save
from sdk_bridge import canonical, digest


LIMIT = 32 * 1024 * 1024


def preview_bytes(data,box,grid):
    with artwork.pillow().open(io.BytesIO(data),formats=['PNG','JPEG']) as src:
        x,y,right,bottom=box or (0,0,*src.size)
        if not (0<=x<right<=src.width and 0<=y<bottom<=src.height):
            raise ValueError('crop outside image')
        view=src.crop((x,y,right,bottom)) if box else src
        view.thumbnail((1536,1536))
        image=view.convert('RGB')
    if grid:
        from PIL import ImageDraw
        draw=ImageDraw.Draw(image,'RGBA')
        for horizontal,size,start,end in ((True,image.width,x,right),(False,image.height,y,bottom)):
            step=max(1,math.ceil((end-start)/max(1,size//112)))
            for value in range(start,end,step):
                pos=round((value-start)*size/(end-start))
                a,b=(pos,0) if horizontal else (0,pos)
                draw.line((a,b,pos if horizontal else image.width,image.height if horizontal else pos),
                          fill=(0,170,255,150),width=2)
                draw.text((a+(3 if horizontal else 25),b+(3 if horizontal else 20)),
                          str(value),fill='white',stroke_fill='black',stroke_width=2)
    buf=io.BytesIO()
    image.save(buf,format='PNG')
    return buf.getvalue()


def requested(paths,box,grid,views):
    """Normalize aliases before comparing frames, retaining the creator's order."""
    items=[(p,box or [],grid) for p in paths]
    items.extend((v.path,v.box,v.grid) for v in views or [])
    return list(dict.fromkeys((str(Path('/work')/p),tuple(b),g) for p,b,g in items))


def collect(root,items,*,compare=False,assets=False,rendered=None):
    index=root/'view-versions.json'
    versions=ledger.read(index) if index.is_file() else {}
    keys,labels,errors,unchanged=[],[],[],[]
    # A bad crop must not discard other independent views.
    for path,box,grid in items:
        try:
            data=studio_run.media(root/'work',path,LIMIT)
            image=preview_bytes(data,box,grid)
        except (ValueError,OSError,TypeError) as exc:
            errors.append([path,box,grid,'crop outside image' if str(exc)=='crop outside image' else type(exc).__name__])
            continue
        key=digest(image)
        ident=digest(canonical([path,box,grid]))
        pair=versions.get(ident,[])
        changed=not pair or pair[-1]!=key
        if rendered is not None:
            # A write stamp is only a candidate. Compare the actual view so
            # re-encoding or changes outside a selected crop cannot resend it.
            rendered[path]=rendered.get(path,False) or changed
            if not changed:
                unchanged.append([path,box,grid])
                continue
        (root/'media'/(key+'.png')).write_bytes(image)
        if changed:
            pair=versions[ident]=[*pair[-1:],key]
        if not assets and len(pair)>1 and (changed or compare):
            keys.append(pair[0])
            labels.append([path,'previous',box,grid])
        keys.append(key)
        labels.append([path,'current',box,grid])
    if keys:
        save(index,versions)
        marker='Review order: ' if compare else 'View order: '
        result='preview-sha256='+','.join(keys)+'\n'+marker+json.dumps(labels,ensure_ascii=False,separators=(',',':'))
    elif unchanged:
        result='Cannot open preview: no new images'
    else:
        result='Cannot open preview: no valid images'
    if unchanged:
        result+='\nUnchanged views: '+json.dumps(unchanged,ensure_ascii=False,separators=(',',':'))
    if errors:
        result+='\nUnavailable: '+json.dumps(errors,ensure_ascii=False)
    return result


def stamps(work,paths):
    """Only look beside requested outputs, never recursively collect frame trees."""
    found={}
    for directory in {Path(p).parent for p in paths}:
        try:
            with studio_run.media_directory(work,directory) as fd, os.scandir(fd) as files:
                for f in files:
                    if not f.name.lower().endswith(('.png','.jpg','.jpeg')) or not f.is_file(follow_symlinks=False):
                        continue
                    path=str(directory/f.name)
                    s=f.stat(follow_symlinks=False)
                    found[path]=(s.st_ino,s.st_size,s.st_ctime_ns)
        except (OSError,ValueError):
            continue  # Output directory may not exist until the command runs.
    return found


def fingerprint(work,path):
    try:
        return digest(studio_run.media(work,path,LIMIT))
    except (ValueError,OSError):
        return None


def render(root,items,execute):
    work=root/'work'
    paths=dict.fromkeys(p for p,_,_ in items)
    before={p:fingerprint(work,p) for p in paths}
    prior=stamps(work,paths)
    # Small batches can be checked before decoding; never hash a whole
    # unbounded directory of animation frames to discover related views.
    nearby=prior.keys()-paths.keys()
    previous={p:fingerprint(work,p) for p in nearby} if len(nearby)<=16 else {}
    log=execute()
    if not log.startswith('exit 0\n'):
        return 'Cannot open preview: command failed\n'+log
    after=stamps(work,paths)
    rewrites={p for p,stamp in after.items() if stamp!=prior.get(p)}
    details={p for p,box,grid in items if box or grid}
    changed,missing,unchanged=[],[],[]
    for path,old in before.items():
        key=fingerprint(work,path)
        if not key:
            missing.append(path)
        elif old==key and not (path in rewrites and path in details):
            unchanged.append(path)
        else:
            changed.append(path)
    selected=[item for item in items if item[0] in changed]
    extra=sorted(rewrites-paths.keys())
    # A renderer may emit thousands of individual movie frames. The safeguard
    # only applies to inferred siblings. Explicit views are always returned.
    if len(extra)>16:
        log+=f'\n同目录另有 {len(extra)} 张输出，请用 paths 指定需要的画面。'
    else:
        for p in extra:
            if p in previous and previous[p]==fingerprint(work,p):
                unchanged.append(p)
            else:
                selected.append((p,(),False))
    rendered={}
    result=collect(root,selected,rendered=rendered) if selected else 'Cannot open preview: no new images'
    fresh=[p for p in rendered if rendered[p]]
    unchanged.extend(p for p in rendered if not rendered[p])
    return (result+'\nNew images in order: '+json.dumps(fresh,ensure_ascii=False)
            +'\nUnchanged: '+json.dumps(sorted(unchanged),ensure_ascii=False)
            +'\nMissing: '+json.dumps(missing,ensure_ascii=False)+'\n'+log)
