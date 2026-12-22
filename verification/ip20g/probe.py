"""Standalone short-response cache experiment. No website jobs, tools, or video output."""
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, build_opener

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'web/animation'))
from artwork import identify
from ledger import HELIUM, provider
from reply import events
from runner import NoRedirect, save
from studio_begin import credential

STORE = ROOT/'.tools/ip20g'
LIMIT = .50
MAX_OUTPUT = 512
ORDER = ('ABDC','BCAD','CDBA','DACB')
PHOTO = ROOT/'web/public/characters/v1/boss.png'
DATA = base64.b64encode(PHOTO.read_bytes()).decode()
CHAT = '/v1/chat/completions'
NATIVE = f'/v1beta/models/{HELIUM}:streamGenerateContent?alt=sse'


def prompt(group, turn, tag):
    # The tag is deliberately early so two arms cannot share a long prefix.
    # Fixed synthetic history, independent of provider responses.
    content = [('user',[f'{tag} | Read-only context test. The optional picture is a cast reference. '
                        'Do not draw, code, or analyze. Reply only OK.'])]
    if group in 'BD':
        content[0][1].append(None)
    content += [('assistant',['OK']),('user',['Synthetic animation cue register (ID,tick,x,y,angle,opacity).\n'+
                ''.join(f'{i:03},{i*2:03},{i*23%991:03},{i*5%947:03},{i*9%360:03},{i*3%101:03}\n'
                        for i in range(450))])]
    for n in range(1,turn+1):
        content += [('assistant',['OK']),('user',[f'Check {n:02}. Acknowledge with OK only.'])]
    if group=='C':
        content[-1][1].append(None)
    if group=='D':
        def native(part):
            return {'text':part} if part is not None else {'inlineData':{'mimeType':'image/png','data':DATA}}
        return NATIVE,dict(generationConfig={'maxOutputTokens':MAX_OUTPUT},
            contents=[dict(role='model' if role=='assistant' else role,parts=list(map(native,parts)))
                      for role,parts in content])
    def chat(part):
        return dict(type='text',text=part) if part is not None else dict(type='image_url',
            image_url=dict(url='data:image/png;base64,'+DATA))
    return CHAT,dict(model=HELIUM,stream=True,stream_options={'include_usage':True},max_tokens=MAX_OUTPUT,
        messages=[dict(role=role,content=parts[0] if len(parts)==1 else list(map(chat,parts)))
                  for role,parts in content])


