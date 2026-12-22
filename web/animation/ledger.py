"""Reconcile individual Tuzi call IDs asynchronously. Never retry generation."""
import json
import time
from threading import Condition, Event
from urllib.parse import urlencode
from urllib.request import Request, build_opener

from runner import NoRedirect, save

MODEL = "claude-opus-5-5"
HELIUM = "gemini-helium"
MODELS = (MODEL, HELIUM)
IMAGE_MODEL = "gpt-image-2.6-1k"
receipt_ready = Event()
bill_ready = Condition()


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


def summary(folder, job):
    # Each writer request may be attributed to at most one submitted film.
    places = [folder]
    places.extend(folder.parent/key for key in writer_ids(job))
    amounts = dict(draft=0, base=0, check=0, images=0)
    pending = missing = refunded = 0
    extra = 0
    seen = set()
    for place in places:
        for path in place.glob("calls/*.json"):
            call = read(path)
            rid = call.get("request_id")
            if rid and rid in seen:
                continue
            seen.add(rid)
            bill = place/"charges"/path.name
            if not bill.is_file():
                pending += 1
                if not rid and "seconds" in call:
                    missing += 1
                continue
            entry = read(bill)
            amounts[group(call["label"])] += entry["cny"]
            if call.get("attempt",0)>0:
                extra += entry["cny"]
            refunded += int(entry["state"] == "refunded")
    return dict(cny=round(sum(amounts.values()), 9), extra=round(extra,9),pending=pending, missing=missing,
                refunded=refunded, **amounts)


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
