"""Word-timed loss of liquid support in a continuous cross section.

The source describes events, not geometry. The renderer decides the scale
and uses one elapsed time for all formerly floating bodies.
"""
import re

FLOATS={
    'sailboat': r'帆船|sailboats?|sailing boats?|yachts?',
    'canoe': r'独木舟|皮划艇|划艇|canoes?|kayaks?',
    'ship': r'轮船|货船|邮轮|ships?|liners?',
    'boat': r'小船|木船|船只|boats?|rowboats?',
    'ring-buoy': r'救生圈|游泳圈|life\s*rings?|life\s*buoys?',
    'duck': r'小?鸭子?|ducks?',
    'basketball': r'篮球|basketballs?',
    'soccer-ball': r'足球|soccer balls?',
}
SHORE=r'海洋|海水|大海|海边|岸边|海岸|海面|海底|seas?|seawater|ocean|beach|coast|shore|seabed'
FRESH=r'湖水|湖面|湖泊|湖底|湖边|河流|河水|河面|河底|池塘|lakes?|ponds?|rivers?'
FLUID=r'水|water|'+SHORE+'|'+FRESH
CHANGE=r'消失|不见了|没了|抽干|蒸发|抽光|排空|干涸|disappear\w*|vanish\w*|evaporat\w+|drain(?:s|ed)?(?: away| out| completely| dry)?|is gone|was gone'
SWIM=r'游泳|泳者|泳客|游着|swim\w*|swam|treading water'
NEG=r'不会|没有|并未|还没|并没|不曾|未曾|不能|并不|没能|从未|从不|并非|不再|没(?:有)?(?:碰|触|落|消)|未(?:碰|触|落|消)|\b(?:not|no|never|without|neither|hardly|avoid\w*)\b|n[’\x27]t\b'
HYP=r'假如|如果|要是|万一|假使|会不会|\b(?:if|unless|could|might|would)\b'
FALL=r'下落|下坠|下降|往下|坠落|掉下|fall\w*|fell|drop\w*|plunge\w*|sink\w*'
LAND=r'触底|撞上|落到|落在|碰到|着地|撞到|hit(?:s|ting)?|touch\w*|land(?:s|ed|ing)?|reach(?:es|ed)?|strike\w*'
BOTTOM=r'沙|水底|底部|海底|湖底|河底|触底|地面|着地|sand|bed|floor|bottom|ground'
VEHICLES={'sailboat','canoe','ship','boat'}
SECONDS=dict(zip('一二三四五六七八九',range(1,10)))
SECONDS.update(dict(zip('one two three four five six seven eight nine'.split(),range(1,10))))
SECONDS['两']=2

def elapsed_seconds(phrase):
    # A clock is optional. Infer scale only for a single elapsed duration,
    # never for a speed, countdown, range or an approximate upper bound.
    if re.search(r'每秒|几秒|不到|倒计时|per second|countdown|less than|between',phrase):
        return None
    found=re.search(r'(?<![零一二三四五六七八九十\d.])([一两二三四五六七八九]|[1-9])秒|\b([1-9]|one|two|three|four|five|six|seven|eight|nine)\s+seconds?\b',phrase)
    if found:
        token=found[1] or found[2]
        return found.start(),int(token) if token.isdecimal() else SECONDS[token]

