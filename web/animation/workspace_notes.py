"""Bounded, read-only notes for the next independent Helium request."""
import io
import json
import re
import struct
import wave
from pathlib import Path

from studio_run import media
from scene_guard import dispatch_tables, preflight, scene_ids


def clipped(text, n):
    if len(text)<=n:
        return text
    return text[:n//3]+"\n…\n"+text[-(n-n//3-3):]


def structure(value, depth=0):
    """Describe data layout; never send numeric buffers, script bodies or arbitrary JSON text."""
    if depth>3:
        return "…"
    if isinstance(value,list):
        sample=structure(value[0],depth+1) if value else ""
        if len(value)>1 and isinstance(value[0],dict):
            spans=[(v.get("start"),v.get("end")) for v in value[:20] if isinstance(v,dict)]
            if spans and all(type(n) in (int,float) for pair in spans for n in pair):
                def span(item,a,b):
                    ident=item.get("id")
                    prefix=ident+"=" if isinstance(ident,str) and re.fullmatch(r"[\w.-]{1,48}",ident) else ""
                    return f"{prefix}{a:.3g}-{b:.3g}"
                sample+=" "+",".join(span(item,a,b) for item,(a,b) in zip(value,spans))
        return f"[{len(value)}]"+sample
    if isinstance(value,dict):
        keys=[]
        for key,item in list(value.items())[:16]:
            if isinstance(item,(dict,list)):
                suffix=":"+structure(item,depth+1)
            elif depth==0 and type(item) in (int,float):
                suffix="="+str(item)[:16]
            else:
                suffix=""
            keys.append(key[:40]+suffix)
        return "{"+",".join(keys)+"}"
    return type(value).__name__


def signatures(text):
    # Signatures only. Extract declarations without importing or evaluating model output.
    names=re.findall(r"(?m)^\s*(?:export\s+)?(?:async\s+)?(?:function|def)\s+([\w$]{1,60}\([^()\n]{0,128}\))",text)
    exports=re.findall(r"(?:module\.)?exports\s*=\s*\{([^{}]{1,1200})\}",text)
    if exports:
        exported=re.findall(r"(?:^|,)\s*([\w$]+)",exports[-1])
        by_name={n.split("(")[0]:n for n in names}
        names=[by_name.get(k,k) for k in exported]
        # Include option keys and returned fields, without copying function bodies.
        for match in re.finditer(r"(?m)^function (\w+)\([^\n]*\)\s*\{",text):
            key=match[1]
            if key not in exported:
                continue
            body=text[match.end():].split("\n}",1)[0][:24000]
            body=re.sub(r"//[^\n]*","",body)
            body=re.sub(r"([:=]\s*)\{[^{}\n]*\}",r"\1object",body)
            opts=re.search(r"\b(?:const|let|var)\s*\{([^{}]{1,1800})\}\s*=\s*(?:opts|options|params)\b",body)
            output=re.search(r"\breturn\s*\{([^{}]{1,1200})\}",body)
            for label,fields in ((" opts",opts),(" ->",output)):
                if fields:
                    keys=re.findall(r"(?:^|,)\s*([\w$]+)\s*(?=[:,=]|$)",fields[1])
                    if keys:
                        names[exported.index(key)]+=label+"{"+",".join(keys[:45])+"}"
        constants=re.findall(r"(?m)^const ([A-Z][\w]*)\s*=\s*(\d+(?:\.\d+)?)\s*;",text)
        names+=[k+"="+v for k,v in constants if k in exported]
        spans=re.findall(r"\bstart\s*:\s*([\d.]+)\s*,\s*end\s*:\s*([\d.]+)([^}\n]{0,140})",text)
        if spans:
            names.append("intervals "+" ".join(a+"-"+b+" "+",".join(re.findall(r"[\w.-]+\.(?:png|jpg|webp)",tail))
                                                for a,b,tail in spans[:40]))
    return clipped(" ".join(names[:40]),1800 if exports else 620)


def describe(work,name,size,*,checks=None):
    ext=Path(name).suffix.lower()
    try:
        if ext==".png" and size<=10_000_000:
            header=media(work,name,10_000_000,prefix=24)
            if header.startswith(b"\x89PNG\r\n\x1a\n"):
                w,h=struct.unpack(">II",header[16:24])
                return f"{w}×{h}"
        if ext==".wav" and size<=48_000_000:
            with wave.open(io.BytesIO(media(work,name,48_000_000,prefix=65536))) as f:
                return f"{f.getnframes()/f.getframerate():.3f}s {f.getframerate()}Hz {f.getnchannels()}ch {8*f.getsampwidth()}bit"
        if ext in (".js",".mjs",".cjs",".py",".ts",".json") and size<=1_000_000:
            text=media(work,name,1_000_000).decode("utf-8")
            if ext==".json":
                data=json.loads(text)
                if checks is not None and (ids:=scene_ids(data)):
                    checks["timelines"].append((name,ids))
                return clipped(structure(data),850)
            if checks is not None and len(checks["entries"])<4 and (tables:=list(dispatch_tables(text))):
                checks["entries"].append((name,text,tables))
            return signatures(text)
    except (ValueError,OSError,EOFError,wave.Error,ZeroDivisionError,struct.error,RecursionError):
        pass
    return ""


def manifest(work,inventory,*,issues=None):
    result={}
    checks=dict(entries=[],timelines=[]) if issues is not None else None
    left=10000
    # Large sets of individual audio clips must not crowd out code interfaces.
    ordered=sorted(inventory.items(),key=lambda pair:Path(pair[0]).suffix.lower() not in
                   {".js",".cjs",".mjs",".ts",".json",".py"})
    for name,(size,_) in ordered[:100]:
        if left<=0:
            break
        info=describe(work,name,size,checks=checks)
        result[name[:128]]=info or f"{size}B"
        left-=len(name[:128])+len(result[name[:128]])
    if checks:
        for name,source,tables in checks["entries"]:
            try:
                preflight(source,checks["timelines"],tables)
            except ValueError as err:
                issues.append(f"{name[:80]}: {err}")
                break
    return result
