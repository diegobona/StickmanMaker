"""Bind ordinary physical verbs to the C14b actor and persistent objects.
No prompt, cast template, asset path or subtitle is changed here."""
import re

from copy import deepcopy

from .prop_world import BINS, FORMS, HEAD, Blocked, Command, Ref, World
from .roles import MOVES, PASS, OTHER, STILL
from . import capabilities

SPECIAL = ('trajectory','support','memory','encounter','conversation','fixtures','disguise','pov')
SURFACES = {'table','chair','floor'}
NAMES = dict(paper='paper',sheet='paper',cap='billed-cap',hat='billed-cap',beanie='billed-cap',
             glasses='glasses',spectacles='glasses',sunglasses='sunglasses',seat='chair',
             chair='chair',table='table',desk='table',counter='table',floor='floor',ground='floor',
             box='package',case='briefcase',bag='backpack',backpack='backpack',toolbox='toolbox')
LABELS = {'first','second','red','blue','green','yellow','black','white','silver','gold'}
PUT = {'put','set','place','drop','lay','store','pack','insert','tuck'}
VERBS = (MOVES | (PASS-{'offer','bring'}) | PUT | FORMS.keys() |
         {'hold','release','open','close','shut','remove','wear','don','sit','stand','rise','squeeze','break','rip'})
PENDING = set("try want plan almost nearly would wish not never if hope might without could should will pretend imagine promise intend".split())


def wearer_for(actor,syntax,start,cue,literal):
    """Bind possessives to the resolved subject, never to a costume or voice."""
    if 'your' in literal:return 'guest'
    if 'my' in literal:return 'lead'
    if not literal & {'his','her','their'}:return ''
    subject = next((t for k in range(cue-1,start-1,-1) for t in syntax[k]
                    if t.dep_ in ('nsubj','nsubjpass')), None)
    name = subject.lemma_.lower() if subject is not None else ''
    if name in ('she','woman','girl','mother','mom','daughter','sister','wife','grandmother'):
        return OTHER.get(actor,'') if 'his' in literal else actor
    if name in ('he','man','boy','father','dad','son','brother','husband','grandfather'):
        return OTHER.get(actor,'') if 'her' in literal else actor
    if name=='they' or subject is not None and subject.pos_ in ('NOUN','PROPN'):
        return actor
    return 'guest' if actor=='lead' else ''


