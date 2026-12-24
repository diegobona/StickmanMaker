"""Identify the content, excluding the editor's structural labels and cast tokens."""
import re

try:
    import pycld2
except ImportError:  # Legacy workspaces can still use the writer's language tag.
    pycld2 = None

TAG = re.compile(r"[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}")
LABEL = re.compile(r"^\s*([^:：\n]{1,44})[:：]\s*(.*)$")
MENTION = re.compile(r"@[\w.-]+", re.UNICODE)


def tag(value):
    value = value.strip().lower() if isinstance(value, str) else ""
    return value if TAG.fullmatch(value) and value not in ("und", "un", "mul", "zxx") else ""


def content(script):
    narration, dialogue, visual = [], [], []
    for line in script.splitlines():
        match = LABEL.match(line)
        label, text = (match[1].strip(), match[2]) if match else ("", line)
        if label == "静默":
            continue
        group = visual if label in ("画面", "动作") else narration if label == "旁白" else dialogue
        group.append(MENTION.sub(" ", text))
    return tuple(" ".join(lines).strip() for lines in (narration, dialogue, visual))


def detect(text):
    # A few Han characters can be identical in Chinese and Japanese.
    if not pycld2 or sum(c.isalpha() for c in text) < 5:
        return ""
    try:
        reliable, _, candidates = pycld2.detect(text, isPlainText=True)
    except (pycld2.error, UnicodeError):
        return ""
    _, code, share, _ = candidates[0]
    return tag(code) if reliable and share >= 80 else ""


def spoken(script):
    narration, dialogue, visual = content(script)
    return detect(narration) or detect(narration+" "+dialogue) or (
        detect(visual) if not (narration or dialogue) else "")


def source(body):
    if body.get("revision"):
        return spoken(body["script"])
    return detect(MENTION.sub(" ", body["idea"]))


def check(expected, result):
    """A high-confidence translation must not become a charged draft."""
    narration, dialogue, visual = content(result["script"])
    actual = detect(narration)
    baseline = expected or tag(result.get("language"))
    if not actual:
        # Dialogue can be deliberately multilingual. Require corroboration
        # from the visual directions when no narrator is present.
        lines = detect(dialogue)
        if lines and lines == detect(visual):
            actual = lines
        elif not dialogue:
            actual = detect(narration+" "+visual)
    if baseline and actual and baseline.split('-')[0] != actual.split('-')[0]:
        raise ValueError("writer language mismatch")
    return expected or tag(result.get("language")) or actual or spoken(result["script"])


def direction(story):
    language = tag(story.get("language")) or spoken(story.get("script", ""))
    target = language or "the language of the confirmed spoken lines"
    guide = (
        f"Film language: {target}. Keep narration, subtitles and visible text in this language. "
        "Use each confirmed utterance verbatim for both speech and captions, including deliberate language switches. "
        "Never translate to match the tool descriptions, speaker names or editor labels. "
        "Choose a matching voice and pronunciation per line. Verify the spoken text and captions against the script before export. "
    )
    if language.split("-")[0] == "en":
        guide += ("English narration and captions. For English use Kokoro lang='en-us' with af_/am_ voices "
                  "or lang='en-gb' with bf_/bm_ voices. Do not use Mandarin phonemes or zf_/zm_ for English. ")
    elif language.split("-")[0] == "zh":
        guide += "普通话台词可用 misaki.zh.ZHG2P 转音素，搭配 zf_/zm_ 音色和 is_phonemes=True。"
    return guide
