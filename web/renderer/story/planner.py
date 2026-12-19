"""Bind a text-only storyboard to local props, the lead rig and actual narration times."""
from pathlib import Path
import json
import re
from functools import lru_cache

import direct
from .contract import CAT, ENUMS, BeatError, validated
from .roles import assign_roles, valid_roles, clip_actions
from .attribution import english_track, check_track
from . import spaces
from .comparisons import arrange, validate_layout
from .trajectory import bind_balls, direct_motion, validate_motion

ROOT = Path(__file__).resolve().parent

VENUES = {tuple(name.split()) for name in json.loads((ROOT/'backdrops.json').read_text())}
VENUE_START = {'at','in','inside','into','through','enter','visit','to'}
ART = set(json.loads((ROOT/'assets.json').read_text()))
RIGS = CAT['rigs']
DRAWABLE = ART | RIGS.keys() | set(CAT['drawn'])
TYPES = {k: set(v.split()) for k,v in CAT['types'].items()}
TYPES['rig'] = set(RIGS)
TYPES['plant'].add('flowerpot')
PARTS = {k:set(v.split()) for k,v in CAT['parts'].items()}
ALIASES = {k.replace('-', ' '):k for k in sorted(DRAWABLE)}
for key, names in CAT['objects'].items():
    if key in DRAWABLE:
        for name in names:
            ALIASES[name] = key
VERBS = {v:k for k,line in CAT['actions'].items() for v in line.split()}
NEG = set("not n't never neither nor no without".split())
BACKGROUND = set('floor ground wall stage room street road sidewalk sky path horizon distance home air audience crowd'.split())
BODY = set('hand finger eye hair foot face arm leg head body shoulder knee chest heart mouth back'.split())
PEOPLE = set("""person man woman boy girl child kid baby adult stranger passenger driver visitor guest customer
    friend buddy classmate roommate neighbor neighbour partner colleague coworker teammate boss manager employee
    teacher coach doctor nurse student parent sister brother mother father mom dad son daughter wife husband
    family someone somebody everyone anyone nobody""".split())
PLACES = BACKGROUND | {'office','workshop','workplace','kitchen','bedroom','lounge','library','garden','park',
    'cafe','restaurant','theatre','theater','playground','hallway','airport','school','store','shop','station',
    'beach','coast','outdoors','home','city','town','building'} | {' '.join(v) for v in VENUES}
IDEAS = set("""goal way time habit idea fact chance question answer break moment day morning night afternoon evening
    tomorrow yesterday week month year minute hour second step breath job work career promotion meeting interview
    appointment conversation discussion promise plan apology choice decision mistake regret fear success failure
    confidence courage happiness friendship love hope problem solution thought dream opportunity memory advice appetite
    feeling emotion lesson attention patience help reason focus effort pressure stress""".split())
GENERIC = {'thing','object','item','something','anything','everything','nothing','stuff','prop'}
NONPROPS = {'person':PEOPLE,'body':BODY,'place':PLACES,'intent':IDEAS,'generic':GENERIC}
INTERACTIONS = {'use','hold','reach','place','release','inspect','eat','drink','read','open','close','show','compare'}
# An unsupported interaction cannot be played with an invisible object.
MIME = {'reach':'reach','inspect':'inspect','show':'show','compare':'compare','read':'inspect',
        'hold':'show','place':'reach','release':'reach','use':'show','open':'reach','close':'reach',
        'eat':'react','drink':'react'}

def role(name):
    return next((key for key,terms in NONPROPS.items() if name in terms),None)

# Light verbs delegate the physical action to the following noun. A compatible
# remembered prop survives across clauses, e.g. a cup through a sip.
GESTURES = {
    'sip': ('drink', ('cup',)), 'gulp': ('drink', ('cup',)),
    'swig': ('drink', ('cup',)), 'bite': ('eat', ('food',)),
    'taste': ('eat', ('food',)), 'glance': ('inspect', ()),
    'peek': ('inspect', ()), 'look': ('inspect', ()), 'break': ('stop', ()),
    'breath': ('breathe', ()), 'step': ('move', ()),
}
SENSITIVE = {'breathe','release','eat','drink','fall','celebrate','open','close','grow','place','reach'}

