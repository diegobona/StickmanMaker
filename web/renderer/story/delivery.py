"""Native speech and action spans shared by synthesis, lips and subtitles."""
import re
from .mandarin import HAN, VOICES, mandarin_events, units


def parse_script(text):
    if HAN.search(text):
        return units(text), mandarin_events(text)
    from .planner import parse, PEOPLE
    from .attribution import english_track
    # Speaker resolution reads tokens only, independent of the storyboard,
    # camera cuts, voice speed and any remote model.
    words = text.split()
    tokens = [dict(w=w) for w in words]
    syntax = []
    lemmas = parse(tokens, syntax)[0]
    return words, english_track(tokens, syntax, lemmas, PEOPLE).events


def voice_map(cast, zh):
    spec = cast['spec']
    lead = spec['voice']
    other = spec.get('guestVoice') or ('am_michael' if lead.startswith('af_') else 'af_heart')
    voices = dict(narrator=lead, lead=lead, guest=other,
                  device='af_bella' if lead != 'af_bella' else 'am_echo', off='am_echo')
    if not spec['dialogue']:
        voices = dict.fromkeys(voices, lead)
    return {k: VOICES[v] if zh else v for k,v in voices.items()}


def script_runs(events, mode, voices):
    if mode not in ('spoken', 'lines', 'action'):
        raise ValueError('delivery')
    runs = []
    for e in events:
        if e.kind == 'speech':
            role = e.actor
        elif e.quote and e.kind in ('device', 'off'):
            role = e.kind
        else:
            role = 'narrator'
        if mode == 'action' or mode == 'lines' and role not in ('lead','guest'):
            role = 'silent'
        if runs and role == runs[-1]['role'] and role in ('silent','narrator'):
            runs[-1]['j'] = e.j
        else:
            runs.append(dict(i=e.i, j=e.j, role=role, voice=voices.get(role)))
    return runs


def score(cast, mode, zh, runs, marks):
    return dict(version=1, castVersion=cast['version'], mode=mode, unit='glyph' if zh else 'word',
                turns=[dict(r, a=marks[r['i']]['a'], b=marks[r['j']-1]['b']) for r in runs])


def action_marks(words, start, end):
    """Reserve time for each physical beat. Punctuation supplies reaction holds."""
    weights = [1 + .08 * min(len(w), 8) + (2.1 if re.search('[.!?。！？]', w)
               else .85 if re.search('[,;，；]', w) else 0) for w in words]
    total = sum(weights)
    used = 0
    result = []
    for w, weight in zip(words, weights):
        a = start + (end-start)*used/total
        used += weight
        b = start + (end-start)*used/total
        result.append(dict(word=w, a=a, b=b))
    result[-1]['b'] = end
    return result


def apply_delivery(plan, data, cast):
    """Reconstruct the expected binding from the compiled native attribution.
    Old replays without a score keep their original spoken clock.
    """
    clock = data.get('deliveryTrack')
    if clock is None:
        if 'delivery' in data:
            raise ValueError('missing delivery track')
        return
    from types import SimpleNamespace
    mode = data['delivery']
    marks = data['words']
    zh = plan.get('language') == 'zh'
    events = [SimpleNamespace(kind=e['kind'], quote=e['quoted'], actor=e['actor'], i=e['i'], j=e['j'])
              for e in plan['attribution']['events']]
    from .speech_plan import checked, arrange
    policy = checked(data,len(marks))
    runs = arrange(events,policy,cast,zh) if policy else script_runs(events, mode, voice_map(cast, zh))
    if (clock != score(cast, mode, zh, runs, marks)
            or [m['word'] for m in marks] != (units(data['text']) if zh else data['text'].split())
            or any(x['b'] > y['a'] + 1e-6 for x,y in zip(marks, marks[1:]))):
        raise ValueError('inconsistent voice binding')
    plan['deliveryTrack'] = clock
    caps = []
    for cap in plan['captions']:
        for r in clock['turns']:
            i,j = max(r['i'],cap['i']), min(r['j'],cap['j'])
            if i >= j or r['role'] == 'silent':
                continue
            text = ('' if zh else ' ').join(m['word'] for m in marks[i:j])
            a = marks[i]['a'] if i else 0
            b = marks[j]['a'] if j<len(marks) else plan['seconds']
            if mode == 'lines' or policy and any(not v['voice'] for v in runs):
                a = marks[i]['a']
                b = min(b, r['b']+.08)
                if zh:
                    text = re.sub('[“”‘’「」"]', '', text)
            caps.append(dict(i=i, j=j, a=a, b=b, text=text, role=r['role']))
    if mode == 'lines' and not caps:
        raise ValueError('no spoken lines')
    expected = [i for r in runs if r['voice'] for i in range(r['i'],r['j'])]
    if [i for c in caps for i in range(c['i'],c['j'])] != expected:
        raise ValueError('caption coverage')
    # The Mandarin pronunciation tokenizer attaches punctuation to the preceding
    # glyph. Move opening quotes to the new SRT cue without moving any syllable.
    if zh and mode != 'lines' and all(v['voice'] for v in runs):
        for left,right in zip(caps,caps[1:]):
            if left['text'].endswith(('“','‘','「','『')):
                right['text'] = left['text'][-1]+right['text']
                left['text'] = left['text'][:-1]
        if ''.join(c['text'] for c in caps) != data['text']:
            raise ValueError('caption text')
    plan['captions'] = caps
    if policy:
        plan['speechPolicy'] = policy
        thoughts=[dict(i=r['i'],j=r['j'],a=r['a'],b=r['b']) for r in clock['turns']
                  if r['role'] in ('thought','guestThought')]
        if thoughts:plan['thoughts']=thoughts
        else:plan.pop('thoughts',None)
    elif mode != 'spoken':
        plan.pop('thoughts', None)
    if mode == 'action':
        plan['actionOnly'] = True
