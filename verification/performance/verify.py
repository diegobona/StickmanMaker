"""Recheck the actual files and exercise the renderer with object substitutions.
Run in an offline renderer with /tests/motion and /tests/performance mounted.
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
    joins=0
    inserts=set()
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
        prior=root.parent/'motion'/name
        assert timeline==read(prior/'timeline.json')
        # Float WAV has a creation timestamp. Compare decoded PCM for the mix.
        assert np.array_equal(sf.read(parent/'sound.wav')[0],sf.read(prior/'sound.wav')[0])
        for f in ('voice.wav','input.json','captions.srt','speech.wav','music.wav','foley.wav'):
            assert digest(parent/f)==digest(prior/f),(name,f)
        if name=='library':
            assert 'storyboard' not in source and timeline['planner']=='local-minilm'
            assert {'library','cafe'}==set(track['sets'])
            assert any(x['item']=='hot-beverage' and x['action']=='drink' for x in timeline['shots'])
        if name in ('stage','library'):
            assert report['sha256']==read(root/'queue'/name/'check.json')['sha256']
        assert sum(x['acting'] for x in rows)==900
        assert all('joinDelta' in x and x['joinDelta']<1 for x in rows if x['join'])
        assert report['cast']['version']==1 and report['motion']['guestFrames']==0
        inserts.update(report['motion']['inserts'])
        joins+=report['motion']['joins']
        h,f=metrics(rows)
        spaces.update(track['sets'])
        hands+=h;feet+=f;shots+=len(rows);frames+=report['frames']
        print('OK',name,report['frames'],'frames',len(rows),'shots',h,'hand targets',f,'support targets',track['sets'])
    assert joins>=7 and len(inserts)>=6
    print('Matched edits:',joins,'Insert shots:',sorted(inserts))
    print('PASS',frames,'frames',shots,'shots',hands,'hand samples',feet,'foot/pedal samples',len(spaces),'sets')

def roles():
    from characters import resolve_cast
    proof=read(root/'characters.json')
    assert proof['changedDuring'] in ('queued','rendering') and proof['primaryUnchanged'] and proof['secondaryRestored']
    for idx,name in enumerate(('duo','solo')):
        parent=root/name
        report=read(parent/'report.json')
        cast=resolve_cast(report['cast'])
        assert report['sha256']==digest(parent/'film.mp4')==proof[('earlier','later')[idx]]['sha256']
        assert cast['spec']['voice']==('am_michael','af_heart')[idx]
        assert not report['warnings']
        timeline=read(parent/'timeline.json')
        assert ' '.join(x['text'] for x in timeline['shots'])==(root/'story.txt').read_text().strip()
        assert all(s['item']!='memo' for s in timeline['shots'])
        assert set(report['motion']['sets'])=={'cafe','park'}
        (parent/'cast.json').write_text(json.dumps(cast))
        for mode in ('--sheet','--probe'):
            subprocess.run(['node','/app/vendor/engine/stage.cjs',mode],cwd=parent,check=True)
        rows=read(parent/'motion.json')['byShot']
        metrics(rows)
        assert sum(x['frames'] for x in rows)==900
        assert sum(x['guestFrames'] for x in rows)==report['motion']['guestFrames']
        assert bool(sum(x['guestFrames'] for x in rows))==(idx==0)
        assert sum(x['speaking'] for x in rows)>0
        assert report['levels']['music']>0 and report['levels']['speech']>0
        print('OK',name,'v',cast['version'],cast['spec']['voice'],report['motion']['guestFrames'],'guest frame renders')
    deltas=read(root/'continuity.json')
    assert len(deltas)==7 and all(d['after']<d['before'] for d in deltas)
    print('PASS same text and 2 character versions. Max position step before/after',
          max(d['before'] for d in deltas),max(d['after'] for d in deltas))

def variants():
    for text,expect in [('I sang a high note.', ''),('I wrote a note.', 'memo'),
                        ('I sang a tune. I wrote a note.', 'memo')]:
        ws=[dict(word=w,a=.38*i+.06,b=.38*i+.36) for i,w in enumerate(text.split())]
        shot=build(text,ws)['shots'][-1]
        assert shot['item']==expect,(text,shot['item'])
    print("Note sense: music vs writing OK")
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
                assert all(x['join'] and x['joinDelta']<1 for x in rows[1::2]), rows
            h,f=metrics(rows)
            print('OK substitution',items,h,'hand samples',f,'support samples')
if __name__=='__main__':
    if '--variants' not in sys.argv:
        demo()
        roles()
    variants()
