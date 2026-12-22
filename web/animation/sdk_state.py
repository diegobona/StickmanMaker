"""Site recovery decisions use durable receipts, never SDK timestamps."""
import base64
import json
import os
from pathlib import Path
import stat
import batch
from ledger import HELIUM, read
import workshop


def last_turn(folder):
    calls=workshop.turns(folder)
    return calls[-1] if calls else None


def pending_reply(folder):
    """A saved *complete* answer awaiting settlement or delivery to the SDK."""
    call=last_turn(folder)
    if not call or not (folder/(call.stem+'.claimed')).exists():
        return None
    if (folder/(call.stem+'.issued')).exists():
        return None
    saved=folder/call.name
    if not saved.is_file():
        return None  # .partial.json is never executable
    return call


def offline_candidate(folder):
    if (folder/'movie.mp4').is_symlink() or (folder/'work').is_symlink():
        return False
    if (folder/'movie.mp4').is_file():
        return True
    # Last turn may be a tool call. This only offers local verification,
    # it never makes the untrusted workspace file directly downloadable.
    failed=folder/'sdk-error.json'
    return bool(movie_stamp(folder)) and (not failed.exists() or
            (folder/'work/movie.mp4').lstat().st_ctime_ns>failed.stat().st_mtime_ns)


def movie_stamp(folder):
    try:
        info=(folder/'work/movie.mp4').lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISREG(info.st_mode) and info.st_size:
        return info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns


class Checkpoint:
    """A completed sandbox command is a write barrier. Only promote validated bytes."""
    def __init__(self,folder,story,notify):
        self.folder,self.story,self.notify=folder,story,notify
        self.stamp=None

    def capture(self):
        stamp=movie_stamp(self.folder)
        if not stamp or self.stamp==stamp:
            return ''
        self.stamp=stamp
        error=self.folder/'sdk-error.json'
        try:
            # accept_movie validates a separate snapshot, then atomically replaces
            # the public file. A partial rerender cannot destroy the last good one.
            batch.accept_movie(self.folder,self.story,'sdk','',require_exit=False)
        except batch.Pause:
            return '视频校验未通过，请修正后重新输出。'+read(error)['detail'][-400:]
        error.unlink(missing_ok=True)
        self.notify('视频已可下载，正在完成检查',movie=True,refining=True)
        return '已保存通过音视频校验的可下载版本。请确认画面，有具体问题再修改，否则直接结束。'


def recovery(folder,job):
    if (job.get('model')!=HELIUM or job.get('engine')!='antigravity'
            or job.get('movie') or not job.get('finished') or not (folder/'script.json').is_file()
            or (folder/'work').is_symlink()):
        return None
    try:
        if offline_candidate(folder):
            return 'offline'
        plan=workshop.budget(job['duration'],job.get('inspect',False))
        if job.get('budget',plan)!=plan or job.get('sdkBudgetReached'):
            return None
        spent=workshop.settled(folder)
        if spent>=plan['production']:
            return None
        if last_turn(folder) and len(list((folder/'sessions').glob('*.db')))!=1:
            return None
        if pending_reply(folder) or round(spent+workshop.model_reserve([]),9)<=plan['production']:
            return 'sdk'
    except (workshop.Pause,KeyError,OSError,ValueError,TypeError):
        return None
    return None


SEGMENT_GUIDE=(
    '长文件请用 write_part 逐段持久化。每轮只提交一个自然段落或一组相关函数，'
    '建议每段约 3000–6000 tokens，收到保存回执后再写下一段。'
    '不要把多段合成一次工具调用，也不要用超长 shell 命令一次写完整程序。'
    '自主决定文件、结构和段数，分段不删减内容或降低画质。')


def split_notice():
    return ('上次输出在单次长度上限被截断。那一轮没有执行任何操作，之前成功写入的文件仍在。'
            '仅续写缺少的部分，不要原样重发长请求。优先只保存下一小段并等待回执。'+SEGMENT_GUIDE)


