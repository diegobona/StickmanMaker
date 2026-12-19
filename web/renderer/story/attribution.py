"""Resolve people on original speech intervals, independently of visual cuts.

Offsets are half-open, in spoken English words or Mandarin glyphs. The two
visible slots are stable within a script. Quoted pronouns never register people.
"""
from dataclasses import dataclass
import re

from .roles import SINGLE, OTHER, ACTORS

QUOTES=re.compile(r'“[^“”]+”|"[^"]+"|「[^「」]+」|‘[^‘’]+’')
KINDS={'action','speech','thought','memory','message','device','off','unresolved','reported','tag'}
OCCUPATIONS=set("""waiter waitress barista cashier cook chef baker clerk server owner
    instructor pupil librarian guard officer captain runner cyclist artist musician
    painter singer speaker photographer interviewer applicant candidate salesperson
    vendor buyer seller client assistant rider player patient passenger scientist
    farmer mechanic conductor receptionist engineer son daughter husband wife""".split())
FEMALE=set('woman girl lady wife mother mom sister daughter waitress aunt grandmother grandma'.split())
MALE=set('man boy husband father dad brother son uncle grandfather grandpa'.split())
PERSONAL={'i','me','my','myself','our','we','us'}
REPORT=set('ask answer say shout talk tell whisper call cry yell reply respond add explain mumble warn suggest promise announce continue'.split())


@dataclass
class Event:
    i: int
    j: int
    actor: str = 'none'
    kind: str = 'action'
    recipient: str = 'none'
    observer: str = 'none'
    # Evidence used only in compilation. Never serialize the words or names.
    direct: bool = False
    tag: bool = False
    quote: bool = False
    continuation: bool = False
    prefix: bool = True
    uncertain: bool = False


def quotes(text,offset):
    """Extract literal quote boundaries in source units, excluding punctuation."""
    for match in QUOTES.finditer(text):
        i,j=offset(match.start()),offset(match.end())
        if j>i:
            yield i,j


def bind_quotes(events):
    """Attach prefix or suffix attributions first, then resolve adjacent turns."""
    last=None
    for n,e in enumerate(events):
        if not e.quote:
            continue
        left=events[n-1] if n else None
        right=events[n+1] if n+1<len(events) else None
        # Direct evidence outranks alternation. An attribution between two
        # halves of the same utterance belongs to both halves.
        source=None
        if left and not left.quote and left.tag and left.prefix:
            source=left
        elif right and not right.quote and right.tag and right.kind in ('tag','thought','message') and right.continuation:
            source=right
        if source:
            e.actor=source.actor
            e.kind='speech' if source.kind in ('tag','action') else source.kind
            if source.kind=='tag':
                source.direct=True
        elif not left and right and right.quote:
            # With no other anchor, explicitly mark the two-slot convention
            # as inferred so the creator can review it.
            e.kind,e.actor,e.uncertain='speech','lead',True
        elif left and (left.quote or (left.tag and not left.prefix and last)):
            if not left.quote:
                left=last
            if left.kind=='speech' and left.actor in SINGLE:
                e.actor=OTHER[left.actor]
                e.kind='speech'
            elif left.kind in ('message','thought','device','off'):
                e.actor,e.kind=left.actor,left.kind
        elif left and left.kind=='action' and left.direct and left.actor in SINGLE:
            e.actor=left.actor
            e.kind='speech'
        elif last and last.actor in SINGLE and last.kind=='speech' and left and left.actor in SINGLE:
            e.actor=left.actor
            e.kind='speech'
        if e.kind=='speech' and e.actor not in SINGLE:
            e.kind='unresolved'
        if e.kind=='speech':
            e.recipient=OTHER[e.actor]
            e.observer=e.recipient
        elif e.kind=='message' and e.actor in SINGLE:
            e.recipient=OTHER[e.actor]
            e.observer='lead'
        last=e
    # An unlabelled opening question can be anchored by a following answer.
    for n,e in enumerate(events[:-1]):
        if not e.quote or e.kind!='unresolved':
            continue
        nxt=events[n+1]
        if nxt.kind=='tag' and nxt.actor in SINGLE and n+2<len(events) and events[n+2].kind=='speech':
            e.actor=OTHER[nxt.actor]
            e.recipient=e.observer=nxt.actor
            e.kind='speech'
    return events