def direct_support(plan):
    native=plan.get('language')=='zh'
    marks=plan['speechWords'] if native else plan['words']
    # Map character offsets in either script back to the actual narration.
    source=''
    times=[]
    for m in marks:
        phrase=m['word'] if native else m['w'].lower()+' '
        source+=phrase
        times.extend([m['a']]*len(phrase))
    def find(pattern,s):
        return re.search(pattern if native else r'\b(?:'+pattern+r')\b',s,re.I)
    if not find(FLUID,source) or not find(CHANGE,source) or plan.get('trajectory'):
        return
    if any(s['mode'] in ('dialogue','message') for s in plan['shots']):
        return
    if find(r'厨房|浴缸|水槽|杯子|鱼缸|水池|泳池|游泳池|水箱|水龙头|bathtub|sink|pool|tank|glass|cup|bottle|faucet|aquarium',source):
        return
    clauses=list(re.finditer(r'[^，。！？；,.!?;]+[，。！？；,.!?;]?',source))
    def denied(s):
        return bool(re.search(NEG+'|'+HYP,s,re.I) or s.rstrip().endswith(('?','？')))
    # A question in the introduction must not remove the water early.
    release=None
    for match in clauses:
        s=match[0]
        cue=find(CHANGE,s)
        if not cue or not find(FLUID,s) or denied(s):
            continue
        start=match.start()
        context=source[:start]
        if not find(SWIM+r'|漂|浮在|航行|float\w*|sail\w*|drift\w*|afloat',context):
            continue
        if not find(SHORE+'|'+FRESH,source) or find(r'水滴|水杯|水瓶|杯中|瓶中|泪水|雨水|droplet|rainwater|tears?',s):
            continue
        release=times[start+cue.start()]
        break
    if release is None or release<1 or release>=plan['seconds']-1.5:
        return
    end=plan['seconds']
    swimmer=None
    props={}
    for match in clauses:
        if match.start()>=start:
            break
        s=match[0]
        if denied(s):
            continue
        who=find(SWIM,s)
        if who and swimmer is None:
            swimmer=times[match.start()+who.start()]
        for name,terms in FLOATS.items():
            thing=find(terms,s)
            if thing:
                props.setdefault(name,times[match.start()+thing.start()])
    if 'boat' in props and any(k in props for k in VEHICLES-{'boat'}):
        del props['boat']
    if len(props)>1 or not props and swimmer is None:
        return
    obj,show=next(iter(props.items()),('',None))
    air=drop=land=measure=duration=None
    contact=''
    for match in clauses:
        if match.start()<=start:
            continue
        s=match[0]
        if denied(s):
            continue
        def event(pattern):
            hit=find(pattern,s)
            return times[match.start()+hit.start()] if hit else None
        if find(r'填|涌入|取代|占据|fill\w*|rush\w*|replace\w*',s):
            air=air or event(r'空气|air')
        drop=drop or event(FALL)
        if land is None and find(BOTTOM,s) and event(LAND):
            who=bool(find(SWIM+r'|人|person|they|he|she',s))
            vehicle=bool(find(r'船|艇|'+FLOATS.get(obj,'(?!)'),s))
            if swimmer is not None and (who or not props):
                contact='swimmer'
            elif props and (vehicle or swimmer is None):
                contact='prop'
            if contact:
                land=event(LAND)
        elapsed=elapsed_seconds(s)
        if elapsed and measure is None:
            offset,duration=elapsed
            measure=times[match.start()+offset]
    if drop is None and land is None:
        return
    if measure and ((land and measure<=land) or measure>end-1 or contact=='prop' or not obj):
        measure=duration=None
    onset=min(drop or release+.4,(land or end)-.55)
    if onset<=release:
        return
    spec=dict(place='lake shore' if find(FRESH,source) else 'island coast',
              swimmer=swimmer,prop=obj,show=show,release=release,air=air,
              onset=onset,land=land,contact=contact,measure=measure,duration=duration)
    validate_support(spec,end)
    plan['support']=spec
    # The former shot-level mime no longer owns the character or its prop.
    for shot in plan['shots']:
        shot.pop('layout',None)
        shot.update(actor='lead',performer='lead',recipient='none',speaker='none',interaction='none',
                    mode='narration',item='',extra='',kind='none',ownerBefore='none',ownerAfter='none',
                    binding='gesture',action='fall' if shot['end']>onset else 'show',setting='water')
    plan['warnings'][:]=[w for w in plan['warnings'] if not (
        w['code']=='approximate_gesture' and w.get('term') in ('fall','drop','swim','land','float'))]

def validate_support(s,end):
    if (s['place'] not in ('lake shore','island coast') or s['prop'] not in {'',*FLOATS}
        or s['contact'] not in ('','prop','swimmer') or bool(s['prop'])!=(s['show'] is not None)
        or not s['prop'] and s['swimmer'] is None or bool(s['contact'])!=(s['land'] is not None)
        or (s['duration'] is None)!=(s['measure'] is None) or
        (s['duration'] is not None and (type(s['duration']) is not int or not 1<=s['duration']<=9))):
        raise ValueError('support subject')
    for key in ('release','onset','show','swimmer','air','land','measure'):
        t=s[key]
        if t is None and key not in ('release','onset'):
            continue
        if type(t) not in (int,float) or not 0<=t<end:
            raise ValueError('support time')
    if not 0<s['release']<s['onset']<(s['land'] or end):
        raise ValueError('support order')
    if any(s[k] is not None and s[k]>=s['release'] for k in ('show','swimmer')):
        raise ValueError('support timing')
