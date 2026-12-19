"""First-person work memories. Extract explicit events from the original narration.
The same wearable belongs to the narrator across cuts, even during another voice.
"""
import re
from .mandarin import speech_turns

PLACES={
    'pizzeria':r'披[萨莎]店|比萨店|\bpizzeria\b|\bpizza (?:shop|place|restaurant|parlo[u]?r)\b',
    'bakery':r'烘焙店|面包店|蛋糕店|\bbakery\b',
    'supermarket':r'便利店|超市|\bsupermarket\b|\bgrocery store\b',
    'hospital':r'医院|诊所|\bhospital\b|\bclinic\b',
    'factory':r'工厂|车间|\bfactory\b',
    'cafe':r'咖啡店|咖啡馆|\bcaf[eé]\b|\bcoffee shop\b',
    'library':r'图书馆|书店|\blibrary\b|\bbookstore\b',
    'workshop':r'公司|办公室|\boffice\b',
}
PAST=r'上班第一天|入职|第一天|第一份|头一天|刚上班|刚开始|刚到|当年|那年|记得|那时候|那时|\b(?:first (?:shift|job|day)|back then|years ago|remember)\b'
PRESENT=r'直?到今天|直到现在|如今|现在|多年后|后来离职|\b(?:nowadays|today|these days|even now|now)\b'
ROLE=r'我|咱|\b(?:i|my|me)\b'
BADGE=r'胸牌|名牌|工牌|姓名牌|工作证|\b(?:name\s*tag|(?:name |id )?badge)\b'
UNIFORM=r'围裙|工装|制服|工作服|白大褂|\b(?:apron|uniform|smock|overalls|scrubs)\b'
HAT=r'帽子|工作帽|厨师帽|\b(?:cap|hat)\b'
NEG=r'没有|从没|从未|没去|没穿|不要|不曾|假如|如果|并非|不是|\b(?:if|not|no|never|without|would)\b|n[’\x27]t\b'
GOODS={
    'pizza':r'披萨|比萨|披莎|\bpizzas?\b',
    'bread':r'面包|\bbread\b|\bloaf\b',
    'coffee':r'咖啡|\bcoffee\b',
    'book':r'书本|图书|本书|\bbooks?\b'
}

