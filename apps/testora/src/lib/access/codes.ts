/**
 * One-time secrets for the access flows (bootstrap and invite codes, link `state`, PKCE verifiers). 256-bit random,
 * base64url; only their SHA-256 hash is ever stored. No dependencies beyond node:crypto.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** A fresh 256-bit secret, base64url (43 characters). */
export function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

/** The stored form of a code, state or session id. */
export function hashSecret(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** RFC 7636 S256: BASE64URL(SHA256(ASCII(code_verifier))). */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

/** RFC 7636 § 4.1: 43–128 characters of [A-Z a-z 0-9 - . _ ~]. */
export function isValidVerifier(verifier: string): boolean {
  return /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
}

/** Constant-time comparison of two hashes. */
export function sameHash(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A code as the user typed or pasted it: trimmed, internal whitespace removed; null if it can't be one of ours. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/\s+/g, "");
  return /^[A-Za-z0-9_-]{43}$/.test(code) ? code : null;
}
