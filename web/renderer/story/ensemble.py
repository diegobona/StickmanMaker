"""Resolve public performances on the existing word clock.

An audience member is a non-speaking extra. Never add a speaker, replace a
principal, infer a line from an off-screen cue, or compete with a prop rig.
"""
import re
from itertools import groupby
from .prop_state import SPECIAL

BYSTANDER = r'\b(?:spectator|onlooker|bystander|audience member|fan in the stands|(?:child|boy|girl|kid|woman|man|person|student|lady|gentleman) (?:sitting |standing )?(?:in|from|among) (?:the )?(?:front row|back row|crowd|audience|stands))\b'
CROWD = r'\b(?:crowd|spectators|onlookers|audience|bystanders|fans in the stands)\b'
WALK = r'\b(?:walk(?:s|ed|ing)?|march(?:es|ed|ing)?|stroll(?:s|ed|ing)?|strut(?:s|ted|ting)?|strides?|striding|strode|parades?)\b'
BOW = r'\b(?:bows?|bowed|bowing)\b(?!\s+(?:tie|and arrow|of the ship))'
RECOVER = r'\b(?:straighten(?:s|ed|ing)?(?: (?:his|her|their|my|the))? (?:back|shoulders|up)|stand(?:s|ing)? tall|stood tall|regain(?:s|ed)? (?:his|her|their) composure|square(?:s|d)? (?:his|her|their) shoulders)\b'
PAUSE = r'\b(?:freeze(?:s)?|froze|freezing|stops? short|stands? still|stood still|halts?|halted|goes still)\b'
PROUD = r'\b(?:proud(?:ly)?|triumphant(?:ly)?|confident(?:ly)?|chin (?:held )?(?:high(?:er)?|up)|head (?:held )?high|strut(?:s|ted|ting)?)\b'
NEG = r"\b(?:never|not|no|nobody|without|cannot|refuses?|pretends?|dreams?|imagines?|\w+n't)\b"


def direction(shot, turns):
    a, b = shot['at'], shot['end']
    role = next((v['role'] for v in turns if v['a'] <= (a+b)/2 < v['b']), '')
    line = shot['text'].lower()
    if role in ('off', 'device'):
        return dict(kind='listen')
    if shot.get('speaker') in ('lead', 'guest') or role in ('lead','guest'):
        return dict(kind='line', actor=role if role in ('lead','guest') else shot['speaker'])
    if (shot.get('mode') not in (None, 'narration') or role in ('thought','guestThought') or
            shot.get('outcome') in ('negated','hypothetical','goal_missed') or re.search(NEG,line)):
        return dict(kind='idle')
    def has(regex):
        return bool(re.search(regex,line))
    subject=re.match(r'^(?:(?:then|and|while|as|but) )?(?:the )?(guest|lead)\b',line)
    who=subject[1] if subject else shot.get('performer','lead')
    actor = who if who in ('lead','guest') else 'lead'
    laughter = has(r'\b(?:laugh|chuckle|giggl)\w*\b')
    point = has(r'\bpoint(?:s|ed|ing)?\b')
    cheer = has(r'\b(?:clap|cheer|applaud|wave)\w*\b')
    extra=re.search(BYSTANDER,line)
    if extra and not subject and not re.search(r'\b(?:at|to|towards?|beside|greets?|thanks?|sees?|helps?|meets?)\s+(?:a |the )?(?:small |young |little )?$',line[:extra.start()]):
        return dict(kind='extra',child=has(r'\b(?:child|kid|boy|girl)\b'),point=point,laugh=laughter,cheer=cheer)
    crowd=re.search(CROWD,line)
    if crowd and re.search(r'\b(?:(?:clap|cheer|applaud|wav|laugh|chuckl|giggl|murmur|gasp|react|whisper|stare|watch|shout)\w*|boo(?:s|ed|ing)?|falls? silent)\b',line[crowd.end():]):
        return dict(kind='audience',cheer=cheer,laugh=laughter)
    if has(BOW) and (has(r'\b(?:takes?|took|taking) a bow\b') or not has(r'\b(?:a|the|my|his|her|wears?|holds?|draws?) bow\b')):
        return dict(kind='bow',actor=actor)
    if has(RECOVER):
        return dict(kind='recover',actor=actor)
    if has(PAUSE) and not has(r'\b(?:water|ice|lake|river|computer|phone|screen|temperature|freezing cold)\b'):
        return dict(kind='halt',actor=actor)
    if has(WALK) or shot.get('action')=='move':
        return dict(kind='walk',actor=actor,proud=has(PROUD),emphasis=has(r'\bhigher\b'),
                    formal=has(r'\b(?:march|strut|parad)\w*\b'),left=shot.get('direction')=='left')
    if point or laughter:
        return dict(kind='gesture',actor=actor,laugh=laughter,point=point)
    return dict(kind='idle',actor=actor)


