import { createHash, randomBytes } from "node:crypto";

/** The stored form of a token: a SHA-256 hash, so a database leak does not leak working sessions. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A random 256-bit token (43 URL-safe characters) and the hash that is stored for it. */
export function createSessionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashSessionToken(token) };
}
