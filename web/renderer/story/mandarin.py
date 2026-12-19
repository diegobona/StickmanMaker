"""Mandarin speech, native captions and an aligned gloss for the shared stage."""
import re
from pathlib import Path

HAN = re.compile(r'[\u4e00-\u9fff]')
VOICES = {'af_heart':'zf_xiaoxiao', 'af_bella':'zf_xiaobei',
          'am_michael':'zm_yunxi', 'am_echo':'zm_yunjian'}

INNER=r'心想|暗想|心里想|心中想|心底想|默念|暗自(?:想|问|念)|心[里中底].{0,5}(?:说|问|念|嘀咕|回答|喊|告诉自己)|内心(?:独白|的声音)|心声'

def units(text):
    # One spoken character per mark, with surrounding punctuation preserved exactly.
    points=[i for i,s in enumerate(text) if HAN.match(s)]
    if not points:
        raise ValueError('empty narration')
    points[0]=0
    return [text[a:b] for a,b in zip(points,points[1:]+[len(text)])]

def speech_turns(text):
    """Quote boundaries in spoken glyphs. Only change voices for an explicit attribution."""
    previous=0
    offset=0
    for quote in re.finditer(r'“([^“”]+)”|"([^"]+)"|「([^「」]+)」',text):
        prefix=text[previous:quote.start()]
        offset+=len(HAN.findall(prefix))
        count=len(HAN.findall(quote[0]))
        sentence=re.split(r'[。！？；!?;]',prefix)[-1].rstrip(' ：:')
        context=re.split('[，,]',sentence)[-1]
        # In "她转过身，问我", the object of the speech verb is the listener.
        # Inherit a subject only within the same sentence, never across quotes.
        if re.match(r'^(?:说|问|告诉|提醒|对|拉|伸手|回头|接着|又说|补充|轻声|笑着|低声|大声|着急地|叹气)',context):
            subjects=re.findall(r'(?:^|[，,])(我(?!们)|他|她|朋友|同事|妈妈|爸爸|老板|老师|服务员|店员|摄影师|摄影老师|照相师|同学)',sentence)
            if subjects:
                context=subjects[-1]
        role='narrator'
        if re.search(INNER,context) and not re.search('说出口|大声|对我说|告诉我',context):
            role='thought'
        elif re.search(r'(?:手机|手表|音箱|广播|语音助手|导航|系统).{0,6}(?:响|说|播|提示|通知|补|提醒|显示)',context):
            role='device'
        elif re.search(r'(?:路人|有人|谁|远处|身后|街上).{0,9}(?:叫|喊|招呼)',context):
            role='off'
        elif re.search(r'(?:^|这时|然后|只见|我的)(?:他|她|老板|经理|服务员|店员|店长|主管|师傅|老师|同事|顾客|朋友|妈妈|爸爸|客人|摄影师|摄影老师|照相师|同学)(?:[一-鿿]{0,5}(?:说|道|问|答|喊|叫|回|点头|点点头|摆手|笑)[一-鿿]{0,3})?$',context):
            role='guest'
        elif re.search(r'我',context):
            role='lead'
        if count:
            yield offset,offset+count,role
        offset+=count
        previous=quote.end()


