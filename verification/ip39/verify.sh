#!/bin/bash
# From project root in disconnected WSL, with only the downloaded test outputs.
set -euo pipefail
sed 's@cd .tools/a05@cd .tools/ip39@' verification/a05/verify.sh | bash -s -- a439db20-s3 b9b4b607-s3 |tee .tools/ip39/films.log
python3 - <<'PY'
from pathlib import Path
import hashlib,json
root=Path('.tools/ip39')
probe=json.loads((root/'probe-s3.json').read_bytes())
assert probe['result']['state']=='passed' and probe['end']['running']
for key in ('a439db20','b9b4b607'):
    job=json.loads((root/(key+'-s3.json')).read_bytes())
    result=job['result']
    baseline=json.loads((Path('.tools/a05')/(key+'.json')).read_bytes())
    assert job['end']['running'] and result['state']=='finished'
    assert result['references']==list(baseline['refs'].values())
    assert result['requests']==2 and result['review']
    assert result['media']['freezeCheck']=='passed'
    assert result['mp4']==hashlib.sha256((root/(key+'-s3.mp4')).read_bytes()).hexdigest()
    print(key,'cold',job['cold'],'upload',job['upload'],'service',result['seconds'],'duration',job['duration'],'refs',len(result['references']),'review',len(result['review']),'mp4',result['mp4'])
PY
