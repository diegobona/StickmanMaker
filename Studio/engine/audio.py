"""Original sound design with two harmonic moods, synchronized to the cut list."""
import json, math
import numpy as np, soundfile as sf
from scipy.signal import butter,sosfilt
plan=json.load(open("timeline.json",encoding='utf8'))
sr=48000
sec=plan['seconds']
N=sr*sec
music=np.zeros((N,2));fx=np.zeros_like(music)
T=np.arange(N)/sr
tense=plan['mood']=='introspective'
rng=np.random.default_rng(23)
tau=math.tau
sin=np.sin
def v(d): return np.arange(round(sr*d))/sr
def env(x,attack,decay):return (1-np.exp(-x/attack))*np.exp(-x/decay)*np.clip((x[-1]-x)/.012,0,1)
def noise(x,a,b):
 s=butter(2,[a,b],fs=sr,btype="bandpass",output='sos')
 y=sosfilt(s,rng.normal(size=x.shape));return y/(y.std()+1e-8)
def put(buf,t,s,level,pan=0):
 n=round(sr*t);k=min(len(s),len(buf)-n)
 if k<=0: return
 buf[n:n+k]+=s[:k,None]*level*np.sqrt([1-pan,1+pan])
def midi(a): return 440*2**((a-69)/12)
def key(t,n,g=.05,pan=0,mode='piano',d=.95):
 x=v(d);ph=tau*midi(n)*x; buf=music
 if mode=='bass':
  ph=ph+.5*(1-np.exp(-x*38))
  a=(sin(ph)+.48*sin(2*ph+.28)+.22*sin(3*ph)*np.exp(-x*8)+.18*sin(ph*4.012)*np.exp(-x*24))*env(x,.004,.21)
 elif mode=='piano':
  a=(.72*sin(ph+.8*np.exp(-12*x)*sin(2*ph))+.28*sin(ph*1.004)+.21*sin(2.002*ph)*np.exp(-3*x)+.15*sin(ph*.999))*env(x,.004,.27)
 elif mode=='pluck':
  a=(sin(ph)+.46*sin(ph*1.999)*np.exp(-x*15)+.29*sin(3*ph)*np.exp(-x*18)+.19*sin(ph*4.01)*np.exp(-x*12))*env(x,.002,.102)
 else:
  a=(sin(ph)+.19*sin(ph*2.014)*np.exp(-x*5)+.13*sin(ph*3.98)*np.exp(-x*17))*env(x,.003,.33)
  if mode=='bell':buf=fx
 put(buf,t,a,g,pan)
 if mode!='bass':
  put(buf,t+.093,a,g*.102,-pan*.76);put(buf,t+.201,a,g*.051,pan)
def drum(t,g,typ):
 if typ=='k':
  x=v(.27);a=sin(tau*(59*x+2*(1-np.exp(-44*x))))*env(x,.001,.063)+noise(x,3200,5300)*.12*env(x,.00015,.004)
 elif typ=='h':
  x=v(.19);a=noise(x,6800,14000)*env(x,.002,.027)
 else:
  x=v(.17);a=(noise(x,1000,6600)*.63+sin(1750*x)*.5)*env(x,.0005,.032)+noise(x,380,1420)*env(x,.0008,.011)
 put(music,t,a,g,.27 if typ=='h' else -.12)
def sweep(t,d,f,e,g,pan=0,h=0):
 x=v(d);p=tau*(f*x+(e-f)*x*x/(2*d));a=(sin(p)+h*sin(2.003*p))*env(x,.0015,d*.27);put(fx,t,a,g,pan)
def fluff(t,d,lo,hi,g,pan=0,attack=.003):
 x=v(d);put(fx,t,noise(x,lo,hi)*env(x,attack,d*.24),g,pan)
def swish(t,d,g):
 x=v(d);a=noise(x,340,2700)*(np.sin(np.pi*x/d)**2)*.48
 put(fx,t-d*.56,a,g,-.42);put(fx,t-d*.47,a,g,.42)
def tap(t,g,pan=0):
 fluff(t,.06,980,5200,g*.55,pan)
 fluff(t+.014,.048,260,980,g*.5,pan)
 sweep(t,.045,580,299,g,pan,.4)