@lru_cache(maxsize=1)
def pipeline():
    import spacy
    return spacy.load('en_core_web_sm')

def parse(words, syntax=None):
    text = ' '.join(w['w'] for w in words)
    tokens = [[] for _ in words]
    for tok in pipeline()(text):
        if not tok.is_punct:
            tokens[text.count(' ',0,tok.idx)].append(tok)
    if syntax is not None:
        syntax.extend(tokens)
    lemmas, verbs, mentions, neg, nouns, entities = [], {}, {}, set(), {}, {}
    direct_objects=set()
    for i, group in enumerate(tokens):
        raw = direct.clean(words[i]['w'])
        main = next((t for t in group if t.pos_ in ('VERB','NOUN','PROPN')), group[0] if group else None)
        lemma = main.lemma_.lower() if main else raw
        lemmas.append(lemma)
        if any(t.lemma_.lower() in NEG or t.lower_ in NEG or t.dep_ == 'neg' for t in group):
            neg.add(i)
        if main and (main.pos_=='VERB' or lemma in ('breath','still','stationary','breathing')):
            if lemma in VERBS:
                verbs[i] = VERBS[lemma]
        if main and main.pos_=='PROPN' and main.ent_type_ in ('PERSON','GPE','LOC','FAC'):
            entities[i]='person' if main.ent_type_=='PERSON' else 'place'
        if main and main.pos_ in ('NOUN','PROPN') and main.dep_ in ('dobj','pobj','obj','nsubjpass','attr'):
            nouns[i]=lemma
            if main.dep_ in ('dobj','obj','nsubjpass'):
                direct_objects.add(i)
        if raw in ('inhale','exhale','breathe','breath','breathing'):
            verbs[i]='breathe'
        if raw in ('ride','riding','ridden','rode','drove','driving','cycling','rolling','pedaling','pedalling','skating'):
            verbs[i]='move'
        if not main or main.pos_ not in ('NOUN','PROPN','VERB'):
            continue
        # A short subject + action can be tagged as a compound noun. Treat
        # a human predicate as body motion, not a same-named scenery asset.
        if lemma=='wave':
            person=PEOPLE|{'i','we','you','he','she','they'}
            subject=any(t.lemma_.lower() in person and t.dep_ in ('nsubj','compound','nmod') for t in main.children)
            nearby=i and lemmas[i-1] in person and not words[i-1]['w'].endswith(('.',',','!','?'))
            if main.pos_=='VERB' or main.dep_=='ROOT' and (subject or nearby):
                entities[i]='body'
                continue
        # Longest noun phrase wins. Abstract time markers and anatomy aren't props.
        phrase = ' '.join(lemmas[max(0,i-1):i+1])
        obj = ALIASES.get(phrase) or ALIASES.get(lemma) or ALIASES.get(raw)
        if main.pos_=='VERB' and raw not in ALIASES:
            continue
        if main.pos_=='VERB' and obj not in RIGS and lemma not in ('text','message','email'):
            continue
        if obj and lemma not in BODY | BACKGROUND and lemma not in ('time','hour','minute','second','day','week','month','year','light','step','household'):
            mentions[i]=obj
    # Resolve compounds before their individual tokens. The package, its contents
    # and later definite references can point to the same physical object.
    packaged={}
    for i,word in enumerate(lemmas):
        if i not in mentions and i not in nouns:
            continue
        if i and lemmas[i-1] in {'the','this','that','same'} and word in packaged:
            mentions[i]=packaged[word]
        elif word in packaged:
            packaged.pop(word)
        for size in (3,2):
            if i+1<size:
                continue
            start=i+1-size
            phrase=' '.join(lemmas[start:i+1])
            if phrase not in ALIASES or any(ws['w'].endswith(('.',',','?','!')) for ws in words[start:i]):
                continue
            key=ALIASES[phrase]
            if 'of' in lemmas[start:i] or word in ('bag','sack','packet'):
                packaged[lemmas[start]]=packaged[word]=key
            for j in range(start,i+1):
                if j in mentions or j in nouns:
                    mentions[j]=key
            break
    # Suppress location nouns only inside a prepositional venue phrase.
    # A train in "at the train station" is not an object. "I rode a train" is.
    for i,lemma in enumerate(lemmas):
        if lemma not in VENUE_START:
            continue
        start=i+1
        if start<len(lemmas) and lemmas[start] in {'the','a','an','my','our','his','her','their','your'}:
            start+=1
        if start<len(lemmas) and lemmas[start] in PLACES:
            entities[start]='place'
            mentions.pop(start,None)
            nouns.pop(start,None)
        for phrase in VENUES:
            end=start+len(phrase)
            if tuple(lemmas[start:end])==phrase:
                for pos in range(start,end):
                    entities[pos]='place'
                    mentions.pop(pos,None)
                    nouns.pop(pos,None)
                break
    # The English noun "note" can name a sound or a written message.
    # Keep musical parts attached to the instrument and prefer explicit writing verbs.
    for i,key in list(mentions.items()):
        if key == 'memo' and lemmas[i] == 'note':
            context=set(lemmas[max(0,i-14):i])
            if context & {'sing','hum','play','strum','melody','pitch','tune','vocals','music'} and not (
                    set(lemmas[max(0,i-5):i]) & {'take','leave','write','read','send','pass','sticky','paper','draft'}):
                del mentions[i]
    bind_balls(mentions,lemmas,TYPES['sport'])
    return lemmas, verbs, mentions, neg, nouns, entities, direct_objects

