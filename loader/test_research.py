import io
import json
import unittest
from unittest.mock import patch
import research as r

row = dict(artist="Beyoncé", title="Beyoncé — Test (Official Video)", year=1999, release_title="Day")
sites = {"a.example":"Label","b.example":"Book","c.example":"Label"}


def hit(host="a", text="BPM: 90, key: Db major", name="Beyoncé — Test"):
    return dict(name=name, url=f"https://{host}.example/track", snippet=text)


def check(hits, field="bpm"):
    q = r.queries(row,{})
    return r.investigate(row,[field],r.Fake({q[0]:hits}),sites,{})[field]


class Research(unittest.TestCase):
    def test_search(self):
        self.assertEqual(r.identity(row),("Beyoncé","Test"))
        self.assertTrue(any("1999" in q for q in r.queries(row,{})))
        self.assertEqual(r.queries(dict(row,artist="Various"),{}),[])
        self.assertEqual(r.norm("東京 feat. Jó"),r.norm("東京 ft Jó"))
        self.assertTrue(r.evidence(row,hit(name="Beyonce - Test"),sites,{"beyoncé":"Beyonce"}))

    def test_evidence(self):
        self.assertEqual(check([hit(),hit("c", "90 BPM")])["status"],"uncertain")
        self.assertEqual(check([hit(),hit("b")])["status"],"uncertain")
        self.assertEqual(check([hit(),hit("b","90 BPM, Key C# major")],"key")["status"],"high")
        self.assertEqual(check([hit(),hit("b","180 BPM")])["reason"],"half/double time")
        self.assertEqual(check([hit(),hit("b","Key: G minor")],"key")["status"],"conflicting")

    def test_skip(self):
        for h in [hit("x"),hit(text="unknown"),
                  hit(name="Beyoncé - Test - 2001"),hit(name="Beyoncé - Test Again"),hit(name="Someone Else Test"),
                  hit(name="Beyoncé Test (Live)"),hit(name="Beyoncé Test cover"),
                  hit(name="Beyoncé Test remix"),hit(name="Beyoncé Test instrumental"),
                  hit(name="Beyoncé Test remastered")]:
            self.assertEqual(check([h])["status"],"unresolved")
        self.assertEqual(check([hit(text="Tempo 400")])["status"],"unresolved")

    def test_keys(self):
        for a,b in [("F# minor","Gb minor"),("8A","A minor"),("8B","C major"),("12B","E major")]:
            self.assertEqual(r.parse_key(a),r.parse_key(b))
        self.assertIsNone(r.parse_key("13A"))

    @patch("research.urllib.request.urlopen")
    def test_provider_fixture(self,request):
        request.return_value=io.BytesIO(json.dumps({"data":{"webPages":{"value":[hit()]}}}).encode())
        self.assertEqual(r.LangSearch("fixture").search("example"),[hit()])
        req=request.call_args.args[0]
        self.assertEqual(req.full_url,"https://api.langsearch.com/v1/web-search")
        self.assertNotIn("fixture",req.data.decode())

    def test_quota(self):
        provider=r.Metered(lambda *_:None,r.Fake(),sites,"lease",1)
        with self.assertRaises(r.Paused):
            provider.search("x")
        provider.rpc=lambda *_:[hit()]
        self.assertEqual(provider.search("x"),[hit()])


    @patch("research.time.sleep")
    @patch("research.Supabase")
    @patch("research.LangSearch")
    def test_offline_pilot_no_writes(self, provider, db, sleep):
        from contextlib import redirect_stdout
        from tempfile import TemporaryDirectory
        import os
        from pathlib import Path
        provider.return_value.search.return_value = [hit(),hit("b","90 BPM, Key C# major")]
        db.return_value.select.return_value = [dict(row,id=i,key_root=None) for i in range(100)]
        with TemporaryDirectory(dir=".") as d:
            audit=Path(d)/"fixture.jsonl"
            env=dict(RESEARCH_SOURCES=json.dumps(sites),RESEARCH_ENABLED="true",RESEARCH_FREE_ONLY="true",
                     RESEARCH_MAX_SEARCHES="1",SUPABASE_URL="fixture",SUPABASE_SECRET_KEY="fixture",
                     LANGSEARCH_API_KEY="fixture")
            args=["research","--pilot","--provider","langsearch","--review-file",str(audit)]
            with patch.dict(os.environ,env,clear=True),patch("sys.argv",args),redirect_stdout(io.StringIO()):
                r.main()
            self.assertEqual(len(audit.read_text().splitlines()),100)
            self.assertEqual(provider.return_value.search.call_count,1)
            self.assertEqual(len(db.return_value.method_calls),1)


