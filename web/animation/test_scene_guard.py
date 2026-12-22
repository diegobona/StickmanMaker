"""No network or encoding. Simulate dispatch, pixel samples and renderer entry."""
from pathlib import Path
import json
import os
import shutil
import unittest
import uuid

import local
import scene_guard
import studio_run
import visual_guard as visual


def timeline():
    return {"scenes":[dict(id="foyer",start=0,end=5),dict(id="exit",start=5,end=12)]}


JS = """const draws = {foyer: openDoor, garden: wave};
const fn = draws[cue.id] || openDoor;"""


class Dispatch(unittest.TestCase):
    def test_missing_and_consistent_ids(self):
        tracks=[("route.json",scene_guard.scene_ids(timeline()))]
        with self.assertRaisesRegex(ValueError,"未匹配.*exit.*garden"):
            scene_guard.preflight(JS,tracks)
        scene_guard.preflight(JS.replace("garden","exit"),tracks)
        with self.assertRaisesRegex(ValueError,"未匹配.*exit"):
            scene_guard.preflight('paint={"foyer": draw_a}\npaint.get(block["id"], draw_a)',tracks)

    def test_no_guesses_for_computed_keys_or_ambiguous_files(self):
        tracks=[("route.json",["foyer","exit"])]
        scene_guard.preflight(JS.replace("cue.id","normalize(cue.id)"),tracks)
        scene_guard.preflight(JS.replace("garden","[nextId]"),tracks)
        scene_guard.preflight(JS,tracks+[("other.json",["hall"])])
        scene_guard.preflight(JS.replace("draws[cue.id]","draws[cue.id] = wave"),tracks)
        with self.assertRaisesRegex(ValueError,"未匹配"):
            scene_guard.preflight("read('route.json');"+JS,tracks+[("other.json",["hall"])])

    @unittest.skipUnless(os.getenv("ANIMATION_TEST_PREFLIGHT"),"requires local Linux studio")
    def test_read_only_launcher_in_studio(self):
        root=local.STORE/(uuid.uuid4().hex*2)
        work=root/str(uuid.uuid4())/"work"
        work.mkdir(parents=True)
        self.addCleanup(shutil.rmtree,root)
        os.chown(work,65534,65534)
        (work.parent/"status.json").write_text('{"pipeline":6}')
        command="""set -e
cat > route.json <<'JSON'
%s
JSON
cat > entry.mjs <<'JS'
import fs from 'node:fs';
fs.writeFileSync('entered','yes');
function openDoor(){} function wave(){}
const cue={id:'foyer'};
%s
JS
node entry.mjs""" % (json.dumps(timeline()),JS)
        self.assertIn("场景检查失败",studio_run.execute(work,command))
        self.assertFalse((work/"entered").exists())
        self.assertTrue(studio_run.execute(work,command.replace("garden","exit")).startswith("exit 0\n"))
        self.assertTrue((work/"entered").exists())
        log=studio_run.execute(work,"echo '{\"planned\":[\"a\",\"b\"],\"available\":[\"a\"]}' | python3 -I /scene_guard.py")
        self.assertIn("场景检查失败",log)
        py=studio_run.execute(work, """cat > drawing.py <<'PY'
def draw(): pass
views = {'foyer': draw}
views.get(scene['id'], draw)
PY
python3 drawing.py""")
        self.assertIn("场景检查失败",py)
        self.assertIn("exit",py)
        probe=studio_run.execute(work,"""node <<'JS'
require('/scene_probe.cjs')([{id:'first'}, {id:'ok'}, {id:'last'}], async ({id}) => {
  if (id!=='ok') throw Error('broken-'+id)
  console.log('visited-ok')
}).catch(e => { console.log(e.message); process.exitCode=65 })
JS""")
        for part in ("exit 65","broken-first","visited-ok","broken-last","场景检查失败"):
            self.assertIn(part,probe)
        probe=studio_run.execute(work,"""node <<'JS'
const {timeline}=require('/scene_probe.cjs')
const shots=[{id:'stage',start:0,end:2},{id:'lobby',start:2,end:4}]
timeline(shots,(t,s)=>{
  if(t===0.4 || t===2.4) throw Error('bad entrance')
  if(t===1.9) throw Error('late motion')
  if(t>=4) throw Error('overshoot')
  if(t===3.9) console.log('last sample')
},{fps:10,cues:[0.4,{start:2.2,end:2.6}]}).catch(e=>console.log(e.message))
JS""")
        for part in ("stage@0.400s","lobby@2.400s","late motion","last sample"):
            self.assertIn(part,probe)
        self.assertNotIn("overshoot",probe)
        self.assertEqual(probe.count("bad entrance"),1)
        probe=studio_run.execute(work,"""node <<'JS'
const {timeline}=require('/scene_probe.cjs')
timeline([{start:0,end:1}], t=>({
 visible:[{name:'violinist',box:[150,12,20,30]},{name:'on-stage',box:[-1,5,30,60]}],
 contacts:[{name:'bow',a:[3,3],b:[10,10],tolerance:3},{name:'held',a:[4,4],b:[5,5],tolerance:2}]
}),{width:100,height:100}).then(report=>{
 console.log(JSON.stringify(report).slice(0,4000))
 if (!report.ok || report.sceneCount!==1 || report.sampleCount!==3 ||
     report.errors.length || report.warnings.length!==2 || report.warnings[0].at.length!==3)
   throw Error('bad probe report')
 console.log('still rendering')
})
JS""")
        self.assertIn("violinist",probe)
        self.assertIn("bow",probe)
        self.assertNotIn("on-stage",probe)
        self.assertNotIn("held",probe)
        self.assertIn("still rendering",probe)
        self.assertIn("exit 0",probe)


class Samples(unittest.TestCase):
    def test_freeze_and_incomplete(self):
        self.assertIn("crop=",str(visual.decode_args(10)))
        pixels=bytes(visual.FRAME)
        with self.assertRaisesRegex(visual.StalledPicture,"0–10 秒"):
            visual.validate(pixels*20,10)
        with self.assertRaisesRegex(ValueError,"不完整"):
            visual.validate(pixels,10)

    def test_transition_flashes_and_small_noise_do_not_mask_stall(self):
        frames=[bytes([i%3])*visual.FRAME if i not in (10,28) else bytes([255])*visual.FRAME
                for i in range(42)]
        with self.assertRaisesRegex(visual.StalledPicture,"长期几乎不变"):
            visual.validate(b"".join(frames),21)

    def test_brief_hold_real_cuts_and_slow_changes_pass(self):
        frames=[bytes([80*(i//12)])*visual.FRAME for i in range(48)]
        visual.validate(b"".join(frames),24)
        visual.validate(b"".join(bytes([2*i])*visual.FRAME for i in range(60)),30)
        small=bytes([255])*180+bytes(visual.FRAME-180)
        visual.validate((bytes(visual.FRAME)+small)*25,25)

    def test_stalled_subsection(self):
        frames=[bytes([80*(i//6%3)])*visual.FRAME for i in range(24)]
        frames[6:6]=[bytes([245])*visual.FRAME]*26
        self.assertEqual(visual.stuck_span(b"".join(frames),25),(3,16))
