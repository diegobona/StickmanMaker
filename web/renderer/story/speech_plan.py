"""One checked native-language attribution for TTS, shot planning and lip sync."""
from dataclasses import replace
from .attribution import Event, OTHER, SINGLE
from .mandarin import VOICES

ROLES = {'lead','guest','narrator','silent','thought','guestThought','off','device'}
FAST_ROLES = {'actor','actorThought'}
MODES = {'narration','mixed','lines','action','spoken'}


def checked(data, length):
    p = data.get('speechPlan')
    if p is None:
        return None
    if (not isinstance(p,dict) or p.get('version') != 1 or p.get('mode') not in MODES
            or p['mode'] != data.get('delivery') or p.get('preference') not in MODES | {'auto'}
            or p['preference'] not in ('auto',p['mode']) or p.get('narrator') not in {'auto',*VOICES}
            or p.get('breaks',[]) != data.get('sceneBreaks',[]) or not isinstance(p.get('cues'),list)):
        raise ValueError('speech plan')
    allowed=ROLES | FAST_ROLES if p.get('engine')=='fast' else ROLES
    end=0
    for c in p['cues']:
        if (not isinstance(c,dict) or set(c)!={'i','j','role'} or c['role'] not in allowed
                or type(c['i']) is not int or type(c['j']) is not int or not end<=c['i']<c['j']<=length):
            raise ValueError('speech cue')
        end=c['j']
    if 'casting' in p:
        selection=p['casting']
        if (not isinstance(selection,dict) or selection.get('spec')!=data['cast']['spec']
                or not isinstance(selection.get('bindings'),list)
                or not isinstance(selection.get('locks'),dict)
                or any(k not in ('lead','guest','voice','guestVoice') or type(v) is not bool
                       for k,v in selection['locks'].items())):
            raise ValueError('casting snapshot')
        end=0
        for c in selection['bindings']:
            if (not isinstance(c,dict) or set(c)!={'i','j','role'} or c['role'] not in SINGLE
                    or type(c['i']) is not int or type(c['j']) is not int or not end<=c['i']<c['j']<=length):
                raise ValueError('cast anchor')
            end=c['j']
    if p.get('engine')=='fast':
        identities=p.get('casting',{}).get('identities',{})
        people=identities.get('roster',[])
        roster={person['id']:person.get('voice') for person in people}
        if len(roster)>12 or len(roster)!=len(people):
            raise ValueError('speaker roster')
        spans={(s['i'],s['j']):s['speakerId'] for s in identities.get('spans',[]) if s.get('speakerId')}
        # Silent personal portraits do not require a voice preset.
        if (any(roster.get(v) not in VOICES for v in spans.values()) or
                any(c['role'] in FAST_ROLES and (c['i'],c['j']) not in spans for c in p['cues'])):
            raise ValueError('speaker binding')
    return p


def direct_events(events, policy):
    """Apply casting to visible actions, then honour explicit speaker labels.
    Keep the native timing even when the corresponding text is silent."""
    if not policy:
        return events
    cues=policy['cues']
    selection=policy.get('casting')
    anchors=selection['bindings'] if selection else []
    solo=selection and not selection['spec']['dialogue']
    cuts=sorted({v for c in cues for v in (c['i'],c['j'])})
    result=[]
    for e in events:
        bounds=[e.i]+[i for i in cuts if e.i<i<e.j]+[e.j]
        for i,j in zip(bounds,bounds[1:]):
            row=replace(e,i=i,j=j)
            # Word / glyph indices are in the source language. Apply only at
            # a subject boundary, never to another clause inside the same span.
            anchor=next((a for a in anchors if a['i']==i),None)
            if anchor and not row.quote and row.kind in ('action','tag','memory','thought'):
                row.actor=anchor['role']
                if row.recipient==row.actor:
                    row.recipient='none'
                row.direct=True
            if solo and row.kind in ('action','tag','memory','thought'):
                row.actor='lead'
                row.observer='none' if row.observer=='none' else 'lead'
                row.recipient='none'
            cue=next((c for c in cues if c['i']<=i<c['j']),None)
            if cue:
                role=cue['role']
                if role in SINGLE:
                    if i!=cue['i']:continue
                    row=Event(i,cue['j'],role,'speech',OTHER[role],OTHER[role],direct=True,quote=True)
                elif role in FAST_ROLES:
                    if i!=cue['i']:continue
                    row=Event(i,cue['j'],kind='thought' if role=='actorThought' else 'speech',quote=True,direct=True)
                elif role in ('thought','guestThought','off','device'):
                    if i!=cue['i']:continue
                    actor='lead' if role=='thought' else 'guest' if role=='guestThought' else 'none'
                    row=Event(i,cue['j'],actor,'thought' if actor!='none' else role,quote=True,direct=True)
                elif row.kind in ('speech','unresolved','thought','off','device'):
                    row=Event(i,j,row.actor,'action',direct=row.direct)
            if policy['mode'] in ('narration','action') and row.kind=='speech':
                row=Event(row.i,row.j,row.actor,'reported',direct=True)
            result.append(row)
    if selection:
        # A quoted line inherits its reporting clause's corrected speaker.
        # Explicit speaker labels always win over this inference.
        for pos,row in enumerate(result):
            if row.kind!='speech' or any(c['i']<=row.i<c['j'] for c in cues):
                continue
            left=result[pos-1] if pos else None
            right=result[pos+1] if pos+1<len(result) else None
            tag=left if left and left.tag and left.prefix else right if right and right.tag and right.continuation else None
            if tag and tag.actor in SINGLE:
                row.actor=tag.actor
                row.recipient=row.observer=OTHER[row.actor]
    return result


