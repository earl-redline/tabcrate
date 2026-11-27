// "Clearing this sample": a folded panel explaining who owns what.

import type { DigRecord } from "@/lib/types";

export default function ClearancePanel({ record }: { record: DigRecord }) {
  const talk = record.kind === "talk";
  return (
    <details className="clear-box">
      <summary>Clearing this sample</summary>
      <p className="tag">
        Releasing music with a sample usually needs two permissions. Rights often change hands, so treat these as
        starting points.
      </p>
      <div className="rights">
        <div className="right">
          <h4>{talk ? "Recording" : "Master recording"}</h4>
          Owned by the label, broadcaster or its successor. Original release: <b>{record.label}</b>.
        </div>
        <div className="right">
          <h4>{talk ? "Words and performance" : "Composition (publishing)"}</h4>
          {talk ? (
            "Speeches, routines and film lines can carry separate rights for the writer or speaker. Some government recordings are public domain."
          ) : (
            <>
              Owned by the songwriters&apos; publishers. Look up the song in the{" "}
              <a href="https://repertoire.bmi.com/" target="_blank" rel="noopener noreferrer">BMI</a> or{" "}
              <a href="https://www.ascap.com/repertory" target="_blank" rel="noopener noreferrer">ASCAP</a> repertoire.
            </>
          )}
        </div>
      </div>
      <ol>
        <li>Find the current owners of each right.</li>
        <li>Send each a request with your track, how much you sampled and how you&apos;ll release it.</li>
        <li>Agree terms (a fee, a share of royalties, or both) in writing before release.</li>
      </ol>
    </details>
  );
}