class TavilyTests(unittest.TestCase):
    def usage(self, used=0, **changes):
        account = dict(current_plan="Researcher", plan_limit=1000, plan_usage=used,
                       paygo_usage=0, paygo_limit=0)
        account.update(changes)
        return dict(account=account, key=dict(usage=0, limit=None))

    def response(self, data):
        return io.BytesIO(json.dumps(data).encode())

    @patch("research.urllib.request.urlopen")
    def test_basic_search_with_last_credit(self, request):
        result = dict(title="Beyoncé — Test", url="https://a.example/song", content="90 BPM")
        request.side_effect = [self.response(self.usage(899)), self.response(dict(
            results=[result, dict(result, url="https://other.example/song")]))]
        client = r.Tavily("fixture", sites)
        client.check_budget()
        self.assertEqual(check(client.search("test"))["value"], "90.0")
        with self.assertRaises(r.Paused):
            client.search("another")
        usage, search = [c.args[0] for c in request.call_args_list]
        self.assertEqual(usage.full_url, "https://api.tavily.com/usage")
        self.assertEqual(search.full_url, "https://api.tavily.com/search")
        self.assertEqual(search.get_header("Authorization"), "Bearer fixture")
        body = json.loads(search.data)
        self.assertEqual(body["include_domains"], sorted(sites))
        self.assertFalse(body["auto_parameters"] or body["include_answer"] or body["include_raw_content"])
        self.assertEqual(body["search_depth"], "basic")
        self.assertNotIn("fixture", search.data.decode())

    def test_fail_closed(self):
        client = r.Tavily("fixture", sites)
        for changes in [dict(current_plan="Bootstrap"), dict(paygo_usage=1),
                        dict(paygo_limit=10), dict(plan_usage=-1), dict(plan_limit=2000)]:
            with patch.object(client, "request", return_value=self.usage(**changes)):
                with self.assertRaises(SystemExit):
                    client.check_budget()
                with self.assertRaises(r.Paused):
                    client.search("blocked")
        data = self.usage()
        data["key"] = dict(usage=99, limit=100)
        with patch.object(client, "request", return_value=data):
            client.check_budget()
            self.assertEqual(client.remaining, 1)

    @patch("research.time.sleep")
    @patch("research.Supabase")
    @patch("research.urllib.request.urlopen")
    def test_pilot(self, request, db, sleep):
        import os
        from contextlib import redirect_stdout
        env = dict(RESEARCH_SOURCES=json.dumps(sites), RESEARCH_ENABLED="true",
                   RESEARCH_FREE_ONLY="true", RESEARCH_MAX_SEARCHES="500",
                   TAVILY_API_KEY="fixture", SUPABASE_URL="fixture", SUPABASE_SECRET_KEY="fixture")
        db.return_value.select.return_value = [dict(row, title=f"Song {i}", id=i, key_root=None)
                                                for i in range(100)]
        for used, expected in [(900, 0), (898, 2), (0, 100)]:
            request.reset_mock()
            db.reset_mock()
            request.side_effect = [self.response(self.usage(used))] + [
                self.response(dict(results=[])) for _ in range(expected)]
            out = io.StringIO()
            with patch.dict(os.environ, env, clear=True), redirect_stdout(out), patch(
                    "sys.argv", ["research", "--provider", "tavily", "--pilot"]):
                r.main()
            self.assertEqual(request.call_count, expected + 1)
            self.assertEqual([c[0] for c in db.return_value.method_calls], ["select"] if expected else [])
            if expected:
                self.assertIn(f"pilot tracks {expected} ", out.getvalue())
                self.assertNotIn("Song", out.getvalue())