def local_beat(a,b,lemmas,verbs):
    cue = next((i for i in range(a,b) if i in verbs),a)
    if 'breath' in lemmas[a:b]:
        cue=lemmas.index('breath',a,b)
    return dict(start=a,cue=cue,action=verbs.get(cue,'react'),object='',ref=-1,
                setting='room',direction='none',camera='medium',expression='focused',outcome='neutral')


def local_beats(ws, lemmas, verbs):
    # Preserve sentence boundaries, then separate coordinated actions where time allows.
    cuts = [0]
    for i in range(1,len(ws)):
        prev=ws[i-1]['w'].rstrip('"”’')
        duration=ws[i]['a']-ws[cuts[-1]]['a']
        clause = prev.endswith((',',':',';')) or lemmas[i] in ('and','then','but','when','before','after')
        # Slow speech can pass the time budget between a determiner and
        # its head. Keep short phrases together and avoid a one-word tail.
        forced = (duration>4.6 and i-cuts[-1]>=5 and
                  direct.clean(prev) not in {'my','our','his','its','her','your','their','this','that','a','an','the','to','of'} and
                  not ws[i]['w'].rstrip('"”’').endswith(('.','!','?')))
        if prev.endswith(('.','!','?')) or forced or (duration>=1.15 and clause and any(j in verbs for j in range(i,min(len(ws),i+4)))):
            cuts.append(i)
    cuts.append(len(ws))
    return [local_beat(a,b,lemmas,verbs) for a,b in zip(cuts,cuts[1:])]

def spans(ws, beats, verbs, breaks=()):
    for i,beat in enumerate(beats):
        a=beat['start']
        b=beats[i+1]['start'] if i+1<len(beats) else len(ws)
        # An LLM can merge opposite clauses, even when the JSON is structurally valid.
        cuts=[a]+[j for j in range(a+1,b) if j in breaks or ws[j-1]['w'].rstrip('"”’').endswith(('.','!','?'))]
        for start,end in zip(cuts,cuts[1:]+[b]):
            if start<=beat['cue']<end and beat['ref']<end:
                yield start,end,beat
            else:
                cue=next((j for j in range(start,end) if j in verbs),start)
                yield start,end,dict(beat,cue=cue,action=verbs.get(cue,'react'),object='',ref=-1,expression='focused',outcome='neutral')

def classify(item):
    return next((k for k,v in TYPES.items() if item in v),'prop' if item else 'none')

