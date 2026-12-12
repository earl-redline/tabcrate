// Everything except the sign-in pages (and credits/privacy) needs an account.
// Keeps the session fresh: when the access token runs out, the refresh token gets a new one.
import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, REFRESH_COOKIE, REFRESH_MAX_AGE, isPublicPath, tokenExpired } from "@/lib/session";

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  if (access && !tokenExpired(access)) return NextResponse.next();

  const refresh = req.cookies.get(REFRESH_COOKIE)?.value;
  if (refresh) {
    const fresh = await refreshSession(refresh);
    if (fresh) {
      // Pass the new token to this request's page/API as well as saving it in the browser.
      const headers = new Headers(req.headers);
      const others = (req.headers.get("cookie") ?? "")
        .split(/;\s*/)
        .filter((c) => c && !c.startsWith(`${ACCESS_COOKIE}=`) && !c.startsWith(`${REFRESH_COOKIE}=`));
      headers.set("cookie", [...others, `${ACCESS_COOKIE}=${fresh.access_token}`, `${REFRESH_COOKIE}=${fresh.refresh_token}`].join("; "));
      const res = NextResponse.next({ request: { headers } });
      const base = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
      res.cookies.set(ACCESS_COOKIE, fresh.access_token, { ...base, maxAge: fresh.expires_in || 3600 });
      res.cookies.set(REFRESH_COOKIE, fresh.refresh_token, { ...base, maxAge: REFRESH_MAX_AGE });
      return res;
    }
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ ok: false, error: "Please log in." }, { status: 401 });
  }
  const login = new URL("/login", req.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

async function refreshSession(refreshToken: string) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.access_token && data?.refresh_token
      ? { access_token: String(data.access_token), refresh_token: String(data.refresh_token), expires_in: Number(data.expires_in) }
      : null;
  } catch {
    return null;
  }
}

export const config = {
  // Skip Next.js's own files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
