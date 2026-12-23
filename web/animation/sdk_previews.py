"""Bound transfer overhead for transient SDK review images only."""
import base64
from io import BytesIO

import artwork
import sdk_cache


# Soft target for the entire encoded request, not an upstream limit. Never
# discard views or downscale them to force a packet under this target.
TARGET = 10 * 1024 * 1024
PNG = 'data:image/png;base64,'


def transport(payload, history, portraits, *, target=TARGET):
    """Measure actual bytes, retaining SDK history, ordering and portrait bytes."""
    raw=sdk_cache.wire(payload)
    if len(raw)<=target or history is None:
        return payload,raw,{}
    messages=list(payload['messages'])
    stop=len(messages)-int(bool(portraits))
    # Only locally attached previews live between persistent messages and
    # the immutable last reference block. Never transcode a JPEG twice.
    candidates=[]
    for index in range(history,stop):
        msg=messages[index]
        parts=msg.get('content')
        if msg['role']!='user' or not isinstance(parts,list):
            continue
        for pos,part in enumerate(parts):
            if part['type']=='image_url' and part['image_url']['url'].startswith(PNG):
                candidates.append((index,pos,part['image_url']['url']))
    if not candidates:
        return payload,raw,{}
    Image=artwork.pillow()
    encoded=set()
    # Start with the largest transfers. For each pass encode from the PNG
    # master at original pixel dimensions with full chroma resolution.
    size=len(raw)
    order=sorted(candidates,key=lambda item:-len(item[2]))
    for quality in (97,94):
        for index,pos,url in order:
            if size<=target:
                break
            parts=list(messages[index]['content'])
            previous=parts[pos]['image_url']['url']
            with Image.open(BytesIO(base64.b64decode(url[len(PNG):],validate=True)),formats=['PNG']) as im:
                if im.mode!='RGB':
                    continue
                buf=BytesIO()
                im.save(buf,format='JPEG',quality=quality,subsampling=0,optimize=True)
            new='data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()
            if len(new)>=len(previous):
                continue
            parts[pos]=dict(parts[pos],image_url=dict(parts[pos]['image_url'],url=new))
            messages[index]=dict(messages[index],content=parts)
            size+=len(new)-len(previous)
            encoded.add((index,pos))
    result=dict(payload,messages=messages)
    return result,sdk_cache.wire(result),dict(originalBytes=len(raw),encodedViews=len(encoded),
                                               viewCount=len(order),targetBytes=target)
