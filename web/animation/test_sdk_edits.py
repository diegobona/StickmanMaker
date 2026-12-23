"""Exercise the sandbox editor against disposable files, without running commands."""
import base64
from contextlib import redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sdk_edits


class BatchEdits(unittest.TestCase):
    def setUp(self):
        self.root=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(sdk_edits,'Path',side_effect=lambda p:self.root if p=='/work' else Path(p)))
        self.a,self.b=self.root/'a',self.root/'b'
        self.a.write_bytes(b'first\nsecond\n')
        self.b.write_bytes(b'alpha\n')

    def edit(self,*rows):
        log=StringIO()
        with redirect_stdout(log):
            sdk_edits.apply_changes(base64.b64encode(json.dumps(rows).encode()))
        return log.getvalue()

    def test_format_only_match_keeps_indents_and_crlf(self):
        self.a.write_bytes(b'first  \r\n  second\r\nthird\r\n')
        self.edit(['a','first\n  second','one\n  two'])
        self.assertEqual(self.a.read_bytes(),b'one\r\n  two\r\nthird\r\n')

    def test_exact_wins_and_normalized_ambiguity_does_not_write(self):
        self.a.write_bytes(b'a  \nb\na\t\nb\n')
        with self.assertRaisesRegex(SystemExit,'ambiguous'):
            self.edit(['a','a\nb','z'],['b','alpha','beta'])
        self.assertEqual(self.b.read_bytes(),b'alpha\n')
        self.edit(['a','a\t\nb','z'])
        self.assertEqual(self.a.read_bytes(),b'a  \nb\nz\n')

    def test_duplicate_and_replayed_complete_block(self):
        row=['a','first\nsecond','first\nmodified']
        log=self.edit(row,row)
        self.assertIn('Applied 1 edits',log)
        log=self.edit(row,['b','alpha','beta'])
        self.assertIn('already',log)
        self.assertEqual(self.a.read_bytes(),b'first\nmodified\n')
        self.assertEqual(self.b.read_bytes(),b'beta\n')

    def test_after_substring_is_not_proof_of_a_replayed_edit(self):
        with self.assertRaisesRegex(SystemExit,'unique context'):
            self.edit(['a','missing','irst'],['b','alpha','beta'])
        self.assertEqual(self.b.read_bytes(),b'alpha\n')

    def test_replayed_insertion_does_not_append_twice(self):
        row=['a','first\nsecond','first\nsecond\nlast']
        self.edit(row)
        self.edit(row)
        self.assertEqual(self.a.read_bytes(),b'first\nsecond\nlast\n')

    def test_diagnostics_only_for_near_matches_and_multiple_errors(self):
        data=b'  // current comment\n  move(x)\n  move(x)\n'
        self.a.write_bytes(data)
        with self.assertRaises(SystemExit) as error:
            self.edit(['b','alpha','beta'],['a','  // newer comment\n  move(x)','z'],
                      ['a','move(x)','y'],['a','  // current comment\n    move(x)','q'],
                      ['../outside','a','b'])
        text=str(error.exception)
        for item in ('Edit 2','Edit 3','Edit 4','Edit 5','current comment','ambiguous','unique context','L1'):
            self.assertIn(item,text)
        self.assertLess(len(text),6500)
        self.assertEqual(self.a.read_bytes(),data)
        self.assertEqual(self.b.read_bytes(),b'alpha\n')

    def test_overlap_and_duplicate_source_with_different_targets(self):
        for row in (['a','irs','x'],['a','first','y']):
            with self.assertRaisesRegex(SystemExit,'Overlapping'):
                self.edit(['a','first','z'],row,['b','alpha','beta'])
            self.assertEqual(self.a.read_bytes(),b'first\nsecond\n')
            self.assertEqual(self.b.read_bytes(),b'alpha\n')

    def test_rename_failure_rolls_back_previous_file(self):
        replace=os.replace
        def fail_second(src,dest):
            if dest==self.b:
                raise OSError('rename failed')
            replace(src,dest)
        with patch.object(sdk_edits.os,'replace',side_effect=fail_second),self.assertRaises(OSError):
            self.edit(['a','first','z'],['b','alpha','beta'])
        self.assertEqual(self.a.read_bytes(),b'first\nsecond\n')
        self.assertEqual(self.b.read_bytes(),b'alpha\n')
