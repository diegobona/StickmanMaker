"""Resolve an explicit physical goal before requesting art. No script is executed.
Only grounded singular common nouns can cross the private asset boundary."""
import re
from .prop_world import BINS, Command, Ref, Blocked, MOTIONS
from .roles import TALK, TEXT, RECALL

SYNONYMS = {
    'grasp':'pickup','clutch':'pickup','snatch':'pickup','scoop':'pickup',
    'present':'inspect','display':'inspect','examine':'inspect','study':'inspect',
    'rotate':'spin','twirl':'spin','jiggle':'shake','rattle':'shake',
    'elevate':'raise','hoist':'raise','tip':'tilt','stow':'store','deposit':'place',
}
COMPOSABLE = set(SYNONYMS) | MOTIONS
CARRY = {'hold','pick','grab','collect','fetch','retrieve','lift','take','hand','give','pass','place',
         'put','set','drop','store','insert','release','lend','deliver'} | COMPOSABLE
PARTS = set('lid edge handle bottom top side button tip base grip half quarter piece bit slice pair sheet part corner end middle center sleeve'.split())
EXCLUDE = PARTS | set('lid voice smile laugh tear bow rest bath shower walk ride step motion sound song air water gas fire light wind sky order call seat look risk care lead picture photo video recording promise surprise turn spin shake breath jump example test result hand finger palm fist thumb wrist neck nose knee shoulder toe arm leg shoe head body eye hair lip shirt skin screen world name help message word glance pose color shape surface speed height weight second place position page attention door floor ceiling side wall audience fact mistake job secret silence life'.split())
SAFE_WORD=re.compile(r'[a-z]{3,24}')


def explicit(shot,words,syntax,lemmas,blocked):
    if shot['mode']!='narration' or shot['outcome'] in ('negated','hypothetical','goal_missed'):
        return False
    a,b=shot['start'],shot['stop']
    # Include governing context even when the director cut the infinitive or
    # question into a separate shot. Never pay to illustrate a denied command.
    while a and not re.search(r'[.!?;]["”]?$',words[a-1]['w']):a-=1
    end=b
    while end<len(words) and not re.search(r'[.!?;]["”]?$',words[end-1]['w']):end+=1
    return not ('?' in words[end-1]['w'] or set(lemmas[a:b]) & (blocked|{'avoid','refuse','could','must','wish','unless','without','should','may','dream','fail'})
                or any(t.dep_=='neg' or t.lower_ in ("n't","no") for group in syntax[a:b] for t in group))


def resolve_objects(shot,words,syntax,analysis,verbs,names,blocked):
    """Return a shot-local mention map. Never rebind a global noun index."""
    from .planner import ALIASES, NONPROPS, VERBS as stage_verbs
    lemmas,_,mentions,_,_,entities,direct=analysis
    a,b=shot['start'],shot['stop']
    local=dict(mentions)
    gaps=[]
    if not explicit(shot,words,syntax,lemmas,blocked):
        return local,gaps,False
    banned=EXCLUDE.union(*NONPROPS.values())
    # A motion of the subject itself is distinct from a hand manipulating
    # the object. In short clauses the parser can tag that verb as a noun.
    for cue in range(a,b):
        verb=lemmas[cue]
        if verb not in {'burst','erupt','explode','spin','float','fly','launch','carry','drag','pour','drain','tip','spill','empty'}:continue
        if set(lemmas[cue+1:b]) & {'out','into','over'} and verb in {'tip','pour','drain','empty','spill'}:
            gaps.append((cue,'flow'))
            continue
        for token in syntax[cue]:
            governor=token.head if token.dep_=='conj' else token
            subject=next((v for v in governor.children if v.dep_ in ('compound','nsubj') and v.pos_=='NOUN'),None)
            if subject and (subject.lemma_ in ALIASES or subject.lemma_ in PARTS):
                gaps.append((cue,subject.lemma_))
                break
    understood=verbs|COMPOSABLE|stage_verbs.keys()|TALK|TEXT|RECALL|{
        'see','watch','find','notice','need','like','keep','have','be','get','make','do',
        'let','feel','earn','reveal','discover','contain'}
    for j in range(a,b):
        if lemmas[j] in ('it','them'):
            for pronoun in syntax[j]:
                if pronoun.dep_ not in ('dobj','obj') or pronoun.head.pos_!='VERB':continue
                cue=next((i for i in range(j-1,a-1,-1) if pronoun.head in syntax[i]),None)
                if cue is not None and lemmas[cue] not in understood and not any(i==cue for i,_ in gaps):
                    gaps.append((cue,lemmas[j]))
        if j not in direct or j in entities:continue
        noun=next((t for t in syntax[j] if t.pos_=='NOUN' and t.dep_ in ('dobj','obj')),None)
        if noun is None:continue
        cue=next((i for i in range(j-1,a-1,-1) if noun.head in syntax[i]),None)
        if cue is None:continue
        verb=lemmas[cue]
        key=lemmas[j]
        if verb not in verbs|COMPOSABLE:
            # A novel transitive operation needs review, not a made-up end state.
            if (verb not in understood
                    and (j in mentions or key not in banned and noun.tag_=='NN')):
                if not any(i==cue for i,_ in gaps):gaps.append((cue,key))
            continue
        if verb not in CARRY or key in names or key in banned or noun.tag_!='NN' or noun.ent_type_:continue
        if noun.head.pos_!='VERB':continue
        if any(t.dep_ in ('conj','nummod') for t in noun.children):continue
        # Resolve a whole compound before accepting an unrelated known head.
        part=j-1 if j>cue+1 and any(t.dep_=='compound' and t.head==noun for t in syntax[j-1]) else j
        if any(t.pos_=='PROPN' or t.ent_type_ for group in syntax[cue+1:j+1] for t in group):continue
        if any(t.dep_=='compound' and t.i<noun.i-1 for t in noun.children):continue
        phrase=lemmas[part:j+1]
        alias=ALIASES.get(' '.join(phrase))
        if alias or part==j and j in local:
            if alias:local[j]=alias
            continue
        if not all(SAFE_WORD.fullmatch(w) and w not in banned for w in phrase):continue
        if any(w in ('off','over','away') for w in lemmas[cue+1:j]):continue
        if verb=='take' and 'off' in lemmas[j+1:b]:continue
        if verb=='put' and 'on' in lemmas[cue+1:j]:continue
        if verb in {'take','give','have'} and key in {'walk','bath','turn','ride','trip','call','sip','nap','rest','test','chance','hug','breath','break','bow','look'}:continue
        # No alternates from the director's unrelated guess are substituted.
        if part<j:local.pop(part,None)
        local[j]='prop-'+'-'.join(phrase)
    return local,gaps,True


