"""Native first-person memories. A wish in a quotation is a non-mutating
insert. Only observed actions can change the real owner, rank or location."""
import re
from .mandarin import clauses, speech_turns, HAN
from .pov import finish_pov, STAGES, IGNORED

KIN={'father':r'爸爸|父亲|老爸|我爸|爸(?!妈)','mother':r'妈妈|母亲|老妈|我妈|妈(?!爸)',
     'mentor':r'老师|教练|师傅|朋友|同学|同事|伙伴'}
PRIZES={'trophy':r'奖杯|奖盃|金杯|银杯','medal':r'奖牌|金牌|银牌|铜牌|勋章','flower':r'鲜花|花束|一束花|一朵花|雏菊'}
ORDER={'一':1,'二':2,'三':3}
RANK=r'第([一二三])|冠军|亚军|季军|金牌|银牌|铜牌'
CARE=r'抱[着住紧了我]|拥抱|搂[着住紧了我]|揽[住入]|拥我|拥入|拥进|扑进'
LEAVE=r'走了|离开|离去|走出|走远|转身就走|出门|去世|过世|不在了'
LOSS=r'墓前|墓碑|坟前|坟墓|墓地|陵园|安葬|公墓'
TIME=r'(?:数|几|多|十|[一二三四五六七八九])年[以之]?后|长大[了后]|如今|成年后|时隔多年'
SKIP=IGNORED+r'不肯|没能|没抱|不抱|没有|没拿|假装|不愿|不想|未曾|并没|不曾|并未|没走|并不|不让|要是|希望|难道'
def rank(s):
    m=re.search(RANK,s)
    if not m:return 0
    return ORDER.get(m[1] or m[0][0],{'冠':1,'亚':2,'季':3,'金':1,'银':2,'铜':3}.get(m[0][0],0))