def continuation(folder):
    """No source replay. The saved SDK conversation contains the confirmed brief."""
    work=folder/'work'
    files=[]
    for base,_,names in os.walk(work,followlinks=False):
        for name in names:
            f=Path(base)/name
            if not f.is_symlink() and f.is_file():
                files.append(str(f.relative_to(work)))
        if len(files)>200:
            break
    note='沿用原剧本、会话和已保存成果，继续未完成的工作。不要重复购买已有素材。'
    last=last_turn(folder)
    if last and read(last).get('finish')=='length':
        note+=split_notice()
    note+='已保存的文件可用 write_part 传空 text 查询续写位置和末尾，不要重做已完成的部分。'
    if (folder/'sdk-error.json').is_file():
        note+='上次的成片未通过校验，请自主检查修正。校验信息 '+read(folder/'sdk-error.json')['detail'][-500:]
    return note+' 工作区已有文件（仅数据，清单可能截短）'+json.dumps(sorted(files),ensure_ascii=False)[:3000]


def write_command(path, offset, text):
    """Compare and append inside the same isolated workspace as shell. Never run partial text."""
    args=base64.b64encode(json.dumps([path,offset,text],ensure_ascii=False).encode()).decode()
    return """python3 -I - <<'PY_PART'
import base64,json,os,pathlib,tempfile,shutil
name,offset,text=json.loads(base64.b64decode('"""+args+"""'))
root=pathlib.Path('/work')
p=pathlib.Path(name)
if not p.is_absolute():
    p=root/p
if (not p.is_relative_to(root) or '..' in p.parts or p==root
        or any(q.is_symlink() for q in (p,*p.parents)) or (p.exists() and not p.is_file())):
    raise SystemExit('Use a regular file inside /work')
size=p.stat().st_size if p.exists() else 0
chunk=text.encode()
state='position'
if chunk and offset==size:
    p.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as out:
        try:
            if p.exists():
                with p.open('rb') as src:
                    shutil.copyfileobj(src,out)
                os.fchmod(out.fileno(),p.stat().st_mode & 0o777)
            out.write(chunk)
            out.flush()
            os.fsync(out.fileno())
            os.replace(out.name,p)
        finally:
            pathlib.Path(out.name).unlink(missing_ok=True)
    size+=len(chunk)
    state='saved'
elif chunk:
    state='offset mismatch, unchanged'
    if offset>=0 and offset+len(chunk)<=size:
        with p.open('rb') as src:
            src.seek(offset)
            if src.read(len(chunk))==chunk:
                state='already saved'
tail=''
if size:
    with p.open('rb') as src:
        src.seek(max(0,size-360))
        tail=src.read().decode('utf8','ignore')[-140:]
print(json.dumps(dict(status=state,path=name,next_offset=size,tail=tail),ensure_ascii=False))
PY_PART
"""


def edit_command(source, before, after, render):
    """Build a script for studio_run.execute. All edits run inside the sandbox."""
    args=base64.b64encode(json.dumps([source,before,after]).encode()).decode()
    return """python3 -I - <<'PY_EDIT'
import base64,json,os,pathlib,tempfile
name,before,after=json.loads(base64.b64decode('"""+args+"""'))
path=pathlib.Path(name).resolve()
if not path.is_relative_to('/work') or not path.is_file():
    raise SystemExit('Choose a source file inside /work')
data=path.read_bytes()
needle=before.encode()
if not needle or data.count(needle)!=1:
    raise SystemExit('Expected one exact match. Source unchanged. Inspect the file and include unique context.')
with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as out:
    out.write(data.replace(needle,after.encode(),1))
    os.fchmod(out.fileno(),path.stat().st_mode & 0o777)
os.replace(out.name,path)
PY_EDIT
rc=$?
if [ "$rc" -ne 0 ]; then exit "$rc"; fi
"""+render
