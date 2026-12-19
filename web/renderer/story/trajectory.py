"""Compile a single-object motion explanation from narration, independent of shot cuts."""
import re

PROJECTILES = {'tennis','baseball','basketball','volleyball','soccer-ball','softball',
               'american-football','rugby-football','rock','snowball'}
THROWS = {'throw','toss','fling','hurl','pitch'}
MOVES = THROWS | {'travel','fly','move','roll','launch','shoot','kick','speed','glide','send'}
MEDIUM = {'air','molecule','particle','gas','atom'}
IMPACTS = {'hit','crash','smash','collide','slam','strike','impact','collision'}
FLOW = {'flow','divert','bend','stream','pass','curve','split','slip','swerve','move'}
STILL = {'frozen','freeze','stationary','motionless','still','immobile'}
PHASES = {'throw','flight','comparison','flow','suspended','contact'}

def bind_balls(mentions,lemmas,sports):
    """Preserve definite references. A new, explicitly named sport resets the subject."""
    previous = None
    for i,key in sorted(mentions.items()):
        if key not in sports:
            continue
        if lemmas[i]=='ball' and key=='soccer-ball':
            if i and mentions.get(i-1) in sports:
                key=mentions[i-1]
            elif previous and not {'another','new','other','different','soccer','football'} & set(lemmas[max(0,i-3):i]):
                key=previous
            mentions[i]=key
        previous=key

def light_fraction(words):
    """Accept only explicit percentages. Don't put invented numbers on a diagram."""
    numbers='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split()
    for i,w in enumerate(words):
        if not {'speed','light'} <= set(words[i+1:i+6]):
            continue
        if w=='percent' and i and words[i-1] in numbers[1:]:
            return numbers.index(words[i-1])*10
        value=words[i-1] if w=='percent' and i else w.rstrip('%') if w.endswith('%') else ''
        if re.fullmatch(r'[1-9]\d?',value):
            return int(value)
    return None

