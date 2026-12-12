import json
import unittest
from unittest.mock import Mock, patch

import reporting
from common import Supabase
from measure import run


class ReportingTests(unittest.TestCase):
    @patch("reporting.urllib.request.urlopen")
    def test_summary_is_one_aggregate_post(self, post):
        db = Supabase("https://example.org", "fake")
        reporting.report(db, "musicbrainz", 10, 6, errors=2)
        request = post.call_args.args[0]
        self.assertEqual(request.full_url, "https://example.org/rest/v1/enrichment_runs")
        self.assertEqual(json.loads(request.data), dict(provider="musicbrainz", attempts=10,
                         matched=6, errors=2, retries=0, bpm=0, keys_found=0))

    @patch("reporting.urllib.request.urlopen", side_effect=TimeoutError)
    def test_reporting_outage_does_not_retry_or_stop_dig(self, post):
        reporting.report(Supabase("https://example.org", "fake"), "tabcrate", 1, 0)
        post.assert_called_once()

    @patch("reporting.report")
    def test_retries_partial_results_and_write_conflicts(self, report):
        db = Mock()
        db.select.side_effect = [[{"id": i} for i in range(1, 4)], []]
        db.save_measurement.side_effect = [True, True, False]
        with patch("measure.measure", side_effect=lambda r: {1: {"bpm": 100}, 2: {}, 3: {"key_root": 0}}[r["id"]]):
            run(db, 1, False)
        report.assert_called_once_with(db, "tabcrate", 2, 1, errors=0, retries=2, bpm=1, keys_found=0)
