"""Resolve two recurring cast slots from the same word indices used for narration.
Only local, validated enums reach the drawing layer. Never infer a costume from gender.
"""
import re

from .contract import CONTRACT

RECIPIENTS = CONTRACT['recipients']
ACTORS = tuple(RECIPIENTS)
SINGLE = tuple(a for a in ACTORS if a != 'both')
MODES = tuple(CONTRACT['mode'])
OWNERS = (*SINGLE,'table','none')
EVENTS = ('none','transfer','knock','open','close','point','pass','pickup','place','carry','offer')
MOVES = {'pick','grab','collect','fetch','retrieve','take','lift'}
PASS = {'give','hand','pass','return','lend','deliver','offer','bring'}
TALK = {'say','ask','answer','tell','reply','whisper','explain','speak','chat','talk','shout','yell','thank','call'}
RECALL = {'remember','recall','imagine','wonder','replay','dream','think','regret','worry'}
TEXT = {'text','message','email','inbox','notification','voicemail','sms'}
STILL = ('control','vehicle','rig','plant','fixed','furniture','instrument')
OTHER = {a:next((r for r in options if r!='none'),'none') for a,options in RECIPIENTS.items()}

def valid_roles(beat,optional=False,compiled=False):
    if optional and not {'actor','recipient','mode'}.intersection(beat):
        return True
    who=beat.get('actor')
    if (who not in ACTORS or beat.get('recipient') not in RECIPIENTS[who]
            or beat.get('mode') not in MODES):
        return False
    if not compiled:
        return True
    return (beat.get('performer') in ACTORS and beat.get('interaction') in EVENTS
            and beat.get('speaker') in (*ACTORS,'none')
            and beat.get('ownerBefore') in OWNERS and beat.get('ownerAfter') in OWNERS
            and (beat['interaction']!='transfer' or (who in SINGLE and beat['item']
                 and beat['recipient']==OTHER[who] and beat['ownerAfter']==beat['recipient'])))

def clip_actions(segments,tokens,lemmas,verbs,ws):
    """Separate coordinated physical actions when both have a usable speech interval."""
    parts=[]
    physical=MOVES|PASS|{'put','place','set','knock','open','close','receive'}
    for a,b,beat in segments:
        cuts=[a]
        for i in range(a+1,b-1):
            if lemmas[i] not in {'and','then','but'}:
                continue
            upcoming=next((k for k in range(i+1,min(i+5,b)) if lemmas[k] in physical and
                           any(t.pos_=='VERB' for t in tokens[k])),None)
            if upcoming is None or ws[i]['a']-ws[cuts[-1]]['a']<.58 or ws[b-1]['b']-ws[i]['a']<.52:
                continue
            if any(lemmas[k] in physical or k in verbs for k in range(cuts[-1],i)):
                cuts.append(i)
        for start,end in zip(cuts,cuts[1:]+[b]):
            if start<=beat['cue']<end and beat['ref']<end:
                part=beat
            else:
                cue=next((k for k in range(start,end) if k in verbs or lemmas[k] in physical),start)
                part=dict(start=start,cue=cue,ref=-1,object='',action=verbs.get(cue,'react'),
                    camera=beat['camera'],expression=beat['expression'],setting=beat['setting'],
                    direction='none',outcome='neutral')
            parts.append((start,end,part))
    return parts

def person(t,people):
    if t.lower_ in {'i','me','myself'}:
        return 'lead'
    if t.lower_ in {'we','us','ourselves'}:
        return 'both'
    if t.lower_ in {'he','she','her','him','you','herself','himself'} or t.lemma_.lower() in people:
        return 'guest'
    if t.pos_=='PROPN' and t.ent_type_=='PERSON':
        return 'guest'
    return None

def subject(tokens,people):
    # A subject governs its clause, not an embedded question or a relative clause.
    for t in tokens:
        if t.dep_ not in ('nsubj','nsubjpass') or t.head.dep_ in ('relcl','ccomp','acl'):
            continue
        who=person(t,people)
        if who:
            if any(person(x,people) and person(x,people)!=who for x in t.conjuncts):
                return 'both'
            return who
    return None

def concrete_word(mentions,a,b,item):
    return any(mentions.get(i)==item for i in range(a,b))

