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


NO_EDIT='Cannot open preview: identical edits skipped. No command executed.'


def tool_text(msg):
    """Unwrap the SDK envelope. Only preview tools can register image hashes."""
    content=str(msg['content'])
    if not content.startswith('Created At:'):
        return content
    try:
        block=content.split('```json\n',1)[1].lstrip()
        result=json.JSONDecoder().raw_decode(block)[0]
        if isinstance(result,dict) and result.get('error'):
            return None
        value=result['result']
        content=value[0] if isinstance(value,list) else value
        if not isinstance(content,str):
            raise Paused('invalid preview metadata')
        return content
    except (KeyError,ValueError,IndexError,TypeError) as exc:
        raise Paused('invalid preview metadata') from exc


class PreviewHistory:
    """Only repeated reads or proven no-ops can end a review. Keep hash references only."""
    def __init__(self,source=None):
        self.source=source
        self.recent=None
        self.seen=set()
        self.presented=set()
        self.explicit=set()
        self.repeated=False
        self.loop=False

    def select(self, results, current, skipped, together, explicit):
        viewing=bool(results) and all(
            m.get('name') in ('preview','compare_views','review_versions')
            or m.get('tool_call_id') in skipped for m in results)
        if not viewing or (not current and len(skipped)!=len(results)):
            self.seen.clear()
            self.presented=set(current)
            self.explicit.clear()
            self.loop=self.repeated=False
            return current
        repeated=current.keys()<=(self.explicit if explicit else self.seen)
        self.loop=repeated and self.repeated
        self.repeated=repeated
        selected={k:v for k,v in current.items() if explicit or k in together or k not in self.presented}
        if explicit:
            self.explicit.update(current)
        self.seen.update(current)
        self.presented.update(current)
        return selected

    def context(self,results,selected,latest):
        """Carry a focused reference for one step. Groups stay available by path."""
        prior,self.recent=self.recent,None
        if not self.source:
            return selected
        if len(latest)==1:
            path,key,label=latest[0]
            if key in selected:
                self.recent=(path,key,self.source(path),label)
        elif prior and results and all(m.get('name') in ('shell','write_part') for m in results):
            # Never parse command output as an image. Only restore registered,
            # unchanged files and explicitly distinguish them from a new render.
            try:
                if not all((tool_text(m) or '').startswith('exit 0\n') for m in results):
                    return selected
            except Paused:
                return selected
            path,key,stamp,label=prior
            if stamp and stamp==self.source(path):
                selected={key:['上次预览（非本次渲染） · '+label]}
        return selected


def view_order(content,asset,review):
    """Decode only our tool header, including old two-field version records."""
    lines=content.split('\n',3)
    pos,marker=(2,'Preview order: ') if asset else (1,'Review order: ' if review else 'View order: ')
    if len(lines)<=pos or not lines[pos].startswith(marker):
        return []
    try:
        rows=json.loads(lines[pos][len(marker):])
        if asset:
            return [(p,'current',[],False) for p in rows]
        return [(p,version,*(details or [[],False])) for p,version,*details in rows]
    except (TypeError,ValueError) as exc:
        raise Paused('invalid preview metadata') from exc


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
    skipped=set()
    latest=[]
    together=set()
    explicit=False
    for msg in messages[start:end]:
        if msg.get('name') not in ('preview','compare_views','review_versions','run_and_preview','edit_and_preview','batch_edit_and_preview','prepare_assets','collect_assets'):
            continue
        content = str(msg['content'])
        # Earlier SDK sessions can end on a failed asset collection with only
        # error metadata. Preserve the tool message, never attach error text.
        asset_tool=msg['name'] in ('collect_assets','prepare_assets')
        if asset_tool and 'preview-sha256=' not in content and not content.startswith('Cannot open preview:'):
            continue
        content=tool_text(msg)
        if content is None:
            continue
        if content.startswith('Cannot open preview:'):
            if content==NO_EDIT:
                skipped.add(msg['tool_call_id'])
            continue
        match = re.fullmatch(r'preview-sha256=([a-f0-9]{64}(?:,[a-f0-9]{64})*)', content.split('\n',1)[0])
        if not match:
            raise Paused('preview missing')
        kind='生成素材' if asset_tool else '画面预览'
        review=content.partition('\n')[2].startswith('Review order: ')
        explicit|=review or msg['name']=='review_versions'
        order=view_order(content,asset_tool,review) if history else []
        keys=match[1].split(',')
        for n,key in enumerate(keys,1):
            label=f"Preview {n} for "+msg['tool_call_id']
            if n<=len(order):
                path,version,box,grid=order[n-1]
                label+=' · '+json.dumps(path,ensure_ascii=False)+' '+version
                if box:
                    label+=' box='+json.dumps(box,separators=(',',':'))
                if grid:
                    label+=' grid'
                if version=='current':
                    latest.append((path,key,label))
                if version=='previous':
                    together.update(keys[n-1:n+1])  # Previous immediately precedes its current view.
                elif box or grid:
                    together.add(key)
            current.setdefault(key,[]).append(f'{kind} · {label}' if history else label)
    selected=current
    if history:
        results=messages[start:end]
        selected=history.select(results,current,skipped,together,explicit)
        selected=history.context(results,selected,latest)
    for key,labels in selected.items():
        path = media / (key + '.png')
        if path.is_symlink() or not path.is_file():
            raise Paused('unregistered preview')
        image = path.read_bytes()
        if digest(image) != key:
            raise Paused('stale preview')
        url = 'data:image/png;base64,' + base64.b64encode(image).decode()
        messages.append(dict(role='user', content=[
            dict(type='text', text=', '.join(labels)),
            dict(type='image_url', image_url=dict(url=url))]))
    omitted=[label for k in current if k not in selected for label in current[k]]
    if omitted:
        messages.append(dict(role='user',content='已看过，画面未变，未重传：'+', '.join(omitted)
                             +'。需重新查看或比较版本请用 compare_views 的 review=true。'))
    if history and history.repeated:
        messages.append(dict(role='user',content=(
            '工作室提示：刚才重复查看或提交相同修改，内容没有变化。请利用对比结果直接修改、查看新的局部，'
            '或完成输出。已交付且无具体修改时请结束。')))
    return dict(payload, messages=messages)
