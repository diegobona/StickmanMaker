"""Writer failures are independent of films. Read receipts without resubmitting."""
from urllib.error import URLError

from ledger import HELIUM, read, receipt_ready
from runner import Opus, draft, save


def reason(call, error=None):
    finish = str(call.get("finish") or "").lower()
    code = str(call.get("provider_code") or "").lower()
    if {finish, code} & {"content_filter", "content_policy_violation", "safety",
                         "blocked_prompt", "prohibited_content", "content_filtered"}:
        return "filtered"
    if finish == "length":
        usage = call.get("usage") or {}
        details = usage.get("completion_tokens_details") or {}
        thinking = details.get("reasoning_tokens") if isinstance(details, dict) else None
        if (not call.get("characters") and type(thinking) is int and thinking > 0
                and thinking >= (usage.get("completion_tokens") or call.get("max_tokens") or thinking)):
            return "reasoning"
        return "length"
    http = call.get("http")
    if (http in (408, 504) or call.get("error") == "TimeoutError"
            or isinstance(getattr(error, "reason", error), TimeoutError)):
        return "timeout"
    if http == 429:
        return "rate"
    if http or call.get("issue") == "provider":
        return "provider"
    if call.get("issue") in ("empty_stream", "empty_content"):
        return "empty"
    if call.get("issue") == "incomplete" or isinstance(error, (ConnectionError, URLError)):
        return "interrupted"
    if call.get("issue") == "invalid_event" or isinstance(error, (ValueError, KeyError, TypeError)):
        return "format"
    return "unknown"


def failure(folder):
    path = folder/"calls/writer.json"
    if not path.is_file() or (folder/"draft.json").exists():
        return None
    call = read(path)
    marker = folder/"draft-failure.json"
    if marker.is_file():
        why = read(marker)["reason"]
    elif "seconds" in call and ("error" in call or "http" in call):
        # Older drafts have only a call receipt and a possible delayed bill.
        why = reason(call)
    else:
        return None
    result = dict(id=folder.name, model=call["requested"], started=call["started"],
                  seconds=call.get("seconds"), reason=why, limit=call.get("max_tokens"),
                  billing="pending" if call.get("request_id") else "missing")
    bill = folder/"charges/writer.json"
    if bill.is_file():
        entry = read(bill)
        if call.get("request_id") and entry.get("request_id") == call["request_id"]:
            result.update(billing=entry["state"], cny=entry["cny"])
    return result


def recent(owner):
    records = (failure(p.parent.parent) for p in owner.glob("*/calls/writer.json"))
    return sorted(filter(None, records), key=lambda r: r["started"], reverse=True)[:10]


def generate(folder, key, model, body):
    try:
        return draft(Opus(key.decode(), folder, model=model), body,
                     limit=32768 if model == HELIUM else 5500)
    except Exception as error:
        path = folder/"calls/writer.json"
        if not path.is_file():
            raise
        save(folder/"draft-failure.json", {"reason": reason(read(path), error)})
        return None
    finally:
        receipt_ready.set()
