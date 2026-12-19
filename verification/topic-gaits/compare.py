from pathlib import Path
import json, os, subprocess
os.chdir(Path(__file__).resolve().parent)
def timings(version):
    timeline=Path(version)/'runs/G1/timeline.json'
    # Both caption wrapping and the number of pauses may change.
    # Use shared spoken clause boundaries to retime just the baseline.
    marks=json.loads(timeline.read_bytes())['speechWords']
    bounds=[0]+[i for i in range(1,len(marks)) if len(marks[i-1]['word'])>1]+[len(marks)]
    return [dict(a=marks[a]['a'] if a else 0,b=marks[b]['a'] if b<len(marks) else 30,
                 text=''.join(w['word'] for w in marks[a:b])) for a,b in zip(bounds,bounds[1:])]
before=timings('before')
after=timings('after')
assert [b['text'] for b in before]==[b['text'] for b in after]
expr='T'
for b,a in zip(before,after):
    dt=b['b']-b['a']
    k=(a['b']-a['a'])/dt-1
    expr+=f"{k:+.9f}*clip(T-{b['a']:.8f},0,{dt:.8f})"
vf=f"[0:v]scale=540:960,settb=AVTB,setpts='({expr})/TB',fps=30,tpad=stop_mode=clone:stop_duration=0.1,trim=end_frame=900[left];[1:v]scale=540:960[right];[left][right]hstack=inputs=2"
for x,color,label in [(0,'152336','首版   /   原有画面'),(540,'006e68','优化版   /   同一份文案')]:
    vf+=f",drawbox=x={x}:y=0:w=540:h=60:color=0x{color}:t=fill,drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='{label}':fontsize=23:fontcolor=white:x={x+270}-tw/2:y=17"
subprocess.run(['ffmpeg','-v','error','-y','-i','before/runs/G1/film.mp4','-i','after/runs/G1/film.mp4','-filter_complex',vf+'[v]','-map','[v]','-map','1:a','-c:v','libx264','-threads','6','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart','compare.mp4'],check=True)
subprocess.run(['ffmpeg','-v','error','-y','-ss','15.68','-i','compare.mp4','-frames:v','1','-vf','scale=810:720','sample.jpg'],check=True)
