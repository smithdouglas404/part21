import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, matchTotp, totp } from "./_core/mfa";

const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // RFC 6238 SHA-1 test key "12345678901234567890"

describe("two-step verification codes", () => {
  it("matches the RFC 6238 test vectors", () => {
    expect(totp(SECRET, 59_000)).toBe("287082");
    expect(totp(SECRET, 1111111109_000)).toBe("081804");
    expect(totp(SECRET, 1234567890_000)).toBe("005924");
  });
  it("round-trips base32", () => {
    const raw = Buffer.from("12345678901234567890");
    expect(base32Encode(raw)).toBe(SECRET);
    expect(base32Decode(SECRET).equals(raw)).toBe(true);
  });
  it("accepts one step of clock drift and nothing more", () => {
    const now = 1_700_000_000_000;
    expect(matchTotp(SECRET, totp(SECRET, now - 30_000), now)).not.toBeNull();
    expect(matchTotp(SECRET, totp(SECRET, now + 30_000), now)).not.toBeNull();
    expect(matchTotp(SECRET, totp(SECRET, now - 90_000), now)).toBeNull();
    expect(matchTotp(SECRET, "12345", now)).toBeNull();
    expect(matchTotp(SECRET, "abcdef", now)).toBeNull();
  });
});
