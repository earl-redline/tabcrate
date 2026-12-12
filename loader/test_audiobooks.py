"""Offline tests for the audiobook pause and cap in the Internet Archive source (owner's decision, Dec 12)."""

import unittest
from datetime import date

import internet_archive as ia


class AudiobookRules(unittest.TestCase):
    def test_paused_for_two_weeks_then_half(self):
        self.assertEqual(ia.audiobook_allowance(date(2026, 12, 12)), 0)
        self.assertEqual(ia.audiobook_allowance(date(2026, 12, 25)), 0)
        self.assertEqual(ia.audiobook_allowance(date(2026, 12, 26)), ia.AUDIOBOOKS_PER_RUN)
        self.assertEqual(ia.AUDIOBOOKS_PER_RUN, 170)

    def test_librivox_counts_from_any_collection(self):
        self.assertTrue(ia.is_audiobook("whitefang_1234_librivox", "opensource_audio"))
        self.assertTrue(ia.is_audiobook("anything", "librivoxaudio"))
        self.assertTrue(ia.is_audiobook("some_reading", "opensource_audio", [{"styles": ["Audiobook"]}]))

    def test_music_and_other_dialogue_are_not_audiobooks(self):
        self.assertFalse(ia.is_audiobook("cool_netlabel_ep", "netlabels", [{"styles": ["Ambient"]}]))
        self.assertFalse(ia.is_audiobook("old_speech_1932", "opensource_audio", [{"styles": ["Speech"]}]))



class RunWithFakeArchive(unittest.TestCase):
    """The whole step against a fake archive: 3 LibriVox items + 2 music items in opensource_audio."""

    def _run(self, today):
        from unittest.mock import Mock, patch
        items = {"opensource_audio": ["book_one_librivox", "book_two_librivox", "plain_reading", "beat_tape", "jazz_live"],
                 "netlabels": [], "librivoxaudio": ["book_three_librivox"]}
        def rows_for(item, meta, kind_hint, talk_default, styles_known, max_tracks):
            if "librivox" in item or item == "plain_reading":
                return [{"kind": "talk", "styles": ["Audiobook"], "archive_id": f"{item}/{n}"} for n in range(4)]
            return [{"kind": "music", "styles": [], "archive_id": f"{item}/{n}"} for n in range(2)]
        db = Mock()
        db.style_names.return_value = {}
        db.existing_archive_items.return_value = set()
        inserted = []
        db.insert_records.side_effect = lambda batch, conflict: inserted.extend(batch)
        client = Mock(requests=0)
        client.get.return_value = {"files": []}
        seen = set()
        def search(client_, collection):
            new = [i for i in items.get(collection, []) if i not in seen]
            seen.update(new)
            return new
        with patch.object(ia, "IAClient", return_value=client), patch.object(ia, "search_page", side_effect=search), \
             patch.object(ia, "item_rows", side_effect=rows_for), patch.object(ia, "audiobook_allowance", return_value=ia.audiobook_allowance(today)), \
             patch("builtins.print"):
            ia.run(db, 1, False)
        return inserted, client

    def test_paused_adds_only_music_and_skips_librivox_lookups(self):
        inserted, client = self._run(date(2026, 12, 13))
        self.assertTrue(inserted)
        self.assertTrue(all(r["kind"] == "music" for r in inserted), inserted)
        fetched = " ".join(str(c.args[0]) for c in client.get.call_args_list)
        self.assertNotIn("librivox", fetched)  # skipped by name, no wasted requests

    def test_after_pause_one_chapter_per_audiobook(self):
        inserted, _ = self._run(date(2026, 12, 27))
        talk = [r for r in inserted if r["kind"] == "talk"]
        self.assertEqual(len(talk), 4)  # 4 audiobook items x 1 chapter
        self.assertTrue(all(r["archive_id"].endswith("/0") for r in talk))


if __name__ == "__main__":
    unittest.main()
