"""Exercise the real draft handler and SSE parser with an offline fake upstream."""
import hashlib
import hmac
import io
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid
from urllib.error import URLError

import draft_records
import ledger
import local
import runner
import workshop


class Stream(io.BytesIO):
    status = 200
    headers = {"content-type":"text/event-stream", "x-oneapi-request-id":"fake"}

    def __init__(self, text="", finish="length", thinking=32768):
        events = [
            dict(choices=[dict(delta=dict(content=text), finish_reason=finish)]),
            dict(usage=dict(completion_tokens=thinking+len(text),
                            completion_tokens_details=dict(reasoning_tokens=thinking))),
        ]
        super().__init__(("".join("data: "+json.dumps(e)+"\n\n" for e in events)+"data: [DONE]\n").encode())


class Writer(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.multiple(local, STORE=Path(temp.name), KEY=b"offline", ENABLED=True, ANTIGRAVITY=True))
        self.send = self.enterContext(patch.object(runner.urllib.request, "build_opener")).return_value.open
        self.body = dict(idea="offline", roles=[], roleInstructions="", model=ledger.HELIUM)
        self.owner = local.STORE/hashlib.sha256(b"tester").hexdigest()

    def request(self, key, path="draft"):
        handler = object.__new__(local.Handler)
        raw = json.dumps(self.body).encode() if path in ("draft","film") else b""
        stamp = str(int(time.time()*1000))
        secret = hmac.digest(local.KEY,b"animation-local-v1","sha256").hex().encode()
        header = f"animation-v1\n{stamp}\ntester\n{path}\n{key}\n".encode()
        handler.headers = {"content-length":len(raw),"idempotency-key":key,"x-owner":"tester",
                           "x-stamp":stamp,"x-signature":hmac.digest(secret,header+raw,"sha256").hex()}
        handler.connection = unittest.mock.Mock()
        handler.rfile = io.BytesIO(raw)
        handler.path = "/"+path
        handler.command = "POST" if raw else "GET"
        handler.reply = lambda status, data: (status,data)
        return handler.handle_task()

    def test_writer_keeps_source_language(self):
        for idea in ("قصة القمر", "星を探す旅", "Un sueño en el mar"):
            self.body["idea"]=idea
            script="旁白："+idea
            self.send.side_effect=[Stream(json.dumps(dict(script=script,background="")),"stop",1)]
            status,result=self.request(str(uuid.uuid4()))
            self.assertEqual(status,200)
            self.assertEqual(result["script"],script)
            prompt=json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
            self.assertIn("沿用用户文案",prompt)
            self.assertNotIn("中文火柴人短剧",prompt)

    def test_duration_in_single_draft_request(self):
        for value in (0, True, 10.5, "30", 181):
            self.body["targetSeconds"]=value
            self.assertEqual(self.request(str(uuid.uuid4()))[0],400)
        self.send.assert_not_called()
        for seconds in (None, 10, 60, 91, 180):
            self.body["targetSeconds"]=seconds
            self.send.side_effect=[Stream(json.dumps(dict(script="ok",background="")),"stop",1)]
            self.assertEqual(self.request(str(uuid.uuid4()))[0],200)
            prompt=json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
            self.assertIn("按内容自然规划" if seconds is None else f"目标成片 {seconds} 秒",prompt)
            self.assertIn("与台词共用时间",prompt)
            self.assertIn("独立表演",prompt)
        self.assertEqual(self.send.call_count,5)

    def test_revisions_follow_current_script_and_bill_once(self):
        self.body.pop("idea")
        self.body.update(script="旁白：雨停了。", background="清晨", roles=["路人"])
        ids=[]
        for mode,seconds,script in [("expand",45,"旁白：我看见天空放晴了。"),("shorten",20,"旁白：放晴了。")]:
            self.body.update(revision=mode,targetSeconds=seconds,estimateSeconds=30)
            key=str(uuid.uuid4())
            ids.append(key)
            stream=Stream(json.dumps(dict(script=script,background="changed")),"stop",1)
            stream.headers={**stream.headers,"x-oneapi-request-id":key}
            self.send.side_effect=[stream]
            status,result=self.request(key)
            self.assertEqual(status,200)
            self.assertEqual(result["background"],"清晨")
            self.assertEqual(self.request(key),(status,result))
            prompt=json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
            self.assertIn(self.body["script"],prompt)
            self.assertIn("扩充" if mode=="expand" else "精简",prompt)
            self.assertIn(f"目标成片 {seconds} 秒",prompt)
            self.body["script"]=script
            (self.owner/key/"charges").mkdir()
            runner.save(self.owner/key/"charges"/"writer.json",dict(request_id=key,cny=.012,state="settled"))
        self.assertEqual(self.send.call_count,2)
        self.body=dict(model=ledger.HELIUM,script=script,background="",ratio="9:16",style="彩色手绘火柴人",
                       images=[],characters=[],seconds=20,draftId=ids[0],revisionIds=ids)
        with patch.object(local.POOL,"submit"):
            film=str(uuid.uuid4())
            self.assertEqual(self.request(film,"film")[0],202)
            job=ledger.read(self.owner/film/"status.json")
            self.assertEqual(job["draftIds"],ids)
            self.assertAlmostEqual(ledger.summary(self.owner/film,job)["draft"],.024)
            self.assertEqual(workshop.settled(self.owner/film),0)  # Drafts are billed separately.
            other=str(uuid.uuid4())
            self.assertEqual(self.request(other,"film")[0],202)
            self.assertEqual(workshop.settled(self.owner/other),0)
            self.body["revisionIds"]=[str(uuid.uuid4())]
            self.assertEqual(self.request(str(uuid.uuid4()),"film")[0],400)

    def test_invalid_revision_stops_before_request(self):
        for bad in (dict(script=" "),dict(script="x"*2201),dict(background="x"*401),dict(revision="other"),
                    dict(estimateSeconds=None),dict(targetSeconds=30),dict(targetSeconds=40),dict(targetSeconds=None)):
            self.body.update(script="text",background="",revision="shorten",estimateSeconds=30,targetSeconds=20)
            self.body.update(bad)
            self.assertEqual(self.request(str(uuid.uuid4()))[0],400)
        self.send.assert_not_called()

    def test_failed_receipt_replay_then_explicit_retry(self):
        key, retry = str(uuid.uuid4()), str(uuid.uuid4())
        script = json.dumps(dict(script="ok", background=""))
        self.send.side_effect = [Stream(),Stream(script,"stop",12)]
        status, response = self.request(key)
        self.assertEqual(status,422)
        self.assertEqual(json.loads(self.send.call_args.args[0].data)["max_tokens"],32768)
        record = response["failedDraft"]
        self.assertEqual((record["reason"],record["billing"]),("reasoning","pending"))
        self.assertGreaterEqual(record["seconds"],0)
        self.assertEqual(self.request(key),(status,response))
        folder = self.owner/key
        (folder/"draft-failure.json").unlink()  # Previous app version had only the receipt.
        (folder/"charges").mkdir()
        runner.save(folder/"charges/writer.json", dict(state="settled",cny=.02935,request_id="fake"))
        jobs = self.request("-","jobs")[1]
        self.assertEqual(jobs["jobs"],[])
        self.assertEqual(jobs["failedDrafts"],[dict(record,billing="settled",cny=.02935)])
        self.assertEqual(self.send.call_count,1)
        self.assertEqual(self.request(retry)[1]["script"],"ok")
        self.assertEqual(self.request(retry)[1]["script"],"ok")
        self.assertEqual(self.send.call_count,2)

    def test_failures_and_opus_limit(self):
        self.body["model"] = ledger.MODEL
        for stream, reason in [(Stream("partial"),"length"),(Stream("","content_filter"),"filtered"),
                               (Stream("","stop"),"empty"),(Stream("bad","stop"),"format"),
                               (URLError(TimeoutError()),"timeout"),(ConnectionResetError(),"interrupted")]:
            self.send.side_effect = [stream]
            status, response = self.request(str(uuid.uuid4()))
            self.assertEqual(status,422)
            self.assertEqual(response["failedDraft"]["reason"],reason)
            self.assertEqual(json.loads(self.send.call_args.args[0].data)["max_tokens"],5500)
        self.assertEqual(draft_records.reason({"http":403}),"provider")
        self.assertEqual(draft_records.reason({"http":429}),"rate")
        self.assertEqual(draft_records.reason({"provider_code":"content_policy_violation"}),"filtered")
        self.assertEqual(len(draft_records.recent(self.owner)),6)
        self.assertEqual(self.send.call_count,6)
