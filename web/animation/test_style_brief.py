"""Exercise the actual Helium input builder without starting a model session."""
import base64
import json
from pathlib import Path
import tempfile
import unittest

from sdk_session import website_brief


class StyleBrief(unittest.TestCase):
    def test_reference_and_style(self):
        styles = {
            "彩色手绘火柴人": "配饰、颜色和身体比例",
            "极简黑白火柴人": "黑色手绘线条",
            "粉笔黑板火柴人": "白粉笔笔触",
        }
        for style, marker in styles.items():
            for refs in (False, True):
                with self.subTest(style=style, refs=refs), tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    actor = dict(name="Mira", mentions=[])
                    story = dict(pipeline=7, style=style, language="en", seconds=30,
                                 ratio="9:16", characters=[actor], background="A park",
                                 script="Action: Mira waves.")
                    if refs:
                        story["portraits"] = {"a": "ref-a.png", "b": "ref-b.png"}
                        actor.update(portrait="a", mentions=[dict(line=1, column=9, portrait="b")])
                        for file, role in zip(story["portraits"].values(), ("xiaoming", "xiaomei")):
                            src = Path(__file__).resolve().parents[1]/"public/characters/v1/thumb"/(role+".png")
                            (root/file).write_bytes(src.read_bytes())
                    (root/"script.json").write_text(json.dumps(story), encoding="utf8")
                    prompt, images = website_brief(root, story)
                    for part in ("Film language: en.", story["script"], style, "9:16", "成片时长 30 秒",
                                 "自主决定", "发型、服装、配饰", marker,
                                 "实际背景", "柜台立面", "半身镜头", "支撑脚相对地面不滑动",
                                 "跳跃", "臀部落在座面", "接稳再松手", "避开字幕把人物抬离地面"):
                        self.assertIn(part, prompt)
                    for other in set(styles.values()) - {marker}:
                        self.assertNotIn(other, prompt)
                    self.assertNotIn("{{", prompt)
                    if style != "彩色手绘火柴人":
                        self.assertIn("原图颜色按本片画风转换", prompt)
                        self.assertIn("跨镜头沿用相同的视觉标记", prompt)
                    if refs:
                        self.assertIn("Mira · 图1；第1行第9字起用图2", prompt)
                        for i, file in enumerate(story["portraits"].values(), 1):
                            url = images["content"][2*i]["image_url"]["url"]
                            self.assertEqual(base64.b64decode(url.split(",")[1]), (root/file).read_bytes())
                    else:
                        self.assertIsNone(images)
                        self.assertIn("未提供角色参考图，请自主设计", prompt)
