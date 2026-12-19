"""Plucked suspense, a bright private aside, then a held comic pause."""
import numpy as np
import soundfile as sf

def score_aside(plan,sr,play,fx):
    speech,_=sf.read('speech.wav')
    d=plan['pov']
    transition=plan['thoughts'][0]['a']
    switch=next((s['at'] for s in plan['shots'] if s['camera']=='doubleTake'),plan['seconds'])
    out=plan['seconds']
    music=np.zeros_like(fx)
    times=np.arange(len(music))/sr
    def pluck(a,key,g=.26,length=.36,pan=.5,bell=False):
        first=max(0,int(a*sr))
        frames=min(int(length*sr),len(fx)-first)
        if frames<=0:return
        x=np.arange(frames)/sr
        f=440*2**((key-69)/12)
        phase=2*np.pi*f*x
        wave=np.sin(phase+.05*np.sin(phase*2))
        wave+=.47*np.sin(phase*(4.01 if bell else 1.999))*np.exp(-x*14)
        wave+=.22*np.sin(phase*3.01)*np.exp(-x*20)
        wave*=(1-np.exp(-x*395))*np.exp(-x*(4.4 if bell else 6)/length)
        wave*=np.minimum(1,(frames-np.arange(frames))/(sr*.028))
        music[first:first+frames]+=g*wave[:,None]*np.sqrt([1-pan,pan])
    rising=d['emotion']=='smile'
    for i,a in enumerate(np.arange(.08,transition-.07,.324)):
        bass=([38,38,34,33] if d['tense'] else [43,40,36,38])[i//8%4]
        if i%8 in (0,3,5):
            pluck(a,bass+(7 if i%8==5 else 0),.35,.62,.36)
        if i%8 in (2,4,6,7):
            pluck(a,bass+24+[3,2,3,7][i%4],.17 if i%8!=7 else .1,.29,.67)
    sign=1 if rising else -1
    for i,key in enumerate([0,4,7,12,16]):
        pluck(transition-.08+i*.092,64+key*sign,.24,.92,.26+i*.11,True)
    for i,a in enumerate(np.arange(transition+.42,switch-.05,.267)):
        bass=([41,43,48,45] if rising else [38,34,31,33])[i//6%4]
        if i%3==0:
            pluck(a,bass,.38,.72)
            pluck(a,bass+19,.21,.84,.32)
        if i%3!=0:pluck(a,bass+24+[4 if rising else 3,7,12,14][i%4],.18,.51,.63,True)
    for tap in (d['pull'],d['point']):
        if tap is not None:play(tap-.06,.27,.068,1090,244)
    if d['amount']:
        a=d['amount']['at']
        for i in range(2):pluck(a+.07*i,86+4*i,.32,.42,.5,True)
    if d['gate'] is not None:
        a=d['gate']
        play(a-.43,.45,.073,120,460)
        for i in range(5):play(a-.4+.081*i,.12,.075,300,198,True)
        for delay,k in [(0,118),(.08,392),(.59,789),(.73,181),(.77,1130)]:
            play(a+delay,.29,.118 if k<400 else .063,k,k*.76,True)
        for k in [45,52,57]:pluck(a,k,.31,.9,.4,True)
    if d['reveal'] is not None:
        a=d['reveal']
        for i in range(6):play(a-.24+.044*i,.083,.057,1377,432,True)
        for i,k in enumerate([74,81,86]):pluck(a+i*.091,k,.26,.83,.54,True)
    silence=[]
    if switch<out:
        play(switch-.02,.21,.093,780,81)
        play(switch+.04,.27,.071,306,96,True)
        silence.append((switch-.07,switch+.045,switch+1.51,switch+1.7))
        line=d['turns'][-1]
        # Add a short room return only for the raised, audible correction.
        if line['mood']=='worried':
            start,stop=int(line['a']*sr),int(line['b']*sr)
            for delay,gain in [(.148,.14),(.263,.092),(.372,.058)]:
                offset=round(sr*delay)
                count=min(stop-start,len(fx)-start-offset)
                if count>0:
                    fx[start+offset:start+offset+count]+=speech[start:start+count,None]*gain
        for j,k in enumerate([60,57,50]):
            pluck(line['a']-.44+j*.116,k,.28,.36)
        for j,k in enumerate([48,55,67,72]):
            pluck(out-.89+j*.092,k,.38,.99,.5,True)
    if d['gate'] is not None:
        a=d['gate']
        silence.append((a-.55,a-.31,a+.78,a+1.09))
    for section in silence:
        music*=np.interp(times,section,[1,.075,.075,1])[:,None]
    fade=np.clip((out-times)/.28,0,1)[:,None]
    fx*=fade
    if not np.any(fx):play(transition-.13,.46,.06,450,890)
    music*=fade*(.022/np.sqrt(np.mean(music**2)+1e-9))
    mix=speech[:,None]*(.158/np.sqrt(np.mean(speech**2)+1e-9))+music+fx
    for name,data,kind in [('music',music,'PCM_24'),('foley',fx,'PCM_24'),('sound',mix,'FLOAT')]:
        sf.write(name+'.wav',data,sr,subtype=kind)
