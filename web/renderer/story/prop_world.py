"""Instance ledger for the ordinary stage. Each command commits atomically.
The scene graph contains plain data only. The renderer can seek to any shot."""
from copy import deepcopy
from dataclasses import dataclass

from .roles import SINGLE, OTHER

BINS = {'package', 'toolbox', 'briefcase', 'backpack', 'handbag'}
HEAD = {'billed-cap', 'glasses', 'sunglasses'}
FORMS = {'fold': 'folded', 'unfold': 'flat', 'crumple': 'crumpled', 'tear': 'torn'}
SHEETS = {'paper', 'memo', 'newspaper'}
MOTIONS = {'shake','tilt','raise','lower','wave','spin','inspect'}


@dataclass(frozen=True)
class Ref:
    asset: str = ''
    label: str = ''


@dataclass(frozen=True)
class Command:
    kind: str
    actor: str
    item: Ref = Ref()
    target: Ref = Ref()
    wearer: str = ''


class Blocked(ValueError):
    """A precondition failed. Preserve the last physical state."""


def require(ok, reason='prop_conflict'):
    if not ok:
        raise Blocked(reason)


def slot(asset):
    return 'eyes' if asset in ('glasses', 'sunglasses') else 'hat'


def validate(objects):
    occupied = set()
    for key, obj in objects.items():
        asset, parent, place = obj['asset'], obj['parent'], obj['place']
        require(place in {'table','floor','hand','worn','inside','seat'})
        if place in ('hand','worn'):
            require(parent in SINGLE)
        elif place in ('inside','seat'):
            require(parent in objects and parent != key)
            host = objects[parent]
            if place == 'inside':
                require(host['asset'] in BINS and asset not in BINS | {'chair'})
            else:
                require(host['asset'] == 'chair' and not host['occupant'])
        else:
            require(not parent)
        if asset == 'chair':
            require(place == 'floor' and obj['occupant'] in ('', *SINGLE))
        if place == 'worn':
            require(asset in HEAD)
        if place != 'floor' or asset!='chair':
            contact = (place, parent, slot(asset) if place == 'worn' else
                       obj['spot'] if place == 'table' else '')
            require(contact not in occupied)
            occupied.add(contact)


