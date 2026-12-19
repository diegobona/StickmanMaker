"""Choose coverage from ordered source events. These are shot intervals, never
project presets. The source clock, attribution and cut list are read-only."""
import math
import re
from .mandarin import HAN, clauses
from .prop_state import SPECIAL, PENDING

PORTABLE = {
    'key':'key','coin':'coin','ticket':'admission-tickets','card':'credit-card',
    'pen':'pen','pencil':'pencil','book':'closed-book','apple':'red-apple',
    'cookie':'cookie','biscuit':'cookie','cake':'shortcake','bread':'bread',
    'cupcake':'cupcake','peach':'peach','phone':'mobile-phone','camera':'camera',
    'ball':'soccer-ball','letter':'envelope','bottle':'baby-bottle',
}
FALLING = {'sheet':'sheet','paper':'sheet','page':'sheet','tissue':'sheet',
           'feather':'feather','leaf':'fallen-leaf','stone':'rock','rock':'rock',
           'coin':'coin','apple':'red-apple','ball':'ball','marble':'ball','bead':'ball'}
FOOD={'cookie','biscuit','cake','apple','peach','bread','cupcake'}
COLORS={'silver','gold','golden','red','blue','green','yellow','orange','white','black'}
POLARITY={'not','never','without','neither','avoid','refuse','no','cannot','dont','didnt','wont','cant'}
EYES={'you','your','youre','yours','yourself'}
HANDS={'hand','palm','finger','fingertip'}
CLOCKS={'drop','section','subjective','playback','photo'}


class Source:
    def __init__(self,plan,analysis=None):
        from .planner import parse
        self.plan=plan
        self.ws=plan['words']
        self.n=len(self.ws)
        self.raw=[re.sub('[^a-z0-9]','',w['w'].lower()) for w in self.ws]
        self.lemma,_,_,self.neg,*_=analysis or parse(self.ws)
        self.terms=[{w,l} for w,l in zip(self.raw,self.lemma)]
        self.ends={i+1 for i,w in enumerate(self.ws) if re.search(r'[.?!;]["”]?$',w['w'])}
        self.native=[]
        if plan.get('speechWords'):
            self.native=plan['speechWords']

    def has(self,terms,a=0,b=None):
        return any(self.terms[i]&terms for i in range(max(0,a),min(self.n,self.n if b is None else b)))

    def denied(self,i):
        for k in range(i-1,max(-1,i-6),-1):
            if k+1 in self.ends or self.ws[k]['w'].endswith(',') or self.raw[k] in ('but','then','and'):break
            if k in self.neg or self.raw[k] in POLARITY:return True
        return False

    def find(self,terms,a=0,b=None,positive=True):
        return next((i for i in range(max(0,a),min(self.n,b if b is not None else self.n))
                     if self.terms[i]&terms and (not positive or not self.denied(i))),None)

    def sentence(self,i):
        return max([0]+[x for x in self.ends if x<=i]),min([self.n]+[x for x in self.ends if x>i])

    def actual(self,i):
        """Do not stage a proposed or negated action as an accomplished one."""
        a,b=self.sentence(i)
        return not (self.denied(i) or '?' in self.ws[b-1]['w'] or self.has(PENDING,a,i))

    def at(self,i,pattern=''):
        t=self.ws[i]['a']
        # Translations can reorder words. Prefer the matching native syllable
        # inside the very same clause. Never borrow a cue from the next line.
        if pattern and self.native:
            for a,b in clauses(self.native):
                if self.native[a]['a']-1e-5 <= t < self.native[b-1]['b']-1e-5:
                    line=''.join(HAN.search(w['word'])[0] for w in self.native[a:b])
                    match=re.search(pattern,line)
                    if match:return self.native[a+match.start()]['a']
        return t

    def bound(self,i,j):
        shots=self.plan['shots']
        first=next(k for k,s in enumerate(shots) if s['stop']>i)
        last=next(k for k,s in enumerate(shots) if s['stop']>j)
        return first,last

    def add(self,kind,i,j,**details):
        first,last=self.bound(i,j)
        shots=self.plan['shots'][first:last+1]
        if any('coverage' in s for s in shots):return
        if kind!='subjective' and any(e['kind']=='speech' and e['a']<shots[-1]['end'] and e['b']>shots[0]['at']
                                       for e in self.plan['attribution']['events']):return
        # Bound to the episode. A short spoken clause may share a lens with
        # several neighbours, but a protected contact is never interrupted.
        track=self.plan.setdefault('cameraTrack',[])
        for s in shots:s['coverage']=len(track)
        track.append(dict(kind=kind,first=first,last=last,at=shots[0]['at'],end=shots[-1]['end'],**details))

    def objects(self,vocab,a,b):
        for i in range(max(0,a),min(self.n,b)):
            name=self.lemma[i] if self.lemma[i] in vocab else self.raw[i]
            if name in vocab:yield i,name


