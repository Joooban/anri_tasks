// Sentry server-side init. Loaded by instrumentation.ts in the Node runtime.
// The DSN is a public value (it only lets the app *send* events in), so it is
// safe to keep in source. Error monitoring only — tracing/replay are off to
// stay within the free tier; reporting is disabled outside production so local
// dev doesn't consume quota.
import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://744e35908eeb49f2fb714065358afec0@o4512587544133632.ingest.us.sentry.io/4512587551080448",
  enabled: process.env.NODE_ENV === "production",
  tracesSampleRate: 0,
});
