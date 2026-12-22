"""Host-side image tool. Only model-written text crosses the image API boundary."""
import base64
from io import BytesIO
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from ledger import IMAGE_MODEL, read, receipt_ready
from runner import NoRedirect, save

MAX_IMAGES = 6
PER_IMAGE = 0.05  # CNY reserved, not the final price
SIZES = {"9:16":"941x1672", "16:9":"1672x941", "1:1":"1024x1024"}
ENDPOINT = "https://api.tu-zi.com/v1/images/generations"
# Same exact hosts and redirect policy as src/stickman/images.ts.
HOSTS = {"api.tu-zi.com", *(f"apioss{n}.sydney-ai.com" for n in (3,15,19,21,27,31))}
MAX_BYTES = 8*1024*1024

TOOL = dict(type="function",function=dict(name="generate_images",
    description="按需要一次申请全部原创静态素材。每项一张，按视频比例生成，使用相同场地时复用。仅发画面描述，不含完整剧本、个人信息、密钥或链接。返回缩略图和本地路径。",
    parameters=dict(type="object",properties=dict(prompts=dict(type="array",
        items=dict(type="string",minLength=1),minItems=1,maxItems=MAX_IMAGES)),required=["prompts"])))


class ImagePromptError(ValueError):
    pass


def prompts(args):
    values = args.get("prompts")
    if set(args)!={"prompts"} or not isinstance(values,list) or not 1<=len(values)<=MAX_IMAGES:
        raise ImagePromptError("生图请求格式或图片数量未通过检查")
    result = []
    for i,value in enumerate(values,1):
        if not isinstance(value,str) or not value.strip() or re.search(
                r"(?i)https?://|data:|file:|bearer\s|sk-[\w-]{12,}|\x00",value):
            raise ImagePromptError(f"第 {i} 条生图描述为空或含不允许的内容")
        clean = " ".join(value.split())
        if clean not in result:
            result.append(clean)
    return result


def plan(folder):
    if not (folder/"make.json").exists():
        return []
    fn = read(folder/"make.json")["tool_calls"][0]["function"]
    return prompts(json.loads(fn["arguments"])) if fn["name"]=="generate_images" else []


def pillow():
    # The WSL runtime already provides Pillow here. No package fetches.
    path = str(Path.home()/".local/share/stickman-local-5194/ip11-deps")
    if path not in sys.path:
        sys.path.append(path)
    from PIL import Image
    return Image


def limited(stream,limit):
    raw = stream.read(limit+1)
    if not 0<len(raw)<=limit:
        raise ValueError("invalid image response size")
    return raw


def open_request(req):
    return build_opener(NoRedirect()).open(req,timeout=120)


def result_bytes(reply):
    if reply.get("error") or reply.get("success") is False or len(reply.get("data") or [])!=1:
        raise ValueError("invalid image result")
    item = reply["data"][0]
    if item.get("b64_json"):
        return base64.b64decode(item["b64_json"],validate=True)
    url = item["url"]
    parts = urlsplit(url)
    if parts.scheme!="https" or parts.netloc not in HOSTS or parts.fragment:
        raise ValueError("unexpected image host")
    # No API headers on asset downloads. No arbitrary URLs from the model.
    with open_request(Request(url)) as response:
        return limited(response, MAX_BYTES)


def image_data(raw, ratio):
    if not 32<=len(raw)<=MAX_BYTES:
        raise ValueError("invalid image size")
    with pillow().open(BytesIO(raw),formats=["PNG","JPEG"]) as im:
        w,h = im.size
        x,y = map(int,ratio.split(":"))
        if min(w,h)<512 or max(w,h)>4096 or abs(w*y/(x*h)-1)>.04 or im.n_frames!=1:
            raise ValueError("unexpected dimensions")
        im.load()
        return im.convert("RGB"), "jpg" if im.format=="JPEG" else "png"


def identify(headers):
    for name in ("x-oneapi-request-id","x-request-id","x-new-api-request-id"):
        value=headers.get(name,"")
        if re.fullmatch(r"[a-zA-Z0-9_.:-]{1,128}",value):
            return value


def generate(folder,key,index,prompt,ratio,attempt):
    """One claim for one image. A missing or late response never triggers a second POST."""
    label=f"image-{index:02d}"
    receipt=folder/"calls"/(label+".json")
    claim=folder/(label+".claimed")
    if receipt.exists() or claim.exists():
        raise ValueError("already requested")
    data=json.dumps(dict(model=IMAGE_MODEL,prompt=prompt,n=1,size=SIZES[ratio],
                         response_format="b64_json"),ensure_ascii=False).encode()
    request=Request(ENDPOINT,data,headers={"Authorization":"Bearer "+key.decode(),
                                         "Content-Type":"application/json"})
    info=dict(started=time.time(),label=label,attempt=attempt,requested=IMAGE_MODEL,
              reservedCny=PER_IMAGE,kind="image")
    claim.touch(exist_ok=False)
    save(receipt,info)
    try:
        with open_request(request) as response:
            info.update(request_id=identify(response.headers),http_status=response.status)
            save(receipt,info)
            raw=result_bytes(json.loads(limited(response,12*1024*1024)))
        image,ext=image_data(raw,ratio)
        name=f"{label}.{ext}"
        dest=folder/"art"/name
        tmp=dest.with_suffix(".tmp")
        tmp.write_bytes(raw)
        tmp.replace(dest)
        info.update(asset=name,width=image.width,height=image.height)
    except Exception as error:
        if isinstance(error,HTTPError) and "http_status" not in info:
            info.update(http_status=error.code,request_id=identify(error.headers))
        info["issue"]=type(error).__name__
        raise
    finally:
        info["seconds"]=round(time.time()-info["started"],3)
        save(receipt,info)
        receipt_ready.set()


def assets(folder,values,ratio,*,keep_existing=False):
    """Keep originals outside /work. Never read arbitrary sandbox files back into prompts."""
    rows=[]
    for index,prompt in enumerate(values,1):
        label=f"image-{index:02d}"
        receipt=folder/"calls"/(label+".json")
        if not receipt.exists():
            continue
        name=read(receipt).get("asset")
        if name not in (label+".jpg",label+".png"):
            continue
        src=folder/"art"/name
        if not src.is_file():
            continue
        raw=src.read_bytes()
        image,_=image_data(raw,ratio)
        if keep_existing:
            image.thumbnail((250,250))
        dest=folder/"work"/name
        if not keep_existing or dest.is_symlink() or not dest.is_file():
            tmp=folder/"art"/(label+".copy")
            tmp.write_bytes(raw)
            tmp.chmod(0o444)
            os.replace(tmp,dest)
        rows.append((name,prompt,image))
    return rows


def preview(rows):
    image=pillow()
    sheet=image.new("RGB",(min(3,len(rows))*256,((len(rows)+2)//3)*256),"#eeeeee")
    for i,(_,_,im) in enumerate(rows):
        im.thumbnail((250,250))
        sheet.paste(im,((i%3)*256+(256-im.width)//2,(i//3)*256+(256-im.height)//2))
    stream=BytesIO()
    sheet.save(stream,format="JPEG",quality=81)
    return "data:image/jpeg;base64,"+base64.b64encode(stream.getvalue()).decode()
