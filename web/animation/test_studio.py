"""No live requests. Run in the Linux worker."""
import io
import json
from pathlib import Path
import socket
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
from urllib.error import URLError

from reply import ReplyError
from studio_api import collect, connect
from studio_run import media


def stream(parts,finish):
    def chunk(change,end=None):
        data={"choices":[{"delta":change,"finish_reason":end}]}
        return ("data: "+json.dumps(data)+"\n\n").encode()
    lines=b"".join(chunk(p) for p in parts)
    if finish:
        lines+=chunk({},finish)+b"data: [DONE]\n"
    buf=io.BytesIO(lines)
    buf.status=200
    buf.headers={"content-type":"text/event-stream"}
    return buf


def info():
    return dict(started=time.time(),characters=0,events=0)


class StudioTest(unittest.TestCase):
    def test_null_text_and_split_tool_call(self):
        change1=dict(content=None,tool_calls=[dict(index=0,id="x",function=dict(name="shell",arguments='{"command":"p'))])
        change2=dict(tool_calls=[dict(index=0,function=dict(arguments='wd"}'))])
        r=collect(stream([change1,change2],"tool_calls"),info(),lambda x:None)
        self.assertEqual(json.loads(r["tool_calls"][0]["function"]["arguments"]),{"command":"pwd"})

    def test_partial_is_saved_and_never_accepted(self):
        saved=[]
        with self.assertRaisesRegex(ReplyError,"incomplete"):
            collect(stream([dict(content="unfinished")],None),info(),saved.append)
        self.assertEqual(saved[0]["content"],"unfinished")
        with self.assertRaisesRegex(ReplyError,"empty_response"):
            collect(stream([dict(content=None)],"stop"),info(),saved.append)

    @patch("studio_api.time.sleep")
    @patch("studio_api.urllib.request.build_opener")
    def test_preconnect_retry_only(self,opener,sleep):
        fn=opener.return_value.open
        fn.side_effect=[URLError(socket.gaierror()),URLError(ConnectionRefusedError()),"ok"]
        self.assertEqual(connect(None,{}),"ok")
        self.assertEqual(fn.call_count,3)
        fn.reset_mock()
        fn.side_effect=URLError(TimeoutError())
        with self.assertRaises(URLError):
            connect(None,{})
        self.assertEqual(fn.call_count,1)

    def test_no_host_reads(self):
        with TemporaryDirectory() as d:
            a=Path(d)
            (a/"file").symlink_to("/etc/passwd")
            (a/"link").symlink_to("/etc")
            (a/"sub").mkdir()
            (a/"sub/preview").write_bytes(b"OK")
            self.assertEqual(media(a,"/work/sub/preview",10),b"OK")
            for name in ("/etc/passwd","../file","file","link/passwd","sub/../file"):
                with self.assertRaises((OSError,ValueError)):
                    media(a,name,5000)
