/**
 * Codes from an authenticator app (TOTP, RFC 6238) with the settings every
 * such app supports: SHA-1, 6 digits, a new code every 30 seconds.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const PERIOD_SECONDS = 30;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  return bits > 0 ? out + BASE32[(buffer << (5 - bits)) & 31] : out;
}

export function currentPeriod(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / PERIOD_SECONDS);
}

export function totpCode(secret: Uint8Array, period: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(period));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/**
 * The period a code belongs to, or null when it is wrong. One period either
 * side is accepted, for a phone clock that is a little off.
 */
export function matchTotp(secret: Uint8Array, code: string, now: number = currentPeriod()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  for (const period of [now, now - 1, now + 1]) {
    if (timingSafeEqual(Buffer.from(totpCode(secret, period)), Buffer.from(code))) return period;
  }
  return null;
}

/** What the QR code holds. */
export function totpUri(secret: Uint8Array, account: string): string {
  const issuer = "ASafariM";
  const params = new URLSearchParams({ secret: toBase32(secret), issuer });
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?${params}`;
}
