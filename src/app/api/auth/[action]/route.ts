// Sign-up, log-in, log-out, password reset and email-confirmation steps, all as small JSON POSTs from the forms.
import { NextResponse } from "next/server";
import { authCall, clearSessionCookies, setSessionCookies, siteOrigin, type Session } from "@/lib/auth";
import { ACCESS_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    /* empty body is fine for logout */
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const origin = siteOrigin(req);

  switch (action) {
    case "signup": {
      if (!EMAIL.test(email)) return fail("That email address doesn't look right.");
      if (password.length < 8) return fail("Pick a password with at least 8 characters.");
      const optIn = body.marketingOptIn === true;
      const r = await authCall<{ access_token?: string }>("signup", {
        body: { email, password, data: { marketing_opt_in: optIn } },
        query: { redirect_to: `${origin}/auth/confirmed` },
      });
      if (!r.ok) return fail(r.error ?? "Couldn't create the account.", r.status);
      // With email confirmation on (the setting we use), no session comes back until the link is clicked.
      if (r.data?.access_token) {
        const res = NextResponse.json({ ok: true, signedIn: true });
        setSessionCookies(res, r.data as Session);
        return res;
      }
      return NextResponse.json({ ok: true, signedIn: false });
    }

    case "login": {
      if (!EMAIL.test(email) || !password) return fail("Enter your email and password.");
      const r = await authCall<Session>("token", { body: { email, password }, query: { grant_type: "password" } });
      if (!r.ok || !r.data) return fail(r.error ?? "Couldn't log in.", r.status === 400 ? 401 : r.status);
      const res = NextResponse.json({ ok: true });
      setSessionCookies(res, r.data);
      return res;
    }

    case "logout": {
      const token = req.headers.get("cookie")?.match(new RegExp(`${ACCESS_COOKIE}=([^;]+)`))?.[1];
      if (token) await authCall("logout", { token });
      const res = NextResponse.json({ ok: true });
      clearSessionCookies(res);
      return res;
    }

    case "resend": {
      if (!EMAIL.test(email)) return fail("That email address doesn't look right.");
      const r = await authCall("resend", { body: { type: "signup", email }, query: { redirect_to: `${origin}/auth/confirmed` } });
      if (!r.ok) return fail(r.error ?? "Couldn't resend the email.", r.status);
      return NextResponse.json({ ok: true });
    }

    case "forgot": {
      if (!EMAIL.test(email)) return fail("That email address doesn't look right.");
      const r = await authCall("recover", { body: { email }, query: { redirect_to: `${origin}/auth/reset` } });
      // Same answer whether or not the account exists, so the form can't be used to check who has one.
      if (!r.ok && r.status !== 404 && r.status !== 422) return fail(r.error ?? "Couldn't send the email.", r.status);
      return NextResponse.json({ ok: true });
    }

    case "session": {
      // The email link lands on /auth/confirmed or /auth/reset with tokens in the page address; the page sends them here.
      const access = String(body.access_token ?? "");
      const refresh = String(body.refresh_token ?? "");
      const expires = Number(body.expires_in ?? 3600);
      if (!access || !refresh) return fail("That link is missing its sign-in details. Try logging in.");
      const check = await authCall("user", { method: "GET", token: access });
      if (!check.ok) return fail("That link has expired or was already used. Try logging in.", 401);
      const res = NextResponse.json({ ok: true });
      setSessionCookies(res, { access_token: access, refresh_token: refresh, expires_in: expires });
      return res;
    }

    case "password": {
      // Set a new password (after a reset link). Needs the session the reset link created.
      const token = req.headers.get("cookie")?.match(new RegExp(`${ACCESS_COOKIE}=([^;]+)`))?.[1];
      if (!token) return fail("Your reset link has expired. Ask for a new one.", 401);
      if (password.length < 8) return fail("Pick a password with at least 8 characters.");
      const r = await authCall("user", { method: "PUT", token, body: { password } });
      if (!r.ok) return fail(r.error ?? "Couldn't change the password.", r.status);
      return NextResponse.json({ ok: true });
    }

    default:
      return fail("Unknown action.", 404);
  }
}
