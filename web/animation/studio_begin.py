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


STYLE_NOTES = {
    "极简黑白火柴人": (
        "以白底、黑色手绘线条和留白构图，人物、环境、字幕和特效统一使用黑白。"
        "把参考图的颜色差异转化为稳定的黑白块面、轮廓和疏密有别的排线。"
        "精简背景杂物，保留关键道具和空间关系，让表情、肢体动作和接触点清晰可读。"
    ),
    "粉笔黑板火柴人": (
        "以深色黑板为底，用自然的白粉笔笔触塑造人物和场景，纹理稳定，避免逐帧噪点闪烁。"
        "从参考图中提炼少量标志色，用彩色粉笔点出人物特征和剧情重点。"
        "保持面部、手势和字幕的明暗对比，让角色连贯表演，避免只用板书或擦写代替动作。"
    ),
}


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
    notes = STYLE_NOTES.get(s["style"])
    values["参考配色"] = "" if notes else "、颜色"
    if notes:
        values["视频风格"] += "\n" + notes + (
            "参考图用于确认角色身份和造型，原图颜色按本片画风转换。"
            "同一角色同一造型跨镜头沿用相同的视觉标记，尤其要让原本靠颜色区分的角色和道具仍可辨认。"
            "在已有画面复核中检查辨识度和动作连续性，具体表现手法由你自主决定。"
        )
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
