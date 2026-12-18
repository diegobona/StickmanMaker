"""Recheck the actual files and exercise the renderer with object substitutions.
Run in an offline renderer with /tests/semantic and /tests/motion mounted.
"""
import json,hashlib,sys,tempfile,subprocess
import soundfile as sf
import numpy as np
from pathlib import Path
sys.path[:0]=['/app/vendor/engine','/app/vendor','/app']
from story.planner import build,check
root=Path(__file__).resolve().parent

def read(p):
    return json.loads(p.read_bytes())

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def metrics(rows):
    for s in rows:
        assert s['frames']>0 and s['poses']<=s['frames'],s
        assert s['maxGripError']<=2 and s['maxFloorError']<=2,s
        assert s['objectBottom']<=690 and s['maxStep']<=48,s
        assert s['repeat']<3,s
    return (sum(s['handFrames'] for s in rows),sum(s['feet'] for s in rows))

def demo():
    shots=hands=feet=frames=0
    spaces=set()
    for name in ('kitchen','garden','phone','stage','desk','bike','library'):
        parent=root/name
        timeline=read(parent/'timeline.json')
        check(timeline)
        report=read(parent/'report.json')
        track=read(parent/'motion.json')
        rows=track['byShot']
        source=read(parent/'input.json')
        assert build(source['text'],source['words'],story=source.get('storyboard'))==timeline
        assert len(rows)==len(timeline['shots'])==report['shots']
        assert report['seconds']==30 and report['frames']==900==sum(x['frames'] for x in rows)
        assert digest(parent/'film.mp4')==report['sha256']
        assert not report['warnings'],report['warnings']
        if name!='library':
            prior=root.parent/'semantic'/name
            assert timeline==read(prior/'timeline.json')
            # Float WAV has a creation timestamp. Compare decoded PCM for the mix.
            assert np.array_equal(sf.read(parent/'sound.wav')[0],sf.read(prior/'sound.wav')[0])
            for f in ('voice.wav','input.json','captions.srt','speech.wav','music.wav','foley.wav'):
                assert digest(parent/f)==digest(prior/f),(name,f)
        else:
            assert 'storyboard' not in source and timeline['planner']=='local-minilm'
            assert {'library','cafe'}==set(track['sets'])
            assert any(x['item']=='hot-beverage' and x['action']=='drink' for x in timeline['shots'])
        if name in ('garden','library','kitchen'):
            assert report['sha256']==read(root/'queue'/name/'check.json')['sha256']
        h,f=metrics(rows)
        spaces.update(track['sets'])
        hands+=h;feet+=f;shots+=len(rows);frames+=report['frames']
        print('OK',name,report['frames'],'frames',len(rows),'shots',h,'hand targets',f,'support targets',track['sets'])
    print('PASS',frames,'frames',shots,'shots',hands,'hand samples',feet,'foot/pedal samples',len(spaces),'sets')

def variants():
    for text,expected in [
        ('I lifted my glass. I took a gulp.', 'drink'),
        ('I picked up a pear. I took a bite.', 'eat'),
        ('I was nervous. I took a breath.', 'breathe')]:
        ws=[dict(word=w,a=.38*i+.06,b=.38*i+.36) for i,w in enumerate(text.split())]
        plan=build(text,ws)
        assert plan['shots'][-1]['action']==expected,(text,plan['shots'][-1])
    # No story or filename is passed to the stage other than a normal timeline.
    # Both arm contact and the rendered object's lower extent are sampled.
    for items in [('pear','orange','mug','notebook','camera','umbrella'),('skateboard','motorcycle','scooter')]:
        transport=items[0]=='skateboard'
        text=' '.join((f'I rode my {obj}. I stopped.' if transport else f'I grabbed my {obj}. I put it down.') for obj in items)
        dt=29.6/len(text.split())
        ws=[dict(word=w,a=i*dt+.02,b=(i+1)*dt) for i,w in enumerate(text.split())]
        plan=build(text,ws)
        assert len(plan['shots'])==2*len(items)
        for i in range(0,len(plan['shots']),2):
            a,b=plan['shots'][i:i+2]
            assert a['item'] and a['item']==b['item'],(a['text'],a['item'],b['item'])
            assert [a['action'],b['action']]==(['move','stop'] if transport else ['reach','place'])
        with tempfile.TemporaryDirectory() as wd:
            (Path(wd)/'timeline.json').write_text(json.dumps(plan))
            subprocess.run(['node','/app/vendor/engine/stage.cjs','--probe'],cwd=wd,check=True)
            rows=read(Path(wd)/'motion.json')['byShot']
            assert sum(x['frames'] for x in rows)==900
            if not transport:
                assert all(x['handFrames']>0 for x in rows)
            h,f=metrics(rows)
            print('OK substitution',items,h,'hand samples',f,'support samples')
if __name__=='__main__':
    if '--variants' not in sys.argv:
        demo()
    variants()