def direct_reflection(plan,dialogue):
    if not dialogue or not plan.get('thoughts') or plan.get('pov') or any(plan.get(k) for k in STAGES):return
    marks=plan['speechWords']
    text=''.join(w['word'] for w in marks)
    plain=''.join(HAN.findall(text))
    quoted=list(speech_turns(text))
    if any(r not in ('thought','lead','guest') for _,_,r in quoted):return
    def at(i):
        return marks[i]['a'] if i<len(marks) else plan['seconds']
    spans=[(i,j,plain[i:j]) for i,j in clauses(marks) if not any(a<=i<b for a,b,_ in quoted)]
    narration=' '.join(s for _,_,s in spans)
    if not re.search('我',narration) or re.search('手机|自拍|比赛中|运动场|快门|题卡|追赶|写信',narration):return
    present=[k for k,p in PRIZES.items() if re.search(p,narration)]
    if len(present)>1:return
    prize=next(iter(present),'')
    if prize and re.search(r'没[有拿到过]*|从未|不曾|假如|如果',next(s for i,j,s in spans if re.search(PRIZES[prize],s))):return
    # Only route small, in-person recollections. Don't convert a quotation
    # or a reported wish for an award into an award on the physical set.
    seen=[]
    person=None
    changes=[]
    facts=[]
    def add(i,kind,who=None,**kw):
        facts.append(dict(at=at(i),kind=kind,who=who,**kw))
    for i,j,s in spans:
        if re.search(SKIP,s):continue
        who=next((k for k,p in KIN.items() if re.search(p,s)),None)
        if who:
            person=who
            if person not in seen:seen.append(person)
            changes.append((i,person))
        if re.search(TIME,s):add(i,'later')
        if re.search(LOSS,s):
            add(i,'memorial',person)
            if m:=re.search('放|搁|摆|献|留下|送上',s):add(i+m.start(),'place',person)
            continue
        if m:=re.search(LEAVE,s):
            if not person or ('我' in s[:m.start()] and not who):return
            add(i,'depart',person,cue=at(i+m.start()))
            continue
        if who:add(i,'meet',person)
        if m:=re.search('蹲|弯下腰|跪下|俯下身',s):
            if person:add(i+m.start(),'kneel',person)
        if m:=re.search(CARE,s):
            if person and '抱怨' not in s and not re.search('抱着(?:奖|花|书)',s):add(i+m.start(),'hug',person)
        if m:=re.search('低[下着了]?头|垂下头|低下[了]?头|垂下眼',s):add(i+m.start(),'lower')
        if re.search('跑|冲进|奔|赶回',s):add(i,'arrive')
        if rank(s) and re.search('拿|获得|得了|赢|夺|捧|成为|考|赢得|我是',s):add(i,'win',rank=rank(s))
    if not seen or len(seen)>2 or not (prize or any(e['kind']=='hug' for e in facts)):return
    if not any(e['kind'] in ('depart','kneel','hug','lower','memorial','win') for e in facts):return
    def find(kind,who=None):
        return next((e for e in facts if e['kind']==kind and (not who or who==e['who'])),None)
    shrine=find('memorial')
    if shrine and not shrine['who']:return
    if len([e for e in facts if e['kind']=='memorial'])>1:return
    def speaker(i):
        return next((p for k,p in reversed(changes) if k<i),None)
    turns=[]
    wishes=[]
    initial=0
    for i,j,role in quoted:
        s=plain[i:j]
        b=min(marks[j-1]['b'],at(j-1)+.42)
        who=speaker(i)
        if role=='thought':
            # Keep hypothetical actions in a separate, reversible layer.
            if re.search('如果|要是|假如|多想|真希望|希望|会不会|能不能|但愿',s) and not re.search('不要|别再|不想',s):
                a=at(i)
                if who and re.search(CARE,s):
                    wishes.append(dict(a=a,b=b,who=who,hug=True,rank=rank(s)))
            continue
        if role=='guest' and not who:return
        if role=='guest' and re.search('才|只有|只是|怎么|这次|拿了|得了',s) and not initial:initial=rank(s)
        turns.append(dict(a=at(i),b=b,role=role,person=who if role=='guest' else 'lead',line=s,
                          warm=bool(re.search('棒|好|骄傲|辛苦|爱你|没事|恭喜|开心|优秀|不错',s))))
    if not initial and prize=='medal':initial=rank(next(s for i,j,s in spans if re.search(PRIZES['medal'],s)))
    # A time jump may imply maturity only when childhood was established.
    child=bool(re.search('小时候|儿时|小时的我|小的时候|年幼|小学|童年',narration))
    memorial=shrine and shrine['at']
    loss=None
    if shrine:
        loss=next((e['at'] for e in facts if e['kind']=='depart' and e['who']==shrine['who'] and e['at']<memorial),memorial)
    beats=[]
    def cut(a,view,who=None):
        if 0<=a<plan['seconds']-.12:beats.append(dict(at=a,view=view,who=who,round=-1))
    cut(0,'arrival')
    for e in facts:
        a,k,p=e['at'],e['kind'],e['who']
        if k=='meet':cut(a,'together',p)
        if k=='lower':cut(a,'reaction')
        if k=='hug':cut(a+.46,'embrace',p)
        if k=='depart' and a!=loss:cut(a,'exit',p)
        if k=='later':cut(a,'award' if any(v['kind']=='win' and v['at']>=a for v in facts) else 'reaction')
        if k=='win' and a>.5:cut(a+.45,'prize')
        if k=='memorial' and find('place'):cut(a,'offering',p)
    for v in turns:
        if v['role']=='guest' and not any(e['kind']=='hug' and e['who']==v['person'] and e['at']<=v['a'] for e in facts):
            cut(v['a']-.41,'address',v['person'])
    for w in wishes:
        if w['b']-w['a']>.96:
            cut(w['a']+.28,'dream',w['who'])
            cut(w['b']-.05,'reaction')
    if shrine:
        cut(loss,'memorial',shrine['who'])
        if find('place') and memorial>loss+.42:cut(memorial,'offering',shrine['who'])
        last=next((v['a'] for v in plan['thoughts'] if v['a']>memorial),None)
        if last:
            cut(last-.39,'farewell',shrine['who'])
            if plan['seconds']-last>2.95:cut(last+1.62,'keep',shrine['who'])
    if not facts:return
    # Combine adjacent cues that describe the very same movement.
    shots=[]
    for b in sorted(beats,key=lambda b:b['at']):
        if shots and b['at']-shots[-1]['at']<.34:b['at']=shots.pop()['at']
        if shots and b['view']==shots[-1]['view'] and b['who']==shots[-1]['who']:continue
        view=b['view']
        b['subject']='guest' if view in ('address','embrace') else 'lead'
        b['prop']=prize
        b['owner']='none' if not prize or view in ('keep','farewell') else 'lead'
        shots.append(b)
    if len(shots)>28:return
    plan['pov']=dict(mode='reflection',place='family room',presenter='guest',viewer='lead',
        events=facts,turns=turns,wishes=wishes,people=seen,child=child,prop=prize,rank=initial,loss=loss)
    finish_pov(plan,shots,quoted)
    for s,b in zip(plan['shots'],shots):
        s['person']=b['who']
        if b['view']=='offering':s['ownerAfter']='none'
        if b['view']=='dream':s['mode']='imagination'
    resolved={'trophy':{'trophy','cup'},'flower':{'flower','flowers'},'medal':{'medal'}}.get(prize,set())
    if shrine:resolved.update(('grave','tomb','tombstone','gravestone'))
    plan['warnings']=[w for w in plan['warnings'] if not (w['code'] in ('unresolved_object','missing_prop') and w['term'] in resolved)]
