"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { postJSON } from "@/lib/client";

export default function AccountPanel() {
  const [email, setEmail] = useState<string | null>(null);
  const [optIn, setOptIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/account")
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) {
          setEmail(d.email);
          setOptIn(d.marketingOptIn);
          setIsAdmin(d.isAdmin);
        }
      })
      .catch(() => setStatus("Couldn't load your account."));
  }, []);

  const toggle = async (value: boolean) => {
    setOptIn(value);
    setStatus("Saving…");
    const r = await postJSON("/api/account", { marketingOptIn: value }, "PATCH");
    if (r.ok) setStatus(value ? "You'll get TabCrate updates and offers." : "You won't get updates and offers.");
    else {
      setOptIn(!value);
      setStatus(r.error ?? "Couldn't save that.");
    }
  };

  const logout = async () => {
    await postJSON("/api/auth/logout");
    window.location.assign("/login");
  };

  return (
    <div className="auth-form">
      <p>
        Signed in as <b>{email ?? "…"}</b>
      </p>
      <label className="check">
        <input type="checkbox" checked={optIn} disabled={email === null} onChange={(e) => toggle(e.target.checked)} />
        <span>Email me TabCrate updates and offers</span>
      </label>
      {status && <p className="hint">{status}</p>}
      {isAdmin && <Link href="/admin" className="btn ghost">BPM/key coverage &amp; suggestions</Link>}
      <Link href="/forgot" className="auth-link">Change password</Link>
      <div className="auth-row">
        <Link href="/" className="btn primary">Back to digging</Link>
        <button className="btn ghost" onClick={logout}>Log out</button>
      </div>
    </div>
  );
}
