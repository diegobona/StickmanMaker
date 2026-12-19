"""Resolve place references on the word clock before the shot boundaries are final.

The background key is a catalogue entry, never a string built from an unknown noun.
A cutaway has a separate state and cannot move the actor's real-world location.
"""
from dataclasses import dataclass, replace
import json
from pathlib import Path
import re

PLATES = set(json.loads(Path(__file__).with_name('backdrops.json').read_bytes()))
SETS = {
    'home':'lounge', 'lounge':'lounge', 'office':'workshop', 'workshop':'workshop',
    'kitchen':'kitchen', 'library':'library', 'bookstore':'library', 'restaurant':'cafe',
    'cafe':'cafe', 'bedroom':'bedroom', 'hallway':'foyer', 'garden':'park',
    'theatre':'theatre', 'stage':'theatre', 'park':'park', 'beach':'coast',
    'street':'street', 'road':'street', 'playground':'park', 'school':'library',
}
OUTDOORS = {'street','road','park','garden','playground','beach','island coast','lake shore',
            'shopping street','sports field','forest clearing','farmyard','memorial meadow'}
NAMES = {name:name for name in PLATES | SETS.keys()}
NAMES.update({'coffee shop':'cafe','coffeehouse':'cafe','café':'cafe','theater':'theatre',
              'station':'train station',
              'pizza shop':'pizzeria','grocery store':'supermarket','grocery shop':'supermarket',
              'railway station':'train station','railroad station':'train station',
              'subway station':'subway','metro station':'subway','airport':'airport terminal',
              'art museum':'museum','school hall':'portrait hall','sidewalk':'street',
              'living room':'lounge','book shop':'bookstore','art gallery':'museum',
              'fitness center':'gym','fitness centre':'gym','photo studio':'portrait studio'})
ZH = {'面包店':'bakery','面包房':'bakery','咖啡馆':'cafe','咖啡店':'cafe','图书馆':'library','办公室':'office',
      '车站':'train station','火车站':'train station','地铁站':'subway','博物馆':'museum','美术馆':'museum',
      '健身房':'gym','医院':'hospital','工厂':'factory','水族馆':'aquarium','海洋馆':'aquarium',
      '超市':'supermarket','教室':'classroom','机场':'airport terminal','城堡':'castle',
      '厨房':'kitchen','客厅':'lounge','公园':'park','书店':'bookstore','餐厅':'restaurant','卧室':'bedroom'}
ZH.update({'街道':'street','大街':'street','街上':'street','街头':'street','马路':'road'})
MAX_NAME=max(len(name.split()) for name in NAMES)
NEGATIVE=r"\b(?:not|never|no|without|neither|nobody|\w+n't|avoid(?:ed|s|ing)?|skip(?:ped|s|ping)?|refus(?:e|ed|es)|fail(?:ed|s)?)\b"
INTENTION=r"\b(?:wish|hope|want|plan|intend|might|could|would|will|should|if|unless|maybe|planning|hoping|wanted|planned|dream of going)\b"
MIND=r'\b(?:imagin(?:e|es|ed|ing)|remember(?:ed|s)?|recall(?:ed|s)?|dream(?:t|ed|ing|s)?|in my (?:mind|head)|flashback|in a dream|in my dream|in my memory)\b'
REALITY=r"\b(?:back (?:to|in) (?:the )?(?:present|reality|real world)|wake(?:s)? up|woke up|snap(?:s|ped)? (?:out|back)|blink(?:s|ed)?|open(?:s|ed)? my eyes|in reality|in fact|actually)\b"
DARK=r'\b(?:night|nightfall|nighttime|midnight|evening|dusk|after dark|tonight|sunset)\b'
LIGHT=r'\b(?:morning|dawn|sunrise|daybreak|daytime|afternoon|noon|daylight|next day|broad daylight)\b'
PASS=r'\b(?:past|passing|pass(?:ed|es)?(?: by)?|walk(?:ed|ing|s)? by|go(?:es|ing)? by|went by|drove by|drive by|ride by|rode by)\s*$'
OUT=r'\b(?:outside(?: of)?|in front of|beside|by|near|next to|alongside|at the entrance (?:of|to)|at the door of|right outside|towards?|approach(?:ed|ing|es)?)$'
EXIT=r'\b(?:out of|leav(?:e|ing|es)|left|exit(?:s|ed|ing)?|step(?:s|ped)? out of)$'
IN=r'\b(?:into|enter(?:s|ed|ing)?|visit(?:s|ed|ing)?|through|to|inside(?: of)?|in|at|within|back in|arrive(?:d|s)? at|reach(?:ed|es)?)$'
MODIFIERS={'a','an','the','my','his','her','our','your','its','their','that','this','same','old','local',
           'little','new','nearby','big','small','empty','busy','quiet','huge','crowded','favorite'}
