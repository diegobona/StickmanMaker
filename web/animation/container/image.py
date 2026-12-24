"""Write a local OCI image layout from the offline Linux layer."""
import hashlib
import json
from pathlib import Path
import sys


out = Path(sys.argv[1])
blobs = out / 'blobs/sha256'
home = '/root/.local/share/stickman-local-5194'


def descriptor(path, kind):
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    size = path.stat().st_size
    path.rename(blobs / digest)
    return dict(mediaType='application/vnd.oci.image.' + kind, size=size, digest='sha256:' + digest)


def metadata(kind, payload):
    temp = out / 'metadata.json'
    temp.write_text(json.dumps(payload, separators=(',', ':')))
    return descriptor(temp, kind + '.v1+json')


layer = descriptor(out / 'layer.tar', 'layer.v1.tar')
config = metadata('config', dict(
    architecture='amd64', os='linux',
    config=dict(
        Env=['HOME=/root', 'LANG=C.UTF-8', 'PYTHONDONTWRITEBYTECODE=1',
             f'PATH={home}/c09/venv/bin:{home}/bin:/usr/sbin:/usr/bin:/bin'],
        WorkingDir='/opt/web/animation',
        Entrypoint=[home + '/ip15/env/bin/python', '-Bu', 'local.py', '--antigravity']),
    rootfs=dict(type='layers', diff_ids=[layer['digest']])))
manifest = metadata('manifest', dict(schemaVersion=2, config=config, layers=[layer],
                                     mediaType='application/vnd.oci.image.manifest.v1+json'))
manifest['annotations'] = {'org.opencontainers.image.ref.name': 'stickman-animation:offline'}
(out / 'index.json').write_text(json.dumps(dict(schemaVersion=2, manifests=[manifest])))
(out / 'oci-layout').write_text('{"imageLayoutVersion":"1.0.0"}')
print(out, manifest['digest'], layer['size'])