def commands(shot, words, syntax, lemmas, mentions, classify, *, extend=False):
    a,b = shot['start'],shot['stop']
    if shot['mode'] != 'narration' or shot['outcome'] in ('negated','hypothetical','goal_missed'):
        return
    if shot['text'].rstrip().endswith('?') or set(lemmas[a:b]) & PENDING:
        return
    if any(t.dep_=='neg' or t.lower_ in ("n't","no") for group in syntax[a:b] for t in group):
        return
    raw = {i:re.sub('[^a-z]', '', words[i]['w'].lower()) for i in range(a,b)}
    vocab=VERBS|capabilities.COMPOSABLE if extend else VERBS
    verbs = [i for i in range(a,b) if lemmas[i] in vocab and any(t.pos_=='VERB' for t in syntax[i])]
    for cue,stop in zip(verbs,verbs[1:]+[b]):
        v = lemmas[cue]
        scope = range(cue+1,stop)
        terms = set(lemmas[cue+1:stop])
        actor = shot['actor']
        refs = []
        for i in scope:
            w = lemmas[i]
            key = NAMES.get(raw[i]) or NAMES.get(w) or mentions.get(i)
            if not key or w in ('lid','hand','head','face','eye','half'):
                continue
            if i+1<stop and lemmas[i+1] in ('shop','towel','clip','handle','lid'):
                continue
            attrs = lemmas[max(cue+1,i-3):i]
            label = next((x for x in reversed(attrs) if x in LABELS),'')
            if 'another' in attrs or 'other' in attrs:
                label = 'new'
            if key=='green-apple' and label=='green':
                key='red-apple'
            refs.append((i,Ref(key,label)))
        host = next(((i,r) for i,r in refs if r.asset in BINS and
                     set(lemmas[cue+1:i]) & {'into','in','inside','from','of','out'}),None)
        surface = next(((i,r) for i,r in refs if r.asset in SURFACES),None)
        dest = host or surface
        end = dest[0] if dest else stop
        noun = next((r for i,r in refs if i<end and r.asset not in SURFACES),Ref())
        literal = {raw[i] for i in scope}
        pronoun = bool(literal & {'it','this','that','them','one','other'})
        if v in MOVES and terms & {'foot','arm','leg','finger','hand'} and not noun.asset:
            continue
        target = Ref()
        if v in capabilities.COMPOSABLE:
            if not noun.asset and not pronoun:continue
            if terms & {'arm','hand','finger','head','foot','shoulder','eye'} and not noun.asset:continue
            kind=capabilities.SYNONYMS.get(v,v)
            if kind in ('store','place'):
                kind='store' if host else 'place'
                target=dest[1] if dest else Ref('unknown')
        elif v=='hold':
            if not noun.asset or terms & {'hand','finger','breath'}:
                continue
            kind='hold'
        elif v in ('sit','stand','rise'):
            if v=='sit' and not (surface and surface[1].asset=='chair' or 'down' in terms):
                continue
            if v!='sit' and not terms & {'up','chair','seat'}:
                continue
            if any(t.dep_=='nsubj' and t.pos_=='NOUN' and t.lemma_ in NAMES
                   for token in syntax[cue] for t in token.children):
                continue
            kind,noun = ('sit' if v=='sit' else 'stand'), Ref('chair')
        elif v in ('open','close','shut') or v=='lift' and 'lid' in terms:
            if noun.asset not in BINS and 'lid' not in terms and not (pronoun and not noun.asset):
                continue
            kind = 'open' if v in ('open','lift') else 'close'
        elif v=='remove' and not host or v=='take' and 'off' in terms:
            kind = 'remove'
        elif v in ('wear','don') or v=='put' and not dest and 'on' in terms and (
                noun.asset in HEAD or pronoun and lemmas[stop-1]=='on' or terms & {'head','face'}):
            kind = 'wear'
        elif v in FORMS or v in ('squeeze','rip','break'):
            if terms & {'arm','leg','finger','hand'} and not noun.asset:
                continue
            kind = {'squeeze':'crumple','rip':'tear','break':'tear'}.get(v,v)
            if v=='squeeze' and 'ball' not in terms:
                continue
            if 'into' in terms and noun.asset=='soccer-ball':
                noun=Ref()
            if not noun.asset and 'other' in literal:
                noun=Ref(label='other')
        elif host:
            kind = 'store' if v in PUT else 'extract'
            target = host[1]
            if 'closed' in literal:
                target = Ref(target.asset,'closed')
        elif v in MOVES and 'out' in terms and pronoun:
            kind='extract'
        elif v=='release':
            if not noun.asset and not pronoun:
                continue
            kind='release'
            target=surface[1] if surface else Ref('floor')
            if target.asset!='floor':
                kind='place'
        elif v in PUT:
            # A room can qualify a surface ("on a table in a shop"). Only a
            # real container outranks an explicitly named support.
            if not surface and terms & {'into','inside','in'}:
                kind='store'
                if 'inside' not in terms and not pronoun:
                    target=Ref('unknown')
            else:
                kind='place'
                target = surface[1] if surface else Ref('floor' if v=='drop' else 'table')
                if v=='drop' and target.asset=='floor':
                    kind='release'
                if not surface and terms & {'on','onto','under','behind'}:
                    target = Ref('unknown')
        elif v in PASS or shot['interaction']=='transfer' and v=='take' and 'from' in terms:
            kind='transfer'
        else:
            kind='pickup'
            if surface and surface[1].asset=='chair':
                target=surface[1]
        if not noun.asset and not pronoun and kind in ('place','pickup','transfer'):
            if surface and surface[1].asset=='chair' and v in PUT:
                continue
            if not shot['item'] or terms & {'hand','breath','step','picture','look','break','bow'}:
                continue
            noun=Ref(shot['item'])
        if noun.asset and classify(noun.asset) in STILL and noun.asset!='chair':
            continue
        wearer = wearer_for(actor,syntax,a,cue,literal) if kind in ('wear','remove') else ''
        yield cue,Command(kind,actor,noun,target,wearer)


