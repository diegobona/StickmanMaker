"""No credentials, no network and no existing user workspaces."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sdk_cache
import sdk_export
import sdk_previews
from runner import save


class Diagnostics(unittest.TestCase):
    def test_measured_history_keeps_full_output_and_extra_input(self):
        import ledger
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for name in ('calls','charges'):
                (root/name).mkdir()
            base=['params','tools','history','portrait']
            current=dict(parts=base[:-1]+['new',base[-1]],portraits=True)
            call=dict(requested=ledger.HELIUM,done=True,request_id='ok',reservedCny=.65,
                      prefix=dict(parts=base,portraits=True),usage=dict(prompt_tokens=105000))
            save(root/'calls/turn-001.json',call)
            def price(p=current):
                return ledger.metered_reserve(root,'turn-002',p,.72)
            self.assertEqual(price(),.72)
            save(root/'charges/turn-001.json',dict(request_id='ok',state='settled'))
            self.assertLess(price(),.72)
            self.assertGreater(price(),.07+(105000*1.32+32768*5.25)/1e6)
            for i in (0,1,2,4):
                parts=current['parts'].copy()
                parts[i]='changed'
                self.assertEqual(price(dict(current,parts=parts)),.72)
            save(root/'charges/turn-001.json',dict(request_id='unknown',state='settled'))
            self.assertEqual(price(),.72)

    def test_large_previews_retain_order_originals_and_detail(self):
        import base64,io
        import artwork
        Image=artwork.pillow()
        def view(index):
            out=io.BytesIO()
            im=Image.effect_noise((400+index,512),40).convert('RGB')
            im.save(out,format='PNG')
            url='data:image/png;base64,'+base64.b64encode(out.getvalue()).decode()
            return dict(role='user',content=[dict(type='text',text=str(index)),
                        dict(type='image_url',image_url=dict(url=url))])
        history=view(0)
        tail=view(5)
        data=dict(messages=[history,view(1),view(2),view(3),tail])
        original=sdk_cache.wire(data)
        self.assertEqual(sdk_previews.transport(data,1,tail),(data,original,{}))
        payload,wire,stats=sdk_previews.transport(data,1,tail,target=1)
        self.assertEqual(sdk_cache.wire(data),original)
        self.assertLess(len(wire),len(original))
        self.assertEqual(wire,sdk_cache.wire(payload))
        self.assertEqual(stats['encodedViews'],3)
        self.assertEqual(payload['messages'][0],history)
        self.assertEqual(payload['messages'][-1],tail)
        for n,m in enumerate(payload['messages'][1:-1],1):
            self.assertEqual(m['content'][0]['text'],str(n))
            mime,body=m['content'][1]['image_url']['url'].split(',')
            self.assertEqual(mime,'data:image/jpeg;base64')
            with Image.open(io.BytesIO(base64.b64decode(body))) as im:
                self.assertEqual(im.size,(400+n,512))
                im.load()
        self.assertEqual(sdk_previews.transport(payload,1,tail,target=1)[1],wire)

    def test_legacy_portraits_move_without_touching_same_image_preview(self):
        def image(url):
            return dict(type='image_url',image_url=dict(url='data:image/png;base64,'+url))
        a,b,other=image('AQ=='),image('Ag=='),image('Aw==')
        label=dict(type='text',text='角色与剧本')
        tail=dict(role='user',content=[label,a,b])
        messages=[dict(role='system',content='brief'),dict(role='user',content=[label,a,b,other]),
                  dict(role='assistant',content='',tool_calls=[dict(id='view')]),
                  dict(role='tool',tool_call_id='view',content='ok'),
                  dict(role='user',content=[dict(type='text',text='预览'),a])]
        before=sdk_cache.wire(messages)
        projected=sdk_cache.with_portraits(dict(messages=messages),tail,4)['messages']
        self.assertEqual(sdk_cache.wire(messages),before)
        self.assertEqual(projected[1]['content'],[label,other])
        self.assertEqual(projected[2:-1],messages[2:])
        self.assertEqual(projected[-1],tail)

    def test_stable_history_before_portrait_tail(self):
        brief=dict(role='user',content='固定剧本')
        tail=dict(role='user',content=[dict(type='image_url',image_url=dict(url='data:image/png;base64,AQ=='))])
        start=sdk_cache.trace(dict(messages=[brief,tail]),None,1,portraits=True)
        pair=[dict(role='assistant',content='动作'),dict(role='user',content='继续')]
        more=sdk_cache.trace(dict(messages=[brief,*pair,tail]),start,3,portraits=True)
        self.assertEqual((more['common'],more['change']),(1,'历史追加，角色图后置'))
        self.assertNotIn('base64',str(more))
        diff=sdk_cache.trace(dict(messages=[dict(brief,content='修改'),*pair,tail]),more,3,portraits=True)
        self.assertEqual(diff['common'],0)

    def test_stable_across_time_and_tool_order(self):
        stamp='2026-12-22T03:45:56+08:00'
        script='Created At: '+stamp+'\n第一行，保留时间与空格。 '
        def request(clock, names):
            body=script+'\n<ADDITIONAL_METADATA>\nThe current local time is: '+clock+'.\n</ADDITIONAL_METADATA>'
            return sdk_cache.stable(dict(tools=[dict(function=dict(name=x)) for x in names],messages=[
                dict(role='user',content=[dict(type='text',text=body),
                     dict(type='image_url',image_url=dict(url='data:image/png;base64,AQ=='))]),
                dict(role='tool',content=f'Created At: {clock}\nCompleted At: {clock}\nTool response for shell:\n'
                     +'\x60\x60\x60json\n'+script)]))
        one=request(stamp,['a','b'])
        two=request(stamp.replace('45','47'),['b','a'])
        self.assertEqual(sdk_cache.wire(one),sdk_cache.wire(two))
        self.assertEqual(one['messages'][0]['content'][0]['text'],script)
        self.assertTrue(one['messages'][1]['content'].endswith(script))
        start=sdk_cache.trace(one,None)
        self.assertNotIn(script,str(start))
        self.assertEqual(sdk_cache.trace(two,start)['common'],2)
        two['messages'][0]['content'][1]['image_url']['url']+='A'
        self.assertEqual(sdk_cache.trace(two,start)['common'],0)
        two['tools'].pop()
        self.assertEqual(sdk_cache.trace(two,start)['change'],'工具变化')

    def test_weighted_billing_and_missing_breakdown(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            (folder/'charges').mkdir()
            (folder/'calls').mkdir()
            for n,size,hits in [(1,100,0),(2,900,800),(3,110,None)]:
                name=f'turn-{n:03}.json'
                details=dict(cached_tokens=hits,text_tokens=size-10,image_tokens=10)
                if hits:
                    details['cached_tokens_details']=dict(text_tokens=791,image_tokens=9)
                save(folder/'calls'/name,dict(request_id=name,usage=dict(prompt_tokens=size,
                     completion_tokens=20,prompt_tokens_details=details)))
                if n!=3:
                    save(folder/'charges'/name,dict(state='settled',cny=.01,request_id=name))
            data=sdk_cache.report(folder)
            self.assertEqual(data['cached']/data['prompt'],.8)
            self.assertEqual(data['rows'][1]['imageHit'],9)
            self.assertEqual(data['rows'][0]['imageHit'],0)
            self.assertIsNone(data['rows'][2]['imageHit'])
            self.assertEqual((data['paid'],data['pending']),(.02,1))
            self.assertAlmostEqual(data['estimated'],(200*1.05+800*.0525+40*5.25)/1e6)


class Replay(unittest.TestCase):
    def test_only_declared_inputs_and_content(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp)
            source=work/'art'
            source.mkdir()
            asset=source/'a'
            asset.write_bytes(b'a')
            original=sdk_export.version(work,['art'])
            (work/'check.png').write_bytes(b'test')
            asset.touch()
            self.assertEqual(original,sdk_export.version(work,['art']))
            asset.write_bytes(b'b')
            self.assertNotEqual(original,sdk_export.version(work,['art']))
            (work/'link').symlink_to(source)
            for name in ('../art','/work','/tmp/other','link/a','movie.mp4'):
                with self.assertRaises(ValueError):
                    sdk_export.recipe(work,['program'],[name])

    def test_no_implicit_shell_replay(self):
        with tempfile.TemporaryDirectory() as tmp, patch('studio_run.execute') as run:
            folder=Path(tmp)
            (folder/'movie.mp4').touch()
            (folder/'execute.sh').write_text('echo arbitrary')
            sdk_export.finalize(folder,{},None)
            run.assert_not_called()
