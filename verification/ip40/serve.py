"""Test-only transport. No external network, arbitrary commands or raw public restores."""
import hashlib, re, shutil, threading, uuid
from base import Handler, ThreadingHTTPServer, data, tmp, cases, info, offset, run, lock

info['boot']=uuid.uuid4().hex
limit=160*1024**2

class Recovery(Handler):
    def do_GET(self):
        if self.path=='/checkpoint' and info.get('mode')=='sdk' and info['state']=='finished':
            self.send_response(200)
            self.send_header('Content-Type','application/octet-stream')
            self.send_header('Content-Length',str(info['bytes']))
            self.end_headers()
            with (tmp/'checkpoint.tgz').open('rb') as f:
                shutil.copyfileobj(f,self.wfile)
        elif self.path=='/movie' and 'mp4' not in info:
            self.reply(409,{})
        else:
            super().do_GET()

    def do_PUT(self):
        with lock:
            n=int(self.headers.get('Content-Length','0'))
            if not (self.path=='/part/'+str(offset()) and info['state']=='empty'
                    and 0<n<=8388608 and offset()+n<=limit):
                return self.reply(409,{'offset':offset()})
            part=self.rfile.read(n)
            if len(part)!=n:return self.reply(400,{})
            with data.open('ab') as f:f.write(part)
            self.reply(200,dict(offset=offset()))

    def do_POST(self):
        with lock:
            if info['state']!='empty':return self.reply(409,info)
            _,phase,key=self.path.split('/')
            if phase=='pause' and key in cases and offset()==cases[key]['bytes']:
                digest=cases[key]['sha']
            elif phase=='restore' and re.fullmatch('[0-9a-f]{64}',key):
                digest=key
            else:return self.reply(400,{})
            with data.open('rb') as f:
                if hashlib.file_digest(f,'sha256').hexdigest()!=digest:
                    return self.reply(400,{})
            info.update(state='running')
            threading.Thread(target=run,args=(key,'recover.py'),daemon=True).start()
            self.reply(200,info)

if __name__=='__main__':
    ThreadingHTTPServer(('0.0.0.0',8080),Recovery).serve_forever()