def direct_memory(plan,dialogue=True):
    if plan.get('support') or plan.get('trajectory'):
        return
    zh=plan.get('language')=='zh'
    marks=plan['speechWords'] if zh else plan['words']
    chunks=[m['word'] if zh else m['w']+' ' for m in marks]
    source=''.join(chunks)
    times=[m['a'] for m,s in zip(marks,chunks) for _ in s]
    end=plan['seconds']
    def find(pattern,lo=0,hi=len(source)):
        for hit in re.compile(pattern,re.I).finditer(source,lo,hi):
            prefix=re.split(r'[，。！？；,.!?;]',source[:hit.start()])[-1]
            if not re.search(NEG,prefix,re.I):
                return hit
    flash=find(PAST)
    place=next((k for k,v in PLACES.items() if find(v)),None)
    if not flash or not place or not find(ROLE):
        return
    back=find(PRESENT,flash.end())
    finish=back.start() if back else len(source)
    first=times[flash.start()]
    now=times[finish] if back else end
    badge=find(BADGE,flash.start(),finish)
    coat=find(UNIFORM,flash.start(),finish)
    if (not badge and not coat) or now-first<2 or not find(PLACES[place],0,finish):
        return
    hat=find(HAT,flash.start(),finish)
    def at(hit):
        return times[hit.start()] if hit else None
    def inside(pattern):
        return at(find(pattern,flash.start(),finish))
    label=''
    if badge:
        after=source[badge.end():finish]
        name=re.match(r'(?:上面?|里)?(?:的名字)?(?:写着|写的是|印着|印的是|是|叫)[“「]?([一-鿿]{2,4})(?=[，。？！、；“”」\s]|$)',after)
        if not zh:
            name=re.match(r'\s+(?:read|said|says|showed)\s+["“]?([A-Za-z]{2,12})\b',after,re.I)
        if name:
            label=name[1]
    # Only illustrate an actual work action in the memory. A mention in a
    # location, in an instruction or in a customer's speech is not ownership.
    turns=[]
    if zh:
        for i,j,role in speech_turns(source):
            if role!='narrator':
                turn=dict(role=role,a=marks[i]['a'],b=min(marks[j-1]['b'],marks[j-1]['a']+.42))
                if label:
                    pos=''.join(re.search('[一-鿿]',x)[0] for x in chunks[i:j]).find(label)
                    if pos>=0:
                        turn['address']=marks[i+pos]['a']
                turns.append(turn)
    else:
        for m in re.finditer(r'\b(I|we|he|she|(?:the |my )?(?:boss|manager|colleague|customer)) (said|asked|answered|replied|called|shouted)\b[,: ]*["“]?([^"”!?\.]+)',source,re.I):
            i=times[m.start(3)]
            turns.append(dict(role='lead' if m[1].lower() in ('i','we') else 'guest',a=i,b=min(end,times[m.end(3)-1]+.26)))
    task=None
    prop=''
    for key,noun in GOODS.items():
        action=find(r'(?:我(?:又|开始|继续|忙着)?(?:烤|做|端|递|捧|拿|冲|整理)|\bI (?:made|baked|held|served|carried|sorted|brewed|prepared|brought) (?:a |the |my )?)(?:了|着|好|出|一杯|一盘|一本|一份|个){0,3}(?:'+noun+')',flash.start(),finish)
        if action and not any(v['a']<=at(action)<v['b'] and v['role']!='lead' for v in turns):
            task=at(action)
            prop=key
            break
    meet=inside(r'我(?:赶紧)?(?:说|问|告诉|对)|老板|店长|主管|经理|同事|师傅|老师|顾客|\b(?:boss|manager|colleague|customer)\b')
    nod=inside(r'点(?:了点|点|了)?头|\bnod(?:s|ded|ding)?\b')
    if meet is None or not dialogue or not find(r'老板|店长|主管|经理|同事|师傅|老师|顾客|\b(?:boss|manager|colleague|customer)\b',flash.start(),finish):
        meet=nod=None
    exit_place='shopping street' if back and find(r'街上|街边|路上|街头|街道|大街|\b(?:street|sidewalk)\b',finish) else 'lounge'
    turn=at(find(r'回头|转身|转过头|\bturn(?:ed)? (?:around|back|my head)\b',finish))
    call=next((v['a'] for v in turns if v['role']=='off' and v['a']>=now),None)
    m=dict(start=first,now=now,place=place,outside=exit_place,hat=at(hat),uniform=at(coat),
           badge=at(badge),label=label,look=inside(r'低头|往下看|\blook(?:ed)? down\b'),
           meeting=meet,nod=nod,turns=turns,task=task,prop=prop,turn=turn,call=call,
           walk=at(find(r'走|散步|\bwalk\w*\b',finish)),surprise=at(find(r'丢|忘|错|糟糕|\b(?:lost|wrong|forgot)\b',0,flash.start())))
    validate_memory(m,end)
    plan['memory']=m
    for s in plan['shots']:
        mid=(s['at']+s['end'])/2
        memory=first<=mid<now
        who=next((v['role'] for v in turns if v['a']<s['end'] and v['b']>s['at']),'none')
        acting=memory and task is not None and mid>=task
        holder='lead' if acting else 'none'
        s.pop('layout',None)
        s.update(actor='lead',performer='lead',speaker=who if who in ('lead','guest') else 'none',
                 recipient='none',interaction='none',mode='memory' if memory else 'narration',
                 ownerBefore=holder,ownerAfter=holder,item=prop if acting else '',extra='',
                 action='show' if acting else 'speak' if who!='none' else 'react',
                 binding='gesture',kind='none',setting=place if memory else exit_place)
    resolved={prop} if prop else set()
    if hat:resolved.update(('hat','cap'))
    if coat:resolved.update(('apron','uniform','smock'))
    if badge:resolved.update(('badge','tag'))
    plan['warnings'][:]=[w for w in plan['warnings'] if not (
        w['code'] in ('unresolved_object','approximate_gesture') and w.get('term') in resolved)]

def validate_memory(m,end):
    if m['place'] not in PLACES or m['outside'] not in ('shopping street','lounge') or m['prop'] not in ('',*GOODS):
        raise ValueError('memory asset')
    if not re.fullmatch(r'(?:[一-鿿]{2,4}|[A-Za-z]{2,12})?',m['label']):
        raise ValueError('badge')
    a,b=m['start'],m['now']
    if not 0<=a<b<=end:
        raise ValueError('memory interval')
    for k in ('hat','uniform','badge','look','meeting','nod','task','call','turn','walk','surprise'):
        v=m[k]
        if v is None:continue
        lo,hi=(b,end) if k in ('call','turn','walk') else (0,a) if k=='surprise' else (a,b)
        if type(v) not in (int,float) or not lo<=v<hi:
            raise ValueError('memory timing')
    for line in m['turns']:
        if not 0<=line['a']<line['b']<=end or line['role'] not in ('guest','lead','off'):
            raise ValueError('speaker')
        if 'address' in line and not line['a']<=line['address']<line['b']:
            raise ValueError('address timing')
