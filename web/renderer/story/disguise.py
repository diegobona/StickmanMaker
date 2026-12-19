"""Track a disguised performer separately from a second, living subject.
Events are keyed to the spoken language, independent of translation and cuts.
"""
import re
from .fixtures import OTHER, NEGATED, ROOMS, other
from .mandarin import HAN, clauses, speech_turns

PLACES = [('crystal cavern', r'矿洞|矿井|矿坑|山洞|洞穴'),
          ('lake shore', r'湖面|湖上|湖心|湖边|河面|河上|河边|池塘'),
          ('forest clearing', r'树林|森林|林间|林子|林中')] + ROOMS
SPECIES = {'cyclops': '独眼怪|独眼兽|单眼怪', 'rabbit': '兔子|小兔|白兔',
           'bear': '小熊|棕熊|大熊|黑熊', 'fox': '狐狸|小狐|红狐'}
WEAR = r'戴[上着好]|套上|扮成|装扮成|假扮'
LIFT = r'摘下|摘掉|取下|拿下|掀开|掀起|脱掉|脱下|摘了下来|取了下来'
MASK = r'头套|面具|玩偶头|布偶头'
APPEAR = r'冒(?:了)?出|钻(?:了)?出|探出|露出|蹦(?:了)?出|冲(?:了)?出|突然出现|现身|跳(?:了)?出'
NEG = NEGATED + r'没戴|没取|没脱|没拿|不戴|不摘|想要|想把|准备|计划|能不能|并没有|不打算|别摘|别戴|别取|想摘|假设|没敢'
SUBJECT = re.compile(r'^(?:于是|然后|这时|后来|接着|突然|转眼|我的|只见)?(我(?!们)|'+OTHER+')')
ACTIONS = {'sit':r'坐(?:在|到|倒在)地|跌坐|摔坐|一屁股坐', 'fear':r'吓得|吓了|吓到|吓坏',
           'point':r'指着|指向|伸手指', 'look':r'回头|转过头|扭头|转身看',
           'jump':r'跳(?:了)?下|跃(?:了)?下|蹦(?:了)?下', 'blink':r'眨(?:了)?(?:眨)?眼',
           'mine':r'挖矿|挖宝石|敲矿|采矿|凿石', 'fish':r'钓鱼|垂钓|甩竿|抛竿',
           'paddle':r'挥(?:动|起)?(?:了)?(?:手里|手中)?的?(?:船)?桨|抡起(?:船)?桨',
           'sink':r'拍回|拍进|打进|打回|沉入|沉进|掉进|跌进|落回|扑通一声'}
SFX = re.compile(r'砰|嘭|啪|轰|嘣')

