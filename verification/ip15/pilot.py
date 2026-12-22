"""Opt-in isolated IP15e pilot. No import-time generation, no website changes."""
import argparse
import asyncio
import base64
from concurrent.futures import ThreadPoolExecutor
import io
import json
import os
from pathlib import Path
import secrets
import threading
import time
import urllib.request
import uuid

from bridge import Bridge, HELIUM, Ledger, Paused, canonical, digest, prepare, units, workshop
from http.server import ThreadingHTTPServer
import artwork
import batch
import ledger
import studio_api
import studio_run
from runner import save
from studio_begin import credential


HOME = Path.home()/'.local/share/stickman-local-5194'


def event(label, **data):
    print(json.dumps(dict(at=round(time.time(),2),event=label,**data),ensure_ascii=False),flush=True)


def stream_result(msg, info):
    """Deliver only completed and parsed calls. Retain usage in SDK history."""
    packet = dict(id='chatcmpl-'+info['label'],object='chat.completion.chunk',
                  created=int(info['started']),model=HELIUM)
    def emit(choices, **extra):
        return b'data: '+canonical(dict(packet,choices=choices,**extra))+b'\n\n'
    delta = dict(role='assistant')
    if msg.get('content'):
        delta['content']=msg['content']
    if msg.get('tool_calls'):
        delta['tool_calls']=[dict(c,index=i) for i,c in enumerate(msg['tool_calls'])]
    end='tool_calls' if 'tool_calls' in delta else 'stop'
    return (emit([dict(index=0,delta=delta,finish_reason=None)])+
            emit([dict(index=0,delta={},finish_reason=end)])+
            emit([],usage=info.get('usage',{}))+b'data: [DONE]\n\n')


