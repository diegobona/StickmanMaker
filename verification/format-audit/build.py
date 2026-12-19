"""C13. Join C11 review evidence and C12 read-only outputs. No renderer or remote calls."""
from collections import Counter
from pathlib import Path
import csv, hashlib, json, math
root=Path(__file__).resolve().parent
ref=root.parent/"formats"
src=root.parent/"first-pass"

def read(path):
    return json.loads(path.read_bytes())

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def stills(item, files):
    out=[]
    for file in files:
        folder=ref/"review"
        assert file.isalnum() and (folder/(file+".jpg")).is_file()
        stem,ix=file[:-1],int(file[-1])
        # C11 saved two formats for the replay samples. Only display exact times when recorded.
        if (folder/(stem+".meta")).exists():
            source=read(folder/(stem+".meta"))
            t=None
        else:
            source=read(folder/(stem[:-1]+".extra" if stem.endswith("x") else stem+".json"))
            t=source["times"][ix]
            assert 0<=t<item["seconds"]+1
        assert source["url"].rstrip("/")==item["url"].rstrip("/")
        out.append(dict(file=file,t=t))
    return out

def stamp(t):
    return f"{int(t)//60:02d}:{int(t)%60:02d}.{int(t*10)%10}"

dims=["身份","动作","声音","视角","节奏","剧情"]
labels={"+":"成立","~":"部分","x":"缺失或冲突"}
names=dict(role="人物与指代",object="道具状态",place="场所",view="机位与叙述层",action="运动与接触",voice="声音与对白",timing="时长适配")
grades=read(root/"grades.json")
evidence=read(root/"captures.json")
first=read(src/"measured.json")["rows"]
refs=json.JSONDecoder().raw_decode((ref/"index.html").read_text("utf8").split("const records=",1)[1].lstrip())[0]
assert len(set(r["url"] for r in refs))==16
assert list(grades)==[r["id"] for r in first]==[r["id"] for r in refs]
examples=[]
csvrows=[]
for base, original in zip(first,refs):
    k=base["id"]
    ann=grades[k]
    original={**original,"obs":ann.get("sourceNote",original["obs"])}
    folder=src/"runs"/k
    record=read(folder/"web.json")
    assert record["code"]==k and record["state"]==("ready" if base["ready"] else "failed")
    assert base["tries"]==1 and (folder/"site.jpg").is_file()
    assert set(ann["tags"])<=names.keys() and ann["tags"]
    entry={**{key:base[key] for key in ("id","group","title","plan","elapsed","reason","script","error","cost","warnings")},
           **ann, "ref":original,"stills":stills(original,ann["stills"]),"shots":[]}
    examples.append(entry)
    if not base["ready"]:
        assert not ann["shots"] and not ann["beat"] and record["error"]=="container_409"
        continue
    report=read(folder/"report.json")
    timeline=read(folder/"timeline.json")
    observed=evidence[k]
    assert report["sha256"]==observed["sha256"]==digest(folder/"film.mp4")
    assert report["cast"]["spec"]["voice"]=="af_heart"
    assert " ".join(w["w"] for w in timeline["words"])==base["script"]
    assert len(timeline["shots"])==len(ann["shots"])==len(observed["frames"])==len(observed["levels"])==report["shots"]
    assert 1<=ann["beat"]<=len(ann["shots"])
    entry["sets"]=report["motion"]["sets"]
    entry["flags"]=report["warnings"]
    prev=0
    for i,(s,(marks,note),frames,db) in enumerate(zip(timeline["shots"],ann["shots"],observed["frames"],observed["levels"]),1):
        assert len(marks)==6 and set(marks)<=labels.keys() and note
        assert math.isclose(prev,s["at"],abs_tol=.001)
        assert frames==[int(30*(s["at"]+(s["end"]-s["at"])*q)) for q in [.15,.5,.85]]
        assert (root/"frames"/f"{k}-{i:02}.jpg").stat().st_size>0
        assert db is not None and math.isfinite(db)
        prev=s["end"]
        shot={key:s[key] for key in ("at","end","text","action","item","mode","performer","speaker","camera")}
        shot.update(index=i,marks=marks,note=note,frames=frames,db=db)
        entry["shots"].append(shot)
        csvrows.append([k,base["group"],original["cn"],original["url"],base["title"],i,round(s["at"],3),round(s["end"],3),
                        s["text"],s["performer"],s["speaker"],s["mode"],s["action"],s["item"],s["camera"],db,
                        *[labels[m] for m in marks],note])
    assert prev==30
