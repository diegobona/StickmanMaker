"""Compile a small set of physical instances from indexed English narration.
Keep counts, material, position and evidence for a comparison separate from the
catalog key. All indices are local to an object group; no coordinates come from text.
"""
import re

MAX_ITEMS=4
NUMBERS=dict(one=1,two=2,both=2,pair=2,three=3,four=4,five=5,six=6,seven=7,eight=8,nine=9,ten=10,
             eleven=11,twelve=12,dozen=12,hundred=100)
MATERIALS={v:k for k,terms in {
    'metal':'metal metallic steel iron silver aluminum aluminium stainless',
    'wood':'wood wooden oak bamboo pine timber',
    'plastic':'plastic acrylic polymer',
    'glass':'glass crystal',
    'copper':'copper bronze brass',
    'stone':'stone marble granite concrete',
    'rubber':'rubber silicone',
}.items() for v in terms.split()}
COLORS={'red','green','blue','purple','pink','yellow','white','black','orange','brown'}
UNKNOWN={'ceramic','paper','porcelain','cardboard','wool','fabric','ceramics','clay','leather','gold','titanium'}
EXCLUDE={'rig','instrument','fixed','vehicle','furniture','control','time','calendar','message','tech','plant','liquid'}
SCENERY={'balance-scale','globe-showing-americas','thermometer','wheel','seat','gear','wood','ear','eyes','brain','red-heart'}
DIMS={'mass','temperature','feel','flow','size','length','weight','none'}
SPOTS={'table','hand','pan','foot'}
CONTEXT={'left','right','compare','both','together','side','pair','weigh','mass','weight','scale','heavier','lighter','temperature',
         'heat','skin','gravity','colder','hotter','warmer','taller','shorter','longer','larger','smaller','bigger',
         'equal','same','than','balance','difference','identical','heaviest','lightest'}
CUES={'check','inspect','see','feel','notice','look','touch','lift','hold','place','set','put','pick','show'}
START={'a','an','another','new','other'}
NEG={'never','not',"n't",'no','neither','without','zero','none'}
def count_of(w):
    return NUMBERS.get(w,int(w) if w.isdecimal() and len(w)<=5 else 0)

def descriptors(words):
    return (next((MATERIALS[w] for w in reversed(words) if w in MATERIALS),''),
            next((w for w in reversed(words) if w in COLORS),''))

def dimension(text):
    if re.search(r'\b(heat|energy|warmth|conducts?|conductivity)\b',text):
        return 'flow'
    if re.search(r'\b(cold(?:er)?|warm(?:er)?|hot(?:ter)?|cool(?:er)?|temperatures?)\b',text):
        return 'feel' if re.search(r'\b(feels?|felt|touch|seems?)\b',text) else 'temperature'
    if re.search(r'\bmass\b',text):
        return 'mass'
    if re.search(r'\b(weigh\w*|heavy|heav\w+|lighter|lightest|gravity|balance[ds]?)\b',text):
        return 'weight'
    if re.search(r'\b(size|larger|bigger|smaller)\b',text):return 'size'
    if re.search(r'\b(length|height|shorter|longer|taller)\b',text):return 'length'
    return 'none'

def relation(text,dim,focus):
    """Positive means first exceeds second. A question or a negation isn't a measurement."""
    if dim=='none' or re.search(r"\b(?:not|never|neither|without)\b|n['’]t\b",text):
        return None
    # Scope contrastive clauses to the measurement. Equal shape can coexist with unequal mass.
    tail=re.split(r'\b(?:but|yet|while|whereas)\b',text)[-1]
    if '?' not in text and dimension(tail)==dim:text=tail
    if '?' in text and not (dim=='feel' and text.startswith('why ')):
        return None
    if re.search(r'\b(same|equal|equally|identical|alike|balanced)\b|\bas \w+ as\b',text):
        return 0
    if focus not in (0,1) or re.search(r'\b(both|each|they)\b.*\b(more|less)\b',text):
        return None
    sign=None
    if re.search(r'\b(heavier|heaviest|faster|quicker|hotter|warmer|larger|bigger|longer|taller|more|greater)\b',text):
        sign=1
    elif re.search(r'\b(lighter|lightest|slower|colder|cooler|smaller|shorter|less)\b',text):
        sign=-1
    return sign if focus==0 or sign is None else -sign