def drops(src):
    """A shared baseline for two released objects. A change of form preserves
    object identity. Use explicitly narrated order before a drag estimate."""
    release={'release','drop','let','unclench'}
    shapes={'crumple','squeeze','scrunch','compress','wad','roll'}
    airborne={'land','fall','float','ground','floor','hit','drop'}
    for k in range(src.n):
        if not src.terms[k]&release or not src.actual(k):continue
        if src.raw[k]=='let' and not src.has({'go'},k+1,k+4):continue
        a=max(0,k-40)
        b=min(k+29,src.n)
        candidates=list(src.objects(FALLING,a,k+7))
        if not candidates or not src.has({'both','two','pair','together','compare','same'},a,b):continue
        if not src.has(airborne,k+1,b):continue
        shape=src.find(shapes,a,k+2)
        if shape is not None and not src.actual(shape):shape=None
        distinct=[]
        for pos,key in candidates:
            value=FALLING[key]
            if value=='ball' and shape is not None and pos>shape and 'sheet' in distinct:continue
            if value not in distinct:distinct.append(value)
        if not distinct or len(distinct)>2:continue
        if len(distinct)==1 and not src.has({'two','pair','both'},a,k+6):continue
        items=(distinct*2)[:2]
        if shape is not None and 'sheet' not in items:shape=None
        start=src.sentence(candidates[0][0])[0]
        side=0 if shape is not None and src.has({'left','first'},shape-3,shape+5) else 1
        again=src.find(shapes,k+2,b)
        if again is not None and ('sheet' not in items or not src.actual(again)):again=None
        extra=src.find({'release','drop','let'},k+2,b)
        if extra is not None and not src.actual(extra):extra=None
        if extra is not None and src.raw[extra]=='let' and not src.has({'go'},extra,extra+4):extra=None
        if again is not None and not src.has({'sheet','paper','other','too','also','second'},again-3,again+7):again=None
        change=src.at(again,'揉|捏|压') if again is not None else None
        split=again or extra or b
        ends=[]
        for h in range(k+1,min(src.n,(again or extra or k)+28)):
            if src.terms[h]&(airborne|{'air','drag','shape','same','together','slowly','weight','weigh','resistance'}):
                ends.append(src.sentence(h)[1]-1)
        if not ends:continue
        end=ends[-1]
        form=src.at(shape,'揉|捏|压') if shape is not None else None
        if form is not None and items[side]!='sheet':continue
        def trial(i,limit,when,compact):
            hit=src.find({'land','hit','touch','reach'},i+1,limit)
            air=[x in ('sheet','fallen-leaf','feather') and h not in compact for h,x in enumerate(items)]
            order=src.find({'first','earlier','before'},i+1,limit)
            even=src.find({'together','simultaneously'},i+1,limit)
            slow=None if air[0]==air[1] else air.index(True)
            if order is not None:
                for p in range(order-1,max(i,order-8),-1):
                    if src.terms[p]&{'left','right'}:
                        slow=1 if src.raw[p]=='left' else 0
                        break
                    if src.terms[p]&{'ball','wad'} and compact:
                        slow=1-compact[0]
                        break
                    desc=FALLING.get(src.lemma[p])
                    if desc and items.count(desc)==1:
                        slow=1-items.index(desc)
                        break
            if even is not None and order is None:slow=None
            impact=src.at(hit,'落地|触地|碰到') if hit is not None else when+1
            flight=max(.7,min(1.75,impact-when+.10))
            floating=src.find({'float','flutter','drift','glide'},i+1,limit)
            delay=min(3.8,max(.65,flight*1.12,(src.at(floating,'飘')+.46-when-flight) if floating else 0))
            if change and when<change:delay=min(delay,max(.42,change-1.62-when-flight))
            return dict(at=when,land=[when+flight+(delay if slow==h else 0) for h in range(2)])
        compact=[side] if form is not None else []
        trials=[trial(k,split,src.at(k,'松手|放手|松开|落下'),compact)]
        if again is not None or extra is not None:
            next_start=extra if extra and extra>split-1 else src.find({'land','release','drop'},split+1,end+1)
            if next_start is not None:
                when=src.at(next_start,'松手|放手|松开')
                if src.has({'land'},next_start,next_start+1):when-=1.0
                if when>max(trials[0]['land'])+1.1 and (not change or when>change+.6):
                    trials.append(trial(next_start,end+1,when,[0,1] if change is not None else compact))
        if max(trials[-1]['land'])>src.plan['shots'][src.bound(start,end)[1]]['end']-.14:continue
        src.add('drop',start,end,items=items,side=side,form=form,change=change,trials=trials)
        return


