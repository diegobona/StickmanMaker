"""Read-only scene dispatch preflight. Also runs inside the studio with stdlib only."""
import json
from pathlib import Path
import re
import stat
import sys


def check_keys(planned, available):
    if not isinstance(planned,list) or not planned or not isinstance(available,list):
        raise ValueError("场景检查失败：请提供 planned 和 available 数组，使用实际时间轴和绘制入口的标识。")
    keys = {str(key) for key in available}
    missing = list(dict.fromkeys(str(key) for key in planned if str(key) not in keys))
    if missing:
        def show(values):
            return ", ".join(str(v)[:48] for v in values[:10])
        raise ValueError(f"场景检查失败：{len(missing)} 个场景未匹配。找不到绘制函数的时间轴标识："
                         f"{show(missing)}。可用标识：{show(sorted(keys))}。"
                         "请统一时间轴与绘制入口的标识，逐场验证，禁止默认回到首场。")


def dispatch_tables(source):
    """Recognize direct ID lookups into literal JS/Python function tables only.

    Ignore computed keys, spreads, normalized IDs and incomplete tables rather
    than guessing which code a dynamic dispatcher might run.
    """
    ident = r"[$\w]+"
    lookup = (r"""(?<![\w$.])(?P<table>[$\w]{1,80})\s*(?:\[\s*|\.get\(\s*)[$\w]+"""
              r"""(?:\.(?:id|sceneId|scene_id)|\[['"](?:id|sceneId|scene_id)['"]\])\s*(?:\]|,|\))""")
    for table in sorted(set(re.findall(lookup, source)))[:8]:
        key = r"""(?:['"]([\w.-]+)['"]|([\w$]+))"""
        pair = re.compile(r"\s*"+key+r"\s*:\s*"+ident+r"(?:\."+ident+r")*\s*")
        pattern = r"(?<![\w$.])"+re.escape(table)+r"\s*=\s*\{([^{}]{1,16000})\}"
        matches = re.findall(pattern, source)
        if len(matches)!=1 or re.search(r"(?<![\w$])"+re.escape(table)+r"\s*(?:\[[^\]\n]{1,120}\]\s*=(?!=)|\.update\()",source):
            continue
        entries = re.sub(r"(?m)(?://|#).*", "", matches[0]).strip().rstrip(",").split(",")
        pairs = [pair.fullmatch(item) for item in entries]
        if pairs and all(pairs):
            yield [p[1] or p[2] for p in pairs]


def scene_ids(data):
    rows = data.get("scenes") if isinstance(data,dict) else data
    if not isinstance(rows,list) or not rows:
        return []
    for key in ("id","sceneId","scene_id"):
        if all(isinstance(row,dict) and type(row.get(key)) in (str,int)
               and "start" in row and "end" in row for row in rows):
            return [row[key] for row in rows]
    return []


def preflight(source, timelines, tables=None):
    if tables is None:
        tables = list(dispatch_tables(source))
    if len(tables)!=1:
        return
    candidates = [(name,ids) for name,ids in timelines if ids]
    linked = [item for item in candidates if item[0] in source]
    selected = linked or candidates
    if len(selected)==1:
        check_keys(selected[0][1],tables[0])


def text(path):
    try:
        if stat.S_ISREG(path.lstat().st_mode) and path.stat().st_size <= 1_000_000:
            return path.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        pass
    return ""


def timelines(root):
    for i,path in enumerate(root.glob("*.json")):
        if i>=32:
            break
        try:
            yield path.name,scene_ids(json.loads(text(path)))
        except (ValueError,RecursionError):
            continue


if __name__=="__main__":
    try:
        if len(sys.argv)==1:
            # Optional runtime check for dispatchers assembled dynamically.
            data=json.loads(sys.stdin.buffer.read(256_000))
            check_keys(data["planned"],data["available"])
        else:
            entry=Path(sys.argv[1])
            preflight(text(entry),timelines(Path("/work")))
    except (ValueError,KeyError,TypeError) as error:
        print(str(error)[:1200],file=sys.stderr)
        sys.exit(65)