def direct_disguise(plan, dialogue):
    if plan.get('language')!='zh' or any(plan.get(k) for k in
            ('memory','encounter','trajectory','support','conversation','fixtures')):
        return
    marks=plan['speechWords']
    text=''.join(m['word'] for m in marks)
    masked=bool(re.search(MASK,text))
    if masked and (not dialogue or not re.search(LIFT,text)):return
    if not masked and not any(re.search(ACTIONS[k],text) for k in ('fish','mine')):return
    glyphs=''.join(HAN.findall(text))
    quotes=list(speech_turns(text))
    def at(i):
        return marks[i]['a']
    turns=[dict(a=at(i),b=min(marks[j-1]['b'],at(j-1)+.38),role=r)
           for i,j,r in quotes if r in ('lead','guest')]
    scenes=[]
    species=set()
    wearers=set()
    actor=foley=None
    for i,j in clauses(marks):
        s=glyphs[i:j]
        if i and re.search('[。！？；]',marks[i-1]['word']):
            actor=None
        if any(a<=i<b for a,b,_ in quotes) or re.search(NEG,s) or re.search('[?？]',marks[j-1]['word']):
            continue
        place=next((key for key,pattern in PLACES if re.search(pattern,s)),None)
        if not scenes or place and scenes[-1]['place']!=place:
            scenes.append(dict(at=at(i) if scenes else 0,place=place or 'lounge'))
        v=scenes[-1]
        match=SUBJECT.search(s)
        if match:actor='lead' if match[1]=='我' else 'guest'
        def cue(pattern):
            m=re.search(pattern,s)
            return at(i+m.start()) if m else None
        named={key for key,pattern in SPECIES.items() if re.search(pattern,s)}
        species.update(named)
        second=(named or re.search('怪兽|怪物|怪物本尊|真的那只',s)) and re.search(r'另[外一]|又一只|第二只|真的|真正的|本尊',s)
        if second:
            v.setdefault('twin',at(i))
        for k,pattern in [('remove',LIFT),('wear',WEAR)]:
            a=cue(pattern)
            if a is None or not (re.search(MASK,s) or k=='wear' and named):continue
            if not actor or k in v:return
            wearers.add(actor)
            v[k]=a
        emerge=cue(APPEAR)
        if emerge is not None and not second:
            v.setdefault('emerge',emerge)
        for k,pattern in ACTIONS.items():
            a=cue(pattern)
            if a is None or k=='sink' and '水' not in s:continue
            v.setdefault(k,a)
            if actor and k in ('mine','fish','paddle','point','look','jump','sit'):
                v[k+'By']=actor
        if SFX.fullmatch(s) and not foley:
            # Leave a short comic beat when punctuation leaves a long tail.
            v['soundAt']=at(i)
            v['pop']=at(i)+min(.18,max(0,marks[j-1]['b']-at(i)-.84))
            foley=[max(0,at(i)-.025),marks[j-1]['b']]
    if masked:
        if len(wearers)!=1 or len(species)!=1 or not any('remove' in v for v in scenes):
            return
        wearer=wearers.pop()
        witness=other(wearer)
        animal=species.pop()
    else:
        # A lone miner or angler can use exactly the same prop tracks. Only
        # claim an explicit activity in its natural setting, never a metaphor.
        if species or not scenes or foley or re.search(r'比喻|游戏|虚拟|显卡|数字货币|钓鱼网站|诈骗|邮件',glyphs):
            return
        if any(not ((v['place']=='crystal cavern' and 'mine' in v) or
                    (v['place']=='lake shore' and 'fish' in v)) or
               v.keys()-{'at','place','mine','mineBy','fish','fishBy'} for v in scenes):
            return
        roles={v.get(key+'By') for v in scenes for key in ('mine','fish') if key in v}
        if len(roles)!=1 or None in roles or not dialogue and 'guest' in roles:return
        witness=roles.pop()
        if any(r['role']!=witness for r in turns):return
        wearer,animal=None,None
    for n,v in enumerate(scenes):
        v['end']=scenes[n+1]['at'] if n+1<len(scenes) else plan['seconds']
        if any(v.get(k+'By',witness)!=witness for k in ('mine','fish','paddle','point','sit')):return
        if any(v.get(k+'By',wearer)!=wearer for k in ('jump','look')):return
        if v.get('wear',-1)>=v.get('remove',float('inf')):return
        if 'twin' in v and v['twin']<v.get('remove',-1):return
        if 'paddle' in v or 'fish' in v or 'sink' in v:
            v['water']=True
        if 'mine' in v:
            until=min(v.get('emerge',v['end']),v.get('fear',v['end']),v['end'])
            v['strikes']=[]
            a=max(v['at']+.42,v['mine']-.84)
            while a<until-.16:
                v['strikes'].append(round(a,4))
                a+=.92
        if 'jump' in v:
            v['land']=min(v['jump']+.48,v.get('remove',v['end'])-.08)
        if 'paddle' in v:
            v['hit']=v.get('sink',v['paddle']+.68)
    d=plan['disguise']=dict(wearer=wearer,witness=witness,kind=animal,
                              scenes=scenes,turns=turns,foley=foley)
    starts={x['a'] for x in turns}|{v[k] for v in scenes for k in ('twin','soundAt') if k in v}
    caps=[]
    for cap in plan['captions']:
        cuts=[cap['i']]+[k for k in range(cap['i']+1,cap['j']) if at(k) in starts]+[cap['j']]
        for i,j in zip(cuts,cuts[1:]):
            caps.append(dict(i=i,j=j,a=cap['a'] if i==cap['i'] else at(i),
                             b=cap['b'] if j==cap['j'] else at(j),
                             text=''.join(m['word'] for m in marks[i:j])))
    plan['captions']=caps
    if foley:
        for cap in caps:
            if abs(cap['a']-foley[0])<.03 and SFX.fullmatch(''.join(HAN.findall(cap['text']))):
                cap['a']=next(v['pop'] for v in scenes if 'pop' in v)
                cap['b']=min(cap['b'],cap['a']+.61)
    for shot in plan['shots']:
        a,b=shot['at'],shot['end']
        mid=(a+b)/2
        v=next(v for v in reversed(scenes) if v['at']<=mid)
        speaker=next((r['role'] for r in turns if a<r['b'] and b>r['a']),'none')
        focus=witness if not masked or any(a<=v.get(k,-1)<b for k in ('mine','fish','paddle','point','sit')) else wearer
        role=speaker if speaker!='none' else focus
        item='pickaxe' if 'mine' in v and mid<v.get('emerge',30) else 'paddle' if 'paddle' in v and mid>=v['paddle'] else 'rod' if 'fish' in v and mid<v.get('emerge',30) else 'mask'
        shot.pop('layout',None)
        shot.update(actor=role,performer=role,speaker=speaker,recipient='none',setting=v['place'],
                    mode='dialogue' if speaker!='none' else 'narration',kind='none',item=item,
                    extra='',ownerBefore=wearer if item=='mask' else witness,ownerAfter=wearer if item=='mask' else witness,
                    interaction='none',action='speak' if speaker!='none' else 'show')
    solved={'mask','cover','hood','headgear',d['kind']} if masked else set()
    for k,terms in [('paddle',('paddle','oar')),('mine',('pickaxe','pick')),('fish',('rod',))]:
        if any(k in v for v in scenes):solved.update(terms)
    plan['warnings']=[w for w in plan['warnings'] if not (
        w['code'] in ('unresolved_object','missing_prop') and w['term'] in solved or
        w['code']=='spatial_approximation' and w['term']=='behind' and any('twin' in v for v in scenes))]
