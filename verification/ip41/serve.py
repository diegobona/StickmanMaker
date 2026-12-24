"""Isolated test server. Only the companion Durable Object can call this port."""
from transport import Recovery, ThreadingHTTPServer, tmp, info, lock

class Website(Recovery):
    def do_PUT(self):
        if self.path!='/submission':
            return super().do_PUT()
        with lock:
            size=int(self.headers.get('Content-Length','0'))
            if info['state']!='empty' or not 1<=size<=8*1024*1024:
                return self.reply(409,{})
            raw=self.rfile.read(size)
            if len(raw)!=size:return self.reply(400,{})
            (tmp/'submission.json').write_bytes(raw)
            self.reply(200,{'bytes':size})

ThreadingHTTPServer(('0.0.0.0',8080),Website).serve_forever()
