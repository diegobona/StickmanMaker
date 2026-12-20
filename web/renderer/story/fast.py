"""Fast clips use the measured speech clock and the original local music bed."""
import json
from pathlib import Path


def timeline(data, zh):
    board = json.loads(Path('fast.json').read_bytes())
    shots, words, clock = board['shots'], data['words'], data['deliveryTrack']
    joiner = '' if zh else ' '
    duration = board.pop('duration', 30)
    if type(duration) is not int or not 2 <= duration <= 180:
        raise ValueError('invalid film duration')
    if not 1 <= len(shots) <= 48 or joiner.join(m['word'] for m in words) != data['text']:
        raise ValueError('incomplete film')
    end = stop = 0
    for s in shots:
        if (s['at'] != end or s['i'] != stop or not stop < s['j'] <= len(words)
                or type(s['end']) is not int or not 2 <= s['end'] - end <= 15):
            raise ValueError('invalid clip boundaries')
        end, stop = s['end'], s['j']
        s['scene'] = s['frame']
    if end != duration or stop != len(words):
        raise ValueError('film coverage')
    from story.fast_timing import caption_ranges
    cuts = {s['i'] for s in shots[1:]}
    captions = []
    stop = 0
    for turn in clock['turns']:
        i, stop_next = turn['i'], turn['j']
        if i != stop or not i < stop_next <= len(words):
            raise ValueError('turn coverage')
        stop = stop_next
        if turn['role'] == 'silent':
            continue
        for a, b in caption_ranges(words, i, stop, zh, cuts):
            end = min(words[b-1]['b']+.12, words[b]['a'] if b<len(words) else duration)
            if b in cuts:
                edge = next(s['at'] for s in shots if s['i']==b)
                if words[b-1]['b'] <= edge:
                    end = min(edge, end)
            captions.append(dict(i=a, j=b, text=joiner.join(x['word'] for x in words[a:b]),
                                 a=words[a]['a'], b=end))
    if stop != len(words) or bool(captions) == (clock['mode'] == 'action'):
        raise ValueError('voice coverage')
    return dict(**board, seconds=duration, planner='fast', deliveryTrack=clock, words=words,
                captions=captions, language='zh' if zh else 'en', actionOnly=not captions)


def compose(plan, run):
    # Only local, fixed filenames. Provider audio never enters the mix.
    args = ['ffmpeg', '-nostdin', '-hide_banner', '-y', '-xerror', '-filter_complex_threads', '2']
    graph = []
    total = len(plan['shots'])
    for n, shot in enumerate(plan['shots']):
        args.extend(['-protocol_whitelist', 'file', '-f', 'mov', '-threads', '2', '-i', f'clip-{n}.mp4'])
        count = (shot['end'] - shot['at']) * 30
        # The API rounds duration to a frame block. Trim its excess; only
        # tolerate a small tail shortage. QC below rejects an incomplete film.
        graph.append(f'[{n}:v]setpts=PTS-STARTPTS,fps=30,scale=1080:1920:force_original_aspect_ratio=increase,'
                     f'crop=1080:1920,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=0.2,'
                     f'trim=end_frame={count},setpts=N/(30*TB)[v{n}]')
    graph.append(''.join(f'[v{i}]' for i in range(total))+f'concat=n={total}:v=1:a=0,fps=30[film]')
    args.extend(['-i','sound.wav'])
    out = '[film]'
    if plan['captions']:
        run('node', str(Path(__file__).with_name('fast-captions.cjs')))
        args.extend(['-f','concat','-safe','1','-i','subtitles.txt'])
        graph.append(f'[film][{total+1}:v]overlay=0:1440:eof_action=pass:repeatlast=0[burn]')
        out = '[burn]'
    run(*args, '-filter_complex', ';'.join(graph), '-map', out, '-map', f'{total}:a:0',
        '-c:v', 'libx264', '-r', '30', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
        '-threads','4','-af','alimiter=limit=0.93:level=0:latency=1', '-c:a','aac',
        '-b:a','192k','-t',str(plan['seconds']),'-movflags','+faststart','film.mp4',timeout=max(240,plan['seconds']*5))