def immersion(src):
    vessels={'cup','glass','jar','beaker','tumbler','container'}
    for i,_ in src.objects(vessels,0,src.n):
        lo=max(0,i-18)
        hi=min(src.n,i+62)
        if not src.has({'water','underwater','submerge','liquid'},lo,hi):continue
        invert=src.find({'invert','upside','inverted','overturn'},lo,hi)
        if invert is None:continue
        sink=src.find({'dip','submerge','immerse','lower','plunge','sink','push'},invert,hi)
        if sink is None or not src.actual(sink) or not src.actual(invert):continue
        vent=src.find({'tilt','tip','angle','rotate'},sink+1,hi)
        if vent is not None and not src.actual(vent):vent=None
        bubbles=src.find({'bubble','escape','leak','vent'},(vent or sink)+1,hi)
        if bubbles is not None and not src.actual(bubbles):bubbles=None
        if vent is None and bubbles is None and not src.has({'trapped','trap','dry'},lo,hi):continue
        if vent is None and src.has({'tilt','tip','rotate'},sink+1,hi):bubbles=None
        pad=src.find({'paper','tissue','napkin','towel','cloth','sponge','cotton'},lo,invert)
        load=src.find({'place','pack','put','push','press','tuck','stuff','insert'},lo,invert)
        end=max(j for j in range(sink,hi) if src.terms[j]&(vessels|{'dry','wet','air','water','bubble','escape','inside'}) or j==sink)
        end=src.sentence(end)[1]-1
        onset=src.at(vent,'倾斜|歪|侧转|倾') if vent is not None else None
        air=src.at(bubbles,'气泡|冒|空气') if bubbles is not None else None
        fill=src.find({'enter','rush','fill','flow','flood','pour'},(bubbles or vent or sink)+1,end+1)
        if fill is not None and src.has({'out'},fill,fill+3):
            fill=src.find({'enter','rush','fill','flow','flood','pour'},fill+1,end+1)
        wet=src.find({'wet','soak','damp'},sink+1,end+1)
        if wet is not None and not src.actual(wet):wet=None
        if fill is not None and not src.actual(fill):fill=None
        if air is None and onset is not None and (fill or wet):air=onset+.75
        water=max(air+.32,src.at(fill,'涌|进|流') if fill else air+.67) if air is not None and (fill or wet) else None
        src.add('section',src.sentence(min(i,pad if pad is not None else i))[0],end,
                pad=pad is not None,load=src.at(load,'塞|压|放|装') if load is not None else None,
                invert=src.at(invert,'倒|翻'),sink=src.at(sink,'压|浸|放|沉'),tilt=onset,
                air=air,water=water,wet=max(water+.32,src.at(wet,'湿|浸')) if wet and water else None,
                recap=bool(wet and src.has({'air','gas','trap','pressure'},wet+1,end+1)))
        return