class Track:
    """Projection of the original events onto the word indices used by the director."""
    def __init__(self,events,marks,indices=None):
        self.events=events
        self.unit='word' if indices is None else 'glyph'
        self.marks=marks
        self.rows=[]
        previous=0
        for e in events:
            if e.i!=previous or not e.i<e.j<=len(marks):
                raise ValueError('attribution coverage')
            previous=e.j
            self.rows.extend([e]*(e.j-e.i))
        if previous!=len(marks):
            raise ValueError('attribution coverage')
        if indices is not None:
            self.rows=[self.rows[i] for i in indices]

    def compile(self):
        rows=[]
        for e in self.events:
            a,b=self.marks[e.i]['a'],self.marks[e.j-1]['b']
            speaker=e.actor if e.kind=='speech' else 'none'
            rows.append(dict(i=e.i,j=e.j,a=a,b=b,actor=e.actor,kind=e.kind,
                             speaker=speaker,recipient=e.recipient,observer=e.observer,quoted=e.quote,
                             uncertain=e.uncertain))
        return dict(unit=self.unit,events=rows)

    def context(self,a,b):
        rows=self.rows[a:b]
        return (next((e for e in rows if e.quote),None) or
                next((e for e in rows if e.direct),rows[0]))

    def partition(self,segments,verbs):
        """Cut on real role changes. Keep reporting tags with their utterance
        if possible. Mouth timing is always narrower than the combined shot."""
        result=[]
        for a,b,beat in segments:
            cuts=[a]
            for k in range(a+1,b):
                x,y=self.rows[k-1:k+1]
                if x is y:
                    continue
                if x.actor==y.actor and {x.kind,y.kind}=={'speech','tag'}:
                    continue
                if (self.unit=='word' and not (x.quote or y.quote) and
                        ((k==a+1 and self.marks[a]['w'].lower() in ('and','or','then','but','so')) or
                         (k==b-1 and self.marks[k]['w'].lower() in ('and','or','then','but','so')))):
                    continue
                if (x.quote or y.quote or x.kind!=y.kind or
                        (x.actor!=y.actor and 'none' not in (x.actor,y.actor)) or x.observer!=y.observer):
                    cuts.append(k)
            for lo,hi in zip(cuts,cuts[1:]+[b]):
                if lo<=beat['cue']<hi and beat['ref']<hi:
                    part=beat
                else:
                    cue=next((k for k in range(lo,hi) if k in verbs),lo)
                    part=dict(start=lo,cue=cue,object='',ref=-1,action=verbs.get(cue,'react'),
                              expression='focused',camera=beat['camera'],setting=beat['setting'],
                              outcome='neutral',direction='none')
                result.append((lo,hi,part))
        return result


class People:
    def __init__(self,narrator):
        self.named={}
        self.pronouns={}
        self.current='none'
        self.narrator=narrator
        self.last_third='none'
        self.overflow=False

    def name(self,key,gender=None):
        if key not in self.named:
            free=[r for r in SINGLE if r not in self.named.values() and not (r=='lead' and self.narrator)]
            if not free:
                self.overflow=True
                return 'none'
            self.named[key]=free[0]
        role=self.named[key]
        if gender:
            self.pronouns[gender]=role
        return role

    def pronoun(self,gender):
        if gender in self.pronouns:
            return self.pronouns[gender]
        if self.narrator:
            return 'guest'
        candidates=[r for r in self.named.values() if r not in self.pronouns.values()]
        if len(candidates)==1:
            return candidates[0]
        role=self.last_third if self.last_third in SINGLE else 'guest'
        if len(self.named)==2 and role not in self.pronouns.values():
            self.pronouns[gender]=role
        return role

    def focus(self,role):
        if role!='none':
            self.current=role
            if role in SINGLE and (role!='lead' or not self.narrator):
                self.last_third=role