def voices_for(spec,zh,policy,events):
    lead=spec['voice']
    guest=spec.get('guestVoice') or ('am_michael' if lead.startswith('af_') else 'af_heart')
    spare=[v for v in VOICES if v not in (lead,guest)]
    narrator=policy['narrator']
    if narrator=='auto':
        # An automatic narrator shown in a reviewed script must sound like
        # the audition, even for a mixed track with only a device or offscreen cue.
        separate=policy['mode']=='mixed' if policy.get('casting') else any(e.kind in ('speech','thought') for e in events)
        narrator=spare[0] if separate else lead
        if separate and policy.get('engine')=='fast':
            identities=policy['casting'].get('identities',{})
            spoken={s.get('speakerId') for s in identities.get('spans',[])}
            occupied={p['voice'] for p in identities.get('roster',[]) if p['id'] in spoken}
            narrator=next((v for v in spare if v not in occupied),narrator)
    remote=next(v for v in spare if v!=narrator)
    voices=dict(lead=lead,guest=guest,narrator=narrator,thought=lead,guestThought=guest,off=remote,device=remote)
    return {k:VOICES[v] if zh else v for k,v in voices.items()}


def role_at(e,policy):
    mode=policy['mode']
    cue=next((c for c in policy['cues'] if c['i']<=e.i<c['j']),None)
    if mode=='action' or cue and cue['role']=='silent':return 'silent'
    if mode=='narration':return 'narrator'
    if cue and cue['role'] in FAST_ROLES:return cue['role']
    if e.kind=='speech':return e.actor
    if mode=='lines':return 'silent'
    if cue:return cue['role']
    if e.quote and e.kind=='thought':
        return 'guestThought' if e.actor=='guest' else 'thought'
    if e.quote and e.kind in ('off','device'):return e.kind
    return 'narrator'


def arrange(events,policy,cast,zh):
    voices=voices_for(cast['spec'],zh,policy,events)
    identities = policy.get('casting', {}).get('identities', {})
    slots = {p['slot']: p['id'] for p in identities.get('roster', []) if p.get('slot')}
    voices_by_id={p['id']:VOICES[p['voice']] if zh else p['voice'] for p in identities.get('roster', []) if p.get('voice') in VOICES}
    remote = {s['i']: s['speakerId'] for s in identities.get('spans', []) if s.get('speakerId')}
    # Keep adjacent authored actions separate. Punctuation inside a single action
    # may split parser events, but should not create extra pauses.
    starts = {c['i'] for c in policy['cues'] if c['role'] == 'silent'} if policy.get('engine') == 'fast' else set()
    runs=[]
    for e in events:
        role=role_at(e,policy)
        if runs and runs[-1]['role']==role and role in ('silent','narrator') and e.i not in starts:
            runs[-1]['j']=e.j
        else:
            run = dict(i=e.i,j=e.j,role=role,voice=voices.get(role))
            slot = {'thought':'lead', 'guestThought':'guest'}.get(role, role)
            if policy.get('engine')=='fast' and role not in ('silent','narrator','device') and e.i in remote:
                run['speakerId']=remote[e.i]
                run['voice']=voices_by_id[remote[e.i]]
            elif role == 'off' and e.i in remote:
                slot = next(k for k, v in slots.items() if v == remote[e.i])
                run['voice'] = voices[slot]
            if slot in slots and 'speakerId' not in run:
                run['speakerId'] = slots[slot]
            runs.append(run)
    return runs
