"""Create one private workspace from a previously confirmed script snapshot."""
import base64
import json
from pathlib import Path
import re
import film_language

BASE=Path.home()/".local/share/stickman-local-5194/studios"
HERE=Path(__file__).resolve().parent


def credential():
    text=(HERE.parent/".dev.vars").read_text(encoding="utf-8-sig")
    return re.search(r'^STICKMAN_IMAGE_API_KEY\s*=\s*(.+)$',text,re.M)[1].strip().strip("'\"").encode()


def initial(script):
    s=json.loads(script.read_text(encoding="utf8"))
    cast=[c["name"] for c in s["characters"]]
    refs=s.get("portraits") or {}
    images=[]
    for key,filename in refs.items():
        if Path(filename).name!=filename or not filename.startswith("ref-") or not filename.endswith(".png"):
            raise ValueError("unexpected reference")
        data=base64.b64encode((script.parent/filename).read_bytes()).decode()
        images.append(dict(type="image_url",image_url=dict(url="data:image/png;base64,"+data)))
    names="、".join(cast)
    reftext=(names+"。" if names else "")+"未提供角色参考图，请自主设计。"
    if images:
        labels={key:f"图{i}" for i,key in enumerate(refs,1)}
        rows=[]
        for char in s["characters"]:
            desc=char["name"]+" · "+labels.get(char.get("portrait"),"自主设计")
            for ref in char.get("mentions",[]):
                if ref.get("portrait") and ref["portrait"]!=char.get("portrait"):
                    desc+=f"；第{ref['line']}行第{ref['column']}字起用{labels[ref['portrait']]}"
            rows.append(desc)
        reftext="\n".join(rows)
    values=dict(故事背景=s["background"],剧本正文=s["script"],角色参考图=reftext,视频风格=s["style"])
    if s.get("pipeline") in (5,6,7):
        values["视频风格"]+=f'，{s["ratio"]}，成片时长 {s["seconds"]} 秒'
        values["角色参考图"]+="".join(f"\n图{i} 对应 /work/{name}" for i,name in enumerate(refs.values(),1))
    prompt=re.sub(r"\{\{(.*?)\}\}",lambda m:values[m[1]],(HERE/"brief.txt").read_text(encoding="utf8"))
    if s.get("pipeline")==7:
        prompt=film_language.direction(s)+"\n"+prompt
    return [dict(role="user",content=[dict(type="text",text=prompt),*images] if images else prompt)]


def folder_for(job):
    if not re.fullmatch(r"[a-z0-9-]{1,64}",job):
        raise ValueError("job name")
    return BASE/job


if __name__=="__main__":
    raise SystemExit("IP11 archived. Use the bounded AI animation workflow.")
