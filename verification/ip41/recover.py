"""Use the website's submission, IDs and quotes with the real commerce HTTP handler."""
import base64,hashlib,json,time
from unittest.mock import patch
from replay import out,source,story,runner,Stream,refs,step
from session import Pause, Resume

submitted=json.loads((out/'submission.json').read_bytes())
class Commerce:
    def setUp(self):
        super().setUp()
        self.account=submitted['owner']
        self.owner=self.owner.parent/hashlib.sha256(self.account.encode()).hexdigest()

    def http(self,path='jobs',body=None):
        if path.startswith('customer/'):
            path='commerce/'+path[9:]
            if body is not None:
                assert path=='commerce/resume'
                self.token=self.ident
                path='commerce/570/resume'
        return super().http(path,body)

class Begin(Commerce,Pause):
    def runTest(self):
        self.ident=submitted['draftId']
        draft=submitted['draft']
        film=submitted['film']
        assert draft['targetSeconds']==story['seconds']==film['seconds']==60
        assert film['draftId']==self.ident and film['draftCredit']==30
        for k in ('script','background','characters','style','ratio'):
            assert story[k]==film[k], k
        assert {p['id']:base64.b64decode(p['data']) for p in film['images']}==refs
        reply=json.dumps(dict(script=story['script'],background=story['background']),ensure_ascii=False)
        with patch.object(runner.urllib.request,'build_opener') as op:
            op.return_value.open.return_value=Stream(reply,'stop',1)
            code,d=self.http('commerce/30/draft',draft)
            assert code==200 and d['draftPoints']==30 and d['script']==film['script'], code
            assert self.http('commerce/30/draft',draft)==(code,d)
            assert op.return_value.open.call_count==1
        self.ident=submitted['filmId']
        self.folder=self.owner/self.ident
        self.body=film
        step('website film')
        start=time.monotonic()
        for expected in (202,200):
            code,value=self.http('commerce/570/film',film)
            assert code==expected,(code,list(value))
        self.wait_for_result(start)

class Finish(Commerce,Resume):
    def check_account(self):
        state=self.http('commerce/jobs')[1]
        assert state['outcomes'][self.token]=='spent'
        assert state['outcomes'][submitted['draftId']]=='spent'
        row=state['jobs'][0]
        assert row['id']==submitted['filmId']==self.ident
        assert row['points']==570 and row['movie'] and row['draftCredit']==30
        self.public_row=row

    def runTest(self):
        super().runTest()
        report=out/'result.json'
        value=json.loads(report.read_bytes())
        code,cover=self.http('commerce/'+self.ident+'/cover')
        assert code==200 and cover.startswith(b'\xff\xd8')
        value.update(row=self.public_row,cover=base64.b64encode(cover).decode())
        report.write_text(json.dumps(value))

(Finish if (source/'account').exists() else Begin)().debug()
