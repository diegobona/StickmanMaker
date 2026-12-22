"""Bounded, read-only notes for the next independent Helium request."""
import ast
import builtins
import hashlib
import io
import json
import re
import struct
import subprocess
import symtable
import wave
from pathlib import Path

from studio_run import media
from scene_guard import dispatch_tables, preflight, scene_ids
from runner import save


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
            rows=value[:40]
            spans=[(v.get("start"),v.get("end")) for v in rows if isinstance(v,dict)]
            if len(spans)==len(rows) and all(type(n) in (int,float) for pair in spans for n in pair):
                def span(item,a,b):
                    ident=item.get("id",item.get("sceneId",""))
                    prefix=f"{ident}=" if re.fullmatch(r"[\w.-]{1,48}",str(ident)) else ""
                    refs=[item[k] for k in ("speaker","asset","bg","image","audio")
                          if isinstance(item.get(k),str) and re.fullmatch(r"[\w./-]{1,48}",item[k])]
                    return f"{prefix}{a:.9g}-{b:.9g}"+(":"+"/".join(refs) if refs else "")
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
    names=[("async " if async_ else "")+name for async_,name in re.findall(
        r"(?m)^\s*(?:export\s+)?(async\s+)?(?:function|def)\s+([\w$]{1,60}\([^()\n]{0,128}\))",text)]
    exports=re.findall(r"(?:module\.)?exports\s*=\s*\{([^{}]{1,1200})\}",text)
    if exports:
        exported=re.findall(r"(?:^|,)\s*([\w$]+)",exports[-1])
        by_name={n.split("(")[0].removeprefix("async "):n for n in names}
        names=[by_name.get(k,k) for k in exported]
        # Include option keys and returned fields, without copying function bodies.
        for match in re.finditer(r"(?m)^(?:async\s+)?function (\w+)\([^\n]*\)\s*\{",text):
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


def python_checks(name,text,issues):
    """Use compiler scope information; never import or run generated files."""
    try:
        tree=ast.parse(text)
        table=symtable.symtable(text,name,"exec")
    except SyntaxError as exc:
        issues.append(f"{name[:80]}:{exc.lineno} {exc.msg}")
        return
    if any(isinstance(n,ast.alias) and n.name=="*" for n in ast.walk(tree)):
        return
    defined=set(dir(builtins))|{"__file__","__name__","__package__","__cached__"}
    defined.update(s.get_name() for s in table.get_symbols() if s.is_assigned() or s.is_imported())
    pending=[table]
    while pending and len(issues)<8:
        scope=pending.pop()
        pending.extend(scope.get_children())
        for s in scope.get_symbols():
            if s.is_global() and s.is_referenced() and s.get_name() not in defined:
                issues.append(f"{name[:80]} {scope.get_name()[:32]} 未定义 {s.get_name()[:50]}")
                defined.add(s.get_name())
                if len(issues)>=8:
                    return


def source_index(work,sources,inventory):
    """One advisory pass per changed JS graph. Cache outside the writable studio."""
    if not sources:
        return {}
    helper=Path(__file__).with_name("source_check.cjs").resolve()
    node=Path.home()/".local/share/stickman-local-5194/bin/node"
    cache=work.parent/"source-index.json"
    payload=json.dumps(dict(sources=sources,files=list(inventory)),ensure_ascii=False).encode()
    try:
        digest=hashlib.sha256(helper.read_bytes()+payload).hexdigest()
        if cache.is_file():
            previous=json.loads(cache.read_bytes())
            if previous.get("digest")==digest:
                return previous
        process=subprocess.run([node,"--max-old-space-size=192",helper],input=payload,
                               cwd="/",env={},timeout=4,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True)
        result=json.loads(process.stdout)
        save(cache,dict(result,digest=digest))
        return result
    except (ValueError,OSError,subprocess.SubprocessError):
        # Missing optional tooling or a partial program must not stop production.
        return {}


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
                return clipped(structure(data),1250)
            if checks is not None:
                if ext==".py" and size<=180000:
                    python_checks(name,text,checks["issues"])
                elif ext!=".py" and size<=checks["left"] and len(checks["sources"])<16:
                    checks["sources"][name]=text
                    checks["left"]-=size
            if checks is not None and len(checks["entries"])<4 and (tables:=list(dispatch_tables(text))):
                checks["entries"].append((name,text,tables))
            return signatures(text)
    except (ValueError,OSError,EOFError,wave.Error,ZeroDivisionError,struct.error,RecursionError):
        pass
    return ""


