import io
import unittest
from contextlib import redirect_stdout
from unittest.mock import Mock, patch

from discover_sources import discover, result_hosts
from research import Tavily


class Discovery(unittest.TestCase):
    def test_hosts(self):
        urls = ["https://www.A.example/path", "https://a.example/other", "file://test.example",
                "https://[bad", "https://b.example/song", "https://sixth.example"]
        self.assertEqual(result_hosts([dict(url=u) for u in urls]), {"a.example", "b.example"})

    @patch("discover_sources.time.sleep")
    def test_budget_and_privacy(self, sleep):
        for allowance, expected in [(900, 100), (1, 1), (0, 0)]:
            db = Mock(spec=["select"])
            song = dict(artist="Artist", title="Private song")
            db.select.return_value = [song, song, dict(song, artist="Unknown")] + [
                dict(song, title=f"Private song {i}") for i in range(110)]
            client = Tavily("fixture", {})
            client.remaining = allowance
            client.check_budget = Mock()
            client.request = Mock(return_value=dict(results=[
                dict(url="https://host.example/private", content="Hidden", title="Private song")]))
            output = io.StringIO()
            with redirect_stdout(output):
                if allowance:
                    discover(db, client)
                else:
                    with self.assertRaises(SystemExit):
                        discover(db, client)
            client.check_budget.assert_called_once()
            self.assertEqual(client.request.call_count, expected)
            self.assertEqual(db.select.call_count, int(bool(expected)))
            if expected:
                self.assertIn("kind=eq.music&bpm=is.null", db.select.call_args.args[0])
                params = client.request.call_args.args[1]
                self.assertNotIn("include_domains", params)
                self.assertEqual(params["search_depth"], "basic")
                self.assertIn(f"host.example {expected}/{expected}", output.getvalue())
                self.assertNotRegex(output.getvalue(), "Hidden|private|Private|Artist|fixture")

    def test_failure_no_retry(self):
        db = Mock(spec=["select"])
        db.select.return_value = [dict(artist="Artist", title="Title")]
        client = Mock(remaining=100)
        client.basic_results.side_effect = TimeoutError
        with redirect_stdout(io.StringIO()) as out, self.assertRaises(TimeoutError):
            discover(db, client)
        self.assertIn("attempted 1 | completed 0", out.getvalue())
        client.basic_results.assert_called_once()