def english_track(words,syntax,lemmas,people):
    text=' '.join(w['w'] for w in words)
    spans=dict(quotes(text,lambda n:text[:n].count(' ')+(n>0 and text[n-1]!=' ')))
    quoted={i for a,b in spans.items() for i in range(a,b)}
    raw=[re.sub('[^a-z0-9]','',w['w'].lower()) for w in words]
    slots=People(any(v in PERSONAL for i,v in enumerate(raw) if i not in quoted))
    names=people|OCCUPATIONS|FEMALE|MALE
    events=[]

    def person(i):
        w=raw[i]
        key=lemmas[i]
        if w in ('i','me','myself') or key=='i':return 'lead'
        if w in ('we','us','ourselves'):return 'both'
        if w in ('you','yourself') or key=='you':return 'guest'
        if w in ('he','him','himself','she','her','herself'):
            return slots.pronoun('f' if w in ('she','her','herself') else 'm')
        if w in ('they','them'):
            return 'both' if len(slots.named)>=2 else slots.current
        speaking_subject=any(t.dep_=='nsubj' and t.pos_=='NOUN' and t.head.lemma_.lower() in REPORT
                             for t in syntax[i])
        if (key in names or speaking_subject or key in slots.named) and key not in ('someone','anyone','everyone','nobody','somebody'):
            return slots.name(key,'f' if key in FEMALE else 'm' if key in MALE else None)
        if any(t.pos_=='PROPN' and t.ent_type_ not in ('LOC','GPE','FAC','ORG','DATE','TIME')
               for t in syntax[i]) and w not in ('today','yesterday','tomorrow','now','then'):
            return slots.name(w)
        return 'none'

    def part(a,b):
        seq=raw[a:b]
        line=' '.join(seq)
        terms=set(lemmas[a:b])
        subj=[i for i in range(a,b) if any(t.dep_ in ('nsubj','nsubjpass') and
              t.head.dep_ not in ('relcl','acl','ccomp') for t in syntax[i])]
        # Quote punctuation often causes the parser to mislabel the speech tag.
        first=next((i for i in range(a,b) if raw[i] not in ('and','but','then','so','now','later','today','finally','next','suddenly')),a)
        if raw[first] in ('i','he','she','we','you','they'):
            subj.insert(0,first)
        actor='none'
        subject=None
        for i in subj:
            actor=person(i)
            if actor!='none':
                subject=i
                break
        if subject is not None and any(t.conjuncts and any(c.dep_=='conj' and c.pos_ in ('PROPN','PRON','NOUN')
                for c in t.conjuncts) for t in syntax[subject]):
            actor='both'
        if actor=='none' and not subj:
            for i in range(first,min(first+3,b)):
                if (lemmas[i] in names or any(t.pos_=='PROPN' for t in syntax[i])) and not any(t.dep_ in ('pobj','dobj') for t in syntax[i]):
                    actor=person(i)
                    if actor!='none':
                        subject=i
                        break
        previous=events[-1] if events else None
        direct=actor!='none'
        if not direct:
            actor=slots.current
        observing=bool(terms & {'see','watch','notice','observe','hear','spot','remember','recall','imagine'})
        e=Event(a,b,actor,direct=direct)
        if observing:
            e.observer=actor
        if subject is not None:
            for k in range(subject+1,b):
                if not any(t.dep_ in ('dative','dobj','pobj','nsubj','nsubjpass') for t in syntax[k]):
                    continue
                target=person(k)
                if target not in SINGLE or target==actor:continue
                if observing:
                    if any(t.pos_=='VERB' for z in syntax[k+1:b] for t in z):
                        e.actor=target
                elif terms & (REPORT|{'send','pass','give','hand','offer','lend','return','show','bring','text'}):
                    e.recipient=target
                break
        if direct:slots.focus(e.actor)
        if e.recipient in SINGLE and 'give' in terms:
            slots.last_third=e.recipient
        prevkind=next((v.kind for v in reversed(events) if not v.quote),'')
        msg=bool(terms&{'text','message','email','sms','notification','voicemail'} or
                 re.search(r'\b(?:texted|texting|emailed|emailing|messaged|messaging)\b',line) or
                 re.search(r'\b(?:sent|sends?|typed|wrote)\b.*\b(?:words?|lines?)\b',line))
        thought=bool(re.search(r'\b(?:in my (?:head|mind)|to myself|tell myself|told myself|thought|wondered|silently|mentally)\b',line))
        tag=bool(terms&REPORT or re.search(r'\b(?:said|says|asks?|asked|replied|whispered|answered|told|shouted|added)\b',line))
        adjacent=b in spans or a and a-1 in quoted
        if (previous and prevkind=='message' and not previous.quote and
                words[a-1]['w'].endswith((',',':')) and not msg):
            e.actor,e.kind=previous.actor,'message'
            e.recipient,e.observer=previous.recipient,previous.observer
            slots.focus(e.actor)
        elif (terms & {'sign','label','poster','screen','banner','notice','headline','title'} and
              terms & {'say','display','show','read','print','write'} and 'aloud' not in terms):
            e.kind,e.tag='off',True
        elif thought:
            e.kind,e.tag='thought',True
        elif prevkind=='thought' and first<b and raw[first] in ('you','your') and not tag:
            e.actor,e.kind=previous.actor,'thought'
            slots.focus(e.actor)
        elif msg or (prevkind=='message' and terms & {'reply','answer','respond'}):
            e.kind,e.tag='message',True
            if terms & {'receive','get','read','check'} and e.actor in SINGLE and not terms & {'send','write'}:
                e.actor=OTHER[e.actor]
            if e.actor in SINGLE:
                e.recipient=OTHER[e.actor]
            e.observer='lead'
        elif tag and re.search(r'\b(?:did not|never|didnt|refused to)\b',line):
            e.kind,e.tag='reported',True
        elif tag and adjacent:
            e.kind,e.tag='tag',True
        elif tag and (re.search(r'\b(?:that|whether|if|why|where|when|how)\b',line)
                      or any(t.dep_=='ccomp' for ts in syntax[a:b] for t in ts)):
            e.kind='reported'
        elif terms&{'recall','remember','imagine'}:
            e.kind,e.tag='memory',True
        e.continuation=bool(tag and subject is not None and subject-first<=2 and len(seq)<=7 and
            not (terms&{'and','but','then'}) and (b not in spans or words[b-1]['w'].endswith(('.','?','!'))
            or a and words[a-1]['w'].rstrip('"”').endswith(',')))
        e.prefix=not (previous and previous.quote and e.continuation and words[b-1]['w'].endswith(('.','?','!')))
        events.append(e)

    a=0
    while a<len(words):
        if a in spans:
            stop=spans[a]
            events.append(Event(a,stop,kind='unresolved',quote=True))
            a=stop
            continue
        stop=a+1
        while stop<len(words) and stop not in spans:
            if stop==a+1 and raw[a] in ('and','but','while','so','then'):
                stop+=1
                continue
            if words[stop-1]['w'].endswith(('.','?','!',',',':',';')):
                break
            if raw[stop] in ('and','but','then','while') and stop+1<len(words) and any(
                    t.dep_ in ('nsubj','nsubjpass') for k in range(stop+1,min(stop+4,len(words)))
                    if k not in quoted for t in syntax[k]):
                break
            stop+=1
        part(a,stop)
        a=stop
    track=Track(bind_quotes(events),words)
    track.overflow=slots.overflow
    return track


