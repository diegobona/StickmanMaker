"""No API access. Fake only the two provider boundaries, plus optional Linux render."""
import json
import os
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import time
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
        with patch("batch.frame_grid",return_value=b"frame"),patch("batch.execute",return_value="exit 0\nNO_CHANGE"):
            result=self.send("deliver","echo NO_CHANGE")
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
