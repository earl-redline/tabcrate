import Link from "next/link";

export const metadata = { title: "Data credits · TabCrate" };

// Credits page: every data source we use, as their terms require.
export default function Credits() {
  return (
    <main className="credits">
      <Link href="/" className="logo">
        Tab<span>Crate</span>
      </Link>
      <h1 style={{ marginTop: 24 }}>Data credits</h1>
      <p>TabCrate is built on open music data. Thanks to these sources.</p>

      <h2>BPM and key data</h2>
      <p>
        Tempo and key measurements come from <a href="https://acousticbrainz.org">AcousticBrainz</a> (CC0), matched
        to records through <a href="https://musicbrainz.org">MusicBrainz</a> (CC0). Measurements are automatic and can be off.
      </p>

      <p>
        We’re evaluating <a href="https://getsongbpm.com/">GetSongBPM</a> as an additional source for missing
        tempos. Its BPM database is licensed under{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
      </p>

      <p>
        Our optional research tool uses <a href="https://www.tavily.com/">Tavily</a> to find published
        tempo and key information for manual review.
      </p>

      <h2>Record information</h2>
      <p>
        Release details such as artist, label, year, genre and style come from{" "}
        <a href="https://www.discogs.com">Discogs</a>.
      </p>

      <h2>Internet Archive</h2>
      <p>
        Audio-only records come from the <a href="https://archive.org">Internet Archive</a>. We only include items
        their uploaders marked public domain, CC0 or CC BY, and each record links to its item page and license.
        TabCrate measures the BPM and key of these files itself (automatically, so it can be off). We never analyse
        YouTube audio.
        Recordings, readings and descriptions are by their creators, credited on each record.
      </p>

      <h2>Sample links</h2>
      <p>
        &quot;Samples&quot; and &quot;Sampled by&quot; lists come from <a href="https://musicbrainz.org">MusicBrainz</a>
        (CC0). For more, each record links to a search on <a href="https://www.whosampled.com">WhoSampled</a>.
      </p>

      <h2>Playback</h2>
      <p>
        Most records play through YouTube. By using TabCrate you agree to the{" "}
        <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>.
      </p>
    </main>
  );
}
