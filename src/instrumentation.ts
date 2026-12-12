import * as Sentry from "@sentry/nextjs";

// Next.js loads this automatically. register() wires the right Sentry config
// per runtime; onRequestError forwards Server Component / route / proxy errors
// to Sentry (requires Next 15+, which this project is on).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
