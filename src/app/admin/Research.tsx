"use client";

import { useState, useEffect } from "react";
import { postJSON } from "@/lib/client";
import { NOTES } from "@/lib/music";

type Settings = { daily:number; paused:boolean; delay_days:number; retries:number };
type Proof = { publisher:string; excerpt:string; url:string; value:string; checked:string };
type Review = {
  id:number; record_id:number; field:string; identity_data:{artist:string; title:string; year:number|null};
  result:{ status:string; value?:string; reason?:string; evidence:Proof[] };
};
type Snapshot = {
  sources: Record<string,number>|null; settings: Settings; queue:Record<string,number>|null; counts:Record<string,number>|null;
  reviews:Review[]|null; history:{day:string; tracks:number; searches:number; errors:number; found:number}[]|null;
};
function value(raw:string) {
  const [note,mode] = raw.split(":");
  return mode ? NOTES[Number(note)] + (mode==="min" ? " minor" : " major") : raw+" BPM";
}

export default function Research() {
  const [data,setData] = useState<Snapshot>();
  const [section,setSection] = useState("pending");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [record,setRecord] = useState("");
  const [after,setAfter] = useState(0);
  async function load(op="view", args:object={}, tab=section, cursor=after) {
    setBusy(true);
    const res = await postJSON("/api/research",{op,p:{...args,section:tab,after:cursor}});
    setBusy(false);
    if (!res.ok) return setMessage(res.error || "Research unavailable.");
    setSection(tab);
    setAfter(cursor);
    setData(res.data as Snapshot);
    setMessage(op==="view" ? "" : op==="retry" ? "Queued for the next eligible run." : "Saved.");
  }
  useEffect(()=>{ void load("view",{},"pending",0); },[]);
  const s=data?.settings;
  const items=data?.reviews ?? [];
  return <section className="research" id="research">
    <div className="cr-head"><h2>Research candidates</h2>
      <button className="btn ghost" disabled={busy} onClick={()=>load()}>Refresh research</button></div>
    <p role="status">{busy ? "Loading…" : message}</p>
    {s && data && <fieldset disabled={busy}>
      <legend>{s.paused ? "Paused" : "Queue enabled"} · Manual approval only · $0 spending limit</legend>
      <div className="cr-tabs">{["pending","approved","rejected","undone"].map(t=>
        <button key={t} aria-pressed={section===t} onClick={()=>load("view",{},t,0)}>{t}</button>)}</div>
      {!items.length && <p>No more results.</p>}
      {items.map(c=><article key={c.id}>
        <strong>{c.identity_data.artist} — {c.identity_data.title} {c.identity_data.year} · #{c.record_id}</strong>
        <p>{c.result.value ? value(c.result.value) : c.field} · {c.result.status} {c.result.reason}</p>
        {c.result.evidence.map((e,i)=><p key={i}>
          {e.url.startsWith("https://") && <a href={e.url} target="_blank" rel="noreferrer">{e.publisher}</a>}
          {" · "}{e.checked.slice(0,10)} · {value(e.value)} · {e.excerpt}</p>)}
        <div className="cr-legend">
          {section==="pending" && <>
            {c.result.value && <button className="btn primary" onClick={()=>load("approve",{id:c.id})}>Approve {c.field}</button>}
            <button className="btn ghost" onClick={()=>load("reject",{id:c.id})}>Reject</button>
          </>}
          {section==="approved" && <button className="btn ghost" onClick={()=>load("undo",{id:c.id})}>Undo approval</button>}
          {["rejected","undone"].includes(section) && <button className="btn ghost" onClick={()=>load("retry",{record:c.record_id})}>Queue again</button>}
        </div>
      </article>)}
      {after>0 && <button className="btn ghost" onClick={()=>load("view",{},section,0)}>First page</button>}
      {items.length===20 && <button className="btn ghost" onClick={()=>load("view",{},section,items[19].id)}>Next page</button>}
      <details className="research-settings">
        <summary>Research engine settings</summary>
        <p>Scheduled searches also require the workflow switch and a free search allowance.</p>
        <form className="cr-legend" key={JSON.stringify(s)} onSubmit={e=>{
          e.preventDefault();
          const form=new FormData(e.currentTarget);
          load("settings",{...s,...Object.fromEntries(form)});
        }}>
          <label>Tracks/day<input required name="daily" type="number" min={1} max={500} defaultValue={s.daily}/></label>
          <label>Retries<input required name="retries" type="number" min={0} max={8} defaultValue={s.retries}/></label>
          <label>First retry (days)<input required name="delay_days" type="number" min={1} max={90} defaultValue={s.delay_days}/></label>
          <button className="btn ghost">Save limits</button>
          <button type="button" className="btn primary" onClick={()=>load("settings",{...s,paused:!s.paused})}>{s.paused?"Resume":"Pause"}</button>
        </form>
        <h3>Queue by missing field</h3>
        <div className="cr-legend">{Object.entries(data.queue ?? {}).map(([k,n])=><span key={k}>{k} <b>{n}</b></span>)}
        {!data.queue && "No tasks yet."}</div>
        <p>{Object.entries(data.counts ?? {}).map(([k,n])=>k+" "+n).join(" · ") || "No pending evidence."}</p>
        <form className="cr-legend" onSubmit={e=>{e.preventDefault(); load("retry",{record});}}>
          <label>Record ID<input required inputMode="numeric" pattern="[0-9]+" value={record} onChange={e=>setRecord(e.target.value)}/></label>
          <button className="btn ghost">Queue missing fields</button>
        </form>
        {data.sources && <details><summary>Evidence by publisher · field candidates</summary>
          {Object.entries(data.sources).map(([host,n])=><p key={host}>{host} · {n}</p>)}</details>}
        <details><summary>Last 14 research days · UTC</summary>
        {data.history?.map(d=><p key={d.day}>{d.day} · {d.tracks} claimed · {d.searches} searches reserved · {d.found} tracks with candidates · {d.errors} errors · {(100*d.found/d.tracks).toFixed(1)}% candidate rate</p>) ?? <p>No runs yet.</p>}</details>
      </details>
    </fieldset>}
  </section>;
}
