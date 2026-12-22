"""Offline-only proxy for the website SDK bridge."""
from contextlib import closing
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web/animation'))
from sdk_bridge import HELIUM, Ledger, Paused, canonical, digest, prepare, units, workshop


class Bridge(BaseHTTPRequestHandler):
    """Forward only to the mock server within the loopback-only namespace."""

    def log_message(self, *args):
        pass

    def start_stream(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()

    def do_POST(self):
        if self.path != '/v1/chat/completions':
            return self.send_error(404)
        lab = self.server
        request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        lab.raw.append(request)
        try:
            payload = prepare(request, lab.media)
            data = canonical(payload)
            step = digest(data)
            # The website reserves for text and image tiles. Include tool schemas
            # and assistant tool arguments that have no plain text content.
            messages = [dict(m,content=m.get('content') or '') for m in payload['messages']]
            extra = len(canonical(payload.get('tools',[]))) + sum(
                len(canonical(m['tool_calls'])) for m in messages if 'tool_calls' in m)
            lab.ledger.reconcile(lab.bills)
            cached = lab.ledger.claim(step, units(workshop.model_reserve(messages, extra_input=extra)))
        except Paused as exc:
            return self.send_error(409, str(exc))
        if cached is not None:
            self.start_stream()
            self.wfile.write(cached)
            return
        with closing(HTTPConnection('127.0.0.1',lab.provider_port,timeout=8)) as conn:
            conn.request('POST',self.path,data,{'Content-Type':'application/json',
                                               'Authorization':'Bearer offline-fixture'})
            reply = conn.getresponse()
            if reply.status != 200:
                return self.send_error(502)
            rid = reply.getheader('X-Request-Id')
            # Parse SSE as it arrives, but only release executable tool calls
            # to the SDK once a complete, billed response is durable.
            result = bytearray()
            finished = False
            for line in reply:
                result.extend(line)
                if line.strip() == b'data: [DONE]':
                    # A terminal answer alone is not a bill. No automatic retry
                    # if the stream breaks or the provider cannot confirm it.
                    lab.ledger.record(step,rid,bytes(result)+b'\n' if finished else None)
                    lab.ledger.reconcile(lab.bills)
                    amount = lab.bills.get(rid)
                    if not finished or not isinstance(amount,int) or amount < 0:
                        return self.send_error(409,'unconfirmed response')
                    self.start_stream()
                    self.wfile.write(bytes(result)+b'\n')
                    return
                if line.startswith(b'data: '):
                    chunk = json.loads(line[6:])
                    finished |= any(c.get('finish_reason') in ('stop','tool_calls')
                                    for c in chunk.get('choices',[]))
            lab.ledger.record(step,rid,None)
            self.send_error(409,'interrupted stream')
