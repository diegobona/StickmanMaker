"""Entrypoint for a single isolated job. Inputs contain words and timings, never rendering commands."""
import hashlib
import json
from pathlib import Path
from characters import resolve_cast
import re
import subprocess
import sys
import time
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent / "vendor"
sys.path.insert(0, str(ROOT))
from produce import ts
import direct


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def run(*args, timeout=90):
    return subprocess.run(args, check=True, timeout=timeout, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, encoding="utf8")


def ff(*args):
    return run("ffmpeg", "-nostdin", "-hide_banner", "-y", "-xerror", *args)


def render():
    start = time.perf_counter()
    elapsed = {}
    def checkpoint(label):
        elapsed[label] = round(time.perf_counter() - start, 3)

    data = json.loads(Path("input.json").read_bytes())
    cast = resolve_cast(data.get("cast"))
    text = data["text"]
    policy_in=data.get("speechPlan") or {}
    duration = policy_in.get('duration', 30) if policy_in.get('engine') == 'fast' else 30
    require(type(duration) is int and 10 <= duration <= 180, 'duration')
    scale=duration/30
    marks = data["words"]
    # Fast keeps silent movement marks on the same clock as speech. The
    # per-track limits have already been checked by the local voice worker.
    fast = policy_in.get('engine') == 'fast'
    require(isinstance(text, str) and 0 < len(text) <= (3200 if fast else 2000)
            and len(text.split()) <= (185*6 if fast else 130*scale), "text size")
    require(0 < len(marks) <= (328*6 if fast else 160*scale), "word count")
    breaks = data.get('sceneBreaks', [])
    require(isinstance(breaks, list) and len(breaks) < 20 and
            all(type(i) is int and 0 < i < len(marks) for i in breaks) and
            breaks == sorted(set(breaks)), "scene boundaries")
    from story.speech_plan import checked
    policy = checked(data,len(marks))
    cues = policy['cues'] if policy else []
    # Align glosses and shots at native turn boundaries, even without punctuation.
    cuts = sorted(set(breaks) | {k for c in cues for k in (c['i'],c['j']) if 0 < k < len(marks)})
    if policy and any(r['role'] in ('guest','guestThought') for r in cues + data['deliveryTrack']['turns']):
        cast = {**cast, 'spec': {**cast['spec'], 'dialogue': True}}
    for i in cuts:
        marks[i]['sceneStart'] = True
    prev = -1
    for mark in marks:
        require(len(mark["word"]) <= 100 and prev < mark["a"] < mark["b"] <= duration and mark["a"] >= 0, "timestamps")
        prev = mark["a"]
    info = sf.info("voice.wav")
    require(info.format in ("WAV", "WAVEX") and info.channels in (1, 2)
            and info.samplerate in (48000, 96000) and duration-1 <= info.duration <= duration
            and marks[-1]["b"] <= info.duration, "voice format")
    ff("-i", "voice.wav", "-af", f"aresample=48000,apad=whole_len={duration*48000}",
       "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", "speech.wav")
    baseline = sys.argv[1:] == ["--baseline"]
    zh = bool(re.search(r'[\u4e00-\u9fff]', text))
    if fast:
        from story.fast import timeline
        plan = timeline(data, zh)
    elif baseline:
        plan = direct.direct(text, marks, 30)
    elif zh:
        from story.planner import build
        from story.mandarin import localize, visual_words, native_track
        lines = (data.get("storyboard") or {}).get("lines")
        gloss, timings = visual_words(marks, lines)
        identity = native_track(text, marks, lines, policy)
        # Existing scene directors own their blocking and use the same native
        # speech_turns. Never infer speakers from translated first-person words.
        visual_cuts = [i for i,m in enumerate(timings) if m.get('sceneStart')]
        plan = build(gloss, timings, cast=cast, track=False, breaks=visual_cuts, policy=policy)
        localize(plan, marks, text, cast["spec"]["voice"])
    else:
        from story.planner import build
        plan = build(text, marks, story=data.get("storyboard"), cast=cast, breaks=cuts, policy=policy)
    if not baseline and not fast:
        from story.support import direct_support
        direct_support(plan)
        from story.memory import direct_memory
        direct_memory(plan,cast["spec"]["dialogue"])
        from story.encounters import direct_encounters
        direct_encounters(plan,cast["spec"]["dialogue"])
        from story.conversation import direct_conversation
        direct_conversation(plan,cast["spec"]["dialogue"])
        from story.fixtures import direct_fixtures
        direct_fixtures(plan,cast["spec"]["dialogue"])
        from story.disguise import direct_disguise
        direct_disguise(plan,cast["spec"]["dialogue"])
        from story.pov import direct_pov
        direct_pov(plan,cast["spec"]["dialogue"])
        from story.portrait import direct_portrait
        direct_portrait(plan,cast["spec"]["dialogue"])
        from story.reflection import direct_reflection
        direct_reflection(plan,cast["spec"]["dialogue"])
        from story.aside import direct_aside
        direct_aside(plan,cast["spec"]["dialogue"])
        from story.gaits import direct_gaits
        direct_gaits(plan,cast["spec"]["dialogue"])
        from story.hatch import direct_hatch
        direct_hatch(plan,cast["spec"]["dialogue"])
        # An optional specialty director may rebuild the timeline. Give the
        # author's explicit cuts priority if that would erase one of them.
        def respects_cuts():
            return all(any(abs(s['at']-marks[i]['a'])<.002 for s in plan['shots']) for i in cuts)
        if not zh and not respects_cuts():
            plan = build(text, marks, story=data.get("storyboard"), cast=cast, breaks=cuts, policy=policy)
        if zh:
            staged=any(plan.get(k) for k in ('trajectory','support','memory','encounter','conversation',
                                              'fixtures','disguise','pov'))
            if staged and not cues and respects_cuts():
                plan['attribution']=identity.compile()
            else:
                plan=build(gloss,timings,cast=cast,track=identity,breaks=visual_cuts,policy=policy)
                localize(plan,marks,text,cast["spec"]["voice"])
        from story.attribution import check_track
        check_track(plan)
        from story.prop_state import SPECIAL, compile_props
        if not any(plan.get(k) for k in SPECIAL):
            from story.planner import parse
            from story.cinematography import direct_camera
            syntax = []
            analysis = parse(plan['words'],syntax)
            direct_camera(plan,cast,analysis)
            compile_props(plan,cast,parsed=(analysis,syntax),casting=policy.get('casting') if policy else None)
        if breaks:
            require(respects_cuts(), "scene coverage")
            plan['sceneBreaks'] = [marks[i]['a'] for i in breaks]
    if not fast:
        require(("" if zh else " ").join(x["text"] for x in plan["captions"]) == " ".join(text.split()), "caption text")
    if not baseline and not fast:
        from story.delivery import apply_delivery
        apply_delivery(plan, data, cast)
    action_only = bool(plan.get('actionOnly')) or sys.argv[1:] == ["--action-only"]
    if action_only:
        # Offline conversions can also start from an old spoken checkpoint.
        # Silence the actual audio bus before every mixer, including stock audio.
        plan.update(actionOnly=True, captions=[])
        plan.pop('thoughts', None)
        if data.get('delivery') != 'action':
            plan.pop('deliveryTrack', None)
            sf.write('speech.wav',np.zeros(1440000,dtype=np.float32),48000)
    if not baseline and not fast:
        from story.ensemble import direct_ensemble
        direct_ensemble(plan, cast)
    require(all(0 <= x["a"] < x["b"] <= duration for x in plan["captions"]), "caption timing")
    Path("cast.json").write_text(json.dumps(cast), encoding="utf8")
    Path("timeline.json").write_text(json.dumps(plan, ensure_ascii=False), encoding="utf8")
    Path("captions.srt").write_text("".join(
        f"{n+1}\n{ts(x['a'])} --> {ts(x['b'])}\n{x['text']}\n\n" for n,x in enumerate(plan["captions"])), encoding="utf8")
    if sys.argv[1:] == ["--backdrops"]:
        run("node", str(ROOT / "engine/stage.cjs"), "--inventory", timeout=15)
        return
    checkpoint("plan")
    replacement=(plan.get('encounter',{}).get('click') or plan.get('disguise',{}).get('foley')
                 or plan.get('pov',{}).get('click'))
    if replacement and not action_only and not policy:
        # An isolated sound cue keeps its caption and time slot. Foley
        # replaces the spoken syllables, without cutting adjacent dialogue.
        start_click,end_click=replacement
        speech,rate=sf.read('speech.wav')
        a,b=round(rate*start_click),round(rate*end_click)
        fade=min(round(rate*.012),(b-a)//2)
        if fade:
            speech[a:a+fade]*=np.linspace(1,0,fade)
            speech[a+fade:b-fade]=0
            speech[b-fade:b]*=np.linspace(0,1,fade)
        sf.write('speech.wav',speech,rate)
    run(sys.executable, str(ROOT / "engine/audio.py"))
    if not fast and (action_only or data.get('delivery')=='lines' or plan.get('cameraTrack') or plan.get('ensembleTrack') or plan.get('propRequests') or any(plan.get(k) for k in ('trajectory','support','memory','encounter','conversation','fixtures','disguise','pov'))):
        from story.motion_audio import render_motion_audio
        render_motion_audio(plan)
    if plan.get('thoughts'):
        from story.reflection_audio import mix_thoughts
        mix_thoughts(plan)
    levels = {}
    for name in ("speech", "music", "foley", "sound"):
        signal, rate = sf.read(name+".wav", dtype="float32")
        level = float(np.sqrt(np.mean(signal ** 2)))
        require(rate == 48000 and len(signal) == duration * rate and
                (not np.any(signal) if action_only and name == 'speech' else 0.00001 < level < 1), "invalid "+name)
        levels[name] = round(level, 6)
    checkpoint("mix")
    if fast:
        from story.fast import compose
        compose(plan, run)
    else:
        run("node", str(ROOT / ("engine/render.cjs" if baseline else "engine/stage.cjs")), timeout=480)
    checkpoint("encode")
    decode = ff("-progress", "pipe:1", "-i", "film.mp4", "-map", "0:v:0", "-map", "0:a:0",
                "-af", "volumedetect", "-f", "null", "-")
    frames = int(re.findall(r"^frame=(\d+)", decode.stdout, re.M)[-1])
    peak = float(re.findall(r"max_volume: ([-.\d]+) dB", decode.stderr)[-1])
    require(frames == duration*30 and "1080x1920" in decode.stderr and "30 fps" in decode.stderr
            and "Audio: aac" in decode.stderr and -50 < peak <= 0, "movie QC")
    ff("-ss", "1", "-i", "film.mp4", "-frames:v", "1", "-q:v", "3", "cover.jpg")
    frames_at = [int((s["at"]+s["end"])*15) for s in plan["shots"]]
    choose = "+".join(f"eq(n\\,{frame})" for frame in frames_at)
    ff("-i","film.mp4","-vf",f"select={choose},scale=180:320,tile=5x{(len(frames_at)+4)//5}",
       "-frames:v","1","-q:v","3","shots.jpg")
    checkpoint("qc")
    report = dict(cast=cast, planner=plan.get('planner','legacy'), warnings=plan.get('warnings',[]), frames=frames, shots=len(plan["shots"]), captions=len(plan["captions"]),
                  levels=levels, peakDb=peak, elapsedSeconds=elapsed, seconds=plan["seconds"],
                  sha256=hashlib.sha256(Path("film.mp4").read_bytes()).hexdigest())
    if fast:
        report.update(actionOnly=action_only, video=plan['video'], language=plan['language'],
                      delivery=plan['deliveryTrack'], director=plan['info'])
    elif not baseline:
        report['actionOnly'] = action_only
        if 'deliveryTrack' in plan:
            clock = plan['deliveryTrack']
            report['delivery'] = dict(mode=clock['mode'], unit=clock['unit'], castVersion=clock['castVersion'],
                voices=sorted({r['voice'] for r in clock['turns'] if r['voice']}),
                lines=sum(r['role'] in ('lead','guest') for r in clock['turns']))
        if zh:
            report.update(language="zh",voice=plan["voice"])
        stage = json.loads(Path("motion.json").read_bytes())
        rows = stage["byShot"]
        if plan.get('ensembleTrack'):
            from story.ensemble import audit_ensemble
            audit_ensemble(plan,rows,report)
        if any(row.get('looks') for row in rows):
            report['looks'] = [dict(shot=row['n'], roles=row['looks'], freeWaves=row.get('waveFrames',0))
                               for row in rows if row.get('looks')]
        if action_only:
            require(not any(r['speaking'] for r in rows), 'unexpected speech')
        if 'deliveryTrack' in plan:
            report['delivery']['mouthFrames'] = {role:sum(c.get(role,0) for row in rows
                    for c in row.get('spokenEvents',{}).values()) for role in ('lead','guest')}
            for r in rows:
                for key, counts in r.get('spokenEvents', {}).items():
                    who = next(x['role'] for x in clock['turns'] if x['i'] <= int(key) < x['j'])
                    require(all(not count or role == who for role,count in counts.items()), 'incorrect speaker')
        # Expose actual use, including any fallback after the decoder rejects an asset.
        inventory = Path("background-inventory.json")
        wanted = []
        if inventory.is_file():
            wanted = json.loads(inventory.read_bytes())["requested"]
            report["missingBackgrounds"] = sorted(set(wanted)-{x["background"] for x in rows})
            if report["missingBackgrounds"] and not any(x.get('site') for x in rows):
                report["warnings"].append(dict(code="background_fallback"))
        from story.spaces import audit_spaces
        audit_spaces(report,rows,wanted)
        director = data.get("storyboard")
        if isinstance(director, dict):
            from story.contract import director_report
            report["director"] = director_report(director)
        require(sum(x["frames"] for x in rows) == frames and len(rows) == len(plan["shots"]), "motion coverage")
        from story.prop_state import check_results
        check_results(plan,rows)
        if plan.get('propRequests'):
            from story.capabilities import report_assets
            status=Path('props.json')
            report_assets(plan,rows,report,json.loads(status.read_bytes()) if status.exists() else {})
        if plan.get('cameraTrack'):
            from story.cinematography import audit_camera
            audit_camera(plan,rows,report)
        report["motion"] = dict(
            version=stage["version"], sets=stage["sets"], views=stage["views"],
            backgrounds=sorted({x["background"] for x in rows}),
            backgroundShots=sum(x["background"] != "built-in" for x in rows),
            joins=sum(x["join"] for x in rows), maxJoinDelta=max(x.get("joinDelta",0) for x in rows),
            inserts=[x["insert"] for x in rows if x["insert"]],
            guestFrames=sum(x["guestFrames"] for x in rows), speakingFrames=sum(x["speaking"] for x in rows),
            handSamples=sum(x["handFrames"] for x in rows), footSamples=sum(x["feet"] for x in rows),
            maxGripError=max(x["maxGripError"] for x in rows),
            maxFloorError=max(x["maxFloorError"] for x in rows),
        )
        handled=[s for s in plan['shots'] if s.get('handling')]
        if handled:
            report['motion']['props']=dict(
                shots=len(handled), events=sum(len(s['handling']['events']) for s in handled),
                missing=sum(w['code']=='prop_result_missing' for w in report['warnings']),
                sharedFrames=sum(x.get('sharedGrip',0) for x in rows),
                maxSupportError=max(x.get('maxSupportError',0) for x in rows))
        for x in rows:
            for issue, condition in (
                ("count_mismatch", x.get("countErrors",0) > 0),
                ("prop_overlap", x.get("overlapFrames",0) > 2),
                ("support_gap", x.get("maxSupportError",0) > 2),
                ("grip", x["maxGripError"] > 2),
                ("footing", x["maxFloorError"] > 2),
                ("subtitle_area", x["objectBottom"] > 690),
                ("repeated_view", x["repeat"] >= 3),
                ("motion_step", x["maxStep"] > 48 or x.get("joinDelta",0)>5),
            ):
                if condition:
                    report["warnings"].append(dict(shot=x["n"], code=issue, term=x["item"] or x["action"]))
        from story.capabilities import explain
        explain(plan,report)
    Path("report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report))


if __name__ == "__main__":
    render()