def manifest(work,inventory,*,issues=None,focus=""):
    result={}
    checks=dict(entries=[],timelines=[],issues=[],sources={},left=400000) if issues is not None else None
    left=10000
    # Large sets of individual audio clips must not crowd out code interfaces.
    ordered=sorted(inventory.items(),key=lambda pair:Path(pair[0]).suffix.lower() not in
                   {".js",".cjs",".mjs",".ts",".json",".py"})
    for name,(size,_) in ordered[:100]:
        if left<=0 and Path(name).suffix.lower() not in {".js",".cjs",".mjs",".ts",".json",".py"}:
            break
        info=describe(work,name,size,checks=checks)
        if left<=0:
            continue
        result[name[:128]]=info or f"{size}B"
        left-=len(name[:128])+len(result[name[:128]])
    if checks:
        for name,source,tables in checks["entries"]:
            try:
                preflight(source,checks["timelines"],tables)
            except ValueError as err:
                issues.append(f"{name[:80]}: {err}")
        issues.extend(checks["issues"][:8])
        index=source_index(work,checks["sources"],inventory)
        issues.extend(index.get("issues",[]))
        # Keep concrete call shapes together. Prioritize the symbols referenced by
        # the last failure and distribute remaining space among the other files.
        contracts=index.get("contracts",{})
        relevant=set(re.findall(r"[\w$]+",focus))
        for name in sorted(contracts,key=lambda n:n not in focus):
            if name not in result:
                continue
            entries=sorted(contracts[name],key=lambda line:line.removeprefix("async ").partition("(")[0].strip() not in relevant)
            budget=min(1700,max(0,left)//max(1,len(contracts)))
            # Keep the old digest for constants and intervals, omit plain duplicates.
            additions=[s for s in entries if " " in s or s.split("@")[0] not in result[name]]
            if budget and additions:
                extra=clipped(" | ".join(additions),max(60,budget))
                result[name]+=" · "+extra
                left-=len(extra)+3
        for name,hint in index.get("hints",{}).items():
            if name in result and left>0 and hint not in result[name]:
                added=(" "+hint)[:left]
                result[name]+=added
                left-=len(added)
    return result


def failure_context(work,rows):
    """Keep runtime evidence across read-only turns. Never treat a plan as a result."""
    failure=None
    for row in reversed(rows):
        if row["error"]:
            failure=row
            break
        if row["progress"]:
            break
    if not failure:
        return {}
    log=failure["log"]
    # A failed tool can still have written complete files. Use the current lines
    # at confirmed local stack positions instead of sending entire source files.
    snippets={}
    frames=re.findall(r'/work/([\w./-]+\.(?:[cm]?js|ts)):(\d{1,7})(?::\d+)?'
                      r'|File "/work/([\w./-]+\.py)", line (\d{1,7})',log)
    sources={}
    for js,line,py,pyline in frames:
        name=js or py
        number=int(line or pyline)
        if number<1 or name.startswith("/") or ".." in Path(name).parts:
            continue
        if name not in sources:
            if len(sources)>=5:
                continue
            try:
                sources[name]=media(work,name,1_000_000).decode("utf-8").splitlines()
            except (OSError,ValueError):
                sources[name]=[]
        lines=sources[name]
        if number<=len(lines):
            snippets[f"{name}:{number}"]=clipped(lines[number-1].strip(),180)
        if len(snippets)>=8:
            break
    result={}
    if failure is not rows[-1]:
        result["待核对的执行错误"]=clipped(log,1250)
    if snippets:
        result["错误位置当前行"]=snippets
    return result
