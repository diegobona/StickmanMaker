"""Local preview only. Successful drafts and film statuses are the points ledger."""
from functools import lru_cache
import json
import subprocess
from threading import Semaphore
import time

from ledger import read, tokens

STARTING_POINTS = 10_000
RATE = 10
DRAFT_PRICE = 30
# The local service serializes admissions, not the long-running writer calls.
# Only atomic draft.json receipts survive a restart.
draft_holds = set()


def paid_drafts(owner, commerce=False):
    drafts = {}
    for p in owner.glob('*/draft.json'):
        draft = read(p)
        if draft.get('draftPoints') and bool(draft.get('commerce')) == commerce:
            drafts[p.parent.name] = draft['draftPoints']
    return drafts


def balance(owner, jobs=None, drafts=None):
    if jobs is None:
        jobs = statuses(owner)
    if drafts is None:
        drafts = paid_drafts(owner)
    held = sum(DRAFT_PRICE for folder in draft_holds if folder.parent == owner)
    # Unfinished jobs reserve their full quote. On completion, only a delivered
    # movie consumes it. A resumed job reuses the same entry.
    films = sum(j.get('points', 0) for j in jobs
                if not j.get('commerce') and (not j.get('finished') or j.get('movie')))
    return STARTING_POINTS - sum(drafts.values()) - held - films


def draft_credit(owner, jobs, draft_id, commerce=False):
    # A revision is never a second voucher. A resume keeps the original job's
    # net price, even after a failed attempt released its reservation.
    if not draft_id or any(j.get('creditedDraftId') == draft_id for j in jobs):
        return 0
    draft = read(owner/draft_id/'draft.json')
    return draft.get('draftPoints', 0) if bool(draft.get('commerce')) == commerce else 0


def statuses(owner):
    paths = sorted(owner.glob('*/status.json'), key=lambda p:p.stat().st_mtime, reverse=True)
    return [read(p) for p in paths]


def public_jobs(owner, enabled, recovery_mode, commerce=False):
    jobs = statuses(owner)
    rows = []
    # Private receipts for the signed worker only. It owns the A7S reservations.
    outcomes = {}
    for j in jobs:
        done, movie = bool(j.get('finished')), bool(j.get('movie'))
        if j.get('commerce') and done:
            outcomes[j.get('resumeToken', j['id'])] = 'spent' if movie else 'released'
        elapsed = j.get('finished', time.time()) - j['submitted']
        for i in range(j.get('attempt', 0)):
            prior = read(owner/j['id']/'attempts'/f'{i}.json')
            if prior.get('commerce'):
                outcomes[prior.get('resumeToken', j['id'])] = 'released'
            elapsed += prior['finished'] - prior['submitted']
        phase = ('已完成' if movie else '生成未完成') if done else (
            '正在检查画面' if movie else '正在制作动画' if j.get('started') else '正在排队')
        row = dict(id=j['id'],title=j.get('title','动画'),duration=j.get('duration'),
                   elapsed=max(0,round(elapsed)),finished=done,movie=movie,stage=phase,
                   inspected=bool(j.get('inspected')),previous=movie and (owner/j['id']/'previous.mp4').is_file())
        folder=owner/j['id']
        row.update(created=j['submitted'], reusable=(folder/'script.json').is_file())
        if movie and (folder/'movie.mp4').is_file():
            row['version']=str((folder/'movie.mp4').stat().st_mtime_ns)
        if 'points' in j:
            row['points'] = j['points'] if movie or not done else 0
            if j.get('draftCredit'):
                row['draftCredit'] = j['draftCredit']
        if done and not movie:
            # Only expose the validation category, never the SDK log or script excerpts.
            try:
                error = read(folder/'sdk-error.json')
            except (OSError, ValueError):
                error = None
            if isinstance(error, dict) and error.get('incompleteStory') is True:
                row['incompleteStory'] = True
            if bool(j.get('commerce')) == commerce and row['reusable'] and recovery_mode(folder, j):
                row.update(recoverable=True,attempt=j.get('attempt',0),quote=j.get('points',0))
        rows.append(row)
    drafts = paid_drafts(owner, commerce)
    unused = drafts.keys() - {j.get('creditedDraftId') for j in jobs}
    latest = max(unused, key=lambda k: (owner/k/'draft.json').stat().st_mtime_ns, default=None)
    data = dict(enabled=enabled, draftPrice=DRAFT_PRICE, latestDraftId=latest, jobs=rows)
    if commerce:
        outcomes.update(dict.fromkeys(drafts, 'spent'))
        for path in owner.glob('*/draft-failure.json'):
            outcomes[path.parent.name] = 'released'
        data['outcomes'] = outcomes
    else:
        data['balance'] = balance(owner, jobs, drafts)
    return data


def pure(call):
    if call['name']=='batch_edit_and_preview':
        args=json.loads(call['arguments'])
        return not args.get('changes') and not args.get('movie_argv')
    return call['name'] in ('preview','compare_views','review_versions','run_and_preview')


def details(folder, job):
    rows=[]
    for base in [folder.parent/k for k in job.get('draftIds',[])]+[folder]:
        for p in sorted((base/'calls').glob('*.json')):
            call=read(p)
            bill=base/'charges'/p.name
            cost=read(bill) if bill.is_file() else {}
            reply=base/p.name
            actions=[c['function'] for c in read(reply).get('tool_calls',[])] if (
                p.stem.startswith('turn-') and reply.is_file()) else []
            rows.append(dict(step=p.stem,started=call.get('started',0),seconds=call.get('seconds'),
                actions=[a['name'] for a in actions],preview=bool(actions) and all(map(pure,actions)),
                images=len(call.get('previews',[])),size=call.get('bodyBytes'),tokens=tokens(call)[0],
                retries=call.get('connect_retries',0),failures=call.get('uploadFailures',[]),
                error=call.get('transportError'),state=cost.get('state','pending'),cny=cost.get('cny'),
                reserved=call.get('reservedCny')))
    logs=[read(p).get('log','') for p in folder.glob('exec-*.json')]
    return dict(rows=sorted(rows,key=lambda r:r['started']),
        batchFailures=sum('unique context' in s or 'Overlapping edit' in s for s in logs),
        applied=sum('Applied ' in s and ' edits in ' in s for s in logs),
        executionErrors=sum(not s.startswith('exit 0') for s in logs))


# Cache only small stills, keyed by the delivered version. Bound local decoding
# separately so opening the gallery doesn't start a decoder for every film.
decoders = Semaphore(2)


@lru_cache(maxsize=80)
def cover(ffmpeg, movie, version):
    with decoders:
        return subprocess.run([str(ffmpeg), '-v', 'error', '-nostdin', '-threads', '1',
            '-ss', '1', '-i', str(movie), '-frames:v', '1', '-vf',
            'scale=480:360:force_original_aspect_ratio=decrease', '-threads', '1',
            '-f', 'image2pipe', '-vcodec', 'mjpeg', '-'], timeout=10,
            stdout=subprocess.PIPE, check=True).stdout
