import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/auth/callback", "/auth/auth-error", "/manifest.json", "/maintenance", "/api/health"];

function isPublicPath(pathname: string) {
  return (
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/")) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/icons") ||
    pathname === "/favicon.ico" ||
    pathname === "/sw.js"
  );
}

// A fresh nonce per request, threaded through to the root layout's
// <Script> (theme-init) via the x-nonce request header — see
// node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md.
// script-src is strict (nonce + strict-dynamic, no 'unsafe-inline'); every
// page here already reads cookies (forces dynamic rendering), which is
// normally nonce-CSP's main cost, so there's no real tradeoff to accept.
// style-src still needs 'unsafe-inline': FullCalendar's own bundle injects
// a <style> tag at runtime with no nonce awareness (confirmed by reading
// its source, @fullcalendar/core's injectStyles()) — a strict style-src
// would silently break the calendar's base layout.
function buildCsp(nonce: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const isDev = process.env.NODE_ENV === "development";
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data:`,
    `font-src 'self' data:`,
    // Sentry ingest host: lets the browser SDK send error reports. Without
    // this the strict connect-src would silently block client-side capture.
    `connect-src 'self' ${supabaseUrl} ${supabaseUrl.replace("https://", "wss://")} https://o4512587544133632.ingest.us.sentry.io`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `upgrade-insecure-requests`,
  ].join("; ");
}

// Refreshes the Supabase auth session cookie on every request and gates
// access to the authenticated app. Mirrors the Supabase SSR recommended
// pattern: https://supabase.com/docs/guides/auth/server-side/nextjs
export async function updateSession(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  let supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
  supabaseResponse.headers.set("Content-Security-Policy", csp);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
          supabaseResponse.headers.set("Content-Security-Policy", csp);
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  if (!user && !isPublicPath(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    const response = NextResponse.redirect(url);
    response.headers.set("Content-Security-Policy", csp);
    return response;
  }

  // The OAuth callback's allowlist check only runs once, at sign-in — a
  // session that predates a removal (or that skipped the callback
  // entirely) has to be caught here. RLS enforces the same rule at the
  // database (0036_security_hardening.sql); this just signs them out
  // cleanly instead of leaving them on a page full of empty data. An RPC
  // *error* doesn't sign anyone out, so a transient outage can't log the
  // whole company out at once — the database layer still holds.
  if (user && !isPublicPath(pathname)) {
    const { data: active, error } = await supabase.rpc("is_active_member");
    if (!error && active === false) {
      await supabase.auth.signOut();
      const url = request.nextUrl.clone();
      url.pathname = "/auth/auth-error";
      url.search = "?reason=inactive";
      const response = NextResponse.redirect(url);
      supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
      response.headers.set("Content-Security-Policy", csp);
      return response;
    }
  }

  // Maintenance mode (system_settings.maintenance, toggled by
  // scripts/lockdown.mjs): when on, send everyone except a President to the
  // static /maintenance page. /maintenance is a public path, so it renders
  // without looping and exempt users still reach the real app. Fail open on
  // an RPC error — a DB blip must not trap the whole company in maintenance.
  if (user && !isPublicPath(pathname)) {
    const { data: gate, error } = await supabase.rpc("maintenance_gate");
    const g = gate as { maintenance?: boolean; exempt?: boolean } | null;
    if (!error && g?.maintenance === true && g?.exempt !== true) {
      const url = request.nextUrl.clone();
      url.pathname = "/maintenance";
      url.search = "";
      const response = NextResponse.redirect(url);
      response.headers.set("Content-Security-Policy", csp);
      return response;
    }
  }

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    const response = NextResponse.redirect(url);
    response.headers.set("Content-Security-Policy", csp);
    return response;
  }

  return supabaseResponse;
}
