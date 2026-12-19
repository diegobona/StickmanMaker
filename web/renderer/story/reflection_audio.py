"""A quieter acoustic score and short, speech-bound reflections."""
import numpy as np
import soundfile as sf

def score_memory(plan,sr,play,fx):
    speech,_=sf.read('speech.wav')
    d=plan['pov']
    score=np.zeros_like(fx)
    time=np.arange(len(fx))/sr
    end=plan['seconds']
    def note(a,midi,level,pan,duration=2.7,pad=False):
        start=max(0,round(a*sr))
        n=min(len(score)-start,round(duration*sr))
        if n<1:return
        x=np.arange(n)/sr
        f=440*2**((midi-69)/12)
        phase=2*np.pi*f*x
        if pad:
            sound=(np.sin(phase+.14*np.sin(12*x))+.65*np.sin(phase*1.003)+.32*np.sin(phase*1.998))
            sound*=np.sin(np.pi*x/duration)**2
        else:
            sound=(np.sin(phase)+.45*np.sin(phase*1.0016)+.29*np.sin(phase*2.002)*np.exp(-x*2.6)
                   +.12*np.sin(phase*3.004)*np.exp(-x*5)+.05*np.sin(phase*5.017)*np.exp(-x*10))
            sound*=np.exp(-x*1.58)*(1-np.exp(-x*138))
        sound*=np.minimum(1,(n-np.arange(n))/(sr*.085))
        score[start:start+n]+=level*sound[:,None]*np.sqrt([1-pan,1+pan])
    # Minor sixth, suspended fourth, major ninth. Leave space for the last question.
    progression=[(50,57,65,69),(46,53,62,65),(41,48,60,67),(48,55,62,64),
                 (50,57,65,69),(46,53,62,69),(41,48,60,65),(48,55,62,67)]
    loss=d['loss'] if d['loss'] is not None else end
    for i,a in enumerate(np.arange(.18,end-.2,2.65)):
        bass,lo,mid,hi=progression[i%len(progression)]
        if loss-.28<a<loss+1.25:continue
        g=.73 if a>loss else 1
        note(a,bass,.25*g,-.17,3.9,True)
        note(a+.19,mid,.14*g,.25,3.65,True)
        note(a,lo,.5*g,-.31)
        note(a+.09,hi,.46*g,.19)
        if a<loss:
            note(a+.69,mid,.32,-.22)
            note(a+1.33,hi+3 if hi==69 else hi+2,.28,.27)
            if i%2==0:note(a+2.02,hi,.2,-.07)
    for e in d['events']:
        a=e['at']
        if e['kind'] in ('arrive','depart') and a<loss:
            for step in range(4):
                play(a+.25*step,.12,.043,166,79,True)
                play(a+.25*step+.04,.18,.019,920,440)
        if e['kind']=='hug':
            play(a-.08,.64,.037,520,192)
            note(a+.32,72,.35,.13)
        if e['kind']=='win':
            for i,k in enumerate([69,72,77]):note(a+i*.18,k,.43,.23-i*.14)
            play(a+.12,.58,.029,730,1284)
        if e['kind']=='place':
            play(a+.76,.18,.074,232,105,True)
            play(a+.79,.55,.029,1310,1288,True)
    if loss<end:
        for i,k in enumerate([74,69,65]):note(loss+.7+i*.38,k,.32,-.13+i*.19,3.2)
        for i,k in enumerate([53,60,69,72]):note(end-1.43+i*.099,k,.25,.17-i*.12,2.7)
        for i in range(4):play(loss+.14+i*2,2.4,.008,343,257)
    for delay,gain in [(.12,.13),(.207,.08),(.332,.055)]:
        n=int(delay*sr)
        score[n:]+=score[:-n,::-1]*gain
    if loss<end:
        score*=np.interp(time,[0,max(0,loss-.24),loss+.14,loss+.56,loss+1.5],[1,1,.13,.16,.87])[:,None]
    fade=np.clip((end-time)/.67,0,1)[:,None]
    score*=fade*(.024/np.sqrt(np.mean(score**2)+1e-10))
    fx*=fade
    if not np.any(fx):play(.32,.68,.025,820,310)
    combined=speech[:,None]*(.159/np.sqrt(np.mean(speech**2)+1e-10))+score+fx
    for name,data,kind in [('music',score,'PCM_24'),('foley',fx,'PCM_24'),('sound',combined,'FLOAT')]:
        sf.write(name+'.wav',data,sr,subtype=kind)

def mix_thoughts(plan):
    mix,sr=sf.read('sound.wav')
    speech,_=sf.read('speech.wav')
    gain=.16/np.sqrt(np.mean(speech**2)+1e-10)
    for v in plan['thoughts']:
        start=round(v['a']*sr)
        end=round(v['b']*sr)
        duration=end-start
        if duration<=1:continue
        room=np.zeros((duration,2))
        for k,(delay,g) in enumerate([(.028,.125),(.055,.117),(.089,.086),(.121,.092),(.157,.077),(.206,.059),(.259,.043)]):
            n=round(delay*sr)
            if n<duration:
                room[n:,k%2]+=speech[start:end-n]*g
        edge=np.minimum(np.arange(duration),np.arange(duration)[::-1])
        mix[start:end]+=(room-.063*speech[start:end,None])*gain*np.clip(edge[:,None]/(.045*sr),0,1)
    sf.write('sound.wav',mix,sr,subtype='FLOAT')
