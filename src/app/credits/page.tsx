import Link from "next/link";

export const metadata = { title: "Data credits · TabCrate" };

// Credits page. GetSongBPM requires a backlink in exchange for API access,
// so this page must stay public and keep the link below.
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
        to records through <a href="https://musicbrainz.org">MusicBrainz</a> (CC0). Tempo and key information is also
        provided by <a href="https://getsongbpm.com">GetSongBPM</a>. Measurements are automatic and can be off.
      </p>

      <h2>Record information</h2>
      <p>
        Release details such as artist, label, year, genre and style come from{" "}
        <a href="https://www.discogs.com">Discogs</a>.
      </p>

      <h2>Playback</h2>
      <p>
        Records play through YouTube. By using TabCrate you agree to the{" "}
        <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>.
      </p>
    </main>
  );
}
