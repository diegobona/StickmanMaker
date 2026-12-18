"""Generate a portable, local HTML review page using only the first MP4 files."""
from pathlib import Path
import json
root=Path(__file__).resolve().parent
data=json.loads((root/'measured.json').read_bytes())
template=(root/'review-template.html').read_text('utf8')
(root/'index.html').write_text(template.replace('/*RECORDS*/[]',json.dumps(data,ensure_ascii=False).replace('<',r'\u003c')),encoding='utf8')
