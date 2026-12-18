"""Original score & foley for One Email. Synthesized from oscillators and filtered noise."""
import numpy as np, soundfile as sf, math, json
from scipy.signal import butter, sosfilt
sr=48000
sec=30
N=sr*sec
music=np.zeros((N,2));fx=np.zeros_like(music)
T=np.arange(N)/sr
rng=np.random.default_rng(45)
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
# A syncopated score with small stops for the two punch lines.
chords=[
 (38,[54,57,61,64]),(35,[54,57,60,63]),(31,[54,57,59,62]),(33,[55,59,61,66]),
 (38,[54,57,61,64]),(35,[54,57,62,66]),(28,[50,55,59,62]),(33,[55,59,61,64]),
 (38,[54,57,61,64]),(35,[51,57,60,66]),(31,[54,57,59,62]),(40,[55,59,62,66]),
 (33,[55,59,61,66]),(33,[55,57,62,64]),(38,[54,57,61,64,69])]
for i,(root,ns) in enumerate(chords):
 b=.05+2*i
 for j in range(4):
  z=b+j*.5
  if 6.76<z<8 or 20.86<z<22.36 or 26.38<z<27.34 or z>28.2:continue
  if j in [0,2] or (j==3 and i in [1,4,7,9,12]):
   key(z,root+(7 if j==2 else 0),.11 if j==0 else .089,0,'bass',.6)
   drum(z,.115 if j==0 else .094,'k')
  if j%2==1:drum(z+.012,.045,'s')
  if i not in (4,6):
   drum(z+.286,.017,'h')
   drum(z+.005,.009,'h')
  if j in (0,1,3):
   for k,n in enumerate(ns):
    key(z+(0 if j!=1 else .286)-(.03 if j==3 else 0)+.012*k,n,.025*(1.2 if j==0 else .88),(-.46+.26*k),'piano',.74 if j==0 else .38)
mel=[(0,78),(.29,76),(.5,73),(1.25,69),(1.53,71),(1.78,73),(2.27,75),(2.5,78),(3.29,75),(3.52,71),(4,74),(4.28,76),(4.54,78),(5.29,74),(5.8,71),(6.04,69),(6.32,64),(8.02,66),(8.57,69),(9.31,73),(10.04,74),(10.33,73),(10.56,71),(11.52,66),(12.05,64),(12.58,67),(13.25,71),(14.04,73),(14.28,76),(14.56,78),(15.26,81),(15.53,76),(15.81,73),(16.05,78),(16.33,76),(16.59,73),(17.29,69),(17.54,71),(17.79,73),(18.27,75),(18.51,78),(19.28,75),(19.53,71),(20.04,74),(20.30,76),(20.6,71),(22.58,67),(22.83,69),(23.07,71),(23.84,74),(24.06,73),(24.32,76),(24.59,78),(25.32,76),(25.58,73),(25.84,69),(26.06,64),(27.48,69),(27.73,73),(27.98,76),(28.32,78),(28.59,81),(28.84,86)]
for i,(at,n) in enumerate(mel): key(at+.017,n,.032+.007*(i%3),-.16+.09*(i%4),'pluck' if at<28 else 'celesta',.59 if at<28 else 1.2)
for i,n in enumerate([38,57,62,66,69,73,78]):key(28.54+.036*i,n,.085 if i==0 else .029,.08*(i-3),'piano' if i else 'bass',1.28)
music*=np.interp(T,[0,.04,6.69,6.89,7.92,8.19,11.66,11.93,14.42,14.91,20.69,20.97,22.25,22.59,26.21,26.43,27.26,27.49,28.75,29.28,29.97],[.15,1,1,.01,.01,.8,.85,.46,.6,1,1,.04,.04,1,1,.08,.08,.8,1.1,1.35,0])[:,None]
# Close and distant sound layers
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
for k in range(2):put(fx,0,noise(T,132,1092),.00086,[-.7,.7][k])
for a in [.17,.31,.42]:tap(a,.022,-.36)
key(.53,83,.047,-.2,'bell');key(.644,88,.042,.08,'bell')
for z in [2.08,5.04,8.1,14.72,18.87,22.96,27.21]:swish(z,.243,.028)
for i,a in enumerate([2.86,3.19,3.52,3.87,4.13,4.46]):
 fluff(a,.095,195,1000,.06,.21);fluff(a-.055,.13,1400,4500,.025,.4);sweep(a,.084,245+i*41,122,.05,.16)
key(4.61,90,.039,.32,'bell')
for i in range(20):
 z=5.52+i*.065
 sweep(z,.067,580+rng.random()*510,1310+rng.random()*960,.024,.35)
 fluff(z,.09,1200,6700,.013,.3)
fluff(5.57,1.8,500,2350,.012,.4,.21)
sweep(6.94,.15,1240,401,.095,.3,.16);tap(6.97,.039,.3)
sweep(7.625,.16,505,1240,.056,.3,.10)
for i in range(12):
 z=8.17+.135*i;tap(z,.03,.3*(-1)**i);sweep(z,.042,1250 if i%2 else 1580,745,.024)
for z in [9.98,10.606,11.235]:sweep(z,.089,875,861,.029)
sweep(11.862,.26,207,94,.12);fluff(11.842,.26,165,620,.048)
sweep(12.811,.39,180,62,.14,.07,.22)
for a,n in [(13.63,95),(13.73,90)]:key(a,n,.044,.27,'bell')
key(15.323,86,.061,-.1,'bell');key(15.43,93,.039,.3,'bell')
for a in [16.48,17.16,17.93,18.44]:swish(a,.18,.026)
for a,b,lo,hi in [(16.487,18.7,.057,.103),(18.96,19.43,.041,.073),(19.64,20.47,.035,.085),(23.73,25.76,.053,.134)]:
 while a<b:
  tap(a,rng.uniform(.016,.042),rng.uniform(-.3,.25));a+=rng.uniform(lo,hi)
fluff(20.6,.21,2800,7800,.022,.18)
sweep(21.04,.29,338,85,.075,-.2,.44)
fluff(21.71,.165,285,1984,.087);sweep(21.71,.17,189,109,.091)
tap(23.18,.055);sweep(23.25,.159,440,965,.021)
tap(26.51,.093);fluff(26.57,.05,480,2417,.032)
swish(27.065,.456,.027);key(26.884,81,.058,.22,'bell');key(27.02,86,.052,.1,'bell')
swish(28.16,.55,.032)
for i,n in enumerate([78,81,86]):key(28.111+.066*i,n,.048,-.22+.2*i,'bell')
for i in range(13):
 z=27.70+i*.131;sweep(z,.087,940+rng.random()*410,2120,.014,rng.uniform(-.58,.58))
fx*=np.interp(T,[0,.04,29.5,29.95],[0,1,1,0])[:,None]
for a,y in [('score',music),('foley',fx)]:sf.write(a+'.wav',y,sr,subtype='PCM_24')
voice,_=sf.read('take/narration.wav')
vox=np.pad(voice,(0,N-len(voice)))
master=vox[:,None]*1.25+music*.56+fx*.91
sf.write('mix.wav',master,sr,subtype='FLOAT')
print('peak / RMS',[(round(float(abs(y).max()),3),round(20*np.log10(np.mean(y**2)**.5),2)) for y in [vox,music,fx,master]])
