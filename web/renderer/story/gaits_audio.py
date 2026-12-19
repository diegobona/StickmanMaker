"""An original percussive loop with foot or palm foley at each belt contact."""
from .action_audio import instruments, master
import numpy as np
import soundfile as sf

def score_steps(plan,sr,play,fx):
    speech,_=sf.read('speech.wav')
    events=plan['pov']['events']
    words=plan['pov']['turns']
    end=plan['seconds']
    music=np.zeros_like(fx)
    rng=np.random.default_rng(116)
    time=np.arange(len(fx))/sr
    note=instruments(music,sr,rng)
    beat=.46875
    riff=[0,7,12,16,14,12,7,4,0,12,7,14,16,14,7,12]
    for i in range(int((end-.84)/(beat/2))):
        a=.03+i*beat/2
        k=i%8
        bass,chord=[(38,(57,60,64,65)),(43,(59,62,65,69)),(36,(55,59,62,64)),(41,(57,60,64,67))][i//8%4]
        if k in (0,3,5,6):note(a,bass+(7 if k==5 else 0),.49,.37,'bass')
        if k in (1,4,7):
            for j,v in enumerate(chord):note(a+j*.009,v,.107,.32 if k!=4 else .52,pan=.3+j*.12)
        if k in (0,3,4):note(a,0,.61,.29,'kick')
        if k in (2,6):note(a,0,.28,.146,'clap',.61)
        note(a+.028,0,.088 if k%2 else .047,.132 if k==7 else .078,'hat',.3+.36*(i%2))
        if k in (1,2,5,7):
            key=riff[(i//2)%len(riff)]+62
            note(a+.018,key,.24,.47,'lead',.65)
            note(a+.19,key,.055,.32,'lead',.35)
    for v in events:
        a,stop,k=v['at'],v['end'],v['kind']
        if k=='empty':
            music*=np.interp(time,[max(0,a-.15),a+.085,stop-.09,stop+.14],[1,.03,.03,1])[:,None]
            play(a,.37,.093,1300,180)
            for i,key in enumerate([81,75,71]):note(a+.069*i,key,.26,.28,'lead')
            continue
        if k in ('invert','balance','carry','skip','stride'):
            for i,key in enumerate([69,73,76]):note(a+i*.07,key,.28,.41,'lead',.26+i*.16)
        if k=='slump':
            for i,key in enumerate([65,64,61,59]):note(a+i*.105,key,.35,.42,'lead')
        if k=='box':
            play(a,.19,.095,264,80,True)
            play(a+.05,.42,.071,932,352)
        if k in ('run','crawl','creep'):play(a,.28,.05,1060,251)
        # A full stride contains two footfalls. In quadrupedal motion the
        # palms advance by a quarter stride relative to the rear feet.
        for n,stamp in enumerate(np.arange(a,stop-.025,1/v['rate'])):
            if 'brake' in v and stamp>=v['brake']['a']:break
            gain=.043 if k in ('toe','creep') else .083 if k in ('run','carry','skip') else .064
            pitch={'toe':781,'box':295,'invert':382,'crawl':246,'creep':399}.get(k,174)
            play(stamp,.135,gain,pitch+24*(n%2),pitch*.41,True)
            if k in ('toe','box'):play(stamp+.042,.118,.031,1100,1630)
            if k=='crawl' and stamp+.5/v['rate']<stop:play(stamp+.5/v['rate'],.123,.051,472,241,True)
    if 'brake' in events[-1]:
        brake=events[-1]['brake']
        play(brake['a'],.58,.117,1780,173)
        play(brake['b'],.17,.106,218,61,True)
        for i,k in enumerate([84,76]):note(brake['a']+i*.143,k,.41,.42,'lead')
    for v in words:
        music*=np.interp(time,[v['a']-.25,v['a'],v['b'],v['b']+.28],[1,.36,.36,1])[:,None]
    for i,k in enumerate([50,62,69,74,78]):
        note(end-.83+i*.08,k,.46,.69,'lead',.27+i*.11)
    master(plan,sr,speech,music,fx,time,end)
