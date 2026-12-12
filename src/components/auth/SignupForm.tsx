"use client";

import { useState } from "react";
import Link from "next/link";
import { postJSON } from "@/lib/client";

export default function SignupForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [optIn, setOptIn] = useState(false); // unticked by default: updates and offers only if they choose
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("Pick a password with at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    const r = await postJSON("/api/auth/signup", { email, password, marketingOptIn: optIn });
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "Couldn't create the account.");
    if (r.signedIn) {
      window.location.assign("/");
      return;
    }
    setSentTo(email);
  };

  if (sentTo) {
    return (
      <div className="auth-form">
        <p className="auth-info">
          Almost there. We sent a confirmation link to <b>{sentTo}</b>. Click it to finish signing up. If it isn&apos;t in
          your inbox in a few minutes, check your spam folder.
        </p>
        <Link href="/login" className="btn ghost">Back to log in</Link>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label>
        Email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Password <span className="hint">(at least 8 characters)</span>
        <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label>
        Password again
        <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
        <span>Email me TabCrate updates and offers. You can turn this off any time.</span>
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
      <p className="hint">
        We use your email for your account. See <Link href="/privacy">Privacy</Link>.
      </p>
    </form>
  );
}
