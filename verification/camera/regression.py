"""Re-run the C12 first pass without touching its archived clocks or frames."""
import importlib.util
from pathlib import Path
import sys
from story.cinematography import audit_camera

base=Path(__file__).resolve().parent
source=base.parent/'prop-state'
spec=importlib.util.spec_from_file_location('prop_regression',source/'regression.py')
suite=importlib.util.module_from_spec(spec)
spec.loader.exec_module(suite)
suite.base=base
suite.previous=base.parent/'spaces'
suite.run(Path(sys.argv[1]).resolve())

expected={'A1':'drop','A2':'section','B2':'photo','D2':'playback'}
for key in suite.read(base/'comparison.json'):
    path=base/'review'/key
    plan=suite.read(path/'timeline.json')
    report={'warnings':[]}
    audit_camera(plan,suite.read(path/'motion.json')['byShot'],report)
    kinds=[s['kind'] for s in plan.get('cameraTrack',[])]
    print(key,kinds,report['warnings'])
    assert kinds==([expected[key]] if key in expected else [])
    assert not report['warnings']