def portion_item(requested,ref,start,end,lemmas,mentions):
    # A quantity phrase may point at the unit instead of its food noun.
    # Require the entire literal span and an independently recognized item.
    # Containers, pictures and future nouns are not portion units.
    if ref<0 or ref+2>=end or ref<start<=ref+2:
        return None
    unit,link,noun=lemmas[ref:ref+3]
    if (unit not in CAT['portionUnits'] or link!='of' or requested!=f'{unit} of {noun}'
            or ref in mentions or ref+1 in mentions):
        return None
    item=mentions.get(ref+2)
    if item in TYPES['food'] and ALIASES.get(noun)==item:
        return item

def resolve(beat, start, end, lemmas, mentions, last, online, entities):
    ref=beat['ref']
    requested=beat['object'].replace('-',' ')
    target=ALIASES.get(requested)
    if requested and not target:
        portion=portion_item(requested,ref,start,end,lemmas,mentions)
        if portion:
            return portion,'portion',None
    if requested=='ball' and mentions.get(ref) in TYPES['sport']:
        target=mentions[ref]
    words=lemmas[start:end]
    local=[(i,obj) for i,obj in mentions.items() if start<=i<end]
    # Bind parts to the most recent compatible whole. A word index alone cannot
    # authorize arbitrary assets, even ones present elsewhere in the catalog.
    kind=classify(last)
    parts=PARTS.get(kind,set())
    head=lemmas[ref] if 0<=ref<end else ''
    if head in parts or (not requested and parts.intersection(words) and not any(obj!=last and lemmas[i] not in parts for i,obj in local)):
        return last,'part',None
    # A role is never an asset ID. Keep the reference type for staging and review.
    if last and requested and head in BODY | BACKGROUND and (kind in ('instrument','rig','vehicle') or
            head in ('floor','ground') or (head=='hand' and beat['action']=='inspect')):
        return last,'continuation',None
    name_role = role(requested) or entities.get(ref) or role(head)
    if requested and name_role and not (target and ref in mentions and name_role not in ('body','person')):
        if name_role=='generic' and last and classify(last) not in ('rig','vehicle','instrument'):
            return last,'continuation',None
        return '',name_role,None
    if target and (mentions.get(ref)==target or any(obj==target for _,obj in local)):
        return target,'reference' if ref<start else 'noun',None
    if target and target==last and target in (obj for j,obj in mentions.items() if j<end):
        return target,'continuation',None
    if requested:
        if ref in mentions and (head==requested or requested.endswith(' '+head)):
            return mentions[ref],'reference' if ref<start else 'noun',None
        if ref in mentions and ref>=start:
            return mentions[ref],'noun',None
        return '', 'unsupported',requested
    if local and (not online or beat['action'] not in ('think','react','breathe','speak','struggle')):
        return local[0][1],'noun',None
    if not requested and not local and kind not in ('rig','instrument','vehicle') and beat['action'] in ('think','react','move','breathe') and not set(words)&{'it','them','which','one','this'}:
        return '', 'gesture',None
    if not requested and not local and not (words and set(words)&{'it','them','this','which','one','another','that','they'}) and kind not in ('rig','instrument','vehicle') and not head:
        return '', 'gesture',None
    if last and (kind in ('rig','instrument','vehicle') or
                 set(words)&{'it','that','they','this','them','there','which','one','another','he','she'} or
                 head in BODY | BACKGROUND or beat['action'] in ('hold','place','use','inspect','read','stop','steer','lean','fall')):
        return last,'continuation',None
    return '', 'gesture',None

