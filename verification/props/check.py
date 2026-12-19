"""Small, independent examples. No original film, credentials, or live API needed."""
from tempfile import TemporaryDirectory
from pathlib import Path
from replay import build, sheet, resolve_cast
from story.planner import check, DRAWABLE
import direct

count = 0
def case(text, target=None, action='inspect'):
    global count
    count += 1
    marks=[dict(word=w,a=.34*i+.1,b=.34*i+.37) for i,w in enumerate(text.split())]
    story=None
    if target:
        ref=[direct.clean(w) for w in text.split()].index(target)
        story={'beats':[dict(start=0,cue=1,ref=ref,object=target,action=action,
                setting='room',camera='medium',direction='none',outcome='neutral',expression='focused')]}
    plan=build(text,marks,story=story)
    check(plan)
    assert not target or plan['planner']=='structured'
    return plan

def only(plan):
    assert len(plan['shots'])==1
    return plan['shots'][0]

for word,binding,action,text in (
    ('coach','person','speak','I asked my coach.'),
    ('neighbor','person','hold','I thanked my neighbor.'),
    ('library','place','move','I walked to the library.'),
    ('museum','place','move','I walked through the museum.'),
    ('decision','intent','hold','I made a decision.'),
    ('courage','intent','show','I found my courage.'),
    ('hand','body','hold','I raised my hand.'),
    ('thing','generic','hold','I imagined a thing.')):
    plan=case(text,word,action)
    s=only(plan)
    assert not plan['warnings'] and not s['item'] and s['binding']==binding,(s,plan['warnings'])
    if word=='hand':
        assert (s['action'],s['direction'])==('show','up')

for word,expected in [('billfold','wallet'),('parka','coat'),('fork','fork'),('switch','push-button'),
                      ('snapshot','framed-picture'),('cake','shortcake'),('camera','camera')]:
    s=only(case(f'I examined the {word}.',word))
    assert s['item']==expected and s['item'] in DRAWABLE,s
assert only(case('I ate rice.'))['item']=='cooked-rice'
p=case('I carried a sack of rice. I examined the sack. I grabbed my backpack.')
assert [s['item'] for s in p['shots']]==['rice-sack','rice-sack','backpack'],p['shots']
p=case('I carried a phone. I pressed its button.')
assert [s['item'] for s in p['shots']]==['mobile-phone']*2,p['shots']
assert only(case('I had no umbrella.'))['binding']=='absent'
assert only(case('I never opened the umbrella.'))['binding']!='absent'
assert 'portrait' in only(case('I showed a selfie.'))['features']
assert 'portrait' not in only(case('I showed the picture of a lake.'))['features']
for target,action,text,code in (
    ('quasarimeter','use','I used a quasarimeter.','missing_prop'),
    (None,'reach','I reached for a fluxometer.','unresolved_object'),
    (None,'place','I placed a fluxometer on the desk.','unresolved_object')):
    plan=case(text,target,action)
    s=only(plan)
    assert not s['item'] and s['binding']=='unsupported' and not s['word'],s
    assert s['action'] in ('reach','inspect','show')
    assert plan['warnings']==[dict(shot=1,code=code,term=target or 'fluxometer')],plan['warnings']
    with TemporaryDirectory() as folder:
        # Even a legacy timeline that still includes the text cannot paint a label.
        s['word']='LEGACY PLACEHOLDER'
        assert not sheet(Path(folder),plan,resolve_cast(None))

with TemporaryDirectory() as folder:
    p=case('I pressed the red switch. I reached for my billfold. I held a fork. I showed a selfie.')
    assert not sheet(Path(folder),p,resolve_cast(None))
print('PASS',count,'offline role, alias, reference, negation and unsupported prop checks')
