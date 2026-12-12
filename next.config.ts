import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  // Already this version's default, set explicitly so a future reader can
  // see it's a deliberate choice rather than an unexamined default: only
  // auto-apply security-advisory upgrades, never "latest" or experimental
  // ones, without a human reviewing the change first.
  experimental: {
    agentUpgrade: "security",
  },
  // Security review finding: no HTTP security headers were set at all.
  // These four are safe, well-understood defaults. Content-Security-Policy
  // is handled separately, per-request, in src/lib/supabase/middleware.ts
  // (needs a fresh nonce every request, which a static header here can't
  // provide) — see that file for the actual policy.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Prevents this app from being embedded in an iframe on another
          // site — without this, a malicious page could frame it and trick
          // a logged-in user into clicking real actions (clickjacking).
          { key: "X-Frame-Options", value: "DENY" },
          // Stops the browser from guessing a file's type from its
          // content and executing it as something else (e.g. treating an
          // uploaded attachment as HTML/JS).
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Don't leak the full URL (which can contain task/announcement
          // IDs) to third-party sites via the Referer header on outbound
          // links (e.g. an attachment's external link, if any).
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Explicitly denies access to sensitive device APIs this app
          // never uses.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

// Wraps the config to upload source maps (for readable stack traces) and wire
// the SDK. org/project identify the Sentry project; source-map upload only
// happens when SENTRY_AUTH_TOKEN is set (optional — the build succeeds without
// it, you just get minified stack traces until it's added in CI/Vercel).
export default withSentryConfig(nextConfig, {
  org: "anri-3r",
  project: "javascript-nextjs",
  silent: !process.env.CI,
  widenClientFileUpload: true,
  authToken: process.env.SENTRY_AUTH_TOKEN,
});
