"""Opt-in website adapter for the local Antigravity worker."""
import asyncio
from importlib.metadata import version
import batch
from ledger import HELIUM
import sdk_session
from sdk_bridge import Paused
import workshop


def check_install():
    # Only invoked when the worker is explicitly started with --antigravity.
    import google.antigravity as ag
    if version("google-antigravity") != "0.1.24" or not hasattr(ag, "LocalOpenAIAgentConfig"):
        raise RuntimeError("请使用已验证的 google-antigravity 0.1.24 环境")


def make_film(folder, body, key, status, notify):
    if (status.get("pipeline") != 7 or status.get("model") != HELIUM
            or status.get("engine") != "antigravity" or body.get("model") != HELIUM
            or status.get("duration") != body.get("seconds")):
        raise workshop.Stop("引擎与任务配置不匹配")
    # A legacy resume cannot start a second SDK conversation or a new paid job.
    if status.get("attempt") or (folder/"cost.sqlite").exists():
        raise workshop.Stop("已存在制作记录，未重新提交")
    notify("准备 Antigravity 个人工作区")
    story = batch.provision(folder, body, pipeline=7)
    story["inspect"] = status["inspect"]
    status["budget"] = workshop.allowance(story)
    for name in ("art","media","sessions","app","empty","calls","charges"):
        (folder/name).mkdir(exist_ok=True)
    try:
        job = sdk_session.Job(folder, story=story, key=key, notify=notify)
        asyncio.run(sdk_session.run(folder, job=job))
    except Paused as exc:
        reason = {
            "budget":"剩余预算不足以预留下一步费用",
            "pending charge":"账单尚未确认，已保留制作文件",
            "missing request ID":"服务商未返回请求编号，费用待核实",
            "invalid charge":"账单与请求不一致",
            "incomplete stream":"服务商返回不完整，已保留制作文件",
        }.get(str(exc), "Antigravity 会话暂停，已保留制作文件")
        raise workshop.Stop(reason) from exc
    notify("校验成片画面、音轨与时长")
    batch.accept_movie(folder,story,"sdk","",require_exit=False)
    workshop.finish_film(folder,story,key,status,notify)
