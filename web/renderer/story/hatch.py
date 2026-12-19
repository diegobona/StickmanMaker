"""One person discovers a hatchling. Persist both halves of each discarded shell."""
import re
from .mandarin import HAN, clauses, speech_turns, subtitle_ranges
from .pov import STAGES, finish_pov

BIRDS={'chick':r'鸡仔|小鸡|鸡宝宝|雏鸡','duck':r'小鸭|雏鸭|鸭宝宝|鸭仔','bird':r'小鸟|雏鸟|鸟宝宝'}
OPEN=r'裂[开发了缝成]|裂出|破开|破了|破裂|敲开|打碎|剥开|打开'
INSIDE=r'(?:里面|里头|中间|壳里|竟然|居然|还|又).{0,9}(?:一颗|一个|一枚|小|另).{0,4}蛋(?!壳)'
PEEL=r'(?:剥|扒|掰|拆|又|再).{0,4}[一两二三四]层|再剥|继续剥|剥开|掰开'
LIFT=r'手心|掌心|手里|掌中|掌上|捧|托起|拿起|拾起|接住|捡起'
EMERGE=r'出壳|破壳|孵出|钻出|冒出|跳出|探出|露出|孵化|蹦出|钻了出来|探了|伸出'
NEG=r'没能|并没|没[有出裂破孵]|假如|如果|不想|差点|想象|做梦|准备|打算|不会|不要|并未|禁止|从未|不是|并不|拒绝|还没|不敢|可能|以为|希望|想要|不肯|别[碰打敲摸]'
OTHER=r'爸爸|妈妈|同事|同学|朋友|老师|(?<!其)他们?|她们?|我们|客人|哥哥|妹妹|弟弟|姐姐'
UNSUPPORTED=r'煮|炒蛋|煎蛋|蛋黄|蛋糕|蛋白|冰箱|厨房|恐龙|蛇|小龙|乌龟|吃掉|打算|小狗|小猫|丢掉|扔掉|摔|掉进|飞走|玩具|视频里|故事里|走出|跑走|离开|两个人|一篮|[两二三四五六七八九十][个颗枚]蛋'

