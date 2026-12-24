"""Single-response transport shared by both local animation models."""
import http.client
import io
import json
import re
import socket
import ssl
import time
import urllib.error
import urllib.request
from runner import NoRedirect, save
from reply import events, content, tag, ReplyError
from ledger import MODELS, HELIUM, bounded_timeout, input_allowance, receipt_ready
import artwork


def tool(name, desc, arg):
    return dict(type="function",function=dict(name=name,description=desc,
        parameters=dict(type="object",properties={arg:dict(type="string")},required=[arg])))


TOOLS = [
    tool("shell", """在隔离的离线工作室运行 Bash 命令，可读写文件、执行程序、制作媒体。/work 文件跨调用保留，进程和 /tmp 不保留。一次提交全部制作和执行命令，最长 900 秒。可使用多行脚本和 here document。工作室离线，无外部 API。可用工具清单：
Python 3.12 (python, python3)，Pillow、numpy、scipy、soundfile；Node 24 (@napi-rs/canvas)；ffmpeg 7 (libx264、AAC)；中文字体 /mnt/c/Windows/Fonts/msyhbd.ttc。
离线多语配音：from kokoro_onnx import Kokoro; k=Kokoro('/tts/model.onnx','/tts/voices.bin')。按每句原文匹配发音和音色，k.get_voices() 查看可用音色。k.create(text,voice=voice,lang=locale) 使用相应 eSpeak 语种，已有正确音素时使用 is_phonemes=True。不要因为工具说明使用中文而改写台词、字幕或切换到普通话。""","command"),
]

class StudioConnection(http.client.HTTPSConnection):
    """Keep quiet TCP sessions active. This cannot extend a provider's own deadline."""
    def connect(self):
        super().connect()
        self.sock.setsockopt(socket.SOL_SOCKET,socket.SO_KEEPALIVE,1)
        for opt,value in (("TCP_KEEPIDLE",30),("TCP_KEEPINTVL",15),("TCP_KEEPCNT",6)):
            if hasattr(socket,opt):
                self.sock.setsockopt(socket.IPPROTO_TCP,getattr(socket,opt),value)


class StudioHTTPS(urllib.request.HTTPSHandler):
    def https_open(self,req):
        return self.do_open(StudioConnection,req)


class Upload(io.BytesIO):
    """Let http.client send one fixed-length POST in bounded writes."""
    def __init__(self,body,deadline):
        super().__init__(body)
        self.deadline=deadline

    def read(self,size=-1):
        if self.deadline is not None:
            bounded_timeout(self.deadline,1200)
        return super().read(size)


def connect(request, info):
    # A failed sendall(bytes) cannot tell us how much reached the peer. With
    # a file body, bytes not yet read cannot possibly have been sent. Never
    # replay even the last block if its delivery is uncertain.
    body=getattr(request,'data',None)
    tracked=isinstance(body,bytes) and len(body)>0 and request.get_method()=='POST'
    deadline=info.get('deadline')
    for retries,delay in enumerate((1,3,None)):
        timeout=bounded_timeout(deadline,1200)
        if retries:
            info["connect_retries"]=retries
        attempt=request
        if tracked:
            upload=Upload(body,deadline)
            attempt=urllib.request.Request(request.full_url,upload,headers=request.headers,method='POST')
            attempt.add_header('Content-Length',str(len(body)))
        try:
            return urllib.request.build_opener(NoRedirect(),StudioHTTPS()).open(attempt,timeout=timeout)
        except urllib.error.HTTPError as e:
            info.update(http_status=e.code,request_id=e.headers.get("x-oneapi-request-id"))
            raise
        except OSError as exc:
            error=getattr(exc,'reason',exc)
            retry=isinstance(error,(socket.gaierror,ConnectionRefusedError))
            if tracked:
                read=upload.tell()
                info.setdefault('uploadFailures',[]).append(dict(error=type(error).__name__,bodyBytesRead=read))
                retry=read<len(body) and isinstance(error,(
                    socket.gaierror,ConnectionError,ssl.SSLEOFError,TimeoutError))
            if delay is None or not retry or info.get('request_id') or info.get('http_status'):
                raise
            time.sleep(bounded_timeout(deadline,delay))


