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


# Keep this direction in the website brief. Older pipelines budget the shared
# template twice, once for planning and once for composition.
CONTACT_NOTES = """【人物与环境的接触】
全身镜头给人物留出能站稳、走动的地面。先看实际背景在最终画幅中的裁切和透视，按人物所在位置确定支撑面，再根据接触点安排人物大小和姿势。不要把所有镜头的脚底固定在画面同一高度。例如顾客站在柜台前的地板上，脚不能贴在柜台立面上。柜台后的店员下半身应被柜台自然遮挡。空间不足时调整取景或改用自然的半身镜头，保留关键动作。字幕与动作冲突时调整字幕位置或取景，不要为了避开字幕把人物抬离地面。

站立时脚底贴合地面，身体起伏时支撑脚保持稳定。走路时支撑脚相对地面不滑动，重心换到另一只脚后再抬脚。上下台阶逐级踩实。跳跃、腾空或飞行遵循剧情，落地时屈膝承重。坐下时臀部落在座面上，双脚按座高自然着地、踩脚踏或垂下。倚靠时身体在接触处受力。

取物时先触及把手或物体边缘，再让物体随手移动。放下时物体底部先接触台面，手再松开。递接时两人的手对准同一件物品，接稳再松手。推门、握手等动作从接触到分离都要对准受力点。按前后关系遮挡手指、身体和道具，镜头移动或缩放时保持接触点对齐。可按画风和光照在接触处加贴近表面的轻微阴影。"""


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
        prompt=film_language.direction(s)+"\n"+CONTACT_NOTES+"\n\n"+prompt
    return [dict(role="user",content=[dict(type="text",text=prompt),*images] if images else prompt)]


def folder_for(job):
    if not re.fullmatch(r"[a-z0-9-]{1,64}",job):
        raise ValueError("job name")
    return BASE/job


if __name__=="__main__":
    raise SystemExit("IP11 archived. Use the bounded AI animation workflow.")
