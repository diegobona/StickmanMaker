"""No API access. Fake only the two provider boundaries, plus optional Linux render."""
import json
import os
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import time
from threading import Event
import unittest
from unittest.mock import patch
import uuid

import batch
import ledger
import local
from runner import save
import workshop
from visual_guard import StalledPicture
from test_artwork import image_reply
from test_studio import stream

CUT=object()
PARTIAL=object()


class Workshop(unittest.TestCase):
    def setUp(self):
        self.owner=Path(self.enterContext(TemporaryDirectory()))
        self.folder=self.owner/str(uuid.uuid4())
        self.folder.mkdir()
        self.job=dict(id=self.folder.name,pipeline=6,model=ledger.HELIUM,duration=60,
                      submitted=time.time(),inspect=False)
        self.body=dict(model=ledger.HELIUM,seconds=60,ratio="9:16",script="旁白：独立测试。",
                       background="",style="彩色手绘火柴人",characters=[],images=[],imageTools=True)
        self.responses=[]
        self.requests=[]
        self.price=.10
        self.enterContext(patch("urllib.request.OpenerDirector.open",side_effect=AssertionError("network")))
        self.enterContext(patch("studio_api.connect",side_effect=self.connect))
        self.images=self.enterContext(patch("artwork.open_request",side_effect=self.image))
        if self._testMethodName!="test_isolated_render":
            self.runtime=self.enterContext(patch("workshop.ensure_runtime"))
            self.enterContext(patch("os.chown"))
            self.enterContext(patch("batch.validate_movie"))
            self.shell=self.enterContext(patch("workshop.execute",side_effect=self.execute))

    def execute(self,work,cmd):
        if cmd=="fail":
            return "exit 1\nerror in saved file"
        if cmd=="deliver":
            (work/"movie.mp4").write_bytes(b"1234ftypok")
        elif cmd!="read":
            (work/"part").write_text(cmd)
        return "exit 0\nok"

    def bill(self,label,cost):
        (self.folder/"charges").mkdir(exist_ok=True)
        save(self.folder/"charges"/(label+".json"),dict(state="settled",request_id=label,cny=cost))

    def image(self,req):
        prompt=json.loads(req.data)["prompt"]
        label="image-%02d"%(workshop.image_list(self.folder).index(prompt)+1)
        self.bill(label,.02)
        return image_reply(label)

    def connect(self,req,info):
        self.requests.append(json.loads(req.data))
        item=self.responses.pop(0)
        if item is CUT:
            response=stream([dict(content="")],"length")
        elif item is PARTIAL:
            fn=dict(name="shell",arguments=json.dumps(dict(command="never_execute")))
            response=stream([dict(tool_calls=[dict(id="call",index=0,function=fn)])],"length")
        elif item is None:
            response=stream([dict(content="")],"stop")
        else:
            args=dict(note="persisted contract")
            if isinstance(item,list):
                args["prompts"]=item
                if hasattr(self,"parallel"):
                    args["independent_steps"]=self.parallel
            else:
                args["command"]=item
            fn=dict(name="generate_images" if isinstance(item,list) else "shell",arguments=json.dumps(args))
            response=stream([dict(tool_calls=[dict(id="call",index=0,function=fn)])],"tool_calls")
        raw=response.getvalue().replace(b'"choices":',b'"usage":{"total_tokens":3100},"choices":')
        response.seek(0)
        response.write(raw)
        response.seek(0)
        response.headers["x-oneapi-request-id"]=info["label"]
        self.bill(info["label"],self.price)
        return response

    def send(self,*items):
        self.responses.extend(items)
        local.send_film(self.folder,self.body,self.job)
        return local.report(self.folder/"status.json")

    def resume(self,*items,migrate=False,reuse=False):
        self.responses.extend(items)
        attempt=ledger.read(self.folder/"status.json").get("attempt",0)
        request=dict(id=self.folder.name,attempt=attempt,workshop=migrate,reuseOnly=reuse)
        with patch.object(local.POOL,"submit") as submit:
            local.resume(self.owner,request,f"retry-{attempt}")
            local.resume(self.owner,request,f"retry-{attempt}")
            submit.assert_called_once()
            fn,*args=submit.call_args.args
            fn(*args)
        return local.report(self.folder/"status.json")

    def test_no_source_replay_and_repair(self):
        result=self.send("private_script_code","fail","deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertNotIn("repairs",result)
        self.assertEqual(result["workshop"]["failed"],1)
        self.assertEqual(result["productionTokens"],9300)
        self.assertEqual(result["cost"]["cny"],.3)
        self.assertEqual([r["max_tokens"] for r in self.requests],[32768]*3)
        last=str(self.requests[-1]["messages"])
        self.assertNotIn("private_script_code",last)
        self.assertIn("part",last)
        self.assertIn("persisted contract",last)
        self.assertIn("error in saved file",last)

    def test_images_dedup_across_turns(self):
        result=self.send(["first"],["first","second"],"deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(result["imageCount"],2)
        self.assertEqual(result["cost"]["cny"],.34)
        self.assertIn("image-02.png",str(self.requests[-1]))

    def test_keep_evidence_across_read_only_step(self):
        def step(work,cmd):
            if cmd=="assemble":
                (work/"unit.py").write_text("def combine(a,b): return (a,b)\ncombine(left,right)\n")
                return 'exit 1\n  File "/work/unit.py", line 2\nNameError: left\n/work/../private.js:1:1'
            return self.execute(work,cmd)
        (self.folder/"private.js").write_text("outside-notes")
        self.shell.side_effect=step
        result=self.send("assemble","read","fix","deliver")
        self.assertTrue(result["movie"])
        prompt=str(self.requests[2]["messages"])
        self.assertIn("NameError: left",prompt)
        self.assertIn("combine(left,right)",prompt)
        self.assertNotIn("outside-notes",prompt)
        self.assertNotIn("NameError: left",str(self.requests[3]["messages"]))

    def test_exports_preserve_binding_order_and_callback_arguments(self):
        work=self.folder/"work"
        work.mkdir()
        (work/"station.cjs").write_text("""function guide(canvas,assets,passenger,place) {
            const {track,clock}=assets
            const destination=passenger.destination
            place(clock,track)
            return {destination,track}
        }
        async function openStation() {return {guide}}
        const platform={track:1,exit:2}
        module.exports={route:guide,openStation,platform}""")
        (work/"notes.mjs").write_text("""export const play=(key, instrument)=>({tone:instrument.pitch})""")
        inventory,issues=workshop.workspace_summary(self.folder)
        self.assertFalse(issues)
        for info in ("route(canvas,assets,passenger,place)@1","place(clock,track)",
                     "assets.track","passenger.destination","->{destination,track}",
                     "async openStation()@", "platform {track,exit}"):
            self.assertIn(info,inventory["station.cjs"])
        self.assertIn("play(key,instrument)@1",inventory["notes.mjs"])
        self.assertIn("instrument.pitch",inventory["notes.mjs"])

    def test_review_chooses_interaction_times_without_new_turns(self):
        work=self.folder/"work"
        work.mkdir()
        save(work/"schedule.json",dict(voices=[
            dict(start=1,end=2,speaker="guide"),dict(start=6,end=7,offscreen=True),
            dict(start=11,dur=2,role="narrator")],
            scenes=[dict(start=19,end=25,events=[dict(t=20.75)])],
            actions=[dict(start=26,duration=1),dict(start=900),dict(start="bad")]))
        times=batch.review_points(work,60)
        self.assertEqual(times[:6],[1.5,7.5,12.5,17.5,20.75,26.5])
        self.assertEqual(len(times),12)
        self.assertEqual(times,sorted(set(times)))
        with patch("batch.frame_grid") as grid:
            self.assertTrue(self.send("deliver")["movie"])
            grid.assert_not_called()
            self.assertEqual(len(self.requests),1)

    def test_long_prompt_and_old_rejected_call(self):
        import artwork
        value="very detailed illustration "*320+"last detail"
        with patch("studio_api.artwork.prompts",side_effect=ValueError("legacy validation")):
            self.assertTrue(self.send([value])["recoverable"])
        receipt=self.folder/"calls/turn-01.json"
        info=ledger.read(receipt)
        save(receipt,dict(info,done=False))
        self.assertFalse(workshop.recover_image_call(self.folder,receipt))
        save(receipt,dict(info,done=True,model=ledger.HELIUM,finish="length"))
        self.assertFalse(workshop.recover_image_call(self.folder,receipt))
        save(receipt,dict(info,done=True,model=ledger.HELIUM))
        result=self.resume("deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(len(self.requests),2)
        self.images.assert_called_once()
        self.assertEqual(json.loads(self.images.call_args.args[0].data)["prompt"],value)
        self.assertFalse(workshop.recover_image_call(self.folder,receipt))

    def test_invalid_image_request_is_distinct_from_empty_response(self):
        result=self.send(["https://outside"])
        self.assertIn("本批未提交生图",result["stage"])
        self.images.assert_not_called()

    def test_background_only_publishes_between_steps(self):
        self.parallel=2
        started,release=Event(),Event()
        def slow(req):
            started.set()
            if not release.wait(4):
                raise AssertionError("independent work did not overlap")
            return self.image(req)
        def step(work,cmd):
            if cmd=="deliver":
                assert (work/"image-01.png").is_file()
            else:
                assert started.wait(1) and not (work/"image-01.png").exists()
                if cmd=="audio":
                    release.set()
            return self.execute(work,cmd)
        self.shell.side_effect=step
        self.images.side_effect=slow
        result=self.send(["art"],"voice","audio","deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual((result["imageCount"],result["cost"]["cny"]),(1,.42))
        for r in self.requests[1:3]:
            self.assertIn("图片正在后台制作",str(r))
            self.assertIn("后台任务",str(r))
            self.assertIn("persisted contract",str(r))
            self.assertEqual(len(r["tools"]),1)
        self.assertIn("image-01.png",str(self.requests[-1]))
        self.assertEqual([a.args[1] for a in self.shell.call_args_list],["voice","audio","deliver"])

    def test_dependent_shell_waits_and_is_not_rebought(self):
        self.parallel=2
        release=Event()
        def slow(req):
            if not release.wait(4):
                raise AssertionError("no concurrent request")
            return self.image(req)
        def connect(req,info):
            response=self.connect(req,info)
            if info["label"]=="turn-02":
                release.set()
            return response
        def step(work,cmd):
            assert (work/"image-01.png").is_file()
            return self.execute(work,cmd)
        self.images.side_effect=slow
        self.shell.side_effect=step
        with patch("studio_api.connect",side_effect=connect):
            result=self.send(["A"],"prepare image-01.png","deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(result["requestCount"],3)
        self.assertEqual(self.shell.call_count,2)

    def test_pending_art_on_restart_preserves_paid_work(self):
        self.parallel=1
        with patch("workshop.independent_work",side_effect=InterruptedError()):
            result=self.send(["keep"])
        self.assertTrue(result["recoverable"])
        self.assertEqual(result["resumeMode"],"workshop")
        result=self.resume("deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual((len(self.requests),self.images.call_count),(2,1))
        self.assertIn("image-01.png",str(self.requests[-1]))

    def test_broken_image_skips_saved_dependent_command(self):
        self.parallel=1
        release=Event()
        def invalid(req):
            self.assertTrue(release.wait(4))
            self.bill("image-01",.02)
            return image_reply("image-01",b"invalid")
        def connect(req,info):
            if info["label"]=="turn-02":
                release.set()
            return self.connect(req,info)
        self.images.side_effect=invalid
        with patch("studio_api.connect",side_effect=connect):
            result=self.send(["backdrop"],"render image-01.png","deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(self.shell.call_count,1)
        self.assertEqual(self.shell.call_args.args[1],"deliver")
        self.assertIn("本批图片不完整",str(self.requests[-1]))
        self.images.assert_called_once()

    def test_new_bill_wakes_production_and_uses_actual_cost(self):
        (self.folder/"calls").mkdir()
        save(self.folder/"calls/turn-01.json",dict(request_id="turn-01"))
        with patch.object(ledger.bill_ready,"wait_for",side_effect=lambda predicate,timeout:
                          self.bill("turn-01",.192) or predicate()) as wait:
            self.assertEqual(workshop.settled(self.folder,wait=True),.192)
            wait.assert_called_once()

    def test_held_reservation_is_not_free_or_transferable(self):
        self.price=2.32
        self.parallel=2
        result=self.send(["one","two"],"deliver")
        self.assertTrue(result["movie"],result)
        self.assertIn("image-02.png",str(self.requests[-1]))
        self.assertNotIn("图片正在后台制作",str(self.requests[-1]))
        self.assertEqual(len(self.requests),2)

    def test_unidentified_image_blocks_later_requests(self):
        self.parallel=1
        self.images.side_effect=TimeoutError()
        result=self.send(["one"],"voice","deliver")
        self.assertFalse(result.get("movie"))
        self.assertLessEqual(len(self.requests),2)
        self.assertFalse(result["recoverable"])
        self.images.assert_called_once()


    def test_empty_without_length_never_auto_retries(self):
        result=self.send("saved",None)
        self.assertIn("未收到完整指令",result["stage"])
        self.assertEqual(len(self.requests),2)
        self.assertEqual(result["resumeMode"],"workshop")
        self.shell.assert_called_once()
        result=self.resume("deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(len(self.requests),3)
        self.assertEqual(result["cost"]["extra"],.1)
        self.assertEqual((self.folder/"work/part").read_text(),"saved")

    def test_confirmed_cut_continues_from_saved_progress(self):
        result=self.send("saved",CUT,"small",PARTIAL,"deliver")
        self.assertTrue(result["movie"],result)
        self.assertEqual([a.args[1] for a in self.shell.call_args_list],["saved","small","deliver"])
        self.assertEqual(result["workshop"]["truncated"],2)
        self.assertEqual(result["cost"]["cny"],.5)
        self.assertEqual(result["requestCount"],5)
        self.assertIn("长度上限",str(self.requests[2]))
        self.assertIn("最近完整执行结果",str(self.requests[2]))
        self.assertIn("继续小批写入",str(self.requests[3]))
        self.assertNotIn("never_execute",str(self.requests[-1]))
        self.assertFalse((self.folder/"turn-04.json").exists())
        self.assertFalse((self.folder/"turn-04.started").exists())
        self.images.assert_not_called()

    def test_repeat_cut_without_progress_pauses_even_after_read(self):
        result=self.send("saved",CUT,"read",CUT)
        self.assertEqual(len(self.requests),4)
        self.assertEqual(result["resumeMode"],"workshop")
        self.assertIn("分段续写仍被截断",result["stage"])
        self.assertEqual(result["cost"]["cny"],.4)
        self.assertEqual(self.shell.call_count,2)
        result=self.resume("deliver")
        self.assertTrue(result["movie"])
        self.assertEqual(result["cost"]["extra"],.1)
        self.assertEqual(result["cost"]["cny"],.5)

    def test_cut_waits_for_bill_and_cannot_overspend(self):
        self.price=2.85
        result=self.send(CUT,"deliver")
        self.assertFalse(result["recoverable"])
        self.assertIn("预算",result["stage"])
        self.assertEqual(len(self.requests),1)
        self.shell.assert_not_called()

    def test_cut_with_unsettled_receipt_cannot_continue(self):
        with patch.object(self,"bill"),patch.object(workshop,"SETTLEMENT_WAIT",0):
            result=self.send(CUT,"deliver")
        self.assertEqual(len(self.requests),1)
        self.assertIn("等待账单",result["stage"])
        self.assertEqual(result["cost"]["pending"],1)
        self.assertFalse(result["recoverable"])
        self.shell.assert_not_called()

    def test_ambiguous_cut_never_auto_continues(self):
        record=dict(finish="length",issue="output_limit",done=True,http_status=200,request_id="known")
        for change in [dict(done=False),dict(request_id=None),dict(issue="TimeoutError"),dict(http_status=502)]:
            self.assertFalse(workshop.can_continue_cut({**record,**change}))

    def test_resume_saved_tool_without_paying_twice(self):
        with patch("workshop.run_turn",side_effect=InterruptedError()):
            result=self.send("deliver")
        self.assertTrue(result["recoverable"])
        result=self.resume()
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(len(self.requests),1)
        self.shell.assert_called_once()

    def test_image_reservation_before_spend(self):
        self.price=2.70
        result=self.send(["one","two"])
        self.assertIn("预算",result["stage"])
        self.images.assert_not_called()

    def test_images_within_budget_and_legacy_tool_isolation(self):
        from studio_api import TOOLS
        result=self.send([str(i) for i in range(6)], [str(i) for i in range(6,12)],["plate"],"deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(result["imageCount"],13)
        self.assertNotIn("note",TOOLS[0]["function"]["parameters"]["properties"])

    def test_low_balance_preserves_renderer_instead_of_more_images(self):
        self.price=2.3
        def reset_price(work,cmd):
            self.price=.05
            return self.execute(work,cmd)
        self.shell.side_effect=reset_price
        self.assertTrue(self.send("first","deliver")["movie"])
        self.assertEqual(len(self.requests[-1]["tools"]),1)

    def test_invalid_video_goes_back_for_repair(self):
        with patch("batch.validate_movie",side_effect=[ValueError("bad duration"),None]):
            result=self.send("deliver","deliver")
        self.assertTrue(result.get("movie"),result)
        self.assertIn("bad duration",str(self.requests[-1]["messages"]))
        self.assertEqual(result["workshop"]["failed"],1)

    def test_source_text_does_not_report_failed_probe(self):
        def step(work,cmd):
            if cmd=="inspect":
                return "exit 0\n    throw Error('场景检查失败：未绘制')"
            if cmd=="probe":
                return "exit 0\nError: 场景检查失败：未绘制"
            return self.execute(work,cmd)
        self.shell.side_effect=step
        result=self.send("inspect","probe","deliver")
        self.assertTrue(result["movie"])
        self.assertEqual(result["workshop"]["failed"],1)
        self.assertFalse(workshop.read(self.folder/"turn-01.result.json")["error"])
        self.assertTrue(workshop.read(self.folder/"turn-02.result.json")["error"])

    def test_scene_mismatch_sent_before_next_turn(self):
        def write_entry(work,cmd):
            if cmd=="setup":
                save(work/"track.json",{"scenes":[dict(id="stage",start=0,end=60)]})
                (work/"entry.js").write_text("const views={hall: draw}; views[row.id]();")
                return "exit 0\nok"
            (work/"entry.js").write_text("const views={stage: draw}; views[row.id]();")
            return self.execute(work,cmd)
        self.shell.side_effect=write_entry
        result=self.send("setup","deliver")
        self.assertTrue(result["movie"])
        prompt=str(self.requests[1]["messages"])
        self.assertIn("渲染前检查",prompt)
        self.assertIn("场景检查失败",prompt)
        self.assertIn("hall",prompt)
        self.assertIn("stage",prompt)

    def test_visual_failure_uses_same_budget_and_assets(self):
        issue=StalledPicture("画面检查失败：约 12–44 秒主体画面长期几乎不变")
        with patch("batch.validate_movie",side_effect=[issue,None]):
            result=self.send(["asset"],"deliver","deliver")
        self.assertTrue(result["movie"])
        self.assertTrue((self.folder/"work/turn-02-invalid.mp4").is_file())
        self.assertIn("12–44 秒",str(self.requests[-1]["messages"]))
        self.assertIn("image-01.png",str(self.requests[-1]["messages"]))
        self.assertEqual([t["function"]["name"] for t in self.requests[-1]["tools"]],["shell"])
        self.assertEqual((result["imageCount"],result["cost"]["cny"]),(1,.32))

    def test_no_automatic_visual_repair_without_budget(self):
        self.price=2.9
        with patch("batch.validate_movie",side_effect=StalledPicture("画面检查失败：画面不变")):
            result=self.send("deliver","deliver")
        self.assertIn("预算",result["stage"])
        self.assertEqual(len(self.requests),1)
        self.assertFalse((self.folder/"movie.mp4").exists())

    def test_interrupted_publication_rechecks_offline_only(self):
        self.send("setup",None)
        (self.folder/"movie.mp4").write_bytes(b"1234ftypTEST")
        with patch("batch.validate_movie",side_effect=StalledPicture("画面检查失败：画面不变")):
            result=self.resume()
        self.assertEqual(len(self.requests),2)
        self.assertEqual(result["resumeMode"],"workshop")
        self.assertIn("画面检查失败",result["stage"])
        self.assertFalse(result.get("movie"))
        self.assertTrue(self.resume("deliver")["movie"])
        self.assertIn("画面检查失败",str(self.requests[-1]["messages"]))

    def test_old_job_keeps_workspace_and_bills(self):
        self.send("saved",None)
        # Build a legacy user-owned job with the same kind of artifacts.
        self.job.update(pipeline=5)
        save(self.folder/"status.json",self.job)
        story=ledger.read(self.folder/"script.json")
        save(self.folder/"script.json",dict(story,pipeline=5))
        for i,label in enumerate(("make","compose"),1):
            for d in ("calls","charges"):
                (self.folder/d/f"turn-{i:02d}.json").rename(self.folder/d/(label+".json"))
            for path in list(self.folder.glob(f"turn-{i:02d}*")):
                path.rename(self.folder/path.name.replace(f"turn-{i:02d}",label))
        result=self.resume("deliver",migrate=True)
        self.assertTrue(result.get("movie"),result)
        self.assertEqual(result["pipeline"],6)
        self.assertEqual(result["cost"]["cny"],.3)
        self.assertIn("part",str(self.requests[-1]))

    def test_three_idle_turns(self):
        result=self.send("same","same","same","same","deliver")
        self.assertIn("没有新增",result["stage"])
        self.assertFalse(result["recoverable"])
        self.assertEqual(len(self.requests),4)
        self.assertEqual(result["workshop"]["noWrite"],3)

    def test_same_size_large_edit_counts_but_rewrite_does_not(self):
        path=self.folder/"large"
        path.write_bytes(bytes(2500000))
        a=workshop.files(self.folder)
        with path.open("r+b") as stream:
            stream.seek(1200000)
            stream.write(b"1")
        b=workshop.files(self.folder)
        self.assertNotEqual(a,b)
        path.write_bytes(path.read_bytes())
        self.assertEqual(workshop.files(self.folder),b)

    def test_identical_error_loop_stops(self):
        def fail(work,cmd):
            (work/"part").write_text(cmd)
            return "exit 1\nfailed"
        self.shell.side_effect=fail
        result=self.send("first","second","third","fourth","deliver")
        self.assertIn("同一执行错误",result["stage"])
        self.assertEqual(len(self.requests),3)

    def test_separate_errors_do_not_consume_a_shared_retry_counter(self):
        result=self.send("fail","a","fail","b","fail","c","fail","deliver")
        self.assertTrue(result["movie"])
        self.assertEqual(result["workshop"]["failed"],4)

    def test_no_overspend(self):
        self.price=2.90
        result=self.send("first","deliver")
        self.assertIn("预算",result["stage"])
        self.assertEqual(len(self.requests),1)
        self.assertFalse(result["recoverable"])

    def test_duration_rates(self):
        for seconds,target,limit in [(10,.30,.50),(30,.90,1.50),(46,1.38,2.30),
                                     (60,1.80,3),(91,2.73,4.55),(180,5.40,9)]:
            plan=workshop.budget(seconds)
            self.assertEqual((plan["target"],plan["limit"],plan["production"]),(target,limit,limit))
        for s in (0,9,10.5,181,True,None):
            with self.assertRaises(workshop.Stop):
                workshop.budget(s)

    def test_short_cap_blocks_images_and_calls_before_old_limit(self):
        self.body.update(seconds=30)
        self.job.update(duration=30)
        self.price=1.10
        result=self.send(["one","two"])
        self.assertIn("预算",result["stage"])
        self.assertEqual(result["budget"]["limit"],1.5)
        self.images.assert_not_called()
        self.assertEqual(len(self.requests),1)

    def test_long_recovery_keeps_prior_spend_and_soft_target(self):
        self.body.update(seconds=91)
        self.job.update(duration=91)
        self.price=1.60
        pending=self.send("saved",None)
        self.assertTrue(pending["recoverable"])
        self.price=1.10
        result=self.resume("next","deliver")
        self.assertEqual(len(self.requests),3)
        self.assertIn("已达到目标费用",str(self.requests[-1]["messages"]))
        self.assertIn("全片上限 ¥4.55",str(self.requests[-1]["messages"]))
        self.assertEqual(result["cost"]["cny"],4.30)
        self.assertIn("预算",result["stage"])
        self.assertFalse(result["recoverable"])

    def test_inspect_reservation_on_initial_and_short_jobs(self):
        self.body.update(seconds=10)
        self.job.update(duration=10,inspect=True)
        self.price=.10
        result=self.send("saved","deliver")
        self.assertEqual(result["budget"]["checkReserve"],.12)
        self.assertEqual(result["budget"]["production"],.38)
        self.assertEqual(len(self.requests),1)
        self.assertIn("预算",result["stage"])
        self.assertFalse(result["recoverable"])

    def test_allow_exact_total_but_not_one_more_charge(self):
        with patch("workshop.model_reserve",return_value=.30),patch("workshop.settled",return_value=.20):
            self.assertEqual(workshop.reserve(self.folder,{"seconds":10},[]),.30)
            with self.assertRaises(workshop.Stop):
                workshop.reserve(self.folder,{"seconds":10},[],images=1)

    def test_more_than_30_turns_and_half_a_million_tokens(self):
        self.price=.02
        with patch.object(workshop,"usage",side_effect=lambda folder:dict(ledger.usage(folder),productionTokens=530000)):
            result=self.send(*(str(i) for i in range(31)),"deliver")
        self.assertEqual(len(self.requests),32)
        self.assertNotIn("最后一次机会",str(self.requests[-1]))
        self.assertTrue(result["movie"])

    def test_former_turn_limit_can_resume_without_resetting_costs(self):
        self.send("first",None)
        for stage in ("已达到模型请求上限","已用完自动修复次数"):
            self.job.update(blocked=True,stage=stage)
            save(self.folder/"status.json",self.job)
            self.assertTrue(local.report(self.folder/"status.json")["recoverable"])
        self.assertTrue(local.report(self.folder/"status.json")["recoverable"])
        result=self.resume("deliver")
        self.assertTrue(result["movie"])
        self.assertNotIn("blocked",result)
        self.assertEqual(result["cost"]["cny"],.3)

    def test_resume_after_reads_and_truncation(self):
        result=self.send("saved","read","read",CUT,CUT)
        self.assertTrue(result["recoverable"])
        result=self.resume("partial","deliver",reuse=True)
        self.assertTrue(result["movie"])
        self.assertEqual(len(self.requests[-2]["tools"]),1)
        self.assertIn("最近完整执行结果",str(self.requests[-2]))
        self.assertIn("独立保存",str(self.requests[-2]))
        self.assertEqual(result["workshop"]["noWrite"],2)

    def test_numeric_turn_order(self):
        (self.folder/"calls").mkdir()
        for n in (9,100,99):
            (self.folder/"calls"/f"turn-{n:02d}.json").touch()
        self.assertEqual([p.stem for p in workshop.turns(self.folder)],["turn-09","turn-99","turn-100"])

    def test_large_complete_turn_warns_before_cut_without_lowering_limit(self):
        def large(work,cmd):
            if cmd=="setup":
                path=self.folder/"calls/turn-01.json"
                save(path,dict(ledger.read(path),usage=dict(completion_tokens=18400)))
            return self.execute(work,cmd)
        self.shell.side_effect=large
        result=self.send("setup","more","deliver")
        self.assertTrue(result["movie"])
        self.assertIn("18400 输出 Token",str(self.requests[1]))
        self.assertNotIn("18400 输出 Token",str(self.requests[2]))
        self.assertEqual([r["max_tokens"] for r in self.requests],[32768]*3)

    def test_checks_batch_and_cache_without_running_sources(self):
        work=self.folder/"work"
        work.mkdir()
        marker=self.folder/"never-execute"
        (work/"lib.cjs").write_text("""function move(ctx, x, opts={}){
            const {mood='calm',speed=4}=opts;
            if(mood==='alert') return {x,speed}
        }
        module.exports={move}""")
        (work/"main.cjs").write_text(f"""const {{move, missingExport}}=require('./lib.cjs')
        require('fs').writeFileSync('{marker}', 'bad')
        move(1)
        const {{loadImage}}=require('@napi-rs/canvas')
        loadImage('prop.png')
        require('./absent.js')
        missingName()""")
        (work/"unit.py").write_text("def pose(): return missingPython")
        save(work/"track.json",dict(scenes=[dict(id="at",start=100.125,end=100.375,asset="art.png"),dict(start=101,end=105)]))
        inventory,issues=workshop.workspace_summary(self.folder)
        self.assertFalse(marker.exists())
        for field in ("speed=4","mood:alert","->{x,speed}","at=100.125-100.375:art.png"):
            self.assertIn(field,str(inventory))
        for msg in ("missingExport","move 参数","missingName","prop.png","absent.js","missingPython"):
            self.assertIn(msg,str(issues))
        with patch("workspace_notes.subprocess.run",side_effect=AssertionError("rechecked")):
            self.assertEqual((inventory,issues),workshop.workspace_summary(self.folder))
        (work/"main.cjs").write_text("""const {move}=require('./lib.cjs'); move(1,2)
        function values() { return [2, 4, 8] }
        const [r,g,b]=values()
        const points=values()
        points.forEach(x=>x)
        const count=points.length""")
        (work/"unit.py").write_text("def pose(): return 1")
        self.assertEqual([],workshop.workspace_summary(self.folder)[1])

    def test_context_includes_exported_options_and_time_ranges(self):
        from workspace_notes import signatures
        script="""function move(ctx, opts = {}) {
          const { x = 1, // coordinates {x, y}
            speed = 4, goal = null } = opts;
          return { start: x, end: {x: 10, y: 8} };
        }
        const frames = [{ start: 0, end: 5.5, asset: 'plate.png' }];
        module.exports = {move,frames};
        """
        summary=signatures(script)
        self.assertIn("opts{x,speed,goal}",summary)
        self.assertIn("->{start,end}",summary)
        self.assertIn("0-5.5 plate.png",summary)

    def test_writer_in_total_budget(self):
        draft=self.owner/str(uuid.uuid4())
        for name in ("calls","charges"):
            (draft/name).mkdir(parents=True)
            save(draft/name/"writer.json",dict(label="writer",request_id="writer",state="settled",cny=.2))
        self.job["draftId"]=draft.name
        self.price=2.60
        result=self.send("first","deliver")
        self.assertIn("预算",result["stage"])
        self.assertEqual(len(self.requests),1)
        self.assertEqual(result["cost"]["cny"],2.8)

    def test_no_replay_after_unknown_execution(self):
        self.shell.side_effect=TimeoutError()
        result=self.send("deliver")
        self.assertFalse(result["recoverable"])
        self.assertFalse(result.get("movie"))
        self.shell.assert_called_once()

    def test_bill_pending(self):
        with patch.object(self,"bill"),patch.object(workshop,"SETTLEMENT_WAIT",0):
            result=self.send("first")
        self.assertFalse(result["recoverable"])
        self.assertEqual(len(self.requests),1)
        self.bill("turn-01",.1)
        self.assertTrue(local.report(self.folder/"status.json")["recoverable"])

    def test_optional_review(self):
        self.job["inspect"]=True
        def step(work,cmd):
            return self.execute(work,cmd)+"\n画面提示（需核实） scene@4.200s check"
        self.shell.side_effect=step
        with patch("batch.frame_grid",return_value=b"frame") as grid,patch("batch.execute",return_value="exit 0\nNO_CHANGE"):
            result=self.send("deliver","echo NO_CHANGE")
        self.assertEqual(grid.call_args.args[2][0],4.2)
        self.assertIn("4.2",str(self.requests[1]["messages"]))
        self.assertEqual(len(self.requests),2)
        self.assertTrue(result["movie"])
        self.assertFalse(result["inspected"])
        self.assertEqual(result["cost"]["check"],.1)

    def test_local_isolated_recovery_does_not_fall_through_to_model(self):
        with patch("workshop.run_turn",side_effect=InterruptedError()):
            pending=self.send("checkpoint")
        self.assertEqual(pending["resumeMode"],"offline")
        result=self.resume()
        self.assertEqual(len(self.requests),1)
        self.assertEqual(result["resumeMode"],"workshop")
        self.assertEqual(result["cost"]["extra"],0)
        self.images.assert_not_called()
        with self.assertRaises(ValueError):
            local.resume(self.owner,dict(id=self.folder.name,attempt=1,offlineOnly=True),"later")

    def test_postcheck_failure_uses_valid_movie(self):
        def postcheck(work,cmd):
            self.execute(work,cmd)
            return "exit 127\npostcheck: command not found"
        self.shell.side_effect=postcheck
        result=self.send("deliver")
        self.assertTrue(result["movie"])
        self.assertEqual(len(self.requests),1)
        self.assertEqual(result["cost"]["cny"],.1)

    def test_check_saved_candidate_after_interruption_even_at_cap(self):
        def encode_and_interrupt(work,cmd):
            self.execute(work,cmd)
            raise InterruptedError()
        self.shell.side_effect=encode_and_interrupt
        self.job["inspect"]=True
        pending=self.send("deliver")
        self.assertEqual(pending["resumeMode"],"offline")
        with patch.object(workshop,"settled",return_value=3):
            result=self.resume()
        self.assertTrue(result["movie"])
        self.assertEqual(len(self.requests),1)
        self.assertEqual(result["cost"]["extra"],0)
        self.shell.assert_called_once()

    def test_already_executed_script_not_appended_twice(self):
        original=workshop.files
        def interrupt_after(work,**kwargs):
            if (self.folder/"turn-01-local.json").exists():
                raise InterruptedError()
            return original(work,**kwargs)
        with patch("workshop.files",side_effect=interrupt_after):
            pending=self.send("stage")
        self.assertEqual(pending["resumeMode"],"offline")
        result=self.resume()
        self.assertEqual(result["resumeMode"],"workshop")
        self.shell.assert_called_once()
        self.assertEqual(len(self.requests),1)

    def test_preflight_error_costs_nothing(self):
        self.runtime.side_effect=RuntimeError("missing tools")
        result=self.send("deliver")
        self.assertIn("工具",result["stage"])
        self.assertEqual(result["cost"]["cny"],0)
        self.assertFalse(self.requests)

    @patch("workshop.verify_runtime")
    def test_missing_tool_local_recovery(self,probe):
        self.shell.side_effect=lambda work,cmd:"exit 127\n/run-film.sh: line 3: which: command not found"
        pending=self.send("deliver")
        self.assertEqual(pending["resumeMode"],"offline")
        self.shell.side_effect=self.execute
        result=self.resume()
        probe.assert_called_once()
        self.assertTrue(result["movie"])
        self.assertEqual(self.shell.call_count,2)
        self.assertEqual(len(self.requests),1)
        self.assertEqual(result["cost"]["extra"],0)

    def test_offline_button_cannot_escalate_to_paid(self):
        self.send(None)
        with self.assertRaises(ValueError):
            local.resume(self.owner,dict(id=self.folder.name,attempt=0,offlineOnly=True),"no")
        self.assertEqual(len(self.requests),1)

    def test_context_describes_files_without_source_or_buffers(self):
        import wave
        from test_artwork import FIXTURE
        work=self.folder/"work"
        work.mkdir()
        (work/"plate.png").write_bytes(FIXTURE)
        (work/"lib.js").write_text("function move(x,y) {return 'never-send-implementation'}")
        (work/"notes.json").write_text(json.dumps({"events":[dict(id=f"cue_{i}",start=i,end=i+1) for i in range(3)],
                                                  "amplitudes":[1]*50000}))
        with wave.open(str(work/"clip.wav"),"wb") as wav:
            wav.setparams((1,2,8000,0,"NONE",""))
            wav.writeframes(bytes(32000))
        self.send("deliver")
        prompt=str(self.requests[0]["messages"])
        self.assertIn("move(x,y)",prompt)
        self.assertIn("2.000s 8000Hz 1ch",prompt)
        self.assertIn("×",prompt)
        self.assertIn("amplitudes:[50000]",prompt)
        self.assertIn("cue_2=2-3",prompt)
        self.assertNotIn("never-send-implementation",prompt)
        self.assertLess(len(prompt),9000)

    def test_sheet_reused_without_overwriting_edited_asset(self):
        import artwork
        def edit(work,cmd):
            if cmd=="stage":
                (work/"image-01.png").unlink()
                (work/"image-01.png").write_bytes(b"edited")
            return self.execute(work,cmd)
        self.shell.side_effect=edit
        with patch("artwork.preview",wraps=artwork.preview) as preview:
            result=self.send(["plate"],"stage",["second"],"deliver")
            self.assertTrue(result["movie"])
            self.assertEqual(preview.call_count,2)
        self.assertEqual((self.folder/"work/image-01.png").read_bytes(),b"edited")
        self.assertEqual(self.images.call_count,2)

    @unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"),"requires Linux studio")
    def test_isolated_render(self):
        self.body.update(seconds=20)
        self.job.update(duration=20)
        self.owner=local.STORE/(uuid.uuid4().hex*2)
        self.owner.mkdir(parents=True)
        self.addCleanup(self.owner.rmdir)
        self.folder=self.owner/self.job["id"]
        self.folder.mkdir()
        self.addCleanup(shutil.rmtree,self.folder)
        with patch.dict(os.environ,PATH=str(local.HOME/"c09/venv/bin")+":"+os.environ["PATH"]):
            result=self.send(["offline plate"],"printf 'set -e\\ntest -s image-01.png\\n' > build.sh",
                r"""cat >> build.sh <<'EOF'
which ffmpeg
test ! -e /root/.local
ffmpeg -loglevel error -loop 1 -framerate 10 -i image-01.png -f lavfi -i sine=frequency=440 -vf 'scale=180:320,drawbox=x=30:y=120:w=70:h=70:color=yellow:t=fill:enable=lt(mod(t\,6)\,3)' -t 20 -c:v libx264 -pix_fmt yuv420p -c:a aac movie.mp4
EOF
bash build.sh""")
            self.assertTrue(result.get("movie"),result)
            import subprocess
            truncated=self.folder/"short-audio.mp4"
            subprocess.run(["ffmpeg","-loglevel","error","-i",str(self.folder/"movie.mp4"),
                            "-af","atrim=end=1","-c:v","copy",str(truncated)],check=True)
            with self.assertRaisesRegex(ValueError,"audio"):
                batch.validate_movie(truncated,ledger.read(self.folder/"script.json"))
        self.assertTrue(result.get("movie"),result)
        self.assertEqual((result["requestCount"],result["imageCount"]),(3,1))
        self.assertGreater((self.folder/"movie.mp4").stat().st_size,15000)