def subjective(src):
    """A live participant sees the presenter, never the back of their own head.
    An actual line from the viewer gets its own reverse angle."""
    for i,v in src.objects(PORTABLE,0,src.n):
        lo=max(0,i-22)
        hi=min(src.n,i+57)
        if not src.has(EYES,lo,i+2) or not src.has({'me','my','i'},lo,i+6):continue
        if not src.has(HANDS,lo,hi) or not src.has({'look','see','watch','face','opposite','across'},lo,i+4):continue
        # Find an observer's actual hand, not figurative possession or a request.
        exchange=None
        for k in range(i,hi):
            if not src.terms[k]&{'drop','put','place','pass','hand','give','lay','slip'} or not src.actual(k):continue
            if src.raw[k]=='hand' and src.raw[k-1] in ('my','your','the','a','out'):continue
            if (src.has({'your','you'},k+1,k+9) and src.has({'i','we'},k-5,k+1)
                and src.has(HANDS|{'you'},k+1,k+10)):
                exchange=k
                break
        if exchange is None:continue
        paired=src.has({'two','both','pair','other'},i-4,exchange)
        select=src.find({'point','choose','select','pick'},i+1,exchange)
        palm=src.find({'palm','hand'},exchange+1,exchange+10)
        ready=src.find({'extend','stretch','open','hold'},select or i,exchange)
        lean=src.find({'lean','closer','whisper'},exchange,hi)
        behind=src.find({'behind'},exchange+1,hi)
        target=src.find({'case','chest','box','bag','backpack','package','book','door'},behind-3,behind+5) if behind else None
        if target and src.denied(target):target=None
        colors=[]
        for j in range(max(0,i-2),exchange):
            color=next((x for x in (src.raw[j],src.lemma[j]) if x in COLORS),'')
            if color and color not in colors:colors.append(color)
        chosen=1 if paired else 0
        if select:
            focus=src.find({'point'},select,exchange) or select
            desc=src.find(COLORS|{'left','right','first','second'},focus,exchange)
            if desc and paired:
                key=src.raw[desc]
                if key in ('left','first'):chosen=0
                elif key in ('right','second'):chosen=1
                else:chosen=colors.index(key) if len(colors)==2 and key in colors else 1
            select=focus
        if len(colors)<2 and paired:
            other='silver' if colors in (['gold'],['golden']) else 'gold' if v in ('coin','key') else 'red' if colors==['blue'] else 'blue'
            colors=[other,colors[0] if colors else ('silver' if v in ('coin','key') else 'red')]
        start=src.sentence(i)[0]
        for j in range(i-1,lo-1,-1):
            if src.terms[j]&EYES:start=src.sentence(j)[0]
        end=src.sentence((target or palm or exchange))[1]-1
        for j in range(end+1,hi):
            if src.terms[j]&{'then','afterwards','later','tomorrow','meanwhile'}:break
            if src.terms[j]&(EYES|{'me','whisper','ask','reply','say','lean'}):
                end=src.sentence(j)[1]-1
        src.add('subjective',start,end,item=PORTABLE[v],count=2 if paired else 1,colors=colors[:2],
                chosen=chosen,show=src.at(i,'钥匙|硬币|卡片|票|笔|苹果|书|饼干'),
                select=src.at(select,'指|挑|选') if select else None,
                ready=src.at(ready,'伸|张开|摊开') if ready else None,
                give=src.at(exchange,'放|递|交|丢|落|给'),receive=src.at(palm,'手心|掌心|手掌') if palm else None,
                lean=src.at(lean,'凑|靠近|倾身') if lean else None,
                reveal=src.at(target,'箱|盒|包|书|门') if target else None,
                target={'book':'closed-book','bag':'backpack','backpack':'backpack','door':'door'}.get(
                    src.lemma[target],'package') if target else '')
        return


