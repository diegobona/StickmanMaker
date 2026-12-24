"""Inside the disconnected container. All requests use loopback and a dummy key."""
import base64
import hashlib
import hmac
import http.client
import json
import os
from pathlib import Path
import shlex
import shutil
import socket
import subprocess
import sys
import time
import uuid

ROOT = Path('/opt/verification')
sys.path.insert(0, str(Path.cwd()))


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def request(path, *, signed=True, post=False):
    now = str(int(time.time()*1000))
    ident = str(uuid.uuid4()) if post else ''
    body = b'{}' if post else b''
    headers = {'x-owner':'offline', 'x-stamp':now, 'idempotency-key':ident}
    if signed:
        key = hmac.digest(b'offline-fixture', b'animation-local-v1', 'sha256').hex().encode()
        data = f'animation-v1\n{now}\noffline\n{path}\n{ident}\n'.encode() + body
        headers['x-signature'] = hmac.digest(key, data, 'sha256').hex()
    con = http.client.HTTPConnection('127.0.0.1', 19350, timeout=5)
    try:
        con.request('POST' if post else 'GET', '/'+path, body, headers)
        reply = con.getresponse()
        return reply.status, json.loads(reply.read())
    finally:
        con.close()


def service():
    proc = subprocess.Popen(json.loads((ROOT/'entry.json').read_bytes()))
    try:
        for _ in range(120):
            require(proc.poll() is None, 'local.py stopped')
            try:
                code, info = request('jobs')
                break
            except ConnectionRefusedError:
                time.sleep(.1)
        else:
            raise TimeoutError('service did not start')
        require(code == 200 and info['pipeline'] == 7 and info['antigravity']
                and not info['enabled'] and not info['jobs'], 'unexpected service configuration')
        require(request('jobs', signed=False)[0] == 403, 'unsigned request accepted')
        for route in ('film','draft'):
            require(request(route, post=True)[0] == 403, 'paid route accepted')
        print('service: pipeline 7, SDK enabled, no jobs, unsigned and paid requests rejected')
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def workspace():
    import local
    path = local.STORE/(uuid.uuid4().hex*2)/str(uuid.uuid4())/'work'
    path.mkdir(parents=True)
    os.chown(path, 65534, 65534)
    return path


def execute(work, cmd):
    import studio_run
    log = studio_run.execute(work, cmd)
    require(log.startswith('exit 0\n'), log[-1000:])
    return log


def probe():
    import studio_run
    work, other = workspace(), workspace()
    (other/'private').write_text('private')
    print('studio voices:', len(studio_run.verify_runtime(work).split(',')))
    log = execute(work, f"""set -eu
test "$(id -u)" = 65534
test ! -e /opt/web/.dev.vars
test ! -e /opt/verification
test ! -e {other}/private
test ! -w /usr/bin
test ! -w /tts/model.onnx
test ! -w /nodes
python3 - <<'PY'
import socket, pathlib, os
assert [name for _,name in socket.if_nameindex()] == ['lo']
assert not any('API_KEY' in name for name in os.environ)
assert int(pathlib.Path('/proc/self/status').read_text().split('CapEff:')[1].split()[0], 16) == 0
PY
echo isolated > probe.txt
node --version
ffmpeg -version | head -1
""")
    require((work/'probe.txt').read_text().strip() == 'isolated', 'workspace not writable')
    require(not (other/'probe.txt').exists(), 'cross-job write')
    print('studio isolation passed', log.strip())
    print(execute(work, """python3 - <<'PY'
from kokoro_onnx import Kokoro
from misaki.zh import ZHG2P
import numpy as np, soundfile as sf
voice = Kokoro('/tts/model.onnx','/tts/voices.bin')
samples, rate = voice.create(ZHG2P()('我们一起出发吧。')[0],voice='zm_yunxi',speed=1.0,is_phonemes=True)
assert len(samples) > rate / 4 and np.isfinite(samples).all() and np.max(np.abs(samples)) > 0.01
sf.write('voice.wav',samples,rate)
print('voice',rate,len(samples))
PY""").strip())