IGNORED={'message','speech','off','device','reported','unresolved'}


@dataclass(frozen=True)
class Cue:
    start: int
    end: int
    name: str = ''
    relation: str = 'stay'
    plane: str = ''
    night: bool | None = None
    term: str = ''
    indices: tuple = ()


def places(raw,a,b):
    i=a
    while i<b:
        for length in range(min(b-i,MAX_NAME),0,-1):
            phrase=' '.join(raw[i:i+length])
            if phrase in NAMES:
                yield i,i+length,NAMES[phrase]
                i+=length
                break
        else:
            i+=1


def prefix(words):
    end=len(words)
    while end and words[end-1] in MODIFIERS:
        end-=1
    return ' '.join(words[:end])


def relation(pre,tail,mental,native):
    # Interpret the relation next to the noun. "Look at a museum" does not
    # establish presence. A mention in dialogue is handled before this step.
    if re.search(NEGATIVE,pre) or re.search('没(?:有)?(?:走|进|去|到|在|来)|从未|并非|不在|不曾|不去|别去',native):
        return 'negated'
    if re.search(INTENTION,pre) or re.search('想去|打算|希望|计划|要是|假如|如果',native):
        return 'intended'
    if re.search('路过|经过|走过|从.+前走过',native):
        return 'passing'
    if re.search('对面|隔着.+街',native):
        return 'across'
    if re.search('门外|外面|门口|门前|外头',native):
        return 'outside'
    if re.search('走进|进去|进入|踏进|推门进',native):
        return 'enter'
    if re.search('走出|离开|出来',native):
        return 'exit'
    if re.search(r'\b(?:across (?:the (?:street|road) )?from|opposite|facing)$',pre):
        return 'across'
    if re.search(PASS,pre):
        return 'passing'
    if re.search(EXIT,pre):
        return 'exit'
    if re.search(OUT,pre) or re.match(r'(?:entrance|doorway|facade|storefront|exterior|front steps)\b',tail):
        return 'outside'
    if re.search(r'\b(?:look(?:ed|ing|s)?|point(?:ed|ing|s)?|stare(?:d|s)?|gaze(?:d|s)?|glance(?:d|s)?) (?:at|into|through)$',pre):
        return 'mention'
    if re.search(r'\b(?:talk|talked|speak|spoke|refer|listen|send|sent|deliver|call|called|way|route|ticket|letter|key|directions) (?:\w+ ){0,3}to$',pre):
        return 'mention'
    if re.search(r'\b(?:return(?:s|ed|ing)? to|back (?:to|at|in|inside))$',pre):
        return 'return'
    if re.search(r'\b(?:enter(?:ed|s|ing)?|into)$',pre):
        return 'enter'
    if re.search(IN,pre) or mental or re.search('在|来到|里面|店里|屋内',native):
        return 'inside'
    return 'mention'


def unknown_place(raw,syntax,a,b):
    """Only strong location cues with a noun head qualify for an unknown set."""
    for i in range(a+1,b):
        if not any(t.pos_ in ('NOUN','PROPN') for t in syntax[i]):
            continue
        pre=prefix(raw[a:i])
        if not re.search(r'\b(?:inside|outside|into|entered|enter|enters|past|at|across from|in front of|in)$',pre):
            continue
        if re.search(NEGATIVE+'|'+INTENTION,pre) or re.search(r'\b(?:look|looking|looked|point|pointed|stare|stared|glance|glanced|smile|smiled|shout|shouted|laugh|laughed) at$',pre):
            continue
        # Exclude objects, anatomy and abstract uses of a preposition.
        if re.search(r'\b(?:put|puts|placing|place|placed|drop|dropped|throw|threw|turn|turns|turned|fold|folded|stuff|tuck|push|pushes|pushed|pack|insert|slide|slides|slid|take|takes|took|pull|picked|hold|rinse|wear|wearing)\b',pre):
            continue
        if not (re.search(r'\b(?:enter|entered|enters|outside|inside|across from|in front of|past)$',pre) or
                re.search(r'\b(?:go|went|walk|walked|walks|walking|sit|sat|wait|waited|stood|stand|stay|stayed|arrive|arrived|met|work|worked|live|am|was|were|are)\b',pre)
                or pre in ('at','in') and raw[i-1] in MODIFIERS):
            continue
        from .planner import ALIASES, role
        noun=next(t.lemma_.lower() for t in syntax[i] if t.pos_ in ('NOUN','PROPN'))
        if (role(noun) or noun in ALIASES or noun in {'glass','water','line','case','box','bag','sight','mind','memory','reality','present','past','front','entrance','direction','opposite','shop','store','place','rain','silence','air','night','evening','daylight','dawn','dusk','noon','dream','way','shape','dark','puddle','obstacle','mirror','mirrorball','shadow','reflection','view'}):
            continue
        if re.search(PASS,pre):
            return noun,'passing'
        return noun, 'outside' if re.search(OUT+'|'+PASS+'|across from$',pre) else 'inside'
    return None