def compile_props(plan, cast, *, parsed=None, casting=None):
    if any(plan.get(k) for k in SPECIAL):
        return
    from .planner import parse, classify
    words = plan['words']
    if parsed is None:
        syntax = []
        parsed = (parse(words,syntax),syntax)
    analysis,syntax = parsed
    lemmas,_,mentions,*_ = analysis
    world = World(cast['spec'])
    duo = cast['spec']['dialogue']
    track = plan.get('attribution',{}).get('events',[])
    paired = False
    unresolved=set()
    benches = set()
    for n,s in enumerate(plan['shots'],1):
        # An experiment or a recorded view owns its objects. Never import a
        # photographed object into the observer's live inventory.
        if 'coverage' in s:continue
        site=s.get('spaceCue',{})
        if site.get('plane')=='imagined':
            # Brief comparisons and thoughts do not release a real grip.
            # Keep the object visible without performing imagined commands.
            if s['mode']=='memory' and not s['item'] and any(
                    obj['place']=='hand' and obj['asset'].startswith('prop-') for obj in world.objects.values()):
                s['handling']=dict(events=[],rest=deepcopy(world.objects),guest=paired,bench=world.location in benches)
            continue
        location=(site.get('place') or site.get('fallback','lounge'),site.get('side','inside'))
        world.travel(location)
        layout = s.get('layout')
        if (layout and (layout['dimension']!='none' or layout['scale']) or
                s['mode'] in ('memory','message') or s['kind']=='rig'):
            continue
        events = []
        failed = False
        local,gaps,extend=capabilities.resolve_objects(s,words,syntax,analysis,VERBS,NAMES,PENDING)
        cmds=list(commands(s,words,syntax,lemmas,local,classify,extend=extend))
        reveal=capabilities.nested(s,lemmas,local,NAMES,world) if extend else None
        if reveal:
            cmds.append(reveal)
            cmds.sort(key=lambda v:v[0])
        for cue,term in gaps:
            code='flow_gap' if term=='flow' else 'action_gap'
            plan['warnings'].append(dict(shot=n,code=code,term=lemmas[cue]+' '+term))
        for cue,cmd in cmds:
            if any(j==cue for j,_ in gaps):continue
            # "Wearing" can describe the starting outfit. Do not invent a
            # pickup for an accessory already drawn on the subject. Explicit
            # put-on / removal commands and previously moved props still run.
            if (casting and cmd.kind=='wear' and lemmas[cue]=='wear' and cmd.item.asset in HEAD
                    and not any(o['asset']==cmd.item.asset for o in world.objects.values())):
                role=cmd.wearer or cmd.actor
                base=cast['spec'].get(role,{})
                visible=base.get('hat','plain')!='plain' if cmd.item.asset=='billed-cap' else base.get('glasses')
                if visible or casting['locks'].get(role):
                    if len(cmds)==1 and s['item'] in HEAD | {'tumbler-glass',''}:
                        s.update(item='',kind=classify(''),extra='',word='',ownerBefore='none',ownerAfter='none')
                    continue
            time = words[cue]['a']
            source = next((e for e in track if e['a']<=time<e['b']),None)
            if source and (source['quoted'] or source['kind'] not in ('action','tag')):
                continue
            if (cmd.kind=='pickup' and not cmd.item.asset and not world.objects and
                    s['item'] and s['kind'] not in STILL and s['binding']!='absent'):
                cmd=Command('pickup',cmd.actor,Ref(s['item']),cmd.target)
            if cmd.kind=='stand' and not world.lookup(Ref('chair')):
                continue
            try:
                if cmd.kind in capabilities.MOTIONS and not cmd.item.asset and cmd.actor in unresolved:
                    raise Blocked('prop_ambiguous')
                if not duo and (cmd.actor=='guest' or cmd.wearer=='guest' or cmd.kind=='transfer'):
                    raise Blocked('guest_unavailable')
                if cmd.kind=='transfer' and s['recipient'] not in (OTHER.get(cmd.actor),'none'):
                    raise Blocked('prop_ambiguous')
                for e in capabilities.compose(world,cmd):
                    events.append(dict(e,cue=time))
                unresolved.discard(cmd.actor)
            except Blocked as exc:
                failed = True
                if cmd.kind in ('pickup','hold') and cmd.item.asset:unresolved.add(cmd.actor)
                warning=dict(shot=n,code=str(exc),term=cmd.kind)
                if cmd.item.asset:warning['object']=cmd.item.asset.removeprefix('prop-').replace('-',' ')
                plan['warnings'].append(warning)
        if events:
            # Suppress obsolete fallback warnings only for actions we actually bound.
            if not failed and not gaps:
                plan['warnings'][:] = [w for w in plan['warnings'] if w.get('shot')!=n or
                    (w['code'] not in ('approximate_gesture','missing_prop','unresolved_object')
                     and not (w['code']=='role_unclear' and w.get('term')==s['item']
                              and any(e['kind']=='transfer' for e in events)))]
            before = events[0]['before']
            after = events[-1]['after']
            key = events[-1]['key']
            obj = after[key]
            prior = events[-1]['before'][key]
            def owner(o):
                return o['parent'] if o['place'] in ('hand','worn') else 'table' if o['place']=='table' else 'none'
            s.update(ownerBefore=owner(prior),ownerAfter=owner(obj))
        elif world.objects and (failed or gaps or (not s['item'] or s['item'] in
                {v['asset'] for v in world.objects.values()} or s['mode']=='dialogue')):
            before = after = deepcopy(world.objects)
            if s['mode']=='dialogue' and s['speaker']!='none':
                # A quoted intention is spoken, not a failed physical gesture.
                plan['warnings'][:] = [w for w in plan['warnings'] if
                    w.get('shot')!=n or w['code']!='approximate_gesture']
        else:
            continue
        # Non-overlapping windows preserve every action, including short coordinated clauses.
        count = len(events)
        stop = s['end']
        for i in reversed(range(count)):
            e = events[i]
            lo = s['at']+(stop-s['at'])*i/(i+1)
            e['at'] = max(lo,min(e['cue'],stop-min(.85,(stop-s['at'])/(i+1))))
            e['end'] = min(stop,e['at']+1.85)
            stop = e['at']
        people = {r for state in (before,after) for o in state.values() for r in (o['parent'],o['occupant'])}
        guest = duo and ('guest' in people or s['actor']!='lead' or s['recipient']=='guest' or
                         s['mode']=='dialogue' or any(e['kind']=='transfer' for e in events))
        paired |= guest
        if any(o['place']=='table' for state in (before,after) for o in state.values()):
            benches.add(location)
        s['handling'] = dict(events=events,rest=before if not events else {},guest=paired,bench=location in benches)
    establish_contents(plan)
    capabilities.record(plan)