def direct_hatch(plan,dialogue):
    if plan.get('language')!='zh' or plan.get('thoughts') or plan.get('pov') or any(plan.get(k) for k in STAGES):return
    marks=plan['speechWords']
    raw=''.join(w['word'] for w in marks)
    text=''.join(HAN.findall(raw))
    quotes=list(speech_turns(raw))
    if quotes and (not dialogue or len({r for _,_,r in quotes})!=1):return
    spans=[(i,j,text[i:j]) for i,j in clauses(marks) if not any(a<=i<b for a,b,_ in quotes)]
    body=' '.join(s for _,_,s in spans)
    if '蛋' not in body or not re.search(EMERGE,body) or re.search(NEG+'|'+UNSUPPORTED,body):return
    species=[k for k,v in BIRDS.items() if re.search(v,body)]
    if len(species)!=1:return
    guest=re.search(OTHER,body)
    if guest and ('我' in body or not dialogue or '们' in guest[0]):return
    actor='guest' if guest else 'lead'
    if any(r!=actor for _,_,r in quotes):return
    place='forest clearing' if re.search('树林|森林|林间|林子|林地|树下',body) else 'farmyard'
    if re.search('教室|房间|卧室|家里|办公室|海边|客厅|商店|室内|车里',body):return
    def at(i):
        return marks[i]['a'] if i<len(marks) else plan['seconds']
    turns=[dict(a=at(i),b=min(marks[j-1]['b'],at(j-1)+.43),role=r,line=text[i:j]) for i,j,r in quotes]
    events=[]
    def add(kind,start):
        events.append(dict(at=start,kind=kind,actor=actor))
    draw=bool(re.search(r'画(?:了|出|下|一|个|颗|上|完).{0,11}蛋',body))
    add('draw' if draw else 'discover',0)
    last_open=None
    nested=held=alive=crowd=False
    for i,j,s in spans:
        start=at(i)
        if re.search('[?？]',marks[j-1]['word']):return
        h=re.search(EMERGE,s)
        if h:
            if not alive:
                if re.search(r'全都|所有|一群|好几|一窝|一堆',s):return
                if not held:
                    # A closer view can start at a hatch, but there must be
                    # evidence for picking up the egg before it can be held.
                    return
                add('hatch',start)
                alive=True
            elif nested and not crowd and re.search(r'都|全|一群|所有|其他|其余|别的|每[一个颗]|一窝',s):
                add('brood',start)
                crowd=True
            else:return
        elif alive:
            if re.search(r'(?:扑|涌|围|冲|挤|跑).{0,5}(?:来|我|住|过)',s):
                if not crowd or events[-1]['kind']=='rush':return
                add('rush',start)
            elif re.search('亲|蹭|吻|啄.{0,2}(?:我|脸)',s):
                if crowd:return
                add('nuzzle',start)
            elif re.search(r'摸|抚|轻拍',s):
                if crowd:return
                add('pet',start)
            elif re.search(r'身后|背后|转头|回头|后面',s):add('turn',start)
            elif re.search('放下|扔|送给|又.{0,4}蛋|跑开|走开|递给',s):return
        elif re.search(LIFT,s):
            if not held:
                held=True
                add('lift',start)
        elif re.search(INSIDE,s) and not held:
            if last_open is not None and events[-1]==last_open:
                last_open['kind']='split'
                add('reveal',start)
            elif events[-1]['kind']=='split':add('reveal',start)
            else:add('split',start)
            nested=True
        elif re.search(PEEL,s) and not held:
            count=next((n for k,n in {'两':2,'二':2,'三':3,'四':4}.items() if k+'层' in s),1)
            for n in range(count):add('split',start+n*(at(j)-start)/count)
            nested=True
        elif re.search(OPEN,s) and not held:
            add('crack',start)
            last_open=events[-1]
        elif re.search('敲|轻碰|戳|拍了|点了',s) and not held:add('tap',start)
        elif re.search('遍地|满地|一地|到处',s) and nested:add('shells',start)
    if not alive or any(e['kind']=='rush' for e in events[:-1]):return
    for r in turns:
        if r['a']>=events[-1]['at'] and events[-1]['kind']=='rush':return
        add('reply',r['a'])
    events.sort(key=lambda v:v['at'])
    if events[1]['at']<.48 and not draw and events[1]['kind'] in ('lift','tap'):
        events.pop(0)
        events[0]['at']=0
    layers=sum(e['kind']=='split' for e in events)
    if layers>4 or len(events)>23:return
    beats=[]
    depth=0
    for n,e in enumerate(events):
        a,k=e['at'],e['kind']
        end=events[n+1]['at'] if n+1<len(events) else plan['seconds']
        if end-a<(.55 if k in ('split','hatch','lift','brood','rush') else .31):return
        if k=='reply' and any(r['a']==a and r['b']>end+.001 for r in turns):return
        e.update(end=end,depth=depth)
        if k=='split':depth+=1
        carrying=any(prior['kind']=='lift' for prior in events[:n+1])
        beats.append(dict(at=a,view=k,subject=actor,round=n,prop='egg',owner=actor if carrying else 'none'))
    # Check the time interval of the translated shot before clearing a
    # legacy fallback. An unrelated object elsewhere must remain flagged.
    def covered(w):
        idx=w.get('shot',0)-1
        if not 0<=idx<len(plan['shots']):return False
        shot=plan['shots'][idx]
        kinds={e['kind'] for e in events if e['end']>shot['at'] and e['at']<shot['end']}
        term=w['term']
        if w['code']=='spatial_approximation':return term=='behind' and bool(kinds&{'turn','brood'})
        if w['code']=='approximate_gesture':
            return any(term in {'draw':{'paintbrush','paint','draw'},'pet':{'pet','pat','stroke'},
                       'nuzzle':{'kiss','nuzzle'},'tap':{'knock','tap'},'split':{'peel','crack','split'},
                       'rush':{'pounce','jump','rush'},'hatch':{'poke','hatch'}}.get(k,()) for k in kinds)
        return False
    plan['warnings']=[w for w in plan['warnings'] if not covered(w)]
    plan['pov']=dict(mode='hatch',place=place,presenter=actor,viewer=actor,turns=turns,events=events,
                     bird=species[0],layers=layers,giant=bool(re.search('巨|比.{0,4}高|超大|巨大|特大',body)))
    finish_pov(plan,beats,quotes)
    # Keep reveals on their spoken beat. Long clauses retain normal wrapping.
    caps=[]
    for i,j in clauses(marks):
        segments=list(subtitle_ranges(marks[i:j]))
        for n in range(1,len(segments)):
            before,split=segments[n-1]
            _,after=segments[n]
            if text[i+split] in '了过着' and split-before>4 and after-split<11:
                segments[n-1]=(before,split-1)
                segments[n]=(split-1,after)
        for a,b in segments:
            lo,hi=i+a,i+b
            caps.append(dict(i=lo,j=hi,a=at(lo) if lo else 0,b=at(hi),text=''.join(w['word'] for w in marks[lo:hi])))
    plan['captions']=caps
    for shot,e in zip(plan['shots'],events):
        shot.update(action=e['kind'],moving=True)
