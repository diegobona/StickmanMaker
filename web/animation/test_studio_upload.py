"""Exercise the urllib / http.client write boundary without opening a socket."""
import io
import ssl
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError
from urllib.request import Request

from studio_api import StudioConnection, connect


class UploadTest(unittest.TestCase):
    def setUp(self):
        self.body=b'{"view":"'+b'x'*100000+b'"}'
        self.request=Request('https://offline.invalid/review',self.body,
                             headers={'Content-Type':'application/json','Authorization':'Bearer mock'})
        self.info={}
        self.writes=[]
        self.fail=None
        self.reply=b'HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok'
        self.enterContext(patch('urllib.request.getproxies',return_value={}))
        self.sleep=self.enterContext(patch('studio_api.time.sleep'))

        def local(connection):
            chunks=[]
            self.writes.append(chunks)
            def send(chunk):
                chunks.append(chunk)
                if self.fail:
                    self.fail(chunks)
            connection.sock=Mock()
            connection.sock.sendall.side_effect=send
            connection.sock.makefile.return_value=io.BytesIO(self.reply)
        self.enterContext(patch.object(StudioConnection,'connect',local))

    def test_reconnect_keeps_one_identical_body_and_content_length(self):
        def fail(chunks):
            if len(self.writes)==1 and len(chunks)==3:
                raise ssl.SSLEOFError()
        self.fail=fail
        with connect(self.request,self.info) as result:
            self.assertEqual(result.read(),b'ok')
        first,second=self.writes
        self.assertEqual(first,second[:len(first)])
        self.assertEqual(b''.join(second[1:]),self.body)
        self.assertIn(b'Content-Length: %d\r\n'%len(self.body),second[0])
        self.assertIn(b'Authorization: Bearer mock\r\n',second[0])
        self.assertNotIn(b'Transfer-Encoding',second[0])
        self.assertEqual(self.info['uploadFailures'],[
            dict(error='SSLEOFError',bodyBytesRead=sum(map(len,first[1:])))])
        self.assertEqual(self.info['connect_retries'],1)
        self.sleep.assert_called_once_with(1)

    def test_last_write_is_ambiguous(self):
        def fail(chunks):
            if sum(map(len,chunks[1:]))==len(self.body):
                raise ssl.SSLEOFError()
        self.fail=fail
        with self.assertRaises(URLError):
            connect(self.request,self.info)
        self.assertEqual(len(self.writes),1)
        self.sleep.assert_not_called()

    def test_no_response_after_upload_is_not_replayed(self):
        self.reply=b''
        with self.assertRaises(ConnectionResetError):
            connect(self.request,self.info)
        self.assertEqual(len(self.writes),1)

    def test_http_error_keeps_receipt(self):
        self.reply=b'HTTP/1.1 503 Busy\r\nx-oneapi-request-id: known\r\nContent-Length: 0\r\n\r\n'
        with self.assertRaises(HTTPError):
            connect(self.request,self.info)
        self.assertEqual(self.info['request_id'],'known')
        self.assertEqual(len(self.writes),1)

    def test_certificate_failure_is_terminal(self):
        self.fail=Mock(side_effect=ssl.SSLCertVerificationError())
        with self.assertRaises(URLError):
            connect(self.request,self.info)
        self.assertEqual(len(self.writes),1)

    def test_repeated_early_failure_stops(self):
        self.fail=Mock(side_effect=ConnectionResetError())
        with self.assertRaises(URLError):
            connect(self.request,self.info)
        self.assertEqual(len(self.writes),3)
        self.assertEqual(self.info['connect_retries'],2)
        self.assertEqual([f['bodyBytesRead'] for f in self.info['uploadFailures']],[0,0,0])

    def test_deadline_during_backoff(self):
        self.info['deadline']=100
        self.fail=Mock(side_effect=ssl.SSLEOFError())
        with patch('ledger.time.time',return_value=99.75) as clock:
            self.sleep.side_effect=lambda delay:setattr(clock,'return_value',100)
            with self.assertRaises(TimeoutError):
                connect(self.request,self.info)
        self.sleep.assert_called_once_with(.25)
        self.assertEqual(len(self.writes),1)
