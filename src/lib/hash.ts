import { createHmac, randomBytes } from "node:crypto";

function secret(): string {
  const s = process.env.HASH_SECRET;
  if (!s || s.length < 32) {
    throw new Error("HASH_SECRET must be set to a random string of at least 32 characters.");
  }
  return s;
}

/** Keyed hash, so stored keys can't be reversed into IPs, numbers or receipts. */
export function hmac(purpose: string, value: string): string {
  return createHmac("sha256", secret()).update(`${purpose}:${value}`).digest("base64url");
}

/** An unguessable token for the player's browser to hold. */
export function newToken(): string {
  return randomBytes(24).toString("base64url");
}
