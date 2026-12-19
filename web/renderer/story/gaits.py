"""Timed changes of locomotion on a moving surface, derived from Mandarin cues."""
import re
import math
from .mandarin import HAN, clauses, speech_turns
from .pov import STAGES, finish_pov

# Label, steps/sec, step distance in stage units, stance fraction of a stride.
# Cadence and distance determine displacement as well as contact sounds.
GAITS={
    'walk':('正常走',2.0,88,.59),
    'skip':('蹦跳步',2.46,101,.34),
    'stride':('阔步走',1.91,137,.53),
    'toe':('踮脚走',2.47,68,.54),
    'side':('横着走',2.21,54,.61),
    'run':('冲刺跑',3.52,161,.34),
    'slump':('泄气步',1.47,63,.62),
    'invert':('倒立走',2.31,62,.58),
    'creep':('潜行步',1.89,96,.62),
    'empty':('人呢？',2.12,78,.56),
    'box':('纸箱步',3.48,44,.56),
    'crawl':('四脚走',2.57,65,.63),
    'balance':('平衡步',1.91,76,.61),
    'carry':('双人走',2.77,82,.55),
}
MOTIONS=[
    ('box',r'(?:纸箱|箱子).{0,6}(?:腿|脚|走|跑|移动)|(?:躲|钻|藏|套|顶).{0,5}(?:纸箱|箱子)'),
    ('carry',r'骑(?:上|在).{0,4}肩|坐在.{0,4}肩膀'),
    ('balance',r'顶.{0,5}(?:皮球|足球|篮球|排球|彩球|小球)|头顶.{0,3}球'),
    ('invert',r'倒立|手倒立|用(?:双)?手(?:来)?走|双手行走'),
    ('crawl',r'四[肢脚]着地|手脚并用|四[肢脚]爬|爬行|四[肢脚]走'),
    ('side',r'横着走|横向走|侧着走|螃蟹步|横移|侧步走'),
    ('creep',r'蹑手蹑脚|偷偷摸摸|猫着腰|偷偷溜|潜行'),
    ('slump',r'垂头丧气|无精打采|没精打采|弯腰驼背|耷拉着|拖着脚'),
    ('toe',r'踮[着起]|脚尖走|踮脚'),
    ('skip',r'一蹦一跳|蹦蹦跳跳|蹦着|跳着走|跳步|蹦跳'),
    ('stride',r'昂首阔步|大步|迈开.{0,3}步|阔步|正步'),
    ('run',r'飞奔|快跑|跑了起来|跑起来|狂奔|冲刺|奔跑|加速跑'),
    ('empty',r'消失|不见了|没了踪影'),
    ('walk',r'散步|慢走|正常走|普通步|走路|向前走|走起来|热身'),
]
REJECT=r'没有|不是|不能|没能|不许|不要|想要|如果|假如|差点|并没|拒绝|禁止|从不|别再|不准|不敢|没在|不会|打算|不想|想象|想学|别|能否|练习如何|准备|从未|并未|不再|绝不'
PERSON=r'朋友|同事|同学|伙伴|队友|哥哥|弟弟|她(?!们)|他(?!们)|我(?!们)'

