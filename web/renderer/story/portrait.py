"""Pose direction for a still photograph. Use native speech boundaries for both
sides of the lens. A correction starts from the previous pose, not neutral."""
import re
from .mandarin import HAN, clauses, speech_turns
from .pov import finish_pov, STAGES, IGNORED

PHOTO = r'相机|摄影师|拍照|拍[了张个一]*照片|拍[证件大头毕业合]*照|照相|摄影棚|照相馆|拍我|拍他|拍她'
SNAP = r'按[下动了]*快门|拍下|按[下了]*相机快门|拍了[一张]*照'
CUE = r'^(?:咔嚓|咔擦|喀嚓|卡嚓)$'
IGNORE = IGNORED+r'假如|拒绝|没拍|不拍|不肯|并未|不要|别再|不许|不准|别歪|不歪|没动|没照做|没按|还没|并不|不敢|不愿'
MODEL = r'我(?!们)|同事|朋友|同学|他|她|老师|爸爸|妈妈|顾客|客人'
HOLD = r'拿[着起]|举[起着]|端[着起]|架[起好]|握[着住]|抬[起着]|捧[起着]'

def directive(s,previous):
    if re.search(IGNORE,s):return
    if re.search('摆正|回正|把头放正|坐直|站直|头放正|恢复原位',s):return 'reset'
    if re.search('歪|偏[一头点]|头.{0,4}偏|侧[一着点]*头|脑袋.{0,4}斜|头.{0,3}斜',s):return 'tilt'
    if re.search('下巴|抬头|低头',s):return 'chin'
    if re.search('微笑|笑[一起来个下点]|笑笑|茄子|露[出个]*笑',s):return 'smile'
    if previous in ('chin','tilt') and re.search('再.{0,4}点|多一点|还差一点|继续',s):return previous