def assign_roles(plan,segments,syntax,lemmas,mentions,people,classify,dialogue,track=None,*,solo=False):
    plan['roles']=1
    shots=plan['shots']
    words=plan['words']
    held={}
    table=set()
    # Keep provenance while a prop rests on a surface or dialogue intervenes.
    origins={}
    previous=None
    last_subject='lead'
    last_item=''
    warned=False
    for n,(s,(a,b,beat)) in enumerate(zip(shots,segments,strict=True)):
        ts=[t for i in range(a,b) for t in syntax[i]]
        loc=lemmas[a:b]
        terms=set(loc)
        line=s['text'].lower().strip(' “"')
        prior=previous or {}
        link=bool(previous and not previous['text'].rstrip('"” ').endswith(('.','!','?')))
        explicit=subject(ts,people)
        if explicit!='both' and re.match(r'^(?:then |and |but )?(she|he)\b',line):
            explicit='guest'
        if explicit!='both' and re.match(r'^(?:then |and |but )?i\b',line):
            explicit='lead'
        inherited=last_subject if link or terms & {'they','them'} else 'lead'
        actor=explicit or beat.get('actor') or inherited
        if 'we' in terms and not explicit and not terms & {'can','could','shall'}:
            actor='both'
        source=track.context(a,b) if track else None
        if source and source.actor in ACTORS:
            actor=source.actor
        mode=beat.get('mode','narration')
        item=s['item']
        action=s['action']
        recipient=beat.get('recipient','none')
        if source and source.recipient in SINGLE:
            recipient=source.recipient
        if solo and (not source or source.kind not in ('message','speech')):
            actor,recipient='lead','none'
        speaker='none'
        event='none'
        verbs={t.lemma_.lower() for t in ts if t.pos_=='VERB'}
        spoken=verbs&TALK
        thought=bool(verbs&RECALL or 'thinking' in terms or ('plan' in terms and action=='think') or re.search(r'\b(in my head|in my mind|looking back|flashback)\b',line))
        remote=bool(re.search(r'\b(?:texted|texts|texting|emailed|emailing|messaged|messaging)\b',line) or terms&TEXT and (verbs&{'text','send','receive','read','reply','write','message','email','get','say'} or item in ('mobile-phone','e-mail')))
        quoted=(prior.get('mode')=='message' and (link or line.endswith('?') or
                s['text'].startswith(('"','“'))) and (not explicit in SINGLE or 'you' in terms or line.endswith('?')) and
                not verbs & (MOVES|PASS|{'put','open','close','walk'}))
        response=prior.get('mode')=='message' and (verbs&{'reply','respond','answer'} or
            'read' in verbs and 'it' in terms and item in ('','mobile-phone'))
        # Original speech spans outrank pronouns and imperative verbs inside a
        # quotation. Suppress stale model dialogue hints on narrated action.
        channel=source.kind if source else ''
        if source and source.uncertain and (a==0 or track.rows[a-1] is not source):
            plan['warnings'].append(dict(code='role_unclear',shot=n+1,term='speaker'))
        if channel=='speech':
            mode='dialogue'
        elif channel in ('thought','memory'):
            mode='memory'
        elif channel in ('off','device','reported','tag','unresolved'):
            mode='narration'
            if channel=='reported':
                action='react'
            if channel=='unresolved':
                plan['warnings'].append(dict(code='role_unclear',shot=n+1,term='speaker'))
        elif channel=='message' or remote or quoted or response or mode=='message':
            mode='message'
            if channel=='message' and source.actor in SINGLE:
                recipient=OTHER[actor]
            elif quoted and not remote and not response:
                actor=prior['actor']
                recipient=prior['recipient']
            elif terms & {'receive','get','read','check'} and not 'send' in terms:
                recipient=actor
                actor=OTHER[actor] if actor!='both' else 'lead'
            elif actor in SINGLE:
                recipient=OTHER[actor]
            item='mobile-phone'
            action='read' if recipient=='lead' or quoted else 'work'
            s.update(extra='',binding='message',parked=False)
        elif thought and not (spoken and next((t.lemma_.lower() for t in ts if t.pos_=='VERB'),None) in TALK):
            mode='memory'
        elif prior.get('mode')=='memory' and link and not explicit:
            mode='memory'
        elif spoken and (action!='think' or terms&{'ask','answer','reply'}) and not terms&{'myself','alone'}:
            mode='dialogue'
        elif action=='speak' and (actor=='both' or s['binding']=='person') and not terms&{'sing','song','laugh'}:
            mode='dialogue'
        elif source and source.direct and mode=='dialogue' and action!='speak':
            mode='narration'
        answer_door='answer' in verbs and prior.get('interaction')=='knock' and 'it' in terms
        if answer_door:
            mode='narration'
            item='door'
        directive=mode=='dialogue' and (channel=='speech' or any(t.dep_ in ('xcomp','ccomp') and t.head.lemma_.lower() in TALK for t in ts))
        if mode=='dialogue':
            speaker=actor
            if directive and (channel!='speech' or not item or verbs&(MOVES|PASS|{'put','place','set','open','close','receive'})):
                item=''
                action='speak'
            recipient=OTHER[actor]
            if item and not concrete_word(mentions,a,b,item) and spoken:
                item=''
            if not item and action not in ('stop','breathe'):
                action='speak'
        elif action=='speak' and not terms&{'sing','song'}:
            action='think' if mode=='memory' else 'react'
        if mode=='memory' and not item:
            action='think'
        if actor=='both' or actor==recipient:
            recipient='none'
        # Resolve named targets and it against the active hand, then the last prop.
        ref='it' in terms or 'this' in terms or 'them' in terms
        concrete=next((mentions[j] for j in range(a,b) if j in mentions and
                       classify(mentions[j]) not in ('fixed','furniture','control')),None)
        physical=verbs & (PASS|MOVES|{'place','put','set','receive','hold','open','close','knock'})
        transfer=verbs & (PASS|{'receive'})
        people_here={person(t,people) for t in ts if person(t,people)}
        pending=bool(terms & {'try','want','plan','almost','nearly','would','wish','not','never',"n't",'if','hope','might','without'} or
                     s['outcome'] in ('negated','hypothetical','goal_missed'))
        if mode in ('narration','dialogue') and actor in SINGLE and not directive and channel not in ('reported','off','device','unresolved'):
            if 'knock' in verbs and not item and prior.get('item')=='door':
                item='door'
            if physical and ref and not concrete and not s['binding']=='absent':
                if terms&{'open','close','shut'} and prior.get('item') in ('window','door','drawer'):
                    item=prior['item']
                elif held.get(actor) or last_item:
                    item=held.get(actor) or last_item
            if transfer and concrete and classify(concrete) not in STILL:
                item=concrete
            if item=='door':
                event='none'
                if verbs & {'knock','tap','rap'}:
                    event='knock'
                elif verbs & {'walk','step','go','run'} and terms & {'through','into','past'}:
                    item=''
                    action='move'
                elif not pending and (answer_door or verbs & {'open','close','shut','unlock'} or action in ('open','close')):
                    event='close' if terms&{'close','shut'} else 'open'
                if item:
                    action=event if event in ('open','close') else 'inspect'
                if event=='open' and 'for' in terms and OTHER[actor] in people_here:
                    recipient=OTHER[actor]
                if event=='open' and prior.get('interaction')=='knock' and actor!=prior['actor']:
                    recipient=prior['actor']
                    s['visitor']=True
                if terms >= {'behind','back','hand'}:
                    s['features'].append('armBack')
            elif item and 'point' in verbs:
                event='point'
                action='show'
                if 'floor' in terms or 'ground' in terms:
                    s['features'].append('floor')
            elif item and classify(item) not in STILL and s['binding']!='absent':
                # "From" can describe a surface/container rather than a giver.
                person_source=any(t.head.lower_=='from' and person(t,people) for t in ts)
                receiving='receive' in verbs or person_source and terms&{'take','get'} or (
                    transfer and any(t.dep_=='nsubjpass' and person(t,people) for t in ts))
                if transfer and any(t.dep_=='nsubjpass' for t in ts) and 'by' in terms:
                    agent=next((person(t,people) for t in ts if t.head.lower_=='by' and person(t,people)),None)
                    if agent:
                        actor,receiving=agent,False
                returning=bool(terms & {'back','return'} and origins.get(item)==OTHER[actor])
                if (transfer or receiving) and (returning or OTHER[actor] in people_here or recipient!='none' or receiving
                        or ('return' in terms and held.get(actor)==item and prior.get('actor')!=actor)):
                    if receiving:
                        actor=OTHER[actor]
                    recipient=OTHER[actor]
                    refused=terms & {'never','not',"n't",'without'}
                    if refused:
                        action='inspect'
                    else:
                        event='offer' if pending or 'offer' in verbs else 'transfer'
                        action='hold'
                elif not pending and verbs & MOVES and (action=='reach' or 'pick' in terms or 'grab' in terms):
                    event='pickup'
                    action='reach'
                elif not pending and (action=='place' or verbs&{'put','place','set'}):
                    event='place'
                    action='place'
                elif pending and physical and event=='none':
                    action='inspect' if item not in held.values() else 'hold'
            if not item and terms & {'walk','run','move','rush','go','step','cross'} and action in ('move','run'):
                if ('past' in terms and OTHER[actor] in people_here) or 'after' in terms and 'me' in terms:
                    event='pass'
                    recipient=OTHER[actor]
                elif held.get(actor):
                    event='carry'
                    item=held[actor]
        if event in ('transfer','pickup','place','knock','open','close') and physical:
            cue=next((i for i in range(a,b) if lemmas[i] in physical),s['cueWord'])
            s.update(cueWord=cue,cue=words[cue]['a'])
        before=next((k for k,v in held.items() if v==item),'table' if item in table else 'none')
        after=before
        if (mode not in ('memory','message') and actor in SINGLE and item and s['binding']!='absent'
                and not directive and channel not in ('reported','off','device','unresolved')):
            if event=='transfer':
                after=recipient
                origins[item]=actor
                if before not in ('none',actor):
                    plan['warnings'].append(dict(shot=n+1,code='role_unclear',term=item))
            elif event=='place':
                origins[item]=actor
                after='table'
            elif event=='pickup' or (action=='hold' and not pending and classify(item) not in STILL):
                after=actor
            if after!=before:
                if before in SINGLE:
                    held.pop(before,None)
                table.discard(item)
                if after=='table':
                    table.add(item)
                elif after in SINGLE:
                    held[after]=item
            if not pending:
                last_item=item
        if item=='door' and event=='none' and action in ('open','close'):
            action='inspect'
        if mode=='dialogue' and not item and recipient in SINGLE and held.get(recipient):
            s['listeningItem']=held[recipient]
        if event=='none' and before in SINGLE and before!=actor and action=='inspect' and mode=='narration':
            recipient=before if actor in SINGLE else 'none'
        if (action=='inspect' and before=='none' and item and n+1<len(shots) and
                shots[n+1]['action']=='reach' and shots[n+1]['item']==item and
                classify(item) not in STILL and mode=='narration'):
            s['parked']=True
            table.add(item)
            after='table'
        if before=='table' and event!='pickup':
            s['parked']=True
        elif after in SINGLE or event in ('pickup','transfer'):
            s['parked']=False
        if event in ('transfer','place','carry','pickup','offer','knock','open','close'):
            s['extra']=''
        if 'armBack' in s['features'] and event in ('open','close'):
            plan['warnings'][:]=[w for w in plan['warnings'] if not (w.get('shot')==n+1 and w['code']=='spatial_approximation')]
        if mode=='message':
            performer='lead' if 'lead' in (actor,recipient) else actor
        else:
            performer=actor
        if solo and performer=='lead' and recipient=='guest' and event not in ('transfer','offer','pass'):
            recipient='none'
        if not dialogue and ('guest' in (performer,recipient) or performer=='both') and mode!='message':
            if not warned:
                plan['warnings'].append(dict(shot=n+1,code='guest_unavailable',term='guest'))
                warned=True
            performer='lead'
        if actor=='both' or actor==recipient:
            recipient='none'
        if s['item']!=item:
            s.update(item=item,kind=classify(item),extra='')
        s.update(actor=actor,recipient=recipient,performer=performer,speaker=speaker,mode=mode,
                 interaction=event,action=action,ownerBefore=before,ownerAfter=after)
        if source and source.observer in ACTORS:
            s['observer']=source.observer
        last_subject=source.actor if source and source.actor in ACTORS else explicit or actor
        previous=s
