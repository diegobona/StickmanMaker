"""Per-job SDK request reservations and registered tool images. No network I/O."""
import base64
from contextlib import closing
from hashlib import sha256
import json
import re
import sqlite3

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


class PreviewHistory:
    """Keep references, not image buffers. A new render starts a fresh comparison."""
    def __init__(self):
        self.recent={}
        self.seen=set()
        self.repeated=False
        self.loop=False

    def compare(self, results, current):
        viewing=bool(current) and all(m.get('name') in ('preview','compare_views') for m in results)
        if not viewing:
            self.seen.clear()
            self.repeated=False
        repeated=viewing and current.keys()<=self.seen
        self.loop=repeated and self.repeated
        self.repeated=repeated
        # Keep the preceding view for a side-by-side comparison. Do not
        # carry an entire image purchase or a failed preview into a new turn.
        previous={k:v for k,v in self.recent.items() if k not in current} if viewing else {}
        self.recent=current if not any(m.get('name') in ('prepare_assets','collect_assets') for m in results) else {}
        if viewing:
            self.seen.update(current)
        return previous


def prepare(request, media, history=None):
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
    # The SDK may append the resume message after pending tool results.
    end = len(messages)
    if end and messages[-1]['role'] == 'user':
        end -= 1
    start = end
    while start and messages[start-1]['role'] == 'tool':
        start -= 1
    # Preserve the order of multiple tool results. Never parse shell stdout
    # as an attachment. The preview tool writes its own first line.
    current={}
    for msg in messages[start:end]:
        if msg.get('name') not in ('preview','compare_views','run_and_preview','edit_and_preview','prepare_assets','collect_assets'):
            continue
        content = str(msg['content'])
        # Local SDK wraps the tool result in a timestamped JSON block.
        if content.startswith('Created At:'):
            try:
                block = content.split('```json\n',1)[1].lstrip()
                value = json.JSONDecoder().raw_decode(block)[0]['result']
                content = value[0] if isinstance(value,list) else value
                if not isinstance(content,str):
                    raise Paused('invalid preview metadata')
            except (KeyError,ValueError,IndexError,TypeError) as exc:
                raise Paused('invalid preview metadata') from exc
        if content.startswith('Cannot open preview:'):
            continue
        match = re.fullmatch(r'preview-sha256=([a-f0-9]{64}(?:,[a-f0-9]{64})*)', content.split('\n',1)[0])
        if not match:
            raise Paused('preview missing')
        for n,key in enumerate(match[1].split(','),1):
            current.setdefault(key,[]).append(f"Preview {n} for "+msg['tool_call_id'])
    previous=history.compare(messages[start:end],current) if history else {}
    for key,labels in (current|previous).items():
        path = media / (key + '.png')
        if path.is_symlink() or not path.is_file():
            raise Paused('unregistered preview')
        image = path.read_bytes()
        if digest(image) != key:
            raise Paused('stale preview')
        url = 'data:image/png;base64,' + base64.b64encode(image).decode()
        prefix='Previous view for comparison only: ' if key in previous else ''
        messages.append(dict(role='user', content=[
            dict(type='text', text=prefix+', '.join(labels)),
            dict(type='image_url', image_url=dict(url=url))]))
    if history and history.repeated:
        messages.append(dict(role='user',content=(
            '工作室提示：这些画面已经查看过，内容没有变化。请利用对比结果直接修改、查看新的局部，'
            '或完成输出。已交付且无具体修改时请结束。')))
    return dict(payload, messages=messages)