def collect(stream, info, checkpoint):
    pieces, actions = [], {}
    last = time.monotonic()
    def snapshot():
        return dict(role="assistant",content="".join(pieces) or None,
                    **(dict(tool_calls=[actions[i] for i in sorted(actions)]) if actions else {}))
    try:
        for event in events(stream,info):
            if time.time()-info["started"]>1200:
                raise ReplyError("deadline")
            info["events"]+=1
            kind=event.get("type")
            shapes=info.setdefault("event_types",{})
            dtype=tag(kind or "chat")
            if dtype in shapes or len(shapes)<18:
                shapes[dtype]=shapes.get(dtype,0)+1
            if kind=="content_block_start":
                block=event.get("content_block") or {}
                if block.get("type")=="tool_use":
                    raw=block.get("input")
                    args=json.dumps(raw) if raw else ""
                    actions[event["index"]]=dict(id=block["id"],type="function",function=dict(name=block["name"],arguments=args))
                    info["characters"]+=len(args)
            elif kind=="content_block_delta":
                delta=event.get("delta") or {}
                if delta.get("type")=="input_json_delta":
                    part=delta["partial_json"]
                    actions[event["index"]]["function"]["arguments"]+=part
                    info["characters"]+=len(part)
                elif delta.get("type")=="text_delta":
                    pieces.append(delta["text"])
                    info["characters"]+=len(delta["text"])
            elif kind=="message_delta":
                reason=(event.get("delta") or {}).get("stop_reason")
                if reason in ("end_turn","tool_use"):
                    info["finish"]="stop" if reason=="end_turn" else "tool_calls"
            if event.get("model"):
                info["model"]=tag(event["model"])
            if event.get("error"):
                info["provider_code"]=tag((event["error"] or {}).get("code"))
                raise ReplyError("provider")
            if event.get("usage"):
                info["usage"]=event["usage"]
            for choice in event.get("choices") or []:
                if choice.get("finish_reason"):
                    info["finish"]=tag(choice["finish_reason"])
                msg=choice.get("delta") or choice.get("message") or {}
                fields=info.setdefault("response_fields",[])
                for field in msg:
                    if field not in fields and len(fields)<18:
                        fields.append(tag(field))
                text=content(msg.get("content"))
                if text:
                    pieces.append(text)
                    info["characters"]+=len(text)
                for c in msg.get("tool_calls") or []:
                    a=actions.setdefault(c.get("index",0),dict(type="function",id="",function=dict(name="",arguments="")))
                    if c.get("id"):
                        a["id"]=c["id"]
                    fn=c.get("function") or {}
                    if fn.get("name"):
                        a["function"]["name"]=fn["name"]
                    args=fn.get("arguments") or ""
                    a["function"]["arguments"]+=args
                    info["characters"]+=len(args)
                if info["characters"]:
                    info.setdefault("first_output",round(time.time()-info["started"],2))
            if time.monotonic()-last>5:
                checkpoint(snapshot())
                last=time.monotonic()
    finally:
        checkpoint(snapshot())
    result=snapshot()
    # Some relays buffer tool arguments and emit zero bytes when a turn is
    # too long. A clean length stop is distinct from an unexplained empty reply.
    if info.get("finish")=="length":
        raise ReplyError("output_limit")
    if not actions and not (result["content"] or "").strip():
        raise ReplyError("empty_response")
    if info.get("finish") not in ("tool_calls","stop"):
        raise ReplyError("incomplete")
    for a in actions.values():
        if not a["id"] or not isinstance(json.loads(a["function"]["arguments"]),dict):
            raise ReplyError("invalid_tool")
    return result


