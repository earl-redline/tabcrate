// Small browser helpers for the account forms.
export async function postJSON(url: string, body: unknown = {}, method = "POST"): Promise<{ ok: boolean; error?: string; [k: string]: unknown }> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, ...data };
  } catch {
    return { ok: false, error: "Couldn't reach TabCrate. Check your connection and try again." };
  }
}

/** Only allow going back to a page on this site after logging in. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

/** Tokens Supabase puts after "#" in email links (access_token, refresh_token, error_description...). */
export function readHash(): Record<string, string> {
  if (typeof window === "undefined") return {};
  return Object.fromEntries(new URLSearchParams(window.location.hash.replace(/^#/, "")));
}