assert len(csvrows)==168 and len(evidence)==15
stats=[]
for i,axis in enumerate(dims):
    score=Counter(s["marks"][i] for e in examples for s in e["shots"])
    impacted=[e["id"] for e in examples if any(s["marks"][i]=="x" for s in e["shots"])]
    stats.append(dict(axis=axis,n=[score[c] for c in labels],impacted=impacted))
    print(axis,stats[-1]["n"],len(impacted))
with (root/"shots.csv").open("w",encoding="utf-8-sig",newline="") as f:
    writer=csv.writer(f)
    writer.writerow(["编号","类型","参考片","来源","首版","镜号","起点秒","终点秒","文案","表演者","发话者","模式","动作","道具","景别","混音 RMS dBFS",*dims,"评语"])
    writer.writerows(csvrows)

summary=["# C13 · 首版逐条差距与回放位置","","[对比页](index.html) · [优化方案与口径](README.md) · [逐镜表](shots.csv) · [评分原稿](grades.json)","",
         "本地镜号从 1 起计。参考目标取自 C11 的片段，比较叙事方法。首版时码与参考时码各自独立。","","| 维度 | 成立 | 部分 | 缺失或冲突 | 涉及成片 |","|---|---:|---:|---:|---:|"]
for d in stats:
    summary.append("| "+d["axis"]+" | "+" | ".join(map(str,d["n"]))+f" | {len(d['impacted'])} / 15 |")
for e in examples:
    k=e["id"]
    refitem=e["ref"]
    url=refitem["url"]+("&t="+str(refitem["start"])+"s" if "youtube.com" in refitem["url"] else "?t="+str(refitem["start"]))
    summary.extend(["",f"## {k} · {e['group']} · {e['focus']}","",
        f"[参考片《{refitem['cn']}》]({url})　{refitem['obs']}",""])
    if e["shots"]:
        s=e["shots"][e["beat"]-1]
        summary.append(f"[首版《{e['title']}》](index.html#{k}-{e['beat']})　第 {e['beat']} 镜，{stamp(s['at'])}–{stamp(s['end'])}。{e['gap']}")
    else:
        summary.append(f"[《{e['title']}》失败截图](../first-pass/runs/{k}/site.jpg)　{e['gap']}")
    summary.extend(["","**改进**　"+e["fix"],""])
    if e["shots"]:
        summary.extend(["| 首版 | 身份 | 动作 | 声音 | 视角 | 节奏 | 剧情 | 评语 |","|---|---|---|---|---|---|---|---|"])
        for shot in e["shots"]:
            summary.append(f"| [{stamp(shot['at'])}](index.html#{k}-{shot['index']}) | "+" | ".join(labels[c] for c in shot["marks"])+" | "+shot["note"]+" |")
(root/"results.md").write_text("\n".join(summary).rstrip()+"\n",encoding="utf8")
payload=dict(examples=examples,stats=stats,dims=dims,labels=labels,names=names)
template=root/"template.html"
if template.exists():
    data=json.dumps(payload,ensure_ascii=False,separators=(",",":")).replace("</","<\\/")
    assert template.read_text("utf8").count("__PAYLOAD__")==1
    (root/"index.html").write_text(template.read_text("utf8").replace("__PAYLOAD__",data),encoding="utf8")
print(len(examples),"pairs,",sum(len(e["stills"]) for e in examples),"reference samples,",len(csvrows),"shots")