def direct_portrait(plan,dialogue):
    if not dialogue or plan.get('language')!='zh' or plan.get('pov'):return
    if any(plan.get(k) for k in STAGES if k!='encounter'):return
    if any(v['kind'] not in ('camera','narrate','viewfinder','activity') or v.get('art')
           for v in plan.get('encounter',{}).get('scenes',[])):return
    marks=plan['speechWords']
    sec=plan['seconds']
    text=''.join(w['word'] for w in marks)
    glyphs=''.join(HAN.findall(text))
    quoted=list(speech_turns(text))
    if not quoted or any(r not in ('guest','lead') for i,j,r in quoted):return
    def at(i):
        return marks[i]['a'] if i<len(marks) else sec
    def stop(j):
        return min(marks[j-1]['b'],at(j-1)+.41)
    spans=[(i,j,glyphs[i:j]) for i,j in clauses(marks)]
    narrative=[(i,j,s) for i,j,s in spans if not any(a<=i<b for a,b,_ in quoted)]
    words=' '.join(s for i,j,s in narrative)
    if not re.search(PHOTO,words) or re.search('偷拍|自拍|合影|监控|录像|拍视频|录视频|视频通话|跟踪|全家福|手机|拍风景',words):return
    if any(re.search(IGNORE,s) and re.search(PHOTO+'|快门|歪|动|照做|拍|相片',s) for i,j,s in narrative):return
    clicks=[(i,j) for i,j,s in narrative if re.fullmatch(CUE,s)]
    snap=[i+m.start() for i,j,s in narrative if (m:=re.search(SNAP,s))]
    if len(clicks)>1 or len(snap)>1 or not (clicks or snap):return
    click=[at(clicks[0][0]),stop(clicks[0][1])] if clicks else None
    shutter=click[0]+.025 if click else at(snap[0])+.12
    if shutter>=sec-.12:return
    turns=[dict(a=at(i),b=stop(j),role=r,line=glyphs[i:j]) for i,j,r in quoted]
    # Only direct speech before the exposure can instruct the model.
    commands=[]
    previous=None
    for turn,(a,b,r) in zip(turns,quoted):
        if at(a)>=shutter:continue
        for i,j,s in spans:
            if not a<=i<b:continue
            op=directive(s,previous)
            if not op:continue
            commands.append((turn,op,i,j,s))
            previous=op
    if not commands or len({t['role'] for t,_,_,_,_ in commands})!=1:return
    presenter=commands[0][0]['role']
    viewer='lead' if presenter=='guest' else 'guest'
    if len({r for _,_,r in quoted})==1 and not re.search(MODEL,words):return
    wave=lift=None
    for i,j,s in narrative:
        if at(i)>shutter:break
        if m:=re.search('招[了招]*手|挥[了挥]*手',s):wave=at(i+m.start())
        if m:=re.search('(?:'+HOLD+r').{0,5}相机',s):
            subject=re.match('(?:然后|接着|这时)?('+MODEL+'|摄影师|照相师)',s)
            if subject and (subject[1]=='我')!=(presenter=='lead'):return
            if re.search('举|抬|端',m[0]):lift=at(i+m.start())
    setting='portrait hall' if re.search(r'学校|校园|小学|幼儿园|班级|毕业|教室|校照',words) else 'portrait studio'
    show=rotation=highlight=None
    degrees=0
    for i,j,s in narrative:
        if at(i)<=shutter or re.search(IGNORE,s):continue
        if show is None and re.search('照片|相片|成片|样片|相纸',s):show=at(i)
        if show is None:continue
        if m:=re.search(r'(?:旋?转|拧|扭)(?!身|头|脸).{0,5}(九十度|半圈|一百八十度|四分之一圈|横过来|横过)',s):
            rotation=at(i+m.start())
            degrees=180 if m[1] in ('半圈','一百八十度') else 90
            if re.search('逆时针|左转|向左|往左',s):degrees=-degrees
        if m:=re.search('领带',s):highlight=at(i+m.start())
    tie=bool(re.search('领带',words))
    events=[]
    angle=chin=0
    for n,(turn,op,i,j,s) in enumerate(commands):
        # "左" belongs to the subject. Its projection in a front view is screen right.
        side=1 if '左' in s else -1 if '右' in s else (1 if angle>=0 else -1)
        limit=at(commands[n+1][2]) if n+1<len(commands) else shutter
        if op=='tilt':
            delta=16 if '点' in s else 24
            if side*angle>0 and re.search('再|更|还|继续',s):delta+=min(15,abs(angle)*.45)
            angle=side*min(74,max(0,angle*side)+delta)
            if re.search(r'耳[朵垂]?.{0,6}(贴|碰|挨|靠).{0,4}肩|歪成直角|头.{0,4}九十度',
                         ''.join(s for k,_,s in narrative if at(i)<at(k)<limit)):
                angle=side*87
        if op=='chin':
            chin=max(-1,min(1,chin+(.58 if re.search('抬|上|高|扬',s) else -.58)))
        if op=='reset':angle=chin=0
        response=min(stop(j)+.025,limit-.32)
        if response<=at(i):return
        span=min(limit-response-.03,.44 if op=='smile' else .72)
        events.append(dict(kind=op,cue=at(i),at=turn['a'],end=limit,response=response,
                           span=span,angle=angle,chin=chin,index=n))
    if degrees>0 and rotation is not None and angle>0:
        clause=next(s for i,j,s in narrative if at(i)<=rotation<at(j))
        if not re.search('顺时针|往右|向右|右转',clause):degrees=-degrees
    directions=[e for e in events if e['kind']!='smile']
    if lift is None or (directions and lift<directions[-1]['response']):
        # A camera already in hand stays at chest level while coaching.
        lift=max(0,shutter-1.65,directions[-1]['response']+.55 if directions else 0)
        lift=min(lift,shutter-.42)
    # The subject may keep talking after a change of angle, but the camera
    # stays with the speaker for each full question and its answer.
    queue=[]
    def cut(a,view,n=-1):
        if 0<=a<sec-.12:queue.append((a,view,n))
    cut(0,'wide')
    if wave is not None and wave<events[0]['at']-.5:
        cut(max(.45,wave-.91),'guide')
        if events[0]['at']>wave+1.63:
            cut(wave+.76,'shoulder')
    for n,e in enumerate(events):
        if e['at']>=lift:continue
        if not n or e['at']!=events[n-1]['at']:
            cut(max(0,e['at']-(.17 if queue and queue[-1][1]=='shoulder' else .74)),'guide',n)
        cut(e['response']-.025,'model',n)
        if abs(e['angle'])>=76 and e['end']-e['response']>1.6 and lift>e['response']+1.33:
            cut(e['response']+.94,'detail',n)
    focus=min(shutter-.22,max(lift+.36,shutter-1.28))
    for v in turns:
        if v['role']==viewer and v['a']<focus:cut(max(0,v['a']-.23),'model')
    # Do not let a final reply or an early mention of the camera move the
    # observer outside the finder at exposure. Follow the last posing cue.
    raising=max(0,lift-.23)
    if focus>raising+.28:
        cut(raising,'raise')
    queue=[b for b in queue if b[0]<focus]
    cut(max(0,focus),'finder')
    if show is not None:cut(max(shutter+.19,show-.06),'print')
    if highlight and rotation and highlight-rotation>1.2:cut(highlight-.09,'inspect')
    beats=[]
    for a,view,n in sorted(queue,key=lambda row:row[0]):
        if beats and a-beats[-1]['at']<.25:a=beats.pop()['at']
        who=presenter if view in ('guide','wide','raise') else viewer
        if beats and beats[-1]['view']==view:
            if n>=0:beats[-1]['round']=n
            continue
        prop='photo' if view in ('print','inspect') else 'camera' if who==presenter or view=='shoulder' else ''
        beats.append(dict(at=a,view=view,subject=who,prop=prop,
                          owner=presenter if prop=='camera' else viewer if prop else 'none',round=n))
    if not beats or next(b for b in reversed(beats) if b['at']<=shutter)['view']!='finder':return
    plan.pop('encounter',None)
    plan['pov']=dict(mode='portrait',place=setting,presenter=presenter,viewer=viewer,events=events,
        turns=turns,click=click,shutter=shutter,lift=lift,wave=wave,tie=tie,show=show,
        rotation=rotation,degrees=degrees,highlight=highlight,
        gestures=sorted({v['kind'] for v in events}|({'wave'} if wave is not None else set())),
        props=['camera']+(['tie'] if tie else [])+(['photo','picture','photograph'] if show else []))
    finish_pov(plan,beats,quoted)
