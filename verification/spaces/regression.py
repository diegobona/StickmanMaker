"""Replay C12 on the C14d engine into an independent directory.
The C14c regression suite also checks quotes, captions and joint contacts."""
from pathlib import Path
import sys
import importlib.util

base=Path(__file__).resolve().parent
source=base.parent/'prop-state'
spec=importlib.util.spec_from_file_location('prop_regression',source/'regression.py')
suite=importlib.util.module_from_spec(spec)
spec.loader.exec_module(suite)
suite.base=base
suite.previous=source
suite.run(Path(sys.argv[1]).resolve())

for path in sorted((base/'review').glob('*/motion.json')):
    key=path.parent.name
    rows=suite.read(path)['byShot']
    old=suite.read(source/'review'/key/'motion.json')['byShot']
    current=[(r['n'],r['site']['relation'],r['site']['place'],r['site']['plane'])
             for r in rows if r.get('site') and r['site']['relation']!='stay']
    print(key,old[0]['space'],'->',rows[0]['space'],current)
    if key in ('B1','F2'):
        first=rows[0]
        assert (first['site']['place'],first['site']['relation'])=={
             'B1':('train station','outside'),'F2':('bakery','passing')}[key]
        assert first['exteriorFrames']==first['frames']
        assert all(not r.get('plate') for r in rows)
    if key=='F1':
        assert any(r.get('site',{}).get('plane')=='imagined' for r in rows)
        assert rows[-1]['site']['plane']=='real' and rows[-1]['site']['place']!='office'
    if key=='B2':
        assert rows[1]['site']['plane']=='imagined' and rows[1]['space']!=rows[0]['space']
        assert rows[-1]['space']==rows[0]['space'] and rows[-1]['site']['plane']=='real'
    if key=='F2':
        assert rows[-1]['site']['place']=='bakery' and rows[-1]['site']['side']=='outside'
print('PASS C14d ordinary stage')
