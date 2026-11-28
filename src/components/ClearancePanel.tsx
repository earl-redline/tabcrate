// "Clearing this sample": who to contact about the recording and the song.
// Names and contact details come from Discogs credits; anything not found shows "Not available".

import type { ReactNode } from "react";
import { clearanceLink } from "@/lib/report";
import type { DigRecord, RightsHolder } from "@/lib/types";

const NA = <span className="na">Not available</span>;

function siteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function Holder({ h, record }: { h: RightsHolder; record: DigRecord }) {
  const hasContact = h.emails.length > 0 || h.websites.length > 0;
  return (
    <li className="holder">
      <b>{h.name}</b> <span className="role">· {h.role}</span>
      {h.parentName && <div className="role">Now part of {h.parentName}</div>}
      <div className="how">
        {hasContact ? (
          <>
            {h.emails.map((e) => (
              <a key={e} className="email-btn" href={clearanceLink(record, [e])} title={`Email ${e}`}>
                ✉ Email {e}
              </a>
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

function Side({ title, holders, record, extra }: { title: string; holders: RightsHolder[]; record: DigRecord; extra?: ReactNode }) {
  const allEmails = [...new Set(holders.flatMap((h) => h.emails))];
  return (
    <div className="right">
      <h4>{title}</h4>
      {holders.length ? (
        <ul className="holders">
          {holders.map((h) => (
            <Holder key={`${h.name}-${h.role}`} h={h} record={record} />
          ))}
        </ul>
      ) : (
        NA
      )}
      {allEmails.length > 1 && (
        <a className="email-btn email-all" href={clearanceLink(record, allEmails)}>
          ✉ Email all {allEmails.length}
        </a>
      )}
      {extra}
    </div>
  );
}

/** Plain-words name for the licenses we accept from Internet Archive. */
function licenseName(url: string): { name: string; credit: boolean } {
  const u = url.toLowerCase();
  if (u.includes("publicdomain/zero")) return { name: "CC0 (public domain dedication)", credit: false };
  if (u.includes("publicdomain/mark")) return { name: "Public Domain Mark", credit: false };
  const v = u.match(/licenses\/by\/(\d\.\d)/)?.[1];
  return { name: `Creative Commons Attribution${v ? ` ${v}` : ""} (CC BY)`, credit: true };
}

function LicenseBox({ record }: { record: DigRecord }) {
  const lic = licenseName(record.licenseUrl!);
  const page = record.archiveItem ? `https://archive.org/details/${record.archiveItem}` : null;
  const librivox = (record.archiveItem ?? "").toLowerCase().includes("librivox");
  const oldRecording = !librivox && record.year != null && record.year >= 1926 && record.year <= 1972;
  return (
    <details className="clear-box">
      <summary>Clearing this sample</summary>
      <p className="tag">
        The uploader marked this recording <b>{lic.name}</b>.{" "}
        {record.isCover ? (
          <>
            <b>This is a cover of someone else&apos;s song.</b> That license only covers the uploader&apos;s recording:
            using it in a released track still means clearing the song with its writers or publisher.
          </>
        ) : oldRecording ? (
          <>
            <b>This is an old recording ({record.year}).</b> In the US, most recordings from 1926 to 1972 are still
            protected, so the public-domain label may be wrong. Check before releasing anything with it.
          </>
        ) : lic.credit ? (
          `It may be reused and sampled, including commercially, as long as you credit ${record.artist}.`
        ) : (
          "It may be reused and sampled freely, including commercially."
        )}{" "}
        The license only covers what the uploader owns, and labels on uploads can be wrong, so check the item page and
        keep a copy of the license. Not legal advice.
      </p>
      <p className="tag" style={{ marginBottom: 14 }}>
        <a href={record.licenseUrl!} target="_blank" rel="noopener noreferrer">Read the license ↗</a>
        {page && (
          <>
            {" · "}
            <a href={page} target="_blank" rel="noopener noreferrer">Item page on Internet Archive ↗</a>
          </>
        )}
      </p>
    </details>
  );
}

export default function ClearancePanel({ record }: { record: DigRecord }) {
  if (record.licenseUrl) return <LicenseBox record={record} />;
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
        people credited on the release; rights often change hands, so confirm with them directly. Email buttons open
        a message addressed to them with this record&apos;s details; you write the request. Not legal advice.
      </p>
      <div className="rights">
        <Side title={talk ? "Recording" : "Recording (master)"} holders={record.masterRights} record={record} />
        <Side title={talk ? "Words and performance" : "Song (publishing)"} holders={record.publishingRights} record={record} extra={writers} />
      </div>
      {discogsUrl && (
        <p className="tag" style={{ marginBottom: 14 }}>
          Source: <a href={discogsUrl} target="_blank" rel="noopener noreferrer">release credits on Discogs ↗</a>
        </p>
      )}
    </details>
  );
}