class World:
    def __init__(self, cast):
        self.cast = cast
        self.objects = {}
        self.last = ''
        self.location = None
        self.parked = {}

    def travel(self, location):
        """Move carried items and their contents. Leave furniture and resting
        items at the location where they were introduced, even across cuts."""
        if self.location==location:
            return
        if self.location is not None:
            local={}
            for key,obj in self.objects.items():
                root=self.objects[obj['parent']] if obj['place']=='inside' else obj
                if root['place'] not in ('hand','worn'):
                    if obj['asset']=='chair':
                        obj['occupant']=''
                    local[key]=obj
            self.parked[self.location]=local
            self.objects={key:obj for key,obj in self.objects.items() if key not in local}
            if self.last not in self.objects:
                self.last=''
        self.location=location
        self.objects.update(self.parked.pop(location,{}))

    def lookup(self, ref, default=''):
        if ref.label=='other':
            require(default, 'prop_ambiguous')
            options=[k for k,o in self.objects.items() if k!=default and
                     o['asset']==self.objects[default]['asset']]
            require(len(options)==1,'prop_ambiguous')
            return options[0]
        ids = [k for k,o in self.objects.items() if o['asset'] == ref.asset]
        if ref.label == 'new':
            return ''
        if ref.label in ('first','second'):
            n = int(ref.label == 'second')
            return ids[n] if n < len(ids) else ''
        if ref.label:
            return next((k for k in ids if self.objects[k]['label'] == ref.label), '')
        if not ref.asset:
            return default
        if default in ids:
            return default
        require(len(ids) <= 1, 'prop_ambiguous')
        return next(iter(ids), '')

    def find(self, place, parent):
        return next((k for k,o in self.objects.items()
                     if o['place'] == place and o['parent'] == parent), '')

    def new(self, ref, place, parent='', *, opened=False):
        require(ref.asset, 'prop_ambiguous')
        key = f'p{len(self.objects)+sum(len(v) for v in self.parked.values())+1}'
        profile = self.cast[parent] if parent in SINGLE else self.cast['lead']
        self.objects[key] = dict(asset=ref.asset, label=ref.label, place=place, parent=parent,
            form='flat' if ref.asset in SHEETS else 'whole', open=opened, occupant='',
            style=profile['hat'] if profile['hat'] in ('cap','beanie','helmet','toque') else 'cap',
            color=profile['color'], overrides=[parent] if place=='worn' else [], spot=0)
        if ref.asset in BINS:
            self.objects[key]['empty'] = None
        self.position(key)
        return key

    def position(self, key):
        obj = self.objects[key]
        if obj['place'] != 'table':
            return
        taken = {o['spot'] for k,o in self.objects.items() if k != key and o['place']=='table'}
        # Reserve the central, wider position for a container.
        choices = (0,) if obj['asset'] in BINS and not obj.get('depth') else (-1,1,0)
        pos = next((i for i in choices if i not in taken), None)
        require(pos is not None, 'prop_capacity')
        obj['spot'] = pos

    def apply(self, cmd):
        saved = deepcopy(self.objects)
        try:
            return self.transition(cmd)
        except Blocked:
            self.objects = saved
            raise

    def transition(self, cmd):
        kind, actor, ref = cmd.kind, cmd.actor, cmd.item
        require(actor in SINGLE, 'prop_ambiguous')
        hand = self.find('hand',actor)
        wearer = cmd.wearer or actor
        host = ''
        default = hand or self.last
        if kind=='unpack':
            # A cutaway moves the newly visible item from the open rim to
            # the table. The parent stays intact. Do not introduce cycles.
            host=self.last
            parent=self.objects.get(host)
            require(parent and parent['asset']==cmd.target.asset and ref.asset in BINS and
                    parent['open'] and parent['place']=='table' and parent['empty'] is None)
            require(not hand and not self.find('inside',host))
            depth=parent.get('depth',0)+1
            require(depth<=2,'prop_capacity')
            key=self.new(ref,'hand',actor)
            obj=self.objects[key]
            obj.update(depth=depth,place='table',parent='')
            self.position(key)
            parent['empty']=True
            validate(self.objects)
            before=deepcopy(self.objects)
            before[key].update(place='table',origin=host)
            self.last=key
            return dict(kind=kind,actor=actor,key=key,before=before,after=deepcopy(self.objects))
        if kind in ('store','extract'):
            require(cmd.target.label!='closed', 'prop_closed')
            if cmd.target.asset:
                require(cmd.target.asset in BINS, 'prop_unsupported')
                host = self.lookup(cmd.target, self.last)
            else:
                bins = [k for k,o in self.objects.items() if o['asset'] in BINS]
                require(len(bins)==1,'prop_ambiguous')
                host = bins[0]
            if not host:
                require(cmd.target.label != 'second', 'prop_ambiguous')
                host = self.new(cmd.target,'table',opened=True)
            container = self.objects[host]
            require(container['open'], 'prop_closed')
            require(container['place']=='table')
            child = self.find('inside',host)
            if kind == 'extract':
                require(child or container['empty'] is None, 'prop_empty')
                require(not child or not ref.asset or self.objects[child]['asset']==ref.asset,
                        'prop_empty')
                default = child
            else:
                require(not child,'prop_capacity')
                default = hand
        elif kind in ('sit','stand') or cmd.target.asset == 'chair':
            host = self.lookup(Ref('chair'))
            if not host:
                require(kind != 'stand','prop_ambiguous')
                host = self.new(Ref('chair'),'floor')
            if kind in ('sit','stand'):
                default = host
            elif kind == 'pickup':
                default = self.find('seat',host)
        elif kind in ('open','close'):
            bins = [k for k,o in self.objects.items() if o['asset'] in BINS]
            default = self.last if self.last in bins else bins[0] if len(bins)==1 else ''
        elif kind == 'remove':
            default = self.find('worn',wearer) or self.last

        key = self.lookup(ref, default)
        if not key:
            require(ref.label not in ('second',) or
                    any(o['asset']==ref.asset for o in self.objects.values()),'prop_ambiguous')
            if kind == 'extract':
                key = self.new(ref,'inside',host)
            elif kind == 'remove':
                key = self.new(ref,'worn',wearer)
            elif kind in ('open','close','pickup','wear'):
                key = self.new(ref,'seat' if host else 'table',host,opened=kind=='close')
            else:
                key = self.new(ref,'hand',actor)
            if ref.asset in HEAD and kind!='remove':
                self.objects[key].update(overrides=[actor],color=self.cast[actor]['color'])
        validate(self.objects)
        obj = self.objects[key]
        asset, place, parent = obj['asset'],obj['place'],obj['parent']
        before = deepcopy(self.objects)
        if kind not in MOTIONS|{'hold'}:obj.pop('pose',None)
        def move(where, to=''):
            obj.update(place=where,parent=to)
            self.position(key)

        if kind in ('sit','stand'):
            require(asset=='chair' and not self.find('seat',key),'prop_occupied')
            require(obj['occupant']==('' if kind=='sit' else actor),'prop_occupied')
            obj['occupant'] = actor if kind=='sit' else ''
        elif kind in ('open','close'):
            require(asset in BINS, 'prop_unsupported')
            require(place=='table' and obj['open'] != (kind=='open'))
            obj['open'] = kind=='open'
        elif kind == 'remove':
            require(place=='worn' and parent==wearer)
            move('hand',actor)
        elif kind == 'extract':
            require(place=='inside' and parent==host, 'prop_empty')
            move('hand',actor)
            self.objects[host]['empty'] = True
        elif kind == 'pickup':
            require(place in ('table','seat','floor') and asset!='chair')
            require(not host or parent==host)
            move('hand',actor)
        elif kind == 'wear':
            require(asset in HEAD, 'prop_unsupported')
            require(place=='hand' and parent==actor or place=='table' and not hand)
            if wearer not in obj['overrides']:
                obj['overrides'].append(wearer)
            move('worn',wearer)
        else:
            require(place=='hand' and parent==actor)
            if kind == 'store':
                move('inside',host)
                self.objects[host]['empty'] = False
            elif kind in ('place','release'):
                if host:
                    require(not self.objects[host]['occupant'],'prop_occupied')
                    move('seat',host)
                else:
                    require(cmd.target.asset in ('','table','floor'), 'prop_unsupported')
                    move(cmd.target.asset or 'table')
            elif kind == 'transfer':
                move('hand',OTHER[actor])
            elif kind in MOTIONS:
                if kind in ('raise','lower','tilt','inspect'):obj['pose']=kind
            elif kind == 'hold':
                pass
            elif kind in FORMS:
                require(asset in SHEETS, 'prop_unsupported')
                require(obj['form'] in ('flat','folded','crumpled') and obj['form'] != FORMS[kind])
                require(kind!='fold' or obj['form']=='flat')
                obj['form'] = FORMS[kind]
            else:
                require(False,'prop_unsupported')
        validate(self.objects)
        self.last = key
        return dict(kind=kind, actor=actor, key=key, before=before, after=deepcopy(self.objects))
