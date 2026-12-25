"""Reconcile individual Tuzi call IDs asynchronously. Never retry generation."""
import json
import math
import re
import time
from threading import Condition, Event
from urllib.parse import urlencode
from urllib.request import Request, build_opener

from runner import NoRedirect, save

MODEL = "claude-opus-5-5"
HELIUM = "gemini-helium"
HELIUM_RATES = (1.32, 5.25)
HELIUM_OUTPUT = 32768
HELIUM_OUTPUT_CNY = HELIUM_OUTPUT*HELIUM_RATES[1]/1e6
MODELS = (MODEL, HELIUM)
IMAGE_MODEL = "gpt-image-2.6-1k"
receipt_ready = Event()
bill_ready = Condition()


def bounded_timeout(deadline, maximum):
    if deadline is None:
        return maximum
    left=deadline-time.time()
    if left<=0:
        raise TimeoutError("已达到制作时间上限")
    return min(left,maximum)


def provider(key, path):
    req = Request("https://api.tu-zi.com/api/" + path,
                  headers={"Authorization": "Bearer " + key.decode(), "User-Agent": "StickmanPilot/1.0"})
    with build_opener(NoRedirect()).open(req, timeout=12) as stream:
        return json.load(stream)["data"]


def charge(key, rid, rate, model=MODEL):
    if model not in (*MODELS, IMAGE_MODEL):
        raise ValueError("model")
    query = urlencode(dict(request_id=rid, type=2, model_name=model, p=1, page_size=1))
    rows = provider(key, "log/token?" + query)["items"]
    for row in rows:
        if row["request_id"] != rid or row["model_name"] != model:
            continue
        state = json.loads(row["other"]).get("billing_log_status")
        if state not in ("settled", "refunded"):
            return None
        quota = row["quota"] if state == "settled" else 0
        return dict(state=state, quota=quota, cny=round(quota*rate, 9), cnyPerUnit=rate)
    return None


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def input_allowance(messages):
    # UTF-8 byte count for text and an allowance for schemas and image tiles.
    total = 2048
    for message in messages:
        parts = message["content"]
        if isinstance(parts,str):
            total += len(parts.encode())
        else:
            total += sum(8192 if item["type"]=="image_url" else len(item["text"].encode())
                         for item in parts)
    return total


def tokens(call):
    data = call.get("usage") or {}
    def n(name):
        value = data.get(name)
        return value if type(value) is int and value>0 else 0
    prompt = n("prompt_tokens") or n("input_tokens") or n("promptTokenCount")
    output = n("completion_tokens") or n("output_tokens") or (n("candidatesTokenCount")+n("thoughtsTokenCount"))
    total = max(n("total_tokens"),n("totalTokenCount"),prompt+output)
    if n("total_tokens") or n("totalTokenCount") or (prompt and output):
        return total,False
    return max(total,call.get("reservedTokens",0)),True


def usage(folder):
    images = model_calls = counted = 0
    estimated = False
    for p in (folder/"calls").glob("*.json"):
        call = read(p)
        if call.get("requested")==IMAGE_MODEL:
            images += 1
            continue
        model_calls += 1
        value,approximate = tokens(call)
        counted += value
        estimated |= approximate
    return dict(requestCount=model_calls,imageCount=images,productionTokens=counted,
                estimatedTokens=estimated)


def group(label):
    if label.startswith("image-"):
        return "images"
    if label == "writer":
        return "draft"
    return "check" if label.startswith(("qc", "decision", "edit_")) else "base"


def writer_ids(job):
    # Single-draft jobs created before script revisions are still recoverable.
    return job.get("draftIds") or ([job["draftId"]] if job.get("draftId") else [])


def metered_reserve(folder,label,prefix,raw):
    """Price a verified shared prefix at full uncached rates, never at cache prices."""
    parts=(prefix or {}).get('parts',[])
    if not isinstance(parts,list) or len(parts)<3 or not re.fullmatch(r'turn-\d{3,}',label):
        return raw
    # Compare exact parameters, schema, history and (if present) portrait tail.
    # Only additive input is allowed. Raw price differences then include every
    # new text byte and image tile allowance, plus a rounding unit below.
    tail=int(bool(prefix.get('portraits')))
    paths=[p for p in (folder/'calls').glob('turn-*.json') if re.fullmatch(r'turn-\d{3,}',p.stem)]
    for path in sorted(paths,key=lambda p:int(p.stem[5:]),reverse=True):
        bill=folder/'charges'/path.name
        if int(path.stem[5:])>=int(label[5:]) or not bill.is_file():
            continue
        prev=read(path)
        prior=prev.get('prefix') or {}
        old=prior.get('parts',[])
        if (not isinstance(old,list) or len(old)<3+tail or len(old)>len(parts)
                or bool(prior.get('portraits'))!=bool(tail)
                or old!=parts[:len(old)-tail]+(parts[-1:] if tail else [])
                or prev.get('requested')!=HELIUM or not prev.get('request_id') or not prev.get('done')):
            continue
        entry=read(bill)
        measured=(prev.get('usage') or {}).get('prompt_tokens')
        baseline=prev.get('rawReserveCny',prev.get('reservedCny'))
        if (entry.get('state')!='settled' or entry.get('request_id')!=prev['request_id']
                or type(measured) is not int or measured<=0
                or type(baseline) not in (float,int) or not 0<baseline<=raw):
            continue
        # The prior prompt already includes the SDK envelope and tools. Keep
        # another full turn of input margin plus the full output allowance.
        incoming,outgoing=HELIUM_RATES
        full=((measured+HELIUM_OUTPUT)*incoming+HELIUM_OUTPUT*outgoing)/1e6
        floor=((100000+2048)*incoming+HELIUM_OUTPUT*outgoing)/1e6
        return min(raw,math.ceil(1000*max(floor,full+raw-baseline+.001))/1000)
    return raw