def wire(payload):
    return json.dumps(payload,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()


def reserve(body):
    # Upper allowance per byte of non-image JSON plus image tiles and framing.
    text=len(body.replace(DATA.encode(),b''))
    return round(((text+2048+(8192 if DATA.encode() in body else 0))*1.32+MAX_OUTPUT*5.25)/1e6+.001,6)


def run_one(key,path,body,row,file):
    request=Request('https://api.tu-zi.com'+path,body,headers={
        'Authorization':'Bearer '+key.decode(),'Content-Type':'application/json','User-Agent':'StickmanPilot/1.0'})
    start=time.monotonic()
    reply=''
    try:
        with build_opener(NoRedirect()).open(request,timeout=90) as response:
            row.update(http=response.status,request_id=identify(response.headers))
            save(file,row)
            for e in events(response,{}):
                if e.get('error'):
                    row['error']='provider'
                for item in e.get('choices',[]):
                    reply+=(item.get('delta') or item.get('message') or {}).get('content') or ''
                    if item.get('finish_reason'):
                        row['finish']=item['finish_reason']
                for item in e.get('candidates',[]):
                    for part in (item.get('content') or {}).get('parts',[]):
                        if not part.get('thought'):
                            reply+=part.get('text','')
                    if item.get('finishReason'):
                        row['finish']=item['finishReason']
                if e.get('usageMetadata'):
                    u=e['usageMetadata']
                    row.update(prompt=u.get('promptTokenCount'),hit=u.get('cachedContentTokenCount'),
                               output=u.get('candidatesTokenCount',0)+u.get('thoughtsTokenCount',0),
                               image=sum(p['tokenCount'] for p in u.get('promptTokensDetails',[]) if p['modality']=='IMAGE'))
                if e.get('usage'):
                    u=e['usage']
                    extra=u.get('prompt_tokens_details') or {}
                    row.update(prompt=u.get('prompt_tokens'),hit=extra.get('cached_tokens'),
                               output=u.get('completion_tokens'),image=extra.get('image_tokens'))
            row['ok']=reply.strip()=='OK'
    except HTTPError as exc:
        row.update(http=exc.code,request_id=identify(exc.headers),error='http')
    except Exception as exc:
        row['error']=type(exc).__name__
    finally:
        row['seconds']=round(time.monotonic()-start,3)
        save(file,row)


def settle(key,rate,file,row):
    if 'paid' in row:
        return
    rid=row.get('request_id')
    if not rid:
        raise SystemExit('Missing receipt. No further POST.')
    for delay in (0,1,2,4,8,12):
        time.sleep(delay)
        try:
            lines=provider(key,'log/token?'+urlencode(dict(request_id=rid,type=2,model_name=HELIUM,
                                                            p=1,page_size=1)))['items']
        except (OSError,ValueError,KeyError):
            continue
        for line in lines:
            if line['request_id']!=rid or line['model_name']!=HELIUM:
                continue
            info=json.loads(line['other'])
            state=info.get('billing_log_status')
            if state not in ('settled','refunded'):
                continue
            row.update(state=state,paid=round(rate*line['quota'],9) if state=='settled' else 0,
                       billPrompt=line['prompt_tokens'], billOutput=line['completion_tokens'],
                       billHit=info.get('cache_tokens'),billImage=info.get('input_image_tokens'))
            save(file,row)
            return
    raise SystemExit('Pending receipt. No further POST.')


def main():
    os.umask(0o077)
    if sys.argv[1:] not in (['--paid'],['--settle']):
        for g in 'ABCD':
            path,p=prompt(g,8,'123456789'+g)
            b=wire(p)
            assert b.count(DATA.encode())==int(g!='A')
            print(g,path,len(b),reserve(b))
        return
    import fcntl
    STORE.mkdir(exist_ok=True,parents=True)
    with (STORE/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        key=credential()
        cfg=provider(key,'status')
        rate=cfg['usd_exchange_rate']/cfg['quota_per_unit']
        if abs(rate-.0000014)>1e-12:
            raise SystemExit('Rate changed')
        meta=STORE/'plan.json'
        if not meta.exists():
            save(meta,dict(tags={g:str(100000000000+secrets.randbelow(900000000000)) for g in 'ABCD'},
                           photo=hashlib.sha256(PHOTO.read_bytes()).hexdigest()))
        plan=json.loads(meta.read_bytes())
        if plan['photo']!=hashlib.sha256(PHOTO.read_bytes()).hexdigest():
            raise SystemExit('Photo changed')
        spent=0
        for n in range(1,9):
            for g in ORDER[(n-1)%4]:
                path,p=prompt(g,n,plan['tags'][g])
                body=wire(p)
                sha=hashlib.sha256(body).hexdigest()
                file=STORE/f'{n:02}-{g}.json'
                fresh=not file.exists()
                if fresh:
                    if sys.argv[1]=='--settle' or spent+reserve(body)>LIMIT:
                        return
                    row=dict(group=g,turn=n,started=time.time(),digest=sha,held=reserve(body))
                    with file.open('x') as f:
                        json.dump(row,f)
                    run_one(key,path,body,row,file)
                else:
                    row=json.loads(file.read_bytes())
                    if row['digest']!=sha:
                        raise SystemExit('Payload changed')
                settle(key,rate,file,row)
                spent=round(spent+row['paid'],9)
                if fresh:
                    print(g,n,row.get('http'),row.get('finish'),row.get('ok'),row.get('prompt'),
                          row.get('hit'),row.get('billPrompt'),row.get('billHit'),row['seconds'],row['paid'],spent,flush=True)
                if row.get('error') or row['paid']>row['held'] or row['state']!='settled':
                    raise SystemExit('Unexpected receipt. Stopped.')


if __name__=='__main__':
    main()
