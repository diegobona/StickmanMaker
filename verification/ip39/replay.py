"""Real HTTP, SDK and render tools. Only service-provider exchanges are fixtures."""
import base64,hashlib,json,os,shutil,socket,subprocess,sys,time,uuid
from pathlib import Path
from unittest.mock import patch
if set(n for _,n in socket.if_nameindex())!={'lo'}: raise SystemExit('offline namespace required')
subprocess.run(['ip','link','set','lo','up'],check=True)
here=Path(__file__).resolve().parent
sys.path[:0]=[str(Path.cwd()),str(here/'ip15')]
from site_fixture import Site,images,stream
from test_draft_records import Stream
import sdk_export, ledger, runner, local

source=Path(sys.argv[1])
out=Path(sys.argv[2])
record=json.loads((source/'record.json').read_bytes())
story=record['story']
plan=record['export']
refs={k:(source/v).read_bytes() for k,v in story['portraits'].items()}
sha=lambda b:hashlib.sha256(b).hexdigest()
def step(s): print('step',s,flush=True)

class Recorded(Site):
    def stage_work(self,work):
        for p in source.rglob('*'):
            if p.is_file() and p.name not in ('record.json',*story['portraits'].values()):
                dest=work/p.relative_to(source)
                dest.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(p,dest)
        shutil.copyfile(here/'text.cjs',work/'text.cjs')
        for p in work.rglob('*'): os.chown(p,65534,65534)

    def connect(self,req,info):
        payload=json.loads(req.data)
        self.requests.append(payload)
        self.bill(info['label'],.03)
        n=len(self.requests)
        pics=images(payload)
        for ref in refs.values(): assert ref in pics, 'missing original'
        if n==1:
            step('export')
            work=self.folder/'work'
            for key,name in story['portraits'].items():
                assert (work/name).read_bytes()==refs[key]
            self.stage_work(work)
            assert not (work/'movie.mp4').exists()
            assert sdk_export.recipe(work,plan['argv'],plan['inputs'])==plan
            command=['node','-r','/work/text.cjs',*plan['argv'][1:]]
            args=dict(argv=command,inputs=[*plan['inputs'],'text.cjs','metrics.json','labels.bin'])
            call=dict(index=0,id='replay1',type='function',function=dict(name='export_movie',arguments=json.dumps(args)))
            result=stream([dict(tool_calls=[call])],'tool_calls')
        else:
            step('review')
            if not (self.folder/'movie.mp4').is_file():
                print('no movie',[(f.name,f.read_text()[:850]) for f in sorted(self.folder.glob('exec-*.json'))][-1:])
            assert n==2 and (self.folder/'movie.mp4').is_file()
            assert len(pics)>len(refs) and '已校验' in str(payload['messages']), 'no review image'
            self.review=[sha(pic) for pic in pics if pic not in refs.values()]
            result=stream([dict(content=record['answer'])],'stop')
        result.headers['x-request-id']=info['label']
        return result

    def runTest(self):
        step('draft')
        draft=self.ident
        draftBody=dict(idea=story['background'][:450] or 'offline',roles=[],roleInstructions='',model=ledger.HELIUM,targetSeconds=story['seconds'])
        reply=json.dumps(dict(script=story['script'],background=story['background']),ensure_ascii=False)
        with patch.object(runner.urllib.request,'build_opener') as op:
            op.return_value.open.return_value=Stream(reply,'stop',1)
            code,d=self.http('customer/draft',draftBody)
            assert code==200 and d['script']==story['script'] and d['draftPoints']==30,(code,d.keys())
            assert self.http('customer/draft',draftBody)==(code,d)
            assert op.return_value.open.call_count==1
        step('film')
        self.ident=str(uuid.uuid4())
        self.folder=self.owner/self.ident
        self.body={k:story[k] for k in ('seconds','script','background','style','ratio','characters')}
        self.body.update(draftId=draft,draftCredit=30,images=[dict(id=k,data=base64.b64encode(b).decode()) for k,b in refs.items()])
        start=time.monotonic()
        assert self.http('customer/film',self.body)[0]==202
        assert self.http('customer/film',self.body)[0]==200
        self.wait_for_result(start)

    def wait_for_result(self,start):
        while time.monotonic()-start<500:
            state=self.http()[1]['jobs'][0]
            if state.get('finished'): break
            time.sleep(.5)
        if not state.get('movie') or not getattr(self,'review',[]):
            print('failed stage',state.get('stage'), 'responses',len(self.requests))
            for name in ['failure.json','sdk-error.json','exec-001.json']:
                if (self.folder/name).exists(): print(name,(self.folder/name).read_text()[-360:])
            raise RuntimeError('incomplete replay')
        assert len(self.requests)==2 and state['pipeline']==7
        self.check_account()
        step('download')
        assert self.http('customer/'+self.ident+'/cover')[1].startswith(b'\xff\xd8')
        assert self.http('customer/'+self.ident+'/story')[1]['script']==story['script']
        code,movie=self.http('customer/'+self.ident+'/original')
        assert code==200 and sha(movie)==sha((self.folder/'movie.mp4').read_bytes())
        (out/'movie.mp4').write_bytes(movie)
        report=json.loads((self.folder/'sdk-report.json').read_bytes())
        keys=('width','height','video','fps','audio','channels','sampleRate','videoSeconds','audioSeconds','freezeCheck')
        summary=dict(media={k:report[k] for k in keys},mp4=sha(movie),bytes=len(movie),review=self.review,
            references=[sha(b) for b in refs.values()],seconds=round(time.monotonic()-start,2),requests=len(self.requests))
        (out/'result.json').write_text(json.dumps(summary))
        step('complete')

    def check_account(self):
        assert self.http('customer/jobs')[1]['balance']==9400
if __name__=='__main__':
    Recorded().debug()
