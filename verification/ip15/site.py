"""Disconnected website integration. Run with bash run.sh site."""
import base64
import hashlib
import hmac
import io
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

from offline import fixture, images, server
import artwork
import ledger
import local
import sdk_film
import sdk_state
import studio_run
from runner import save
from test_studio import stream
from test_artwork import image_reply


def previews(request):
    return images(dict(messages=request['messages'][:-1]))


class Site(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Pillow loads submodules lazily. Resolve its persistent dependency
        # directory before each temporary HOME is mounted and removed.
        artwork.pillow()

    def setUp(self):
        # Separate HOME and job tree. Mount dependencies only, no website keys or history.
        tmp = Path(self.enterContext(tempfile.TemporaryDirectory()))
        home = tmp/'.local/share/stickman-local-5194'
        home.mkdir(parents=True)
        for name in ('c09','bin','c10','m16','ip11-deps'):
            (home/name).symlink_to(local.HOME/name)
        self.enterContext(patch.dict(os.environ,HOME=str(tmp),PATH=str(home/'c09/venv/bin')+':'+os.environ['PATH']))
        self.enterContext(patch.multiple(local,KEY=b'isolated',STORE=home/'animation-jobs',ENABLED=True,ANTIGRAVITY=True))
        self.enterContext(patch('urllib.request.OpenerDirector.open',side_effect=AssertionError('external access')))
        self.enterContext(patch('studio_api.connect',side_effect=self.connect))
        self.enterContext(patch('artwork.open_request',side_effect=self.image))
        self.enterContext(patch('workshop.make_film',side_effect=AssertionError('legacy fallback')))
        self.srv=self.enterContext(server(local.Handler))
        self.account='offline'
        self.ident=str(uuid.uuid4())
        self.owner=local.STORE/hashlib.sha256(self.account.encode()).hexdigest()
        self.folder=self.owner/self.ident
        self.requests=[]
        self.late=0
        self.cuts=set()
        self.empty=set()
        self.heartbeat=b': ping\n\n'
        self.enterContext(patch('sdk_session.EMPTY_RETRY_DELAY',0))
        self.combined=False
        self.actions={}
        self.call_fee=.03
        self.enterContext(patch('workshop.SETTLEMENT_WAIT',.1))
        self.body=dict(engine='antigravity',model=ledger.HELIUM,script='旁白：测试。\n动作：甲回头。',
                       seconds=10,ratio='9:16',background='离线背景',style='粉笔黑板火柴人',
                       images=[dict(id=str(n),data=base64.b64encode(fixture(n)).decode()) for n in (1,2)],
                       characters=[dict(name='甲',portrait='1',mentions=[dict(line=2,column=4,portrait='2')])],
                       imageTools=True,inspect=False)

    def http(self, path='jobs', body=None):
        raw=b'' if body is None else json.dumps(body).encode()
        ident=self.ident if raw else '-'
        stamp=str(round(time.time()*1000))
        msg='\n'.join(['animation-v1',stamp,self.account,path,ident,'']).encode()+raw
        key=hmac.digest(local.KEY,b'animation-local-v1','sha256').hex().encode()
        headers={'x-owner':self.account,'x-stamp':stamp,'idempotency-key':ident,
                 'x-signature':hmac.digest(key,msg,'sha256').hex()}
        conn=HTTPConnection('127.0.0.1',self.srv.server_port,timeout=15)
        try:
            conn.request('POST' if raw else 'GET','/'+path,raw,headers)
            response=conn.getresponse()
            data=response.read()
            return response.status,data if response.getheader('Content-Type')=='video/mp4' else json.loads(data)
        finally:
            conn.close()

    def bill(self,label,cost):
        save(self.folder/'charges'/(label+'.json'),dict(state='settled',request_id=label,cny=cost))

    def image(self,req):
        if self.combined:
            end=time.monotonic()+4
            while not (self.folder/'work/layout.txt').exists() and time.monotonic()<end:
                time.sleep(.02)
            if not (self.folder/'work/layout.txt').exists():
                raise AssertionError('image request and preparation did not overlap')
        self.bill('image-01',.02)
        return image_reply('image-01')

    def connect(self,req,info):
        self.requests.append(json.loads(req.data))
        n=len(self.requests)
        if self.late!=n:
            self.bill(info['label'],self.call_fee)
        if n in self.empty:
            result=io.BytesIO(self.heartbeat)
            result.headers={'content-type':'text/event-stream','x-request-id':info['label']}
            result.status=200
            return result
        n-=sum(i<n for i in self.empty)
        if n in self.cuts:
            result=stream([dict(content="unfinished")],"length")
            result.headers['x-request-id']=info['label']
            return result
        n-=sum(i<n for i in self.cuts)
        if n==1:
            tool,args='generate_images',dict(prompts=['test'])
            if self.combined:
                tool,args='prepare_assets',dict(prompts=['test','test'],command='echo first > layout.txt')
        if n==2:
            checks=''.join(f'test -s ref-{i:02d}.png; ' for i in range(len(self.body['images'])))
            cmd=('set -e; '+checks+'test -s image-01.png; '
                 'ffmpeg -loglevel error -f lavfi -i testsrc2=size=180x320:rate=24 '
                 '-f lavfi -i sine=frequency=440 -t 10 -c:v libx264 -c:a aac movie.mp4; '
                 'ffmpeg -loglevel error -i movie.mp4 -frames:v 1 out.png')
            tool,args='run_and_preview',dict(command=cmd,path='/work/out.png')
            if self.combined:
                tool='edit_and_preview'
                args.update(source='layout.txt',before='first',after='updated')
        if n in self.actions:
            tool,args=self.actions[n]
        if n<=2 or n in self.actions:
            cmd=dict(index=0,id='c'+str(n),type='function',function=dict(name=tool,arguments=json.dumps(args)))
            result=stream([dict(tool_calls=[cmd])],'tool_calls')
        else:
            result=stream([dict(content='done')],'stop')
        result.headers['x-request-id']=info['label']
        return result

    def finished(self):
        end=time.monotonic()+40
        while time.monotonic()<end:
            status,jobs=self.http()
            self.assertEqual(status,200)
            if jobs['jobs'][0].get('finished'):
                return jobs['jobs'][0]
            time.sleep(.12)
        self.fail("worker timeout")

    def test_disabled_or_wrong_engine(self):
        with patch.object(local,'ANTIGRAVITY',False):
            self.assertFalse(self.http()[1]['antigravity'])
            self.assertEqual(self.http('film',self.body)[0],400)
        with patch.object(local,'ENABLED',False):
            self.assertEqual(self.http('film',self.body)[0],403)
        for change in (dict(engine='unknown'),dict(model=ledger.MODEL,imageTools=False)):
            self.assertEqual(self.http('film',dict(self.body,**change))[0],400)
        self.assertFalse(self.folder.exists())
        self.assertFalse(self.requests)

    def test_legacy_route(self):
        self.body['engine']='classic'
        with patch.object(local.POOL,'submit') as submit:
            self.assertEqual(self.http('film',self.body)[0],202)
            self.assertEqual(submit.call_args.args[-1]['pipeline'],6)
            self.assertEqual(self.http('film',dict(self.body,engine='antigravity'))[0],409)
            self.assertEqual(submit.call_count,1)

    def test_default_route(self):
        for field in ('model','engine'):
            del self.body[field]
        with patch.object(local.POOL,'submit') as submit:
            self.assertEqual(self.http('film',self.body)[0],202)
            status=submit.call_args.args[-1]
            self.assertEqual((status['engine'],status['pipeline'],status['model']),
                             ('antigravity',7,ledger.HELIUM))
            self.assertEqual(self.http('jobs')[1]['defaultEngine'],'antigravity')
            self.ident=str(uuid.uuid4())
            with patch.object(local,'ANTIGRAVITY',False):
                self.assertEqual(self.http('film',self.body)[0],400)
            self.assertEqual(submit.call_count,1)

    def test_empty_after_image_retries_only_current_request(self):
        self.empty={2}
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual(self.requests[1],self.requests[2])
        self.assertEqual(images(self.requests[2]),[fixture(1),fixture(2)])
        self.assertEqual((job['requestCount'],job['imageCount'],job['sdkRetries']),(4,1,1))
        self.assertEqual((job['cost']['cny'],job['cost']['pending']),(.14,0))
        self.assertEqual(job['attempt'],0)
        self.assertFalse((self.folder/'turn-002.issued').exists())
        self.assertEqual(ledger.read(self.folder/'calls/turn-003.json')['retryOf'],'turn-002')
        self.assertEqual(len(list(self.folder.glob('exec-*.json'))),1)

    def test_two_empty_streams_pause_and_keep_assets(self):
        # Leave room for the final response plus the expanded SDK tool schema.
        self.call_fee=.025
        self.empty={2,3}
        self.http('film',self.body)
        job=self.finished()
        self.assertIn('心跳',job['stage'])
        self.assertIn('重试',job['stage'])
        self.assertEqual(job['resumeMode'],'sdk')
        self.assertEqual(job['cost']['cny'],.095)
        self.assertEqual(len(self.requests),3)
        self.assertTrue((self.folder/'work/image-01.png').is_file())
        self.assertEqual(self.http('resume',dict(id=self.ident,attempt=0,engine='antigravity'))[0],202)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual((job['imageCount'],job['sdkRetries'],job['cost']['cny']),(1,1,.145))
        for request in self.requests:
            self.assertEqual(request['messages'][-1],self.requests[0]['messages'][-1])
            self.assertEqual(images(request)[-2:],[fixture(1),fixture(2)])

    def test_resume_can_deliver_before_final_ack(self):
        self.empty={2,3}
        self.http('film',self.body)
        self.assertEqual(self.finished()['cost']['cny'],.11)
        self.call_fee=.05
        self.http('resume',dict(id=self.ident,attempt=0,engine='antigravity'))
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertTrue(job.get('sdkBudgetReached'),job)
        self.assertEqual((job['imageCount'],job['requestCount'],job['cost']['cny']),(1,4,.16))

    def test_heartbeat_waits_for_receipt(self):
        self.empty={1}
        self.late=1
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual((len(self.requests),job['cost']['pending']),(1,1))
        self.assertFalse(job['recoverable'])
        self.assertIn('账单',job['stage'])

    def test_unanswered_turn_resume_holds_cost_and_preserves_views(self):
        from urllib.error import URLError
        import workshop
        self.body['seconds']=20
        self.call_fee=.005
        self.actions[1]=('prepare_assets',dict(prompts=['test'],command='echo saved > saved.txt'))
        self.actions[3]=('shell',dict(command='test -s image-01.png && test -s saved.txt && touch resumed'))
        def lost(req,info):
            if info['label']=='turn-002':
                self.requests.append(json.loads(req.data))
                raise URLError(TimeoutError())
            return self.connect(req,info)
        with patch('studio_api.connect',side_effect=lost):
            self.http('film',self.body)
            job=self.finished()
            self.assertTrue(job['recoverable'],job)
            self.assertEqual(job['requestCount'],2)
            path=self.folder/'calls/turn-002.json'
            info=ledger.read(path)
            self.assertEqual(info['transportError'],'TimeoutError')
            self.assertEqual(info['reservedCny'],job['cost']['modelHold'])
            self.assertAlmostEqual(workshop.settled(self.folder),.025+info['reservedCny'])
            data=dict(id=self.ident,attempt=0,engine='antigravity',reuseOnly=True)
            self.ident=str(uuid.uuid4())
            self.assertEqual(self.http('resume',data)[0],202)
            job=self.finished()
        self.assertTrue((self.folder/'work/resumed').exists(),job)
        self.assertEqual(job['imageCount'],1)
        self.assertEqual(job['requestCount'],4)
        self.assertEqual(images(self.requests[1]),images(self.requests[2]))
        self.assertEqual(len(images(self.requests[2])),3)
        self.assertEqual(job['cost']['missing'],1)
        self.assertAlmostEqual(workshop.settled(self.folder),job['cost']['cny']+info['reservedCny'])
        save(path,dict(info,request_id='turn-002'))
        self.bill('turn-002',.016)
        self.assertAlmostEqual(workshop.settled(self.folder),job['cost']['cny']+.016)

    def test_unanswered_turn_respects_cap_and_blocks_ambiguous_output(self):
        import workshop
        with patch('studio_api.connect',side_effect=ConnectionResetError()) as send:
            self.http('film',self.body)
            job=self.finished()
        self.assertEqual(send.call_count,1)
        self.assertFalse(job['recoverable'])
        self.assertGreater(job['cost']['modelHold']+workshop.model_reserve([]),job['budget']['limit'])
        path=self.folder/'calls/turn-001.json'
        before=ledger.read(path)
        for suffix in ('.issued','.json','.partial.json'):
            extra=self.folder/('turn-001'+suffix)
            extra.touch()
            with self.assertRaises(workshop.Stop):
                workshop.settled(self.folder)
            extra.unlink()
        for change in (dict(events=1),dict(characters=1),dict(done=True),dict(reservedCny=0)):
            save(path,dict(before,**change))
            with self.assertRaises(workshop.Stop):
                workshop.settled(self.folder)

    def test_heartbeat_cannot_borrow_next_turn_budget(self):
        self.empty={1}
        with patch('workshop.model_reserve',return_value=.48):
            self.http('film',self.body)
            job=self.finished()
        self.assertEqual(len(self.requests),1)
        self.assertIn('预算',job['stage'])
        self.assertEqual(job['cost']['cny'],.03)

    def test_partial_response_is_not_heartbeat_only(self):
        self.empty={1}
        self.heartbeat+=b'data: {"choices":[{"delta":{"content":"unfinished"}}]}\n\n'
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(len(self.requests),1)
        self.assertFalse(job.get('movie'))
        self.assertFalse((self.folder/'turn-001.issued').exists())

    def test_draft_spend_blocks_work_before_first_charge(self):
        draft=str(uuid.uuid4())
        folder=self.owner/draft
        for name in ('charges','calls'):
            (folder/name).mkdir(parents=True)
        save(folder/'draft.json',dict(draftSeconds=12))
        save(folder/'calls/writer.json',dict(label='writer',request_id='draft'))
        save(folder/'charges/writer.json',dict(state='settled',request_id='draft',cny=.49))
        self.assertEqual(self.http('film',dict(self.body,draftId=draft))[0],202)
        job=self.finished()
        self.assertIn('预算',job['stage'])
        self.assertEqual(job['cost']['cny'],.49)
        self.assertEqual(job['draftSeconds'],12)
        self.assertFalse(job.get('movie'))
        self.assertFalse(job.get('recoverable'))
        self.assertEqual(self.http('resume',dict(id=self.ident,attempt=0))[0],400)
        self.assertFalse(self.requests)

    def test_no_portraits_keeps_design_and_previews(self):
        self.body.update(images=[],characters=[dict(name='甲',mentions=[])])
        self.assertEqual(self.http('film',self.body)[0],202)
        self.assertTrue(self.finished()['movie'])
        self.assertIn('自主设计',str(self.requests[0]['messages']))
        self.assertEqual([len(images(r)) for r in self.requests],[0,0,2])
        for request in self.requests:
            self.assertNotIn('【角色参考原图】',str(request['messages']))

    def test_shared_portrait_and_alternate_look(self):
        self.body['characters'].extend([dict(name='乙',portrait='2',mentions=[]),dict(name='丙',mentions=[])])
        self.assertEqual(self.http('film',self.body)[0],202)
        self.assertTrue(self.finished()['movie'])
        for request in self.requests:
            text=str(request['messages'][:-1])
            self.assertIn('丙 · 自主设计',text)
            self.assertIn('乙 · 图2',text)
            self.assertIn('第2行第4字起用图2',text)
            self.assertIn('甲（局部造型，位置见剧本） · 乙（默认）',request['messages'][-1]['content'][3]['text'])
            self.assertEqual(images(request)[-2:],[fixture(1),fixture(2)])
            self.assertNotIn(fixture(1),previews(request))
            self.assertNotIn(fixture(2),previews(request))

    def test_website(self):
        sdk_film.check_install()
        self.assertTrue(self.http()[1]['antigravity'])
        self.assertEqual(self.http('film',self.body),(202,dict(id=self.ident)))
        self.assertEqual(self.http('film',self.body),(200,dict(id=self.ident)))
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual((job['engine'],job['pipeline'],job['requestCount'],job['imageCount']),
                         ('antigravity',7,3,1))
        self.assertEqual(job['cost']['cny'],.11)
        self.assertEqual(job['budget']['limit'],.50)
        self.assertEqual(len(self.requests),3)
        first=self.requests[0]
        text=json.dumps(first['messages'],ensure_ascii=False)
        for hint in ('compare_views','避免对未变化的画面重复检查','及时结束','begin_assets','collect_assets'):
            self.assertIn(hint,text)
        for value in ('甲回头','离线背景','粉笔黑板火柴人','成片时长 10 秒','9:16','第2行第4字起用图2'):
            self.assertIn(value,text)
        self.assertEqual(images(first),[fixture(1),fixture(2)])
        self.assertEqual(first['model'],ledger.HELIUM)
        self.assertTrue(previews(self.requests[-1])[-1].startswith(b'\x89PNG'))
        self.assertNotIn(previews(self.requests[-1])[-1],images(first))
        for request in self.requests:
            tail=request['messages'][-1]
            self.assertEqual(images(dict(messages=[tail])),images(first))
            self.assertEqual(tail['content'][1]['text'],'图1 · /work/ref-00.png · 甲（默认）')
            self.assertIn('图2 · /work/ref-01.png · 甲（局部造型',tail['content'][3]['text'])
            self.assertIn('第2行第4字起用图2',str(request['messages'][:-1]))
        self.assertIn('画面预览',str(self.requests[-1]['messages'][:-1]))
        self.assertIn('已校验 MP4',str(self.requests[-1]['messages'][:-1]))
        code,movie=self.http(self.ident+'/original')
        self.assertEqual(code,200)
        self.assertEqual(movie[4:8],b'ftyp')
        self.account='different'
        self.assertFalse(self.http()[1]['jobs'])
        self.assertNotEqual(self.http(self.ident+'/original')[0],200)

    def test_delayed_receipt_then_replay(self):
        self.late=2
        # Simulate interruption after a complete reply was saved but before
        # it could be issued to the SDK. Ordinary delayed bills now overlap.
        import sdk_session
        encode=sdk_session.stream_result
        def interrupt(msg,info):
            if info['label']=='turn-002':
                raise sdk_session.Paused('pending charge')
            return encode(msg,info)
        with patch('sdk_session.stream_result',side_effect=interrupt):
            self.assertEqual(self.http('film',self.body)[0],202)
            job=self.finished()
        self.assertFalse(job['recoverable'])
        self.assertEqual(job['cost']['pending'],1)
        self.assertFalse((self.folder/'work/movie.mp4').exists())
        self.bill('turn-002',.03)
        job=self.finished()
        self.assertEqual(job['resumeMode'],'sdk',job)
        self.assertEqual(len(self.requests),2)
        data=dict(id=self.ident,attempt=0,engine='antigravity')
        self.ident=str(uuid.uuid4())
        self.assertEqual(self.http('resume',dict(data,offlineOnly=True))[0],400)
        self.assertEqual(self.http('resume',data)[0],202)
        self.assertEqual(self.http('resume',data)[0],202)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual((job['attempt'],job['requestCount'],job['imageCount']),(1,3,1))
        self.assertEqual(job['cost']['extra'],.03)
        self.assertEqual(job['cost']['cny'],.11)
        self.assertEqual(len(list((self.folder/'sessions').glob('*.db'))),1)
        self.assertEqual(len(self.requests),3)

    def test_late_bill_allows_local_render_but_not_overcommit(self):
        self.late=2
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job['cost']['pending'],1)
        self.assertTrue(job['movie'],job)
        self.assertEqual(len(self.requests),2)
        self.assertTrue((self.folder/'turn-002.issued').exists())
        self.assertFalse((self.folder/'turn-003.claimed').exists())

    def test_overlap_billing_with_next_request_within_budget(self):
        self.late=1
        self.actions[1]=('shell',dict(command='echo first > layout.txt'))
        self.actions[2]=('shell',dict(command='echo next >> layout.txt'))
        def overdue(req,info):
            if info['label']=='turn-002':
                self.bill('turn-001',.03)
            return self.connect(req,info)
        with patch('studio_api.connect',side_effect=overdue), patch('workshop.SETTLEMENT_WAIT',3):
            self.http('film',dict(self.body,seconds=60))
            job=self.finished()
        self.assertEqual(len(self.requests),3,job)
        self.assertEqual((job['cost']['pending'],job['cost']['cny']),(0,.09))

    def test_background_assets_overlap_tool_turns(self):
        self.call_fee=.005
        self.combined=True # the mock image server waits for layout.txt
        self.actions[1]=self.actions[2]=('begin_assets',dict(prompts=['test']))
        self.actions[3]=('shell',dict(command='echo first > layout.txt'))
        self.actions[4]=('collect_assets',{})
        self.actions[5]=('shell',dict(command='test -s image-01.png && touch received'))
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual((job['requestCount'],job['imageCount']),(6,1),job)
        self.assertTrue((self.folder/'work/received').is_file(),job)
        self.assertEqual(len(images(self.requests[4])),3)
        self.assertEqual((job['cost']['pending'],job['cost']['cny']),(0,.05))
        image=ledger.read(self.folder/'calls/image-01.json')
        command=ledger.read(self.folder/'exec-001.json')
        self.assertLess(command['started'],image['started']+image['seconds'])

    def test_partial_asset_batch_recovers_with_one_hold_and_no_reposts(self):
        import workshop
        from urllib.error import URLError
        self.call_fee=.002
        prompts=['first','broken','missing']
        self.body['seconds']=20
        self.actions[1]=('begin_assets',dict(prompts=prompts))
        self.actions[2]=('collect_assets',{})
        self.actions[3]=('generate_images',dict(prompts=prompts))
        self.actions[4]=('shell',dict(command='test -s image-01.png && touch received'))
        def partial(req):
            text=json.loads(req.data)['prompt']
            if text=='missing':
                raise URLError('offline')
            if text=='broken':
                self.bill('image-02',.02)
                buf=io.BytesIO(b'not a complete response')
                buf.status=200
                buf.headers={'x-request-id':'image-02'}
                return buf
            return self.image(req)
        with patch('artwork.open_request',side_effect=partial) as provider:
            self.http('film',self.body)
            job=self.finished()
            self.assertEqual(provider.call_count,3)
            self.assertTrue((self.folder/'work/received').is_file(),job)
            self.assertEqual(len(previews(self.requests[2])),1)
            self.assertIn('unavailable',str(self.requests[2]['messages']))
            self.assertEqual((job['cost']['pending'],job['cost']['missing']),(1,1))
            self.assertAlmostEqual(workshop.settled(self.folder),job['cost']['cny']+.05)
            self.assertEqual(job['resumeMode'],'sdk')
            data=dict(id=self.ident,attempt=0,engine='antigravity')
            self.ident=str(uuid.uuid4())
            self.actions[6]=('collect_assets',{})
            self.assertEqual(self.http('resume',data)[0],202)
            job=self.finished()
            self.assertEqual(provider.call_count,3)
            self.assertEqual(len(previews(self.requests[6])),1)
            self.assertAlmostEqual(workshop.settled(self.folder),job['cost']['cny']+.05)
            receipt=self.folder/'calls/image-03.json'
            save(receipt,dict(ledger.read(receipt),request_id='image-03'))
            self.bill('image-03',.02)
            self.assertAlmostEqual(workshop.settled(self.folder),job['cost']['cny']+.02)

    def test_asset_collection_failure_in_sdk_history_is_not_a_preview(self):
        import sdk_session
        self.call_fee=.002
        self.actions[1]=('begin_assets',dict(prompts=['test']))
        self.actions[2]=('collect_assets',{})
        self.actions[3]=('collect_assets',{})
        collect=sdk_session.Job.collect_images
        def fail_once(job):
            collect(job)
            if not hasattr(job,'tested'):
                job.tested=True
                raise sdk_session.Paused('missing request ID')
        with patch.object(sdk_session.Job,'collect_images',fail_once):
            self.http('film',self.body)
            job=self.finished()
        self.assertEqual(job['requestCount'],4,job)
        self.assertIn('missing request ID',str(self.requests[2]['messages']))
        self.assertFalse(previews(self.requests[2]))
        self.assertEqual(len(previews(self.requests[3])),1)

    def test_background_image_reservation_before_post(self):
        self.actions[1]=('begin_assets',dict(prompts=['one','two','three','four']))
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job['imageCount'],0)
        self.assertIn('Insufficient remaining image budget',str(self.requests[1]['messages']))

    def test_bad_receipt_does_not_buy_next_call(self):
        def mismatch(req,info):
            response=self.connect(req,info)
            save(self.folder/'charges'/(info['label']+'.json'),
                 dict(state='settled',request_id='other',cny=0))
            return response
        with patch('studio_api.connect',side_effect=mismatch):
            self.http('film',self.body)
            job=self.finished()
        self.assertEqual((job['imageCount'],len(self.requests)),(0,1))
        self.assertFalse(job.get('movie'))

    def test_paid_interruption_preserves_assets(self):
        self.check_interruption(.02,5)

    def test_paid_interruption_still_delivers_at_budget(self):
        self.check_interruption(.03,4)

    def check_interruption(self,fee,requests):
        self.call_fee=fee
        self.cuts={2,3}
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job['resumeMode'],'sdk',job)
        self.assertFalse((self.folder/'turn-002.json').exists())
        self.assertEqual(job['requestCount'],3)
        self.assertIn('write_part',str(self.requests[2]['messages'][-2]))
        self.assertEqual(images(self.requests[2])[-2:],[fixture(1),fixture(2)])
        self.assertEqual(previews(self.requests[1]),previews(self.requests[2]))
        self.assertNotIn('unfinished',str(self.requests[2]))
        self.assertEqual(ledger.read(self.folder/'calls/turn-003.json')['splitOf'],'turn-002')
        data=dict(id=self.ident,attempt=0,engine='antigravity',reuseOnly=True)
        self.ident=str(uuid.uuid4())
        self.assertEqual(self.http('resume',data)[0],202)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual((job['attempt'],job['imageCount'],job['requestCount']),(1,1,requests))
        self.assertAlmostEqual(job['cost']['cny'],.02+fee*requests)
        self.assertAlmostEqual(job['cost']['extra'],fee*(requests-3))
        self.assertEqual(bool(job.get('sdkBudgetReached')),requests==4)
        self.assertEqual(self.http(data['id']+'/original')[0],200)
        self.assertIn('image-01',str(self.requests[3]['messages']))
        names={t['function']['name'] for t in self.requests[3]['tools']}
        self.assertIn('write_part',names)
        self.assertFalse(names & {'generate_images','prepare_assets','begin_assets'})

    def test_split_and_finish(self):
        self.cuts={2}
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual((job['attempt'],job['imageCount'],job['requestCount']),(0,1,4))
        self.assertFalse((self.folder/'turn-002.issued').exists())
        self.assertEqual(job['cost']['cny'],.14)

    def test_split_requires_budget_and_settlement(self):
        self.cuts={1}
        self.call_fee=.49
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual((job['requestCount'],job['cost']['cny']),(1,.49))
        self.assertIn('预算',job['stage'])

    def test_segment_resume_in_nested_file(self):
        self.actions[1]=('write_part',dict(path='src/note',offset=0,text='甲\n'))
        self.actions[2]=('write_part',dict(path='src/note',offset=4,text='乙'))
        self.cuts={2}
        self.late=2
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job['requestCount'],2)
        self.bill('turn-002',.03)
        self.assertIn('src/note',sdk_state.continuation(self.folder))
        self.ident=str(uuid.uuid4())
        self.assertEqual(self.http('resume',dict(id=job['id'],attempt=0,engine='antigravity'))[0],202)
        job=self.finished()
        work=self.folder/'work'
        path=work/'src/note'
        self.assertEqual(path.read_text(),'甲\n乙')
        def part(name,offset,data):
            return studio_run.execute(work,sdk_state.write_command(name,offset,data))
        self.assertIn('already saved',part('src/note',4,'乙'))
        self.assertIn('mismatch',part('src/note',0,'错'))
        self.assertIn('"next_offset": 7',part('src/note',0,''))
        (work/'link').symlink_to('src/note')
        for rel in ('link','src/../src/note','/tmp/test'):
            self.assertIn('exit 1',part(rel,7,'x'))
        self.assertEqual(path.read_text(),'甲\n乙')

    def test_local_only_recovery(self):
        # Simulate an archived task that stopped after a tool call at the cap.
        self.http('film',self.body)
        self.assertTrue(self.finished()['movie'])
        status=self.folder/'status.json'
        old=ledger.read(status)
        for key in ('movie','firstPlayable','originalReady'):
            old.pop(key,None)
        (self.folder/'movie.mp4').unlink()
        (self.folder/'calls/turn-003.json').unlink()
        (self.folder/'turn-003.json').unlink()
        save(status,dict(old,sdkBudgetReached=True,blocked=True))
        job=self.finished()
        self.assertEqual(job['resumeMode'],'offline',job)
        data=dict(id=self.ident,attempt=0,offlineOnly=True)
        self.ident=str(uuid.uuid4())
        with patch.multiple(local,ENABLED=False,ANTIGRAVITY=False):
            self.assertEqual(self.http('resume',data)[0],202)
            job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual(len(self.requests),3)
        self.assertEqual(job['cost']['pending'],0)

    def test_download_before_session_ends_and_delayed_bill(self):
        self.late=3
        def inspect(request,info):
            if info['label']=='turn-003':
                self.ready_at_check=self.http(self.ident+'/original')[0]
            return self.connect(request,info)
        with patch('studio_api.connect',side_effect=inspect):
            self.http('film',self.body)
            job=self.finished()
        self.assertEqual(self.ready_at_check,200)
        self.assertTrue(job['movie'])
        self.assertFalse(job.get('refining'))
        self.assertEqual(job['cost']['pending'],1)
        self.assertLessEqual(job['playableSeconds'],job['elapsed'])

    def test_failed_refinement_keeps_validated_download(self):
        self.actions[3]=('shell',dict(command='printf damaged > movie.mp4'))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        self.assertIn('未通过',job['warning'])
        self.assertEqual((self.folder/'work/movie.mp4').read_bytes(),b'damaged')
        self.assertEqual(self.http(self.ident+'/original')[1][4:8],b'ftyp')

    def test_new_valid_render_replaces_earlier_download(self):
        self.call_fee=.005
        self.actions[3]=('shell',dict(command=(
            'mv movie.mp4 first.mp4 && ffmpeg -loglevel error -i first.mp4 '
            '-metadata title=refined -c copy movie.mp4')))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        self.assertNotIn('warning',job)
        received=self.http(self.ident+'/original')[1]
        self.assertNotEqual(received,(self.folder/'work/first.mp4').read_bytes())
        self.assertEqual(received,(self.folder/'work/movie.mp4').read_bytes())

    def test_interruption_after_render_never_loses_movie(self):
        self.call_fee=.005
        self.empty={3,4}
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        self.assertIn('心跳',job['warning'])
        self.assertEqual(self.http(self.ident+'/original')[0],200)
        self.assertEqual((job['sdkRetries'],job['imageCount']),(1,1))

    def test_invalid_snapshot_not_delivered(self):
        self.actions[2]=('shell',dict(command='printf damaged > movie.mp4'))
        self.http('film',self.body)
        job=self.finished()
        self.assertFalse(job.get('movie'))
        self.assertEqual(self.http(self.ident+'/original')[0],404)
        self.assertNotEqual(job.get('resumeMode'),'offline')

    def test_encoded_sheet_and_silence_report(self):
        cmd=("ffmpeg -loglevel error -f lavfi -i testsrc2=size=180x320:rate=24 "
             "-f lavfi -i sine=frequency=440 -af 'volume=0:enable=gte(t\\,6)' -t 10 "
             "-c:v libx264 -c:a aac movie.mp4")
        self.actions[2]=('shell',dict(command=cmd))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual(job['requestCount'],3)
        report=ledger.read(self.folder/'sdk-report.json')
        self.assertEqual((report['width'],report['height'],report['fps']),(180,320,24))
        self.assertEqual((report['video'],report['audio'],report['freezeCheck']),('h264','aac','passed'))
        self.assertEqual(len(report['silence']),1,report)
        start,end=report['silence'][0]
        self.assertAlmostEqual(start,6,delta=.1)
        self.assertAlmostEqual(end,10,delta=.1)
        self.assertEqual(hashlib.sha256(previews(self.requests[2])[-1]).hexdigest(),report['sheet'])
        self.assertIn('连续静音',str(self.requests[2]['messages']))
        self.assertIn('仅修正实质问题',str(self.requests[2]['messages']))

    def test_compare_views_and_crop(self):
        self.call_fee=.005
        self.actions[3]=('compare_views',dict(paths=['out.png','out.png','image-01.png'],box=[],grid=False))
        self.actions[4]=('compare_views',dict(paths=['out.png'],box=[0,0,100,160],grid=True))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        self.assertEqual(len(self.requests),5,job)
        original=previews(self.requests[2])[-2]
        shown=images(self.requests[3])
        self.assertNotIn(original,shown)
        self.assertEqual(len(shown),3) # portraits plus one unseen view
        from PIL import Image
        detail=previews(self.requests[4])
        self.assertNotIn(original,detail)  # full image not automatically sent again
        self.assertEqual(Image.open(io.BytesIO(detail[0])).size,(100,160))
        with Image.open(self.folder/'work/out.png') as src:
            self.assertEqual(src.size,(180,320))

    def test_bulk_tools(self):
        self.call_fee=.005
        self.actions[1]=('shell',dict(command='echo ABC > a; echo XYZ > b'))
        rows=[['a','A','B'],['a','B','Q'],['b','Z','!'],['a','C','C']]
        self.actions[2]=('batch_edit_and_preview',dict(changes=rows,
            command='echo once >> runs; cp ref-00.png one.png; cp ref-01.png two.png',
            paths=['one.png','two.png']))
        self.actions[3]=('edit_and_preview',dict(source='a',before='B',after='B',
            command='touch accidental',path='one.png'))
        self.http('film',self.body)
        self.finished()
        work=self.folder/'work'
        self.assertEqual(((work/'a').read_text(),(work/'b').read_text()),('BQC\n','XY!\n'))
        self.assertEqual((work/'runs').read_text(),'once\n')
        self.assertFalse((work/'accidental').exists())
        self.assertEqual(len(images(self.requests[2])),4)
        self.assertIn('Skipped 1 identical',str(self.requests[2]))
        self.assertIn('identical edits skipped',str(self.requests[3]))
        for change in [['b','missing','!'],['a','BQ','!'],['../b','X','!']]:
            log=studio_run.execute(work,sdk_state.batch_command([['a','Q','!'],change],'touch accidental'))
            self.assertNotIn('exit 0',log)
            self.assertEqual((work/'a').read_text(),'BQC\n')
            self.assertFalse((work/'accidental').exists())
        self.assertIn('集中检查',str(self.requests[0]['messages']))
        self.assertIn('必要复核',str(self.requests[0]['messages']))

    def test_stop_only_after_guided_repeat(self):
        self.call_fee=.005
        for i in range(3,9):
            self.actions[i]=('preview',dict(path='out.png' if i%2 else 'image-01.png'))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        # 3 requests A, 4 requests B, 5 requests A. Request 6 gets a
        # reminder instead of more copies. Asking for B again must not buy 7.
        self.assertEqual(len(self.requests),6,job)
        self.assertIn('内容没有变化',str(self.requests[-1]['messages']))
        self.assertEqual(len(images(self.requests[-1])),2)
        self.assertIn('重复检查',job['stage'])
        self.assertFalse((self.folder/'turn-007.claimed').exists())
        self.assertEqual(job['cost']['cny'],.05)

    def test_versions_and_changed_subset(self):
        self.call_fee=.005
        self.actions[3]=('compare_views',dict(paths=['out.png','image-01.png'],box=[],grid=False))
        self.actions[4]=('compare_views',dict(paths=['out.png','ref-01.png'],box=[],grid=False))
        self.actions[5]=('shell',dict(command='cp image-01.png out.png'))
        self.actions[6]=('review_versions',dict(paths=['out.png'],box=[],grid=False))
        self.http('film',self.body)
        self.assertTrue(self.finished()['movie'])
        original=previews(self.requests[2])[-2]
        self.assertNotIn(original,images(self.requests[4]))
        self.assertIn('未重传',str(self.requests[4]))
        compared=previews(self.requests[6])
        self.assertEqual([hashlib.sha256(b).hexdigest() for b in compared[-2:]],
                         [hashlib.sha256(b).hexdigest() for b in (original,previews(self.requests[3])[-1])])
        self.assertIn('previous',str(self.requests[6]['messages']))

    def test_review_allows_real_edit_and_new_view(self):
        self.call_fee=.005
        for i in (3,4,6,7):
            self.actions[i]=('preview',dict(path='out.png'))
        self.actions[5]=('shell',dict(command='cp image-01.png out.png'))
        self.actions[8]=('compare_views',dict(paths=['out.png'],box=[0,0,120,150],grid=False))
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(len(self.requests),9,job)
        self.assertTrue(job['movie'])
        self.assertNotIn('重复检查',job['stage'])

    def test_no_early_exit_without_movie(self):
        self.call_fee=.005
        for i in range(2,6):
            self.actions[i]=('preview',dict(path='image-01.png'))
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(len(self.requests),6,job)
        self.assertFalse(job.get('movie'))

    def test_identical_edits_end_only_after_feedback(self):
        self.call_fee=.005
        for i in (3,4,5):
            self.actions[i]=('edit_and_preview',dict(source='a',before='a',after='a',
                command='touch accidental',path='out.png'))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        self.assertEqual(job['requestCount'],4)
        self.assertIn('内容没有变化',str(self.requests[3]['messages']))
        self.assertIn('重复检查',job['stage'])
        self.assertFalse((self.folder/'work/accidental').exists())

    def test_unrendered_changes_protect_refinement(self):
        self.call_fee=.005
        self.actions[3]=('shell',dict(command='echo updated > style.txt'))
        for i in (4,5,6):
            self.actions[i]=('preview',dict(path='out.png'))
        self.actions[7]=('shell',dict(command='mv movie.mp4 first.mp4 && ffmpeg -loglevel error -i first.mp4 -metadata title=second -c copy movie.mp4'))
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job['requestCount'],8,job)
        self.assertEqual(self.http(self.ident+'/original')[1],(self.folder/'work/movie.mp4').read_bytes())

    def test_budget_stop_still_delivers(self):
        self.call_fee=.065
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'],job)
        self.assertTrue(job['sdkBudgetReached'])
        self.assertEqual(len(self.requests),2)
        self.assertEqual(self.http(self.ident+'/original')[0],200)

    def export_actions(self, change='echo 600 > tone'):
        self.call_fee=.005
        script="""set -e
test ! -e /work/movie.mp4 || rm /work/movie.mp4
ffmpeg -loglevel error -f lavfi -i testsrc2=size=180x320:rate=24 -f lavfi -i sine=frequency=$(cat tone) -t 10 -c:v libx264 -c:a aac movie.mp4
"""
        self.actions[1]=('shell',dict(command="echo 440 > tone; cat > build.sh <<'END'\n"+script+"END"))
        self.actions[2]=('export_movie',dict(argv=['bash','build.sh'],inputs=['build.sh','/work/tone']))
        self.actions[3]=('shell',dict(command=change))

    def test_local_export_after_final_edits(self):
        self.export_actions()
        self.actions[4]=('shell',dict(command='echo 700 > tone'))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job.get('exportRegistered'),job)
        self.assertEqual(job.get('exportStatus'),'updated',job)
        self.assertFalse(job['reviewFramesSent'])
        self.assertTrue(job['previous'])
        self.assertEqual(job['requestCount'],5)
        self.assertEqual(job['cost']['cny'],.025)
        self.assertEqual(len(list(self.folder.glob('exec-*.json'))),4)
        old=self.http(self.ident+'/previous')[1]
        self.assertEqual(old,(self.folder/'work/movie.mp4').read_bytes())
        self.assertNotEqual(self.http(self.ident+'/original')[1],old)
        self.assertEqual((self.folder/'work/tone').read_text(),'700\n')
        self.assertEqual(len(list(self.owner.iterdir())),1)
        self.assertEqual(job['sdkCache']['rows'][1]['change'],'历史追加，角色图后置')
        for request in self.requests:
            self.assertEqual(images(request)[-2:],[fixture(1),fixture(2)])
        self.account='unrelated'
        self.assertNotEqual(self.http(self.ident+'/previous')[0],200)

    def test_local_export_after_disconnect(self):
        self.export_actions()
        self.empty={4,5}
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job.get('exportStatus'),'updated',job)
        self.assertIn('心跳',job['warning'])
        self.assertEqual(len(self.requests),5)

    def test_local_export_on_budget_stop(self):
        self.export_actions()
        self.call_fee=.052
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job.get('exportStatus'),'updated',job)
        self.assertTrue(job.get('sdkBudgetReached'),job)
        self.assertEqual(job['requestCount'],3)
        self.assertAlmostEqual(job['cost']['cny'],.156)

    def test_local_export_skips_checks_and_reverts(self):
        self.export_actions('echo 700 > tone; echo inspected > review.txt')
        self.actions[4]=('shell',dict(command='echo 440 > tone; touch build.sh'))
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job['movie'])
        self.assertTrue(job.get('exportRegistered'))
        self.assertFalse(job['previous'])
        self.assertNotIn('exportStatus',job)
        self.assertFalse((self.folder/'export-result.json').exists())

    def test_local_export_rejects_invalid_movie(self):
        self.export_actions("echo 'echo broken > movie.mp4' > build.sh")
        self.http('film',self.body)
        job=self.finished()
        self.assertEqual(job.get('exportStatus'),'failed',job)
        self.assertFalse(job['previous'])
        self.assertEqual(self.http(self.ident+'/original')[1],(self.folder/'work/movie.mp4').read_bytes())
        self.assertEqual(self.http(self.ident+'/previous')[0],404)

    def test_parallel_preparation_and_edit(self):
        self.combined=True
        self.http('film',self.body)
        job=self.finished()
        self.assertTrue(job.get('movie'),job)
        self.assertEqual((job['imageCount'],job['requestCount']),(1,3))
        self.assertIn('zm_yunxi',str(self.requests[0]['messages']))
        self.assertIn('prepare_assets',[t['function']['name'] for t in self.requests[0]['tools']])
        self.assertEqual(len(images(self.requests[1])),3)
        self.assertIn('生成素材 · Preview',str(self.requests[1]['messages'][-2]))
        self.assertEqual(len(images(self.requests[2])),4)  # portraits + new preview + encoded contact sheet
        self.assertNotEqual(previews(self.requests[1])[-1],previews(self.requests[2])[-1])
        for i,request in enumerate(self.requests[1:],1):
            c=ledger.read(self.folder/f'calls/turn-{i+1:03}.json')
            self.assertEqual(c['previews'],[hashlib.sha256(img).hexdigest() for img in images(request)])
        cmd=ledger.read(self.folder/'exec-001.json')
        img=ledger.read(self.folder/'calls/image-01.json')
        overlap=min(a['started']+a['seconds'] for a in [cmd,img])-max(a['started'] for a in [cmd,img])
        self.assertGreater(overlap,0)
        work=self.folder/'work'
        self.assertEqual((work/'layout.txt').read_text(),'updated\n')
        for old in ('missing','d'):
            log=studio_run.execute(work,sdk_state.edit_command('layout.txt',old,'bad','touch accidental'))
            self.assertIn('unique context',log)
            self.assertEqual((work/'layout.txt').read_text(),'updated\n')
            self.assertFalse((work/'accidental').exists())


if __name__=='__main__':
    os.umask(0o077)
    unittest.main(verbosity=2)
