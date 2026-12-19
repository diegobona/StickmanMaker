"""Compile two-person tabletop interactions on the native Mandarin speech clock.
The container, handoff and device notification can occur independently.
"""
import re
from .mandarin import speech_turns, clauses, HAN
from .memory import NEG

GUEST = r'朋友|同事|同学|伙伴|爸爸|妈妈|老板|店员|他(?!们)|她(?!们)|哥哥|姐姐|弟弟|妹妹'
VESSELS = {'pot':'汤锅|铁锅|大锅|锅子|锅', 'crate':'纸箱|箱子|木箱|纸盒', 'tub':'木桶|水桶|澡盆|浴盆|大盆'}
PROPS = {'pepper':'胡椒', 'salt':'盐', 'letter':'信封|信件|封信', 'cup':'杯子|咖啡|茶杯|水杯', 'bottle':'瓶子|水瓶|瓶水|汽水'}
DIGITS = dict(zip('零一二三四五六七八九',range(10)),两=2,〇=0)
NUMBER = r'[〇零一二两三四五六七八九十百千]+'
MONEY = re.compile(f'({NUMBER})(美元|美金|欧元|英镑|元|块)(?:({NUMBER})(美分|便士|分|角|毛))?')
CURRENCY = {'美元':'$', '美金':'$', '欧元':'€', '英镑':'£'}

def integer(text):
    total=unit=0
    for ch in text:
        if ch in DIGITS:
            unit=10*unit+DIGITS[ch]
        else:
            total+=(unit or 1)*{'十':10,'百':100,'千':1000}[ch]
            unit=0
    return total+unit

def identify(items, text):
    return next((key for key,pattern in items.items() if re.search(pattern,text)),None)

def direct_conversation(plan, dialogue):
    if not dialogue or plan.get('language')!='zh' or any(plan.get(k) for k in ('memory','trajectory','support','encounter')):
        return
    marks=plan['speechWords']
    text=''.join(w['word'] for w in marks)
    glyphs=''.join(HAN.findall(text))
    at=lambda i: marks[i]['a']
    quotes=list(speech_turns(text))
    turns=[]
    events={}
    for i,j,role in quotes:
        words=glyphs[i:j]
        turns.append(dict(role=role,a=at(i),b=min(marks[j-1]['b'],at(j-1)+.38)))
        if role!='device':
            continue
        amount=MONEY.search(words)
        if amount and 'money' not in events:
            digits=integer(amount[1])
            fraction=integer(amount[3] or '')*(10 if amount[4] in ('角','毛') else 1)
            if fraction<100 and digits<1000000:
                events['money']=dict(currency=CURRENCY.get(amount[2],'¥'),value=digits,cents=fraction,
                    a=at(i+amount.start()),whole=at(i+amount.end(1)-1),
                    end=at(i+amount.end(3)-1) if amount[3] else None)
        label=re.search('欠款|欠费|负债|欠债|支出|余额|收入|退款|到账|扣款|逾期',words)
        if label:
            events['status']=dict(a=at(i+label.start()),label=label[0],
                                  negative=label[0] not in ('余额','收入','退款','到账'))
    subject=None
    both=set()
    narration=[]
    for start,end in clauses(marks):
        if any(i<=start<j for i,j,_ in quotes):
            subject=None
            continue
        s=glyphs[start:end]
        if re.search(NEG+'|没能|差点|并未|不肯|不敢|没[坐递传交爬拉]|拒绝|想象',s):
            subject=None
            continue
        narration.append(s)
        actor=re.search(r'^(?:这时|然后|只见|突然|我的)?(我(?!们)|'+GUEST+')',s)
        if actor:
            subject='lead' if actor[1]=='我' else 'guest'
            both.add(subject)
        def mark(pattern):
            m=re.search(pattern,s)
            return at(start+m.start()) if m else None
        for k,pattern in dict(ring='响|叮',look='对视|面面相觑',poor='穷|没钱|身无分文|掏空',climb='爬到|爬出|爬了|跨出').items():
            cue=mark(pattern)
            if cue is not None:
                events.setdefault(k,cue)
        if subject:
            vessel=identify(VESSELS,s)
            enter=mark('坐进|跳进|钻进|躲进|缩进|爬进|坐在')
            if vessel and enter is not None and not re.search('旁|边|外|前|上面',s):
                events.setdefault('container',dict(kind=vessel,actor=subject,a=enter))
            back=mark('坐回|退回|缩回|掉回|落回|钻回')
            if back is not None and events.get('container',{}).get('actor')==subject:
                events.setdefault('back',back)
            wipe=mark('抹眼|擦眼|擦泪|抹泪|流泪|哭')
            if wipe is not None:
                events.setdefault('cry',dict(a=wipe,actor=subject))
            transfer=mark('递给|交给|递来|递过|传给|塞给|送给')
            prop=identify(PROPS,s)
            if prop and transfer is not None:
                to='guest' if subject=='lead' else 'lead'
                both.add(to)
                events.setdefault('pass',dict(kind=prop,actor=subject,to=to,a=transfer,b=at(end-1)))
            drop=mark('扔下|丢下|放下|摔下|松开|甩开')
            if drop is not None and events.get('pass',{}).get('to')==subject and (not prop or prop==events['pass']['kind']):
                events.setdefault('drop',dict(a=drop,throw=not re.search('放下',s)))
            pull=mark('拉(?:住|起|了)?(?:我|他|她|朋友)|拽(?:住|起)?(?:我|他|她)|握住.{1,3}手')
            if pull is not None:
                events.setdefault('pull',dict(a=pull,actor=subject))
        if re.search('[。！？；]',marks[end-1]['word']):
            subject=None
    body='，'.join(narration)
    if len(both)<2 or not any(r in ('guest','lead') for _,_,r in quotes):
        return
    box=events.get('container')
    place='home kitchen' if box and box['kind']=='pot' or re.search('厨房|餐桌|晚饭|灶台',body) else (
        'cafe' if re.search('咖啡店|咖啡馆|餐厅',body) else 'workshop' if re.search('办公室|书桌|工作台',body) else 'lounge')
    if not box and not (('pass' in events or 'money' in events) and re.search('厨房|餐桌|咖啡店|咖啡馆|办公室|书桌|工作台|餐厅|桌边',body)):
        return
    if box and events.get('pull',{}).get('actor')==box['actor']:
        events.pop('pull')
    plan['conversation']=dict(place=place,turns=turns,**events)
