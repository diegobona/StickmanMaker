"""Extract review-only contact strips and audio levels from the original MP4s, offline."""
from pathlib import Path
import json, hashlib, subprocess, math, array
root = Path(__file__).resolve().parent
src = root.parent / "first-pass"
def read(p):
    return json.loads(p.read_bytes())

def inspect(row):
    key = row["id"]
    folder = src / "runs" / key
    shots = read(folder/"timeline.json")["shots"]
    film = folder/"film.mp4"
    report = read(folder/"report.json")
    with film.open("rb") as f:
        assert hashlib.file_digest(f,"sha256").hexdigest() == report["sha256"]
    assert len(shots) == report["shots"] and report["frames"] == 900
    triplets = [[int(30*(s["at"]+p*(s["end"]-s["at"]))) for p in (.15,.5,.85)] for s in shots]
    frames = [i for t in triplets for i in t]
    assert sorted(set(frames))==frames and frames[-1]<900
    cmd = ["ffmpeg","-nostdin","-v","error","-xerror","-threads","4","-i",str(film)]
    choose = "+".join(f"eq(n\\,{i})" for i in frames)
    name = root / "frames" / (key+"-%02d.jpg")
    subprocess.run([*cmd,"-y","-an","-vf",f"select='{choose}',scale=144:256,tile=3x1",
                    "-q:v","3","-fps_mode","vfr",str(name)],check=True)
    assert len(list(name.parent.glob(key+"-*.jpg")))==len(shots)
    samples = array.array('h',subprocess.check_output([*cmd,"-vn","-ac","1","-ar","8000","-f","s16le","-"]))
    assert abs(len(samples)/8000-30)<.05
    levels=[]
    for s in shots:
        section=samples[round(s["at"]*8000):round(s["end"]*8000)]
        rms=math.sqrt(sum(v*v for v in section)/len(section))/32768
        levels.append(round(20*math.log10(rms),1) if rms else None)
    print(key,len(shots),len(frames),min(levels),max(levels),flush=True)
    return dict(frames=triplets,levels=levels,sha256=report["sha256"])

if __name__=="__main__":
    (root/"frames").mkdir(exist_ok=True)
    captures = {r["id"]:inspect(r) for r in read(src/"measured.json")["rows"] if r["ready"]}
    (root/"captures.json").write_text(json.dumps(captures,indent=2))
