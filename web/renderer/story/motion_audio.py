"""Foley follows physical events, even if the shot partition changes."""
import numpy as np
import soundfile as sf


def render_motion_audio(plan):
    mix, rate = sf.read('sound.wav')
    old, _ = sf.read('foley.wav')
    # The stock mix uses a fixed 0.92 effects bus. Preserve its speech and score.
    fx = np.zeros_like(old)
    rng = np.random.default_rng(9157)

    def play(at, seconds, gain, start_hz, end_hz, impact=False):
        left = max(0, round(at * rate))
        count = min(len(fx) - left, round(seconds * rate))
        if count <= 1:
            return
        x = np.arange(count) / count
        # Differently pitched noise and a short, falling fundamental.
        noise = rng.normal(size=count)
        width = min(18 if impact else 48, count)
        air = np.convolve(noise, np.ones(width) / np.sqrt(width), mode='same')
        tone = np.sin(2 * np.pi * seconds * (start_hz * x + (end_hz-start_hz) * x*x/2))
        envelope = (1-np.exp(-520*x))*np.exp(-8*x) if impact else np.sin(np.pi*x)**2
        signal = gain * envelope * (.48*air + (.95 if impact else .14)*tone)
        pan = x * .7 + .15 if not impact else np.full(count,.62)
        fx[left:left+count] += signal[:,None] * np.sqrt(np.stack([1-pan,pan],axis=1))

    def chorus(at, span):
        # Unintelligible crowd texture. Each ripple has its own pitch,
        # envelopes and stereo position. Never synthesize extra words.
        for _ in range(28):
            left=round(rate*(at+rng.uniform(0,.28)*span))
            length=min(len(fx)-left,round(rate*span*rng.uniform(.38,.71)))
            if length<8:continue
            x=np.arange(length)/rate
            hz=rng.uniform(96,242)
            ph=2*np.pi*hz*(x+.002*np.sin(22*x+rng.uniform(0,6))+.021*x*x)
            breath=.18*rng.normal(size=length)
            signal=np.sin(ph)+.65*np.sin(2*ph)+.43*np.sin(3*ph)+.27*np.sin(5*ph)+breath
            env=np.sin(np.pi*np.arange(length)/length)**2*(.66+.34*np.cos(x*rng.uniform(21,41)))
            pan=rng.uniform(0,1)
            fx[left:left+length]+=(.027*signal*env)[:,None]*np.sqrt([pan,1-pan])

    def flourish(at, step):
        # Short brass pickup. Match the tonic of the existing score.
        root=293.665 if plan['mood']=='introspective' else 261.626
        for offset,ratio,beats in ((0,1,.42),(.5,1,.42),(1,1.5,.86),(2,2,1.26)):
            start=round((at+offset*step)*rate)
            count=min(len(fx)-start,round(step*beats*rate))
            if count<4:continue
            x=np.arange(count)/rate
            phase=2*np.pi*ratio*root*(x-.0003*(1-np.exp(-80*x))+.00014*np.sin(31*x))
            env=(1-np.exp(-90*x))*np.exp(-1.7*x)*np.clip((x[-1]-x)/.048,0,1)
            signal=np.sin(phase)+.37*np.sin(2*phase)+.21*np.sin(3*phase)+.12*np.sin(4*phase)
            fx[start:start+count]+=(env*signal)[:,None]*np.array([.037,.032])

    from .prop_state import SPECIAL
    if not any(plan.get(k) for k in SPECIAL):
        # Ordinary action direction has the same physical clock as the prop rig.
        # Keep the transition bus and layer footsteps, handovers and impacts.
        for e in plan.get('cameraTrack',[]):
            if e['kind']=='drop':
                for cue in (e['form'],e['change']):
                    if cue is not None:
                        for n in range(5):play(cue+.10*n,.13,.037,904,343,True)
                for trial in e['trials']:
                    for hit in trial['land']:play(hit,.18,.065,238,86,True)
            elif e['kind']=='section':
                play(e['sink']+.32,.81,.034,292,166)
                if e['air'] is not None:
                    for n in range(7):play(e['air']+.165*n,.14,.036,341+n*31,793,True)
                if e['water'] is not None:play(e['water'],.91,.048,426,173)
            elif e['kind']=='subjective':
                play(max(e['receive'] or e['give']+.7,e['give']+.48),.17,.054,623,342,True)
            elif e['kind'] in ('photo','playback'):
                play(e.get('snap',e.get('record')),.14,.055,822,220,True)
                play(e['play'],.12,.042,426,672,True)
        for shot in plan['shots']:
            if 'coverage' in shot or shot.get('outcome') == 'negated':
                continue
            stage = shot.get('blocking')
            if stage:
                at = stage['begin']
                # Subtitles and syntax may partition a single movement.
                if at != shot['at']:
                    continue
                duration=stage['end']-at
                kind=stage['kind']
                if kind=='walk':
                    if (stage.get('formal') or stage.get('period') and stage.get('proud')) and stage['steps']>=4:
                        flourish(at+.04, duration/stage['steps'])
                    for i in range(stage['steps']):
                        strike=at+i*duration/stage['steps']
                        play(strike,.17,.076,149,58,True)
                        play(strike+.036,.09,.037,742,354,True)
                elif kind=='bow':
                    play(at+.13*duration,.56,.039,550,238)
                elif kind=='extra':
                    if stage.get('point'):
                        play(at+.31*duration,.16,.087,680,1297,True)
                    if stage.get('laugh'):
                        for i in range(4):
                            play(at+(.46+.099*i)*duration,.16,.065,760-45*i,440,True)
                elif kind=='audience':
                    chorus(at,min(2.4,duration))
                    if stage.get('cheer'):
                        for _ in range(26):
                            play(at+duration*rng.uniform(.05,.94),.082,.052,851,410,True)
                elif kind=='halt':
                    play(at,.45,.085,982,184,True)
                    play(at+.045,.39,.051,750,156,True)
                    score,_=sf.read('music.wav')
                    duck=np.interp(np.arange(len(score))/rate,[at-.08,at,at+duration,at+duration+.28],[0,.75,.75,0])[:,None]
                    mix-=score*(.032/np.sqrt(np.mean(score**2)+1e-10))*duck
                elif kind=='recover':
                    play(at+.22*duration,.43,.045,276,580)
                continue
            if shot['action'] in ('move','run') and not shot.get('handling'):
                for at in np.arange(shot['at']+.18,shot['end']-.08,.29 if shot['action']=='run' else .44):
                    play(at,.12,.049,143,66,True)
            for event in shot.get('handling',{}).get('events',[]):
                kind = event['kind']
                at = event['at']
                span = event['end']-at
                if kind in ('release','place','store','sit','close','unpack'):
                    play(at+.78*span,.16,.095,226,76,True)
                elif kind in ('shake','wave','spin'):
                    for n in range(4 if kind=='shake' else 2):
                        play(at+(.27+n*(.13 if kind=='shake' else .26))*span,.13,.055,640,271,kind=='shake')
                elif kind in ('fold','tear','unfold','crumple'):
                    for h in range(4):
                        play(at+(.28+.1*h)*span,.11,.043,827,328,True)
                else:
                    play(at+.42*span,.18,.056,258,576)
        music,_ = sf.read('music.wav')
        fx = old+fx
        if plan.get('actionOnly'):
            from .action_audio import master
            master(plan,rate,None,music,fx,np.arange(len(fx))/rate,plan['seconds'])
        else:
            sf.write('foley.wav',fx,rate,subtype='PCM_24')
            sf.write('sound.wav',mix+.92*(fx-old),rate,subtype='FLOAT')
        return
    if plan.get('pov',{}).get('mode')=='hatch':
        from .hatch_audio import score_hatch
        score_hatch(plan,rate,play,fx)
        return
    if plan.get('pov',{}).get('mode')=='gaits':
        from .gaits_audio import score_steps
        score_steps(plan,rate,play,fx)
        return
    if plan.get('pov',{}).get('mode')=='aside':
        from .aside_audio import score_aside
        score_aside(plan,rate,play,fx)
        return
    if plan.get('pov',{}).get('mode')=='reflection':
        from .reflection_audio import score_memory
        score_memory(plan,rate,play,fx)
        return
    if plan.get('pov',{}).get('mode')=='portrait':
        d=plan['pov']
        score,_=sf.read('music.wav')
        hit=d['shutter']
        duck=np.interp(np.arange(len(score))/rate,[hit-.53,hit-.19,hit+.46,hit+1.04],[0,.89,.89,0])[:,None]
        mix-=score*(.032/np.sqrt(np.mean(score**2)+1e-10))*duck
        sf.write('music.wav',score*(1-duck),rate,subtype='PCM_24')
        if d['wave'] is not None:play(d['wave']-.14,.42,.049,280,640)
        for e in d['events']:
            if e['kind']=='smile':continue
            a=e['response']
            play(a-.02,e['span']*.82,.075,194,672)
            hz=198+abs(e['angle'])*4
            play(a+.65*e['span'],.31,.094,hz,hz*.58,True)
        play(d['lift'],.57,.063,247,720)
        for n in range(2):play(hit-.47+n*.11,.115,.06,1240,1240,True)
        for delta,gain,hz in [(0,.21,1680),(.03,.16,532),(.103,.19,957),(.153,.133,370)]:
            play(hit+delta,.148,gain,hz,hz*.24,True)
        if d['show'] is not None:play(d['show']-.08,.57,.091,1385,344)
        if d['rotation'] is not None:
            play(d['rotation']-.09,.79,.093,211,1451)
            play(d['rotation']+.74,.24,.089,276,130,True)
        if d['highlight'] is not None:
            for n,hz in enumerate([740,987,1480]):play(d['highlight']+.08*n,.78,.074,hz,hz,True)
    elif 'pov' in plan:
        # Foley follows each object, not the arbitrary number of camera cuts.
        for v in plan['pov']['events']:
            paper=v['kind'] in ('read','cord','blank','complete')
            for a in (v['cue'],v.get('flip')):
                if a is None:continue
                play(a-.03,.24,.067 if paper else .103,441,137)
                if paper:
                    play(a+.18,.23,.06,1304,572)
                    play(a+.42,.12,.058,277,126,True)
                else:
                    play(a+.44,.27,.083,229,98,True)
            if 'fill' in v:
                for n,freq in enumerate((740,988)):
                    play(v['fill']+.103*n,.61,.089,freq,freq,True)
            if 'follow' in v:
                a=v['follow']
                play(a+.09,.39,.092,256,87,True)
        last=plan['pov']['events'][-1]
        if 'follow' in last:
            a=last['follow']
            score,_=sf.read('music.wav')
            duck=np.interp(np.arange(len(score))/rate,[a-.58,a-.16,a+.78,a+1.31],[0,.87,.87,0])[:,None]
            mix-=score*(.032/np.sqrt(np.mean(score**2)+1e-10))*duck
            sf.write('music.wav',score*(1-duck),rate,subtype='PCM_24')
    if 'disguise' in plan:
        score,_=sf.read('music.wav')
        duck=np.zeros((len(score),1))
        for v in plan['disguise']['scenes']:
            for a in v.get('strikes',[]):
                play(a,.16,.108,266,95,True)
                play(a+.015,.48,.064,1550,1330,True)
                play(a+.025,.35,.038,2230,2080,True)
            for k in ('wear','remove','emerge'):
                if k in v:
                    a=v[k]
                    play(a-.12,.39,.098,284,682)
                    play(a+.08,.36,.092,331,720,True)
                    play(a+.21,.27,.072,538,920,True)
            for k in ('land','sit','hit'):
                if k in v:
                    a=v[k]+(.24 if k=='sit' else 0)
                    play(a-.22,.23,.08,420,146)
                    play(a,.39,.18,159,58,True)
                    play(a+.07,.19,.076,249,127,True)
            if 'jump' in v:
                play(v['jump']-.16,.57,.085,670,91)
            if v.get('water'):
                for k in ('emerge','sink'):
                    if k not in v:continue
                    a=v[k]+(.1 if k=='sink' else -.21)
                    play(a,.67,.133,336,104)
                    for i in range(9):
                        pitch=rng.uniform(411,903)
                        play(a+.14+.074*i,.17,.041,pitch,pitch*1.45,True)
            if 'twin' in v:
                a=v['twin']
                for p in (82,123,164):play(a+.06,.98,.121,p,p-34,True)
                end=v.get('pop',v['end'])
                start=min(a,v.get('point',v.get('look',a)))
                if start<end:
                    part=np.interp(np.arange(len(score))/rate,[start-.16,start+.2,end,end+.55],[0,.82,.82,0])[:,None]
                    duck=np.maximum(duck,part)
            if 'blink' in v:
                play(v['blink']+.11,.21,.093,960,355,True)
                play(v['blink']+.21,.2,.075,356,1042,True)
            if 'pop' in v:
                a=v['pop']
                play(a,.34,.36,231,63,True)
                play(a+.024,.88,.29,112,31,True)
                play(a,.48,.22,337,50)
                for i,p in enumerate([960,740,560,331]):
                    play(a+.58+.124*i,.49,.092,p,p*.89,True)
        if np.any(duck):
            mix-=score*(.032/np.sqrt(np.mean(score**2)+1e-10))*duck
            sf.write('music.wav',score*(1-duck),rate,subtype='PCM_24')
    if 'fixtures' in plan:
        d=plan['fixtures']
        if 'cash' in d:
            for i in range(4):
                play(d['cash']['a']+.19+i*.075,.16,.072,875,351)
        at=d['detach']['a']
        play(at,.22,.105,655,184,True)
        play(at+.059,.36,.065,1081,957,True)
        play(at+.1,.4,.042,840,172)
        if 'transfer' in d:
            play(d['transfer']['b'],.17,.084,426,143,True)
        if 'impact' in d:
            hit=d['impact']['a']
            play(hit,.3,.085,853,126,True)
            play(hit+.41,.51,.127,887,806,True)
            play(hit+.63,.28,.068,1187,918,True)
        if 'fire' in d:
            at=d['fire']
            play(at-.21,.91,.133,596,115)
            end=d['rooms'][1]['at'] if len(d['rooms'])>1 else plan['seconds']
            for a in np.arange(at,end-.2,.09):
                play(a,.19,.032,419,94,True)
            play(end-.12,.29,.086,214,76,True)
        if 'switch' in d:
            play(d['switch']+.26,.11,.124,1168,394,True)
            play(d['switch']+.33,.16,.076,714,106,True)
        if 'light' in d:
            play(d['light'],.36,.09,172,91,True)
        if 'many' in d:
            at=d['many']
            for i,n in enumerate([494,622,740,988]):
                play(at+.12*i,.81,.069,n,n,True)
            # Hush the backing track from arrival through the switch click.
            score,_=sf.read('music.wav')
            arrival=d['rooms'][-1]['at']
            start=max(arrival,at-3)
            if at-start>.55:
                duck=np.interp(np.arange(len(score))/rate,[start-.18,start,at,at+.62],[0,.84,.84,0])[:,None]
                mix-=score*(.032/np.sqrt(np.mean(score**2)+1e-10))*duck
                sf.write('music.wav',score*(1-duck),rate,subtype='PCM_24')
    if 'conversation' in plan:
        d=plan['conversation']
        box=d.get('container')
        if box:
            for at in (box['a'],d.get('back')):
                if at is not None:
                    play(at+.39,.32,.096,212,81,True)
                    if box['kind']=='pot':
                        play(at+.41,.58,.044,667,643,True)
        if 'pass' in d:
            at=d['pass']['b']
            play(at-.44,.35,.049,450,850)
            play(at,.13,.061,295,196,True)
            if d['pass']['kind'] in ('salt','pepper'):
                for tick in np.arange(at+.64,min(at+4.1,d.get('ring',30),d.get('drop',{}).get('a',30)),.23):
                    play(tick,.124,.045,872,309)
        if 'ring' in d:
            play(d['ring']-.13,.49,.086,875,875,True)
            play(d['ring']+.08,.64,.068,1310,1310,True)
        if 'drop' in d:
            at=d['drop']['a']
            if d['drop']['throw']:
                play(at-.04,.39,.061,913,231)
                play(at+.79,.17,.055,535,240,True)
            play(at+.58,.29,.095,913,368,True)
        if 'pull' in d:
            play(d['pull']['a'],.25,.092,397,148,True)
        if d.get('status',{}).get('negative'):
            at=d['status']['a']
            play(at,.62,.128,156,43,True)
            # Duck only the score for a short reaction hold, never the speech.
            score,_=sf.read('music.wav')
            clock=np.arange(len(score))/rate
            duck=np.interp(clock,[at-.24,at,at+2,at+2.59],[0,.93,.93,0])[:,None]
            mix-=score*(.032/np.sqrt(np.mean(score**2)+1e-10))*duck
            sf.write('music.wav',score*(1-duck),rate,subtype='PCM_24')
    if 'encounter' in plan:
        events=plan['encounter']
        def shutter(at):
            play(at,.08,.11,1550,570,True)
            play(at+.024,.11,.08,591,180,True)
            play(at+.108,.09,.11,1130,243,True)
            play(at+.143,.19,.056,305,98,True)
        if events['click']:
            shutter(events['click'][0]+.02)
        for s in events['scenes']:
            at=s['at']
            if s['kind'] in ('follow','activity') and at>0:
                play(at-.18,.32,.064,260,847)
            if s['kind']=='follow':
                for step in np.arange(at+.2,s['end']-.22,.41):
                    play(step,.17,.052,201,83,True)
                    if step>s['notice']:play(step+.13,.13,.032,320,142,True)
            if s['kind']=='threshold':
                if s['delay'] is not None:
                    for n in range(4):
                        play(s['delay']-.19+n*.212,.094,.047,1212 if n%2 else 826,671,True)
                if s['opening'] is not None:
                    play(s['opening'],.12,.077,466,175,True)
                    play(s['opening']+.04,.51,.035,326,512)
                    play(s['opening']+.51,.21,.07,197,75,True)
            if s['kind']=='activity' and s.get('art'):
                for a in np.arange(at+.25,min(s['end'],(events['click'] or [s['end']])[0])-.2,.24):
                    play(a,.19,.028,810,1400)
            if s['kind']=='viewfinder':
                shutter(s['end']-min(1.6,(s['end']-at)*.5))
    if 'memory' in plan:
        m=plan['memory']
        for cue in ('start','now','uniform','turn'):
            if m[cue] is not None and 0<m[cue]<plan['seconds']:
                play(m[cue]-.19,.38,.047,281,990)
        for cue,freq in [('hat',220),('badge',885),('call',658)]:
            if m[cue] is not None:
                play(m[cue],.22,.066,freq,.92*freq,True)
        if m['task'] is not None:
            play(m['task']+.15,.58,.046,160,570)
            play(m['task']+1.28,.25,.064,274,135,True)
            play(m['task']+1.33,.29,.035,1046,1030,True)
        if m['walk'] is not None:
            for at in np.arange(m['walk']+.25,m['call'] or m['turn'] or plan['seconds'],.4):
                play(at,.22,.047,133,67,True)
    if 'support' in plan:
        scene = plan['support']
        remove = scene['release']
        # A low surf bed cuts out with the water. Everything after it is dry.
        t = 0
        while t < remove:
            play(t,min(2.65, remove-t),.026,86,59)
            for i in range(3):
                at=t+.45+i*.19
                if at+.13<remove:
                    play(at,.13,.015,340+i*50,780+i*100)
            t += 1.79
        play(remove-.16,.45,.068,930,164)
        play(remove+.04,.48,.057,159,52,True)
        if scene['air'] is not None:
            play(scene['air']-.15,1.68,.038,254,113)
        play(scene['onset']-.17,.83,.04,510,186)
        if scene['land'] is not None:
            at=scene['land']
            play(at,.5,.127,146,51,True)
            play(at+.045,.3,.03,330,130)
        if scene['measure'] is not None:
            end=min(plan['seconds']-.68,scene['measure']+3.4)
            play(end,.39,.045,960,936,True)
    for event in plan.get('trajectory',{}).get('events',[]):
        at = event['trigger']
        if event['kind']=='throw':
            play(at-.18,.51,.082,530,110)
        elif event['kind']=='flight':
            play(at-.12,.92,.08,290,49)
        elif event['kind']=='comparison':
            play(at,.16,.07,935,620,True)
        elif event['kind']=='flow':
            play(at-.51,1.68,.042,176,101)
        elif event['kind']=='suspended':
            play(at,.61,.036,1150,970,True)
        elif event['kind']=='contact':
            play(at,.78,.142,131,39,True)
            for i in range(10):
                play(at+.075*i,.132,.047-.002*i,630-32*i,174,True)
    # A sequence with no physical contact can have zero replacement cues.
    # Leave the original score, speech and transition track intact in that case.
    if not np.any(fx):
        return
    fx[-rate//8:] *= np.linspace(1,0,rate//8)[:,None]
    sf.write('foley.wav', fx, rate, subtype='PCM_24')
    sf.write('sound.wav', mix+.92*(fx-old), rate, subtype='FLOAT')
