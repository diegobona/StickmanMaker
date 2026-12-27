"""Local delivery checks. The optional integration uses only the bundled voice model."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

import batch
import ledger
import sdk_state
from runner import save
import story_check
from story_check import IncompleteStory
import visual_guard


class Coverage(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.work = self.folder / "work"
        self.work.mkdir()
        self.story = dict(script="Narration: The sun has set.\nPause: 1 sec\n"
                                 "Mira: Our little friend is finally home.\nVisual: The door closes.",
                          seconds=60, pipeline=7, size=[1280, 720])
        self.report = dict(videoSeconds=60, audioSeconds=59.98, fps=24)
        story_check.prepare_cues(self.work, self.story)
        self.rows = ledger.read(self.work / "story-cues.json")
        for row, (a, b) in zip(self.rows, [(0, 2), (2, 3), (54, 58), (58, 60)], strict=True):
            row.update(start=a, end=b)

    def check(self, rows):
        save(self.work / "story-timing.json", rows)
        return story_check.timeline(self.work, self.story, self.report)

    def test_ordered_and_complete_even_after_working_copy_edits(self):
        self.assertEqual(self.check(self.rows), self.rows)
        (self.work/"story-cues.json").unlink()
        save(self.work/"story-cues.json", self.rows[:-1])
        with self.assertRaises(IncompleteStory):
            self.check(self.rows[:-1])
        for change in (dict(text="Our little friend."), dict(id=2), dict(start=1),
                       dict(end=60), dict(end=68), dict(end=float("nan")), dict(end="59")):
            with self.subTest(change=change), self.assertRaises(IncompleteStory):
                self.check([*self.rows[:2], {**self.rows[2], **change}, self.rows[-1]])
        with self.assertRaises(IncompleteStory):
            self.check([*self.rows[:-1], dict(self.rows[-1], end=68)])
        with self.assertRaises(IncompleteStory):
            self.check([self.rows[0], dict(self.rows[1], end=2.1), *self.rows[2:]])

    def test_missing_or_untrusted_timing_is_not_a_delivery(self):
        for link in (False, True):
            if link:
                (self.work/"story-timing.json").symlink_to(self.folder/"script.json")
            with self.assertRaises(IncompleteStory):
                story_check.timeline(self.work, self.story, self.report)

    def test_preflight_reports_overflow_before_render_and_rechecks_corrections(self):
        gate = sdk_state.Checkpoint(self.folder, self.story, self.fail)
        self.assertEqual(gate.capture(None), "")
        save(self.work/"story-timing.json", [*self.rows[:-1], dict(self.rows[-1], end=68)])
        self.assertIn("超出 60 秒", gate.capture(None))
        self.assertTrue(ledger.read(self.folder/"sdk-error.json")["incompleteStory"])
        self.check(self.rows)
        self.assertIn("voice-1.wav", gate.capture(None))
        self.assertFalse((self.folder/"movie.mp4").exists())

    def test_action_only_film_does_not_require_a_voice(self):
        self.story["script"] = "Action: She opens the door.\nVisual: She waves goodbye."
        story_check.prepare_cues(self.work, self.story)
        rows = ledger.read(self.work/"story-cues.json")
        rows[0].update(start=0, end=58)
        rows[1].update(start=58, end=60)
        self.check(rows)
        frames = b"\x90" * (visual_guard.FRAME * 60 * visual_guard.FPS)
        result = story_check.verify(None, self.work, self.story, self.report, frames)
        self.assertEqual(result, dict(cues=2, voices=0, lastEnd=60))
        with self.assertRaisesRegex(IncompleteStory, "全黑"):
            story_check.verify(None, self.work, self.story, self.report, bytes(len(frames)))

    def test_missing_middle_shot_cannot_hide_behind_a_valid_ending(self):
        self.story["script"] = "Action: She arrives.\nVisual: The door opens.\nAction: She waves."
        story_check.prepare_cues(self.work, self.story)
        rows = ledger.read(self.work/"story-cues.json")
        for row, (start, end) in zip(rows, [(0, 55), (55, 58), (58, 60)], strict=True):
            row.update(start=start, end=end)
        self.check(rows)
        stride = visual_guard.FRAME * visual_guard.FPS
        frames = b"\x90" * (stride * 55) + bytes(stride * 3) + b"\x80" * (stride * 2)
        with self.assertRaisesRegex(IncompleteStory, "第 2 项"):
            story_check.verify(None, self.work, self.story, self.report, frames)
        self.story["script"] = self.story["script"].replace("The door opens.", "Fade to black.")
        self.check([rows[0], dict(rows[1], text="Fade to black."), rows[2]])
        story_check.verify(None, self.work, self.story, self.report, frames)

    def timed_shots(self, ending="The street blooms."):
        self.story.update(script="Action: Robo waters the flower.\nVisual: "+ending,
                          seconds=30, timedDraft=True)
        story_check.prepare_cues(self.work, self.story)
        rows = ledger.read(self.work/"story-cues.json")
        rows[0].update(start=0, end=20)
        rows[1].update(start=20, end=30)
        self.check(rows)
        return rows

    def test_timed_film_must_cover_the_ending(self):
        rows = self.timed_shots()
        rows[-1].update(end=24)
        with self.assertRaisesRegex(IncompleteStory, "片尾"):
            self.check(rows)
        rows[0].update(end=30)  # A long first action cannot replace the ending.
        with self.assertRaisesRegex(IncompleteStory, "片尾"):
            self.check(rows)
        rows[-1].update(end=29)
        self.check(rows)
        self.story.pop("timedDraft")
        rows[-1].update(end=24)
        self.check(rows)

    def test_timed_film_rejects_blank_runs_and_frozen_tail_but_allows_end_cards(self):
        self.timed_shots()
        fps, frame = visual_guard.FPS, visual_guard.FRAME
        moving = b"".join(bytes([i*29%256])*(frame//2) + bytes([90])*(frame//2)
                          for i in range(30*fps))
        stride = fps*frame
        white = b"\xff"*stride
        blue = b"\x04\x10\xe0"*(stride//3)
        still = moving[-frame:]*fps

        def verify(samples):
            visual_guard.validate(samples, 30)
            story_check.verify(None, self.work, self.story, self.report, samples)

        for pad in (white, blue, bytes(stride), still):
            with self.subTest(color=pad[:3]), self.assertRaises(IncompleteStory):
                verify(moving[:25*stride]+pad*5)
        with self.assertRaises(IncompleteStory):
            verify(moving[:8*stride]+blue*4+moving[12*stride:])
        verify(moving[:29*stride]+bytes(stride))
        self.timed_shots("片尾，机器人走向花海。")
        with self.assertRaises(IncompleteStory):
            verify(moving[:25*stride]+still*5)
        for card in ("End card: A new beginning", "On-screen text: Thank you!", "片尾字幕：再见！"):
            with self.subTest(card=card):
                self.timed_shots(card)
                verify(moving[:25*stride]+still*5)
        self.timed_shots("Fade to black.")
        verify(moving[:29*stride]+bytes(stride))
        with self.assertRaises(IncompleteStory):
            verify(moving[:25*stride]+bytes(stride)*5)
        self.story.pop("timedDraft")
        verify(moving[:25*stride]+white*5)

    @unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"), "requires offline Linux studio")
    def test_real_aac_rejects_cut_speech_despite_full_length_and_sound_underneath(self):
        home = Path.home()/".local/share/stickman-local-5194"
        env = dict(os.environ, PYTHONPATH=":".join(str(home/p) for p in
                   ("c10/voice-deps", "c10/speech-deps", "m16/zh")))
        # Exercise a real 60 s AAC encode with two different voices. The bad
        # exports have identical video and background noise for all 60 seconds.
        subprocess.run([home/"c09/venv/bin/python", "-c", """
