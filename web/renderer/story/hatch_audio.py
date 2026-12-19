"""Follow each shell, response and flock entrance on the narration clock."""
from .action_audio import instruments, master
import numpy as np
import soundfile as sf


def score_hatch(plan,sr,play,fx):
    speech,_=sf.read('speech.wav')
    d=plan['pov']
    end=plan['seconds']
    music=np.zeros_like(fx)
    rng=np.random.default_rng(271)
    time=np.arange(len(fx))/sr
    note=instruments(music,sr,rng)
    # A little plucked waltz, leaving space for the narrator and the chick.
    beat=.339
    for bar in range(int(end/(beat*3))):
        a=bar*3*beat
        root,triad=[(43,[59,62,67]),(47,[59,62,66]),(48,[60,64,67]),(50,[57,62,66]),
                    (40,[59,64,67]),(45,[57,60,64]),(48,[60,64,69]),(50,[60,62,66])][bar%8]
        note(a,root,.46,.59,'bass',.46)
        note(a,0,.14,.14,'kick')
        for j in [1,2]:
            for n,k in enumerate(triad):note(a+j*beat+n*.011,k,.152,.21,'keys',.35+.14*n)
        for j in range(3):
            if (j+bar)%3!=0:
                key=triad[(bar+j)%3]+12
                note(a+j*beat,key,.143,.34,'lead',.6)
                note(a+j*beat+.12,key,.027,.42,'keys',.23)
    def chirp(at,pitch,pan=.56):
        start=round(at*sr)
        n=min(len(fx)-start,round(.133*sr))
        if n<=0:return
        u=np.arange(n)/n
        phase=2*np.pi*pitch*n/sr*(.83*u+.56*u**2-.44*u**3)
        tone=np.sin(np.pi*u)**1.46*(.041*np.sin(phase)+.006*np.sin(2*phase))
        fx[start:start+n]+=tone[:,None]*np.sqrt([1-pan,pan])
    for e in d['events']:
        k,a,b=e['kind'],e['at'],e['end']
        dur=b-a
        if k=='draw':
            play(a+.09,.55,.032,340,1190)
            for i,key in enumerate([74,78,81,83,86]):note(a+dur*.7+i*.063,key,.18,.52,'lead')
        if k=='tap':
            for i in [.25,.72]:play(a+i*dur,.145,.112,437,246,True)
        if k in ('crack','split','hatch'):
            impact=a+(.12 if k=='hatch' else dur*.19)
            for i in range(7):play(impact+i*.019,.085,.047,1162-i*94,148,True)
            if k=='split':
                play(a+dur*.29,.36,.056,1194,258)
                for i,key in enumerate([67,71,74]):
                    note(impact+.103+i*.058,key+e['depth']*2,.32,.31,'lead')
                play(a+dur*.93,.178,.064,282,97,True)
            if k=='hatch':
                chirp(a+.36,2030)
                chirp(a+.57,1660)
        if k=='lift':
            for i,key in enumerate([69,74,76,78]):note(a+dur*.47+i*.121,key,.17,.65,'lead')
        if k=='nuzzle':
            play(a+.44*dur,.12,.081,730,1217,True)
            note(a+.46*dur,86,.29,.68,'keys')
            chirp(a+.54*dur,1813)
        if k in ('turn','reply','hatch'):
            music*=np.interp(time,[a-.2,a+.03,b-.1,b+.11],[1,.19,.19,1])[:,None]
        if k=='brood':
            for i in range(2*d['layers']):
                cue=a+(.12+i*.73/(2*d['layers']))*min(1.9,dur)
                play(cue,.102,.065,364,650,True)
                chirp(cue+.15,1390+i*116,.24+.48*(i%2))
                note(cue,67+i*2,.26,.34,'lead')
        if k=='rush':
            span=min(1.14,dur*.63)
            play(a+.13,.83,.081,309,1778)
            play(a+.07+span*.71,.37,.16,231,55,True)
            for i in range(12):
                cue=a+.27+i*min(.139,dur/16)
                chirp(cue,1290+258*(i%5),.22+.55*(i%2))
                play(cue,.179,.056,231+i*27,115,True)
    for i,k in enumerate([55,62,71,74,79]):note(end-.77+i*.068,k,.39,.59,'lead',.33+i*.082)
    master(plan,sr,speech,music,fx,time,end)
