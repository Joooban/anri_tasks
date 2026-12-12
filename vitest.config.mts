import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit tests for pure logic only (no DB, no network). See tests/unit/*.
// The app has no other automated test runner; live/integration behaviour is
// still proven with scripts/test-session.mjs against the real project.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    // A deterministic 32-byte key so encryption round-trips are testable
    // without touching the real ENCRYPTION_KEY in .env.local.
    env: { ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") },
  },
});
