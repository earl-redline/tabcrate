// Server-only: talks to Supabase Auth over its REST API (no client library) and manages the session cookies.
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { SITE } from "@/config/site";
import { ACCESS_COOKIE, REFRESH_COOKIE, REFRESH_MAX_AGE, readToken, tokenExpired } from "./session";

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export interface AuthResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

/** Calls Supabase Auth. Error messages are turned into plain words for the forms. */
export async function authCall<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; token?: string; query?: Record<string, string> } = {},
): Promise<AuthResult<T>> {
  if (!URL_BASE || !KEY) return { ok: false, status: 500, data: null, error: "Sign-in isn't set up yet." };
  const qs = init.query ? `?${new URLSearchParams(init.query)}` : "";
  try {
    const res = await fetch(`${URL_BASE}/auth/v1/${path}${qs}`, {
      method: init.method ?? "POST",
      headers: {
        apikey: KEY,
        "Content-Type": "application/json",
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (res.ok) return { ok: true, status: res.status, data, error: null };
    return { ok: false, status: res.status, data: null, error: friendlyError(data, res.status) };
  } catch (e) {
    console.error("auth call failed", path, e);
    return { ok: false, status: 502, data: null, error: "Couldn't reach the sign-in service. Try again in a moment." };
  }
}

function friendlyError(data: Record<string, unknown> | null, status: number): string {
  const code = String(data?.error_code ?? data?.code ?? data?.error ?? "");
  const msg = String(data?.msg ?? data?.message ?? data?.error_description ?? "");
  if (code === "email_not_confirmed" || /not confirmed/i.test(msg)) return "Please confirm your email first: check your inbox for the link.";
  if (code === "invalid_credentials" || /invalid login/i.test(msg)) return "Wrong email or password.";
  if (code === "user_already_exists" || /already registered/i.test(msg)) return "There's already an account with that email. Try logging in.";
  if (code === "weak_password" || /password/i.test(msg) && /least|weak|short/i.test(msg)) return "Pick a stronger password (at least 8 characters).";
  if (code === "over_email_send_rate_limit" || status === 429) return "Too many emails sent just now. Wait a few minutes and try again.";
  if (/email address .* invalid|invalid email/i.test(msg)) return "That email address doesn't look right.";
  if (/not authorized/i.test(msg)) return "Sign-up emails aren't switched on yet. Please try again later.";
  return msg || "Something went wrong. Try again.";
}

const cookieBase = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };

export function setSessionCookies(res: NextResponse, s: Session) {
  res.cookies.set(ACCESS_COOKIE, s.access_token, { ...cookieBase, maxAge: s.expires_in || 3600 });
  res.cookies.set(REFRESH_COOKIE, s.refresh_token, { ...cookieBase, maxAge: REFRESH_MAX_AGE });
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(ACCESS_COOKIE, "", { ...cookieBase, maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, "", { ...cookieBase, maxAge: 0 });
}

/** The signed-in user for this request (route handlers / server components), or null. */
export async function currentUser(): Promise<{ id: string; email: string; token: string } | null> {
  const jar = await cookies();
  const token = jar.get(ACCESS_COOKIE)?.value;
  if (!token || tokenExpired(token)) return null;
  const claims = readToken(token);
  return claims ? { id: claims.sub, email: claims.email ?? "", token } : null;
}

/** Database call as the signed-in user, so Supabase's row rules (RLS) decide what they can read or change. */
export async function userRest(token: string, path: string, init: RequestInit = {}) {
  if (!URL_BASE || !KEY) throw new Error("Database not configured");
  return fetch(`${URL_BASE}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
}

/** This site's own address for links in emails (works on test builds too). */
export function siteOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(SITE.url).host;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
