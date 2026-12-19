"""Face-to-face presentation and response. Card faces come from the spoken
text, never from a translated noun or an image generation request."""
import re
from .mandarin import HAN, clauses, speech_turns
from .memory import NEG

TYPES = {
    'complete':r'成语填空|词语填空|成语卡|补全成语|填空题|填空卡',
    'blank':r'白纸|空白卡|空白的?纸|白卡',
    'cord':r'乱麻|毛线团|绳结|打结的绳|一团线|缠成一团',
    'bat':r'球棒|棒球棍|棒球杆',
    'pencil':r'铅笔|彩笔',
    'apple':r'苹果',
    'key':r'钥匙',
    'clock':r'闹钟|钟表',
    'read':r'生字卡|字卡|词卡|识字卡|单词卡|词语卡|汉字卡|卡片|题卡|图卡|图片卡',
}
ACT=r'举起|举着|拿出|拿起|掏出|翻开|翻出|翻过|翻到|换成|换了|换上|亮出|出示|展示|递来|摊开|指着|拿着|给我看|给他看|给她看'
OTHER=r'老师|教师|考官|朋友|同桌|同学|店员|同事|妈妈|爸爸|哥哥|姐姐|他(?!们)|她(?!们)'
IGNORED=NEG+r'没[有想能]?[拿出举翻换展]|差点|打算|准备|别拿|不许|不肯|想要|计划|想象|没把|不会|不要|不想|假装|别举|不拿'
READ=r'怎么[念读]|读什么|念什么|写的什么|写着什么|念出来|读出来|读一下|念一遍|读一读|读给|念给|读出'
COUNT={'一':1,'两':2,'二':2,'三':3,'四':4,'五':5,'六':6}
FILL=r'缺(?:的|了|少|的是)?(?:哪|什)|少(?:了)?(?:哪|什)|填(?:上|的|入)?(?:哪|什)|下一个字|最后一个字|接下来|后面是|该填|补什么'
STAGES=('trajectory','support','memory','encounter','conversation','fixtures','disguise')