class Job:
    def __init__(self, root):
        self.root=root
        self.work=root/'work'
        self.cfg=ledger.read(root/'input.json')
        self.db=Ledger(root/'cost.sqlite',self.cfg['seconds'])
        self.lock=threading.RLock()
        self.stopped=False
        self.key=credential()
        cfg=ledger.provider(self.key,'status')
        self.rate=cfg['usd_exchange_rate']/cfg['quota_per_unit']

    def reconcile(self, label):
        info=ledger.read(self.root/'calls'/(label+'.json'))
        rid=info.get('request_id')
        if not rid:
            raise Paused('missing request ID')
        path=self.root/'charges'/(label+'.json')
        if path.exists():
            return rid,ledger.read(path)['cny']
        for delay in (0,1,2,4,8,12):
            time.sleep(delay)
            try:
                bill=ledger.charge(self.key,rid,self.rate,info['requested'])
            except (OSError,ValueError,KeyError):
                continue
            if bill:
                save(path,dict(bill,request_id=rid,label=label))
                return rid,bill['cny']
        raise Paused('pending charge')

    def model(self, raw):
        if self.stopped:
            raise Paused('paused')
        # A failed preview tool may only send diagnostics, never stale bytes.
        clean=dict(raw,messages=[dict(m,name='preview_error') if m.get('name')=='preview'
                   and 'preview-sha256=' not in str(m.get('content')) else m for m in raw['messages']])
        payload=prepare(clean,self.root/'media')
        # A tool batch can return multiple previews. On session resumption the
        # SDK appends a user message after the pending tool results.
        messages=clean['messages']
        recent=messages[:-1] if messages[-1]['role']=='user' else messages
        for item in reversed(recent):
            if item['role']!='tool':
                break
            if item.get('name')=='preview':
                attachment=prepare(dict(clean,messages=[item]),self.root/'media')['messages'][-1]
                if attachment not in payload['messages']:
                    payload['messages'].append(attachment)
        body=json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()
        step=digest(body)
        # Charge image tile allowance, not one token per base64 byte.
        estimate=[dict(m,content=m.get('content') or '') for m in payload['messages']]
        extra=len(canonical(payload.get('tools',[])))+sum(
            len(canonical(m['tool_calls'])) for m in estimate if m.get('tool_calls'))
        reserve=workshop.model_reserve(estimate,extra_input=extra)
        cached=self.db.claim(step,units(reserve))
        if cached is not None:
            return cached
        label='turn-%03d'%(len(list((self.root/'calls').glob('turn-*.json')))+1)
        receipt=self.root/'calls'/(label+'.json')
        info=dict(label=label,started=time.time(),requested=HELIUM,events=0,characters=0,
                  reservedCny=reserve,bodyBytes=len(body),step=step,
                  previews=[digest(base64.b64decode(p['image_url']['url'].split(',')[1]))
                            for m in payload['messages'] if isinstance(m.get('content'),list)
                            for p in m['content'] if p.get('type')=='image_url'])
        save(receipt,info)
        event(label,phase='request',bytes=len(body),previews=len(info['previews']))
        req=urllib.request.Request('https://api.tu-zi.com/v1/chat/completions',body,
            headers={'Authorization':'Bearer '+self.key.decode(),'Content-Type':'application/json',
                     'User-Agent':'StickmanPilot/1.0'})
        try:
            with studio_api.connect(req,info) as resp:
                info.update(request_id=artwork.identify(resp.headers),http_status=resp.status)
                save(receipt,info)
                msg=studio_api.collect(resp,info,lambda part:save(self.root/(label+'.partial.json'),part))
                if not info.get('done'):
                    raise Paused('incomplete stream')
                save(self.root/(label+'.json'),msg)
        finally:
            info.update(seconds=round(time.time()-info['started'],2))
            save(receipt,info)
            rid,fee=self.reconcile(label)
        reply=stream_result(msg,info)
        self.db.record(step,rid,reply)
        self.db.reconcile({rid:units(fee)})
        event(label,phase='billed',seconds=info['seconds'],cost=fee,total=self.db.totals()[1]/1e9,
              tools=[c['function']['name'] for c in msg.get('tool_calls',[])])
        return reply

    def images(self,prompts):
        ratio=self.cfg['ratio']
        prompts=list(dict.fromkeys(p.strip() for p in prompts if p.strip()))
        if not prompts:
            return 'Provide image descriptions'
        saved=self.root/'images.json'
        index=ledger.read(saved) if saved.exists() else {}
        fresh=[p for p in prompts if p not in index]
        if fresh:
            step='images-'+digest(canonical(fresh))
            keep=workshop.model_reserve([])
            if self.db.totals()[1]+units(len(fresh)*artwork.PER_IMAGE+keep)>units(self.db.plan['production']):
                return 'Insufficient remaining image budget. Use available assets.'
            self.db.claim(step,units(len(fresh)*artwork.PER_IMAGE))
            for p in fresh:
                index[p]=len(index)+1
            save(saved,index)
            def one(p):
                i=index[p]
                label='image-%02d'%i
                try:
                    artwork.generate(self.root,self.key,i,p,ratio,0)
                except Exception:
                    event(label,phase='image_error')
                rid,cost=self.reconcile(label)
                event(label,phase='billed',cost=cost)
                return rid,units(cost)
            with ThreadPoolExecutor(2) as pool:
                bills=list(pool.map(one,fresh))
            ticket=digest(canonical(bills))
            self.db.record(step,ticket,b'ok')
            self.db.reconcile({ticket:sum(fee for _,fee in bills)})
        result=[]
        for p in prompts:
            info=ledger.read(self.root/'calls'/('image-%02d.json'%index[p]))
            name=info.get('asset')
            if name:
                out=self.work/name
                if not out.exists():
                    with out.open('xb') as f:
                        f.write((self.root/'art'/name).read_bytes())
                        os.fchmod(f.fileno(),0o644)  # sandbox runs as nobody
                result.append('/work/'+name)
            else:
                result.append('unavailable')
        return json.dumps(result)

    def tools(self):
        def shell(command:str)->str:
            with self.lock:
                if self.stopped:
                    return 'paused'
                log=studio_run.execute(self.work,command)
                n=len(list(self.root.glob('exec-*.json')))+1
                save(self.root/f'exec-{n:03}.json',dict(log=log))
                event('shell',n=n,status=log.splitlines()[0],movie=(self.work/'movie.mp4').is_file())
                return log
        shell.__doc__=studio_api.TOOLS[0]['function']['description'].replace('一次提交全部制作和执行命令，','可分次操作，')

        def generate_images(prompts:list[str])->str:
            """按需生成原创静态图，每个描述一张，返回工作室路径。只传独立画面描述。"""
            with self.lock:
                if self.stopped:
                    raise Paused('paused')
                try:
                    return self.images(prompts)
                except Exception:
                    self.stopped=True
                    raise

        def preview(path:str)->str:
            """查看 /work 中的 PNG 或 JPEG 图，可为多帧拼图。工具结果会附上实际画面。"""
            with self.lock:
                try:
                    data=studio_run.media(self.work,path,32*1024*1024)
                    with artwork.pillow().open(io.BytesIO(data),formats=['PNG','JPEG']) as im:
                        im.thumbnail((1536,1536))
                        buf=io.BytesIO()
                        im.convert('RGB').save(buf,format='PNG')
                    image=buf.getvalue()
                    key=digest(image)
                    (self.root/'media'/(key+'.png')).write_bytes(image)
                    event('preview',size=len(image),sha=key[:12])
                    return 'preview-sha256='+key
                except (ValueError,OSError) as e:
                    return 'Cannot open preview: '+type(e).__name__
        return [shell,generate_images,preview]


