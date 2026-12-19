"""Two-person blocking from attributed actions, independent of shot numbers.
A pursuit, an elapsed interval at a threshold, and a photo can occur separately.
"""
import re
from .mandarin import speech_turns
from .memory import NEG

OTHER=r'她|他|同学|朋友|同事|队友|姐姐|妹妹|哥哥|弟弟|\b(?:he|she|my friend|my classmate|my sister|my brother|my coworker)\b'
FOLLOW=r'跟(?:了?上|着|到|在|来|随|过来)|尾随|追了上来|\b(?:followed|follows|tagged along|walking behind)\b'
WAIT=r'等着|等在|在等|一直等|还(?:站|在)|守在|\b(?:wait(?:ed|ing|s)?|still (?:stood|there|standing|outside))\b'
PHOTO=r'偷拍|拍照|拍下|拍我|拍她|拍他|举.{0,4}(?:手机|相机)|快门|\b(?:photograph\w*|snap(?:s|ped)?|raised (?:the |my |her |his )?(?:phone|camera)|took (?:a |my |her |his )?(?:photo|picture))\b'
DOOR=r'门口|门外|门边|门前|推开门|开门|洗手间|厕所|\b(?:door|doorway|entrance|restroom|bathroom)\b'
OPEN=r'推开.{0,2}门|打开.{0,2}门|开门|出来|走出|\b(?:opened|came out|walked out|pushed (?:the )?door)\b'
DRAW=r'画画|画图|素描|画着|绘画|写字|写作业|写笔记|\b(?:drew|drawing|sketch\w*|writing|wrote)\b'
SCHOOL=r'小学|初中|高中|学校|教室|上学|课间|下课|校园|\b(?:school|classroom|recess|campus)\b'
CLINIC=r'医院|诊所|病房|\b(?:hospital|clinic)\b'
NEGATIVE=NEG+r'不想|别再|没跟|没拍|并没|并不|从不|从来没|从来不|不是|并未|不许|并没有|差点'
MINUTES=r'(?<![零一二三四五六七八九十\d])([一二两三四五六七八九十]|\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*(分钟|minutes?)\s*(?:以?后|过去|过去了|later|passed)'
DIGITS=dict(zip('一二三四五六七八九十',range(1,11)))
DIGITS.update(dict(zip('one two three four five six seven eight nine ten'.split(),range(1,11))))
DIGITS['两']=2

