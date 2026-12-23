"""Read public text from chat completions or typed content blocks. No automatic retries."""
import json
import re
import time


class ReplyError(ValueError):
    pass


def tag(value):
    return value if isinstance(value,str) and re.fullmatch(r"[\w.-]{1,64}",value) else "other"


def events(stream, info):
    mime = stream.headers.get("content-type","").lower()
    info["content_type"] = mime[:80]
    if "json" in mime and "ndjson" not in mime:
        yield json.load(stream)
        return
    # Some relays omit blank separators, others wrap JSON over multiple data lines.
    pending = ""
    for raw in stream:
        if info.get("deadline") and time.time()>=info["deadline"]:
            raise ReplyError("deadline")
        line = raw.decode("utf-8-sig").strip()
        if line.startswith(":"):
            info["heartbeats"] = info.get("heartbeats",0)+1
            continue
        if not line or line.startswith(("event:","retry:","id:")):
            continue
        if line.startswith("data:"):
            line = line[5:].strip()
        elif not line.startswith("{") and not pending:
            info["unrecognized_lines"] = info.get("unrecognized_lines",0)+1
            continue
        if line=="[DONE]":
            info["done"] = True
            break
        if not line:
            continue
        pending = pending+"\n"+line if pending else line
        try:
            obj = json.loads(pending)
        except json.JSONDecodeError:
            if len(pending)>2_000_000:
                raise ReplyError("invalid_event")
            continue
        pending = ""
        yield obj
    if pending:
        raise ReplyError("invalid_event")


def content(value):
    if isinstance(value,str):
        return value
    if isinstance(value,list):
        return "".join(content(v) for v in value if isinstance(v,(dict,str)))
    if isinstance(value,dict) and value.get("type") in ("text","text_delta","output_text"):
        text = value.get("text")
        return text if isinstance(text,str) else ""
    return ""


def read_stream(stream, info, partial):
    info.update(events=0,characters=0,shapes={},finish=None,done=False)
    pieces=[]
    try:
        for event in events(stream,info):
            if not isinstance(event,dict):
                raise ReplyError("invalid_event")
            info["events"]+=1
            kind=event.get("type")
            message=event.get("message") or {}
            model=event.get("model") or message.get("model")
            if isinstance(model,str):
                info["response_model"]=model[:100]
            if event.get("error") or kind=="error":
                error=event.get("error")
                if isinstance(error,dict):
                    info["provider_code"]=tag(error.get("code") or error.get("type"))
                raise ReplyError("provider")
            usage=event.get("usage") or message.get("usage")
            if isinstance(usage,dict):
                info.setdefault("usage",{}).update(usage)
            # Record wire shapes and counts, not payload values, thoughts, or tool arguments.
            delta=event.get("delta") or {}
            shape=tag(kind or "chat")
            text=""
            finish=None
            choices=event.get("choices") or []
            if choices:
                choice=choices[0]
                msg=choice.get("message") or {}
                change=choice.get("delta") or {}
                text=content(msg.get("content")) or content(change.get("content")) or content(choice.get("text"))
                finish=choice.get("finish_reason")
                shape+="."+("message" if msg else "delta")+"."+(
                    ",".join(sorted(tag(key) for key in (msg or change)))[:120] or "empty")
            elif kind=="content_block_delta":
                shape+="."+tag(delta.get("type"))
                text=content(delta)
            elif kind=="content_block_start":
                block=event.get("content_block") or {}
                shape+="."+tag(block.get("type"))
                text=content(block)
            elif kind=="message_delta":
                finish=delta.get("stop_reason")
            elif kind=="message_stop":
                info["done"]=True
            elif not kind or kind=="message":
                text=content(event.get("content"))
                finish=event.get("stop_reason")
                if usage and not text:
                    shape+=".usage"
            counts=info["shapes"]
            if len(counts)<32 or shape in counts:
                counts[shape]=counts.get(shape,0)+1
            if finish:
                info["finish"]={"end_turn":"stop","stop_sequence":"stop","max_tokens":"length"}.get(finish,tag(finish))
            if text:
                if not pieces:
                    info["firstTextSeconds"]=round(time.time()-info["started"],3)
                partial.write(text)
                partial.flush()
                pieces.append(text)
                info["characters"]+=len(text)
        body="".join(pieces)
        if not body.strip():
            raise ReplyError("empty_content" if info["events"] else "empty_stream")
        if info["finish"]!="stop":
            raise ReplyError("length" if info["finish"]=="length" else "incomplete")
        return body
    except ReplyError as exc:
        info["issue"]=str(exc)
        raise
    except (UnicodeError,json.JSONDecodeError,TypeError,AttributeError,KeyError) as exc:
        info["issue"]="invalid_event"
        raise ReplyError("invalid_event") from exc