def analyze(ws,syntax,track):
    raw=[re.sub("[^a-zé0-9']",'',w['w'].lower().replace('’',"'")) for w in ws]
    boundaries=[0]
    for i in range(1,len(ws)):
        if (ws[i-1]['w'].rstrip('"”').endswith((',','.',':',';','?','!')) or
                raw[i] in ('then','but','while','and') and i>boundaries[-1]+1 or
                track.rows[i].quote!=track.rows[i-1].quote):
            boundaries.append(i)
    result=[]
    for a,b in zip(boundaries,boundaries[1:]+[len(ws)]):
        origin=track.rows[a]
        if origin.quote or origin.kind in IGNORED:
            if any(places(raw,a,b)):
                result.append(Cue(a,b,relation='mention'))
            continue
        line=' '.join(raw[a:b])
        native=''
        if track.unit=='glyph':
            native=''.join(w['word'] for w in track.marks[origin.i:origin.j])
        real=bool(re.search(REALITY,line) or re.search('回过神|回到现实|清醒|睁开眼|梦醒|醒来',native))
        visualizing=any(t.pos_=='VERB' and t.lemma_.lower()=='picture' for group in syntax[a:b] for t in group)
        mental=not real and (origin.kind=='memory' or visualizing or re.search(MIND,line) or re.search('想象(?!力)|梦见|回忆|脑海里',native))
        if origin.kind=='thought' and not mental:
            continue
        plane='real' if real else 'imagined' if mental else ''
        night=True if re.search(DARK,line) or re.search('晚上|夜里|夜晚|深夜|傍晚|天黑',native) else (
              False if re.search(LIGHT,line) or re.search('早上|白天|清晨|天亮|中午',native) else None)
        matches=list(places(raw,a,b))
        # "Across the street from X" describes X, not an extra street scene.
        matches=[(i,j,name) for i,j,name in matches if not
                 (name in ('street','road') and j<b and raw[j]=='from')]
        if not matches and native:
            match=next((ZH[word] for word in sorted(ZH,key=len,reverse=True) if word in native),None)
            if match:
                matches=[(a,a,match)]
        chosen=None
        for i,j,name in matches:
            pre=prefix(raw[a:i])
            tail=' '.join(raw[j:b])
            rel=relation(pre,tail,mental,native if len(matches)==1 else '')
            # Routes underfoot, excluding directions and lines of sight.
            if rel=='mention' and name in ('street','road','shopping street'):
                travel = re.search(r'\b(?:walk|march|stroll|parade|stride|run|jog|ride|drive|cycle|dance|move|roll|race|stand|wait|sit|stop|step|head|wander|strut|pass)\w*\b|\b(?:ran|rode|drove|stood|sat|went|strode|came)\b',pre)
                if (travel and re.search(r'\b(?:along|down|up|on|onto)$',pre)
                        and not re.search(r'\b(?:look|gaze|peer|point|stare|talk|speak|watch)\w*\b',pre[travel.end():])
                        or re.search('沿着|顺着|走在|走上|沿街|街上|街头',native)):
                    rel='inside'
            if rel=='mention' and name in SETS and re.match(r'(?:floor|shelf|counter|wall|desk|sofa|ceiling)\b',tail) and re.search(r'\b(?:on|beside|under|behind|by|at)$',pre):
                rel='inside'
            if rel=='mention' and name=='home' and re.search(r'\b(?:went|walked|go|return|returned|back)$',pre):
                rel='return'
            if rel=='mention' and chosen:
                continue
            if chosen and chosen.relation not in ('mention','negated','intended') and rel in ('outside','across'):
                continue
            chosen=Cue(a,b,name,rel,plane,night,indices=tuple(range(i,j)))
        if chosen:
            if chosen.relation=='mention' and re.search(r'\bon (?:my|the|our) way (?:home|to)\b',line):
                chosen=Cue(a,b,'street','inside',plane,night)
            if chosen.name in ('street','road') and re.search(r'\bacross (?:the )?(?:street|road)\b',line):
                chosen=Cue(a,b,'','across',plane,night)
            result.append(chosen)
            continue
        if re.search(NEGATIVE+'|'+INTENTION,line):
            continue
        unknown=unknown_place(raw,syntax,a,b)
        if unknown:
            result.append(Cue(a,b,'',unknown[1],plane,night,unknown[0]))
            continue
        rel='stay'
        if re.search(r'\b(?:go|goes|went|step|steps|stepped|walk|walks|walked|head|headed|come|came|back|still|am|was|wait|stood|stay|stayed) (?:back )?outside\b|\b(?:step|stepped|walk|walked|come|came|go|went) out\b',line) or re.search('走出门|又出来|走到外面|门外',native):
            rel='outside'
        elif re.search(r'\b(?:go|goes|went|step|steps|stepped|walk|walks|walked|head|headed|come|came|back|still|am|was|sit|sat) (?:back )?inside\b|\b(?:enter|entered|walk in|walked in|step in|stepped in)$',line) or re.search('走进去|进门|走进来|进去了|回到里面',native):
            rel='enter'
        elif re.search(r'\b(?:come back|came back|go back|went back|return|returned|back there)\b',line):
            rel='return'
        if rel!='stay' or plane or night is not None:
            result.append(Cue(a,b,'',rel,plane,night))
    return result


