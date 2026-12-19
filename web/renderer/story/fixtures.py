"""Mounted objects keep one identity through removal, handoff and relocation.
Extract only narrated changes. Speech can name an object without moving it.
"""
import re
from .mandarin import HAN, clauses, speech_turns
from .memory import NEG

OBJECTS={'exit':r'出口(?:标志|标识|指示)?牌|出口标志|安全出口灯',
         'menu':r'菜单牌|价目表|黑板菜单|菜单板',
         'clock':r'挂钟|壁钟|墙上的钟',
         'frame':r'相框|画框|风景画|油画|挂画|装饰画'}
MOUNT=r'门上|门头|门框|墙上|墙壁|墙头|墙面|挂着'
TAKE=r'摘下|摘走|取下|取走|拿下|拆下|卸下|摘了下来|取了下来|从墙上拿走'
GIVE=r'递给|交给|递过|塞给|送给|交到|递到'
GROUP=r'满(?:屋|墙|地|架)|一整[屋墙排]|到处都|堆满|堆成|成堆|摆满|全是|挂满'
OTHER=r'他(?!们)|她(?!们)|朋友|同事|服务员|店员|店主|老板|老师|顾客|经理|姐姐|哥哥|妹妹|弟弟'
NEGATED=NEG+r'没[有能]?把|没[摘拆卸取拿递撞收]|不肯|拒绝|差点|打算|假设|想象|并未|从不|别把|不许|不会|不想'
ALIAS=r'牌子|那块牌|这块牌|这幅画|那幅画|那座钟|它'
ROOMS=[('bistro',r'餐厅|饭店|餐馆|西餐厅|咖啡厅|咖啡馆'),('workshop',r'画室|办公室|店里|商店'),('classroom',r'教室|学校'),('storeroom',r'仓库|库房|储藏室|储物间'),('lounge',r'客厅|回家|家里')]
def other(role):
    return 'lead' if role=='guest' else 'guest'