def recording(src,duo):
    """Separate what was recorded from what the observer knows at playback."""
    for i in range(src.n):
        if not src.terms[i]&{'record','recording','film','filming','camera','cctv','footage'} or src.denied(i):continue
        play=src.find({'play','playback','replay','rewind','review','watch','rewatch'},i+1,i+41)
        if play is None or not src.actual(play) or not src.actual(i):continue
        if not src.has({'clip','footage','video','tape','recording','replay','playback'},play-2,play+6):continue
        lo=max(0,i-28)
        hi=min(src.n,play+35)
        self_view=src.find({'myself','ourselves'},play,hi)
        witness=src.find({'sister','brother','friend','father','mother','dad','mom','partner','guest'},play,hi)
        reveal=self_view or witness
        reach=src.find({'hand','arm','reach','grab','take','lift','remove'},i+1,play)
        if reach is None or not reveal or not src.actual(reach) or not src.actual(reveal):continue
        if not self_view and not duo:continue
        objects=[(j,w) for j,w in src.objects(PORTABLE,lo,hi) if w not in ('phone','camera') and not src.denied(j)]
        if not objects:continue
        pos,key=next(((j,w) for j,w in objects if j>play),objects[0])
        intro=next(j for j,w in objects if w==key)
        result=src.find({'eat','bite','devour','swallow','chew','finish'},reveal,hi)
        empty=src.find({'empty','return','back','gone','disappear'},reveal+1,hi)
        hint=src.find({'hat','cap','shirt','sleeve','glasses','watch','pajamas'},play,reveal)
        end=src.sentence(max(reveal,pos,result or 0,empty or 0))[1]-1
        start=src.sentence(min(i,intro))[0]
        device=src.find({'camera','phone','smartphone','tablet'},start,i)
        vanish=src.find({'vanish','disappear','missing','eat','steal','stolen'},start,i)
        src.add('playback',start,end,record=src.at(i,'录|拍'),reach=src.at(reach,'手|伸|拿|抓'),
                setup=src.at(device,'手机|相机|摄像机') if device else None,
                vanish=src.at(vanish,'消失|不见|吃|偷') if vanish is not None else None,
                play=src.at(play,'点开|回放|重放|播放|打开'),reveal=src.at(reveal,'自己|朋友|妹妹|哥哥|爸爸|妈妈'),
                clue=src.at(hint,'帽|衣|袖|眼镜') if hint else None,who='lead' if self_view else 'guest',
                hint=src.lemma[hint] if hint else '',
                item=PORTABLE[key],dish=key in FOOD,
                eat=src.at(result,'吃|咬|吞') if result and key in FOOD else None,
                result=src.at(empty,'空|还|放回') if empty else None)
        return


def photograph(src,duo):
    # A photo is a captured point of view. Its contents are not the person
    # holding the print. Reserve only the capture and the subsequent inspection.
    photos={'photo','photograph','picture','snapshot','portrait'}
    snap=src.find(photos)
    if snap is None or not src.actual(snap) or not src.has({'take','took','shoot','capture','snap'},snap-5,snap+1):return
    seen=src.find(photos,snap+1,snap+28)
    if not seen or not src.actual(seen):return
    detail=src.find(HANDS|{'face','wave','smile','person','friend','dad','mom'},seen+1,seen+21)
    if not detail or not src.actual(detail):return
    end=src.sentence(detail)[1]-1
    start=src.sentence(snap)[0]
    for i in range(start-1,max(-1,start-7),-1):
        if src.terms[i]&{'aim','point','frame'}:start=src.sentence(i)[0];break
    guest=src.has({'dad','mom','father','mother','friend','sister','brother','he','she'},start-29,end+1)
    if guest and not duo:return
    src.add('photo',start,end,snap=src.at(snap,'拍|照片'),play=src.at(seen,'照片|相片'),
            reveal=src.at(detail,'手|脸|爸爸|妈妈|朋友'),
            outside=src.has({'sky','garden','outdoors','outside','sun','cloud','park','tree'},start-20,end+1),
            edge=src.has({'bottom','high','edge','sky','lower'},start,detail),
            hands=src.has(HANDS,seen,end+1),who='guest' if guest else 'lead')


def direct_camera(plan,cast,analysis=None):
    if any(plan.get(k) for k in SPECIAL):return
    src=Source(plan,analysis)
    drops(src)
    immersion(src)
    recording(src,cast['spec']['dialogue'])
    if cast['spec']['dialogue']:
        subjective(src)
    photograph(src,cast['spec']['dialogue'])
    for k,event in enumerate(plan.get('cameraTrack',[])):
        if event['kind'] not in CLOCKS or not 0<=event['at']<event['end']<=plan['seconds']:
            raise ValueError('invalid camera interval')
        if any(not math.isfinite(v) for v in event.values() if type(v) is float):
            raise ValueError('invalid camera cue')
        if any(s.get('coverage')!=k for s in plan['shots'][event['first']:event['last']+1]):
            raise ValueError('camera overlap')


