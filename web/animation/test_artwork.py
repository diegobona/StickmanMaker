"""IP13 offline model, image, billing and Linux worker integration."""
import base64
import io
import json
import os
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
import uuid

import artwork
import batch
import ledger
import local
from runner import save
from test_batch import response
from test_studio import stream

FIXTURE = (Path(__file__).resolve().parents[2]/"verification/tuzi/aquarium.png").read_bytes()


def plan(prompts):
    call=dict(index=0,id="call",function=dict(name="generate_images",arguments=json.dumps(dict(prompts=prompts))))
    return stream([dict(tool_calls=[call])],"tool_calls")


def image_reply(label,raw=FIXTURE):
    data=dict(data=[dict(b64_json=base64.b64encode(raw).decode())])
    r=io.BytesIO(json.dumps(data).encode())
    r.headers={"x-new-api-request-id":label}
    r.status=200
    return r


class ImageFlow(unittest.TestCase):
    def test_response_framing_and_validation(self):
        import gzip
        payload=image_reply('id').read()
        for data in (payload,b'\xef\xbb\xbf'+payload,gzip.compress(payload),FIXTURE,
                     b': ping\n\ndata: '+payload+b'\n\ndata: [DONE]\n\n',
                     b': ping\n\n'+payload):
            self.assertEqual(artwork.decode_reply(data,{}),FIXTURE)
        for data in (payload[:-1],b': ping\n',b'data: {"error":"failed"}',b'<html>error</html>'):
            with self.assertRaises(ValueError):
                artwork.decode_reply(data,{})

    def test_saved_result_download_recovery_never_reposts(self):
        from urllib.error import URLError
        (self.folder/'calls').mkdir(exist_ok=True)
        (self.folder/'art').mkdir(exist_ok=True)
        provider=io.BytesIO(b'{"data":[{"url":"https://apioss31.sydney-ai.com/path"}]}')
        provider.status=200
        provider.headers={'x-request-id':'saved'}
        receipt=self.folder/'calls/image-01.json'
        with patch('artwork.open_request',side_effect=[provider,URLError('offline'),URLError('offline'),
                                                       io.BytesIO(FIXTURE)]) as send:
            with self.assertRaises(URLError):
                artwork.generate(self.folder,b'test',1,'one','9:16',0)
            self.assertEqual(ledger.read(receipt)['phase'],'download')
            self.assertNotIn('sydney-ai',receipt.read_text())
            info=artwork.recover_result(self.folder,receipt,'9:16')
            self.assertTrue(info['recovered'])
            self.assertEqual((self.folder/'art'/info['asset']).read_bytes(),FIXTURE)
            self.assertFalse((self.folder/'art/image-01.response').exists())
            artwork.recover_result(self.folder,receipt,'9:16')
            self.assertEqual([c.args[0].get_method() for c in send.call_args_list],['POST','GET','GET','GET'])
            self.assertTrue(all(not c.args[0].headers for c in send.call_args_list[1:]))

    def setUp(self):
        self.folder=Path(self.enterContext(TemporaryDirectory()))
        self.body=dict(model=ledger.HELIUM,script="旁白：离线测试",style="彩色手绘火柴人",
                       seconds=10,ratio="9:16",imageTools=True,characters=[],images=[],background="")
        self.job=dict(pipeline=5,model=ledger.HELIUM,submitted=time.time(),duration=10)
        self.enterContext(patch("batch.time.sleep"))
        # Fail the test if any path tries to open a real provider connection.
        self.enterContext(patch("urllib.request.OpenerDirector.open",side_effect=AssertionError("network")))
        self.chat=self.enterContext(patch("studio_api.connect"))
        self.images=self.enterContext(patch("artwork.open_request"))
        self.messages=[]
        self.prompts=["one"]
        self.make_price=.1
        self.image_price=.02
        self.chat.side_effect=self.model
        self.images.side_effect=self.image
        self.final=response("offline")
        if self._testMethodName!="test_sandbox_uses_download":
            self.enterContext(patch("os.chown"))
            self.enterContext(patch("batch.validate_movie"))
            self.run_shell=self.enterContext(patch("batch.execute",side_effect=self.execute))

    def execute(self,work,cmd):
        (work/"movie.mp4").write_bytes(b"1234ftypOK")
        return "exit 0\n"

    def settle(self,label,amount):
        if amount is None:
            return
        (self.folder/"charges").mkdir(exist_ok=True)
        save(self.folder/"charges"/(label+".json"),dict(request_id=label,state="settled",cny=amount))

    def model(self,req,info):
        self.messages.append(json.loads(req.data))
        label=info["label"]
        self.settle(label,self.make_price)
        result=plan(self.prompts) if label=="make" and self.prompts else self.final
        result.headers["x-oneapi-request-id"]=label
        return result

    def image(self,req):
        data=json.loads(req.data)
        idx=self.prompts.index(data["prompt"])+1
        label=f"image-{idx:02d}"
        self.assertEqual(req.full_url,artwork.ENDPOINT)
        self.assertEqual(data["model"],ledger.IMAGE_MODEL)
        self.assertEqual(data["n"],1)
        self.assertEqual(data["size"],"941x1672")
        self.settle(label,self.image_price)
        return image_reply(label)

    def send(self):
        local.send_film(self.folder,self.body,self.job)
        return local.report(self.folder/"status.json")

    def resume(self):
        result=self.send()
        self.assertEqual(result["resumeMode"],"assets")
        (self.folder/"attempts").mkdir()
        save(self.folder/"attempts/0.json",result)
        self.job.update(attempt=1,submitted=time.time())
        return self.send()

    def test_direct_no_image(self):
        self.prompts=[]
        result=self.send()
        self.assertTrue(result["movie"])
        self.assertEqual([t["function"]["name"] for t in self.messages[0]["tools"]],["shell","generate_images"])
        self.assertEqual((result["requestCount"],result["imageCount"]),(1,0))
        self.images.assert_not_called()

    def test_helium_upgrade_is_scoped_and_single_use(self):
        self.assertEqual(batch.output_limit(ledger.MODEL,"make"),32768)
        self.assertEqual(batch.output_limit(ledger.HELIUM,"qc"),16384)
        self.assertEqual(batch.output_limit(ledger.HELIUM,"repair"),65536)
        (self.folder/"calls").mkdir()
        receipt=self.folder/"calls/compose.json"
        call=dict(requested=ledger.HELIUM,finish="length",max_tokens=65536)
        save(receipt,call)
        self.assertFalse(batch.truncated_composition(self.folder))
        save(receipt,dict(call,max_tokens=32768))
        self.assertTrue(batch.truncated_composition(self.folder))
        (self.folder/"repair.claimed").touch()
        self.assertFalse(batch.truncated_composition(self.folder))

    def test_one_batch_duplicates_and_summary(self):
        self.prompts=["one","two","three"," three  "]
        result=self.send()
        self.assertTrue(result.get("movie"),result)
        self.assertEqual((result["requestCount"],result["imageCount"]),(2,3))
        self.assertEqual([m["max_tokens"] for m in self.messages],[65536,65536])
        self.assertAlmostEqual(result["cost"]["images"],.06)
        self.assertAlmostEqual(result["cost"]["cny"],.26)
        self.assertTrue(result["estimatedTokens"])
        payload=self.messages[1]
        self.assertEqual([t["function"]["name"] for t in payload["tools"]],["shell"])
        parts=payload["messages"][1]["content"]
        self.assertEqual(len([p for p in parts if p["type"]=="image_url"]),1)
        self.assertIn("/work/image-03.png",parts[-2]["text"])
        self.assertLess(len(str(payload)),200000)
        self.assertEqual((self.folder/"work/image-01.png").read_bytes(),FIXTURE)

    def test_final_handoff_is_operator_only_and_keeps_budget(self):
        self.folder=self.folder/str(uuid.uuid4())
        self.folder.mkdir()
        batch.provision(self.folder,self.body)
        (self.folder/"calls").mkdir()
        for label in ("make","compose","repair"):
            save(self.folder/"calls"/(label+".json"),dict(label=label,request_id=label,requested=ledger.HELIUM,
                                                        usage=dict(total_tokens=16000)))
            self.settle(label,.1)
        save(self.folder/"repair-local.json",dict(log="exit 0\nsaved files"))
        save(self.folder/"repair-error.json",dict(detail="missing movie"))
        job=dict(self.job,attempt=2,finished=time.time())
        save(self.folder/"status.json",job)
        body=dict(id=self.folder.name,attempt=2,allow_finish=True)
        with patch.object(local.POOL,"submit") as submit:
            with self.assertRaises(ValueError):
                local.resume(self.folder.parent,body,"a")
            submit.assert_not_called()
            local.resume(self.folder.parent,body,"b",allow_finish=True)
            local.resume(self.folder.parent,body,"b",allow_finish=True)
            submit.assert_called_once()
            status=submit.call_args.args[-1]
        with patch.object(batch,"TOKEN_BUDGET",80000),self.assertRaises(batch.Pause):
            batch.make_film(self.folder,self.body,b"",status,lambda *a,**kw:None)
        self.chat.assert_not_called()
        batch.make_film(self.folder,self.body,b"",status,lambda *a,**kw:None)
        self.assertEqual(self.messages[0]["max_tokens"],65536)
        self.assertIn("saved files",self.messages[0]["messages"][0]["content"])
        self.assertEqual(len(self.messages[0]["tools"]),1)
        self.assertTrue((self.folder/"movie.mp4").exists())
        self.chat.assert_called_once()
        self.images.assert_not_called()

    def test_disallow_second_image_round(self):
        self.final=plan(["another"])
        self.assertFalse(self.send().get("movie"))
        self.assertEqual((self.chat.call_count,self.images.call_count),(2,1))
        self.run_shell.assert_not_called()

    def test_six_images_are_only_two_text_calls(self):
        self.prompts=list("abcdef")
        job=self.send()
        self.assertTrue(job.get("movie"),job)
        self.assertEqual((job["requestCount"],job["imageCount"]),(2,6))
        self.assertAlmostEqual(job["cost"]["cny"],.32)
        self.assertEqual(self.chat.call_count,2)

    def test_missing_image_bill_prevents_composition_until_resume(self):
        self.image_price=None
        job=self.send()
        self.assertFalse(job["recoverable"])
        self.assertEqual(job["cost"]["pending"],1)
        self.assertEqual(self.chat.call_count,1)
        self.settle("image-01",.02)
        self.assertEqual(local.report(self.folder/"status.json")["resumeMode"],"assets")
        self.assertTrue(self.send().get("movie"))
        self.images.assert_called_once()
        self.assertEqual(self.chat.call_count,2)

    def test_opus_cannot_request_images(self):
        self.body["model"]=ledger.MODEL
        self.job["model"]=ledger.MODEL
        self.assertFalse(self.send().get("movie"))
        self.assertEqual([t["function"]["name"] for t in self.messages[0]["tools"]],["shell"])
        self.images.assert_not_called()

    def test_validate_all_prompts_before_spending(self):
        for items in ([],["a"]*7,["one",""],["https://outside"],[{}]):
            with self.assertRaises(ValueError):
                artwork.prompts(dict(prompts=items))
        self.prompts=["one"]*7
        self.send()
        self.images.assert_not_called()

    def test_pending_bill_blocks_images(self):
        self.make_price=None
        self.assertIn("核账",self.send()["stage"])
        self.images.assert_not_called()

    def test_reserve_all_images_and_followup(self):
        self.prompts=list("abcdef")
        self.make_price=1.55
        self.assertIn("预算",self.send()["stage"])
        self.images.assert_not_called()

    def test_actual_charge_stops_next_wave(self):
        self.prompts=list("abcd")
        self.image_price=.95
        self.assertIn("预算",self.send()["stage"])
        self.assertEqual((self.chat.call_count,self.images.call_count),(1,2))

    def test_recorded_token_limit_prevents_spend(self):
        with patch.object(batch,"TOKEN_BUDGET",65000):
            self.assertIn("Token",self.send()["stage"])
        self.images.assert_not_called()
        self.assertEqual(ledger.tokens(dict(usage=dict(total_tokens=9500))),(9500,False))
        self.assertEqual(ledger.tokens(dict(usage=dict(promptTokenCount=1000,candidatesTokenCount=400,
                                                     thoughtsTokenCount=60))),(1460,False))

    def test_lost_image_receipt_stops_and_locks(self):
        self.images.side_effect=TimeoutError()
        job=self.send()
        self.assertEqual(job["cost"]["missing"],1)
        self.assertFalse(job["recoverable"])
        self.assertEqual(self.chat.call_count,1)
        self.images.assert_called_once()

    def test_settled_failure_recovery_reuses_success_no_repost(self):
        self.prompts=["one","two","three"]
        def partial(req):
            if json.loads(req.data)["prompt"]=="two":
                self.settle("image-02",.02)
                return image_reply("image-02",b"corrupt")
            return self.image(req)
        self.images.side_effect=partial
        result=self.resume()
        self.assertTrue(result.get("movie"),result)
        self.assertEqual((self.chat.call_count,self.images.call_count),(2,2))
        self.assertIn("image-01.png",str(self.messages[1]))
        self.assertNotIn("image-02.png",str(self.messages[1]))

    def test_cdn_no_credentials_or_untrusted_hosts(self):
        for url in ("http://apioss31.sydney-ai.com/a","https://api.tu-zi.com@bad/","https://other.test/a"):
            with self.assertRaises(ValueError):
                artwork.result_bytes({"data":[{"url":url}]})
        self.images.assert_not_called()
        self.images.side_effect=lambda req:io.BytesIO(b"result")
        data=artwork.result_bytes({"data":[{"url":"https://apioss31.sydney-ai.com/a"}]})
        self.assertEqual(data,b"result")
        self.assertEqual(self.images.call_args.args[0].headers,{})

    def test_image_model_bill(self):
        row=dict(model_name=ledger.IMAGE_MODEL,request_id="rid",quota=200,other='{"billing_log_status":"settled"}')
        with patch("ledger.provider",return_value={"items":[row]}):
            self.assertEqual(ledger.charge(b"","rid",.0001,ledger.IMAGE_MODEL)["cny"],.02)
            self.assertIsNone(ledger.charge(b"","rid",.0001,ledger.HELIUM))

    @unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"),"requires WSL")
    def test_sandbox_uses_download(self):
        os.environ["PATH"]=str(local.HOME/"c09/venv/bin")+":"+os.environ["PATH"]
        parent=local.STORE/(uuid.uuid4().hex*2)
        parent.mkdir(parents=True)
        self.addCleanup(parent.rmdir)
        self.folder=parent/str(uuid.uuid4())
        self.folder.mkdir()
        self.addCleanup(shutil.rmtree,self.folder)
        self.final=response("""set -e
test ! -e /root/.local
test -r image-01.png
ffmpeg -loglevel error -loop 1 -framerate 10 -i image-01.png -f lavfi -i sine=frequency=440 -vf scale=180:320 -t 10 -c:v libx264 -pix_fmt yuv420p -c:a aac movie.mp4
""")
        job=self.send()
        self.assertTrue(job.get("movie"),job)
        self.assertEqual((self.chat.call_count,self.images.call_count),(2,1))
