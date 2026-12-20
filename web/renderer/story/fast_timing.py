"""Speech, caption and cut boundaries for the preview and the exported film."""
import re

STOP = re.compile(r'[。？！.!?][”’"\']?$')
SOFT = re.compile(r'[,，、；;:：][”’"\']?$')


def measure_speech(samples, rate, marks, turns):
    """Refine the final, post-tempo mono take. Never move or trim the audio."""
    import numpy as np
    step = rate // 100
    blocks = samples[:len(samples)//step*step].reshape(-1, step)
    rms = np.sqrt(np.mean(np.square(blocks, dtype=np.float64), axis=1))
    for turn in turns:
        if turn['role'] == 'silent':
            continue
        i, j = turn['i'], turn['j']
        # A TTS punctuation token can include more than a second of silence.
        # Measure each sentence separately, keeping the phoneme clock within it.
        start = i
        for k in range(i, j):
            last = marks[k]
            if k+1 != j and not STOP.search(last['word']) and not SOFT.search(last['word']):
                continue
            first = marks[start]
            lo = int(first['a']*100)
            level = rms[lo:round(last['b']*100)]
            start = k+1
            if not len(level):
                continue
            active = np.flatnonzero(level > max(.0015, np.percentile(level, 95)*.022))
            if len(active) < 3:
                continue
            onset = (lo+active[0])/100
            release = (lo+active[-1]+1)/100
            if first['a']+.09 < onset < first['b']-.06:
                first['a'] = float(onset-.02)
            if last['a']-.02 <= release < last['b']-.11:
                last['b'] = float(max(last['a']+.05, release+.04))


def mark_phrases(words, turns, zh):
    # Tokenise inside each clause so punctuation and speaker changes are hard
    # boundaries. The planner can use the same lexical breaks as the subtitles.
    if not zh:
        return
    import jieba
    for turn in turns:
        start = turn['i']
        for k in range(start, turn['j']):
            if k+1 < turn['j'] and not re.search(r'[，。、；：！？]', words[k]['word']):
                continue
            text = ''.join(re.findall(r'[\u4e00-\u9fff]', ''.join(m['word'] for m in words[start:k+1])))
            if len(text) == k+1-start:
                for _, a, b in jieba.tokenize(text):
                    for pos in range(start+a+1, start+b):
                        words[pos]['joined'] = True
            start = k+1


def caption_ranges(words, start, stop, zh, cuts):
    """Balance complete phrases over a turn, avoiding dangling syllables."""
    limit, ideal = (14, 9) if zh else (30, 20)
    best = {start: (0, None)}
    for i in range(start, stop):
        length = inside = 0
        for j in range(i+1, stop+1):
            last = words[j-1]
            length += len(last['word']) + int(not zh and j > i+1)
            if length > limit and j > i+1:
                break
            duration = last['b'] - words[i]['a']
            cost = best[i][0] + 3 + 4*((length-ideal)/ideal)**2
            if j-i == 1 and stop-start > 1:
                cost += 14 if zh or length < 6 else 5
            if duration < .5:
                cost += 4
            if j < stop:
                if words[j].get('joined'):
                    cost += 28
                if not (STOP.search(last['word']) or SOFT.search(last['word'])):
                    cost += 2
                if not zh and last['word'].lower() in ('a','an','the','to','of','my','your','in','for'):
                    cost += 4
            if j > i+1:
                prev = words[j-2]
                if STOP.search(prev['word']):
                    inside += 7
                elif SOFT.search(prev['word']):
                    inside += 2
                if j-1 in cuts:
                    inside += 8
                if last['a'] - prev['b'] > .32:
                    inside += 16
            cost += inside
            if j not in best or cost < best[j][0]:
                best[j] = (cost, i)
    out = []
    while stop > start:
        prev = best[stop][1]
        out.append((prev, stop))
        stop = prev
    return reversed(out)

