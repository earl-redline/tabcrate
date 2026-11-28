// "Clearing this sample": who to contact about the recording and the song.
// Names and contact details come from Discogs credits; anything not found shows "Not available".

import type { ReactNode } from "react";
import type { DigRecord, RightsHolder } from "@/lib/types";

const NA = <span className="na">Not available</span>;

function siteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function Holder({ h }: { h: RightsHolder }) {
  const hasContact = h.emails.length > 0 || h.websites.length > 0;
  return (
    <li className="holder">
      <b>{h.name}</b> <span className="role">· {h.role}</span>
      {h.parentName && <div className="role">Now part of {h.parentName}</div>}
      <div className="how">
        {hasContact ? (
          <>
            {h.emails.map((e) => (
              <a key={e} href={`mailto:${e}`}>{e}</a>
            ))}
            {h.websites.map((w) => (
              <a key={w} href={w} target="_blank" rel="noopener noreferrer">{siteLabel(w)} ↗</a>
            ))}
          </>
        ) : (
          <>Contact: {NA}</>
        )}
      </div>
    </li>
  );
}

function Side({ title, holders, extra }: { title: string; holders: RightsHolder[]; extra?: ReactNode }) {
  return (
    <div className="right">
      <h4>{title}</h4>
      {holders.length ? (
        <ul className="holders">
          {holders.map((h) => (
            <Holder key={`${h.name}-${h.role}`} h={h} />
          ))}
        </ul>
      ) : (
        NA
      )}
      {extra}
    </div>
  );
}

export default function ClearancePanel({ record }: { record: DigRecord }) {
  const talk = record.kind === "talk";
  const discogsUrl = record.discogsReleaseId ? `https://www.discogs.com/release/${record.discogsReleaseId}` : null;
  const writers = record.writers.length ? (
    <div style={{ marginTop: 10 }}>
      <span className="role">Songwriters:</span> {record.writers.join(", ")}
    </div>
  ) : null;

  return (
    <details className="clear-box">
      <summary>Clearing this sample</summary>
      <p className="tag">
        Releasing music with a sample usually needs permission from both sides below. These are the companies and
        people credited on the release; rights often change hands, so confirm with them directly. Not legal advice.
      </p>
      <div className="rights">
        <Side title={talk ? "Recording" : "Recording (master)"} holders={record.masterRights} />
        <Side title={talk ? "Words and performance" : "Song (publishing)"} holders={record.publishingRights} extra={writers} />
      </div>
      {discogsUrl && (
        <p className="tag" style={{ marginBottom: 14 }}>
          Source: <a href={discogsUrl} target="_blank" rel="noopener noreferrer">release credits on Discogs ↗</a>
        </p>
      )}
    </details>
  );
}
