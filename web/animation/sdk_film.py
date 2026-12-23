"""Website adapter for the local Antigravity worker."""
import asyncio
import fcntl
import time
from importlib.metadata import version
import batch
from ledger import HELIUM
import sdk_session
import sdk_state
import sdk_export
from sdk_bridge import Paused
from reply import ReplyError
import workshop


def check_install():
    import google.antigravity as ag
    if version("google-antigravity") != "0.1.24" or not hasattr(ag, "LocalOpenAIAgentConfig"):
        raise RuntimeError("请使用已验证的 google-antigravity 0.1.24 环境")


def make_film(folder, body, key, status, notify):
    with (folder/'sdk.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:
            return produce(folder,body,key,status,notify)
        except Exception as exc:
            if time.time()>=status.get('deadline',float('inf')):
                exc=workshop.Stop('已达到制作时间上限')
            if not status.get('movie') or not (folder/'movie.mp4').is_file():
                raise exc
            reason=str(exc) if isinstance(exc,batch.Pause) else '后续处理已中断'
            stage="已完成，本地已导出最新修改" if status.get("exportStatus")=="updated" else "已完成，保留最近通过校验的版本"
            notify(stage,movie=True,refining=False,
                   warning=reason+"。已保存的成片可以下载。")


def produce(folder, body, key, status, notify):
    if (status.get("pipeline") != 7 or status.get("model") != HELIUM
            or status.get("engine") != "antigravity" or body.get("model") != HELIUM
            or status.get("duration") != body.get("seconds")):
        raise workshop.Stop("引擎与任务配置不匹配")
    notify("准备 Antigravity 个人工作区")
    story = batch.provision(folder, body, pipeline=7)
    story["inspect"] = status["inspect"]
    plan=workshop.sdk_plan(status)
    if (story["pipeline"]!=7 or story["model"]!=HELIUM or story["seconds"]!=status["duration"]
            or status.setdefault("budget",plan)!=plan):
        raise workshop.Stop("已保存的任务与预算不匹配")
    if status.get("offlineOnly"):
        if not sdk_state.offline_candidate(folder):
            raise workshop.Stop("缺少可恢复的完整成片")
        notify("正在本地校验原片")
        if (folder/"movie.mp4").is_file():
            batch.validate_movie(folder/"movie.mp4",story)
        else:
            batch.accept_movie(folder,story,"sdk","",require_exit=False)
        status.pop("blocked",None)
        status.pop("sdkBudgetReached",None)
        notify("本地恢复完成",movie=True,warning="未追加付费自检。" if story["inspect"] else "")
        return
    resume=bool(status.get("attempt") and list((folder/'sessions').glob('*.db')))
    if (not resume and sdk_state.last_turn(folder)) or (folder/'movie.mp4').exists():
        raise workshop.Stop("已有制作记录，未重新提交")
    for name in ("art","media","sessions","app","empty","calls","charges"):
        (folder/name).mkdir(exist_ok=True)
    try:
        job = sdk_session.Job(folder, story=story, key=key, notify=notify)
        asyncio.run(sdk_session.run(folder,resume=resume,job=job))
    except ReplyError as exc:
        text = "本轮输出超长，未执行不完整的指令" if str(exc)=="output_limit" else "本轮没有收到可用的完整回复"
        raise batch.Pause(text+"，已保留之前的文件") from exc
    except workshop.Stop as exc:
        if str(exc).startswith("剩余预算不足"):
            status["sdkBudgetReached"]=True
        raise
    except Paused as exc:
        if str(exc)=='unchanged previews' and status.get("movie"):
            notify("已完成，画面未变化，已结束重复检查",movie=True,refining=False)
            return
        reason = {
            "budget":"剩余预算不足以预留下一步费用",
            "pending charge":"账单尚未确认，已保留制作文件",
            "missing request ID":"服务商未返回请求编号，费用待核实",
            "invalid charge":"账单与请求不一致",
            "incomplete stream":"服务商返回不完整，已保留制作文件",
            "heartbeat repeated":"重试后仍只收到心跳，已保留原会话和文件，不再自动请求",
            "duplicate request":"检测到重复请求，已保留工作区",
        }.get(str(exc), "Antigravity 会话暂停，已保留制作文件")
        raise workshop.Stop(reason) from exc
    finally:
        if status.get("movie") and time.time()<status.get("deadline",float('inf')):
            sdk_export.finalize(folder,story,notify,deadline=status.get("deadline"))
    if not status.get("movie"):
        if (folder/"sdk-error.json").exists() and not sdk_state.offline_candidate(folder):
            raise batch.Pause("最新导出未成功，已保留制作文件")
        notify("校验成片画面、音轨与时长")
        batch.accept_movie(folder,story,"sdk","",require_exit=False)
    elif status.get("exportStatus")=="failed":
        notify("已完成，保留最近通过校验的版本",movie=True,refining=False)
        return
    elif (folder/"sdk-error.json").exists():
        notify("已完成，保留最近通过校验的版本",movie=True,refining=False,
               warning="后续版本未通过校验，已保留之前的成片。")
        return
    elif not sdk_state.movie_stamp(folder):
        notify("已完成，保留最近通过校验的版本",movie=True,refining=False)
        return
    status["refining"]=False
    workshop.finish_film(folder,story,key,status,notify)
