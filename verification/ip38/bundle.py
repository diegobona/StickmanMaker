"""Run only our locally built, single-layer OCI layout in an isolated runc bundle."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import uuid

HOME = Path('/root/.local/share/stickman-local-5194')
FONT = Path('/mnt/c/Windows/Fonts/msyhbd.ttc')
VERIFY = Path(__file__).resolve().parents[1]


def unpack(image, dest):
    if (image.resolve().parent != Path('/root') or image.is_symlink() or
            not image.name.startswith('stickman-oci.') or image.stat().st_uid != 0):
        raise ValueError('only local builds in /root/stickman-oci.* are supported')
    def blob(ref):
        algo, digest = ref['digest'].split(':')
        if algo != 'sha256' or not re.fullmatch('[0-9a-f]{64}', digest):
            raise ValueError('invalid blob')
        path = image / 'blobs/sha256' / digest
        with path.open('rb') as stream:
            if path.stat().st_size != ref['size'] or hashlib.file_digest(stream, algo).hexdigest() != digest:
                raise ValueError('image digest mismatch')
        return path

    ref, = json.loads((image / 'index.json').read_bytes())['manifests']
    manifest = json.loads(blob(ref).read_bytes())
    layer, = manifest['layers']
    config = json.loads(blob(manifest['config']).read_bytes())
    if config['rootfs']['diff_ids'] != [layer['digest']]:
        raise ValueError('unexpected layer')
    print('image', ref['digest'], flush=True)
    dest.mkdir()
    subprocess.run(['tar', '-xf', blob(layer), '-C', dest], check=True)
    subprocess.run(['chown', '-hR', '200000:200000', dest], check=True)
    return config['config']


def fixture(prefix, dest):
    # Only finished inputs and a hash of the previous movie. Never mount a live job.
    if not re.fullmatch('[a-f0-9]{8,32}', prefix):
        raise ValueError('expected a unique hexadecimal job prefix')
    job, = (HOME / 'animation-jobs').glob('*/' + prefix + '*')
    if job.is_symlink() or job.parent.is_symlink() or not json.loads((job/'status.json').read_bytes()).get('finished'):
        raise ValueError('expected a finished job')
    dest.mkdir()
    for name in ['script.json', 'export.json', 'sdk-report.json', 'movie.mp4', 'work']:
        if (job/name).is_symlink():
            raise ValueError(name)
    for name in ['script.json', 'export.json', 'sdk-report.json']:
        shutil.copyfile(job/name, dest/name)
    for path in (job/'work').rglob('*'):
        if path.is_symlink() or not (path.is_dir() or path.is_file()):
            raise ValueError('unexpected workspace entry')
        if path.is_file() and path != job/'work/movie.mp4':
            target = dest / path.relative_to(job)
            target.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(path, target)
    for path in job.glob('ref-*.png'):
        if not path.is_file() or path.is_symlink():
            raise ValueError('bad reference')
        shutil.copyfile(path, dest/path.name)
    with (job/'movie.mp4').open('rb') as stream:
        (dest/'sha256').write_text(hashlib.file_digest(stream, 'sha256').hexdigest())


def run(args, base):
    config = unpack(args.image, base/'rootfs')
    checks = base/'checks'
    for path in ['ip15/offline.py', 'ip15/bridge.py', 'ip15/site.py', 'tuzi/aquarium.png', 'ip38/check.py']:
        (checks/path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(VERIFY/path, checks/path)
    (checks/'entry.json').write_text(json.dumps(config['Entrypoint']))
    (base/'offline').write_text('STICKMAN_IMAGE_API_KEY=offline-fixture\n')
    for prefix in args.job:
        fixture(prefix, checks/prefix)
    # Root inside runc maps to an unprivileged host UID. Only the trusted supervisor
    # needs mount/unshare capabilities. The existing studio drops them in its chroot.
    caps = ['CAP_' + item for item in
            'CHOWN FOWNER DAC_OVERRIDE SETGID SETUID SYS_CHROOT SYS_ADMIN NET_ADMIN KILL'.split()]
    ids = [dict(containerID=0, hostID=200000, size=65536)]
    proc = dict(cwd=config['WorkingDir'], env=config['Env'], noNewPrivileges=True,
                user=dict(uid=0, gid=0), capabilities=dict(bounding=caps, permitted=caps, effective=caps),
                args=[config['Entrypoint'][0], '-Bu', '/opt/verification/ip38/check.py', args.mode, *args.job])
    mounts = [dict(destination='/proc', type='proc', source='proc', options=['nosuid','noexec','nodev'])]
    for path, options in [('/dev', ['mode=755','size=16m']), ('/dev/shm', ['mode=1777','size=128m']),
                          ('/tmp', ['mode=1777','size=2g']), ('/run', ['mode=755','size=16m']),
                          (str(HOME/'animation-jobs'), ['mode=700','size=3g'])]:
        mounts.append(dict(destination=path, type='tmpfs', source='tmpfs', options=['nosuid', *options]))
    for source, dest in [(FONT, FONT), (checks, '/opt/verification'), (base/'offline', '/opt/web/.dev.vars')]:
        mounts.append(dict(source=str(source), destination=str(dest), type='bind',
                           options=['bind','ro','nosuid','nodev']))
    linux = dict(namespaces=[dict(type=k) for k in ['user','pid','ipc','uts','mount','network','cgroup']],
                 uidMappings=ids, gidMappings=ids,
                 resources=dict(cpu=dict(quota=200000, period=100000), memory=dict(limit=8*1024**3),
                                pids=dict(limit=768)))
    spec = dict(ociVersion='1.1.0', root=dict(path='rootfs', readonly=True), process=proc,
                hostname='stickman-offline', linux=linux, mounts=mounts)
    (base/'config.json').write_text(json.dumps(spec))
    name = 'ip38-' + uuid.uuid4().hex
    group = Path('/sys/fs/cgroup') / name
    peak = cpu = 0
    with subprocess.Popen([args.runc, '--root', base/'state', 'run', name], cwd=base) as proc:
        while proc.poll() is None:
            try:
                peak = max(peak, int((group/'memory.peak').read_text()))
                stats = dict(line.split() for line in (group/'cpu.stat').read_text().splitlines())
                cpu = int(stats['usage_usec'])
            except FileNotFoundError:
                pass  # runc creates the group on start and removes it on exit.
            try:
                proc.wait(timeout=0.25)
            except subprocess.TimeoutExpired:
                continue
        if proc.returncode:
            raise SystemExit(proc.returncode)
    if peak:
        print('cgroup peak MiB:', round(peak/1024**2), 'CPU seconds sampled:', round(cpu/1e6, 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('runc')
    parser.add_argument('image', type=Path)
    parser.add_argument('mode', choices=['probe','tests','replay','all'])
    parser.add_argument('job', nargs='*')
    options = parser.parse_args()
    if options.mode in ('replay', 'all') and not options.job:
        parser.error('supply a finished job prefix')
    os.umask(0o022)
    with tempfile.TemporaryDirectory(prefix='ip38-', dir='/tmp') as temp:
        os.chown(temp, 200000, 200000)
        run(options, Path(temp))