def direct_encounters(plan,dialogue):
    if not dialogue or any(plan.get(k) for k in ('memory','support','trajectory')):
        return
    native=plan.get('language')=='zh'
    marks=plan['speechWords'] if native else plan['words']
    chunks=[m['word'] if native else m['w']+' ' for m in marks]
    raw=''.join(chunks)
    if not re.search(OTHER,raw,re.I) or not re.search(r'我|\b(?:I|me|my)\b',raw,re.I):
        return
    sec=plan['seconds']
    clauses=[]
    offsets={}
    turns=[]
    if native:
        turns=[dict(a=marks[i]['a'],b=min(marks[j-1]['b'],marks[j-1]['a']+.41),role=role)
               for i,j,role in speech_turns(raw) if role in ('lead','guest','off')]
    else:
        for m in re.finditer(r'\b(I|She|He|My friend) (?:said|asked|replied)[,:\s]+["“]?([^"”!?\.]+)',raw,re.I):
            timeline=[w['a'] for w,s in zip(marks,chunks) for _ in s]
            turns.append(dict(a=timeline[m.start(2)],b=min(sec,timeline[m.end(2)-1]+.25),
                              role='lead' if m[1].lower()=='i' else 'guest'))
    # Attribution applies to the action's subject, not its recipient. Carry
    # the last explicit subject across a short, subjectless clause.
    start=0
    who=None
    for i,chunk in enumerate(chunks):
        if i<len(chunks)-1 and not re.search(r'[，。！？：；,.!?:;]',chunk):
            continue
        phrase=''.join(chunks[start:i+1]).strip()
        a=marks[start]['a']
        event=re.search('|'.join([FOLLOW,WAIT,PHOTO,DRAW,OPEN]),phrase,re.I)
        subject=phrase[:event.start()] if event else phrase
        actor=re.search(r'我(?:的)?(?:朋友|同学|同事|队友)|'+OTHER+r'|我|\bI\b',subject,re.I)
        if actor:
            who='lead' if actor[0].lower() in ('我','i') else 'guest'
        if not any(v['a']<=a<v['b'] for v in turns) and not re.search(NEGATIVE,phrase,re.I):
            clauses.append((a,marks[i]['b'],phrase,who))
            offsets[a]=[w['a'] for w,s in zip(marks[start:i+1],chunks[start:i+1]) for _ in s]
        start=i+1

    def match(pattern,lo=0,hi=sec,attributed=False,precise=False):
        for a,b,text,subject in clauses:
            hit=re.search(pattern,text,re.I)
            if hit and (subject or not attributed):
                cue=offsets[a][hit.start()] if precise else a
                if lo<=cue<hi:return (cue,b,text,subject)
    follow=match(FOLLOW,attributed=True)
    wait=match(WAIT,attributed=True)
    door=match(DOOR)
    opened=match(OPEN,precise=True)
    capture=match(PHOTO,attributed=True)
    if not (follow or (door and wait) or capture):
        return
    # A narrator describing their own solo snapshot does not imply a second
    # person in view. Require an identified participant for a reverse angle.
    if capture and not (follow or wait) and not re.search(r'对着|朝着|拍[我她他]|拍下|镜头|\b(?:of |at |photographed )(?:me|her|him|my friend)',raw,re.I):
        capture=None
    if not (follow or (door and wait) or capture):
        return
    school=bool(match(SCHOOL))
    corridor='school corridor' if school else 'hospital' if match(CLINIC) else 'foyer'
    desk='classroom' if school else 'workshop'
    scenes=[]
    def add(kind,at,place,role='lead',**extra):
        scenes.append(dict(kind=kind,at=max(0,at),place=place,actor=role,**extra))
    add('narrate',0,'study',art=bool(match(DRAW)))
    if follow:
        walk=match(r'走|散步|出发|\b(?:walk\w*|went|left)\b',0,follow[0])
        add('follow',max(follow[0]-2,walk[0]) if walk else follow[0],corridor,follow[3],notice=follow[0])
    if door and (follow or wait):
        arrival=door[0]
        if follow and follow[0]==arrival:
            # One clause can describe both the journey and the destination.
            arrival+=min(1.8,(door[1]-arrival)*.54)
        elif follow and follow[0]<arrival:
            arrival=max(follow[0]+.5,arrival-.33)
        elapsed=match(MINUTES,arrival,precise=True)
        minutes=None
        if elapsed:
            num=re.search(MINUTES,elapsed[2],re.I)[1].lower()
            val=int(num) if num.isdecimal() else DIGITS[num]
            if 0<val<60:minutes=val
        add('threshold',arrival,corridor,(wait or follow)[3],delay=elapsed[0] if minutes else None,
            minutes=minutes,opening=opened[0] if opened and opened[0]>arrival else None,
            sign='restroom' if match(r'洗手间|厕所|\b(?:restroom|bathroom)\b') else 'door')
    if capture:
        photographer=capture[3]
        model='guest' if photographer=='lead' else 'lead'
        click=match(r'^(?:咔嚓|咔擦|click|snap)[!。！,. ]*$',max(0,capture[0]-5),min(sec,capture[0]+3))
        # Direction or a countdown may separate lifting a camera from firing it.
        if not click:
            click=match(r'^(?:咔嚓|咔擦|click|snap)[!。！,. ]*$',capture[0],min(sec,capture[0]+8))
        reveal=match(r'抬头|转过头|回头|\b(?:looked up|turned)\b',max(0,capture[0]-4),capture[0])
        lower=max(0,capture[0]-7,door[0] if door else 0)
        drawing=match(DRAW,lower,capture[0])
        location=match(r'教室|书桌|办公桌|图书馆|\b(?:classroom|desk|library)\b',lower,capture[0])
        begin=location or drawing or click or reveal
        if begin and begin[0]<capture[0]:
            add('activity',begin[0],desk,model,art=bool(drawing),look=reveal[0] if reveal else None)
        add('camera',capture[0],desk,photographer)
        result=match(r'原来|才发现|才知道|偷拍|拍下|\b(?:realized|discovered|turns out)\b',capture[0]+.5)
        if result and result[0]-capture[0]>.9 and sec-result[0]>.68:
            add('viewfinder',result[0],desk,model,art=bool(drawing))
    else:
        click=None
    # Return to a narrator when the script explicitly leaves the past.
    back=match(r'多年以后|现在想来|如今回想|回想起来|\b(?:looking back|nowadays)\b',max(s['at'] for s in scenes))
    if back:add('narrate',back[0],'study',art=False)
    scenes=sorted({s['at']:s for s in scenes}.values(),key=lambda s:s['at'])
    for i,s in enumerate(scenes):
        s['end']=scenes[i+1]['at'] if i+1<len(scenes) else sec
    spec=dict(scenes=scenes,turns=turns,click=click and [click[0],click[1]])
    validate_encounters(spec,sec)
    plan['encounter']=spec
    for shot in plan['shots']:
        mid=(shot['at']+shot['end'])/2
        s=next(s for s in scenes if s['at']<=mid<s['end'])
        actor=s['actor']
        camera=s['kind'] in ('camera','viewfinder')
        who=next((v['role'] for v in turns if v['a']<shot['end'] and v['b']>shot['at']),'none')
        subject=photographer if camera else 'none'
        shot.pop('layout',None)
        shot.update(actor=actor,performer=actor,speaker=who,recipient='none',interaction='none',
                    mode='dialogue' if who!='none' else 'narration' if s['kind']=='narrate' else 'memory',
                    setting=s['place'],item='mobile-phone' if camera else '',extra='',kind='none',
                    ownerBefore=subject,ownerAfter=subject,action='speak' if who!='none' else 'show' if camera else 'move' if s['kind']=='follow' else 'react')

def validate_encounters(spec,sec):
    start=0
    for s in spec['scenes']:
        if s['at']!=start or not start<s['end']<=sec:
            raise ValueError('invalid encounter interval')
        start=s['end']
        if (s['kind'] not in {'narrate','follow','threshold','activity','camera','viewfinder'}
            or s['actor'] not in ('lead','guest') or s['place'] not in {'school corridor','classroom','study','foyer','hospital','workshop'}):
            raise ValueError('invalid encounter subject')
        for k in ('notice','delay','opening','look'):
            if s.get(k) is not None and not 0<=s[k]<sec:raise ValueError('invalid cue')
        if s.get('minutes') is not None and not (type(s['minutes']) is int and 0<s['minutes']<60):
            raise ValueError('invalid duration')
    if start!=sec:raise ValueError('incomplete encounter')
    if spec['click'] and not 0<=spec['click'][0]<spec['click'][1]<=sec:
        raise ValueError('shutter')
    for v in spec['turns']:
        if not 0<=v['a']<v['b']<=sec or v['role'] not in ('lead','guest','off'):
            raise ValueError('invalid speech')
