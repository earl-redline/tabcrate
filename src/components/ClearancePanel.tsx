"use client";

// "Clearing this sample": who owns what, where to find them, and ready-to-send request emails.
// Email wording lives in src/config/clearance.ts.

import { useState, type SyntheticEvent } from "react";
import { FIELD_LABELS, TEMPLATES, fillTemplate, type ClearanceFields, type Party } from "@/config/clearance";
import type { DigRecord } from "@/lib/types";

const STORAGE_KEY = "tabcrate-clearance-details";
const EMPTY: ClearanceFields = { name: "", contact: "", track: "", portion: "", usage: "", release: "" };

function loadSaved(): ClearanceFields {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

export default function ClearancePanel({ record, link }: { record: DigRecord; link: string }) {
  const talk = record.kind === "talk";
  const [fields, setFields] = useState<ClearanceFields>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState<Party | null>(null);

  // Remember the producer's own details (name, contact, release plan) between records.
  const onOpen = (e: SyntheticEvent<HTMLDetailsElement>) => {
    if (e.currentTarget.open && !loaded) {
      setFields(loadSaved());
      setLoaded(true);
    }
  };
  const update = (key: keyof ClearanceFields, value: string) => {
    const next = { ...fields, [key]: value };
    setFields(next);
    try {
      const { name, contact, release } = next;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, contact, release }));
    } catch {
      /* not saved; fine */
    }
  };

  const values: Record<string, string> = {
    ...fields,
    title: record.title,
    artist: record.artist,
    year: String(record.year),
    label: record.label,
    link,
  };
  const message = (party: Party) => ({
    subject: fillTemplate(TEMPLATES[party].subject, values),
    body: fillTemplate(TEMPLATES[party].body, values),
  });
  const mailto = (party: Party) => {
    const m = message(party);
    return `mailto:?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body.replace(/\n/g, "\r\n"))}`;
  };
  const copy = async (party: Party) => {
    const m = message(party);
    try {
      await navigator.clipboard.writeText(`Subject: ${m.subject}\n\n${m.body}`);
      setCopied(party);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };
  const parties: Party[] = talk ? ["master"] : ["master", "publishing"];
  const discogsUrl = record.discogsReleaseId ? `https://www.discogs.com/release/${record.discogsReleaseId}` : null;

  return (
    <details className="clear-box" onToggle={onOpen}>
      <summary>Clearing this sample</summary>
      <p className="tag">
        Releasing music with a sample usually needs two permissions. Rights often change hands, so treat these as
        starting points. This is general guidance, not legal advice.
      </p>
      <div className="rights">
        <div className="right">
          <h4>{talk ? "Recording" : "Master recording"}</h4>
          Owned by the label, broadcaster or its successor. Original release: <b>{record.label}</b>.
        </div>
        <div className="right">
          <h4>{talk ? "Words and performance" : "Composition (publishing)"}</h4>
          {talk
            ? "Speeches, routines and film lines can carry separate rights for the writer or speaker. Some government recordings are public domain."
            : "Owned by the songwriters' publishers."}
        </div>
      </div>

      <h4 className="clear-step">1. Find who to contact</h4>
      <div className="clear-links">
        {discogsUrl && (
          <a href={discogsUrl} target="_blank" rel="noopener noreferrer">Release credits on Discogs ↗</a>
        )}
        <a href={`https://www.discogs.com/search/?type=label&q=${encodeURIComponent(record.label)}`} target="_blank" rel="noopener noreferrer">
          Label on Discogs ↗
        </a>
        {!talk && (
          <>
            <a href="https://repertoire.bmi.com/" target="_blank" rel="noopener noreferrer">BMI song search ↗</a>
            <a href="https://www.ascap.com/repertory" target="_blank" rel="noopener noreferrer">ASCAP song search ↗</a>
          </>
        )}
      </div>

      <h4 className="clear-step">2. Fill in your details</h4>
      <div className="clear-form">
        {(Object.keys(FIELD_LABELS) as (keyof ClearanceFields)[]).map((key) => (
          <label key={key}>
            <span>{FIELD_LABELS[key].label}</span>
            <input
              className="num"
              value={fields[key]}
              placeholder={FIELD_LABELS[key].placeholder}
              onChange={(e) => update(key, e.target.value)}
            />
          </label>
        ))}
      </div>

      <h4 className="clear-step">3. Send the request</h4>
      <p className="tag">Opens your email app with the message written. Add the address you found in step 1.</p>
      {parties.map((party) => (
        <div className="btns clear-send" key={party}>
          <a className="btn ghost" href={mailto(party)}>
            ✉ {talk ? "Email the rights holder" : TEMPLATES[party].button}
          </a>
          <button className="btn ghost" onClick={() => copy(party)}>
            {copied === party ? "Copied ✓" : "Copy message"}
          </button>
        </div>
      ))}
      <p className="tag" style={{ marginBottom: 14 }}>
        Agree terms (a fee, a share of royalties, or both) in writing before you release.
      </p>
    </details>
  );
}
