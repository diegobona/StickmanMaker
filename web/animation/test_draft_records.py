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
        self.enterContext(patch.multiple(local, STORE=Path(temp.name), KEY=b"offline", ENABLED=True))
        self.send = self.enterContext(patch.object(runner.urllib.request, "build_opener")).return_value.open
        self.body = dict(idea="offline", roles=[], roleInstructions="", model=ledger.HELIUM)
        self.owner = local.STORE/hashlib.sha256(b"tester").hexdigest()

    def request(self, key, path="draft"):
        handler = object.__new__(local.Handler)
        raw = json.dumps(self.body).encode() if path=="draft" else b""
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