def references(a,b,raw,lemmas,mentions,classify,prior):
    """Return only grounded objects. A modified 'one' can repeat the preceding head."""
    refs=[]
    base=prior[0]['item'] if prior else ''
    start=a
    for j in range(a,b):
        w=raw[j]
        key=mentions.get(j)
        if key and (key in SCENERY or classify(key) in EXCLUDE):
            key=None
        if (w in MATERIALS or w in COLORS or w in UNKNOWN) and j+1<b and j+1 in mentions:
            continue
        # Some materials can also name utensils. Resolve a bare material against the active pair.
        if key and w in MATERIALS and not any(m in raw[max(a,j-2):j] for m in ('a','an','another')):
            described=next((o for o in prior if o['material']==MATERIALS[w]),None)
            if described:
                refs.append(dict(item=described['item'],material=MATERIALS[w],color=described['color'],
                                 count=1,at=j,fresh=False,different=False,unknown=''))
                start=j+1
                continue
        if key and refs and key==refs[-1]['item'] and j-refs[-1]['at']<=2 and (
                j==refs[-1]['at']+1 or raw[j-1]=='of'):
            start=j+1
            continue
        mods=raw[max(start,j-5):j]
        for k in range(len(mods)-1,-1,-1):
            if mods[k] in {'than','and','but','then','versus','beside','with','on','in','at'}:
                mods=mods[k+1:]
                break
        # Only count modifiers in the noun phrase, never in an earlier time span.
        for k in range(len(mods)-1,-1,-1):
            v=mods[k]
            if not (count_of(v) or v in MATERIALS or v in UNKNOWN|COLORS|START|{'different','same','identical','small','tiny','large','big','little','of','matching','long','short','heavy','light'}):
                mods=mods[k+1:]
                break
        material,color=descriptors(mods)
        # A noun can be described before or after it is named. Keep the attribute
        # within its clause, including an elided head such as "the other is green".
        tail=raw[j+1:min(b,j+7)]
        if tail and tail[0] in {'is','are','was','were','looks','look','made'}:
            prefix=0 if tail[0]=='made' else 1
            if tail[prefix:prefix+2]==['made','of']:prefix+=2
            attrs=[]
            for x in tail[prefix:]:
                if x not in MATERIALS and x not in COLORS:break
                attrs.append(x)
            if attrs and (key or base and w in {'one','other','first','second'}):
                key=key or base
                m,c=descriptors(attrs)
                material=m or material
                color=c or color
        if key and not material and not color and not mods and w in {'wood','metal'}:
            continue
        if not key and w in ('one','ones') and base and (material or color or 'other' in mods):
            key=base
        if not key:continue
        # Shared head, e.g. a copper and a steel cylinder.
        if not refs and (material or color) and 'and' in raw[a:j]:
            before=raw[a:raw.index('and',a,j)]
            m,c=descriptors(before)
            if m or c:
                refs.append(dict(item=key,material=m,color=c,count=1,at=a,fresh=True,different=False,unknown=''))
        quantity=next((count_of(m) for m in reversed(mods) if count_of(m)),1)
        refs.append(dict(item=key,material=material,color=color,count=quantity,at=j,
                         fresh=bool(set(mods)&START),different='different' in mods,
                         unknown=next((m for m in mods if m in UNKNOWN),'')))
        base=key
        start=j+1
    return refs

