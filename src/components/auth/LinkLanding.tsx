"use client";

// Where email links land. Supabase adds the sign-in details after "#"; we hand them to the server to set the session.
import { useEffect, useState } from "react";
import Link from "next/link";
import { postJSON, readHash } from "@/lib/client";

export default function LinkLanding({ mode }: { mode: "confirmed" | "reset" }) {
  const [state, setState] = useState<"working" | "ready" | "error">("working");
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const h = readHash();
    const q = Object.fromEntries(new URLSearchParams(window.location.search));
    const problem = h.error_description || q.error_description;
    if (problem) {
      setError(/expired|invalid/i.test(problem) ? "That link has expired or was already used." : problem.replace(/\+/g, " "));
      setState("error");
      return;
    }
    if (!h.access_token || !h.refresh_token) {
      setError(mode === "confirmed" ? "Your email is confirmed. Log in to start digging." : "That link is missing its details.");
      setState("error");
      return;
    }
    postJSON("/api/auth/session", { access_token: h.access_token, refresh_token: h.refresh_token, expires_in: h.expires_in }).then((r) => {
      history.replaceState(null, "", window.location.pathname); // don't leave tokens in the address bar
      if (!r.ok) {
        setError(r.error ?? "That link didn't work.");
        setState("error");
      } else if (mode === "confirmed") {
        window.location.assign("/");
      } else {
        setState("ready");
      }
    });
  }, [mode]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("Pick a password with at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const r = await postJSON("/api/auth/password", { password });
    setBusy(false);
    if (r.ok) setSaved(true);
    else setError(r.error ?? "Couldn't change the password.");
  };

  if (state === "working") return <p className="auth-info">One moment…</p>;
  if (state === "error") {
    return (
      <div className="auth-form">
        <p className={mode === "confirmed" && /confirmed/.test(error ?? "") ? "auth-info" : "auth-error"}>{error}</p>
        <Link href={mode === "reset" ? "/forgot" : "/login"} className="btn primary">
          {mode === "reset" ? "Get a new reset link" : "Log in"}
        </Link>
      </div>
    );
  }
  if (saved) {
    return (
      <div className="auth-form">
        <p className="auth-info">New password saved. You&apos;re logged in.</p>
        <Link href="/" className="btn primary">Start digging</Link>
      </div>
    );
  }
  return (
    <form className="auth-form" onSubmit={save}>
      <label>
        New password <span className="hint">(at least 8 characters)</span>
        <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label>
        New password again
        <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
    </form>
  );
}
