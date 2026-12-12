import io
import json
import os
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import getsongbpm as g
from common import Supabase

ROW = dict(id=1, title="Morning", artist="Example", bpm=None, key_root=None, source="Discogs")
HIT = dict(title="morning", artist={"name": "EXAMPLE"}, tempo="115", key_of="Am")


class GetSongTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {"ONLY": "getsongbpm", "GETSONGBPM_KEY": "test-key"}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.db = Mock()
        self.db.select.return_value = [ROW]

    def test_match(self):
        result = g.candidate(ROW, [HIT])
        self.assertEqual((result["bpm"], result["key_root"], result["key_mode"]), (115, 9, "min"))
        self.assertNotIn("key_root", g.candidate(dict(ROW, key_root=0), [HIT]))
        self.assertFalse(g.candidate(dict(ROW, bpm=102), [HIT]))
        for hits in ([], [HIT, HIT], [dict(HIT, title="Morning (Live)")],
                     [dict(HIT, artist={"name": "Another"})], [dict(HIT, tempo=500)]):
            self.assertFalse(g.candidate(ROW, hits))

    @patch("getsongbpm.urllib.request.urlopen")
    def test_request(self, get):
        get.return_value = io.BytesIO(json.dumps({"search": [HIT]}).encode())
        self.assertEqual(g.lookup(ROW, "test-key")["bpm"], 115)
        request = get.call_args.args[0]
        self.assertNotIn("test-key", request.full_url)
        self.assertEqual(request.get_header("X-api-key"), "test-key")
        get.return_value = io.BytesIO(b'{"error":"bad key"}')
        with self.assertRaises(ValueError):
            g.lookup(ROW, "test-key")

    @patch("getsongbpm.reporting.report")
    @patch("getsongbpm.time.sleep")
    @patch("getsongbpm.lookup")
    def test_pilot(self, lookup, sleep, report):
        self.db.select.return_value = [dict(ROW, id=i) for i in range(500)]
        lookup.return_value = g.candidate(ROW, [HIT])
        g.run(self.db, 5, True)
        self.assertEqual(lookup.call_count, 500)
        self.assertEqual(sleep.call_count, 499)
        query = self.db.select.call_args.args[0]
        for clause in ("kind=eq.music", "bpm=is.null", "limit=500", "order=dig_order"):
            self.assertIn(clause, query)
        self.assertEqual(len(self.db.method_calls), 1)
        report.assert_not_called()

    def test_key_alone_does_not_activate(self):
        g.run(self.db, 5, False)
        self.db.select.assert_not_called()

    @patch("getsongbpm.reporting.report")
    @patch("getsongbpm.lookup", side_effect=HTTPError("url", 429, "slow down", {}, None))
    def test_rate_limit(self, lookup, report):
        os.environ["GETSONGBPM_ENABLE_WRITES"] = "1"
        self.db.select.return_value = [ROW, ROW]
        with self.assertRaises(RuntimeError):
            g.run(self.db, 5, False)
        lookup.assert_called_once()
        self.db.save_getsongbpm.assert_not_called()
        self.assertEqual(report.call_args.kwargs["errors"], 1)

    @patch("getsongbpm.reporting.report")
    @patch("getsongbpm.lookup", return_value=g.candidate(ROW, [HIT]))
    def test_late_correction(self, lookup, report):
        os.environ["GETSONGBPM_ENABLE_WRITES"] = "1"
        db = Supabase("https://example.org", "fake")
        db.select = self.db.select
        db._call = Mock(return_value=[])
        g.run(db, 5, False)
        path = db._call.call_args.args[1]
        for clause in ("bpm=is.null", "key_root=is.null", "gsb_checked_at=is.null"):
            self.assertIn(clause, path)
        self.assertEqual(report.call_args.kwargs["bpm"], 0)
