// Sentry client-side init (runs in the browser). The DSN is public. Error
// monitoring only; tracing and session replay are off to protect the free-tier
// quota. Reporting is enabled only in the deployed app.
//
// NOTE: the Sentry ingest host is allow-listed in the CSP connect-src
// (src/lib/supabase/middleware.ts) so the browser can send events.
import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://744e35908eeb49f2fb714065358afec0@o4512587544133632.ingest.us.sentry.io/4512587551080448",
  enabled: process.env.NODE_ENV === "production",
  tracesSampleRate: 0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
