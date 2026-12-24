"""IP39 replay split at a real, paused SDK session. Runs with loopback only."""
import json, os, tarfile, time, uuid
from replay import Recorded, images, out, refs, source, story, stream, sha, step

marker='checkpoint-before-export'

class Pause(Recorded):
    def connect(self,req,info):
        if not self.requests:
            # Load and verify the historical files, but do not actually export yet.
            super().connect(req,info)
            args=dict(path='ip40.txt',offset=0,text=marker)
            call=dict(index=0,id='checkpoint1',type='function',function=dict(name='write_part',arguments=json.dumps(args)))
            result=stream([dict(tool_calls=[call])],'tool_calls')
        else:
            payload=json.loads(req.data)
            self.requests.append(payload)
            self.bill(info['label'],.03)
            assert all(ref in images(payload) for ref in refs.values())
            result=stream([dict(content='incomplete')],'length')
        result.headers['x-request-id']=info['label']
        return result

    def wait_for_result(self,start):
        job=self.finished()
        assert job.get('resumeMode')=='sdk' and not job.get('movie'), job.get('stage')
        if not (self.folder/'work/ip40.txt').is_file():
            print(job['stage'],(self.folder/'failure.json').read_text()[:200])
            raise RuntimeError('SDK did not persist the first tool call')
        assert (self.folder/'work/ip40.txt').read_text()==marker
        assert not (self.folder/'work/movie.mp4').exists()
        assert len(list((self.folder/'sessions').glob('*.db')))==1
        step('snapshot')
        # Isolated test account has just this job and its own draft.
        bundle=out/'checkpoint.tgz'
        with tarfile.open(bundle,'w:gz',compresslevel=1,dereference=False) as tar:
            def regular(entry):
                if not (entry.isfile() or entry.isdir()):
                    raise ValueError('unexpected link or device')
                return entry
            tar.add(self.owner,'account',filter=regular)
            for rel in ['record.json',*story['portraits'].values()]:
                tar.add(source/rel,rel,filter=regular)
        with bundle.open('rb') as f:
            import hashlib
            digest=hashlib.file_digest(f,'sha256').hexdigest()
        report=dict(job=self.ident,attempt=0,mode='sdk',calls=len(self.requests),bytes=bundle.stat().st_size,
                    sha=digest,references=[sha(b) for b in refs.values()])
        (out/'result.json').write_text(json.dumps(report))

class Resume(Recorded):
    def stage_work(self,work):
        # Nothing is copied here. The SDK can only use the recovered workspace.
        assert (work/'ip40.txt').read_text()==marker
        assert 'ip40.txt' in str(self.requests[0]['messages'])

    def runTest(self):
        self.owner.parent.mkdir(parents=True,exist_ok=True)
        (source/'account').rename(self.owner)
        status,=(self.owner.glob('*/status.json'))
        self.folder=status.parent
        original=self.folder.name
        work=self.folder/'work'
        os.chown(work,65534,65534)
        for p in work.rglob('*'):
            os.chown(p,65534,65534)
        assert self.http()[1]['jobs'][0]['resumeMode']=='sdk'
        data=dict(id=original,attempt=0)
        self.ident=str(uuid.uuid4())
        start=time.monotonic()
        step('resume')
        for _ in range(2):
            code,value=self.http('customer/resume',data)
            assert code==202 and value['id']==original,(code,value)
        self.ident=original
        self.wait_for_result(start)
        job=self.http()[1]['jobs'][0]
        assert job['attempt']==1 and job['movie']
        result=out/'result.json'
        report=json.loads(result.read_bytes())
        report.update(job=original,attempt=1,balance=self.http('customer/jobs')[1].get('balance'),
                      totalCalls=job['requestCount'])
        result.write_text(json.dumps(report))

if __name__=='__main__':
    (Resume if (source/'account').exists() else Pause)().debug()