def check_track(plan):
    """Validate against the native clock, including after any stage rewrites."""
    track=plan['attribution']
    if track['unit'] not in ('glyph','word'):
        raise ValueError('role clock')
    clock=plan.get('speechWords') if track['unit']=='glyph' else plan['words']
    prev=0
    for row in track['events']:
        i,j=row['i'],row['j']
        roles=(*ACTORS,'none')
        if (type(i) is not int or type(j) is not int or i!=prev or not i<j or
                not 0<=row['a']<row['b']<=plan['seconds'] or row['kind'] not in KINDS or
                any(row[k] not in roles for k in ('speaker','actor','recipient','observer')) or
                (row['actor']==row['recipient']!='none') or
                (row['kind']=='speech' and (not row['quoted'] or row['actor'] not in SINGLE or
                  row['speaker']!=row['actor'] or row['recipient']!=OTHER[row['speaker']])) or
                (row['kind']!='speech' and row['speaker']!='none') or
                (clock and (j>len(clock) or row['a']!=clock[i]['a'] or row['b']!=clock[j-1]['b']))):
            raise ValueError('invalid attribution')
        prev=j
    if clock and prev!=len(clock):
        raise ValueError('role coverage')
    for s in plan['shots']:
        if s.get('observer','none') not in (*ACTORS,'none'):
            raise ValueError('observer')
