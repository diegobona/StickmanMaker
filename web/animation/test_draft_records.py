"""Exercise the real draft handler and SSE parser with an offline fake upstream."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import io
import json
from pathlib import Path
import tempfile
from threading import Event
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
import film_language
import studio_begin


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
        self.enterContext(patch.multiple(local, STORE=Path(temp.name), KEY=b"offline", WRITER_KEY=b"offline-writer", ENABLED=True, ANTIGRAVITY=True))
        self.send = self.enterContext(patch.object(runner.urllib.request, "build_opener")).return_value.open
        self.body = dict(idea="offline", roles=[], roleInstructions="", model=ledger.HELIUM)
        self.owner = local.STORE/hashlib.sha256(b"tester").hexdigest()

    def request(self, key, path="draft"):
        handler = object.__new__(local.Handler)
        raw = json.dumps(self.body).encode() if key!="-" and path.split("/")[-1] in ("draft","film","resume") else b""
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

    def account(self):
        return self.request("-", "customer/jobs")[1]

    def test_timed_film_uses_original_draft_even_after_free_rewrite(self):
        for target in (30, None):
            with self.subTest(target=target):
                original, revision, film = (str(uuid.uuid4()) for _ in range(3))
                for key, text, goal in [(original, "First", target), (revision, "Edited", None)]:
                    folder = self.owner/key
                    folder.mkdir(parents=True)
                    runner.save(folder/"draft.json", dict(script=text, draftSeconds=1, targetSeconds=goal))
                self.body = dict(script="Edited", background="", ratio="9:16", style="彩色手绘火柴人",
                                 images=[], characters=[], seconds=29, draftId=original, revisionIds=[revision],
                                 _timedDraft=not target)
                with patch.object(local.POOL, "submit"), patch("batch.os.chown"):
                    self.assertEqual(self.request(film, "commerce/290/film")[0], 202)
                self.assertEqual(ledger.read(self.owner/film/"script.json").get("timedDraft", False), bool(target))

    def test_failed_job_exposes_only_confirmed_story_flag(self):
        key = str(uuid.uuid4())
        folder = self.owner/key
        folder.mkdir(parents=True)
        job = dict(id=key, submitted=1, finished=2, movie=False, points=600, commerce=True)
        runner.save(folder/"status.json", job)
        marker = folder/"sdk-error.json"

        def report():
            return self.request("-", "commerce/jobs")[1]

        self.assertNotIn("incompleteStory", report()["jobs"][0])
        marker.write_text("{")
        self.assertNotIn("incompleteStory", report()["jobs"][0])
        runner.save(marker, dict(incompleteStory=False))
        self.assertNotIn("incompleteStory", report()["jobs"][0])
        runner.save(marker, dict(incompleteStory=True, detail="private text"))
        failure = report()
        self.assertIs(failure["jobs"][0]["incompleteStory"], True)
        self.assertEqual(failure["jobs"][0]["points"], 0)
        self.assertEqual(failure["outcomes"][key], "released")
        self.assertNotIn("private text", json.dumps(failure))
        for state in (dict(job, movie=True), dict(job, finished=0)):
            runner.save(folder/"status.json", state)
            self.assertNotIn("incompleteStory", report()["jobs"][0])

    def assert_official(self, models):
        self.assertEqual(len(models),self.send.call_count)
        for entry, model in zip(self.send.call_args_list, models):
            request = entry.args[0]
            self.assertEqual(request.full_url,"https://api.deepseek.com/chat/completions")
            self.assertEqual(request.get_header("Authorization"),"Bearer offline-writer")
            payload = json.loads(request.data)
            self.assertEqual(payload["model"],model)
            self.assertEqual(payload["thinking"],{"type":"disabled"})
            self.assertEqual(payload["response_format"],{"type":"json_object"})
            self.assertNotIn("reasoning_effort",payload)

    def test_official_commerce_and_helium_handoff(self):
        idea = "Tell a first-person mystery story. Every night, I receive texts from my future self. At first, they remind me to bring an umbrella or avoid traffic. Then they start warning me against meeting certain people. One night, I receive a chilling message: “Whatever happens, do not text your past self tonight.” Build suspense through narration, dialogue, and inner thoughts, ending with a surprising yet logical twist."
        idea = idea.ljust(1999, "x") + "!"
        self.body.update(idea=idea+"?",targetSeconds=180)
        self.assertEqual(self.request(str(uuid.uuid4()),"commerce/30/draft")[0],400)
        self.send.assert_not_called()
        self.body.update(idea=idea,targetSeconds=180,model="deepseek-flash")
        script="旁白：My phone lit up at midnight.\n画面：[[1|Mia]] reads a text.\n"
        text=json.dumps(dict(script=script*70,background="A quiet house.",language="en",
                             roles=[dict(name="Mia")]))
        key=str(uuid.uuid4())
        data=Stream()
        data.headers={"content-type":"text/event-stream","x-request-id":"ds-offline"}
        data.seek(0)
        data.truncate()
        for chunk,finish in [(text[:31],None),(text[31:],None),("","stop")]:
            event=dict(choices=[dict(delta=dict(content=chunk),finish_reason=finish)])
            if finish:
                event.update(usage=dict(prompt_tokens=2050,completion_tokens=2801,total_tokens=4851))
            data.write(("data: "+json.dumps(event)+"\n\n").encode())
        data.write(b"data: [DONE]\n")
        data.seek(0)
        self.send.side_effect=[data,Stream(text,"stop",0),Stream(text,"stop",0)]
        status,draft=self.request(key,"commerce/30/draft")
        self.assertEqual((status,draft["draftPoints"],draft["targetSeconds"]),(200,30,180))
        self.assertEqual(self.request(key,"commerce/30/draft"),(status,draft))
        self.assertEqual(len(draft["roles"][0]["mentions"]),70)
        self.assertNotIn("[[",draft["script"])
        self.assertIn(idea,json.loads(self.send.call_args.args[0].data)["messages"][0]["content"])
        receipt=ledger.read(self.owner/key/"calls/writer.json")
        self.assertEqual((receipt["provider"],receipt["usage"]["total_tokens"]),("deepseek",4851))
        self.assertNotIn("offline-writer",str(receipt))
        self.assertEqual(ledger.summary(self.owner/key,{})["pending"],0)
        with patch.object(ledger,"provider") as provider, patch.object(ledger.receipt_ready,"wait",side_effect=SystemExit):
            with self.assertRaises(SystemExit):
                ledger.reconcile(local.STORE,b"offline")
            provider.assert_not_called()
        revisions=[]
        for mode,estimate,target in [("shorten",180,120),("expand",120,180)]:
            self.body=dict(script=draft["script"],background=draft["background"],roles=["Mia"],
                           roleInstructions="",revision=mode,estimateSeconds=estimate,targetSeconds=target,
                           model="deepseek-v4-pro")
            revisions.append(str(uuid.uuid4()))
            status,edited=self.request(revisions[-1],"commerce/0/draft")
            self.assertEqual((status,edited["draftPoints"],edited["background"]),(200,0,draft["background"]))
        self.assert_official(["deepseek-v4-pro","deepseek-flash","deepseek-flash"])
        self.body=dict(script=edited["script"],background=edited["background"],ratio="16:9",seconds=180,
                       images=[],characters=[],style="彩色手绘火柴人",draftId=key,revisionIds=revisions)
        with patch.object(local.POOL,"submit") as submit:
            self.assertEqual(self.request(str(uuid.uuid4()),"commerce/1800/film")[0],202)
            body,status=submit.call_args.args[-2:]
            self.assertEqual((status["model"],status["engine"],status["pipeline"]),(ledger.HELIUM,"antigravity",7))
            self.assertEqual(body["script"],edited["script"])
            self.assertNotIn("offline-writer",str(body))

    def test_missing_writer_secret_and_empty_json(self):
        key=str(uuid.uuid4())
        with patch.object(local,"WRITER_KEY",b""):
            self.assertEqual(self.request(key,"commerce/30/draft")[0],503)
        self.send.assert_not_called()
        self.send.side_effect=[Stream("   ","stop",0),Stream('{"script":"ok","background":""}',"stop",0)]
        self.assertEqual(self.request(key,"commerce/30/draft")[0],200)
        self.assert_official(["deepseek-v4-pro"]*2)

    def test_long_multilingual_script(self):
        script = "画面：" + ("Aあ中文🌍ليلى" * 1000)[:7997]
        bg = "星🌍" * 600
        text = json.dumps(dict(script=script, background=bg))
        self.send.side_effect = [Stream(text, "stop", 1), Stream(text, "stop", 1)]
        self.body["targetSeconds"] = 180
        key = str(uuid.uuid4())
        code, draft = self.request(key, "customer/draft")
        self.assertEqual((code, draft["script"], draft["background"]), (200, script, bg))
        prompt = json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
        self.assertIn("8000", prompt)
        self.assertIn("1200", prompt)
        self.body = dict(roles=[], roleInstructions="", script=script, background=bg, estimateSeconds=181,
                         revision="shorten", targetSeconds=180)
        revision = str(uuid.uuid4())
        self.assertEqual(self.request(revision, "customer/draft")[1]["draftPoints"], 0)
        self.body.update(script=script+"x")
        self.assertEqual(self.request(str(uuid.uuid4()), "customer/draft")[0], 400)
        self.body = dict(script=script, background=bg, ratio="16:9", style="粉笔黑板火柴人",
                         images=[], characters=[], seconds=180, draftId=key, revisionIds=[revision])
        with patch.object(local.POOL, "submit") as submit:
            self.assertEqual(self.request(str(uuid.uuid4()), "customer/film")[0], 202)
            submit.assert_called_once()
        self.assertEqual(self.send.call_count, 2)
        for field in ("script", "background"):
            with self.assertRaises(ValueError):
                local.validate({**self.body, field:self.body[field]+"x"})

    def test_recover_long_writer_once_under_same_reservation(self):
        key = str(uuid.uuid4())
        self.body.update(targetSeconds=180, idea="Tomorrow I get a message from myself. " + "x"*374,
                         roleInstructions="Count lines of script only.")
        line = "画面：[[1|Mia]] sees [[1|Mia]] from tomorrow. [[?|She]] waves."
        text = json.dumps(dict(script=line+"\n\n[[1|Mia]]：Don't text your past self tonight.\n"
                               + "旁白：I can't believe what I just saw.\n"*105,
                               language="en", roles=[dict(name="Mia")], background="Tomorrow"))
        def upstream(req, **kw):
            if self.send.call_count == 1:
                return Stream()
            self.assertEqual(self.request(key,"commerce/30/draft"),(409,dict(error="draft_pending")))
            return Stream(text,"stop",1)
        self.send.side_effect = upstream
        status, result = self.request(key,"commerce/30/draft")
        self.assertEqual(status,200)
        self.assertEqual((result["draftId"], result["draftPoints"], result["targetSeconds"]),(key,30,180))
        self.assertEqual(result["roles"][0]["mentions"],[[1,"Mia",1],[1,"Mia",2],[2,"Mia",1]])
        self.assertEqual(result["uncertain"],[[1,"She",1]])
        self.assertNotIn("[[",result["script"])
        self.assertEqual(self.request(key,"commerce/30/draft"),(status,result))
        self.assertEqual(self.request("-","commerce/jobs")[1]["outcomes"],{key:"spent"})
        first, second = [json.loads(c.args[0].data) for c in self.send.call_args_list]
        self.assertNotIn("Count lines of script only.",first["messages"][0]["content"])
        self.assertNotEqual(first["messages"],second["messages"])
        self.assertNotIn("reasoning_effort",second)
        for req in (first,second):
            self.assertIn(self.body["idea"],req["messages"][0]["content"])
            self.assertIn("180",req["messages"][0]["content"])
            self.assertEqual(req["model"],"deepseek-v4-pro")
            self.assertEqual(req["thinking"],{"type":"disabled"})

    def test_inline_roles_multilingual(self):
        for word in ("ليلى","小雨","サクラ","José","Маша","@Ajie"):
            data = dict(script=f"画面：🌍 [[1|{word}]]\r\n\r\n[[1|{word}]]：OK",roles=[dict(name=word)])
            runner.unpack_roles(data)
            self.assertEqual(data["script"],f"画面：🌍 {word}\n\n{word}：OK")
            self.assertEqual(data["roles"][0]["mentions"],[[1,word,1],[2,word,1]])

    def test_completed_writer_repairs_format_without_a_second_call(self):
        key = str(uuid.uuid4())
        text = '{"script":"旁白：He said \\"wait, }!\\"\n动作：Alex waves.","roles":[], "background":"A café",}'
        self.send.side_effect = [Stream(text, "stop", 0)]
        status, result = self.request(key, "commerce/30/draft")
        self.assertEqual(status, 200)
        self.assertEqual(result["script"], '旁白：He said "wait, }!"\n动作：Alex waves.')
        self.assertEqual(self.send.call_count, 1)

    def test_format_recovery_reuses_the_same_paid_draft(self):
        self.body.update(idea="An awkward moment in a cafeteria.", targetSeconds=60)
        route = "commerce/30/draft"
        key = str(uuid.uuid4())
        def upstream(req, **kw):
            if self.send.call_count == 1:
                return Stream('{"script":"partial"', "stop", 0)
            self.assertEqual(self.request(key, route), (409, {"error":"draft_pending"}))
            return Stream(json.dumps(dict(script="动作：[[1|Alex]] smiles.", roles=[dict(name="Alex")],
                                          background="Cafeteria")), "stop", 0)
        self.send.side_effect = upstream
        status, result = self.request(key, route)
        self.assertEqual(status, 200)
        self.assertEqual((result["draftId"], result["draftPoints"], result["targetSeconds"]), (key, 30, 60))
        self.assertEqual(result["script"], "动作：Alex smiles.")
        self.assertEqual(self.request(key, route), (status, result))
        self.assertEqual(self.request("-", "commerce/jobs")[1]["outcomes"], {key:"spent"})
        self.assert_official([draft_records.PRO]*2)
        self.assertTrue((self.owner/key/"calls/r1-writer.json").is_file())
        self.assertFalse((self.owner/key/"draft-failure.json").exists())

    def test_format_recovery_only_once_and_only_after_complete_response(self):
        route = "commerce/30/draft"
        self.body["targetSeconds"] = 120
        raw = Stream('{"script":"partial"}', "stop", 0).getvalue()
        broken = io.BytesIO(raw.replace(b"data: [DONE]", b"data: {broken"))
        broken.headers = Stream.headers
        for first, second, reason in [
            (Stream('{"script":"missing background"}', "stop"), Stream("bad", "stop"), "format"),
            (Stream('{"script":"ok","background":"","roles":[null]}', "stop"), Stream("", "content_filter"), "filtered"),
            (Stream("bad", "stop"), Stream('{"script":"'+("a"*8001)+'","background":""}', "stop"), "script_too_long"),
            (broken, None, "format"),
        ]:
            key = str(uuid.uuid4())
            self.send.reset_mock()
            self.send.side_effect = [first, second] if second else [first]
            status, result = self.request(key, route)
            self.assertEqual((status, result["failedDraft"]["reason"]), (422, reason))
            self.assertEqual(self.request(key, route), (status, result))
            self.assertEqual(self.request("-", "commerce/jobs")[1]["outcomes"][key], "released")
            self.assertEqual(self.send.call_count, 2 if second else 1)

    def test_recovery_retains_final_failure_and_never_replays_uncertain_requests(self):
        for initial, expected, calls in [(Stream(),"filtered",2),(Stream("part"),"length",1),
                (Stream("", "content_filter"),"filtered",1),(URLError(TimeoutError()),"timeout",1),
                (ConnectionResetError(),"interrupted",1)]:
            self.send.reset_mock()
            self.send.side_effect = [initial,Stream("", "content_filter")]
            key = str(uuid.uuid4())
            status, result = self.request(key,"commerce/30/draft")
            self.assertEqual((status,result["failedDraft"]["reason"]),(422,expected))
            self.assertEqual(self.request(key,"commerce/30/draft"),(status,result))
            self.assertEqual(self.request("-","commerce/jobs")[1]["outcomes"][key],"released")
            self.assertEqual(self.send.call_count,calls)

    def test_draft_limit_receipts(self):
        for field, size in [("script",8001), ("background",1201)]:
            content = dict(script="Hello",background="")
            content[field] = "星" * size
            self.send.return_value = Stream(json.dumps(content), "stop", 1)
            key = str(uuid.uuid4())
            status, result = self.request(key, "commerce/30/draft")
            self.assertEqual(status,422)
            self.assertEqual(result["failedDraft"]["reason"],field+"_too_long")
            self.assertEqual(result["failedDraft"]["actual"],size)
            self.assertEqual(self.request(key, "commerce/30/draft"),(status,result))
        self.assertEqual(self.send.call_count,2)
        self.assertEqual(draft_records.reason({}, ValueError("writer language mismatch")), "language")

    def test_paid_draft_free_rewrites_and_single_discount(self):
        self.send.side_effect=[Stream(json.dumps(dict(script="ok",background="")),"stop",1) for _ in range(3)]
        draft=str(uuid.uuid4())
        self.body["targetSeconds"]=47
        self.assertEqual(self.account()["draftPrice"],30)
        response=self.request(draft,"customer/draft")
        self.assertEqual(response[1]["draftPoints"],30)
        self.assertEqual(self.request(draft,"customer/draft"),response)
        self.assertEqual(self.account()["balance"],9970)
        revisions=[]
        for mode,seconds in [("expand",60),("shorten",20)]:
            self.body=dict(roles=[],roleInstructions="",script="ok",background="",estimateSeconds=30,
                           revision=mode,targetSeconds=seconds)
            revisions.append(str(uuid.uuid4()))
            self.assertEqual(self.request(revisions[-1],"customer/draft")[1]["draftPoints"],0)
            self.assertEqual(self.account()["balance"],9970)
        self.assertEqual(self.account()["latestDraftId"],draft)
        status,original=self.request("-",f"customer/{draft}/draft")
        self.assertEqual((status,original["targetSeconds"],original["draftPoints"]),(200,47,30))
        self.assertNotIn("draftSeconds",original)
        self.assertEqual(self.send.call_count,3)
        self.body=dict(script="edited",background="",ratio="9:16",style="彩色手绘火柴人",
                       images=[],characters=[],seconds=60,draftId=draft,revisionIds=revisions)
        film=str(uuid.uuid4())
        with patch.object(local.POOL,"submit") as submit:
            with patch("animation_account.STARTING_POINTS",629),self.assertRaises(local.InsufficientPoints):
                self.request(film,"customer/film")
            with patch("animation_account.STARTING_POINTS",630):
                self.assertEqual(self.request(film,"customer/film")[0],202)
                self.assertEqual(self.request(film,"customer/film")[0],200)
                self.assertEqual(self.account()["balance"],0)
            submit.assert_called_once()
            self.assertNotIn("draftCredit",submit.call_args.args[2])
            self.assertIsNone(self.account()["latestDraftId"])
            self.assertEqual(self.request("-",f"customer/{draft}/draft")[0],404)
            path=self.owner/film/"status.json"
            state=ledger.read(path)
            self.assertEqual((state["points"],state.get("draftCredit",0)),(600,0))
            self.assertEqual(self.account()["balance"],9370)
            runner.save(path,dict(state,finished=time.time(),movie=False))
            self.assertEqual(self.account()["balance"],9970)
            with patch.object(local,"recovery_mode",return_value="offline"):
                self.assertEqual(self.account()["jobs"][0]["quote"],600)
                self.body=dict(id=film,attempt=0)
                token=str(uuid.uuid4())
                self.assertEqual(self.request(token,"customer/resume")[0],202)
                self.assertEqual(self.request(token,"customer/resume")[0],202)
                self.assertEqual(submit.call_count,2)
            runner.save(path,dict(ledger.read(path),finished=time.time(),movie=True))
            self.assertEqual(self.account()["balance"],9370)
            self.body=dict(script="edited",background="",ratio="9:16",style="彩色手绘火柴人",
                           images=[],characters=[],seconds=47,draftId=draft,draftCredit=30)
            other=str(uuid.uuid4())
            self.assertEqual(self.request(other,"customer/film")[0],409)
            self.body["draftCredit"]=0
            self.assertEqual(self.request(other,"customer/film")[0],202)
            self.assertEqual(self.account()["balance"],8900)

    def test_failed_and_concurrent_draft_holds(self):
        self.enterContext(patch("animation_account.STARTING_POINTS",30))
        self.send.side_effect=[Stream(), Stream()]
        failed=str(uuid.uuid4())
        self.assertEqual(self.request(failed,"customer/draft")[0],422)
        self.assertEqual(self.account()["balance"],30)
        started,finish=Event(),Event()
        def delayed(*args):
            started.set()
            self.assertTrue(finish.wait(5))
            return dict(script="ok",background="")
        draft=str(uuid.uuid4())
        with patch.object(draft_records,"generate",side_effect=delayed) as write, ThreadPoolExecutor(1) as pool:
            pending=pool.submit(self.request,draft,"customer/draft")
            try:
                self.assertTrue(started.wait(5))
                self.assertEqual(self.account()["balance"],0)
                self.assertEqual(self.request(draft,"customer/draft")[0],409)
                with self.assertRaises(local.InsufficientPoints):
                    self.request(str(uuid.uuid4()),"customer/draft")
            finally:
                finish.set()
            result=pending.result()
            self.assertEqual(self.request(draft,"customer/draft"),result)
            write.assert_called_once()
        self.assertEqual(self.account()["balance"],0)
        self.assertFalse(local.account_view.draft_holds)

    def test_no_retroactive_or_foreign_discount(self):
        key=str(uuid.uuid4())
        self.body=dict(script="ok",background="",ratio="9:16",style="彩色手绘火柴人",
                       images=[],characters=[],seconds=47,draftId=key,draftCredit=30)
        other=local.STORE/"other"/key
        other.mkdir(parents=True)
        runner.save(other/"draft.json",dict(draftPoints=30))
        self.assertEqual(self.request(str(uuid.uuid4()),"customer/film")[0],400)
        (self.owner/key).mkdir(parents=True)
        runner.save(self.owner/key/"draft.json",dict(draftSeconds=1))
        self.assertEqual(self.account()["balance"],10000)
        with patch.object(local.POOL,"submit"):
            self.assertEqual(self.request(str(uuid.uuid4()),"customer/film")[0],409)
            self.body.pop("draftCredit")
            self.assertEqual(self.request(str(uuid.uuid4()),"customer/film")[0],202)
            self.assertEqual(self.account()["balance"],9530)

    def test_commerce_uses_only_reserved_points_and_reports_outcomes(self):
        def account():
            return self.request("-","commerce/jobs")[1]

        self.enterContext(patch("animation_account.STARTING_POINTS",0))
        self.send.side_effect=[Stream(json.dumps(dict(script="ok",background="")),"stop",1),Stream(),Stream()]
        draft,failed,film,retry=[str(uuid.uuid4()) for _ in range(4)]
        self.assertEqual(self.request(draft,"commerce/0/draft")[0],400)
        self.send.assert_not_called()
        self.assertEqual(self.request(draft,"commerce/30/draft")[0],200)
        self.assertEqual(self.request(failed,"commerce/30/draft")[0],422)
        self.assertEqual(account()["outcomes"],{draft:"spent",failed:"released"})
        self.assertNotIn("balance",account())
        self.assertEqual(account()["latestDraftId"],draft)
        self.assertIsNone(self.account()["latestDraftId"])
        self.assertEqual(self.request("-",f"commerce/{draft}/draft")[0],200)
        self.assertEqual(self.request("-",f"customer/{draft}/draft")[0],404)
        self.body=dict(script="ok",background="",ratio="9:16",style="彩色手绘火柴人",
                       images=[],characters=[],seconds=60,draftId=draft,draftCredit=30)
        with patch.object(local.POOL,"submit") as submit,patch.object(local,"recovery_mode",return_value="offline"):
            self.assertEqual(self.request(film,"commerce/540/film")[0],409)
            self.assertEqual(self.request(film,"commerce/570/film")[0],202)
            self.assertEqual(self.request(film,"commerce/570/film")[0],200)
            self.assertEqual(self.request(str(uuid.uuid4()),"commerce/570/film")[0],409)
            submit.assert_called_once()
            self.assertNotIn(film,account()["outcomes"])
            self.assertEqual(self.account()["balance"],0)
            path=self.owner/film/"status.json"
            runner.save(path,dict(ledger.read(path),finished=time.time(),movie=False))
            self.assertEqual(account()["outcomes"][film],"released")
            self.body=dict(id=film,attempt=0,quote=570)
            self.assertEqual(self.request(retry,"commerce/30/resume")[0],400)
            self.assertEqual(self.request(retry,"commerce/570/resume")[0],202)
            self.assertEqual(self.request(retry,"commerce/570/resume")[0],202)
            self.assertEqual(submit.call_count,2)
            runner.save(path,dict(ledger.read(path),finished=time.time(),movie=True))
            self.assertEqual(account()["outcomes"],{draft:"spent",failed:"released",film:"released",retry:"spent"})
            self.assertEqual(self.account()["balance"],0)

    @unittest.skipUnless(film_language.pycld2, "production language detector")
    def test_english_topic_rejects_translated_draft_before_debit(self):
        self.body["idea"]="Why did Japan attack Pearl Harbor during World War II?"
        result=dict(script="旁白：一九四一年，日本陷入了一场油料危机。", background="", language="zh")
        self.send.side_effect=[Stream(json.dumps(result),"stop",1)]
        key=str(uuid.uuid4())
        self.assertEqual(self.request(key,"customer/draft")[0],422)
        self.assertFalse((self.owner/key/"draft.json").exists())
        self.assertEqual(self.account()["balance"],10000)
        self.assertEqual(self.send.call_count,1)

    @unittest.skipUnless(film_language.pycld2, "production language detector")
    def test_language_survives_editor_labels_and_multilingual_dialogue(self):
        self.body["idea"]="A lonely lighthouse keeper finds a message in a bottle."
        result=dict(script="旁白：A small glass bottle washed up on the beach.\n船长：你好！\n静默：2秒",background="")
        self.send.side_effect=[Stream(json.dumps(result),"stop",1)]
        key=str(uuid.uuid4())
        code,receipt=self.request(key,"customer/draft")
        self.assertEqual((code,receipt["language"]),(200,"en"))
        self.body=dict(**result,images=[],characters=[],draftId=key,
                       ratio="9:16",style="彩色手绘火柴人",seconds=20)
        movie=str(uuid.uuid4())
        with patch.object(local.POOL,"submit"), patch("batch.os.chown"):
            self.assertEqual(self.request(movie,"customer/film")[0],202)
        script=self.owner/movie/"script.json"
        self.assertEqual(ledger.read(script)["language"],"en")
        brief=studio_begin.initial(script)[0]["content"]
        self.assertIn("Film language: en.",brief)
        self.assertIn("en-us",brief)
        self.assertIn("船长：你好！",brief)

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

    def test_chosen_duration_keeps_visual_beats_and_ending_on_recovery(self):
        idea = "A small robot protects the last flower. The street blooms. No dialogue or narration."
        self.body.update(idea=idea, targetSeconds=30)
        result = dict(script="画面：A small robot watches the entire street bloom.", background="A gray street.")
        self.send.side_effect = [Stream('{"script":', "stop", 0), Stream(json.dumps(result), "stop", 0)]
        status, draft = self.request(str(uuid.uuid4()), "commerce/30/draft")
        self.assertEqual((status, draft["draftPoints"], self.send.call_count), (200, 30, 2))
        for call in self.send.call_args_list:
            prompt = json.loads(call.args[0].data)["messages"][0]["content"]
            self.assertIn(idea, prompt)
            self.assertIn("27 至 30 秒", prompt)
            self.assertIn("约 8 行", prompt)
            self.assertIn("不添加旁白或对白", prompt)
            self.assertIn("完整结局", prompt)
            self.assertIn("空白画面", prompt)
            self.assertNotIn("无需写满", prompt)

    def test_chosen_duration_revision_keeps_brief_without_word_budget_for_silent_action(self):
        body = dict(script="动作：机器人为花挡雨。", background="街道", roles=[], roleInstructions="",
                    targetSeconds=31, fitToTarget=True, silent=True, idea="守护最后一朵花，结尾整条街道开满鲜花。")
        for mode, estimate in (("shorten", 55), ("expand", 15)):
            for recovery in (False, True):
                with self.subTest(mode=mode, recovery=recovery):
                    ask = unittest.mock.Mock(return_value=json.dumps(dict(script="画面：整条街开满鲜花。")))
                    runner.draft(ask, dict(body, revision=mode, estimateSeconds=estimate),
                                 limit=1000, inline=recovery, recovery=recovery)
                    prompt = ask.call_args.args[1]
                    self.assertIn(body["idea"], prompt)
                    self.assertIn("28 至 31 秒", prompt)
                    self.assertIn("本稿无对白、无旁白", prompt)
                    self.assertNotIn("新稿 script 含标签", prompt)

    def test_auto_and_legacy_shorten_keep_their_timing_instructions(self):
        ask = unittest.mock.Mock(return_value=json.dumps(dict(script="动作：花开了。", background="")))
        runner.draft(ask, dict(self.body, targetSeconds=None), limit=1000)
        self.assertIn("按内容自然规划 10 至 180 秒", ask.call_args.args[1])
        self.assertIn("无需写满", ask.call_args.args[1])
        runner.draft(ask, dict(self.body, script="动作：花开了。", background="", revision="shorten",
                               targetSeconds=180, estimateSeconds=220, silent=True), limit=1000)
        self.assertIn("新稿 script 含标签", ask.call_args.args[1])
        self.assertNotIn("162 至 180 秒", ask.call_args.args[1])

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

    def test_revision_cast_follows_rewritten_script_even_on_recovery(self):
        for mode, estimate, target in (("shorten", 120, 90), ("expand", 90, 120)):
            body = dict(script="画面：Alice 与 Bob 走过银行。\n动作：@classic 向柜员挥手。",
                        background="柜员在银行工作。", roles=["Alice", "Bob", "柜员"],
                        roleInstructions="", revision=mode, estimateSeconds=estimate, targetSeconds=target)
            for recovery in (False, True):
                with self.subTest(mode=mode, recovery=recovery):
                    ask = unittest.mock.Mock(return_value=json.dumps(dict(script="画面：@classic 推开门。")))
                    runner.draft(ask, body, limit=1000, inline=recovery or target>=120, recovery=recovery)
                    prompt = ask.call_args.args[1]
                    self.assertIn('"原角色名参考":["Alice","Bob","柜员"]', prompt)
                    self.assertIn("保留所有明确的 @角色引用", prompt)
                    self.assertIn("只列出改写后正文中说话或出场的人物", prompt)
                    self.assertIn("同一人的别名、代词和说话人标签归入同一组", prompt)
                    self.assertNotIn("保留指定角色", prompt)
                    self.assertNotIn("保留原有说话人", prompt)

    def test_revision_prompt_targets_requested_length(self):
        self.body.pop("idea")
        self.body.update(script="旁白：雨快停了。", background="清晨", roles=["Alex"], roleInstructions="",
                         revision="shorten", estimateSeconds=184, targetSeconds=180)
        result=Stream(json.dumps(dict(script="旁白：雨停了。",background="")),"stop",0)
        self.send.side_effect=[result]
        self.assertEqual(self.request(str(uuid.uuid4()),"customer/draft")[0],200)
        prompt=json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
        self.assertIn("把当前自然表演约 184 秒的剧本精简到约 180 秒",prompt)
        self.assertIn("成稿必须短于当前稿，并控制在 180 秒以内",prompt)

    def test_requested_length_is_a_generation_ceiling_and_revision_anchor(self):
        self.body.update(idea="Tell a story about messages from tomorrow.", targetSeconds=180, roleInstructions="")
        short=Stream(json.dumps(dict(script="旁白：A message arrived.",background="")),"stop",0)
        self.send.side_effect=[short]
        self.assertEqual(self.request(str(uuid.uuid4()),"commerce/30/draft")[0],200)
        prompt=json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
        self.assertIn("成稿预计时长必须控制在 180 秒以内",prompt)

        script="旁白："+("The clock keeps moving. "*240)
        self.body=dict(script=script,background="",roles=["Lucy"],roleInstructions="",
                       revision="shorten",estimateSeconds=422,targetSeconds=180)
        fitted=Stream(json.dumps(dict(script="旁白：The clock stopped.",background="")),"stop",0)
        self.send.side_effect=[fitted]
        self.assertEqual(self.request(str(uuid.uuid4()),"commerce/0/draft")[0],200)
        prompt=json.loads(self.send.call_args.args[0].data)["messages"][0]["content"]
        budget=int(len(script)*180/422)
        self.assertIn(f"新稿 script 含标签、标点和空格最多 {budget} 个字符",prompt)

    def test_invalid_revision_stops_before_request(self):
        for bad in (dict(script=" "),dict(script="x"*8001),dict(background="x"*1201),dict(revision="other"),
                    dict(estimateSeconds=None),dict(targetSeconds=30),dict(targetSeconds=40),dict(targetSeconds=None)):
            self.body.update(script="text",background="",revision="shorten",estimateSeconds=30,targetSeconds=20)
            self.body.update(bad)
            self.assertEqual(self.request(str(uuid.uuid4()))[0],400)
        self.send.assert_not_called()

    def test_failed_receipt_replay_then_explicit_retry(self):
        key, retry = str(uuid.uuid4()), str(uuid.uuid4())
        script = json.dumps(dict(script="ok", background=""))
        self.send.side_effect = [Stream(),Stream(),Stream(script,"stop",12)]
        status, response = self.request(key)
        self.assertEqual(status,422)
        self.assertEqual(json.loads(self.send.call_args.args[0].data)["max_tokens"],32768)
        record = response["failedDraft"]
        self.assertEqual((record["reason"],record["billing"]),("reasoning","pending"))
        self.assertGreaterEqual(record["seconds"],0)
        self.assertEqual(self.request(key),(status,response))
        folder = self.owner/key
        (folder/"draft-failure.json").unlink()  # Emulate a legacy single-call receipt.
        call = ledger.read(folder/"calls/r1-writer.json")
        (folder/"calls/r1-writer.json").unlink()
        call.pop("managed")
        runner.save(folder/"calls/writer.json",call)
        (folder/"charges").mkdir()
        runner.save(folder/"charges/writer.json", dict(state="settled",cny=.02935,request_id="fake"))
        jobs = self.request("-","jobs")[1]
        self.assertEqual(jobs["jobs"],[])
        self.assertEqual(jobs["failedDrafts"],[dict(record,billing="settled",cny=.02935)])
        self.assertEqual(self.send.call_count,2)
        self.assertEqual(self.request(retry)[1]["script"],"ok")
        self.assertEqual(self.request(retry)[1]["script"],"ok")
        self.assertEqual(self.send.call_count,3)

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
