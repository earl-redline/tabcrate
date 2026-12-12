import io
import unittest
from contextlib import redirect_stdout
from unittest.mock import Mock
from research import assess, evidence
from tempo_pilot import run, SOURCES

row = dict(artist="Artist", title="120")
hit = dict(name="BPM for 120 (Artist) - GetSongBPM", url="https://getsongbpm.com/song/120/ab12",
           snippet="120 is played at 151 Beats Per Minute. Key C minor. Similar tempos 166 BPM")


class Tempo(unittest.TestCase):
    def test_single_source(self):
        result = evidence(row, hit, SOURCES, {})
        self.assertEqual(len(result), 1)
        self.assertEqual(assess(result, "bpm")["value"], "151.0")
        self.assertEqual(assess(result, "bpm")["status"], "uncertain")
        self.assertEqual(assess(result, "key")["status"], "unresolved")
        proof = evidence(row, dict(hit, snippet="151BPM and 75 BPM"), SOURCES, {})
        self.assertEqual(assess(proof, "bpm")["status"], "conflicting")

    def test_rejections(self):
        for change in [dict(name="BPM for 120 (Live) (Artist) - GetSongBPM"),
                       dict(name="BPM for 120 (Other) - GetSongBPM"),
                       dict(url="https://getsongbpm.com/album/120/ab12"),
                       dict(snippet="Live remix 150 BPM"), dict(snippet="No data")]:
            self.assertFalse(evidence(row, dict(hit, **change), SOURCES, {}))

    def test_read_only(self):
        db, client = Mock(spec=["select"]), Mock(remaining=1)
        db.select.return_value = [row, row, dict(row,title="Other")]
        client.search.return_value = [hit]
        with redirect_stdout(io.StringIO()) as out:
            run(db, client)
        client.search.assert_called_once_with('"Artist" "120" BPM')
        self.assertIn("'uncertain': 1", out.getvalue())
        self.assertNotIn("Artist", out.getvalue())