def direct_pov(plan, dialogue):
    if not dialogue or plan.get('language')!='zh' or any(plan.get(k) for k in STAGES):
        return
    marks=plan['speechWords']
    text=''.join(m['word'] for m in marks)
    glyphs=''.join(HAN.findall(text))
    def at(i):
        return marks[i]['a'] if i<len(marks) else plan['seconds']
    quoted=list(speech_turns(text))
    turns=[]
    for i,j,role in quoted:
        if role not in ('lead','guest'):return
        turns.append(dict(a=at(i),b=min(at(j-1)+.42,marks[j-1]['b']),role=role,line=glyphs[i:j]))
    if {r['role'] for r in turns}!={'lead','guest'}:return
    settings=[]
    events=[]
    last=None
    subject=None
    # Printed material uses single quotation marks or title brackets. Those
    # are not a change of speaker and cannot cause an action on their own.
    printed={}
    for m in re.finditer(r'[‘《]([\u4e00-\u9fff]{1,8})[’》]',text):
        printed[len(HAN.findall(text[:m.start()]))]=m[1]
    for i,j in clauses(marks):
        if any(a<=i<b for a,b,_ in quoted) or i in printed:continue
        s=glyphs[i:j]
        if re.search(IGNORED,s) or re.search(r'[?？]',marks[j-1]['word']):continue
        if i and re.search('[。！？；]',marks[i-1]['word']):subject=None
        who=re.search('^(?:然后|接着|随后|这时|最后|我的)?(我(?!们)|'+OTHER+')',s)
        if who:subject='lead' if who[1]=='我' else 'guest'
        for key,p in [('classroom','教室|学校|课堂'),('workshop','办公室|画室|书房'),('lounge','客厅|家里')]:
            if re.search(p,s):settings.append(key)
        act=re.search(ACT,s)
        kind=next((k for k,p in TYPES.items() if re.search(p,s)),None)
        if act and not kind and j in printed and re.search('写|印|标',s):
            # Chinese quotation marks delimit their own clause. The noun
            # can follow the quoted label, as in a card bearing a name.
            suffix=glyphs[j+len(printed[j]):]
            if re.match('的?(?:'+TYPES['read']+')',suffix):kind='read'
        flip=re.search(r'翻(?:了个|了|个)?面|翻到背面|翻过来|翻到反面',s)
        if flip and last and last['kind'] in ('read','complete','blank','cord'):
            if subject and last['by']!=subject:return
            last['flip']=at(i+flip.start())
            continue
        if not kind or not (act or kind=='complete'):continue
        if not act and not events and not subject:continue
        presenter=subject or (last['by'] if last else None)
        if not presenter:return
        event=dict(kind=kind,at=at(i),cue=at(i+act.start()) if act else at(i),by=presenter,
                   printed=printed.get(j,''),index=len(events))
        if last and last['at']==event['at']:return
        events.append(event)
        last=event
    if not events or len(set(settings))>1 or len({v['by'] for v in events})!=1:return
    presenter=events[0]['by']
    viewer='lead' if presenter=='guest' else 'guest'
    place=settings[0] if settings else 'lounge'
    for n,v in enumerate(events):
        end=events[n+1]['at'] if n+1<len(events) else plan['seconds']
        local=[r for r in turns if v['at']<=r['a']<end]
        reply=next((r for r in local if r['role']==viewer),None)
        if not reply:return
        ask=next((r for r in local if r['a']<reply['a'] and r['role']==presenter),None)
        follow=next((r for r in local if r['a']>reply['a'] and r['role']==presenter),None)
        v.update(end=end,answer=reply['a'],reply=reply['line'],response=max(v['at']+.34,reply['a']-.48))
        if v['response']>=end:return
        if ask:
            v['question']=ask['a']
            v['response']=max(v['response'],min(ask['b'],reply['a']))
        if follow:v['follow']=max(reply['b'],follow['a']-.88)
        if v['kind']=='read' and not v['printed']:
            # An unlabelled reading card can quote the spoken reading only
            # when its declared length agrees. Never guess arbitrary answers.
            if not ask or not re.search(READ,ask['line']):return
            count=re.search('([一二两三四五六])个?字',ask['line'])
            if not count or COUNT[count[1]]!=len(reply['line']):return
            v['printed']=reply['line']
        if v['kind']=='complete':
            if not ask or len(reply['line'])!=1:return
            missing=re.search(FILL,ask['line'])
            stem=v['printed'] or (ask['line'][:missing.start()] if missing else '')
            stem=re.sub('^(请问|成语|这个成语|请听|请看)','',stem)
            if not 1<=len(stem)<=5:return
            v['printed']=stem
            v['fill']=min(reply['a']+.24,reply['b'])
        if 'flip' in v and not v['cue']<v['flip']<v['response']:return
    if len(events)==1 and events[0]['kind'] not in ('read','complete') and not re.search('对面|面前|看着我|问我',glyphs):
        return
    # A presentation can be an insert, a reverse angle or an over-the-
    # shoulder exchange. Every cut is computed in source time.
    beats=[]
    def cut(a,view,n):
        if a>=plan['seconds']-.06:return
        if beats and a-beats[-1]['at']<.09:
            a=beats.pop()['at']
        beats.append(dict(at=a,view=view,round=n))
    cut(0,'pair',-1)
    for n,v in enumerate(events):
        start=v['at']
        insert=v['kind'] in ('blank','cord','complete')
        cut(start,'overhead' if insert else 'show',n)
        if v['kind']=='complete' and v.get('question',0)>start+.95:
            cut(v['question']-.26,'show',n)
        if 'flip' in v and v['flip']>start+.5:cut(v['flip']-.1,'overhead',n)
        cut(v['response'],'reverse',n)
        if 'follow' in v:
            cut(v['follow'],'shoulder',n)
            # Give the listener a visible reaction after a longer exchange.
            last=next(r for r in turns if r['a']>v['answer'] and r['role']==presenter)
            if v['end']-last['a']>1.85 and last['b']-last['a']>.78:
                cut(last['a']+.61*(last['b']-last['a']),'reaction',n)
        elif 'fill' in v and v['end']>v['fill']+.69:
            cut(v['fill']+.15,'overhead',n)
    if any(b['at']<=a['at'] for a,b in zip(beats,beats[1:])):return
    plan['pov']=dict(place=place,presenter=presenter,viewer=viewer,events=events,turns=turns)
    finish_pov(plan,beats,quoted)

