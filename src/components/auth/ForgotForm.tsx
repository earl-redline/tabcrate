"use client";

import { useState } from "react";
import { postJSON } from "@/lib/client";

export default function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await postJSON("/api/auth/forgot", { email });
    setBusy(false);
    if (r.ok) setDone(true);
    else setError(r.error ?? "Couldn't send the email.");
  };

  if (done) {
    return <p className="auth-info">If there&apos;s an account for <b>{email}</b>, a link to set a new password is on its way.</p>;
  }
  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        Email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}