def direct_fixtures(plan,dialogue):
    if plan.get('language')!='zh' or any(plan.get(k) for k in ('memory','encounter','trajectory','support','conversation')):
        return
    marks=plan['speechWords']
    text=''.join(m['word'] for m in marks)
    glyphs=''.join(HAN.findall(text))
    def at(i):
        return marks[i]['a']
    quotes=list(speech_turns(text))
    turns=[dict(a=at(i),b=min(marks[j-1]['b'],at(j-1)+.38),role=r)
           for i,j,r in quotes if r in ('lead','guest')]
    events={}
    mounted=None
    places=[]
    actor=None
    person=None
    named=set()
    saw_request=False
    for i,j in clauses(marks):
        if i and re.search(r'[。！？；]',marks[i-1]['word']):
            actor=None
        s=glyphs[i:j]
        if re.search(NEGATED,s):
            continue
        quoted=any(a<=i<b for a,b,_ in quotes)
        obj=next((k for k,p in OBJECTS.items() if re.search(p,s)),None)
        def cue(pattern):
            match=re.search(pattern,s)
            return at(i+match.start()) if match else None
        if obj and (not quoted or re.search(MOUNT,s)):
            if not mounted:
                mounted=obj
                events['notice']=at(i)
            named.add(obj)
        if re.search(MOUNT,s):
            events.setdefault('mount',at(i))
        if quoted:
            saw_request|=bool(re.search('买|卖|多少钱|开价',s))
            continue
        for key,pattern in ROOMS:
            if re.search(pattern,s) and (not places or places[-1]['key']!=key):
                # The first explicitly named room may be the destination.
                if not places and 'detach' in events and re.search('回到|来到|走进|进入|赶到',s):
                    places.append(dict(key='workshop' if key=='lounge' else 'lounge',at=0))
                places.append(dict(key=key,at=at(i) if places else 0))
                break
        if re.search(OTHER,s):
            person=person or 'guest'
        who=re.search(r'^(?:后来|接着|然后|只见|我的|这时)?(我(?!们)|'+OTHER+')',s)
        if who: actor='lead' if who[1]=='我' else 'guest'
        if re.search('服务员|店员|老板|店主',s):
            events.setdefault('staff',actor if who and who[1]!='我' else 'guest')
        if cue('叫住|招手|招呼|走来|过来') is not None:
            events.setdefault('call',at(i))
        if re.search(r'钞票|现金|钱袋|纸币|纸钞|一叠钱|一沓钱',s) and re.search('拿|举|掏|付|给|交|亮出|放在',s):
            events.setdefault('cash',dict(a=at(i),actor=actor or 'lead'))
            continue
        what=obj or (mounted if re.search(ALIAS,s) else None)
        take=cue(TAKE)
        bare_take=re.search('(?:'+TAKE+')$',s) and re.search(MOUNT,s)
        if take is not None and mounted and (what==mounted or not what and bare_take):
            events.setdefault('detach',dict(a=take,actor=actor or 'lead'))
        give=cue(GIVE)
        if give is not None and 'detach' in events and (not obj or obj==mounted) and not re.search('账单|盘子|蜡烛|杯子|钥匙|收据|零钱',s):
            source=events['detach']['actor']
            if actor and actor!=source:continue
            dest='lead' if re.search(r'(?:给|到|过来)了?我',s) else other(source)
            if dest!=source:
                events.setdefault('transfer',dict(a=give,b=max(at(j-1),give+.36),actor=source,to=dest))
                person='guest'
        if 'detach' in events and re.search('走出|出门|离开|走向|转身|回去|往外|抱着|带着',s):
            events.setdefault('carry',at(i))
        collision=cue('撞翻|打翻|碰倒|撞倒|碰翻|推倒|绊倒|扫落')
        if collision is not None:
            kind=next((k for k,expr in [('candle','蜡烛|烛台'),('cup','杯子|水杯|酒杯'),('vase','花瓶|花盆')] if re.search(expr,s)),None)
            if kind:events.setdefault('impact',dict(kind=kind,a=collision))
        for key,pattern in [('fire','起火|着火|烧了起来|燃起|火势|火焰'),('alert','大喊|喊道|惊叫|叫道|惊呼'),
                            ('switch','按下开关|打开开关|按了开关|打开灯|开灯|拉下开关'),('light','灯.{0,2}亮|亮起了灯'),
                            ('sigh','叹气|叹了|叹口气|傻眼|愣住')]:
            value=cue(pattern)
            if value is not None:events.setdefault(key,value)
        if obj and obj==mounted and re.search(GROUP,s):
            events.setdefault('many',at(i))
    if not mounted or len(named)>1 or 'detach' not in events:
        return
    if person and not dialogue:return
    if not places:places=[dict(key='lounge',at=0)]
    # A purchase request without a narrated removal cannot trigger this path.
    if 'mount' not in events and 'transfer' not in events and 'many' not in events and not saw_request:
        return
    if len(places)>2 or len(places)==2 and places[1]['at']<=events['detach']['a']:return
    if any(k in events and (events[k]['a'] if k=='impact' else events[k])<events['detach']['a']
           for k in ('impact','fire')):return
    if 'many' in events and events['many']<=events['detach']['a']:return
    hand=events.get('transfer')
    holder=hand['to'] if hand else events['detach']['actor']
    if 'carry' in events and hand and events['carry']<hand['b']:
        events['carry']=hand['b']+.08
    spec=dict(kind=mounted,rooms=places,turns=turns,holder=holder,duo=bool(person),
              door=bool(re.search('门上|门框|门头|出门',glyphs) or mounted=='exit'),**events)
    plan['fixtures']=spec
    # Do not print a reveal one subtitle early. The narrator's introductory
    # words can be shorter than the usual minimum length for a caption.
    starts={v['a'] for v in turns}
    if 'many' in events:starts.add(events['many'])
    updated=[]
    for cap in plan['captions']:
        indexes=[cap['i']]+[i for i in range(cap['i']+1,cap['j']) if at(i) in starts]+[cap['j']]
        for i,j in zip(indexes,indexes[1:]):
            updated.append(dict(i=i,j=j,a=cap['a'] if i==cap['i'] else at(i),
                                b=cap['b'] if j==cap['j'] else at(j),
                                text=''.join(m['word'] for m in marks[i:j])))
    plan['captions']=updated
    def owner(t):
        if t<events['detach']['a']:return 'none'
        return holder if not hand or t>=hand['b'] else hand['actor']
    for shot in plan['shots']:
        start,end=shot['at'],shot['end']
        current=(start+end)/2
        speaker=next((v['role'] for v in turns if start<v['b'] and end>v['a']),'none')
        room=next(v['key'] for v in reversed(places) if v['at']<=current)
        role=speaker if speaker!='none' else owner(current)
        if role=='none':role='lead'
        transfer=hand and start<=hand['b']<end
        if transfer:role=hand['actor']
        shot.pop('layout',None)
        shot.update(actor=role,performer=role,speaker=speaker,recipient=hand['to'] if transfer else 'none',
                    mode='dialogue' if speaker!='none' else 'narration',setting=room,kind='none',item=mounted,
                    extra='',ownerBefore=owner(start),ownerAfter=owner(end),interaction='pass' if transfer else 'none',
                    action='speak' if speaker!='none' else 'reach' if transfer else 'show')
    # The generic detector only knows library sprites. Clear just those
    # warnings for which this timeline now supplies the corresponding artwork.
    solved={'exit':{'sign','signs','exit'},'menu':{'menu','board'},'clock':{'clock'},'frame':{'painting','frame','picture'}}[mounted]
    if 'cash' in events:solved.update(('stack','banknote','banknotes','cash','bill','money'))
    if 'impact' in events:solved.add(events['impact']['kind'])
    plan['warnings']=[w for w in plan['warnings'] if not(w['code'] in ('unresolved_object','missing_prop') and w['term'] in solved)]
