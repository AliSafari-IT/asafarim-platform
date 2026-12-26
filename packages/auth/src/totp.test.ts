import { describe, expect, it } from "vitest";
import { currentPeriod, matchTotp, toBase32, totpCode, totpUri } from "./totp";

/** RFC 6238 appendix B: SHA-1, last 6 of the 8 digits given there. */
const secret = Buffer.from("12345678901234567890");
const at = (seconds: number) => currentPeriod(seconds * 1000);

describe("totp", () => {
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ])("matches the RFC at %d seconds", (seconds, code) => {
    expect(totpCode(secret, at(seconds))).toBe(code);
  });

  it("accepts one period either side, and says which one it was", () => {
    const now = at(1111111111);
    for (const period of [now - 1, now, now + 1]) {
      expect(matchTotp(secret, totpCode(secret, period), now)).toBe(period);
    }
    expect(matchTotp(secret, totpCode(secret, now - 2), now)).toBeNull();
    expect(matchTotp(secret, totpCode(secret, now + 2), now)).toBeNull();
    for (const junk of ["", "12345", "1234567", "abcdef"]) expect(matchTotp(secret, junk, now)).toBeNull();
  });

  it("writes the key the way apps read it", () => {
    expect(toBase32(secret)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(toBase32(Buffer.from("foob"))).toBe("MZXW6YQ");
    expect(totpUri(secret, "a+b@example.com")).toBe(
      "otpauth://totp/ASafariM:a%2Bb%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=ASafariM"
    );
  });
});