def build(text, marks, seconds=30, story=None, *, cast=None, track=None, breaks=(), policy=None):
    ws=direct.words(text,marks)
    syntax=[]
    lemma,verbs,mentions,neg,nouns,entities,direct_objects=parse(ws,syntax)
    if cast is not None and track is None:
        track=english_track(ws,syntax,lemma,PEOPLE)
        if policy:
            from .attribution import Track
            from .speech_plan import direct_events
            track=Track(direct_events(track.events,policy),ws)
    errors=[]
    structured=False
    ranges=[]
    if story is not None:
        try:
            beats=validated(story,len(ws))
            structured=True
        except BeatError as exc:
            errors.append(dict(code='planner_fallback',**exc.detail))
    if not structured:
        beats=local_beats(ws,lemma,verbs)
    else:
        for i,beat in enumerate(beats):
            if beat.get('local'):
                a=beat['start']
                b=beats[i+1]['start'] if i+1<len(beats) else len(ws)
                ranges.append((a,b))
                beats[i]=local_beat(a,b,lemma,verbs)
                errors.append(dict(code='planner_partial',index=i,start=a,stop=b))
    segments=list(spans(ws,beats,verbs,breaks))
    if cast is not None:
        if track:
            segments=track.partition(segments,verbs)
            cues=spaces.analyze(ws,syntax,track)
            segments=spaces.partition(segments,cues,verbs,ws)
            for cue in cues:
                for i in cue.indices:
                    entities[i]='place'
                    nouns.pop(i,None)
                    mentions.pop(i,None)
        segments=clip_actions(segments,syntax,lemma,verbs,ws)
    lines=[' '.join(w['w'] for w in ws[a:b]) for a,b,_ in segments]
    # Semantic retrieval is used for affect. It never invents an object or signals a victory.
    vec=direct.semantic([*lines,text,'fear, sadness, failure, confused, worried, uneasy','joy, calm, excited, confident, success'])
    affect=vec[:-2]@(vec[-1]-vec[-2])
    shots=[]
    caps=[]
    last=''
    setting='room'
    moving=False
    placed=[]
    growth=0
    for n,(a,b,beat) in enumerate(segments):
        # Range membership survives both sentence and coordinated-action cuts.
        online=structured and not any(lo<=a<hi for lo,hi in ranges)
        words=set(lemma[a:b])
        action=beat['action']
        mood=beat['expression']
        outcome=beat['outcome']
        # Stop automatic vehicle / instrument carry-over on arrival at another place.
        # Explicit objects and structured references still take precedence.
        if not online and last and classify(last) in ('vehicle','rig','instrument') and not words & {'it','this','that','them'}:
            destination=words & {'library','office','kitchen','bedroom','garden','cafe','workshop','theatre','park','home'}
            if (destination or any(set(phrase)<=words for phrase in VENUES)) and words & VENUE_START:
                last=''
        item,binding,missing=resolve(beat,a,b,lemma,mentions,last,online,entities)
        if binding=='portion':
            errors.append(dict(shot=n+1,code='portion_approximation',term=beat['object']))
        # When the direct object is unknown, don't act on the surface it rests on.
        if not beat['object'] and action in INTERACTIONS and classify(item) in ('fixed','furniture'):
            unknown=next((nouns[i] for i in range(a,b) if i in direct_objects and i in nouns
                          and i not in mentions and i not in entities and not role(nouns[i])),None)
            if unknown:
                item,binding,missing='','unsupported',unknown
        kind=classify(item)
        cue=beat['cue']
        if not online:
            if words & {'take','have','give','get','catch'}:
                gesture=next((j for j in range(a,b) if lemma[j] in GESTURES and
                              any(lemma[i] in ('take','have','give','get','catch') for i in range(a,j))),None)
                if gesture is not None:
                    action,compatible=GESTURES[lemma[gesture]]
                    verbs[gesture]=action
                    cue=gesture
                    if not item and last and classify(last) in compatible:
                        item,kind,binding=last,classify(last),'continuation'
            if not item and action=='inspect' and words & {'it','them','there'} and last:
                item,kind,binding=last,classify(last),'continuation'
            if not item and action=='work' and words & {'text','message','reply','call','scroll'}:
                item,kind,binding='mobile-phone','message','verb'
            if not item and action=='write':
                item,kind,binding='memo','writing','verb'
            mood='worried' if affect[n]<-.03 else 'smile' if affect[n]>.08 else 'focused'
            if kind not in ('rig','vehicle') and action in ('steer','lean') and 'turn' in words:
                action='inspect'
            if kind=='rig' and 'correction' in words:
                action='steer'
            if kind in ('rig','vehicle') and action=='react':
                action='move' if moving else 'show'
            if ('still' in words and (action=='stop' or kind in ('vehicle','rig'))) or 'stationary' in words:
                action='stop'
        if kind=='rig' and action in ('think','react','show') and any(verbs.get(j)=='move' for j in range(a,b)):
            action='move'
        if kind in ('rig','vehicle') and action=='hold' and words & {'gravity','topple','overbalance'}:
            action='fall'
        if kind=='instrument' and action=='work':
            action='use'
        if kind not in ('rig','vehicle') and action=='move' and 'move' in words:
            action='hold'
        if 'breath' in words or any(verbs.get(j)=='breathe' for j in range(a,b)):
            action='breathe'
        matched=[j for j in range(a,b) if verbs.get(j)==action]
        if matched:
            cue=min(matched,key=lambda j:abs(j-cue))
        elif action in SENSITIVE and not ((action=='grow' and kind=='plant') or
                (action=='fall' and (words&{'gravity','over','down','balance','trip'} or outcome=='goal_missed'))):
            action='hold' if item else 'react'
        # Keep negatives and prospective goals distinct from completed events.
        negative=any(j in neg for j in range(a,b))
        zero=bool(words & {'zero','0','nothing','none','nobody','neither'})
        failed=bool(words & {'fail','lose','miss','unable','unsuccessful','couldn’t'})
        # Speech alone does not express a count of the previous object.
        if action=='speak' and not item:
            zero=False
        if zero or failed or (negative and action in ('celebrate','grow')):
            outcome='goal_missed'
        elif negative and action in SENSITIVE|{'use','read','write','run','move'}:
            outcome='negated'
        elif words & {'almost','nearly','wish','hope','plan','imagine','want','would','if'} and outcome!='goal_missed':
            outcome='hypothetical'
        if outcome in ('goal_missed','negated','hypothetical'):
            if action in ('celebrate','grow','release','eat','drink','open','close','reach','place','breathe','use','read','write') or (outcome=='negated' and action in ('move','run','fall')):
                action='stop' if item else 'react'
            if mood in ('joy','smile') or outcome=='goal_missed':
                mood='worried'
        elif action=='celebrate':
            if not matched:
                action='react'
            else:
                mood='joy'
                outcome='goal_met'
        if not online and not item and outcome=='goal_missed' and last and words & {'zero','none','nothing','0'}:
            item,kind,binding=last,classify(last),'continuation'
        if action=='struggle':
            mood='worried'
        setting=beat['setting'] if online else setting
        if not online:
            setting=next((x for x in ('night','kitchen','room','outside','desk','road') if x in words),setting)
            if 'morning' in words and setting=='night':
                setting='room'
        if kind=='rig':
            setting='road'
        if 'night' in words:
            setting='night'
        direction=beat['direction']
        if direction=='none':
            direction=next((x for x in ('left','right','up','down') if x in words and (action in ('steer','lean','move','fall','hold') or x in ('up','down'))),'none')
        # A reveal about whose face is in a photograph should keep the photograph
        # in frame. Do not apply the portrait to unrelated pictures or selfie cameras.
        if last=='framed-picture' and not item and not missing and words & {'face','portrait'} and 'my' in words:
            item,kind,binding,action=last,classify(last),'continuation','show'
        if not item and binding=='gesture' and action in INTERACTIONS:
            # A location or person in a prepositional phrase isn't a missing prop.
            for i in range(a,b):
                if i in nouns and i not in entities and not role(nouns[i]):
                    missing=nouns[i]
                    binding='unsupported'
                    break
        if missing:
            code='missing_prop' if beat['object'] else 'unresolved_object'
            errors.append(dict(shot=n+1,code=code,term=missing))
            action=MIME.get(action,action)
        elif binding in ('person','intent','place','generic') and action in INTERACTIONS:
            action='react' if binding=='person' or outcome in ('goal_met','goal_missed') else 'think'
        if not item and not missing and 'hand' in words and words & {'raise','lift','wave'}:
            binding='body'
            action='show'
            direction='up'
        if kind in ('rig','vehicle'):
            if action in ('move','steer'): moving=True
            if action in ('stop','fall'): moving=False
        else:
            moving=False
        extra=next((obj for j,obj in mentions.items() if a<=j<b and obj!=item and lemmas_not_part(lemma[j],kind) and classify(obj) not in ('fixed','furniture')), '')
        # Absence is different from an unsuccessful action on an existing object.
        # Follow the sentence boundary even when the director cuts after "neither".
        if item and kind not in ('rig','vehicle','fixed','instrument') and action in ('reach','react','hold','show','inspect'):
            start=a
            while start and not ws[start-1]['w'].rstrip('"”’').endswith(('.','!','?',',',';')):
                start-=1
            concrete=next((j for j in range(a,b) if mentions.get(j)==item),None)
            if concrete is not None:
                before=lemma[start:concrete]
                denied=any(w in {'no','without'} for w in before[-3:]) or (
                    any(j in neg for j in range(start,concrete)) and
                    set(before) & {'buy','bring','have','get','find','own','pack','remember'} and
                    not set(before)&{'but','instead'})
                if denied:
                    binding,action,outcome='absent','inspect','goal_missed'
        if item and action=='reach' and n+1<len(segments):
            na,nb,upcoming=segments[n+1]
            if 'for' in words and (upcoming['outcome']=='goal_missed' or any(i in neg for i in range(na,nb))):
                outcome='goal_missed'
                action='inspect'
                binding='absent'
        if action=='reach' and item in placed:
            placed.remove(item)
        if action=='place' and item and item not in placed:
            placed.append(item)
        if not extra and placed and kind in ('food','writing','sport','reading','money'):
            extra=next((o for o in reversed(placed) if o!=item and classify(o)==kind),'')
        if kind=='plant':
            if 'seed' in words and action in ('place','grow'):
                growth=0
            elif action=='grow':
                cue=next((j for j in range(a,b) if lemma[j] in ('grow','sprout','bloom','push')), cue)
                growth=1
        if 'up' in words and words & {'get','wake','rise','stand'} and not any(j in mentions for j in range(a,b)):
            item,kind,binding,action,direction='','none','gesture','move','up'
        if not item and action=='think' and extra:
            extra=''
        features=sorted(words & set('brew make prepare seed dry pour water empty full green red blue yellow plug charge cable night morning hit up walk jump clap search inside behind beside under turn balance gravity almost later look sleep shake fill minutes minute audience music song note string behind throw left right center side'.split()))
        if (not item and not missing and not negative and outcome not in ('goal_missed','negated','hypothetical')
                and any(lemma[j]=='wave' and entities.get(j)=='body' for j in range(a,b))
                and not any(lemma[j] not in BODY|{'goodbye','hello'} for j in direct_objects if a<=j<b)):
            features.append('wave')
        if item=='framed-picture':
            following=set(lemma[b:segments[n+1][1]]) if n+1<len(segments) else set()
            if any('my' in part and part & {'face','portrait'} or 'selfie' in part for part in (words,following)):
                features.append('portrait')
        if any(direct.clean(w['w']).startswith('clapp') for w in ws[a:b]):
            features.append('clap')
        if item and action=='hold' and not extra and words >= {'behind','back'} and kind in ('food','prop','writing','reading','message','money','wearable','sport'):
            features.append('conceal')
        if 'behind' in words and not extra:
            extra=next((mentions[j] for j in range(a,b) if j in mentions and mentions[j]!=item),'')
        if 'behind' in words and not extra and 'conceal' not in features:
            errors.append(dict(shot=n+1,code='spatial_approximation',term='behind'))
        if feature_gap(action,kind,item,words):
            errors.append(dict(shot=n+1,code='approximate_gesture',term=lemma[cue]))
        if kind=='instrument' and item not in ('guitar','banjo','violin'):
            errors.append(dict(shot=n+1,code='approximate_gesture',term=item))
        if action=='use' and kind in ('prop','sport','wearable','food','none'):
            errors.append(dict(shot=n+1,code='approximate_gesture',term=item or lemma[cue]))
        focus=next((j for j in range(a,b) if mentions.get(j)==item),cue)
        key='' if missing else direct.clean(ws[focus]['w']).upper()
        at=ws[a]['a'] if n else 0
        end=ws[b]['a'] if b<len(ws) else seconds
        shot=dict(scene='compose',actor='lead',start=a,stop=b,at=at,end=end,text=lines[n],
                  word=key,quote='',focus=ws[focus]['a'],vibe=round(float(affect[n]),4),score=round(float(abs(affect[n])),3),
                  cue=ws[cue]['a'],cueWord=cue,item=item,kind=kind,extra=extra,binding=binding,
                  expression=mood,action=action,direction=direction,setting=setting,moving=moving,
                  camera=beat['camera'],outcome=outcome,parked=bool(item and item in placed and action!='place'),
                  features=features,growth=growth)
        shots.append(shot)
        if item and binding!='absent':
            last=item
        elif missing or binding=='absent':
            last=''
        for i,j in direct.captions(ws,a,b):
            caps.append(dict(i=i,j=j,text=' '.join(w['w'] for w in ws[i:j]),
                             a=ws[i]['a'] if i else 0,b=ws[j]['a'] if j<len(ws) else seconds))
    plan=dict(seconds=seconds,words=ws,shots=shots,captions=caps,mood='introspective' if affect[-1]<0 else 'upbeat',
              planner='partial' if ranges else 'structured' if structured else 'local-minilm',warnings=errors)
    if cast is not None:
        if track:
            plan['attribution']=track.compile()
            if getattr(track,'overflow',False):
                errors.append(dict(code='role_unclear',term='cast',shot=1))
        solo=bool(policy and policy.get('casting') and not cast['spec']['dialogue'])
        assign_roles(plan,segments,syntax,lemma,mentions,PEOPLE,classify,cast['spec']['dialogue'],track,solo=solo)
        arrange(plan,lemma,mentions,classify)
        direct_motion(plan,lemma,mentions,neg,ART,classify)
        if track:
            spaces.direct_spaces(plan,cues)
    check(plan)
    return plan

