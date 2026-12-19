"""Check the worker's envelope again at the renderer boundary, including replays."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CAT = json.loads((ROOT/'catalog.json').read_text(encoding='utf8'))
CONTRACT = json.loads((ROOT/'storyboard.json').read_text(encoding='utf8'))
ENUMS = {key:CAT[name] for key,name in CONTRACT['catalogEnums'].items()}
ENUMS['camera'] = CONTRACT['camera']
FIELDS = set(CONTRACT['example'])
ROLES = {'actor','recipient','mode'}
MARKER = {'start','cue','object','ref','local'}


class BeatError(ValueError):
    def __init__(self, field, index=None):
        super().__init__('invalid beat')
        self.detail = dict(field=field,index=index)


def validated(story, n):
    beats = story.get('beats') if isinstance(story,dict) else None
    if not isinstance(beats,list) or not 1<=len(beats)<=CONTRACT['maxBeats']:
        raise BeatError('beats')
    modern = story.get('version') == CONTRACT['version']
    legacy = not modern and all(isinstance(x,dict) and not ROLES.intersection(x) for x in beats)
    local = []
    for i,x in enumerate(beats):
        if not isinstance(x,dict):
            raise BeatError('beat',i)
        if modern and x.get('local') is True:
            keys = MARKER
            local.append(i)
        else:
            keys = FIELDS-ROLES if legacy else FIELDS
        if set(x)!=keys:
            raise BeatError(next(iter(sorted(keys-set(x))),'beat'),i)
        start=x['start']
        if type(start) is not int or start>=n or (start!=0 if i==0 else start<=beats[i-1]['start']):
            raise BeatError('start',i)
    if local:
        meta=story.get('validation')
        if (len(local)==len(beats) or not isinstance(meta,dict) or meta.get('strategy')!='partial'
                or meta.get('local')!=local or not all(type(k) is int for k in meta['local'])
                or meta.get('count')!=len(beats)):
            raise BeatError('local')
    result=[]
    for i,x in enumerate(beats):
        end=beats[i+1]['start'] if i+1<len(beats) else n
        if type(x['cue']) is not int or not x['start']<=x['cue']<end:
            raise BeatError('cue',i)
        ref=x['ref']
        if type(ref) is not int or not -1<=ref<end:
            raise BeatError('ref',i)
        obj=x['object']
        if (not isinstance(obj,str) or len(obj)>CONTRACT['objectLimit']
                or (obj and not re.fullmatch(CONTRACT['objectPattern'],obj)) or (ref==-1)!= (obj=='')):
            raise BeatError('object',i)
        if local and 0<=ref<x['start']:
            origin=max(j for j in range(i) if beats[j]['start']<=ref)
            if i in local or origin in local:
                raise BeatError('ref',i)
        if i not in local:
            for key,options in ENUMS.items():
                if not isinstance(x[key],str) or x[key] not in options:
                    raise BeatError(key,i)
            if not legacy:
                if not isinstance(x['actor'],str) or x['actor'] not in CONTRACT['recipients']:
                    raise BeatError('actor',i)
                if x['recipient'] not in CONTRACT['recipients'][x['actor']]:
                    raise BeatError('recipient',i)
                if x['mode'] not in CONTRACT['mode']:
                    raise BeatError('mode',i)
        result.append(dict(x,object=obj.lower()))
    return result


def director_report(story):
    """Fixed vocabulary only. Never copy raw model output or arbitrary metadata."""
    out={}
    def integer(x):
        return type(x) is int and 0<=x<2**53
    for key in ('version','model'):
        if isinstance(story.get(key),str) and re.fullmatch(r'(semantic-v\d+|deepseek-[a-z0-9-]{1,32})',story[key]):
            out[key]=story[key]
    if integer(story.get('ms')):
        out['ms']=story['ms']
    if isinstance(story.get('usage'),dict):
        out['usage']={k:v for k,v in story['usage'].items() if k in ('input','output','hit') and integer(v)}
    errors=('invalid_plan','invalid_length','invalid_json','invalid_beat','invalid_partition','invalid_role',
            'invalid_enum','invalid_span','invalid_gloss','provider_unavailable','lease_retry')
    if story.get('error') in errors:
        out['error']=story['error']
    meta=story.get('validation')
    if not isinstance(meta,dict) or meta.get('strategy') not in ('structured','local','partial','translated','rejected'):
        return out
    safe=dict(strategy=meta['strategy'],issues=[])
    if integer(meta.get('count')):
        safe['count']=meta['count']
    if isinstance(meta.get('local'),list):
        safe['local']=[i for i in meta['local'][:CONTRACT['maxBeats']] if integer(i) and i<CONTRACT['maxBeats']]
    reasons=(*errors,'envelope','count','type','missing','extra_key','boundary','outside_beat','outside_history',
             'noun','object_pair','type_or_syntax','unknown_choice','actor_conflict','linked_fallback',
             'type_or_length','index_map','plain_english','word_limit')
    if isinstance(meta.get('issues'),list):
        for row in meta['issues'][:CONTRACT['maxBeats']*len(FIELDS)]:
            if (isinstance(row,dict) and row.get('field') in (*FIELDS,'response','beat','beats','lines')
                    and row.get('reason') in reasons and (row.get('index') is None or integer(row['index']))):
                safe['issues'].append({k:row.get(k) for k in ('index','field','reason')})
    out['validation']=safe
    return out