def arrange(plan,lemma,mentions,classify):
    raw=[re.sub('[^a-z0-9]','',w['w'].lower()) for w in plan['words']]
    pool=[]
    last=[]
    last_focus=None
    history=[]
    weighing=False
    fact=None
    for n,s in enumerate(plan['shots']):
        a,b=s['start'],s['stop']
        sentence=s['text'].lower()
        words=raw[a:b]
        terms=set(words)|set(lemma[a:b])
        prev=plan['shots'][n-1] if n else {}
        def warn(code,term):
            note=dict(shot=n+1,code=code,term=term)
            if note not in plan['warnings']:plan['warnings'].append(note)
        if (s['action'] in ('drink','eat','write','read','grow','work') or s['kind'] in ('instrument','rig','vehicle','control') or s['mode'] in ('dialogue','message') or s['binding']=='absent' or s['interaction'] in
                ('transfer','offer','point','knock','open','close','pass') or s['actor']=='both' and 'each other' in sentence):
            pool=[];last=[];weighing=False
            continue
        refs=references(a,b,raw,lemma,mentions,classify,pool or last)
        dim=dimension(sentence)
        pans='pan' in terms and bool(terms&{'left','right','both','other','weigh','balance'} or weighing)
        on_scale=('balance-scale' in (mentions.get(i) for i in range(a,b)) or 'scale' in terms or pans
                  or 'weigh' in terms and s['action']=='compare' and not terms&{'same','both','each'})
        comparison=bool(terms&CONTEXT or on_scale)
        joined=bool(words and words[0] in ('and','then','next','another','beside'))
        candidates=pool or last
        if ('it' in terms and terms&{'beside','near','by','next'} and s['action']=='place' and
                candidates and refs and s['item'] and s['item'] not in {x['item'] for x in refs}):
            target=next((x for x in candidates if x['item']==s['item']),None)
            if target:
                refs.insert(0,dict(item=target['item'],material=target['material'],color=target['color'],
                    count=1,fresh=False,different=False,at=a,unknown=''))
        if not refs and candidates and 'other' in terms and 'made' in terms:
            material,color=descriptors(words)
            if material:
                refs.append(dict(item=candidates[0]['item'],material=material,color=color,at=a,
                                 count=1,fresh=True,different=False,unknown=''))
        if not refs and candidates:
            for i in range(a,b):
                w=raw[i]
                mat=MATERIALS.get(w)
                match=next((o for o in candidates if (mat and o['material']==mat) or (w in COLORS and o['color']==w)),None)
                if match:
                    refs.append(dict(**{k:match[k] for k in ('item','color','material')},at=i,
                                     count=1,fresh=False,different=False,unknown=''))
        multiple=any(r['count']>1 for r in refs)
        qualified=any(r['material'] or r['unknown'] for r in refs)
        named={r['item'] for r in refs}
        prior={o['item'] for o in candidates}
        attach=bool(candidates and (joined or (comparison and named&prior) or named and named<=prior))
        continuation=bool(pool and (attach or not refs and (comparison or terms & CUES or
            terms & {'they','them','these','those','it','one','first','second','left','right','other'})))
        start=multiple or qualified or on_scale or len(refs)>1 and (comparison or terms & {'and','beside','next'}) or (
            len(refs)==1 and joined and last and (named!=prior or 'another' in terms))
        if multiple and terms&NEG and not pool:
            warn('comparison_unclear','negation')
        if not (continuation or start) or (terms&NEG and not pool):
            if comparison and dim!='none' and re.search(r'\b(heavier|lighter|longer|shorter|colder|hotter) than\b',sentence) and len(refs)<2:
                warn('comparison_unclear',dim)
            pool=[];weighing=False;fact=None;last_focus=None
            last=[dict(item=r['item'],material=r['material'],color=r['color'],pos='hand' if s['ownerAfter'] in ('lead','guest') else 'table')
                  for r in refs[:1] if not terms&NEG]
            continue
        if not continuation:
            history=[]
            pool=[dict(x) for x in last] if attach and not multiple else []
            if len(pool)==1 and joined and prev.get('interaction')=='pickup' and 'layout' not in prev:
                prev['layout']=dict(objects=[dict(pool[0],id=0,origin='table',side=0)],scale=False,dimension='none',
                    focus=0,relation=None,gravity=False,reduced=False,world='',previousTilt=0,tilt=0)
            weighing=False;fact=None;last_focus=None
        last=[]
        chosen=[]
        previous=[o['pos'] for o in pool]
        for ref in refs:
            item=ref['item']
            if ref['unknown']:
                warn('material_unclear',ref['unknown'])
            if ref['count']>MAX_ITEMS:
                warn('quantity_limit',str(ref['count']))
            matching=[i for i,o in enumerate(pool) if o['item']==item and
                (not ref['material'] or o['material']==ref['material']) and
                (not ref['color'] or o['color']==ref['color'])]
            # Refine slots already counted in this scene before allocating another object.
            # Do not overwrite an established color, material or an explicit extra item.
            if not matching and (ref['material'] or ref['color']) and not terms&{'another','new','extra'}:
                for i,o in enumerate(pool):
                    if i in chosen or o['item']!=item:continue
                    if any(o[k] and ref[k] and o[k]!=ref[k] for k in ('material','color')):continue
                    for prop in ('material','color'):
                        if not ref[prop]:continue
                        o[prop]=ref[prop]
                        for prior_layout in history:
                            if i<len(prior_layout['objects']):prior_layout['objects'][i][prop]=ref[prop]
                    matching.append(i)
                    if len(matching)>=ref['count']:break
            if ref['fresh'] and ref['count']==1 and (chosen or 'another' in terms or joined):
                matching=[i for i in matching if i not in chosen and not joined]
            for k in range(min(ref['count'],MAX_ITEMS)):
                if k<len(matching):
                    index=matching[k]
                elif len(pool)<MAX_ITEMS:
                    index=len(pool)
                    color=ref['color'] or (('blue','red','green','yellow')[k] if ref['different'] else '')
                    pool.append(dict(item=item,material=ref['material'],color=color,pos='table'))
                    previous.append('table')
                else:
                    warn('quantity_limit',str(len(pool)+1));break
                if index not in chosen:
                    chosen.append(index)
        if not pool:
            if comparison:warn('comparison_unclear',dim)
            continue
        if len(pool)==1 and 'both' in terms and not refs:
            warn('comparison_unclear','both')
        if len(chosen)<2:
            if 'first' in terms or 'one' in terms and not refs and 'other' not in terms:chosen=[0]
            elif len(pool)>1 and ('second' in terms or not refs and 'other' in terms):chosen=[1]
        if not chosen and terms&{'left','right'}:
            target=int('right' in terms)
            chosen=[i for i,o in enumerate(pool) if o.get('side',i)==target][:1]
        if len(pool)<=2:
            if chosen and terms&{'left','right'} and (on_scale or 'of' in terms or terms&{'put','set','place','lay'}):
                target=int('right' in terms and ('left' not in terms or words.index('right')<words.index('left')))
                # The first explicit side resolves earlier implicit staging in this scene.
                # Subsequent explicit changes must not rewrite an established placement.
                if not any('side' in o for o in pool):
                    for old in history:
                        if old['scale']:continue
                        for o in old['objects']:
                            o['side']=target if o['id']==chosen[0] else 1-target
                pool[chosen[0]]['side']=target
                if len(pool)==2:pool[1-chosen[0]]['side']=1-target
            elif len(pool)==2 and 'side' in pool[0]:
                pool[1]['side']=1-pool[0]['side']
        if 'it' in terms and terms&{'beside','near','next'} and s['action']=='place':
            chosen=[i for i,x in enumerate(pool) if x['item']==s['item']][:1]
        if not chosen and 'it' in terms and last_focus is not None:
            chosen=[last_focus]
        if not chosen and s['item']:
            chosen=[i for i,x in enumerate(pool) if x['item']==s['item']][:1]
        if (terms&{'they','them','both','all','together'} and not refs or
                terms&{'both','all'} and named=={o['item'] for o in pool} and len(named)==1 and not qualified and not any(r['color'] for r in refs)):
            chosen=list(range(len(pool)))
        focus=chosen[0] if chosen else last_focus
        if focus is not None:last_focus=focus
        negative=bool(terms&NEG)
        sign=relation(sentence,dim,focus)
        if sign is not None and len(pool)!=2:
            warn('comparison_unclear',dim)
            sign=None
        if dim in ('weight','mass') and sign is not None and 'feel' not in terms:
            fact=sign
        if dim in ('weight','mass') and len(pool)==2 and not on_scale and not negative and (
                'weigh' in terms and 'both' not in terms or 'balance' in terms):
            on_scale=True
        if on_scale and not negative:weighing=True
        if weighing and len(pool)>2:
            warn('placement_unclear','scale')
            for obj in pool:
                if obj['pos']=='pan':obj['pos']='table'
            weighing=False
        is_place=s['action']=='place' or terms&{'put','place','set','lay'}
        if not negative:
            if 'wear' in terms and len(pool)==2 and all(o['item'].endswith('shoe') for o in pool):
                for obj in pool:obj['pos']='foot'
            elif weighing and (on_scale or is_place or joined and chosen):
                for i in (chosen or range(len(pool))):
                    if pool[i]['pos']=='table' and is_place:
                        previous[i]='hand'
                    pool[i]['pos']='pan'
            elif is_place or 'side by side' in sentence:
                for i in (chosen or range(len(pool))):pool[i]['pos']='table'
            elif (s['action'] in ('hold','reach') or joined and any(x=='hand' for x in previous)) and not (
                    'up' in terms and terms&{'view','vision','space','frame','room','time'} and 'take' in terms):
                if len(pool)<=2 and not weighing and dim not in ('flow','temperature'):
                    for i in chosen:pool[i]['pos']='hand'
                elif len(pool)>2 and s['action']=='reach':
                    warn('placement_unclear','hands')
        if weighing and not any(o['pos']=='pan' for o in pool):
            warn('placement_unclear','scale')
        if len(pool)>1 and dim=='none' and not comparison and not chosen and not terms&CUES:
            pool=[];weighing=False
            continue
        if len(pool)==1 and not weighing and not qualified and not multiple:
            if comparison and dim!='none':warn('comparison_unclear',dim)
            continue
        if dim=='none' and weighing and fact is not None:dim='mass'
        if dim in ('mass','weight') and sign is None and negative:
            warn('comparison_unclear',dim)
        if s['action']=='release' or (len(pool)>2 and s['action']=='hold'):
            warn('placement_unclear',s['action'])
        if len(pool)>1 and 'different' in terms and (dim=='none' or 'material' in terms) and not any(o['material'] or o['color'] for o in pool):
            warn('material_unclear','different')
        if dim in ('weight','mass') and sign is None and weighing:sign=fact
        if dim=='flow' and sign is None and prev.get('layout',{}).get('dimension')=='flow':
            sign=prev['layout']['relation']
        if terms&{'under','above','behind','between'} and len(pool)>1:
            warn('placement_unclear',next(w for w in lemma[a:b] if w in {'under','above','behind','between'}))
        reduced=bool('less' in terms and terms&{'both','each','they'} and dim=='weight')
        world=next((v for v in ('earth','moon') if v in terms and (weighing or dim=='weight')),'')
        if weighing and 'pan' in terms and is_place and not chosen and len(pool)>1:
            warn('placement_unclear','pan')
        # Apparent size is a camera cue, independent of measured length and size.
        near_before=prev.get('layout',{}).get('near') if continuation else None
        near=near_before
        if terms&{'near','close','closer','toward','towards'} and terms&{'face','eye','eyes','lens','camera','nose'}:
            near=focus
        if near is not None and pool[near]['pos']!='hand':near=None
        s['layout']=dict(near=near,nearBefore=near_before,objects=[dict(o,id=i,side=o.get('side',i),origin=previous[i]) for i,o in enumerate(pool)],world=world,
            focus=focus,scale=weighing,dimension=dim,relation=sign,gravity='gravity' in terms or reduced,
            reduced=reduced,previousTilt=prev.get('layout',{}).get('tilt',0) if continuation else 0,
            tilt=tilt(pool,fact) if weighing else 0)
        # An opening question may name only the category. Resolve it to the pair in
        # the next sentence without moving a prop or inventing an answer in advance.
        if (n and not continuation and len(pool)==2 and prior==named and '?' in prev['text'] and
                'layout' not in prev and dimension(prev['text'].lower())!='none'):
            prev['layout']=dict(objects=[dict(o,id=i,side=o.get('side',i),pos='table',origin='table') for i,o in enumerate(pool)],
                scale=False,dimension=dimension(prev['text'].lower()),focus=None,relation=None,
                gravity=False,reduced=False,world='',previousTilt=0,tilt=0)
            history.append(prev['layout'])
        history.append(s['layout'])
        if len(pool)==2 and not negative and not weighing and dim in ('length','size') and sign is None and '?' not in sentence:
            warn('comparison_unclear',dim)
        if 'made' in terms and 'of' in terms and qualified:
            plan['warnings'][:]=[w for w in plan['warnings'] if not (w.get('shot')==n+1 and
                w['code'] in {'unresolved_object','approximate_gesture'} and
                w.get('term') in set(MATERIALS)|named)]
            if s['binding']=='unsupported' and focus is not None:
                s.update(item=pool[focus]['item'],kind=classify(pool[focus]['item']),binding='material',action='show')
        if weighing and not negative and s['interaction']=='place':
            s['ownerAfter']='table'
        # A group supersedes the single-prop warning only for a supported comparison.
        if len(pool)>=2 and (s['action']=='compare' or dim!='none'):
            plan['warnings'][:]=[w for w in plan['warnings'] if not (w.get('shot')==n+1 and
                w['code']=='unresolved_object' and w.get('term') in {'temperature','weight','mass','heat'})]

