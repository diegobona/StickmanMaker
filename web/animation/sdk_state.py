"""Site recovery decisions use durable receipts, never SDK timestamps."""
import base64
import json
import os
from pathlib import Path
import stat
from hashlib import sha256
import batch
import story_check
import sdk_export
from ledger import HELIUM, HELIUM_OUTPUT_CNY, read
from runner import save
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


def movie_stamp(folder, name="movie.mp4"):
    try:
        info=(folder/'work'/name).lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISREG(info.st_mode) and info.st_size:
        return info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns


class Checkpoint:
    """A completed sandbox command is a write barrier. Only promote validated bytes."""
    def __init__(self,folder,story,notify):
        self.folder,self.story,self.notify=folder,story,notify
        self.stamp=None
        self.timing_stamp=None
        self.pending_sheet=None
        self.dirty=False
        self.export=None

    def workspace(self):
        """Detect post-delivery work without interpreting the creator's commands."""
        if not self.stamp:
            return None
        if self.export:
            try:
                return sdk_export.version(self.folder/'work',self.export['inputs'])
            except (ValueError,OSError):
                return None
        work=self.folder/'work'
        return {f:f.lstat().st_ctime_ns for base,_,names in os.walk(work,followlinks=False)
                for name in names for f in [Path(base)/name]}

    def capture(self,before,plan=None,success=True):
        stamp=movie_stamp(self.folder)
        if success and not stamp and not self.stamp and not plan:
            timing=movie_stamp(self.folder, "story-timing.json")
            if timing and timing != self.timing_stamp:
                self.timing_stamp=timing
                error=self.folder/'sdk-error.json'
                try:
                    note=story_check.preflight(self.folder/'work',self.story)
                except story_check.IncompleteStory as exc:
                    self.timing_stamp=None
                    save(error,dict(detail=str(exc),incompleteStory=True))
                    return "排时预检未通过，请先修正，不能截断原稿。"+str(exc)
                error.unlink(missing_ok=True)
                return note
        if not stamp or self.stamp==stamp:
            if self.export:
                self.dirty=self.workspace()!=self.export['version']
                if plan:
                    return '没有新的 movie.mp4，未登记导出入口。'
                if self.dirty and before==self.export['version']:
                    return '已记录创作变化。请核实实际效果，结束时会本地导出最新修改。'
                return ''
            if plan:
                return '没有新的 movie.mp4，未登记导出入口。'
            if self.stamp and not self.dirty and before!=self.workspace():
                self.dirty=True
                return '工作区已变化。若改动影响成片，需重新输出后才会更新下载版本。'
            return ''
        self.stamp=stamp
        self.dirty=True
        error=self.folder/'sdk-error.json'
        sheet=self.folder/'candidate-sheet.png'
        self.pending_sheet=None
        sheet.unlink(missing_ok=True)
        if not success:
            save(error,dict(detail='导出命令执行失败'))
            return '命令未成功，未更新下载版本。'
        try:
            # accept_movie validates a separate snapshot, then atomically replaces
            # the public file. A partial rerender cannot destroy the last good one.
            report=batch.accept_movie(self.folder,self.story,'sdk','',require_exit=False,sheet=sheet)
        except batch.Pause:
            sheet.unlink(missing_ok=True)
            return '视频校验未通过，请修正后重新输出。'+read(error)['detail'][-400:]
        error.unlink(missing_ok=True)
        self.dirty=False
        entry=self.folder/'export.json'
        self.export=plan
        if plan and self.workspace()==plan['version']:
            save(entry,plan)
        else:
            self.export=None
            entry.unlink(missing_ok=True)
        self.notify('视频已可下载，正在完成检查',movie=True,refining=True,
                    exportRegistered=bool(self.export),reviewFramesSent=False)
        if sheet.is_file() and sheet.stat().st_size:
            key=sha256(sheet.read_bytes()).hexdigest()
            sheet.replace(self.folder/'media'/(key+'.png'))
            report['sheet']=self.pending_sheet=key
        save(self.folder/'sdk-report.json',report)
        spans=report['silence']
        quiet='、'.join(f'{a:g}–{b:g}秒' for a,b in spans) or '未检测到'
        registration='已登记导出入口。' if self.export else '尚未登记可重复导出入口，后续修改请用 export_movie 输出。'
        return (registration+'已保存通过音视频校验的可下载版本。'
                f"画面 {report['width']}×{report['height']} {report['video']} {report['fps']}fps "
                f"{report['videoSeconds']:g}秒，音轨 {report['audio']} {report['sampleRate']}Hz "
                f"{report['channels']}声道 {report['audioSeconds']:g}秒。解码、比例、时长和主体长时间冻结抽检通过。"
                f"连续静音（低于 -50dB 至少2秒）：{quiet}。静音仅供对照剧本，保留有意留白。"
                "请结合成片抽帧检查表演与音画同步，尤其看换景、起坐、迈步和取放物品时的支撑与遮挡。"
                "发现脚底悬空或滑动、坐姿脱离座面、手与道具错位或穿透时，核对相邻帧并修正。符合要求就简短交付。")


def recovery(folder,job):
    if (job.get('model')!=HELIUM or job.get('engine')!='antigravity'
            or job.get('movie') or not job.get('finished') or not (folder/'script.json').is_file()
            or (folder/'work').is_symlink()):
        return None
    try:
        if offline_candidate(folder):
            return 'offline'
        plan=workshop.sdk_plan(job)
        if 'timeLimit' in plan and job['finished']>=job['deadline']:
            return None
        if job.get('budget',plan)!=plan or job.get('sdkBudgetReached'):
            return None
        spent=workshop.settled(folder)
        if spent>=plan['production']:
            return None
        last=last_turn(folder)
        if last and len(list((folder/'sessions').glob('*.db')))!=1:
            return None
        # A funded continuation can use the affordable part of the output
        # allowance. For lost IDs keep the original conservative safety test.
        timed='timeLimit' in plan
        minimum=workshop.model_reserve([],sdk=timed)
        if timed and last and read(last).get('request_id'):
            minimum-=HELIUM_OUTPUT_CNY
        if pending_reply(folder) or round(spent+minimum,9)<=plan['production']:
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
    if (folder/'images.json').is_file():
        assets=[]
        for i in read(folder/'images.json').values():
            path=folder/'calls'/f'image-{i:02d}.json'
            info=read(path) if path.is_file() else {}
            assets.append(info.get('asset') or 'unavailable')
        if 'unavailable' in assets:
            note+=' 之前登记的素材按原申请顺序为 '+json.dumps(assets)+'。'
            note+='可用 collect_assets 免费查看已保存素材。已完成的配音及素材直接复用，缺失部分自主决定如何补足，相同描述不会再次购买。'
    last=last_turn(folder)
    if last and not read(last).get('request_id'):
        note+='上次请求未收到输出。已执行的工具和文件均已保留。请直接从已有进度续作，优先复用已完成的音轨、画面程序和素材。'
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
    return batch_command([[source,before,after]],render)


def batch_command(changes, render):
    """Inject only data into the isolated editor. Never open workspace paths on the host."""
    args=base64.b64encode(json.dumps(changes,ensure_ascii=False).encode()).decode()
    helper=Path(__file__).with_name('sdk_edits.py').read_text(encoding='utf8')
    return ("python3 -I - <<'PY_EDIT'\n"+helper+"\napply_changes('"+args+"')\nPY_EDIT\n"
            'rc=$?\nif [ "$rc" -ne 0 ]; then exit "$rc"; fi\n'+render)