def direct_motion(plan,lemmas,mentions,neg,art,classify):
    # Keep dialogues, multi-object demonstrations and stories in their original staging.
    items=set(mentions.values())
    if len(items)!=1 or not items <= (PROJECTILES & art):
        return
    item=next(iter(items))
    shots,ws=plan['shots'],plan['words']
    if any(s['mode'] in ('message','dialogue') or s['interaction']!='none' or
           s['performer']!='lead' or 'layout' in s for s in shots):
        return
    vocab=set(lemmas)
    raw=[w['w'].lower().strip('.,!?;:"') for w in ws]
    contrast=bool(vocab & {'fast','quick','rapid','accelerate'} or {'light','speed'}<=vocab)
    compare=contrast and bool(vocab & {'compare','versus','normal','ordinary','slow','usual','slower'}
                              or {'same','time'} <= vocab)
    particles=bool(vocab & MEDIUM)
    if not (compare or particles) or not (vocab & (MOVES-{'speed'})):
        return
    if vocab & {'kitchen','office','bedroom','indoors','lounge','living','room','court','garage','backyard','beach'}:
        return
    # Material effects need their own evidence. High speed by itself never implies impact.
    cuts=[0]+[i+1 for i,w in enumerate(ws) if w['w'].rstrip('"”').endswith(('.','!','?'))]
    if cuts[-1]!=len(ws):
        cuts.append(len(ws))
    events=[]
    shown_medium=False
    named_particles=False
    def emit(kind,start,cue):
        if not events or events[-1]['kind']!=kind:
            events.append(dict(kind=kind,start=start,cue=cue))
    for a,b in zip(cuts,cuts[1:]):
        part=lemmas[a:b]
        keys=set(part)
        def first(terms):
            return next((i for i in range(a,b) if lemmas[i] in terms),a)
        denied=any(i in neg for i in range(a,b))
        shown_medium |= bool(keys & MEDIUM)
        named_particles |= bool(keys & (MEDIUM-{'air'}))
        if denied and (keys & (THROWS | IMPACTS | {'kick','fly','roll','fast','quick','launch'})
                       or not shown_medium):
            return
        if shown_medium and keys & IMPACTS and not denied:
            if not named_particles or keys & {'miss','avoid','prevent','dodge','wall','target','bat','ground',
                                              'window','hand','head','player','catcher','tree','net','face','person'}:
                return
            if not keys & (MEDIUM | {'they','them','these','those'}):
                return
            emit('contact',a,first(IMPACTS))
        elif shown_medium and ((keys & STILL and not denied) or (denied and keys & {'aside','away','shift','dodge','escape'})):
            emit('suspended',a,first(STILL))
        elif shown_medium and keys & FLOW and keys & {'around','past','aside','away','split','divert'} and not denied:
            emit('flow',a,first(FLOW))
        elif compare and (keys & {'compare','versus','slower','slow','ordinary','normal','usual','fast','quick'}
                          or {'same','time'} <= keys):
            emit('comparison',a,first({'compare','versus','slow','ordinary','normal','fast','quick'}))
        elif not events and keys & THROWS and not denied:
            emit('throw',a,first(THROWS))
        elif keys & (MOVES | {'velocity','faster','light','distance'}):
            if not events or events[-1]['kind']=='throw':
                emit('flight',a,first(MOVES))
        elif not events or not keys & (MEDIUM | {'time','distance','closer','close','watch','speed','look','aside','freeze','still'}):
            return
    kinds={e['kind'] for e in events}
    if not kinds & {'comparison','flow','contact'} or events[-1]['kind']=='throw':
        return
    # Animation and foley use the same clock. Leave room for follow-through.
    for i,event in enumerate(events):
        start=ws[event['start']]['a'] if event['start'] else 0
        end=ws[events[i+1]['start']]['a'] if i+1<len(events) else plan['seconds']
        trigger=ws[event['cue']]['a']
        if event['kind']=='throw':
            if end-start<1.1:
                event['kind']='flight'
            else:
                trigger=min(end-.36,max(start+min(1.25,.51*(end-start)),trigger+.32))
        if event['kind']=='flight':
            trigger=next((ws[j]['a'] for j in range(event['start'],len(ws))
                          if ws[j]['a']<end and (raw[j]=='percent' or raw[j].endswith('%'))),trigger)
        event['trigger']=trigger
    plan['trajectory']=dict(item=item,events=events,percent=light_fraction(raw))
    for shot in shots:
        # Discard the fallback mime and stale possession state, retaining speech and cast.
        event=next(e for e in reversed(events) if e['start']<shot['stop'])
        action={'throw':'release','comparison':'compare','suspended':'stop'}.get(event['kind'],'move')
        shot.update(item=item,kind=classify(item),extra='',action=action,binding='continuation',
                    ownerBefore='none',ownerAfter='none',parked=False,setting='outside')
    plan['warnings'][:]=[w for w in plan['warnings'] if not (
        (w['code']=='unresolved_object' and w.get('term') in MEDIUM | {'speed','velocity'}) or
        (w['code']=='approximate_gesture' and w.get('term') in MOVES | IMPACTS))]

def validate_motion(plan,art):
    spec=plan['trajectory']
    events=spec['events']
    percent=spec['percent']
    if (not events or spec['item'] not in (PROJECTILES & art) or
        not all(s['item']==spec['item'] for s in plan['shots']) or
        (percent is not None and (type(percent) is not int or not 0<percent<100))):
        raise ValueError('motion subject')
    stop=len(plan['words'])
    for e in reversed(events):
        if (e['kind'] not in PHASES or type(e['start']) is not int or type(e['cue']) is not int or
            not 0<=e['start']<=e['cue']<stop or type(e['trigger']) not in (int,float) or
            not (plan['words'][e['start']]['a'] if e['start'] else 0)<=e['trigger']<
                (plan['words'][stop]['a'] if stop<len(plan['words']) else plan['seconds'])):
            raise ValueError('motion cue')
        stop=e['start']
    if stop:
        raise ValueError('motion start')
