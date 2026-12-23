"""Stable SDK request layout and receipt-only diagnostics. Never save prompt bodies here."""
import hashlib
import json
import math
import re

from ledger import read, HELIUM, HELIUM_OUTPUT, HELIUM_RATES
from workshop import turns, model_reserve

_TIME = r'\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)'
_TOOL_CLOCK = re.compile(r'\ACreated At: '+_TIME+r'\nCompleted At: '+_TIME+
                         r'\n(?=Tool response for \w+:\n\x60{3}json\n)')
_SDK_CLOCK = re.compile(r'\n*<ADDITIONAL_METADATA>\nThe current local time is: '+_TIME+
                        r'\.\n</ADDITIONAL_METADATA>\s*\Z')


def wire(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def fingerprint(value):
    return hashlib.sha256(wire(value)).hexdigest()


def stable(payload):
    # Only the SDK's generated clock envelope may vary. Never edit the script,
    # quoted tool output, function arguments, role order or image data.
    messages = []
    for msg in payload['messages']:
        content = msg.get('content')
        if msg['role'] == 'tool' and isinstance(content, str):
            msg = dict(msg, content=_TOOL_CLOCK.sub('',content))
        elif msg['role']=='user':
            if isinstance(content,str):
                msg=dict(msg,content=_SDK_CLOCK.sub('',content))
            elif isinstance(content,list):
                msg=dict(msg,content=[dict(p,text=_SDK_CLOCK.sub('',p['text']))
                         if p.get('type')=='text' else p for p in content])
        messages.append(msg)
    result = dict(payload, messages=messages)
    if payload.get('tools'):
        result['tools'] = sorted(payload['tools'], key=lambda t: t.get('function', {}).get('name', ''))
    return result


def with_portraits(payload, tail, history):
    """Project a request without mutating SDK history or detaching a tool result."""
    messages=list(payload['messages'])
    # Resumed pre-IP20i sessions may still contain the originals in the brief.
    # Match only that opening user message, never a later preview of the same image.
    for i,msg in enumerate(messages[:history]):
        if msg['role']!='user':
            continue
        content=msg.get('content')
        if isinstance(content,list):
            urls={p['image_url']['url'] for p in tail['content'] if p['type']=='image_url'}
            parts=[p for p in content if p['type']!='image_url' or p['image_url']['url'] not in urls]
            if parts and len(parts)!=len(content):
                messages[i]=dict(msg,content=parts)
        break
    messages.append(tail)
    return dict(payload,messages=messages)


def trace(payload, previous, history=None, *, portraits=False):
    """Measure identical *whole sections*, not the provider's internal cache keys."""
    sections = {k:v for k,v in payload.items() if k not in ('messages', 'tools')}
    parts = [fingerprint(sections), fingerprint(payload.get('tools'))]
    parts.extend(fingerprint(m) for m in payload['messages'])
    old = previous.get('parts', []) if previous else []
    common = next((i for i,(a,b) in enumerate(zip(old,parts)) if a != b), min(len(old),len(parts)))
    if not old:
        reason = '首轮' if previous is None else '上轮未记录'
    elif common < 2:
        reason = ('参数变化', '工具变化')[common]
    elif common == len(old):
        reason = '完整复用' if common == len(parts) else '只追加消息'
    elif (portraits and previous.get('portraits') and common==len(old)-1
          and common==previous['history']+2 and old[-1]==parts[-1]):
        reason = '历史追加，角色图后置'
    elif common == previous.get('history',len(old))+2:
        reason = '历史一致，临时预览或提示变化'
    elif common == len(parts):
        reason = '历史缩短'
    else:
        reason = '第%d条消息变化' % (common-1)
    return dict(parts=parts, common=max(0, common-2), count=len(parts)-2, change=reason, portraits=portraits,
                history=len(parts)-2 if history is None else history)


def request_reserve(folder, payload, prefix):
    """Price the full output and uncached input. Only match persistent SDK history.

    Measured prompt tokens also include the old transient views, so using them
    for the shared part errs high. Charge the new views and portraits in full.
    """
    messages=payload['messages']
    sizes=[]
    for i,msg in enumerate(messages):
        parts=msg.get('content')
        if not isinstance(parts,list):
            sizes.append(len(wire(msg)))
            continue
        # The workspace bounds generated previews to 1536px. Keep the larger
        # allowance for original portraits and any image in persisted history.
        preview=prefix['history']<=i<len(messages)-int(prefix['portraits'])
        sizes.append(len(wire(dict(msg,content=[])))+sum(
            (2048 if preview else 8192) if p['type']=='image_url' else len(wire(p))
            for p in parts))
    total=len(wire(payload.get('tools',[])))+sum(sizes)
    for path in reversed(turns(folder)):
        bill=folder/'charges'/path.name
        if not bill.is_file():
            continue
        prev=read(path)
        prior=prev.get('prefix',{})
        n=prior.get('history',0)
        measured=(prev.get('usage') or {}).get('prompt_tokens')
        if (not prev.get('done') or prev.get('requested')!=HELIUM or not prev.get('request_id')
                or type(measured) is not int or measured<=0 or not 0<n<=prefix['history']
                or prior.get('parts',[])[:2+n]!=prefix['parts'][:2+n]):
            continue
        charge=read(bill)
        if charge.get('state')=='settled' and charge.get('request_id')==prev['request_id']:
            total=min(total,measured+sum(sizes[n:]))
            break
    return model_reserve([],extra_input=total,sdk=True)


def affordable_output(reserve,balance,limit):
    # reserve already includes all 32,768 output tokens, rounded up.
    shortfall=math.ceil((reserve-balance)*1_000_000/HELIUM_RATES[1])
    return max(0,min(limit,HELIUM_OUTPUT-shortfall))


def report(folder):
    rows = []
    seen = set()
    for path in turns(folder):
        info = read(path)
        prefix = info.get('prefix', {})
        usage = info.get('usage') or {}
        details = usage.get('prompt_tokens_details') or {}
        hits = details.get('cached_tokens_details') or {}
        bill = folder/'charges'/path.name
        charge = read(bill) if bill.is_file() else {}
        row = dict(turn=int(path.stem[5:]), change=prefix.get('change'), common=prefix.get('common'),
                   messages=prefix.get('count'), text=details.get('text_tokens'), image=details.get('image_tokens'),
                   prompt=usage.get('prompt_tokens'), cached=details.get('cached_tokens'),
                   output=usage.get('completion_tokens'))
        for part in ('text','image'):
            row[part+'Hit']=hits.get(part+'_tokens',0 if row['cached']==0 else None)
        rid=info.get('request_id')
        if rid and rid in seen:
            continue
        seen.add(rid)
        if charge.get('state') in ('settled', 'refunded') and charge.get('request_id')==rid:
            row['paid'] = charge['cny']
        # Historical CNY per million tokens, for diagnosis only. Missing != zero.
        if all(isinstance(row[k], int) for k in ('prompt','cached','output')) and 0 <= row['cached'] <= row['prompt']:
            row['estimate'] = ((row['prompt']-row['cached'])*1.05 + row['cached']*.0525 + row['output']*5.25)/1e6
        rows.append(row)
    known = [r for r in rows if isinstance(r['prompt'],int) and isinstance(r['cached'],int)
             and 0 <= r['cached'] <= r['prompt']]
    total = sum(r['prompt'] for r in known)
    return dict(rows=rows, measured=len(known), prompt=total, cached=sum(r['cached'] for r in known),
                estimated=sum(r.get('estimate',0) for r in known), estimates=sum('estimate' in r for r in rows),
                paid=sum(r.get('paid',0) for r in rows),
                pending=sum('paid' not in r for r in rows))