def eligible(shot):
    site=shot.get('spaceCue',{})
    if (shot.get('item') or shot.get('handling') or shot.get('layout') or 'coverage' in shot
            or shot.get('scene')!='compose' or site.get('plane')=='imagined' or site.get('side')=='outside'
            or site.get('seated') or shot.get('mode') in ('memory','message')):
        return None
    return site.get('place',''),site.get('night',False)


def direct_ensemble(plan,cast):
    if any(plan.get(k) for k in SPECIAL):
        return
    spec=cast['spec']
    turns=plan.get('deliveryTrack',{}).get('turns',[])
    segment=0
    def zone(shot):
        nonlocal segment
        if any(abs(shot['at']-at)<.002 for at in plan.get('sceneBreaks',[])):
            segment+=1
        return segment,eligible(shot)
    for (_,place),group in groupby(plan['shots'],zone):
        shots=list(group)
        if place is None:
            continue
        actions=[direction(s,turns) for s in shots]
        street=place[0] in ('road','street')
        audience=any(a['kind'] in ('extra','audience') for a in actions)
        # An isolated gesture can run on the existing set. Do not take over
        # unrelated shots for a mention of a venue, royalty or a spoken verb.
        strong=any(a['kind'] in ('bow','halt','recover') or a.get('formal') or a.get('proud') for a in actions)
        if not (strong or audience):
            continue
        historical=any(spec[k]['hat']=='crown' for k in ('lead','guest') if k=='lead' or spec['dialogue'])
        # Preserve incomplete phrases across cuts ("points / and laughs").
        for i in range(1,len(shots)):
            a,prev=actions[i],actions[i-1]
            line=shots[i]['text'].strip().lower()
            if prev['kind']=='extra' and a['kind']=='gesture' and re.match(r'^(?:and |then )?(?:laugh|giggl|point|chuckl)',line):
                a.update(kind='extra',child=prev['child'],point=a['point'] or prev['point'],cheer=False)
                a.pop('actor',None)
            if a['kind']=='recover' and prev['kind']=='halt' and re.match(r'^(?:and |then )?(?:straighten|stand|square|regain)',line):
                a['actor']=prev['actor']
            if prev['kind']=='idle' and shots[i-1]['end']-shots[i-1]['at']<.4 and a['kind'] in ('walk','bow','recover','halt'):
                actions[i-1]=a.copy()
        # Each movement, reaction or speech turn owns one continuous clock.
        actors={a.get('actor') for a in actions if a['kind']!='idle'}
        duo=spec['dialogue'] and {'lead','guest'}<=actors
        last='lead'
        travel=0
        facing=1
        spans=[]
        for i,a in enumerate(actions):
            if a['kind']=='idle':
                continue
            key=(a['kind'],a.get('actor'))
            if i and spans and spans[-1][-1]==i-1 and key==(actions[i-1]['kind'],actions[i-1].get('actor')):
                spans[-1].append(i)
            else:spans.append([i])
        for seq in spans:
            a=actions[seq[0]]
            who=a.get('actor')
            kind=a['kind']
            if who=='guest' and not spec['dialogue']:
                continue
            if kind in ('gesture','walk','line','listen') and not (street or audience or duo):
                continue
            start=shots[seq[0]]['at']
            end=shots[seq[-1]]['end']
            attrs={k:v for i in seq for k,v in actions[i].items() if v is True}
            if kind=='walk':
                facing=-1 if a.get('left') else 1
                stride=max(2,round((end-start)/(.49 if attrs.get('formal') else .43)))
            else:stride=0
            previous=actions[seq[0]-1] if seq[0] else {}
            if who:
                last=who
            # The lead can remain in view as the audience reacts. The
            # offscreen voice itself never drives the extras' mouths.
            e=dict(kind=kind,actor=last,begin=start,end=end,street=street,period=historical,
                   audience=audience,duo=duo,travel=travel,steps=stride,dir=facing,
                   previous=previous.get('kind',''),**attrs)
            if kind=='walk':
                travel+=facing*(stride*94-min(164,44*stride))
            for i in seq:
                shots[i]['blocking']=e
        if any(s.get('blocking') for s in shots):
            plan['ensembleTrack']=True


def audit_ensemble(plan, rows, report):
    records=[]
    resolved=set()
    for i,(shot,row) in enumerate(zip(plan['shots'],rows),1):
        cue=shot.get('blocking')
        if not cue:
            continue
        check=row.get('blocking',{})
        if check.get('frames')!=row['frames'] or check.get('kind')!=cue['kind']:
            raise ValueError('missing ensemble frames')
        records.append(dict(shot=i,**check))
        if check.get('tilt',0)>.5:
            resolved.add((i,'bow'))
        if check.get('lift',0)>.75:
            resolved.add((i,'straighten'))
    if records:
        report['ensemble']=records
        report['warnings']=[w for w in report['warnings'] if not (
            w.get('code')=='approximate_gesture' and (w.get('shot'),w.get('term')) in resolved)]
