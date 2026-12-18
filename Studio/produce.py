"""Usage: python produce.py scripts/<name>.txt [scripts/<name>.txt ...]
Input is plain, unmarked English. No access to output names from director, score or render."""
import time
from time import perf_counter as now
import sys,os,subprocess,hashlib,datetime,json,asyncio,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parent
ENGINE=ROOT/'engine'
sys.path.insert(0,str(ENGINE))
sys.dont_write_bytecode=True
VOICE="en-US-AndrewMultilingualNeural"
def shell(*args):
    return subprocess.run(args,check=True,stdout=subprocess.PIPE,encoding='utf8').stdout.strip()
def save(name,obj):
    Path(name).write_text(json.dumps(obj,indent=2,ensure_ascii=False),encoding='utf8')
def signature():
    hashes={}
    for f in sorted([Path(__file__).resolve(),*(ROOT/'engine').rglob('*'),*(ROOT/'model').rglob('*')]):
        if f.is_file() and '__pycache__' not in f.parts:
            hashes[f.relative_to(ROOT).as_posix()]=hashlib.sha256(f.read_bytes()).hexdigest()
    return hashlib.sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest(),hashes
def stamp():return datetime.datetime.now().astimezone().isoformat(timespec='milliseconds')
def ts(z):
    ms=round(z*1000)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
def ff(*args):
    return shell('ffmpeg','-nostdin','-v','error','-y',*args)
def voice(text):
    import edge_tts
    async def gen():
        comm=edge_tts.Communicate(text,voice=VOICE,rate='+0%',boundary='WordBoundary')
        await asyncio.wait_for(comm.save("raw.mp3","marks.jsonl"),timeout=40)
    errors=[]
    for attempt in range(3):
        try:
            asyncio.run(gen())
            marks=[json.loads(line) for line in Path("marks.jsonl").read_text(encoding="utf8").splitlines()]
            if not marks:raise ValueError('No word timing returned')
            break
        except Exception as er:
            errors.append(type(er).__name__)
            if attempt==2:raise
            time.sleep(1+attempt)
    return marks,errors
def align(data):
    start=data[0]['offset']/1e7
    stop=(data[-1]['offset']+data[-1]['duration'])/1e7
    delay=max(0,round((.19-start)*1000))
    rate=stop/(29.1-delay/1000)
    if not .84<=rate<=1.19:raise ValueError('Please provide approximately 70-80 spoken English words. Voice speed outside the allowed range: '+str(rate))
    ff('-i','raw.mp3','-af',f'aresample=48000,atempo={rate:.8f},adelay={delay}:all=1,apad,atrim=duration=30','-ac','1','-ar','48000','-c:a','pcm_s16le','speech.wav')
    timing=[dict(word=x['text'],a=x['offset']/1e7/rate+delay/1000,b=(x['offset']+x['duration'])/1e7/rate+delay/1000) for x in data]
    return timing,rate
def produce(path,freeze):
    begin=now();st=stamp();d=ROOT/'output'/path.stem;d.mkdir(exist_ok=True,parents=True)
    os.chdir(d); t=begin; times={}
    def step(k):
        nonlocal t
        at=now();times[k]=round(at-t,3);t=at
        print(k,times[k],flush=True)
    txt=' '.join(path.read_text(encoding='utf-8-sig').split())
    key,hashes=signature()
    if freeze!=key:raise ValueError('Engine changed')
    Path('input.txt').write_text(txt,encoding='utf8')
    save('engine-digests.json',hashes)
    step('load')
    marks,errors=voice(txt)
    step('narration')
    aligned,rate=align(marks)
    import direct
    plan=direct.direct(txt,aligned,30)
    save('timeline.json',plan)
    caps=plan['captions']
    Path('captions.srt').write_text(''.join(f"{n+1}\n{ts(x['a'])} --> {ts(x['b'])}\n{x['text']}\n\n" for n,x in enumerate(caps)),encoding='utf8')
    print(plan['mood'],[s['scene'] for s in plan['shots']],rate,flush=True)
    step('alignment_director_captions')
    shell(sys.executable,str(ENGINE/'audio.py'))
    step('score_and_mix')
    shell('node',str(ENGINE/'render.cjs'))
    step('render_and_encode')
    streams=json.loads(shell('ffprobe','-v','error','-of','json','-show_entries','stream=codec_name,width,height,nb_frames,duration,sample_rate','film.mp4'))['streams']
    assert streams[0]['nb_frames']=='900' and streams[1]['codec_name']=='aac'
    assert signature()[0]==freeze
    step('validation')
    report={'start':st,'end':stamp(),'wallSeconds':round(now()-begin,3),'engine':key,'inputSHA256':hashlib.sha256(txt.encode()).hexdigest(),'characters':len(txt),'wordCount':len(txt.split()),'voice':VOICE,'ttsRetries':errors,'tempo':rate,'cuts':len(plan['shots']),'stages':times,'streams':streams,'paidGenerationAPICalls':0,'ttsRequests':1+len(errors),'bytes':Path('film.mp4').stat().st_size}
    save('receipt.json',report);print('wallSeconds',report['wallSeconds'],flush=True)
if __name__=='__main__':
    if sys.argv[1:]==['--freeze']:
        k,h=signature();save(ROOT/'locked.json',{'time':stamp(),'digest':k,'files':h});print(k)
    else:
        lock=json.loads((ROOT/'locked.json').read_text())['digest']
        for raw in sys.argv[1:]:
            source=Path(raw).resolve();started=now()
            subprocess.run([sys.executable,'-c','from produce import produce;from pathlib import Path;import sys;produce(Path(sys.argv[1]),sys.argv[2])',str(source),lock],cwd=ROOT,check=True)
            total=round(now()-started,3)
            save(ROOT/'output'/source.stem/'time.json',{'wallWithProcessStartup':total,'lock':lock})
            print('Full process:',total,flush=True)
