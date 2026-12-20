"""Produce a lightweight listening copy with the actual speech, cues and music."""
from pathlib import Path
import json
import re
import sys
import subprocess
from story.fast import timeline

source=json.loads(Path('input.json').read_bytes())
Path('preview.json').rename('fast.json')
plan=timeline(source, bool(re.search(r'[\u4e00-\u9fff]',source['text'])))
Path('timeline.json').write_text(json.dumps(plan,ensure_ascii=False),encoding='utf8')
Path('voice.wav').replace('speech.wav')
subprocess.run([sys.executable,Path(__file__).parent/'vendor/engine/audio.py'],check=True)
subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i','sound.wav','-af',
                'alimiter=limit=0.93:level=0:latency=1','-b:a','128k','preview.mp3'],check=True)
Path('cues.json').write_text(json.dumps(plan['captions'],ensure_ascii=False),encoding='utf8')