def tests():
    for path in ['offline.py','site.py']:
        subprocess.run([sys.executable, '-B', ROOT/'ip15'/path], check=True, timeout=150)
    subprocess.run(['/usr/bin/python3', '-B', '-m', 'unittest', 'discover'],
                   env=dict(os.environ, ANIMATION_TEST_SANDBOX='1', ANIMATION_TEST_PREFLIGHT='1'),
                   check=True, timeout=360)


def review(root, story, sheet=None):
    import sdk_cache
    import sdk_session
    import sdk_previews
    brief, portraits = sdk_session.website_brief(root, story)
    messages = [dict(role='user', content=brief)]
    if sheet:
        url = 'data:image/png;base64,' + base64.b64encode(sheet.read_bytes()).decode()
        messages.append(dict(role='user', content=[dict(type='image_url', image_url=dict(url=url))]))
    payload = dict(messages=messages)
    if portraits:
        payload = sdk_cache.with_portraits(payload, portraits, 1)
    _, raw, _ = sdk_previews.transport(payload, 1, portraits)
    images = [base64.b64decode(part['image_url']['url'].split(',',1)[1], validate=True)
              for msg in json.loads(raw)['messages'] if isinstance(msg['content'], list)
              for part in msg['content'] if part['type']=='image_url']
    originals = []
    for ref in story['portraits'].values():
        data = (root/ref).read_bytes()
        require(data == (root/'work'/ref).read_bytes(), 'workspace reference differs')
        originals.append(data)
    require(images == ([sheet.read_bytes()] if sheet else []) + originals,
            'missing, reordered or re-encoded images')


def replay(source):
    import batch
    import sdk_export
    work = workspace()
    folder = work.parent
    story = json.loads((source/'script.json').read_bytes())
    require(story['pipeline']==7, 'expected SDK job')
    plan = json.loads((source/'export.json').read_bytes())
    baseline = json.loads((source/'sdk-report.json').read_bytes())
    for path in [source/'script.json', *source.glob('ref-*.png')]:
        shutil.copyfile(path, folder/path.name)
    shutil.copytree(source/'work', work, dirs_exist_ok=True)
    for item in [work, *work.rglob('*')]:
        os.chown(item,65534,65534)
    require(not (work/'movie.mp4').exists(), 'stale output')
    require(sdk_export.recipe(work, plan['argv'], plan['inputs']) == plan, 'stale recipe')
    review(folder, story)
    print(source.name, 'references', len(story['portraits']), 'starting fresh encode')
    start = time.monotonic()
    log = execute(work, shlex.join(plan['argv']))
    elapsed = time.monotonic() - start
    require(sdk_export.version(work, plan['inputs']) == plan['version'], 'inputs changed')
    sheet = folder/'sheet.png'
    report = batch.accept_movie(folder, story, 'sdk', log, sheet=sheet)
    review(folder, story, sheet)
    for key in ('width','height','video','fps','audio','channels','sampleRate','videoSeconds','audioSeconds','freezeCheck'):
        require(report[key] == baseline[key], f'wrong {key}: {report[key]}')
    with (folder/'movie.mp4').open('rb') as stream:
        movie = hashlib.file_digest(stream, 'sha256').hexdigest()
    preview = hashlib.sha256(sheet.read_bytes()).hexdigest()
    print(json.dumps(dict(job=source.name, encodeSeconds=round(elapsed,2), report=report,
                          sheet=preview, mp4=movie, original=(source/'sha256').read_text())))
    if baseline.get('sheet'):
        require(preview == baseline['sheet'], 'different review sheet')
    require(movie == (source/'sha256').read_text(), 'different MP4 bytes')


if __name__ == '__main__':
    require([n for _,n in socket.if_nameindex()] == ['lo'], 'offline network required')
    subprocess.run(['ip','link','set','lo','up'],check=True)
    service()
    mode = sys.argv[1]
    if mode in ('probe','all'):
        probe()
    if mode in ('tests','all'):
        tests()
    if mode in ('replay','all'):
        for job in sys.argv[2:]:
            replay(ROOT/job)
