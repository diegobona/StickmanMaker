"""Ordered delivery checklist derived from the confirmed script, never the background."""
import re


# Keep the line grammar aligned with stickman/script.ts and runner.unpack_roles.
_SCENE = re.compile(
    r"^(?:scene\s*\d{1,3}|场景\s*[一二三四五六七八九十百零〇\d]{1,4}|"
    r"第\s*[一二三四五六七八九十百零〇\d]{1,4}\s*[场幕])(?:\s*[:：]\s*(.*))?$", re.I)
_MARK = re.compile(r"\[\[(?:\d+|\?)\|([^\[\]|]+)\]\]")
_LABEL = re.compile(r"^(?:【([^】]+)】|\[([^\]]+)\]|([^：:]{1,44})[:：])\s*(.*)$")
_VISUAL = {"画面", "动作", "出场", "同步动作", "独立动作", "visual", "action", "entrance"}
_PAUSE = {"静默", "停顿", "停留", "silent", "silence", "pause"}
_NARRATION = {"旁白", "解说", "narrator", "narration"}
_PROSE = re.compile(r"(说|问|回答|回复|提示|写道|标题|如下|问题|答案|原因|结果|时间|地点|结论|背景|"
                    r"question|answer|title|note|step|result| said| asked| replied)$")


def _split(line):
    tag = _LABEL.match(line)
    if not tag:
        return "speech", line
    label = (tag[1] or tag[2] or tag[3]).strip().casefold()
    body = tag[4].lstrip(":：").strip()
    if label in _PAUSE:
        return "pause", body or label
    if label in _VISUAL:
        return "visual", body
    if label in _NARRATION or label.startswith(("speaker ", "@", "＠")):
        return "speech", body
    # Keep timestamps, URLs, and colons inside ordinary prose intact.
    if tag[3] and (not label[:1].isalpha() or _PROSE.search(label)
                   or body.startswith("//") or re.match(r"[^:：]*\d[:：]\d\d", line)):
        return "speech", line
    return "speech", body or line


def _references(characters):
    # Match *known* words first. A greedy Unicode \w+ would also consume
    # subsequent text such as 走过 in 路人@长发走过.
    names = {ref["word"][1:] for actor in characters for ref in actor.get("mentions", [])
             if ref.get("word", "").startswith(("@", "＠")) and len(ref["word"]) > 1}
    choices = [re.escape(name) for name in sorted(names, key=len, reverse=True)]
    choices.append(r"[A-Za-z0-9_-]+")
    return re.compile(r"(?<![A-Za-z0-9._%+-])[@＠](?:" + "|".join(choices) + r")(?![A-Za-z0-9_])", re.I)


def story_cues(script, characters=()):
    """Number repeated lines separately, including silent and closing beats."""
    references = _references(characters)
    cues = []
    for source in script.splitlines():
        line = _MARK.sub(r"\1", source.strip())
        scene = _SCENE.fullmatch(line)
        if scene:
            line = (scene[1] or "").strip()
        if not line:
            continue
        kind, text = _split(line)
        if kind == "speech" and ("@" in text or "＠" in text):
            spoken = re.sub(r"[（(]\s*[@＠][\w·-]+\s*[）)]", "", text)
            spoken = re.sub(r"\s+", " ", references.sub("", spoken)).strip()
            if spoken and not re.fullmatch(r"[@＠][\u4e00-\u9fff·]{1,12}", spoken):
                text = re.sub(r" +([.,!?:;，。！？：；])", r"\1", spoken)
            else:
                kind = "visual"  # A standalone cast mention is a silent entrance.
        if text:
            cues.append(dict(id=len(cues) + 1, kind=kind, text=text))
    return cues
