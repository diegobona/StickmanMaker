"""Deterministic instrument voices and shared delivery levels for action scenes."""
import numpy as np
import soundfile as sf


def instruments(music,sr,rng):
    def note(at,key,level,duration,kind='keys',pan=.5):
        start=max(0,round(at*sr))
        n=min(len(music)-start,round(duration*sr))
        if n<1:return
        x=np.arange(n)/sr
        f=440*2**((key-69)/12)
        phase=x*(2*np.pi*f)
        if kind=='kick':
            tone=np.sin(2*np.pi*(51*x+3.7*(1-np.exp(-49*x))))
        elif kind in ('hat','clap'):
            noise=rng.normal(0,.48,n+2)
            tone=np.diff(noise,n=2) if kind=='hat' else noise[:-2]*(1+.62*np.cos(367*x))
        elif kind=='bass':
            tone=np.tanh(1.7*np.sin(phase)+.52*np.sin(2*phase)+.29*np.sin(3*phase))
        elif kind=='lead':
            tone=np.sin(phase+.9*np.exp(-9*x)*np.sin(phase*2))+.19*np.sin(3.002*phase)
        else:
            tone=np.sin(phase)+.45*np.sin(1.997*phase)+.22*np.sin(3.01*phase)
        decay=2.2 if kind in ('keys','bass') else 5
        tone*=(1-np.exp(-x*580))*np.exp(-decay*x/duration)*np.minimum(1,(n-np.arange(n))/(sr*.029))
        music[start:start+n]+=level*tone[:,None]*np.sqrt([1-pan,pan])
    return note


def master(plan,sr,speech,music,fx,time,end):
    gain=np.clip((end-time)/.21,0,1)[:,None]
    music*=gain*(.030/np.sqrt(np.mean(music**2)+1e-10))
    fx*=gain
    if plan.get('actionOnly'):
        sound=music*2.7+fx*1.9
    else:
        sound=speech[:,None]*(.157/np.sqrt(np.mean(speech**2)+1e-9))+music+fx
    for name,data,kind in [('music',music,'PCM_24'),('foley',fx,'PCM_24'),('sound',sound,'FLOAT')]:
        sf.write(name+'.wav',data,sr,subtype=kind)