def partition(segments,cues,verbs,words):
    """Don't collapse a move and its destination into the same shot."""
    changes=[c for c in cues if c.relation not in ('mention','stay') or c.plane]
    result=[]
    for a,b,beat in segments:
        points=[a]
        for previous,cue in zip(changes,changes[1:]):
            k=cue.start
            if a<=previous.start<k<b and words[k]['a']-words[points[-1]]['a']>=.38 and words[b-1]['b']-words[k]['a']>=.32:
                points.append(k)
        for lo,hi in zip(points,points[1:]+[b]):
            if lo<=beat['cue']<hi and beat['ref']<hi:
                sub=beat
            else:
                cue=next((i for i in range(lo,hi) if i in verbs),lo)
                sub=dict(start=lo,cue=cue,ref=-1,object='',action=verbs.get(cue,'react'),
                         camera=beat['camera'],expression=beat['expression'],setting=beat['setting'],
                         direction='none',outcome='neutral')
            result.append((lo,hi,sub))
    return result


@dataclass(frozen=True)
class Space:
    name: str = ''
    side: str = 'inside'
    night: bool = False
    angle: str = 'room'
    unknown: str = ''

    def key(self):
        return (self.name or self.unknown or 'origin',self.side)

    def view(self,plane,relation):
        venue=self.name if self.name in PLATES and self.side!='outside' else ''
        fallback='street' if self.side=='outside' else SETS.get(self.name,'hall' if self.unknown or venue else 'lounge')
        return dict(place=self.name,side=self.side,plane=plane,relation=relation,
                    origin=not self.name and not self.unknown and self.side=='inside',
                    angle=self.angle,night=self.night,venue=venue,fallback=fallback)


def resolve(old,cue,history):
    if cue.relation in ('negated','intended','mention'):
        return old
    current=old if cue.night is None else replace(old,night=cue.night)
    if cue.relation=='stay':
        return current
    if cue.relation=='return' and not cue.name:
        return replace(history[-1],night=current.night) if history else current
    name=cue.name or ('' if cue.term else old.name)
    if cue.relation in ('outside','passing','exit','across'):
        side='outside'
        angle='across' if cue.relation=='across' else 'front'
    elif name in OUTDOORS:
        side,angle='open','wide'
    else:
        side,angle='inside','room'
    return Space(name,side,current.night,angle,cue.term or (old.unknown if not name else ''))