def bed():
    # Progression and tempo follow the affect of the narration.
    prog=[(35,[54,57,62,66]),(31,[54,59,62,66]),(38,[54,57,61,64]),(33,[52,57,59,61])] if tense else [(36,[52,55,59,62]),(40,[55,59,62,67]),(29,[52,57,60,64]),(31,[53,57,59,62])]
    bars=12 if tense else 15
    beat=sec/(bars*4)
    for bar in range(bars):
        root,chord=prog[(bar if bar<bars-1 else (2 if tense else 0))%4]
        end=bar==bars-1
        for j in range(4 if not end else 1):
            t=.036+(bar*4+j)*beat
            if j in (0,2):
                key(t,root+(7 if j else 0),.092,0,'bass',.86)
                drum(t,.09,'k')
            if j%2:drum(t+.01,.029 if tense else .041,'s')
            if not end:
                drum(t+.57*beat,.014,'h')
                if not tense:drum(t+.006,.009,'h')
            if j in ([0,2] if tense else [0,1,3]):
                for k,n in enumerate(chord):
                    key(t+k*.017+(.55*beat if j==1 else 0),n,.026 if not j else .019,-.33+.22*k,'piano',1.49 if end else .79)
            idx=([3,1,2,0,0,2,3,1] if tense else [1,2,1,0,2,3,0,1])[bar%2*4+j]
            if j!=3 or not tense:
                key(t+.03,chord[idx]+12,.031,.2,'pluck' if not end else 'celesta')
            if (j==1 and bar%2 or j==2 and not tense) and not end:
                key(t+beat*.57,chord[(idx+2)%4]+12,.023,-.17,'pluck')
    for i,n in enumerate(prog[2 if tense else 0][1]):key(sec-1.1+i*.081,n+12,.033,.18,'celesta',1.2)
    music[:]*=np.interp(T,[0,.06,sec-1.05,sec-.53,sec-.045],[.1,1,1.04,1.25,0])[:,None]
def foley():
    for i,q in enumerate(plan['shots']):
        a=q['at'];b=q['end'];k=q['scene'];ctr=min(b-.22,a+.34)
        if i and i%3!=2: swish(a,.23,.024)
        if k in ('phone','chat','light','win','peak','wave'):
            for h,n in enumerate([79,86] if k in ('phone','chat') else [74,78,81]):
                key(ctr+h*.092,n,.039,.14,'bell',.51)
        elif k in ('storm','sad'):
            fluff(ctr,.46,132,750,.032,.08)
            for j in range(2):sweep(ctr+j*.2,.18,475,750,.016)
        elif k in ('rewind','brain','puzzle','lens','stop','point'):
            sweep(ctr-.1,.185,265,768,.047,0,.22)
            if k=='rewind':swish(ctr+.44,.58,.027)
        elif k in ('clock','calendar','run','stairs','train','money'):
            for h in range(5):tap(a+.10+(b-a-.4)*h/5,.044,.21*(-1)**h)
        elif k in ('note','book','night','work'):
            for h in range(3):
                fluff(a+.13+(b-a)*h/4,.214,1180,3560,.029,.12,.022)
        elif k in ('breath','grow','park','coffee'):
            fluff(a+.05,b-a-.12,170,1600,.026,.19,.22)
            if k=='grow':key(a+.74*(b-a),86,.048,-.24,'bell')
        else: tap(ctr,.044)
    fx[:]*=np.interp(T,[0,.1,sec-.74,sec-.1],[0,1,1,0])[:,None]
bed()
foley()
voice,_=sf.read('speech.wav')
voice=np.pad(voice[:N],(0,max(0,N-len(voice))))
def rms(x):return math.sqrt(np.mean(x*x)+1e-10)
v=voice*(.162/rms(voice))
mx=v[:,None]+music*(.032/rms(music))+fx*.92
sf.write('music.wav',music,sr,subtype='PCM_24')
sf.write('foley.wav',fx,sr,subtype='PCM_24')
sf.write('sound.wav',mx,sr,subtype='FLOAT')
