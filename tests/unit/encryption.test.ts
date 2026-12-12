import { describe, it, expect } from "vitest";
import {
  encrypt,
  decrypt,
  encryptNullable,
  decryptNullable,
  encryptBuffer,
  decryptBuffer,
} from "@/lib/encryption";

describe("encryption (text)", () => {
  it("round-trips a string", () => {
    const plain = "Approve the ₱50,000 payment — José";
    expect(decrypt(encrypt(plain))).toBe(plain);
  });

  it("produces the <iv>.<tag>.<ciphertext> shape", () => {
    const parts = encrypt("hello").split(".");
    expect(parts).toHaveLength(3);
    for (const p of parts) expect(p.length).toBeGreaterThan(0);
  });

  it("uses a fresh IV each time (ciphertext differs for same input)", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"));
  });

  it("returns plain text unchanged when it is not in our format", () => {
    expect(decrypt("just a normal title")).toBe("just a normal title");
    expect(decrypt("a.b.c")).toBe("a.b.c");
  });

  it("does not throw and returns the raw value when ciphertext is tampered", () => {
    const stored = encrypt("secret");
    const [iv, tag, ct] = stored.split(".");
    // Flip the last character of the ciphertext.
    const flipped = ct.slice(0, -1) + (ct.slice(-1) === "A" ? "B" : "A");
    const tampered = [iv, tag, flipped].join(".");
    const out = decrypt(tampered);
    expect(out).not.toBe("secret");
    expect(out).toBe(tampered);
  });

  it("handles the nullable variants", () => {
    expect(encryptNullable(null)).toBeNull();
    expect(encryptNullable("")).toBeNull();
    expect(encryptNullable(undefined)).toBeNull();
    const enc = encryptNullable("x");
    expect(enc).not.toBeNull();
    expect(decryptNullable(enc)).toBe("x");
    expect(decryptNullable(null)).toBeNull();
    expect(decryptNullable(undefined)).toBeNull();
  });
});

describe("encryption (buffer)", () => {
  it("round-trips bytes", () => {
    const buf = Buffer.from([0, 1, 2, 250, 251, 255, 128]);
    expect(decryptBuffer(encryptBuffer(buf)).equals(buf)).toBe(true);
  });

  it("round-trips an empty buffer", () => {
    const buf = Buffer.alloc(0);
    expect(decryptBuffer(encryptBuffer(buf)).length).toBe(0);
  });

  it("throws when the authenticated bytes are tampered", () => {
    const enc = encryptBuffer(Buffer.from("file contents"));
    enc[enc.length - 1] ^= 0xff; // corrupt the ciphertext
    expect(() => decryptBuffer(enc)).toThrow();
  });
});
