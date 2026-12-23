"""Offline preview regression tests using an isolated, synthetic workspace."""
from pathlib import Path
import tempfile
import unittest

import artwork
import sdk_bridge
import sdk_views


class PreviewChanges(unittest.TestCase):
    def setUp(self):
        self.root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.work=self.root/'work'
        self.work.mkdir()
        (self.root/'media').mkdir()
        self.history=sdk_bridge.PreviewHistory(lambda p:sdk_views.fingerprint(self.work,p))

    def paint(self,name,value,compression=6):
        image=artwork.pillow().new('RGB',(40,30),'white')
        image.putpixel((33,22),(value,12,15))
        # Replace the inode so even filesystems with coarse mtimes see a write.
        tmp=self.work/'stage.png'
        image.save(tmp,compress_level=compression)
        tmp.replace(self.work/name)

    def images(self,name,content):
        result=dict(role='tool',name=name,tool_call_id='test',content=content)
        request=dict(model=sdk_bridge.HELIUM,stream=True,messages=[result])
        payload=sdk_bridge.prepare(request,self.root/'media',self.history)
        return [m['content'][0]['text'] for m in payload['messages'][1:] if isinstance(m['content'],list)]

    def test_rewrites_of_siblings_do_not_fill_next_request(self):
        items=sdk_views.requested(['a.png'],[],False,[])
        def draw(color,compression):
            self.paint('a.png',10,compression)
            self.paint('b.png',20)
            self.paint('c.png',color)
            return 'exit 0\n'
        first=sdk_views.render(self.root,items,lambda:draw(30,6))
        self.assertEqual(len(self.images('batch_edit_and_preview',first)),3)
        second=sdk_views.render(self.root,items,lambda:draw(31,0))
        pair=self.images('batch_edit_and_preview',second)
        self.assertEqual(len(pair),2)
        self.assertIn('c.png" previous',pair[0])
        self.assertIn('c.png" current',pair[1])
        self.assertIn('Unchanged: ["/work/a.png", "/work/b.png"]',second)
        again=sdk_views.render(self.root,items,lambda:draw(31,9))
        self.assertFalse(self.images('batch_edit_and_preview',again))
        self.assertIn('New images in order: []',again)
        review=sdk_views.collect(self.root,[('/work/c.png',(),False)],compare=True)
        self.assertEqual(self.images('compare_views',review),pair)

    def test_crop_filters_only_pixels_outside_the_view(self):
        def draw(color):
            self.paint('a.png',color)
            return 'exit 0\n'
        items=[('/work/a.png',(0,0,10,10),False),('/work/a.png',(30,20,40,30),False)]
        sdk_views.render(self.root,items,lambda:draw(20))
        changed=sdk_views.render(self.root,items,lambda:draw(21))
        views=self.images('batch_edit_and_preview',changed)
        self.assertEqual(len(views),2)
        self.assertTrue(all('[30,20,40,30]' in label for label in views))
        self.assertIn('[0,0,10,10]',changed)

    def test_first_render_ignores_unchanged_sibling_and_distinguishes_bad_image(self):
        self.paint('b.png',42)
        def draw():
            self.paint('a.png',20)
            self.paint('b.png',42)
            (self.work/'bad.png').write_bytes(b'invalid')
            return 'exit 0\n'
        items=sdk_views.requested(['a.png'],[],False,[])
        result=sdk_views.render(self.root,items,draw)
        self.assertEqual(len(self.images('batch_edit_and_preview',result)),1)
        self.assertIn('Unchanged: ["/work/b.png"]',result)
        self.assertIn('Unavailable: [["/work/bad.png"',result)

    def test_requested_new_detail_after_identical_render(self):
        def draw():
            self.paint('a.png',11)
            return 'exit 0\n'
        items=sdk_views.requested(['a.png'],[],False,[])
        sdk_views.render(self.root,items,draw)
        detail=('/work/a.png',(0,0,10,10),True)
        rendered=sdk_views.render(self.root,[*items,detail],draw)
        labels=self.images('batch_edit_and_preview',rendered)
        self.assertEqual(len(labels),1)
        self.assertIn('grid',labels[0])

    def test_group_is_not_resent_by_unrelated_command(self):
        self.paint('a.png',20)
        self.paint('b.png',30)
        items=sdk_views.requested(['a.png','b.png'],[],False,[])
        group=sdk_views.collect(self.root,items)
        self.assertEqual(len(self.images('compare_views',group)),2)
        self.assertEqual(self.images('shell','exit 0\n'),[])
        self.assertEqual(len(self.images('compare_views',sdk_views.collect(self.root,items,compare=True))),2)

    def test_new_pair_does_not_resend_unrelated_seen_view(self):
        self.paint('a.png',20)
        self.paint('b.png',30)
        items=sdk_views.requested(['a.png','b.png'],[],False,[])
        self.images('compare_views',sdk_views.collect(self.root,items))
        self.paint('a.png',21)
        labels=self.images('compare_views',sdk_views.collect(self.root,items))
        self.assertEqual(len(labels),2)
        self.assertTrue(all('a.png' in label for label in labels))
