"""Disconnected website integration. Run with bash run.sh site."""
import base64
import hashlib
import hmac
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
import ledger
import local
import sdk_film
from runner import save
from test_studio import stream
from test_artwork import image_reply


class Site(unittest.TestCase):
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
        self.bill('image-01',.02)
        return image_reply('image-01')

    def connect(self,req,info):
        self.requests.append(json.loads(req.data))
        n=len(self.requests)
        self.bill(info['label'],.03)
        if n==1:
            tool,args='generate_images',dict(prompts=['test'])
        if n==2:
            cmd=('set -e; test -s ref-00.png; test -s ref-01.png; test -s image-01.png; '
                 'ffmpeg -loglevel error -f lavfi -i testsrc2=size=180x320:rate=24 '
                 '-f lavfi -i sine=frequency=440 -t 10 -c:v libx264 -c:a aac movie.mp4; '
                 'ffmpeg -loglevel error -i movie.mp4 -frames:v 1 out.png')
            tool,args='run_and_preview',dict(command=cmd,path='/work/out.png')
        if n<=2:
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
        del self.body['engine']
        with patch.object(local.POOL,'submit') as submit:
            self.assertEqual(self.http('film',self.body)[0],202)
            self.assertEqual(submit.call_args.args[-1]['pipeline'],6)
            self.assertEqual(self.http('film',dict(self.body,engine='antigravity'))[0],409)
            self.assertEqual(submit.call_count,1)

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
        for value in ('甲回头','离线背景','粉笔黑板火柴人','成片时长 10 秒','9:16','第2行第4字起用图2'):
            self.assertIn(value,text)
        self.assertEqual(images(first),[fixture(1),fixture(2)])
        self.assertEqual(first['model'],ledger.HELIUM)
        self.assertTrue(images(self.requests[-1])[-1].startswith(b'\x89PNG'))
        self.assertNotIn(images(self.requests[-1])[-1],images(first))
        code,movie=self.http(self.ident+'/original')
        self.assertEqual(code,200)
        self.assertEqual(movie[4:8],b'ftyp')
        self.account='different'
        self.assertFalse(self.http()[1]['jobs'])
        self.assertNotEqual(self.http(self.ident+'/original')[0],200)


if __name__=='__main__':
    os.umask(0o077)
    unittest.main(verbosity=2)
