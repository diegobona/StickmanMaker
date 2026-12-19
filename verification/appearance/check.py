"""Local checks for character snapshots, gestures and wearable assignments."""
from copy import deepcopy
from characters import catalog,resolve_cast
from story.planner import build,parse,classify
from story.prop_state import commands

default=resolve_cast(None)
assert resolve_cast(deepcopy(default))==default
for feature,options in catalog['features'].items():
    for value in options:
        data=deepcopy(default)
        data['spec']['guest'][feature]=value
        assert resolve_cast(data)==data
    for invalid in [False,{},'unlisted']:
        data=deepcopy(default)
        data['spec']['lead'][feature]=invalid
        try:
            resolve_cast(data)
        except ValueError:
            continue
        raise AssertionError(feature)

def shot(text):
    marks=[dict(word=w,a=i*2.,b=i*2.+1) for i,w in enumerate(text.split())]
    return build(text,marks,cast=default)['shots'][0]

for text in ['A teacher waves.', 'I wave to them.', 'The boy waves.', 'They wave their hands.']:
    action=shot(text)
    assert 'wave' in action['features'] and action['item']!='water-wave',action
for text in ['A wave crashes against the rocks.', 'We watch the waves.']:
    action=shot(text)
    assert 'wave' not in action['features'] and action['item']=='water-wave',action
for text in ['She never waves.', 'I do not wave.', 'He waves a flag.']:
    action=shot(text)
    assert 'wave' not in action['features'] and action['item']!='water-wave',action

for text,actor,worn in [('She removes her glasses.','lead','lead'),
                        ('He removes his hat.','guest','guest'),
                        ('I remove your hat.','lead','guest'),
                        ('A nurse takes off her glasses.','lead','lead'),
                        ('The student removes his cap.','guest','guest'),
                        ('A man takes off her hat.','guest','lead'),
                        ('The child wears their glasses.','lead','lead'),
                        ('She takes off his glasses.','lead','guest')]:
    words=[dict(w=v) for v in text.split()]
    syntax=[]
    lemmas,_,mentions,*_=parse(words,syntax)
    s=dict(actor=actor,mode='narration',outcome='neutral',text=text,start=0,stop=len(words),interaction='none')
    result=list(commands(s,words,syntax,lemmas,mentions,classify))
    assert len(result)==1 and result[0][1].wearer==worn,(text,result)
print('PASS appearance catalog, legacy input, malformed features, nine gesture contexts and eight wearer bindings')
