"""Offline regression tests. No provider or user data."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import json
import base64
import io
from threading import Barrier
from unittest.mock import patch

import runner
import checkpoints
import local
import ledger
import production


def sample():
    return {"script":"旁白：窗外下起了雨。","background":"","characters":[],"images":[],
            "style":"彩色手绘火柴人","ratio":"9:16","seconds":10}


class Case(unittest.TestCase):
    def setUp(self):
        self.dir=TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.folder=Path(self.dir.name)
        self.states=[]
        self.calls=[]

    def record(self,stage,**fields):
        self.states.append((stage,fields))

    def previous(self,body):
        runner.prepare(self.folder,body)
        snapshot=json.loads((self.folder/"script.json").read_text())
        production.plan(snapshot)
        runner.save(self.folder/"script.json",snapshot)

    def ask(self,name,prompt,*args):
        self.calls.append(name)
        if name=="film":
            return """<<<main.py>>>
files=['render.cjs','movie.mp4','timeline.json']
<<<render.cjs>>>
const cmd='ffmpeg';
<<<END>>>"""
        if name=="director":
            return "A compact blueprint"
        if name=="soundtrack":
            return "files=['render.cjs','movie.mp4','timeline.json']"
        if name=="drawing":
            self.assertIn("files=['render.cjs'",prompt)
            return "function paint(){}"
        if name=="finale":
            self.assertIn("function paint(){}",prompt)
            self.assertIn("files=['render.cjs'",prompt)
            return "const cmd='ffmpeg'; paint()"
        if name=="world":
            return "module.exports={world(ctx){ctx.fillStyle='#357';ctx.fillRect(0,0,1400,1400)}}"
        if name=="props":
            return "module.exports={prop(){}}"
        if name=="score":
            return """VOICES={'旁白':'zm_yunxi'}
SPEED={}
def compose(tl,m):
    m.note(0,60,3)
    m.noise(1,.2,300,2000)
