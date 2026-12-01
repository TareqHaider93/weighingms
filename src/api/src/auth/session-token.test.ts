import { describe, expect, it } from "vitest";

import { createSessionToken, hashSessionToken } from "./session-token";

describe("session token", () => {
  it("creates a long random token and a different hash of it", () => {
    const { token, tokenHash } = createSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).not.toContain(token);
  });

  it("creates a different token every time", () => {
    expect(createSessionToken().token).not.toBe(createSessionToken().token);
  });

  it("derives the stored hash from the token the same way every time", () => {
    const { token, tokenHash } = createSessionToken();

    expect(hashSessionToken(token)).toBe(tokenHash);
    expect(hashSessionToken(token)).toBe(hashSessionToken(token));
  });

  it("gives different hashes for different tokens", () => {
    expect(hashSessionToken("token-one")).not.toBe(
      hashSessionToken("token-two"),
    );
  });
});
