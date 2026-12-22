"""Run via bash run.sh. The real SDK is the client, the model is scripted."""
import asyncio
import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.client import HTTPConnection
import importlib.metadata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
import zlib

if {name for _,name in socket.if_nameindex()} != {'lo'}:
    raise SystemExit('Requires private loopback. Use bash run.sh')

from bridge import Bridge, HELIUM, Ledger, Paused, canonical, digest, units, workshop


def fixture(offset=None):
    """Synthetic test pattern. The foreground moves with the saved project."""
    def chunk(kind, data):
        return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
    width, height = 96, 64
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            fg = offset is not None and offset <= x < offset+19 and 15 <= y < 45
            rows.extend((250,20,55) if fg else (x*2,50+y,180))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR',struct.pack('>2I5B',width,height,8,2,0,0,0))
            + chunk(b'IDAT',zlib.compress(rows)) + chunk(b'IEND',b''))


def images(payload):
    return [base64.b64decode(part['image_url']['url'].split(',',1)[1],validate=True)
            for m in payload['messages'] if isinstance(m.get('content'),list)
            for part in m['content'] if part['type']=='image_url']


async def client(port, root, resume, combined=False):
    import google.antigravity as ag
    work = root / 'work'
    project = work / 'scene.json'
    cid = root / 'session.txt'

    def save_scene(offset: int) -> str:
        """Save the foreground position in this project."""
        project.write_bytes(canonical(dict(offset=offset)))
        return 'scene saved'

    def preview():
        """Render a preview of the saved project for inspection."""
        image = fixture(json.loads(project.read_bytes())['offset'])
        key = digest(image)
        (root/'media'/(key+'.png')).write_bytes(image)
        return ['preview-sha256='+key, ag.Image(data=image,mime_type='image/png')]

    def run_and_preview(command: str, path: str) -> str:
        """Simulate the combined render and inspection tool without executing commands."""
        assert path == 'scene.png'
        log = save_scene(int(command))
        return preview()[0]+'\nexit 0\n'+log

    options = {}
    if resume:
        options.update(conversation_id=cid.read_text(),
                       session_continuation_mode=ag.types.SessionContinuationMode.RESUME)
    cfg = ag.LocalOpenAIAgentConfig(
        base_url=f'http://127.0.0.1:{port}/v1',model=HELIUM,
        save_dir=str(root/'sessions'),workspaces=[str(work)],app_data_dir=str(root/'app'),
        capabilities=ag.CapabilitiesConfig(enabled_tools=[],enable_subagents=False),
        tools=[save_scene,preview]+([run_and_preview] if combined else []), retry_config=ag.RetryConfig(
            api_retry=ag.ModelAPIRetryConfig(max_retries=0),
            model_output_retry=ag.ModelOutputRetryConfig(max_retries=0)),**options)
    async with ag.Agent(cfg) as agent:
        prompt = ('Continue this project.' if resume else
                  ['Project '+(root/'project-id').read_text(),ag.Image(data=fixture(),mime_type='image/png')])
        reply = await agent.chat(prompt)
        answer = await reply.text()
        if not agent.conversation_id or answer.strip() != ('RESUMED' if resume else 'CHECKED'):
            raise RuntimeError('unexpected agent result: '+answer[:120])
        if resume and cid.read_text()!=agent.conversation_id:
            raise RuntimeError('SDK created a new conversation')
        cid.write_text(agent.conversation_id)


@contextmanager
def server(handler,**state):
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as srv:
        vars(srv).update(state)
        thread = threading.Thread(target=srv.serve_forever,args=(.05,),daemon=True)
        thread.start()
        try:
            yield srv
        finally:
            srv.shutdown()
            thread.join()


