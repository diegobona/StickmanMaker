"""A private reaction, an audible reply, and optionally a social correction.
All cue times are local to words or turn boundaries. No translated staging hints.
"""
import re
from .mandarin import clauses, speech_turns, HAN
from .pov import STAGES, finish_pov

PROPS={'crisps':r'薯片|玉米片','cookies':r'饼干|曲奇','book':r'小说|漫画书|书本|那本书|这本书',
       'drink':r'可乐|汽水|苏打水'}
BAD=r'糟|惨|讨厌|不想|完了|不要|害怕|救命|好烦|好累|不喜欢|难吃|不行|受不了|不好|尴尬|生气'
GOOD=r'太好|好棒|真好|喜欢|开心|最爱|真香|好耶|太爽|终于|没人打扰|太幸福|妙啊|赚了|太美|太开心|好极|好吃|好喝|好看|太赞'
def affect(line):
    return 'worried' if re.search(BAD,line) else 'smile' if re.search(GOOD,line) else 'neutral'

def direct_aside(plan,dialogue):
    if not dialogue or plan.get('language')!='zh' or plan.get('pov') or any(plan.get(k) for k in STAGES):return
    inner=plan.get('thoughts',[])
    if len(inner)!=1:return
    marks=plan['speechWords']
    end=plan['seconds']
    raw=''.join(w['word'] for w in marks)
    text=''.join(HAN.findall(raw))
    def at(i):return marks[i]['a'] if i<len(marks) else end
    quotes=list(speech_turns(raw))
    roles=[r for _,_,r in quotes]
    if not re.fullmatch('G{1,5}TL(GL)?',''.join({'guest':'G','lead':'L','thought':'T'}.get(r,'?') for r in roles)):return
    pivot=roles.index('thought')
    thought=inner[0]
    # Another person's thoughts must never be assigned to the viewer.
    spans=[(i,j,text[i:j]) for i,j in clauses(marks) if not any(a<=i<b for a,b,r in quotes)]
    narration=' '.join(s for i,j,s in spans)
    if re.search(r'他心|她心|他暗|她暗|他们|她们|电话|手机|梦见|想象|回忆|视频|忘了|转述|广播',narration):return
    if not re.search('我',narration):return
    def prefix(n):
        return text[quotes[n-1][1] if n else 0:quotes[n][0]]
    if not re.search('我',prefix(pivot)) or not re.search('我',prefix(pivot+1)):return
    correction=len(roles)>pivot+2
    if correction and not re.search('改口|改成|补充|赶紧|连忙|急忙|慌忙|解释|装作|假装|换了个说法',prefix(-1)):return
    if re.search('他|先生',narration) and re.search('她|女士',narration):return
    def event(pattern):
        for i,j,s in spans:
            m=re.search(pattern,s)
            if m and not re.search('没有|不会|没|不想|准备|打算|如果|想要|假如|别|不要|差点|不许',s[:m.start()]):return at(i+m.start())
    gate=event('锁上|上锁|锁住|关上|合上|关紧|锁死')
    if gate is not None and (not re.search('铁门|牢门|卷帘门|栅栏门',narration) or gate>=thought['a']):return
    if event('打开|开门|解锁|逃走|跑出|进门|递给|拿起|拿走|撕开|吃掉|喝完|接过|带走') is not None:return
    pull=event('(?:抓住|拉住|拽住|扯住)我')
    shake=event('吓|哆嗦|发抖|发颤|打颤')
    point=event('指着|指向|指了指')
    lock=event('咔哒|咔嚓|哐当')
    if gate is not None and lock is not None and abs(lock-gate)<1.5:gate=lock
    tense=gate is not None or bool(re.search('绑架|赎金|关押|威胁|恐吓',text[:thought['i']]))
    location='service passage' if tense else 'school corridor' if re.search('教室|学校|同学|同桌',narration) else 'family room'
    if re.search('诊所|医院|公司|公园|飞机|海边|街上|超市|餐厅|办公室|车站',narration):return
    # A fact can be established by a visible object or a demonstrative. Never
    # materialize a wish, a hypothetical snack or a negative mention.
    objects=[]
    for i,j in clauses(marks):
        s=text[i:j]
        if i>=thought['i']:continue
        if any(a<=i<b for a,b,_ in quotes) and not re.search('这|那|这里|眼前|身边|桌上|墙角',s):continue
        if re.search('没有|没带|想吃|如果|要是|想买|带来|别|找不到|不见|打算|希望|假如|想要|不要|不是|还没',s):continue
        for k,pattern in PROPS.items():
            m=re.search(pattern,s)
            if m:objects.append((k,at(i+m.start())))
    if len({k for k,_ in objects})>1:return
    item,reveal=objects[0] if objects else ('',None)
    emotion=affect(text[thought['i']:thought['j']])
    if emotion=='neutral' and not correction:return
    turns=[]
    for n,(a,b,r) in enumerate(quotes):
        if r=='thought':continue
        line=text[a:b]
        slip='脱口|说漏|忍不住|不小心|顺口'
        mood=affect(line)
        if n<pivot and tense:mood='focused'
        if n==pivot+1 and re.search(slip,prefix(n)):mood=emotion
        elif n==pivot+1 and re.search('笑着|微笑',prefix(n)):mood='smile'
        if n>pivot+1 and r=='guest':mood='stunned'
        turns.append(dict(role=r,person=r,a=at(a),b=min(at(b-1)+.42,marks[b-1]['b']),line=line,mood=mood))
    reply=turns[pivot]
    day=re.search(r'(?:周|星期|礼拜)([一二三四五六日天])',reply['line'])
    if day:
        reply['weekday']=dict(at=at(quotes[pivot+1][0]+day.start()),label='周'+day[1].replace('天','日'),
                              night=bool(re.search('晚|夜',reply['line'])))
    if thought['b']-thought['a']<.5 or reply['a']-thought['b']>4:return
    if any(a is not None and a>=thought['a'] for a in (pull,shake,point)):return
    amount=None
    for a,b,r in quotes[:pivot]:
        match=re.search(r'(?:赎金|罚款|赔偿|价格|定价|悬赏)(?:是|要|高达|为)?([一二三四五六七八九十百千万亿零两]{1,7})(元|块)?',text[a:b])
        if match:
            amount=dict(at=at(a+match.start(1)),label=match[1]+(match[2] or ''))
            break
    cuts=[]
    def cut(a,view,subject='lead',priority=1):
        if a<=end-.32:cuts.append(dict(at=max(0,a),view=view,subject=subject,priority=priority,round=-1,prop='',owner='none'))
    cut(0,'pair')
    for n,v in enumerate(turns):
        a,b=v['a'],v['b']
        if n<pivot:
            if n or a>1.1:cut(a-.34,'insist' if tense else 'ask','guest')
            if b-a>2.6:cut(a+(b-a)*.57,'listen')
        elif n==pivot:cut(max(thought['b'],a-.47),'reply','lead',3)
        elif v['role']=='guest':cut(max(reply['b'],a-.98),'doubleTake','guest',3)
        else:
            cut(max(turns[n-1]['b'],a-1.24),'recover','lead',3)
            if end-a>1.48:cut(a-.06,'coverUp','lead',2)
    if shake is not None:cut(shake-.24,'flinch','lead',2)
    if gate is not None:
        cut(gate-.65,'barrier','lead',3)
        cut(gate+.48,'bolt','lead',2)
    if point is not None:cut(point-.24,'indicate','guest',3)
    if reveal is not None and reveal<thought['a']-.32:cut(reveal-.42,'detail','lead',3)
    cut(max(turns[pivot-1]['b'],thought['a']-.94),'notice','lead',2)
    cut(thought['a'],'private','lead',4)
    if emotion!='neutral' and thought['b']-thought['a']>1.8:cut(thought['a']+.87,'wish','lead',2)
    shots=[]
    for v in sorted(cuts,key=lambda v:v['at']):
        if shots and v['at']-shots[-1]['at']<.43:
            if v['priority']<shots[-1]['priority']:continue
            v['at']=shots.pop()['at']
        if shots and shots[-1]['view']==v['view']:continue
        if v['view'] in ('detail','wish'):v['prop']=item
        shots.append(v)
    if not any(v['view']=='private' for v in shots):return
    if correction and not {'doubleTake','recover'}.issubset({v['view'] for v in shots}):return
    d=dict(mode='aside',place=location,presenter='guest',viewer='lead',turns=turns,events=[],
           gate=gate,point=point,pull=pull,shake=shake,prop=item,reveal=reveal,amount=amount,
           correction=correction,reply=reply['a'],emotion=emotion,tense=tense)
    plan['pov']=d
    finish_pov(plan,shots,quotes)
    # Keep a structural particle with the word it modifies. Respect both
    # quotation boundaries and the eleven-character caption width.
    for first,second in zip(plan['captions'],plan['captions'][1:]):
        j=second['i']
        if (text[j:j+1] in ('的','得','地') and j-first['i']<11 and second['j']-j>=4 and
                HAN.fullmatch(marks[j-1]['word']) and HAN.fullmatch(marks[j]['word']) and
                any(a<j<b-1 for a,b,_ in quotes)):
            first.update(j=j+1,b=at(j+1),text=first['text']+marks[j]['word'])
            second.update(i=j+1,a=at(j+1),text=second['text'][1:])
    for s in plan['shots']:
        if s['camera'] in ('private','wish'):
            s['mode']='thought'
    # Remove only the legacy warnings covered by a drawn action or insert.
    solved=set()
    if item:solved.update({'crisps':{'chip','chips','crisps','bag','snack','snacks','potato'},
                           'book':{'book','novel'},'cookies':{'biscuit','cookies','cookie'},'drink':{'soda','cola'}}[item])
    if gate is not None:solved.update(('door','lock','gate'))
    views={s['camera'] for s in plan['shots']}
    gestures=set()
    if correction and 'recover' in views:gestures.add('correct')
    if gate is not None and {'barrier','bolt'}<=views:gestures.add('lock')
    plan['warnings']=[w for w in plan['warnings'] if not (
        w['code']=='approximate_gesture' and w['term'] in gestures or
        w['code'] in ('unresolved_object','missing_prop') and w['term'] in solved)]

