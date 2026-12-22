"""Offline checks for the website and the actual network boundary."""
import base64
import json
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
import uuid

import batch
import ledger
import local
from runner import save
from test_studio import stream


def response(command="run", count=1):
    calls = [dict(index=i,id=str(i),function=dict(name="shell",
             arguments=json.dumps(dict(command=command)))) for i in range(count)]
    s = stream([dict(tool_calls=calls)],"tool_calls")
    s.status = 200
    s.headers["x-oneapi-request-id"] = "mock"
    return s


class BatchTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch("batch.time.sleep"))
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.job = dict(pipeline=5,model=ledger.HELIUM,submitted=time.time(),
                        inspect=False,duration=10)
        self.body = dict(script="旁白：新的实验。",style="极简黑白火柴人",ratio="9:16",
                         seconds=10,model=ledger.HELIUM,background="",characters=[],images=[])
        self.network = self.enterContext(patch("studio_api.connect"))
        self.network.side_effect = lambda req,info: response()
        self.enterContext(patch("os.chown"))

    def send(self):
        local.send_film(self.folder,self.body,self.job)
        return local.report(self.folder/"status.json")

    def settled(self,amount=0.2):
        (self.folder/"charges").mkdir(exist_ok=True)
        save(self.folder/"charges/make.json",dict(request_id="mock",state="settled",cny=amount))

    @patch("batch.execute")
    def test_empty_multiple_and_interrupted_responses_stop(self,execute):
        for case in (response(count=2),stream([dict(content="")],"stop"),TimeoutError()):
            with TemporaryDirectory() as tmp:
                self.folder=Path(tmp)
                self.network.side_effect=[case]
                job=self.send()
                self.assertFalse(job.get("movie"))
                self.assertFalse(job["recoverable"])
                self.assertEqual(job["requestCount"],1)
        self.assertEqual(self.network.call_count,3)
        execute.assert_not_called()

    @patch("batch.execute",return_value="exit 1\nbroken line")
    def test_one_explicit_repair_with_only_diagnostics(self,execute):
        self.network.side_effect=[response("first program"),response("fix")]
        job=self.send()
        self.assertFalse(job["recoverable"])
        self.settled()
        self.assertEqual(local.report(self.folder/"status.json")["resumeMode"],"request")
        self.job.update(attempt=1)
        (self.folder/"attempts").mkdir()
        save(self.folder/"attempts/0.json",job)
        result=self.send()
        self.assertFalse(result["recoverable"])
        self.assertEqual(self.network.call_count,2)
        self.assertEqual(execute.call_count,2)
        payload=json.loads(self.network.call_args.args[0].data)
        self.assertEqual(payload["model"],ledger.HELIUM)
        self.assertEqual(len(payload["messages"]),2)
        self.assertIn("broken line",payload["messages"][0]["content"])
        self.assertNotIn("first program",str(payload))
        self.assertNotIn("view_image",str(payload))

    @patch("batch.execute",return_value="exit 1\nfailure")
    def test_previous_program_reused_without_resubmitting(self,execute):
        story=batch.provision(self.folder,self.body)
        batch.complete(self.folder,b"",[],ledger.MODEL,"make",100,0.3,0)
        self.assertEqual(local.recovery_mode(self.folder,{}),"local")
        with self.assertRaises(batch.Pause):
            batch.produce(self.folder,story,b"","make",1,lambda stage:None)
        self.assertEqual(self.network.call_count,1)
        self.assertEqual(execute.call_count,1)

    def test_reservations_pending_and_over_budget_fail_closed(self):
        batch.complete(self.folder,b"",[],ledger.MODEL,"make",100,0.3,0)
        with self.assertRaises(batch.Pause):
            batch.reserve(self.folder,ledger.MODEL,"repair",[])
        self.settled(1.90)
        with self.assertRaises(batch.Pause):
            batch.reserve(self.folder,ledger.MODEL,"repair",[])
        with self.assertRaises(batch.Pause):
            batch.reserve(self.folder,ledger.HELIUM,"make",[])
        self.assertEqual(self.network.call_count,1)

    @patch("batch.validate_movie")
    def test_optional_review_max_one_and_preserves_original(self,validate):
        def run(work,command):
            if command=="render":
                (work/"movie.mp4").write_bytes(b"1234ftypORIGINAL")
                self.settled()
                return "exit 0\n"
            return "exit 2\nreview failed"
        self.job["inspect"]=True
        self.network.side_effect=[response("render"),response("review")]
        with patch("batch.execute",side_effect=run),patch("batch.frame_grid",return_value=b"jpg"):
            job=self.send()
        self.assertTrue(job["movie"])
        self.assertFalse(job.get("inspected"))
        self.assertEqual((self.folder/"movie.mp4").read_bytes(),b"1234ftypORIGINAL")
        self.assertEqual(self.network.call_count,2)
        payload=json.loads(self.network.call_args.args[0].data)
        self.assertIn("系统自动抽帧",str(payload))
        self.assertEqual(len(payload["messages"]),2)

    def test_model_specific_settlement(self):
        row=dict(model_name=ledger.HELIUM,request_id="id",quota=100,other='{"billing_log_status":"settled"}')
        with patch("ledger.provider",return_value={"items":[row]}):
            self.assertIsNone(ledger.charge(b"","id",.01))
            self.assertEqual(ledger.charge(b"","id",.01,ledger.HELIUM)["cny"],1)

    def test_no_command_replay_on_unknown_execution(self):
        batch.complete(self.folder,b"",[],ledger.MODEL,"make",100,0.3,0)
        (self.folder/"make.started").touch()
        self.assertIsNone(local.recovery_mode(self.folder,{}))

    @patch("local.POOL.submit")
    @patch("batch.execute",return_value="exit 2\nerror")
    def test_scoped_single_use_resume(self,execute,submit):
        owner=self.folder
        self.folder=owner/str(uuid.uuid4())
        self.folder.mkdir()
        job=self.send()
        body=dict(id=self.folder.name,attempt=0)
        with self.assertRaises(ValueError):
            local.resume(owner,body,"pending")
        self.settled()
        local.resume(owner,body,"again")
        local.resume(owner,body,"again")
        submit.assert_called_once()
        fn,*args=submit.call_args.args
        fn(*args)
        self.assertEqual(self.network.call_count,2)
        self.assertEqual(execute.call_count,2)
        with self.assertRaises(ValueError):
            local.resume(owner,dict(body,attempt=1),"more")
        self.assertEqual(local.report(self.folder/"status.json")["requestCount"],2)

    def test_crash_claim_never_replays(self):
        (self.folder/"make.claimed").touch()
        result=self.send()
        self.assertFalse(result["recoverable"])
        self.network.assert_not_called()

    def test_no_view_loop_or_model_fallback(self):
        for model in ledger.MODELS:
            with TemporaryDirectory() as d:
                self.folder=Path(d)
                self.body["model"]=model
                self.job["model"]=model
                self.network.side_effect=[TimeoutError()]
                job=self.send()
                self.assertFalse(job.get("movie"))
                payload=json.loads(self.network.call_args.args[0].data)
                self.assertEqual(payload["model"],model)
                self.assertEqual([t["function"]["name"] for t in payload["tools"]],["shell"])
                self.assertEqual([m["role"] for m in payload["messages"]],["system","user"])
        self.assertEqual(self.network.call_count,2)

    def test_no_historical_prompts_or_partial_source_resent(self):
        self.network.side_effect=[stream([dict(content="unfinished source")],None)]
        self.send()
        self.assertTrue((self.folder/"make.partial.json").exists())
        messages=batch.request_messages(self.folder,ledger.read(self.folder/"script.json"),"repair")
        self.assertNotIn("unfinished source",str(messages))
        self.assertEqual(len(messages),2)

    def test_optional_check_blocked_by_missing_bill(self):
        with patch("batch.validate_movie"),patch("batch.frame_grid",return_value=b"jpg"):
            def done(work,command):
                (work/"movie.mp4").write_bytes(b"1234ftypORIGINAL")
                return "exit 0\n"
            self.job["inspect"]=True
            with patch("batch.execute",side_effect=done):
                job=self.send()
        self.assertEqual(self.network.call_count,1)
        self.assertTrue(job["movie"])
        self.assertIn("核账",job["warning"])


@unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"),"requires WSL")
class Sandbox(unittest.TestCase):
    @patch("studio_api.connect")
    def test_real_local_worker(self,connect):
        os.environ["PATH"]=str(local.HOME/"c09/venv/bin")+":"+os.environ["PATH"]
        parent=local.STORE/(uuid.uuid4().hex*2)
        parent.mkdir(parents=True)
        self.addCleanup(parent.rmdir)
        path=parent/str(uuid.uuid4())
        path.mkdir()
        self.addCleanup(shutil.rmtree,path)
        cmd="""set -e
test -r ref-00.png
test ! -e /root/.local
ffmpeg -loglevel error -f lavfi -i color=size=180x320:rate=24 -f lavfi -i sine=frequency=440 -t 10 -c:v libx264 -c:a aac movie.mp4
"""
        connect.return_value=response(cmd)
        body=dict(script="旁白：离线检查。",style="彩色手绘火柴人",background="",ratio="9:16",seconds=10,
                  characters=[dict(name="甲",portrait="a",mentions=[])],model=ledger.MODEL,
                  images=[dict(id="a",data=base64.b64encode(b"\x89PNG\r\n\x1a\n").decode())])
        job=dict(pipeline=5,model=ledger.MODEL,submitted=time.time(),inspect=False)
        local.send_film(path,body,job)
        if not job.get("movie"):
            print(job,[(p.name,p.read_text()[:500]) for p in path.glob("make-*.json")])
        self.assertTrue(job.get("movie"))
        self.assertEqual(connect.call_count,1)
        self.assertGreater(len(batch.frame_grid(path,10)),100)
        self.assertGreater(len(batch.frame_grid(path,10,[i*.8+.2 for i in range(12)])),100)
        self.assertIn("ref-00.png",str(json.loads(connect.call_args.args[0].data)))
        with self.assertRaises(ValueError):
            batch.validate_movie(path/"movie.mp4",dict(size=[180,320],seconds=25))
