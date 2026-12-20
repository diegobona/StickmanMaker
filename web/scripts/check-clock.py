"""Offline checks for the post-tempo speech clock and phrase wrapping."""
from pathlib import Path
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'renderer'))
from story.fast_timing import caption_ranges, mark_phrases, measure_speech

wave = np.zeros(48000 * 5)
wave[960:62400] = .1
wave[120000:168000] = .14
marks = [dict(a=0, b=2.3, word="Go."), dict(a=2.5, b=4.3, word="Now!"),
         dict(a=4.3, b=5, word="Wave.")]
measure_speech(wave, 48000, marks, [dict(i=0, j=2, role="lead"), dict(i=2, j=3, role="silent")])
assert abs(marks[0]['b']-1.34)<.01 and abs(marks[1]['b']-3.54)<.01
assert marks[2]['b'] == 5
for zh, units in [(True, list("沿着小溪我们发现了新的植物标本")),
                  (False, "All the boats sailed into the harbor after midnight".split())]:
    words = [dict(word=w, a=i*.25, b=i*.25+.23) for i,w in enumerate(units)]
    mark_phrases(words, [dict(i=0,j=len(words))], zh)
    ranges = list(caption_ranges(words, 0, len(words), zh, set()))
    assert all(j-i>1 and not words[i].get("joined") for i,j in ranges)
    assert [k for i,j in ranges for k in range(i,j)] == list(range(len(words)))
    print("PASS", ["".join(units[i:j]) if zh else " ".join(units[i:j]) for i,j in ranges])