def establish_contents(plan):
    # A first extraction may be the only mention of what was inside. Backfill
    # that instance up to the container's introduction, never past an emptying.
    states=[]
    for shot in plan['shots']:
        block=shot.get('handling')
        if not block:
            continue
        if not block['events']:
            states.append(block['rest'])
        for e in block['events']:
            item=e['before'][e['key']]
            if e['kind']=='extract' and e['before'][item['parent']]['empty'] is None:
                host=item['parent']
                for state in reversed(states+[e['before']]):
                    if host not in state or state[host]['empty'] is not None:
                        break
                    state[e['key']]=deepcopy(item)
                    state[host]['empty']=False
            states.extend((e['before'],e['after']))


def check_results(plan, rows):
    """One warning per action without a measured contact and a visible result."""
    unresolved={key for key in plan.get('propRequests',[]) if not any(
        r.get('sprites',{}).get(key) for r in rows)}
    for n,(s,row) in enumerate(zip(plan['shots'],rows,strict=True),1):
        for i,event in enumerate(s.get('handling',{}).get('events',[])):
            if event['after'][event['key']]['asset'] in unresolved:continue
            samples = row.get('effects',{}).get(str(i),{})
            if (not samples.get('contact') or not samples.get('result') or
                    event['kind'] in capabilities.MOTIONS and not samples.get('motion') or
                    event['kind']=='transfer' and not samples.get('shared')):
                plan['warnings'].append(dict(shot=n,code='prop_result_missing',term=event['kind']))
