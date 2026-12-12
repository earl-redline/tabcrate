"""Offline tests for the daily Internet Archive analyser."""

import tempfile
import unittest
import wave
from unittest.mock import Mock, patch

import numpy as np

import measure
from common import Supabase

ROW = dict(id=1, archive_item="item", archive_file="test.mp3", bpm=None, key_root=None)


class MeasurementTests(unittest.TestCase):
    def test_silent_intro_then_c_major_at_120(self):
        sr = measure.SR
        t = np.arange(sr // 2) / sr
        chord = sum(np.sin(2 * np.pi * f * t) for f in (261.63, 329.63, 392.0))
        beat = (10000 * chord * np.exp(-6 * t)).astype("<i2")
        with tempfile.TemporaryDirectory() as folder:
            path = folder + "/test.wav"
            with wave.open(path, "wb") as wav:
                wav.setparams((1, 2, sr, 0, "NONE", ""))
                wav.writeframes(bytes(90 * sr * 2))
                wav.writeframes(np.tile(beat, 48).tobytes())
            with patch.object(measure, "audio_url", return_value=path):
                result = measure.measure(ROW)
        self.assertAlmostEqual(result["bpm"], 120, delta=0.5)
        self.assertEqual((result["key_root"], result["key_mode"]), (0, "maj"))

    def test_missing_key_only_and_short_file(self):
        with patch.object(measure, "decode", side_effect=[None, np.zeros(12 * measure.SR)]) as decode, \
                patch.object(measure, "tempo") as tempo:
            self.assertEqual(measure.measure(dict(ROW, bpm=95)), {})
            tempo.assert_not_called()
            self.assertEqual([c.args[1] for c in decode.call_args_list], [30, 0])

    def test_keep_first_estimate_if_later_decode_fails(self):
        with patch.object(measure, "decode", side_effect=[Mock(size=60 * measure.SR), None]), \
                patch.object(measure, "tempo", return_value=(110, 0.9)), \
                patch.object(measure, "key", return_value=(None, None, 0)):
            self.assertEqual(measure.measure(ROW), {"bpm": 110, "bpm_source": "tabcrate"})

    def test_retry_and_fresh_selection(self):
        db = Mock()
        db.select.side_effect = [[ROW], [dict(ROW, id=i) for i in range(2, 32)], []]
        batches = list(measure.batches(db, False))
        self.assertEqual([rows for retry, rows in batches if retry], [[ROW]])
        retry, fresh, page = [c.args[0] for c in db.select.call_args_list]
        self.assertIn("measured_at=lt.", retry)
        self.assertIn("measured_at=is.null", fresh)
        self.assertIn("id=gt.31", page)
        for query in (retry, fresh, page):
            self.assertIn("kind=eq.music", query)
            self.assertIn("source=eq.Internet%20Archive", query)
            self.assertIn("or=(bpm.is.null,key_root.is.null)", query)

    def test_unreadable_and_dry_run(self):
        for dry in (True, False):
            db = Mock()
            db.select.side_effect = [[], [ROW]]
            with patch.object(measure, "decode", return_value=None), patch("reporting.report") as report:
                measure.run(db, 1, dry)
            if dry:
                db.save_measurement.assert_not_called()
                report.assert_not_called()
            else:
                report.assert_called_once_with(db, "tabcrate", 1, 0, errors=1, retries=0, bpm=0, keys_found=0)
                self.assertEqual(set(db.save_measurement.call_args.args[1]), {"measured_at"})

    def test_conditional_write(self):
        db = Supabase("https://example.org", "test")
        with patch.object(db, "_call", return_value=[]) as request:
            self.assertFalse(db.save_measurement(1, {"key_root": 0, "key_mode": "maj"}))
            path = request.call_args.args[1]
            self.assertIn("key_root=is.null", path)
            self.assertNotIn("bpm=is.null", path)
