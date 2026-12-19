"""Synthetic unit ranges only. Run with web/renderer on PYTHONPATH."""
from itertools import permutations
from story.attribution import Event, Track
from story.mandarin import VOICES, mandarin_events, units
from story.speech_plan import checked, direct_events, arrange


roles = ['lead', 'silent', 'narrator', 'guestThought', 'off', 'device', 'guest', 'thought']
cues = [dict(i=k*3, j=k*3+3, role=r) for k, r in enumerate(roles)]
size = 3 * len(roles)
base = dict(version=1, mode='mixed', preference='auto', narrator='auto', cues=cues, breaks=[6])
data = dict(delivery='mixed', sceneBreaks=[6], speechPlan=base)
assert checked(data,size) == base
assert checked({},size) is None
for change in [
    dict(version=2),dict(mode='lines'),dict(preference='lines'),dict(narrator='none'),
    dict(breaks=[12]),dict(cues=[dict(i=0,j=2,role='alien')]),dict(cues=cues[::-1]),
    dict(cues=[cues[0],cues[0]]),dict(cues=[dict(i=1,j=size+1,role='silent')]),
]:
    try:
        checked(dict(data,speechPlan={**base,**change}),size)
    except ValueError:
        continue
    raise AssertionError(change)

# Cross the cue boundaries with unrelated sentence boundaries.
events = [Event(0,2), Event(2,5), Event(5,20), Event(20,size)]
for lead, guest in permutations(VOICES, 2):
    cast = dict(spec=dict(voice=lead,guestVoice=guest,dialogue=False))
    for zh in (True,False):
        for mode in ('narration','lines','mixed','action'):
            plan = dict(base,mode=mode)
            track = Track(direct_events(events,plan),[{}]*size)
            runs = arrange(track.events,plan,cast,zh)
            chars = [r['role'] for r in runs for _ in range(r['i'],r['j'])]
            assert len(chars)==size
            for i,role in enumerate(roles):
                want = role
                if mode=='action' or mode=='lines' and role not in ('lead','guest'):
                    want = 'silent'
                if mode=='narration' and role!='silent':
                    want = 'narrator'
                assert chars[i*3:i*3+3]==[want]*3
            if mode=='mixed':
                voices={r['role']:r['voice'] for r in runs}
                assert voices['silent'] is None
                assert voices['lead']==voices['thought']==(VOICES[lead] if zh else lead)
                assert voices['guest']==voices['guestThought']==(VOICES[guest] if zh else guest)
                assert len(set(voices.values()))==5
            assert not cast['spec']['dialogue']

for text,role in [('我心想：“赶上了。”','thought'),('她收到短信：“明早见。”','narrator'),
                  ('广播响起：“注意脚下。”','device'),('远处有人喊：“让一让。”','off')]:
    policy=dict(base,cues=[],breaks=[])
    events=direct_events(mandarin_events(text),policy)
    assert not any(e.kind=='speech' for e in events)
    assert arrange(events,policy,cast,True)[-1]['role']==role
    Track(events,units(text))
print('PASS 96 mode/voice/language combinations, 9 invalid snapshots, 4 Mandarin voice sources')
