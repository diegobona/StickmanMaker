"""Loopback-only Opus companion. No requests to the provider without --allow-paid."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import time
from threading import Thread, Lock
from checkpoints import ModuleError, NAMES, explain

from ledger import reconcile, summary, usage, MODELS, MODEL, HELIUM
import batch
import workshop
import artwork
from runner import SCRIPT_LIMIT, BACKGROUND_LIMIT, ROOT, SIZES, FILES, Opus, encode, make_film, save
import draft_records
import animation_account as account_view
import production
import whole
import film_language

HOME = Path.home()/".local/share/stickman-local-5194"
STORE = HOME/"animation-jobs"
POOL = ThreadPoolExecutor(1)
ID = r"[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}"
ENABLED = False
ANTIGRAVITY = False
KEY = b""
WRITER_KEY = b""
RECOVER = Lock()
SUBMIT = Lock()


def send_film(folder, body, status):
    status["started"] = time.time()
    def notify(stage, **flags):
        if flags.get("movie"):
            if status.get("pipeline")==7:
                status.setdefault("firstPlayable",time.time())
            if not flags.get("refining"):
                status.setdefault("originalReady",time.time())
        status.update(stage=stage, **flags)
        save(folder/"status.json", status)
    try:
        if status.get("pipeline")==7:
            if not status.get("offlineOnly") and (not ANTIGRAVITY or not ENABLED):
                raise workshop.Stop("Antigravity SDK 未开启")
            import sdk_film
            return sdk_film.make_film(folder,body,KEY,status,notify)
        if status.get("pipeline")==6:
            return workshop.make_film(folder,body,KEY,status,notify)
        if status.get("pipeline")==5:
            return batch.make_film(folder,body,KEY,status,notify)
        make_film(folder, Opus(KEY.decode(),folder,status.get("attempt",0)), body, notify)
    except Exception as error:
        if status.get("pipeline") in (5,6,7):
            if isinstance(error,workshop.Stop):
                status["blocked"]=True
            detail = str(error) if isinstance(error,batch.Pause) else "未收到完整制作结果或执行中断"
            save(folder/"failure.json", {"type":type(error).__name__})
            suffix={6:"。未再发起请求。",7:"。任务已暂停。"}.get(status["pipeline"],"。已停止，未自动重试。")
            notify(detail+suffix)
            return
        modules = error.modules if isinstance(error,ModuleError) else []
        save(folder/"failure.json", {"type":type(error).__name__, "modules":modules})
        why = "，".join(NAMES[m]+explain(folder,m) for m in modules) if modules else (
            "本地渲染或视频校验失败" if status["stage"]=="正在渲染原片" else "生成程序失败")
        notify(why+"。已保留输入及收到的内容。", failedModules=modules)
    finally:
        status["finished"] = time.time()
        save(folder/"status.json", status)


def recovery_mode(folder,job):
    if job.get("pipeline")==7:
        import sdk_state
        return sdk_state.recovery(folder,job)
    if job.get("pipeline")==6:
        return workshop.next_mode(folder,job)
    if job.get("attempt",0) or (folder/"calls/repair.json").exists():
        return None
    for path in folder.glob("*.claimed"):
        if not (folder/"calls"/(path.stem+".json")).exists():
            return None
    if (folder/"movie.mp4").exists() or not (folder/"calls/make.json").exists():
        return "local" if (folder/"movie.mp4").exists() else "request"
    if (folder/"make.json").exists() and not (folder/"make-error.json").exists():
        if not (folder/"compose.json").exists() and artwork.plan(folder):
            return None if summary(folder,{})["pending"] else "assets"
        if (folder/"make.started").exists() and not (folder/"make-local.json").exists():
            return None
        return "local"
    if summary(folder,{})["pending"]:
        return None
    return "request"


def can_upgrade(folder,job):
    return (job.get("pipeline")==5 and job.get("model")==HELIUM and job.get("finished")
            and not job.get("movie") and not (folder/"calls/qc.json").exists()
            and not (folder/"work/movie.mp4").exists() and workshop.next_mode(folder,job))


def resume(owner,body,token,*,allow_limit_upgrade=False,allow_finish=False):
    ident=body["id"]
    if not re.fullmatch(ID,ident):
        raise ValueError("id")
    folder=owner/ident
    with RECOVER:
        current=json.loads((folder/"status.json").read_text())
        attempt=current.get("attempt",0)
        if token==current.get("resumeToken"):
            return {"id":ident}
        if current.get("movie") or not current.get("finished") or body.get("attempt")!=attempt:
            raise ValueError("not resumable")
        migrate=body.get("workshop") is True and can_upgrade(folder,current)
        if body.get("workshop") and not migrate:
            raise ValueError("not eligible")
        offline=False
        if current.get("pipeline") in (6,7):
            mode=recovery_mode(folder,current)
            if not mode or (body.get("offlineOnly") and mode!="offline"):
                raise ValueError("workspace paused")
            if current["pipeline"]==7 and mode!="offline" and (
                    not ANTIGRAVITY or not ENABLED or body.get("engine")!="antigravity"):
                raise ValueError("SDK continuation not enabled")
            offline=mode=="offline"
        elif body.get("offlineOnly"):
            raise ValueError("local recovery unavailable")
        if current.get("pipeline")==5 and not migrate and not recovery_mode(folder,current):
            # Local operator only, never accepted as a field in an HTTP request.
            upgrade = (allow_limit_upgrade and not allow_finish and attempt==1 and batch.truncated_composition(folder)
                       and not (folder/"calls/repair.json").exists())
            finish = (allow_finish and attempt==2 and not current.get("inspect")
                      and (folder/"repair-local.json").exists() and (folder/"repair-error.json").exists()
                      and not (folder/"work/movie.mp4").exists() and not (folder/"movie.mp4").exists()
                      and not (folder/"finish.claimed").exists() and not (folder/"calls/finish.json").exists()
                      and usage(folder)["requestCount"]==3)
            if not ((upgrade or finish) and current.get("model")==HELIUM and not summary(folder,{})["pending"]):
                raise ValueError("recovery blocked")
        snapshot=json.loads((folder/"script.json").read_text())
        if not current.get("commerce") and current.get("points",0)>account_view.balance(owner):
            raise InsufficientPoints()
        snapshot["inspect"]=current.get("inspect",False)
        # Archive each completed interval. Never include the time between user clicks.
        archive=folder/"attempts"
        archive.mkdir(exist_ok=True)
        save(archive/f"{attempt}.json",current)
        for name in ("failure.json","render.log"):
            if (folder/name).exists():
                shutil.copyfile(folder/name,archive/f"{attempt}-{name}")
        updated={k:v for k,v in current.items() if k not in ("started","finished","originalReady","warning","failedModules")}
        updated.update(submitted=time.time(), stage="恢复排队中", attempt=attempt+1,resumeToken=token)
        if "deadline" in current and not offline:
            # Only the idle interval between user clicks is free on resume.
            updated["deadline"]=updated["submitted"]+max(0,current["deadline"]-current["finished"])
        if updated.get("pipeline") in (6,7) and not offline:
            updated.pop("blocked",None)
        updated["offlineOnly"]=offline
        if body.get("reuseOnly") is True:
            updated["reuseOnly"]=True
        if migrate:
            updated["pipeline"]=6
        if allow_finish and current.get("pipeline")==5 and attempt==2:
            updated["operatorFinish"]=True
        save(folder/"status.json",updated)
        POOL.submit(send_film,folder,snapshot,updated)
        return {"id":ident}


def report(path):
    job=json.loads(path.read_text())
    job.pop("resumeToken",None)
    job["attempt"]=job.get("attempt",0)
    job["recoverable"]=bool(job.get("finished") and not job.get("movie") and (path.parent/"script.json").exists())
    if job.get("pipeline") in (5,6,7):
        job.update(usage(path.parent))
        if job["pipeline"]==6:
            job["workshop"]=workshop.metrics(path.parent)
        if job["pipeline"]==7:
            import sdk_cache
            metrics=workshop.metrics(path.parent)
            job["sdkSeconds"]=metrics["modelSeconds"]
            job["sdkRetries"]=metrics["heartbeatRetries"]
            job["sdkCache"]=sdk_cache.report(path.parent)
            job["previous"]=job.get("movie",False) and (path.parent/"previous.mp4").is_file()
        if job["recoverable"]:
            job["resumeMode"]=recovery_mode(path.parent,job) or can_upgrade(path.parent,job) or None
            job["recoverable"]=bool(job["resumeMode"])
            if (job["resumeMode"]=="workshop" and job.get("pipeline")==6
                    and job["stage"].startswith("本轮输出被截断，未执行残缺指令")):
                job["stage"]="上次模型输出超过单轮上限，已暂停。恢复时会从已保存的文件分段续写。"
    elif job["recoverable"]:
        data = json.loads((path.parent/"script.json").read_text())
        files = production.modules(data) if data.get("pipeline")==2 else FILES
        if whole.serial(path.parent,data):
            files = {k:part[0] for k,part in whole.PARTS.items()}
            if job.get("failedModules")==["film"]:
                job["stage"]="旧请求没有收到程序正文。恢复将重新请求 Opus，可能再次计费。"
        elif data.get("pipeline")==3:
            files = {"film":"render.cjs"}
        missing = [NAMES[k] for k,n in files.items() if not (path.parent/n).exists() or k in job.get("failedModules",[])]
        if "director" in job.get("failedModules",[]):
            missing.insert(0,NAMES["director"])
        if missing:
            job["remaining"]="、".join(missing)
    if "submitted" in job:
        end=job.get("finished", time.time())
        job["elapsed"]=round(end-job["submitted"],1)
        if job.get("firstPlayable"):
            job["playableSeconds"]=round(job["firstPlayable"]-job["submitted"],1)
        job["queue"]=round(job.get("started",end)-job["submitted"],1)
        if job.get("originalReady"):
            job["baseSeconds"]=round(job["originalReady"]-job["started"],1)
            if job.get("inspect"):
                job["checkSeconds"]=round(end-job["originalReady"],1)
        job["cost"]=summary(path.parent,job)
        if job["attempt"]:
            history=[json.loads((path.parent/"attempts"/f"{i}.json").read_text()) for i in range(job["attempt"])]
            previous=sum(t["finished"]-t["submitted"] for t in history)
            if "playableSeconds" in job:
                job["playableSeconds"]+=previous
            job["extraSeconds"]=round(job["elapsed"]+previous-(history[0]["finished"]-history[0]["submitted"]),1)
            job["elapsed"]+=previous
            job["queue"]+=sum(t["started"]-t["submitted"] for t in history)
            job["baseSeconds"]=job["elapsed"]-job["queue"]-job.get("checkSeconds",0)
    return job


def validate(body):
    engine=body.get("engine","antigravity" if body.get("model")==HELIUM else "classic")
    if engine not in ("classic","antigravity") or (engine=="antigravity" and
            (not ANTIGRAVITY or body.get("model")!=HELIUM)):
        raise ValueError("engine")
    body["engine"]=engine
    if type(body.get("inspect",False)) is not bool or type(body["seconds"]) is not int or not 10 <= body["seconds"] <= 180:
        raise ValueError("options")
    if body["ratio"] not in SIZES or body["style"] not in ("彩色手绘火柴人","极简黑白火柴人","粉笔黑板火柴人"):
        raise ValueError("format")
    if (not isinstance(body["script"], str) or not body["script"].strip()
            or len(body["script"]) > SCRIPT_LIMIT or not isinstance(body["background"], str)
            or len(body["background"]) > BACKGROUND_LIMIT):
        raise ValueError("script")
    if not isinstance(body["images"],list) or not isinstance(body["characters"],list):
        raise ValueError("roles")


class InsufficientPoints(Exception):
    pass


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,status,data):
        media = isinstance(data, Path)
        raw = None if media else data if isinstance(data,bytes) else encode(data).encode()
        # A refinement may replace the public path during a download.
        f=data.open("rb") if media else None
        try:
            self.send_response(status)
            self.send_header("Content-Type","video/mp4" if media else "image/jpeg" if isinstance(data,bytes) else "application/json")
            self.send_header("Content-Length",str(os.fstat(f.fileno()).st_size if media else len(raw)))
            self.send_header("Cache-Control","private,no-store")
            self.end_headers()
            if media:
                shutil.copyfileobj(f,self.wfile)
            else:
                self.wfile.write(raw)
        finally:
            if f:
                f.close()

    def handle_task(self):
        self.connection.settimeout(30)
        n=int(self.headers.get("content-length","0"))
        if not 0 <= n <= 24*1024*1024:
            return self.reply(413,{})
        raw=self.rfile.read(n)
        path=self.path[1:]
        ident=self.headers.get("idempotency-key","")
        account=self.headers.get("x-owner","")
        stamp=self.headers.get("x-stamp","0")
        header="\n".join(["animation-v1",stamp,account,path,ident,""]).encode()
        local_key=hmac.digest(KEY,b"animation-local-v1","sha256").hex().encode()
        signature=hmac.digest(local_key,header+raw,"sha256").hex()
        if not KEY or not account or abs(time.time()*1000-int(stamp))>60000 or not hmac.compare_digest(
            signature,self.headers.get("x-signature","")):
            return self.reply(403,{})
        owner=STORE/hashlib.sha256(account.encode()).hexdigest()
        # The worker signs the ledger and the exact A7S reservation in the path.
        # A browser cannot opt out of Commerce or choose a cheaper quote.
        commerce=path.startswith("commerce/")
        public=commerce or path.startswith("customer/")
        if public:
            path=path.split("/",1)[1]
        if commerce and self.command=="POST":
            amount,path=path.split("/",1)
            reserved=int(amount)
        if self.command=="GET":
            if path.startswith("operations/") and not public:
                if account != "operations":
                    return self.reply(403,{})
                if path=="operations/jobs":
                    paths=sorted(STORE.glob("*/*/status.json"),key=lambda p:p.stat().st_mtime,reverse=True)
                    return self.reply(200,dict(jobs=[dict(report(p),owner=p.parent.parent.name) for p in paths]))
                m=re.fullmatch(f"operations/([a-f0-9]{{64}})/({ID})/(details|original|checked|previous)",path)
                if not m:
                    return self.reply(404,{})
                owner=STORE/m[1]
                if m[3]=="details":
                    folder=owner/m[2]
                    return self.reply(200,account_view.details(folder,json.loads((folder/'status.json').read_text())))
                path=m[2]+"/"+m[3]
            if path=="jobs":
                if public:
                    with SUBMIT:
                        data=account_view.public_jobs(owner,ENABLED and ANTIGRAVITY,recovery_mode,commerce)
                    return self.reply(200,data)
                statuses=sorted(owner.glob("*/status.json"),key=lambda p:p.stat().st_mtime,reverse=True)
                return self.reply(200,dict(enabled=ENABLED,pipeline=7,defaultEngine="antigravity",
                                           imageTools=True,antigravity=ANTIGRAVITY,
                                           failedDrafts=draft_records.recent(owner),
                                           jobs=[report(p) for p in statuses]))
            if public and (extra:=re.fullmatch(f"({ID})/(cover|story|draft)",path)):
                folder=owner/extra[1]
                if extra[2]=="draft":
                    if not (folder/"draft.json").is_file() or not account_view.draft_credit(
                            owner,account_view.statuses(owner),extra[1],commerce):
                        return self.reply(404,{})
                    source=json.loads((folder/"draft.json").read_text())
                    return self.reply(200,{k:source.get(k) for k in
                        ("script","background","roles","uncertain","draftId","draftPoints","targetSeconds")})
                job=json.loads((folder/"status.json").read_text())
                if extra[2]=="story":
                    source=json.loads((folder/"script.json").read_text())
                    return self.reply(200,{k:source.get(k) for k in
                        ("script","background","characters","seconds","style","ratio")})
                movie=folder/"movie.mp4"
                if not job.get("movie") or movie.is_symlink():
                    return self.reply(404,{})
                return self.reply(200,account_view.cover(HOME/"c09/venv/bin/ffmpeg",movie,movie.stat().st_mtime_ns))
            match=re.fullmatch(f"({ID})/(original|checked|previous)",path)
            if not match:
                return self.reply(404,{})
            folder=owner/match[1]
            result=json.loads((folder/"status.json").read_text())
            revised=match[2]=="checked"
            if not result.get("inspected" if revised else "movie"):
                return self.reply(404,{})
            if match[2]=="previous":
                previous=folder/"previous.mp4"
                if result.get("pipeline")!=7 or not previous.is_file() or previous.is_symlink():
                    return self.reply(404,{})
                return self.reply(200,previous)
            return self.reply(200,folder/("revised" if revised else ".")/"movie.mp4")
        if path not in ("film","draft","resume") or not re.fullmatch(ID,ident):
            return self.reply(403,{})
        body=json.loads(raw)
        if public and path == "draft":
            body.pop("model", None)  # Routing is controlled exclusively by the server.
        elif public:
            body.update(model=HELIUM,engine="antigravity",imageTools=True)
        if not ENABLED and not (path=="resume" and body.get("offlineOnly") is True):
            return self.reply(403,{})
        if path=="resume":
            with SUBMIT:
                if public:
                    if not re.fullmatch(ID,body["id"]):
                        return self.reply(400,{})
                    current=json.loads((owner/body["id"]/"status.json").read_text())
                    if bool(current.get("commerce"))!=commerce or (commerce and reserved!=current.get("points")):
                        return self.reply(400,{})
                    body=dict(id=current['id'],attempt=body['attempt'],engine='antigravity',
                              offlineOnly=recovery_mode(owner/current['id'],current)=='offline')
                return self.reply(202,resume(owner,body,ident))
        if public and path == "draft":
            model = draft_records.FLASH if "revision" in body else draft_records.PRO
        else:
            model=body.get("model",HELIUM)
            if model not in MODELS:
                return self.reply(400,{})
        body["model"]=model
        if path=="film":
            if model==HELIUM and body.get("engine","antigravity")=="antigravity":
                body.setdefault("imageTools",True)
            if type(body.get("imageTools",False)) is not bool or (body.get("imageTools") and model!=HELIUM):
                return self.reply(400,{})
            validate(body)
            revisions=body.get("revisionIds",[])
            if not isinstance(revisions,list):
                return self.reply(400,{})
            draft_ids=([body["draftId"]] if body.get("draftId") is not None else [])+revisions
            if any(not isinstance(key,str) or not re.fullmatch(ID,key) or
                   not (owner/key/"draft.json").is_file() for key in draft_ids):
                return self.reply(400,{})
        else:
            target=body.get("targetSeconds")
            if (len(raw)>(96*1024 if "revision" in body else 24000) or not isinstance(body.get("roleInstructions"),str)
                    or not isinstance(body.get("roles"),list)
                    or not all(isinstance(name,str) for name in body["roles"])
                    or (target is not None and (type(target) is not int or not 10<=target<=180))):
                return self.reply(400,{})
            if "revision" in body:
                source=body.get("script")
                bg=body.get("background")
                estimate=body.get("estimateSeconds")
                mode=body["revision"]
                if (mode not in ("shorten","expand") or target is None
                        or not isinstance(source,str) or not source.strip() or len(source)>SCRIPT_LIMIT
                        or not isinstance(bg,str) or len(bg)>BACKGROUND_LIMIT
                        or type(estimate) is not int or estimate<10
                        or (target>=estimate if mode=="shorten" else target<=estimate)):
                    return self.reply(400,{})
            elif not isinstance(body.get("idea"),str) or not body["idea"].strip() or len(body["idea"])>2000:
                return self.reply(400,{})
            draft_ids=[]
        folder=owner/ident
        fingerprint=hashlib.sha256((self.path if commerce else path).encode()+raw).hexdigest()
        with SUBMIT:
            # Replays must work even when the original used the last points.
            if folder.exists():
                if (folder/"hash").read_text()!=fingerprint:
                    return self.reply(409,{})
                if path=="film":
                    if not (folder/"status.json").exists():
                        return self.reply(409,{})
                    return self.reply(200,{"id":ident})
                if not (folder/"draft.json").is_file():
                    failed = draft_records.failure(folder)
                    if failed:
                        return self.reply(422, {"failedDraft":failed})
                    return self.reply(409,{"error":"draft_pending"})
                return self.reply(200,json.loads((folder/"draft.json").read_text()))
            if public and path == "draft" and not WRITER_KEY:
                return self.reply(503, {"failedDraft":{"reason":"service"}})
            price=credit=0
            if public:
                jobs=account_view.statuses(owner)
                if path=="film":
                    price=body["seconds"]*account_view.RATE
                    # Only an already signed legacy reservation can finish at its old price.
                    claimed=body.pop("draftCredit",0)
                    if claimed:
                        if not (commerce and claimed==account_view.DRAFT_PRICE and reserved==price-claimed
                                and account_view.draft_credit(owner,jobs,body.get("draftId"),commerce)==claimed):
                            return self.reply(409,{"error":"draft_credit_changed"})
                        credit=claimed
                        price-=credit
                elif "revision" not in body:
                    price=account_view.DRAFT_PRICE
                if commerce and reserved!=price:
                    return self.reply(400,{})
                if not commerce and price and price>account_view.balance(owner,jobs):
                    raise InsufficientPoints()
            folder.mkdir(parents=True)
            (folder/"hash").write_text(fingerprint)
            if path=="film":
                return self.queue_film(folder,body,public,draft_ids,price,credit,commerce)
            if price and not commerce:
                account_view.draft_holds.add(folder)

        # Do not hold the submission lock while waiting for the writer.
        start=time.time()
        result=None
        try:
            result=draft_records.generate(folder,WRITER_KEY if public else KEY,model,body)
        finally:
            with SUBMIT:
                account_view.draft_holds.discard(folder)
                if result is not None:
                    result.update(draftId=ident, draftSeconds=round(time.time()-start,1), draftPoints=price)
                    if commerce:
                        result["commerce"]=True
                    if price:
                        result["targetSeconds"]=body.get("targetSeconds")
                    save(folder/"draft.json",result)
        if result is None:
            return self.reply(422, {"failedDraft":draft_records.failure(folder)})
        return self.reply(200,result)

    def queue_film(self,folder,body,public,draft_ids,price,credit,commerce):
        owner,ident=folder.parent,folder.name
        model=body["model"]
        engine=body["engine"]
        pipeline=7 if engine=="antigravity" else (6 if model==HELIUM else 5)
        status=dict(id=ident,model=model,pipeline=pipeline,engine=engine,title=body["script"].strip().splitlines()[0][:36],stage="排队中",
                    submitted=time.time(), duration=body["seconds"], inspect=body.get("inspect",False))
        if public:
            status["points"]=price
            if commerce:
                status["commerce"]=True
            if body.get("draftId"):
                status["creditedDraftId"]=body["draftId"]  # Historical key for used draft receipts.
            if credit:
                status["draftCredit"]=credit
        if pipeline==7:
            # Only trust a server-side draft that still matches the confirmed text.
            # A manual rewrite can intentionally change the language.
            body.pop("_confirmedLanguage",None)
            # Only the original receipt records the selected duration. A free
            # revision may match the script but must not change this setting.
            body.pop("_timedDraft",None)
            for draft_id in reversed(draft_ids):
                source=json.loads((owner/draft_id/"draft.json").read_text(encoding="utf8"))
                if draft_id == body.get("draftId") and source.get("targetSeconds") is not None:
                    body["_timedDraft"]=True
                if "_confirmedLanguage" not in body and source.get("script") == body["script"]:
                    body["_confirmedLanguage"]=film_language.tag(source.get("language"))
            # Persist the confirmed inputs before acknowledging a queued job.
            batch.provision(folder,body,pipeline=7)
            status["budget"]=workshop.sdk_budget(body["seconds"])
            status["deadline"]=status["submitted"]+status["budget"]["timeLimit"]
        for draft_id in dict.fromkeys(draft_ids):
            try:
                with (owner/draft_id/"attributed").open("x") as link:
                    link.write(ident)
                source=json.loads((owner/draft_id/"draft.json").read_text())
                status.setdefault("draftIds",[]).append(draft_id)
                status["draftSeconds"]=round(status.get("draftSeconds",0)+source["draftSeconds"],1)
            except FileExistsError:
                pass
        save(folder/"status.json",status)
        POOL.submit(send_film,folder,body,status)
        return self.reply(202,{"id":ident})

    def do_GET(self):
        try:
            self.handle_task()
        except InsufficientPoints:
            self.reply(402,{"error":"insufficient_points"})
        except Exception:
            self.reply(400,{})
    do_POST=do_GET


if __name__=="__main__":
    args=argparse.ArgumentParser()
    args.add_argument("--allow-paid",action="store_true")
    args.add_argument("--antigravity",action=argparse.BooleanOptionalAction,default=True,
                      help="Enable the default SDK engine (use --no-antigravity for legacy only)")
    options=args.parse_args()
    ENABLED=options.allow_paid
    if options.antigravity:
        import sdk_film
        sdk_film.check_install()
        ANTIGRAVITY=True
    os.umask(0o077)
    env=(ROOT.parent/".dev.vars").read_text(encoding="utf-8-sig")
    writer=re.search(r"^STICKMAN_LLM_API_KEY\s*=\s*(.+)$",env,re.M)
    if writer:
        WRITER_KEY=writer[1].strip().strip("'\"").encode()
    key=re.search(r"^STICKMAN_IMAGE_API_KEY\s*=\s*(.+)$",env,re.M)
    if not key or not (KEY:=key[1].strip().strip("'\"").encode()):
        raise SystemExit("Missing Tuzi configuration")
    os.environ["PATH"]=str(HOME/"c09/venv/bin")+":"+os.environ["PATH"]
    if not all((HOME/f).exists() for f in ("c09/venv/bin/ffmpeg","bin/node","c09/node_modules",
            "c10/local-voice/model.onnx","c10/local-voice/voices.bin","m16/zh","c10/voice-deps","c10/speech-deps")):
        raise SystemExit("Missing local rendering dependencies")
    # Keep this below the Windows dynamic range reserved by Hyper-V/WSL.
    server=ThreadingHTTPServer(("127.0.0.1",19350),Handler)
    for status in STORE.glob("*/*/status.json"):
        job=json.loads(status.read_text())
        if not job.get("finished") and "submitted" in job:
            job.setdefault("started",job["submitted"])
            if job.get("pipeline")==7 and job.get("movie"):
                job.update(refining=False,stage="服务中断，已保留最近通过校验的版本")
            else:
                job.update(stage="本地服务已中断，未自动重试")
            save(status,dict(job,finished=status.stat().st_mtime))
    if ENABLED:
        Thread(target=reconcile,args=(STORE,KEY),daemon=True).start()
    server.serve_forever()