def finish_pov(plan,beats,quoted):
    """Keep the same cuts, ownership and native captions for POV exchanges."""
    d=plan['pov']
    presenter,viewer,place=d['presenter'],d['viewer'],d['place']
    events,turns,marks=d['events'],d['turns'],plan['speechWords']
    def at(i):
        return marks[i]['a'] if i<len(marks) else plan['seconds']
    previous=plan['shots']
    shots=[]
    words=plan['words']
    for idx,b in enumerate(beats):
        a=b['at']
        end=beats[idx+1]['at'] if idx+1<len(beats) else plan['seconds']
        prior=next((s for s in previous if s['at']<=a<s['end']),previous[-1])
        v=events[b['round']] if b['round']>=0 else None
        main=b.get('subject',viewer if b['view']=='reverse' else presenter)
        speaker=next((r['role'] for r in turns if a<r['b']-.002 and end>r['a']+.002),'none')
        if d.get('mode')=='portrait':
            speaker=next((r['role'] for r in turns if a<=r['a']<end),speaker)
        lo=next((k for k,w in enumerate(words) if w['a']>=a-.001),len(words)-1)
        hi=next((k for k,w in enumerate(words) if w['a']>=end-.001),len(words))
        if hi<=lo:
            # A reaction insert can be shorter than one translated word.
            lo=max(0,lo-1)
            hi=lo+1
        parts=words[lo:hi]
        item=b.get('prop',v['kind'] if v else '')
        owner=b.get('owner',presenter if item else 'none')
        role=main if 'subject' in b else speaker if speaker!='none' else main
        shot={**prior,'at':a,'end':end,'start':lo,'stop':hi,'cue':a,'cueWord':lo,
              'text':' '.join(w['w'] for w in parts),'word':words[lo]['w'].upper(),
              'scene':'compose','camera':b['view'],'round':b['round'],'setting':place,'actor':role,
              'performer':role,'speaker':speaker,'recipient':'none','kind':'none','item':item,
              'mode':'narration' if speaker=='none' else 'dialogue','extra':'','interaction':'none',
              'ownerBefore':owner,'ownerAfter':owner,
              'action':'speak' if speaker!='none' else 'show','features':[],'moving':False,'parked':False}
        shot.pop('layout',None)
        shots.append(shot)
    plan['shots']=shots
    # Splitting at quotes prevents a very short answer from being visible
    # while its attribution is still being read.
    cuts={i for i,_,_ in quoted}
    caps=[]
    for cap in plan['captions']:
        bounds=[cap['i']]+sorted(k for k in cuts if cap['i']<k<cap['j'])+[cap['j']]
        for i,j in zip(bounds,bounds[1:]):
            caps.append(dict(i=i,j=j,a=at(i) if i else 0,b=at(j),text=''.join(m['word'] for m in marks[i:j])))
    plan['captions']=caps
    # Attach a short narration tag to its preceding action when they form
    # one sentence. Keep it outside the spoken line it introduces.
    merged=[]
    for cap in caps:
        if (merged and cap['j'] in cuts and cap['j']-cap['i']<=2 and
                re.search('[，,]$',merged[-1]['text']) and cap['j']-merged[-1]['i']<=11):
            merged[-1].update(j=cap['j'],b=cap['b'],text=merged[-1]['text']+cap['text'])
        else:merged.append(cap)
    plan['captions']=merged
    known={'cord':{'mess','rope','knot','string','yarn'},'blank':{'sheet','paper','page'},
           'read':{'card','flashcard','cards'},'complete':{'card','cards'},'bat':{'bat'}}
    resolved={n for v in events for n in known.get(v['kind'],{v['kind']})}
    remaining=[]
    for w in plan['warnings']:
        if d.get('mode')=='portrait':
            if w['code']=='approximate_gesture' and w['term'] in d['gestures']:continue
            if w['code'] in ('unresolved_object','missing_prop') and w['term'] in d['props']:continue
        if w['code'] in ('unresolved_object','missing_prop') and w['term'] in resolved:continue
        if 0<w.get('shot',0)<=len(previous):
            stamp=previous[w['shot']-1]['at']
            w['shot']=next((n+1 for n,s in enumerate(shots) if stamp<s['end']),len(shots))
        remaining.append(w)
    plan['warnings']=remaining