import json
from pathlib import Path
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro
d = Path.home()/'.local/share/stickman-local-5194/c10/local-voice'
tts = Kokoro(str(d/'model.onnx'), str(d/'voices.bin'))
rows = json.loads(Path('story-cues.json').read_text())
mix = np.random.default_rng(1).normal(0, .005, 60*24000)
for idx, pos, voice in [(0, 1, 'am_michael'), (2, 54, 'af_heart')]:
    row = rows[idx]
    x, sr = tts.create(row['text'], voice=voice, lang='en-us')
    sf.write('voice-%s.wav'%row['id'], x, sr, subtype='PCM_16')
    row.update(start=pos, end=pos+len(x)/sr)
    if idx == 2:
        sf.write('missing.wav', mix, sr)
        cut = mix.copy()
        cut[pos*sr:pos*sr+len(x)//2] += x[:len(x)//2]
        sf.write('cut.wav', cut, sr)
        # Keep the full track and background sound, drop only a short part of
        # the line. Adjacent intact words must not mask it.
        step = sr//25
        rms = np.sqrt(np.mean(np.pad(x, (0, -len(x)%step)).reshape(-1, step)**2, axis=1))
        last = np.flatnonzero(rms >= rms.max()*.045)[-1]
        middle = np.flatnonzero(rms >= rms.max()*.2)
        for label, start in [('tail', last), ('middle', middle[len(middle)//2])]:
            damaged = x.copy()
            damaged[start*step:(start+1)*step] = 0
            partial = mix.copy()
            partial[pos*sr:pos*sr+len(x)] += damaged
            sf.write(label+'.wav', partial, sr)
    mix[pos*sr:pos*sr+len(x)] += x
rows[1].update(start=5, end=6)
rows[3].update(start=58, end=60)
sf.write('full.wav', mix, sr)
Path('story-timing.json').write_text(json.dumps(rows))
"""], check=True, env=env, cwd=self.work, timeout=90)
        def ffmpeg(*args):
            subprocess.run(["ffmpeg", "-y", "-nostdin", "-v", "error", *args],
                           cwd=self.work, check=True, timeout=30)
        ffmpeg("-f", "lavfi", "-i", "testsrc2=size=256x144:rate=8:duration=60",
               "-c:v", "libx264", "-preset", "ultrafast", "source.mp4")
        def encode(name):
            ffmpeg("-i", "source.mp4", "-i", name+".wav", "-c:v", "copy",
                   "-ar", "48000", "-ac", "2", "-c:a", "aac", "movie.mp4")
        (self.folder/"media").mkdir()
        notified = []
        gate = sdk_state.Checkpoint(self.folder, self.story, lambda *a, **kw: notified.append(kw))
        self.assertIn("预检通过", gate.capture(None))
        self.assertFalse(notified)
        encode("missing")
        self.assertIn("校验未通过", gate.capture(None))
        self.assertTrue(ledger.read(self.folder/"sdk-error.json")["incompleteStory"])
        self.assertFalse(notified)
        self.assertFalse((self.folder/"movie.mp4").exists())
        encode("full")
        feedback = gate.capture(None)
        self.assertIn("可下载", feedback)
        self.assertIn("脚底悬空", feedback)
        self.assertIn("手与道具", feedback)
        self.assertIn("相邻帧", feedback)
        self.assertEqual(ledger.read(self.folder/"sdk-report.json")["story"]["voices"], 2)
        good = (self.folder/"movie.mp4").read_bytes()
        for name in ("cut", "tail", "middle"):
            with self.subTest(name=name):
                encode(name)
                self.assertIn("第 3 句", gate.capture(None))
        self.assertEqual(len(notified), 1)
        self.assertEqual((self.folder/"movie.mp4").read_bytes(), good)
        self.assertFalse((self.folder/"previous.mp4").exists())
        # Local re-export must inspect the snapshot's own timing, not stale
        # files left by an earlier successful export.
        copy = shutil.copytree(self.work, self.folder/"replay")
        (copy/"movie.mp4").write_bytes(good)
        (copy/"story-timing.json").unlink()
        with self.assertRaises(batch.Pause):
            batch.accept_movie(self.folder, self.story, "sdk", "exit 0\n", source_work=copy)
        self.assertTrue(ledger.read(self.folder/"sdk-error.json")["incompleteStory"])


if __name__ == "__main__":
    unittest.main()
