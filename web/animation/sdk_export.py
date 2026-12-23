"""Repeat a creator-declared export, never the last arbitrary tool command."""
from contextlib import contextmanager
import hashlib
import os
from pathlib import Path
import shlex
import shutil
import stat
import time
import uuid

import batch
import studio_run
from ledger import read
from runner import save


def relative(name):
    path = Path(name)
    if path.is_absolute():
        path = path.relative_to('/work')
    if not path.parts or '..' in path.parts or path == Path('movie.mp4'):
        raise ValueError('请列出制作文件或子目录，不包括成片和整个工作区')
    return path


def version(work, inputs):
    """Content, not timestamps. Never follow a link out of the untrusted workspace."""
    state = hashlib.sha256()
    def visit(path):
        mode = path.lstat().st_mode
        if stat.S_ISDIR(mode):
            for child in sorted(path.iterdir()):
                visit(child)
        elif stat.S_ISREG(mode):
            state.update(os.fsencode(path.relative_to(work)) + b'\0')
            with path.open('rb') as stream:
                state.update(hashlib.file_digest(stream, 'sha256').digest())
        else:
            raise ValueError('导出依赖必须是普通文件或目录')
    if work.is_symlink():
        raise ValueError('工作区不可用')
    for name in sorted(set(inputs)):
        path = work
        for part in relative(name).parts:
            path = path / part
            if path.is_symlink():
                raise ValueError('导出依赖不能是链接')
        visit(path)
    return state.hexdigest()


def recipe(work, argv, inputs):
    if not argv or not argv[0].strip() or not inputs or not all(isinstance(s,str) and '\0' not in s for s in argv+inputs):
        raise ValueError('请指定完整导出入口和创作依赖')
    files = sorted({str(relative(name)) for name in inputs})
    return dict(argv=argv, inputs=files, version=version(work, files))


@contextmanager
def snapshot(folder):
    # The sandbox only accepts opaque job IDs. Keep this transient copy private
    # (no status, receipts or keys), with no old output to mistake for a new one.
    temp = folder.parent/str(uuid.uuid4())
    temp.mkdir(mode=0o700)
    work = folder/'work'
    try:
        def ignore(base, names):
            return [name for name in names if (Path(base)==work and name=='movie.mp4') or
                    not stat.S_ISREG((Path(base)/name).lstat().st_mode) and
                    not stat.S_ISDIR((Path(base)/name).lstat().st_mode)]
        copy = shutil.copytree(work, temp/'work', ignore=ignore, symlinks=True)
        for base, _, files in os.walk(copy):
            os.chown(base,65534,65534)
            for name in files:
                os.chown(Path(base)/name,65534,65534,follow_symlinks=False)
        yield copy
    finally:
        shutil.rmtree(temp,ignore_errors=True)


def finalize(folder, story, notify, *, deadline=None):
    """One local replay at session end, even on a budget stop or transport error."""
    entry = folder/'export.json'
    if not entry.is_file() or not (folder/'movie.mp4').is_file():
        return
    started = time.monotonic()
    record = {}
    try:
        plan = read(entry)
        current = recipe(folder/'work',plan['argv'],plan['inputs'])
        if current['version'] == plan['version']:
            return
        record.update(source=current['version'], previous=plan['version'])
        notify('正在本地导出 Helium 的最新修改',movie=True,refining=True)
        with snapshot(folder) as copy:
            if version(copy,plan['inputs']) != current['version']:
                raise ValueError('创作版本有变化')
            log = studio_run.execute(copy, shlex.join(plan['argv']),deadline=deadline)
            if version(copy,plan['inputs']) != current['version']:
                raise ValueError('导出过程中改写了创作文件')
            # A successful exit and fresh validated bytes are both necessary.
            report=batch.accept_movie(folder,story,'sdk',log,source_work=copy)
        save(folder/'sdk-report.json',report)
        save(entry,current)
        (folder/'sdk-error.json').unlink(missing_ok=True)
        record['result']='updated'
    except Exception as exc:
        record.update(result='failed',error=type(exc).__name__)
    record['seconds']=round(time.monotonic()-started,2)
    save(folder/'export-result.json',record)
    notify('本地导出完成' if record['result']=='updated' else '最新修改未能导出，已保留上次合格版',
           movie=True,refining=False,exportStatus=record['result'],exportSeconds=record['seconds'],
           **({'reviewFramesSent':False} if record['result']=='updated' else {}))
