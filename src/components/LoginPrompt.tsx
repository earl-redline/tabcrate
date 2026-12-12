"use client";

// First-visit offer to log in. It is only a suggestion: closing it leaves the site fully usable.

import Link from "next/link";
import { useEffect, useRef } from "react";
import { track } from "@/lib/track";

export default function LoginPrompt({ open, onClose }: { open: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const dismiss = () => {
    track("login_prompt_dismissed");
    onClose();
  };
  const closeRef = useRef(dismiss);
  closeRef.current = dismiss;

  useEffect(() => {
    if (!open) return;
    track("login_prompt_shown");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    box.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div className="login-backdrop" onClick={dismiss}>
      <div
        className="login-pop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-pop-title"
        tabIndex={-1}
        ref={box}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="login-close" aria-label="Close" onClick={dismiss}>
          ✕
        </button>
        <div className="logo">Tab<span>Crate</span></div>
        <h2 id="login-pop-title">Keep your crate</h2>
        <p className="tag">An account saves your favorites and history. You can dig without one.</p>
        <div className="btns">
          <Link className="btn primary" href="/login" onClick={() => track("login_prompt_clicked", [{ type: "variant", value: "login" }])}>
            Log in
          </Link>
          <Link className="btn ghost" href="/signup" onClick={() => track("login_prompt_clicked", [{ type: "variant", value: "signup" }])}>
            Create an account
          </Link>
        </div>
        <button className="clear" onClick={dismiss}>Keep digging without an account</button>
      </div>
    </div>
  );
}
