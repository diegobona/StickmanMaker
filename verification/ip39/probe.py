"""Run IP38 acceptance checks and real SDK integration tests without a network."""
from pathlib import Path
import sys,os,subprocess,socket,unittest
root=Path(__file__).resolve().parent
sys.path[:0]=[str(Path.cwd()),str(root/'ip15'),str(root/'ip38')]
import check
assert set(n for _,n in socket.if_nameindex())=={'lo'}
subprocess.run(['ip','link','set','lo','up'],check=True)
print('service',flush=True)
check.service()
print('sandbox',flush=True)
check.probe()
from site_fixture import Site
from test_draft_records import Writer
suite=unittest.TestSuite([Writer('test_writer_keeps_source_language'),Writer('test_paid_draft_free_rewrites_and_single_discount'),
    Site('test_website'),Site('test_review_reconnects_before_last_block'),Site('test_review_does_not_resend_after_last_block')])
result=unittest.TextTestRunner(verbosity=2).run(suite)
if not result.wasSuccessful(): raise SystemExit(1)
print('integration passed')
