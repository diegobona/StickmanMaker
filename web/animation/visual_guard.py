"""Low-resolution samples from the existing validation decode. No model calls."""

FPS = 2
WIDTH, HEIGHT = 64, 48
FRAME = WIDTH*HEIGHT*3


class StalledPicture(ValueError):
    pass


def decode_args(seconds):
    # Exclude the caption band and the very top. Area resampling dampens
    # encoding noise. Bound stdout even for malformed or oversized movies.
    filters = (f"fps={FPS},crop=iw:ih*0.70:0:ih*0.05,"
               f"scale={WIDTH}:{HEIGHT}:flags=area,format=rgb24")
    return ["-map","0:v:0","-vf",filters,"-frames:v",str((seconds+1)*FPS),
            "-threads:v","1","-f","rawvideo","pipe:1"]


def stuck_span(raw, seconds):
    if len(raw)%FRAME or len(raw)<(seconds*FPS-1)*FRAME:
        raise ValueError("画面抽样不完整，无法验证画面变化")
    frames=[raw[i:i+FRAME] for i in range(0,len(raw),FRAME)]
    # Use a fixed reference across each span, not consecutive differences:
    # slow camera moves and gradually moving characters accumulate real changes.
    frozen = min(10*FPS,round(.8*seconds*FPS))
    similar = 18*FPS
    best = None
    for start in range(0,len(frames)-frozen+1,FPS):
        if best and len(frames)-start<=best[0]:
            break
        unchanged = True
        outliers = 0
        for end in range(start+1,len(frames)):
            delta = [abs(x-y) for x,y in zip(frames[start],frames[end])]
            changed = sum(d>18 for d in delta)
            if changed>FRAME*.002:
                unchanged = False
            # A small moving ink figure on white can occupy few pixels but
            # produces high contrast changes. Ignore occasional single wipes.
            if changed>FRAME*.05 or sum(d>72 for d in delta)>FRAME*.009:
                outliers+=1
                if outliers>max(1,(end-start)//10):
                    break
                continue
            count=end+1-start
            if count>=(frozen if unchanged else similar) and (not best or count>best[0]):
                best=(count,start)
    if best:
        count,start=best
        return start/FPS,(start+count)/FPS
    return None


def validate(raw, seconds):
    span=stuck_span(raw,seconds)
    if span:
        raise StalledPicture(f"画面检查失败：约 {span[0]:g}–{span[1]:g} 秒主体画面长期几乎不变"
                         "（已排除底部字幕区）。请检查时间轴、各场景实际调用和帧时间，"
                         "复用现有素材修复画面，不要只改字幕、加转场或重做配音。")