def speak(tts,text,voice,dialogue=False,pace=.92):
    from misaki.zh import ZHG2P
    import jieba
    from pypinyin import lazy_pinyin, Style
    import numpy as np
    glyphs=units(text)
    if not 95<=len(glyphs)<=148:
        raise ValueError('mandarin length')
    turns=list(speech_turns(text)) if dialogue else []
    announcements=any(r=='device' for _,_,r in turns)
    boundaries={b for _,b,role in turns if role=='lead'}
    pauses={}
    for a,b,role in turns:
        # Keep acted delivery apart from the narrator's direction.
        direction=''.join(glyphs[max(0,a-8):a])
        if role=='lead' and re.search('笑着|低声|大声|叹.{0,3}气|轻声|改口|脱口而出|喊道|惊叫',direction):
            boundaries.add(a)
            pauses[a]=.27 if '叹' in direction else .12
        if role=='device' and b-a<=4:
            pauses[a]=.32
            pauses[b]=.31
        if role=='lead' and announcements:
            boundaries.add(a)
        if role=='guest' and a>=2 and announcements:
            for i in range(a-2,max(0,a-5),-1):
                if '。' in glyphs[i-1]:
                    boundaries.add(i)
                    break
    phones=[]
    syllables=''.join(HAN.findall(text))
    for clause in re.findall(r'[\u4e00-\u9fff]+',text):
        for word in jieba.lcut(clause):
            pinyin=lazy_pinyin(word,style=Style.TONE3,neutral_tone_with_five=True)
            for n,py in enumerate(pinyin):
                if re.match('系(?:上|好|紧|着|住|牢|鞋带|围裙)',syllables[len(phones):]):
                    py='ji4'
                if re.match('得(?:连|很|太|像|快要|不得了)',syllables[len(phones):]):
                    py='de5'
                if re.match('得(?:直|浑身|满头|发抖)',syllables[len(phones):]) and len(phones) and syllables[len(phones)-1] in '吓急热累冷笑哭气疼跑':
                    py='de5'
                if re.match('待在',syllables[len(phones):]):
                    py='dai1'
                if re.match('着地',syllables[len(phones):]) and len(phones) and syllables[len(phones)-1] in '肢脚掌足腿手膝先':
                    py='zhuo2'
                if re.match('得最',syllables[len(phones):]) and len(phones) and syllables[len(phones)-1] in '走跑跳做说飞骑爬':
                    py='de5'
                if py=='yi1' and re.match('一[瓶条盒杯盆碗双张封]',syllables[len(phones):]):
                    py='yi4'
                ipa=ZHG2P.py2ipa(py).replace(chr(815),'')
                ipa=tts.tokenizer.known(ipa)
                if not ipa:
                    raise ValueError('pronunciation')
                phones.append((' ' if not n else '')+ipa)
    if len(phones)!=len(glyphs):
        raise ValueError('syllable count')
    groups=[]
    for i,(word,phone) in enumerate(zip(glyphs,phones)):
        mark=next((s for s in ZHG2P.map_punctuation(word) if s in ',.!?;:'),'')
        groups.append(phone+mark)
    parts,marks,offset=[],[],0
    start=0
    voices=[VOICES[voice]]*len(glyphs)
    if dialogue:
        other='zm_yunxi' if voice.startswith('af_') else 'zf_xiaoxiao'
        for a,b,role in turns:
            if role=='device':
                speaker='zf_xiaobei' if VOICES[voice]!='zf_xiaobei' else 'zm_yunjian'
                voices[a:b]=[speaker]*(b-a)
            elif role in ('guest','off'):
                speaker=other if role=='guest' else 'zm_yunjian'
                # Keep the selected narrator. Only a direct attribution can
                # override the contrast voice for a supporting speaker.
                prefix=''.join(glyphs[max(0,a-12):a])
                if role=='guest' and re.search(r'(?:她|妈妈|姐姐|妹妹|奶奶|女士)[一-鿿]{0,7}[：:，,]?[“「"]$',prefix):
                    speaker='zf_xiaobei' if VOICES[voice]!='zf_xiaobei' else 'zf_xiaoxiao'
                elif role=='guest' and re.search(r'(?:他|爸爸|哥哥|弟弟|爷爷|先生)[一-鿿]{0,7}[：:，,]?[“「"]$',prefix):
                    speaker='zm_yunxi' if VOICES[voice]!='zm_yunxi' else 'zm_yunjian'
                voices[a:b]=[speaker]*(b-a)
    breaths=[]
    while start<len(glyphs):
        change=next((i for i in range(start+1,len(voices)) if voices[i]!=voices[start] or i in boundaries),len(voices))
        end=min(change,start+58)
        if end<change:
            end=next((k for k in range(end,start+16,-1) if groups[k-1][-1] in '.!?'),end)
        chunk=''.join(groups[start:end]).strip()
        # A very short isolated reply needs a little lead-in for initial
        # fricatives. The silent cue is never assigned to a caption glyph.
        pickup=end-start<=2 and (chunk.endswith('!') and (start,end,'lead') in turns or
                                 chunk.endswith('?') and (start,end,'guest') in turns)
        if end-start<=3 and chunk.endswith(':') and end<len(voices) and voices[start]!=voices[end]:
            chunk=chunk[:-1]+'.'
        wave,sr,timings=tts.create_timed((', ' if pickup else '')+chunk,voice=voices[start],speed=pace,
                                       is_phonemes=True,continuous=True,trim=False)
        spoken=[m for m in timings if m.phoneme.strip()]
        if pickup and spoken and spoken[0].phoneme==',':
            spoken=spoken[1:]
        if ''.join(m.phoneme for m in spoken)!=''.join(chunk.split()):
            raise ValueError('mandarin timing')
        j=0
        for i in range(start,end):
            stop=j+len(groups[i].strip())
            marks.append(dict(word=glyphs[i],a=offset/sr+spoken[j].start,b=offset/sr+spoken[stop-1].end))
            j=stop
        if turns and end<len(glyphs):
            # Retain breath at a speaker change, without stacking two long silences.
            active=np.flatnonzero(np.abs(wave)>.012)
            if active.size:
                wave=wave[:max(int((marks[-1]['a']+.15)*sr)-offset,int(active[-1]+.23*sr))]
                marks[-1]['b']=min(marks[-1]['b'],(offset+len(wave))/sr)
        parts.append(wave)
        offset+=len(wave)
        start=end
        if end<len(glyphs):
            if turns and (voices[end]!=voices[end-1] or re.search('[。！？.!?]',glyphs[end-1])):
                breaths.append((len(parts),end))
            pause=np.zeros(int(pauses.get(end,.14)*sr),dtype=np.float32)
            parts.append(pause)
            offset+=len(pause)
    # Fast dialogue can just miss the time-stretch window. Extend only the
    # pauses we inserted between takes, never split a rendered syllable.
    if offset/sr < 29.45*.83 and breaths:
        extra=min(round(sr*.215),round((29.45*.90*sr-offset)/len(breaths)))
        for part,first in breaths:
            parts[part]=np.pad(parts[part],(0,extra))
            for m in marks[first:]:
                m['a']+=extra/sr
                m['b']+=extra/sr
            offset+=extra
    return parts,marks,offset,sr


