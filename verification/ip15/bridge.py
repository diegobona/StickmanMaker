"""IP15 lab only. One job, one SQLite file. No external URL or credentials."""
import base64
from contextlib import closing
from hashlib import sha256
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler
import json
import re
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web/animation'))
import workshop
from ledger import HELIUM


def digest(data):
    return sha256(data).hexdigest()


def canonical(data):
    return json.dumps(data, sort_keys=True, separators=(',', ':')).encode()


def units(cny):
    return round(cny * 1_000_000_000)


class Paused(Exception):
    pass


class Ledger:
    """Claim before sending, including on restart. Unknown charges stay reserved."""

    def __init__(self, db, seconds, inspect=False):
        self.db = db
        self.plan = workshop.budget(seconds, inspect)
        with closing(sqlite3.connect(db)) as con, con:
            con.execute('CREATE TABLE IF NOT EXISTS plan (id INTEGER PRIMARY KEY, value BLOB)')
            con.execute('INSERT OR IGNORE INTO plan VALUES (1,?)', (canonical(self.plan),))
            if con.execute('SELECT value FROM plan').fetchone()[0] != canonical(self.plan):
                raise Paused("budget changed on resume")
            con.execute('''CREATE TABLE IF NOT EXISTS calls
                         (step TEXT PRIMARY KEY, amount INTEGER, receipt TEXT UNIQUE,
                          response BLOB, settled INTEGER NOT NULL DEFAULT 0)''')

    def claim(self, step, amount):
        with closing(sqlite3.connect(self.db)) as con, con:
            con.execute('BEGIN IMMEDIATE')
            row = con.execute('SELECT response FROM calls WHERE step=? AND settled=1', (step,)).fetchone()
            if row:
                return row[0]
            if con.execute('SELECT 1 FROM calls WHERE settled=0').fetchone():
                raise Paused("unsettled request")
            spent = con.execute('SELECT COALESCE(sum(amount),0) FROM calls').fetchone()[0]
            if amount <= 0 or spent + amount > units(self.plan['production']):
                raise Paused("budget")
            con.execute('INSERT INTO calls(step,amount) VALUES (?,?)', (step, amount))

    def record(self, step, receipt, response):
        if not receipt:
            return
        with closing(sqlite3.connect(self.db)) as con, con:
            con.execute('UPDATE calls SET receipt=?,response=? WHERE step=? AND receipt IS NULL',
                        (receipt,response,step))

    def reconcile(self, bills):
        # A late receipt can unlock saved output, but never a partial command.
        with closing(sqlite3.connect(self.db)) as con, con:
            for rid, in con.execute('SELECT receipt FROM calls WHERE settled=0 AND response IS NOT NULL'):
                amount = bills.get(rid)
                if isinstance(amount,int) and amount >= 0:
                    con.execute('UPDATE calls SET amount=?,settled=1 WHERE receipt=?',(amount,rid))

    def totals(self):
        with closing(sqlite3.connect(self.db)) as con:
            return con.execute('SELECT count(*),COALESCE(sum(amount),0),COALESCE(sum(settled),0) FROM calls').fetchone()


def prepare(request, media):
    """Translate LocalOpenAIAgentConfig to the existing chat transport.

    Tool messages are text-only here. Add media after all tool results, never
    between an assistant tool call and its corresponding result(s).
    """
    if request['model'] != HELIUM or not request['stream']:
        raise ValueError('model or stream')
    payload = dict(request)
    requested = payload.pop('max_completion_tokens', None) or workshop.OUTPUT
    payload['max_tokens'] = min(requested, workshop.OUTPUT)
    if payload.get('tools') and payload.get('tool_choice') == 'none':
        payload['tool_choice'] = 'auto'
    messages = list(request['messages'])
    # Only a fresh preview from the job's registered tool can supply bytes.
    for msg in reversed(messages):
        if msg['role'] != 'tool':
            break
        if msg.get('name') != 'preview':
            continue
        match = re.search(r'preview-sha256=([a-f0-9]{64})\b', str(msg['content']))
        if not match:
            raise Paused('preview missing')
        key = match[1]
        path = media / (key + '.png')
        if path.is_symlink() or not path.is_file():
            raise Paused('unregistered preview')
        image = path.read_bytes()
        if digest(image) != key:
            raise Paused('stale preview')
        url = 'data:image/png;base64,' + base64.b64encode(image).decode()
        messages.append(dict(role='user', content=[
            dict(type='text', text='Rendered preview for '+msg['tool_call_id']),
            dict(type='image_url', image_url=dict(url=url))]))
        break
    return dict(payload, messages=messages)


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