def direct_gaits(plan,dialogue):
    if plan.get('language')!='zh' or plan.get('thoughts') or plan.get('pov') or any(plan.get(k) for k in STAGES):return
    marks=plan['speechWords']
    raw=''.join(w['word'] for w in marks)
    text=''.join(HAN.findall(raw))
    quotes=list(speech_turns(raw))
    if quotes and (not dialogue or any(r not in ('lead','guest') for _,_,r in quotes)):return
    spans=[(i,j,text[i:j]) for i,j in clauses(marks) if not any(a<=i<b for a,b,_ in quotes)]
    narration=' '.join(v for _,_,v in spans)
    if not re.search('跑步机|走步机|健步机',narration):return
    if re.search('下了跑步机|走下|跑出|跑下|摔|跌|骑车|自行车|开车|买了|坏了|说明书|视频里|他们|她们|我们|两台|关掉|停下|跑道上|室外|公园|离开|台阶',narration):return
    def at(i):
        return marks[i]['a'] if i<len(marks) else plan['seconds']
    who='lead'
    acts=[]
    for i,j,s in spans:
        if re.search(REJECT,s):return
        if re.search('谁|怎么|是不是|能不能|为什么',s) and not re.search(r'(?:箱子|纸箱).{0,6}[腿脚]',s):continue
        named=re.search(PERSON,s)
        if named:who='lead' if named[0]=='我' else 'guest'
        found=[(m.start(),k) for k,pattern in MOTIONS if (m:=re.search(pattern,s))]
        if not found:continue
        if len(found)>1:return
        offset,kind=found[0]
        if kind=='carry' and not re.search('肩',s):return
        if not dialogue and (who=='guest' or kind=='carry'):return
        if acts and acts[-1]['kind']==kind and acts[-1]['actor']==who:continue
        a=at(i)
        if kind=='empty':a=max(a,at(i+offset)-.09)
        if acts and a-acts[-1]['at']<.54:return
        acts.append(dict(kind=kind,at=a,actor=who))
    if len(acts)<2 or len(acts)>21 or len({v['kind'] for v in acts if v['kind'] not in ('box','empty')})<2:return
    if acts[0]['kind']=='empty':return
    if acts[0]['at']>=1.15 and acts[0]['kind']!='walk':
        acts.insert(0,dict(kind='walk',at=0,actor=acts[0]['actor']))
    acts[0]['at']=0
    if acts[-1]['at']>plan['seconds']-.53:return
    turns=[]
    for i,j,r in quotes:
        a=at(i)
        b=min(marks[j-1]['b'],at(j-1)+.45)
        scene=next(v for v in reversed(acts) if v['at']<=a)
        if scene['kind'] in ('box','empty','invert') or scene['kind']!='carry' and scene['actor']!=r:return
        if any(a<v['at']<b for v in acts):return
        turns.append(dict(a=a,b=b,role=r,person=r,line=text[i:j]))
    phase=0
    beats=[]
    for n,v in enumerate(acts):
        kind=v['kind']
        label,rate,step,duty=GAITS[kind]
        a=v['at']
        stop=acts[n+1]['at'] if n+1<len(acts) else plan['seconds']
        if kind=='empty':
            rate,step=acts[n-1]['rate'],acts[n-1]['step']
        v.update(label=label,rate=rate,step=step,duty=duty,offset=phase,end=stop)
        phase+=(stop-a)*rate*step
        prop={'balance':'ball','box':'box'}.get(kind,'')
        beats.append(dict(at=a,view=kind,subject=v['actor'],round=n,prop=prop,owner=v['actor'] if prop else 'none'))
    # A terminal stop cue can bring the belt to rest. End on a double stance
    # by slowing the clock over the last fraction of an integral step.
    last=acts[-1]
    if turns and last['duty']>=.5 and last['kind'] not in ('empty','box'):
        call=turns[-1]
        if call['a']>=last['at'] and re.fullmatch(r'(?:请|快|快点|赶紧|马上|给我|先|快快)?(?:关机|停机|停下|停下来|停|关掉跑步机)(?:呀|啊|吧|啦)?',call['line']):
            arrival=math.ceil((call['b']-last['at']+.18)*last['rate'])
            start=last['at']+arrival/last['rate']-.36
            if start+.72<plan['seconds']-.32:
                last['brake']=dict(a=start,b=start+.72,steps=arrival)
    # Translated shots may start with a pause before a new subject. Resolve
    # only features actually staged within the old warning's time range.
    gestures={'run':{'lean','run'},'slump':{'hang','bend'},'box':{'grow','move'},
              'carry':{'ride','sit'},'invert':{'stand','balance'},'balance':{'balance','carry'}}
    def covered(w):
        n=w.get('shot',0)-1
        if not 0<=n<len(plan['shots']):return False
        s=plan['shots'][n]
        for v in acts:
            if v['at']>=s['end']-.001 or v['end']<=s['at']+.001:continue
            if w['code']=='approximate_gesture' and w['term'] in gestures.get(v['kind'],set()):return True
            if v['kind']=='box' and w['code']=='material_unclear' and w['term']=='cardboard':
                if any('纸箱' in phrase and max(s['at'],v['at'])<=at(i)<min(s['end'],v['end'])
                       for i,j,phrase in spans):return True
            if w['code'] in ('unresolved_object','missing_prop') and w['term'] in {
                    'treadmill',{'box':'box','balance':'ball'}.get(v['kind'])}:return True
        return False
    plan['warnings']=[w for w in plan['warnings'] if not covered(w)]
    plan['pov']=dict(mode='gaits',place='training loft',presenter='lead',viewer='guest',turns=turns,events=acts)
    finish_pov(plan,beats,quotes)
    # Avoid exposing the next act underneath a pause, e.g. an empty belt.
    boundaries={i for i,j,s in spans if i and any(abs(at(i)-v['at'])<.001 for v in acts)}
    caps=[]
    for c in plan['captions']:
        cuts=[c['i']]+sorted(i for i in boundaries if c['i']<i<c['j'] and at(i)-c['a']>=.46 and c['b']-at(i)>=.46)+[c['j']]
        for a,b in zip(cuts,cuts[1:]):
            caps.append(dict(i=a,j=b,a=at(a) if a else 0,b=at(b),text=''.join(w['word'] for w in marks[a:b])))
    plan['captions']=caps
    for shot,v in zip(plan['shots'],acts):
        shot['moving']=v['kind']!='empty'
        shot['action']=v['kind']
