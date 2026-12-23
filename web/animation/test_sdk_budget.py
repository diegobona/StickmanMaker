"""Offline checks for website production allowances and preflight pricing."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import ledger
import sdk_cache
import sdk_state
import studio_run
import workshop
from runner import save


class ProductionBudget(unittest.TestCase):
    def setUp(self):
        self.root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        for name in ('calls','charges','work'):
            (self.root/name).mkdir()

    def test_arbitrary_durations_and_archives(self):
        for seconds in range(10,181):
            plan=workshop.sdk_budget(seconds)
            self.assertEqual(plan['timeLimit'],120+13*seconds)
            self.assertEqual(plan['production'],(10+2*seconds)/100)
            self.assertEqual(plan['limit'],plan['production'])
        for seconds in (9,181,12.5,True):
            with self.assertRaises(workshop.Stop):
                workshop.sdk_budget(seconds)
        old=dict(duration=60,budget=workshop.budget(60,True),inspect=True)
        self.assertEqual(workshop.sdk_plan(old),old['budget'])

    def test_verified_history_survives_changes_to_temporary_previews(self):
        # A large SDK history with a smaller verified token count. The image
        # tail is different on every request. Do not rely on cache discounts.
        history=dict(role='user',content='a'*360000)
        image=dict(role='user',content=[dict(type='image_url',image_url=dict(url='old'))])
        previous=sdk_cache.trace(dict(messages=[history,image]),None,1)
        current=dict(messages=[history,dict(role='tool',content='new'),dict(image,content=image['content']*12)])
        def price():
            return sdk_cache.request_reserve(self.root,current,sdk_cache.trace(current,previous,2))
        raw=price()
        self.assertGreater(raw,.6378)
        path=self.root/'calls/turn-001.json'
        save(path,dict(done=True,requested=ledger.HELIUM,request_id='first',
                       prefix=previous,usage=dict(prompt_tokens=168000)))
        self.assertEqual(price(),raw)
        bill=self.root/'charges'/path.name
        save(bill,dict(state='settled',request_id='other',cny=.04))
        self.assertEqual(price(),raw)
        save(bill,dict(state='settled',request_id='first',cny=.04))
        self.assertLess(price(),.6378)
        self.assertGreater(price(),(168000*1.32+32768*5.25)/1e6)
        history['content']='b'*360000
        self.assertEqual(price(),raw)

    def test_only_unaffordable_output_is_excluded(self):
        full=ledger.HELIUM_OUTPUT
        self.assertEqual(sdk_cache.affordable_output(.35,.35,full),full)
        self.assertEqual(sdk_cache.affordable_output(.35,.15,full),0)
        left=sdk_cache.affordable_output(.35,.30,full)
        self.assertTrue(0<left<full)
        self.assertLessEqual(.35-(full-left)*ledger.HELIUM_RATES[1]/1e6,.30)

    def test_time_exhausted_blocks_execution_and_paid_resume(self):
        job=dict(pipeline=7,engine='antigravity',model=ledger.HELIUM,duration=37,
                 budget=workshop.sdk_budget(37),submitted=100,deadline=701,finished=701)
        save(self.root/'status.json',job)
        save(self.root/'script.json',{})
        self.assertIsNone(sdk_state.recovery(self.root,job))
        with patch('studio_run.subprocess.Popen') as run, self.assertRaises(TimeoutError):
            studio_run.execute(self.root/'work','true')
        run.assert_not_called()
        with self.assertRaises(workshop.Stop):
            workshop.reserve(self.root,dict(pipeline=7,seconds=37),[],check=True)
        (self.root/'movie.mp4').touch()
        self.assertEqual(sdk_state.recovery(self.root,job),'offline')

    def test_optional_review_uses_same_remaining_money(self):
        job=dict(pipeline=7,engine='antigravity',model=ledger.HELIUM,duration=60,
                 inspect=True,budget=workshop.sdk_budget(60),deadline=10**10)
        save(self.root/'status.json',job)
        story=dict(pipeline=7,seconds=60,inspect=True)
        amount=workshop.reserve(self.root,story,[],check=True,used=1.1)
        self.assertLessEqual(amount,.20)
        with self.assertRaises(workshop.Stop):
            workshop.reserve(self.root,story,[],check=True,used=1.29)