def clauses(marks):
    start=0
    for i,m in enumerate(marks):
        if not HAN.fullmatch(m['word'][-1]) or i==len(marks)-1:
            yield start,i+1
            start=i+1


def visual_words(marks,lines):
    # Keep the boundaries of every Mandarin phrase. English word marks are
    # approximations for staging only. They never determine subtitle timing.
    spans=list(clauses(marks))
    if not isinstance(lines,list) or len(lines)!=len(spans):
        raise ValueError('missing translation')
    words=[]
    for (a,b),line in zip(spans,lines):
        if not isinstance(line,str) or not re.fullmatch(r"""[a-zA-Z0-9 .,!?'"\-]{1,360}""",line):
            raise ValueError('invalid translation')
        chunk=line.split()
        if not chunk or not all(re.search('[A-Za-z0-9]',w) for w in chunk):
            raise ValueError('empty phrase')
        clean=chunk[-1].rstrip('.,?!')
        tail=marks[b-1]['word']
        chunk[-1]=clean+('?' if re.search('[？?]',tail) else '.' if re.search('[。！.!]',tail) or b==len(marks) else ',')
        begin=marks[a]['a']
        delta=(marks[b-1]['b']-begin)/len(chunk)
        for i,w in enumerate(chunk):
            words.append(dict(word=w,a=begin+delta*i,b=begin+delta*(i+1)))
    if len(words)>160:
        raise ValueError('translation size')
    return ' '.join(w['word'] for w in words),words


def subtitle_ranges(marks):
    # Prefer punctuation. At long clauses break near a lexical boundary.
    import jieba
    turns=list(speech_turns(''.join(w['word'] for w in marks)))
    cuts={i for i,_,_ in turns} if any(r=='device' for _,_,r in turns) else set()
    # After a change of speaker, a short attribution must not preview
    # the next line while the previous speaker is still on screen.
    for (a,b,prev),(i,_,role) in zip(turns,turns[1:]):
        if i-b<4 and prev!=role and role in ('lead','guest') and len(turns)>2:
            cuts.add(i)
    start=0
    for a,b in clauses(marks):
        if b-start<4 and b<len(marks) and b not in cuts and not re.search(r'[。！？.!?]',marks[b-1]['word']):
            continue
        if b-start>11:
            text=''.join(HAN.search(x['word'])[0] for x in marks[start:b])
            boundaries={start+i for _,_,i in jieba.tokenize(text)}
            while b-start>11:
                target=min(10,(b-start+1)//2)
                stop=min(range(start+4,start+12),key=lambda i:abs(i-start-target)+2*(i not in boundaries))
                yield start,stop
                start=stop
        yield start,b
        start=b


def localize(plan,marks,text,voice):
    if [m['word'] for m in marks]!=units(text):
        raise ValueError('speech mismatch')
    caps=[]
    for i,j in subtitle_ranges(marks):
        caps.append(dict(i=i,j=j,text=''.join(w['word'] for w in marks[i:j]),
                         a=marks[i]['a'] if i else 0,b=marks[j]['a'] if j<len(marks) else plan['seconds']))
    plan.update(language='zh',speechWords=marks,voice=VOICES[voice],captions=caps,planner='translated-local')
    # Independent of the visual route. Quoted inner speech has a narrator
    # voice but cannot cause a visible speaker or a premature caption.
    internal=[dict(i=i,j=j,a=marks[i]['a'],b=min(marks[j-1]['b'],marks[j-1]['a']+.46))
              for i,j,r in speech_turns(text) if r=='thought']
    if internal:
        plan['thoughts']=internal
        cuts={v[k] for v in internal for k in ('i','j')}
        parts=[]
        for cap in caps:
            ends=[cap['i']]+sorted(k for k in cuts if cap['i']<k<cap['j'])+[cap['j']]
            for a,b in zip(ends,ends[1:]):
                parts.append(dict(i=a,j=b,text=''.join(w['word'] for w in marks[a:b]),
                                  a=marks[a]['a'] if a else 0,b=marks[b]['a'] if b<len(marks) else plan['seconds']))
        plan['captions']=parts