def interrupted_hold(folder,job,path,call):
    """Only an ended, unissued SDK turn with zero output can carry a missing-ID hold."""
    amount=call.get('reservedCny')
    if (job.get('pipeline')!=7 or job.get('engine')!='antigravity' or job.get('model')!=HELIUM
            or path.parent!=folder/'calls' or call.get('requested')!=HELIUM or call.get('request_id')
            or not re.fullmatch(r'turn-\d{3,}',path.stem) or call.get('label')!=path.stem
            or not re.fullmatch('[a-f0-9]{64}',call.get('step') or '')
            or type(amount) not in (int,float) or not math.isfinite(amount) or amount<=0
            or type(call.get('seconds')) not in (int,float) or not 0<=call['seconds']<math.inf
            or call.get('events')!=0 or call.get('characters')!=0
            or any(call.get(k) for k in ('done','finish','usage','first_output','tool_calls'))
            or not (folder/(path.stem+'.claimed')).is_file()
            or any((folder/(path.stem+suffix)).exists() for suffix in ('.issued','.json','.partial.json'))
            or (folder/'charges'/path.name).exists()):
        return 0
    if 'rawReserveCny' in call:
        return amount
    return metered_reserve(folder,path.stem,call.get('prefix'),amount)


def summary(folder, job):
    # Each writer request may be attributed to at most one submitted film.
    places = [folder]
    places.extend(folder.parent/key for key in writer_ids(job))
    amounts = dict(draft=0, base=0, check=0, images=0)
    pending = missing = refunded = 0
    extra = 0
    unconfirmed=0
    seen = set()
    for place in places:
        for path in place.glob("calls/*.json"):
            call = read(path)
            if call.get("provider") == "deepseek":
                # Its token usage is on the writer receipt. It has no relay charge.
                continue
            rid = call.get("request_id")
            if rid and rid in seen:
                continue
            seen.add(rid)
            bill = place/"charges"/path.name
            if not bill.is_file():
                pending += 1
                if not rid and "seconds" in call:
                    missing += 1
                    unconfirmed+=interrupted_hold(folder,job,path,call)
                continue
            entry = read(bill)
            amounts[group(call["label"])] += entry["cny"]
            if call.get("attempt",0)>0:
                extra += entry["cny"]
            refunded += int(entry["state"] == "refunded")
    result=dict(cny=round(sum(amounts.values()), 9), extra=round(extra,9),pending=pending, missing=missing,
                refunded=refunded, **amounts)
    if unconfirmed:
        result['modelHold']=round(unconfirmed,9)
    return result


def reconcile(store, key):
    # Settlement can lag a failed or disconnected request. Retry only the GET.
    due = {}
    while True:
        try:
            rate = None
            for path in store.glob("*/*/calls/*.json"):
                target = path.parent.parent/"charges"/path.name
                if target.exists() or due.get(path, (0, 0))[0] > time.time():
                    continue
                call = read(path)
                if call.get("provider") == "deepseek":
                    continue
                rid = call.get("request_id")
                if not rid or ("seconds" not in call and time.time()-call["started"] < 600):
                    continue
                delay = min(1800, max(2, due.get(path, (0, 0))[1]*2))
                due[path] = (time.time()+delay, delay)
                if rate is None:
                    config = provider(key, "status")
                    rate = config["usd_exchange_rate"]/config["quota_per_unit"]
                    if rate <= 0:
                        raise ValueError("rate")
                result = charge(key, rid, rate, call.get("requested", MODEL))
                if result:
                    target.parent.mkdir(exist_ok=True)
                    save(target, dict(result, request_id=rid, label=call["label"]))
                    with bill_ready:
                        bill_ready.notify_all()
                    due.pop(path, None)
        except Exception as error:
            print("Ledger pending:", type(error).__name__, flush=True)
        # New receipts wake the read-only reconciliation worker immediately.
        timeout=min((stamp for stamp,_ in due.values()),default=time.time()+5)-time.time()
        receipt_ready.wait(timeout=max(.5,min(5,timeout)))
        receipt_ready.clear()
