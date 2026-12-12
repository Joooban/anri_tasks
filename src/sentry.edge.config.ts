// Sentry init for the Edge runtime (middleware/proxy, edge routes). Loaded by
// instrumentation.ts when NEXT_RUNTIME === "edge". See sentry.server.config.ts.
import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: "https://744e35908eeb49f2fb714065358afec0@o4512587544133632.ingest.us.sentry.io/4512587551080448",
  enabled: process.env.NODE_ENV === "production",
  tracesSampleRate: 0,
});