def audit_camera(plan,rows,report):
    """Check first visible frames, not only scheduled cues. Preserve unrelated
    diagnostics. Missing beats are reviewable. Spoilers violate the timeline."""
    # saveMotionReport rounds to milliseconds; allow exactly its quantization
    # error, never enough to forgive a frame of premature disclosure.
    precision=.000501
    for e in plan.get('cameraTrack',[]):
        kind=e['kind']
        marks={}
        for row in rows[e['first']:e['last']+1]:
            for key,m in row.get('evidence',{}).items():
                if m['frames'] and 0<=m['xMin']<=m['xMax']<=540 and 0<=m['yMin']<=m['yMax']<690:
                    marks[key]=min(marks.get(key,math.inf),m['first'])
        missing=[]
        def expect(key,at=None,delay=None,until=None):
            start=e['at'] if at is None else at
            stop=min(e['end'],until if until is not None else e['end'])
            if delay is not None:stop=min(stop,start+delay+1/30)
            if not start-precision<=marks.get(key,math.inf)<=stop+precision:missing.append(key)
        if kind=='drop':
            for i,name in enumerate(('left','right')):
                expect(name+'Held',until=e['trials'][0]['at'])
                form=e['form'] if e['side']==i else e['change']
                if form is not None:expect(name+'Compact',form,.65)
                for n,trial in enumerate(e['trials'],1):
                    expect(name+'Down'+str(n),trial['land'][i],.001)
        if kind=='section':
            expect('trapped',e['sink'],until=e['water'])
            if e['air'] is not None:expect('bubbles',e['air'],.2)
            if e['water'] is not None:expect('flooded',e['water'],.05)
            if e['pad']:
                expect('dry',until=e['water'])
                if e['wet'] is not None:expect('wet',e['wet'],.55)
        if kind=='subjective':
            expect('eyes')
            expect('choice',until=e['give'])
            if e['count']==2:expect('option',until=e['give'])
            if e['select'] is not None:expect('point',e['select'],until=e['give'])
            expect('received',e['receive'] or e['give'],.8)
            if e['target']:expect('target',e['reveal'],.55)
        if kind=='playback':
            expect('setup',until=e['record'])
            expect('anonymous',e['reach'],until=e['play'])
            expect('playback',e['play'],.1)
            if e['clue'] is not None:expect('clue',e['clue'],until=e['reveal'])
            expect('identity',e['reveal'],.1)
            if e['result'] is not None:expect('result',e['result'],1.4)
        if kind=='photo':
            expect('capture',until=e['play'])
            expect('print',e['play'],.1)
            expect('detail',e['reveal'],.6)
        for key in ('identity','target','detail'):
            if key in marks and (e.get('reveal') is None or marks[key]<e['reveal']-precision):
                raise ValueError('early camera reveal')
        report.setdefault('camera',[]).append(dict(kind=kind,first=e['first']+1,last=e['last']+1,
                                                   seen=marks,missing=missing))
        warnings=report.setdefault('warnings',[])
        if missing:
            warnings.append(dict(code='camera_gap',shot=e['first']+1,term=kind))
            continue
        # Only supersede fallback diagnostics for work the new view actually
        # performed. Retain unknown objects, conflicts and all other warnings.
        proved=set()
        if kind=='drop':
            proved.update(('approximate_gesture',w) for w in ('fall','float','drop'))
            proved.add(('unresolved_object','height'))
            if 'sheet' in e['items']:proved.add(('missing_prop','paper'))
        elif kind=='section':
            if e['tilt'] is not None:proved.add(('approximate_gesture','tilt'))
            if 'dry' in marks:proved.update(('missing_prop',w) for w in ('paper','paper towel','tissue'))
        elif kind=='subjective':
            if 'target' in marks:proved.add(('spatial_approximation','behind'))
            if e['lean'] is not None:proved.add(('approximate_gesture','lean'))
        elif kind=='playback':
            proved.add(('unresolved_object','video'))
            if e['dish']:proved.add(('unresolved_object','plate'))
        elif kind=='photo':
            proved.add(('approximate_gesture','camera'))
        warnings[:]=[w for w in warnings if not (e['first']<(w.get('shot') or 0)<=e['last']+1
                      and (w['code'],w.get('term')) in proved)]