class MockProvider(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_POST(self):
        srv = self.server
        if self.path!='/v1/chat/completions' or self.headers.get('Authorization')!='Bearer offline-fixture':
            return self.send_error(401)
        payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        srv.received.append(payload)
        n = len(srv.received)
        rid = 'offline-'+secrets.token_hex(8)
        srv.last_id = rid
        if srv.mode!='missing':
            srv.bills[rid] = units(.035)
        if srv.mode=='busy':
            return self.send_error(503)
        self.send_response(200)
        self.send_header('Content-Type','text/event-stream')
        self.send_header('X-Request-Id',rid)
        self.end_headers()

        def emit(delta, finish=None):
            item=dict(id='chatcmpl-'+rid,object='chat.completion.chunk',created=11111,
                      model=HELIUM,choices=[dict(index=0,delta=delta,finish_reason=finish)])
            self.wfile.write(b'data: '+canonical(item)+b'\n\n')
            self.wfile.flush()

        emit({'role':'assistant'})
        if srv.mode=='cut':
            return
        if (srv.mode in ('agent','cut_after_tool') and n in (1,2)) or (srv.mode=='combined' and n==1):
            name, args = ('save_scene',dict(offset=srv.offset)) if n==1 else ('preview',{})
            if srv.mode=='combined':
                name,args = 'run_and_preview',dict(command=str(srv.offset),path='scene.png')
            if payload.get('tool_choice')=='none':
                return
            call = dict(index=0,id=f'call_{n}',type='function',function=dict(name=name,arguments='{'))
            emit(dict(tool_calls=[call]))
            emit(dict(tool_calls=[dict(index=0,function=dict(arguments=json.dumps(args)[1:]))]))
            emit({},'tool_calls')
            if srv.mode=='cut_after_tool':
                return
        else:
            emit(dict(content='CHECKED' if n<=3 else 'RESUMED'))
            emit({},'stop')
        self.wfile.write(b'data: [DONE]\n\n')


class OfflineTest(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.root = Path(tmp)
        for sub in ('media','work','sessions','app'):
            (self.root/sub).mkdir()
        self.project = secrets.token_hex(8)
        (self.root/'project-id').write_text(self.project)
        self.db = self.root/'cost.sqlite'
        self.up = self.enterContext(server(MockProvider,received=[],bills={},mode='agent',
                                           offset=secrets.randbelow(60)+2))
        self.proxy = self.enterContext(server(Bridge,provider_port=self.up.server_port,raw=[],
            ledger=Ledger(self.db,60),media=self.root/'media',bills=self.up.bills))

    def chat(self,resume=False,expect_failure=False):
        proc = subprocess.run([sys.executable,'-B',str(Path(__file__).resolve()),'client',
                               str(self.proxy.server_port),str(self.root),str(int(resume)),str(int(self.up.mode=='combined'))],
                              env=dict(os.environ,HOME=str(self.root)),cwd=self.root/'work',
                              capture_output=True,text=True,timeout=30)
        if expect_failure:
            self.assertNotEqual(proc.returncode,0)
        elif proc.returncode:
            self.fail(proc.stderr[-1100:]+' '+proc.stdout[-180:])

    def test_agent(self):
        self.chat()
        self.assertEqual(len(self.up.received),3)
        start,read,review = self.up.received
        self.assertEqual(start['model'],HELIUM)
        self.assertEqual(start['max_tokens'],workshop.OUTPUT)
        self.assertNotIn('max_completion_tokens',start)
        self.assertEqual({t['function']['name'] for t in start['tools']},{'save_scene','preview'})
        self.assertIn('scene saved',str(read['messages']))
        self.assertIn(self.project,str(review['messages']))
        self.assertEqual(images(start),[fixture()])
        expected = fixture(self.up.offset)
        self.assertNotEqual(expected,fixture())
        self.assertEqual(images(review)[-1],expected)
        self.assertEqual(images(review).count(expected),1)
        self.assertEqual(json.loads((self.root/'work/scene.json').read_bytes()),{'offset':self.up.offset})
        print('sdk',importlib.metadata.version('google-antigravity'),'raw tool_choice',
              self.proxy.raw[0].get('tool_choice'),'native preview',expected in images(self.proxy.raw[2]),
              'forwarded preview SHA-256',digest(expected)[:12],flush=True)
        self.proxy.ledger = Ledger(self.db,60)
        self.chat(resume=True)
        self.assertEqual(len(self.up.received),4)
        resumed = str(self.up.received[-1]['messages'])
        for value in (self.project,'scene saved','CHECKED','Continue this project.'):
            self.assertIn(value,resumed)
        self.assertEqual(self.proxy.ledger.totals(),(4,units(.14),4))

    def post(self,text='first',messages=None):
        body = dict(model=HELIUM,stream=True,messages=messages or [dict(role='user',content=text)])
        conn = HTTPConnection('127.0.0.1',self.proxy.server_port,timeout=5)
        try:
            conn.request('POST','/v1/chat/completions',canonical(body))
            reply = conn.getresponse()
            return reply.status,reply.read()
        finally:
            conn.close()

    def test_budget_shared_by_script_images_and_model(self):
        for seconds in (30,60,120):
            plan = Ledger(self.root/f'{seconds}.sqlite',seconds).plan
            self.assertEqual((plan['target'],plan['limit']),(seconds*3/100,seconds*5/100))
        self.assertEqual(Ledger(self.root/'qc.sqlite',60,True).plan['production'],2.25)
        ledger = self.proxy.ledger
        for step,price in [('previous',2.92),('image',.02)]:
            ledger.claim(step,units(price))
            ledger.record(step,step,b'ok')
            ledger.reconcile({step:units(price)})
        self.proxy.ledger = Ledger(self.db,60)
        self.assertEqual(self.post()[0],409)
        self.assertEqual(self.up.received,[])
        with self.assertRaises(Paused):
            Ledger(self.db,120)
        ledger.claim('last',units(.06))
        self.assertEqual(ledger.totals(),(3,units(3),2))

    def test_duplicate_after_restart_replays_saved_output(self):
        self.up.mode='normal'
        ok = self.post()
        self.assertIn(b'[DONE]',ok[1])
        self.proxy.ledger = Ledger(self.db,60)
        self.assertEqual(self.post(),ok)
        self.assertEqual(len(self.up.received),1)
        self.assertEqual(self.proxy.ledger.totals(),(1,units(.035),1))

    def test_parallel_duplicate_only_one_upstream(self):
        self.up.mode='normal'
        with ThreadPoolExecutor(4) as pool:
            replies=list(pool.map(lambda _: self.post()[0],range(4)))
        self.assertIn(200,replies)
        self.assertTrue(set(replies)<={200,409})
        self.assertEqual(len(self.up.received),1)

    def test_missing_bill_reconciles_without_resending(self):
        self.up.mode='missing'
        self.assertNotIn(b'[DONE]',self.post()[1])
        self.proxy.ledger = Ledger(self.db,60)
        self.assertEqual(self.post()[0],409)
        self.assertEqual(self.post('next')[0],409)
        self.up.bills[self.up.last_id]=units(.025)
        self.assertIn(b'[DONE]',self.post()[1])
        self.assertEqual(len(self.up.received),1)
        self.assertEqual(self.proxy.ledger.totals(),(1,units(.025),1))

    def test_cut_stream_stays_paused(self):
        self.up.mode='cut'
        self.assertNotIn(b'[DONE]',self.post()[1])
        self.proxy.ledger = Ledger(self.db,60)
        self.assertEqual(self.post()[0],409)
        self.assertEqual(self.post('different')[0],409)
        self.assertEqual(len(self.up.received),1)
        self.assertEqual(self.proxy.ledger.totals()[2],0)

    def test_real_sdk_does_not_retry_503(self):
        self.up.mode='busy'
        self.chat(expect_failure=True)
        self.assertEqual(len(self.proxy.raw),1)
        self.assertEqual(len(self.up.received),1)
        self.assertEqual(self.post()[0],409)

    def test_cut_after_tool_does_not_modify_project(self):
        self.up.mode='cut_after_tool'
        self.chat(expect_failure=True)
        self.assertEqual(len(self.up.received),1)
        self.assertFalse((self.root/'work/scene.json').exists())
        self.proxy.ledger = Ledger(self.db,60)
        self.assertEqual(self.post()[0],409)

    def test_stale_preview_blocks_before_billing(self):
        key = digest(fixture(4))
        msg = [dict(role='tool',name='preview',content='preview-sha256='+key,tool_call_id='t1')]
        self.assertEqual(self.post(messages=msg)[0],409)
        (self.root/'media'/(key+'.png')).write_bytes(fixture())
        self.assertEqual(self.post(messages=msg)[0],409)
        self.assertEqual(self.up.received,[])
        self.assertEqual(self.proxy.ledger.totals(),(0,0,0))

    def test_combined_preview(self):
        self.up.mode='combined'
        self.chat()
        self.assertEqual(len(self.up.received),2)
        start,review = self.up.received
        self.assertIn('run_and_preview',{t['function']['name'] for t in start['tools']})
        self.assertIn('scene saved',str(review['messages']))
        expected=fixture(self.up.offset)
        self.assertEqual(images(review)[-1],expected)
        self.assertEqual(images(review).count(expected),1)

    def test_preview_batch_on_resume(self):
        self.up.mode='normal'
        rows=[]
        for n,name in enumerate(('run_and_preview','preview')):
            key=digest(fixture(n))
            (self.root/'media'/(key+'.png')).write_bytes(fixture(n))
            rows.append(dict(role='tool',name=name,content='preview-sha256='+key,tool_call_id=str(n)))
        rows.append(dict(role='user',content='resume'))
        self.assertEqual(self.post(messages=rows)[0],200)
        self.assertEqual(images(self.up.received[-1]),[fixture(0),fixture(1)])
        (self.root/'media'/(key+'.png')).unlink()
        self.assertEqual(self.post(messages=rows)[0],409)
        self.assertEqual(len(self.up.received),1)

    def test_failed_render_does_not_reuse_preview(self):
        self.up.mode='normal'
        key=digest(fixture(1))
        (self.root/'media'/(key+'.png')).write_bytes(fixture(1))
        row=dict(role='tool',name='run_and_preview',tool_call_id='c',
                 content='Cannot open preview: command failed\nexit 1\npreview-sha256='+key)
        self.assertEqual(self.post(messages=[row])[0],200)
        self.assertFalse(images(self.up.received[-1]))


if __name__=='__main__':
    if sys.argv[1:2]==['client']:
        asyncio.run(asyncio.wait_for(client(int(sys.argv[2]),Path(sys.argv[3]),bool(int(sys.argv[4])),bool(int(sys.argv[5]))),22))
    else:
        unittest.main(verbosity=2)
