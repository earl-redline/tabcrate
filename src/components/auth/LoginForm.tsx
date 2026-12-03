"use client";

import { useState } from "react";
import Link from "next/link";
import { postJSON, safeNext } from "@/lib/client";

export default function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(notice ?? null);
  const [canResend, setCanResend] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCanResend(false);
    const r = await postJSON("/api/auth/login", { email, password });
    setBusy(false);
    if (r.ok) {
      window.location.assign(safeNext(next));
      return;
    }
    setError(r.error ?? "Couldn't log in.");
    setCanResend(/confirm your email/i.test(r.error ?? ""));
  };

  const resend = async () => {
    const r = await postJSON("/api/auth/resend", { email });
    setCanResend(false);
    if (r.ok) setInfo("Sent. Check your inbox (and spam folder) for the confirmation link.");
    else setError(r.error ?? "Couldn't resend the email.");
  };

  return (
    <form className="auth-form" onSubmit={submit}>
      {info && <p className="auth-info">{info}</p>}
      <label>
        Email
        <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {canResend && (
        <button type="button" className="btn ghost" onClick={resend}>
          Resend confirmation email
        </button>
      )}
      <button className="btn primary" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      <Link href="/forgot" className="auth-link">Forgot your password?</Link>
    </form>
  );
}
