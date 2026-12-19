"""Replay C12 clocks without changing previous camera or prop fixtures."""
from pathlib import Path
import sys
import importlib.util
from story.cinematography import audit_camera
base=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('props',base.parent/'prop-state/regression.py')
suite=importlib.util.module_from_spec(spec)
spec.loader.exec_module(suite)
suite.base=base
suite.previous=base.parent/'camera'
suite.run(Path(sys.argv[1]).resolve())
for k in suite.read(base/'comparison.json'):
    plan=suite.read(base/'review'/k/'timeline.json')
    prior=suite.read(suite.previous/'review'/k/'timeline.json')
    assert prior.get('cameraTrack')==plan.get('cameraTrack')
    report={}
    audit_camera(plan,suite.read(base/'review'/k/'motion.json')['byShot'],report)
    assert not report.get('warnings')
    if k=='G2':
        events=[e for s in plan['shots'] for e in s.get('handling',{}).get('events',[])]
        assert len(set(e['key'] for e in events if e['kind']=='open'))==3
        assert not any(w['code']=='prop_conflict' for w in plan['warnings'])
    print(k,plan.get('propRequests',[]),[w for w in plan['warnings'] if w['code']=='action_gap'])