"""
        if name.startswith("cast"):
            return "module.exports={drawActor(ctx,id,p,t,rig){rig.oval(0,-60,10,10,'white','black',1);rig.path('M0 -50L0 -20',null,'black',2);rig.joint([0,0],[5,5],4,4)}}"
        if name=="performance":
            return "module.exports={drawFrame(ctx,t,tl,api){api.world('room');api.actor(0,{});api.prop('item',{})}}"
        if name=="decision":
            return '{"jobs":[{"file":"props.cjs","task":"test"}]}'
        if name=="edit_props.cjs":
            return "@@ 1 1\nmodule.exports={revised:true}\n@@END"
        if name=="audio":
            return 'outputs=["movie.mp4","timeline.json","render.cjs"]'
        if name=="render":
            return "require('./performance.cjs').drawFrame(); // ffmpeg"
        return "module.exports={drawFrame(){}}"

    def test_off_by_default(self):
        with patch.object(runner,"render"), patch.object(runner,"inspect_once") as inspect:
            runner.make_film(self.folder,self.ask,sample(),self.record)
            inspect.assert_not_called()
        self.assertEqual(self.calls,["soundtrack","drawing","finale"])
        self.assertFalse((self.folder/"stage.cjs").exists())
        self.assertIn("files=", (self.folder/"main.py").read_text())
        with patch.object(runner,"render"):
            runner.make_film(self.folder,self.ask,sample(),self.record)
        self.assertEqual(self.calls,["soundtrack","drawing","finale"])
        self.assertEqual(self.states[-1][1],{"movie":True})

    def test_on_once(self):
        self.previous(sample())
        (self.folder/"timeline.json").write_text("{}")
        with patch.object(runner,"render") as render, patch.object(runner.subprocess,"run") as ff:
            ff.return_value.returncode=0
            for i in range(2):
                (self.folder/f"grid{i}.jpg").touch()
            runner.make_film(self.folder,self.ask,dict(sample(),inspect=True),self.record)
        self.assertEqual(self.calls.count("decision"),1)
        self.assertEqual(render.call_count,2)
        self.assertEqual((self.folder/"props.cjs").read_text().strip(),"module.exports={prop(){}}")
        self.assertEqual((self.folder/"revised/props.cjs").read_text().strip(),"module.exports={revised:true}")
        self.assertTrue(self.states[-1][1]["inspected"])

    def test_whole_portraits_and_review(self):
        body=dict(sample(),inspect=True,images=[dict(id="profile",data=base64.b64encode(b"\x89PNG\r\n\x1a\n").decode())])
        (self.folder/"timeline.json").write_text("{}")
        def reply(key,text,limit,images=()):
            if key=="drawing":
                self.assertEqual([x.name for x in images],["ref-00.png"])
            if key=="decision":
                return '{"jobs":[{"file":"render.cjs","task":"test"}]}'
            if key=="edit_render.cjs":
                return "@@ 1 1\nfunction paint(){} // updated\n@@END"
            return self.ask(key,text,limit,images)
        with patch.object(runner,"render") as render, patch.object(runner.subprocess,"run") as ff:
            ff.return_value.returncode=0
            for name in ("grid0.jpg","grid1.jpg","ref-00.jpg"):
                (self.folder/name).touch()
            runner.make_film(self.folder,reply,body,self.record)
        self.assertEqual(render.call_count,2)
        self.assertTrue(self.states[-1][1]["inspected"])
        self.assertEqual((self.folder/"main.py").read_bytes(),(self.folder/"revised/main.py").read_bytes())

    def test_whole_partial(self):
        runner.prepare(self.folder,sample())
        snap=json.loads((self.folder/"script.json").read_text())
        runner.save(self.folder/"script.json",dict(snap,pipeline=3))
        for name in ("calls","streams"):
            (self.folder/name).mkdir()
        runner.save(self.folder/"calls/film.json",dict(label="film",mode="full",started=1))
        prefix,tail=self.ask("film","").split("ffmpeg")
        (self.folder/"streams/film.txt").write_text(prefix)
        def complete(key,prompt,*args):
            self.assertEqual(key,"film")
            self.assertTrue(prompt.endswith(prefix))
            return "ffmpeg"+tail
        with patch.object(runner,"render"):
            runner.make_film(self.folder,complete,sample(),self.record)
        self.assertEqual((self.folder/"render.cjs").read_text().strip(),"const cmd='ffmpeg';")

    def test_one_fenced_program_with_prose(self):
        code = "const fn = () => 42;\n"
        block = "~~~js\n"+code+"~~~"
        self.assertEqual(checkpoints.clean("说明：\n"+block+"\n结束"),code)
        self.assertNotEqual(checkpoints.clean("说明：\n"+block+"\n"+block),code)

    def test_legacy_empty_and_short_resume(self):
        runner.prepare(self.folder,sample())
        snap=json.loads((self.folder/"script.json").read_text())
        runner.save(self.folder/"script.json",dict(snap,pipeline=3))
        for name in ("calls","streams"):
            (self.folder/name).mkdir()
        runner.save(self.folder/"calls/film.json",dict(label="film",started=1))
        (self.folder/"streams/film.txt").touch()
        def interrupt(key,*args):
            if key=="drawing":
                raise ConnectionResetError()
            return self.ask(key,*args)
        with patch.object(runner,"render") as render:
            with self.assertRaises(checkpoints.ModuleError):
                runner.make_film(self.folder,interrupt,sample(),self.record)
            render.assert_not_called()
            self.assertEqual(self.calls,["soundtrack"])
            runner.make_film(self.folder,self.ask,sample(),self.record)
        self.assertEqual(self.calls,["soundtrack","drawing","finale"])

    def read_reply(self,raw,mime="text/event-stream"):
        stream=io.BytesIO(raw.encode())
        stream.headers={"content-type":mime}
        self.info={"started":1}
        self.partial=io.StringIO()
        return runner.Opus.read_stream(stream,self.info,self.partial)

    def test_sse_text_blocks_and_done(self):
        raw=': keep-alive\n  data: {"choices":[{"delta":{"content":"甲"}}]}\n\n'
        raw+='data: {"choices":[\ndata: {"delta":{"content":[{"type":"text","text":"乙"}]},"finish_reason":"stop"}]}\n\n'
        raw+='data: {"usage":{"completion_tokens":123}}\ndata: [DONE]\ndata: invalid\n'
        self.assertEqual(self.read_reply(raw),"甲乙")
        self.assertEqual(self.info["usage"]["completion_tokens"],123)
        self.assertTrue(self.info["done"])
        self.assertEqual(self.info["heartbeats"],1)
        self.assertEqual(self.info["events"],3)
        self.assertEqual(self.read_reply('{"choices":[{"message":{"content":"甲"},"finish_reason":"stop"}]}',"application/json"),"甲")

    def test_sse_native_text(self):
        raw='event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"text":"甲","type":"text_delta"}}\n\n'
        raw+='data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n'
        self.assertEqual(self.read_reply(raw),"甲")

    def test_usage_without_text_does_not_trigger_paid_retry(self):
        class Stream(io.BytesIO):
            headers={"content-type":"text/event-stream"}
        fake=Stream(b'data: {"choices":[{"delta":{"reasoning_content":"omit"}}]}\n'
                    b'data: {"usage":{"completion_tokens":900}}\ndata: [DONE]\n')
        with patch.object(runner.urllib.request,"build_opener") as net:
            net.return_value.open.return_value=fake
            with self.assertRaises(checkpoints.ModuleError):
                runner.make_film(self.folder,runner.Opus("dummy",self.folder),sample(),self.record)
        net.return_value.open.assert_called_once()
        req=net.return_value.open.call_args.args[0]
        self.assertEqual(req.get_header("User-agent"),"StickmanPilot/1.0")
        self.assertIsInstance(json.loads(req.data)["messages"][0]["content"],str)
        receipt=(self.folder/"calls/soundtrack.json").read_text()
        self.assertNotIn("omit",receipt)
        self.assertEqual(json.loads(receipt)["issue"],"empty_content")
        self.assertEqual((self.folder/"streams/soundtrack.txt").read_text(),"")
        self.assertFalse((self.folder/"main.py").exists())

    def test_keep_original_on_failure(self):
        with patch.object(runner,"render") as render, patch.object(runner,"inspect_once",side_effect=ValueError):
            runner.make_film(self.folder,self.ask,dict(sample(),inspect=True),self.record)
        self.assertEqual(render.call_count,1)
        self.assertTrue(self.states[-1][1]["movie"])
        self.assertIn("warning",self.states[-1][1])

    def test_bad_inspect_values(self):
        for v in [1,None,"false","true"]:
            self.assertRaises(ValueError,local.validate,dict(sample(),inspect=v))

    def test_preserve_stream_and_continue(self):
        class Stream:
            headers={"content-type":"text/event-stream","x-oneapi-request-id":"test"}
            def __enter__(self): return self
            def __exit__(self,*args): pass
            def __iter__(self):
                yield b'data: {"choices":[{"delta":{"content":"module.exports={x:"}}]}\n'
                raise ConnectionResetError()
        op=runner.Opus("dummy",self.folder)
        with patch.object(runner.urllib.request,"build_opener") as client:
            client.return_value.open.return_value=Stream()
            with self.assertRaises(checkpoints.ModuleError):
                checkpoints.build_source(self.folder,op,"world","world.cjs","",100,[])
            self.assertEqual(checkpoints.prior(self.folder,"world"),"module.exports={x:")
            def finish(self):
                yield b'data: {"choices":[{"delta":{"content":"1}"}}]}\n'
                yield b'data: [DONE]\n'
            Stream.__iter__=finish
            checkpoints.build_source(self.folder,runner.Opus("dummy",self.folder,1),"world","world.cjs","",100,[])
        self.assertEqual((self.folder/"world.cjs").read_text().strip(),"module.exports={x:1}")
        self.assertEqual(len(list(self.folder.glob("calls/*.json"))),2)
        self.assertTrue(checkpoints.valid("world.cjs",checkpoints.prior(self.folder,"world")))
        self.assertFalse(checkpoints.valid("cast.cjs","function f(){}"))

    def test_skip_successful_modules(self):
        self.previous(sample())
        with patch.object(runner,"render"):
            runner.make_film(self.folder,self.ask,sample(),self.record)
            for name in ("director.txt","performance.cjs","world.cjs"):
                (self.folder/name).unlink()
            self.calls.clear()
            runner.make_film(self.folder,self.ask,sample(),self.record)
            self.assertCountEqual(self.calls,["world","performance"])
            self.calls.clear()
            runner.make_film(self.folder,self.ask,sample(),self.record)
            self.assertEqual(self.calls,[])

    def test_actor_isolation_parallelism_and_resume(self):
        body=dict(sample(),script="旁白：路人@长发走过。\n甲：回来！\n乙：再见。")
        body["characters"]=[
            dict(name="甲",portrait="short",mentions=[dict(line=1,column=6,word="@长发",portrait="long")]),
            dict(name="乙",portrait="b",mentions=[])]
        body["images"]=[dict(id=i,data=base64.b64encode(b"\x89PNG\r\n\x1a\n").decode())
                        for i in ("short","long","b")]
        ready=Barrier(6,timeout=5)
        self.previous(body)
        received={}
        def ask(name,prompt,limit,images):
            received[name]=[p.name for p in images]
            if name!="director":
                ready.wait()
            return "module.exports={wrong(){}}" if name=="cast1" else self.ask(name,prompt)
        with patch.object(runner,"render"):
            with self.assertRaises(checkpoints.ModuleError) as error:
                runner.make_film(self.folder,ask,body,self.record)
            self.assertEqual(error.exception.modules,["cast1"])
            self.assertEqual(received["cast0"],["ref-00.png","ref-01.png"])
            self.assertEqual(received["cast1"],["ref-02.png"])
            self.assertFalse(received["performance"])
            line=json.loads((self.folder/"script.json").read_text())["lines"][0]
            self.assertEqual(line["text"],"路人走过。")
            self.assertEqual(line["looks"],{"0":"long"})
            self.calls.clear()
            runner.make_film(self.folder,self.ask,body,self.record)
            self.assertEqual(self.calls,["cast1"])

    def test_pre_upgrade_resume(self):
        legacy=sample()
        legacy.update(portraits={},size=[720,1280])
        runner.save(self.folder/"script.json",legacy)
        with patch.object(runner,"render"):
            runner.make_film(self.folder,self.ask,legacy,self.record)
            self.assertIn("audio",self.calls)
            self.assertIn("render",self.calls)
            self.calls.clear()
            runner.make_film(self.folder,self.ask,legacy,self.record)
            self.assertFalse(self.calls)

    def test_account_resume_guard_and_cost(self):
        ident="11111111-2222-3333-4444-555555555555"
        folder=self.folder/ident
        folder.mkdir()
        runner.prepare(folder,sample())
        runner.save(folder/"status.json",dict(submitted=10,started=12,finished=90))
        body=dict(id=ident,attempt=0)
        with patch.object(local.POOL,"submit") as post:
            local.resume(self.folder,body,"first")
            local.resume(self.folder,body,"first")
            self.assertRaises(ValueError,local.resume,self.folder,body,"second")
            post.assert_called_once()
        for sub in ["calls","charges"]:
            (folder/sub).mkdir()
        for n in (0,1):
            runner.save(folder/"calls"/f"{n}.json",dict(label="world",attempt=n,request_id=str(n)))
            runner.save(folder/"charges"/f"{n}.json",dict(cny=.5,state="settled"))
        job=local.report(folder/"status.json")
        self.assertFalse(job["recoverable"])
        self.assertAlmostEqual(job["elapsed"]-job["extraSeconds"],80)
        self.assertEqual((job["cost"]["extra"],job["cost"]["cny"]),(0.5,1.0))

    def test_report_uses_wall_time_and_final_charges(self):
        film = self.folder / "film"
        for label, amount in [("director", .5), ("cast", .75), ("qc0", .1), ("writer", .05)]:
            job = self.folder / "draft" if label == "writer" else film
            for sub in ("calls","charges"):
                (job/sub).mkdir(parents=True,exist_ok=True)
            runner.save(job/"calls"/(label+".json"),dict(label=label, request_id=label,seconds=30))
            runner.save(job/"charges"/(label+".json"),dict(state="settled",cny=amount))
        runner.save(film/"calls/failed.json",dict(label="failed",request_id="failed",seconds=1))
        status=film/"status.json"
        runner.save(status,dict(submitted=10,started=13,originalReady=57,finished=80,
                                inspect=True,draftId="draft",draftSeconds=6))
        result=local.report(status)
        self.assertEqual([result[k] for k in ("queue","baseSeconds","checkSeconds","elapsed")],[3,44,23,70])
        self.assertEqual(result["cost"]["cny"],1.4)
        self.assertEqual(result["cost"]["pending"],1)
        row=dict(model_name=ledger.MODEL, request_id="failed",quota=800,other=json.dumps({"billing_log_status":"refunded"}))
        with patch.object(ledger,"provider",return_value={"items":[row]}):
            self.assertIsNone(ledger.charge(b"","other",1))
            runner.save(film/"charges/failed.json",ledger.charge(b"","failed",1))
        cost=local.report(status)["cost"]
        self.assertEqual((cost["cny"],cost["pending"],cost["refunded"]),(1.4,0,1))

    @unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"),"requires WSL")
    def test_shared_runtime(self):
        os.environ["PATH"]=str(local.HOME/"c09/venv/bin")+":"+os.environ["PATH"]
        body=dict(sample(),script="旁白：天亮了。\n动作：推门。\n甲：出发吧！")
        self.previous(body)
        try:
            runner.make_film(self.folder,self.ask,body,self.record)
        except Exception:
            if (self.folder/"render.log").exists():
                print((self.folder/"render.log").read_text()[-1200:])
            raise
        tl=json.loads((self.folder/"timeline.json").read_text())
        a,b,c=tl["lines"]
        self.assertFalse(a["mouth"] or b["mouth"])
        self.assertEqual(b["voiceStart"],b["voiceEnd"])
        self.assertGreater(max(c["mouth"]),0)
        self.assertLessEqual(a["voiceEnd"],c["voiceStart"])
        self.assertEqual(c["end"],10)
        self.assertTrue((self.folder/"movie.mp4").exists())

    @unittest.skipUnless(os.getenv("ANIMATION_TEST_SANDBOX"),"requires WSL")
    def test_sandbox(self):
        os.environ["PATH"]=str(local.HOME/"c09/venv/bin")+":"+os.environ["PATH"]
        runner.prepare(self.folder,sample())
        for name in runner.VISUAL:
            (self.folder/name).write_text("module.exports = {}")
        (self.folder/"main.py").write_text("""
import subprocess
from pathlib import Path
assert not Path('/root/.local').exists()
subprocess.run(['node','-e','require("@napi-rs/canvas")'],check=True)
subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=size=144x256:rate=30',
                '-f','lavfi','-i','anullsrc','-t','10','-c:v','libx264','-c:a','aac','movie.mp4'],check=True)
Path("timeline.json").write_text("{}")
""")
        try:
            runner.render(self.folder,10)
        except Exception:
            print((self.folder/"render.log").read_text()[-800:])
            raise
        self.assertTrue((self.folder/"movie.mp4").exists())


if __name__ == "__main__":
    unittest.main()