def tilt(pool,fact):
    occupied=[i for i,o in enumerate(pool) if o['pos']=='pan']
    if len(occupied)==1:return 1 if pool[occupied[0]].get('side',occupied[0])==0 else -1
    return (fact or 0)*(-1 if pool[0].get('side',0)==1 else 1)

def validate_layout(layout,allowed):
    objects=layout['objects']
    if (not isinstance(objects,list) or not 1<=len(objects)<=MAX_ITEMS or layout['dimension'] not in DIMS or
        layout['relation'] not in (None,-1,0,1) or layout['tilt'] not in (-1,0,1) or
        layout['previousTilt'] not in (-1,0,1) or
        any(type(layout[k]) is not bool for k in ('scale','gravity','reduced')) or
        any(layout.get(k) is not None and (type(layout[k]) is not int or layout[k] not in range(len(objects))) for k in ('focus','near','nearBefore'))):
        raise ValueError('invalid comparison')
    if layout['world'] not in ('','earth','moon') or len({o['side'] for o in objects})!=len(objects):
        raise ValueError('invalid placement')
    for i,o in enumerate(objects):
        if (type(o['id']) is not int or o['id']!=i or type(o['side']) is not int or o['side'] not in range(max(2,len(objects))) or o['item'] not in allowed or o['color'] not in COLORS|{''} or
            o['material'] not in {*MATERIALS.values(),''} or o['pos'] not in SPOTS or o['origin'] not in SPOTS
            or o['pos']=='pan' and (not layout['scale'] or i>1)):
            raise ValueError('invalid object placement')
