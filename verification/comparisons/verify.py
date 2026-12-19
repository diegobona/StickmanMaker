"""Offline release checks for the first ten scripts and two follow-ups."""
from replay import APP, ROOT, SOURCE, read, build, resolve_cast
from freeze import digest, seal

version=seal()
for f in version['files']:
    path=ROOT.parents[1]/'web'/'renderer'/f
    if path.exists():
        assert path.read_bytes()==(APP/f).read_bytes(),f
stories=read(ROOT/'stories.json')
all_groups={}
frames=group_frames=shots=group_shots=encoded=0
for name in ['k1','k2','p2','p1','g1','g2','w1','w2','s1','s2',*stories]:
    test=name in stories
    original=(ROOT/'fresh' if test else SOURCE)/name
    folder=ROOT/('retest' if test else 'after')/name
    data=read(original/'input.json')
    timeline=read(folder/'timeline.json')
    old=read(original/'timeline.json')
    assert timeline['captions']==old['captions']
    current=build(data['text'],data['words'],story=data.get('storyboard'),cast=resolve_cast(data['cast']))
    assert current==timeline,name
    rows=read(folder/'motion.json')['byShot']
    assert sum(r['frames'] for r in rows)==900
    groups=all_groups[name]=[]
    for s,r in zip(timeline['shots'],rows,strict=True):
        shots+=1
        frames+=r['frames']
        assert r['maxGripError']<=2 and r['maxFloorError']<=2 and r['maxStep']<=48 and r['objectBottom']<=690
        g=s.get('layout')
        groups.append(g)
        if g:
            group_shots+=1
            group_frames+=r['objectFrames']
            assert r['instanceCount']==len(g['objects']) and r['frames']==r['objectFrames']
            assert not r.get('overlapFrames') and not r.get('countErrors') and r.get('maxSupportError',0)<=2
            for o,(x,y) in zip(g['objects'],r['positions'],strict=True):
                if o['pos']=='pan':
                    side=o['side']
                    assert x==145+250*side and abs(y-(490+(1-2*side)*25*g['tilt']))<1,(name,r)
    if not test and name not in ('k1','k2','p2'):
        assert timeline==old,name
        continue
    encoded+=1
    for f in ('input.json','voice.wav','captions.srt'):
        assert digest(original/f)==digest(folder/f)
    report=read(folder/'report.json')
    assert report['sha256']==digest(folder/'film.mp4')
    assert report['seconds']==30 and report['frames']==900 and min(report['levels'].values())>0
    assert [w['code'] for w in report['warnings']]==(['background_fallback'] if name=='k2' else []),report['warnings']
    if test:
        assert data['text']==stories[name] and 'storyboard' not in data
        first,latest=[read(d/'run.json') for d in (original,folder)]
        assert latest['engine']==version['sha256'] and latest['source']==first['source']==digest(ROOT/'stories.json')
        assert read(original/'report.json')['sha256']==digest(original/'film.mp4')
    print(name,report['shots'],'shots',report['elapsedSeconds']['qc'],'seconds',report['warnings'])
a,b,c,d,e=[all_groups[n] for n in ('k1','k2','p2','density','perspective')]
assert all([(o['item'],o['material']) for o in g['objects']]==[('spoon','metal'),('spoon','wood')] for g in a)
assert [(a[i]['dimension'],a[i]['relation']) for i in (0,4,5,6)]==[('feel',-1),('temperature',0),('flow',1),('flow',1)]
assert [g['tilt'] for g in b[3:]]==[1,0,-1,-1,-1,-1,-1]
assert [o['item'] for o in b[-1]['objects']]==['red-apple','rice-sack']
assert b[6]['world']=='earth' and b[8]['world']=='moon' and b[8]['reduced']
assert [(o['color'],o['pos']) for o in c[7]['objects']]==[('blue','foot'),('red','foot')]
assert all([(o['material'],o['side']) for o in g['objects']]==[('glass',1),('rubber',0)] for g in d[:-1])
assert d[5]['tilt']==-1 and d[5]['relation']==1
assert all([o['color'] for o in g['objects']]==['yellow','blue'] for g in e)
assert e[2]['near']==e[3]['near']==1 and e[4]['near'] is None and e[5]['relation']==0
assert encoded==5 and frames==10800 and shots==114
print('PASS',encoded,'films,',frames,'frames,',shots,'shots,',group_frames,'group frames,',group_shots,'group shots')
