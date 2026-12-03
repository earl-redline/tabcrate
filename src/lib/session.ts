// Session basics shared by the middleware (edge) and server code. No secrets here.
// The session lives in two httpOnly cookies: a short-lived access token and a longer refresh token.

export const ACCESS_COOKIE = "tc_at";
export const REFRESH_COOKIE = "tc_rt";
export const REFRESH_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export interface TokenClaims {
  sub: string;
  email?: string;
  exp: number;
}

/** Reads a Supabase access token's claims (no signature check: Supabase checks it on every database call). */
export function readToken(token: string | undefined | null): TokenClaims | null {
  if (!token) return null;
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    const claims = JSON.parse(json);
    return typeof claims?.sub === "string" && typeof claims?.exp === "number" ? claims : null;
  } catch {
    return null;
  }
}

/** True when the token is missing, unreadable or expires within a minute. */
export function tokenExpired(token: string | undefined | null): boolean {
  const claims = readToken(token);
  return !claims || claims.exp * 1000 < Date.now() + 60_000;
}

/** Pages anyone can open without an account. Everything else needs sign-in. */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/forgot" ||
    pathname === "/credits" ||
    pathname === "/privacy" ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/auth/")
  );
}