def feature_gap(action,kind,item,words):
    # A drawable noun is not proof of an animated interaction.
    if action in ('open','close'):
        if 'eye' in words and not item:
            return False
        return item not in ('window','door','laptop','open-book','backpack','drawer')
    if action in ('steer','lean','fall'):
        return kind!='rig'
    if action=='inspect' and 'under' in words and item!='desk':
        return True
    if action=='use' and kind=='cup' and item!='hot-beverage' and words & {'brew','make','cook'}:
        return True
    if action=='grow':
        return kind!='plant'
    return False

def lemmas_not_part(lemma,kind):
    return lemma not in PARTS.get(kind,set())

def check(plan):
    words=plan['words']
    if 'attribution' in plan:
        check_track(plan)
    if 'trajectory' in plan:
        validate_motion(plan,ART)
    for group,keys in [('shots',('start','stop','at','end')),('captions',('i','j','a','b'))]:
        i=j=0
        a,b,at,end=keys
        for x in plan[group]:
            if not (i==x[a]<x[b]<=len(words) and j==x[at]<x[end]<=plan['seconds'] and
                    x['text']==' '.join(w['w'] for w in words[x[a]:x[b]])):
                raise ValueError('coverage')
            if group=='shots' and not ((valid_roles(x, compiled=True) if plan.get('roles') else x['actor']=='lead') and x['scene']=='compose' and
                    x[at]<=x['cue']<x[end] and x['cue']==words[x['cueWord']]['a'] and
                    all(x[k] in opts for k,opts in ENUMS.items()) and
                    all(not x.get(k) or x[k] in DRAWABLE for k in ('item','extra','listeningItem'))):
                raise ValueError('unsafe scene')
            if group=='shots' and 'layout' in x:
                validate_layout(x['layout'],DRAWABLE)
            i,j=x[b],x[end]
        if i!=len(words) or j!=plan['seconds']:
            raise ValueError('incomplete')
