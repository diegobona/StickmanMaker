"""Stereo score bus with sample-accurate placement, clipping guards and speech ducking."""
import numpy as np
from scipy import signal
from scipy.ndimage import uniform_filter1d


class Mixer:
    sr = 24000

    def __init__(self, seconds):
        self.bus = np.zeros((int(seconds*self.sr),2), dtype=np.float32)
        self.rng = np.random.default_rng(19)

    def add(self, t, wave, volume=1, pan=0):
        x = np.asarray(wave,dtype=np.float32).reshape(-1)
        i = round(t*self.sr)
        if i < 0:
            x, i = x[-i:], 0
        n = min(len(x),len(self.bus)-i)
        if n > 0:
            a = (np.clip(pan,-1,1)+1)*np.pi/4
            self.bus[i:i+n] += x[:n,None]*volume*np.array([np.cos(a),np.sin(a)])

    def note(self, t, midi, duration, volume=.08, pan=0, tone='piano'):
        x = np.arange(round(duration*self.sr))/self.sr
        phase = 2*np.pi*440*2**((midi-69)/12)*x
        decay, attack, overtone, partial = {
            'piano':(3,.007,2.002,.3),'bell':(4,.003,2.72,.5),
            'pad':(.54,.15,1.004,.66),'bass':(2,.015,2,.22)
        }.get(tone,(2,.01,2,.2))
        env = (1-np.exp(-x/attack))*np.exp(-x*decay)
        env *= np.clip((duration-x)/(.14 if tone=='pad' else .04),0,1)
        wave = np.sin(phase)+partial*np.sin(phase*overtone)+.08*np.sin(phase*3.01)
        self.add(t,wave*env,volume,pan)

    def noise(self, t, duration, low, high, volume=.08, pan=0):
        lo = np.clip(low,10,self.sr*.48)
        hi = np.clip(high,lo+1,self.sr*.49)
        n = round(duration*self.sr)
        if n < 2:
            return
        sos = signal.butter(2,[lo,hi],'bandpass',fs=self.sr,output='sos')
        x = signal.sosfilt(sos,self.rng.normal(size=n))
        self.add(t, np.hanning(n)*x/(x.std()+1e-6),volume,pan)

    def finish(self, voice, speaking):
        mask = uniform_filter1d(speaking,size=int(.24*self.sr))
        bed = self.bus
        if not np.isfinite(bed).all():
            raise ValueError('invalid score')
        bed *= min(1,.08/(np.sqrt(np.mean(bed**2))+1e-6))
        mixed = voice[:,None]+bed*(1-.68*mask[:,None])
        return .96*np.tanh(mixed)