def direct_spaces(plan,cues):
    if plan.get('trajectory'):
        return
    # New timelines have already read the complete text and speaker attribution.
    # Do not feed an ignored quote back through the legacy keyword matcher.
    plan['spatial']=1
    live=Space()
    past=[]
    imagined=None
    until=0
    seated=None
    active=False
    ignored={'mention','negated','intended'}
    for n,shot in enumerate(plan['shots'],1):
        a,b=shot['start'],shot['stop']
        here=[cue for cue in cues if a<=cue.start<b]
        # A cut may fall between an article and its noun. Keep the decision
        # attached to the full clause, even on an isolated word.
        continuation=next((cue for cue in cues if cue.start<a<cue.end),None)
        relation='stay'
        if not here and not active:
            continue
        next_boundary=next((c for c in cues if c.start>=b and
                            (c.plane=='real' or c.relation in ('return','enter','exit','passing'))),None)
        pending_return=next_boundary and next_boundary.plane=='real'
        if (imagined and a>=until and not pending_return and not continuation and shot['mode']!='memory' and
                not any(c.plane for c in here) and
                not re.search(r'\b(?:there|still|that same|dream|imagination)\b',shot['text'],re.I)):
            imagined=None
            relation='restore'
        for cue in here:
            if cue.plane=='real' and imagined:
                imagined=None
                relation='restore'
            if cue.relation in ignored:
                if relation=='stay':
                    relation=cue.relation
                active=True
                continue
            # An attributed memory can open with a time jump and only name
            # its location in the next clause. Don't mutate the real set.
            if cue.plane=='imagined' or (shot['mode']=='memory' and cue.plane!='real' and cue.name):
                imagined=imagined or live
                # A mental preamble may be a separate shot ("in my mind, ...").
                # Its scope includes the rest of that sentence, across cut points.
                until=next((i+1 for i in range(cue.start,len(plan['words'])) if
                    plan['words'][i]['w'].rstrip('"”').endswith(('.','?','!'))),cue.end)
            if cue.relation!='stay':
                relation=cue.relation
            if cue.term:
                plan['warnings'].append(dict(code='space_unmatched',shot=n,term=cue.term[:40]))
            if imagined:
                imagined=resolve(imagined,cue,[])
            else:
                updated=resolve(live,cue,past)
                if updated.key()!=live.key() and (live.name or live.unknown or live.side=='outside'):
                    past.append(live)
                live=updated
            active=active or bool(cue.name or cue.term or cue.relation!='stay' or imagined)
        if not active:
            continue
        shown=imagined or live
        if shown.side=='open' and relation=='inside':
            relation='open'
        shot['spaceCue']=shown.view('imagined' if imagined else 'real',relation)
        # Implied seating is a pose, not a second named prop. Explicit chairs
        # and occupancy changes still belong to the physical ledger.
        anchor=(shown.key(),bool(imagined),shot['actor'])
        if anchor!=seated or re.search(r'\b(?:stand|stood|rise|walk|walked|get up)\b',shot['text'],re.I):
            seated=None
        if (shown.side=='inside' and relation not in ignored and not shot['item'] and
                shot['mode'] in ('narration','memory') and
                re.search(r'\b(?:sit|sat|sitting|seated) (?:at|in|inside)\b',shot['text'],re.I)):
            seated=anchor
        if seated:
            shot['spaceCue']['seated']=True
        if imagined and shot['mode']=='narration':
            shot['mode']='memory'
            shot.update(interaction='none',ownerAfter=shot['ownerBefore'])
        # A location from a short-lived cutaway cannot become a permanent prop.
        if relation in ('passing','across','outside','enter','exit','inside','return','restore'):
            if shot['binding'] in ('carry','context') and shot['interaction']=='none':
                shot.update(item='',kind='none',extra='',parked=False)


def audit_spaces(report, rows, wanted):
    """Check decoded frames, not the inventory prediction. Warn at the shot."""
    seen=[r for r in rows if r.get('site')]
    if not seen:
        return
    order=wanted or list(dict.fromkeys(r['plate'] for r in seen if r['plate']))
    misses=0
    for row in seen:
        key=row['plate']
        if not key or row['background']==key:
            continue
        misses+=1
        code='space_limit' if key in order[6:] else 'space_missing'
        report['warnings'].append(dict(shot=row['n'],code=code,term=row['site']['place']))
    report['spaces']=dict(shots=len(seen),plates=order,unavailableShots=misses,
        exteriorFrames=sum(r.get('exteriorFrames',0) for r in seen),
        imaginedShots=sum(r['site']['plane']=='imagined' for r in seen),
        returns=sum(r['site']['relation'] in ('restore','return') for r in seen))