def nested(shot,lemmas,mentions,names,world):
    """A smaller container inside the most recently opened one is a new
    instance. Reveal it on an adjacent free slot before allowing another open."""
    a,b=shot['start'],shot['stop']
    words=set(lemmas[a:b])
    host=world.objects.get(world.last)
    if not host or host['asset'] not in BINS or not host['open']:return
    if not words & {'inside','within','contain','reveal','find','discover'}:return
    if not words & {'small','smaller','tiny','little','miniature','another','second'}:return
    for i in range(a,b):
        asset=names.get(lemmas[i]) or mentions.get(i)
        if lemmas[i]=='one':asset=host['asset']
        if asset in BINS:
            return i,Command('unpack',shot['actor'],Ref(asset,'new'),Ref(host['asset']))


def compose(world,cmd):
    """Use supported state transitions. A multi-step attempt commits as a unit."""
    if cmd.kind not in MOTIONS:return [world.apply(cmd)]
    from copy import deepcopy
    hand=world.find('hand',cmd.actor)
    key=world.lookup(cmd.item,hand or world.last)
    asset=world.objects[key]['asset'] if key else cmd.item.asset
    if not asset:raise Blocked('prop_ambiguous')
    if asset in BINS or asset=='chair':raise Blocked('prop_unsupported')
    chain=[]
    if key and world.objects[key]['place'] in ('table','seat','floor'):
        chain.append(Command('pickup',cmd.actor,Ref(asset,cmd.item.label)))
    if not chain:return [world.apply(cmd)]
    previous=deepcopy(world.objects),world.last
    try:
        return [world.apply(c) for c in chain+[cmd]]
    except Blocked:
        world.objects,world.last=previous
        raise


def record(plan):
    """Discover demand only from successfully committed, visible objects."""
    requests=[]
    for s in plan['shots']:
        for event in s.get('handling',{}).get('events',[]):
            o=event['after'][event['key']]
            asset=o['asset']
            if asset.startswith('prop-') and asset not in requests:requests.append(asset)
    if requests:plan['propRequests']=requests


def report_assets(plan,rows,report,status):
    props=plan.get('propRequests',[])
    if not props:return
    states={}
    for k,key in enumerate(props):
        first=next(i for i,s in enumerate(plan['shots'],1) if any(
            e['after'][e['key']]['asset']==key for e in s.get('handling',{}).get('events',[])))
        frames=sum(row.get('sprites',{}).get(key,0) for row in rows)
        source=status.get(key,'unavailable') if k<6 else 'limit'
        states[key]=dict(source=source,paintedSamples=frames,shot=first)
        if not frames:
            reason=source if source in ('limit','disabled','timeout','deadline','interrupted','already_attempted','rejected') else 'invalid'
            # A prop can stay in view across reactions, pauses and unrelated actions.
            affected=[i for i,row in enumerate(rows,1) if row.get('placeholders',{}).get(key)]
            if not affected:
                affected=[i for i,s in enumerate(plan['shots'],1) if any(
                    e['after'][e['key']]['asset']==key for e in s.get('handling',{}).get('events',[]))]
            report['warnings'].append(dict(shot=first,code='sprite_'+reason,term=key[5:].replace('-',' '),affected=affected))
    report['sprites']=states


def explain(plan,report):
    """Attach only the local source span. Do not expose model prompts or edit
    captions. One failed sprite already accounts for all its missing contacts."""
    speech=plan.get('speechWords') or []
    for w in report['warnings']:
        if not w.get('shot') or not w['code'].startswith(('sprite_','action_gap','flow_gap','prop_','missing_prop','unresolved_object')):continue
        shot=plan['shots'][w['shot']-1]
        w['original']=''.join(v['word'] for v in speech if shot['at']<=v['a']<shot['end']) or shot['text']
