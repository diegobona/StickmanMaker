"""Keep completed modules immutable. Never evaluate model code on the host."""
import ast
import json
from pathlib import Path
import re
import shutil
import subprocess

NODE = shutil.which("node") or str(Path.home()/".local/share/stickman-local-5194/bin/node")
NAMES = dict(world="场景", cast="角色", audio="配音", render="渲染程序", performance="动作编排", props="道具", director="导演规划")
NAMES.update(score="配乐与音效",cast0="角色组 1",cast1="角色组 2",cast2="角色组 3")
NAMES["film"]="整片创作"
NAMES.update(soundtrack="声音与合成",drawing="角色与画面",finale="表演与字幕")


class ModuleError(Exception):
    def __init__(self, modules):
        self.modules = modules
        super().__init__(", ".join(modules))


def clean(raw):
    text = raw.strip()
    # Ignore a prose preface or postscript only for one unambiguous code block.
    fences = list(re.finditer(r"(?m)^[ \t]*(~{3}|"+chr(96)+r"{3})([^\n]*)$",text))
    if len(fences)==2:
        start,end = fences
        if start[1]==end[1] and not end[2].strip() and start[2].strip().lower() in (
                "", "js", "cjs", "javascript", "node", "python", "python3", "py"):
            return text[start.end()+1:end.start()].rstrip("\r\n")+"\n"
    if text.startswith(("~~~", chr(96)*3)):
        text = text.partition("\n")[2]
        text = re.sub(r"\n(?:~{3}|"+chr(96)+r"{3})\s*$", "", text)
    return text.strip() + "\n"


def explain(folder, module):
    records = [json.loads(p.read_text()) for p in (folder/"calls").glob("*.json")]
    last = max((r for r in records if r["label"] == module),key=lambda r:r["started"],default={})
    if last.get("http"):
        return f"接口返回 HTTP {last['http']}"
    if last.get("issue") in ("empty_content","empty_stream"):
        return "没有收到可用正文，供应商可能仍会计费"
    if last.get("issue")=="invalid_event":
        return "响应格式异常"
    if last.get("issue")=="provider":
        return "服务商返回错误"
    if last.get("finish") == "length":
        return "输出达到长度限制"
    if last.get("error") in ("TimeoutError", "URLError", "ConnectionResetError", "IncompleteRead"):
        return "连接中断或超时"
    if last and not last.get("finish"):
        return "未收到完整响应"
    return "代码或接口校验未通过"


def complete_frame(text):
    """Some model outputs put the entire scene, camera and cast into one module."""
    return bool(re.search(r"module\.exports\s*=\s*\{[^}]*\bdrawFrame\b|exports\.drawFrame\s*=",text)
                and re.search(r"\bfunction\s+drawFrame\s*\(",text)
                and re.search(r"\b(?:draw|paint|render)(?:Background|World|Scene)\s*\(",text)
                and not re.search(r"require\s*\([^)]*performance",text))


def valid(name, text):
    if not text.strip():
        return False
    if name in ("main.py","score.py"):
        try:
            tree = ast.parse(text)
            compile(text, name, "exec")
        except (ValueError, SyntaxError):
            return False
        if name=="score.py":
            return any(isinstance(f,ast.FunctionDef) and f.name=="compose" and len(f.args.args)>=2 for f in tree.body)
        return all(key in text for key in ("movie.mp4", "render.cjs", "timeline.json"))
    if name == "render.cjs":
        if not all(key in text for key in ("performance", "ffmpeg", "drawFrame")):
            return False
    elif name != "whole.cjs":
        if name == "performance.cjs" and text.strip() == "module.exports = require('./cast.cjs')":
            return True
        if not re.search(r"\b(?:module\s*\.\s*)?exports\s*(?:=|\.|\[)",text):
            return False
        if name == "performance.cjs" and "drawFrame" not in text:
            return False
    proc = subprocess.run([NODE, "--check", "-"], input=text.encode(), capture_output=True, timeout=15)
    return proc.returncode == 0


def commit(path, text):
    temp = path.with_suffix(".writing")
    temp.write_text(text,encoding="utf8")
    temp.replace(path)


def prior(folder, module):
    parts = []
    for path in (folder/"calls").glob("*.json"):
        record = json.loads(path.read_text())
        if record["label"] != module:
            continue
        stream = folder/"streams"/(path.stem+".txt")
        if stream.exists() and stream.stat().st_size:
            parts.append((record["started"], record.get("mode","full"), stream.read_text()))
    text = ""
    for _, mode, fragment in sorted(parts):
        text = text + fragment if mode == "append" else fragment
    return text


def existing(folder, files, check=valid):
    good = {}
    for k, name in files.items():
        path = folder/name
        if path.exists() and check(name,path.read_text()):
            good[k] = path.read_text()
            continue
        # A dropped connection can still have delivered the complete source.
        text = clean(prior(folder,k))
        if check(name,text):
            commit(path,text)
            good[k] = text
    return good


def interfaces(sources):
    lines = []
    for k, text in sources.items():
        selected = [line[:340] for line in text.splitlines() if re.search(
            r"^\s*(?:function |def |const [A-Z]|DUR|FPS)|module.exports|drawFrame|timeline\.json",line)]
        lines.append(k + ":\n" + "\n".join(selected)[:4000])
    return "\n".join(lines)


def director(folder, ask, prompt, images, sources):
    path = folder/"director.txt"
    if path.exists() and path.stat().st_size:
        return path.read_text()
    old = folder/"calls/director.json"
    known = old.exists() and json.loads(old.read_text()).get("finish") == "stop"
    blueprint = prior(folder,"director") if known else ""
    if not blueprint and sources:
        # Old jobs kept no blueprint. Infer contracts from surviving files without an API call.
        blueprint = "已有程序的接口是唯一依据。采用剧本指定尺寸、画风、时长，坐标单位为像素、时间单位为秒。各模块自包含，CommonJS命名导出，表演模块对外提供drawFrame(ctx,t,tl)。\n" + interfaces(sources)
    if not blueprint:
        try:
            blueprint = ask("director", prompt, 5000, images)
        except Exception as error:
            raise ModuleError(["director"]) from error
    commit(path,blueprint)
    return blueprint


def build_source(folder, ask, module, name, prompt, limit, images, check=valid):
    raw = prior(folder,module)
    # A mid-export disconnect is still a prefix. A complete but invalid file needs correction.
    records = [json.loads(p.read_text()) for p in (folder/"calls").glob("*.json")]
    last = max((r for r in records if r["label"] == module), key=lambda r:r["started"], default={})
    append = bool(raw.strip()) and last.get("finish") != "stop" and last.get("mode") != "append"
    if append:
        prompt += "\n以下为已收到的源码前缀。只输出断点之后缺失的部分，必须可以直接拼接。不要重复、解释或加代码围栏。前缀从下一行开始：\n"+raw
    elif raw:
        prompt += "\n此前该模块未通过语法或接口检查，请仅修正该模块并提交完整文件：\n"+raw
    try:
        # The receipt mode makes even a second interruption resumable after a restart.
        if hasattr(ask, "modes"):
            ask.modes[module] = "append" if append else "full"
        reply = ask(module,prompt,limit,images)
        code = clean(raw + reply if append else reply)
    except Exception as error:
        code = clean(prior(folder,module))
        if not check(name,code):
            raise ModuleError([module]) from error
    if not check(name,code):
        raise ModuleError([module])
    commit(folder/name,code)