class Endpoint(Bridge):
    def do_POST(self):
        if self.path!=self.server.route+'/chat/completions':
            return self.send_error(404)
        job=self.server.job
        try:
            raw=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            with job.lock:
                result=job.model(raw)
        except Exception as exc:
            job.stopped=True
            event('stop',error=type(exc).__name__,reason=str(exc)[:100] if isinstance(exc,Paused) else '')
            return self.send_error(409)
        self.start_stream()
        self.wfile.write(result)


async def run(root,resume=False):
    import google.antigravity as ag
    job=Job(root)
    studio_run.verify_runtime(job.work)
    with ThreadingHTTPServer(('127.0.0.1',0),Endpoint) as proxy:
        proxy.job=job
        proxy.route='/'+secrets.token_hex(24)+'/v1'
        threading.Thread(target=proxy.serve_forever,daemon=True).start()
        options={}
        if resume:
            db,=(root/'sessions').glob('*.db')
            options=dict(conversation_id=db.stem,
                         session_continuation_mode=ag.types.SessionContinuationMode.RESUME)
        cfg=ag.LocalOpenAIAgentConfig(**options,
            base_url=f'http://127.0.0.1:{proxy.server_port}'+proxy.route,model=HELIUM,
            save_dir=str(root/'sessions'),workspaces=[str(root/'empty')],app_data_dir=str(root/'app'),
            capabilities=ag.CapabilitiesConfig(enabled_tools=[],enable_subagents=False),
            tools=job.tools(),retry_config=ag.RetryConfig(api_retry=ag.ModelAPIRetryConfig(max_retries=0),
                model_output_retry=ag.ModelOutputRetryConfig(max_retries=0)),
            system_instructions=ag.types.CustomSystemInstructions(text=(
                '你是本片唯一创作者，自主决定制作方案并通过工作室工具实际交付成片。'
                '工作区 /work 持久化，可多次调用工具。单次输出上限32768 tokens，长文件可分次追加。'
                '请用 preview 看实际合成效果，按需自主修正。完成后简短报告成果。')))
        async with ag.Agent(cfg) as agent:
            result=await agent.chat('继续尚未完成的任务，沿用工作区和已有成果。' if resume else job.cfg['prompt'])
            answer=await result.text()
            save(root/'answer.json',dict(text=answer,session=agent.conversation_id))
        proxy.shutdown()


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--paid',action='store_true',required=True)
    p.add_argument('--resume',action='store_true')
    p.add_argument('input',type=Path)
    p.add_argument('result',type=Path)
    args=p.parse_args()
    os.umask(0o077)
    spec=ledger.read(args.input)
    assert spec['seconds']==60 and workshop.budget(spec['seconds'])['limit']==3
    if args.resume:
        root=Path((args.result/'workspace.txt').read_text())
        assert root.resolve().parent.parent==HOME/'animation-jobs' and ledger.read(root/'input.json')==spec
        assert not (root/'answer.json').exists()
    else:
        root=HOME/'animation-jobs'/secrets.token_hex(32)/str(uuid.uuid4())
        args.result.mkdir(parents=True,exist_ok=False)
        (args.result/'workspace.txt').write_text(str(root))
        for name in ('work','calls','charges','empty','app','sessions','art','media'):
            (root/name).mkdir(parents=True)
        (root/'work').chmod(0o755)
        os.chown(root/'work',65534,65534)
        save(root/'input.json',spec)
    start=time.time()
    prefix=f'resume-{int(start)}-' if args.resume else ''
    save(root/(prefix+'started.json'),dict(at=start))
    try:
        asyncio.run(run(root,args.resume))
    finally:
        elapsed=round(time.time()-start,2)
        save(root/(prefix+'elapsed.json'),dict(seconds=elapsed))
        event('exit',seconds=elapsed)
