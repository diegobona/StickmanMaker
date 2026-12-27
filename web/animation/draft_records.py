"""Writer failures are independent of films. Read receipts without resubmitting."""
from urllib.error import URLError

from ledger import HELIUM, HELIUM_OUTPUT, read, receipt_ready
from runner import DraftFormatError, DraftTooLong, Opus, draft, save


PRO = "deepseek-v4-pro"
FLASH = "deepseek-flash"
WRITER_OUTPUT = 32768


class DeepSeekWriter(Opus):
    """Same transport and receipts, with no relay or reasoning mode."""
    def __call__(self, label, prompt, limit):
        if label != "writer" or self.model not in (PRO, FLASH) or not self.key:
            raise ValueError("invalid writer configuration")
        payload = dict(model=self.model, max_tokens=limit,
                       messages=[{"role":"user", "content":prompt}],
                       thinking={"type":"disabled"}, response_format={"type":"json_object"},
                       stream=True, stream_options={"include_usage":True})
        return self._send(label, payload, 0, "https://api.deepseek.com/chat/completions",
                          provider="deepseek")


def reason(call, error=None):
    if isinstance(error, DraftTooLong):
        return error.field + "_too_long"
    if isinstance(error, ValueError) and str(error) == "writer language mismatch":
        return "language"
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
    path = folder/"calls/r1-writer.json"
    if not path.is_file():
        path = folder/"calls/writer.json"
    if not path.is_file() or (folder/"draft.json").exists():
        return None
    call = read(path)
    marker = folder/"draft-failure.json"
    detail = {}
    if marker.is_file():
        detail = read(marker)
        why = detail["reason"]
    elif not call.get("managed") and "seconds" in call and ("error" in call or "http" in call):
        # Older drafts have only a call receipt and a possible delayed bill.
        why = reason(call)
    else:
        return None
    result = dict(id=folder.name, model=call["requested"], started=call["started"],
                  seconds=call.get("seconds"), reason=why, limit=call.get("max_tokens"),
                  billing="pending" if call.get("request_id") else "missing")
    if call.get("provider") == "deepseek":
        result["billing"] = "external"
    if why in ("script_too_long", "background_too_long") and "actual" in detail:
        result["actual"] = detail["actual"]
    bill = folder/"charges"/path.name
    if bill.is_file():
        entry = read(bill)
        if call.get("request_id") and entry.get("request_id") == call["request_id"]:
            result.update(billing=entry["state"], cny=entry["cny"])
    return result


def recent(owner):
    records = (failure(p.parent.parent) for p in owner.glob("*/calls/writer.json"))
    return sorted(filter(None, records), key=lambda r: r["started"], reverse=True)[:10]


def generate(folder, key, model, body):
    official = model in (PRO, FLASH)
    writer = DeepSeekWriter if official else Opus
    limit = WRITER_OUTPUT if official else (HELIUM_OUTPUT if model == HELIUM else 5500)
    try:
        for attempt, name in enumerate(("writer.json", "r1-writer.json")):
            try:
                return draft(writer(key.decode(), folder, attempt=attempt, model=model), body,
                             limit=limit,
                             inline=(official or model == HELIUM) and (attempt == 1 or (body.get("targetSeconds") or 0) >= 120),
                             recovery=attempt == 1)
            except Exception as error:
                path = folder/"calls"/name
                if not path.is_file():
                    raise
                call = read(path)
                why = reason(call, error)
                # Use the same two-attempt budget and reservation for a malformed
                # full draft. Shortening already has its own bounded retry loop.
                malformed = (model == PRO and isinstance(error, DraftFormatError)
                             and why == "format" and call.get("finish") == "stop")
                empty_json = official and why == "empty" and call.get("finish") == "stop"
                exhausted = (official or model == HELIUM) and why == "reasoning"
                empty = call.get("issue") == "empty_content" and (empty_json or exhausted)
                if not attempt and (malformed or empty):
                    continue
                detail = {"reason": why}
                if isinstance(error, DraftTooLong):
                    detail["actual"] = error.actual
                save(folder/"draft-failure.json", detail)
                return None
    finally:
        receipt_ready.set()
