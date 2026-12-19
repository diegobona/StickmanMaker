"""Inspect real audio samples and independent per-frame mouth records after the queue."""
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
import hashlib
import json
import shutil
import subprocess
import sys
import numpy as np
import soundfile as sf
from story.delivery import apply_delivery

ROOT=Path(__file__).resolve().parent
APP=Path(sys.argv[1]).resolve()
expected=dict(dual='GLGLG',single='GLGLG',lines='GLGLG',english='LGLGLGLG',
              magic='LGL',paper='',pov='GL',silent='',box='')

def read(p):
    return json.loads(p.read_bytes())

def reject_mutations(data, plan):
    for n in range(6):
        d=deepcopy(data)
        track=d['deliveryTrack']
        if n==0:track['castVersion']+=1
        if n==1:track['turns'][1]['voice']='another'
        if n==2:track['turns'][1]['role']='lead'
        if n==3:track['turns'][1]['a']+=.05
        if n==4:d['words'][11]['b']=d['words'][12]['a']+.01
        if n==5:d['cast']['spec']['guestVoice']='am_echo'
        try:apply_delivery(deepcopy(plan), d, d['cast'])
        except ValueError:continue
        raise AssertionError(n)

def inspect(name):
    folder=ROOT/name
    plan=read(folder/'timeline.json')
    src=read(folder/'input.json')
    report=read(folder/'report.json')
    if name=='dual':reject_mutations(src,plan)
    assert hashlib.sha256((folder/'film.mp4').read_bytes()).hexdigest()==report['sha256']
    assert report['frames']==900 and report['seconds']==30
    assert min(report['levels'][x] for x in ['music','foley','sound'])>0
    turns=plan['deliveryTrack']['turns']
    spoken=[r for r in turns if r['role'] in ('lead','guest')]
    assert ''.join(r['role'][0].upper() for r in spoken)==expected[name]
    wave,sr=sf.read(folder/'voice.wav')
    assert sr==48000 and len(wave)==30*sr
    if not spoken:
        assert not np.any(wave) and not plan['captions'] and not (folder/'captions.srt').exists()
    if src['delivery']=='spoken':
        join='' if 'speechWords' in plan else ' '
        assert join.join(c['text'] for c in plan['captions'])==src['text']
        assert not any(c['text'].endswith('“') for c in plan['captions'])
    for turn in turns:
        if turn['role']=='silent':
            # Ignore filter transients of the global tempo change at either edge.
            interior=wave[round((turn['a']+.08)*sr):round((turn['b']-.08)*sr)]
            assert not np.any(interior), (name,turn)
        elif turn in spoken:
            part=wave[round(turn['a']*sr):round(turn['b']*sr)]
            assert np.sqrt(np.mean(part**2))>.002
    with TemporaryDirectory() as td:
        for file in ('timeline.json',):
            shutil.copyfile(folder/file,Path(td)/file)
        (Path(td)/'cast.json').write_text(json.dumps(src['cast']))
        subprocess.run(['node',str(APP/'vendor/engine/stage.cjs'),'--probe'],cwd=td,
                       check=True,stdout=subprocess.DEVNULL,timeout=100)
        rows=read(Path(td)/'motion.json')['byShot']
    assert sum(r['frames'] for r in rows)==900
    counts={r['i']:0 for r in spoken}
    for row in rows:
        for key,actors in row.get('spokenEvents',{}).items():
            event=next(t for t in spoken if t['i']==int(key))
            assert actors['lead' if event['role']=='guest' else 'guest']==0
            counts[int(key)]+=actors[event['role']]
    assert sum(counts.values())==sum(r['speaking'] for r in rows)==report['motion']['speakingFrames']
    if src['cast']['spec']['dialogue']:
        assert all(counts.values()),(name,counts)
    if name=='magic':
        props=report['motion']['props']
        assert props['events']==10 and not props['missing']
    print(name,report['shots'],'shots',list(counts.values()),'mouth frames',flush=True)

def compare():
    samples=[]
    for name in ('single','dual'):
        folder=ROOT/name
        track=read(folder/'timeline.json')['deliveryTrack']
        turns=[r for r in track['turns'] if r['role'] in ('lead','guest')]
        wave,sr=sf.read(folder/'voice.wav')
        samples.extend([wave[round(sr*turns[0]['a']):round(sr*turns[3]['b'])],np.zeros(sr//2)])
    sf.write(ROOT/'compare.wav',np.concatenate(samples),sr)

if __name__=='__main__':
    for name in sys.argv[2:] or expected:
        inspect(name)
    if len(sys.argv)==2:compare()
