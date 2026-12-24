"""Fixed verification commands only. There is no user-controlled shell or model endpoint."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import hashlib,json,os,shutil,subprocess,sys,threading,time,tarfile

here=Path(__file__).resolve().parent
cases=json.loads((here/'cases.json').read_bytes())
tmp=Path('/tmp/ip39')
tmp.mkdir(mode=0o700,exist_ok=True)
data=tmp/'input.tgz'
info={'state':'empty','cores':len(os.sched_getaffinity(0)),'cap':next(l for l in Path('/proc/self/status').read_text().splitlines() if l.startswith('CapEff:'))}
def run(which,script='replay.py'):
    t=time.monotonic()
    try:
        with (tmp/'log').open('wb') as log:
            cmd=['unshare','-n','--',sys.executable,'-Bu',str(here/('probe.py' if which=='probe' else script))]
            if which!='probe':
                src=tmp/'source'
                src.mkdir()
                with tarfile.open(data) as a:a.extractall(src,filter='data')
                cmd.extend([str(src),str(tmp)])
            p=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,timeout=575)
        if p.returncode:
            info.update(state='failed',code=p.returncode)
        elif which=='probe':
            info.update(state='passed')
        else:
            info.update(state='finished',**json.loads((tmp/'result.json').read_bytes()))
    except Exception as exc:
        info.update(state='failed',error=str(exc)[:170])
    finally:
        info['elapsed']=round(time.monotonic()-t,2)
def offset():return data.stat().st_size if data.exists() else 0
lock=threading.Lock()
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def reply(self,n,obj):
        b=json.dumps(obj).encode()
        self.send_response(n)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(b)))
        self.end_headers()
        self.wfile.write(b)
    def do_GET(self):
        if self.path=='/status':
            log=tmp/'log'
            tail=log.read_text(errors='replace')[-2000:] if log.exists() else ''
            return self.reply(200,dict(info,offset=offset(),log=tail))
        if self.path=='/movie' and info['state']=='finished':
            self.send_response(200)
            self.send_header('Content-Type','video/mp4')
            self.send_header('Content-Length',str(info['bytes']))
            self.end_headers()
            with (tmp/'movie.mp4').open('rb') as f:shutil.copyfileobj(f,self.wfile)
        else:self.reply(404,{})
    def do_PUT(self):
        with lock:
            n=int(self.headers.get('Content-Length','0'))
            if not (self.path=='/part/'+str(offset()) and info['state']=='empty' and 0<n<=8388608 and offset()+n<=max(x['bytes'] for x in cases.values())):
                return self.reply(409,{'offset':offset()})
            part=self.rfile.read(n)
            if len(part)!=n:return self.reply(400,{})
            with data.open('ab') as f:f.write(part)
            self.reply(200,dict(offset=offset()))
    def do_POST(self):
        with lock:
            key=self.path.split('/')[-1]
            if info['state']!='empty':return self.reply(409,info)
            if key!='probe':
                c=cases.get(key)
                if not c or offset()!=c['bytes'] or hashlib.sha256(data.read_bytes()).hexdigest()!=c['sha']:
                    return self.reply(400,{})
            info.update(state='running')
            threading.Thread(target=run,args=(key,),daemon=True).start()
            self.reply(200,info)
if __name__=='__main__':
    ThreadingHTTPServer(('0.0.0.0',8080),Handler).serve_forever()
