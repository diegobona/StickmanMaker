"""Render the trial download from the finished master without editing the master."""
import json
from pathlib import Path
import subprocess


def _video(path):
    data = subprocess.check_output([
        "ffprobe", "-v", "error", "-f", "mov", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,nb_frames,duration", "-of", "json", str(path)
    ], timeout=15)
    return json.loads(data)["streams"][0]


def render_watermark(source, target, mark=Path(__file__).with_name("watermark.png")):
    video = _video(source)
    w, h = video["width"], video["height"]
    width = round(min(w * .48, (w * h) ** .5 * .36))
    # Different horizontal (10s) and vertical (8s) cycles take the mark
    # through the picture without retracing the same diagonal on each pass.
    # Centre it at 24–70% of frame height. The full logo stays visible
    # after a 20% top crop and clears the lower subtitle band.
    graph = (f"[1:v]scale={width}:-2:flags=lanczos[brand];"
             "[0:v][brand]overlay=x='(W-w)*(.5-.43*cos(PI*t/5))':"
             "y='H*(.47-.23*cos(PI*(t-.5)/4))-h/2':repeatlast=1[marked]")
    subprocess.run([
        "ffmpeg", "-nostdin", "-n", "-v", "error", "-xerror", "-f", "mov", "-i", str(source),
        "-i", str(mark), "-filter_complex_threads", "1", "-filter_complex", graph,
        "-map", "[marked]", "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1",
        "-c:a", "copy", "-c:v", "libx264", "-threads:v", "2", "-preset", "veryfast", "-crf", "17",
        "-pix_fmt", "yuv420p", "-fps_mode", "passthrough", "-movflags", "+faststart", str(target)
    ], check=True, timeout=180)
    result = _video(target)
    if (any(result[k] != video[k] for k in ("width", "height", "nb_frames"))
            or abs(float(result["duration"]) - float(video["duration"])) > .05):
        raise ValueError("Incomplete watermarked video")
