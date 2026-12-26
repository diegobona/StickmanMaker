import unittest

from story_cues import story_cues


class StoryCues(unittest.TestCase):
    def test_editor_script_through_final_action(self):
        text = ("Scene 1:\r\n\r\n旁白：I met my future self at 2:00.\r\n"
                "Visual: Two cups on a table.\r\nYoung Me: Okay?\r\n"
                "Silence: 2 sec\r\n【Future Me】：Okay?\r\n"
                "第二幕\r\n[Action] She waves and fades away.\r\n"
                "Narration: I went straight to sleep.\r\n画面：Fade to black.")
        self.assertEqual(story_cues(text), [
            dict(id=1, kind="speech", text="I met my future self at 2:00."),
            dict(id=2, kind="visual", text="Two cups on a table."),
            dict(id=3, kind="speech", text="Okay?"),
            dict(id=4, kind="pause", text="2 sec"),
            dict(id=5, kind="speech", text="Okay?"),
            dict(id=6, kind="visual", text="She waves and fades away."),
            dict(id=7, kind="speech", text="I went straight to sleep."),
            dict(id=8, kind="visual", text="Fade to black."),
        ])

    def test_visual_only_story_and_holds(self):
        cues = story_cues("场景一：出场：一只猫\n同步动作：眨眼\n独立动作：起跳\n"
                          "静默：2秒\n[Pause]\n动作：落地。")
        self.assertEqual([c["kind"] for c in cues],
                         ["visual", "visual", "visual", "pause", "pause", "visual"])
        self.assertEqual(cues[-1]["text"], "落地。")

    def test_multilingual_names_utterances_and_writer_references(self):
        script = ("[[1|José]]：¡Adiós!\nलीला: नमस्ते\nليلى: مرحباً\n"
                  "サクラ（心声）：おはよう\nNARRATOR: [[?|She]] kept her word. 🌍")
        self.assertEqual([c["text"] for c in story_cues(script)],
                         ["¡Adiós!", "नमस्ते", "مرحباً", "おはよう", "She kept her word. 🌍"])

    def test_cast_tokens_are_not_spoken_or_allowed_to_eat_the_next_words(self):
        script = ("@emma\n@emma (thought): Hello!\n"
                  "旁白：路人@长发走过。\n解说：小明（＠xiaoming）挥手。\n"
                  "Narration: A cat @classic, at dawn.\n＠艾玛：再见。")
        characters = [{"mentions": [{"word": "@长发", "line": 3, "column": 6}]}]
        cues = story_cues(script, characters)
        self.assertEqual(cues[0]["kind"], "visual")
        self.assertEqual([c["text"] for c in cues if c["kind"] == "speech"],
                         ["Hello!", "路人走过。", "小明挥手。", "A cat, at dawn.", "再见。"])

    def test_plain_prose_and_colons_are_preserved(self):
        lines = ["He said: just wait.", "02:00 in the morning.", "她说：谢谢。", "凌晨2:00，一切变了。",
                 "https://example.com", "I wrote to mia@example.com.", "Fin."]
        self.assertEqual([c["text"] for c in story_cues("\n".join(lines))], lines)
        self.assertEqual(story_cues("\n  \n"), [])

    def test_no_cast_snapshot_and_empty_labels(self):
        text = "旁白：\n＠小明\n[Lead]: Ready?\nSpeaker 2: 10 seconds!\n【画面】小明消失。"
        self.assertEqual(story_cues(text), [
            dict(id=1, kind="visual", text="＠小明"),
            dict(id=2, kind="speech", text="Ready?"),
            dict(id=3, kind="speech", text="10 seconds!"),
            dict(id=4, kind="visual", text="小明消失。"),
        ])