def workshop_tools(images):
    shell = tool("shell",TOOLS[0]["function"]["description"].replace(
        "一次提交全部制作和执行命令，","可分次读写、追加、测试、渲染，单次"),"command")
    shell["function"]["parameters"]["properties"]["command"]["description"]=(
        "一次只交付一个可独立保存的小单元，完成后立即结束本次命令。"
        "大文件分批追加，跨轮保留。不要把多个模块或整片程序打包到一次调用。")
    tools=[shell]
    if images:
        tools.append({**artwork.TOOL,"function":{**artwork.TOOL["function"],
            "description":f"按需分批申请原创静态图，每批最多 {artwork.MAX_IMAGES} 张。只发送独立画面描述，勿含完整剧本、隐私或链接。"}})
    for entry in tools:
        schema=entry["function"]["parameters"]
        entry["function"]["parameters"]={**schema,"required":[*schema["required"],"note"],
            "properties":{**schema["properties"],
            "note":dict(type="string",description="留给下轮自己的制作约定、调用方法和下一步，限 800 字。执行结果由系统另行记录。")}}
    if images:
        params=tools[1]["function"]["parameters"]
        params["properties"]["independent_steps"]=dict(type="integer",minimum=0,maximum=3,
            description="接下来无需看到或读取这些图片的步骤数。可先做配音、音轨或独立工具时填 1～3 并行推进，须先看图则填 0。")
        params["required"].append("independent_steps")
    shell["function"]["parameters"]["properties"]["wait_for_images"]=dict(type="boolean",
        description="若本次命令依赖后台图片或要渲染，设为 true，待素材就绪才执行。")
    return tools


def complete(folder, key, messages, model, stem, limit, reserve, attempt, allow_images=False):
    """Claim a single phase. Offline workspace tools never receive the provider key."""
    workshop = model==HELIUM and bool(re.fullmatch(r"turn-(?:0[1-9]|[1-9][0-9]+)",stem))
    if model not in MODELS or (not workshop and stem not in ("make", "compose", "repair", "qc", "finish")) or (
            stem=="finish" and model!=HELIUM):
        raise ValueError("unsupported request")
    images = allow_images and (workshop or stem=="make") and model==HELIUM
    directory=folder/"calls"
    directory.mkdir(exist_ok=True)
    receipt=directory/(stem+".json")
    info=dict(label=stem,started=time.time(),requested=model,events=0,characters=0,
              attempt=attempt,reservedCny=reserve,max_tokens=limit,stream=True,
              reservedTokens=input_allowance(messages)+limit)
    if stem=="qc" and (folder/"status.json").is_file():
        from ledger import read
        info["deadline"]=read(folder/"status.json").get("deadline")
        bounded_timeout(info["deadline"],1200)
    # The durable claim survives a crash. Never send again for the same phase.
    claim=folder/(stem+".claimed")
    claim.touch(exist_ok=False)
    save(receipt,info)
    def checkpoint(data):
        save(folder/(stem+".partial.json"),data)
        save(receipt,info)
    try:
        tools=workshop_tools(images) if workshop else TOOLS+[artwork.TOOL] if images else TOOLS
        payload=dict(model=model,messages=messages,tools=tools,tool_choice="required",
                     max_tokens=limit,stream=True,stream_options={"include_usage":True})
        data=json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode("utf-8")
        info["request_bytes"]=len(data)
        req=urllib.request.Request("https://api.tu-zi.com/v1/chat/completions",data,
            headers={"Authorization":"Bearer "+key.decode(),"Content-Type":"application/json","User-Agent":"StickmanPilot/1.0"})
        with connect(req,info) as stream:
            info.update(request_id=artwork.identify(stream.headers),http_status=stream.status)
            save(receipt,info)
            result=collect(stream,info,checkpoint)
        calls=result.get("tool_calls",[])
        if len(calls)!=1:
            raise ReplyError("expected_one_program")
        fn=calls[0]["function"]
        args=json.loads(fn["arguments"])
        if workshop:
            args.pop("note",None)
        command=args.get("command")
        if images and fn["name"]=="generate_images":
            if workshop:
                args.pop("independent_steps",None)
            artwork.prompts(args)
        elif fn["name"]!="shell" or not isinstance(command,str) or not command.strip() or "\x00" in command:
            raise ReplyError("invalid_program")
        save(folder/(stem+".json"),result)
        return result
    except Exception as exc:
        info["issue"]=str(exc) if isinstance(exc,ReplyError) else type(exc).__name__
        raise
    finally:
        info["seconds"]=round(time.time()-info["started"],3)
        save(receipt,info)
        receipt_ready.set()
