"""Offline integration checks with the live Linux renderer and its actual logo."""
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from watermark import render_watermark


def ffmpeg(*args):
    return subprocess.check_output(["ffmpeg", "-nostdin", "-v", "error", *args], timeout=30)


def audio_hash(path):
    return ffmpeg("-i", path, "-map", "0:a:0", "-c:a", "copy", "-f", "hash", "-")


@unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"), "requires offline Linux studio")
class WatermarkTest(unittest.TestCase):
    def test_trial_copy_preserves_media_and_crosses_picture_above_subtitles(self):
        home = Path.home()/".local/share/stickman-local-5194"
        path = f"{home}/c09/venv/bin:{home}/bin:{os.environ['PATH']}"
        with TemporaryDirectory() as tmp, patch.dict(os.environ, PATH=path, NODE_PATH=str(home/"c09/node_modules")):
            mark = Path(tmp)/"mark.png"
            subprocess.run(["node", Path(__file__).parent/"container/watermark.cjs", mark], check=True, timeout=15)
            alpha = ffmpeg("-i", mark, "-vf", "alphaextract", "-f", "rawvideo", "-")
            self.assertIn(max(alpha), range(90, 116))
            seconds, fps = 30, 10
            for w, h in ((360, 640), (640, 360), (480, 480)):
                with self.subTest(w=w, h=h):
                    original, copy = Path(tmp)/f"{w}.mp4", Path(tmp)/f"{w}-trial.mp4"
                    ffmpeg("-f", "lavfi", "-i", f"color=s={w}x{h}:r={fps}", "-f", "lavfi", "-i", "sine",
                           "-t", str(seconds), "-c:v", "libx264", "-c:a", "aac", original)
                    before = original.read_bytes()
                    render_watermark(original, copy, mark)
                    self.assertEqual(before, original.read_bytes())
                    self.assertEqual(audio_hash(original), audio_hash(copy))
                    frames = ffmpeg("-i", copy, "-pix_fmt", "gray", "-f", "rawvideo", "-")
                    self.assertEqual(len(frames), seconds * fps * w * h)
                    positions = []
                    for start in range(0, len(frames), w*h):
                        # On the black test clip only the watermark rises above this threshold.
                        pixels = [i for i, luma in enumerate(frames[start:start + w*h]) if luma > 40]
                        self.assertTrue(pixels)
                        top, bottom = pixels[0] // w, pixels[-1] // w
                        self.assertGreaterEqual(top, h * .2)  # Survives a 20% top crop.
                        self.assertLess(bottom, h * .8)  # Keep the subtitle band clear.
                        columns = [i % w for i in pixels]
                        positions.append(((min(columns) + max(columns)) / (2*w), (top + bottom) / (2*h)))

                    xs, ys = zip(*positions)
                    self.assertLess(min(xs), .35)
                    self.assertGreater(max(xs), .65)
                    self.assertLess(min(ys), .3)
                    self.assertGreater(max(ys), .6)
                    central = sum(.25 <= x <= .75 and .3 <= y <= .75 for x, y in positions)
                    self.assertGreaterEqual(central, .15 * len(positions))
